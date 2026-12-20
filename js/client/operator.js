/* Operator experience (mobile-first): availability, offers, guided job workflow, earnings, profile. */
(function (root) {
  'use strict';
  var UC = root.UC, App = UC.app, esc = App.esc, L = UC.lifecycle;
  var TABS = [
    { href: '/operator', label: 'Jobs', icon: '▣' },
    { href: '/operator/earnings', label: 'Earnings', icon: '＄' },
    { href: '/operator/profile', label: 'Account', icon: '◉' }
  ];
  function shell(current, inner) { return '<div class="page">' + inner + App.footer() + '</div>' + App.navTabs(TABS, current); }
  function mk() { return App.me.operator.market; }

  function offerCard(o) {
    var s = o.shipment;
    return '<section class="card hero-offer" data-testid="offer-card" aria-labelledby="of-' + esc(o.id) + '">' +
      '<div class="card-head"><span class="tag info">New offer · ' + esc(App.vehicleLabel(s.vehicleClass)) + '</span><span class="countdown" data-expires="' + o.expiresAt + '" aria-live="off">' + o.secondsLeft + 's left</span></div>' +
      '<div class="payout" id="of-' + esc(o.id) + '">' + esc(App.money(o.payoutMinor, o.currency)) + '</div><p class="muted" style="margin-top:-4px">Estimated payout (simulated)</p>' +
      '<dl class="kv"><dt>Pickup</dt><dd>' + esc(s.pickup.label) + '</dd><dt>Drop-off</dt><dd>' + esc(s.dropoff.label) + '</dd><dt>Route</dt><dd>' + esc(s.distance + ' ' + s.distanceUnit) + ' · ~' + s.transitMinutes + ' min · pickup ETA ~' + o.etaMin + ' min</dd>' +
      '<dt>Cargo</dt><dd>' + s.itemUnits + ' unit(s) — ' + esc(s.cargoDescription) + '</dd></dl>' +
      '<div class="row" style="margin-top:12px"><a class="btn" href="#/operator/offers/' + esc(o.id) + '" data-testid="view-offer">View offer</a></div></section>';
  }

  // ---------------------------------------------------------------- home
  App.page('/operator', 'operator', function () {
    var me = App.api('GET', '/operator/me').body;
    var offers = App.api('GET', '/operator/offers').body.items;
    var op = me.operator;
    var active = me.currentShipmentId ? App.api('GET', '/shipments/' + me.currentShipmentId).body : null;
    var html = '<div class="card-head"><div><p class="muted" style="margin:0">' + esc(UC.config.markets[op.market].name) + '</p><h1>Hi ' + esc(op.name.split(' ')[0]) + '</h1></div>' +
      '<label class="check" style="align-items:center"><input type="checkbox" data-online data-testid="online-toggle"' + (op.online ? ' checked' : '') + '><strong>' + (op.online ? 'Online' : 'Offline') + '</strong></label></div>' +
      (me.readiness.ready ? '<div class="banner success" role="status">You\'re online and ready for offers.</div>' : '<div class="banner warning" role="status"><strong>Not receiving offers:</strong><ul style="margin:4px 0 0;padding-left:18px">' + me.readiness.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>') +
      (active ? '<section class="card" style="border-color:var(--action)"><div class="card-head"><h2>Current job · ' + esc(active.id) + '</h2>' + App.statusTag(active) + '</div><p style="margin:0">' + esc(active.pickup.label) + ' → ' + esc(active.dropoff.label) + '</p><a class="btn lg" style="margin-top:10px" href="#/operator/jobs/' + esc(active.id) + '" data-testid="open-job">Open job</a></section>' : '') +
      '<h2>Offers</h2>' + (offers.length ? offers.map(offerCard).join('') : '<div class="empty">' + (op.online ? 'No offers right now. Offers appear here automatically (they last 30 simulated seconds).' : 'Go online to receive offers.') + '</div>') +
      '<div class="grid two" style="margin-top:12px"><section class="card"><h3>Vehicle</h3><p style="margin:0"><strong>' + esc(App.vehicleLabel(op.vehicle.class)) + '</strong><br>' + esc(op.vehicle.make) + ' · ' + esc(op.vehicle.plate) + '<br><small>' + esc(op.vehicle.enclosure) + ' · ' + esc(UC.util.units.fmtDims(me.vehicleClass.envelopeCm, UC.config.markets[op.market].units.length)) + '</small></p>' +
      '<p style="margin:6px 0 0">Qualification: <span class="tag ' + (op.qualification === 'VERIFIED' ? 'positive' : 'negative') + '">' + esc(op.qualification.toLowerCase()) + ' (mock)</span></p></section>' +
      '<section class="card"><h3>Today</h3><p class="payout" style="font-size:28px;font-weight:800;margin:0">' + esc(App.money(me.earnedTodayMinor, me.currency)) + '</p><p class="muted">' + me.jobsToday + ' job(s) completed · demo earnings</p><a href="#/operator/earnings">Earnings & payouts →</a></section></div>';
    return {
      title: 'Jobs', html: shell('/operator', html), poll: true,
      mount: function (el) {
        App.qs('[data-online]', el).addEventListener('change', function (e) {
          var r = App.api('POST', '/operator/availability', { online: e.target.checked });
          App.toast(r.ok ? (e.target.checked ? 'You are online.' : 'You are offline. Pending offers were passed on.') : App.errMsg(r), r.ok ? 'success' : 'error');
          App.render(false);
        });
      }
    };
  });

  // ---------------------------------------------------------------- offer detail
  App.page('/operator/offers/:id', 'operator', function (p) {
    var r = App.api('GET', '/operator/offers/' + encodeURIComponent(p.id));
    if (!r.ok) return { html: shell('/operator', '<a href="#/operator" class="btn ghost">← Jobs</a><div class="banner error" role="alert">' + esc(App.errMsg(r)) + '</div>') };
    var o = r.body, s = o.shipment;
    if (o.status !== 'PENDING') {
      var msg = o.status === 'ACCEPTED' ? 'You accepted this offer.' : 'This offer is no longer available (' + o.status.toLowerCase() + ').';
      return { title: 'Offer', poll: true, html: shell('/operator', '<a href="#/operator" class="btn ghost">← Jobs</a><div class="banner info" role="status">' + esc(msg) + '</div>' + (o.status === 'ACCEPTED' ? '<a class="btn lg" href="#/operator/jobs/' + esc(o.shipmentId) + '">Open job</a>' : '')) };
    }
    var un = UC.config.markets[s.market].units;
    var html = '<a href="#/operator" class="btn ghost">← Jobs</a><h1>Offer · ' + esc(App.vehicleLabel(s.vehicleClass)) + '</h1>' +
      '<section class="card hero-offer"><div class="card-head"><div><div class="payout">' + esc(App.money(s.payout.amountMinor, s.payout.currency)) + '</div><p class="muted" style="margin:0">Estimated payout · simulated</p></div><span class="countdown" data-expires="' + o.expiresAt + '">' + o.secondsLeft + 's left</span></div></section>' +
      App.map({ pickup: { x: s.pickup.x, y: s.pickup.y, label: s.pickup.label }, dropoff: { x: s.dropoff.x, y: s.dropoff.y, label: s.dropoff.label }, driver: (function () { var me = App.api('GET', '/operator/me').body.operator; return { x: me.x, y: me.y }; })(), segment: 'TO_PICKUP' }) +
      '<section class="card" style="margin-top:12px"><dl class="kv"><dt>Pickup area</dt><dd>' + esc(s.pickup.label) + '</dd><dt>Drop-off area</dt><dd>' + esc(s.dropoff.label) + '</dd>' +
      '<dt>When</dt><dd>' + (s.pickupWindowStart ? esc(App.dt(s.pickupWindowStart, s.market)) + ' – ' + esc(App.time(s.pickupWindowEnd, s.market)) : 'ASAP · pickup ETA ~' + o.etaMin + ' min') + '</dd>' +
      '<dt>Deliver by</dt><dd>' + esc(App.dt(s.latestDropoffAt, s.market)) + '</dd><dt>Distance</dt><dd>' + esc(s.distance + ' ' + s.distanceUnit) + ' · ~' + s.transitMinutes + ' min modeled</dd>' +
      '<dt>Items</dt><dd>' + s.items.map(function (i) { return i.quantity + ' × ' + esc(i.description) + ' (' + esc(UC.util.units.fmtDims({ l: i.lCm, w: i.wCm, h: i.hCm }, un.length)) + ', ' + esc(UC.util.units.fmtWeight(i.kg, un.weight)) + ')'; }).join('<br>') + '</dd>' +
      '<dt>Vehicle fit</dt><dd>Matches your ' + esc(App.vehicleLabel(s.vehicleClass)) + (s.enclosedRequired ? ' · enclosed required' : '') + '</dd>' +
      '<dt>Handling</dt><dd>Transport-only. Shipper loads at curb/dock; recipient ready on arrival. 15 min included per stop.</dd>' +
      '<dt>Contacts</dt><dd>' + esc(s.pickupContact.name) + ' <small>(masked until you accept)</small></dd></dl></section>' +
      '<div class="cta-bar"><div class="inner"><button class="btn secondary" data-decline data-testid="decline-offer">Decline</button><button class="btn lg" data-accept data-testid="accept-offer">Accept job</button></div></div>';
    return {
      title: 'Offer', poll: true, html: shell('/operator', html),
      mount: function (el) {
        App.qs('[data-accept]', el).addEventListener('click', function (e) {
          e.currentTarget.disabled = true;
          var res = App.api('POST', '/offers/' + o.id + '/accept', {});
          if (res.ok) { App.toast('Job accepted. Contact details unlocked.', 'success'); App.go('/operator/jobs/' + s.id); }
          else { App.toast(App.errMsg(res), 'error'); App.render(false); }
        });
        App.qs('[data-decline]', el).addEventListener('click', function () {
          App.dialog({ title: 'Decline this offer?', body: '<p>It will be offered to the next eligible operator.</p><div class="field"><label for="dr">Reason (optional)</label><select id="dr" name="reason"><option value="">No reason</option><option>Too far</option><option>Timing doesn\'t work</option><option>Cargo concerns</option></select></div>', confirmLabel: 'Decline offer' }).then(function (v) {
            if (!v) return;
            var res = App.api('POST', '/offers/' + o.id + '/decline', { reason: v.reason });
            App.toast(res.ok ? 'Offer declined.' : App.errMsg(res), res.ok ? '' : 'error'); App.go('/operator');
          });
        });
      }
    };
  });

  // ---------------------------------------------------------------- job workflow
  function parkedBox() { return '<label class="check"><input type="checkbox" name="parkedConfirmed" required><span>I\'m parked / stopped safely (simulated — never use the app while driving)</span></label>'; }

  function sendCmd(s, action, extra) {
    var body = Object.assign({ action: action, expectedVersion: s.version, commandId: App.uid('cmd'), parkedConfirmed: true }, extra || {});
    var r = App.api('POST', '/shipments/' + s.id + '/commands', body);
    if (r.ok) App.announce(L.label(r.body.shipment.state));
    return r;
  }

  function simpleAction(s, action, title, body, success) {
    App.dialog({ title: title, body: (body || '') + parkedBox(), confirmLabel: title, validate: function (v) { return v.parkedConfirmed ? null : 'Confirm you are parked before updating status.'; } }).then(function (v) {
      if (!v) return;
      var r = sendCmd(s, action);
      App.toast(r.ok ? success : App.errMsg(r), r.ok ? 'success' : 'error');
      App.render(false);
    });
  }

  App.page('/operator/jobs/:id', 'operator', function (p) {
    var r = App.api('GET', '/shipments/' + encodeURIComponent(p.id));
    if (!r.ok) return { html: shell('/operator', '<a href="#/operator" class="btn ghost">← Jobs</a><div class="banner error" role="alert">' + esc(App.errMsg(r)) + '</div>') };
    var s = r.body, live = s.live;
    if (!s.isMine) return { html: shell('/operator', '<div class="banner warning">This job is not assigned to you.</div>') };
    var units = s.items.reduce(function (a, i) { return a + i.quantity; }, 0);
    var step = { ASSIGNED: 1, EN_ROUTE_PICKUP: 2, ARRIVED_PICKUP: 3, PICKED_UP: 4, IN_TRANSIT: 5, ARRIVED_DROPOFF: 6, DELIVERED: 7 }[s.state] || 0;
    var instr = '', action = '', form = '';
    switch (s.state) {
      case 'ASSIGNED': instr = 'Head to pickup at ' + s.pickup.label; action = '<button class="btn lg" data-act="START_PICKUP" data-testid="job-action">Start trip to pickup</button>'; break;
      case 'EN_ROUTE_PICKUP': instr = 'Driving to pickup · ETA ~' + App.time(live.etaPickupAt, s.market) + ' (simulated)'; action = '<button class="btn lg" data-act="ARRIVE_PICKUP" data-testid="job-action">I\'ve arrived at pickup</button>'; break;
      case 'ARRIVED_PICKUP':
        instr = 'Check the cargo before loading';
        form = '<form data-pickupform novalidate class="card"><h3>Pickup checklist</h3><div class="field"><label for="ic">Item count you see</label><input type="number" id="ic" name="itemCount" min="0" value="" data-testid="item-count"><div class="hint">Order expects ' + units + ' unit(s).</div></div>' +
          '<label class="check"><input type="checkbox" name="conditionOk"><span>Visible condition OK (no damage)</span></label><label class="check"><input type="checkbox" name="securedForTransport"><span>Items packed & secured for normal transport</span></label><label class="check"><input type="checkbox" name="withinVehicleLimits"><span>Load fits my vehicle without stacking hazards</span></label>' +
          '<div class="field"><label for="ph">Pickup photo (demo asset)</label><select id="ph" name="photoAssetId">' + UC.config.pickupPhotoAssets.map(function (a) { return '<option value="' + a.id + '">' + esc(a.label) + '</option>'; }).join('') + '</select></div>' + parkedBox() +
          '<div class="err" data-ferr role="alert" style="color:var(--error);font-weight:600"></div><button class="btn lg" type="submit" data-testid="job-action">Confirm pickup</button>' +
          '<button class="btn secondary" type="button" data-problem="pickup" style="margin-top:8px;width:100%">Report mismatch / damage instead</button></form>';
        break;
      case 'PICKED_UP': instr = 'Cargo loaded. Start the trip to drop-off.'; action = '<button class="btn lg" data-act="START_TRANSIT" data-testid="job-action">Start trip to drop-off</button>'; break;
      case 'IN_TRANSIT': instr = 'Driving to ' + s.dropoff.label + ' · ETA ~' + App.time(live.etaDropoffAt, s.market) + ' (simulated)'; action = '<button class="btn lg" data-act="ARRIVE_DROPOFF" data-testid="job-action">I\'ve arrived at drop-off</button>'; break;
      case 'ARRIVED_DROPOFF':
        instr = 'Hand over the cargo and capture proof';
        form = '<form data-proofform novalidate class="card"><h3>Proof of delivery</h3><div class="field"><label for="rn">Recipient name</label><input type="text" id="rn" name="recipientName" autocomplete="off" data-testid="recipient-name"></div>' +
          '<fieldset style="border:0;padding:0;margin:0 0 8px"><legend class="label" style="font-weight:600;font-size:14px">Proof type</legend><label class="check"><input type="radio" name="type" value="SIGNATURE" checked><span>Synthetic signature acknowledgement</span></label><label class="check"><input type="radio" name="type" value="PHOTO"><span>Demo photo</span></label></fieldset>' +
          '<label class="check"><input type="checkbox" name="signatureAcknowledged"><span>Recipient acknowledged receipt (synthetic signature)</span></label>' +
          '<div class="field"><label for="pa">Demo photo (if photo proof)</label><select id="pa" name="assetId">' + UC.config.proofAssets.map(function (a) { return '<option value="' + a.id + '">' + esc(a.label) + '</option>'; }).join('') + '</select></div>' +
          '<label class="check"><input type="checkbox" name="itemsHandedOver"><span>All ' + units + ' unit(s) handed over</span></label>' + parkedBox() +
          '<div class="err" data-ferr role="alert" style="color:var(--error);font-weight:600"></div><button class="btn lg" type="submit" data-testid="job-action">Complete delivery</button>' +
          '<button class="btn secondary" type="button" data-problem="dropoff" style="margin-top:8px;width:100%">Can\'t complete delivery</button></form>';
        break;
      case 'DELIVERED': instr = 'Delivered. Nice work!'; action = '<p>Payout credited: <strong>' + esc(App.money(s.payout.amountMinor, s.payout.currency)) + '</strong> (simulated).</p><a class="btn lg" href="#/operator/earnings">View earnings</a>'; break;
      default: instr = 'This job is ' + L.label(s.state).toLowerCase() + '.'; action = '<a class="btn lg" href="#/operator">Back to jobs</a>';
    }
    var openIssues = s.issues.filter(function (i) { return i.status === 'OPEN'; });
    var html = '<a href="#/operator" class="btn ghost">← Jobs</a><div class="card-head"><div><h1 style="margin-bottom:0">' + esc(s.id) + '</h1><small class="muted">' + esc(App.vehicleLabel(s.vehicleClass)) + ' · step ' + Math.min(step, 6) + ' of 6</small></div>' + App.statusTag(s) + '</div>' +
      (openIssues.length ? '<div class="banner warning" role="status"><strong>Open issue:</strong> ' + openIssues.map(function (i) { return esc(i.label) + (i.detail ? ' — ' + esc(i.detail) : ''); }).join('; ') + '. Operations has been notified; wait for guidance or continue only if resolved.</div>' : '') +
      '<p class="instruction" data-testid="instruction">' + esc(instr) + '</p>' +
      App.map({ pickup: { x: s.pickup.x, y: s.pickup.y, label: s.pickup.label }, dropoff: { x: s.dropoff.x, y: s.dropoff.y, label: s.dropoff.label }, driver: live.driver, segment: live.segment }) +
      '<div style="margin-top:12px">' + form + action + '</div>' +
      '<section class="card" style="margin-top:12px"><h3>Stops</h3><dl class="kv"><dt>Pickup</dt><dd>' + esc(s.pickup.label) + '<br><small>' + esc(s.pickup.address) + ' · ' + esc(s.pickup.access || '') + '</small><br><small>Contact: ' + esc(s.pickupContact.name) + ' · ' + esc(s.pickupContact.phoneLabel) + '</small>' + (s.pickupInstructions ? '<br><small>Notes: ' + esc(s.pickupInstructions) + '</small>' : '') + '</dd>' +
      '<dt>Drop-off</dt><dd>' + esc(s.dropoff.label) + '<br><small>' + esc(s.dropoff.address) + ' · ' + esc(s.dropoff.access || '') + '</small><br><small>Contact: ' + esc(s.dropoffContact.name) + ' · ' + esc(s.dropoffContact.phoneLabel) + '</small>' + (s.dropoffInstructions ? '<br><small>Notes: ' + esc(s.dropoffInstructions) + '</small>' : '') + '</dd>' +
      '<dt>Cargo</dt><dd>' + s.items.map(function (i) { return i.quantity + ' × ' + esc(i.description); }).join('<br>') + '</dd><dt>Payout</dt><dd>' + esc(App.money(s.payout.amountMinor, s.payout.currency)) + ' (simulated)</dd></dl></section>' +
      '<details class="card"><summary>Job timeline</summary>' + App.timeline(s.events, s.market, false) + '</details>';
    return {
      title: s.id, html: shell('/operator', html), poll: true,
      mount: function (el) {
        var labels = { START_PICKUP: ['Start trip to pickup', 'On the way to pickup.'], ARRIVE_PICKUP: ['Arrived at pickup', 'Marked arrived at pickup.'], START_TRANSIT: ['Start trip to drop-off', 'Trip started.'], ARRIVE_DROPOFF: ['Arrived at drop-off', 'Marked arrived at drop-off.'] };
        App.qsa('[data-act]', el).forEach(function (b) { b.addEventListener('click', function () { var a = b.getAttribute('data-act'); simpleAction(s, a, labels[a][0], '', labels[a][1]); }); });
        var pf = App.qs('[data-pickupform]', el);
        if (pf) pf.addEventListener('submit', function (e) {
          e.preventDefault();
          var f = pf.elements;
          if (!f.parkedConfirmed.checked) { pf.querySelector('[data-ferr]').textContent = 'Confirm you are parked before updating status.'; return; }
          var res = sendCmd(s, 'CONFIRM_PICKUP', { checklist: { itemCount: f.itemCount.value === '' ? NaN : Number(f.itemCount.value), conditionOk: f.conditionOk.checked, securedForTransport: f.securedForTransport.checked, withinVehicleLimits: f.withinVehicleLimits.checked, photoAssetId: f.photoAssetId.value } });
          if (res.ok) { App.toast('Pickup confirmed.', 'success'); App.render(false); } else { pf.querySelector('[data-ferr]').textContent = App.errMsg(res); }
        });
        var df = App.qs('[data-proofform]', el);
        if (df) df.addEventListener('submit', function (e) {
          e.preventDefault();
          var f = df.elements;
          if (!f.parkedConfirmed.checked) { df.querySelector('[data-ferr]').textContent = 'Confirm you are parked before updating status.'; return; }
          var type = df.querySelector('input[name=type]:checked').value;
          var res = sendCmd(s, 'COMPLETE_DELIVERY', { proof: { recipientName: f.recipientName.value, type: type, signatureAcknowledged: f.signatureAcknowledged.checked, assetId: f.assetId.value, itemsHandedOver: f.itemsHandedOver.checked } });
          if (res.ok) { App.toast('Delivered! Payout credited (simulated).', 'success'); App.render(false); } else { df.querySelector('[data-ferr]').textContent = App.errMsg(res); }
        });
        App.qsa('[data-problem]', el).forEach(function (b) {
          b.addEventListener('click', function () {
            var cats = b.getAttribute('data-problem') === 'pickup' ? ['PICKUP_MISMATCH', 'DAMAGE', 'UNSUPPORTED_HANDLING', 'OTHER'] : ['RECIPIENT_UNAVAILABLE', 'REFUSED', 'DAMAGE', 'INCORRECT_ITEM', 'OTHER'];
            App.reportIssue(s, cats);
          });
        });
      }
    };
  });

  // ---------------------------------------------------------------- earnings
  App.page('/operator/earnings', 'operator', function () {
    var e = App.api('GET', '/operator/earnings').body;
    var html = '<h1>Earnings</h1><div class="banner info">' + esc(e.note) + '</div>' +
      '<section class="card"><p class="muted" style="margin:0">Total demo earnings</p><p style="font-size:32px;font-weight:800;margin:0" data-testid="earnings-total">' + esc(App.money(e.totalMinor, e.currency)) + '</p></section>' +
      '<section class="card"><h2>Payouts</h2>' + (e.payouts.length ? '<ul class="list-plain">' + e.payouts.map(function (p) { return '<li class="row between"><span><strong>' + esc(p.day) + '</strong> · ' + p.jobs + ' job(s)<br><small class="mono">' + esc(p.reference) + '</small></span><span style="text-align:right"><strong>' + esc(App.money(p.totalMinor, e.currency)) + '</strong><br>' + (p.status === 'PAID_SIMULATED' ? '<span class="tag positive">Paid (simulated)</span>' : '<span class="tag neutral">Pending (simulated)</span>') + '</span></li>'; }).join('') + '</ul>' : '<div class="empty">No payouts yet.</div>') + '</section>' +
      '<section class="card"><h2>Ledger</h2>' + (e.entries.length ? '<ul class="list-plain">' + e.entries.map(function (x) { return '<li class="row between"><span>' + esc(x.shipmentId) + ' · ' + (x.type === 'CAPTURE' ? 'Job payout' : 'Refund reversal') + '<br><small>' + esc(x.route) + ' · ' + esc(App.dt(x.at, mk())) + '</small></span><strong>' + esc(App.money(x.amountMinor, x.currency)) + '</strong></li>'; }).join('') + '</ul>' : '<div class="empty">Complete a job to see earnings.</div>') + '</section>';
    return { title: 'Earnings', html: shell('/operator/earnings', html), poll: true };
  });

  // ---------------------------------------------------------------- profile
  App.page('/operator/profile', 'operator', function () {
    var me = App.api('GET', '/operator/me').body, op = me.operator;
    var html = '<h1>Account</h1><section class="card"><h2>' + esc(op.name) + '</h2><p class="muted">Independent owner-operator (fictional demo profile)</p><dl class="kv"><dt>Market</dt><dd>' + esc(UC.config.markets[op.market].name) + '</dd><dt>Vehicle</dt><dd>' + esc(App.vehicleLabel(op.vehicle.class)) + ' — ' + esc(op.vehicle.make) + '</dd><dt>Plate</dt><dd>' + esc(op.vehicle.plate) + ' (fictional)</dd><dt>Enclosure</dt><dd>' + esc(op.vehicle.enclosure) + '</dd>' +
      '<dt>Load area</dt><dd>' + esc(UC.util.units.fmtDims(me.vehicleClass.envelopeCm, UC.config.markets[op.market].units.length)) + '</dd><dt>Demo payload cap</dt><dd>' + esc(UC.util.units.fmtWeight(me.vehicleClass.payloadKg, UC.config.markets[op.market].units.weight)) + '</dd><dt>Vehicle status</dt><dd>' + (op.vehicleActive ? 'Active' : 'Disabled by operations') + '</dd></dl></section>' +
      '<section class="card"><h2>Qualifications (mock)</h2><ul class="list-plain"><li class="row between">Identity & background check <span class="tag ' + (op.qualification === 'VERIFIED' ? 'positive' : 'negative') + '">' + esc(op.qualification.toLowerCase()) + '</span></li><li class="row between">Vehicle documents <span class="tag ' + (op.qualification === 'VERIFIED' ? 'positive' : 'negative') + '">' + esc(op.qualification.toLowerCase()) + '</span></li></ul><p class="hint">Simulated statuses only. No real verification, screening or classification.</p></section>' +
      '<section class="card"><h2>Availability</h2><form data-avail novalidate><div class="field"><label for="se">Available until (local time)</label><input type="time" id="se" name="shiftEndLocal" value="' + esc(op.shiftEndLocal) + '"><div class="hint">Offers are only sent if the job can finish before this time.</div></div><button class="btn" type="submit">Save availability</button></form></section>' +
      '<section class="card"><h2>Demo session</h2><button class="btn secondary" data-signout>Sign out of this tab</button></section>';
    return {
      title: 'Account', html: shell('/operator/profile', html),
      mount: function (el) {
        App.qs('[data-avail]', el).addEventListener('submit', function (e) { e.preventDefault(); var r = App.api('POST', '/operator/availability', { shiftEndLocal: e.target.shiftEndLocal.value }); App.toast(r.ok ? 'Availability saved.' : App.errMsg(r), r.ok ? 'success' : 'error'); });
        App.qs('[data-signout]', el).addEventListener('click', function () { App.setToken(null); App.go('/'); });
      }
    };
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
