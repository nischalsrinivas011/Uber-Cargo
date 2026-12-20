/* Schematic route visualization (no map tiles, no live location). */
(function (root) {
  'use strict';
  var UC = root.UC, App = UC.app, esc = App.esc;
  var W = 400, H = 240, PAD = 16;
  function px(x) { return PAD + (x / 100) * (W - 2 * PAD); }
  function py(y) { return PAD + (y / 100) * (H - 2 * PAD); }
  function path(a, b) { return 'M' + px(a.x) + ' ' + py(a.y) + ' L' + px(b.x) + ' ' + py(a.y) + ' L' + px(b.x) + ' ' + py(b.y); }

  /**
   * o: { pickup:{x,y,label}, dropoff:{x,y,label}, driver:{x,y}|null, segment, progress, caption, points:[{x,y,kind,label}], height }
   */
  App.map = function (o) {
    var grid = '';
    for (var i = 0; i <= 100; i += 10) {
      grid += '<line x1="' + px(i) + '" y1="' + py(0) + '" x2="' + px(i) + '" y2="' + py(100) + '" stroke="#DCE3E0" stroke-width="' + (i % 30 === 0 ? 3 : 1.2) + '"/>';
      grid += '<line x1="' + px(0) + '" y1="' + py(i) + '" x2="' + px(100) + '" y2="' + py(i) + '" stroke="#DCE3E0" stroke-width="' + (i % 30 === 0 ? 3 : 1.2) + '"/>';
    }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-labelledby="mapcap" preserveAspectRatio="xMidYMid meet">' +
      '<rect width="' + W + '" height="' + H + '" fill="#EEF2F0"/>' + grid;
    if (o.pickup && o.dropoff) {
      svg += '<path d="' + path(o.pickup, o.dropoff) + '" fill="none" stroke="#111827" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"' + (o.segment === 'TO_DROPOFF' || o.segment === 'AT_DROPOFF' ? '' : ' stroke-dasharray="8 6" opacity=".55"') + '/>';
    }
    if (o.driver && o.pickup && o.segment === 'TO_PICKUP') {
      svg += '<path d="' + path(o.driver, o.pickup) + '" fill="none" stroke="#1F4E8C" stroke-width="3" stroke-dasharray="4 5"/>';
    }
    (o.points || []).forEach(function (p) {
      var col = p.kind === 'idle' ? '#006B56' : p.kind === 'busy' ? '#8A5A00' : '#8A9593';
      svg += '<g><circle cx="' + px(p.x) + '" cy="' + py(p.y) + '" r="6" fill="' + col + '" stroke="#fff" stroke-width="2"/><title>' + esc(p.label) + '</title></g>';
    });
    if (o.pickup) svg += '<g><rect x="' + (px(o.pickup.x) - 11) + '" y="' + (py(o.pickup.y) - 11) + '" width="22" height="22" rx="4" fill="#006B56" stroke="#fff" stroke-width="2"/><text x="' + px(o.pickup.x) + '" y="' + (py(o.pickup.y) + 5) + '" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">P</text><title>Pickup: ' + esc(o.pickup.label) + '</title></g>';
    if (o.dropoff) svg += '<g><rect x="' + (px(o.dropoff.x) - 11) + '" y="' + (py(o.dropoff.y) - 11) + '" width="22" height="22" rx="4" fill="#111827" stroke="#fff" stroke-width="2"/><text x="' + px(o.dropoff.x) + '" y="' + (py(o.dropoff.y) + 5) + '" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">D</text><title>Drop-off: ' + esc(o.dropoff.label) + '</title></g>';
    if (o.driver) svg += '<g><circle cx="' + px(o.driver.x) + '" cy="' + py(o.driver.y) + '" r="12" fill="#1F4E8C" stroke="#fff" stroke-width="3"/><text x="' + px(o.driver.x) + '" y="' + (py(o.driver.y) + 4) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">OP</text><title>Operator (simulated position)</title></g>';
    svg += '</svg>';
    var cap = o.caption || ('Schematic route from ' + (o.pickup ? o.pickup.label : '?') + ' to ' + (o.dropoff ? o.dropoff.label : '?') + '.');
    return '<figure class="map" style="margin:0">' + svg + '<figcaption id="mapcap" class="sr-only">' + esc(cap) + '</figcaption>' +
      '<div class="legend"><span><span class="dot" style="background:#006B56;border-radius:3px"></span>P Pickup</span><span><span class="dot" style="background:#111827;border-radius:3px"></span>D Drop-off</span>' +
      (o.driver ? '<span><span class="dot" style="background:#1F4E8C"></span>OP Operator (simulated)</span>' : '') +
      (o.points && o.points.length ? '<span><span class="dot" style="background:#006B56"></span>Idle</span><span><span class="dot" style="background:#8A5A00"></span>Busy</span><span><span class="dot" style="background:#8A9593"></span>Offline</span>' : '') +
      '<span>Schematic, not a live map</span></div></figure>';
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
