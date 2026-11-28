# Windmill Welcome — targeted difficulty adjustment, 28 September 2026

Play the revised course: **https://infini.golf/PGWXMS5** (version 2).
The original **https://infini.golf/5A4EVJG** still resolves to version 1 and
offers **Play updated course** after loading the current app.

The owner clarified that the difficulty complaint referred specifically to
the windmill level. We targeted Windmill Welcome, the course at the link used
in this conversation. The first windmill lesson previously required passage
through a timed gate. It now offers a relaxed three-putt route around the
fence, while retaining the mill as a timed shortcut.

## Changes and measurements

- Passage width increases from 1.8 to 2.4 m, with matching adjoining fences.
- The lower fence ends at y=9 instead of meeting the boundary, leaving a
  roughly 2 m route around it. Its center is (6, 8.2), length 1.6 m.
- The description explains both routes. Tee, cup, par 3, rewards, surfaces
  and the other 34 current snapshots are unchanged. The already-slow sails
  retain their speed and timing; global physics is unchanged.
- A real three-putt route uses approximately 28%, 39%, 36% power with no
  blade/rail contacts or penalties. Its complete legal replay is stored in
  `packages/content/src/windmill-welcome-safe.json` and verified by the content
  tool. The previous two-putt authored proof remains valid on both versions;
  it includes a blade rebound and is not the evidence for the relaxed route.
- All 120 tested combinations of waits between the three relaxed putts clear.
  For each of the first two setup shots, independently varying aim by ±2° and
  power by ±4 points leaves all 25 samples within 1.25 m of the intended stop,
  without blade/rail contact or penalties. All 25 second shots stop beyond
  the fence. These finite samples do not guarantee every imperfect round.
- A separate aperture probe, with identical temporary tee positions on each
  version, improves clean passage from 15/25 to 21/25 lateral starts. It
  measures clearance, not hole completion. The sampled timing window is
  unchanged. [Recommendation](evidence/windmill-welcome-recommendation.json),
  [methods and full tolerance results](evidence/windmill-welcome-tolerances.json).

## Preservation and validation

The exact original snapshot/proof lives in `windmill-welcome-archive.json`.
Archive totals are now 33 ig2 snapshots; all 35 current, 33 archived ig2 and
24 legacy cg1 clears verify, together with two dry waterfall alternatives and
the new relaxed windmill route. Hash checks preserve all prior snapshots and
proofs and prove that only Windmill Welcome changed in this follow-up.

- Build and TypeScript checks passed. **417 local tests passed**, 16 gated
  cloud skips. All 17 golden traces unchanged. Full report:
  `evidence/windmill-welcome-full-tests.json`.
- **Four Chromium/WebKit browser journeys passed**: old-code → explicit v2
  upgrade → real three-putt server-verified clear → windmill entitlement;
  360 px Canvas fallback → rotation → real clear. Screenshots inspected in
  `evidence/windmill-welcome-visuals`. Ledger:
  `evidence/windmill-welcome-acceptance-ledger.json`.
- The initial browser test runner stopped before running cases because the
  new JSON replay import lacked Node's import attribute. That test import was
  corrected; the initial runner report and passing report are retained.
- **74 production HTTP checks passed**, including exact deployed web/portal
  bytes, original/current snapshots, old/new compact links, health and aliases.
  `evidence/windmill-welcome-production-smoke.json`.

Accepted preview `dpl_4cctVaXQRAsBtFnUBTY3pZeegis1` at
https://infinigolf-cz6zlpyhn-joel-zacharys-projects.vercel.app; production
`dpl_8gT1A1RrNsTouxuusWYkoojhWAxa` at
https://infinigolf-5hgy50np0-joel-zacharys-projects.vercel.app, aliased to
https://infini.golf. Same prebuilt output; client `index-BWOTazS5.js`.
Artifact hashes: `evidence/windmill-welcome-build-manifest.json`.

Schema 8/PostgreSQL migration 4 and the local player database are unchanged.
The old local API was not restarted. Preview play used isolated test accounts;
no competitive production round was submitted. Original user tabs were kept.
Standalone still uses its 23 original layouts; its rebuilt ZIP contains ten
files, 1,215,435 bytes, SHA256
`481e7aa1dbcb80d432695e2dfe03b3c614bf3bef4ebe0a52fa98440311b10da3`.
The private source backup is refreshed and checked to exclude local databases,
environment secrets and preview authentication data.

Human retesting is still needed to establish whether the playtester finds
this version comfortable. Physical phones, Firefox, assistive technology and
sustained performance were not tested in this targeted pass.
