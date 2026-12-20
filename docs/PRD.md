# Uber Cargo
## Product Requirements Document & Claude Code implementation specification

**Version:** 1.0 — working prototype  
**Date:** 21 December 2026  
**Product concept by:** Nischal Srinivas  
**Markets:** United States and Canada  
**Status:** Interview/portfolio prototype; independent, unofficial concept; not affiliated with or endorsed by Uber.

---

## 1. Executive summary

Uber Cargo is a proposed two-sided, local commercial transportation marketplace. It connects businesses needing to move physical goods with independent operators of pickup trucks, cargo vans and box trucks.

The product targets loads that are inconvenient for ordinary parcel couriers and may not justify conventional freight arrangements: bulky merchandise, automotive parts, construction supplies, stock transfers and similar local deliveries. A business can request a vehicle, obtain an upfront estimate, schedule or book a pickup, track a shipment, receive proof of delivery, and view its invoice. Operators can discover eligible jobs, accept an offer, execute pickup and drop-off tasks, and view earnings. Operations staff can monitor marketplace health and resolve exceptions.

**The strategic bet:** use a common fulfillment orchestration model with reusable identity, matching, routing, pricing, tracking, event delivery and payment abstractions. Add commercial cargo-specific capabilities only where necessary. The prototype illustrates how that could enable new revenue without rebuilding every underlying system. It does not establish that Uber's actual internal platforms can be reused without engineering validation.

### 1.1 Product positioning

| Service | Proposed boundary | Example |
|---|---|---|
| Existing parcel delivery / Uber Direct | Eligible small parcels | Small replacement part |
| **Uber Cargo** (concept) | Eligible, local, bulky commercial loads in pickup trucks, vans or box trucks | Retail stock transfer, flat-packed furniture, bumper |
| Existing freight / Uber Freight | Larger, complex or planned freight, including FTL/LTL | Multi-pallet regional distribution |

These are conceptual boundaries, not authoritative service eligibility rules. Overlap exists and must be validated before an actual product launch.

### 1.2 Prototype objective

Build one polished, executable demonstration of the entire lifecycle:

**Create shipment → quote → book → match → accept → pick up → track → deliver → prove delivery → settle → reconcile.**

All three interfaces must use the same persisted backend data. The demonstration must work without external API credentials, real drivers, payment processors or live maps.

---

## 2. User problem, outcome and scope

### 2.1 Demand personas

| Persona | Job to be done | Example cargo |
|---|---|---|
| Retailer / SMB owner | Move inventory or bulky customer purchases on short notice | Cartons, shelving, furniture |
| Distributor / warehouse coordinator | Arrange stock transfers or urgent replenishment | Packaged goods, cartons |
| Dealership / repair shop | Obtain time-sensitive parts without sending an employee | Bumper, tires, panels |
| Construction supplier | Deliver compatible supplies to a commercial site | Boxed fittings, tools |
| Farmer | Arrange transport for eligible packaged, non-perishable agricultural products | Packaged supplies |
| Packers and movers | Book appropriate cargo capacity for eligible packaged commercial items | Boxes, packaged belongings |

P0 serves the same basic origin-destination workflow across all six personas. It does not implement six separate products. Dealership ERP integration is a secondary demonstration.

### 2.2 Supply personas

- Independent pickup truck owner/operator.
- Independent cargo van owner/operator.
- Independent box truck owner/operator.

Operators are fictional demo accounts. Each has vehicle capability data, availability, a coverage area, mock qualification status and an earnings ledger. Hiring, real-world verification, driver classification and vehicle suitability are outside prototype scope.

### 2.3 Marketplace operations persona

An operations manager needs to see unassigned and delayed shipments, validate assignment eligibility, manage exceptions, understand supply/demand balance, protect fulfillment quality and review transaction economics.

### 2.4 Principles

1. **Business first:** request a shipment in minutes, not through a phone-call chain.
2. **Confidence before payment:** make supported cargo, vehicle fit, price, timing and restrictions clear.
3. **Operator clarity:** show route, handling requirements and expected payout before acceptance.
4. **Shared truth:** one state machine and event history across business, driver, operations and partner interfaces.
5. **Reusable platform services:** configuration and domain rules belong in services, not individual screens.
6. **Trust by design:** no silent state changes, no fake success, no automatic assignment to ineligible vehicles.
7. **Prototype honesty:** all accounts, routes, pricing, GPS, financial transactions and approvals are simulated and marked accordingly.

---

## 3. Objectives, success metrics and non-goals

### 3.1 Prototype success

- A new shipment can be booked and fully delivered through the three experiences without developer intervention.
- A shipment update made on one interface is visible on the others within 3 seconds on a local network.
- Refresh/restart preserves shipments and events.
- Quote, vehicle selection, matching, cancellation and ledger calculations are actually executed by backend logic.
- Successful, rejected, no-supply, scheduled and cancelled scenarios are reproducible.
- The business and operator applications are legible and usable at 390px width and with desktop keyboard interaction.
- Demo can be reset to a known fixture dataset; no external credentials are necessary.

### 3.2 Pilot hypotheses (NOT actual Uber results)

| Metric | Definition | Illustrative pilot gate |
|---|---|---|
| Booking conversion | Confirmed bookings / valid quote sessions | Establish baseline and improve |
| Match rate | Shipments assigned / eligible confirmed bookings | >= 95% |
| On-time fulfillment | Delivered by committed latest drop-off / eligible completed shipments | >= 95% |
| Business repeat rate | Businesses booking again within 30 days / businesses with a first completed job and a full follow-up window | >= 50% |
| Operator acceptance | Accepted offers / terminal offers (accepted, rejected, expired) | Monitor by vehicle/city |
| Time to match | Accepted timestamp minus matching-start timestamp | Monitor median and p90 |
| Contribution per completed job | Gross fee minus modeled variable costs | Positive after incentives |
| Failure/claim rate | Failed or claimed jobs / eligible jobs | Monitor and investigate |

These are proposed validation targets from the product strategy, not forecasts or measured results. The UI must label metrics calculated from fictional fixture data as **Demo analytics**.

### 3.3 Non-goals for v1

