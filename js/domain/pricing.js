/*
 * Route estimation (fixture matrix + labelled heuristic) and pricing.
 * All money is integer minor units. Illustrative rates only — not Uber pricing.
 */
(function (root) {
  'use strict';
  var UC = (root.UC = root.UC || {});
  function cfg() { return UC.config; }

  /** Estimate route between two fixture locations. Never claims live road routing. */
  function estimateRoute(pickupId, dropoffId) {
    var C = cfg(), a = C.locationById[pickupId], b = C.locationById[dropoffId];
    if (!a || !b) return { ok: false, code: 'UNKNOWN_LOCATION', message: 'Choose a supported demo location.' };
    if (a.id === b.id) return { ok: false, code: 'SAME_STOP', message: 'Pickup and drop-off must be different locations.' };
    if (a.market !== b.market) return { ok: false, code: 'CROSS_MARKET', message: 'Pickup and drop-off must be in the same local market.' };
    var m = C.markets[a.market];
    var fx = C.routes.filter(function (r) { return (r.a === a.id && r.b === b.id) || (r.a === b.id && r.b === a.id); })[0];
    var res;
    if (fx) res = { ok: true, source: 'FIXTURE', distance: fx.distance, minutes: fx.minutes };
    else {
      var grid = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      var d = Math.round(grid * m.distancePerGridUnit * 10) / 10;
      res = { ok: true, source: 'HEURISTIC', distance: d, minutes: Math.round(d / m.avgSpeed * 60 + 6) };
    }
    res.unit = m.units.distance; res.market = m.id;
    if (res.distance > m.maxRouteDistance) return { ok: false, code: 'ROUTE_TOO_LONG', message: 'Route exceeds the ' + m.maxRouteDistance + ' ' + m.units.distance + ' local service limit.' };
    return res;
  }

  /** Modeled ETA from an operator fixture position to a location (minutes). */
  function etaMinutes(fromXY, toLoc, marketId) {
    var m = cfg().markets[marketId];
    var grid = Math.abs(fromXY.x - toLoc.x) + Math.abs(fromXY.y - toLoc.y);
    return Math.round(grid * m.distancePerGridUnit / m.avgSpeed * 60 + 3);
  }

  /**
   * subtotal = base + round(distance × rate) + serviceAddOn + zoneSurcharge
   * total = subtotal + demoTax(0); fee = round(subtotal × 15%); payout = subtotal − fee
   */
  function price(marketId, classId, distance, service) {
    var m = cfg().markets[marketId], p = m.pricing[classId];
    var distanceMinor = Math.round(distance * p.perUnitMinor);
    var addOn = service === 'ASAP' ? m.pricing.asapAddOnMinor : m.pricing.scheduledAddOnMinor;
    var zone = m.zoneSurchargeMinor || 0;
    var subtotal = p.baseMinor + distanceMinor + addOn + zone;
    var tax = 0;
    var fee = Math.round(subtotal * cfg().pricingCommon.platformFeeRate);
    return {
      currency: m.currency,
      lines: [
        { code: 'BASE', label: 'Base fare (' + cfg().vehicleClasses[classId].short + ')', amountMinor: p.baseMinor },
        { code: 'DISTANCE', label: 'Distance ' + distance + ' ' + m.units.distance + ' × ' + UC.util.money.short(p.perUnitMinor) + '/' + m.units.distance, amountMinor: distanceMinor },
        { code: 'SERVICE', label: service === 'ASAP' ? 'ASAP dispatch add-on' : 'Scheduled pickup', amountMinor: addOn },
        { code: 'ZONE', label: 'Zone surcharge', amountMinor: zone },
        { code: 'TAX', label: 'Tax (not modeled in demo)', amountMinor: tax }
      ],
      subtotalMinor: subtotal, taxMinor: tax, totalMinor: subtotal + tax,
      platformFeeMinor: fee, operatorPayoutMinor: subtotal - fee,
      feeRate: cfg().pricingCommon.platformFeeRate
    };
  }

  UC.pricing = { estimateRoute: estimateRoute, etaMinutes: etaMinutes, price: price };
  if (typeof module === 'object' && module.exports) module.exports = UC.pricing;
})(typeof globalThis !== 'undefined' ? globalThis : this);
