// demo scenario: vans from a depot doing drops at busy stops in central bengaluru.
// coords are rough, picked by hand. stop ids = zone ids in the transform.
export const DEPOT = { id: 'depot', lat: 12.98565, lon: 77.60495 };

export const STOPS = [
  { id: 'commercial-st', lat: 12.98215, lon: 77.60830 },
  { id: 'brigade-rd',    lat: 12.97190, lon: 77.60700 },
  { id: 'church-st',     lat: 12.97520, lon: 77.60310 },
  { id: 'mg-rd-metro',   lat: 12.97550, lon: 77.60610 },
  { id: 'cunningham-rd', lat: 12.98760, lon: 77.59440 },
];

// stop order per van. overlaps are on purpose so some stops get crowded
export const VANS = [
  { id: 'VAN-01', route: ['commercial-st', 'brigade-rd', 'church-st'] },
  { id: 'VAN-02', route: ['brigade-rd', 'mg-rd-metro', 'commercial-st'] },
  { id: 'VAN-03', route: ['church-st', 'brigade-rd', 'cunningham-rd'] },
  { id: 'VAN-04', route: ['commercial-st', 'cunningham-rd', 'mg-rd-metro'] },
  { id: 'VAN-05', route: ['brigade-rd', 'commercial-st', 'church-st'] },
  { id: 'VAN-06', route: ['mg-rd-metro', 'brigade-rd', 'commercial-st'] },
];
