// shapes of the events coming out of the curbpulse transform (see docs/data-contract.md)

export type Pressure = 'low' | 'medium' | 'full' | 'high';

export type ZoneState = {
  type: 'zone_state';
  zoneId: string;
  name: string;
  lat: number;
  lon: number;
  radiusM: number;
  ts: string;
  capacity: number;
  vansNow: number;
  arrivals15m: number;
  avgDwellSec: number | null;
  incoming: number;
  expectedNext15m: number;
  peak10m: number;
  confidence: number;
  coverage: 'ok' | 'low';
  pressure: Pressure;
  suggestion: string;
  // the arrival sequence (newer transforms only). parked is seen, the rest are guesses.
  stayS?: number;
  parkedVans?: { vehicleId: string; forS: number; leavesInS: number }[];
  arriving?: { vehicleId: string; etaS: number }[];
};

export type Clash = {
  type: 'clash_predicted';
  vehicleId: string;
  zoneId: string;
  zoneName: string;
  ts: string;
  since?: string;
  etaS: number;
  busyAtEta: number;
  capacity: number;
  waitS: number;
  action: 'hold' | 'swap' | 'reroute';
  to: { stopId: string; name: string; known: boolean } | null;
  costS: number;
  extraDriveS: number;
  walkS: number;
  savedS: number;
  confidence: 'low' | 'medium';
  seenAt?: number; // when this browser got it, for the countdown
};

export type FleetStats = {
  type: 'fleet_stats';
  ts: string;
  vans: number;
  moving: number;
  parked: number;
  wastedS: number;
  circlingS: number;
  doubleParkedS: number;
  savedS: number;
  clashesPredicted: number;
  clashesAverted: number;
  clashesActive: number;
  spotsFound: number;
};

export type Spot = {
  type: 'spot_discovered';
  spotId: string;
  lat: number;
  lon: number;
  stops: number;
  vans: number;
  avgDwellSec: number;
  first?: boolean;
};

export type Van = {
  vehicleId: string;
  lat: number;
  lon: number;
  speed: number;
  zoneId: string | null;
  heading: string | null;
  plan?: string | null;
  ts: string;
};

export type Position = { type: 'position'; vehicleId: string; ts: string; lat: number; lon: number; speed: number; heading: string | null };
export type ZoneVisit = { type: 'zone_entered' | 'zone_stopped' | 'zone_left'; vehicleId: string; zoneId: string; ts: string; dwellSec?: number };
export type ClashCleared = { type: 'clash_cleared'; vehicleId: string; zoneId: string; why: string; ts: string | null };
export type ClashAverted = { type: 'clash_averted'; vehicleId: string; zoneId: string; toStopId: string; savedS: number; ts: string | null };

export type CurbEvent = ZoneState | Clash | FleetStats | Spot | Position | ZoneVisit | ClashCleared | ClashAverted;

export type Snapshot = { zones: ZoneState[]; stats: FleetStats | null; clashes: Clash[]; vans: Van[]; spots: Spot[] };

// one line in the activity log
// how a warning ended, kept for a little while so a sent command can show its result
export type Outcome = { vehicleId: string; zoneId: string; zoneName: string; kind: 'plan-changed' | 'cleared' | 'moved-on'; toStopId?: string; savedS?: number; at: number };

export type LogLine = { id: string; ts: string; kind: 'averted' | 'clash' | 'spot' | 'stop' | 'sent'; text: string; at?: number };
