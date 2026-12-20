/* Operations console (desktop-first): overview, shipments, detail + actions, operators, analytics, integrations, demo controls. */
(function (root) {
  'use strict';
  var UC = root.UC, App = UC.app, esc = App.esc, L = UC.lifecycle;
  var NAV = [
    { href: '/ops', label: 'Overview' }, { href: '/ops/shipments', label: 'Shipments' }, { href: '/ops/operators', label: 'Operators' },
    { href: '/ops/analytics', label: 'Analytics' }, { href: '/ops/integrations', label: 'Integrations' }, { href: '/ops/demo', label: 'Demo controls' }
  ];
  function shell(current, inner) {
    return '<div class="ops-layout"><nav class="ops-nav no-print" aria-label="Operations"><div class="navhead">Operations</div>' + NAV.map(function (n) {
      return '<a href="#' + n.href + '"' + (current === n.href ? ' aria-current="page"' : '') + '>' + esc(n.label) + '</a>';
    }).join('') + '</nav><div class="page wide">' + inner + App.footer() + '</div></div>';
  }
  function mname(m) { return UC.config.markets[m].name; }
  function pctTxt(r) { return r.den ? Math.round(100 * r.num / r.den) + '%' : '—'; }

  // ---------------------------------------------------------------- shared table
  var T = { market: '', status: '', vehicleClass: '', orgId: '', severity: '', q: '', date: '', sort: 'createdAt', dir: -1, view: 'list', active: '' };
  function tableQuery() {
    var q = ['pageSize=100'];
    ['market', 'status', 'vehicleClass', 'orgId', 'severity', 'q', 'date', 'active'].forEach(function (k) { if (T[k]) q.push(k + '=' + encodeURIComponent(T[k])); });
    return '/shipments?' + q.join('&');
  }
  function filtersHtml(orgs) {
    var sel = function (key, label, opts) { return '<div class="field" style="margin:0;min-width:130px"><label for="f-' + key + '" style="font-size:12px">' + label + '</label><select id="f-' + key + '" data-filter="' + key + '" data-focus-key="f-' + key + '"><option value="">All</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (T[key] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>'; };
    return '<div class="row" style="align-items:flex-end;margin-bottom:12px">' +
      '<div class="field" style="margin:0;flex:1;min-width:180px"><label for="f-q" style="font-size:12px">Search ID / reference</label><input type="search" id="f-q" data-filter="q" data-focus-key="f-q" value="' + esc(T.q) + '" placeholder="CGO-…, PO-…"></div>' +
      sel('market', 'City', [['DFW', 'Dallas–Fort Worth'], ['GTA', 'Toronto / GTA']]) +
      sel('active', 'Active?', [['true', 'Active only'], ['false', 'Completed / closed']]) +
      sel('status', 'Status', Object.keys(L.labels).map(function (s) { return [s, L.labels[s]]; })) +
      sel('vehicleClass', 'Vehicle', UC.config.vehicleOrder.map(function (v) { return [v, App.vehicleLabel(v)]; })) +
      sel('orgId', 'Organization', orgs.map(function (o) { return [o.id, o.name]; })) +
      sel('severity', 'Issue severity ≥', [['LOW', 'Low'], ['MEDIUM', 'Medium'], ['HIGH', 'High']]) +
      '<div class="field" style="margin:0"><label for="f-date" style="font-size:12px">Date (local)</label><input type="text" id="f-date" data-filter="date" data-focus-key="f-date" placeholder="YYYY-MM-DD" value="' + esc(T.date) + '" style="width:130px"></div>' +
      '<button class="btn sm secondary" data-clearf>Clear filters</button></div>';
  }
  function sortItems(items) {
    var k = T.sort, d = T.dir;
    return items.slice().sort(function (a, b) {
      var va = k === 'route' ? a.pickup.label : k === 'operator' ? (a.operator ? a.operator.name : '') : k === 'org' ? a.orgName : a[k];
      var vb = k === 'route' ? b.pickup.label : k === 'operator' ? (b.operator ? b.operator.name : '') : k === 'org' ? b.orgName : b[k];
      if (va == null) va = ''; if (vb == null) vb = '';
      return (va > vb ? 1 : va < vb ? -1 : 0) * d;
    });
  }
  function th(key, label, cls) {
    var on = T.sort === key;
    return '<th' + (cls ? ' class="' + cls + '"' : '') + ' aria-sort="' + (on ? (T.dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button data-sort="' + key + '">' + esc(label) + (on ? (T.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
  }
  function shipTable(items, now) {
    if (!items.length) return '<div class="empty">No shipments match these filters.</div>';
    return '<div class="table-wrap"><table class="data" data-testid="ops-table"><caption class="sr-only">Shipments</caption><thead><tr>' +
      th('id', 'ID') + th('org', 'Organization') + th('route', 'Route') + th('vehicleClass', 'Vehicle') + th('state', 'Status') + th('operator', 'Operator') + th('pickupWindowStart', 'Pickup window') + th('elapsedMs', 'Elapsed') + '<th>Issues</th>' + th('totalMinor', 'Total', 'num') +
      '</tr></thead><tbody>' + sortItems(items).map(function (s) {
        return '<tr class="clickable" data-href="#/ops/shipments/' + esc(s.id) + '"><td><a href="#/ops/shipments/' + esc(s.id) + '">' + esc(s.id) + '</a>' + (s.source === 'DMS' ? ' <span class="tag info">DMS</span>' : '') + '</td><td>' + esc(s.orgName) + '<br><small>' + esc(s.market) + '</small></td>' +
          '<td>' + esc(s.pickup.label) + '<br><small>→ ' + esc(s.dropoff.label) + '</small></td><td>' + esc(App.vehicleLabel(s.vehicleClass)) + '</td><td>' + App.statusTag(s) + (s.overdue ? '<br><span class="tag negative">! Overdue</span>' : '') + '</td>' +
          '<td>' + (s.operator ? esc(s.operator.name) : '<span class="muted">—</span>') + '</td><td>' + (s.pickupWindowStart ? esc(App.dt(s.pickupWindowStart, s.market)) : 'ASAP') + '</td><td>' + (L.isActive(s.state) ? esc(App.dur(s.elapsedMs)) : '<span class="muted">closed</span>') + '</td>' +
          '<td>' + (s.openIssueCount ? '<span class="tag ' + (s.maxSeverity >= 3 ? 'negative' : 'warning') + '">! ' + s.openIssueCount + ' ' + (s.maxSeverity >= 3 ? 'high' : s.maxSeverity === 2 ? 'medium' : 'low') + '</span>' : '') + '</td>' +
          '<td class="num">' + esc(App.money(s.totalMinor, s.currency)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function mountTable(el) {
    App.qsa('[data-filter]', el).forEach(function (f) {
      var t;
      f.addEventListener(f.tagName === 'SELECT' ? 'change' : 'input', function () { clearTimeout(t); t = setTimeout(function () { T[f.getAttribute('data-filter')] = f.value.trim(); App.render(false); var n = App.qs('[data-focus-key="f-' + f.getAttribute('data-filter') + '"]'); if (n) n.focus(); }, f.tagName === 'SELECT' ? 0 : 300); });
    });
    var c = App.qs('[data-clearf]', el); if (c) c.addEventListener('click', function () { ['market', 'status', 'vehicleClass', 'orgId', 'severity', 'q', 'date', 'active'].forEach(function (k) { T[k] = ''; }); App.render(false); });
    App.qsa('[data-sort]', el).forEach(function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-sort'); if (T.sort === k) T.dir = -T.dir; else { T.sort = k; T.dir = 1; } App.render(false); var n = App.qs('[data-sort="' + k + '"]'); if (n) n.focus(); }); });
    App.qsa('tr[data-href]', el).forEach(function (tr) { tr.addEventListener('click', function (e) { if (e.target.tagName !== 'A') location.hash = tr.getAttribute('data-href'); }); });
    App.qsa('[data-view]', el).forEach(function (b) { b.addEventListener('click', function () { T.view = b.getAttribute('data-view'); App.render(false); }); });
  }

  function opsMap(items, operators, market) {
    var mk = market || 'DFW';
    var act = items.filter(function (s) { return s.market === mk && L.isActive(s.state); });
    var pts = operators.filter(function (o) { return o.market === mk; }).map(function (o) { return { x: o.x, y: o.y, kind: !o.online ? 'off' : o.currentShipmentId ? 'busy' : 'idle', label: o.name + ' — ' + App.vehicleLabel(o.vehicle.class) + (o.currentShipmentId ? ' (on ' + o.currentShipmentId + ')' : o.online ? ' (idle)' : ' (offline)') }; });
    var locs = UC.config.locations.filter(function (l) { return l.market === mk; });
    var html = App.map({ points: pts.concat(act.map(function (s) { return { x: s.pickup.x, y: s.pickup.y, kind: 'off', label: s.id + ' pickup: ' + s.pickup.label }; })), caption: 'Schematic supply and demand positions in ' + mname(mk) + ': ' + pts.filter(function (p) { return p.kind === 'idle'; }).length + ' idle, ' + pts.filter(function (p) { return p.kind === 'busy'; }).length + ' busy operators; ' + act.length + ' active shipments.' });
    return '<div class="grid split"><div>' + html + '</div><section class="card"><h3>' + esc(mname(mk)) + ' — positions (text)</h3><ul class="list-plain" style="font-size:13px">' + pts.map(function (p) { return '<li>' + esc(p.label) + '</li>'; }).join('') + act.map(function (s) { return '<li><a href="#/ops/shipments/' + esc(s.id) + '">' + esc(s.id) + '</a> ' + esc(s.statusLabel) + ' · ' + esc(s.pickup.label) + ' → ' + esc(s.dropoff.label) + '</li>'; }).join('') + '<li class="muted">' + locs.length + ' fixture sites in market</li></ul></section></div>';
  }

  // ---------------------------------------------------------------- overview
  App.page('/ops', 'ops', function () {
    var m = App.api('GET', '/ops/metrics?date=' + encodeURIComponent('all')).body;
    var ex = App.api('GET', '/ops/exceptions').body;
    var items = App.api('GET', '/shipments?active=true&pageSize=100').body.items;
    var operators = App.api('GET', '/ops/operators').body.items;
    var kpiHtml = Object.keys(m.markets).map(function (k) {
      var x = m.markets[k], kp = x.kpis;
      return '<section class="card" aria-labelledby="k-' + k + '"><div class="card-head"><h2 id="k-' + k + '">' + esc(x.name) + '</h2><span class="tag neutral">' + esc(x.currency) + '</span></div><div class="grid six">' +
        kpi(kp.activeShipments, 'Active shipments') + kpi(kp.matchingBacklog, 'Matching backlog') + kpi(kp.completedToday, 'Completed today') + kpi(kp.overdue, 'Overdue') +
        kpi(App.money(kp.gmvMinor, x.currency), 'Demo GMV (all time, net)') + kpi(App.money(kp.feeMinor, x.currency), 'Gross platform fee') + '</div>' +
        '<p style="margin:10px 0 0;font-size:13px"><strong>Online eligible supply:</strong> ' + UC.config.vehicleOrder.map(function (vc) { var s = x.supply[vc]; return esc(App.vehicleLabel(vc)) + ' ' + s.idle + ' idle / ' + s.busy + ' busy (of ' + s.total + ')'; }).join(' · ') + '</p></section>';
    }).join('');
    var exHtml = '<section class="card" aria-labelledby="exq"><div class="card-head"><h2 id="exq">Exception queue</h2><span class="tag ' + (ex.issues.length + ex.bookingErrors.length ? 'warning' : 'positive') + '">' + (ex.issues.length + ex.bookingErrors.length) + ' open</span></div>' +
      (ex.issues.length || ex.bookingErrors.length ? '<ul class="list-plain">' + ex.issues.map(function (i) {
        return '<li class="row between"><span><span class="tag ' + (i.severity === 'HIGH' ? 'negative' : i.severity === 'MEDIUM' ? 'warning' : 'neutral') + '">' + esc(i.severity) + '</span> <a href="#/ops/shipments/' + esc(i.shipmentId) + '"><strong>' + esc(i.shipmentId) + '</strong></a> · ' + esc(i.label) + ' — ' + esc(i.detail) + '<br><small>' + esc(i.orgName) + ' · ' + esc(L.label(i.shipmentState)) + ' · raised ' + esc(App.dt(i.createdAt, i.market)) + ' by ' + esc(i.raisedBy.name) + '</small></span><a class="btn sm secondary" href="#/ops/shipments/' + esc(i.shipmentId) + '">Resolve</a></li>';
      }).join('') + ex.bookingErrors.map(function (b) {
        return '<li class="row between"><span><span class="tag warning">BOOKING</span> <strong>' + esc(b.kind.replace(/_/g, ' ').toLowerCase()) + '</strong> — ' + esc(b.message) + '<br><small>' + esc(b.orgName || '') + ' · ' + esc(b.actor || '') + ' · ' + esc(App.dt(b.at, b.market || 'DFW')) + ' · no shipment created · ' + esc(b.correlationId) + '</small></span><button class="btn sm secondary" data-ack="' + esc(b.id) + '">Mark reviewed</button></li>';
      }).join('') + '</ul>' : '<div class="empty">No open exceptions.</div>') + '</section>';
    var html = '<div class="row between"><h1>Command center</h1><span class="tag sim">Demo analytics — fictional fixture data</span></div>' + kpiHtml + exHtml +
      '<div class="row between" style="margin-top:8px"><h2>Active shipments</h2><div class="chips" role="group" aria-label="View"><button class="chip" data-view="list" aria-pressed="' + (T.view === 'list') + '">List</button><button class="chip" data-view="map" aria-pressed="' + (T.view === 'map') + '">Map</button></div></div>' +
      (T.view === 'map' ? opsMap(items, operators, 'DFW') + '<div style="height:12px"></div>' + opsMap(items, operators, 'GTA') : shipTable(items, m.generatedAt)) +
      '<p><a href="#/ops/shipments">All shipments with filters →</a></p>';
    return {
      title: 'Operations', html: shell('/ops', html), poll: true,
      mount: function (el) {
        mountTable(el);
        App.qsa('[data-ack]', el).forEach(function (b) { b.addEventListener('click', function () { App.dialog({ title: 'Mark booking error reviewed', body: '<div class="field"><label for="n">Note</label><input type="text" id="n" name="note" value="Reviewed with customer"></div>', confirmLabel: 'Mark reviewed' }).then(function (v) { if (!v) return; App.api('POST', '/ops/booking-errors/' + b.getAttribute('data-ack') + '/ack', v); App.render(false); }); }); });
      }
    };
  });
  function kpi(v, l) { return '<div class="kpi"><div class="v">' + esc(v) + '</div><div class="l">' + esc(l) + '</div></div>'; }

  // ---------------------------------------------------------------- all shipments
  App.page('/ops/shipments', 'ops', function () {
    var res = App.api('GET', tableQuery()).body;
    var orgs = UC.config.organizations;
    var html = '<h1>Shipments</h1>' + filtersHtml(orgs) + '<p class="muted" aria-live="polite">' + res.total + ' shipment(s)' + (res.total > res.items.length ? ' (showing first ' + res.items.length + ')' : '') + '. Currencies are shown per row and never summed across markets.</p>' + shipTable(res.items);
    return { title: 'Shipments', html: shell('/ops/shipments', html), poll: true, mount: mountTable };
  });

  // ---------------------------------------------------------------- shipment detail + actions
  App.page('/ops/shipments/:id', 'ops', function (p) {
    var r = App.api('GET', '/shipments/' + encodeURIComponent(p.id));
    if (!r.ok) return { html: shell('/ops/shipments', '<div class="banner error" role="alert">' + esc(App.errMsg(r)) + '</div>') };
    var s = r.body, mk = s.market, cur = s.currency;
    var debit = 0, credit = 0;
    (s.ledger || []).forEach(function (e) { if (e.direction === 'DEBIT') debit += e.amountMinor; else credit += e.amountMinor; });
    var openIssues = s.issues.filter(function (i) { return i.status === 'OPEN'; });
    var acts = [];
    if (s.state === 'NEEDS_OPERATOR' || (s.state === 'MATCHING' && !(s.offers || []).some(function (o) { return o.status === 'PENDING'; }))) acts.push('<button class="btn" data-a="RETRY_MATCHING">Retry matching</button>');
    if (['ASSIGNED', 'EN_ROUTE_PICKUP', 'ARRIVED_PICKUP'].indexOf(s.state) >= 0) acts.push('<button class="btn secondary" data-a="REASSIGN_PRE_PICKUP">Reassign (pre-pickup)</button>');
    if (L.isPrePickup(s.state)) acts.push('<button class="btn danger secondary" data-a="CANCEL_PRE_PICKUP">Cancel (pre-pickup)</button>');
    if (L.IN_POSSESSION.indexOf(s.state) >= 0) acts.push('<button class="btn danger secondary" data-a="MARK_FAILED">Mark failed</button>');
    if (s.state === 'DELIVERED' && s.payment && s.payment.status === 'CAPTURED') acts.push('<button class="btn secondary" data-a="FULL_REFUND">Full refund</button>');
    if (s.state === 'FAILED' && s.payment && s.payment.status === 'MANUAL_REVIEW') acts.push('<button class="btn secondary" data-a="RESOLVE_FAILED_PAYMENT">Resolve payment</button>');
    acts.push('<button class="btn secondary" data-a="CREATE_ISSUE">Create issue</button>');
    var html = '<a href="#/ops/shipments" class="btn ghost">← Shipments</a>' +
      '<div class="card-head"><div><h1 style="margin-bottom:0">' + esc(s.id) + '</h1><p class="muted">' + esc(s.orgName) + ' · ' + esc(mname(mk)) + ' · ' + esc(App.vehicleLabel(s.vehicleClass)) + ' · ' + esc(s.service) + ' · source ' + esc(s.source) + (s.externalOrderId ? ' · ext ' + esc(s.externalOrderId) : '') + '</p></div>' + App.statusTag(s) + '</div>' +
      (s.overdue ? '<div class="banner error">! Overdue: latest committed drop-off was ' + esc(App.dt(s.latestDropoffAt, mk)) + '.</div>' : '') +
      '<section class="card"><h2>Actions</h2><div class="row">' + acts.join('') + '</div><p class="hint">All actions are validated server-side and logged. There is no "force delivered". Ineligible operators cannot be force-assigned.</p></section>' +
      '<div class="grid two">' +
      '<section class="card"><h3>Assignment & matching</h3><dl class="kv"><dt>Operator</dt><dd>' + (s.operator ? esc(s.operator.name) + ' · ' + esc(s.operator.plate) : '—') + '</dd><dt>Match round</dt><dd>' + esc(s.matchRound) + ' · attempts this round: ' + esc(s.attempts) + '</dd></dl>' +
      ((s.offers || []).length ? '<table class="data" style="margin-top:8px"><thead><tr><th>Offer</th><th>Operator</th><th>Status</th><th>Rank basis</th><th>Expires</th></tr></thead><tbody>' + s.offers.map(function (o) { return '<tr><td class="mono">' + esc(o.id) + '</td><td>' + esc(o.operatorId) + '</td><td>' + esc(o.status) + '</td><td>ETA ' + esc(o.etaMin) + ' min' + (o.rank && o.rank.manual ? ' (ops-directed)' : '') + '</td><td>' + esc(App.time(o.expiresAt, mk)) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">No offers yet.</p>') +
      (s.eligibleOperators ? '<p style="margin-top:8px;font-size:13px"><strong>Currently eligible:</strong> ' + (s.eligibleOperators.length ? s.eligibleOperators.map(function (e) { return esc(e.name) + ' (ETA ' + e.etaMin + 'm)'; }).join(', ') : 'none') + '</p>' +
        '<details><summary style="font-size:13px">Why others are excluded</summary><ul style="font-size:13px">' + s.excludedOperators.map(function (x) { return '<li>' + esc(x.operatorId) + ': ' + esc(x.reasons.join('; ')) + '</li>'; }).join('') + '</ul></details>' : '') + '</section>' +
      '<section class="card"><h3>Financials ' + App.simTag() + '</h3><dl class="kv"><dt>Payment</dt><dd>' + esc(s.payment ? s.payment.status : '—') + ' · ' + esc(s.payment ? s.payment.demoProviderRef : '') + '</dd><dt>Customer total</dt><dd>' + esc(App.money(s.totalMinor, cur)) + '</dd><dt>Platform fee</dt><dd>' + esc(App.money(s.quote.price.platformFeeMinor, cur)) + '</dd><dt>Operator payout</dt><dd>' + esc(App.money(s.quote.price.operatorPayoutMinor, cur)) + '</dd>' +
      '<dt>Invoice</dt><dd>' + (s.invoice ? esc(s.invoice.number) : '—') + '</dd><dt>Ledger</dt><dd>' + (s.ledger.length ? 'Debits ' + esc(App.money(debit, cur)) + ' = credits ' + esc(App.money(credit, cur)) + ' ' + (debit === credit ? '<span class="tag positive">✓ reconciled</span>' : '<span class="tag negative">✕ mismatch</span>') : 'No entries (not settled)') + '</dd></dl>' +
      (s.ledger.length ? '<table class="data" style="margin-top:8px"><thead><tr><th>Type</th><th>Account</th><th>Dr/Cr</th><th class="num">Amount</th></tr></thead><tbody>' + s.ledger.map(function (e) { return '<tr><td>' + esc(e.type) + '</td><td class="mono">' + esc(e.account) + '</td><td>' + esc(e.direction) + '</td><td class="num">' + esc(App.money(e.amountMinor, cur)) + '</td></tr>'; }).join('') + '</tbody></table>' : '') + '</section>' +
      '<section class="card"><h3>Quote snapshot (immutable)</h3><table class="breakdown">' + s.quote.price.lines.map(function (l) { return '<tr><td>' + esc(l.label) + '</td><td>' + esc(App.money(l.amountMinor, cur)) + '</td></tr>'; }).join('') + '<tr class="total"><td>Total</td><td>' + esc(App.money(s.totalMinor, cur)) + '</td></tr></table><p class="hint mono">quote ' + esc(s.quote.id) + ' · policy ' + esc(s.quote.policyVersion) + ' · hash ' + esc(s.quote.requestHash) + ' · route ' + esc(s.quote.routeSource) + '</p></section>' +
      '<section class="card"><h3>Original request</h3><dl class="kv"><dt>Pickup</dt><dd>' + esc(s.pickup.label) + '<br><small>' + esc(s.pickupContact.name) + ' · ' + esc(s.pickupInstructions || '') + '</small></dd><dt>Drop-off</dt><dd>' + esc(s.dropoff.label) + '<br><small>' + esc(s.dropoffContact.name) + ' · ' + esc(s.dropoffInstructions || '') + '</small></dd>' +
      '<dt>Items</dt><dd>' + s.items.map(function (i) { return i.quantity + ' × ' + esc(i.description) + ' (' + esc(UC.util.units.fmtDims({ l: i.lCm, w: i.wCm, h: i.hCm }, UC.config.markets[mk].units.length)) + ', ' + esc(UC.util.units.fmtWeight(i.kg, UC.config.markets[mk].units.weight)) + ')'; }).join('<br>') + '</dd>' +
      '<dt>Category</dt><dd>' + esc((UC.config.categoryById[s.category] || {}).label) + (s.enclosedRequired ? ' · enclosed' : '') + '</dd><dt>Deadlines</dt><dd>Latest drop-off ' + esc(App.dt(s.latestDropoffAt, mk)) + '</dd><dt>Correlation</dt><dd class="mono">' + esc(s.correlationId) + '</dd></dl></section>' +
      '</div>' +
      App.map({ pickup: { x: s.pickup.x, y: s.pickup.y, label: s.pickup.label }, dropoff: { x: s.dropoff.x, y: s.dropoff.y, label: s.dropoff.label }, driver: s.live.driver, segment: s.live.segment }) +
      '<div class="grid two" style="margin-top:12px"><section class="card"><h3>Issues</h3>' + (s.issues.length ? '<ul class="list-plain">' + s.issues.map(function (i) { return '<li><div class="row between"><span><span class="tag ' + (i.status === 'OPEN' ? (i.severity === 'HIGH' ? 'negative' : 'warning') : 'neutral') + '">' + esc(i.status) + ' · ' + esc(i.severity) + '</span> <strong>' + esc(i.label) + '</strong></span>' + (i.status === 'OPEN' ? '<button class="btn sm secondary" data-resolve="' + esc(i.id) + '">Resolve</button>' : '') + '</div><small>' + esc(i.detail) + ' — ' + esc(i.raisedBy.name) + ', ' + esc(App.dt(i.createdAt, mk)) + (i.resolution ? '<br>Resolution: ' + esc(i.resolution) : '') + '</small></li>'; }).join('') + '</ul>' : '<p class="muted">No issues.</p>') + '</section>' +
      App.proofBlock(s.proof, mk) + (s.pickupConfirmation ? '<section class="card"><h3>Pickup checklist</h3><p style="font-size:14px">Count ' + s.pickupConfirmation.itemCount + ' ✓ · condition ✓ · secured ✓ · within limits ✓ · ' + esc(App.dt(s.pickupConfirmation.at, mk)) + '</p></section>' : '') + '</div>' +
      '<section class="card"><h3>Audit trail (append-only events)</h3>' + App.timeline(s.events, mk, true) + '</section>';
    return {
      title: s.id + ' · Ops', html: shell('/ops/shipments', html), poll: true,
      mount: function (el) {
        App.qsa('[data-a]', el).forEach(function (b) { b.addEventListener('click', function () { opsAction(s, b.getAttribute('data-a')); }); });
        App.qsa('[data-resolve]', el).forEach(function (b) { b.addEventListener('click', function () { opsAction(s, 'RESOLVE_ISSUE', b.getAttribute('data-resolve')); }); });
      }
    };
  });

  function opsAction(s, action, issueId) {
    var reasonField = function (label, val) { return '<div class="field"><label for="rs">' + esc(label || 'Reason (logged)') + '</label><input type="text" id="rs" name="reason" value="' + esc(val || '') + '" required></div>'; };
    var cfg = {
      RETRY_MATCHING: { title: 'Retry matching', body: '<p>Starts a new matching round with the current eligible supply.</p>' + reasonField('Note (optional)', 'Supply available again'), label: 'Retry matching' },
      REASSIGN_PRE_PICKUP: { title: 'Reassign before pickup', label: 'Reassign', body: '<p>Releases ' + esc(s.operator ? s.operator.name : 'the operator') + ' atomically and returns the job to matching. Pick a target or let matching choose. The target must still accept.</p><div class="field"><label for="op">Target operator</label><select id="op" name="operatorId"><option value="">Automatic (next best eligible)</option>' +
        UC.config.operators.filter(function (o) { return o.market === s.market && o.id !== (s.operator && s.operator.id); }).map(function (o) { var el = (s.eligibleOperators || []).some(function (e) { return e.id === o.id; }); return '<option value="' + o.id + '">' + esc(o.name) + ' — ' + esc(App.vehicleLabel(o.vehicle.class)) + (el ? ' (eligible)' : ' (not eligible)') + '</option>'; }).join('') + '</select><div class="hint">Choosing a "not eligible" operator will be rejected by the server.</div></div>' + reasonField() },
      CANCEL_PRE_PICKUP: { title: 'Cancel before pickup', label: 'Cancel shipment', danger: true, body: '<p>Releases the payment hold once, cancels open offers and frees the operator.</p>' + reasonField() },
      MARK_FAILED: { title: 'Mark failed after pickup', label: 'Mark failed', danger: true, body: '<p>Terminal. Payment moves to manual review (no automatic capture or release). No payout for a failed job.</p>' + reasonField() },
      FULL_REFUND: { title: 'Full refund', label: 'Post refund', body: '<p>Posts a separate refund adjustment reversing customer charge, fee and payout. The original invoice and ledger stay immutable. Only one full refund is allowed.</p>' + reasonField() },
      RESOLVE_FAILED_PAYMENT: { title: 'Resolve failed-job payment', label: 'Resolve', body: '<fieldset style="border:0;padding:0"><legend class="label">Resolution</legend><label class="check"><input type="radio" name="resolution" value="RELEASE" checked><span>Release the synthetic hold</span></label><label class="check"><input type="radio" name="resolution" value="ESCALATE"><span>Escalate for review</span></label></fieldset>' + reasonField() },
      RESOLVE_ISSUE: { title: 'Resolve issue', label: 'Resolve', body: reasonField('Resolution (logged)') },
      CREATE_ISSUE: { title: 'Create issue', label: 'Create issue', body: '<div class="field"><label for="ic">Category</label><select id="ic" name="category">' + UC.config.issueCategories.map(function (c) { return '<option value="' + c.id + '">' + esc(c.label) + '</option>'; }).join('') + '</select></div><div class="field"><label for="dt">Detail</label><textarea id="dt" name="detail"></textarea></div>' }
    }[action];
    App.dialog({ title: cfg.title, body: cfg.body, confirmLabel: cfg.label, danger: cfg.danger, validate: function (v) { return action !== 'CREATE_ISSUE' && action !== 'RETRY_MATCHING' && !String(v.reason || '').trim() ? 'A reason is required.' : null; } }).then(function (v) {
      if (!v) return;
      var r = action === 'CREATE_ISSUE' ? App.api('POST', '/shipments/' + s.id + '/issues', v)
        : App.api('POST', '/ops/shipments/' + s.id + '/actions', Object.assign({ action: action, expectedVersion: s.version, issueId: issueId }, v));
      App.toast(r.ok ? cfg.title + ': done.' : App.errMsg(r), r.ok ? 'success' : 'error');
      App.render(false);
    });
  }

  // ---------------------------------------------------------------- operators
  var OF = { market: '', vehicleClass: '' };
  App.page('/ops/operators', 'ops', function () {
    var list = App.api('GET', '/ops/operators?market=' + OF.market + '&vehicleClass=' + OF.vehicleClass).body.items;
    var audit = App.api('GET', '/ops/audit').body.items;
    var html = '<h1>Operators</h1><div class="row" style="margin-bottom:12px"><div class="field" style="margin:0"><label for="om" style="font-size:12px">City</label><select id="om" data-of="market"><option value="">All</option><option value="DFW"' + (OF.market === 'DFW' ? ' selected' : '') + '>Dallas–Fort Worth</option><option value="GTA"' + (OF.market === 'GTA' ? ' selected' : '') + '>Toronto / GTA</option></select></div>' +
      '<div class="field" style="margin:0"><label for="ov" style="font-size:12px">Vehicle</label><select id="ov" data-of="vehicleClass"><option value="">All</option>' + UC.config.vehicleOrder.map(function (v) { return '<option value="' + v + '"' + (OF.vehicleClass === v ? ' selected' : '') + '>' + esc(App.vehicleLabel(v)) + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="table-wrap"><table class="data" data-testid="roster"><thead><tr><th>Operator</th><th>City</th><th>Vehicle</th><th>Online</th><th>Qualification (mock)</th><th>Vehicle status</th><th>Available until</th><th>Current job / offer</th><th>Offer-ready?</th><th>Actions</th></tr></thead><tbody>' +
      list.map(function (o) {
        return '<tr><td><strong>' + esc(o.name) + '</strong><br><small class="mono">' + esc(o.id) + '</small></td><td>' + esc(o.market) + '</td><td>' + esc(App.vehicleLabel(o.vehicle.class)) + '<br><small>' + esc(o.vehicle.enclosure) + '</small></td>' +
          '<td>' + (o.online ? '<span class="tag positive">Online</span>' : '<span class="tag neutral">Offline</span>') + '</td><td><span class="tag ' + (o.qualification === 'VERIFIED' ? 'positive' : 'negative') + '">' + esc(o.qualification) + '</span></td><td>' + (o.vehicleActive ? 'Active' : '<span class="tag negative">Disabled</span>') + '</td>' +
          '<td>' + esc(App.time(o.shiftEndAt, o.market)) + '</td><td>' + (o.currentShipmentId ? '<a href="#/ops/shipments/' + esc(o.currentShipmentId) + '">' + esc(o.currentShipmentId) + '</a>' : o.pendingOfferShipmentId ? 'Offer: ' + esc(o.pendingOfferShipmentId) : '—') + '</td>' +
          '<td>' + (o.readiness.ready ? '<span class="tag positive">✓ Ready</span>' : '<small>' + esc(o.readiness.reasons.join(' ')) + '</small>') + '</td>' +
          '<td><button class="btn sm secondary" data-edit="' + esc(o.id) + '" data-testid="edit-' + esc(o.id) + '">Change…</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<section class="card" style="margin-top:12px"><h2>Audit log</h2>' + (audit.length ? '<ul class="list-plain">' + audit.map(function (a) { return '<li><strong>' + esc(a.target) + '</strong> ' + esc(JSON.stringify(a.changes)) + ' — “' + esc(a.reason) + '” <small>· ' + esc(a.actor.name) + ' · ' + esc(App.dt(a.at, 'DFW')) + '</small></li>'; }).join('') + '</ul>' : '<p class="muted">No ops changes yet.</p>') + '</section>';
    return {
      title: 'Operators', html: shell('/ops/operators', html), poll: true,
      mount: function (el) {
        App.qsa('[data-of]', el).forEach(function (s) { s.addEventListener('change', function () { OF[s.getAttribute('data-of')] = s.value; App.render(false); }); });
        App.qsa('[data-edit]', el).forEach(function (b) {
          b.addEventListener('click', function () {
            var o = list.filter(function (x) { return x.id === b.getAttribute('data-edit'); })[0];
            App.dialog({
              title: 'Update ' + o.name + ' (demo)', confirmLabel: 'Save with audit',
              body: '<label class="check"><input type="checkbox" name="online"' + (o.online ? ' checked' : '') + '><span>Online / available</span></label>' +
                '<div class="field"><label for="q">Mock qualification</label><select id="q" name="qualification">' + ['VERIFIED', 'PENDING', 'EXPIRED'].map(function (q) { return '<option' + (o.qualification === q ? ' selected' : '') + '>' + q + '</option>'; }).join('') + '</select></div>' +
                '<label class="check"><input type="checkbox" name="vehicleActive"' + (o.vehicleActive ? ' checked' : '') + '><span>Vehicle active</span></label>' +
                '<div class="field"><label for="r">Reason (audit log)</label><input type="text" id="r" name="reason" required></div>',
              validate: function (v) { return String(v.reason || '').trim() ? null : 'A reason is required for the audit log.'; }
            }).then(function (v) {
              if (!v) return;
              var r = App.api('POST', '/ops/operators/' + o.id, v);
              App.toast(r.ok ? 'Saved and logged.' : App.errMsg(r), r.ok ? 'success' : 'error'); App.render(false);
            });
          });
        });
      }
    };
  });

  // ---------------------------------------------------------------- analytics
  var AF = { market: '', date: 'all' };
  App.page('/ops/analytics', 'ops', function () {
    var m = App.api('GET', '/ops/metrics?date=' + encodeURIComponent(AF.date) + (AF.market ? '&market=' + AF.market : '')).body;
    var anyMarket = m.markets[Object.keys(m.markets)[0]];
    var html = '<div class="row between"><h1>Analytics</h1><span class="tag sim">Demo analytics — fictional data, not evidence of demand</span></div>' +
      '<div class="row" style="margin-bottom:12px"><div class="field" style="margin:0"><label for="am" style="font-size:12px">City</label><select id="am" data-af="market"><option value="">All (separate currencies)</option><option value="DFW"' + (AF.market === 'DFW' ? ' selected' : '') + '>Dallas–Fort Worth</option><option value="GTA"' + (AF.market === 'GTA' ? ' selected' : '') + '>Toronto / GTA</option></select></div>' +
      '<div class="field" style="margin:0"><label for="ad" style="font-size:12px">Date (market local)</label><select id="ad" data-af="date"><option value="all"' + (AF.date === 'all' ? ' selected' : '') + '>All time</option><option value="' + esc(anyMarket.today) + '"' + (AF.date === anyMarket.today ? ' selected' : '') + '>Today (' + esc(anyMarket.today) + ')</option><option value="2026-12-20"' + (AF.date === '2026-12-20' ? ' selected' : '') + '>2026-12-20</option></select></div></div>' +
      Object.keys(m.markets).map(function (k) {
        var x = m.markets[k], f = x.funnel, max = Math.max(1, f.validQuoteSessions, f.bookings);
        var bar = function (label, v) { return '<div class="bar-row"><span>' + esc(label) + '</span><span class="track" aria-hidden="true"><span class="fill" style="display:block;width:' + Math.round(100 * v / max) + '%"></span></span><strong>' + v + '</strong></div>'; };
        var rate = function (r) { return '<tr><td>' + esc(r.label) + '</td><td class="num">' + r.num + ' / ' + r.den + '</td><td class="num"><strong>' + pctTxt(r) + '</strong></td></tr>'; };
        var e = x.economics, c = x.currency;
        return '<section class="card"><div class="card-head"><h2>' + esc(x.name) + '</h2><span class="tag neutral">' + esc(c) + '</span></div><div class="grid two">' +
          '<div><h3>Funnel</h3>' + bar('Valid quote sessions', f.validQuoteSessions) + bar('Bookings', f.bookings) + bar('Assigned', f.assigned) + bar('Delivered', f.delivered) + (f.bookings === 0 ? '<p class="muted">No bookings for this filter.</p>' : '') + '</div>' +
          '<div><h3>Economics (illustrative)</h3><table class="breakdown"><tr><td>Completed GMV (net of refunds)</td><td>' + esc(App.money(e.gmvMinor, c)) + '</td></tr><tr><td>Gross platform fee</td><td>' + esc(App.money(e.feeMinor, c)) + '</td></tr><tr><td>Operator payouts</td><td>' + esc(App.money(e.payoutMinor, c)) + '</td></tr><tr><td>Refunds</td><td>' + esc(App.money(e.refundsMinor, c)) + '</td></tr>' +
          '<tr><td>Modeled variable cost (' + e.completedJobs + ' jobs × ' + esc(App.money(e.variableCostPerJobMinor, c)) + ')</td><td>−' + esc(App.money(e.modeledVariableCostMinor, c)) + '</td></tr><tr class="total"><td>Contribution (fee − variable cost)</td><td>' + esc(App.money(e.contributionMinor, c)) + '</td></tr></table><p class="hint">Variable cost per job is a config assumption, not Uber economics.</p></div></div>' +
          '<h3 style="margin-top:12px">Rates (with denominators)</h3><div class="table-wrap"><table class="data"><thead><tr><th>Metric</th><th class="num">n / d</th><th class="num">Rate</th></tr></thead><tbody>' +
          rate(Object.assign({}, x.rates.matchRate, { label: 'Match rate — ' + x.rates.matchRate.label })) + rate(Object.assign({}, x.rates.offerAcceptance, { label: 'Offer acceptance — ' + x.rates.offerAcceptance.label })) + rate(Object.assign({}, x.rates.onTime, { label: 'On-time — ' + x.rates.onTime.label })) +
          rate(Object.assign({}, x.rates.cancelRate, { label: 'Cancel rate — ' + x.rates.cancelRate.label })) + rate(Object.assign({}, x.rates.failRate, { label: 'Failure rate — ' + x.rates.failRate.label })) + rate(Object.assign({}, x.rates.utilization, { label: 'Utilization proxy — ' + x.rates.utilization.label })) +
          '<tr><td>Time to match (accepted − matching start)</td><td class="num">n=' + x.timeToMatch.n + '</td><td class="num"><strong>' + (x.timeToMatch.medianSec != null ? 'median ' + Math.round(x.timeToMatch.medianSec) + 's · p90 ' + Math.round(x.timeToMatch.p90Sec) + 's' : '—') + '</strong></td></tr></tbody></table></div>' +
          '<h3 style="margin-top:12px">By vehicle class</h3><div class="table-wrap"><table class="data"><thead><tr><th>Class</th><th class="num">Bookings</th><th class="num">Delivered</th><th class="num">Online eligible</th></tr></thead><tbody>' + x.byVehicle.map(function (v) { return '<tr><td>' + esc(App.vehicleLabel(v.vehicleClass)) + '</td><td class="num">' + v.bookings + '</td><td class="num">' + v.delivered + '</td><td class="num">' + x.supply[v.vehicleClass].onlineEligible + '</td></tr>'; }).join('') + '</tbody></table></div></section>';
      }).join('') + '<p class="hint">Small fixture dataset: not statistically meaningful and not evidence of demand. Pilot gates (e.g. ≥95% match rate) are hypotheses from the PRD, not results.</p>';
    return {
      title: 'Analytics', html: shell('/ops/analytics', html), poll: true,
      mount: function (el) { App.qsa('[data-af]', el).forEach(function (s) { s.addEventListener('change', function () { AF[s.getAttribute('data-af')] = s.value; App.render(false); }); }); }
    };
  });

  // ---------------------------------------------------------------- integrations (mock DMS)
  var D = { partId: 'dms_bumper', partnerToken: null, quoteReq: null, quoteRes: null, createReq: null, createRes: null, idem: null, log: [] };
  function partnerCall(method, path, body, idem) {
    if (!D.partnerToken) {
      var s = UC.server.handle({ method: 'POST', path: '/api/v1/demo/session', body: { userId: 'u_partner_metro' } });
      D.partnerToken = s.body.token;
    }
    var headers = { Authorization: 'Bearer ' + D.partnerToken };
    if (idem) headers['Idempotency-Key'] = idem;
    var res = UC.server.handle({ method: method, path: '/api/v1' + path, body: body, headers: headers });
    if (res.status === 401) { D.partnerToken = null; return partnerCall(method, path, body, idem); }
    D.log.unshift({ method: method, path: '/api/v1' + path, status: res.status, idem: idem || null });
    return res;
  }
  function dmsRequest(part) {
    return {
      source: 'DMS', externalOrderId: part.externalOrderId, pickupLocationId: part.pickupLocationId, dropoffLocationId: part.dropoffLocationId, service: 'ASAP',
      category: 'AUTO_PARTS', enclosedRequired: part.enclosedRequired, handling: { shipperReady: true, recipientReady: true, extraHelp: false },
      items: [{ description: part.description, quantity: part.quantity, lengthIn: part.lengthIn, widthIn: part.widthIn, heightIn: part.heightIn, weightLb: part.weightLb, stackable: false, category: 'AUTO_PARTS' }]
    };
  }
  function json(o) { return '<pre class="json">' + esc(JSON.stringify(o, null, 2)) + '</pre>'; }
  App.page('/ops/integrations', 'ops', function () {
    var part = UC.config.dmsParts.filter(function (p) { return p.id === D.partId; })[0];
    var ob = App.api('GET', '/ops/outbox').body;
    var html = '<h1>Partner integration</h1><div class="banner info">A fictitious dealership management system (DMS) books Cargo through the <strong>same local API</strong> the business screens use. Synthetic IDs, local calls only — no network egress, no real DMS, dealer or Uber systems.</div>' +
      '<div class="grid two"><section class="card"><h2>1. DMS selects a part purchase</h2><div class="field"><label for="dp">Synthetic purchase order</label><select id="dp" data-part>' + UC.config.dmsParts.map(function (p) { return '<option value="' + p.id + '"' + (p.id === D.partId ? ' selected' : '') + '>' + esc(p.externalOrderId + ' — ' + p.description) + '</option>'; }).join('') + '</select></div>' +
      '<dl class="kv"><dt>Dealer</dt><dd>Metro Parts Demo (partner client: u_partner_metro)</dd><dt>Pickup</dt><dd>' + esc(UC.config.locationById[part.pickupLocationId].label) + '</dd><dt>Drop-off</dt><dd>' + esc(UC.config.locationById[part.dropoffLocationId].label) + '</dd><dt>Dims</dt><dd>' + part.lengthIn + ' × ' + part.widthIn + ' × ' + part.heightIn + ' in, ' + part.weightLb + ' lb</dd></dl>' +
      '<div class="row" style="margin-top:10px"><button class="btn" data-dq data-testid="dms-quote">2. POST /api/v1/quotes</button><button class="btn" data-dc data-testid="dms-create"' + (D.quoteRes && D.quoteRes.status < 300 ? '' : ' disabled') + '>3. POST /api/v1/shipments</button></div>' +
      '<div class="row" style="margin-top:8px"><button class="btn sm secondary" data-dup' + (D.createRes ? '' : ' disabled') + '>Resend same idempotency key</button><button class="btn sm secondary" data-conflict' + (D.createRes ? '' : ' disabled') + '>Same key, changed payload</button></div>' +
      (D.createRes && D.createRes.status < 300 ? '<div class="banner success" style="margin-top:10px">4. Created <a href="#/ops/shipments/' + esc(D.createRes.body.shipment.id) + '"><strong>' + esc(D.createRes.body.shipment.id) + '</strong></a> (source=DMS). It appears in Metro Parts Demo\'s business view and the normal operator flow — no special automotive workflow.' + (D.createRes.body.idempotentReplay ? ' <strong>Idempotent replay: same shipment returned.</strong>' : '') + '</div>' : '') +
      (D.createRes && D.createRes.status >= 300 ? '<div class="banner error" style="margin-top:10px">HTTP ' + D.createRes.status + ': ' + esc(D.createRes.body.error.code) + ' — ' + esc(D.createRes.body.error.message) + '</div>' : '') +
      '</section><section class="card"><h2>Request / response</h2>' +
      (D.quoteReq ? '<h4>POST /api/v1/quotes <small class="muted">Authorization: Bearer demo_•••</small></h4>' + json(D.quoteReq) + '<h4>→ ' + D.quoteRes.status + '</h4>' + json(D.quoteRes.body) : '<p class="muted">Run step 2 to see the live local request and response.</p>') +
      (D.createReq ? '<h4>POST /api/v1/shipments <small class="muted">Idempotency-Key: ' + esc(D.idem) + '</small></h4>' + json(D.createReq) + '<h4>→ ' + D.createRes.status + '</h4>' + json(D.createRes.body) : '') + '</section></div>' +
      '<section class="card"><div class="card-head"><h2>6. Webhook outbox → mock DMS receiver</h2><div class="row"><label for="fn" style="font-size:13px">Receiver fails next</label><select id="fn" data-failnext>' + [0, 1, 2, 3].map(function (n) { return '<option' + (ob.receiver.failNext === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select><span style="font-size:13px">deliveries</span></div></div>' +
      '<p class="hint">Events are written to the outbox in the same transaction as the shipment event, signed with a shared synthetic HMAC secret, delivered locally on the simulation clock, retried with backoff (30s, 2m, 10m) and de-duplicated by eventId at the receiver. Replays never create a new shipment or domain event.</p>' +
      '<div class="table-wrap"><table class="data" data-testid="outbox"><thead><tr><th>Event</th><th>Shipment</th><th>Status</th><th>Attempts</th><th>Last result</th><th>Signature</th><th></th></tr></thead><tbody>' +
      (ob.items.length ? ob.items.slice(0, 40).map(function (o) { return '<tr><td><span class="mono">' + esc(o.eventType) + '</span><br><small class="mono">' + esc(o.eventId) + '</small></td><td><a href="#/ops/shipments/' + esc(o.shipmentId) + '">' + esc(o.shipmentId) + '</a></td><td><span class="tag ' + (o.deliveryStatus === 'DELIVERED' ? 'positive' : o.deliveryStatus === 'FAILED' ? 'negative' : 'warning') + '">' + esc(o.deliveryStatus) + '</span>' + (o.nextAttemptAt ? '<br><small>next ' + esc(App.time(o.nextAttemptAt, 'DFW')) + '</small>' : '') + '</td><td>' + o.attempts + '</td><td><small>' + esc(o.lastResult || '—') + '</small></td><td><small class="mono">' + esc(o.signature.slice(0, 22)) + '…</small></td><td><button class="btn sm secondary" data-retry="' + esc(o.id) + '">' + (o.deliveryStatus === 'DELIVERED' ? 'Replay' : 'Retry now') + '</button></td></tr>'; }).join('') : '<tr><td colspan="7">No webhook events yet.</td></tr>') + '</tbody></table></div>' +
      '<h3 style="margin-top:12px">Receiver log</h3>' + (ob.receiver.log.length ? '<ul class="list-plain" style="font-size:13px">' + ob.receiver.log.slice(0, 12).map(function (l) { return '<li><span class="tag ' + (l.result === 'ACCEPTED' ? 'positive' : l.result === 'DUPLICATE_IGNORED' ? 'info' : 'negative') + '">' + esc(l.result) + '</span> ' + esc(l.eventType) + ' <span class="mono">' + esc(l.eventId) + '</span> attempt ' + l.attempt + (l.manual ? ' (manual)' : '') + ' · ' + esc(App.time(l.at, 'DFW')) + '</li>'; }).join('') + '</ul><p class="hint">' + ob.receiver.appliedCount + ' unique events applied by the receiver.</p>' : '<p class="muted">No deliveries yet.</p>') + '</section>';
    return {
      title: 'Integrations', html: shell('/ops/integrations', html), poll: true,
      mount: function (el) {
        App.qs('[data-part]', el).addEventListener('change', function (e) { D.partId = e.target.value; D.quoteReq = D.quoteRes = D.createReq = D.createRes = null; D.idem = null; App.render(false); });
        App.qs('[data-dq]', el).addEventListener('click', function () { D.quoteReq = dmsRequest(part); D.quoteRes = partnerCall('POST', '/quotes', D.quoteReq); D.createReq = D.createRes = null; App.render(false); });
        var dc = App.qs('[data-dc]', el);
        if (dc) dc.addEventListener('click', function () {
          var best = D.quoteRes.body.options.filter(function (o) { return o.recommended; })[0];
          D.idem = 'dms-' + part.externalOrderId + '-' + Date.now().toString(36);
          D.createReq = { quoteId: best.quoteId, request: Object.assign({}, D.quoteReq, { reference: part.externalOrderId, pickupContact: { name: 'Recycler counter (synthetic)', phoneLabel: 'Synthetic contact' }, dropoffContact: { name: 'Metro service bay (synthetic)', phoneLabel: 'Synthetic contact' }, declarationAccepted: true, parcelAcknowledged: true }) };
          D.createRes = partnerCall('POST', '/shipments', D.createReq, D.idem); App.render(false);
        });
        var du = App.qs('[data-dup]', el); if (du) du.addEventListener('click', function () { D.createRes = partnerCall('POST', '/shipments', D.createReq, D.idem); App.toast(D.createRes.status < 300 ? 'Same key + same payload → same shipment (no duplicate).' : App.errMsg(D.createRes)); App.render(false); });
        var cf = App.qs('[data-conflict]', el); if (cf) cf.addEventListener('click', function () { var changed = JSON.parse(JSON.stringify(D.createReq)); changed.request.reference = 'CHANGED-' + changed.request.reference; var res = partnerCall('POST', '/shipments', changed, D.idem); App.toast('HTTP ' + res.status + ' ' + (res.body.error ? res.body.error.code : ''), res.status === 409 ? '' : 'error'); App.render(false); });
        App.qs('[data-failnext]', el).addEventListener('change', function (e) { App.api('POST', '/ops/receiver', { failNext: +e.target.value }); App.toast('Mock receiver will fail the next ' + e.target.value + ' deliveries.'); });
        App.qsa('[data-retry]', el).forEach(function (b) { b.addEventListener('click', function () { var r = App.api('POST', '/ops/outbox/' + b.getAttribute('data-retry') + '/retry', {}); App.toast(r.ok ? 'Delivered locally: ' + r.body.row.lastResult + (r.body.domainEventsUnchanged ? ' · no new domain event' : '') : App.errMsg(r)); App.render(false); }); });
      }
    };
  });

  // ---------------------------------------------------------------- demo controls
  var lastScenario = null;
  App.page('/ops/demo', 'ops', function () {
    var clock = App.api('GET', '/demo/clock', null, { token: '-' }).body;
    var settings = App.api('GET', '/ops/demo/settings').body.demo;
    var html = '<h1>Demo controls</h1><div class="banner warning">These controls exist only for the demonstration. They drive the deterministic simulation scheduler (offer expiry, scheduled dispatch, route progress, webhooks).</div>' +
      '<div class="grid two"><section class="card"><h2>Simulation clock</h2><p style="font-size:20px;font-weight:700;margin:0" data-testid="sim-clock">' + esc(UC.util.time.fmt(clock.now, App.tz('DFW'), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })) + ' Dallas</p>' +
      '<p class="muted">' + esc(UC.util.time.fmt(clock.now, App.tz('GTA'), { hour: 'numeric', minute: '2-digit' })) + ' Toronto · ' + esc(new Date(clock.now).toISOString()) + ' UTC · ' + (clock.running ? 'running at ' + clock.speed + '×' : 'paused') + '</p>' +
      '<div class="row"><button class="btn" data-clock="' + (clock.running ? 'pause' : 'resume') + '">' + (clock.running ? 'Pause' : 'Resume') + '</button><button class="btn secondary" data-adv="30">+30 sec</button><button class="btn secondary" data-adv="300">+5 min</button><button class="btn secondary" data-adv="1800">+30 min</button></div>' +
      '<div class="row" style="margin-top:8px"><button class="btn secondary" data-clock="nextDispatch"' + (clock.nextDispatchAt ? '' : ' disabled') + '>Advance to next scheduled dispatch' + (clock.nextDispatchAt ? ' (' + esc(App.time(clock.nextDispatchAt, 'DFW')) + ' Dallas)' : '') + '</button><button class="btn secondary" data-clock="routeProgress">Advance route progress</button></div>' +
      '<div class="row" style="margin-top:8px"><label for="spd">Speed</label><select id="spd" data-speed>' + [1, 2, 5, 10].map(function (x) { return '<option value="' + x + '"' + (clock.speed === x ? ' selected' : '') + '>' + x + '×</option>'; }).join('') + '</select></div>' +
      '<label class="check" style="margin-top:8px"><input type="checkbox" data-autoaccept' + (settings.autoAccept ? ' checked' : '') + '><span>Demo runner: auto-accept offers (off by default — the user-driven path is primary)</span></label></section>' +
      '<section class="card"><h2>Reset demo</h2><p>Restores the known fixture dataset and signs out every tab. Clears only demo data stored in this browser; source and config are untouched.</p><button class="btn danger" data-reset data-testid="reset-demo">Reset demo data…</button></section></div>' +
      '<section class="card"><h2>Scenarios</h2>' + (lastScenario ? '<div class="banner ' + (lastScenario.ok ? 'success' : 'error') + '" role="status" data-testid="scenario-result"><strong>' + esc(lastScenario.title) + ':</strong> ' + esc(lastScenario.message) + (lastScenario.next ? '<ol style="margin:6px 0 0;padding-left:18px">' + lastScenario.next.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ol>' : '') + (lastScenario.shipmentId ? '<p style="margin:6px 0 0"><a href="#/ops/shipments/' + esc(lastScenario.shipmentId) + '">Open ' + esc(lastScenario.shipmentId) + ' in ops</a></p>' : '') + '</div>' : '') +
      '<div class="grid three">' + Object.keys(UC.seed.scenarios).map(function (k) { return '<div class="card" style="margin:0"><h3>' + esc(UC.seed.scenarios[k].title) + '</h3><button class="btn sm" data-scn="' + k + '" data-testid="scn-' + k + '">Set up</button></div>'; }).join('') + '</div></section>';
    return {
      title: 'Demo controls', html: shell('/ops/demo', html), poll: true,
      mount: function (el) {
        App.qsa('[data-clock]', el).forEach(function (b) { b.addEventListener('click', function () { var r = App.api('POST', '/ops/demo/clock', { action: b.getAttribute('data-clock') }); App.toast(r.ok ? 'Clock updated.' : App.errMsg(r), r.ok ? '' : 'error'); App.renderBar(); App.render(false); }); });
        App.qsa('[data-adv]', el).forEach(function (b) { b.addEventListener('click', function () { var r = App.api('POST', '/ops/demo/clock', { action: 'advance', seconds: +b.getAttribute('data-adv') }); App.toast(r.ok ? 'Advanced ' + App.dur(+b.getAttribute('data-adv') * 1000) + '. Due work processed.' : App.errMsg(r), r.ok ? '' : 'error'); App.renderBar(); App.render(false); }); });
        App.qs('[data-speed]', el).addEventListener('change', function (e) { App.api('POST', '/ops/demo/clock', { action: 'speed', speed: +e.target.value }); App.renderBar(); App.render(false); });
        App.qs('[data-autoaccept]', el).addEventListener('change', function (e) { App.api('POST', '/ops/demo/settings', { autoAccept: e.target.checked }); App.toast('Auto-accept ' + (e.target.checked ? 'enabled' : 'disabled') + '.'); });
        App.qsa('[data-scn]', el).forEach(function (b) { b.addEventListener('click', function () { var r = App.api('POST', '/ops/demo/scenarios/' + b.getAttribute('data-scn'), {}); lastScenario = r.ok ? r.body.result : { ok: false, title: 'Scenario', message: App.errMsg(r) }; App.render(false); }); });
        App.qs('[data-reset]', el).addEventListener('click', function () {
          App.dialog({ title: 'Reset all demo data?', danger: true, confirmLabel: 'Reset demo', body: '<p>This restores the seeded fixtures and signs out all tabs (including this one — you will be signed back in as operations).</p><div class="field"><label for="rc">Type RESET to confirm</label><input type="text" id="rc" name="confirm" autocomplete="off" data-testid="reset-confirm"></div>', validate: function (v) { return v.confirm === 'RESET' ? null : 'Type RESET in capitals to confirm.'; } }).then(function (v) {
            if (!v) return;
            var r = App.api('POST', '/ops/demo/reset', { confirm: v.confirm });
            if (!r.ok) { App.toast(App.errMsg(r), 'error'); return; }
            lastScenario = null; App._barSig = null;
            App.signIn('u_ops');
            App.toast('Demo reset to fixtures. Other tabs were signed out.', 'success');
            App.render(true);
          });
        });
      }
    };
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
