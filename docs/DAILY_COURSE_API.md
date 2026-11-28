# Competitive Daily Course

The Daily Course is a dated, immutable manifest of four generated holes. Monday is difficulty 1 and Sunday difficulty 7; the UTC window is `[00:00, next 00:00)`. The content generator and its geometry/proof coverage are described in `DAILY_CONTENT.md`.

Migration 4 adds separate manifest, hole, run and stage-score tables. Generated holes never enter the ordinary published-hole table. They therefore do not appear in catalog, discovery, expedition pools, creator ratings, ordinary share-code assignment or remix routes. Ordinary and offline attempt routes explicitly reject Daily-exclusive IDs. Daily thumbnails remain readable. Original single-hole Daily rows, published snapshots, attempts and saved result JSON are preserved.

## API

All competition endpoints use the existing player session. Client clocks and supplied scores are never accepted.

| Endpoint | Contract |
| --- | --- |
| `GET /api/daily?date=YYYY-MM-DD` | `DailyCourseView`; omitted date selects server UTC today, previous 31 UTC dates provide read-only history |
| `POST /api/daily/runs` | `{restart?:boolean}` → `{course,run,serverNow}`; resumes today's playing run or creates a new whole run |
| `GET /api/daily/runs/:id` | Owner-only `{course,run,serverNow}` |
| `POST /api/attempts/start` | Existing `{holeId,version}` plus `dailyRunId`; returns `{ticketId,resumeReplay?}`; other mode fields are mutually exclusive |
| `POST /api/daily/runs/:id/checkpoint` | `{ticketId,replay}` → `{ticketId,commandCount,endTick,savedAt}`; `savedAt` is an ISO string |
| `POST /api/attempts/finish` | Existing ticket/replay/idempotency contract; successful result includes `dailyRun` |

`DailyCourseView` is the manifest `{id,date,title,description,theme,weekday,difficultyLevel,holes}` plus `{available,serverNow,resetAt,archived,leaderboard,myBest,activeRun,latestRun,archive}`. Times in the view are ISO strings. Archive entries expose `{id,date,title,weekday,difficultyLevel,available}` for the previous seven days. `activeRun` is playing only; `latestRun` also exposes a completed, DNF, abandoned or expired result.

`DailyCourseRun` contains `{id,date,courseId,status,stage,startedAt,elapsedMs,strokes,scores,nextHole?,resetAt}`. `startedAt` is server epoch milliseconds; `resetAt` is an ISO string. Status is `playing`, `completed`, `dnf`, `abandoned` or `expired`. Scores contain `{stage,strokes,elapsedMs,completed}` in order. `nextHole` contains `{holeId,version}` only while the run is playing.

Leaderboard rows contain `{rank,userId,name,strokes,elapsedMs,completedAt,runId}`. The public board returns its first 100 rows; `myBest` remains available even if the player's rank is lower.

## Scoring and timing

The server verifies every stage replay against the exact frozen snapshot. A stage can commit only to its owner's current run and next required hole. One unfinished ticket is retained for that stage until midnight, including after reload, service restart or a pause longer than 30 minutes. Concurrent identical submissions produce the same attempt and advance once; a changed replay on that committed ticket is rejected.

Migration 5 stores the latest accepted command replay for each Daily ticket. The checkpoint route accepts only the owner's current stage, enforces a 24 KB request limit and ten simulated minutes, and runs the actual simulation before accepting the tape. It stores commands, never client-supplied ball positions. Checkpoints do not score a stage or grant rewards. Reopening the ticket returns its saved `resumeReplay`, allowing the client to reconstruct the ball, strokes, resets and simulation tick instead of starting the current hole over.

Later checkpoints and final submissions must retain every accepted command in order, keep the physics/catalog versions and seed, and have an equal or later `endTick`. New commands cannot precede the saved `endTick`. These constraints are checked again inside the commit transaction after asynchronous verification, so concurrent requests cannot trim a newer accepted reset or shot. Repeating the current saved tape returns the same acknowledgment, including after stage submission; a shorter superseded tape is rejected. The client should serialize checkpoint requests, pause play until acknowledgment, and await its final checkpoint before submitting. A local backup can recover a request lost during navigation, but cannot replace an already accepted server prefix.

This closes the normal reload path that erased already saved strokes. It is not a complete anti-cheat protocol: a client that has never saved a checkpoint can still submit an otherwise valid full replay, and commands lost before any server acknowledgment cannot be inferred by the server.

Only four successful stages from one run produce a leaderboard score. Restart abandons the unfinished run and starts at hole one with no carried scores. A DNF ends that run. The board chooses each player's best complete run, ordered by total strokes and then whole-run elapsed time. It never combines a player's best individual holes. Equal strokes and time receive equal competition ranks; completion time and ID make row order stable. Staff and reviewer identities are excluded.

The finish handler captures server receipt time before queued verification. A fourth request received before midnight may finish verification just afterward and still belong to the prior day. A request received exactly at midnight is rejected. The run timer uses receipt time minus run start, with a minimum based on all verified stage durations **plus the gaps between stages**. Pauses and reloads stay in the timer; fast replay submission cannot erase simulated play time or between-hole gaps. If that minimum would reach the deadline, the result is rejected. An explicit restart during verification invalidates the earlier run's pending result.

Expiry is derived when reading an unfinished run, rather than overwriting it during a pending verification. That lets an already-received, eligible final request settle after midnight. A completed submission remains idempotently readable after midnight. An uncommitted request lost with a process crash must still satisfy the deadline when retried; it receives no offline competition exception.

The first eligible completed course awards 100 XP and 50 coins once per UTC date. Individual generated holes grant no normal first-clear rewards, parts or profile first-clear entries. Further full runs can improve a score but grant no additional daily reward. The claim key is compatible with old Daily rewards, preventing a second award if that day's previous single-hole bonus already exists. `/api/daily/legacy` preserves old snapshot/archive reads for compatibility tests; new single-hole attempts no longer award the Daily bonus.

## Verified evidence

`tests/server-daily-course.test.ts`: **16/16 passed**, 5.37 seconds, using isolated databases and injected server clocks with actual generated replay simulation. Coverage includes dated immutability, ordinary-route exclusion, UTC rollover, ordered ownership checks, pause/reload/restart recovery, concurrent retry identity, full-run totals, no score stitching, stable tied ranks, DNF/staff exclusion, restart during verification, exact-midnight rejection, accepted pre-midnight receipt finishing later, persistent service restart, simulated-time minimums and legacy reward compatibility. Checkpoint regressions verify bad-shot/reset restoration with the first three scores preserved, actual partial simulation rejection, ownership and size limits, command-prefix enforcement, concurrent checkpoint/finish protection, and absence of brand-hook errors on Daily-exclusive IDs.

The existing seven backend test files also passed **69/69**, 15.34 seconds, after the initial migration and route integration. After checkpoint integration, targeted brand/domain tests passed **23/23**, 5.17 seconds, and `npx tsc --noEmit` passed. No real player database, running server, build or browser session was changed by this backend work. Browser acceptance of the new Daily interface is tracked separately by the lead.