No real booking, GPS, payment collection, financial settlement, insurance issuance, identity verification, screening, dispatch of actual vehicles, live DMS or Uber systems access, interstate/cross-border movement, hazardous/illegal goods, refrigerated or temperature-controlled cargo, livestock, towing, personal passenger transport, heavy machinery, specialized freight, oversized permits or household relocation services requiring special handling. Do not imply production legal compliance. Actual US/Canadian launch requires region-specific legal, safety, insurance, operational and tax validation.

---

## 4. Scope and prioritization

| ID | Capability | Priority |
|---|---|---|
| P-01 | Demo entry, role/account switch, setup, reset | P0 |
| P-02 | Business shipment creation, saved locations, cargo details | P0 |
| P-03 | Vehicle eligibility, upfront quote, service choices | P0 |
| P-04 | ASAP and scheduled booking, order history | P0 |
| P-05 | Matching engine, offers and operator acceptance | P0 |
| P-06 | Pickup, simulated tracking, delivery, proof | P0 |
| P-07 | Invoice, mock charge/hold/refund, operator earnings | P0 |
| P-08 | Operations live board, exception/reassignment tools | P0 |
| P-09 | Policy routing, event log, metrics and ledger | P0 |
| P-10 | API explorer with simulated DMS booking and webhook outbox | P0 (small, interview-relevant implementation) |
| P-11 | Repeat booking, favorites, receipt CSV export | P1 |
| P-12 | Batch bookings, multi-stop, business approvals, advanced pricing and fleet tools | Future |
| P-13 | Real partner integration, mapping/payment providers, production auth, carrier onboarding | Future |

P0 is the acceptance scope. Complete it before P1. Never replace a P0 feature with a static screen.

---

## 5. Experience architecture

### 5.1 Application model

Use one responsive web application, three role-specific experiences, one backend and one domain model. At entry offer **Business**, **Operator**, and **Operations** demo access. A discreet, persistent role switcher exists for demonstration only; changing roles uses a separate seeded account. Real production authorization is not implied.

Business and operator views are **mobile-first**, with responsive desktop adaptations. Operations is desktop-first, with responsive tables and simplified mobile views.

### 5.2 Routes and navigation

| Route | Function |
|---|---|
| / | Concept intro, three role entry points, primary demo/start/reset |
| /business | Home: new shipment CTA, active shipments, recent activity |
| /business/book | Multi-step booking |
| /business/shipments | Active/history, filter, search |
| /business/shipments/:id | Live status, route, ETA, proof, quote, invoice |
| /business/billing | Invoice/charge history, simulated payment methods |
| /business/profile | Organization, saved locations, contact preferences |
| /operator | Online toggle, available offers, current job |
| /operator/offers/:id | Offer details, accept/decline |
| /operator/jobs/:id | Guided pickup/delivery workflow |
| /operator/earnings | Ledger and payout history |
| /operator/profile | Vehicle, mock qualifications and availability |
| /ops | Command center, metrics, order table/map view |
| /ops/shipments/:id | Timeline, assignment, issues, actions, financial details |
| /ops/operators | Supply roster, vehicle eligibility, availability |
| /ops/analytics | Demo funnel, time to match, utilization, economics |
| /ops/integrations | API playground, event/webhook log |
| /ops/demo | Simulation clock, scenarios, reset (confirmation required) |

Mobile business tabs: Home, Shipments, Billing, Account. Operator tabs: Jobs, Earnings, Account. Desktop operations left nav: Overview, Shipments, Operators, Analytics, Integrations, Demo Controls. Handle deep links with route fallback. Never hide critical actions behind hover-only UI.

---

## 6. Design system and UX requirements

### 6.1 Design direction

Use Uber's publicly documented **Base design system principles** and the MIT-licensed **Base Web** React component library. Use actual Base Web components where practical, with a small original Cargo theme. Do not recreate proprietary Uber app screens, copy the Uber logo, use proprietary typefaces without permission, or misrepresent the prototype as an official service. Use plain text “Uber Cargo” as the working concept name, accompanied by “Unofficial concept” in the entry and account/footer areas.

References: <https://base.uber.com/> and <https://github.com/uber/baseweb>. Base Web is an open-source implementation; verify package peer dependencies at project setup and pin compatible versions. If a component is unavailable, build an accessible original component consistent with the theme.

### 6.2 Proposed original theme tokens

| Token | Value / rule |
|---|---|
| Primary text | #171C20 |
| Primary action | #111827, white label |
| Canvas | #F7F8F7 |
| Surface | #FFFFFF |
| Divider | #E0E5E3 |
| Accent | #006B56 (use sparingly for emphasis and success) |
| Muted text | #52605F |
| Error | #B42318 |
| Warning | #8A5A00 |
| Typography | Inter or system sans; 14–16px body, 20–28px mobile headings, 32px desktop page header |
| Grid / spacing | 4px scale; 16px mobile gutters; 24–32px desktop gutters |
| Radius | 8–12px controls/cards; use flat borders rather than excessive shadows |
| Controls | 48px min primary tap targets; keep primary CTA visible above mobile bottom safe area |
| Responsive widths | 360–480 mobile, 601–1023 tablet, >=1024 expanded desktop |
| Motion | Subtle transitions; respect reduced-motion preference |

These are proposed concept tokens, not claimed Uber internal tokens. Use BaseProvider with a theme and Styletron as required by the installed package. Standardize layout, cards, buttons, tags, dialogs, inputs, selects, toasts, tables, skeletons, confirmation sheets and keyboard focus. Use text and icon signals in addition to color.

### 6.3 Visual design rules

- Mobile-first business home: prominent **Book a shipment**, active delivery summary, recent jobs, saved locations.
- Booking: clear step title, single-column fields, persistent bottom CTA, progress indication; no dense wall of fields.
- Quote review: compare vehicle cards by vehicle type, capacity, eligible/not eligible reason, delivery estimate and total price; selected option has an unambiguous indicator.
- Tracking detail: route visualization, status headline, ETA as simulated, timeline, driver card when assigned, support action.
- Operator offer: large payout estimate, pickup/drop-off, route distance, cargo, handling instructions, offer timeout; one primary action, clear decline.
- Operator active job: one current instruction and action at a time. Require confirmation gates before state changes.
- Ops dashboard: high-information command center with sortable/filterable table, KPI summary, exception queue and detail drawer; no decorative filler or fake charts.
- Use licensed or original generic vehicle photography only if useful; avoid copyrighted brand assets. Vehicle type text labels always remain visible.
- Map: local schematic street/route visualization drawn with a responsive canvas or HTML (no external tiles required), with clear pickup/drop-off/driver markers, accessible textual equivalents, simulated route legend. No real-time map claim. Optional real map tile adapter requires keys/permission/attribution and must not be required to run.

