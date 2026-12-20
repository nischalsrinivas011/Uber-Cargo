/* Shared utilities: units, money, time zones, hashing. Pure functions. */
(function (root) {
  'use strict';
  var UC = (root.UC = root.UC || {});

  var CM_PER = { in: 2.54, cm: 1 };
  var KG_PER = { lb: 0.45359237, kg: 1 };

  var units = {
    toCm: function (v, unit) { return Number(v) * CM_PER[unit]; },
    toKg: function (v, unit) { return Number(v) * KG_PER[unit]; },
    fromCm: function (cm, unit) { return cm / CM_PER[unit]; },
    fromKg: function (kg, unit) { return kg / KG_PER[unit]; },
    round: function (v, dp) { var f = Math.pow(10, dp || 0); return Math.round(v * f) / f; },
    fmtLength: function (cm, unit) { return units.round(units.fromCm(cm, unit), unit === 'in' ? 1 : 0) + ' ' + unit; },
    fmtWeight: function (kg, unit) { return units.round(units.fromKg(kg, unit), 1) + ' ' + unit; },
    fmtDims: function (d, unit) {
      var r = function (x) { return units.round(units.fromCm(x, unit), unit === 'in' ? 1 : 0); };
      return r(d.l) + ' × ' + r(d.w) + ' × ' + r(d.h) + ' ' + unit;
    }
  };

  var money = {
    format: function (minor, currency) {
      var n = (minor || 0) / 100;
      var neg = n < 0; n = Math.abs(n);
      var s = n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return (neg ? '−' : '') + '$' + s + ' ' + currency;
    },
    short: function (minor, currency) {
      var n = Math.abs(minor || 0) / 100;
      return (minor < 0 ? '−' : '') + '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (currency ? ' ' + currency : '');
    }
  };

  // ---- Time zone helpers (no libraries) ----
  var dtfCache = {};
  function dtf(tz) {
    if (!dtfCache[tz]) {
      dtfCache[tz] = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
    }
    return dtfCache[tz];
  }
  function partsIn(ms, tz) {
    var p = {};
    dtf(tz).formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  }
  function tzOffsetMs(ms, tz) {
    var p = partsIn(ms, tz);
    var asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
    return asUtc - Math.floor(ms / 1000) * 1000;
  }
  var time = {
    partsIn: partsIn,
    tzOffsetMs: tzOffsetMs,
    /** Convert "YYYY-MM-DDTHH:MM" wall-clock in tz to UTC ms. */
    localToUtc: function (local, tz) {
      var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local || '');
      if (!m) return NaN;
      var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      var off = tzOffsetMs(guess, tz);
      var utc = guess - off;
      var off2 = tzOffsetMs(utc, tz);
      if (off2 !== off) utc = guess - off2;
      return utc;
    },
    /** UTC ms -> "YYYY-MM-DDTHH:MM" wall clock in tz (for datetime-local inputs). */
    utcToLocalInput: function (ms, tz) {
      var p = partsIn(ms, tz);
      var z = function (n) { return (n < 10 ? '0' : '') + n; };
      return p.y + '-' + z(p.mo) + '-' + z(p.d) + 'T' + z(p.h) + ':' + z(p.mi);
    },
    fmt: function (ms, tz, opts) {
      if (ms == null || isNaN(ms)) return '—';
      var o = Object.assign({ timeZone: tz, hour: 'numeric', minute: '2-digit' }, opts || {});
      return new Intl.DateTimeFormat('en-US', o).format(new Date(ms));
    },
    fmtDateTime: function (ms, tz) {
      if (ms == null || isNaN(ms)) return '—';
      return new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(ms));
    },
    fmtDate: function (ms, tz) {
      return new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(ms));
    },
    localDateKey: function (ms, tz) {
      var p = partsIn(ms, tz);
      return p.y + '-' + (p.mo < 10 ? '0' : '') + p.mo + '-' + (p.d < 10 ? '0' : '') + p.d;
    },
    duration: function (ms) {
      var s = Math.max(0, Math.round(ms / 1000));
      if (s < 60) return s + 's';
      var m = Math.floor(s / 60);
      if (m < 60) return m + ' min';
      var h = Math.floor(m / 60);
      return h + 'h ' + (m % 60) + 'm';
    }
  };

  // ---- Hashing ----
  /** Stable JSON stringify (sorted keys). */
  function stable(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) {
      return JSON.stringify(k) + ':' + stable(v[k]);
    }).join(',') + '}';
  }

  // Compact synchronous SHA-256 (for request hashes and demo HMAC signing).
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) { c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00); }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function sha256Bytes(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length, msg = bytes.slice();
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    var bits = l * 8;
    for (var s = 7; s >= 0; s--) msg.push(s >= 4 ? 0 : (bits >>> (s * 8)) & 0xff);
    var W = new Array(64);
    for (var o = 0; o < msg.length; o += 64) {
      for (var t = 0; t < 16; t++) W[t] = (msg[o + 4 * t] << 24) | (msg[o + 4 * t + 1] << 16) | (msg[o + 4 * t + 2] << 8) | msg[o + 4 * t + 3];
      for (t = 16; t < 64; t++) {
        var a = W[t - 15], b = W[t - 2];
        var s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
        var s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      var A = H[0], B = H[1], C = H[2], D = H[3], E = H[4], F = H[5], G = H[6], Hh = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7));
        var ch = (E & F) ^ (~E & G);
        var t1 = (Hh + S1 + ch + K[t] + W[t]) | 0;
        var S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10));
        var mj = (A & B) ^ (A & C) ^ (B & C);
        var t2 = (S0 + mj) | 0;
        Hh = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
      }
      H[0] = (H[0] + A) | 0; H[1] = (H[1] + B) | 0; H[2] = (H[2] + C) | 0; H[3] = (H[3] + D) | 0;
      H[4] = (H[4] + E) | 0; H[5] = (H[5] + F) | 0; H[6] = (H[6] + G) | 0; H[7] = (H[7] + Hh) | 0;
    }
    var out = [];
    H.forEach(function (h) { out.push((h >>> 24) & 255, (h >>> 16) & 255, (h >>> 8) & 255, h & 255); });
    return out;
  }
  function hex(bytes) { return bytes.map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join(''); }
  function sha256(str) { return hex(sha256Bytes(utf8(str))); }
  function hmacSha256(key, msg) {
    var k = utf8(key);
    if (k.length > 64) k = sha256Bytes(k);
    while (k.length < 64) k.push(0);
    var ipad = k.map(function (b) { return b ^ 0x36; });
    var opad = k.map(function (b) { return b ^ 0x5c; });
    return hex(sha256Bytes(opad.concat(sha256Bytes(ipad.concat(utf8(msg))))));
  }

  UC.util = { units: units, money: money, time: time, stable: stable, sha256: sha256, hmacSha256: hmacSha256 };
  if (typeof module === 'object' && module.exports) module.exports = UC.util;
})(typeof globalThis !== 'undefined' ? globalThis : this);
