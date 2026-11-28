// demo scenario: vans from a depot doing drops at busy stops in central bengaluru.
// coords are rough, picked by hand. stop ids = zone ids in the transform.
// capacity is copied from transform/zones.js, the sim uses it so vans circle when a stop is full.
// the two "unmapped" stops aren't zones in the transform on purpose: curbpulse should find them by itself.
export const DEPOT = { id: 'depot', name: 'Depot', lat: 12.98565, lon: 77.60495 };

export const STOPS = [
  { id: 'commercial-st', name: "Commercial Street", lat: 12.98215, lon: 77.60830, capacity: 2 },
  { id: 'brigade-rd', name: "Brigade Road",    lat: 12.97190, lon: 77.60700, capacity: 2 },
  { id: 'church-st', name: "Church Street",     lat: 12.97520, lon: 77.60310, capacity: 1 },
  { id: 'mg-rd-metro', name: "MG Road Metro",   lat: 12.97550, lon: 77.60610, capacity: 2 },
  { id: 'cunningham-rd', name: "Cunningham Road", lat: 12.98760, lon: 77.59440, capacity: 1 },
  { id: 'residency-rd', name: "Residency Road",  lat: 12.97000, lon: 77.60800, capacity: 3, unmapped: true },
  { id: 'st-marks-rd', name: "St Mark's Road",   lat: 12.97350, lon: 77.60050, capacity: 3, unmapped: true },
];

// stop order per van. overlaps are on purpose so some stops get crowded
export const VANS = [
  { id: 'VAN-01', route: ['commercial-st', 'brigade-rd', 'church-st', 'residency-rd'] },
  { id: 'VAN-02', route: ['brigade-rd', 'mg-rd-metro', 'commercial-st'] },
  { id: 'VAN-03', route: ['church-st', 'st-marks-rd', 'brigade-rd', 'cunningham-rd'] },
  { id: 'VAN-04', route: ['commercial-st', 'cunningham-rd', 'mg-rd-metro', 'residency-rd'] },
  { id: 'VAN-05', route: ['brigade-rd', 'commercial-st', 'church-st'] },
  { id: 'VAN-06', route: ['mg-rd-metro', 'church-st', 'st-marks-rd', 'commercial-st'] },
  { id: 'VAN-07', route: ['church-st', 'mg-rd-metro', 'brigade-rd'] },
  { id: 'VAN-08', route: ['st-marks-rd', 'church-st', 'commercial-st', 'residency-rd'] },
];
