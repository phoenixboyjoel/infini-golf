# Requirement and acceptance matrix

Current user-directed additions and changed limits are recorded in [TOYBOX_EXPANSION.md](TOYBOX_EXPANSION.md), [DAILY_BUILDER_PLAYTEST.md](DAILY_BUILDER_PLAYTEST.md) and [EDITOR_PLACEMENT.md](EDITOR_PLACEMENT.md). The Daily Course now has four exclusive generated holes per UTC date, complete-run stroke/time ranking and an exact midnight cutoff. Creation now includes continuous one-undo paint gestures, placement previews and direct object dragging. The original milestone matrix below is retained as historical acceptance evidence; its single-hole Daily, tap-only painting, 24-hole/20-part counts and initial flat-board scope predate these updates.

Evidence date: 2026-09-22. Source: the user's pasted infini.golf master build prompt and original notes; attached reference images were inspected for visual direction. This matrix distinguishes implemented behavior, tests of real outcomes, and unavailable external evidence. `Passed` is scoped to the stated local environment; it does not mean production launch or every possible combination is verified.

## Original-note requirements

| Requirement | Implementation | Proof / journey | Status and boundary |
| --- | --- | --- | --- |
| All-device intent | Responsive `App`, `Editor`, `CourseScene`; touch/keyboard/numeric controls | Five viewports in Chromium and WebKit; actual touch and pinch tests | Implemented; physical iOS/Android and real-phone FPS not run |
| Simple golf; time/par | Shared Rapier simulation, 120 Hz, strokes/penalties/cup; local HUD and server timing class | 24 saved clears; two-engine golden equality; tutorial/bumper browser clears | Passed locally; human feel/pacing study not run |
| Creator editor | `Editor`, command-history model, local recovery; shared scene/data | Earn → place → save → clear → publish → second player | Passed; tap/cell painting rather than a freehand continuous brush |
| Development packs | `packages/content` five packs: 6+6+6+3+3 holes | Every hole has legal proof; all 20 mechanics represented | Passed structure/solvability; every hole has not been manually played for enjoyment |
| Play/create progression | Transactional grants, level unlocks, first clear/par/publication/other-player caps | Real rewards survive reload/restart; earned bumper and styles actually publish | Passed; modest guest abuse controls, no personhood guarantee |
| Roguelike run | Five-stage seeded branch manifest, stroke budget, eight perks, persisted resources | 100 manifests; actual win/loss; isolated perk replays; browser branch/perk/reload | Passed scoped tests; not every branch/perk combination |
| Asynchronous friends | Frozen 1–9 hole challenge, tokens, scorecards, rematch, friend/block records | Two independent browser identities finish three distinct holes and resume | Passed; no external invitation delivery/realtime multiplayer |
| Link/embed sharing | HTML metadata, schema SVGs, immutable URLs, compact click-to-play iframe | Reloaded shared link, second-player clear, local separate-host iframe | Passed locally; platform crawler SVG support and third-party cookie sites not run |
| Earned construction | 20 semantic parts; ownership validation for floor and placed objects | Locked imports/styles/editions reject; repaired owned version can publish | Passed; no client inventory grant |
| Cosmetic economy | 24 cosmetics across balls/trails/caddies/banners/finishes, earned-coin purchase/equip | Transactional purchase/equip tests; rendering uses equipped values | Passed API and connected rendering; each cosmetic variant not individually screenshot-tested |
| Brand-made courses | Ordinary creator route plus managed brief and verified self-service campaign | Full sample browser campaign/style/publication; API custom campaign import/launch | Passed local/test; no real brands contacted |
| Campaign engagement | Open/start/complete/reward/origin/published-placement events, real aggregate queries | API tests use real player outcomes; staff/draft/expedition exclusions | Passed scoped tests; no advertising impressions or fake seeded popularity |
| Managed/self-service routes | Organization review, briefs/quotes, campaign/content/payment state machines | Managed mobile form persists; self-service API workflow passes | Passed; real provider/org checks and staff form browser sweep unverified |
| Third-party geometry | Scoped tokens, bounded quarantined static GLB, actual vertex preview, staff catalog approval | Original48-triangle fixture plus invalid formats, limits, URLs and mechanic rejection | Passed API/validator/placement; imported mesh visual screenshot not run |
| Shiny serials | SQLite transactional series claims, unique serial/owner, reusable placement reference | Concurrent last-item claims; real browser claimed edition is published unchanged | Passed single SQLite instance; no distributed allocator tested |
| Origin inspection | Accessible part list, actual campaign details, earned style cards, edition history/tombstone | Inspect another course's style, follow source, earn/place/publish | Passed; selected public campaign/version is used rather than hardcoded counts |
| Reporting | Course/asset reports, reason/note, dedup/rate limits, status | Real API report/remove/direct-link rejection/appeal | Passed API; browser full staff moderation sweep not run |
| Trusted review | Server-assigned reviewer/staff, independent recommendations, staff decisions, audit | Self-review/unauthorized actions reject, milestone grants idempotent | Passed local policy; human review quality and public staffing not tested |

