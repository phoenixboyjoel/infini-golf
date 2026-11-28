# Short links and verified ratings

Each published hole or ordered course version receives its own permanent seven-character code. Codes use `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, are globally unique, and live in a separate SQLite table. Assigning codes never alters snapshot JSON or hashes. Startup backfills existing snapshots, and publication assigns the new version's code within its transaction. Legacy `/h/:id?v=N` and `/c/:id?v=N` addresses remain valid.

Public reads do not create a guest session:

| Route | Result |
| --- | --- |
| `GET /api/links/resolve/:code` | `{kind:'hole'|'course',id,version}`; lowercase input also accepted |
| `GET /api/holes/:id/share?v=N` | `{code,path,url}` for this exact version; omitted `v` selects latest |
| `GET /api/courses/:id/share?v=N` | Same shape for an immutable course manifest |
| `GET /CODE123` | Application HTML with frozen version-specific title, description, thumbnail and URL metadata |
| `GET /api/discovery-ratings` | Map by hole ID: `{version,ratingAverage:number|null,ratingCount,verifiedClears}` for latest available versions |

Hole publication returns `{hole,url,shareCode,sharePath}`. Course publication returns its existing manifest fields plus `{url,shareCode,sharePath}`. `url` now contains the compact address. A resolver returns 404 for unknown codes and 410 for removed holes or a course containing a removed referenced hole. Reinstatement restores the same code. Existing codes never retarget a later version.

`POST /api/holes/:id/rating` takes `{version,rating}` with an integer rating from one to five. It requires a valid player session, an independent creator identity, and a server-verified completed attempt on this exact published version. Creator tests, expedition attempts, unfinished attempts and staff/reviewer identities cannot influence ratings. Verified offline clears qualify. Each player has one updatable rating per hole version. Rating writes grant no XP, coins or inventory. The response is `{version,ratingAverage,ratingCount,verifiedClears,myRating}`.

Displayed averages are raw eligible player averages; null means no eligible votes. Counts exclude creators and non-player roles at read time, including votes submitted before a later role change. `verifiedClears` counts distinct independent verified players, so replay retries and repeat clears cannot inflate it. A new publication version starts with no inherited votes or clears.

`GET /api/discover` retains its existing filters and adds `sort=newest|top-rated`. Top-rated ordering uses `(sum of ratings + 9) / (vote count + 3)` to temper one-off perfect scores, then vote count, independent verified players, recency and ID. The three neutral prior votes only affect sorting; they are never shown as actual votes. Rated holes precede unrated holes. Filtering and ranking happen before the 200-result cap.

Migration 3 creates links and ratings. Existing physics snapshots remain readable; authored ig2 revisions are seeded beside cg1 originals. Catalog and newly selected Daily/expedition content use latest versions; already-frozen Daily entries and existing course/campaign references remain unchanged. Remixes explicitly use the current physics/catalog versions and preserve the original source reference. The draft envelope limit is 600,000 bytes, with a 512,000-byte serialized hole limit.

The two fictional studio campaigns accept their approved official studio versions of each required hole, so a player can combine cg1 and ig2 clears without losing pack progress. Their cards select the latest compatible version. Par qualification uses each actual played snapshot, and edition provenance retains the exact completed attempt and version. Existing editions and campaign completion records are unchanged; a later version cannot mint a second reward. Commercial campaigns continue to require the precise reviewed versions. Aggregate sample analytics include both supported versions.

Regression coverage is in `tests/server-links-ratings.test.ts`: migration/restart identity, unchanged snapshot bytes, anonymous lookup, immutable links, version-specific metadata and old addresses, removal enforcement, rating eligibility, simultaneous upserts, version isolation, confidence ordering and remix compatibility. `tests/server-versioned-content.test.ts` verifies current/legacy selection, real three-hole ig2 campaign grants, mixed-version provenance, commercial reference isolation, mismatched replay rejection, expedition rating exclusion, 64-cell draft envelopes, direct advanced-lesson starter-kit enrollment and new-part thumbnails.

Integrated Chromium and WebKit journeys passed actual publication, independent verified clear and five-star rating, Top rated creators discovery, lowercase code entry, exact-version reload, immutable multi-hole course stages/scorecards and collection discovery. Reports: `evidence/infini-expansion-editor-final-results.json` and `evidence/expansion-final-browser-results.json`. This remains a local deployment; public-domain metadata/share previews are not claimed.
