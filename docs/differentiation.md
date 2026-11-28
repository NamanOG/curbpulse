# What makes CurbPulse different

Written 28 Nov. Short version for the pitch and for me.

## What already exists

| who | what they do | how they know the curb |
|---|---|---|
| Automotus | camera sensors on poles, auto billing for loading zones, city dashboards | cameras the city installs |
| Coord (Smart Zones) | drivers book a loading zone slot in an app, city sets rules | bookings + city curb map |
| Populus | curb pricing, permits and policy for cities, uses fleet data | data feeds from fleets, mostly after the fact |
| Grid Smarter Cities (Kerb app, London) | bookable "virtual" loading bays | bookings |
| Samsara, Geotab etc. | fleet telematics, dwell time reports | GPS of your own fleet only, shown after the trip |

So the space is real and funded, which is good (judges get it fast). But every one of these is either:
- **city side**: needs cameras, sensors, marked bays or a booking system the city runs, or
- **one fleet only**: you see your own vans and you see it later, in a report.

Sources: [Pittsburgh smart loading zones (Automotus)](https://www.freightwaves.com/news/pittsburgh-pilots-smart-loading-zones-to-reduce-last-mile-delivery-congestion), [Oakland smart loading zones (Populus)](https://www.smartcitiesdive.com/news/oakland-california-curb-management-smart-loading-zone-populus/640875/), [Coord / city tests booking app](https://www.route-fifty.com/digital-government/2022/10/city-tests-smart-loading-zones/378213/), [Kerb bookable bays London](https://trans.info/en/london-bookable-loading-bays-kerb-app-delivery-drivers-510455), [Automotus vs Coord](https://www.cbinsights.com/compare/automotus-vs-coord).

## Where CurbPulse fits

Indian cities (Bangalore in our demo) have none of that. No marked loading bays, no sensors, no booking. Vans just stop wherever and double park.

CurbPulse needs **nothing installed on the street**. It only uses the GPS the vans already send, streamed through Condense, and it acts **before** the van arrives, not in a report afterwards.

One line pitch:

> Air traffic control for the curb. CurbPulse sees two delivery vans heading for the same tiny curb, warns one of them before they get there, and sends it to a quieter spot. No cameras, no sensors, just live GPS through Condense.

Honest bit: detecting stops and dwell from GPS is not new on its own. The new part is doing it live, across fleets, and turning it into a warning before the conflict happens.

## The 3 things to build (in this order)

### 1. Curb clash alert (must have)

When the stream predicts more vans arriving at a zone in the next ~10 min than it can hold, fire a `clash_predicted` event and tell the later van to hold back or use the nearby quieter zone.

How, simply:
- the generator also publishes each van's next planned stop to `glyphcode_dispatch_plan` (dispatch systems always know the next drop, so this is realistic, not cheating)
- the transform joins plan + live GPS: ETA = distance left / current speed
- per zone: vans there now + vans with ETA under 10 min > capacity → clash
- suggestion = nearest zone with spare room, plus how many minutes it adds

Why it scores: it's a real stream join of two topics in Condense (Condense use, 30 pts), it's the moment of the demo (presentation), and nobody in the table above does it.

Demo moment: two vans converge on the same zone on the map, the zone turns amber, an alert card pops "VAN-04: zone busy in 6 min, use Zone C (+2 min)", VAN-04 turns off. Zero double parking.

### 2. Wasted minutes counter (should have)

Live counter of minutes lost to curb trouble: van slow (under 10 km/h) near its stop but not stopped = circling, plus time double parked while the zone is over capacity. Show "minutes saved by alerts" next to it.

Why: mobility impact is 25 pts and judges like one number. Also gives a rough CO2 line (idle minutes x a fixed factor, labelled as an estimate).

### 3. Discovered curbs (nice to have, only if time)

Snap every long stop (ignition off or speed 0 for 2+ min) to a ~50 m grid. A cell that gets stops from several vans becomes a "discovered loading spot" even if we never defined it. That's the "no map needed" claim made real, which matters for India where bays aren't marked.

Skip this if 1 and 2 aren't solid by Sunday afternoon.

## What not to do

- No booking or payments. That's Coord / Kerb territory and needs a city.
- No ML. Rules we can explain in one sentence each.
- Never say a bay is free. Show "observed now" vs "predicted", with confidence and how many vans we can actually see (coverage).

## Changes this means for the code

- generator: publish next stop per van to `glyphcode_dispatch_plan` (new topic, `glyphcode_` prefix)
- transform: read both topics, add `clash_predicted` and `wasted_minutes` to the events topic
- dashboard: alert card + one counter
- still one transform app, still one output topic

## Rough impact (simulation)

`node scripts/impact.mjs 3 <seed>` runs the same 3 hour shift twice, once ignoring alerts and once following them. With 8 vans:

| seed | lost at curb, ignored | lost at curb, followed | cut |
|---|---|---|---|
| 7 | 149 min | 96 min | 35% |
| 11 | 142 min | 80 min | 44% |
| 23 | 142 min | 108 min | 24% |

Drops completed stay about the same, so it's not winning by doing less work. It's our own simulator, so say "in simulation" when pitching this.