### 6.4 Accessibility and states

Target WCAG 2.2 AA-informed patterns: semantic labels, focus order, visible focus, input descriptions and inline errors, accessible status announcements, contrast, no color-only state indicators, no motion-only information. Include empty, loading, validation, error, no-supply, unavailable, success and offline/retry states. No broken links or placeholder buttons masquerading as functionality.

---

## 7. Core user journeys and detailed functional requirements

### 7.1 FR-01 — Demo entry and access (P0)

**Business story:** as a reviewer I want to begin instantly without sign-up, then switch into the other roles to witness the same lifecycle.

Requirements:
- Show 3 role cards with seeded names and short descriptions.
- Persist a demo session and validate role/tenant/ownership on server routes.
- Business can select two demo organizations (US and Canada); operator selects from seeded profiles; ops has authorized visibility across demo markets.
- Provide a reset action only in demo controls; explicit confirmation; reinitialize seed data and invalidate active demo sessions when appropriate.
- For simultaneous role viewing in different tabs, maintain tab-scoped demo session tokens (e.g. sessionStorage; never single global role in localStorage). A server-side session record derives role/permissions; don't trust client-supplied role headers.
- Prominent simulation disclosure; never collect real contact or payment data.

**Acceptance:** open business and operator in two tabs, both remain correctly signed into their own identities; role switching does not mutate other tabs. Unauthorized organization/operator requests return 403 or masked 404.

### 7.2 FR-02 — Create shipment (P0)

**Business story:** as a retailer I want to describe what I need moved and get the right vehicle without guessing capacity.

Four steps:

1. **Route & timing**
   - Pickup and drop-off addresses; selected from local seed locations (searchable), or enter an address explicitly as a demo label and choose a seeded location for route estimation. No arbitrary live geocoding claims.
   - Organization and country inferred from authenticated account; restrict both endpoints to supported local region in same country and currency.
   - Contact name and simulated phone label, pickup/drop-off instructions, site type, access notes (dock, gate, parking).
   - Service: ASAP or scheduled pickup; time window and location timezone. Reject past windows.

2. **Cargo**
   - Cargo description, category, optional business order/PO reference.
   - One or more item lines with count, each item's packed length/width/height and weight, stackable flag, fragile flag.
   - Load/unload arrangements: shipper ready at curb/dock, recipient ready on arrival. One operator is transport-only; request requiring special handling/extra personnel gets unsupported rather than an unsafe promise.
   - Declaration that contents are eligible, packed/secured for normal local transport and declared measurements are accurate. Prohibited category block.
   - Use lb/in in US; kg/cm in Canada. Normalize to canonical units for calculations; display localized units and rounded values.

3. **Vehicle & quote**
   - Show eligible vehicles with price breakdown, mock ETA and capabilities; recommend the least expensive eligible category, not the smallest if price differs.
   - Allow user to select other eligible categories.
   - If nothing fits, explain why and offer “Request help / consider freight”; no live handoff.

4. **Review & confirm**
   - Summarize addresses, time, cargo, vehicle, quote, handling terms and simulated payment.
   - Confirm with idempotency key. Create exactly one shipment/hold. Show matching or scheduled status and order ID.

Validation: positive finite quantities/weights/dimensions, at least one item, required contacts, no unsupported location, route must be within configured city/radius/distance, no same-stop delivery, scheduled window end after start, max limits in policy file. Preserve in-progress draft when navigating steps. Prevent stale quote confirmation if price-affecting fields change.

**Acceptance:** valid retailer transfer can be booked; invalid cargo returns actionable errors; step review displays identical values to backend quote; double-tap confirmation creates one shipment.

### 7.3 FR-03 — Vehicle capability and eligibility (P0)

Use configurable, fictional conservative demo envelopes below, NOT real legal payload capacity or fleet guarantees.

| Class | Usable load envelope (L x W x H) | Demo payload cap | Notes |
|---|---|---:|---|
| Pickup | 72 x 48 x 24 in | 800 lb | Covered/weather-safe eligible packages only |
| Cargo van | 100 x 52 x 55 in | 2,000 lb | Enclosed |
| Box truck | 144 x 80 x 80 in | 5,000 lb | Enclosed |

Eligibility checks (backend, not just UI):
- Sum quantities and packed weights <= configured category payload.
- Each item must fit its permitted orientation (allow horizontal rotation only; upright height unchanged). Do not assume items can be tilted.
- Aggregate usable volume check, plus deterministic conservative rectangular fit test. Use floor-placement algorithm with no stacking for P0, even if item is stackable; reject if not placed. Explain that this is approximate and conservative, not a load-safety guarantee.
- Respect enclosed handling, cargo category, pickup/drop-off access, operator qualification/vehicle status and coverage.
- Limit item count and computation to a sensible demo range (e.g. 25 objects); any unsupported request gets review.
- Distinguish “vehicle class fits cargo” from “an eligible operator is currently available.”

**Acceptance:** 72 x 25 x 22 in boxed part fits a pickup if weather-safe; 85 in long packaged unit cannot fit pickup but can fit eligible van; overweight or prohibited shipment cannot be quoted; oversized totals that exceed floor space are rejected even if volume appears sufficient. Unit tests cover Canada conversions and per-item rotation.

### 7.4 FR-04 — Quote and pricing (P0)

Quote is a versioned, server-issued object with expiry, chosen vehicle class, currency, distance, estimated pickup ETA, delivery ETA, pricing components, eligible/unsupported reason and calculation inputs hash. Simulate route distance using a curated route fixture matrix for supported location pairs; for an unlisted pair, reject or calculate a clearly labeled local heuristic, never show as live road routing.

