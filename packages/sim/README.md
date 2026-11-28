# Shared putting simulation

Browser and Node import the same TypeScript engine and pinned `@dimforge/rapier2d-deterministic-compat@0.20.0` WASM. Await `initSim()` before `createSimulation(hole, options)`. Internal imports include `.ts` so the native Node 24 verification worker can load the module without a loader.

## Immutable versions

The dispatcher selects `legacy.ts` for `rapier-deterministic-0.20.0-cg1` / catalog `cg1`, or `engine-v2.ts` for `rapier-deterministic-0.20.0-ig2` / catalog `ig2`. Legacy physics and six golden traces remain frozen. Existing official holes have new version 2 snapshots; their original version 1 snapshots retain their original cup behavior. The five expansion holes start at version 1 with ig2. Replay versions must match the immutable hole exactly.

## Current physics

One world unit is one floor tile. Physics advances at 120 Hz independently of rendering. Ball radius is 0.14, ordinary maximum shot speed is 10 units/second, and post-impact/force speed is capped at 13. Shot vectors use integer components and magnitude 15–1000. Explicit rails and floor cells determine boundaries; there is no invisible board collider. Rapier uses continuous collision detection and four CCD substeps.

Surface deceleration is fairway 1.7, rough 3.45, sand 5.8, and ice 0.38 world units/second squared. Settling requires 24 consecutive ticks below 0.065 while grounded. The current cup has a 0.36 visual radius, captures within 0.31 at speed at most 2.8, and accepts a slow rim ball within 0.44 at speed below 0.85. A small inward force helps slow balls at the rim. Fast drive-bys do not capture. Legacy capture remains radius 0.23 at speed at most 1.85.

`floorAt(hole,x,y)` exposes material, elevation and ramp slope. `partElevation(hole,part)` resolves an explicit part elevation or its supporting floor. State elevation is the ball's bottom/support height; the renderer adds its own ball-center offset. Surface and part elevations range from 0 to 8. Elevated sides collide only when the ball is below them; low obstacles do not block a ball flying above, and raised obstacles do not block a ball below. Leaving a ledge starts deterministic vertical motion under gravity 12. Landing restores floor support. Falling below the recovery boundary, leaving the board, or landing in water returns to the shot origin and charges one penalty. Reset uses the same origin and penalty. Stroke 12 may complete; a settled or penalized unfinished attempt at the cap is DNF.

Ramps climb along their local +X axis, centered on the placement. Defaults are length 3, width 1.8, rise 1. The low edge is at the explicit elevation or underlying cell's elevation; the high edge adds rise. Ramp support varies continuously, gravity slows ascent and accelerates descent, and launch velocity carries the ball off the upper edge.

Windmills form an actual timed gate across local Y. Default opening width is 1.8; rotor speed is 45/70/100 degrees per second for slow/medium/fast. A deterministic rotor phase controls collider availability. `movingObjects` includes the phase and `open` state so visuals can match the opening.

Loops guide a ball through a complete vertical circle in the local X/elevation plane. Radius is half the configured rise (default rise 2). Entry must move forward and exceed `sqrt(2 * gravity * rise) + 0.45`; weaker entry rolls back. Height exchanges kinetic and potential energy through the loop, then the ball exits forward. This is a deterministic guided track, not a general 3D rigid-body solver.

Cats start asleep, wake for a rolling ball within 3.3 units at their height, chase at 2.15 units/second within a 3.4-unit leash, and swat nearby balls with a real velocity impulse and small upward hop. They then return to their bed and sleep. State exposes `sleeping`, `chasing`, `swatting`, and `returning`, including position and elevation. Pursuit is bounded direct steering across dry terrain; it is not obstacle-pathfinding AI.

## Existing mechanics and replay contract

Rails, corners, diagonal rails, round bumpers, triangular wedges, boost pads, conveyors, fans, spinner/swing schedules, paired portals and latched switch gates retain their canonical shapes and behaviors. Fields only act while rolling and stop accelerating after 1,800 ticks of a shot. Boosts fire once per pad per shot. The tee is held before the first shot, preventing automatic zero-stroke clears.

Portals preserve speed, rotate velocity by the difference in arrow rotations, and move the ball 0.6 units along the exit arrow at the exit's elevation. Dry support and solid clearance are checked, with a 90-tick cooldown. Switches latch for the attempt and survive normal resets. Spawn/cup and portal-exit clearance are validated when constructing a simulation.

Movers and cats use integer ticks and a polynomial sine implementation. Parts are inserted in UTF-16 ID order. No random generator, render clock, locale sort, or platform transcendental trigonometry controls simulation. `movingTransform()` and `state.movingObjects` expose visual poses.

`previewShot()` casts the real ball shape against enabled colliders at the ball's height and returns the initial segment plus the first static ricochet. The normal preview reaches at most four units, or six with the bank perk, and weak shots shorten it. Material changes, forces, moving parts and height-changing mechanics mark uncertain dashed segments. `previewPhases()` reports mover poses one second ahead without advancing state; cats retain their current pose rather than claiming a prediction of pursuit. The integrated phase overlay requires the server's one-use, owner-bound expedition resource.

Authorized expedition perks include 15% shot capacity, sand drag 2.2, ice drag 1.4, and a one-use hazard shield. Mulligan restores the full pre-shot Rapier snapshot, height, vertical velocity, cat behavior, mover phase, switch state, score and shield resource while command ticks remain monotonic. Bank and phase affect presentation only; reserve affects the server's expedition budget. `consumedPerks` records actual resource use independently of the bounded event list.

`verifyReplay` checks versions, seed, quantization, legal shot state, action values, chronology and exact ending tick. It derives the score and separates validity from completion. A legal incomplete replay cannot earn a clear. Streams allow at most 60 commands and 216,000 ticks; the API also bounds queue size, concurrency and verification duration.

## Verification

Run `npx vitest run tests/sim.test.ts tests/sim-expansion.test.ts tests/sim-golden.test.ts tests/sim-render-contracts.test.ts` and `npm run content:verify`. Golden coverage contains six frozen legacy traces and eleven current traces, with 34 intermediate expansion checkpoints. `npx tsx packages/sim/tools/record-golden.ts` intentionally records only `golden-v2.json`; it never replaces legacy fixtures. `/qa.html` compares full states and checkpoints in the browser. Node fixtures alone do not establish browser agreement or renderer performance; see `docs/SIM_QA.md` for actual evidence and limits.
