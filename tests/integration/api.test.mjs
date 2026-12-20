// API-level acceptance tests against the simulated backend (isolated in-memory DB per test).
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'module';
const UC = createRequire(import.meta.url)('../load.cjs');
const RN = 1_000_000; // fixed "real" time; clock is paused so the simulation is deterministic
let tokens;

function call(method, path, body, user, headers = {}) {
  const h = { ...headers };
  if (user) h.Authorization = 'Bearer ' + token(user);
  return UC.server.handle({ method, path: '/api/v1' + path, body, headers: h, realNowMs: RN });
}
function token(user) {
  if (!tokens[user]) tokens[user] = UC.server.handle({ method: 'POST', path: '/api/v1/demo/session', body: { userId: user }, realNowMs: RN }).body.token;
  return tokens[user];
}
const advance = (seconds) => call('POST', '/ops/demo/clock', { action: 'advance', seconds }, 'u_ops');
const state = () => UC.db.load();
const MAIN = {
  pickupLocationId: 'dal_warehouse_north', dropoffLocationId: 'dal_retail_store', service: 'ASAP', category: 'RETAIL_STOCK', enclosedRequired: true,
  items: [{ description: 'Carton', quantity: 3, length: 36, width: 24, height: 20, weight: 70 }]
};
const CONTACTS = { pickupContact: { name: 'Dock' }, dropoffContact: { name: 'Store' }, declarationAccepted: true };
function quote(req = MAIN, user = 'u_jordan') { const r = call('POST', '/quotes', req, user); expect(r.status, JSON.stringify(r.body)).toBe(201); return r.body; }
function book(req = MAIN, user = 'u_jordan', cls = 'VAN', key) {
  const q = quote(req, user);
  const opt = q.options.find(o => o.vehicleClass === cls);
  return call('POST', '/shipments', { quoteId: opt.quoteId, request: { ...req, ...CONTACTS } }, user, { 'Idempotency-Key': key || 'k-' + Math.random() });
}
const pendingOffer = (id) => Object.values(state().offers).find(o => o.shipmentId === id && o.status === 'PENDING');
const ver = (id) => state().shipments[id].version;
let cmdN = 0;
function cmd(id, user, action, extra = {}) { return call('POST', `/shipments/${id}/commands`, { action, expectedVersion: ver(id), commandId: 'c' + (++cmdN), parkedConfirmed: true, ...extra }, user); }
const PICKUP_OK = { checklist: { itemCount: 3, conditionOk: true, securedForTransport: true, withinVehicleLimits: true } };
const PROOF_OK = { proof: { type: 'SIGNATURE', recipientName: 'R', signatureAcknowledged: true, itemsHandedOver: true } };
function deliver(id, user = 'u_op_dana') {
  for (const [a, x] of [['START_PICKUP'], ['ARRIVE_PICKUP'], ['CONFIRM_PICKUP', PICKUP_OK], ['START_TRANSIT'], ['ARRIVE_DROPOFF'], ['COMPLETE_DELIVERY', PROOF_OK]]) {
    const r = cmd(id, user, a, x); expect(r.status, a + ' ' + JSON.stringify(r.body)).toBe(200);
  }
}

beforeEach(() => {
  tokens = {}; cmdN = 0;
  UC.db.useMemory();
  UC.seed.reset({ realNowMs: RN, running: false });
});

describe('seed', () => {
  it('has consistent history: invoices + capture ledger for every delivered order, balanced books', () => {
    const s = state();
    const delivered = Object.values(s.shipments).filter(x => x.state === 'DELIVERED');
    expect(delivered.length).toBeGreaterThanOrEqual(5);
    delivered.forEach(d => { expect(s.invoices[d.id]).toBeTruthy(); expect(s.payments[d.id].status).toBe('CAPTURED'); });
    const states = Object.values(s.shipments).map(x => x.state);
    expect(states).toEqual(expect.arrayContaining(['SCHEDULED', 'CANCELLED', 'NEEDS_OPERATOR', 'IN_TRANSIT']));
    let dr = 0, cr = 0; s.ledger.forEach(e => (e.direction === 'DEBIT' ? (dr += e.amountMinor) : (cr += e.amountMinor)));
    expect(dr).toBe(cr);
    expect(s.operators.op_dana.online && !s.operators.op_dana.currentShipmentId).toBe(true);
  });
});

