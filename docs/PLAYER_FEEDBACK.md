# Player feedback

The primary navigation opens `/feedback`. Players choose Glitch, Idea, Tip or Other, add a subject and message, and optionally include a course code/link and browser/device. Submission returns an immediate receipt. The player's private message history shows status and subsequent studio replies. Replies stay in the game; this feature does not send email or use an AI service.

Guests can submit and read replies using their current browser session. Creating an account preserves that guest's feedback; signing in to a different existing account switches to that account's history. There is no public feedback feed.

The guest note now has separate **Keep my progress** and **Sign in** entry buttons, opening distinct signup and sign-in forms. See [ACCOUNT_ACCESS.md](ACCOUNT_ACCESS.md) for the subsequent account access release and evidence.

## Administration

The portal is available directly at `https://infini.golf/admin/feedback`. It has no public navigation entry. Staff can search the inbox, filter by category/status, read full messages, reply, and mark items New, Reviewing, Planned or Resolved. Sign out ends the current session.

Every admin API independently requires a session for a user whose stored role is `staff`, with a registered email and password hash. A hidden URL and the client-side role check are not security boundaries. Ordinary players, reviewers and guest staff identities are denied. Staff is the existing studio administrator role and also carries existing moderation powers.

The server returns private/no-store API responses and noindex headers for admin endpoints/pages. Neither player nor staff feedback API responses are stored by the service worker. User text is rendered as text, not executable HTML; course links are stored as context, never fetched by the server. New feedback is limited to five messages per user per hour and twenty per day, in addition to existing shared request rate limits. These are basic abuse controls, not comprehensive bot protection.

`tools/grant-staff.mjs` checks an exact registered email and display name before changing a role. It defaults to a dry run; `--apply` records the role change and an audit entry transactionally. Load the intended private database environment explicitly. Never grant staff by display name alone or expose provisioning as a public endpoint.

## Storage and API

Non-destructive SQLite migration6 and PostgreSQL incremental migration2 (application schema6) add `feedback` and `feedback_replies`. Existing users, rewards, published snapshots and saves are retained. Submission keys are unique per player, and reply keys per staff author; changed content under a reused key returns409. Replies and status changes are audited.

| Endpoint | Access / behavior |
| --- | --- |
| `GET /api/feedback` | Current player's paginated history |
| `POST /api/feedback` | Validated submission and immediate receipt |
| `GET /api/feedback/:id` | Owner only; other players receive404 |
| `GET /api/admin/feedback` | Registered staff; search and filters before pagination |
| `GET /api/admin/feedback/:id` | Registered staff; full thread and author name |
| `POST /api/admin/feedback/:id/replies` | Registered staff; private reply, safe to retry |
| `PATCH /api/admin/feedback/:id` | Registered staff; status change |

Subject3–120 characters, message/reply1–4000, optional course/device fields up to300. Pagination defaults to20 and caps at50. No attachment uploads or email notifications are included. Existing account password recovery remains unavailable.

## Release evidence

- Live at **https://infini.golf**. Production `dpl_6fBowQRJ2CMSBDSJXtg2EvUJoMCN`, immutable URL `https://infinigolf-r6aino5uk-joel-zacharys-projects.vercel.app`. Final protected preview `dpl_ECJ8Sm8fVNqxzKUk2t32EopRHTDT`, `https://infinigolf-2xju3wgss-joel-zacharys-projects.vercel.app`.
- Client `index-BLkOSgSN.js`; build/typecheck and Vercel packaging pass. Exact output hashes: `evidence/feedback-build-manifest.json`.
- PhoenixBoyJoel’s existing registered account was matched to the email supplied by the owner, granted the existing staff role transactionally with an audit entry, and reread to confirm. No password or session was created for that production account.
- **191 existing regression tests passed;9 cloud-gated skipped**, `evidence/feedback-regression-unit-results.json`. Separately, the focused feedback/page suite passed **11/11**, including two real PostgreSQL tests for incremental migration, preserved user/snapshot data, cross-pool retries, replies and restart persistence (`evidence/feedback-cloud-results.json`). Earlier focused SQLite8/8 and integration6/6 results overlap these and are not added to the totals.
- **14/14 final browser checks passed** across Chromium/WebKit: submission/history/reload,360px lost-response retry preserving fields and storing one row, cross-player privacy, guest/registered nonstaff denial, staff sign-in/reply/status/sign-out, navigation at360/768/900/1024/1366px with browser history, and existing mobile aiming/WebGL fallback clears. Reports: `evidence/feedback-final-preview-results.json`, `evidence/feedback-game-regression-results.json`; consolidated ledger `evidence/feedback-acceptance-ledger.json`. Test submissions and replies were confined to the separate protected validation database.
- Retained initial failures: Playwright rejected trace configuration inside a describe group, and exact text-label selectors included nested select/textarea content. These were test harness/selector failures; corrected role-based selectors passed. During code review, empty category/status query parameters, receipt reference text, and search length were corrected. Tablet navigation received a wrap rule; previous receipts clear when a new submission starts.
- Live checks confirm the current client on homepage, feedback and admin routes, PostgreSQL/schema6, anonymous admin401, guest admin403, and an empty private history for a fresh guest (`evidence/feedback-production-smoke.json`). No real player received an acceptance-test reply.
- Immediately after release, error-level logs contained a PostgreSQL driver's future SSL-mode warning on a successful200 page request. No500 response was observed in this smoke check. Sustained production load, physical phones and assistive technology remain unverified. The real owner’s interactive password sign-in has not been exercised; the equivalent authorized staff journey was tested with a separate preview account.
- Existing installed/cached clients may need **Play → Save & reload** to receive the new navigation. Replies appear in the Player Feedback page; players can use Refresh to check for them. Email delivery and automatic troubleshooting replies are intentionally absent.
