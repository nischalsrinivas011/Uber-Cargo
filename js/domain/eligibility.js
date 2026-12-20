/*
 * Cargo normalization, validation, vehicle fit and service-routing policy.
 * Pure domain logic shared by the simulated backend and the UI.
 * Fit results are approximate and conservative — NOT a load-safety guarantee.
 */
(function (root) {
  'use strict';
  var UC = (root.UC = root.UC || {});
  var EPS = 0.01; // cm tolerance for unit-conversion rounding

  function cfg() { return UC.config; }
  function U() { return UC.util.units; }

  function num(v) { return typeof v === 'string' && v.trim() === '' ? NaN : Number(v); }

  /** Normalize one item line to canonical cm/kg. Accepts explicit-unit keys or market units. */
  function normalizeItem(it, market) {
    var u = market.units;
    var lCm, wCm, hCm, kg;
    if (it.lengthIn != null || it.widthIn != null || it.heightIn != null) {
      lCm = U().toCm(num(it.lengthIn), 'in'); wCm = U().toCm(num(it.widthIn), 'in'); hCm = U().toCm(num(it.heightIn), 'in');
    } else if (it.lengthCm != null || it.widthCm != null || it.heightCm != null) {
      lCm = num(it.lengthCm); wCm = num(it.widthCm); hCm = num(it.heightCm);
    } else {
      lCm = U().toCm(num(it.length), u.length); wCm = U().toCm(num(it.width), u.length); hCm = U().toCm(num(it.height), u.length);
    }
    if (it.weightLb != null) kg = U().toKg(num(it.weightLb), 'lb');
    else if (it.weightKg != null) kg = num(it.weightKg);
    else kg = U().toKg(num(it.weight), u.weight);
    return {
      description: String(it.description || '').trim().slice(0, 120),
      quantity: num(it.quantity),
      lCm: lCm, wCm: wCm, hCm: hCm, kg: kg,
      stackable: !!it.stackable, fragile: !!it.fragile,
      category: it.category || null
    };
  }

  function normalizeCargo(req, market) {
    var items = Array.isArray(req.items) ? req.items.map(function (i) { return normalizeItem(i, market); }) : [];
    return {
      items: items,
      category: req.category || (items[0] && items[0].category) || null,
      enclosedRequired: !!req.enclosedRequired,
      handling: {
        shipperReady: req.handling ? req.handling.shipperReady !== false : true,
        recipientReady: req.handling ? req.handling.recipientReady !== false : true,
        extraHelp: !!(req.handling && req.handling.extraHelp)
      }
    };
  }

  function finitePos(v) { return typeof v === 'number' && isFinite(v) && v > 0; }

  /** Validate normalized cargo. Returns [{field, code, message}]. */
  function validateCargo(cargo) {
    var P = cfg().policy, errs = [];
    if (!cargo.items.length) errs.push({ field: 'items', code: 'NO_ITEMS', message: 'Add at least one item.' });
    if (cargo.items.length > P.maxItemLines) errs.push({ field: 'items', code: 'TOO_MANY_LINES', message: 'Up to ' + P.maxItemLines + ' item lines are supported in this demo.' });
    var units = 0;
    cargo.items.forEach(function (it, i) {
      var f = 'items.' + i + '.';
      if (!it.description) errs.push({ field: f + 'description', code: 'REQUIRED', message: 'Describe item ' + (i + 1) + '.' });
      if (!(Number.isInteger(it.quantity) && it.quantity > 0)) errs.push({ field: f + 'quantity', code: 'INVALID_QUANTITY', message: 'Quantity must be a whole number of 1 or more.' });
      ['lCm', 'wCm', 'hCm'].forEach(function (k, j) {
        var name = ['length', 'width', 'height'][j];
        if (!finitePos(it[k])) errs.push({ field: f + name, code: 'INVALID_DIMENSION', message: 'Enter a positive ' + name + ' for item ' + (i + 1) + '.' });
        else if (it[k] > P.maxItemSideCm) errs.push({ field: f + name, code: 'DIMENSION_TOO_LARGE', message: 'Item ' + (i + 1) + ' ' + name + ' exceeds the largest supported size.' });
      });
      if (!finitePos(it.kg)) errs.push({ field: f + 'weight', code: 'INVALID_WEIGHT', message: 'Enter a positive weight for item ' + (i + 1) + '.' });
      else if (it.kg > P.maxItemWeightKg) errs.push({ field: f + 'weight', code: 'WEIGHT_TOO_LARGE', message: 'Item ' + (i + 1) + ' is heavier than any supported vehicle class.' });
      if (Number.isInteger(it.quantity) && it.quantity > 0) units += it.quantity;
    });
    if (units > P.maxItemUnits) errs.push({ field: 'items', code: 'TOO_MANY_UNITS', message: 'This demo supports up to ' + P.maxItemUnits + ' units per shipment. Larger loads need review.' });
    if (!cargo.category) errs.push({ field: 'category', code: 'REQUIRED', message: 'Choose a cargo category.' });
    else if (!cfg().categoryById[cargo.category]) errs.push({ field: 'category', code: 'UNKNOWN_CATEGORY', message: 'Unknown cargo category.' });
    return errs;
  }

  function prohibitedReason(cargo) {
    var cats = [cargo.category].concat(cargo.items.map(function (i) { return i.category; })).filter(Boolean);
    for (var i = 0; i < cats.length; i++) {
      var c = cfg().categoryById[cats[i]];
      if (c && c.prohibited) return c.label + ' cannot be transported with Uber Cargo.';
    }
    return null;
  }

  function expandUnits(items) {
    var out = [];
    items.forEach(function (it, idx) {
      for (var q = 0; q < it.quantity; q++) out.push({ line: idx, l: Math.max(it.lCm, it.wCm), w: Math.min(it.lCm, it.wCm), h: it.hCm });
    });
    // Deterministic order: largest footprint first, then line index.
    out.sort(function (a, b) { return (b.l * b.w - a.l * a.w) || (b.l - a.l) || (a.line - b.line); });
    return out;
  }

  /**
   * Conservative floor placement: no stacking (even if stackable), horizontal rotation only.
   * Rows ("shelves") run across the vehicle width; each row's depth is set by its first item.
   */
  function floorPlace(unitsList, L, W) {
    var shelves = [], usedL = 0;
    for (var i = 0; i < unitsList.length; i++) {
      var u = unitsList[i], placed = false;
      var orients = [{ d: u.l, w: u.w }, { d: u.w, w: u.l }];
      for (var s = 0; s < shelves.length && !placed; s++) {
        for (var o = 0; o < 2; o++) {
          var or = orients[o];
          if (or.d <= shelves[s].depth + EPS && shelves[s].usedW + or.w <= W + EPS) {
            shelves[s].usedW += or.w; shelves[s].count++; placed = true; break;
          }
        }
      }
      if (placed) continue;
      // Open a new row: prefer the orientation fitting most units across, then the shallowest.
      var best = null;
      orients.forEach(function (or) {
        if (or.w > W + EPS) return;
        var across = Math.floor((W + EPS) / or.w);
        if (!best || across > best.across || (across === best.across && or.d < best.d)) best = { d: or.d, w: or.w, across: across };
      });
      if (!best || usedL + best.d > L + EPS) return { ok: false, rows: shelves.length, placed: i };
      shelves.push({ depth: best.d, usedW: best.w, count: 1 });
      usedL += best.d;
    }
    return { ok: true, rows: shelves.length, placed: unitsList.length, usedLengthCm: usedL };
  }

  /** Does this vehicle CLASS fit the cargo? (Separate from whether an operator is available.) */
  function fitVehicle(cargo, classId) {
    var vc = cfg().vehicleClasses[classId];
    var env = vc.envelopeCm, reasons = [];
    var totalKg = 0, totalVol = 0;
    cargo.items.forEach(function (it) { totalKg += it.kg * it.quantity; totalVol += it.lCm * it.wCm * it.hCm * it.quantity; });
    if (cargo.enclosedRequired && !vc.enclosed) reasons.push({ code: 'NOT_ENCLOSED', message: vc.label + ' is open-bed; your cargo needs an enclosed vehicle.' });
    if (totalKg > vc.payloadKg + 1e-6) reasons.push({ code: 'OVER_PAYLOAD', message: 'Total weight exceeds the ' + vc.label.toLowerCase() + ' demo payload cap.' });
    var units = expandUnits(cargo.items);
    var tooBig = units.filter(function (u) {
      if (u.h > env.h + EPS) return true;
      var fitsA = u.l <= env.l + EPS && u.w <= env.w + EPS;
      var fitsB = u.l <= env.w + EPS && u.w <= env.l + EPS;
      return !(fitsA || fitsB);
    });
    if (tooBig.length) reasons.push({ code: 'ITEM_TOO_LARGE', message: 'At least one item does not fit the ' + vc.label.toLowerCase() + ' load area upright (horizontal rotation only).' });
    var envVol = env.l * env.w * env.h;
    if (totalVol > envVol + 1) reasons.push({ code: 'OVER_VOLUME', message: 'Total volume exceeds the ' + vc.label.toLowerCase() + ' load area.' });
    var placement = null;
    if (!tooBig.length) {
      placement = floorPlace(units, env.l, env.w);
      if (!placement.ok && !reasons.some(function (r) { return r.code === 'OVER_VOLUME'; })) {
        reasons.push({ code: 'FLOOR_SPACE', message: 'Items do not fit on the ' + vc.label.toLowerCase() + ' floor without stacking (conservative check).' });
      }
    }
    return {
      vehicleClass: classId, fits: reasons.length === 0, reasons: reasons,
      totals: { kg: totalKg, volumeCm3: totalVol, units: units.length },
      utilization: { weight: totalKg / vc.payloadKg, volume: totalVol / envVol },
      placement: placement
    };
  }

  function isParcelSized(cargo) {
    var p = cfg().policy.parcel, units = 0, kg = 0, maxSide = 0;
    cargo.items.forEach(function (it) { units += it.quantity; kg += it.kg * it.quantity; maxSide = Math.max(maxSide, it.lCm, it.wCm, it.hCm); });
    return units <= p.maxUnits && kg <= p.maxWeightKg && maxSide <= p.maxSideCm;
  }

  /**
   * Service routing policy: CARGO_ELIGIBLE | PARCEL_REVIEW | FREIGHT_REVIEW | UNSUPPORTED.
   * Conceptual boundaries only — exact policies need real provider validation.
   */
  function route(cargo) {
    var errs = validateCargo(cargo);
    if (errs.length) return { recommendation: 'UNSUPPORTED', reasons: errs.map(function (e) { return e.message; }), validationErrors: errs, fits: [] };
    var proh = prohibitedReason(cargo);
    if (proh) return { recommendation: 'UNSUPPORTED', reasons: [proh], fits: [] };
    if (cargo.handling.extraHelp) return { recommendation: 'UNSUPPORTED', reasons: ['Uber Cargo operators are transport-only. Loads needing extra personnel or special handling are not supported.'], fits: [] };
    var fits = cfg().vehicleOrder.map(function (id) { return fitVehicle(cargo, id); });
    var anyFit = fits.some(function (f) { return f.fits; });
    if (!anyFit) {
      return { recommendation: 'FREIGHT_REVIEW', reasons: ['No local Cargo vehicle class fits this load. Consider a freight service (no live handoff in this demo).'], fits: fits };
    }
    if (isParcelSized(cargo)) {
      return { recommendation: 'PARCEL_REVIEW', reasons: ['This looks parcel-sized. A parcel courier may be a better fit; you can still book Cargo after acknowledging.'], fits: fits };
    }
    return { recommendation: 'CARGO_ELIGIBLE', reasons: [], fits: fits };
  }

  UC.eligibility = {
    normalizeItem: normalizeItem, normalizeCargo: normalizeCargo, validateCargo: validateCargo,
    prohibitedReason: prohibitedReason, fitVehicle: fitVehicle, floorPlace: floorPlace,
    isParcelSized: isParcelSized, route: route, expandUnits: expandUnits
  };
  if (typeof module === 'object' && module.exports) module.exports = UC.eligibility;
})(typeof globalThis !== 'undefined' ? globalThis : this);
