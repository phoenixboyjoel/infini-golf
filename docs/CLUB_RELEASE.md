# Infinigolf Club and approved artwork

Released to **https://infini.golf/club** on 23 September 2026 (studio local date). Production `dpl_AaJz4KxvvnYH8syEVmNcWqP86umu`, immutable URL `https://infinigolf-r8kpdblmy-joel-zacharys-projects.vercel.app`. Final protected preview `dpl_GavkkjUHee4TnzLA9gFzanuYBFWU`, `https://infinigolf-996yzc1c5-joel-zacharys-projects.vercel.app`. Main client `index-BNXi3wEz.js`, application schema7.

## Behavior and boundary

`/club` provides one shared public conversation. Guests can read; registered accounts can post plain-text messages up to 500 characters. Messages are public to Club readers, not private feedback or direct messages. Player Feedback keeps its separate private workflow. Club follows Player Feedback in the main navigation; Friends and Player Feedback remain adjacent. `/admin/club` is a direct staff route and has no public navigation entry.

Players can remove their own messages, mute/unmute another player for their own feed, and report spam, harassment, unsafe content or other concerns. Authorized registered staff can remove messages, resolve/reopen reports and apply or lift 24-hour/seven-day posting restrictions. Restrictions do not remove the affected player's ability to read, report, mute or remove their own messages. Backend authorization is required for every staff action; a hidden route is not an authorization mechanism.

The three owner-approved original PNG masters are copied byte-for-byte into the public art directory: landscape 1672 × 941, portrait 1024 × 1536 and square 1254 × 1254. The homepage and home/Club invitation metadata use the landscape image. The Club uses portrait artwork on wide screens and square artwork at narrower widths; phone artwork expands below the conversation. Browser checks verify actual decoded dimensions and responsive image selection. Desktop hub, desktop lounge and mobile lounge screenshots were visually reviewed. Production checks compare all three served files with their local originals. Exact publisher-size derivatives remain separate unfinished work; no image resizing or conversion occurred.

Chat uses durable shared storage, with the latest80 visible messages and recent check-ins from the last90 seconds. Visible connected tabs refresh every5 seconds and heartbeat every30 seconds. Hidden tabs pause polling. Failed sends retain their draft and retry key; they do not send automatically after reconnection. Switching accounts in another tab freezes stale Club controls and leaves the draft copyable until explicit reload. Drafts are not stored across navigation or reload. The global update/reload banner is hidden in Club and moderation so it cannot imply that an unsent draft was saved.

## API and access

All paths below are under `/api`; successful mutations return200. Guest reads require the normal session cookie. Posting and safety actions require a registered account; moderation also requires the existing staff role. Responses are private/no-store. Public feeds expose player names and identifiers, not email addresses or account roles.

| Route | Behavior |
| --- | --- |
| `GET /club` | `ClubFeed`: viewer ID, messages, people, this reader's muted players, server time, posting permission and restriction expiry. Guests read with `canPost:false`. |
| `POST /club/messages` | `{idempotencyKey,message}`; trimmed plain text 1–500 characters; returns the saved `ClubMessage`. |
| `DELETE /club/messages/:id` | Own author or registered staff; removed messages disappear from the public feed. Retrying creation for a removed message returns 410. |
| `POST /club/presence`, `DELETE /club/presence` | Presence heartbeat/leave. Restricted accounts cannot heartbeat. |
| `POST /club/mutes` | `{userId,muted}`; private feed preference, not global removal. |
| `POST /club/reports` | `{messageId,reason}`; repeated same report is idempotent, changed reason conflicts. |
| `GET /admin/club` | Staff reports filtered by status and page, with current restrictions. |
| `PATCH /admin/club/reports/:id` | `{status:'open'|'resolved'}`. |
| `POST /admin/club/restrictions` | `{userId,hours:24|168|0,reason}`; zero lifts a restriction. |

Transactional backend tests cover rate quotas, idempotency, authorization and restriction checks. Posting allows one message per3 seconds and at most20 per minute, including removed messages. Reports allow5 per minute and20 per day. A person can mute up to100 players. Removed messages remain available to staff in report snapshots. SQLite migration7 and PostgreSQL migration3 add Club tables without rewriting player progress, published versions or feedback.

