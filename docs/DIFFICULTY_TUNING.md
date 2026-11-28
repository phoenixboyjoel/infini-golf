# Small upper-end difficulty adjustment — 28 September 2026

The playtest feedback was general: the game now felt too hard, without a named course. We assessed 13 advanced or later holes and adjusted four specific constraints. This is a limited recovery/timing pass. The first six starter holes, putting physics, cup capture, rewards, pars, course order and the other 31 current snapshots remain unchanged.

## Changes

| Hole | Published revision | Small adjustment | Observed effect |
| --- | --- | --- | --- |
| Crooked Mill | 1 → 2 | Gate opening 1.6 → 1.9 m; medium → slow sails; adjoining fence ends follow the wider opening | Successful launch window approximately 400 → 650 ms in the sampled delay sweep; 31 → 39 of 120 launches clear |
| Cascade Crossing | 1 → 2 | Two water cells along the near pool edge become fairway, leaving a dry recovery strip; the remaining pool stays | Opening-shot sample penalties 11/25 → 0/25 |
| Waterfall Finale | 1 → 2 | Three water cells on the pond's upper edge become fairway; the lower pond remains | Second-shot sample penalties 10/25 → 0/25; the four-shot authored route and both currents remain |
| Skybridge | 1 → 2 | Far boundary rail is placed at its terrace's actual 1.5 m height | Sample falls 12/25 → 5/25; nearby successful stops 13/25 → 20/25; the jump, landing and return ramp remain |

The dry strips give missed approaches another putt from where they stop instead of a penalty/reset. They do not make the tested approaches more precise: Cascade's stops within 1.25 m of the reference target stay at 1/25, and the Finale's stay at 13/25. Players still need to recover their line. Crooked Mill's aggressive two-shot bank remains sensitive to aim and power; the change gives players more time to enter its gate.

Millpond Steps, Timing Is Everything, the later portal/switch layouts, loop, cat meadow and beginner holes were inspected but left unchanged. Timing Is Everything already had 22/25 nearby recoveries in the local grid, so changing its bars was not supported by this evidence. Millpond's measured misses caused no penalties. A wider Crooked Mill gate alone did not improve the sampled timing outcomes; the slower sails supplied the useful extra time.

## Measurement method

For each authored shot, the assessment reproduced its exact published replay prefix, then independently varied angle by −2°, −1°, 0°, +1°, +2° and power by −4, −2, 0, +2, +4 percentage points. Each of the 25 samples ran to rest with the normal deterministic simulation. A nearby recovery means zero penalties and a final position within 1.25 m of the original nominal stop. Later shots begin from their original exact prefix, so these are independent local errors rather than compounding whole-round estimates.

Crooked Mill additionally launches its second authored shot every 50 ms over a six-second interval: 120 real simulation attempts. The longest contiguous successful sample sequence expands from eight to thirteen samples. The quoted 400/650 ms windows are sampled approximations, not analytic boundaries or measured human reaction thresholds.

- [Initial 13-hole assessment](evidence/difficulty-tuning-assessment.json)
- [Candidate comparisons, including rejected adjustments](evidence/difficulty-tuning-candidates.json)
- [Final before/after recovery, timing and proof results](evidence/difficulty-tuning-comparison.json)

## Published history and verification

The three original Classic Gardens snapshots and their exact command proofs are appended through `upper-difficulty-archive.json`. Skybridge version 1 already exists in the original archive. The original archive files are untouched. The archive now contains 32 unique hole IDs/versions; the current catalog still contains 35 holes. Each changed hole increments only its version. The unchanged command streams also clear the new versions, so `solutions.json` did not require editing.

SHA256 checks against the [pre-edit manifest](evidence/difficulty-tuning-before-hashes.json) verify that every one of the 35 preceding snapshots and proofs is still available byte-for-byte after JSON serialization, either current or archived. The four new proofs finish in the same 1/2/2/4 strokes, without penalties, and at or below the original pars. Old links retain their original constraints. The two dry waterfall alternative proofs remain valid.

- **46 focused tests passed** across content difficulty, Classic Gardens, general simulation, expansion mechanics and golden replay tests. [Report](evidence/difficulty-tuning-tests.json)
- All **17 original full-state golden traces** and their intermediate checkpoints remain unchanged.
- Content verification passed **35 current +32 archived ig2 +24 cg1 proofs**, plus the two dry alternatives.
- Full TypeScript checking passed.

One existing mechanic assertion initially expected the Crooked Mill proof to collide with a blade. With the slower gate it now crosses cleanly while open. The test now verifies that actual plane crossing and still verifies the downstream bumper interaction; no physics change or proof substitution was used to satisfy it.

This evidence measures selected local tolerances and recovery costs. Human enjoyment, player completion rates, the minimum possible strokes and whether the original playtester finds the change sufficient remain unmeasured. Browser presentation, old-link routing and server deployment checks belong to the integrated release pass. No local player database was opened or changed, and no local API was restarted.
