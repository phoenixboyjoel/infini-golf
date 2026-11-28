# Hosting bug pass — 22 September 2026

Public site: **https://infinigolf.vercel.app**, final deployment `dpl_E1YbrfeWh7mxn1Xn7iJpJm3expV7`. Acceptance:183 passing local unit/domain checks,58 unique passing browser checks across Chromium and WebKit, plus separately measured PostgreSQL workflows. Exact scope, skips and artifact hashes are recorded in `BUILD_STATE.md`.

## Repairs

- Daily checkpoints block another shot while saving, but let the current ball keep rolling. A successful final queued checkpoint clears an earlier transient save error. Failed saves retain the putt and offer retry.
- Completed course scorecards wait for verification and local checkpoint storage before advancing. Play again clears the previous course scorecard. A failed completion has an inline retry; stroke-limit results also remain recoverable.
- Reset-only stroke-limit rounds now verify as unfinished attempts with zero reward. Empty/mulligan-only tapes and completed rounds with no retained shot remain refused.
- Creator undo/redo cancels unfinished placement state; imported drafts have their own history. Draft switching/publishing respect loading state. An online saved draft can leave the editor when browser recovery storage is unavailable.
- Windmill geometry now uses the same blade plane as collision. Existing immutable physics versions and original replay behavior remain unchanged.
- Concurrent profile equipment updates merge inside a transaction. Concurrent Daily/challenge/expedition starts share one open ticket.
- Moderating a future expedition hole cannot roll back the current clear. Removed choices remain unavailable, and another branch can still lead to the final reward.
- Report and review eligibility filters run before result limits. Public deployments disable development roles, test checkout and test-payment fulfillment.

## Hosting

The previous local SQLite server could not provide durable storage across Vercel instances. The API now supports awaited SQLite and pooled PostgreSQL through the same interface. Local player data remains untouched; production and preview use separate Neon branches. Cloud write transactions serialize through a database advisory lock, and queries sharing one connection run in order. Immutable snapshots, idempotent rewards, sessions and replay verification persist across application instances.

Vercel serves the static client plus a bundled Node.js API and replay worker. Private credentials, local saves, supplied reference material and test browser state are excluded from deployment. See `VERCEL_DEPLOYMENT.md` and `POSTGRES_STORAGE.md` for operation and evidence.

## Playability observations

A natural pointer drag cleared Hello, Cup on the public site in one stroke. The server verified the clear and saved 150 XP, 25 coins and the starter kit. Automated visible-control journeys cover separate side power, warning colors, cancellation, camera panning, creator placement/undo/import, four-hole Daily progression, compact links, course replay, shopping and the ramp/bridge/loop/cat/windmill examples.

These checks establish control behavior and solvability. They do not measure human enjoyment, long-term variety or perceived weekday difficulty. Physical phones, Safari hardware, screen readers, sustained concurrent traffic and backup restoration remain unverified. Payments and recovery email delivery are not connected, and no production moderation operator has been provisioned.

## Evidence handling

Earlier failures remain in the evidence folder. The initial hosting unit run contained two outdated synchronous assertions after database calls became asynchronous; both were corrected. The first Chromium cloud run passed 31 of 32 cases; its restart test read the URL before the server response, and the corrected test passed separately. Do not report that first run as wholly green.

WebKit exposed the real reset-only DNF rejection, which is repaired and passes in both engines on the final preview. A separate course-code case left its input empty after automation fill; the unchanged scenario passed twice on immediate recheck. The final test asserts the field value and passes on both engines. An overlapping-cup test fixture was replaced with a real spinner-induced shotless completion before the final unit run. The latest-outcome browser ledger preserves these first-run reports.

Automatic approval review blocked starting a separate local QA server, both with fixtures enabled and with them disabled, giving only a policy rejection. Browser acceptance therefore uses isolated, protected Vercel previews with a separate test database. This did not require resetting the real local save or disabling preview protection.
