/* "/" — concept intro, role entry, demo script. */
(function (root) {
  'use strict';
  var UC = root.UC, App = UC.app, esc = App.esc;

  App.page('/', null, function () {
    var acc = App.api('GET', '/demo/accounts', null, { token: '-' }).body;
    var flash = App.flash; App.flash = null;
    var me = App.me;
    var biz = acc.business.map(function (b) {
      return '<div class="who"><div><strong>' + esc(b.name) + '</strong><br><small>' + esc(b.orgName) + ' · ' + esc(b.persona) + ' · ' + (b.market === 'DFW' ? 'Dallas–Fort Worth, USD' : 'Toronto/GTA, CAD') + '</small></div>' +
        '<button class="btn sm" data-login="' + esc(b.userId) + '" data-home="/business" data-testid="login-' + esc(b.userId) + '">Continue</button></div>';
    }).join('');
    var ops = acc.operator.map(function (o) {
      var st = o.busy ? '<span class="tag warning">On a job</span>' : o.online ? '<span class="tag positive">Online</span>' : '<span class="tag neutral">Offline</span>';
      if (o.qualification !== 'VERIFIED') st += ' <span class="tag negative">' + esc(o.qualification.toLowerCase()) + '</span>';
      return '<div class="who"><div><strong>' + esc(o.name) + '</strong>' + (o.primary && o.market === 'DFW' ? ' <span class="tag info">Main story</span>' : '') + '<br><small>' + esc(App.vehicleLabel(o.vehicleClass)) + ' · ' + (o.market === 'DFW' ? 'Dallas–Fort Worth' : 'Toronto/GTA') + '</small><div style="margin-top:4px">' + st + '</div></div>' +
        '<button class="btn sm" data-login="' + esc(o.userId) + '" data-home="/operator" data-testid="login-' + esc(o.userId) + '">Continue</button></div>';
    }).join('');
    var html = '<div class="page wide" style="max-width:1200px">' +
      (flash ? '<div class="banner warning" role="status">' + esc(flash) + '</div>' : '') +
      '<div class="card" style="padding:24px">' +
      '<div class="row" style="gap:6px;margin-bottom:8px"><span class="tag sim">Simulation</span><span class="tag neutral">Unofficial concept</span><span class="tag neutral">Interview / portfolio prototype</span></div>' +
      '<h1>Uber Cargo</h1>' +
      '<p style="font-size:17px;max-width:820px">A concept two-sided marketplace for <strong>local, bulky commercial loads</strong>: businesses book a pickup truck, cargo van or box truck with an upfront quote; independent operators accept and fulfil the job; operations keeps the marketplace healthy. One shared simulated backend powers all three experiences.</p>' +
      '<p class="muted" style="max-width:820px">Everything here is fictional and runs in your browser: accounts, routes, GPS, prices, payments and approvals. No real booking, dispatch, money or Uber systems. Not affiliated with or endorsed by Uber.</p>' +
      (me ? '<div class="banner info">This tab is signed in as <strong>' + esc(App.roleName(me.user.role)) + ' · ' + esc(me.user.name) + '</strong>. <a href="' + App.homeFor(me.user.role) + '">Continue</a> or pick another account below.</div>' : '') +
      '<p><strong>Tip:</strong> each browser tab keeps its own identity. Open Business in one tab and Operator in another (<a href="#/" target="_blank" rel="noopener">open a new tab</a>) to watch the same shipment move in real time.</p>' +
      '</div>' +
      '<div class="grid three">' +
      '<section class="card role-card" aria-labelledby="r-biz"><h2 id="r-biz">Business</h2><p class="muted">Book a vehicle, see an upfront quote, track the shipment, get proof of delivery and an invoice. Mobile-first.</p>' + biz + '</section>' +
      '<section class="card role-card" aria-labelledby="r-op"><h2 id="r-op">Operator</h2><p class="muted">Go online, review offers with payout up front, run the pickup → drop-off workflow, see earnings. Mobile-first.</p><div class="stack" style="max-height:520px;overflow:auto">' + ops + '</div></section>' +
      '<section class="card role-card" aria-labelledby="r-ops"><h2 id="r-ops">Operations</h2><p class="muted">Live board, exceptions, supply roster, analytics, partner API playground and demo controls (clock, scenarios, reset). Desktop-first.</p>' +
      acc.ops.map(function (o) { return '<div class="who"><div><strong>' + esc(o.name) + '</strong><br><small>' + esc(o.title) + ' · All demo markets</small></div><button class="btn sm" data-login="' + esc(o.userId) + '" data-home="/ops" data-testid="login-' + esc(o.userId) + '">Continue</button></div>'; }).join('') +
      '<hr class="divider"><h3>Main interview story</h3><ol style="padding-left:18px;margin:0;font-size:14px">' +
      '<li>Business → <strong>Jordan Ellis (Northline)</strong> → Book a shipment → “Use the demo stock-transfer story”.</li>' +
      '<li>Van recommended at <strong>$93.40 USD</strong> (operator payout $79.39). Confirm.</li>' +
      '<li>New tab → Operator → <strong>Dana Brooks</strong> → accept within 30 simulated seconds (pause the clock in the top bar if you need time).</li>' +
      '<li>Dana: start → arrive → confirm pickup → start trip → arrive → complete with proof.</li>' +
      '<li>Business sees live status, proof and invoice; Operations sees the audit trail, ledger and updated metrics.</li></ol>' +
      '<p style="margin-top:10px;font-size:14px">Also try Operations → Integrations for the dealership (DMS) API story, and Demo controls for scenarios.</p>' +
      '</section></div>' + App.footer() + '</div>';
    return {
      title: 'Start', html: html,
      mount: function (el) {
        App.qsa('[data-login]', el).forEach(function (b) {
          b.addEventListener('click', function () {
            var u = App.signIn(b.getAttribute('data-login'));
            if (!u) return;
            var target = App.returnTo && App.returnTo.indexOf(b.getAttribute('data-home')) === 0 ? App.returnTo : b.getAttribute('data-home');
            App.returnTo = null;
            App.toast('Signed in as ' + u.demoName + ' (demo account).', 'success');
            App.go(target);
          });
        });
      }
    };
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