## Required acceptance journeys

| # | Result | Environment and actual evidence |
| --- | --- | --- |
| 1 | Passed | Chromium/WebKit visible tutorial → starter → Bank on It → bumper → placement → reload; `creator.spec.ts`, `game.spec.ts` |
| 2 | Passed | Save/exact creator clear/publish/copy/independent browser finish; real persisted second-player result. Chromium clipboard contents equal published URL; WebKit supports copied/manual selection fallback. `creator.spec.ts` |
| 3 | Passed | Edit invalidates proof; attempted publication returns422; old immutable link retains its hash. Browser and API assertions |
| 4 | Passed | Unowned mechanic/style/edition publication rejects; repair through owned equivalent. `server.test.ts`, `server-brand.test.ts`, editor validation and Style/Edition choices |
| 5 | Passed | Six Node/browser trace families exactly agree in Chromium153 and WebKit26.6; fixed-step batching/cadence tests. Not every OS/CPU tested |
| 6 | Passed | Max-speed rails/corners/wedges, fast cup rejection, water/portal reset and moving/switch gates in real simulation regressions; legal integer-circle quantization |
| 7 | Passed | Concurrent replay/reward/purchase/payment idempotency; browser offline completion survives reload, reconnects twice without duplicate grant. `recovery.spec.ts` |
| 8 | Passed | Simultaneous claims at supply edge return unique serials/no oversupply; placement references retain owner/serial. `server-brand.test.ts` |
| 9 | Passed | Real Chromium/WebKit sample campaign → style/edition → provenance → origin → editor → verified publish; API downstream attribution/analytics. `brand.spec.ts` |
| 10 | Passed | Source-version creator credit and edition ownership checked on remix; unowned edition cannot transfer, owned base replacement publishes. Brand/domain tests |
| 11 | Passed | Two browser identities complete 3 frozen distinct holes with [1,2,2] strokes, partial resume, consistent totals/winner and fresh rematch. `social.spec.ts`, persisted JSON |
| 12 | Passed | Server UTC boundary/archive/date-forgery/idempotent daily tests; browser daily vs archive attempt context. No client clock authority |
| 13 | Passed, scoped | Real five-stage win/loss and100 manifests; replay effects for power/sand/ice/shield/mulligan, reserve budget and ordinary isolation; phase is consumed transactionally once per run, bank/phase do not change physics. Browser covers route/perk/checkpoint refresh, not every perk's presentation |
| 14 | Passed | `npm run content:verify`:24/24 authored legal normal clears, zero penalties, all20 parts and24 cosmetics. All20 offered by editor;100 valid expedition seeds |
| 15 | Passed | Actual360px tap placement/select/rotate/delete/undo/save/Test/Aim/Shoot/verified clear/Return/Publish in Chromium and WebKit; persisted snapshot checked. Chromium CDP pinch adds no objects. `final-touch-results.json` |
| 16 | Passed, scoped | Distinct managed/self-service records, organization launch gate, labeled signed local checkout retry idempotency. Mobile managed UI tested; self-service transitions API-tested |
| 17 | Passed API journey | Actual original GLB imports/quarantines/reviews/approves, becomes campaign style and a validated placement; invalid formats/limits/external URI/behavior reject. Visual imported-mesh appearance not run |
| 18 | Passed API journey | Report → independent recommendation → staff removal → discovery/direct reward rejection → appeal/reinstatement/audit; self/unauthorized review fails |
| 19 | Passed | Independent cookies cannot read/mutate foreign private drafts/roles/inventory/campaigns/scores; private invitations enforce token and membership/block policy |
| 20 | Passed, scoped | SQLite close/reopen preserves proof/publication/second-user score; parallel revision conflict; expired session/ticket tests; browser failed offline draft save/reload/reconnect, offline replay, storage denial and idle-only service-worker update. Abrupt disk failure not tested |
| 21 | Passed locally | Reloadable direct version links, crawler HTML/SVG without JS, actual separate-host click-to-play iframe plus full-page identity link. Real third-party-cookie blocking/platform embed policies unverified |
| 22 | Passed scoped captures | Actual gameplay, aim, desktop/touch editor, rewards, provenance, challenge, expedition and brand captures; five viewport no-overflow/action checks in two engines. Physical-device visual review and formal screen-reader audit not run |

## Explicit boundaries and remaining work

Firefox launch is **blocked on this host**, before application execution, by `spawn UNKNOWN`; it is not counted as a passed engine. Playwright WebKit on Windows is not evidence of actual Safari/iOS support. Native packages, realtime play/chat/trading, arbitrary scripted mechanics, multi-plane courses, enterprise advertising and mass public scaling are intentionally outside scope.

Human opening-session timing, enjoyment of all24 holes, representative phone30-FPS performance, long-session memory/thermal measurements, external share crawlers, real email ownership/recovery, real payment/verification providers, and a browser sweep of all staff/import/moderation forms are **not run / not configured**. Do not describe those as verified or production-ready. See `QA_REPORT.md` for latest concrete pass reports and capture paths.
