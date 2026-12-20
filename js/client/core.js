/* Client core: tab-scoped demo session, API wrapper, router, rendering helpers, dialogs, polling. */
(function (root) {
  'use strict';
  var UC = root.UC;
  var App = (UC.app = {});
  var TOKEN_KEY = 'uc_tab_session_token';

  // ------------------------------------------------------------ helpers
  App.esc = function (s) {
    if (s == null) return '';
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  var esc = App.esc;
  App.money = function (minor, cur) { return UC.util.money.format(minor, cur); };
  App.tz = function (market) { return UC.config.markets[market || 'DFW'].timezone; };
  App.time = function (ms, market) { return UC.util.time.fmt(ms, App.tz(market)); };
  App.dt = function (ms, market) { return UC.util.time.fmtDateTime(ms, App.tz(market)); };
  App.date = function (ms, market) { return UC.util.time.fmtDate(ms, App.tz(market)); };
  App.dur = function (ms) { return UC.util.time.duration(ms); };
  App.uid = function (p) { return (p || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9); };
  App.statusTag = function (s) {
    var icon = { positive: '✓', negative: '✕', warning: '!', info: '•', neutral: '○' }[s.tone || UC.lifecycle.tone[s.state]] || '•';
    return '<span class="tag ' + (s.tone || UC.lifecycle.tone[s.state]) + '"><span aria-hidden="true">' + icon + '</span>' + esc(s.statusLabel || UC.lifecycle.label(s.state)) + '</span>';
  };
  App.vehicleLabel = function (c) { return UC.config.vehicleClasses[c] ? UC.config.vehicleClasses[c].label : c; };
  App.simTag = function (t) { return '<span class="tag sim" title="Simulated — not real">' + esc(t || 'Simulated') + '</span>'; };
  App.qs = function (sel, el) { return (el || document).querySelector(sel); };
  App.qsa = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  // ------------------------------------------------------------ session + API
  App.token = function () { try { return root.sessionStorage.getItem(TOKEN_KEY); } catch (e) { return App._memToken || null; } };
  App.setToken = function (t) {
    try { if (t) root.sessionStorage.setItem(TOKEN_KEY, t); else root.sessionStorage.removeItem(TOKEN_KEY); } catch (e) { App._memToken = t; }
    App.me = null;
  };
  /** Synchronous call into the in-browser simulated API. Returns {status, ok, body}. */
  App.api = function (method, path, body, opts) {
    opts = opts || {};
    var headers = {};
    var tok = opts.token || App.token();
    if (tok) headers.Authorization = 'Bearer ' + tok;
    if (opts.idem) headers['Idempotency-Key'] = opts.idem;
    var res = UC.server.handle({ method: method, path: '/api/v1' + path, body: body, headers: headers });
    res.ok = res.status < 400;
    App.lastRev = null;
    if (res.status === 401 && !opts.allow401) {
      App.setToken(null);
      App.flash = 'Your demo session ended (the demo may have been reset in another tab). Choose an account to continue.';
      if (location.hash !== '#/') { location.hash = '#/'; }
    }
    return res;
  };
  App.errMsg = function (res) { return res && res.body && res.body.error ? res.body.error.message : 'Something went wrong. Please retry.'; };
  App.loadMe = function () {
    if (!App.token()) { App.me = null; return null; }
    var r = App.api('GET', '/me', null, { allow401: true });
    if (r.status === 401) { App.setToken(null); App.me = null; return null; }
    App.me = r.ok ? r.body : null;
    return App.me;
  };
  App.signIn = function (userId) {
    var r = App.api('POST', '/demo/session', { userId: userId });
    if (!r.ok) { App.toast(App.errMsg(r), 'error'); return false; }
    App.setToken(r.body.token);
    App.loadMe();
    return r.body.user;
  };

  // ------------------------------------------------------------ toasts + live region
  App.toast = function (msg, kind) {
    var area = App.qs('#toasts');
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    el.textContent = msg;
    area.appendChild(el);
    setTimeout(function () { el.remove(); }, kind === 'error' ? 7000 : 4200);
  };
  App.announce = function (msg) { var lr = App.qs('#live'); lr.textContent = ''; setTimeout(function () { lr.textContent = msg; }, 30); };

  // ------------------------------------------------------------ dialog
  /**
   * App.dialog({title, body (html), confirmLabel, danger, cancelLabel, validate(form)->error|null})
   * Resolves with FormData-like object of inputs, or null when cancelled.
   */
  App.dialog = function (o) {
    return new Promise(function (resolve) {
      var d = document.createElement('dialog');
      var id = App.uid('dlg');
      d.setAttribute('aria-labelledby', id + '-t');
      d.innerHTML = '<form method="dialog" class="dlg" novalidate><h2 id="' + id + '-t">' + esc(o.title) + '</h2><div class="dlg-body">' + (o.body || '') + '</div>' +
        '<div class="err" role="alert" style="color:var(--error);font-weight:600;font-size:14px;margin-top:8px" data-err></div>' +
        '<div class="dlg-actions"><button type="button" class="btn secondary" data-cancel>' + esc(o.cancelLabel || 'Cancel') + '</button>' +
        (o.noConfirm ? '' : '<button type="submit" class="btn ' + (o.danger ? 'danger' : '') + '" data-ok>' + esc(o.confirmLabel || 'Confirm') + '</button>') + '</div></form>';
      document.body.appendChild(d);
      App.dialogOpen = true;
      var form = d.querySelector('form');
      function done(v) { App.dialogOpen = false; d.close(); d.remove(); resolve(v); }
      d.querySelector('[data-cancel]').addEventListener('click', function () { done(null); });
      d.addEventListener('cancel', function (e) { e.preventDefault(); done(null); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var data = {};
        App.qsa('input,select,textarea', form).forEach(function (i) {
          if (!i.name) return;
          if (i.type === 'checkbox') data[i.name] = i.checked;
          else if (i.type === 'radio') { if (i.checked) data[i.name] = i.value; }
          else data[i.name] = i.value;
        });
        var err = o.validate ? o.validate(data) : null;
        if (err) { form.querySelector('[data-err]').textContent = err; return; }
        done(data);
      });
      if (o.mount) o.mount(d);
      d.showModal();
      var first = d.querySelector('input,select,textarea') || d.querySelector('[data-ok]') || d.querySelector('[data-cancel]');
      if (first) first.focus();
    });
  };
  App.confirm = function (title, bodyHtml, confirmLabel, danger) { return App.dialog({ title: title, body: bodyHtml, confirmLabel: confirmLabel, danger: danger }); };

  // ------------------------------------------------------------ router
  App.routes = [];
  App.page = function (pattern, role, render) {
    var keys = [];
    var re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, function (_, k) { keys.push(k); return '([^/]+)'; }) + '$');
    App.routes.push({ pattern: pattern, role: role, re: re, keys: keys, render: render });
  };
  App.go = function (path) { if (location.hash === '#' + path) App.render(true); else location.hash = '#' + path; };
  App.current = null;

  function parseHash() {
    var h = (location.hash || '#/').slice(1);
    var i = h.indexOf('?'), path = i >= 0 ? h.slice(0, i) : h, query = {};
    if (i >= 0) h.slice(i + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) query[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
    return { path: path || '/', query: query };
  }
  App.parseHash = parseHash;

  App.render = function (resetScroll) {
    var loc = parseHash();
    var match = null, params = {};
    for (var i = 0; i < App.routes.length; i++) {
      var m = App.routes[i].re.exec(loc.path);
      if (m) { match = App.routes[i]; App.routes[i].keys.forEach(function (k, j) { params[k] = decodeURIComponent(m[j + 1]); }); break; }
    }
    var main = App.qs('#app');
    if (!match) {
      main.innerHTML = '<div class="page"><h1>Page not found</h1><p>No screen at <code>' + esc(loc.path) + '</code>.</p><a class="btn" href="#/">Back to start</a></div>';
      App.current = null; App.renderBar(); return;
    }
    if (match.role) {
      var me = App.me || App.loadMe();
      if (!me) {
        App.flash = App.flash || 'Choose a demo account to open that screen.';
        App.returnTo = loc.path;
        location.hash = '#/';
        return;
      }
      if (me.user.role !== match.role) {
        main.innerHTML = '<div class="page"><div class="card"><h1>This tab is signed in as ' + esc(roleName(me.user.role)) + '</h1>' +
          '<p>Each browser tab keeps its own demo identity, so you can run Business, Operator and Operations side by side.</p>' +
          '<div class="row"><a class="btn" href="' + homeFor(me.user.role) + '">Go to my ' + esc(roleName(me.user.role)) + ' home</a>' +
          '<a class="btn secondary" href="#/">Switch role in this tab</a><a class="btn secondary" href="#/" target="_blank" rel="noopener">Open another role in a new tab</a></div></div></div>';
        App.current = null; App.renderBar(); return;
      }
    }
    // Screens read the simulation clock; on a fresh load (refresh or a deep link) the
    // demo bar hasn't fetched it yet, so load it before the first render.
    if (!App._clock) App._clock = App.api('GET', '/demo/clock', null, { token: '-', allow401: true }).body;
    var out;
    try { out = match.render(params, loc.query) || {}; }
    catch (e) { console.error(e); out = { html: '<div class="page"><div class="banner error" role="alert">This screen failed to load: ' + esc(e.message) + '. <a href="#/">Start over</a></div></div>' }; }
    App.current = { route: match, params: params, query: loc.query, out: out, path: loc.path };
    main.innerHTML = out.html || '';
    main.className = 'shell fade-in';
    document.title = (out.title ? out.title + ' · ' : '') + 'Uber Cargo (unofficial concept)';
    if (out.mount) out.mount(main);
    if (resetScroll !== false) root.scrollTo(0, 0);
    App.renderBar();
    var h1 = main.querySelector('h1');
    if (h1 && resetScroll !== false) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
  };

  /** Re-render the current page in place if it opts into live refresh and the user isn't mid-edit. */
  App.refresh = function () {
    if (!App.current || !App.current.out.poll || App.dialogOpen) return;
    var ae = document.activeElement;
    var main = App.qs('#app');
    if (ae && main.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) return;
    var c = App.current, out;
    try { out = c.route.render(c.params, c.query) || {}; } catch (e) { return; }
    if (out.html === c.out.html) return;
    var focusKey = ae && ae.getAttribute && ae.getAttribute('data-focus-key');
    var y = root.scrollY;
    main.innerHTML = out.html;
    c.out = out;
    if (out.mount) out.mount(main);
    root.scrollTo(0, y);
    if (focusKey) { var f = main.querySelector('[data-focus-key="' + focusKey + '"]'); if (f) f.focus({ preventScroll: true }); }
  };

  function roleName(r) { return { business: 'Business', operator: 'Operator', ops: 'Operations', partner: 'Partner' }[r] || r; }
  function homeFor(r) { return { business: '#/business', operator: '#/operator', ops: '#/ops' }[r] || '#/'; }
  App.roleName = roleName; App.homeFor = homeFor;

  // ------------------------------------------------------------ demo bar
  App.renderBar = function () {
    var bar = App.qs('#demobar');
    var clock = App.api('GET', '/demo/clock', null, { token: '-', allow401: true }).body;
    var me = App.me;
    var market = me && me.market ? me.market.id : null;
    var tzs = market ? [market] : ['DFW', 'GTA'];
    var times = tzs.map(function (m) { return '<span title="' + esc(UC.config.markets[m].name) + ' simulated time">' + esc(UC.util.time.fmt(clock.now, App.tz(m), { weekday: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit' })) + ' <small style="color:#9FB0AD">' + (m === 'DFW' ? 'Dallas' : 'Toronto') + '</small></span>'; }).join(' · ');
    var who = me ? esc(roleName(me.user.role)) + ' · ' + esc(me.user.name) + (me.org ? ' (' + esc(me.org.name) + ')' : '') : 'Not signed in';
    var sig = who + '|' + clock.running + '|' + clock.speed + '|' + tzs.join();
    App._clock = clock;
    if (sig === App._barSig && bar.querySelector('[data-times]')) { bar.querySelector('[data-times]').innerHTML = times; return; }
    App._barSig = sig;
    bar.innerHTML =
      '<span class="brand">Uber Cargo</span><span class="pill">Unofficial concept</span><span class="pill sim">SIMULATION</span>' +
      '<span class="clock" aria-label="Simulation clock"><span aria-hidden="true">⏱</span><span data-times>' + times + '</span>' +
      ' <button type="button" data-clock="' + (clock.running ? 'pause' : 'resume') + '" aria-label="' + (clock.running ? 'Pause' : 'Resume') + ' simulation clock">' + (clock.running ? '❚❚ Pause' : '▶ Resume') + '</button>' +
      (clock.speed > 1 ? '<span class="pill">' + clock.speed + '×</span>' : '') + '</span>' +
      '<span class="spacer"></span><span class="pill" data-testid="whoami">' + who + '</span>' +
      '<a href="#/" data-switch>Switch role</a><a href="#/" target="_blank" rel="noopener">New tab ↗</a>';
    bar.querySelector('[data-clock]').addEventListener('click', function (e) {
      var action = e.currentTarget.getAttribute('data-clock');
      var r = UC.server.handle({ method: 'POST', path: '/api/v1/demo/public-clock', body: { action: action } });
      if (r.status >= 400) App.toast(App.errMsg(r), 'error'); else App.toast(action === 'pause' ? 'Simulation clock paused. Offers will not expire while paused.' : 'Simulation clock resumed.');
      App.renderBar(); App.refresh();
    });
  };

  // ------------------------------------------------------------ polling + cross-tab
  App.start = function () {
    root.addEventListener('hashchange', function () { App.render(true); });
    root.addEventListener('storage', function (e) {
      if (e.key !== UC.db.KEY) return;
      clearTimeout(App._st); App._st = setTimeout(function () { if (App.token() && !App.loadMe() && App.current && App.current.route.role) { App.render(); return; } App.refresh(); App.renderBar(); }, 120);
    });
    setInterval(function () { App.renderBar(); App.tickCountdowns(); }, 1000);
    setInterval(function () { App.refresh(); }, 2000);
    App.loadMe();
    App.render(true);
  };

  /** Update every [data-expires] countdown from the simulation clock (1s cadence). */
  App.tickCountdowns = function () {
    if (!App._clock) return;
    App.qsa('[data-expires]').forEach(function (el) {
      var left = Math.max(0, Math.ceil((+el.getAttribute('data-expires') - App._clock.now) / 1000));
      el.textContent = left > 0 ? left + 's left' + (App._clock.running ? '' : ' (clock paused)') : 'Expired';
    });
  };

  App.navTabs = function (items, current) {
    return '<nav class="tabbar no-print" aria-label="Primary">' + items.map(function (it) {
      return '<a href="#' + it.href + '"' + (current === it.href ? ' aria-current="page"' : '') + '><span class="ico" aria-hidden="true">' + it.icon + '</span>' + esc(it.label) + '</a>';
    }).join('') + '</nav>';
  };

  App.footer = function () { return '<p class="footer-note">Uber Cargo — independent, unofficial interview concept. Not affiliated with or endorsed by Uber. All accounts, routes, prices, GPS, payments and approvals are simulated.</p>'; };

  App.downloadText = function (filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
