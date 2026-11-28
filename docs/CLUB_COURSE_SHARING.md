# Club course sharing

Released 23 September 2026 (studio local date) to **https://infini.golf**. Production `dpl_3ycCG5GNnx7NDi66giLNg3MXjHZT`, immutable `https://infinigolf-1h1u1gemp-joel-zacharys-projects.vercel.app`. Protected validation preview `dpl_4gxLw7tdG8RQ3hP75wDJAfvZKnsV`, `https://infinigolf-1mww21g5c-joel-zacharys-projects.vercel.app`. Main client `index-BqYDT3PI.js`; schema7 is unchanged.

## Player flow

Public hole, collection, Daily Course and Meadow Range sharing dialogs now include **Share in Club**. It opens the lounge with a prepared invitation. Guests can sign in or create an account before adding it. **Add to message** appends the invitation to the current draft and focuses the composer; only **Send message** posts. Nothing is sent automatically, and invitation text remains separate until explicitly added. A combined message over500 characters leaves both the draft and invitation intact and explains how much to shorten it. Invitations cannot alter a send with an uncertain outcome or a frozen account session.

Chat recognizes compact infini.golf course links, dated public Daily links and the range link. They open on the current game origin in a separate tab, preserving the lounge and its draft. Owned domain aliases are normalized locally; the compact code still identifies the exact immutable published version. Links use `noopener noreferrer`. Arbitrary external URLs, lookalike/userinfo hosts, script schemes, private run parameters and malformed paths remain escaped plain text. Bare seven-character text is not automatically linked; players can share the full course URL.

This is a client-only refinement. There is no new API, migration, role, payment/reward change or message automation. The existing backend still validates posting identity, published-version visibility and moderation. Unsent text and prepared invitations remain in memory and are not promised to survive navigation/reload. New-tab links preserve the source tab; normal navigation still follows the existing behavior.

## Executed evidence

- TypeScript, production web/portal builds and API/worker packaging passed. Exact source/build hashes: `evidence/club-sharing-build-manifest.json`.
- **24/24 parser tests passed**: owned/current origins, immutable codes, punctuation/text preservation, valid Daily dates, range links, hostile schemes/hosts and rejection of private/invalid query data. `evidence/club-sharing-parser-results.json`.
- **6/6 new browser journeys passed**, three each in Chromium/WebKit:360px guest course share→signup→explicit review/send→independent reader/new tab with exact Hello Cup v2; overflow-safe append; hostile text remaining noninteractive while a canonical link opens separately and leaves the source draft unchanged. `evidence/club-sharing-journeys-browser-results.json`.
- **12/12 focused browser regressions passed**: guest/account boundaries, artwork/invitation previews, uncertain-send idempotency, offline drafts/stale-account refusal, six-tab responsive navigation and existing course/home clipboard/native-share fallback. `evidence/club-sharing-regression-browser-results.json`. Together the release ledger has **18 unique passing browser cases** on the final preview, with no failures in these runs.
- The explicit360px guest invitation screenshot was inspected: `evidence/club-sharing-visuals/club-course-mobile-guest-invitation.png`. Credentials never appear in screenshots or retained traces. Only disposable protected-preview accounts/messages were used for write tests.
- Independent read-only review found no actionable issue in trusted-link parsing, new-tab isolation, published-version sharing, explicit-send boundaries, draft append, retry state or account guards.
- Production smoke passed **37 route/API/image/asset checks**, current client, durable PostgreSQL/schema7, Club guest/admin boundaries, original artwork, exact compact links, aliases and unchanged portal files: `evidence/club-sharing-production-smoke.json`.
- Live in-app browser applied Save & reload and retained Golfer C2B9/25coins and the60-point/9-ball range basket. **Share range → Share in Club** displayed the canonical range invitation and disabled Add for the guest, with explicit signup/signin guidance. The lounge remained empty; the invitation was dismissed without posting. The public Club remains open. Cached older clients can update from Play → Save & reload.

## Limits

The prior full backend/cloud acceptance remains recorded in `CLUB_RELEASE.md`; it was not rerun for this client-only change. Physical phones, real assistive technologies, high-traffic capacity, native OS sharing and social crawlers remain unverified. No production chat messages, external posts, publisher submissions or production account/role changes were created by this release.