Illustrative USD configuration (not Uber actual rates):
- Pickup: base $24, $2.10/mi; van: base $35, $2.80/mi; box: base $55, $3.80/mi.
- Included loading/wait: 15 minutes at each stop; extra wait modeled only in future, not silently charged.
- ASAP add-on $8; scheduled add-on $0.
- Gross fee assumption: 15% of delivery subtotal, included in displayed total (not an extra line added to customer price).
- Optional modeled zone surcharge, configured per market. Base prototype: $0.
- Tax: demo-only zero tax row, clearly labeled “tax not modeled.” No legal tax determination.
- Canada uses separate illustrative CAD rates: pickup C$30 + C$1.80/km, van C$45 + C$2.35/km, box C$70 + C$3.15/km, ASAP C$10, scheduled C$0. Fee assumption 15%, tax not modeled, no automatic FX conversion.

Formula: subtotal = base + round(distance × distanceRate) + serviceAddOn + zoneSurcharge; total = subtotal + demoTax; platform fee = round(subtotal × feeRate); operator earnings = subtotal - platform fee. Store all amounts as integer minor units, not floating-point dollars. Calculate rounding once consistently at quote/settlement. Quote expiry 10 simulated minutes; confirmed shipment stores immutable quote snapshot. Show exact itemized price and “simulated quote.”

Example US van, 18 miles, ASAP: $35 + $50.40 + $8 = $93.40; fee $14.01; payout $79.39. No real charge.

**Acceptance:** expiry requires new quote; recalculation for new vehicle/timing makes prior quote invalid; same scenario yields same amounts; UI labels CAD/USD; backend cannot be overridden by client-sent total.

### 7.5 FR-05 — Booking, scheduling and matching (P0)

On confirm:
- ASAP shipment moves to MATCHING, posts a simulated payment hold, invokes matching.
- Scheduled shipment moves to SCHEDULED and stores dispatch-open time (e.g. 20 minutes before earliest pickup). Clock advancement triggers matching. Hold is simulated on confirmation; expiry not modeled.
- Create match candidates: online, verified demo status, exact quoted vehicle class and cargo capabilities (no automatic upgrades or price substitutions), within zone, not on another active shipment, available during estimated job window.
- Rank using transparent deterministic score: pickup ETA (lower first), then distance, then stable operator ID. No protected characteristics or fake AI ranking.
- Offer sequentially to best eligible operator; expiry 30 simulated seconds. Decline/expiry triggers next eligible offer.
- Do not auto-accept unless demo runner is explicitly enabled.
- Accept atomically: verify offer active, operator eligible, no competing active assignment, shipment in matching, and claim within transaction. Invalidate competing offers. If stale or double accepted return conflict.
- No candidate => NEEDS_OPERATOR after attempts, with explicit ops exception and business status. Allow retry when supply becomes available; no duplicate holds.
- Cancellation before pickup: void/ release hold, release assignment and open offers; user sees no fee in demo. Once picked up, business can open issue; ops manages failure and cannot pretend delivery happened.

**Acceptance:** book from business, switch to matching operator, accept, return to business showing assigned vehicle. Wrong-sized/offline/occupied/unverified operator never gets eligible offer. Test decline, expiration, no-supply, retry, duplicate accept and scheduled dispatch.

### 7.6 FR-06 — Operator experience (P0)

Home:
- Online/offline toggle; vehicle card; mock readiness status; available offer with time remaining; active job card; daily demo earnings.
- Show clear reason if qualification incomplete, vehicle disabled or operator occupied.
- Offer detail: pickup/drop-off areas, time windows, item summary, route, vehicle fit, transport-only instructions, estimated payout, accept/decline; contact information masked until assignment.

Active workflow:
1. Assigned → start toward pickup.
2. Arrive at pickup (simulated location, explicit action).
3. Confirm collection: item count, visible condition and pickup checklist, optional predefined sample photo selection; report mismatch/damage/unsupported handling instead of continuing.
4. Start trip: tracking marker progresses using simulation clock.
5. Arrive at drop-off.
6. Complete with recipient name and either synthetic signature acknowledgement or demo proof image/checklist. Require proof before delivery. Failure reasons: absent recipient, refused handoff, damage, incorrect item; open exception.
7. Completed order and earnings record.

Do not require operator to interact while actually driving: all use is simulated and status actions include a parked/at-stop intent.

**Acceptance:** operator cannot advance out of sequence, complete without proof, accept two jobs concurrently or claim earnings on cancelled order. Business and ops see transitions.

### 7.7 FR-07 — Business tracking, proof and billing (P0)

Tracking:
- Status normalized to user-friendly labels, timestamps, simulated ETA and last-update time, pickup/drop-off details, operator name/vehicle after assignment, route marker.
- Event timeline with status, location estimate and proof.
- Cancel permitted only before pickup; display policy and confirm.
- Add shipment issue reason and optional notes; no actual phone/text/email. Communications are mock notifications in UI.

Billing:
- On delivery, backend captures the simulated hold and posts settled ledger exactly once.
- Generate immutable invoice with reference, delivery ID, organization, date, quote line items and total, USD/CAD, clearly marked “Demo — not a tax invoice.”
- Operator earnings: corresponding payout credit; show in earnings. Payout settlement mock, no real banking data.
- On cancellation, release hold once. If ops refunds after delivery, post separate refund adjustment, reverse fee/payout as per simple demo full-refund model; never delete original transaction. Allow only one full refund. Failed/picked-up jobs enter manual review; never automatically capture or release until ops resolution.

**Acceptance:** delivery creates one invoice and one payout record; repeated completion or refresh creates no duplicate. Ledger debits/credits reconcile. Download or print a demo invoice, with proper simulation label.

---

## 8. Shipment lifecycle and rules

One server-owned state machine; events are append-only. No UI edits status directly. All mutations use command endpoints.

| Current | Allowed next | Actor/trigger |
|---|---|---|
| SCHEDULED | MATCHING, CANCELLED | clock / business or ops |
| MATCHING | ASSIGNED, NEEDS_OPERATOR, CANCELLED | accept / matcher / business or ops |
| NEEDS_OPERATOR | MATCHING, CANCELLED | ops retry / business or ops |
| ASSIGNED | EN_ROUTE_PICKUP, MATCHING, CANCELLED | operator / ops pre-pickup reassign / business or ops |
| EN_ROUTE_PICKUP | ARRIVED_PICKUP, MATCHING, CANCELLED | operator / ops pre-pickup reassign / business or ops |
| ARRIVED_PICKUP | PICKED_UP, MATCHING, CANCELLED | operator with checklist / ops pre-pickup reassign / business or ops |
| PICKED_UP | IN_TRANSIT, FAILED | operator / ops exception resolution |
| IN_TRANSIT | ARRIVED_DROPOFF, FAILED | operator / ops |
| ARRIVED_DROPOFF | DELIVERED, FAILED | operator with proof / ops |
| DELIVERED | none | terminal; refund separate ledger operation |
| CANCELLED | none | terminal |
| FAILED | none | terminal; finance issue resolved independently |

