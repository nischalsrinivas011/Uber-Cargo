/* Business experience (mobile-first): home, booking wizard, shipments, tracking, billing, profile. */
(function (root) {
  'use strict';
  var UC = root.UC, App = UC.app, esc = App.esc, L = UC.lifecycle;

  var TABS = [
    { href: '/business', label: 'Home', icon: '⌂' },
    { href: '/business/shipments', label: 'Shipments', icon: '☰' },
    { href: '/business/billing', label: 'Billing', icon: '＄' },
    { href: '/business/profile', label: 'Account', icon: '◉' }
  ];
  function shell(current, inner, wide) { return '<div class="page' + (wide ? ' wide' : '') + '">' + inner + App.footer() + '</div>' + App.navTabs(TABS, current); }
  function mkt() { return App.me.market; }
  function money(m) { return App.money(m, mkt().currency); }

  function shipmentCard(s) {
    return '<a class="ship-card" href="#/business/shipments/' + esc(s.id) + '" data-testid="ship-' + esc(s.id) + '"><div class="card">' +
      '<div class="card-head"><div><strong>' + esc(s.id) + '</strong> <small>' + esc(App.vehicleLabel(s.vehicleClass)) + (s.reference ? ' · ' + esc(s.reference) : '') + '</small></div>' + App.statusTag(s) + '</div>' +
      '<div style="font-size:14px;margin-top:6px">' + esc(s.pickup.label) + ' <span aria-hidden="true">→</span><span class="sr-only">to</span> ' + esc(s.dropoff.label) + '</div>' +
      '<div class="row between" style="margin-top:6px;font-size:13px"><span class="muted">' + (s.service === 'SCHEDULED' && s.pickupWindowStart ? 'Pickup ' + esc(App.dt(s.pickupWindowStart, s.market)) : 'Booked ' + esc(App.dt(s.createdAt, s.market))) + '</span><strong>' + esc(App.money(s.totalMinor, s.currency)) + '</strong></div>' +
      (s.overdue ? '<div class="tag negative" style="margin-top:6px">! Past committed drop-off</div>' : '') +
      (s.openIssueCount ? '<div class="tag warning" style="margin-top:6px">! ' + s.openIssueCount + ' open issue(s)</div>' : '') +
      '</div></a>';
  }

  // ---------------------------------------------------------------- home
  App.page('/business', 'business', function () {
    var me = App.me;
    var active = App.api('GET', '/shipments?active=true&pageSize=10').body.items;
    var recent = App.api('GET', '/shipments?active=false&pageSize=4').body.items;
    var notes = App.api('GET', '/notifications').body;
    var locs = App.api('GET', '/locations').body.items.filter(function (l) { return l.saved || l.favorite; });
    var draft = App.api('GET', '/drafts/current').body.draft;
    var html = '<p class="muted" style="margin:0">' + esc(me.org.name) + ' · ' + esc(mkt().name) + ' · ' + esc(mkt().currency) + '</p>' +
      '<h1>Hi ' + esc(me.user.name.split(' ')[0]) + '</h1>' +
      '<a class="btn lg" href="#/business/book" data-testid="book-cta">＋ Book a shipment</a>' +
      (draft ? '<p style="margin-top:8px;font-size:14px"><a href="#/business/book">Continue your saved draft →</a></p>' : '') +
      '<h2 style="margin-top:20px">Active shipments</h2>' +
      (active.length ? active.map(shipmentCard).join('') : '<div class="empty">No active shipments. Book one to get an upfront quote in about a minute.</div>') +
      '<div class="grid two" style="margin-top:12px"><section class="card"><h3>Recent activity</h3>' +
      (notes.items.length ? '<ul class="list-plain">' + notes.items.slice(0, 6).map(function (n) { return '<li><a href="#/business/shipments/' + esc(n.shipmentId) + '">' + esc(n.shipmentId) + '</a> — ' + esc(n.text) + '<br><small>' + esc(App.dt(n.at, mkt().id)) + ' · in-app notification (mock)</small></li>'; }).join('') + '</ul>' : '<p class="muted">Nothing yet.</p>') +
      (notes.unread ? '<button class="btn sm secondary" data-markread>Mark all read (' + notes.unread + ')</button>' : '') + '</section>' +
      '<section class="card"><h3>Saved & favorite locations</h3><ul class="list-plain">' + locs.map(function (l) { return '<li>' + (l.favorite ? '<span aria-label="Favorite">★</span> ' : '') + '<strong>' + esc(l.label) + '</strong><br><small>' + esc(l.address) + '</small></li>'; }).join('') + '</ul><a href="#/business/profile">Manage favorites</a></section></div>' +
      '<h2 style="margin-top:12px">Recently completed</h2>' + (recent.length ? recent.map(shipmentCard).join('') : '<div class="empty">No completed shipments yet.</div>');
    return {
      title: 'Business home', html: shell('/business', html), poll: true,
      mount: function (el) {
        var b = App.qs('[data-markread]', el);
        if (b) b.addEventListener('click', function () { App.api('POST', '/notifications/read', {}); App.render(false); });
      }
    };
  });

  // ---------------------------------------------------------------- booking wizard
  var B = { d: null, quote: null, quoteSig: null, selected: null, errors: {}, idem: null, submitting: false, loadedFor: null, banner: null };

  function blankDraft() {
    return {
      step: 1, pickupLocationId: '', dropoffLocationId: '', service: 'ASAP', windowStartLocal: '', windowEndLocal: '',
      pickupContact: { name: '', phoneLabel: '' }, dropoffContact: { name: '', phoneLabel: '' }, pickupInstructions: '', dropoffInstructions: '',
      category: '', reference: '', cargoDescription: '',
      items: [{ description: '', quantity: 1, length: '', width: '', height: '', weight: '', stackable: false, fragile: false }],
      enclosedRequired: false, handling: { shipperReady: true, recipientReady: true, extraHelp: false },
      declarationAccepted: false, parcelAcknowledged: false
    };
  }
  function ensureDraft() {
    var key = App.me.user.id + '|' + (App._clock && App._clock.seededAt);
    if (B.d && B.loadedFor === key) return;
    var server = App.api('GET', '/drafts/current').body.draft;
    B.d = server ? Object.assign(blankDraft(), JSON.parse(JSON.stringify(server.inputs))) : blankDraft();
    if (!B.d.windowStartLocal && B.d.pickupWindowStartLocal) B.d.windowStartLocal = B.d.pickupWindowStartLocal;
    B.quote = null; B.quoteSig = null; B.selected = null; B.errors = {}; B.idem = null; B.loadedFor = key;
  }
  var saveTimer = null;
  function saveDraft() { clearTimeout(saveTimer); saveTimer = setTimeout(function () { App.api('PUT', '/drafts/current', { draft: B.d }); }, 400); }
  function priceSig(d) {
    return JSON.stringify([d.pickupLocationId, d.dropoffLocationId, d.service, d.service === 'SCHEDULED' ? [d.windowStartLocal, d.windowEndLocal] : null, d.category, d.enclosedRequired, d.handling, d.items]);
  }
  function toRequest(d) {
    var r = {
      pickupLocationId: d.pickupLocationId, dropoffLocationId: d.dropoffLocationId, service: d.service, category: d.category,
      enclosedRequired: !!d.enclosedRequired, handling: d.handling, reference: d.reference || undefined, cargoDescription: d.cargoDescription || undefined,
      items: d.items.map(function (i) { return { description: i.description, quantity: i.quantity === '' ? NaN : Number(i.quantity), length: i.length, width: i.width, height: i.height, weight: i.weight, stackable: !!i.stackable, fragile: !!i.fragile }; }),
      pickupContact: d.pickupContact, dropoffContact: d.dropoffContact, pickupInstructions: d.pickupInstructions, dropoffInstructions: d.dropoffInstructions,
      declarationAccepted: !!d.declarationAccepted, parcelAcknowledged: !!d.parcelAcknowledged, source: 'BUSINESS_PORTAL'
    };
    if (d.service === 'SCHEDULED') { r.pickupWindowStartLocal = d.windowStartLocal; r.pickupWindowEndLocal = d.windowEndLocal; }
    return r;
  }
  function fieldErr(name) { return B.errors[name] ? '<div class="err" id="err-' + esc(name.replace(/\./g, '-')) + '">' + esc(B.errors[name]) + '</div>' : ''; }
  function inv(name) { return B.errors[name] ? ' aria-invalid="true" aria-describedby="err-' + esc(name.replace(/\./g, '-')) + '"' : ''; }
  function u() { return mkt().units; }

  function locOptions(locs, selected) {
    var groups = { saved: [], fav: [], other: [] };
    locs.forEach(function (l) { (l.saved ? groups.saved : l.favorite ? groups.fav : groups.other).push(l); });
    function opts(arr) { return arr.map(function (l) { return '<option value="' + esc(l.id) + '"' + (l.id === selected ? ' selected' : '') + '>' + (l.favorite ? '★ ' : '') + esc(l.label) + '</option>'; }).join(''); }
    return '<option value="">Choose a demo location…</option>' +
      (groups.saved.length ? '<optgroup label="Your saved locations">' + opts(groups.saved) + '</optgroup>' : '') +
      (groups.fav.length ? '<optgroup label="Favorites">' + opts(groups.fav) + '</optgroup>' : '') +
      '<optgroup label="Other demo sites (fictional)">' + opts(groups.other) + '</optgroup>';
  }
  function locInfo(locs, id) {
    var l = locs.filter(function (x) { return x.id === id; })[0];
    if (!l) return '';
    var st = UC.config.siteTypes.filter(function (s) { return s.id === l.siteType; })[0];
    return '<div class="hint">' + esc(l.address) + '<br>Site: ' + esc(st ? st.label : l.siteType) + ' · Access: ' + esc(l.access) + '</div>';
  }

  function stepper(step) {
    var names = ['Route & timing', 'Cargo', 'Vehicle & quote', 'Review'];
    return '<ol class="stepper" aria-label="Booking progress">' + names.map(function (n, i) {
      var cls = i + 1 < step ? 'done' : i + 1 === step ? 'current' : '';
      return '<li class="' + cls + '"' + (i + 1 === step ? ' aria-current="step"' : '') + '><div class="bar"></div>' + (i + 1) + '. ' + esc(n) + '</li>';
    }).join('') + '</ol>';
  }

  function renderStep1(locs) {
    var d = B.d, tz = mkt().timezone;
    return '<h1>Route & timing</h1>' +
      '<div class="field"><label for="locsearch">Search demo locations</label><input type="search" id="locsearch" placeholder="Filter by name or city" autocomplete="off"><div class="hint">Locations are fictional fixtures in ' + esc(mkt().name) + '. No live geocoding.</div></div>' +
      '<div class="field"><label for="pickup">Pickup location</label><select id="pickup" data-f="pickupLocationId"' + inv('pickupLocationId') + '>' + locOptions(locs, d.pickupLocationId) + '</select>' + fieldErr('pickupLocationId') + locInfo(locs, d.pickupLocationId) + '</div>' +
      '<div class="field"><label for="dropoff">Drop-off location</label><select id="dropoff" data-f="dropoffLocationId"' + inv('dropoffLocationId') + '>' + locOptions(locs, d.dropoffLocationId) + '</select>' + fieldErr('dropoffLocationId') + locInfo(locs, d.dropoffLocationId) + '</div>' +
      '<div class="grid two"><div class="field"><label for="pcn">Pickup contact name</label><input type="text" id="pcn" data-f="pickupContact.name" value="' + esc(d.pickupContact.name) + '"' + inv('pickupContact.name') + ' autocomplete="off">' + fieldErr('pickupContact.name') + '</div>' +
      '<div class="field"><label for="pcp">Pickup contact (demo label)</label><input type="text" id="pcp" data-f="pickupContact.phoneLabel" value="' + esc(d.pickupContact.phoneLabel) + '" placeholder="e.g. Dock desk — no real numbers"></div></div>' +
      '<div class="field"><label for="pins">Pickup instructions / access notes</label><textarea id="pins" data-f="pickupInstructions" placeholder="Dock, gate, parking…">' + esc(d.pickupInstructions) + '</textarea></div>' +
      '<div class="grid two"><div class="field"><label for="dcn">Drop-off contact name</label><input type="text" id="dcn" data-f="dropoffContact.name" value="' + esc(d.dropoffContact.name) + '"' + inv('dropoffContact.name') + ' autocomplete="off">' + fieldErr('dropoffContact.name') + '</div>' +
      '<div class="field"><label for="dcp">Drop-off contact (demo label)</label><input type="text" id="dcp" data-f="dropoffContact.phoneLabel" value="' + esc(d.dropoffContact.phoneLabel) + '" placeholder="e.g. Receiving — no real numbers"></div></div>' +
      '<div class="field"><label for="dins">Drop-off instructions / access notes</label><textarea id="dins" data-f="dropoffInstructions">' + esc(d.dropoffInstructions) + '</textarea></div>' +
      '<div class="field"><span class="label" id="svc-l">When</span><div class="seg" role="group" aria-labelledby="svc-l"><button type="button" data-svc="ASAP" aria-pressed="' + (d.service === 'ASAP') + '">ASAP</button><button type="button" data-svc="SCHEDULED" aria-pressed="' + (d.service === 'SCHEDULED') + '">Schedule</button></div>' +
      '<div class="hint">' + (d.service === 'ASAP' ? 'Matching starts as soon as you confirm. ASAP add-on applies.' : 'Matching opens 20 minutes before the window. Times are in ' + esc(tz) + '.') + '</div></div>' +
      (d.service === 'SCHEDULED' ? '<div class="grid two"><div class="field"><label for="ws">Pickup window start</label><input type="datetime-local" id="ws" data-f="windowStartLocal" value="' + esc(d.windowStartLocal) + '"' + inv('pickupWindowStart') + '>' + fieldErr('pickupWindowStart') + '</div>' +
        '<div class="field"><label for="we">Pickup window end</label><input type="datetime-local" id="we" data-f="windowEndLocal" value="' + esc(d.windowEndLocal) + '"' + inv('pickupWindowEnd') + '>' + fieldErr('pickupWindowEnd') + '</div></div>' : '');
  }

  function renderStep2() {
    var d = B.d, un = u();
    var cats = UC.config.categories;
    var cat = UC.config.categoryById[d.category];
    var items = d.items.map(function (it, i) {
      var f = function (k) { return 'items.' + i + '.' + k; };
      return '<fieldset class="itemline"><legend class="sr-only">Item ' + (i + 1) + '</legend><div class="row between"><strong>Item ' + (i + 1) + '</strong>' + (d.items.length > 1 ? '<button type="button" class="btn ghost sm" data-rmitem="' + i + '">Remove item ' + (i + 1) + '</button>' : '') + '</div>' +
        '<div class="field"><label for="idesc' + i + '">Description</label><input type="text" id="idesc' + i + '" data-f="' + f('description') + '" value="' + esc(it.description) + '"' + inv(f('description')) + '>' + fieldErr(f('description')) + '</div>' +
        '<div class="dims">' +
        dimField(i, 'quantity', 'Qty', it.quantity, '', 1) + dimField(i, 'length', 'Length', it.length, un.length) + dimField(i, 'width', 'Width', it.width, un.length) + dimField(i, 'height', 'Height', it.height, un.length) + dimField(i, 'weight', 'Weight each', it.weight, un.weight) +
        '</div><div class="row"><label class="check"><input type="checkbox" data-f="' + f('stackable') + '"' + (it.stackable ? ' checked' : '') + '>Stackable</label><label class="check"><input type="checkbox" data-f="' + f('fragile') + '"' + (it.fragile ? ' checked' : '') + '>Fragile</label></div></fieldset>';
    }).join('');
    return '<h1>Cargo</h1>' +
      '<div class="field"><label for="cat">Cargo category</label><select id="cat" data-f="category"' + inv('category') + '><option value="">Choose…</option><optgroup label="Supported">' +
      cats.filter(function (c) { return !c.prohibited; }).map(function (c) { return '<option value="' + c.id + '"' + (d.category === c.id ? ' selected' : '') + '>' + esc(c.label) + '</option>'; }).join('') + '</optgroup><optgroup label="Not supported by Uber Cargo">' +
      cats.filter(function (c) { return c.prohibited; }).map(function (c) { return '<option value="' + c.id + '"' + (d.category === c.id ? ' selected' : '') + '>' + esc(c.label) + ' (not supported)</option>'; }).join('') + '</optgroup></select>' + fieldErr('category') +
      (cat && cat.prohibited ? '<div class="banner error" role="alert" style="margin-top:8px"><strong>Not supported.</strong> ' + esc(cat.label) + ' cannot be transported with Uber Cargo. No quote can be issued.</div>' : '') + '</div>' +
      '<div class="grid two"><div class="field"><label for="cdesc">Shipment description (optional)</label><input type="text" id="cdesc" data-f="cargoDescription" value="' + esc(d.cargoDescription) + '"></div>' +
      '<div class="field"><label for="ref">Order / PO reference (optional)</label><input type="text" id="ref" data-f="reference" value="' + esc(d.reference) + '"></div></div>' +
      '<h2>Items</h2><p class="hint" style="margin-top:-4px">Packed dimensions in ' + esc(un.length) + ', weight in ' + esc(un.weight) + ' per unit.</p>' + fieldErr('items') + items +
      (d.items.length < 10 ? '<button type="button" class="btn secondary" data-additem>＋ Add another item</button>' : '') +
      '<h2 style="margin-top:16px">Handling</h2>' +
      '<label class="check"><input type="checkbox" data-f="enclosedRequired"' + (d.enclosedRequired ? ' checked' : '') + '><span><strong>Enclosed vehicle required</strong><br><small>Excludes open-bed pickups.</small></span></label>' +
      '<label class="check"><input type="checkbox" data-f="handling.shipperReady"' + (d.handling.shipperReady ? ' checked' : '') + '><span>Items will be ready at the curb / dock for loading</span></label>' +
      '<label class="check"><input type="checkbox" data-f="handling.recipientReady"' + (d.handling.recipientReady ? ' checked' : '') + '><span>Recipient will be ready on arrival</span></label>' +
      '<label class="check"><input type="checkbox" data-f="handling.extraHelp"' + (d.handling.extraHelp ? ' checked' : '') + '><span>Needs extra personnel or special handling<br><small>Operators are transport-only. These requests are not supported.</small></span></label>' +
      (B.banner ? '<div class="banner error" role="alert">' + esc(B.banner) + '</div>' : '');
  }
  function dimField(i, k, label, v, unit, min) {
    var name = 'items.' + i + '.' + k;
    return '<div class="field"><label for="i' + k + i + '">' + esc(label) + (unit ? ' (' + esc(unit) + ')' : '') + '</label><input type="number" inputmode="decimal" min="' + (min || 0) + '" step="any" id="i' + k + i + '" data-f="' + name + '" value="' + esc(v) + '"' + inv(name) + '>' + fieldErr(name) + '</div>';
  }

  function capacityText(vc) {
    var c = UC.config.vehicleClasses[vc], un = u();
    return UC.util.units.fmtDims(c.envelopeCm, un.length) + ' load area · ' + UC.util.units.fmtWeight(c.payloadKg, un.weight) + ' demo payload cap · ' + (c.enclosed ? 'Enclosed' : 'Open bed');
  }
  function breakdown(price, cur) {
    return '<table class="breakdown">' + price.lines.map(function (l) { return '<tr><td>' + esc(l.label) + '</td><td>' + esc(App.money(l.amountMinor, cur)) + '</td></tr>'; }).join('') +
      '<tr class="total"><td>Total (simulated)</td><td>' + esc(App.money(price.totalMinor, cur)) + '</td></tr></table>' +
      '<p class="hint">Includes ' + Math.round(price.feeRate * 100) + '% platform fee (' + esc(App.money(price.platformFeeMinor, cur)) + '); operator payout ' + esc(App.money(price.operatorPayoutMinor, cur)) + '. Illustrative rates, not Uber pricing.</p>';
  }

  function renderStep3() {
    var q = B.quote, now = App._clock.now;
    if (!q) return '<h1>Vehicle & quote</h1><div class="empty">No quote yet. Go back to Cargo and request one.</div>';
    var expired = q.options.some(function (o) { return o.quoteId; }) && q.options.filter(function (o) { return o.quoteId; })[0].expiresAt <= now;
    var html = '<h1>Vehicle & quote</h1>' +
      '<p class="muted" style="margin-top:-4px">' + esc(q.route.distance + ' ' + q.route.unit) + ' · ~' + q.route.minutes + ' min modeled transit · ' + (q.route.source === 'FIXTURE' ? 'Curated demo route' : 'Local heuristic estimate (not road routing)') + ' ' + App.simTag('Simulated quote') + '</p>';
    if (q.recommendation === 'PARCEL_REVIEW') html += '<div class="banner warning"><strong>Parcel-sized?</strong> ' + esc(q.reasons[0]) + '<label class="check"><input type="checkbox" data-f="parcelAcknowledged"' + (B.d.parcelAcknowledged ? ' checked' : '') + '>I understand a parcel courier may fit better and still want Cargo.</label></div>';
    if (q.recommendation === 'FREIGHT_REVIEW') html += '<div class="banner error" role="alert"><strong>No local Cargo vehicle fits this load.</strong> ' + esc(q.reasons[0]) + '<div style="margin-top:8px"><button type="button" class="btn sm secondary" data-freight>Request help / consider freight</button></div></div>';
    if (expired) html += '<div class="banner warning" role="alert">This quote expired (quotes last 10 simulated minutes). <button type="button" class="btn sm" data-requote>Refresh quote</button></div>';
    html += '<fieldset style="border:0;padding:0;margin:0"><legend class="sr-only">Choose a vehicle</legend>';
    q.options.forEach(function (o) {
      var sel = B.selected === o.vehicleClass && o.fits;
      html += '<label class="vopt' + (sel ? ' selected' : '') + (o.fits ? '' : ' disabled') + '" data-testid="vopt-' + o.vehicleClass + '"><input type="radio" name="veh" value="' + o.vehicleClass + '"' + (sel ? ' checked' : '') + (o.fits ? '' : ' disabled') + '>' +
        '<div class="vbody"><div class="card-head"><div class="row"><span class="sel-ind" aria-hidden="true">' + (sel ? '✓' : '') + '</span><strong style="font-size:17px">' + esc(o.label) + '</strong>' + (o.recommended ? '<span class="tag positive">✓ Recommended · lowest eligible price</span>' : '') + '</div>' +
        (o.fits ? '<div class="price">' + esc(App.money(o.price.totalMinor, q.currency)) + '</div>' : '<span class="tag negative">✕ Not eligible</span>') + '</div>' +
        '<div class="hint">' + esc(capacityText(o.vehicleClass)) + '</div>' +
        (o.fits ? '<div style="font-size:14px;margin-top:6px">' + (o.available.count ? 'Pickup in ~' + o.pickupEtaMin + ' min (modeled) · ' + o.available.count + ' eligible operator' + (o.available.count > 1 ? 's' : '') + ' online' : '<span class="tag warning">! Vehicle fits, but no eligible operator is online right now</span> Booking will wait for supply.') +
          ' · Est. delivery by ' + esc(App.time(o.deliveryEtaAt, mkt().id)) + '</div><details style="margin-top:6px"><summary>Price breakdown</summary>' + breakdown(o.price, q.currency) + '</details>' +
          '<div class="hint">Fit: ' + Math.round(o.utilization.weight * 100) + '% of payload, ' + Math.round(o.utilization.volume * 100) + '% of volume. Conservative floor-placement check (no stacking) — not a load-safety guarantee.</div>'
          : '<ul style="margin:6px 0 0;padding-left:18px;font-size:14px">' + o.reasons.map(function (r) { return '<li>' + esc(r.message) + '</li>'; }).join('') + '</ul>') +
        '</div></label>';
    });
    html += '</fieldset>';
    var first = q.options.filter(function (o) { return o.quoteId; })[0];
    if (first && !expired) html += '<p class="hint">Quote valid until ' + esc(App.time(first.expiresAt, mkt().id)) + ' (simulated time).</p>';
    return html;
  }

  function renderStep4(locs) {
    var d = B.d, q = B.quote, o = q && q.options.filter(function (x) { return x.vehicleClass === B.selected; })[0];
    if (!o) return '<h1>Review</h1><div class="empty">Choose a vehicle first.</div>';
    var lp = locs.filter(function (l) { return l.id === d.pickupLocationId; })[0], ld = locs.filter(function (l) { return l.id === d.dropoffLocationId; })[0];
    var methods = App.api('GET', '/billing/methods').body;
    var pm = d.paymentMethodId || methods.defaultId;
    var un = u();
    var expired = o.expiresAt <= App._clock.now;
    return '<h1>Review & confirm</h1>' +
      (expired ? '<div class="banner warning" role="alert">This quote expired. <button type="button" class="btn sm" data-requote>Refresh quote</button></div>' : '') +
      (B.banner ? '<div class="banner error" role="alert" data-testid="book-error">' + esc(B.banner) + '</div>' : '') +
      '<section class="card"><h3>Route & timing</h3><dl class="kv"><dt>Pickup</dt><dd>' + esc(lp.label) + '<br><small>' + esc(lp.address) + '</small></dd><dt>Drop-off</dt><dd>' + esc(ld.label) + '<br><small>' + esc(ld.address) + '</small></dd>' +
      '<dt>When</dt><dd>' + (d.service === 'ASAP' ? 'ASAP' : 'Scheduled ' + esc(d.windowStartLocal.replace('T', ' ')) + ' – ' + esc(d.windowEndLocal.replace('T', ' ').slice(11)) + ' (' + esc(mkt().timezone) + ')') + '</dd>' +
      '<dt>Contacts</dt><dd>' + esc(d.pickupContact.name) + ' → ' + esc(d.dropoffContact.name) + '</dd></dl></section>' +
      '<section class="card"><h3>Cargo</h3><ul class="list-plain">' + d.items.map(function (i) { return '<li>' + esc(i.quantity) + ' × ' + esc(i.description) + ' — ' + esc(i.length + ' × ' + i.width + ' × ' + i.height + ' ' + un.length) + ', ' + esc(i.weight + ' ' + un.weight) + ' each' + (i.fragile ? ' · fragile' : '') + '</li>'; }).join('') + '</ul>' +
      '<p class="hint">' + esc((UC.config.categoryById[d.category] || {}).label || '') + (d.enclosedRequired ? ' · Enclosed required' : '') + (d.reference ? ' · Ref ' + esc(d.reference) : '') + '</p></section>' +
      '<section class="card"><div class="card-head"><h3>' + esc(o.label) + '</h3><strong style="font-size:20px" data-testid="review-total">' + esc(App.money(o.price.totalMinor, q.currency)) + '</strong></div>' + breakdown(o.price, q.currency) +
      '<p class="hint">Handling: transport-only operator. Loading/unloading includes ' + UC.config.pricingCommon.includedWaitMinutesPerStop + ' min per stop; extra wait is not charged in this demo. Cancellation before pickup: no fee (demo policy).</p></section>' +
      '<section class="card"><div class="field"><label for="pm">Simulated payment method</label><select id="pm" data-f="paymentMethodId">' + methods.items.map(function (m) { return '<option value="' + m.id + '"' + (m.id === pm ? ' selected' : '') + '>' + esc(m.label) + '</option>'; }).join('') + '</select><div class="hint">A simulated hold is placed on confirm and captured on delivery. No real card data.</div></div>' +
      '<label class="check"><input type="checkbox" data-f="declarationAccepted"' + (d.declarationAccepted ? ' checked' : '') + inv('declarationAccepted') + '><span>I confirm the contents are eligible (no hazardous, refrigerated, live or prohibited goods), packed and secured for normal local transport, and the declared measurements are accurate.</span></label>' + fieldErr('declarationAccepted') + '</section>';
  }

  App.page('/business/book', 'business', function (p, query) {
    ensureDraft();
    var d = B.d;
    var locs = App.api('GET', '/locations').body.items;
    if (B.quote && B.quoteSig !== priceSig(d)) { B.quote = null; B.selected = null; if (d.step > 2) { d.step = 2; B.banner = 'Price-affecting details changed, so the previous quote is no longer valid. Get a new quote.'; } }
    var step = d.step || 1;
    var body = step === 1 ? renderStep1(locs) : step === 2 ? renderStep2() : step === 3 ? renderStep3() : renderStep4(locs);
    var ctaLabel = { 1: 'Continue to cargo', 2: 'Check vehicles & get quote', 3: 'Review booking', 4: 'Confirm booking' }[step];
    var cat = UC.config.categoryById[d.category];
    var ctaDisabled = (step === 2 && cat && cat.prohibited) || (step === 3 && (!B.selected || (B.quote && B.quote.recommendation === 'PARCEL_REVIEW' && !d.parcelAcknowledged))) || B.submitting;
    var html = '<div class="page">' +
      '<div class="row between no-print"><a href="#/business" class="btn ghost">← Home</a><div class="row"><button type="button" class="btn ghost sm" data-demo>Use the demo stock-transfer story</button><button type="button" class="btn ghost sm" data-clear>Clear form</button></div></div>' +
      stepper(step) + '<form novalidate data-wizard>' + body + '</form>' + App.footer() + '</div>' +
      '<div class="cta-bar no-print"><div class="inner">' + (step > 1 ? '<button type="button" class="btn secondary" data-back>Back</button>' : '') +
      '<button type="button" class="btn lg" data-next data-testid="wizard-next"' + (ctaDisabled ? ' aria-disabled="true"' : '') + '>' + esc(B.submitting ? 'Booking…' : ctaLabel) + '</button></div></div>' + App.navTabs(TABS, '/business');
    return { title: 'Book a shipment', html: html, mount: mountWizard };
  });

  function setPath(obj, path, val) {
    var parts = path.split('.'), o = obj;
    for (var i = 0; i < parts.length - 1; i++) o = o[/^\d+$/.test(parts[i]) ? +parts[i] : parts[i]];
    o[parts[parts.length - 1]] = val;
  }

  function mountWizard(el) {
    var d = B.d;
    App.qsa('[data-f]', el).forEach(function (inp) {
      var path = inp.getAttribute('data-f');
      inp.setAttribute('data-focus-key', path);
      var ev = inp.tagName === 'SELECT' || inp.type === 'checkbox' ? 'change' : 'input';
      inp.addEventListener(ev, function () {
        var v = inp.type === 'checkbox' ? inp.checked : inp.value;
        setPath(d, path, v);
        if (B.errors[path]) { delete B.errors[path]; inp.removeAttribute('aria-invalid'); var e = el.querySelector('#err-' + path.replace(/\./g, '-')); if (e) e.remove(); }
        saveDraft();
        if (inp.tagName === 'SELECT' || path === 'parcelAcknowledged' || path === 'category') { B.banner = null; rerenderKeepFocus(path); }
      });
    });
    var search = App.qs('#locsearch', el);
    if (search) search.addEventListener('input', function () {
      var t = search.value.toLowerCase();
      ['#pickup', '#dropoff'].forEach(function (s) {
        App.qsa('option', App.qs(s, el)).forEach(function (o) { if (!o.value) return; var hit = o.textContent.toLowerCase().indexOf(t) >= 0 || (UC.config.locationById[o.value].address.toLowerCase().indexOf(t) >= 0); o.hidden = !hit; o.disabled = !hit && !o.selected; });
      });
    });
    App.qsa('[data-svc]', el).forEach(function (b) { b.addEventListener('click', function () { d.service = b.getAttribute('data-svc'); if (d.service === 'SCHEDULED' && !d.windowStartLocal) defaultWindow(); saveDraft(); rerenderKeepFocus(); }); });
    var add = App.qs('[data-additem]', el);
    if (add) add.addEventListener('click', function () { d.items.push({ description: '', quantity: 1, length: '', width: '', height: '', weight: '', stackable: false, fragile: false }); saveDraft(); App.render(false); App.qs('#idesc' + (d.items.length - 1)).focus(); });
    App.qsa('[data-rmitem]', el).forEach(function (b) { b.addEventListener('click', function () { d.items.splice(+b.getAttribute('data-rmitem'), 1); B.errors = {}; saveDraft(); App.render(false); App.announce('Item removed'); }); });
    App.qsa('input[name=veh]', el).forEach(function (r) { r.addEventListener('change', function () { B.selected = r.value; App.render(false); App.announce(App.vehicleLabel(r.value) + ' selected'); }); });
    var rq = App.qs('[data-requote]', el); if (rq) rq.addEventListener('click', function () { requestQuote(d.step); });
    var fr = App.qs('[data-freight]', el); if (fr) fr.addEventListener('click', function () {
      App.dialog({ title: 'Request help / consider freight', body: '<p>This load is larger than any local Cargo class. In a real product we would route you to a freight service or a specialist. <strong>This demo has no live handoff</strong> and does not create a freight booking.</p><p class="muted">Tip: split the load into smaller shipments, or reduce item size/weight.</p>', confirmLabel: 'OK', noConfirm: false });
    });
    App.qs('[data-back]', el) && App.qs('[data-back]', el).addEventListener('click', function () { d.step = Math.max(1, d.step - 1); B.banner = null; B.errors = {}; saveDraft(); App.render(true); });
    App.qs('[data-next]', el).addEventListener('click', function (e) { if (e.currentTarget.getAttribute('aria-disabled') === 'true') { explainDisabled(); return; } next(); });
    App.qs('[data-demo]', el).addEventListener('click', function () {
      var demo = JSON.parse(JSON.stringify(UC.seed.MAIN_STORY_DRAFT));
      if (mkt().id === 'GTA') demo = { step: 1, pickupLocationId: 'tor_maple_warehouse', dropoffLocationId: 'tor_maple_store', service: 'ASAP', pickupContact: { name: 'Warehouse desk (demo)', phoneLabel: 'Demo contact' }, dropoffContact: { name: 'Store receiving (demo)', phoneLabel: 'Demo contact' }, pickupInstructions: 'Dock 1', dropoffInstructions: 'Laneway rear door', category: 'RETAIL_STOCK', reference: 'MS-PO-DEMO', cargoDescription: 'Stock transfer cartons', items: [{ description: 'Stock carton', quantity: 3, length: 90, width: 60, height: 50, weight: 32, stackable: false, fragile: false }], enclosedRequired: true, handling: { shipperReady: true, recipientReady: true, extraHelp: false }, declarationAccepted: false, parcelAcknowledged: false };
      else if (App.me.org.id !== 'org_northline') demo.pickupLocationId = 'dal_metro_parts_yard', demo.dropoffLocationId = 'dal_metro_dealer', demo.category = 'AUTO_PARTS', demo.reference = 'RO-DEMO', demo.items = [{ description: 'Boxed body panels', quantity: 3, length: 36, width: 24, height: 20, weight: 70, stackable: false, fragile: false }];
      B.d = Object.assign(blankDraft(), demo); B.quote = null; B.selected = null; B.errors = {}; B.banner = null; B.idem = null;
      saveDraft(); App.render(true); App.toast('Demo story loaded. Review each step and continue.');
    });
    App.qs('[data-clear]', el).addEventListener('click', function () { B.d = blankDraft(); B.quote = null; B.selected = null; B.errors = {}; B.banner = null; B.idem = null; App.api('PUT', '/drafts/current', { draft: null }); App.render(true); });
  }

  function explainDisabled() {
    var d = B.d, cat = UC.config.categoryById[d.category];
    if (B.submitting) return;
    if (d.step === 2 && cat && cat.prohibited) App.toast('This cargo category is not supported, so it cannot be quoted.', 'error');
    else if (d.step === 3 && !B.selected) App.toast('Choose an eligible vehicle to continue.', 'error');
    else if (d.step === 3) App.toast('Tick the parcel acknowledgement to continue with Cargo.', 'error');
  }

  function rerenderKeepFocus() { App.render(false); }
  function defaultWindow() {
    var tz = mkt().timezone, now = App._clock.now;
    var start = Math.ceil((now + 60 * 60000) / (30 * 60000)) * 30 * 60000;
    B.d.windowStartLocal = UC.util.time.utcToLocalInput(start, tz);
    B.d.windowEndLocal = UC.util.time.utcToLocalInput(start + 2 * 3600000, tz);
  }

  function focusFirstError() {
    App.render(false);
    var f = document.querySelector('[aria-invalid="true"]') || document.querySelector('.banner.error');
    if (f) { f.setAttribute('tabindex', f.tabIndex >= 0 ? f.tabIndex : '-1'); f.focus(); }
    App.announce('Please fix the highlighted fields.');
  }

  function requestQuote(stayStep) {
    var r = App.api('POST', '/quotes', toRequest(B.d));
    if (!r.ok) {
      var err = r.body.error;
      B.errors = {};
      if (err.errors) err.errors.forEach(function (e) { B.errors[e.field] = e.message; });
      else if (err.field) B.errors[err.field] = err.message;
      B.banner = err.message;
      var stepFor = /^(pickup|dropoff|service|pickupWindow)/.test(err.field || '') ? 1 : 2;
      B.d.step = stepFor; saveDraft(); focusFirstError(); return false;
    }
    B.quote = r.body; B.quoteSig = priceSig(B.d); B.banner = null; B.errors = {}; B.idem = null;
    var still = B.selected && r.body.options.some(function (o) { return o.vehicleClass === B.selected && o.fits; });
    if (!still) B.selected = r.body.recommendedVehicleClass;
    B.d.step = stayStep && stayStep > 2 ? stayStep : 3; saveDraft(); App.render(true);
    App.announce(r.body.recommendedVehicleClass ? 'Quote ready. ' + App.vehicleLabel(r.body.recommendedVehicleClass) + ' recommended.' : 'No eligible vehicle for this cargo.');
    return true;
  }

  function next() {
    var d = B.d;
    B.errors = {}; B.banner = null;
    if (d.step === 1) {
      if (!d.pickupLocationId) B.errors.pickupLocationId = 'Choose a pickup location.';
      if (!d.dropoffLocationId) B.errors.dropoffLocationId = 'Choose a drop-off location.';
      if (d.pickupLocationId && d.pickupLocationId === d.dropoffLocationId) B.errors.dropoffLocationId = 'Pickup and drop-off must be different.';
      if (d.pickupLocationId && d.dropoffLocationId && d.pickupLocationId !== d.dropoffLocationId) {
        var rt = UC.pricing.estimateRoute(d.pickupLocationId, d.dropoffLocationId);
        if (!rt.ok) B.errors.dropoffLocationId = rt.message;
      }
      if (!String(d.pickupContact.name).trim()) B.errors['pickupContact.name'] = 'Enter a pickup contact name.';
      if (!String(d.dropoffContact.name).trim()) B.errors['dropoffContact.name'] = 'Enter a drop-off contact name.';
      if (d.service === 'SCHEDULED') {
        var tz = mkt().timezone, s = UC.util.time.localToUtc(d.windowStartLocal, tz), e = UC.util.time.localToUtc(d.windowEndLocal, tz);
        if (!isFinite(s)) B.errors.pickupWindowStart = 'Choose a start time.';
        else if (s < App._clock.now + 30 * 60000) B.errors.pickupWindowStart = 'Start at least 30 minutes from now (simulated time). Past windows are not allowed.';
        if (!isFinite(e)) B.errors.pickupWindowEnd = 'Choose an end time.';
        else if (isFinite(s) && e <= s) B.errors.pickupWindowEnd = 'End must be after start.';
      }
      if (Object.keys(B.errors).length) { focusFirstError(); return; }
      d.step = 2; saveDraft(); App.render(true); return;
    }
    if (d.step === 2) { requestQuote(); return; }
    if (d.step === 3) {
      if (!B.selected) return;
      d.step = 4; saveDraft(); App.render(true); return;
    }
    if (d.step === 4) confirmBooking();
  }

  function confirmBooking() {
    var d = B.d;
    if (!d.declarationAccepted) { B.errors.declarationAccepted = 'Confirm the cargo declaration to book.'; focusFirstError(); return; }
    var o = B.quote.options.filter(function (x) { return x.vehicleClass === B.selected; })[0];
    if (!B.idem) B.idem = App.uid('book');
    B.submitting = true; App.render(false);
    var req = toRequest(d);
    req.paymentMethodId = d.paymentMethodId || App.api('GET', '/billing/methods').body.defaultId;
    var r = App.api('POST', '/shipments', { quoteId: o.quoteId, request: req }, { idem: B.idem });
    B.submitting = false;
    if (!r.ok) {
      var err = r.body.error;
      if (err.code === 'QUOTE_EXPIRED' || err.code === 'QUOTE_STALE' || err.code === 'QUOTE_USED') { B.idem = null; B.banner = err.message + ' Use "Refresh quote".'; B.quote.options.forEach(function (x) { x.expiresAt = 0; }); }
      else if (err.code === 'PAYMENT_DECLINED') { B.idem = null; B.banner = err.message; }
      else B.banner = err.message;
      App.render(false); App.toast(err.message, 'error'); return;
    }
    var id = r.body.shipment.id;
    App.api('PUT', '/drafts/current', { draft: null });
    B.d = blankDraft(); B.quote = null; B.selected = null; B.idem = null; B.banner = null;
    App.toast('Booked ' + id + '. ' + (r.body.shipment.state === 'SCHEDULED' ? 'Scheduled — matching opens 20 min before pickup.' : 'Finding an operator now.'), 'success');
    App.go('/business/shipments/' + id + '?booked=1');
  }

  // ---------------------------------------------------------------- shipments list
  var listState = { tab: 'active', q: '' };
  App.page('/business/shipments', 'business', function () {
    var path = '/shipments?pageSize=100&active=' + (listState.tab === 'active') + (listState.q ? '&q=' + encodeURIComponent(listState.q) : '');
    var res = App.api('GET', path).body;
    var html = '<h1>Shipments</h1><div class="row between"><div class="chips" role="group" aria-label="Filter shipments"><button class="chip" data-tab="active" aria-pressed="' + (listState.tab === 'active') + '">Active</button><button class="chip" data-tab="history" aria-pressed="' + (listState.tab === 'history') + '">History</button></div>' +
      '<a class="btn sm" href="#/business/book">＋ New</a></div>' +
      '<div class="field" style="margin-top:12px"><label for="sq" class="sr-only">Search shipments</label><input type="search" id="sq" data-focus-key="sq" placeholder="Search by ID, reference or description" value="' + esc(listState.q) + '"></div>' +
      '<p class="muted" aria-live="polite">' + res.total + ' shipment' + (res.total === 1 ? '' : 's') + '</p>' +
      (res.items.length ? res.items.map(shipmentCard).join('') : '<div class="empty">No ' + (listState.tab === 'active' ? 'active' : 'past') + ' shipments' + (listState.q ? ' match "' + esc(listState.q) + '"' : '') + '.</div>');
    return {
      title: 'Shipments', html: shell('/business/shipments', html), poll: true,
      mount: function (el) {
        App.qsa('[data-tab]', el).forEach(function (b) { b.addEventListener('click', function () { listState.tab = b.getAttribute('data-tab'); App.render(false); }); });
        var t; App.qs('#sq', el).addEventListener('input', function (e) { clearTimeout(t); t = setTimeout(function () { listState.q = e.target.value; App.render(false); var s = App.qs('#sq'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }, 250); });
      }
    };
  });

  // ---------------------------------------------------------------- shipment detail
  App.eventLabel = function (e) {
    var map = {
      'shipment.created': 'Booking confirmed', 'payment.held': 'Simulated payment hold placed', 'payment.captured': 'Simulated payment captured', 'payment.released': 'Payment hold released',
      'payment.refunded': 'Full refund adjustment posted', 'invoice.issued': 'Invoice issued', 'issue.opened': 'Issue reported', 'issue.resolved': 'Issue resolved', 'dispatch.opened': 'Dispatch window opened',
      'operator.reassigned': 'Operator reassigned', 'payment.manual_review': 'Payment under manual review', 'payment.escalated': 'Payment escalated',
      'offer.sent': 'Offer sent to operator', 'offer.expired': 'Offer expired', 'offer.declined': 'Offer declined', 'offer.withdrawn': 'Offer withdrawn'
    };
    if (map[e.type]) return map[e.type];
    if (e.to) return L.label(e.to);
    return e.type;
  };
  App.timeline = function (events, market, showActor) {
    return '<ol class="timeline">' + events.slice().reverse().map(function (e) {
      var minor = !e.to;
      return '<li class="' + (minor ? 'minor' : '') + '"><div><strong>' + esc(App.eventLabel(e)) + '</strong>' + (e.reason ? ' — ' + esc(e.reason) : '') + '</div>' +
        '<div class="t">' + esc(App.dt(e.at, market)) + (showActor ? ' · ' + esc(e.actor.name) + ' · #' + e.sequence + ' · ' + esc(e.type) : '') + '</div></li>';
    }).join('') + '</ol>';
  };
  App.proofBlock = function (proof, market) {
    if (!proof) return '';
    var asset = proof.fixtureAssetId ? UC.config.proofAssets.filter(function (a) { return a.id === proof.fixtureAssetId; })[0] : null;
    return '<section class="card" data-testid="proof"><h3>Proof of delivery ' + App.simTag() + '</h3><dl class="kv"><dt>Received by</dt><dd>' + esc(proof.recipientName) + '</dd><dt>Type</dt><dd>' + (proof.type === 'SIGNATURE' ? 'Synthetic signature acknowledgement' : 'Demo photo') + '</dd><dt>Time</dt><dd>' + esc(App.dt(proof.at, market)) + '</dd></dl>' +
      (asset ? '<div class="proof-asset" style="margin-top:8px">🖼 ' + esc(asset.label) + '<br><small>Preloaded demo asset — not a real photo</small></div>' : '<div class="proof-asset" style="margin-top:8px">✍ “' + esc(proof.recipientName) + '” — synthetic signature</div>') + '</section>';
  };

  App.page('/business/shipments/:id', 'business', function (p, query) {
    var r = App.api('GET', '/shipments/' + encodeURIComponent(p.id));
    if (!r.ok) return { title: 'Not found', html: shell('/business/shipments', '<a href="#/business/shipments" class="btn ghost">← Shipments</a><div class="banner error" role="alert">' + esc(App.errMsg(r)) + '</div>') };
    var s = r.body, now = App._clock.now, mk = s.market;
    var live = s.live;
    var head = {
      SCHEDULED: 'Scheduled. Matching opens at ' + App.time(s.dispatchOpenAt, mk) + '.',
      MATCHING: 'Finding an eligible ' + App.vehicleLabel(s.vehicleClass).toLowerCase() + ' operator…',
      NEEDS_OPERATOR: 'No eligible operator yet. Operations has been alerted and will retry.',
      ASSIGNED: s.operator ? s.operator.name + ' accepted your shipment.' : 'Operator assigned.',
      EN_ROUTE_PICKUP: 'Operator heading to pickup.', ARRIVED_PICKUP: 'Operator is at pickup.', PICKED_UP: 'Cargo picked up and checked.',
      IN_TRANSIT: 'On the way to drop-off.', ARRIVED_DROPOFF: 'Operator is at drop-off.', DELIVERED: 'Delivered.', CANCELLED: 'Cancelled. No fee charged (demo).', FAILED: 'Delivery failed. Operations is handling resolution.'
    }[s.state];
    var etaLine = '';
    if (L.isActive(s.state)) {
      if (live.etaPickupAt && L.PRE_PICKUP.indexOf(s.state) >= 0) etaLine += 'Pickup ETA ~' + App.time(live.etaPickupAt, mk) + ' · ';
      if (live.etaDropoffAt) etaLine += 'Drop-off ETA ~' + App.time(live.etaDropoffAt, mk);
      etaLine += ' <small class="muted">(simulated · updated ' + App.time(now, mk) + ')</small>';
    }
    var html = '<a href="#/business/shipments" class="btn ghost no-print">← Shipments</a>' +
      (query.booked ? '<div class="banner success" role="status">Booking confirmed. Shipment ID <strong>' + esc(s.id) + '</strong>. A simulated payment hold of ' + esc(App.money(s.totalMinor, s.currency)) + ' was placed.</div>' : '') +
      '<div class="card-head"><div><h1 style="margin-bottom:2px">' + esc(s.id) + '</h1><small class="muted">' + esc(App.vehicleLabel(s.vehicleClass)) + ' · ' + (s.service === 'ASAP' ? 'ASAP' : 'Scheduled') + (s.reference ? ' · ' + esc(s.reference) : '') + (s.source === 'DMS' ? ' · via DMS integration' : '') + '</small></div>' + App.statusTag(s) + '</div>' +
      '<section class="card" style="margin-top:12px" aria-live="polite"><h2 data-testid="status-headline">' + esc(head) + '</h2>' + (etaLine ? '<p style="margin:0">' + etaLine + '</p>' : '') +
      (s.overdue ? '<div class="banner error" style="margin-top:8px">! Past the committed latest drop-off (' + esc(App.time(s.latestDropoffAt, mk)) + '). Operations has been alerted.</div>' : '') + '</section>' +
      App.map({ pickup: { x: s.pickup.x, y: s.pickup.y, label: s.pickup.label }, dropoff: { x: s.dropoff.x, y: s.dropoff.y, label: s.dropoff.label }, driver: live.driver, segment: live.segment, caption: 'Route from ' + s.pickup.label + ' to ' + s.dropoff.label + '. ' + (live.driver ? 'Operator simulated position: ' + (live.segment === 'TO_PICKUP' ? 'heading to pickup' : live.segment === 'TO_DROPOFF' ? Math.round(live.progress * 100) + '% of the way to drop-off' : live.segment === 'AT_PICKUP' ? 'at pickup' : 'at drop-off') + '.' : 'No operator assigned yet.') }) +
      '<div class="grid two" style="margin-top:12px">' +
      (s.operator ? '<section class="card"><h3>Your operator</h3><p style="margin:0"><strong>' + esc(s.operator.name) + '</strong> (demo operator)<br>' + esc(s.operator.vehicle) + ' · ' + esc(s.operator.plate) + '<br><small>' + esc(App.vehicleLabel(s.operator.vehicleClass)) + ' · ' + esc(s.operator.enclosure) + '</small></p><p class="hint">Contact is masked in this demo. Messages are mock in-app notifications only.</p></section>' : '') +
      '<section class="card"><h3>Route</h3><dl class="kv"><dt>Pickup</dt><dd>' + esc(s.pickup.label) + '<br><small>' + esc(s.pickup.address) + '</small></dd><dt>Drop-off</dt><dd>' + esc(s.dropoff.label) + '<br><small>' + esc(s.dropoff.address) + '</small></dd>' +
      (s.pickupWindowStart ? '<dt>Pickup window</dt><dd>' + esc(App.dt(s.pickupWindowStart, mk)) + ' – ' + esc(App.time(s.pickupWindowEnd, mk)) + '</dd>' : '') +
      '<dt>Deliver by</dt><dd>' + esc(App.dt(s.latestDropoffAt, mk)) + '</dd><dt>Distance</dt><dd>' + esc(s.distance + ' ' + s.distanceUnit) + ' (' + (s.quote.routeSource === 'FIXTURE' ? 'demo route' : 'heuristic') + ')</dd></dl></section>' +
      '<section class="card"><h3>Cargo</h3><ul class="list-plain">' + s.items.map(function (i) { return '<li>' + i.quantity + ' × ' + esc(i.description) + '<br><small>' + esc(UC.util.units.fmtDims({ l: i.lCm, w: i.wCm, h: i.hCm }, mkt().units.length)) + ' · ' + esc(UC.util.units.fmtWeight(i.kg, mkt().units.weight)) + ' each</small></li>'; }).join('') + '</ul></section>' +
      '<section class="card"><h3>Price ' + App.simTag() + '</h3><table class="breakdown">' + s.quote.price.lines.map(function (l) { return '<tr><td>' + esc(l.label) + '</td><td>' + esc(App.money(l.amountMinor, s.currency)) + '</td></tr>'; }).join('') + '<tr class="total"><td>Total</td><td>' + esc(App.money(s.totalMinor, s.currency)) + '</td></tr></table>' +
      '<p class="hint">Payment: ' + esc(paymentLabel(s.payment)) + '</p>' + (s.invoice ? '<a class="btn sm secondary" href="#/business/billing/invoices/' + esc(s.invoice.id) + '" data-testid="invoice-link">View invoice ' + esc(s.invoice.number) + '</a>' : '') + '</section>' +
      '</div>' + App.proofBlock(s.proof, mk) +
      (s.issues.length ? '<section class="card"><h3>Issues</h3><ul class="list-plain">' + s.issues.map(function (i) { return '<li><span class="tag ' + (i.status === 'OPEN' ? 'warning' : 'neutral') + '">' + esc(i.status) + '</span> <strong>' + esc(i.label) + '</strong> — ' + esc(i.detail) + (i.resolution ? '<br><small>Resolution: ' + esc(i.resolution) + '</small>' : '') + '</li>'; }).join('') + '</ul></section>' : '') +
      '<section class="card"><h3>Timeline</h3>' + App.timeline(s.events, mk, false) + '</section>' +
      '<div class="row no-print">' + (s.cancelable ? '<button class="btn danger secondary" data-cancel data-testid="cancel-shipment">Cancel shipment</button>' : (L.isActive(s.state) ? '<span class="muted" style="font-size:13px">Cancellation isn\'t available after pickup.</span>' : '')) +
      (L.isActive(s.state) || s.state === 'FAILED' || s.state === 'DELIVERED' ? '<button class="btn secondary" data-issue>Report an issue</button>' : '') +
      '<button class="btn secondary" data-again data-testid="book-again">Book again</button></div>';
    return {
      title: s.id, html: shell('/business/shipments', html), poll: true,
      mount: function (el) {
        var c = App.qs('[data-cancel]', el);
        if (c) c.addEventListener('click', function () {
          App.dialog({ title: 'Cancel ' + s.id + '?', body: '<p>Cancellation is free before pickup in this demo. The simulated hold of ' + esc(App.money(s.totalMinor, s.currency)) + ' will be released once, and any operator assignment or open offer will be released.</p><div class="field"><label for="cr">Reason (optional)</label><input type="text" id="cr" name="reason"></div>', confirmLabel: 'Cancel shipment', cancelLabel: 'Keep shipment', danger: true }).then(function (v) {
            if (!v) return;
            var res = App.api('POST', '/shipments/' + s.id + '/cancel', { reason: v.reason || 'Cancelled by business', expectedVersion: s.version });
            if (res.ok) { App.toast('Cancelled. Hold released.', 'success'); App.render(false); } else { App.toast(App.errMsg(res), 'error'); App.render(false); }
          });
        });
        var is = App.qs('[data-issue]', el);
        if (is) is.addEventListener('click', function () { reportIssue(s, ['DAMAGE', 'DELAY', 'INCORRECT_ITEM', 'OTHER']); });
        App.qs('[data-again]', el).addEventListener('click', function () { bookAgain(s); });
      }
    };
  });
  function paymentLabel(p) {
    if (!p) return '—';
    return { HELD: 'Simulated hold placed', CAPTURED: 'Simulated charge captured', RELEASED: 'Hold released — no charge', REFUNDED: 'Refunded (simulated)', MANUAL_REVIEW: 'Under manual review by operations', ESCALATED: 'Escalated for review' }[p.status] + ' · ' + App.money(p.holdMinor, p.currency);
  }

  function reportIssue(s, cats) {
    var opts = UC.config.issueCategories.filter(function (c) { return cats.indexOf(c.id) >= 0; });
    App.dialog({
      title: 'Report an issue', confirmLabel: 'Submit issue',
      body: '<div class="field"><label for="ic">Reason</label><select id="ic" name="category">' + opts.map(function (c) { return '<option value="' + c.id + '">' + esc(c.label) + '</option>'; }).join('') + '</select></div><div class="field"><label for="id">Notes (optional)</label><textarea id="id" name="detail"></textarea></div><p class="hint">Operations will see this in the exception queue. No phone, text or email is sent.</p>'
    }).then(function (v) {
      if (!v) return;
      var r = App.api('POST', '/shipments/' + s.id + '/issues', v);
      App.toast(r.ok ? 'Issue reported to operations.' : App.errMsg(r), r.ok ? 'success' : 'error'); App.render(false);
    });
  }
  App.reportIssue = reportIssue;

  /** P1: repeat booking — prefill a new draft from a past shipment's original request. */
  function bookAgain(s) {
    var d = App.api('GET', '/shipments/' + s.id).body;
    var un = mkt().units;
    var dr = blankDraft();
    dr.pickupLocationId = d.pickup.id; dr.dropoffLocationId = d.dropoff.id; dr.service = 'ASAP';
    dr.pickupContact = { name: d.pickupContact.name, phoneLabel: d.pickupContact.phoneLabel }; dr.dropoffContact = { name: d.dropoffContact.name, phoneLabel: d.dropoffContact.phoneLabel };
    dr.pickupInstructions = d.pickupInstructions || ''; dr.dropoffInstructions = d.dropoffInstructions || '';
    dr.category = d.category; dr.reference = ''; dr.cargoDescription = d.cargoDescription; dr.enclosedRequired = d.enclosedRequired; dr.handling = d.handling;
    var r1 = function (x) { return Math.round(x * 10) / 10; };
    dr.items = d.items.map(function (i) { return { description: i.description, quantity: i.quantity, length: r1(UC.util.units.fromCm(i.lCm, un.length)), width: r1(UC.util.units.fromCm(i.wCm, un.length)), height: r1(UC.util.units.fromCm(i.hCm, un.length)), weight: r1(UC.util.units.fromKg(i.kg, un.weight)), stackable: i.stackable, fragile: i.fragile }; });
    B.d = dr; B.quote = null; B.selected = null; B.errors = {}; B.idem = null; B.banner = null; B.loadedFor = App.me.user.id + '|' + (App._clock && App._clock.seededAt);
    App.api('PUT', '/drafts/current', { draft: dr });
    App.toast('New draft created from ' + s.id + '. Review and get a fresh quote.');
    App.go('/business/book');
  }

  // ---------------------------------------------------------------- billing
  App.page('/business/billing', 'business', function () {
    var inv = App.api('GET', '/billing/invoices?pageSize=100').body.items;
    var pays = App.api('GET', '/billing/payments').body.items;
    var methods = App.api('GET', '/billing/methods').body;
    var html = '<h1>Billing</h1><div class="banner info">All charges, holds and invoices are <strong>simulated</strong>. No real payment data is collected.</div>' +
      '<section class="card"><div class="card-head"><h2>Invoices</h2><button class="btn sm secondary" data-csv data-testid="csv-export"' + (inv.length ? '' : ' disabled') + '>Export receipts (CSV)</button></div>' +
      (inv.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Invoice</th><th>Shipment</th><th>Date</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>' + inv.map(function (i) {
        return '<tr><td><a href="#/business/billing/invoices/' + esc(i.id) + '">' + esc(i.number) + '</a></td><td><a href="#/business/shipments/' + esc(i.shipmentId) + '">' + esc(i.shipmentId) + '</a></td><td>' + esc(App.date(i.issuedAt, mkt().id)) + '</td><td class="num">' + esc(App.money(i.totalMinor, i.currency)) + '</td><td>' + (i.paymentStatus === 'REFUNDED' ? '<span class="tag warning">Refunded</span>' : '<span class="tag positive">Paid (simulated)</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty">No invoices yet. Invoices are issued automatically on delivery.</div>') + '</section>' +
      '<section class="card"><h2>Charge history</h2>' + (pays.length ? '<ul class="list-plain">' + pays.map(function (p) { return '<li class="row between"><span><a href="#/business/shipments/' + esc(p.shipmentId) + '">' + esc(p.shipmentId) + '</a> · ' + esc(paymentLabel(p)) + '</span><small>' + esc(App.dt(p.heldAt, mkt().id)) + '</small></li>'; }).join('') + '</ul>' : '<div class="empty">No charges yet.</div>') + '</section>' +
      '<section class="card"><h2>Payment methods (simulated)</h2><fieldset style="border:0;padding:0;margin:0"><legend class="sr-only">Default payment method</legend>' + methods.items.map(function (m) {
        return '<label class="check"><input type="radio" name="pm" value="' + m.id + '"' + (m.id === methods.defaultId ? ' checked' : '') + '><span>' + esc(m.label) + (m.behavior === 'DECLINE' ? ' <span class="tag negative">test: declines</span>' : '') + '</span></label>';
      }).join('') + '</fieldset><p class="hint">Used as the default at checkout.</p></section>';
    return {
      title: 'Billing', html: shell('/business/billing', html), poll: true,
      mount: function (el) {
        App.qsa('input[name=pm]', el).forEach(function (r) { r.addEventListener('change', function () { var res = App.api('POST', '/billing/methods/default', { paymentMethodId: r.value }); App.toast(res.ok ? 'Default payment method updated.' : App.errMsg(res), res.ok ? 'success' : 'error'); }); });
        var b = App.qs('[data-csv]', el);
        if (b) b.addEventListener('click', function () {
          var rows = [['invoice_number', 'shipment_id', 'issued_at_utc', 'organization', 'vehicle_class', 'pickup', 'dropoff', 'currency', 'subtotal', 'tax', 'total', 'payment_status', 'reference', 'label']];
          inv.forEach(function (i) { rows.push([i.number, i.shipmentId, new Date(i.issuedAt).toISOString(), i.orgName, i.vehicleClass, i.route.pickup, i.route.dropoff, i.currency, (i.subtotalMinor / 100).toFixed(2), (i.taxMinor / 100).toFixed(2), (i.totalMinor / 100).toFixed(2), i.paymentStatus, i.reference || '', 'DEMO - not a tax invoice']); });
          var csv = rows.map(function (r) { return r.map(function (c) { var s = String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); }).join('\n');
          App.downloadText('uber-cargo-demo-receipts.csv', csv, 'text/csv');
          App.toast('Exported ' + inv.length + ' demo receipts.');
        });
      }
    };
  });

  App.invoiceHtml = function (i, backHref) {
    var mk = i.org.market;
    return '<div class="row between no-print"><a href="' + backHref + '" class="btn ghost">← Back</a><button class="btn secondary" data-print>Print / save as PDF</button></div>' +
      '<section class="card" style="padding:24px" data-testid="invoice"><div class="banner warning"><strong>Demo — not a tax invoice.</strong> No real charge was made. Tax not modeled.</div>' +
      '<div class="card-head"><div><h1 style="margin-bottom:0">Invoice ' + esc(i.number) + '</h1><p class="muted">Uber Cargo (unofficial concept)</p></div><div style="text-align:right"><strong>' + esc(i.orgName) + '</strong><br><small>' + esc(i.org.country === 'US' ? 'United States' : 'Canada') + '</small></div></div>' +
      '<dl class="kv"><dt>Issued</dt><dd>' + esc(App.dt(i.issuedAt, mk)) + '</dd><dt>Shipment</dt><dd>' + esc(i.shipmentId) + '</dd><dt>Delivered</dt><dd>' + esc(App.dt(i.deliveredAt, mk)) + '</dd><dt>Reference</dt><dd>' + esc(i.reference || '—') + '</dd>' +
      '<dt>Route</dt><dd>' + esc(i.route.pickup) + ' → ' + esc(i.route.dropoff) + ' (' + esc(i.route.distance + ' ' + i.route.unit) + ')</dd><dt>Vehicle</dt><dd>' + esc(App.vehicleLabel(i.vehicleClass)) + '</dd><dt>Currency</dt><dd>' + esc(i.currency) + '</dd></dl><hr class="divider">' +
      '<table class="breakdown">' + i.lines.map(function (l) { return '<tr><td>' + esc(l.label) + '</td><td>' + esc(App.money(l.amountMinor, i.currency)) + '</td></tr>'; }).join('') +
      '<tr class="total"><td>Total</td><td>' + esc(App.money(i.totalMinor, i.currency)) + '</td></tr></table>' +
      (i.payment.status === 'REFUNDED' ? '<div class="banner info" style="margin-top:12px">A separate full refund adjustment of ' + esc(App.money(i.payment.refundedMinor, i.currency)) + ' was posted on ' + esc(App.dt(i.payment.refundedAt, mk)) + '. This original invoice is immutable.</div>' : '') +
      (i.proof ? '<p class="hint" style="margin-top:12px">Proof of delivery: received by ' + esc(i.proof.recipientName) + ' (' + (i.proof.type === 'SIGNATURE' ? 'synthetic signature' : 'demo photo') + ').</p>' : '') +
      '<p class="hint">Payment: simulated ' + esc(i.paymentMethodId) + ' · provider ref ' + esc(i.payment.demoProviderRef) + '</p></section>';
  };

  App.page('/business/billing/invoices/:id', 'business', function (p) {
    var r = App.api('GET', '/billing/invoices/' + encodeURIComponent(p.id));
    if (!r.ok) return { html: shell('/business/billing', '<div class="banner error" role="alert">' + esc(App.errMsg(r)) + '</div>') };
    return { title: r.body.number, html: shell('/business/billing', App.invoiceHtml(r.body, '#/business/billing')), mount: function (el) { App.qs('[data-print]', el).addEventListener('click', function () { root.print(); }); } };
  });

  // ---------------------------------------------------------------- profile
  App.page('/business/profile', 'business', function () {
    var pr = App.api('GET', '/business/profile').body;
    var locs = App.api('GET', '/locations').body.items;
    var html = '<h1>Account</h1><section class="card"><h2>' + esc(pr.org.name) + '</h2><dl class="kv"><dt>Type</dt><dd>' + esc(pr.org.type) + '</dd><dt>Market</dt><dd>' + esc(mkt().name) + '</dd><dt>Currency / units</dt><dd>' + esc(pr.org.currency) + ' · ' + esc(mkt().units.length + '/' + mkt().units.weight + '/' + mkt().units.distance) + '</dd><dt>Signed in as</dt><dd>' + esc(pr.user.demoName) + ' — ' + esc(pr.user.title) + ' (demo account)</dd></dl></section>' +
      '<section class="card"><h2>Locations & favorites</h2><p class="hint">Star the sites you use most; favorites appear first when booking.</p><ul class="list-plain">' + locs.map(function (l) {
        return '<li class="row between"><span>' + (l.saved ? '<span class="tag info">Saved</span> ' : '') + '<strong>' + esc(l.label) + '</strong><br><small>' + esc(l.address) + '</small></span><button class="btn sm ' + (l.favorite ? '' : 'secondary') + '" data-fav="' + esc(l.id) + '" aria-pressed="' + l.favorite + '" aria-label="' + (l.favorite ? 'Remove ' : 'Add ') + esc(l.label) + (l.favorite ? ' from' : ' to') + ' favorites">' + (l.favorite ? '★ Favorite' : '☆ Favorite') + '</button></li>';
      }).join('') + '</ul></section>' +
      '<section class="card"><h2>Notifications</h2><label class="check"><input type="checkbox" checked disabled><span>In-app status updates (always on)</span></label><label class="check"><input type="checkbox" data-pref="emailMock"' + (pr.preferences.emailMock ? ' checked' : '') + '><span>Email updates (mock — nothing is sent)</span></label><label class="check"><input type="checkbox" data-pref="smsMock"' + (pr.preferences.smsMock ? ' checked' : '') + '><span>SMS updates (mock — nothing is sent)</span></label></section>' +
      '<section class="card"><h2>Demo session</h2><p>This tab is signed in independently of other tabs.</p><button class="btn secondary" data-signout>Sign out of this tab</button></section>';
    return {
      title: 'Account', html: shell('/business/profile', html),
      mount: function (el) {
        App.qsa('[data-fav]', el).forEach(function (b) { b.addEventListener('click', function () { var on = b.getAttribute('aria-pressed') !== 'true'; App.api('POST', '/favorites', { locationId: b.getAttribute('data-fav'), favorite: on }); App.render(false); App.announce(on ? 'Added to favorites' : 'Removed from favorites'); var nb = App.qs('[data-fav="' + b.getAttribute('data-fav') + '"]'); if (nb) nb.focus(); }); });
        App.qsa('[data-pref]', el).forEach(function (c) { c.addEventListener('change', function () { var prefs = {}; App.qsa('[data-pref]', el).forEach(function (x) { prefs[x.getAttribute('data-pref')] = x.checked; }); App.api('POST', '/business/profile', { preferences: prefs }); App.toast('Preferences saved (mock).'); }); });
        App.qs('[data-signout]', el).addEventListener('click', function () { App.setToken(null); App.go('/'); });
      }
    };
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
