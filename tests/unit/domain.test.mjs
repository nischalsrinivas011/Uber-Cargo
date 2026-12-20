import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
const UC = createRequire(import.meta.url)('../load.cjs');
const { eligibility: E, pricing: P, lifecycle: L, util, config } = UC;
const DFW = config.markets.DFW, GTA = config.markets.GTA;
const cargo = (items, extra = {}, m = DFW) => E.normalizeCargo({ category: 'PACKAGED_GOODS', items, ...extra }, m);

describe('units & conversions', () => {
  it('converts in/lb and cm/kg to canonical units', () => {
    expect(util.units.toCm(1, 'in')).toBeCloseTo(2.54);
    expect(util.units.toKg(1, 'lb')).toBeCloseTo(0.45359237);
    const us = E.normalizeItem({ description: 'x', quantity: 1, length: 36, width: 24, height: 20, weight: 70 }, DFW);
    expect(us.lCm).toBeCloseTo(91.44); expect(us.kg).toBeCloseTo(31.75, 2);
  });
  it('Canada uses cm/kg directly and explicit-unit fields override market units', () => {
    const ca = E.normalizeItem({ description: 'x', quantity: 1, length: 120, width: 80, height: 60, weight: 50 }, GTA);
    expect(ca.lCm).toBe(120); expect(ca.kg).toBe(50);
    const ex = E.normalizeItem({ description: 'x', quantity: 1, lengthIn: 10, widthIn: 10, heightIn: 10, weightLb: 10 }, GTA);
    expect(ex.lCm).toBeCloseTo(25.4); expect(ex.kg).toBeCloseTo(4.5359, 3);
  });
  it('time zone helpers round-trip wall clock times', () => {
    const ms = util.time.localToUtc('2026-12-21T09:00', 'America/Chicago');
    expect(new Date(ms).toISOString()).toBe('2026-12-21T15:00:00.000Z');
    expect(util.time.utcToLocalInput(ms, 'America/Toronto')).toBe('2026-12-21T10:00');
  });
  it('sha256 and HMAC match published test vectors', () => {
    expect(util.sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(util.hmacSha256('key', 'The quick brown fox jumps over the lazy dog')).toBe('f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
  });
});

describe('vehicle fit (FR-03)', () => {
  it('72 × 25 × 22 in boxed part fits a pickup when weather-safe', () => {
    expect(E.fitVehicle(cargo([{ description: 'part', quantity: 1, length: 72, width: 25, height: 22, weight: 40 }]), 'PICKUP').fits).toBe(true);
  });
  it('same part does not fit a pickup when an enclosed vehicle is required', () => {
    const f = E.fitVehicle(cargo([{ description: 'part', quantity: 1, length: 72, width: 25, height: 22, weight: 40 }], { enclosedRequired: true }), 'PICKUP');
    expect(f.fits).toBe(false); expect(f.reasons[0].code).toBe('NOT_ENCLOSED');
  });
  it('85 in long unit cannot fit a pickup but fits a van', () => {
    const c = cargo([{ description: 'long', quantity: 1, length: 85, width: 20, height: 18, weight: 90 }]);
    expect(E.fitVehicle(c, 'PICKUP').fits).toBe(false);
    expect(E.fitVehicle(c, 'PICKUP').reasons.map(r => r.code)).toContain('ITEM_TOO_LARGE');
    expect(E.fitVehicle(c, 'VAN').fits).toBe(true);
  });
  it('allows horizontal rotation but never tilting (height is fixed)', () => {
    expect(E.fitVehicle(cargo([{ description: 'r', quantity: 1, length: 40, width: 70, height: 20, weight: 20 }]), 'PICKUP').fits).toBe(true);
    expect(E.fitVehicle(cargo([{ description: 'tall', quantity: 1, length: 20, width: 20, height: 30, weight: 20 }]), 'PICKUP').fits).toBe(false);
  });
  it('rejects totals exceeding floor space even when volume looks sufficient (no stacking)', () => {
    const c = cargo([{ description: 'flat', quantity: 10, length: 60, width: 40, height: 10, weight: 10, stackable: true }]);
    const f = E.fitVehicle(c, 'BOX');
    expect(f.utilization.volume).toBeLessThan(1);
    expect(f.fits).toBe(false);
    expect(f.reasons.map(r => r.code)).toContain('FLOOR_SPACE');
  });
  it('overweight load exceeds every class → FREIGHT_REVIEW, no quote', () => {
    const r = E.route(cargo([{ description: 'heavy', quantity: 4, length: 40, width: 40, height: 40, weight: 1400 }]));
    expect(r.recommendation).toBe('FREIGHT_REVIEW');
  });
  it('prohibited category and extra-help requests are UNSUPPORTED', () => {
    expect(E.route(cargo([{ description: 'x', quantity: 1, length: 20, width: 20, height: 20, weight: 30 }], { category: 'HAZARDOUS' })).recommendation).toBe('UNSUPPORTED');
    expect(E.route(cargo([{ description: 'x', quantity: 1, length: 20, width: 20, height: 20, weight: 30 }], { handling: { extraHelp: true } })).recommendation).toBe('UNSUPPORTED');
  });
  it('parcel-sized cargo is routed to PARCEL_REVIEW; main story is CARGO_ELIGIBLE', () => {
    expect(E.route(cargo([{ description: 'small', quantity: 1, length: 12, width: 10, height: 8, weight: 5 }])).recommendation).toBe('PARCEL_REVIEW');
    expect(E.route(cargo([{ description: 'carton', quantity: 3, length: 36, width: 24, height: 20, weight: 70 }], { enclosedRequired: true })).recommendation).toBe('CARGO_ELIGIBLE');
  });
  it('validates positive finite quantities and dimensions with field paths', () => {
    const errs = E.validateCargo(cargo([{ description: '', quantity: 0, length: -1, width: 'abc', height: 10, weight: 0 }]));
    const fields = errs.map(e => e.field);
    expect(fields).toEqual(expect.arrayContaining(['items.0.description', 'items.0.quantity', 'items.0.length', 'items.0.width', 'items.0.weight']));
    expect(E.validateCargo(cargo([])).map(e => e.code)).toContain('NO_ITEMS');
    expect(E.validateCargo(cargo([{ description: 'x', quantity: 30, length: 5, width: 5, height: 5, weight: 1 }])).map(e => e.code)).toContain('TOO_MANY_UNITS');
  });
});

describe('pricing (FR-04)', () => {
  it('US van, 18 mi, ASAP = $93.40; fee $14.01; payout $79.39 (integer minor units)', () => {
    const p = P.price('DFW', 'VAN', 18, 'ASAP');
    expect(p.totalMinor).toBe(9340); expect(p.platformFeeMinor).toBe(1401); expect(p.operatorPayoutMinor).toBe(7939);
    expect(p.currency).toBe('USD');
    [p.totalMinor, p.platformFeeMinor, p.operatorPayoutMinor].forEach(v => expect(Number.isInteger(v)).toBe(true));
    expect(p.platformFeeMinor + p.operatorPayoutMinor).toBe(p.subtotalMinor);
  });
  it('Canada uses CAD per-km rates with no FX conversion', () => {
    const p = P.price('GTA', 'VAN', 20, 'ASAP');
    expect(p.currency).toBe('CAD');
    expect(p.totalMinor).toBe(4500 + 4700 + 1000);
  });
  it('scheduled has no add-on and is deterministic', () => {
    expect(P.price('DFW', 'PICKUP', 6.5, 'SCHEDULED').totalMinor).toBe(2400 + Math.round(6.5 * 210));
    expect(P.price('DFW', 'BOX', 33.3, 'ASAP')).toEqual(P.price('DFW', 'BOX', 33.3, 'ASAP'));
  });
  it('route fixtures vs labelled heuristic; same stop and cross-market rejected', () => {
    expect(P.estimateRoute('dal_warehouse_north', 'dal_retail_store')).toMatchObject({ ok: true, source: 'FIXTURE', distance: 18, minutes: 45 });
    expect(P.estimateRoute('dal_retail_store', 'dal_warehouse_north').distance).toBe(18);
    expect(P.estimateRoute('dal_coop_depot', 'dal_arlington_popup').source).toBe('HEURISTIC');
    expect(P.estimateRoute('dal_retail_store', 'dal_retail_store').code).toBe('SAME_STOP');
    expect(P.estimateRoute('dal_retail_store', 'tor_maple_store').code).toBe('CROSS_MARKET');
  });
});

describe('lifecycle (§8)', () => {
  it('allows only the documented transitions', () => {
    expect(L.canTransition('MATCHING', 'ASSIGNED')).toBe(true);
    expect(L.canTransition('PICKED_UP', 'DELIVERED')).toBe(false);
    expect(L.canTransition('PICKED_UP', 'CANCELLED')).toBe(false);
    expect(L.canTransition('ARRIVED_PICKUP', 'MATCHING')).toBe(true);
    ['DELIVERED', 'CANCELLED', 'FAILED'].forEach(s => expect(L.transitions[s]).toEqual([]));
  });
});

describe('matching (FR-05)', () => {
  const sh = { id: 's', market: 'DFW', vehicleClass: 'VAN', enclosedRequired: true, pickupLocationId: 'dal_warehouse_north', transitMinutes: 45, triedOperatorIds: {} };
  const base = config.operators.map(o => ({ ...o, vehicleActive: true }));
  const ctx = (ops, extra = {}) => ({ operators: ops, shipment: sh, pickupLoc: config.locationById.dal_warehouse_north, nowMs: Date.parse('2026-12-21T15:00:00Z'), busyOperatorIds: {}, triedOperatorIds: {}, shiftEndMs: () => Date.parse('2026-12-22T00:00:00Z'), ...extra });
  it('only online, verified, same-class, idle operators are eligible; ranked by ETA', () => {
    const r = UC.matching.candidates(ctx(base));
    expect(r.eligible.map(e => e.operator.id)).toEqual(['op_dana', 'op_tomas']);
    const why = Object.fromEntries(r.excluded.map(x => [x.operatorId, x.reasons.join('|')]));
    expect(why.op_grace).toMatch(/Offline/); expect(why.op_grace).toMatch(/pending/);
    expect(why.op_marcus).toMatch(/Vehicle class/);
    expect(why.op_luc).toMatch(/Different market/);
  });
  it('busy, already-tried and short-shift operators are excluded', () => {
    expect(UC.matching.candidates(ctx(base, { busyOperatorIds: { op_dana: true } })).eligible.map(e => e.operator.id)).toEqual(['op_tomas']);
    expect(UC.matching.candidates(ctx(base, { triedOperatorIds: { op_dana: true } })).eligible.map(e => e.operator.id)).toEqual(['op_tomas']);
    expect(UC.matching.candidates(ctx(base, { shiftEndMs: () => Date.parse('2026-12-21T15:10:00Z') })).eligible).toEqual([]);
  });
});
