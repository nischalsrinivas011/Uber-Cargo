# Architecture

```text
Business UI / Operator UI / Ops console / Mock DMS playground   (js/client)
                         │  UC.server.handle({method, path:/api/v1/..., headers, body})
                   Simulated API layer  (js/server/api.js)
                         │
        Commercial fulfillment (modular monolith, in-process)
  ┌──────────┬──────────┬───────────┬────────────┬──────────────┐
  │ quote    │ matching │ lifecycle │ event log  │ webhooks     │
  │ policy   │ schedule │ proof     │ (append)   │ (outbox)     │
  └──────────┴──────────┴───────────┴────────────┴──────────────┘
        map adapter (fixtures)  · payment adapter (mock) · notifications (in-app mock)
                         │
              localStorage JSON document (js/server/db.js)
```

**Reusable platform primitives** (would generalize beyond Cargo): demo identity/sessions and role scoping, the state-machine/command pattern with optimistic concurrency, append-only events + transactional outbox, idempotency records, ledger + invoice primitives, the simulation scheduler.

**Cargo-specific configuration** (`js/domain/config.js`): vehicle envelopes and payload caps, cargo categories and prohibited list, service routing thresholds, markets/currencies/units, pricing rates, dispatch and SLA windows, issue types.

Key rules:
- One server-owned state machine (`js/domain/lifecycle.js`); the UI only sends commands.
- Every mutation is one transaction: state change, event (sequence per shipment), outbox row and ledger entries commit together or not at all.
- Money is integer minor units; USD and CAD are never summed.
- Matching is deterministic: eligibility filters, then rank by pickup ETA → distance → operator id.
- The scheduler processes due work in time order (dispatch opening, offer expiry, webhook retries, SLA breaches) whenever any request arrives, so advancing the clock is deterministic.

This does not claim to mirror Uber's internal services.
