# A clearer next round

Released 24 September 2026 to **https://infini.golf**. Production `dpl_HrFxzu8ccNP7DFrheyGpwsAx2N3L`, immutable `https://infinigolf-nso8y8593-joel-zacharys-projects.vercel.app`. Final protected preview `dpl_4Z4k1JnkKBScVBUfjcJiKgG5KUMo`, `https://infinigolf-rk6wq9u0t-joel-zacharys-projects.vercel.app`. Client `index-DFFmOzAe.js`; schema8 unchanged.

## Player flow

An ordinary verified public-hole clear offers **Play next green** with a preview, title, par and an explanation of the relation. Players can replay the exact completed version, bookmark it, share the result, browse courses, or build with earned pieces. The next hole starts only when selected. Removed suggestions are rechecked before navigation, and a failed recommendation/open request leaves the verified result visible with retry and browse options.

The result screen previously gave building the primary action; its static next-hole lookup also sent an unknown community ID to the first tutorial hole. The ordinary result now requests relevant published alternatives. Daily Course stages, multi-hole collection ordering, expeditions, challenges, creator playtests and embedded play keep their existing continuation paths. No suggestion fetch occurs in those modes. All completed result cards have bounded scrolling so longer reward/control content remains reachable on narrow or short screens.

## Recommendation contract

`GET /api/holes/:id/recommendations?v=N` requires a positive exact source version and rejects unexpected query parameters. The source must still be publicly playable. The response contains up to 3 `{hole,relation}` entries. The result interface displays one leading suggestion to keep the choice simple.

Community courses prefer another published hole by the same creator, followed by the same difficulty and stable ID order. Studio courses prefer studio holes in the same content collection and follow the authored sequence cyclically; fallback choices prefer the same difficulty. Relation copy describes creator, collection or exploration. It does not claim popularity, personal preference, ratings or that the course is unplayed.

The query selects each ID's newest published version before filtering removals, so a hidden newest version never resurrects an older one. It excludes the completed ID entirely and limits returned snapshot payloads to 3 in the database. Drafts and exclusive dated Daily holes live outside the public snapshots table. An empty result is valid. Source values use bound SQL parameters; only fixed JSON field names differ between SQLite and PostgreSQL.

Selecting a suggestion reads its exact version again before starting an attempt. Duplicate opening requests are locked, old requests are aborted on source change/unmount, and Browse cancels a pending open. Opening Share, Inspect or another overlay also cancels validation; closing the overlay never resumes it automatically. A removed target disables its stale play button until suggestions are explicitly refreshed. Replay starts a fresh attempt for the completed version; it does not replace that version with the latest publication.

No migration, dependency, payment, role, reward or physics changes are required. Application schema remains8/PostgreSQL migration4. Existing player data, local SQLite and standalone portal assets remain separate and preserved.

## Executed evidence

- TypeScript, production web/portal builds and API/worker packaging pass. Exact source/build hashes: `evidence/next-green-build-manifest.json`.
- **270 local unit cases passed** in the broad run; 15 earlier cloud-gated cases were skipped there. The seven focused recommendation cases are included in that total, not additional. `evidence/next-green-broad-unit-results.json`, `evidence/recommendations-server-unit-results.json`.
- **1 new actual PostgreSQL case passed** separately after being added: studio sequence/wrap, latest versions, creator/difficulty fallback and hidden-newest exclusion match SQLite. The generated disposable schema was removed and zero new schemas remained. `evidence/recommendations-server-cloud-results.json`, `evidence/recommendations-server-cloud-isolation.json`. Earlier cloud workflows and schema migrations were not rerun for this read-only endpoint.
- Initial browser acceptance passed 16 cases across Chromium/WebKit. Independent review then identified the modal-versus-pending-open race. A new cancellation regression against the original preview reproduced navigation to Bank on It while Share should remain open. That run failed waiting for cancellation and retained a secondary timeout-cleanup warning. Both the initial failure and diagnosis remain recorded: `evidence/next-green-race-before-fix-browser-results.json`, `evidence/next-green-race-review.json`.
- **18/18 final Chromium/WebKit browser cases passed** on the repaired preview: 12 continuation cases and 6 existing navigation/bookmark/result-sharing checks. Real numeric-control shots verify results; tests cover exact next-version start, no autoplay, GET failure/retry, removed-target read, fresh exact replay, initial 360×800 next-button visibility, keyboard actions/scrolling at 360×800 and 800×360, creator-test exclusion, ordered Daily progression, and cancellation while opening Share followed by an explicit retry. `evidence/next-green-final-browser-results.json`, `evidence/next-green-acceptance-ledger.json`.
- Initial mobile result and short-landscape WebKit screenshots were inspected; viewport/layout checks are DOM measurements, not a claim of physical-device acceptance. `evidence/next-green-visuals/`. Credential traces were not recorded; write tests used disposable protected-preview identities.
- **46 production route/API/image/asset checks passed**, including exact live recommendation snapshots/source validation, current client, PostgreSQL/schema8, existing saved/admin boundaries, compact links, byte-identical artwork, aliases and unchanged standalone portal files. `evidence/next-green-production-smoke.json`.
- Live in-app browser applied **Save & reload**, retained Golfer C2B9/25 coins, and completed Hello, Cup in one stroke using the visible aim controls. The repeat clear verified with +0 XP/+0 coins and displayed the new next-green preview. Selecting it opened Bank on It at `https://infini.golf/9R7D58X`, with0/12 strokes and the course ready. The next green remains open. `evidence/next-green-live-browser.json`.

## Verification limits

The feature's automated ranking and browser behavior do not establish player enjoyment, retention uplift or revenue. Physical phones, actual assistive technologies, large-catalogue performance and sustained traffic capacity remain unverified. No production chat messages, external posts or publisher submissions are part of this release.
