# Uber Cargo — working HTML prototype

> **Independent, unofficial interview / portfolio concept.** Not affiliated with or endorsed by Uber.
> Every account, route, price, GPS position, payment and approval is **simulated**. No real booking, dispatch, money, or Uber systems.

Uber Cargo is a concept two-sided marketplace for **local, bulky commercial loads**. Businesses book a pickup truck, cargo van or box truck with an upfront quote; independent operators accept and fulfil the job; operations keeps the marketplace healthy. This repo implements the full lifecycle from the [PRD](docs/PRD.md):

**create shipment → quote → book → match → accept → pick up → track → deliver → prove delivery → settle → reconcile**

## Run it

**Option 1 — double-click.** Open `index.html` in Chrome, Edge or Firefox. That's it: no install, no server, no API keys.

**Option 2 — local server** (optional): `npm start` (serves on http://localhost:5173).

Data is stored in your browser's `localStorage`, so it survives refreshes and restarts. Use **Operations → Demo controls → Reset demo** to restore the fixtures.

## How it's built

A static app (HTML + CSS + plain JavaScript, no build step) with an **in-browser simulated backend**:

| Layer | Files | What it does |
|---|---|---|
| Domain rules | `js/domain/*` | Cargo config, unit conversion, vehicle fit (conservative floor placement, horizontal rotation only), service routing policy, pricing in integer minor units, state machine, deterministic matching |
| Simulated API | `js/server/api.js` | `/api/v1/...` routes with demo sessions, server-side role/tenant scoping, quotes with expiry + input hash, idempotent booking, atomic offer acceptance, commands with optimistic concurrency, proof, mock payments, double-entry ledger, invoices, issues, ops actions, analytics, HMAC-signed webhook outbox with retry/dedup, simulation clock |
| Persistence | `js/server/db.js` | One JSON document in `localStorage`; every command is a single read-modify-write transaction (state change + event + outbox row commit together, or not at all) |
| Seed & scenarios | `js/server/seed.js` | Builds history by driving the real API, so every seeded order has consistent quote/event/invoice/ledger records |
| UI | `js/client/*`, `css/app.css` | Business + Operator (mobile-first), Operations console (desktop-first), schematic SVG route maps |

The UI never edits state directly — it calls the same API the tests call. Each browser tab keeps its **own** demo session (`sessionStorage`), so Business, Operator and Operations can run side by side in separate tabs and see the same shipment update within ~2 seconds.

**Design system note.** The PRD suggests Uber's open-source Base Web (React). Because you asked for a static, double-click HTML prototype, this build uses original lightweight components that follow the PRD's Cargo theme tokens (colors, 4 px spacing, 48 px tap targets, visible focus, text + icon status signals) rather than a React bundle. No Uber logos, typefaces or app screens are used.

## Demo accounts

| Role | Accounts |
|---|---|
| Business | Jordan Ellis — Northline Retail Co. (Dallas, USD) · Priya Natarajan — Metro Parts Demo (Dallas, USD) · Alexei Moreau — Maple Stockroom (Toronto, CAD) · Sam Okafor — Harbour Distributor (Toronto, CAD) |
| Operator | Dallas: Dana Brooks (van, main story), Tomás Reyes (van), Grace Kim (van, offline/pending), Marcus Webb (pickup, on a job), Lena Ortiz (pickup, offline), Ray Holloway (box), Nadia Farouk (box, expired) · Toronto: Luc Tremblay, Mei Lin (vans), Owen MacLeod, Amira Haddad (pickups), Kofi Mensah, Sofia Rossi (box trucks) |
| Operations | Riley Chen — all markets |

Simulation starts Monday 21 Dec 2026, 9:00 AM Dallas / 10:00 AM Toronto. Seeded data includes 5 delivered orders, 1 cancelled, 1 in transit, 1 scheduled and 1 needing an operator.

## 5-minute demo script (PRD §13.2)

1. **Business** → Jordan Ellis → **Book a shipment** → *Use the demo stock-transfer story*.
2. Continue → Cargo (3 cartons, 36 × 24 × 20 in, 70 lb, enclosed) → **Vehicle & quote**: pickup is *not eligible* (open bed), **cargo van recommended at $93.40 USD**, box truck available as an upgrade.
3. Review → tick the declaration → **Confirm booking**. You get a shipment ID and "Finding an operator".
4. Click **New tab ↗** in the top bar → **Operator** → Dana Brooks. The offer shows **$79.39 USD**. Accept within 30 simulated seconds (use **Pause** in the top bar if you need more time).
5. Dana: Start trip → Arrive → pickup checklist → Start trip → Arrive → proof of delivery.
6. Watch the Business tab update live (status, map, ETA). Open **Operations** in a third tab to see the audit trail, ledger reconciliation and updated metrics.
7. Business → shipment → **View invoice** (print/save as PDF). Dana → **Earnings**.

**Platform story (PRD §13.3):** Operations → **Integrations** → run the dealership (DMS) quote and create calls, resend the same idempotency key (same shipment), send a conflicting payload (409), set the mock receiver to fail and watch webhook retries + dedup.

**Scenarios:** Operations → **Demo controls** sets up: normal ASAP, scheduled delivery, van-required cargo, no eligible supply, pickup mismatch, payment decline, pre-pickup cancellation, and a fully scripted happy path.

## Tests

```bash
npm install
npm test                     # 53 Vitest unit + API integration tests (domain rules, AT-01…AT-25)
npx playwright install chromium
npm run test:e2e             # 20 Playwright tests (10 flows × 390 px mobile + 1440 px desktop) against index.html via file://
```
Set `CHROME_PATH=/path/to/chrome` to use an existing Chrome instead of Playwright's download.

Last run: **53/53** Vitest and **20/20** Playwright passing.

## What's included

- **P0:** demo entry + per-tab sessions, 4-step booking wizard with saved draft, vehicle eligibility with reasons, upfront versioned quotes (10-min expiry), ASAP + scheduled booking, deterministic matching with sequential 30 s offers, atomic accept, guided operator workflow with parked confirmations, checklist and proof, schematic tracking, cancellation, issues, invoices, mock hold/capture/release/refund, operator earnings & payouts, ops command center (KPIs, filters, sort, map/list), exception queue, reassignment/retry/fail/refund actions, supply roster with audit, analytics with denominators, DMS API playground, webhook outbox, simulation clock and scenarios, reset.
- **P1:** repeat booking ("Book again"), favorite locations, receipt CSV export.

## Limitations (honest list)

- "Backend" runs in the browser; authorization is enforced inside the simulated API, but anyone with dev tools can edit `localStorage`. A real build needs a server, real auth and a security review.
- Cross-tab atomicity relies on synchronous `localStorage` writes; it's correct for a single person clicking through tabs, not for true concurrent clients.
- Routes are a curated fixture matrix plus a labelled heuristic; the map is schematic. No geocoding, live GPS or real road routing.
- Prices, vehicle envelopes, payload caps, pilot metrics and fees are illustrative assumptions, not Uber data. Tax is not modeled.
- The simulation clock runs in real time while unpaused; if you leave it for hours, use Demo controls → Reset.
- P2/Future scope (batch/multi-stop, approvals, real providers, onboarding) is not built.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/API.md](docs/API.md) and [docs/DEMO.md](docs/DEMO.md).

## License

MIT for the prototype code. All names, businesses and people are fictional; real city names are used for geographic context only.
