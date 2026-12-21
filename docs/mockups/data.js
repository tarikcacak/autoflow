// Shared sample data for the mockups (matches the shape in docs/spec.md).
window.MOCK = (() => {
  const stages = [
    ['sourcing', 'Sourcing', 'buying', null],
    ['purchased', 'Purchased', 'buying', 7],
    ['paid', 'Paid', 'buying', 7],
    ['awaiting_pickup', 'Awaiting pickup', 'shipping', 14],
    ['in_transit', 'In transit', 'shipping', 45],
    ['arrived', 'Arrived', 'shipping', 7],
    ['customs', 'Customs clearance', 'clearing', 14],
    ['inspection', 'Inspection / homologation', 'clearing', 21],
    ['reconditioning', 'Reconditioning', 'preparing', 21],
    ['listed', 'Listed for sale', 'selling', 60],
    ['reserved', 'Reserved', 'selling', 14],
    ['sold', 'Sold', 'selling', 14],
    ['delivered', 'Delivered', 'selling', null],
  ].map(([key, label, phase, limit]) => ({ key, label, phase, limit }));

  const phases = [
    { key: 'buying', label: 'Buying' },
    { key: 'shipping', label: 'Shipping' },
    { key: 'clearing', label: 'Clearing' },
    { key: 'preparing', label: 'Preparing' },
    { key: 'selling', label: 'Selling' },
  ];

  // stage, make, model, year, vin tail, days in stage, location, shipment, price (EUR)
  const raw = [
    ['sourcing', 'Audi', 'A4 Avant', 2020, null, 5, 'mobile.de listing', null, null],
    ['sourcing', 'BMW', '320d Touring', 2019, null, 9, 'Munich, DE', null, null],
    ['sourcing', 'Škoda', 'Superb', 2021, null, 2, 'Graz, AT', null, null],
    ['purchased', 'Volkswagen', 'Golf 8', 2021, 'K4L291', 3, 'Stuttgart, DE', null, null],
    ['purchased', 'Mercedes-Benz', 'C 220d', 2018, 'R82M04', 10, 'Frankfurt, DE', null, null],
    ['paid', 'Toyota', 'RAV4 Hybrid', 2020, '0J7741', 4, 'Milan, IT', null, null],
    ['paid', 'Audi', 'Q5', 2019, 'A07215', 6, 'Lyon, FR', null, null],
    ['awaiting_pickup', 'Volvo', 'XC60', 2020, 'Y58301', 8, 'Antwerp, BE', 'TR-0151', null],
    ['awaiting_pickup', 'Peugeot', '3008', 2021, 'P11930', 5, 'Antwerp, BE', 'TR-0151', null],
    ['in_transit', 'Ford', 'Kuga', 2020, 'F73302', 18, 'At sea', 'CN-0148', null],
    ['in_transit', 'Kia', 'Sportage', 2021, 'K22918', 18, 'At sea', 'CN-0148', null],
    ['in_transit', 'BMW', 'X3 xDrive20d', 2019, 'B44072', 51, 'Bremerhaven, DE', 'CN-0139', null],
    ['in_transit', 'Hyundai', 'Tucson', 2022, 'H90215', 6, 'On the road', 'TR-0152', null],
    ['arrived', 'Renault', 'Mégane', 2020, 'R30117', 2, 'Sarajevo yard', null, null],
    ['arrived', 'Opel', 'Insignia', 2019, 'O55120', 9, 'Port of Ploče', null, null],
    ['customs', 'Volkswagen', 'Passat', 2019, 'V61744', 17, 'Sarajevo customs', null, null],
    ['customs', 'SEAT', 'Leon', 2020, 'S12093', 4, 'Sarajevo customs', null, null],
    ['customs', 'Mazda', 'CX-5', 2021, 'M71820', 8, 'Sarajevo customs', null, null],
    ['inspection', 'Audi', 'A6', 2018, 'A90331', 12, 'Sarajevo yard', null, null],
    ['inspection', 'Škoda', 'Kodiaq', 2020, 'K08812', 26, 'Sarajevo yard', null, null],
    ['reconditioning', 'Mercedes-Benz', 'E 220d', 2019, 'E44011', 7, 'Workshop', null, null],
    ['reconditioning', 'Volkswagen', 'Tiguan', 2020, 'T29304', 15, 'Workshop', null, null],
    ['reconditioning', 'BMW', '520d', 2018, 'B66207', 24, 'Workshop', null, null],
    ['listed', 'Toyota', 'Corolla', 2021, 'C30019', 12, 'Showroom', null, 19900],
    ['listed', 'Audi', 'A3 Sportback', 2020, 'A21877', 33, 'Showroom', null, 22500],
    ['listed', 'Volvo', 'V60', 2019, 'V58120', 71, 'Showroom', null, 24900],
    ['listed', 'Škoda', 'Octavia', 2021, 'O77012', 5, 'Showroom', null, 18400],
    ['reserved', 'Volkswagen', 'T-Roc', 2021, 'R10945', 3, 'Showroom', null, 23900],
    ['sold', 'Mercedes-Benz', 'GLC 220d', 2019, 'G35118', 6, 'Showroom', null, 36500],
    ['delivered', 'Peugeot', '508', 2020, 'P90022', 2, 'Delivered', null, 21900],
  ];

  const byKey = Object.fromEntries(stages.map((s) => [s.key, s]));
  const cars = raw.map(([stage, make, model, year, vin, days, location, shipment, price]) => {
    const s = byKey[stage];
    const locked = shipment && ['awaiting_pickup', 'in_transit'].includes(stage);
    return {
      stage, make, model, year, vin, days, location, shipment: locked ? shipment : null, price,
      phase: s.phase, limit: s.limit, stuck: s.limit != null && days > s.limit,
      over: s.limit != null ? days - s.limit : 0,
    };
  });

  stages.forEach((s) => { s.count = cars.filter((c) => c.stage === s.key).length; });
  phases.forEach((p) => {
    p.count = cars.filter((c) => c.phase === p.key).length;
    p.stuck = cars.filter((c) => c.phase === p.key && c.stuck).length;
  });

  const stuck = cars.filter((c) => c.stuck).sort((a, b) => b.over - a.over);

  const followUps = [
    { customer: 'Amra Hodžić', car: 'Toyota Corolla 2021', due: 'Today', note: 'Wants a test drive' },
    { customer: 'Dino Kovačević', car: 'Audi A3 Sportback 2020', due: 'Today', note: 'Asked about financing' },
    { customer: 'Lejla Begić', car: 'Any SUV under €25,000', due: 'Yesterday', note: 'Send new arrivals' },
    { customer: 'Mirza Selimović', car: 'Volvo V60 2019', due: '2 days ago', note: 'Counter-offer €23,000' },
  ];

  const stats = {
    inStock: cars.filter((c) => !['sourcing', 'sold', 'delivered'].includes(c.stage)).length,
    tiedUp: '€412,860.00',
    profit: '€18,420.00',
    soldCount: 6,
    margin: '9.8%',
    stuckCount: stuck.length,
  };

  return { stages, phases, cars, stuck, followUps, stats };
})();

