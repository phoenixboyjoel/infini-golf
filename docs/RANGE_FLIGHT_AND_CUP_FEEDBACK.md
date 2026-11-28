# Driving range camera, route recovery and cup feedback

## Behavior

Meadow Range starts behind the ball with a perspective view down the meadow. A drive transitions into a following camera, holds briefly at the landing, then returns to the tee. Overview keeps the whole range available. Rotation, zoom, Find ball, pull-back aiming, numeric controls, cancellation and the existing ten-ball local basket remain available. Reduced motion keeps the camera stationary.

Fast grounded putts crossing the cup receive presentation-only feedback: a short hop, a rim cue and a softer-putt hint. Reduced motion omits the hop. Both published physics engines and the replay/scoring contracts stay unchanged; this release does not promise that every fast crossing drops into the cup.

Range path recognition is case-insensitive and normalizes to `/range`. Previously `/Range` fell through to the first hole. A failed range download has a retry screen that requests a fresh same-origin copy of the emitted range module without clearing the basket. A full reload remains the fallback when there is no emitted module URL. WebKit retained failed imports across ordinary reloads, so changing the actual module URL was necessary. New page navigations prefer the network; a saved shell remains available when offline or when the network fails. Existing rounds are not automatically reloaded.

## Investigation

- The current lowercase production route and homepage button opened the range during manual inspection. The user's exact browser/cache state was unavailable.
- `/Range` reproduced the reported first-hole symptom. A controlled cached-shell reproduction also showed the former service worker returning old first-hole HTML without making a network request. These are separate, evidenced failure paths; they do not establish which one affected the user.
- Aborting the range module reproduced a blank app before the recovery boundary was added.
- Existing installed service workers need the normal safe update before they receive the new navigation policy. The corrected policy does not silently interrupt a running game.

## Validation and release

Published as `dpl_C7naDUcRibx7CiBjXraKjSYgN3yf` at **https://infini.golf/range**. Final preview: `https://infinigolf-eevlozezs-joel-zacharys-projects.vercel.app`. Build/typecheck and 307 local checks pass; 16 cloud-gated tests were skipped. Authored replay verification passes 29 current plus 24 legacy clears.

The [acceptance ledger](evidence/range-flight-acceptance-ledger.json) records 58 unique passing browser journeys: 34 final-preview range/route journeys, 6 refined cup journeys, and 18 initial-candidate main-putting/standalone regressions. Both Chromium and WebKit are covered, including 360px layouts, actual shots, pause, reduced motion, saved baskets, repeated failed imports, native emulated touch/pinch, forced Canvas rendering and context loss. Initial failures remain recorded; final pass cases use no retries or skips. [Build manifest](evidence/range-flight-build-manifest.json). The [production smoke](evidence/range-flight-production-smoke.json) passes 54 checks and compares published assets byte-for-byte.

The revised standalone archive has 9 files, 1,181,685 compressed bytes and 3,316,244 uncompressed bytes. [Manifest](evidence/portal-package-manifest.json). Old extracted-ZIP/independent-origin acceptance was not rerun for the revised package. Separate dependency-module failure recovery, physical devices, assistive technology, load/retention and human preference remain unverified.

The live in-app browser applied **Save & reload**, preserving Golfer C2B9, 25 coins and the unfinished 120-point/eight-ball basket. A visible pull-back drive reached Bluebell at 202 m for 200 points; the camera was back at the tee after landing. Navigating to capitalized `/Range` normalized to `/range`, displayed Meadow Range and retained 320 points/seven balls. Flight following is covered by the browser acceptance suite; this manual pass observed launch and the settled return, not an intermediate camera frame. The live range remains open.
