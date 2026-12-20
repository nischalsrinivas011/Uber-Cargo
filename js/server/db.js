/*
 * Persistence for the simulated backend.
 * Browser: one JSON document in localStorage (shared by all tabs of this file/origin).
 * Node tests: in-memory adapter. Every mutation runs inside tx(): read latest → mutate → commit.
 * If the mutator throws, nothing is written (rollback). Each command is a single synchronous
 * read-modify-write, so state change + event insert + outbox row commit together.
 */
(function (root) {
  'use strict';
  var UC = (root.UC = root.UC || {});
  var KEY = 'uber_cargo_demo_db_v1';

  function memoryAdapter() {
    var m = {};
    return {
      kind: 'memory',
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; }
    };
  }

  function defaultAdapter() {
    try {
      if (typeof root.localStorage !== 'undefined' && root.localStorage) {
        var t = '__uc_probe__';
        root.localStorage.setItem(t, '1'); root.localStorage.removeItem(t);
        return root.localStorage;
      }
    } catch (e) { /* fall through */ }
    return memoryAdapter();
  }

  var db = {
    KEY: KEY,
    adapter: null,
    cache: null, cacheRaw: null,
    use: function (adapter) { db.adapter = adapter; db.cache = null; db.cacheRaw = null; },
    useMemory: function () { db.use(memoryAdapter()); },
    ensure: function () { if (!db.adapter) db.adapter = defaultAdapter(); },
    raw: function () { db.ensure(); return db.adapter.getItem(KEY); },
    load: function () {
      var raw = db.raw();
      if (!raw) return null;
      if (raw === db.cacheRaw && db.cache) return JSON.parse(raw); // fresh copy
      db.cacheRaw = raw;
      db.cache = JSON.parse(raw);
      return JSON.parse(raw);
    },
    save: function (state) {
      db.ensure();
      var s = JSON.stringify(state);
      try { db.adapter.setItem(KEY, s); }
      catch (e) { var err = new Error('Demo storage is full. Reset the demo from Demo controls.'); err.code = 'STORAGE_FULL'; throw err; }
      db.cacheRaw = s; db.cache = state;
    },
    clear: function () { db.ensure(); db.adapter.removeItem(KEY); db.cache = null; db.cacheRaw = null; },
    /** Run fn(state) as one atomic unit. Returns fn's result. */
    tx: function (fn) {
      var state = db.load();
      if (!state) throw new Error('Database not initialised');
      var result = fn(state);
      state.rev = (state.rev || 0) + 1;
      db.save(state);
      return result;
    },
    read: function (fn) { var state = db.load(); return fn(state); }
  };

  UC.db = db;
  if (typeof module === 'object' && module.exports) module.exports = db;
})(typeof globalThis !== 'undefined' ? globalThis : this);