Draft and quote are separate entities, not shipment statuses. Exception cases are separate records, can coexist with active state, and have OPEN/RESOLVED status. Reassignment releases original operator atomically and emits event; operations cannot force assign ineligible operator. No ordinary reassignment after possession. Avoid direct transition from PICKED_UP to DELIVERED.

Each event contains id, shipmentId, sequence, event type, old/new state, actor, source, simulated timestamp, correlationId, reason and safe payload. Order by sequence; event insert and state mutation in same transaction.

---

## 9. Operations console

### 9.1 FR-08 — Overview (P0)
- KPI cards: active shipments, matching backlog, online eligible supply by class, completed jobs today, demo GMV, gross platform fee.
- Table: ID, organization, route, vehicle, status, operator, pickup window, elapsed time, exception badge, currency, total.
- Filters: city, date, status, vehicle, organization, issue severity. Search ID/reference.
- Toggle map/list; mock route positions and legend. Mixed-currency aggregates separated, never sum USD/CAD without FX.
- Selecting row opens detail or navigates to shipment route.

### 9.2 FR-09 — Exceptions and operator roster (P0)
- Exception queue: no supply, expired quote (booking error event), missed SLA, mismatch at pickup, recipient unavailable, simulated payment failure.
- Shipment detail: timeline, quote breakdown, original request, assignment, proof, financial status, correlation ID, attempts.
- Actions: retry matching, reassign pre-pickup, create/resolve issue with reason, cancel before pickup, mark failed after pickup with reason, release hold/refund through explicit supported rules. All server validated and logged. No “force delivered.”
- Operators table: city, vehicle, online/active, availability, mock qualification, current job. Ops can toggle demo readiness or availability with audit.
- Overdue status computed from persisted deadlines and simulation time; no false “on-time” metrics from UI.

### 9.3 FR-10 — Analytics (P0)
- Compute on persisted records, not decorative hard-coded cards.
- Funnel: valid quote sessions → bookings → assigned → delivered.
- Completed GMV, gross fee, payout, modeled variable costs and contribution by market. Model optional fixed per-job variable cost in config and explicitly show illustrative nature; no actual Uber economics.
- Offer acceptance, match rate, time to match, SLA, cancel rate, vehicle utilization proxy (active eligible operators / online eligible supply), with clear denominators.
- Date/city filters and empty states; use accessible charts or tables. Small demo dataset is not evidence of demand or statistically meaningful experiments.

### 9.4 FR-11 — Demo controls (P0)
- Show current simulation clock, pause/resume, advance 30 sec/5 min/30 min, advance to next scheduled dispatch, advance route progress.
- Simulation scheduler is deterministic; advance-clock triggers offer expiry, scheduling,ETA progress and notifications by server.
- Predefined scenarios: normal ASAP delivery, scheduled delivery, van-required cargo, no eligible supply, pickup mismatch, simulated payment decline and pre-pickup cancellation.
- “Run scripted happy path” optional; user-driven path must work first.
- Reset confirmed → clears only demo data, not source/config; no real user data.

---

## 10. Platformization and developer experience

### 10.1 Logical architecture

```text
Business mobile web / Operator mobile web / Ops console / Mock DMS
                       |
                   API layer
                       |
             Commercial fulfillment
                       |
  +---------+----------+----------+-----------+
  | quote   | matching | lifecycle| event log |
  | policy  | schedule | proof    | webhooks  |
  +---------+----------+----------+-----------+
             |        |         |
       map adapter  payment   notification adapter
          (mock)     (mock)        (mock)
                       |
                 SQLite storage
```

Use adapters and interface contracts, rather than separate microservices for this prototype. Explicitly differentiate reusable platform services (identity, lifecycle, event delivery, billing primitives) from Cargo configuration (vehicle envelope, commercial load policy, service windows, handling and exception types). Build a modular monolith. Do not claim this mirrors internal Uber services.

### 10.2 Service routing abstraction (P0)

Implement policy router that returns recommendation: CARGO_ELIGIBLE, PARCEL_REVIEW, FREIGHT_REVIEW, UNSUPPORTED. For demonstration, a local bulky compatible load routes to Cargo; small parcel or oversized freight may be shown as a different service suggestion. Exact policies require actual provider validation. Only the Cargo path confirms bookings; never book a real Uber Direct or Freight transaction. If users intentionally choose Cargo for compatible parcel-sized cargo, show suggested alternative; require explicit cargo booking policy acknowledgement and avoid contradictions.

### 10.3 Mock DMS integration (P0 secondary demo)

A small “Partner integration” tab in operations demonstrates:
1. A fictitious dealership system selects a local part purchase; source=DMS, externalOrderId and cargo dimensions populated.
2. Send quote request via actual local API; show request and response JSON.
3. Submit create shipment with quote ID, idempotency key and external reference.
4. Shipment appears in normal business and ops views; no special duplicate workflow.
5. Normal operator fulfills it.
6. Outbox lists events, e.g. shipment.created, shipment.assigned, shipment.picked_up, shipment.delivered. A local mock receiver records delivery; demonstrate retry/dedup on failure.

Use entirely synthetic DMS and partner IDs. The API playground executes local calls, not arbitrary user-supplied network URLs. No credentials to real ERP, dealer or Uber systems.

### 10.4 Public API contracts (local concept; not Uber APIs)

All paths under /api/v1; JSON, typed validation; use Authorization: Bearer <demo session token> with local session records. Error shape:
```json
{"error":{"code":"QUOTE_EXPIRED","message":"Refresh your quote before booking","field":"quoteId","correlationId":"req_demo_123"}}
```