describe('booking (FR-02, FR-04, FR-05)', () => {
  it('AT-01 main story: van recommended at $93.40, one MATCHING shipment with hold, event and offer to Dana', () => {
    const q = quote();
    expect(q.recommendedVehicleClass).toBe('VAN');
    const van = q.options.find(o => o.vehicleClass === 'VAN');
    expect(van.price.totalMinor).toBe(9340); expect(van.price.operatorPayoutMinor).toBe(7939);
    expect(van.pickupEtaMin).toBeLessThanOrEqual(10);
    const r = call('POST', '/shipments', { quoteId: van.quoteId, request: { ...MAIN, ...CONTACTS } }, 'u_jordan', { 'Idempotency-Key': 'a1' });
    expect(r.status).toBe(201);
    const s = state(), id = r.body.shipment.id;
    expect(s.shipments[id].state).toBe('MATCHING');
    expect(s.payments[id]).toMatchObject({ status: 'HELD', holdMinor: 9340 });
    expect(s.events[id].map(e => e.type)).toEqual(['shipment.created', 'payment.held', 'offer.sent']);
    expect(pendingOffer(id).operatorId).toBe('op_dana');
  });
  it('client cannot override the total: server uses its own quote snapshot', () => {
    const q = quote(), van = q.options.find(o => o.vehicleClass === 'VAN');
    const r = call('POST', '/shipments', { quoteId: van.quoteId, totalMinor: 1, request: { ...MAIN, ...CONTACTS, totalMinor: 1 } }, 'u_jordan', { 'Idempotency-Key': 'x' });
    expect(state().shipments[r.body.shipment.id].quoteSnapshot.price.totalMinor).toBe(9340);
  });
  it('double-tap with the same idempotency key creates exactly one shipment; changed payload → 409 (AT-18)', () => {
    const q = quote(), van = q.options.find(o => o.vehicleClass === 'VAN');
    const body = { quoteId: van.quoteId, request: { ...MAIN, ...CONTACTS } };
    const a = call('POST', '/shipments', body, 'u_jordan', { 'Idempotency-Key': 'same' });
    const b = call('POST', '/shipments', body, 'u_jordan', { 'Idempotency-Key': 'same' });
    expect(a.body.shipment.id).toBe(b.body.shipment.id); expect(b.body.idempotentReplay).toBe(true);
    expect(Object.values(state().payments).filter(p => p.shipmentId === a.body.shipment.id)).toHaveLength(1);
    const c = call('POST', '/shipments', { ...body, request: { ...body.request, reference: 'changed' } }, 'u_jordan', { 'Idempotency-Key': 'same' });
    expect(c.status).toBe(409); expect(c.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });
  it('AT-02 changed weight after quote → QUOTE_STALE, nothing booked', () => {
    const q = quote(), van = q.options.find(o => o.vehicleClass === 'VAN');
    const before = Object.keys(state().shipments).length;
    const r = call('POST', '/shipments', { quoteId: van.quoteId, request: { ...MAIN, ...CONTACTS, items: [{ ...MAIN.items[0], weight: 90 }] } }, 'u_jordan', { 'Idempotency-Key': 's' });
    expect(r.status).toBe(409); expect(r.body.error.code).toBe('QUOTE_STALE');
    expect(Object.keys(state().shipments).length).toBe(before);
  });
  it('AT-21 quote expires via the simulation clock and is logged as a booking error', () => {
    const q = quote(), van = q.options.find(o => o.vehicleClass === 'VAN');
    advance(601);
    const r = call('POST', '/shipments', { quoteId: van.quoteId, request: { ...MAIN, ...CONTACTS } }, 'u_jordan', { 'Idempotency-Key': 'e' });
    expect(r.status).toBe(409); expect(r.body.error.code).toBe('QUOTE_EXPIRED');
    expect(state().bookingErrors.at(-1).kind).toBe('QUOTE_EXPIRED');
  });
  it('AT-03 prohibited or invalid cargo cannot be quoted; overweight has no quotable option', () => {
    expect(call('POST', '/quotes', { ...MAIN, category: 'HAZARDOUS' }, 'u_jordan').body.error.code).toBe('UNSUPPORTED_CARGO');
    const bad = call('POST', '/quotes', { ...MAIN, items: [{ description: 'x', quantity: 1, length: -1, width: 2, height: 2, weight: 2 }] }, 'u_jordan');
    expect(bad.status).toBe(422); expect(bad.body.error.errors[0].field).toBe('items.0.length');
    const heavy = quote({ ...MAIN, items: [{ description: 'x', quantity: 4, length: 40, width: 40, height: 40, weight: 1400 }] });
    expect(heavy.recommendation).toBe('FREIGHT_REVIEW'); expect(heavy.options.every(o => !o.quoteId)).toBe(true);
  });
  it('rejects same-stop, other-org locations, past schedule windows and missing declaration', () => {
    expect(call('POST', '/quotes', { ...MAIN, dropoffLocationId: MAIN.pickupLocationId }, 'u_jordan').body.error.code).toBe('SAME_STOP');
    expect(call('POST', '/quotes', { ...MAIN, pickupLocationId: 'dal_metro_parts_yard' }, 'u_jordan').body.error.code).toBe('UNSUPPORTED_LOCATION');
    expect(call('POST', '/quotes', { ...MAIN, service: 'SCHEDULED', pickupWindowStartLocal: '2026-12-21T08:00', pickupWindowEndLocal: '2026-12-21T09:00' }, 'u_jordan').body.error.code).toBe('WINDOW_IN_PAST');
    const q = quote(), van = q.options.find(o => o.vehicleClass === 'VAN');
    const r = call('POST', '/shipments', { quoteId: van.quoteId, request: { ...MAIN, ...CONTACTS, declarationAccepted: false } }, 'u_jordan', { 'Idempotency-Key': 'd' });
    expect(r.body.error.code).toBe('DECLARATION_REQUIRED');
  });
  it('AT-12 payment decline: clear error, no shipment, no hold, booking error logged', () => {
    const before = Object.keys(state().shipments).length;
    const q = quote(), van = q.options.find(o => o.vehicleClass === 'VAN');
    const r = call('POST', '/shipments', { quoteId: van.quoteId, request: { ...MAIN, ...CONTACTS, paymentMethodId: 'pm_demo_decline' } }, 'u_jordan', { 'Idempotency-Key': 'p' });
    expect(r.status).toBe(402); expect(r.body.error.code).toBe('PAYMENT_DECLINED');
    expect(Object.keys(state().shipments).length).toBe(before);
    expect(state().bookingErrors.at(-1).kind).toBe('PAYMENT_DECLINED');
  });
  it('AT-20 Canadian account books in CAD and cannot book cross-market', () => {
    const req = { pickupLocationId: 'tor_maple_warehouse', dropoffLocationId: 'tor_maple_store', service: 'ASAP', category: 'RETAIL_STOCK', enclosedRequired: true, items: [{ description: 'c', quantity: 3, length: 90, width: 60, height: 50, weight: 32 }] };
    const r = book(req, 'u_alexei');
    expect(r.status).toBe(201); expect(r.body.shipment.currency).toBe('CAD');
    expect(state().shipments[r.body.shipment.id].distanceUnit).toBe('km');
    expect(call('POST', '/quotes', { ...req, dropoffLocationId: 'dal_retail_store' }, 'u_alexei').status).toBe(422);
  });
});

describe('matching and offers', () => {
  it('AT-04 wrong-sized, offline, occupied or unverified operators never get the offer', () => {
    const id = book().body.shipment.id;
    const offered = Object.values(state().offers).filter(o => o.shipmentId === id).map(o => o.operatorId);
    expect(offered).toEqual(['op_dana']);
    call('POST', `/offers/${pendingOffer(id).id}/decline`, {}, 'u_op_dana');
    expect(pendingOffer(id).operatorId).toBe('op_tomas'); // grace is offline+pending, pickups/boxes wrong class
  });
  it('AT-06 decline/expiry cascades to next candidate, then NEEDS_OPERATOR with an exception; retry works', () => {
    const id = book().body.shipment.id;
    advance(31); expect(pendingOffer(id).operatorId).toBe('op_tomas');
    advance(31);
    expect(state().shipments[id].state).toBe('NEEDS_OPERATOR');
    expect(Object.values(state().issues).some(i => i.shipmentId === id && i.category === 'NO_SUPPLY' && i.status === 'OPEN')).toBe(true);
    const r = call('POST', `/ops/shipments/${id}/actions`, { action: 'RETRY_MATCHING', reason: 'retry' }, 'u_ops');
    expect(r.status).toBe(200); expect(pendingOffer(id).operatorId).toBe('op_dana');
    expect(Object.values(state().payments).filter(p => p.shipmentId === id)).toHaveLength(1); // no duplicate hold
  });
  it('AT-05 accept is atomic: second accept conflicts, other operators cannot claim', () => {
    const id = book().body.shipment.id, o = pendingOffer(id);
    expect(call('POST', `/offers/${o.id}/accept`, {}, 'u_op_tomas').status).toBe(404);
    expect(call('POST', `/offers/${o.id}/accept`, {}, 'u_op_dana').status).toBe(200);
    const again = call('POST', `/offers/${o.id}/accept`, {}, 'u_op_dana');
    expect(again.status).toBe(409);
    expect(state().operators.op_dana.currentShipmentId).toBe(id);
  });
  it('operator cannot hold two active jobs', () => {
    const a = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(a).id}/accept`, {}, 'u_op_dana');
    const b = book(MAIN, 'u_jordan', 'VAN', 'k2').body.shipment.id;
    expect(pendingOffer(b).operatorId).toBe('op_tomas');
  });
  it('AT-07 scheduled booking opens matching only at dispatch time', () => {
    const r = book({ ...MAIN, service: 'SCHEDULED', pickupWindowStartLocal: '2026-12-21T11:00', pickupWindowEndLocal: '2026-12-21T12:00' });
    const id = r.body.shipment.id;
    expect(state().shipments[id].state).toBe('SCHEDULED');
    advance(60 * 60); // 10:00 local, dispatch opens 10:40
    expect(state().shipments[id].state).toBe('SCHEDULED');
    call('POST', '/ops/demo/clock', { action: 'nextDispatch' }, 'u_ops');
    expect(state().shipments[id].state).toBe('MATCHING');
    expect(state().events[id].some(e => e.type === 'dispatch.opened')).toBe(true);
  });
});

describe('fulfilment, proof and settlement', () => {
  it('AT-08 valid sequence → one invoice, one capture, one payout; repeats create no duplicates', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    deliver(id);
    const s = state();
    expect(s.shipments[id].state).toBe('DELIVERED');
    expect(s.payments[id].status).toBe('CAPTURED');
    expect(s.ledger.filter(e => e.shipmentId === id)).toHaveLength(3);
    expect(s.invoices[id].totalMinor).toBe(9340);
    const again = cmd(id, 'u_op_dana', 'COMPLETE_DELIVERY', PROOF_OK);
    expect(again.status).toBe(409);
    expect(state().ledger.filter(e => e.shipmentId === id)).toHaveLength(3);
    const earn = call('GET', '/operator/earnings', null, 'u_op_dana').body;
    expect(earn.entries.filter(e => e.shipmentId === id).map(e => e.amountMinor)).toEqual([7939]);
    expect(state().operators.op_dana.currentShipmentId).toBe(null);
  });
  it('AT-09 out-of-sequence, stale version, missing proof and wrong item count are rejected', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    expect(cmd(id, 'u_op_dana', 'ARRIVE_DROPOFF').body.error.code).toBe('OUT_OF_SEQUENCE');
    expect(call('POST', `/shipments/${id}/commands`, { action: 'START_PICKUP', expectedVersion: 1, commandId: 'z', parkedConfirmed: true }, 'u_op_dana').body.error.code).toBe('VERSION_CONFLICT');
    expect(call('POST', `/shipments/${id}/commands`, { action: 'START_PICKUP', expectedVersion: ver(id), commandId: 'z2' }, 'u_op_dana').body.error.code).toBe('PARKED_REQUIRED');
    cmd(id, 'u_op_dana', 'START_PICKUP'); cmd(id, 'u_op_dana', 'ARRIVE_PICKUP');
    expect(cmd(id, 'u_op_dana', 'CONFIRM_PICKUP', { checklist: { ...PICKUP_OK.checklist, itemCount: 2 } }).body.error.code).toBe('ITEM_COUNT_MISMATCH');
    cmd(id, 'u_op_dana', 'CONFIRM_PICKUP', PICKUP_OK); cmd(id, 'u_op_dana', 'START_TRANSIT'); cmd(id, 'u_op_dana', 'ARRIVE_DROPOFF');
    expect(cmd(id, 'u_op_dana', 'COMPLETE_DELIVERY', { proof: { type: 'SIGNATURE', recipientName: '', itemsHandedOver: true } }).body.error.code).toBe('PROOF_REQUIRED');
    expect(state().ledger.filter(e => e.shipmentId === id)).toHaveLength(0);
  });
  it('duplicate commandId is idempotent (no double transition)', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    const body = { action: 'START_PICKUP', expectedVersion: ver(id), commandId: 'dup', parkedConfirmed: true };
    const a = call('POST', `/shipments/${id}/commands`, body, 'u_op_dana');
    const b = call('POST', `/shipments/${id}/commands`, body, 'u_op_dana');
    expect(a.status).toBe(200); expect(b.status).toBe(200);
    expect(state().events[id].filter(e => e.to === 'EN_ROUTE_PICKUP')).toHaveLength(1);
  });
  it('AT-10 cancel before pickup releases hold and assignment once', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    expect(call('POST', `/shipments/${id}/cancel`, {}, 'u_jordan').status).toBe(200);
    expect(state().payments[id].status).toBe('RELEASED');
    expect(state().operators.op_dana.currentShipmentId).toBe(null);
    expect(call('POST', `/shipments/${id}/cancel`, {}, 'u_jordan').status).toBe(409);
    expect(state().events[id].filter(e => e.type === 'payment.released')).toHaveLength(1);
  });
  it('AT-11 cancellation after pickup is rejected; issue workflow is available', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    cmd(id, 'u_op_dana', 'START_PICKUP'); cmd(id, 'u_op_dana', 'ARRIVE_PICKUP'); cmd(id, 'u_op_dana', 'CONFIRM_PICKUP', PICKUP_OK);
    const r = call('POST', `/shipments/${id}/cancel`, {}, 'u_jordan');
    expect(r.status).toBe(409); expect(r.body.error.code).toBe('CANCEL_NOT_ALLOWED');
    expect(call('POST', `/shipments/${id}/issues`, { category: 'DAMAGE', detail: 'dent' }, 'u_jordan').status).toBe(201);
  });
  it('AT-24 full refund once: separate adjustment, original invoice/ledger untouched', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana'); deliver(id);
    const inv = JSON.stringify(state().invoices[id]);
    expect(call('POST', `/ops/shipments/${id}/actions`, { action: 'FULL_REFUND', reason: 'goodwill' }, 'u_ops').status).toBe(200);
    const second = call('POST', `/ops/shipments/${id}/actions`, { action: 'FULL_REFUND', reason: 'again' }, 'u_ops');
    expect(second.status).toBe(409);
    const led = state().ledger.filter(e => e.shipmentId === id);
    expect(led.filter(e => e.type === 'CAPTURE')).toHaveLength(3); expect(led.filter(e => e.type === 'REFUND')).toHaveLength(3);
    expect(JSON.stringify(state().invoices[id])).toBe(inv);
    expect(call('GET', '/operator/earnings', null, 'u_op_dana').body.entries.filter(e => e.shipmentId === id).reduce((a, e) => a + e.amountMinor, 0)).toBe(0);
  });
  it('failed after pickup → manual review, no payout; resolve releases hold', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    cmd(id, 'u_op_dana', 'START_PICKUP'); cmd(id, 'u_op_dana', 'ARRIVE_PICKUP'); cmd(id, 'u_op_dana', 'CONFIRM_PICKUP', PICKUP_OK);
    expect(call('POST', `/ops/shipments/${id}/actions`, { action: 'MARK_FAILED', reason: 'damaged' }, 'u_ops').status).toBe(200);
    expect(state().payments[id].status).toBe('MANUAL_REVIEW');
    expect(call('POST', `/ops/shipments/${id}/actions`, { action: 'RESOLVE_FAILED_PAYMENT', resolution: 'RELEASE', reason: 'no charge' }, 'u_ops').status).toBe(200);
    expect(state().payments[id].status).toBe('RELEASED');
    expect(state().ledger.filter(e => e.shipmentId === id)).toHaveLength(0);
  });
});

describe('operations actions', () => {
  it('AT-13 reassign eligible pre-pickup job releases prior driver and logs an event', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    const r = call('POST', `/ops/shipments/${id}/actions`, { action: 'REASSIGN_PRE_PICKUP', operatorId: 'op_tomas', reason: 'closer' }, 'u_ops');
    expect(r.status).toBe(200);
    expect(state().operators.op_dana.currentShipmentId).toBe(null);
    expect(state().shipments[id].state).toBe('MATCHING');
    expect(pendingOffer(id).operatorId).toBe('op_tomas');
    expect(state().events[id].some(e => e.type === 'operator.reassigned')).toBe(true);
  });
  it('AT-14 forced invalid assignment is rejected', () => {
    const id = book().body.shipment.id;
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    const r = call('POST', `/ops/shipments/${id}/actions`, { action: 'REASSIGN_PRE_PICKUP', operatorId: 'op_marcus', reason: 'force' }, 'u_ops');
    expect(r.status).toBe(422); expect(r.body.error.code).toBe('INELIGIBLE_OPERATOR');
    expect(state().shipments[id].assignedOperatorId).toBe('op_dana');
  });
  it('ops operator toggles require a reason and are audited', () => {
    expect(call('POST', '/ops/operators/op_grace', { online: true }, 'u_ops').status).toBe(422);
    expect(call('POST', '/ops/operators/op_grace', { online: true, qualification: 'VERIFIED', reason: 'docs checked' }, 'u_ops').status).toBe(200);
    expect(state().audit[0]).toMatchObject({ target: 'op_grace', reason: 'docs checked' });
  });
  it('AT-22 metrics are computed from records and never mix currencies', () => {
    const m = call('GET', '/ops/metrics?date=all', null, 'u_ops').body;
    expect(m.markets.DFW.currency).toBe('USD'); expect(m.markets.GTA.currency).toBe('CAD');
    const s = state();
    const dfwFee = s.ledger.filter(e => e.market === 'DFW' && e.account === 'platform_fee_revenue').reduce((a, e) => a + (e.direction === 'CREDIT' ? e.amountMinor : -e.amountMinor), 0);
    expect(m.markets.DFW.economics.feeMinor).toBe(dfwFee);
    const today = call('GET', '/ops/metrics?date=2026-12-21&market=GTA', null, 'u_ops').body;
    expect(Object.keys(today.markets)).toEqual(['GTA']);
  });
});

describe('access control and sessions', () => {
  it('AT-15 a shipper cannot read another org\'s shipment (masked 404); roles are enforced', () => {
    const id = book().body.shipment.id;
    expect(call('GET', `/shipments/${id}`, null, 'u_priya').status).toBe(404);
    expect(call('GET', `/shipments/${id}`, null, 'u_ops').status).toBe(200);
    expect(call('GET', '/ops/metrics', null, 'u_jordan').status).toBe(403);
    expect(call('GET', '/shipments', null, null).status).toBe(401);
    expect(call('GET', '/shipments', null, null, { Authorization: 'Bearer forged', 'X-Role': 'ops' }).status).toBe(401);
  });
  it('operator sees contacts masked until acceptance', () => {
    const id = book().body.shipment.id;
    expect(call('GET', `/shipments/${id}`, null, 'u_op_dana').body.pickupContact.name).toMatch(/after acceptance/);
    expect(call('GET', `/shipments/${id}`, null, 'u_op_tomas').status).toBe(404);
    call('POST', `/offers/${pendingOffer(id).id}/accept`, {}, 'u_op_dana');
    expect(call('GET', `/shipments/${id}`, null, 'u_op_dana').body.pickupContact.name).toBe('Dock');
  });
  it('AT-16 two sessions with different roles are independent', () => {
    const a = call('GET', '/me', null, 'u_jordan').body, b = call('GET', '/me', null, 'u_op_dana').body;
    expect(a.user.role).toBe('business'); expect(b.user.role).toBe('operator');
  });
  it('AT-17 state survives a "restart" (re-reading persisted storage)', () => {
    const id = book().body.shipment.id;
    const raw = UC.db.raw();
    UC.db.useMemory(); UC.db.adapter.setItem(UC.db.KEY, raw);
    expect(call('GET', `/shipments/${id}`, null, 'u_jordan').body.events.length).toBeGreaterThan(1);
  });
  it('AT-25 reset requires confirmation, restores fixtures and invalidates sessions', () => {
    book();
    expect(call('POST', '/ops/demo/reset', { confirm: 'nope' }, 'u_ops').status).toBe(422);
    expect(call('POST', '/ops/demo/reset', { confirm: 'RESET' }, 'u_ops').status).toBe(200);
    expect(call('GET', '/me', null, 'u_jordan').status).toBe(401);
    expect(Object.keys(state().shipments)).toHaveLength(9);
  });
});

describe('webhooks / DMS (§10.3)', () => {
  it('AT-19 retry after mock failure keeps the same event id and creates no duplicate domain effect', () => {
    call('POST', '/ops/receiver', { failNext: 1 }, 'u_ops');
    const req = { source: 'DMS', externalOrderId: 'DMS-PO-1', pickupLocationId: 'dal_recycler_south', dropoffLocationId: 'dal_metro_dealer', service: 'ASAP', category: 'AUTO_PARTS', enclosedRequired: true, items: [{ description: 'Bumper', quantity: 1, lengthIn: 74, widthIn: 26, heightIn: 20, weightLb: 32 }] };
    const r = book(req, 'u_partner_metro');
    expect(r.status).toBe(201);
    const id = r.body.shipment.id;
    expect(state().shipments[id].source).toBe('DMS');
    call('GET', '/demo/clock', null, null); // let the scheduler run
    let row = state().outbox.find(o => o.shipmentId === id && o.eventType === 'shipment.created');
    expect(row.deliveryStatus).toBe('RETRYING');
    advance(31);
    row = state().outbox.find(o => o.id === row.id);
    const events = state().events[id].length;
    expect(row.deliveryStatus).toBe('DELIVERED'); expect(row.attempts).toBe(2);
    const replay = call('POST', `/ops/outbox/${row.id}/retry`, {}, 'u_ops');
    expect(replay.body.row.lastResult).toMatch(/duplicate/);
    expect(state().events[id].length).toBe(events);
    expect(state().receiver.applied.filter(a => a.eventId === row.eventId)).toHaveLength(1);
    expect(row.signature).toBe('sha256=' + UC.util.hmacSha256(UC.config.webhook.secret, UC.util.stable(row.payload)));
  });
});

describe('scenarios', () => {
  it('every scripted scenario sets up successfully', () => {
    for (const k of Object.keys(UC.seed.scenarios)) {
      UC.seed.reset({ realNowMs: RN, running: false });
      const r = UC.seed.runScenario(k, { realNowMs: RN });
      expect(r.ok, k + ': ' + r.message).toBe(true);
    }
  });
});
