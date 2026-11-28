# Brand, ingestion, limited editions and review

This is a local/private implementation. **Cloudberry Soda** and **Moss & Marble** are fictional sample brands. Payments are signed local test-provider events; no money is collected. Organization verification is a recorded staff decision; no domain/email provider is configured. No external brand or user is contacted.

The tables are initialized by `registerBrand` and `registerModeration` against the same persistent SQLite connection as normal play. These modules use the existing session identities, immutable hole versions, verified attempts, exact creator proofs, entitlement ledger, audit records and synchronous transaction hooks. They do not accept a claimed completion, a client-supplied serial or an ownership boolean.

## Player and provenance endpoints

| Method and path | Behavior |
| --- | --- |
| `GET /api/campaigns` | Public live/scheduled/ended/suspended campaign summaries, frozen hole references, actual player clear progress, reward styles, edition supply and that player's edition |
| `GET /api/campaigns/:id` | Campaign detail; private states require the organization owner or staff |
| `POST /api/campaigns/:id/claim {}` | Limited edition claim after every eligible hole has a normal-rules par clear; idempotent per player/series |
| `GET /api/styles` | Approved style metadata and the current identity's `ownedIds` |
| `GET /api/styles/:id` | Safe attribution/origin, source-removal state, ordinary alternate unlock route; records an actual origin visit |
| `GET /api/editions/:id` | Public display name, serial/cap, style/mechanic, acquisition date and exact source version; no emails, identity IDs or session data |

Completing all three sample holes grants the ordinary mechanic and reusable style through the verified-attempt hook. Cloudberry grants `cloudberry-cap`; Moss & Marble grants `moss-stone-gate` and `moss-stone-rail`, with the ordinary switch/gate pair granted together. These grants remain after a campaign ends. A separate par requirement enables the edition claim. Edition series start at caps 16 and 12. An atomic conditional increment (`issued < cap`), unique series/serial, unique series/player and unique claim key enforce finite supply. A sold-out response retains the ordinary part/style and never invents an edition.

Placement validation verifies style approval, base-mechanic compatibility and the publisher's entitlement. Existing edition validation additionally checks ownership and the exact style/mechanic. Remix/import copies references and attribution, not inventory. Publishing branded parts records a unique campaign/course/version placement event. Ordinary developer unlocks remain an alternate way to obtain every mechanic.

## Studio workflow

`GET /api/studio` returns only the owner's organizations, campaigns, briefs and imports, or all local records for staff. The result labels `paymentMode: test` and `verificationMode: local-staff`.

1. `POST /api/organizations {name}` creates an unverified organization.
2. The owner calls `POST /api/organizations/:id/request-verification {}`. Staff calls `POST /api/organizations/:id/verify {decision:"approve"|"reject",note}`. The browser cannot assign verified status.
3. `POST /api/campaigns {organizationId,name,holeRefs:[{holeId,version}],rewardStyleIds,route:"self-service"|"managed",startsAt?,endsAt?}` freezes published references. Owners use their own published courses. Empty rewards are allowed only while drafting, to support importing a new asset for that campaign.
4. `POST /api/campaigns/:id/configure {holeRefs,rewardStyleIds}` edits only draft/rejected/verified campaigns. Launch checks every nonofficial version's exact creator-clear proof and every reward's approved organization ownership.
5. `POST /api/campaigns/:id/transition {state,note?}` enforces `draft → verification_pending → verified → content_review → ready → scheduled/live → ended`. Staff must approve verified/ready states and can reject/suspend. Owners cannot skip those decisions. Scheduled launch requires a future configured start; moving live is explicit after that date. No unattended scheduler is implied.
6. `POST /api/campaigns/:id/checkout {}` returns a configurable demo amount, `mode:test`, and **Test checkout — no money charged**. `POST /api/payments/:id/test-complete {}` sends the signed local provider event through the actual webhook handler.

Managed work uses `POST /api/managed-briefs {contact,theme,requestedParts,objective,startDate,endDate}` and a separate persisted status. Staff calls `POST /api/managed-briefs/:id/review {status:"reviewing"|"quoted"|"accepted"|"rejected",quoteCents?,note}`. The resulting course is still authored, cleared and published through the ordinary editor before staff creates/configures a managed campaign.

Payment state is stored separately from campaign state. `POST /api/payments/test-webhook` authenticates `x-test-signature` as HMAC-SHA256 over canonical JSON `{eventId,paymentId,status:"paid",amount,currency:"USD"}`. It verifies the exact amount, persists a unique provider-event ID and rejects conflicting retries. The secret comes from `TEST_PAYMENT_SECRET` or a random value persisted in the private database. Nothing returns that secret to the browser. `TEST_CAMPAIGN_PRICE_CENTS` adjusts the demo quote. A real provider requires a separate adapter, real credentials/webhook signing, deployment verification and explicit authorization to charge; none are configured here.

## Original asset fixture and bounded ingestion

`fixtures/original-cap.glb` is a reproducible original 48-triangle cap. Regenerate it with `node fixtures/generate-cap.mjs`. The valid and intentionally invalid JSON manifests are alongside it. `GET /api/assets/fixture` returns the original GLB as base64 and a manifest template for the local UI; it grants no privileges and does not bypass import review.