| Method/path | Role | Behavior |
|---|---|---|
| POST /demo/session | demo | Create token for whitelisted seeded account |
| GET /me | authenticated | Session-derived identity and permissions |
| GET /locations | shipper/ops | Local indexed fixtures by tenant/region |
| POST /eligibility | shipper/ops/partner | Normalize cargo, route and fit; return reasons |
| POST /quotes | shipper/ops/partner | Versioned quote options, expiry, input hash |
| POST /shipments | shipper/partner | Confirm quote; idempotency and ownership enforced |
| GET /shipments | role scoped | Paginated/filterable records |
| GET /shipments/:id | role scoped | Authorized detail, relevant fields |
| GET /shipments/:id/events | role scoped | Event timeline |
| POST /shipments/:id/cancel | shipper/ops | Pre-pickup rule |
| POST /shipments/:id/issues | shipper/operator/ops | Report issue |
| GET/POST /operator/availability | operator | View/update online |
| GET /operator/offers | operator | Active offers for identity |
| POST /offers/:id/accept | operator | Atomic claim |
| POST /offers/:id/decline | operator | Pass to next eligible |
| POST /shipments/:id/commands | operator/ops | Validated action with expected version |
| GET /billing/invoices | shipper/ops | Role-scoped immutable invoice records |
| GET /operator/earnings | operator | Earnings ledger |
| GET /ops/metrics | ops | Actual fixture aggregation |
| GET /ops/operators | ops | Filter roster |
| POST /ops/shipments/:id/actions | ops | Allowed exception/cancel/reassign/retry/refund |
| GET /ops/outbox | ops | Webhook status and payload |
| POST /ops/outbox/:id/retry | ops | Local mock replay |
| POST /ops/demo/clock | ops | Advance/pause demo scheduler |
| POST /ops/demo/reset | ops | Confirmed reset |

Idempotency keys scoped to tenant/actor/endpoint; same key and payload returns previous result, key with changed request returns 409. Store command IDs or expected version and transactional writes for mutating state. Return 400/422 for invalid data, 401/403 for access, 409 for conflicting state. Implement pagination defaults and bounds.

Example quote request (US):
```json
{
  "source": "BUSINESS_PORTAL",
  "externalOrderId": "PO-DEMO-1042",
  "pickupLocationId": "dal_warehouse_north",
  "dropoffLocationId": "dal_retail_store",
  "service": "ASAP",
  "items": [{"description":"Flat-packed retail stock","quantity":3,"lengthIn":36,"widthIn":24,"heightIn":20,"weightLb":70,"stackable":false,"category":"PACKAGED_GOODS"}],
  "enclosedRequired": true
}
```
The actual schema also requires contact/handling declaration fields; the playground pre-populates those from synthetic fixtures. Canada sends canonical units or explicit unit values; normalize server side.

For the command endpoint define an explicit action enum: START_PICKUP, ARRIVE_PICKUP, CONFIRM_PICKUP, START_TRANSIT, ARRIVE_DROPOFF, COMPLETE_DELIVERY. Ops actions: RETRY_MATCHING, REASSIGN_PRE_PICKUP, CANCEL_PRE_PICKUP, MARK_FAILED, RESOLVE_ISSUE, FULL_REFUND, RESOLVE_FAILED_PAYMENT. Require current expectedVersion, a unique command ID and applicable checklist/proof/reason fields. Actor and current state determine allowed commands. The failure-payment resolution must either release the synthetic hold or escalate for review; no payout for a failed job in v1.

Webhook mock: eventId, eventType, occurredAt, sequence, shipmentId, externalOrderId, status, request correlation ID. Use a local subscriber and shared synthetic HMAC secret to demonstrate signing/verification, dedup by eventId and retry. Maintain an outbox table committed with shipment events; retries never create new shipment or new domain event. No network egress by default.

---

## 11. Data model

Use SQLite with migrations/seed scripts. Each record carries ID and timestamps. Keep mock contact data separate from sensitive actions. Store normalized dimensions/weights, minor-unit money, currency, UTC instants and IANA timezone. All reads and writes enforce appropriate scope.

| Entity | Key fields / constraints |
|---|---|
| Organization | id, name, type, country, city, currency |
| User | id, role, orgId nullable, operatorId nullable, demoName |
| DemoSession | token hash, userId, expiry |
| Location | id, orgId nullable, market, address label, coordinates (fixture), timezone, site type |
| Operator | id, userId, market, online, mockQualificationStatus, ratingFixture optional |
| Vehicle | id, operatorId, class, enclosure, payloadLimit, envelope, active |
| Draft | id, orgId, inputs, updatedAt |
| CargoItem | description, normalized dimensions, weight, quantity, stackable, category |
| Quote | id, orgId, requestHash, vehicleClass, distance, timestamps, priceSnapshot, policyVersion |
| Shipment | id, orgId, quoteId, state, version, source, externalRef, currency, pickup/drop-off, deadlines, assignedOperatorId nullable |
| ShipmentItem | shipmentId, immutable normalized item snapshot |
| Offer | id, shipmentId, operatorId, status, expiresAt, attemptNumber |
| StatusEvent | id, shipmentId, sequence unique per shipment, actor, state transition, eventType, payload, correlationId |
| TrackingPoint | shipmentId, mock lat/lng, time, segment progress |
| Proof | shipmentId unique, type, recipientName, checklist, fixtureAssetId, timestamp |
| Issue | shipmentId, category, detail, severity, status, raisedBy, resolution |
| Payment | shipmentId, holdAmount, status, demoProviderRef |
| LedgerEntry | shipmentId, account, type, amountMinor, currency, unique operation key |
| Invoice | shipmentId unique, orgId, snapshot, invoice number |
| Notification | recipientId, shipmentId, type, readAt |
| OutboxEvent | eventId unique, subscriber, delivery status, retry count, payload |
| IdempotencyRecord | actor scope, endpoint, key, requestHash, response |
| DemoClock | current UTC instant, running flag, last update |

Create indexes by org, market, status, operator, shipment/time and event sequence. Add unique constraints for one active accepted assignment per operator (or enforce under transaction), one invoice/payment per shipment and idempotency. Store tracked location only for assigned mock job; do not expose location of unassigned drivers to business.

---

## 12. Technical architecture and implementation constraints

