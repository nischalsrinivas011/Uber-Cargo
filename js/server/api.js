/*
 * Uber Cargo simulated backend ("local API").
 * Runs entirely in the browser (or Node for tests). UI code never edits state directly:
 * every read and mutation goes through UC.server.handle({method, path, body, headers}).
 * Implements: demo sessions + server-side role scoping, quotes, idempotent booking,
 * deterministic matching/offers, atomic acceptance, lifecycle commands with optimistic
 * concurrency, proof, mock payments, double-entry ledger, invoices, issues, ops actions,
 * analytics, webhook outbox with HMAC signing + retry/dedup, and a simulation clock.
 * NOTHING here touches a real network, payment processor, map or Uber system.
 */
(function (root) {
  'use strict';
  var UC = (root.UC = root.UC || {});
  var C = function () { return UC.config; };
  var L = function () { return UC.lifecycle; };
  var util = function () { return UC.util; };

  // ------------------------------------------------------------------ errors
  function ApiError(status, code, message, field, extra) {
    this.status = status; this.code = code; this.message = message; this.field = field;
    if (extra) for (var k in extra) this[k] = extra[k];
  }
  function fail(status, code, message, field, extra) { throw new ApiError(status, code, message, field, extra); }

  // ------------------------------------------------------------------ clock
  function realNow(req) { return req && req.realNowMs != null ? req.realNowMs : Date.now(); }
  function clockNow(state, rn) {
    var c = state.clock;
    return c.running ? c.baseSimMs + Math.floor((rn - c.baseRealMs) * (c.speed || 1)) : c.baseSimMs;
  }
  function setClock(state, simMs, rn) { state.clock.baseSimMs = simMs; state.clock.baseRealMs = rn; }

  // ------------------------------------------------------------------ ids
  function nextId(state, key, prefix) {
    state.counters[key] = (state.counters[key] || 0) + 1;
    return prefix + state.counters[key];
  }
  function randomToken() {
    var bytes = [];
    var cr = root.crypto;
    if (cr && cr.getRandomValues) { var a = new Uint8Array(24); cr.getRandomValues(a); bytes = Array.prototype.slice.call(a); }
    else for (var i = 0; i < 24; i++) bytes.push(Math.floor(Math.random() * 256));
    return 'demo_' + bytes.map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
  }

  // ------------------------------------------------------------------ lookups
  function org(state, id) { return state.orgs[id]; }
  function marketOf(id) { return C().markets[id]; }
  function loc(id) { return C().locationById[id]; }
  function userById(state, id) { return state.users[id]; }
  function shipmentsArr(state) { return Object.keys(state.shipments).map(function (k) { return state.shipments[k]; }); }
  function offersArr(state) { return Object.keys(state.offers).map(function (k) { return state.offers[k]; }); }
  function issuesArr(state) { return Object.keys(state.issues).map(function (k) { return state.issues[k]; }); }

  // ------------------------------------------------------------------ events
  function actorOf(ctx) {
    if (!ctx || !ctx.session) return { role: 'system', id: 'system', name: 'Uber Cargo system (simulated)' };
    return { role: ctx.session.role, id: ctx.session.userId, name: ctx.session.name };
  }
  var SYSTEM = { role: 'system', id: 'system', name: 'Uber Cargo system (simulated)' };

  var WEBHOOK_TYPES = { 'shipment.created': 1, 'shipment.assigned': 1, 'shipment.picked_up': 1, 'shipment.in_transit': 1, 'shipment.delivered': 1, 'shipment.cancelled': 1, 'shipment.failed': 1, 'shipment.needs_operator': 1 };

  function emit(state, sh, type, opts) {
    opts = opts || {};
    var list = state.events[sh.id] || (state.events[sh.id] = []);
    var ev = {
      id: nextId(state, 'event', 'ev_'),
      shipmentId: sh.id, sequence: list.length + 1, type: type,
      from: opts.from || null, to: opts.to || null,
      actor: opts.actor || SYSTEM, source: opts.source || 'SYSTEM',
      at: opts.at, correlationId: opts.correlationId || sh.correlationId,
      reason: opts.reason || null, payload: opts.payload || null
    };
    list.push(ev);
    // Outbox row committed in the same transaction as the domain event.
    if (WEBHOOK_TYPES[type] && state.orgs[sh.orgId] && state.orgs[sh.orgId].webhook) {
      var body = {
        eventId: 'whevt_' + ev.id, eventType: type, occurredAt: new Date(ev.at).toISOString(), sequence: ev.sequence,
        shipmentId: sh.id, externalOrderId: sh.externalOrderId || null, status: sh.state, correlationId: ev.correlationId
      };
      var raw = util().stable(body);
      state.outbox.push({
        id: nextId(state, 'outbox', 'obx_'), eventId: body.eventId, eventType: type, shipmentId: sh.id, orgId: sh.orgId,
        subscriber: 'mock_dms_receiver', deliveryStatus: 'PENDING', attempts: 0, nextAttemptAt: ev.at,
        createdAt: ev.at, lastAttemptAt: null, lastResult: null, payload: body,
        signature: 'sha256=' + util().hmacSha256(C().webhook.secret, raw)
      });
    }
    // Mock in-app notifications for the business (no real SMS / email).
    if (opts.notify) {
      state.notifications.push({ id: nextId(state, 'notif', 'ntf_'), orgId: sh.orgId, shipmentId: sh.id, type: type, text: opts.notify, at: ev.at, readAt: null });
      if (state.notifications.length > 300) state.notifications.splice(0, state.notifications.length - 300);
    }
    return ev;
  }

  function trackPoint(state, sh, at, xy, progress, segment) {
    var arr = state.tracking[sh.id] || (state.tracking[sh.id] = []);
    arr.push({ at: at, x: xy.x, y: xy.y, progress: progress, segment: segment });
  }

  var NOTIFY_TEXT = {
    MATCHING: 'Finding an operator for your shipment.', NEEDS_OPERATOR: 'No eligible operator yet — our operations team is on it.',
    ASSIGNED: 'An operator accepted your shipment.', EN_ROUTE_PICKUP: 'Operator is heading to pickup.',
    ARRIVED_PICKUP: 'Operator arrived at pickup.', PICKED_UP: 'Cargo picked up.', IN_TRANSIT: 'Shipment in transit.',
    ARRIVED_DROPOFF: 'Operator arrived at drop-off.', DELIVERED: 'Delivered. Proof and invoice are ready.',
    CANCELLED: 'Shipment cancelled. Payment hold released.', FAILED: 'Shipment marked failed. Operations will follow up.'
  };

  function transition(state, sh, to, opts) {
    var from = sh.state;
    if (!L().canTransition(from, to)) fail(409, 'INVALID_TRANSITION', 'Cannot move from ' + L().label(from) + ' to ' + L().label(to) + '.');
    sh.state = to; sh.version += 1; sh.updatedAt = opts.at;
    var typeMap = { ASSIGNED: 'shipment.assigned', PICKED_UP: 'shipment.picked_up', IN_TRANSIT: 'shipment.in_transit', DELIVERED: 'shipment.delivered', CANCELLED: 'shipment.cancelled', FAILED: 'shipment.failed', NEEDS_OPERATOR: 'shipment.needs_operator' };
    return emit(state, sh, opts.type || typeMap[to] || ('status.' + to.toLowerCase()), {
      from: from, to: to, actor: opts.actor, source: opts.source, at: opts.at, reason: opts.reason,
      payload: opts.payload, correlationId: opts.correlationId, notify: NOTIFY_TEXT[to]
    });
  }

  // ------------------------------------------------------------------ operators
  function shiftEndMs(state, op, nowMs) {
    var tz = marketOf(op.market).timezone;
    var day = util().time.localDateKey(nowMs, tz);
    return util().time.localToUtc(day + 'T' + op.shiftEndLocal, tz);
  }
  function busyMap(state, exceptOfferId) {
    var busy = {};
    Object.keys(state.operators).forEach(function (id) { if (state.operators[id].currentShipmentId) busy[id] = true; });
    offersArr(state).forEach(function (o) { if (o.status === 'PENDING' && o.id !== exceptOfferId) busy[o.operatorId] = true; });
    return busy;
  }
  function operatorsArr(state) { return Object.keys(state.operators).sort().map(function (k) { return state.operators[k]; }); }

  function candidateSet(state, sh, nowMs, opts) {
    opts = opts || {};
    return UC.matching.candidates({
      operators: operatorsArr(state), shipment: sh, pickupLoc: loc(sh.pickupLocationId), nowMs: nowMs,
      busyOperatorIds: busyMap(state, opts.exceptOfferId), triedOperatorIds: opts.ignoreTried ? {} : (sh.triedOperatorIds || {}),
      shiftEndMs: function (op) { return shiftEndMs(state, op, nowMs); }
    });
  }

  function readiness(state, op, nowMs) {
    var reasons = [];
    if (op.qualification !== 'VERIFIED') reasons.push('Qualification ' + op.qualification.toLowerCase() + ' (mock) — offers paused until verified.');
    if (!op.vehicleActive) reasons.push('Vehicle disabled by operations (demo).');
    if (!op.online) reasons.push('You are offline.');
    if (op.currentShipmentId) reasons.push('On an active job (' + op.currentShipmentId + ').');
    if (shiftEndMs(state, op, nowMs) <= nowMs) reasons.push('Availability window has ended for today.');
    return { ready: reasons.length === 0, reasons: reasons };
  }

  // ------------------------------------------------------------------ matching
  function openIssue(state, sh, category, detail, actor, at, extra) {
    var cat = C().issueCategories.filter(function (c) { return c.id === category; })[0] || { severity: 'LOW', label: category };
    var issue = {
      id: nextId(state, 'issue', 'iss_'), shipmentId: sh.id, orgId: sh.orgId, market: sh.market, category: category,
      label: cat.label, severity: (extra && extra.severity) || cat.severity, detail: detail || '', status: 'OPEN',
      raisedBy: actor, createdAt: at, resolvedAt: null, resolution: null
    };
    state.issues[issue.id] = issue;
    emit(state, sh, 'issue.opened', { actor: actor, at: at, reason: cat.label, payload: { issueId: issue.id, category: category, detail: detail } });
    return issue;
  }
  function resolveIssues(state, sh, category, resolution, at, actor) {
    issuesArr(state).forEach(function (i) {
      if (i.shipmentId === sh.id && i.status === 'OPEN' && (!category || i.category === category)) {
        i.status = 'RESOLVED'; i.resolvedAt = at; i.resolution = resolution;
        emit(state, sh, 'issue.resolved', { actor: actor || SYSTEM, at: at, reason: resolution, payload: { issueId: i.id } });
      }
    });
  }

  function runMatching(state, sh, at) {
    if (sh.state !== 'MATCHING') return;
    var pending = offersArr(state).some(function (o) { return o.shipmentId === sh.id && o.status === 'PENDING'; });
    if (pending) return;
    var attempts = Object.keys(sh.triedOperatorIds || {}).length;
    var set = candidateSet(state, sh, at);
    if (attempts >= C().policy.maxOfferAttempts || !set.eligible.length) {
      transition(state, sh, 'NEEDS_OPERATOR', { at: at, reason: set.eligible.length ? 'Offer attempts exhausted' : 'No eligible operator available', payload: { attempts: attempts, excluded: set.excluded.slice(0, 20) } });
      var hasOpen = issuesArr(state).some(function (i) { return i.shipmentId === sh.id && i.category === 'NO_SUPPLY' && i.status === 'OPEN'; });
      if (!hasOpen) openIssue(state, sh, 'NO_SUPPLY', 'No eligible ' + C().vehicleClasses[sh.vehicleClass].label.toLowerCase() + ' after ' + attempts + ' offer attempt(s).', SYSTEM, at);
      return;
    }
    var best = set.eligible[0];
    var offer = {
      id: nextId(state, 'offer', 'ofr_'), shipmentId: sh.id, operatorId: best.operator.id, status: 'PENDING',
      createdAt: at, expiresAt: at + C().policy.offerTtlSeconds * 1000, attemptNumber: attempts + 1, matchRound: sh.matchRound,
      etaMin: best.etaMin, payoutMinor: sh.quoteSnapshot.price.operatorPayoutMinor, currency: sh.currency,
      rank: { etaMin: best.etaMin, grid: best.grid, candidates: set.eligible.length }
    };
    state.offers[offer.id] = offer;
    sh.triedOperatorIds[best.operator.id] = true;
    emit(state, sh, 'offer.sent', { at: at, reason: 'Ranked #1 of ' + set.eligible.length + ' eligible by pickup ETA ' + best.etaMin + ' min', payload: { offerId: offer.id, operatorId: best.operator.id, attempt: offer.attemptNumber, expiresAt: offer.expiresAt } });
    if (state.demo && state.demo.autoAccept) acceptOfferInternal(state, offer, best.operator, at, SYSTEM);
  }

  function startMatching(state, sh, at, actor, reason) {
    sh.matchRound = (sh.matchRound || 0) + 1;
    sh.triedOperatorIds = {};
    if (!sh.matchingStartedAt) sh.matchingStartedAt = at;
    sh.lastMatchingStartedAt = at;
    transition(state, sh, 'MATCHING', { at: at, actor: actor, reason: reason });
    runMatching(state, sh, at);
  }

  function acceptOfferInternal(state, offer, op, at, actor) {
    var sh = state.shipments[offer.shipmentId];
    offer.status = 'ACCEPTED'; offer.respondedAt = at;
    offersArr(state).forEach(function (o) { if (o.shipmentId === sh.id && o.status === 'PENDING' && o.id !== offer.id) { o.status = 'CANCELLED'; o.respondedAt = at; } });
    sh.assignedOperatorId = op.id; sh.assignedAt = at;
    if (!sh.firstAssignedAt) sh.firstAssignedAt = at;
    op.currentShipmentId = sh.id;
    transition(state, sh, 'ASSIGNED', { at: at, actor: actor, reason: 'Offer ' + offer.id + ' accepted', payload: { operatorId: op.id, operatorName: op.name, vehicleClass: op.vehicle.class, plate: op.vehicle.plate } });
    trackPoint(state, sh, at, { x: op.x, y: op.y }, 0, 'ASSIGNED');
    resolveIssues(state, sh, 'NO_SUPPLY', 'Operator assigned', at);
  }

  function releaseOperator(state, sh) {
    if (sh.assignedOperatorId && state.operators[sh.assignedOperatorId] && state.operators[sh.assignedOperatorId].currentShipmentId === sh.id) {
      state.operators[sh.assignedOperatorId].currentShipmentId = null;
    }
  }

  // ------------------------------------------------------------------ positions / ETA
  function lerpPath(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    var dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), total = dx + dy;
    if (!total) return { x: a.x, y: a.y };
    var d = t * total;
    if (d <= dx) return { x: a.x + Math.sign(b.x - a.x) * d, y: a.y };
    return { x: b.x, y: a.y + Math.sign(b.y - a.y) * (d - dx) };
  }
  function livePosition(state, sh, now) {
    var p = loc(sh.pickupLocationId), d = loc(sh.dropoffLocationId);
    var op = sh.assignedOperatorId ? state.operators[sh.assignedOperatorId] : null;
    var r = { driver: null, progress: 0, segment: null, etaPickupAt: null, etaDropoffAt: null };
    var load = C().policy.loadMinutesPerStop * 60000;
    var transit = sh.transitMinutes * 60000;
    switch (sh.state) {
      case 'SCHEDULED': case 'MATCHING': case 'NEEDS_OPERATOR':
        r.etaPickupAt = Math.max(now + (sh.quoteSnapshot.pickupEtaMin || 15) * 60000, sh.pickupWindowStart || 0);
        r.etaDropoffAt = r.etaPickupAt + load + transit; break;
      case 'ASSIGNED':
        r.driver = { x: op.x, y: op.y }; r.segment = 'TO_PICKUP';
        r.etaPickupAt = Math.max(now + UC.pricing.etaMinutes(op, p, sh.market) * 60000, sh.pickupWindowStart || 0);
        r.etaDropoffAt = r.etaPickupAt + load + transit; break;
      case 'EN_ROUTE_PICKUP':
        var tp = (now - sh.enRouteStartedAt) / (sh.pickupEtaMin * 60000);
        r.progress = Math.min(0.97, tp); r.segment = 'TO_PICKUP';
        r.driver = lerpPath(sh.startPos, p, r.progress);
        r.etaPickupAt = sh.enRouteStartedAt + sh.pickupEtaMin * 60000;
        if (r.etaPickupAt < now) r.etaPickupAt = now + 60000;
        r.etaDropoffAt = r.etaPickupAt + load + transit; break;
      case 'ARRIVED_PICKUP': case 'PICKED_UP':
        r.driver = { x: p.x, y: p.y }; r.segment = 'AT_PICKUP'; r.etaDropoffAt = now + (sh.state === 'ARRIVED_PICKUP' ? load : 0) + transit; break;
      case 'IN_TRANSIT':
        var tt = (now - sh.transitStartedAt) / transit;
        r.progress = Math.min(0.97, tt); r.segment = 'TO_DROPOFF';
        r.driver = lerpPath(p, d, r.progress);
        r.etaDropoffAt = Math.max(sh.transitStartedAt + transit, now + 60000); break;
      case 'ARRIVED_DROPOFF': case 'DELIVERED':
        r.driver = { x: d.x, y: d.y }; r.progress = 1; r.segment = 'AT_DROPOFF'; break;
      default: break;
    }
    return r;
  }

  // ------------------------------------------------------------------ settlement
  function postLedger(state, sh, type, entries, at) {
    var opKey = type + ':' + sh.id;
    if (state.ledger.some(function (e) { return e.operationKey === opKey; })) return false; // idempotent
    entries.forEach(function (e) {
      state.ledger.push({
        id: nextId(state, 'ledger', 'led_'), shipmentId: sh.id, orgId: sh.orgId, market: sh.market,
        operatorId: e.operatorId || null, account: e.account, direction: e.direction, amountMinor: e.amountMinor,
        currency: sh.currency, type: type, operationKey: opKey, at: at
      });
    });
    return true;
  }

  function settleDelivery(state, sh, at) {
    var pay = state.payments[sh.id];
    var price = sh.quoteSnapshot.price;
    if (pay.status !== 'HELD') fail(409, 'PAYMENT_STATE', 'Payment is not in a capturable state.');
    var posted = postLedger(state, sh, 'CAPTURE', [
      { account: 'customer_receivable', direction: 'DEBIT', amountMinor: price.totalMinor },
      { account: 'platform_fee_revenue', direction: 'CREDIT', amountMinor: price.platformFeeMinor },
      { account: 'operator_payable', direction: 'CREDIT', amountMinor: price.operatorPayoutMinor, operatorId: sh.assignedOperatorId }
    ], at);
    if (!posted) return;
    pay.status = 'CAPTURED'; pay.capturedAt = at; pay.capturedMinor = price.totalMinor;
    emit(state, sh, 'payment.captured', { at: at, payload: { amountMinor: price.totalMinor, currency: sh.currency, provider: 'mock' } });
    if (!state.invoices[sh.id]) {
      var o = org(state, sh.orgId);
      state.counters.invoice = (state.counters.invoice || 0) + 1;
      var inv = {
        id: 'inv_' + sh.id, number: 'INV-' + o.country + '-' + String(state.counters.invoice).padStart(6, '0'),
        shipmentId: sh.id, orgId: sh.orgId, orgName: o.name, issuedAt: at, currency: sh.currency,
        lines: price.lines.slice(), subtotalMinor: price.subtotalMinor, taxMinor: price.taxMinor, totalMinor: price.totalMinor,
        vehicleClass: sh.vehicleClass, route: { pickup: loc(sh.pickupLocationId).label, dropoff: loc(sh.dropoffLocationId).label, distance: sh.distance, unit: sh.distanceUnit },
        reference: sh.reference || sh.externalOrderId || null, paymentMethodId: sh.paymentMethodId,
        label: 'Demo — not a tax invoice. No real charge was made.'
      };
      state.invoices[sh.id] = inv;
      emit(state, sh, 'invoice.issued', { at: at, payload: { invoiceNumber: inv.number } });
    }
  }

  function releaseHold(state, sh, at, actor, reason) {
    var pay = state.payments[sh.id];
    if (pay && pay.status === 'HELD') {
      pay.status = 'RELEASED'; pay.releasedAt = at;
      emit(state, sh, 'payment.released', { at: at, actor: actor, reason: reason || 'Hold released', payload: { amountMinor: pay.holdMinor } });
    }
  }

  function cancelShipment(state, sh, at, actor, reason, source) {
    if (!L().isPrePickup(sh.state)) fail(409, 'CANCEL_NOT_ALLOWED', 'This shipment has already been picked up and can no longer be cancelled. Report an issue instead.');
    offersArr(state).forEach(function (o) { if (o.shipmentId === sh.id && o.status === 'PENDING') { o.status = 'CANCELLED'; o.respondedAt = at; } });
    releaseOperator(state, sh);
    sh.cancelledAt = at; sh.cancelReason = reason || 'Cancelled before pickup';
    transition(state, sh, 'CANCELLED', { at: at, actor: actor, source: source, reason: sh.cancelReason });
    releaseHold(state, sh, at, actor, 'Cancelled before pickup — no fee (demo policy)');
    resolveIssues(state, sh, null, 'Shipment cancelled', at, actor);
  }

  // ------------------------------------------------------------------ webhooks (mock receiver)
  function deliverOutbox(state, row, at, manual) {
    var rcv = state.receiver;
    row.attempts += 1; row.lastAttemptAt = at;
    var logEntry = { at: at, outboxId: row.id, eventId: row.eventId, eventType: row.eventType, attempt: row.attempts, manual: !!manual };
    if (rcv.failNext > 0) {
      rcv.failNext -= 1;
      row.lastResult = 'HTTP 503 (simulated receiver failure)';
      var backoff = C().webhook.retryBackoffSeconds;
      if (row.attempts >= C().webhook.maxAttempts) { row.deliveryStatus = 'FAILED'; row.nextAttemptAt = null; }
      else { row.deliveryStatus = 'RETRYING'; row.nextAttemptAt = at + backoff[Math.min(row.attempts - 1, backoff.length - 1)] * 1000; }
      logEntry.result = 'FAILED_503';
    } else {
      var expected = 'sha256=' + util().hmacSha256(C().webhook.secret, util().stable(row.payload));
      if (expected !== row.signature) { row.deliveryStatus = 'FAILED'; row.lastResult = 'Signature mismatch'; logEntry.result = 'BAD_SIGNATURE'; }
      else if (rcv.seen[row.eventId]) { row.deliveryStatus = 'DELIVERED'; row.nextAttemptAt = null; row.lastResult = 'HTTP 200 — duplicate eventId ignored by receiver'; logEntry.result = 'DUPLICATE_IGNORED'; }
      else {
        rcv.seen[row.eventId] = at; row.deliveryStatus = 'DELIVERED'; row.nextAttemptAt = null; row.lastResult = 'HTTP 200 — signature verified';
        logEntry.result = 'ACCEPTED';
        rcv.applied.push({ eventId: row.eventId, shipmentId: row.shipmentId, eventType: row.eventType, at: at });
      }
    }
    rcv.log.unshift(logEntry);
    if (rcv.log.length > 100) rcv.log.length = 100;
  }

  // ------------------------------------------------------------------ scheduler
  function nextDue(state) {
    var best = null;
    function consider(at, kind, ref) { if (at != null && (!best || at < best.at || (at === best.at && kind < best.kind))) best = { at: at, kind: kind, ref: ref }; }
    shipmentsArr(state).forEach(function (sh) {
      if (sh.state === 'SCHEDULED') consider(sh.dispatchOpenAt, 'a_dispatch', sh.id);
      if (!L().isTerminal(sh.state) && !sh.slaIssueRaised && sh.latestDropoffAt) consider(sh.latestDropoffAt, 'd_sla', sh.id);
    });
    offersArr(state).forEach(function (o) { if (o.status === 'PENDING') consider(o.expiresAt, 'b_offer', o.id); });
    state.outbox.forEach(function (r) { if ((r.deliveryStatus === 'PENDING' || r.deliveryStatus === 'RETRYING') && r.nextAttemptAt != null) consider(r.nextAttemptAt, 'c_outbox', r.id); });
    return best;
  }
  function processDue(state, now) {
    for (var guard = 0; guard < 1000; guard++) {
      var d = nextDue(state);
      if (!d || d.at > now) return;
      if (d.kind === 'a_dispatch') {
        var sh = state.shipments[d.ref];
        emit(state, sh, 'dispatch.opened', { at: d.at, reason: 'Dispatch window opened ' + C().policy.dispatchOpenMinutesBefore + ' min before earliest pickup' });
        startMatching(state, sh, d.at, SYSTEM, 'Scheduled dispatch opened');
      } else if (d.kind === 'b_offer') {
        var o = state.offers[d.ref];
        o.status = 'EXPIRED'; o.respondedAt = d.at;
        var s2 = state.shipments[o.shipmentId];
        emit(state, s2, 'offer.expired', { at: d.at, payload: { offerId: o.id, operatorId: o.operatorId } });
        runMatching(state, s2, d.at);
      } else if (d.kind === 'c_outbox') {
        var row = state.outbox.filter(function (r) { return r.id === d.ref; })[0];
        deliverOutbox(state, row, d.at, false);
      } else if (d.kind === 'd_sla') {
        var s3 = state.shipments[d.ref];
        s3.slaIssueRaised = true;
        openIssue(state, s3, 'MISSED_SLA', 'Not delivered by committed latest drop-off (' + new Date(s3.latestDropoffAt).toISOString() + ').', SYSTEM, d.at);
      }
    }
  }

  // ------------------------------------------------------------------ auth
  function authenticate(state, headers, now) {
    var h = (headers && (headers.Authorization || headers.authorization)) || '';
    var m = /^Bearer\s+(\S+)$/.exec(h);
    if (!m) return null;
    var rec = state.sessions[util().sha256(m[1])];
    if (!rec || rec.revoked) return null;
    var u = userById(state, rec.userId);
    if (!u) return null;
    return { userId: u.id, role: u.role, orgId: u.orgId || null, operatorId: u.operatorId || null, name: u.demoName };
  }

  // ------------------------------------------------------------------ request normalization
  function requireOrgLocation(state, orgId, id, field) {
    var l = loc(id);
    var o = org(state, orgId);
    if (!l) fail(422, 'UNKNOWN_LOCATION', 'Choose a supported demo location.', field);
    if (l.market !== o.market) fail(422, 'UNSUPPORTED_LOCATION', 'That location is outside your organization\'s market (' + marketOf(o.market).name + ').', field);
    if (l.orgId && l.orgId !== orgId) fail(422, 'UNSUPPORTED_LOCATION', 'That saved location belongs to another organization.', field);
    return l;
  }

  function parseWindow(body, market, now) {
    if (body.service !== 'ASAP' && body.service !== 'SCHEDULED') fail(422, 'INVALID_SERVICE', 'Choose ASAP or Scheduled.', 'service');
    if (body.service === 'ASAP') return { start: null, end: null };
    var tz = market.timezone;
    var s = body.pickupWindowStart != null ? Date.parse(body.pickupWindowStart) : util().time.localToUtc(body.pickupWindowStartLocal, tz);
    var e = body.pickupWindowEnd != null ? Date.parse(body.pickupWindowEnd) : util().time.localToUtc(body.pickupWindowEndLocal, tz);
    if (!isFinite(s)) fail(422, 'INVALID_WINDOW', 'Choose a pickup window start.', 'pickupWindowStart');
    if (!isFinite(e)) fail(422, 'INVALID_WINDOW', 'Choose a pickup window end.', 'pickupWindowEnd');
    if (s < now + 30 * 60000) fail(422, 'WINDOW_IN_PAST', 'Scheduled pickup must start at least 30 minutes from now (simulated time).', 'pickupWindowStart');
    if (e <= s) fail(422, 'WINDOW_ORDER', 'Window end must be after the start.', 'pickupWindowEnd');
    if (e - s < C().policy.minWindowMinutes * 60000) fail(422, 'WINDOW_TOO_SHORT', 'Pickup window must be at least ' + C().policy.minWindowMinutes + ' minutes.', 'pickupWindowEnd');
    if (s > now + C().policy.maxScheduleDaysAhead * 86400000) fail(422, 'WINDOW_TOO_FAR', 'Schedule up to ' + C().policy.maxScheduleDaysAhead + ' days ahead.', 'pickupWindowStart');
    return { start: s, end: e };
  }

  function requestHash(orgId, body, cargo, win) {
    var r2 = function (v) { return Math.round(v * 100) / 100; };
    return util().sha256(util().stable({
      orgId: orgId, p: body.pickupLocationId, d: body.dropoffLocationId, service: body.service, ws: win.start, we: win.end,
      category: cargo.category, enclosed: cargo.enclosedRequired, handling: cargo.handling,
      items: cargo.items.map(function (i) { return [r2(i.lCm), r2(i.wCm), r2(i.hCm), r2(i.kg), i.quantity, i.stackable, i.fragile, i.category || null, i.description]; })
    })).slice(0, 24);
  }

  function resolveOrgForWrite(ctx, body) {
    var s = ctx.session;
    if (s.role === 'business' || s.role === 'partner') return s.orgId;
    if (s.role === 'ops') { if (!body.orgId || !ctx.state.orgs[body.orgId]) fail(422, 'ORG_REQUIRED', 'Operations must specify orgId.', 'orgId'); return body.orgId; }
    fail(403, 'FORBIDDEN', 'This role cannot request quotes.');
  }

  /** Shared by /eligibility and /quotes. */
  function evaluate(ctx, body) {
    var state = ctx.state, orgId = resolveOrgForWrite(ctx, body), o = org(state, orgId), m = marketOf(o.market);
    var pick = requireOrgLocation(state, orgId, body.pickupLocationId, 'pickupLocationId');
    var drop = requireOrgLocation(state, orgId, body.dropoffLocationId, 'dropoffLocationId');
    var route = UC.pricing.estimateRoute(pick.id, drop.id);
    if (!route.ok) fail(422, route.code, route.message, 'dropoffLocationId');
    var win = parseWindow(body, m, ctx.now);
    var cargo = UC.eligibility.normalizeCargo(body, m);
    var errs = UC.eligibility.validateCargo(cargo);
    if (errs.length) fail(422, 'INVALID_CARGO', errs[0].message, errs[0].field, { errors: errs });
    var policy = UC.eligibility.route(cargo);
    return { orgId: orgId, org: o, market: m, pick: pick, drop: drop, route: route, win: win, cargo: cargo, policy: policy, hash: requestHash(orgId, body, cargo, win) };
  }

  function availability(state, ev, classId, now) {
    var pseudo = {
      id: '_quote', market: ev.market.id, vehicleClass: classId, enclosedRequired: ev.cargo.enclosedRequired,
      pickupLocationId: ev.pick.id, pickupWindowStart: ev.win.start, transitMinutes: ev.route.minutes, triedOperatorIds: {}
    };
    var set = candidateSet(state, pseudo, now, { ignoreTried: true });
    return { count: set.eligible.length, bestEtaMin: set.eligible.length ? set.eligible[0].etaMin : null };
  }

  // ------------------------------------------------------------------ views
  function maskAddress(a) { var parts = a.split(','); return parts.slice(1).join(',').trim() || a; }
  function locView(id, masked) {
    var l = loc(id);
    return { id: l.id, label: masked ? maskAddress(l.address) : l.label, address: masked ? maskAddress(l.address) : l.address, siteType: l.siteType, access: masked ? null : l.access, x: l.x, y: l.y, market: l.market };
  }
  function operatorPublic(op) {
    return op ? { id: op.id, name: op.name, vehicleClass: op.vehicle.class, vehicle: op.vehicle.make, plate: op.vehicle.plate, enclosure: op.vehicle.enclosure } : null;
  }
  function overdue(sh, now) { return !L().isTerminal(sh.state) && sh.latestDropoffAt && now > sh.latestDropoffAt; }

  function summary(state, sh, now, role, viewerOperatorId) {
    var masked = role === 'operator' && sh.assignedOperatorId !== viewerOperatorId;
    var openIssues = issuesArr(state).filter(function (i) { return i.shipmentId === sh.id && i.status === 'OPEN'; });
    var o = org(state, sh.orgId);
    return {
      id: sh.id, state: sh.state, statusLabel: L().label(sh.state), tone: L().tone[sh.state], version: sh.version,
      orgId: sh.orgId, orgName: o.name, market: sh.market, currency: sh.currency, vehicleClass: sh.vehicleClass,
      service: sh.service, source: sh.source, externalOrderId: sh.externalOrderId, reference: sh.reference,
      cargoDescription: sh.cargoDescription, itemUnits: sh.items.reduce(function (a, i) { return a + i.quantity; }, 0),
      pickup: locView(sh.pickupLocationId, masked), dropoff: locView(sh.dropoffLocationId, masked),
      pickupWindowStart: sh.pickupWindowStart, pickupWindowEnd: sh.pickupWindowEnd, dispatchOpenAt: sh.dispatchOpenAt,
      latestDropoffAt: sh.latestDropoffAt, createdAt: sh.createdAt, updatedAt: sh.updatedAt, deliveredAt: sh.deliveredAt || null,
      totalMinor: sh.quoteSnapshot.price.totalMinor, payoutMinor: sh.quoteSnapshot.price.operatorPayoutMinor,
      distance: sh.distance, distanceUnit: sh.distanceUnit,
      operator: sh.assignedOperatorId && L().OPERATOR_ACTIVE.concat(['DELIVERED', 'FAILED']).indexOf(sh.state) >= 0 ? operatorPublic(state.operators[sh.assignedOperatorId]) : null,
      overdue: !!overdue(sh, now), openIssueCount: openIssues.length,
      maxSeverity: openIssues.reduce(function (a, i) { var r = { LOW: 1, MEDIUM: 2, HIGH: 3 }; return Math.max(a, r[i.severity]); }, 0),
      elapsedMs: now - sh.createdAt
    };
  }

  function detail(state, sh, now, session) {
    var role = session.role;
    var s = summary(state, sh, now, role, session.operatorId);
    var masked = role === 'operator' && sh.assignedOperatorId !== session.operatorId;
    s.items = sh.items; s.category = sh.category; s.enclosedRequired = sh.enclosedRequired; s.handling = sh.handling;
    s.quote = { id: sh.quoteId, price: sh.quoteSnapshot.price, policyVersion: sh.quoteSnapshot.policyVersion, routeSource: sh.quoteSnapshot.routeSource, requestHash: sh.quoteSnapshot.requestHash, pickupEtaMin: sh.quoteSnapshot.pickupEtaMin, recommendation: sh.quoteSnapshot.recommendation };
    if (role === 'operator') { delete s.quote.price; s.payout = { amountMinor: sh.quoteSnapshot.price.operatorPayoutMinor, currency: sh.currency }; }
    s.transitMinutes = sh.transitMinutes;
    s.pickupContact = masked ? { name: 'Shown after acceptance', phoneLabel: '•••' } : sh.pickupContact;
    s.dropoffContact = masked ? { name: 'Shown after acceptance', phoneLabel: '•••' } : sh.dropoffContact;
    s.pickupInstructions = masked ? null : sh.pickupInstructions;
    s.dropoffInstructions = masked ? null : sh.dropoffInstructions;
    s.events = (state.events[sh.id] || []).filter(function (e) { return role === 'ops' || e.type.indexOf('offer.') !== 0 || (role === 'operator' && e.payload && e.payload.operatorId === session.operatorId); });
    if (role === 'operator') s.events = s.events.filter(function (e) { return e.type.indexOf('payment.') !== 0; });
    s.proof = state.proofs[sh.id] || null;
    s.pickupConfirmation = sh.pickupConfirmation || null;
    s.issues = issuesArr(state).filter(function (i) { return i.shipmentId === sh.id; });
    var pos = livePosition(state, sh, now);
    s.live = (role === 'business' || role === 'partner') && !sh.assignedOperatorId ? Object.assign({}, pos, { driver: null }) : pos;
    s.tracking = state.tracking[sh.id] || [];
    s.cancelable = L().isPrePickup(sh.state) && role !== 'operator';
    s.correlationId = sh.correlationId;
    if (role !== 'operator') {
      s.payment = state.payments[sh.id] || null;
      s.invoice = state.invoices[sh.id] || null;
    }
    if (role === 'ops') {
      s.offers = offersArr(state).filter(function (o) { return o.shipmentId === sh.id; });
      s.ledger = state.ledger.filter(function (e) { return e.shipmentId === sh.id; });
      s.matchRound = sh.matchRound; s.attempts = Object.keys(sh.triedOperatorIds || {}).length;
      s.request = sh.request;
      if (L().isPrePickup(sh.state) && sh.state !== 'SCHEDULED') {
        var probe = Object.assign({}, sh, { triedOperatorIds: {} });
        var set = candidateSet(state, probe, now, { ignoreTried: true });
        s.eligibleOperators = set.eligible.map(function (e) { return { id: e.operator.id, name: e.operator.name, etaMin: e.etaMin }; });
        s.excludedOperators = set.excluded.filter(function (x) { return state.operators[x.operatorId].market === sh.market; });
      }
    }
    if (role === 'operator' && sh.assignedOperatorId === session.operatorId) s.isMine = true;
    return s;
  }

  // ------------------------------------------------------------------ access control
  function loadShipmentFor(ctx, id) {
    var sh = ctx.state.shipments[id];
    var s = ctx.session;
    var nf = function () { fail(404, 'NOT_FOUND', 'Shipment not found.'); };
    if (!sh) nf();
    if (s.role === 'ops') return sh;
    if (s.role === 'business' || s.role === 'partner') { if (sh.orgId !== s.orgId) nf(); return sh; }
    if (s.role === 'operator') {
      if (sh.assignedOperatorId === s.operatorId) return sh;
      var hasOffer = offersArr(ctx.state).some(function (o) { return o.shipmentId === sh.id && o.operatorId === s.operatorId && o.status === 'PENDING'; });
      if (!hasOffer) nf();
      return sh;
    }
    nf();
  }

  function idempotent(ctx, endpoint, key, payloadHash, fn) {
    if (!key) fail(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required.');
    var scope = (ctx.session.orgId || ctx.session.userId) + '|' + ctx.session.userId + '|' + endpoint + '|' + key;
    var rec = ctx.state.idempotency[scope];
    if (rec) {
      if (rec.requestHash !== payloadHash) fail(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key was already used with a different request.');
      var replay = JSON.parse(JSON.stringify(rec.response));
      replay.body.idempotentReplay = true;
      return replay;
    }
    var res = fn();
    ctx.state.idempotency[scope] = { requestHash: payloadHash, response: res, at: ctx.now };
    return res;
  }

  // ------------------------------------------------------------------ handlers
  var routes = [];
  function route(method, pattern, roles, handler, opts) {
    var keys = [];
    var re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, function (_, k) { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method: method, re: re, keys: keys, roles: roles, handler: handler, pattern: pattern, opts: opts || {} });
  }
  function ok(body, status) { return { status: status || 200, body: body }; }
  function page(list, q) {
    var size = Math.min(100, Math.max(1, parseInt(q.pageSize, 10) || 25));
    var p = Math.max(1, parseInt(q.page, 10) || 1);
    return { items: list.slice((p - 1) * size, p * size), total: list.length, page: p, pageSize: size };
  }

  // ---- demo / session
  route('POST', '/demo/session', null, function (ctx) {
    var u = ctx.state.users[ctx.body.userId];
    if (!u) fail(422, 'UNKNOWN_DEMO_ACCOUNT', 'Choose one of the seeded demo accounts.', 'userId');
    var token = randomToken();
    ctx.state.sessions[util().sha256(token)] = { userId: u.id, createdAt: ctx.now, realCreatedAt: ctx.realNow };
    return ok({ token: token, user: { id: u.id, role: u.role, orgId: u.orgId, operatorId: u.operatorId || null, demoName: u.demoName } }, 201);
  }, { public: true });

  route('GET', '/demo/accounts', null, function (ctx) {
    var st = ctx.state;
    return ok({
      business: Object.keys(st.users).map(function (k) { return st.users[k]; }).filter(function (u) { return u.role === 'business'; }).map(function (u) { var o = st.orgs[u.orgId]; return { userId: u.id, name: u.demoName, title: u.title, orgName: o.name, market: o.market, country: o.country, persona: o.persona }; }),
      operator: operatorsArr(st).map(function (op) { return { userId: op.userId, name: op.name, market: op.market, vehicleClass: op.vehicle.class, online: op.online, qualification: op.qualification, busy: !!op.currentShipmentId, primary: !!op.primary }; }),
      ops: [{ userId: 'u_ops', name: st.users.u_ops.demoName, title: st.users.u_ops.title }]
    });
  }, { public: true });

  route('GET', '/demo/clock', null, function (ctx) {
    var c = ctx.state.clock;
    var nd = nextDue(ctx.state);
    var nextDispatch = shipmentsArr(ctx.state).filter(function (s) { return s.state === 'SCHEDULED'; }).map(function (s) { return s.dispatchOpenAt; }).sort()[0] || null;
    return ok({ now: ctx.now, running: c.running, speed: c.speed, nextDueAt: nd ? nd.at : null, nextDispatchAt: nextDispatch, rev: ctx.state.rev, seededAt: ctx.state.seededAt });
  }, { public: true });

  route('GET', '/me', ['business', 'operator', 'ops', 'partner'], function (ctx) {
    var s = ctx.session, st = ctx.state, out = { user: { id: s.userId, role: s.role, name: s.name, title: st.users[s.userId].title }, permissions: [] };
    if (s.orgId) { var o = st.orgs[s.orgId]; out.org = o; out.market = marketOf(o.market); }
    if (s.operatorId) { var op = st.operators[s.operatorId]; out.operator = op; out.market = marketOf(op.market); }
    out.permissions = { business: ['quote', 'book', 'track', 'cancel_pre_pickup', 'billing'], operator: ['offers', 'jobs', 'earnings'], ops: ['all_markets', 'exceptions', 'reassign', 'refund', 'demo_controls'], partner: ['quote', 'book', 'track'] }[s.role];
    return ok(out);
  });

  // ---- reference data
  route('GET', '/locations', ['business', 'ops', 'partner'], function (ctx) {
    var s = ctx.session, st = ctx.state;
    var list = C().locations.filter(function (l) {
      if (s.role === 'ops') return !ctx.query.market || l.market === ctx.query.market;
      var o = st.orgs[s.orgId];
      return l.market === o.market && (!l.orgId || l.orgId === s.orgId);
    });
    var favs = s.orgId ? (st.favorites[s.orgId] || []) : [];
    return ok({ items: list.map(function (l) { return Object.assign({}, l, { saved: l.orgId === s.orgId, favorite: favs.indexOf(l.id) >= 0 }); }), routes: C().routes });
  });

  route('POST', '/favorites', ['business'], function (ctx) {
    var l = loc(ctx.body.locationId);
    if (!l || l.market !== ctx.state.orgs[ctx.session.orgId].market) fail(422, 'UNKNOWN_LOCATION', 'Unknown location.');
    var arr = ctx.state.favorites[ctx.session.orgId] || (ctx.state.favorites[ctx.session.orgId] = []);
    var i = arr.indexOf(l.id);
    if (ctx.body.favorite && i < 0) arr.push(l.id);
    if (!ctx.body.favorite && i >= 0) arr.splice(i, 1);
    return ok({ favorites: arr });
  });

  route('GET', '/drafts/current', ['business'], function (ctx) {
    return ok({ draft: ctx.state.drafts[ctx.session.orgId] || null });
  });
  route('PUT', '/drafts/current', ['business'], function (ctx) {
    var d = ctx.body.draft;
    if (d && JSON.stringify(d).length > 20000) fail(413, 'TOO_LARGE', 'Draft too large.');
    if (d) ctx.state.drafts[ctx.session.orgId] = { inputs: d, updatedAt: ctx.now };
    else delete ctx.state.drafts[ctx.session.orgId];
    return ok({ saved: true });
  });

  // ---- eligibility + quotes
  route('POST', '/eligibility', ['business', 'ops', 'partner'], function (ctx) {
    var ev = evaluate(ctx, ctx.body);
    return ok({
      recommendation: ev.policy.recommendation, reasons: ev.policy.reasons,
      route: ev.route, vehicles: ev.policy.fits.map(function (f) { return { vehicleClass: f.vehicleClass, fits: f.fits, reasons: f.reasons, utilization: f.utilization, available: availability(ctx.state, ev, f.vehicleClass, ctx.now) }; }),
      normalized: ev.cargo
    });
  });

  route('POST', '/quotes', ['business', 'ops', 'partner'], function (ctx) {
    var st = ctx.state, ev;
    try { ev = evaluate(ctx, ctx.body); }
    catch (e) { throw e; }
    if (ev.policy.recommendation === 'UNSUPPORTED') {
      fail(422, 'UNSUPPORTED_CARGO', ev.policy.reasons[0], 'category', { reasons: ev.policy.reasons });
    }
    var sessionId = nextId(st, 'quoteSession', 'qs_');
    var options = [];
    ev.policy.fits.forEach(function (f) {
      var vc = C().vehicleClasses[f.vehicleClass];
      var opt = { vehicleClass: f.vehicleClass, label: vc.label, fits: f.fits, reasons: f.reasons, utilization: f.utilization, notes: vc.notes };
      if (f.fits) {
        var price = UC.pricing.price(ev.market.id, f.vehicleClass, ev.route.distance, ctx.body.service);
        var av = availability(st, ev, f.vehicleClass, ctx.now);
        var pickupEta = av.bestEtaMin != null ? av.bestEtaMin : null;
        var startAt = ev.win.start || (ctx.now + (pickupEta != null ? pickupEta : 30) * 60000);
        var q = {
          id: nextId(st, 'quote', 'qt_'), sessionId: sessionId, orgId: ev.orgId, market: ev.market.id, currency: ev.market.currency,
          vehicleClass: f.vehicleClass, requestHash: ev.hash, service: ctx.body.service,
          route: { distance: ev.route.distance, unit: ev.route.unit, minutes: ev.route.minutes, source: ev.route.source },
          price: price, pickupEtaMin: pickupEta, available: av,
          deliveryEtaAt: startAt + (C().policy.loadMinutesPerStop * 2 + ev.route.minutes) * 60000,
          createdAt: ctx.now, expiresAt: ctx.now + C().policy.quoteTtlSeconds * 1000, status: 'ACTIVE',
          policyVersion: C().policyVersion, recommendation: ev.policy.recommendation, source: ctx.body.source || 'BUSINESS_PORTAL'
        };
        st.quotes[q.id] = q;
        Object.assign(opt, { quoteId: q.id, price: price, pickupEtaMin: pickupEta, available: av, deliveryEtaAt: q.deliveryEtaAt, expiresAt: q.expiresAt });
      }
      options.push(opt);
    });
    var quotable = options.filter(function (o) { return o.fits; });
    quotable.sort(function (a, b) { return a.price.totalMinor - b.price.totalMinor || C().vehicleOrder.indexOf(a.vehicleClass) - C().vehicleOrder.indexOf(b.vehicleClass); });
    var rec = quotable[0] || null;
    options.forEach(function (o) { o.recommended = !!rec && o.vehicleClass === rec.vehicleClass; });
    st.quoteSessions[sessionId] = { id: sessionId, orgId: ev.orgId, market: ev.market.id, createdAt: ctx.now, valid: quotable.length > 0, recommendation: ev.policy.recommendation, source: ctx.body.source || 'BUSINESS_PORTAL' };
    return ok({
      quoteSessionId: sessionId, recommendation: ev.policy.recommendation, reasons: ev.policy.reasons,
      requestHash: ev.hash, currency: ev.market.currency, route: ev.route, options: options,
      recommendedVehicleClass: rec ? rec.vehicleClass : null, simulated: true,
      disclaimer: 'Simulated quote. Illustrative rates; no real charge.'
    }, 201);
  });

  // ---- shipments
  route('POST', '/shipments', ['business', 'partner'], function (ctx) {
    var st = ctx.state, b = ctx.body || {};
    var payloadHash = util().sha256(util().stable(b));
    return idempotent(ctx, 'POST /shipments', ctx.headers['Idempotency-Key'] || ctx.headers['idempotency-key'], payloadHash, function () {
      var q = st.quotes[b.quoteId];
      if (!q || q.orgId !== ctx.session.orgId) fail(404, 'QUOTE_NOT_FOUND', 'Quote not found. Request a new quote.', 'quoteId');
      if (q.status !== 'ACTIVE') fail(409, 'QUOTE_USED', 'This quote was already used. Request a new quote.', 'quoteId');
      if (ctx.now >= q.expiresAt) fail(409, 'QUOTE_EXPIRED', 'Refresh your quote before booking', 'quoteId', { log: { kind: 'QUOTE_EXPIRED', quoteId: q.id } });
      var req = b.request || {};
      var ev = evaluate(ctx, req);
      if (ev.hash !== q.requestHash) fail(409, 'QUOTE_STALE', 'Price-affecting details changed since this quote. Get a new quote.', 'quoteId', { log: { kind: 'QUOTE_STALE', quoteId: q.id } });
      if (req.service !== q.service) fail(409, 'QUOTE_STALE', 'Service changed since quote.', 'service');
      var pc = req.pickupContact || {}, dc = req.dropoffContact || {};
      if (!String(pc.name || '').trim()) fail(422, 'REQUIRED', 'Pickup contact name is required.', 'pickupContact.name');
      if (!String(dc.name || '').trim()) fail(422, 'REQUIRED', 'Drop-off contact name is required.', 'dropoffContact.name');
      if (req.declarationAccepted !== true) fail(422, 'DECLARATION_REQUIRED', 'Confirm the cargo declaration before booking.', 'declarationAccepted');
      if (q.recommendation === 'PARCEL_REVIEW' && req.parcelAcknowledged !== true) fail(422, 'PARCEL_ACK_REQUIRED', 'Acknowledge that a parcel service may fit better before booking Cargo.', 'parcelAcknowledged');
      var pmId = req.paymentMethodId || st.defaultPaymentMethod[ev.orgId] || 'pm_demo_visa';
      var pm = C().paymentMethods.filter(function (p) { return p.id === pmId; })[0];
      if (!pm) fail(422, 'UNKNOWN_PAYMENT_METHOD', 'Choose a simulated payment method.', 'paymentMethodId');
      if (pm.behavior === 'DECLINE') fail(402, 'PAYMENT_DECLINED', 'The simulated payment hold was declined. Choose another demo payment method. No shipment was created.', 'paymentMethodId', { log: { kind: 'PAYMENT_DECLINED', quoteId: q.id, paymentMethodId: pm.id } });

      var at = ctx.now, P = C().policy;
      var id = 'CGO-' + (1000 + (++st.counters.shipment));
      var scheduled = req.service === 'SCHEDULED';
      var etaMin = q.pickupEtaMin != null ? q.pickupEtaMin : 30;
      var latestPickup = scheduled ? ev.win.end : at + Math.max(etaMin, 20) * 60000 + 30 * 60000;
      var sh = {
        id: id, orgId: ev.orgId, market: ev.market.id, currency: ev.market.currency, quoteId: q.id,
        quoteSnapshot: { price: q.price, routeSource: q.route.source, policyVersion: q.policyVersion, requestHash: q.requestHash, pickupEtaMin: q.pickupEtaMin, recommendation: q.recommendation },
        state: scheduled ? 'SCHEDULED' : 'MATCHING', version: 1,
        source: ctx.session.role === 'partner' ? 'DMS' : (req.source || 'BUSINESS_PORTAL'),
        externalOrderId: req.externalOrderId ? String(req.externalOrderId).slice(0, 60) : null,
        reference: req.reference ? String(req.reference).slice(0, 60) : null,
        service: req.service, pickupLocationId: ev.pick.id, dropoffLocationId: ev.drop.id,
        pickupContact: { name: String(pc.name).slice(0, 80), phoneLabel: String(pc.phoneLabel || 'Demo contact').slice(0, 40) },
        dropoffContact: { name: String(dc.name).slice(0, 80), phoneLabel: String(dc.phoneLabel || 'Demo contact').slice(0, 40) },
        pickupInstructions: String(req.pickupInstructions || '').slice(0, 300), dropoffInstructions: String(req.dropoffInstructions || '').slice(0, 300),
        items: ev.cargo.items, category: ev.cargo.category, enclosedRequired: ev.cargo.enclosedRequired, handling: ev.cargo.handling,
        cargoDescription: String(req.cargoDescription || ev.cargo.items.map(function (i) { return i.quantity + '× ' + i.description; }).join(', ')).slice(0, 200),
        vehicleClass: q.vehicleClass, distance: q.route.distance, distanceUnit: q.route.unit, transitMinutes: q.route.minutes,
        pickupWindowStart: ev.win.start, pickupWindowEnd: ev.win.end,
        dispatchOpenAt: scheduled ? ev.win.start - P.dispatchOpenMinutesBefore * 60000 : null,
        latestPickupAt: latestPickup,
        latestDropoffAt: latestPickup + (q.route.minutes + P.loadMinutesPerStop * 2 + P.slaBufferMinutes) * 60000,
        createdAt: at, updatedAt: at, createdBy: ctx.session.userId, paymentMethodId: pm.id,
        correlationId: ctx.correlationId, matchRound: 0, triedOperatorIds: {}, assignedOperatorId: null,
        request: { pickupLocationId: req.pickupLocationId, dropoffLocationId: req.dropoffLocationId, service: req.service, items: req.items, category: req.category, enclosedRequired: !!req.enclosedRequired, handling: req.handling, reference: req.reference, cargoDescription: req.cargoDescription, pickupContact: sh_pc(pc), dropoffContact: sh_pc(dc), pickupInstructions: req.pickupInstructions, dropoffInstructions: req.dropoffInstructions }
      };
      st.shipments[id] = sh;
      q.status = 'USED'; q.usedBy = id;
      emit(st, sh, 'shipment.created', { from: null, to: sh.state, actor: actorOf(ctx), source: sh.source, at: at, payload: { quoteId: q.id, vehicleClass: q.vehicleClass, totalMinor: q.price.totalMinor, currency: sh.currency }, notify: scheduled ? 'Shipment scheduled. Matching opens ' + P.dispatchOpenMinutesBefore + ' min before pickup.' : null });
      st.payments[id] = { shipmentId: id, holdMinor: q.price.totalMinor, currency: sh.currency, status: 'HELD', heldAt: at, paymentMethodId: pm.id, demoProviderRef: 'mockpay_' + id.toLowerCase() };
      emit(st, sh, 'payment.held', { at: at, payload: { amountMinor: q.price.totalMinor, currency: sh.currency, provider: 'mock' } });
      if (!scheduled) { sh.matchRound = 1; sh.matchingStartedAt = at; sh.lastMatchingStartedAt = at; runMatching(st, sh, at); }
      return ok({ shipment: summary(st, st.shipments[id], ctx.now, ctx.session.role) }, 201);
    });
  });
  function sh_pc(c) { return { name: c.name, phoneLabel: c.phoneLabel }; }

  route('GET', '/shipments', ['business', 'operator', 'ops', 'partner'], function (ctx) {
    var s = ctx.session, st = ctx.state, q = ctx.query;
    var list = shipmentsArr(st).filter(function (sh) {
      if (s.role === 'business' || s.role === 'partner') return sh.orgId === s.orgId;
      if (s.role === 'operator') return sh.assignedOperatorId === s.operatorId;
      return true;
    });
    if (q.status) { var sts = q.status.split(','); list = list.filter(function (sh) { return sts.indexOf(sh.state) >= 0; }); }
    if (q.active === 'true') list = list.filter(function (sh) { return !L().isTerminal(sh.state); });
    if (q.active === 'false') list = list.filter(function (sh) { return L().isTerminal(sh.state); });
    if (q.market) list = list.filter(function (sh) { return sh.market === q.market; });
    if (q.vehicleClass) list = list.filter(function (sh) { return sh.vehicleClass === q.vehicleClass; });
    if (q.orgId) list = list.filter(function (sh) { return sh.orgId === q.orgId; });
    if (q.date) list = list.filter(function (sh) { return util().time.localDateKey(sh.pickupWindowStart || sh.createdAt, marketOf(sh.market).timezone) === q.date; });
    if (q.q) { var needle = q.q.toLowerCase(); list = list.filter(function (sh) { return [sh.id, sh.reference, sh.externalOrderId, sh.cargoDescription].join(' ').toLowerCase().indexOf(needle) >= 0; }); }
    if (q.issues === 'open') list = list.filter(function (sh) { return issuesArr(st).some(function (i) { return i.shipmentId === sh.id && i.status === 'OPEN'; }); });
    var views = list.map(function (sh) { return summary(st, sh, ctx.now, s.role, s.operatorId); });
    if (q.severity) views = views.filter(function (v) { return v.maxSeverity >= ({ LOW: 1, MEDIUM: 2, HIGH: 3 })[q.severity]; });
    views.sort(function (a, b) { return b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1); });
    return ok(page(views, q));
  });

  route('GET', '/shipments/:id', ['business', 'operator', 'ops', 'partner'], function (ctx) {
    var sh = loadShipmentFor(ctx, ctx.params.id);
    return ok(detail(ctx.state, sh, ctx.now, ctx.session));
  });

  route('GET', '/shipments/:id/events', ['business', 'operator', 'ops', 'partner'], function (ctx) {
    var sh = loadShipmentFor(ctx, ctx.params.id);
    return ok({ items: detail(ctx.state, sh, ctx.now, ctx.session).events });
  });

  route('POST', '/shipments/:id/cancel', ['business', 'ops', 'partner'], function (ctx) {
    var sh = loadShipmentFor(ctx, ctx.params.id);
    if (ctx.body.expectedVersion != null && ctx.body.expectedVersion !== sh.version) fail(409, 'VERSION_CONFLICT', 'This shipment changed. Review the latest status and try again.');
    cancelShipment(ctx.state, sh, ctx.now, actorOf(ctx), ctx.body.reason || 'Cancelled by ' + ctx.session.role, ctx.session.role === 'ops' ? 'OPS_CONSOLE' : 'BUSINESS_PORTAL');
    return ok({ shipment: summary(ctx.state, sh, ctx.now, ctx.session.role) });
  });

  route('POST', '/shipments/:id/issues', ['business', 'operator', 'ops'], function (ctx) {
    var sh = loadShipmentFor(ctx, ctx.params.id);
    if (ctx.session.role === 'operator' && sh.assignedOperatorId !== ctx.session.operatorId) fail(403, 'FORBIDDEN', 'Only the assigned operator can report issues.');
    var cat = ctx.body.category;
    if (!C().issueCategories.some(function (c) { return c.id === cat; })) fail(422, 'INVALID_CATEGORY', 'Choose an issue reason.', 'category');
    var issue = openIssue(ctx.state, sh, cat, String(ctx.body.detail || '').slice(0, 500), actorOf(ctx), ctx.now);
    return ok({ issue: issue }, 201);
  });

  // ---- operator
  function myOperator(ctx) { var op = ctx.state.operators[ctx.session.operatorId]; if (!op) fail(403, 'FORBIDDEN', 'No operator profile.'); return op; }

  route('GET', '/operator/me', ['operator'], function (ctx) {
    var op = myOperator(ctx), st = ctx.state;
    var m = marketOf(op.market), today = util().time.localDateKey(ctx.now, m.timezone);
    var earnedToday = st.ledger.filter(function (e) { return e.operatorId === op.id && e.account === 'operator_payable' && util().time.localDateKey(e.at, m.timezone) === today; })
      .reduce(function (a, e) { return a + (e.direction === 'CREDIT' ? e.amountMinor : -e.amountMinor); }, 0);
    var jobsToday = st.ledger.filter(function (e) { return e.operatorId === op.id && e.type === 'CAPTURE' && util().time.localDateKey(e.at, m.timezone) === today; }).length;
    return ok({ operator: op, vehicleClass: C().vehicleClasses[op.vehicle.class], readiness: readiness(st, op, ctx.now), currentShipmentId: op.currentShipmentId, earnedTodayMinor: earnedToday, jobsToday: jobsToday, currency: m.currency, shiftEndAt: shiftEndMs(st, op, ctx.now) });
  });

  route('GET', '/operator/availability', ['operator'], function (ctx) {
    var op = myOperator(ctx);
    return ok({ online: op.online, shiftEndLocal: op.shiftEndLocal, readiness: readiness(ctx.state, op, ctx.now) });
  });
  route('POST', '/operator/availability', ['operator'], function (ctx) {
    var op = myOperator(ctx), b = ctx.body;
    if (b.online != null) {
      if (!b.online) {
        offersArr(ctx.state).forEach(function (o) {
          if (o.operatorId === op.id && o.status === 'PENDING') {
            o.status = 'DECLINED'; o.respondedAt = ctx.now;
            var sh = ctx.state.shipments[o.shipmentId];
            emit(ctx.state, sh, 'offer.declined', { at: ctx.now, actor: actorOf(ctx), reason: 'Operator went offline', payload: { offerId: o.id, operatorId: op.id } });
            op.online = false; runMatching(ctx.state, sh, ctx.now);
          }
        });
      }
      op.online = !!b.online;
    }
    if (b.shiftEndLocal != null) {
      if (!/^\d{2}:\d{2}$/.test(b.shiftEndLocal)) fail(422, 'INVALID_TIME', 'Use HH:MM.', 'shiftEndLocal');
      op.shiftEndLocal = b.shiftEndLocal;
    }
    return ok({ online: op.online, shiftEndLocal: op.shiftEndLocal, readiness: readiness(ctx.state, op, ctx.now) });
  });

  route('GET', '/operator/offers', ['operator'], function (ctx) {
    var op = myOperator(ctx), st = ctx.state;
    var list = offersArr(st).filter(function (o) { return o.operatorId === op.id && o.status === 'PENDING' && o.expiresAt > ctx.now; }).map(function (o) {
      var sh = st.shipments[o.shipmentId];
      return Object.assign({}, o, { secondsLeft: Math.max(0, Math.ceil((o.expiresAt - ctx.now) / 1000)), shipment: detail(st, sh, ctx.now, ctx.session) });
    });
    return ok({ items: list });
  });

  route('GET', '/operator/offers/:id', ['operator'], function (ctx) {
    var o = ctx.state.offers[ctx.params.id];
    if (!o || o.operatorId !== ctx.session.operatorId) fail(404, 'NOT_FOUND', 'Offer not found.');
    var sh = ctx.state.shipments[o.shipmentId];
    var view = Object.assign({}, o, { secondsLeft: Math.max(0, Math.ceil((o.expiresAt - ctx.now) / 1000)) });
    view.shipment = o.status === 'PENDING' || sh.assignedOperatorId === ctx.session.operatorId ? detail(ctx.state, sh, ctx.now, ctx.session) : { id: sh.id, statusLabel: 'No longer available' };
    return ok(view);
  });

  route('POST', '/offers/:id/accept', ['operator'], function (ctx) {
    var st = ctx.state, o = st.offers[ctx.params.id], op = myOperator(ctx);
    if (!o || o.operatorId !== op.id) fail(404, 'NOT_FOUND', 'Offer not found.');
    if (o.status === 'ACCEPTED') fail(409, 'ALREADY_ACCEPTED', 'You already accepted this offer.');
    if (o.status !== 'PENDING') fail(409, 'OFFER_NOT_ACTIVE', 'This offer is no longer available (' + o.status.toLowerCase() + ').');
    if (ctx.now >= o.expiresAt) fail(409, 'OFFER_EXPIRED', 'This offer expired.');
    var sh = st.shipments[o.shipmentId];
    if (sh.state !== 'MATCHING') fail(409, 'SHIPMENT_NOT_MATCHING', 'This shipment is no longer looking for an operator.');
    // Re-verify eligibility inside the transaction (atomic claim).
    var probe = Object.assign({}, sh, { triedOperatorIds: {} });
    var set = candidateSet(st, probe, ctx.now, { ignoreTried: true, exceptOfferId: o.id });
    if (!set.eligible.some(function (e) { return e.operator.id === op.id; })) {
      var why = (set.excluded.filter(function (x) { return x.operatorId === op.id; })[0] || { reasons: ['Not eligible'] }).reasons.join('; ');
      fail(409, 'OPERATOR_NOT_ELIGIBLE', 'You can\'t accept this job right now: ' + why + '.');
    }
    acceptOfferInternal(st, o, op, ctx.now, actorOf(ctx));
    return ok({ shipment: detail(st, sh, ctx.now, ctx.session) });
  });

  route('POST', '/offers/:id/decline', ['operator'], function (ctx) {
    var st = ctx.state, o = st.offers[ctx.params.id];
    if (!o || o.operatorId !== ctx.session.operatorId) fail(404, 'NOT_FOUND', 'Offer not found.');
    if (o.status !== 'PENDING') fail(409, 'OFFER_NOT_ACTIVE', 'This offer is no longer active.');
    o.status = 'DECLINED'; o.respondedAt = ctx.now; o.declineReason = String(ctx.body.reason || '').slice(0, 120);
    var sh = st.shipments[o.shipmentId];
    emit(st, sh, 'offer.declined', { at: ctx.now, actor: actorOf(ctx), reason: o.declineReason || 'Declined', payload: { offerId: o.id, operatorId: o.operatorId } });
    runMatching(st, sh, ctx.now);
    return ok({ declined: true });
  });

  route('POST', '/shipments/:id/commands', ['operator'], function (ctx) {
    var st = ctx.state, b = ctx.body, sh = loadShipmentFor(ctx, ctx.params.id), op = myOperator(ctx);
    if (sh.assignedOperatorId !== op.id) fail(403, 'FORBIDDEN', 'Only the assigned operator can update this job.');
    if (!b.commandId) fail(400, 'COMMAND_ID_REQUIRED', 'commandId is required.');
    var seen = (st.commandIds[sh.id] = st.commandIds[sh.id] || {});
    if (seen[b.commandId]) return JSON.parse(JSON.stringify(seen[b.commandId]));
    var spec = L().operatorCommands[b.action];
    if (!spec) fail(422, 'UNKNOWN_ACTION', 'Unknown action.');
    if (b.expectedVersion !== sh.version) fail(409, 'VERSION_CONFLICT', 'This job changed (now ' + L().label(sh.state) + '). Refresh and try again.');
    if (sh.state !== spec[0]) fail(409, 'OUT_OF_SEQUENCE', 'That step isn\'t available while the job is "' + L().label(sh.state) + '".');
    if (b.parkedConfirmed !== true) fail(422, 'PARKED_REQUIRED', 'Confirm you are parked / stopped before updating status.', 'parkedConfirmed');
    var at = ctx.now, actor = actorOf(ctx), p = loc(sh.pickupLocationId), d = loc(sh.dropoffLocationId);
    var payload = {};
    switch (b.action) {
      case 'START_PICKUP':
        sh.enRouteStartedAt = at; sh.startPos = { x: op.x, y: op.y }; sh.pickupEtaMin = UC.pricing.etaMinutes(op, p, sh.market);
        payload.pickupEtaMin = sh.pickupEtaMin; break;
      case 'ARRIVE_PICKUP':
        op.x = p.x; op.y = p.y; sh.arrivedPickupAt = at; break;
      case 'CONFIRM_PICKUP':
        var ck = b.checklist || {};
        var expected = sh.items.reduce(function (a, i) { return a + i.quantity; }, 0);
        if (Number(ck.itemCount) !== expected) fail(422, 'ITEM_COUNT_MISMATCH', 'Item count must match the order (' + expected + '). If it doesn\'t, report a mismatch instead.', 'checklist.itemCount');
        if (!ck.conditionOk || !ck.securedForTransport || !ck.withinVehicleLimits) fail(422, 'CHECKLIST_INCOMPLETE', 'Complete the pickup checklist, or report an issue instead.', 'checklist');
        sh.pickupConfirmation = { itemCount: expected, conditionOk: true, securedForTransport: true, withinVehicleLimits: true, photoAssetId: ck.photoAssetId || null, at: at };
        sh.pickedUpAt = at; payload.itemCount = expected; break;
      case 'START_TRANSIT':
        sh.transitStartedAt = at; break;
      case 'ARRIVE_DROPOFF':
        op.x = d.x; op.y = d.y; sh.arrivedDropoffAt = at; break;
      case 'COMPLETE_DELIVERY':
        var pr = b.proof || {};
        if (!String(pr.recipientName || '').trim()) fail(422, 'PROOF_REQUIRED', 'Enter the recipient\'s name.', 'proof.recipientName');
        if (pr.type !== 'SIGNATURE' && pr.type !== 'PHOTO') fail(422, 'PROOF_REQUIRED', 'Choose a proof type.', 'proof.type');
        if (pr.type === 'SIGNATURE' && pr.signatureAcknowledged !== true) fail(422, 'PROOF_REQUIRED', 'Recipient must acknowledge the synthetic signature.', 'proof.signatureAcknowledged');
        if (pr.type === 'PHOTO' && !C().proofAssets.some(function (a) { return a.id === pr.assetId && a.id !== 'proof_none'; })) fail(422, 'PROOF_REQUIRED', 'Choose a demo proof photo.', 'proof.assetId');
        if (!pr.itemsHandedOver) fail(422, 'PROOF_REQUIRED', 'Confirm all items were handed over.', 'proof.itemsHandedOver');
        st.proofs[sh.id] = { shipmentId: sh.id, type: pr.type, recipientName: String(pr.recipientName).slice(0, 80), signatureAcknowledged: !!pr.signatureAcknowledged, fixtureAssetId: pr.type === 'PHOTO' ? pr.assetId : null, checklist: { itemsHandedOver: true }, at: at, simulated: true };
        sh.deliveredAt = at; break;
    }
    transition(st, sh, spec[1], { at: at, actor: actor, source: 'OPERATOR_APP', payload: payload });
    var xy = livePosition(st, sh, at).driver || { x: op.x, y: op.y };
    trackPoint(st, sh, at, xy, 0, spec[1]);
    if (b.action === 'COMPLETE_DELIVERY') { settleDelivery(st, sh, at); releaseOperator(st, sh); resolveIssues(st, sh, 'MISSED_SLA', 'Delivered (late)', at); }
    var res = ok({ shipment: detail(st, sh, at, ctx.session) });
    seen[b.commandId] = res;
    return res;
  });

  route('GET', '/operator/earnings', ['operator'], function (ctx) {
    var op = myOperator(ctx), st = ctx.state, m = marketOf(op.market);
    var today = util().time.localDateKey(ctx.now, m.timezone);
    var entries = st.ledger.filter(function (e) { return e.operatorId === op.id && e.account === 'operator_payable'; }).map(function (e) {
      var sh = st.shipments[e.shipmentId];
      return { id: e.id, shipmentId: e.shipmentId, type: e.type, amountMinor: e.direction === 'CREDIT' ? e.amountMinor : -e.amountMinor, currency: e.currency, at: e.at, route: loc(sh.pickupLocationId).label + ' → ' + loc(sh.dropoffLocationId).label, day: util().time.localDateKey(e.at, m.timezone) };
    }).sort(function (a, b) { return b.at - a.at; });
    var byDay = {};
    entries.forEach(function (e) { (byDay[e.day] = byDay[e.day] || { day: e.day, totalMinor: 0, jobs: 0 }); byDay[e.day].totalMinor += e.amountMinor; if (e.type === 'CAPTURE') byDay[e.day].jobs++; });
    var payouts = Object.keys(byDay).sort().reverse().map(function (k) { var p = byDay[k]; p.status = k < today ? 'PAID_SIMULATED' : 'PENDING_SIMULATED'; p.reference = 'payout_demo_' + op.id + '_' + k.replace(/-/g, ''); return p; });
    var total = entries.reduce(function (a, e) { return a + e.amountMinor; }, 0);
    return ok({ currency: m.currency, totalMinor: total, entries: entries, payouts: payouts, note: 'Simulated earnings. No real payouts or banking data.' });
  });

  // ---- notifications
  route('GET', '/notifications', ['business'], function (ctx) {
    var list = ctx.state.notifications.filter(function (n) { return n.orgId === ctx.session.orgId; }).slice(-30).reverse();
    return ok({ items: list, unread: list.filter(function (n) { return !n.readAt; }).length });
  });
  route('POST', '/notifications/read', ['business'], function (ctx) {
    ctx.state.notifications.forEach(function (n) { if (n.orgId === ctx.session.orgId && !n.readAt) n.readAt = ctx.now; });
    return ok({ ok: true });
  });

  // ---- billing
  route('GET', '/billing/invoices', ['business', 'ops', 'partner'], function (ctx) {
    var st = ctx.state;
    var list = Object.keys(st.invoices).map(function (k) { return st.invoices[k]; }).filter(function (i) { return ctx.session.role === 'ops' || i.orgId === ctx.session.orgId; });
    list = list.map(function (i) { var p = st.payments[i.shipmentId]; return Object.assign({}, i, { paymentStatus: p.status, refundedMinor: p.refundedMinor || 0 }); });
    list.sort(function (a, b) { return b.issuedAt - a.issuedAt; });
    return ok(page(list, ctx.query));
  });
  route('GET', '/billing/invoices/:id', ['business', 'ops', 'partner'], function (ctx) {
    var st = ctx.state;
    var inv = Object.keys(st.invoices).map(function (k) { return st.invoices[k]; }).filter(function (i) { return i.id === ctx.params.id || i.number === ctx.params.id; })[0];
    if (!inv || (ctx.session.role !== 'ops' && inv.orgId !== ctx.session.orgId)) fail(404, 'NOT_FOUND', 'Invoice not found.');
    var sh = st.shipments[inv.shipmentId];
    return ok(Object.assign({}, inv, { payment: st.payments[inv.shipmentId], proof: st.proofs[inv.shipmentId] || null, deliveredAt: sh.deliveredAt, org: st.orgs[inv.orgId] }));
  });
  route('GET', '/billing/payments', ['business'], function (ctx) {
    var st = ctx.state;
    var list = Object.keys(st.payments).map(function (k) { return st.payments[k]; }).filter(function (p) { return st.shipments[p.shipmentId].orgId === ctx.session.orgId; })
      .map(function (p) { return Object.assign({}, p, { shipmentState: st.shipments[p.shipmentId].state }); }).sort(function (a, b) { return b.heldAt - a.heldAt; });
    return ok({ items: list });
  });
  route('GET', '/billing/methods', ['business'], function (ctx) {
    return ok({ items: C().paymentMethods, defaultId: ctx.state.defaultPaymentMethod[ctx.session.orgId] || 'pm_demo_visa' });
  });
  route('POST', '/billing/methods/default', ['business'], function (ctx) {
    if (!C().paymentMethods.some(function (p) { return p.id === ctx.body.paymentMethodId; })) fail(422, 'UNKNOWN_PAYMENT_METHOD', 'Unknown method.');
    ctx.state.defaultPaymentMethod[ctx.session.orgId] = ctx.body.paymentMethodId;
    return ok({ defaultId: ctx.body.paymentMethodId });
  });

  route('GET', '/business/profile', ['business'], function (ctx) {
    var st = ctx.state, o = st.orgs[ctx.session.orgId];
    return ok({ org: o, user: st.users[ctx.session.userId], preferences: st.preferences[o.id] || { inApp: true, emailMock: false, smsMock: false }, savedLocations: C().locations.filter(function (l) { return l.orgId === o.id; }), favorites: st.favorites[o.id] || [] });
  });
  route('POST', '/business/profile', ['business'], function (ctx) {
    var p = ctx.body.preferences || {};
    ctx.state.preferences[ctx.session.orgId] = { inApp: true, emailMock: !!p.emailMock, smsMock: !!p.smsMock };
    return ok({ preferences: ctx.state.preferences[ctx.session.orgId] });
  });

  // ---- ops
  route('GET', '/ops/operators', ['ops'], function (ctx) {
    var st = ctx.state, q = ctx.query;
    var list = operatorsArr(st).filter(function (op) { return (!q.market || op.market === q.market) && (!q.vehicleClass || op.vehicle.class === q.vehicleClass); }).map(function (op) {
      var pending = offersArr(st).filter(function (o) { return o.operatorId === op.id && o.status === 'PENDING'; })[0];
      return Object.assign({}, op, { readiness: readiness(st, op, ctx.now), pendingOfferShipmentId: pending ? pending.shipmentId : null, shiftEndAt: shiftEndMs(st, op, ctx.now) });
    });
    return ok({ items: list });
  });

  route('POST', '/ops/operators/:id', ['ops'], function (ctx) {
    var st = ctx.state, op = st.operators[ctx.params.id], b = ctx.body;
    if (!op) fail(404, 'NOT_FOUND', 'Operator not found.');
    var changes = {};
    if (b.online != null) { changes.online = [op.online, !!b.online]; op.online = !!b.online; }
    if (b.qualification != null) {
      if (['VERIFIED', 'PENDING', 'EXPIRED'].indexOf(b.qualification) < 0) fail(422, 'INVALID', 'Invalid qualification.');
      changes.qualification = [op.qualification, b.qualification]; op.qualification = b.qualification;
    }
    if (b.vehicleActive != null) { changes.vehicleActive = [op.vehicleActive, !!b.vehicleActive]; op.vehicleActive = !!b.vehicleActive; }
    if (!String(b.reason || '').trim()) fail(422, 'REASON_REQUIRED', 'Give a reason for the audit log.', 'reason');
    st.audit.unshift({ id: nextId(st, 'audit', 'aud_'), at: ctx.now, actor: actorOf(ctx), target: op.id, changes: changes, reason: String(b.reason).slice(0, 200) });
    // Pending offers to a now-ineligible operator are withdrawn.
    offersArr(st).forEach(function (o) {
      if (o.operatorId === op.id && o.status === 'PENDING' && (!op.online || op.qualification !== 'VERIFIED' || !op.vehicleActive)) {
        o.status = 'CANCELLED'; o.respondedAt = ctx.now;
        var sh = st.shipments[o.shipmentId];
        emit(st, sh, 'offer.withdrawn', { at: ctx.now, actor: actorOf(ctx), reason: 'Operator no longer eligible', payload: { offerId: o.id, operatorId: op.id } });
        runMatching(st, sh, ctx.now);
      }
    });
    return ok({ operator: op });
  });

  route('GET', '/ops/audit', ['ops'], function (ctx) { return ok({ items: ctx.state.audit.slice(0, 100) }); });

  route('GET', '/ops/exceptions', ['ops'], function (ctx) {
    var st = ctx.state, q = ctx.query;
    var issues = issuesArr(st).filter(function (i) { return (q.status ? i.status === q.status : i.status === 'OPEN') && (!q.market || i.market === q.market); })
      .map(function (i) { var sh = st.shipments[i.shipmentId]; return Object.assign({}, i, { shipmentState: sh.state, orgName: st.orgs[sh.orgId].name }); })
      .sort(function (a, b) { var r = { HIGH: 3, MEDIUM: 2, LOW: 1 }; return r[b.severity] - r[a.severity] || b.createdAt - a.createdAt; });
    var bookingErrors = st.bookingErrors.filter(function (e) { return !e.acknowledged && (!q.market || e.market === q.market); }).slice().reverse();
    return ok({ issues: issues, bookingErrors: bookingErrors });
  });

  route('POST', '/ops/booking-errors/:id/ack', ['ops'], function (ctx) {
    var e = ctx.state.bookingErrors.filter(function (x) { return x.id === ctx.params.id; })[0];
    if (!e) fail(404, 'NOT_FOUND', 'Not found.');
    e.acknowledged = true; e.acknowledgedAt = ctx.now; e.note = String(ctx.body.note || 'Reviewed').slice(0, 200);
    return ok({ bookingError: e });
  });

  route('POST', '/ops/shipments/:id/actions', ['ops'], function (ctx) {
    var st = ctx.state, b = ctx.body, sh = loadShipmentFor(ctx, ctx.params.id), at = ctx.now, actor = actorOf(ctx);
    if (b.expectedVersion != null && b.expectedVersion !== sh.version) fail(409, 'VERSION_CONFLICT', 'Shipment changed since you loaded it. Refresh and retry.');
    var reason = String(b.reason || '').trim().slice(0, 300);
    var needReason = ['REASSIGN_PRE_PICKUP', 'CANCEL_PRE_PICKUP', 'MARK_FAILED', 'RESOLVE_ISSUE', 'FULL_REFUND', 'RESOLVE_FAILED_PAYMENT'];
    if (needReason.indexOf(b.action) >= 0 && !reason) fail(422, 'REASON_REQUIRED', 'A reason is required for this action.', 'reason');
    switch (b.action) {
      case 'RETRY_MATCHING':
        if (sh.state === 'NEEDS_OPERATOR') startMatching(st, sh, at, actor, reason || 'Ops retry');
        else if (sh.state === 'MATCHING' && !offersArr(st).some(function (o) { return o.shipmentId === sh.id && o.status === 'PENDING'; })) { sh.triedOperatorIds = {}; runMatching(st, sh, at); }
        else fail(409, 'INVALID_ACTION', 'Retry is only available while a shipment needs an operator.');
        break;
      case 'REASSIGN_PRE_PICKUP':
        if (['ASSIGNED', 'EN_ROUTE_PICKUP', 'ARRIVED_PICKUP'].indexOf(sh.state) < 0) fail(409, 'INVALID_ACTION', 'Reassignment is only allowed after assignment and before pickup.');
        var prev = sh.assignedOperatorId;
        if (b.operatorId) {
          if (b.operatorId === prev) fail(422, 'INELIGIBLE_OPERATOR', 'Choose a different operator.', 'operatorId');
          var probe = Object.assign({}, sh, { triedOperatorIds: {} });
          var setR = candidateSet(st, probe, at, { ignoreTried: true });
          if (!setR.eligible.some(function (e) { return e.operator.id === b.operatorId; })) {
            var ex = setR.excluded.filter(function (x) { return x.operatorId === b.operatorId; })[0];
            fail(422, 'INELIGIBLE_OPERATOR', 'Cannot assign: ' + (ex ? ex.reasons.join('; ') : 'operator not eligible') + '. Ops cannot force an ineligible assignment.', 'operatorId');
          }
        }
        releaseOperator(st, sh);
        sh.assignedOperatorId = null; sh.enRouteStartedAt = null; sh.startPos = null;
        emit(st, sh, 'operator.reassigned', { at: at, actor: actor, reason: reason, payload: { previousOperatorId: prev, targetOperatorId: b.operatorId || null } });
        sh.matchRound += 1; sh.triedOperatorIds = {}; sh.triedOperatorIds[prev] = true;
        sh.lastMatchingStartedAt = at;
        transition(st, sh, 'MATCHING', { at: at, actor: actor, reason: 'Reassignment: ' + reason });
        if (b.operatorId) {
          var target = setR.eligible.filter(function (e) { return e.operator.id === b.operatorId; })[0];
          var offer = { id: nextId(st, 'offer', 'ofr_'), shipmentId: sh.id, operatorId: target.operator.id, status: 'PENDING', createdAt: at, expiresAt: at + C().policy.offerTtlSeconds * 1000, attemptNumber: 1, matchRound: sh.matchRound, etaMin: target.etaMin, payoutMinor: sh.quoteSnapshot.price.operatorPayoutMinor, currency: sh.currency, rank: { etaMin: target.etaMin, manual: true } };
          st.offers[offer.id] = offer; sh.triedOperatorIds[target.operator.id] = true;
          emit(st, sh, 'offer.sent', { at: at, actor: actor, reason: 'Ops-directed offer (operator must still accept)', payload: { offerId: offer.id, operatorId: target.operator.id, attempt: 1, expiresAt: offer.expiresAt } });
        } else runMatching(st, sh, at);
        break;
      case 'CANCEL_PRE_PICKUP':
        cancelShipment(st, sh, at, actor, reason, 'OPS_CONSOLE'); break;
      case 'MARK_FAILED':
        if (L().IN_POSSESSION.indexOf(sh.state) < 0) fail(409, 'INVALID_ACTION', 'Mark failed is only for jobs after pickup. Cancel pre-pickup jobs instead.');
        sh.failedAt = at; sh.failReason = reason;
        transition(st, sh, 'FAILED', { at: at, actor: actor, source: 'OPS_CONSOLE', reason: reason });
        releaseOperator(st, sh);
        var pay = st.payments[sh.id];
        if (pay.status === 'HELD') { pay.status = 'MANUAL_REVIEW'; emit(st, sh, 'payment.manual_review', { at: at, actor: actor, reason: 'Failed after pickup — no automatic capture or release' }); }
        break;
      case 'RESOLVE_ISSUE':
        var iss = st.issues[b.issueId];
        if (!iss || iss.shipmentId !== sh.id) fail(404, 'NOT_FOUND', 'Issue not found.');
        if (iss.status !== 'OPEN') fail(409, 'ALREADY_RESOLVED', 'Issue already resolved.');
        iss.status = 'RESOLVED'; iss.resolvedAt = at; iss.resolution = reason; iss.resolvedBy = actor;
        emit(st, sh, 'issue.resolved', { at: at, actor: actor, reason: reason, payload: { issueId: iss.id } });
        break;
      case 'FULL_REFUND':
        if (sh.state !== 'DELIVERED') fail(409, 'INVALID_ACTION', 'Refunds apply to delivered shipments only.');
        var p2 = st.payments[sh.id];
        if (p2.status === 'REFUNDED') fail(409, 'ALREADY_REFUNDED', 'This shipment was already fully refunded.');
        if (p2.status !== 'CAPTURED') fail(409, 'PAYMENT_STATE', 'Payment is not captured.');
        var price = sh.quoteSnapshot.price;
        postLedger(st, sh, 'REFUND', [
          { account: 'customer_receivable', direction: 'CREDIT', amountMinor: price.totalMinor },
          { account: 'platform_fee_revenue', direction: 'DEBIT', amountMinor: price.platformFeeMinor },
          { account: 'operator_payable', direction: 'DEBIT', amountMinor: price.operatorPayoutMinor, operatorId: sh.assignedOperatorId }
        ], at);
        p2.status = 'REFUNDED'; p2.refundedAt = at; p2.refundedMinor = price.totalMinor; p2.refundReason = reason;
        emit(st, sh, 'payment.refunded', { at: at, actor: actor, reason: reason, payload: { amountMinor: price.totalMinor, model: 'Full refund; fee and payout reversed (demo model)' }, notify: 'A full refund adjustment was posted (simulated).' });
        break;
      case 'RESOLVE_FAILED_PAYMENT':
        var p3 = st.payments[sh.id];
        if (sh.state !== 'FAILED' || p3.status !== 'MANUAL_REVIEW') fail(409, 'INVALID_ACTION', 'Only failed jobs with payment in manual review can be resolved.');
        if (b.resolution === 'RELEASE') { p3.status = 'RELEASED'; p3.releasedAt = at; emit(st, sh, 'payment.released', { at: at, actor: actor, reason: reason }); }
        else if (b.resolution === 'ESCALATE') { p3.status = 'ESCALATED'; emit(st, sh, 'payment.escalated', { at: at, actor: actor, reason: reason }); }
        else fail(422, 'INVALID_RESOLUTION', 'Choose RELEASE or ESCALATE.', 'resolution');
        break;
      default: fail(422, 'UNKNOWN_ACTION', 'Unknown ops action.');
    }
    return ok({ shipment: detail(st, sh, at, ctx.session) });
  });

  // ---- metrics & analytics (computed from persisted records)
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); var m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function pct(a, p) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; }

  route('GET', '/ops/metrics', ['ops'], function (ctx) {
    var st = ctx.state, q = ctx.query, now = ctx.now;
    var markets = q.market ? [q.market] : Object.keys(C().markets);
    var out = { generatedAt: now, label: 'Demo analytics — fictional fixture data', markets: {} };
    markets.forEach(function (mid) {
      var m = marketOf(mid), tz = m.timezone, today = util().time.localDateKey(now, tz);
      var dateKey = q.date === 'all' ? null : (q.date || null);
      var inDate = function (ms) { return !dateKey || util().time.localDateKey(ms, tz) === dateKey; };
      var ships = shipmentsArr(st).filter(function (s) { return s.market === mid; });
      var shipsD = ships.filter(function (s) { return inDate(s.createdAt); });
      var ops = operatorsArr(st).filter(function (o) { return o.market === mid; });
      var supply = {};
      C().vehicleOrder.forEach(function (vc) {
        var cls = ops.filter(function (o) { return o.vehicle.class === vc; });
        var onlineElig = cls.filter(function (o) { return o.online && o.qualification === 'VERIFIED' && o.vehicleActive; });
        supply[vc] = { total: cls.length, onlineEligible: onlineElig.length, busy: onlineElig.filter(function (o) { return o.currentShipmentId; }).length, idle: onlineElig.filter(function (o) { return !o.currentShipmentId; }).length };
      });
      var ledger = st.ledger.filter(function (e) { return e.market === mid && inDate(e.at); });
      var sum = function (acct, type) { return ledger.filter(function (e) { return e.account === acct && (!type || e.type === type); }).reduce(function (a, e) { var sign = (acct === 'customer_receivable' ? e.direction === 'DEBIT' : e.direction === 'CREDIT') ? 1 : -1; return a + sign * e.amountMinor; }, 0); };
      var delivered = ships.filter(function (s) { return s.state === 'DELIVERED' && inDate(s.deliveredAt); });
      var sessions = Object.keys(st.quoteSessions).map(function (k) { return st.quoteSessions[k]; }).filter(function (qs) { return qs.market === mid && qs.valid && inDate(qs.createdAt); });
      var offs = offersArr(st).filter(function (o) { return st.shipments[o.shipmentId].market === mid && inDate(o.createdAt); });
      var terminalOffers = offs.filter(function (o) { return ['ACCEPTED', 'DECLINED', 'EXPIRED'].indexOf(o.status) >= 0; });
      var matchedBase = shipsD.filter(function (s) { return s.matchingStartedAt && !(s.state === 'CANCELLED' && !s.firstAssignedAt && s.cancelledAt - s.matchingStartedAt < 60000); });
      var ttm = shipsD.filter(function (s) { return s.firstAssignedAt && s.matchingStartedAt; }).map(function (s) { return (s.firstAssignedAt - s.matchingStartedAt) / 1000; });
      var onTime = delivered.filter(function (s) { return s.deliveredAt <= s.latestDropoffAt; });
      var gmv = sum('customer_receivable'), fee = sum('platform_fee_revenue'), payout = sum('operator_payable');
      var completedCount = delivered.length;
      var variable = completedCount * C().pricingCommon.modeledVariableCostPerJobMinor;
      var onlineElig = ops.filter(function (o) { return o.online && o.qualification === 'VERIFIED' && o.vehicleActive; });
      out.markets[mid] = {
        market: mid, name: m.name, currency: m.currency, today: today, dateFilter: dateKey || 'all',
        kpis: {
          activeShipments: ships.filter(function (s) { return !L().isTerminal(s.state); }).length,
          matchingBacklog: ships.filter(function (s) { return s.state === 'MATCHING' || s.state === 'NEEDS_OPERATOR'; }).length,
          completedToday: ships.filter(function (s) { return s.state === 'DELIVERED' && util().time.localDateKey(s.deliveredAt, tz) === today; }).length,
          overdue: ships.filter(function (s) { return overdue(s, now); }).length,
          openIssues: issuesArr(st).filter(function (i) { return i.market === mid && i.status === 'OPEN'; }).length,
          gmvMinor: gmv, feeMinor: fee, payoutMinor: payout
        },
        supply: supply,
        funnel: { validQuoteSessions: sessions.length, bookings: shipsD.length, assigned: shipsD.filter(function (s) { return s.firstAssignedAt; }).length, delivered: shipsD.filter(function (s) { return s.state === 'DELIVERED'; }).length },
        rates: {
          offerAcceptance: { num: terminalOffers.filter(function (o) { return o.status === 'ACCEPTED'; }).length, den: terminalOffers.length, label: 'Accepted offers / terminal offers (accepted + declined + expired)' },
          matchRate: { num: matchedBase.filter(function (s) { return s.firstAssignedAt; }).length, den: matchedBase.length, label: 'Shipments ever assigned / bookings that entered matching' },
          onTime: { num: onTime.length, den: delivered.length, label: 'Delivered by latest committed drop-off / delivered' },
          cancelRate: { num: shipsD.filter(function (s) { return s.state === 'CANCELLED'; }).length, den: shipsD.length, label: 'Cancelled / bookings' },
          failRate: { num: shipsD.filter(function (s) { return s.state === 'FAILED'; }).length, den: shipsD.length, label: 'Failed / bookings' },
          utilization: { num: onlineElig.filter(function (o) { return o.currentShipmentId; }).length, den: onlineElig.length, label: 'Active eligible operators / online eligible supply (now)' }
        },
        timeToMatch: { medianSec: median(ttm), p90Sec: pct(ttm, 0.9), n: ttm.length },
        economics: { gmvMinor: gmv, feeMinor: fee, payoutMinor: payout, refundsMinor: ledger.filter(function (e) { return e.type === 'REFUND' && e.account === 'customer_receivable'; }).reduce(function (a, e) { return a + e.amountMinor; }, 0), completedJobs: completedCount, modeledVariableCostMinor: variable, contributionMinor: fee - variable, variableCostPerJobMinor: C().pricingCommon.modeledVariableCostPerJobMinor },
        byVehicle: C().vehicleOrder.map(function (vc) { return { vehicleClass: vc, bookings: shipsD.filter(function (s) { return s.vehicleClass === vc; }).length, delivered: delivered.filter(function (s) { return s.vehicleClass === vc; }).length }; })
      };
    });
    return ok(out);
  });

  // ---- outbox / webhooks
  route('GET', '/ops/outbox', ['ops'], function (ctx) {
    return ok({ items: ctx.state.outbox.slice().reverse().slice(0, 200), receiver: { failNext: ctx.state.receiver.failNext, log: ctx.state.receiver.log.slice(0, 50), appliedCount: ctx.state.receiver.applied.length }, secretHint: 'Shared synthetic HMAC secret (demo only)' });
  });
  route('POST', '/ops/outbox/:id/retry', ['ops'], function (ctx) {
    var row = ctx.state.outbox.filter(function (r) { return r.id === ctx.params.id; })[0];
    if (!row) fail(404, 'NOT_FOUND', 'Outbox event not found.');
    var beforeEvents = (ctx.state.events[row.shipmentId] || []).length;
    deliverOutbox(ctx.state, row, ctx.now, true);
    return ok({ row: row, domainEventsUnchanged: (ctx.state.events[row.shipmentId] || []).length === beforeEvents });
  });
  route('POST', '/ops/receiver', ['ops'], function (ctx) {
    var n = parseInt(ctx.body.failNext, 10);
    if (!(n >= 0 && n <= 5)) fail(422, 'INVALID', 'failNext must be 0–5.');
    ctx.state.receiver.failNext = n;
    return ok({ failNext: n });
  });

  // ---- demo controls
  route('POST', '/ops/demo/clock', ['ops'], function (ctx) {
    var st = ctx.state, b = ctx.body, now = ctx.now, rn = ctx.realNow;
    switch (b.action) {
      case 'pause': setClock(st, now, rn); st.clock.running = false; break;
      case 'resume': setClock(st, now, rn); st.clock.running = true; break;
      case 'speed': var sp = Number(b.speed); if ([1, 2, 5, 10].indexOf(sp) < 0) fail(422, 'INVALID', 'Speed must be 1, 2, 5 or 10.'); setClock(st, now, rn); st.clock.speed = sp; break;
      case 'advance':
        var secs = Number(b.seconds);
        if (!(secs > 0 && secs <= 6 * 3600)) fail(422, 'INVALID', 'Advance between 1 second and 6 hours.');
        setClock(st, now + secs * 1000, rn); break;
      case 'nextDispatch':
        var nd = shipmentsArr(st).filter(function (s) { return s.state === 'SCHEDULED'; }).map(function (s) { return s.dispatchOpenAt; }).sort()[0];
        if (!nd) fail(409, 'NO_SCHEDULED', 'No scheduled shipment is waiting for dispatch.');
        setClock(st, Math.max(now, nd), rn); break;
      case 'routeProgress':
        var active = shipmentsArr(st).filter(function (s) { return s.state === 'EN_ROUTE_PICKUP' || s.state === 'IN_TRANSIT'; });
        if (!active.length) fail(409, 'NO_ACTIVE_ROUTE', 'No shipment is currently moving.');
        var target = Math.min.apply(null, active.map(function (s) { return s.state === 'IN_TRANSIT' ? s.transitStartedAt + s.transitMinutes * 60000 : s.enRouteStartedAt + s.pickupEtaMin * 60000; }));
        setClock(st, Math.max(now + 60000, target), rn); break;
      default: fail(422, 'INVALID', 'Unknown clock action.');
    }
    processDue(st, clockNow(st, rn));
    return ok({ now: clockNow(st, rn), running: st.clock.running, speed: st.clock.speed });
  });
  // Demo-bar convenience: any tab may pause/resume the simulation (no other clock actions).
  route('POST', '/demo/public-clock', null, function (ctx) {
    var st = ctx.state;
    if (ctx.body.action !== 'pause' && ctx.body.action !== 'resume') fail(422, 'INVALID', 'Only pause or resume is available here. Use Demo controls for more.');
    setClock(st, ctx.now, ctx.realNow); st.clock.running = ctx.body.action === 'resume';
    return ok({ now: ctx.now, running: st.clock.running });
  }, { public: true });

  route('POST', '/ops/demo/settings', ['ops'], function (ctx) {
    if (ctx.body.autoAccept != null) ctx.state.demo.autoAccept = !!ctx.body.autoAccept;
    return ok({ demo: ctx.state.demo });
  });
  route('GET', '/ops/demo/settings', ['ops'], function (ctx) { return ok({ demo: ctx.state.demo }); });

  // reset + scenarios are implemented in seed.js (they need to drive the API itself)
  route('POST', '/ops/demo/reset', ['ops'], function (ctx) {
    if (ctx.body.confirm !== 'RESET') fail(422, 'CONFIRMATION_REQUIRED', 'Type RESET to confirm.', 'confirm');
    return ok({ reset: true, _afterCommit: 'reset' });
  });
  route('POST', '/ops/demo/scenarios/:id', ['ops'], function (ctx) {
    if (!UC.seed.scenarios[ctx.params.id]) fail(404, 'NOT_FOUND', 'Unknown scenario.');
    return ok({ scenario: ctx.params.id, _afterCommit: 'scenario' });
  });

  // ------------------------------------------------------------------ dispatcher
  function parsePath(p) {
    var i = p.indexOf('?'), path = i >= 0 ? p.slice(0, i) : p, query = {};
    if (i >= 0) p.slice(i + 1).split('&').forEach(function (kv) { if (!kv) return; var parts = kv.split('='); query[decodeURIComponent(parts[0])] = decodeURIComponent((parts[1] || '').replace(/\+/g, ' ')); });
    return { path: path.replace(/^\/api\/v1/, '').replace(/\/+$/, '') || '/', query: query };
  }

  var reqCounter = 0;
  function handle(req) {
    var rn = realNow(req);
    var correlationId = 'req_demo_' + rn.toString(36) + '_' + (++reqCounter).toString(36);
    var method = (req.method || 'GET').toUpperCase();
    var pp = parsePath(req.path || '/');
    var headers = req.headers || {};
    function errorResponse(e) {
      if (e instanceof ApiError) {
        var err = { code: e.code, message: e.message, correlationId: correlationId };
        if (e.field) err.field = e.field;
        if (e.errors) err.errors = e.errors;
        if (e.reasons) err.reasons = e.reasons;
        return { status: e.status, body: { error: err } };
      }
      if (typeof console !== 'undefined') console.error('[uc-api]', e);
      return { status: 500, body: { error: { code: e.code || 'INTERNAL', message: e.code === 'STORAGE_FULL' ? e.message : 'Unexpected simulated-server error.', correlationId: correlationId } } };
    }
    try {
      UC.db.ensure();
      if (!UC.db.raw()) UC.seed.reset({ realNowMs: rn });
      if (req.body && JSON.stringify(req.body).length > 100000) return errorResponse(new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large.'));
      // Run due simulation work (offer expiry, dispatch, outbox, SLA) only when something is due.
      var peek = UC.db.load();
      var now0 = clockNow(peek, rn), nd = nextDue(peek);
      if (nd && nd.at <= now0) UC.db.tx(function (s) { processDue(s, clockNow(s, rn)); });

      var r = null, params = {};
      for (var i = 0; i < routes.length; i++) {
        var m = routes[i].method === method && routes[i].re.exec(pp.path);
        if (m) { r = routes[i]; routes[i].keys.forEach(function (k, j) { params[k] = decodeURIComponent(m[j + 1]); }); break; }
      }
      if (!r) return errorResponse(new ApiError(404, 'ROUTE_NOT_FOUND', 'No such endpoint: ' + method + ' ' + pp.path));

      var run = function (state) {
        var ctx = { state: state, now: clockNow(state, rn), realNow: rn, body: req.body || {}, query: pp.query, params: params, headers: headers, correlationId: correlationId };
        if (!r.opts.public) {
          ctx.session = authenticate(state, headers, ctx.now);
          if (!ctx.session) throw new ApiError(401, 'UNAUTHENTICATED', 'Your demo session is missing or expired. Choose a demo account again.');
          if (r.roles && r.roles.indexOf(ctx.session.role) < 0) throw new ApiError(403, 'FORBIDDEN', 'This demo role cannot access ' + pp.path + '.');
        }
        return r.handler(ctx);
      };
      var res = method === 'GET' ? UC.db.read(run) : UC.db.tx(run);
      if (res && res.body && res.body._afterCommit) {
        var kind = res.body._afterCommit; delete res.body._afterCommit;
        if (kind === 'reset') UC.seed.reset({ realNowMs: rn });
        if (kind === 'scenario') res.body.result = UC.seed.runScenario(params.id, { realNowMs: rn, opsToken: (headers.Authorization || '').replace(/^Bearer\s+/, '') });
      }
      res.body = res.body || {};
      res.correlationId = correlationId;
      return res;
    } catch (e) {
      if (e && e.log) {
        try {
          UC.db.tx(function (s) {
            var sess = authenticate(s, headers, clockNow(s, rn));
            var o = sess && sess.orgId ? s.orgs[sess.orgId] : null;
            s.bookingErrors.push(Object.assign({ id: nextId(s, 'bookingError', 'berr_'), at: clockNow(s, rn), orgId: sess ? sess.orgId : null, orgName: o ? o.name : null, market: o ? o.market : null, actor: sess ? sess.name : null, correlationId: correlationId, message: e.message, acknowledged: false }, e.log));
            if (s.bookingErrors.length > 200) s.bookingErrors.splice(0, s.bookingErrors.length - 200);
          });
        } catch (e2) { /* logging must never mask the original error */ }
      }
      return errorResponse(e);
    }
  }

  UC.server = {
    handle: handle, ApiError: ApiError,
    _internal: { clockNow: clockNow, setClock: setClock, processDue: processDue, nextDue: nextDue, livePosition: livePosition, candidateSet: candidateSet, shiftEndMs: shiftEndMs }
  };
  if (typeof module === 'object' && module.exports) module.exports = UC.server;
})(typeof globalThis !== 'undefined' ? globalThis : this);
