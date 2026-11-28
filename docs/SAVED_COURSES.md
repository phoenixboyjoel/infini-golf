# Saved courses

Released 23 September 2026 (studio local date) to **https://infini.golf**. Production `dpl_3M2BfpezTW5wJzebWsaifKwCNPEz`, immutable `https://infinigolf-lposajfhc-joel-zacharys-projects.vercel.app`. Protected preview `dpl_7bbnpKyAv72jQJohxZx69eukPjWZ`, `https://infinigolf-h6ba2eqi6-joel-zacharys-projects.vercel.app`. Main client `index-B8DiPkso.js`, application schema8 / PostgreSQL migration4.

## Player flow

Bookmark a public green or collection from its homepage card, collection overview, or play page. **Saved** in the homepage course tabs contains the list, with Open course, Share and removal controls. Each entry retains its exact published version and compact course code; saving the current version never upgrades an earlier bookmark silently. Collections retain their published hole order and versions. The save control sits outside the aiming surface. Daily-only holes, creator playtests, embedded play and private drafts do not gain save controls.

Guests have a server-persisted list tied to their browser's guest account. Creating an account upgrades that same identity and keeps the list; signing into that account retrieves it. Signing out creates a different guest with a separate list. Guest data is not promised to survive clearing cookies. The list holds up to100 entries; unavailable entries remain removable and count toward the limit. Removed holes or collections containing a removed hole display a generic unavailable entry without private title, author, thumbnail or opening/sharing controls.

Sharing from Saved uses the existing exact-version share dialog. Share in Club prepares the invitation for explicit review, and does not post automatically. Saved is personal, not a public rating or public favorites list.

## Persistence and recovery

`GET`, `PUT` and `DELETE /api/saved-courses` use the authenticated session, including guest sessions. Mutation bodies contain only `{kind,id,version}`. All return `{viewerId,items,limit}` with private no-store caching. The client binds each request to its expected `x-saved-viewer`; a mismatched identity is rejected before changes and requires an explicit reload. Stale/aborted responses cannot install another account's list. The client refreshes when its tab regains focus or becomes visible, and provides a manual refresh.

PUT and DELETE are idempotent. Mutations are serialized locally and transactionally in the database, including the last slot at the100-entry limit. Errors leave the prior displayed state intact so retry repeats the intended operation. Read failures have visible retry controls; a changed account clears the stale list and freezes changes until reload. The API batches public metadata/constituent visibility reads rather than making one network database trip for each saved hole. Published snapshots, physics, rewards and roles remain unchanged.

SQLite7→8 and PostgreSQL native3→4/application7→8 are additive table/index migrations. Actual migration tests reconstruct populated earlier schemas, preserve profiles/sessions, feedback, Club records and frozen snapshots, and reopen saved versions across restarts. Existing real local SQLite was not opened or migrated during this release.

## Executed evidence

- TypeScript, production web/portal builds and API/worker packaging passed. Source/build hashes: `evidence/saved-courses-build-manifest.json`.
- **263 local unit cases passed** in the broad run;15 cloud-gated cases were skipped there. `evidence/saved-courses-broad-unit-results.json`. Separately, the focused saved/feedback/Club run passed27 local cases, with6 cloud cases skipped. These counts overlap and are not additive.
- **2 new actual PostgreSQL cases passed**, using independent pools and generated disposable schemas. Migration concurrency, persistence, account ownership, retry/cap atomicity and unavailable redaction were checked. Cleanup verified zero leftover schemas. `evidence/saved-courses-cloud-results.json`, `evidence/saved-courses-cloud-isolation.json`. The13 older cloud workflows were not repeated; their prior acceptance remains in the earlier release documents.
- **10 saved-course browser cases passed**: five each on Chromium/WebKit, covering card clicks without unwanted navigation; exact-version reload/play/removal; guest signup/sign-out isolation; separate v1/v2 saves; existing published multi-hole collection saves;360px layout; GET failure/retry; real cookie/account switch rejection; failed PUT retry; and exact sharing into an unsent Club invitation. `evidence/saved-courses-journeys-browser-results.json`.
- **8 browser regressions passed** on the same preview: responsive six-tab navigation, catalogue filtering/search/pagination, catalogue retry and course/home sharing. `evidence/saved-courses-regression-browser-results.json`. The ledger contains18 unique passing browser cases with no failures in these runs.
- Chromium mobile Saved and desktop hub screenshots were inspected. Engine-specific images are retained in `evidence/saved-courses-visuals/`. Write tests use disposable protected-preview identities; credential forms have no retained traces or screenshots.
- Independent read-only release review found no actionable blocker in account isolation, mutation ordering/retry, exact references, unavailable metadata or concurrent cap enforcement.
- **40 production route/API/image/asset checks passed**, including PostgreSQL/schema8, current client, anonymous saved access401, fresh guest empty list/no-store, stale viewer409, existing staff boundaries, exact links, artwork, aliases and byte-matching standalone portal assets. `evidence/saved-courses-production-smoke.json`.
- The live in-app browser applied **Save & reload**, retaining Golfer C2B9/25coins. Saving Catnap Meadows survived reload as version1 at `/6V9462P`; removing it restored the original empty saved list. Meadow Range still displayed60 points and9 balls remaining without another shot. Saved remains open. Cached older clients can update from Play → Save & reload. No production chat message was sent.

## Limits

Physical phones, actual assistive technologies, traffic-scale capacity, native OS sharing and real social crawlers remain unverified. No external posting, publisher submission, payment integration or production staff/account changes were performed. The older local API process was not restarted; use the public site for this release.
