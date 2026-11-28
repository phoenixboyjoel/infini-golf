# Classic Gardens content and simulation

The first six Green Room holes now publish as version 3. Their version 2 snapshots and proofs remain in `archived-holes.json` and `archived-solutions.json`; existing cg1 version 1 snapshots remain in the separate legacy archive. The other 23 existing ig2 holes are unchanged. Six new version 1 holes bring the current catalog to 35 holes and 25 parts.

Official progression is Green Room → Classic Gardens → Boardwalk → Up and Away → Clockwork Garden. Sample brand packs remain separate. Windmill Welcome unlocks the windmill; Uphill Garden still awards it. Waterfall Walk unlocks the waterfall. Both parts also retain level 2 catalog access.

## Verified normal-rules routes

These are reachable authored proofs, not mathematical minimum-stroke counts. Deliberate banks can beat the intended route. Every proof below finishes without penalties and at or below par.

| Hole | Version | Proof / par | What the route does |
| --- | --- | --- | --- |
| Hello, Cup | 3 | 2 / 2 | Position right of a long planter, then turn toward the cup |
| Bank on It | 3 | 2 / 3 | Clear the divider, then bank via rail and bumper |
| Sand Wishes | 3 | 2 / 3 | Cross the sand on the inside route, then approach the green |
| Rough Edges | 3 | 3 / 3 | Alternate right and left openings; rough borders penalize poor setup |
| Waterline | 3 | 3 / 4 | Follow the broad outside bank around two pond bays |
| Cold Feet | 3 | 1 / 3 | A deliberate angled bank can beat the two-stage ice route |
| Windmill Welcome | 1 | 2 / 3 | Set up, pass through the open mill, recover a rail bank |
| Waterfall Walk | 1 | 2 / 3 | Ride the current into the upper-right pocket, then turn left |
| Crooked Mill | 1 | 2 / 4 | Bank through a tighter mill, bumper and sandy approach |
| Cascade Crossing | 1 | 2 / 4 | Use the current to enter the right pocket, then bank through the next opening |
| Millpond Steps | 1 | 3 / 4 | Approach a ramp, climb the raised green and cross the mill |
| Waterfall Finale | 1 | 4 / 5 | Alternate three partitioned lanes, cross both currents, then the open mill |

The safer Waterfall Walk alternative uses three putts at about 36%, 26% and 35% power, without touching the current or a rail. Cascade Crossing has a four-putt dry route; its strongest putt is 62.5%. Both are stored in `classic-safe-solutions.json` and verified by the content tool. The main Waterfall Walk proof has only two shot commands and no moving obstacles, so waiting until ready between shots does not depend on a particular moving-gate phase.

## Waterfall contract

A waterfall is a passable, rotated rectangular shallow-current overlay. Flow follows local +X using the object's rotation. Defaults are length 2.5, width 1.8, cosmetic height 2 and **medium** speed. A same-level grounded ball receives bounded flow acceleration plus drag while within the rectangle. Slow/medium/fast acceleration is 3.4/4.6/6 units per second squared; additional velocity damping is `1 - 0.7 / 120` per fixed tick. The existing maximum speed and 15-second force timeout still apply.

The curtain has no invisible solid posts. Raised and airborne balls ignore the current. The shallow overlay adds no penalty; a deep-water floor beneath it remains a water hazard. One current event per waterfall per shot supports feedback, without flooding events. Bank preview becomes uncertain at the stream. Shield, mulligan and exact replay remain authoritative.

There is no cup-tuning change. On holes without a waterfall, this conditional mechanic does not run; the existing 17 golden replay traces remain unchanged.

## Evidence and limits

- `evidence/classic-gardens-direct-shot-grid.json`: direct tee-to-cup bearing, 20–100% power in 2% increments. The earlier first six holes clear 51 of 246 shots; the revised first six clear 0 of 246. The six Classic holes also clear 0 of 246. This finite sweep demonstrates removal of broad direct-shot windows, not impossibility of a bank or other one-shot solution.
- `evidence/classic-gardens-proof-summary.json`: exact version, stroke/par, events and commands for all revised/new routes and the two dry alternatives.
- `evidence/classic-gardens-simulation-final-tests.json`: focused current physics, old goldens, cup feedback and content tests. The initial report is retained: an airborne test fixture extended onto the ramp and correctly received current force while still grounded. Only that fixture's footprint was corrected.
- `npm run content:verify`: all 35 current, 29 archived ig2 and 24 legacy cg1 proofs, plus two dry alternatives.

Authoring and these tests establish reachable routes, mechanic engagement, immutable replay compatibility and narrower direct-shot success windows. Human difficulty, enjoyment and the exact minimum strokes are unmeasured. Browser/editor rendering and server reward acceptance are separate release checks owned by the integration agents.
