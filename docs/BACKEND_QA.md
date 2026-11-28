# Backend and studio verification

Evidence collected 2026-09-22 on Windows, Node 24, Fastify 5, SQLite with WAL, and the pinned shared Rapier simulation. No public deployment or paid service was used.

Latest commands:

```text
npx vitest run tests/server-reliability.test.ts tests/server-domain.test.ts tests/server.test.ts tests/server-brand.test.ts
41 tests passed in 4 files; 2.95 seconds (20:45:59 local session timestamp).
npx tsc --noEmit
Passed.
```

## Verified domain journeys

| Behavior | Evidence |
| --- | --- |
| Tutorial clear, starter kit, Bank on It bumper, actual placement, exact creator clear, publication, independent player result | `tests/server.test.ts`, real replay worker and two independent cookies |
| Persistence after process-level DB close/reopen | `tests/server-reliability.test.ts`: earned XP/coins/bumper, private draft/proof, immutable publication, and another player's verified result survive reopening a file-backed SQLite database |
| Draft concurrency and stale proof | Parallel writes from revision 1 produce exactly one revision 2 and one 409; an earlier ticket cannot clear the edited draft |
| Immutable links and course manifests | SQLite triggers block snapshot mutation; ordered three-hole courses retain old order/version; unauthorized component ownership rejected |
| First-clear/offline idempotency | Concurrent identical offline deliveries produce one attempt and one first XP/coin/entitlement grant; different retry payloads reject; concurrent ticket completion also creates one result |
| Purchases and publication caps | Concurrent cosmetic purchase charges once; unowned equip fails; only first three distinct verified publications award creator XP |
| Authentication and expired sessions | Account upgrade preserves guest identity/inventory; scrypt sign-in restores it; origin forgery and role assignment reject; expired session writes reject; public catalog/discovery cannot issue competing guest cookies |
| Ticket expiry | An expired connected ticket rejects; its legal replay can be saved through the separate offline timing class |
| Removed content | Removed official content vanishes from catalog/discovery, direct-link reward play fails, removal during replay verification prevents reward commit, removed course components block the course |
| Three-hole asynchronous challenge | Two users accept and finish frozen versions, partial next-hole state persists, duplicate stage play rejects, exact stroke/time ties draw, rematch creates a new invitation |
| Daily authority | Selection and archive use server UTC; future date selection and client timing claims reject; daily reward retries grant once; a completion crossing midnight retains ordinary first-clear rewards but cannot claim yesterday's daily bonus |
| Expedition manifests and complete runs | 100 deterministic valid five-stage/two-choice manifests; real seeded five-stage win and repeat win with one daily reward; losing run consumes budget and cannot continue |
| Expedition resource isolation | Persisted server-owned checkpoints isolate shield/mulligan tests; shield consumption survives stage transitions, the next water penalty returns, consumed mulligan cannot be used again, ordinary mulligan replay rejects |
| Other expedition perks | Actual legal solutions with power, ice brake, and sand saver verify server-side; bank/phase authorized runs remain separate from ordinary scores; reserve choice adds exactly three remaining strokes |
| Replay capacity | One worker, eight pending jobs, bounded timeout; overload returns 503 while health stays responsive; zero-shot clears, excess power, malformed commands and forged score fields reject |
| Abandonment race | Abandon while the replay worker verifies cannot resurrect the run or commit a stage; fresh mode membership/checkpoint checks run inside the completion transaction |
| Brand/moderation tests | `tests/server-brand.test.ts`: campaign base styles and serial caps, simultaneous claims, scoped import/quarantine/approval, signed idempotent test payment, staff-only verification, reporting/recommendation/removal/appeal, and fixture access boundaries |
| Metadata and previews | Real HTML Open Graph metadata and SVG based on persisted hole geometry; static font MIME and hashed-asset cache behavior implemented |

The API always verifies commands using the real shared simulation. Tests do not submit a trusted final score. Specific resource tests use explicit persisted server checkpoints to isolate a perk; they are not presented as proof of all possible random run combinations. Separate normal generated-run tests finish all five real stages.

## Browser studio check

Used the in-app Chromium browser against local development and the served build. Inspected campaign cards at desktop and 390 × 844. Mobile DOM reported `clientWidth = scrollWidth = 390`. Created `Studio UI QA`, requested verification, and submitted the managed brief `A tiny origami garden` with clearly labeled local QA contact text. Both persisted and appeared again when opening the served app. No external message was sent.

`docs/evidence/brand-cards-desktop.png` is a correct inspected campaign capture. In-app browser full-page captures with viewport overrides produced stitching/scale artifacts; use the lead's Playwright captures for final mobile presentation evidence. The misleading pre-refresh studio capture was replaced. The replacement is explicitly named `brand-studio-mobile-browser-artifact.png` because it still has browser-tool stitching artifacts and should not be used as final visual evidence.

Follow-up browser acceptance is recorded in [BRAND_BROWSER_QA.md](BRAND_BROWSER_QA.md): Chromium and WebKit both passed the complete three-hole Cloudberry reward, edition provenance, origin return, earned-style editor placement, exact creator clear and publication. Both also passed the 390 px organization/managed-brief reload check. The clean `chromium-brand-studio-mobile.png` and `webkit-brand-studio-mobile.png` supersede the excluded in-app capture. This run reports 4 passes and 2 explicit staff-fixture skips.

## Not verified by this pass

- Physical phone/tablet performance, Safari/iOS, public hosting, external social preview acceptance, real payment processing, email verification/recovery, or multi-instance abuse controls.
- Every studio staff/import/payment form through the browser; those state machines have API tests. The managed brief and organization request were exercised through real browser controls.
- Bank-preview length and gate-phase UI appearance/one-use interaction. Bank and phase are physics-neutral perks; backend isolation tests do not establish the client presentation behavior.
- Browser IndexedDB outbox lifecycle or a service-worker update during an attempt. API duplicate delivery is covered; lead owns browser recovery tests.
- Long-running database performance or process termination during an actual filesystem write. Restart checks use orderly server close and reopen.