### 12.1 Recommended stack (prototype choice, not mandated by Uber)
- Frontend: React + TypeScript + Vite + React Router + Base Web (`baseui`) + compatible Styletron packages. Form validation shared with server via Zod or equivalent. Use query caching and polling/SSE.
- Backend: Node.js/TypeScript + Express or Fastify, SQLite via a supported driver (e.g. better-sqlite3); migration/seed scripts. Check supported Node and package versions and pin lockfile. Prefer portable dependency versions; if native SQLite install fails, report and choose a compatible SQLite driver, not localStorage-only fallback.
- Validation: shared schemas and domain functions in package/module imported by frontend and backend.
- Local simulation: persistent clock, mock map distance/route fixtures, deterministic matching and payments; no API keys. Poll active shipments approximately every 2 s, or use local SSE with reconnect and polling fallback.
- Tests: Vitest or equivalent for domain rules; API integration tests against isolated test DB; Playwright for role flows and responsive rendering.
- Local run: one command after install/setup (e.g. `npm run dev`) and a production build command. Bind local by default; if hosting publicly later, add proper auth, access controls, rate limits and security review first.

### 12.2 Suggested project structure
```text
uber-cargo/
  apps/web/src/
    app/ pages/ components/ theme/ hooks/ features/
  apps/api/src/
    routes/ middleware/ services/ repositories/ adapters/
    db/migrations/ db/seeds/
  packages/domain/
     schemas/ policy/ eligibility/ pricing/ matching/ lifecycle/
  fixtures/
     markets/ locations/ routes/ vehicles/ scenarios/
  tests/
     unit/ integration/ e2e/
  docs/
     PRD.md API.md DEMO.md ARCHITECTURE.md
  .env.example
  README.md
  package.json
```

Adapt layout if necessary, but preserve separation of domain rules, API, persistence and UI. Frontend must not be the source of truth. Separate database files for demo and tests; exclude DB, test artifacts, secrets and generated node_modules from git.

### 12.3 Quality and privacy requirements
- Seed users, contacts and organizations are fictional; no private data, real phone numbers or actual credit card fields.
- Never advertise live dispatch, real insurance, or actual Uber access. No payment SDK needed; only mock adapter.
- Authorization checked server side for every shipment and financial read/write. Redact unneeded fields in operator views. Escape displayed text and validate uploads (P0 uses preloaded proof assets or simple simulated acknowledgement instead of arbitrary file upload).
- Restrict CORS to local origin, use bearer demo sessions scoped to tab; no real OAuth claim. Use bounded request bodies and typed validation.
- Use transactions, atomic assignment, optimistic concurrency, idempotent settlement/outbox.
- Logging: correlation IDs, reason codes, errors, performance metrics; no secrets/contact details in logs.
- Error recovery: API failure surfaced and retryable without duplicating shipments, offers, settlements. Reload persists state.
- Time: server simulation clock is authoritative. Use route timezone for display, UTC for storage; expiry and scheduled dispatch share same clock.
- Accessibility: test 390px and 1440px widths, keyboard and screen-reader-labelled controls, no clipping or horizontal mobile overflow.

---

## 13. Demo dataset and primary story

### 13.1 Markets and seeded accounts
Use fictional businesses and operator identities, real city names only for geographic context. Build at least 12 local fixtures/market and route matrix for relevant pairs.

| Market | Currency / units | Seed business examples | Fleet |
|---|---|---|---|
| Dallas–Fort Worth, US | USD, mi/lb/in | Northline Retail Co., Metro Parts Demo | 2 pickups, 3 vans, 2 box trucks |
| Toronto/GTA, Canada | CAD, km/kg/cm | Maple Stockroom, Harbour Distributor | 2 pickups, 2 vans, 2 box trucks |

Seed the primary Dallas business pickup/drop-off IDs as dal_warehouse_north and dal_retail_store with an 18-mile bidirectional demo route and a 45-minute modeled transit time; one online idle van starts within a 10-minute modeled pickup ETA. Seed a corresponding Toronto stock-transfer pair at 20 km. Choose fixed initial simulation date/time in each market, with the simulation clock in UTC. Include online/offline, eligible/ineligible, active/idle operators, historical deliveries, one scheduled order, one exception, one cancelled record. Seed completed orders with consistent quote/event/invoice/payout records. Do not aggregate USD and CAD totals. Choose mock pickup/drop-off addresses clearly marked as fictional demo sites.

### 13.2 Main interview story — urgent commercial stock transfer

Northline Retail Co. needs packaged shelving and stock moved from a local warehouse to its store before the afternoon replenishment window. Three cartons, each 36 × 24 × 20 in and 70 lb; enclosed van required, 18-mile fixture route, ASAP. The booking flow recommends a cargo van; demo quote $93.40; expected operator payout $79.39.

1. Open **Business** on mobile viewport, click Book a shipment; select warehouse/store, enter cargo and choose ASAP.
2. Show fit determination, transparent quote, option to select larger vehicle.
3. Confirm, receive shipment ID and matching status.
4. Switch to **Operator** view; eligible driver receives the offer at the shown payout.
5. Driver accepts, marks arrival and collection, proceeds to transit and simulated route progress.
6. Switch to Business, observe status/ETA updates; switch to **Operations** and inspect same order and audit trail.
7. Operator completes drop-off with demo proof. Business views invoice and proof; operations sees completed booking, fee/payout and updated metrics.
8. Optional: demonstrate how a mismatched package or unavailable operator leads to a recoverable exception, not a silent failure.

No scenario implies a live location, actual pricing or actual money.

### 13.3 Secondary platform showcase — embedded dealership delivery

Use Ops Integrations to request a van-eligible bumper from a simulated recycler with a dealer purchase-order reference. Show actual local quote/create response, record source=DMS, and webhook replay. The same lifecycle, matching, pricing and settlement services power both journeys; no separately coded “automotive flow.” This is the key architectural story for the hiring manager.

---

## 14. Acceptance test matrix

