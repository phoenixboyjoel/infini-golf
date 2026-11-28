# Meadow Range: stronger roll and diagonal camera

The tee camera is now 6 world units high and 7 behind the ball, looking 5.5 units downrange. Its downward pitch is approximately 25.6°, up from 15.1°. The follow camera is also higher and keeps the airborne ball and ground run framed. Floating target labels are hidden when the camera controls would cover them; the five target buttons above the field remain available.

The driver transfers more forward speed through two lower bounces and into a longer roll. Constant turf deceleration is lower, with an exact finite stop. The analytic simulation remains independent of render frame rate.

| Full-power measurement | Previous | Current |
| --- | ---: | ---: |
| Airborne carry | 300 m | 270 m |
| Total travel | 335 m | 335 m |
| Speed entering roll | 7.01 m/s | 12.73 m/s |
| Roll distance after both bounces | 12.10 m | 50.07 m |
| Turf deceleration | 2.031 m/s² | 1.618 m/s² |
| Roll duration, model time | 3.45 s | 7.87 s |
| Whole shot, displayed at existing 1.8× pace | 6.51 s | 8.16 s |

Travel is redistributed from airborne carry into ground momentum. Final shot positions, target geometry and points are unchanged for the same direction and power. Existing version 2 baskets, bests and pending commands retain their scores; no reset or save migration is needed. The reported carry of past commands reflects the new trajectory when reconstructed, but their totals and points are preserved. Version 1 archives still use their original immutable model. Main putting physics, server code, schema, rewards and the standalone portal remain unchanged.

## Evidence

- `evidence/range-momentum-physics-before.json` captured the released model before edits. `range-momentum-physics-after.json` records metrics at 25/50/80/100% and compatibility results. All 4,221 grid commands and 200 ring-boundary snapshots retain exact endpoints and scores.
- Thirteen model tests cover compatibility, boundaries, impact speed loss, continuous motion, finite stopping, deterministic sampling and invalid inputs. Twenty-six camera/world/save cases also passed on the new model. An initial camera-only case found insufficient pull room at a medium viewport; a closer look target repaired it without weakening the assertion.
- Preview browser reports, extracted captures, the release manifest, production smoke and live-play record use the `range-momentum-*` prefix. Exact release and acceptance counts are maintained in BUILD_STATE.md.
- The label cleanup deliberately hides distant Poppy where the mobile camera toolbar covers it. The existing native-pinch test initially assumed that label was visible; its geometry measurement now uses unobstructed Clover. Camera travel, projection change, touch cancellation and ball-count assertions are retained. The original failed report remains in evidence.

Physical devices, assistive technology, sustained performance and subjective player preference remain unverified. Backend/cloud persistence suites were not repeated for these range-only changes.
