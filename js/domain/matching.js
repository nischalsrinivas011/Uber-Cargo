/*
 * Deterministic, transparent matching (PRD §7.5).
 * Eligibility: online, VERIFIED, same market, exact quoted vehicle class + capabilities,
 * not on another active job / pending offer, available for the estimated job window,
 * not previously offered this shipment. Rank: pickup ETA, then distance, then operator id.
 * No protected characteristics, no "AI" ranking.
 */
(function (root) {
  'use strict';
  var UC = (root.UC = root.UC || {});

  /**
   * @param ctx { operators, shipment, pickupLoc, nowMs, busyOperatorIds:Set-like obj, triedOperatorIds:obj, shiftEndMs(op) }
   * @returns { eligible: [{operator, etaMin, grid}], excluded: [{operatorId, reasons}] }
   */
  function candidates(ctx) {
    var C = UC.config, sh = ctx.shipment, eligible = [], excluded = [];
    var vc = C.vehicleClasses[sh.vehicleClass];
    ctx.operators.forEach(function (op) {
      var r = [];
      if (op.market !== sh.market) r.push('Different market');
      if (!op.online) r.push('Offline');
      if (op.qualification !== 'VERIFIED') r.push('Qualification ' + op.qualification.toLowerCase());
      if (!op.vehicleActive) r.push('Vehicle disabled');
      if (op.vehicle.class !== sh.vehicleClass) r.push('Vehicle class ' + op.vehicle.class + ' ≠ quoted ' + sh.vehicleClass);
      if (sh.enclosedRequired && !vc.enclosed) r.push('Enclosure mismatch');
      if (ctx.busyOperatorIds[op.id]) r.push('On another active job or offer');
      if (ctx.triedOperatorIds[op.id]) r.push('Already offered this shipment');
      var eta = UC.pricing.etaMinutes(op, ctx.pickupLoc, sh.market);
      var jobEnd = Math.max(ctx.nowMs + eta * 60000, sh.pickupWindowStart || 0) + (sh.transitMinutes + 2 * C.policy.loadMinutesPerStop) * 60000;
      if (ctx.shiftEndMs(op) < jobEnd) r.push('Shift ends before estimated job completion');
      if (r.length) excluded.push({ operatorId: op.id, reasons: r });
      else eligible.push({ operator: op, etaMin: eta, grid: Math.abs(op.x - ctx.pickupLoc.x) + Math.abs(op.y - ctx.pickupLoc.y) });
    });
    eligible.sort(function (a, b) {
      return (a.etaMin - b.etaMin) || (a.grid - b.grid) || (a.operator.id < b.operator.id ? -1 : a.operator.id > b.operator.id ? 1 : 0);
    });
    return { eligible: eligible, excluded: excluded };
  }

  UC.matching = { candidates: candidates };
  if (typeof module === 'object' && module.exports) module.exports = UC.matching;
})(typeof globalThis !== 'undefined' ? globalThis : this);
