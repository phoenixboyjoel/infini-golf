# Durable async storage

`Database` in `apps/server/src/db.ts` exposes asynchronous `prepare().get/all/run`, `exec`, `transaction`, `withConnection` and `close`. Both adapters retain the existing immutable JSON snapshots, replay versions, session hashes and reward claim keys. The local SQLite migration statements are preserved in `sqlite-schema.ts`.

Local SQLite uses an asynchronous exclusive queue and an `AsyncLocalStorage` transaction scope. Unrelated operations wait while an awaited transaction is active; they cannot accidentally join it. Nested transactions join the outer transaction and rely on its commit or rollback.

PostgreSQL uses a four-connection `pg` pool. Route handlers obtain a connection through `withConnection`; all transaction work remains on that connection. Queries on a pinned connection are queued, including `Promise.all` views and transaction control statements, so the driver never receives overlapping queries on one client. Failures do not strand the queue, and the connection is released only after queued work settles. A transaction-scoped advisory lock serializes business write transactions across app instances. Read-check-write decisions must remain **inside** those transactions. The advisory lock does not make unrelated, nontransactional writes atomic. Nested transactions join the outer boundary; they are not independent savepoints.

The dedicated PostgreSQL schema initializes once under a separate transaction-scoped advisory lock. It includes foreign keys, unique claim/edition/stage constraints and immutable snapshot triggers. Epoch clocks use `BIGINT`; the driver returns safe numeric values as JavaScript numbers. An additional generated ordering identity preserves the legacy `rowid` order. Implicit insert lists are expanded from the explicit legacy column contract so that this extra column cannot shift any existing values.

The bounded SQL adapter translates positional parameters, `INSERT OR IGNORE`, the existing JSON par extraction, scalar elapsed-time maximum, ordered row identities and camelCase result aliases. Unused `INSERT OR REPLACE` is rejected; new conflict behavior should specify its exact target and update columns. PostgreSQL unique violations retain the `UNIQUE` marker used by existing domain handlers.

Vercel initialization requires `DATABASE_URL`; local ephemeral SQLite fallback is forbidden there. The pool is registered with Vercel's connection lifecycle helper. API responses default to private/no-store, and PostgreSQL rate counters are shared across instances with atomic increments. The client IP header is trusted only when running on Vercel. Counters older than one day are removed periodically. Ordinary local SQLite retains its in-process limiter.

## Evidence

`tests/server-database.test.ts` passed **7/7** against local in-memory SQLite and a newly created disposable schema on the dedicated Neon validation branch after pinned-query serialization (7.50 seconds). The actual Vitest JSON reporter output is [`evidence/postgres-adapter-serialized-results.json`](evidence/postgres-adapter-serialized-results.json). Coverage includes:

- Awaited and nested rollback; unrelated SQLite reads cannot see or join an active transaction.
- Serialized read-modify-write updates across independent PostgreSQL pools.
- Actual driver instrumentation observes at most one active query for six concurrent reads and mixed transaction queries on one pinned client; no pg concurrent-query deprecation was emitted.
- Concurrent schema initialization and finite edition-cap updates.
- Exact snapshot JSON, immutable triggers, permitted removal flags, binary assets, numeric epoch clocks and camelCase aliases.
- Unique-conflict rollback leaves the pool usable.

`tests/server-cloud.test.ts` additionally exercised two independent application instances against an isolated Neon schema. The first run passed five cases and failed the sixth solely because its test expected HTTP 403 for disabled test checkout, whose deliberate contract is HTTP 404 (147.01 seconds). After correcting that expectation, the focused sixth case passed (36.92 seconds; the other five were intentionally unselected). These historical runs used default/verbose reporters; **no JSON reporter files were generated for them**. Their results were captured in the task's command output. All six unique executed workflows passed across those two runs:

1. `retains a guest cookie and inventory after an application pool closes and reopens`
2. `verifies concurrent exact finishes once across pools and retains authenticated account identity`
3. `publishes verified immutable drafts/course codes and preserves public rating result aliases`
4. `commits ordered friend scorecards and resumes expedition stage/perk state across pools`
5. `persists Daily checkpoints and verifies all four stages into one ranked, rewarded full run`
6. `reads sample brand/provenance surfaces and disables staff fixtures and test payments publicly`

The application error spy collected no SQL/server errors during those domain checks. This does not claim a single clean six-case run, a rerun of the domain suite after the query-queue change, or a production load test. Browser and deployed-runtime acceptance are tracked separately by the lead.

The PostgreSQL tests create and drop only their own `infini_test_<uuid>` schema. No local player database or public PostgreSQL schema was changed by these tests.

To run the cloud tests, provide `TEST_DATABASE_URL` for an authorized disposable database or set `INFINI_TEST_CLOUD=1` to load the private `.env.cloud-validation` file. Credentials are never printed or committed. The test uses a direct connection for its isolated search path; ordinary application requests use the pooled URL.