The UI sends its current viewer ID in `x-club-viewer`. If another tab changes the session cookie, stale requests receive 409 and require explicit reload before continuing. A retained draft must never be sent as the newly signed-in person.

## Executed browser acceptance

`tests/e2e/club.spec.ts` is restricted to an explicitly enabled protected validation preview (`E2E_CLUB_WRITES=1`). Each journey starts with an isolated game identity. Second browser contexts inherit only the preview host's bypass cookie, never another player's session or local storage. Traces are disabled; registered staff credentials are supplied privately through the existing preview fixture environment and are not copied into artifacts. Tests do not provision roles or write production chat.

Eight Club journeys passed in Chromium and WebKit,16 unique cases:

1. Guest read-only access, public navigation order, 360px bounds, separate account-entry forms and staff API denial; original homepage art loads.
2. Two disposable accounts created through visible forms exchange real messages, render HTML-like text literally, reload and remove an own message.
3. Empty/length boundaries, pending send state and a lost-response retry that keeps the same key and stores one message.
4. Report/mute/unmute through visible controls, with the preference isolated to its reader.
5. Offline draft retained without automatic sending after reconnection; a real cookie identity change refuses a stale send and requires reload.
6. Hidden-document polling pauses, then resumes when visible.
7. Registered preview staff remove a reported message, resolve the report, restrict/lift posting and lose access after sign-out.
8. Decoded portrait/square responsive artwork and landscape invitation preview with the `/club` deep link.

Existing hub/navigation/sharing checks passed8/8, and focused driving-range entry/recovery/mobile checks passed4/4 on the same final preview: **28 unique browser cases passed** across the current release ledger. The ledger records the latest executed outcome per case and keeps earlier failure reports; it does not claim one uninterrupted all-green run.

## Evidence and release status

- TypeScript, Vite web/portal builds and API/replay-worker packaging passed. Hashes: `evidence/club-build-manifest.json`.
- Broad unit run: **231 passed,13 cloud-gated skipped**,244 total; `evidence/club-all-unit-results.json`. Club local suite:11/11. All13 cloud-gated cases passed separately against actual PostgreSQL:2 Club,2 feedback and9 adapter/domain cases. Reports and cleanup audits are `club-cloud-*`, `club-feedback-cloud-*`, and `club-schema7-domain-cloud-*`; disposable schemas were removed.
- Browser reports: `evidence/club-*-browser-results.json`; consolidated `evidence/club-acceptance-ledger.json`; screenshots in `evidence/club-visuals/`.
- An initial browser run found a real400 error on message deletion because the shared client set JSON Content-Type with an empty DELETE body. Club and admin request helpers now supply an empty JSON object; own removal, staff removal and presence leave share that repair. The corrected hosted journeys passed.
- Two harness issues were retained and corrected: Playwright requires the screenshot policy at file level, and the staff restoration test needed to respect the genuine three-second posting quota. Artwork checks now await image decoding before screenshots instead of only reading dimensions from a partial PNG load.
- Production smoke passed **37 route/API/image/asset checks**, durable PostgreSQL/schema7, guest read-only Club, anonymous401/guest403 moderation access, current assets, artwork byte identity, canonical links, existing aliases and unchanged portal files. See `evidence/club-production-smoke.json`. Production chat was not populated with test conversations; account/role and feedback data were preserved.
- Live in-app browser applied Save & reload and retained Golfer C2B9/25coins plus the saved60-point/9-ball range basket. The new top-bar Club tab opened the empty public lounge, and Share Club showed `https://infini.golf/club`. This live check used guest reading only; registered conversation and moderation writes were tested on the protected preview. Existing cached clients can update from Play → Save & reload.

## Remaining limits

Automated preview messages and synthetic connectivity/visibility faults do not establish human moderation response times, abuse resistance at production scale, physical-device behavior, accessibility with actual assistive technology, or publisher-platform acceptance. Native share sheets and real social scrapers remain unverified. The Club is a public text lounge, not a walkable avatar space or private messaging system. No external social posting, publisher submission, outreach or production role change occurred.
