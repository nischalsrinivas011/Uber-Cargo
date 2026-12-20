# Local API reference (concept — not Uber APIs)

All paths are under `/api/v1`, JSON in/out, `Authorization: Bearer <demo session token>`. Errors:
```json
{"error":{"code":"QUOTE_EXPIRED","message":"Refresh your quote before booking","field":"quoteId","correlationId":"req_demo_…"}}
```
Status codes: 400/422 invalid input, 401 no session, 403 wrong role, 404 not found or masked, 402 simulated payment decline, 409 state/idempotency/version conflict.

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | /demo/session | public | `{userId}` of a seeded account → token |
| GET | /demo/accounts, /demo/clock | public | entry data, simulation clock |
| POST | /demo/public-clock | public | pause/resume only |
| GET | /me | any | session-derived identity |
| GET | /locations | business, ops, partner | tenant-scoped fixtures + favorites |
| POST | /favorites | business | P1 |
| GET/PUT | /drafts/current | business | saved booking draft |
| POST | /eligibility | business, ops, partner | fit per vehicle + availability |
| POST | /quotes | business, ops, partner | versioned options, expiry, request hash |
| POST | /shipments | business, partner | requires `Idempotency-Key`; `{quoteId, request}` |
| GET | /shipments, /shipments/:id, /shipments/:id/events | role-scoped | filters: status, active, market, vehicleClass, orgId, date, q, severity, page, pageSize (≤100) |
| POST | /shipments/:id/cancel | business, ops | pre-pickup only |
| POST | /shipments/:id/issues | business, operator, ops | |
| GET/POST | /operator/availability | operator | online, shiftEndLocal |
| GET | /operator/me, /operator/offers, /operator/offers/:id, /operator/earnings | operator | |
| POST | /offers/:id/accept, /offers/:id/decline | operator | atomic claim |
| POST | /shipments/:id/commands | operator | `START_PICKUP, ARRIVE_PICKUP, CONFIRM_PICKUP, START_TRANSIT, ARRIVE_DROPOFF, COMPLETE_DELIVERY`; requires `expectedVersion`, `commandId`, `parkedConfirmed`, plus checklist/proof |
| GET | /billing/invoices, /billing/invoices/:id, /billing/payments, /billing/methods | business (ops for invoices) | |
| POST | /billing/methods/default | business | |
| GET | /ops/metrics, /ops/operators, /ops/exceptions, /ops/outbox, /ops/audit | ops | |
| POST | /ops/operators/:id | ops | toggles with required audit reason |
| POST | /ops/shipments/:id/actions | ops | `RETRY_MATCHING, REASSIGN_PRE_PICKUP, CANCEL_PRE_PICKUP, MARK_FAILED, RESOLVE_ISSUE, FULL_REFUND, RESOLVE_FAILED_PAYMENT` |
| POST | /ops/outbox/:id/retry, /ops/receiver | ops | local mock replay / failure injection |
| POST | /ops/demo/clock, /ops/demo/settings, /ops/demo/reset, /ops/demo/scenarios/:id | ops | reset requires `{confirm:"RESET"}` |

Webhook payload: `eventId, eventType, occurredAt, sequence, shipmentId, externalOrderId, status, correlationId`, signed `sha256=HMAC(secret, stableJSON(payload))` with a shared synthetic secret.
