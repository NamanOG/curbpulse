// loading zones we watch. ids match the stops in gps-generator/scenario.js
// capacity = how many vans can realistically load there at once (my guess from street view)
export const ZONES = [
  { id: 'commercial-st', name: 'Commercial Street', lat: 12.98215, lon: 77.60830, radiusM: 40, capacity: 2 },
  { id: 'brigade-rd',    name: 'Brigade Road',      lat: 12.97190, lon: 77.60700, radiusM: 40, capacity: 2 },
  { id: 'church-st',     name: 'Church Street',     lat: 12.97520, lon: 77.60310, radiusM: 40, capacity: 1 },
  { id: 'mg-rd-metro',   name: 'MG Road Metro',     lat: 12.97550, lon: 77.60610, radiusM: 40, capacity: 2 },
  { id: 'cunningham-rd', name: 'Cunningham Road',   lat: 12.98760, lon: 77.59440, radiusM: 40, capacity: 1 },
];

// places vans stop a lot that aren't curbs (our depot), so they don't show up as discovered spots
export const IGNORE = [
  { id: 'depot', lat: 12.98565, lon: 77.60495 },
];
