/*
 * Uber Cargo (unofficial concept) — Cargo configuration.
 * Every number here is a fictional prototype assumption, NOT real Uber rates,
 * vehicle limits or legal payload capacity. See PRD §7.3 / §7.4.
 * Loaded as a classic script in the browser (attaches to globalThis.UC)
 * and via require() in Node tests.
 */
(function (root) {
  'use strict';
  var UC = (root.UC = root.UC || {});

  var IN = 2.54; // cm per inch
  var LB = 0.45359237; // kg per lb

  var config = {
    policyVersion: 'cargo-policy-2026.12-demo',
    simStartUtc: '2026-12-21T15:00:00.000Z', // 9:00 AM Dallas, 10:00 AM Toronto

    // ---- Vehicle classes (fictional conservative demo envelopes) ----
    vehicleClasses: {
      PICKUP: {
        id: 'PICKUP', label: 'Pickup truck', short: 'Pickup',
        envelopeCm: { l: 72 * IN, w: 48 * IN, h: 24 * IN },
        payloadKg: 800 * LB, enclosed: false,
        notes: 'Open bed. Covered / weather-safe packages only.'
      },
      VAN: {
        id: 'VAN', label: 'Cargo van', short: 'Van',
        envelopeCm: { l: 100 * IN, w: 52 * IN, h: 55 * IN },
        payloadKg: 2000 * LB, enclosed: true,
        notes: 'Enclosed cargo area.'
      },
      BOX: {
        id: 'BOX', label: 'Box truck', short: 'Box truck',
        envelopeCm: { l: 144 * IN, w: 80 * IN, h: 80 * IN },
        payloadKg: 5000 * LB, enclosed: true,
        notes: 'Enclosed box. Largest local class.'
      }
    },
    vehicleOrder: ['PICKUP', 'VAN', 'BOX'],

    // ---- Markets ----
    markets: {
      DFW: {
        id: 'DFW', name: 'Dallas–Fort Worth', country: 'US', currency: 'USD',
        units: { length: 'in', weight: 'lb', distance: 'mi' },
        timezone: 'America/Chicago', locale: 'en-US',
        distancePerGridUnit: 0.3, // heuristic scale (mi per fixture grid unit)
        avgSpeed: 25, // mi/h, heuristic
        maxRouteDistance: 60, // mi
        zoneSurchargeMinor: 0,
        pricing: {
          PICKUP: { baseMinor: 2400, perUnitMinor: 210 },
          VAN: { baseMinor: 3500, perUnitMinor: 280 },
          BOX: { baseMinor: 5500, perUnitMinor: 380 },
          asapAddOnMinor: 800, scheduledAddOnMinor: 0
        }
      },
      GTA: {
        id: 'GTA', name: 'Toronto / GTA', country: 'CA', currency: 'CAD',
        units: { length: 'cm', weight: 'kg', distance: 'km' },
        timezone: 'America/Toronto', locale: 'en-CA',
        distancePerGridUnit: 0.35,
        avgSpeed: 40, // km/h
        maxRouteDistance: 100, // km
        zoneSurchargeMinor: 0,
        pricing: {
          PICKUP: { baseMinor: 3000, perUnitMinor: 180 },
          VAN: { baseMinor: 4500, perUnitMinor: 235 },
          BOX: { baseMinor: 7000, perUnitMinor: 315 },
          asapAddOnMinor: 1000, scheduledAddOnMinor: 0
        }
      }
    },

    pricingCommon: {
      platformFeeRate: 0.15, // included in displayed total, not added on top
      includedWaitMinutesPerStop: 15,
      modeledVariableCostPerJobMinor: 600 // illustrative only (support, insurance reserve, etc.)
    },

    policy: {
      quoteTtlSeconds: 10 * 60,
      offerTtlSeconds: 30,
      maxOfferAttempts: 5,
      dispatchOpenMinutesBefore: 20,
      maxItemUnits: 25,
      maxItemLines: 10,
      maxItemSideCm: 400,
      maxItemWeightKg: 1500,
      minWindowMinutes: 30,
      maxScheduleDaysAhead: 14,
      loadMinutesPerStop: 15,
      slaBufferMinutes: 30,
      parcel: { maxWeightKg: 9, maxSideCm: 46, maxUnits: 3 }, // ~20 lb / 18 in
      sessionTtlHours: 24 * 7
    },

    // ---- Cargo categories ----
    categories: [
      { id: 'PACKAGED_GOODS', label: 'Packaged goods / cartons' },
      { id: 'RETAIL_STOCK', label: 'Retail stock transfer' },
      { id: 'FURNITURE_FLATPACK', label: 'Flat-packed furniture / shelving' },
      { id: 'AUTO_PARTS', label: 'Automotive parts (boxed or wrapped)' },
      { id: 'CONSTRUCTION_SUPPLIES', label: 'Boxed construction supplies / tools' },
      { id: 'AGRI_PACKAGED', label: 'Packaged non-perishable agricultural supplies' },
      { id: 'MOVING_BOXES', label: 'Packed boxes (commercial move)' },
      { id: 'HAZARDOUS', label: 'Hazardous materials', prohibited: true },
      { id: 'REFRIGERATED', label: 'Refrigerated / temperature-controlled', prohibited: true },
      { id: 'LIVESTOCK', label: 'Livestock / live animals', prohibited: true },
      { id: 'HEAVY_MACHINERY', label: 'Heavy machinery / specialized freight', prohibited: true },
      { id: 'VEHICLE_TOW', label: 'Vehicle towing', prohibited: true }
    ],

    siteTypes: [
      { id: 'WAREHOUSE', label: 'Warehouse (dock)' },
      { id: 'RETAIL', label: 'Retail store' },
      { id: 'DEALERSHIP', label: 'Dealership / repair shop' },
      { id: 'JOBSITE', label: 'Construction site' },
      { id: 'FARM', label: 'Farm / co-op depot' },
      { id: 'OFFICE', label: 'Office / commercial' }
    ],

    // ---- Locations (fictional demo sites; real city names for context only) ----
    locations: [
      // Dallas–Fort Worth
      { id: 'dal_warehouse_north', market: 'DFW', orgId: 'org_northline', label: 'Northline Warehouse North (demo)', address: '1200 Demo Industrial Blvd, North Dallas, TX', siteType: 'WAREHOUSE', access: 'Dock 3, gate code at guard booth', x: 50, y: 12 },
      { id: 'dal_retail_store', market: 'DFW', orgId: 'org_northline', label: 'Northline Store #4 (demo)', address: '88 Sample Market St, Dallas, TX', siteType: 'RETAIL', access: 'Rear loading zone, 15-min parking', x: 50, y: 72 },
      { id: 'dal_northline_plano', market: 'DFW', orgId: 'org_northline', label: 'Northline Outlet Plano (demo)', address: '410 Placeholder Pkwy, Plano, TX', siteType: 'RETAIL', access: 'Side door, ring bell', x: 62, y: 2 },
      { id: 'dal_metro_parts_yard', market: 'DFW', orgId: 'org_metro', label: 'Metro Parts Demo — Garland yard', address: '77 Fictional Rd, Garland, TX', siteType: 'WAREHOUSE', access: 'Yard gate, ask for parts desk', x: 78, y: 30 },
      { id: 'dal_metro_dealer', market: 'DFW', orgId: 'org_metro', label: 'Metro Motors Service Bay (demo)', address: '9 Example Ave, Irving, TX', siteType: 'DEALERSHIP', access: 'Service lane B', x: 22, y: 40 },
      { id: 'dal_recycler_south', market: 'DFW', orgId: null, label: 'Southside Auto Recycler (fictional)', address: '500 Mockingbird Salvage Ln, Lancaster, TX', siteType: 'WAREHOUSE', access: 'Counter pickup, forklift on site', x: 55, y: 96 },
      { id: 'dal_uptown_jobsite', market: 'DFW', orgId: null, label: 'Demo Tower jobsite, Uptown (fictional)', address: '2100 Sample Tower Way, Dallas, TX', siteType: 'JOBSITE', access: 'Gate 2, hard hats required', x: 46, y: 50 },
      { id: 'dal_supply_house', market: 'DFW', orgId: null, label: 'Lone Star Supply House (fictional)', address: '31 Demo Supply Dr, Mesquite, TX', siteType: 'WAREHOUSE', access: 'Will-call door', x: 86, y: 58 },
      { id: 'dal_coop_depot', market: 'DFW', orgId: null, label: 'Prairie Co-op Depot (fictional)', address: '8 Co-op Lane, Rockwall, TX', siteType: 'FARM', access: 'Depot office', x: 98, y: 40 },
      { id: 'dal_movers_depot', market: 'DFW', orgId: null, label: 'Bluebonnet Movers Depot (fictional)', address: '640 Imaginary Blvd, Richardson, TX', siteType: 'OFFICE', access: 'Bay 1', x: 58, y: 20 },
      { id: 'dal_fortworth_xdock', market: 'DFW', orgId: null, label: 'Fort Worth Crossdock (fictional)', address: '1 Example Freight Rd, Fort Worth, TX', siteType: 'WAREHOUSE', access: 'Dock 12', x: 0, y: 55 },
      { id: 'dal_arlington_popup', market: 'DFW', orgId: null, label: 'Arlington Pop-up Store (fictional)', address: '25 Demo Plaza, Arlington, TX', siteType: 'RETAIL', access: 'Front curb', x: 14, y: 70 },
      // Toronto / GTA
      { id: 'tor_maple_warehouse', market: 'GTA', orgId: 'org_maple', label: 'Maple Stockroom Warehouse (demo)', address: '45 Demo Industrial Rd, North York, ON', siteType: 'WAREHOUSE', access: 'Dock 1', x: 40, y: 15 },
      { id: 'tor_maple_store', market: 'GTA', orgId: 'org_maple', label: 'Maple Stockroom Queen St (demo)', address: '300 Sample Queen St W, Toronto, ON', siteType: 'RETAIL', access: 'Laneway rear door', x: 44, y: 68 },
      { id: 'tor_maple_scarborough', market: 'GTA', orgId: 'org_maple', label: 'Maple Stockroom Scarborough (demo)', address: '12 Placeholder Ave, Scarborough, ON', siteType: 'RETAIL', access: 'Front entrance', x: 82, y: 40 },
      { id: 'tor_harbour_dc', market: 'GTA', orgId: 'org_harbour', label: 'Harbour Distributor DC (demo)', address: '900 Fictional Port Rd, Etobicoke, ON', siteType: 'WAREHOUSE', access: 'Dock 5, check in at office', x: 10, y: 55 },
      { id: 'tor_harbour_client', market: 'GTA', orgId: 'org_harbour', label: 'Harbour client — Lakeshore Grocer (fictional)', address: '18 Example Lakeshore Blvd, Toronto, ON', siteType: 'RETAIL', access: 'Receiving door', x: 36, y: 82 },
      { id: 'tor_mississauga_hub', market: 'GTA', orgId: null, label: 'Mississauga Hub (fictional)', address: '5 Demo Hub Cres, Mississauga, ON', siteType: 'WAREHOUSE', access: 'Dock 2', x: 0, y: 75 },
      { id: 'tor_vaughan_supply', market: 'GTA', orgId: null, label: 'Vaughan Builders Supply (fictional)', address: '77 Sample Rd, Vaughan, ON', siteType: 'WAREHOUSE', access: 'Yard', x: 22, y: 0 },
      { id: 'tor_markham_office', market: 'GTA', orgId: null, label: 'Markham Office Park (fictional)', address: '200 Mock Tech Dr, Markham, ON', siteType: 'OFFICE', access: 'Loading bay C', x: 70, y: 8 },
      { id: 'tor_downtown_jobsite', market: 'GTA', orgId: null, label: 'King St Jobsite (fictional)', address: '1 Example King St, Toronto, ON', siteType: 'JOBSITE', access: 'Hoarding gate', x: 50, y: 74 },
      { id: 'tor_brampton_dealer', market: 'GTA', orgId: null, label: 'Brampton Auto Service (fictional)', address: '64 Demo Motors Way, Brampton, ON', siteType: 'DEALERSHIP', access: 'Service door', x: 4, y: 20 },
      { id: 'tor_pickering_farm', market: 'GTA', orgId: null, label: 'Pickering Farm Co-op (fictional)', address: '9 Rural Route Demo, Pickering, ON', siteType: 'FARM', access: 'Barn office', x: 100, y: 22 },
      { id: 'tor_eastyork_movers', market: 'GTA', orgId: null, label: 'East York Movers Depot (fictional)', address: '33 Sample Ave, East York, ON', siteType: 'OFFICE', access: 'Bay door', x: 60, y: 50 }
    ],

    // Curated route fixtures (bidirectional). Unlisted pairs use a labelled heuristic.
    routes: [
      { a: 'dal_warehouse_north', b: 'dal_retail_store', distance: 18, minutes: 45 },
      { a: 'dal_warehouse_north', b: 'dal_northline_plano', distance: 6.5, minutes: 18 },
      { a: 'dal_retail_store', b: 'dal_northline_plano', distance: 22, minutes: 40 },
      { a: 'dal_recycler_south', b: 'dal_metro_dealer', distance: 24, minutes: 38 },
      { a: 'dal_metro_parts_yard', b: 'dal_metro_dealer', distance: 19, minutes: 32 },
      { a: 'dal_supply_house', b: 'dal_uptown_jobsite', distance: 14, minutes: 28 },
      { a: 'dal_fortworth_xdock', b: 'dal_warehouse_north', distance: 34, minutes: 50 },
      { a: 'tor_maple_warehouse', b: 'tor_maple_store', distance: 20, minutes: 40 },
      { a: 'tor_maple_warehouse', b: 'tor_maple_scarborough', distance: 17, minutes: 30 },
      { a: 'tor_harbour_dc', b: 'tor_harbour_client', distance: 16, minutes: 32 },
      { a: 'tor_vaughan_supply', b: 'tor_downtown_jobsite', distance: 31, minutes: 50 }
    ],

    // ---- Organizations, users, operators ----
    organizations: [
      { id: 'org_northline', name: 'Northline Retail Co.', type: 'Retailer', country: 'US', market: 'DFW', currency: 'USD', persona: 'Retail / SMB owner' },
      { id: 'org_metro', name: 'Metro Parts Demo', type: 'Dealership / parts', country: 'US', market: 'DFW', currency: 'USD', persona: 'Dealership / repair shop', webhook: true },
      { id: 'org_maple', name: 'Maple Stockroom', type: 'Retailer', country: 'CA', market: 'GTA', currency: 'CAD', persona: 'Retail / SMB owner' },
      { id: 'org_harbour', name: 'Harbour Distributor', type: 'Distributor', country: 'CA', market: 'GTA', currency: 'CAD', persona: 'Distributor / warehouse coordinator' }
    ],

    users: [
      { id: 'u_jordan', role: 'business', orgId: 'org_northline', demoName: 'Jordan Ellis', title: 'Store operations lead' },
      { id: 'u_priya', role: 'business', orgId: 'org_metro', demoName: 'Priya Natarajan', title: 'Parts manager' },
      { id: 'u_alexei', role: 'business', orgId: 'org_maple', demoName: 'Alexei Moreau', title: 'Inventory coordinator' },
      { id: 'u_sam', role: 'business', orgId: 'org_harbour', demoName: 'Sam Okafor', title: 'Warehouse coordinator' },
      { id: 'u_ops', role: 'ops', orgId: null, demoName: 'Riley Chen', title: 'Marketplace operations manager (demo)' },
      { id: 'u_partner_metro', role: 'partner', orgId: 'org_metro', demoName: 'Metro DMS integration (synthetic)', title: 'Partner API client' }
    ],

    // Fleet. pos = fixture grid position; shiftEndLocal = HH:MM in market timezone.
    operators: [
      // DFW: 2 pickups, 3 vans, 2 box trucks
      { id: 'op_marcus', name: 'Marcus Webb', market: 'DFW', vehicle: { class: 'PICKUP', make: 'Full-size pickup (generic)', plate: 'DEMO-P01', enclosure: 'Tonneau cover' }, online: true, qualification: 'VERIFIED', x: 60, y: 60, shiftEndLocal: '18:00' },
      { id: 'op_lena', name: 'Lena Ortiz', market: 'DFW', vehicle: { class: 'PICKUP', make: 'Mid-size pickup (generic)', plate: 'DEMO-P02', enclosure: 'Open bed' }, online: false, qualification: 'VERIFIED', x: 20, y: 60, shiftEndLocal: '17:00' },
      { id: 'op_dana', name: 'Dana Brooks', market: 'DFW', vehicle: { class: 'VAN', make: 'High-roof cargo van (generic)', plate: 'DEMO-V01', enclosure: 'Enclosed' }, online: true, qualification: 'VERIFIED', x: 48, y: 18, shiftEndLocal: '19:00', primary: true },
      { id: 'op_tomas', name: 'Tomás Reyes', market: 'DFW', vehicle: { class: 'VAN', make: 'Cargo van (generic)', plate: 'DEMO-V02', enclosure: 'Enclosed' }, online: true, qualification: 'VERIFIED', x: 30, y: 45, shiftEndLocal: '18:30' },
      { id: 'op_grace', name: 'Grace Kim', market: 'DFW', vehicle: { class: 'VAN', make: 'Cargo van (generic)', plate: 'DEMO-V03', enclosure: 'Enclosed' }, online: false, qualification: 'PENDING', x: 70, y: 70, shiftEndLocal: '17:00' },
      { id: 'op_ray', name: 'Ray Holloway', market: 'DFW', vehicle: { class: 'BOX', make: '16 ft box truck (generic)', plate: 'DEMO-B01', enclosure: 'Enclosed' }, online: true, qualification: 'VERIFIED', x: 80, y: 35, shiftEndLocal: '18:00' },
      { id: 'op_nadia', name: 'Nadia Farouk', market: 'DFW', vehicle: { class: 'BOX', make: '16 ft box truck (generic)', plate: 'DEMO-B02', enclosure: 'Enclosed' }, online: true, qualification: 'EXPIRED', x: 10, y: 30, shiftEndLocal: '18:00' },
      // GTA: 2 pickups, 2 vans, 2 box trucks
      { id: 'op_owen', name: 'Owen MacLeod', market: 'GTA', vehicle: { class: 'PICKUP', make: 'Full-size pickup (generic)', plate: 'DEMO-CP1', enclosure: 'Tonneau cover' }, online: true, qualification: 'VERIFIED', x: 30, y: 30, shiftEndLocal: '18:00' },
      { id: 'op_amira', name: 'Amira Haddad', market: 'GTA', vehicle: { class: 'PICKUP', make: 'Mid-size pickup (generic)', plate: 'DEMO-CP2', enclosure: 'Open bed' }, online: false, qualification: 'VERIFIED', x: 70, y: 60, shiftEndLocal: '17:00' },
      { id: 'op_luc', name: 'Luc Tremblay', market: 'GTA', vehicle: { class: 'VAN', make: 'High-roof cargo van (generic)', plate: 'DEMO-CV1', enclosure: 'Enclosed' }, online: true, qualification: 'VERIFIED', x: 38, y: 22, shiftEndLocal: '19:00', primary: true },
      { id: 'op_mei', name: 'Mei Lin', market: 'GTA', vehicle: { class: 'VAN', make: 'Cargo van (generic)', plate: 'DEMO-CV2', enclosure: 'Enclosed' }, online: true, qualification: 'VERIFIED', x: 15, y: 60, shiftEndLocal: '18:00' },
      { id: 'op_kofi', name: 'Kofi Mensah', market: 'GTA', vehicle: { class: 'BOX', make: '16 ft box truck (generic)', plate: 'DEMO-CB1', enclosure: 'Enclosed' }, online: true, qualification: 'VERIFIED', x: 20, y: 10, shiftEndLocal: '18:00' },
      { id: 'op_sofia', name: 'Sofia Rossi', market: 'GTA', vehicle: { class: 'BOX', make: '20 ft box truck (generic)', plate: 'DEMO-CB2', enclosure: 'Enclosed' }, online: false, qualification: 'VERIFIED', x: 90, y: 30, shiftEndLocal: '17:00' }
    ],

    paymentMethods: [
      { id: 'pm_demo_visa', label: 'Demo card ending 4242 (simulated)', behavior: 'APPROVE' },
      { id: 'pm_demo_invoice', label: 'Monthly invoicing (simulated)', behavior: 'APPROVE' },
      { id: 'pm_demo_decline', label: 'Demo card ending 0002 — always declines (test)', behavior: 'DECLINE' }
    ],

    // Fixture proof assets (no arbitrary upload in P0)
    proofAssets: [
      { id: 'proof_dock_photo', label: 'Sample photo: cartons at receiving dock' },
      { id: 'proof_counter_photo', label: 'Sample photo: items handed over at counter' },
      { id: 'proof_none', label: 'No photo (signature acknowledgement only)' }
    ],
    pickupPhotoAssets: [
      { id: 'pickup_loaded_photo', label: 'Sample photo: items secured in vehicle' },
      { id: 'pickup_none', label: 'No photo' }
    ],

    issueCategories: [
      { id: 'NO_SUPPLY', label: 'No eligible operator', severity: 'HIGH' },
      { id: 'MISSED_SLA', label: 'Missed delivery deadline', severity: 'HIGH' },
      { id: 'PICKUP_MISMATCH', label: 'Item mismatch at pickup', severity: 'MEDIUM' },
      { id: 'DAMAGE', label: 'Damage observed', severity: 'HIGH' },
      { id: 'RECIPIENT_UNAVAILABLE', label: 'Recipient unavailable', severity: 'MEDIUM' },
      { id: 'REFUSED', label: 'Recipient refused handoff', severity: 'MEDIUM' },
      { id: 'INCORRECT_ITEM', label: 'Incorrect item', severity: 'MEDIUM' },
      { id: 'UNSUPPORTED_HANDLING', label: 'Unsupported handling needed', severity: 'MEDIUM' },
      { id: 'DELAY', label: 'Delay / running late', severity: 'LOW' },
      { id: 'OTHER', label: 'Other', severity: 'LOW' }
    ],

    dmsParts: [
      { id: 'dms_bumper', externalOrderId: 'DMS-PO-77812', description: 'Front bumper cover, wrapped (synthetic SKU BMP-2291)', lengthIn: 74, widthIn: 26, heightIn: 20, weightLb: 32, quantity: 1, pickupLocationId: 'dal_recycler_south', dropoffLocationId: 'dal_metro_dealer', enclosedRequired: true },
      { id: 'dms_tires', externalOrderId: 'DMS-PO-77813', description: 'Set of 4 tires, bundled (synthetic SKU TIR-4X)', lengthIn: 30, widthIn: 30, heightIn: 40, weightLb: 110, quantity: 1, pickupLocationId: 'dal_metro_parts_yard', dropoffLocationId: 'dal_metro_dealer', enclosedRequired: false },
      { id: 'dms_door', externalOrderId: 'DMS-PO-77814', description: 'Rear door panel, crated (synthetic SKU DR-118)', lengthIn: 52, widthIn: 12, heightIn: 44, weightLb: 58, quantity: 1, pickupLocationId: 'dal_recycler_south', dropoffLocationId: 'dal_metro_dealer', enclosedRequired: true }
    ],

    webhook: { secret: 'demo_whsec_synthetic_do_not_use', retryBackoffSeconds: [30, 120, 600], maxAttempts: 4 }
  };

  config.categoryById = {};
  config.categories.forEach(function (c) { config.categoryById[c.id] = c; });
  config.locationById = {};
  config.locations.forEach(function (l) { config.locationById[l.id] = l; });

  UC.config = config;
  if (typeof module === 'object' && module.exports) module.exports = config;
})(typeof globalThis !== 'undefined' ? globalThis : this);
