# CurbPulse design direction

What the dashboard looks like and why. Written before the rework, kept short on purpose.

## What the screen is for

One dispatcher, one shift, eight vans. The questions, in the order they matter:

1. Is any van about to reach a loading zone that will be full? When, and what can I do?
2. Which zones have vans parked now, and how full do they get in the next 10 minutes?
3. Where are vans stopping that isn't a mapped zone?
4. Where is each van and where is it going?
5. What happened, and what did I send?

The totals (time lost, time saved) answer none of these during a shift. They go last.

## The one idea: you can see what's certain

CurbPulse's rule is that a parked van is something we saw, and everything about the future is a guess. It never says a bay is free. The whole visual language comes from that rule:

- **Solid = observed.** A van stopped in a bay, a van's position, a curb vans actually used.
- **Outlined = predicted.** A van expected to arrive, a bay expected to be taken, a planned route.
- **Red = a predicted conflict that needs a decision.** Nothing else is red.

The bay row is the core shape. Every zone is drawn as its bays: filled squares for vans parked now, outlined squares for vans expected in the next 10 minutes, and squares past the capacity line in red when the zone is expected to overflow. The same shape is used on the map, in the zone list and in the conflict card. Read it once and you can read the whole screen.

There is no other metaphor. No paper, no flight strips, no painted kerb, no night street.

## Light, not dark

The map is the main working surface and its job is to show streets. A dark map pushed roads down to about 1.2:1 against the ground. On a light ground, white roads with grey casing, dark labels and ink markers all stay readable, and the one red stays loud because nothing else competes with it. Dispatch and loading also happen in daylight. So the default is light.

## Colour

| Token | Use |
|---|---|
| ground `#ebe8e1` | page and map ground, like dry concrete |
| panel `#ffffff` | the operations column |
| ink `#17191c` | observed things: positions, parked vans, solid bays, text |
| ink-2 `#454a51`, ink-3 `#62666d` | secondary and tertiary text (both pass 4.5:1 on white) |
| line `#d9d5cc` | rules and borders |
| conflict `#c4361a` | predicted conflicts only |
| found `#a8186f` | discovered curbs only |

Free space is not green. We never claim a bay is free, so empty capacity is just an empty outline. Discovered curbs use the magenta of survey marking paint, the colour used to mark something new on a street. Sent commands and plan changes are ink with a check, not green.

Colour is never the only signal: vans moving are circles, stopped vans are squares, vans in a conflict get a red ring and a red line to the zone, discovered curbs are diamonds.

## Type

**Atkinson Hyperlegible Next** for words, **Atkinson Hyperlegible Mono** for data. It was drawn by the Braille Institute to keep look-alike characters apart (0 and O, 1, I and l), which is exactly the problem with vehicle IDs, stop codes and times read at a glance. Sans and mono come from the same family, so they share proportions and sit together without a fight.

One rule decides the face: **if CurbPulse measured or calculated it, it's mono. If a person reads it as a sentence or a name, it's sans.** Counts, ETAs, waits, speeds, van IDs and timestamps are mono and tabular, so they don't jitter when they update.

Scale, ratio 1.2 from a 14 px base. Five steps, nothing in between:

| Size | Use |
|---|---|
| 12 | metadata, timestamps, map key |
| 14 | body, list rows, buttons |
| 17 | section headings, zone names in conflicts |
| 20 | the conflict countdown, selected item title |
| 24 | product name in the header |

Weights 400, 600 and 700. Sentence case everywhere. No tracked uppercase labels.

## Words

| Say | Not |
|---|---|
| curb (always) | kerb |
| loading zone, bay | the kerb, block |
| conflict: a van predicted to reach a zone while every bay is taken | clash, heads up |
| parked now (observed) | — |
| expected in 10 min (predicted, all vans) | on its way, striped |
| at arrival (predicted, for one van) | full when it gets there |
| arrives in 1:12 | to go |
| expected wait about 3 min | — |
| suggested → sent → plan changed | dodged, saved by |
| stopped / moving | parked (when it only means slow) |
| discovered curb: stops outside any mapped zone, from 2+ vans | found by the vans |
| simulated fleet | live fleet |

Headings name what's in the section: Conflicts, Loading zones, Discovered curbs, Vehicles, Activity. Personality is allowed in empty states and only there.

## Layout

Desktop: a header bar (product, area, data source and status, time), the map on the left, the operations column on the right. Nothing floats over the map except zoom, the map key and the details of whatever you selected.

Phone: header, then the map at half height, then the same column. Nothing is hidden on the phone; zone names stay on the map and the key is one tap away.

Selecting anything (a van, a zone, a discovered curb) works from both sides. Tap it on the map and its details open over the map and its row is marked in the list. Tap a row and the map moves to it.

## The totals

Kept, demoted and labelled honestly, at the bottom of the column under "Since the pipeline started":

- Time lost near stops is an estimate from GPS speed and position, split into crawling near the stop and waiting in a zone over capacity.
- Time saved is the sum of predicted savings when a van's plan moved off a conflicted zone. It is not measured after delivery.
- Conflicts show how many were predicted and how many were followed by a plan change. Not a success rate, because many predictions clear on their own when a bay frees up.

The data is from our GPS generator, streamed and processed through Condense. The header says "Simulated fleet" every time.

## Motion

Vans glide between GPS points so you can see direction. A new conflict slides in. That's it. No pulsing rings, no counters rolling. Reduced motion turns both off.

## What doesn't change

The Condense transform, the event schemas in `data-contract.md`, the `/api/stream`, `/api/command` and `/api/source` routes, the swap and reroute commands, auto-send, dwell and occupancy maths, discovered-curb detection.
