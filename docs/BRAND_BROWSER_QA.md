# Brand browser acceptance

Local served build at `http://127.0.0.1:3100`, 2026-09-22 UTC. Tests use fresh browser contexts and visible controls for every mutation. Read-only API checks compare the displayed rewards and published object with persisted data. No public deployment, external contact, or real payment occurs.

## infini.golf staff and moderation follow-up

The renamed build (`index-BTzIInl_.js`) passed **4/4 tests with no skips or retries** across Chromium and WebKit in 206.5 seconds. This run used the isolated `data/infini-review-qa.sqlite` database and explicitly enabled local staff/reviewer fixtures on the same local port. It did not modify the preserved production player database. The machine-readable report is [staff-review-results.json](evidence/staff-review-results.json).

Each engine completed these visible UI journeys:

- Imported the original fixture cap, inspected its quarantine preview and triangle count, approved it, found the resulting catalog style in the builder, and returned to the original player identity. This proves catalog listing; it does not prove owned placement of that imported style because the local staff fixture does not own the sample organization.
- Created, cleared and published a new green; a separate player reported it. A reviewer recommended removal without removing access. Staff removed it, and independent reads confirmed direct access returned 410 and discovery excluded it. The creator appealed, staff reinstated it, and the separate player then completed a verified clear of the restored green. Audit records matched the report, recommendation and resolution.

Every workflow mutation used a visible form or button, including fixture entry. API requests only read persisted state. The tests do not inject scores, edit cookies or write the database. Screenshots are direct browser captures, without compositing.

| Capture | Actual state |
| --- | --- |
| [Quarantined cap](evidence/chromium-brand-import-quarantined.png) | Imported geometry awaiting approval |
| [Reviewer recommendation](evidence/chromium-moderation-recommendation.png) | Reviewed report; course remains playable |
| [Creator removal notice](evidence/chromium-moderation-creator-removal.png) | Staff removal and creator appeal form |
| [Appeal review](evidence/chromium-moderation-appeal-review.png) | Pending creator appeal and staff decision form |
| [Restored clear](evidence/chromium-moderation-restored-clear.png) | Independent player completes the reinstated green |

The same five captures are also available with the `webkit-` prefix. The WebKit restored-clear and removal screenshots were inspected as well as the Chromium review states. Separate server regressions cover concurrent replay identity, independent removal holds, appeal authority and persistent mode recovery; this browser sweep follows one report and appeal per green.

```powershell
$env:PLAYWRIGHT_JSON_OUTPUT_FILE='docs/evidence/staff-review-results.json'
npx playwright test tests/e2e/moderation.spec.ts tests/e2e/brand.spec.ts --grep='independent report|explicit local staff' --project=chromium --project=webkit --workers=1 --output=test-results-staff-review --reporter=list,json
```

## Final earned-collection follow-up

The updated production build (`index-rsHLUEJa.js`) passed the extended Chromium campaign/publication test: **1 passed in 42.2 seconds**. The preserved earlier cross-engine run below covers the preceding build. The new earned-collection component has not been rerun in WebKit or Firefox.

After earning and claiming the cap, the test opens **Collection → Styles & shop**, checks its real ownership, sample attribution, three-hole progress and mechanic preview, and captures the earned section at desktop and 390 px viewport widths. **Build with this style** then opens the editor; placing a bumper yields `cloudberry-cap` in its selected Style control. The existing numbered provenance, origin return, edition placement, creator clear and immutable publication checks also pass in this same run. Exactly one additional edition was claimed.

- [Earned collection, desktop](evidence/chromium-earned-styles-desktop.png)
- [Earned collection, mobile](evidence/chromium-earned-styles-mobile.png)
- [Final machine-readable report](evidence/brand-browser-final-results.json)

Both new images are direct screenshots of the rendered earned-style section. The 390 px page had no horizontal overflow. TypeScript checking also passed after extending the test.

```powershell
$env:PLAYWRIGHT_JSON_OUTPUT_FILE='docs/evidence/brand-browser-final-results.json'
npx playwright test tests/e2e/brand.spec.ts --project=chromium --grep='sample pack clears' --output=test-results-brand-final --reporter=list,json
```

`tests/e2e/brand.spec.ts` enters the authored solution vectors through the ordinary accessible angle and power fields, waits for the ball to stop between shots, and waits for server verification. It does not inject a completed score or invoke replay submission directly.

## Earlier cross-engine journey

Chromium and WebKit each passed the full campaign/publication journey and mobile studio persistence check: **4 passed, 2 explicitly skipped, 1.6 minutes**. Both skips are the optional staff import journey because this server disables development identities. The machine-readable report is [brand-browser-results.json](evidence/brand-browser-results.json).

- Completed Hello, Cup for the starter kit, then Cap Hop, Bottle Line, and Fizz Finale at par or better through campaign cards.
- Observed per-hole campaign progress, reusable Cloudberry bottle-cap ownership, and a finite numbered edition claim.
- Inspected the real acquisition dialog: owner, serial/cap, acquisition time and version, attribution, and source hole. Followed its origin button back to Cap Hop.
- Used **Build with your reward**, placed the earned style, selected its owned edition, saved, completed a creator test, and published. The immutable server snapshot contains the same style and edition IDs. The JSON reporter attachment records the published hash and local share URL.
- At a 390 × 844 viewport, created a separate organization, requested verification, and saved a managed brief. The records persisted through page reload. Document width remained 390 pixels; no horizontal overflow was detected.

## Evidence

| Capture | Actual state |
| --- | --- |
| [Campaign reward](evidence/chromium-brand-reward.png) | Three verified clears, reusable style, owned edition |
| [Provenance](evidence/chromium-brand-provenance.png) | Numbered ownership and acquisition record |
| [Published style](evidence/chromium-brand-style-published.png) | Successful creator publication containing the earned edition |
| [Mobile studio](evidence/chromium-brand-studio-mobile.png) | Saved organization and managed brief at 390 px width |

The same four captures are also available with the `webkit-` prefix. Chromium's full journey took 43.7 seconds; WebKit's took 38.0 seconds. The mobile checks took 3.7 and 4.2 seconds, respectively.

These are direct Playwright browser screenshots, without stitching or compositing. The earlier `brand-studio-mobile-browser-artifact.png` is an excluded in-app-browser capture with scaling artifacts; it is not acceptance evidence.

Command (PowerShell):

```powershell
$env:PLAYWRIGHT_JSON_OUTPUT_FILE='docs/evidence/brand-browser-results.json'
npx playwright test tests/e2e/brand.spec.ts --project=chromium --project=webkit --output=test-results-brand --reporter=list,json
```

## Limits

These passes do not establish physical-device touch behavior, production Safari/iOS compatibility, the second sample pack's browser clear, sold-out browser presentation, managed delivery fulfillment, staff organization-verification/payment forms, or owned placement of a newly imported style. The later isolated fixture run verifies import and moderation/appeal UI; fixture controls remain disabled in the ordinary player configuration. Firefox was not retried because the lead had already identified its local browser-launch blocker. No real card payment or external message was made.