// Minimal line icons (24x24, stroke).
window.ICON = (() => {
  const p = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    inventory: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    pipeline: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
    ship: '<path d="M3 17l2 3h14l2-3M5 17V11h14v6M8 11V7h8v4M12 4v3"/>',
    customers: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 010 7M18 14.8c1.8.7 3 2.5 3.5 5.2"/>',
    leads: '<path d="M4 5h16v11H8l-4 4z"/>',
    suppliers: '<path d="M3 21V9l6-4v4l6-4v4l6-4v16z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    moon: '<path d="M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    car: '<path d="M5 17H3.8a.8.8 0 01-.8-.8v-3.1a2 2 0 01.6-1.4L5.5 10l1.9-3.5A2 2 0 019.2 5.5h5.6a2 2 0 011.8 1L18.5 10l1.9 1.7a2 2 0 01.6 1.4v3.1a.8.8 0 01-.8.8H19M9.5 17h5M5.5 10h13M12 5.5V10"/><circle cx="7.25" cy="17" r="2.25"/><circle cx="16.75" cy="17" r="2.25"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    filter: '<path d="M4 5h16l-6 8v6l-4-1v-5z"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  };
  return (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${p[name]}</svg>`;
})();

window.NAV = [
  ['dashboard', 'Dashboard'], ['inventory', 'Inventory'], ['pipeline', 'Pipeline'], ['ship', 'Shipments'],
  ['customers', 'Customers'], ['leads', 'Leads'], ['suppliers', 'Suppliers'],
];