| Test | Given / when | Then |
|---|---|---|
| AT-01 | Business starts valid quote and books | Single matching shipment, correct amount, hold and event |
| AT-02 | Business changes weight/dimensions after quote | Re-quote required, no stale confirmation |
| AT-03 | Request exceeds payload/envelope or category prohibited | Ineligible reason; no booking |
| AT-04 | Van-required cargo, smaller or offline vehicle | Not offered to ineligible vehicle |
| AT-05 | Two concurrent accept requests | Exactly one successful atomic claim |
| AT-06 | Operator declines/expires | Next candidate offered or NEEDS_OPERATOR |
| AT-07 | Scheduled booking then clock advance | Matching begins only at configured dispatch-open time |
| AT-08 | Pickup then transit then proof | Valid state sequence, tracking, invoice and payout each once |
| AT-09 | Completion missing proof/out of sequence | Rejected, no settlement |
| AT-10 | Cancel before pickup | Release hold and offer, status cancelled |
| AT-11 | Attempt cancellation after pickup | Rejected; issue workflow available |
| AT-12 | Payment decline fixture | Confirm fails clearly; no active shipment/hold |
| AT-13 | Ops reassigns eligible pre-pickup job | Release prior driver, event logged, safe matching |
| AT-14 | Ops tries forced invalid assignment | Rejected |
| AT-15 | Shipper requests another org's shipment | Denied/masked |
| AT-16 | Two tabs have different roles | Sessions independent; shared underlying order |
| AT-17 | App/service restart | State, quote, events and proof survive |
| AT-18 | Partner posts same external idempotent request twice | Same shipment response; conflicting payload 409 |
| AT-19 | Webhook retry after mock delivery failure | Same event ID, no duplicate domain effect |
| AT-20 | Canadian account books eligible load | Correct conversions, CAD shown, no cross-market booking |
| AT-21 | Quote expires via clock | Expired quote cannot confirm |
| AT-22 | Dashboard metrics filtered | Values derived from fixtures and current transactions; currencies separate |
| AT-23 | Mobile and desktop smoke tests | All CTAs usable, labels, no overflows |
| AT-24 | Full refund on delivered job twice | One adjustment; immutable original invoice and ledger |
| AT-25 | Demo reset | Known fixtures restored only after confirmation |

At minimum automated coverage: vehicle fit/units, pricing/rounding, state transitions, matching eligibility/concurrency, idempotency, tenant access, finance and end-to-end booking/accept/deliver, DMS call and cancellation. Document any unimplemented P1 features honestly.

---

## 15. Build sequence for Claude Code

### Milestone A — Foundation
- Inspect current repo; if empty initialize project; if populated, preserve existing work.
- Install compatible dependencies; create design theme and responsive app shells, routes, role picker; setup SQLite and seed data.
- Deliver: three runnable shells + persisted demo sessions + fixture summary. Run build/typecheck.

### Milestone B — Core business booking
- Implement shared schemas, cargo validation, eligibility router, route fixtures, pricing, quotes, booking and schedule records.
- Build mobile booking wizard, quote review, shipment list/detail.
- Add tests for vehicle fit, pricing and booking idempotency.

### Milestone C — Fulfillment and supply
- Implement match candidate selection, queue, simulated clock, offers and atomic acceptance.
- Operator mobile screens and stepwise state flow; business timeline and mock map.
- Add role tests and successful/failed matching cases.

### Milestone D — Settlement and operations
- Implement proof, invoice, ledger, cancel/refund and exception actions.
- Operations command center, supply roster, analytics, simulator and reset.
- Test state sequence, ledger consistency, cross-role updates.

### Milestone E — Partner workflow and polish
- Implement DMS playground and local outbox/retry.
- Add reproducible demo walkthrough and screenshots if appropriate.
- Test mobile (390px) and desktop (1440px), review UI, keyboard access, no broken actions; include one Canada smoke test.
- Deliver README, API reference, demo script, mock boundaries, architecture summary and checks run.

**Definition of done:** P0 implemented, all key commands wired to backend, seed/reset functional, primary story verified end to end, tests/build pass or any failure documented with reproduction, no claims of real integration or real data. Do not mark placeholders or static screens as completed.

---

## 16. Paste-ready Claude Code kickoff prompt

> Read this PRD completely before writing code. You are implementing Uber Cargo, an independent interview prototype of a two-sided local commercial transportation marketplace. Build mobile-first business and operator experiences, a desktop operations console, and the shared functional backend. Use the open-source Base Web component library and the original Cargo theme; do not recreate existing Uber screens or use proprietary Uber assets. Use fictional data and deterministic local adapters for maps, matching, clock, payments, notifications and partner webhooks. Implement every P0 feature in milestone order. First inspect the repository and create a short implementation plan mapped to requirement IDs and acceptance tests. Choose the smallest coherent architecture that meets the requirements. Prefer working end-to-end flows over extra visual pages. Do not change core product scope, add real external services or claim a production-ready integration without asking. For each milestone, run typecheck, relevant tests and build; verify actual UI behavior. Persist all shipment state through the API/database, enforce role ownership, and implement atomic acceptance and idempotent settlement. Use clearly marked simulation UI. Complete the primary stock-transfer journey across business, operator and ops before polishing the secondary DMS integration. Provide a README with one-command local startup, seeded accounts, reset instructions, demo script, test results and limitations. If a requirement is ambiguous, state the assumption and ask only if the choice materially changes the architecture or workflow. Do not silently invent completion, data, credentials or test results.

Recommended first message after placing the file at `docs/PRD.md`: “Implement milestone A only, run the checks, and show the runnable app before proceeding to B.” Review each milestone before the next.

---

## 17. Research and reference boundaries

- Uber Base design system: <https://base.uber.com/> — public design principles.
- Uber Base Web React components: <https://github.com/uber/baseweb> — open-source component implementation; check maintenance status and compatible dependency versions before installation.
- Base Web MIT license: <https://github.com/uber/baseweb/blob/main/LICENSE> — preserve required license notices.
- Uber Direct developer getting started: <https://developer.uber.com/docs/deliveries/get-started> — publicly documented estimate-then-create pattern, useful as a conceptual reference; no real Uber API access is assumed.
- Uber Direct webhooks: <https://developer.uber.com/docs/deliveries/guides/webhooks> — conceptual inspiration for decoupled delivery status updates.
- Uber engineering, Fulfillment Platform re-architecture: <https://www.uber.com/us/en/blog/fulfillment-platform-rearchitecture/> — public background for modular fulfillment and lifecycle orchestration, not evidence that this proposed product can directly use internal APIs.
- Companion strategy presentation: Uber Cargo — North American Market Expansion, previously created 12-slide proposal.

All pricing, vehicle limits, pilot thresholds, seeded users, UI tokens, routes and integration contracts in this PRD are prototype assumptions unless otherwise indicated. Validate with actual business buyers, operators, compliance specialists and Uber engineering before treating them as product decisions for a real launch.