1. A verified owner obtains a one-time visible bearer token from `POST /api/organizations/:id/tokens {}`. Only its SHA-256 hash is stored. Credentials are scoped to that organization, expire after 30 days and may be revoked through `POST /api/organizations/:id/tokens/:tokenId/revoke {}`.
2. `POST /api/assets/import` accepts `{manifest,glbBase64}` with `Authorization: Bearer …`. It needs no browser cookie. The endpoint does not fetch manifest URLs. It limits an organization to ten successful imports per minute and preserves unique external asset IDs.
3. Accepted mechanics are approved bumper, wedge, rail and gate footprints. New behavior/colliders are deliberately unsupported. A mesh must fit its declared approved footprint and height. The original cap uses the round-bumper collider unchanged.
4. GLB limits: 2 MB, 10,000 triangles, 32 nodes, 8 meshes/materials, 4 embedded textures, 64 buffer views/accessors. Only baked static triangle geometry and embedded PNG textures up to 1024×1024 are accepted. The validator rejects external URIs, scripts/extras/extensions, unsupported animation/skins/cameras, malformed/cyclic graphs, invalid buffer ranges, nonfinite/out-of-footprint positions and bad indices. Binary data stays in SQLite quarantine.
5. A preview SVG projects the **actual submitted vertices and faces**. `GET /api/assets/:id/preview.svg` is owner/staff only before approval. `POST /api/assets/:id/review {decision:"approve"|"reject",note}` requires staff, records the decision, and creates a compatible approved style on acceptance. The organization owner receives its base mechanic/style for authoring through an audited grant.
6. Only approved meshes are served by `GET /api/assets/:id/mesh.glb`. The returned style's `assetUrl` points to that exact approved GLB. An approved import can become a campaign reward through configure → content review → test checkout → launch. A player must clear the campaign to obtain its style.

## Analytics definitions

`GET /api/campaigns/:id/analytics` requires the organization owner or staff. It reports actual opened/started/completed/campaign-completed/reward-granted/origin-visited events, published reward-part placements, eligible attempt totals, median completed strokes and completion rate. Custom campaigns attach attribution through their frozen reference lists without modifying published hole JSON. No synthetic player activity or fabricated impressions are seeded.

Unique participants use persistent server account/guest IDs. Upgrading an account retains its ID; a separately created guest identity counts separately, an explicit local metric limitation. Staff activity, draft tests and expeditions are excluded. Authenticated/guest participant counts are aggregates. Private emails and raw attempt histories are never returned. A course open is never a completion and a decorative placement is never labeled a paid impression.

## Reporting, independent review and appeals

`POST /api/reports` accepts `{holeId,version,reason,note?}` or `{assetId,reason,note?}`. Reasons are offensive, impersonation, spam, misleading-sponsorship, exploit and broken-play. Reports target an immutable version, deduplicate per reporter/target/version/reason and allow ten distinct submissions per day. There is no report/takedown payment.

`GET /api/review-queue` requires reviewer/staff and supplies safe preview links and prior recommendations. The reviewer cannot review their own report or content. `POST /api/reports/:id/recommend {action:"allow"|"request_fix"|"escalate"|"remove",note}` persists an independent recommendation, never a removal. Only staff can resolve via `POST /api/reports/:id/resolve {action:"allow"|"request_fix"|"remove"|"suspend",note}`. An independent staff member is required for their own report/content. Removed holes disappear from discovery and return 410 for direct reward play; in-flight attempt submission rechecks removal in the main backend. Inventory and immutable content/audit records remain.

After three staff-confirmed useful recommendations, a reviewer receives a single 50-XP/ordinary-bumper milestone. Confirmation must agree with the resolution; retries cannot mint another reward. Staff nominates trusted reviewers via `POST /api/reviewers/:id/approve {note}` and records the reason. Limited editions never depend on removal decisions.

The reporter or creator may call `POST /api/reports/:id/appeal {note}`. Staff views `/api/appeals` and resolves via `POST /api/appeals/:id/resolve {decision:"reinstate"|"uphold",note}`. Decisions and reinstatements remain in `/api/moderation/audit`. A request-fix recommendation is advisory; only an explicit staff remove/suspend decision disables content.

## Local role fixtures and evidence

Fixtures require `ENABLE_DEV_FIXTURES=true`, nonproduction mode and a loopback configured origin. They are off by default. `GET /api/dev/fixtures` reports availability; POST to `/api/dev/fixtures/staff` or `/reviewer` selects a fixed test identity without accepting a role field. A short-lived HTTP-only return cookie preserves the original player across switches; `/api/dev/fixtures/return` restores that identity. Production configuration also refuses previously issued fixture sessions.

`npx vitest run tests/server-brand.test.ts` exercises actual server routes, worker-verified physics and transactional SQLite records. It proves both sample reward paths; last-supply concurrent claims; style/edition authorization; ingestion/quarantine/approval; self-service verification/proof/payment launch; another player's reward and publication; signed webhook retry behavior; actual analytics; revocation; managed quotes; report/recommendation/removal/direct-link rejection/appeal; and fixture gating. The mesh-validator cases additionally test malformed and oversized GLB, unsupported scripts and external URIs.

These are local API/integration tests. They do not establish external payment/identity delivery, production multi-instance allocation, human moderation quality, broad device support, or visual appearance of imported meshes. The web owner separately validates the integrated UI and renderer.
