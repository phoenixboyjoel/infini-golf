# Daily Course generation

`generateDailyCourse(date)` is exported by `@infini-golf/content`. It accepts only a real `YYYY-MM-DD` UTC calendar date and returns `{id,date,title,description,theme,weekday,difficultyLevel,holes}`. `weekday` is the full English weekday; difficulty is 1 on Monday through 7 on Sunday. There are exactly four holes with IDs `daily-YYYY-MM-DD-1` through `-4`, immutable version 1, current ig2 physics/catalog, studio ownership and `daily-exclusive` pack membership. They contain no source, campaign or part-unlock rewards.

Generation is a pure function of the date, with a fixed integer seed and generator format version 1. It uses no clock, timezone, locale, external service or random global state. Fresh objects are returned on each call. The server owns midnight rollover, dated snapshot persistence, attempt eligibility and course-level rewards. Keep stored dated manifests immutable; a future generator must preserve the meaning of existing version 1 dates or explicitly introduce a new format. Four fingerprint regressions guard against accidental content drift.

Each date gets a cohesive small story, such as a bluebell tea party, a snail's postal round or an otter's picnic. Its four individually named stops share a visual theme. Generated geometry varies corridor lengths, bend combinations, left/right reversals, orientation, floor texture positions and narrow passage positions. These are daily-only layouts; the generator does not select or rename authored campaign holes.

The course is built from connected green ribbons with real visible rails around every exposed edge, including inside bends. Later-week corners open into resting greens. Sand and rough strips cross actual putting paths. Weekend paired rail stubs narrow visible passages but do not add invisible gates or timed randomness. Bank shots and corner cutting remain legitimate player choices; the proof follows the clearly visible route.

| Day | Clean route shots across four holes | Total par | Design progression |
| --- | ---: | ---: | --- |
| Monday | 8 | 12 | Three-tile-wide fairway; simple opening and broad bends |
| Tuesday | 10 | 14 | Another bend and a small clover strip |
| Wednesday | 11 | 15 | Sand and rough ask for adjusted power |
| Thursday | 13 | 17 | Two-tile lanes with broad stopping corners |
| Friday | 15 | 19 | More turns and textured segments |
| Saturday | 17 | 21 | One precision passage per hole |
| Sunday | 19 | 23 | Two tighter passages per hole and longest route sequences |

These are verified route counts and authored difficulty constraints, not claims about optimal scores or measured human difficulty. The daily story stays gentle even when the putting becomes more demanding.

## Proofs and evidence

`packages/content/src/daily-proofs.ts` exports the separate test/offline helper `generateDailySolutions(date): Promise<Record<string,Replay>>`. It is deliberately absent from the public catalog exports and HTTP responses. Each proof integrates friction along the generated visible route to choose an ordinary integer shot, then plays it through the actual shared simulation. It uses no teleportation, altered physics, perks, random retries or rewards. Shot settling is bounded by the engine's maximum shot speed divided by minimum material drag, plus settling ticks.

`npx vitest run tests/content-daily.test.ts` covers strict date validation, schema validity, exclusive IDs and rewards, mutation isolation, stable fingerprints, actual geometry uniqueness, weekly progression and visible boundary rails. It also plays and independently re-verifies all 112 holes from four complete weeks: 2026-09-21, 2026-12-28, 2024-02-26 and 2027-03-08. Those weeks span the year boundary, leap day and a daylight-saving boundary without changing UTC semantics.

A separate exhaustive 2024 sweep successfully played all 1,464 generated holes across 366 dates: 4,854 ordinary shots, zero penalties, every hole completed under par. The proof sweep took 16.410 seconds on this development host. All 366 course geometries were distinct and all snapshots passed shared validation. The timing measures offline simulation proof work, not browser frame rate or server throughput.

This specialist did not run the browser, start a server, test midnight UI rollover, judge phone readability, or conduct a human enjoyment study. Course registration, whole-course reward enforcement, archive behavior and rendered play require the integration/backend evidence.
