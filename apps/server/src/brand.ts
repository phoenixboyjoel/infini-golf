import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { PART_IDS, canonicalString, type HoleSnapshot, type PartId } from '@infini-golf/shared';
import { PACKS } from '@infini-golf/content';
import { type Context, fail, hash, parse, uid } from './context.ts';
import { transaction, type Row } from './db.ts';
const id = z.string().min(1).max(100), note = z.string().trim().min(3).max(1000);
const ref = z.object({ holeId: id, version: z.number().int().positive() }).strict();
const stateSchema = z.enum(['draft', 'verification_pending', 'verified', 'content_review', 'ready', 'scheduled', 'live', 'ended', 'rejected', 'suspended']);
const mechanic = z.enum(['bumper', 'rail', 'gate', 'wedge']);
export const assetManifestSchema = z.object({ schemaVersion: z.literal(1), organizationId: id, externalAssetId: z.string().regex(/^[a-z0-9-]{1,60}$/), displayName: z.string().trim().min(2).max(60), baseMechanicId: mechanic, footprint: z.object({ width: z.number().min(.2).max(8), depth: z.number().min(.2).max(2) }).strict(), renderAsset: z.object({ fileName: z.string().regex(/^[a-z0-9-]+\.glb$/), mimeType: z.literal('model/gltf-binary') }).strict(), attribution: z.string().trim().min(2).max(160), sourceCampaign: id, allowedPlacementProperties: z.array(z.enum(['rotation', 'length', 'direction', 'speed', 'variant'])).max(5) }).strict();
export type AssetManifest = z.infer<typeof assetManifestSchema>;
type Ref = z.infer<typeof ref>;
const publicStyle = (s: Row) => ({ id: s.id, name: s.name, partId: s.part_id, campaignId: s.campaign_id, sourceHoleId: s.source_hole_id, assetUrl: s.asset_id ? `/api/assets/${s.asset_id}/mesh.glb` : null, attribution: s.attribution });
const owns = async (ctx: Context, user: string, organization: Row) => organization.owner_id === user || (await ctx.profile(user)).role === 'staff';
async function organization(ctx: Context, organizationId: string) {
    const row = (await ctx.db.prepare('SELECT * FROM organizations WHERE id=?').get(organizationId)) as Row | undefined;
    if (!row)
        fail(404, 'Organization not found.');
    return row;
}
async function campaign(ctx: Context, campaignId: string) {
    const row = (await ctx.db.prepare('SELECT * FROM campaigns WHERE id=?').get(campaignId)) as Row | undefined;
    if (!row)
        fail(404, 'Campaign not found.');
    return row;
}
const refs = (c: Row): Ref[] => JSON.parse(c.holes);
// Fictional first-party packs can be replayed on approved studio revisions.
// Commercial campaign membership remains the exact list reviewed at launch.
async function compatibleRefs(ctx: Context, c: Row, r: Ref): Promise<Ref[]> {
    if (!c.sample_brand)
        return [r];
    const versions = ((await ctx.db.prepare("SELECT version,json FROM holes WHERE id=? AND official=1 AND creator_id='studio' ORDER BY version DESC").all(r.holeId)) as Row[]).filter(h => JSON.parse(h.json).campaignId === c.id).map(h => ({ holeId: r.holeId, version: h.version }));
    return versions.length ? versions : [r];
}
const acceptedRefs = async (ctx: Context, c: Row) => (await Promise.all(refs(c).map(async (r) => (await compatibleRefs(ctx, c, r))))).flat();
const playableRefs = async (ctx: Context, c: Row) => (await Promise.all(refs(c).map(async (r) => (await compatibleRefs(ctx, c, r))[0])));
const campaignContains = async (ctx: Context, c: Row, h: HoleSnapshot) => (await acceptedRefs(ctx, c)).some(r => r.holeId === h.id && r.version === h.version);
const styleIds = (c: Row): string[] => JSON.parse(c.reward_styles);
async function campaignOwner(ctx: Context, user: string, c: Row) {
    if (!(await owns(ctx, user, (await organization(ctx, c.organization_id)))))
        fail(403, 'Only this organization or staff can change the campaign.');
}
async function eligible(ctx: Context, user: string, c: Row) { return (await Promise.all(refs(c).map(async (r) => { const versions = (await compatibleRefs(ctx, c, r)).map(h => h.version); return (await ctx.db.prepare(`SELECT a.* FROM attempts a LEFT JOIN tickets t ON t.id=a.ticket_id JOIN holes h ON h.id=a.hole_id AND h.version=a.version WHERE a.user_id=? AND a.hole_id=? AND a.version IN (${versions.map(() => '?').join(',')}) AND a.completed=1 AND a.expedition_id IS NULL AND t.draft_id IS NULL AND h.creator_id<>? AND a.created_at>=? AND (? = '' OR a.created_at<=?) ORDER BY CASE WHEN a.strokes<=json_extract(h.json,'$.par') THEN 0 ELSE 1 END,a.strokes,a.created_at LIMIT 1`).get(user, r.holeId, ...versions, user, c.started_at || c.created_at, c.ends_at || '', c.ends_at || '')) as Row | undefined; }))); }
async function progress(ctx: Context, user: string, c: Row) { const attempts = (await eligible(ctx, user, c)), completed = attempts.filter(Boolean).length; return { completed, total: attempts.length, parQualified: completed === attempts.length && (await Promise.all(attempts.map(async (a) => a!.strokes <= (await ctx.readHole(a!.hole_id, a!.version, true)).par))).every(Boolean) }; }
async function editionFor(ctx: Context, user: string, c: Row) { return (await ctx.profile(user)).editions.find(e => e.campaignId === c.id) || null; }
async function campaignView(ctx: Context, user: string, c: Row) { const series = (await ctx.db.prepare('SELECT id,cap,issued FROM edition_series WHERE campaign_id=?').get(c.id)) as Row | undefined; return { id: c.id, name: c.name, sampleBrand: !!c.sample_brand, state: c.state, paymentState: c.payment_state, organizationId: c.organization_id, route: c.route, holes: (await playableRefs(ctx, c)), rewardStyleIds: styleIds(c), progress: (await progress(ctx, user, c)), series: series ? { ...series, remaining: series.cap - series.issued } : null, ownedStyleIds: ((await ctx.db.prepare('SELECT style_id FROM style_entitlements WHERE user_id=?').all(user)) as Row[]).map(s => s.style_id), edition: (await editionFor(ctx, user, c)), startsAt: c.starts_at, endsAt: c.ends_at }; }
function campaignIsLive(ctx: Context, c: Row) { return c.state === 'live' && (!c.starts_at || ctx.now() >= c.starts_at) && (!c.ends_at || ctx.now() <= c.ends_at); }
async function rewardBase(ctx: Context, user: string, c: Row) {
    return await transaction(ctx.db, async () => {
        if (!campaignIsLive(ctx, c) || (await progress(ctx, user, c)).completed !== refs(c).length)
            return;
        const prior = (await ctx.db.prepare('SELECT 1 FROM campaign_completions WHERE campaign_id=? AND user_id=?').get(c.id, user));
        if (prior)
            return;
        const parts: PartId[] = [];
        for (const sid of styleIds(c)) {
            const style = (await ctx.db.prepare('SELECT * FROM part_styles WHERE id=? AND approved=1').get(sid)) as Row | undefined;
            if (!style)
                fail(422, 'Campaign reward style is unavailable.');
            (await ctx.db.prepare('INSERT OR IGNORE INTO style_entitlements VALUES(?,?,?,?)').run(user, sid, c.id, ctx.now()));
            parts.push(style.part_id);
        }
        (await ctx.grant(user, `campaign:${c.id}`, 'Campaign clear: ' + c.name, 0, 0, parts));
        (await ctx.db.prepare('INSERT INTO campaign_completions VALUES(?,?,?)').run(c.id, user, ctx.now()));
        (await ctx.recordEvent(user, 'campaign_completed', undefined, c.id));
        (await ctx.recordEvent(user, 'reward_granted', undefined, c.id, { styleIds: styleIds(c) }));
    });
}
async function contentReady(ctx: Context, c: Row) {
    if ((await organization(ctx, c.organization_id)).state !== 'verified')
        fail(422, 'Staff must verify the organization first.');
    if (!refs(c).length || !styleIds(c).length)
        fail(422, 'Choose course versions and an approved reward.');
    for (const r of refs(c)) {
        const h = (await ctx.readHole(r.holeId, r.version)), record = (await ctx.db.prepare('SELECT official FROM holes WHERE id=? AND version=?').get(r.holeId, r.version)) as Row;
        const proof = (await ctx.db.prepare('SELECT 1 FROM clear_proofs WHERE user_id=? AND hash=?').get(h.creatorId, h.hash || ''));
        if (!record.official && !proof)
            fail(422, 'Every campaign hole requires its exact creator clear proof.');
    }
    for (const sid of styleIds(c)) {
        const s = (await ctx.db.prepare('SELECT * FROM part_styles WHERE id=? AND approved=1').get(sid)) as Row | undefined;
        if (!s || s.organization_id !== c.organization_id)
            fail(422, 'Use an approved reward belonging to this organization.');
    }
}
/** Conservative GLB subset: static triangles, embedded binary and PNG, no URLs or executable extensions. */
export function validateGlb(bytes: Buffer, manifest: AssetManifest): {
    triangles: number;
    vertices: [
        number,
        number,
        number
    ][];
    faces: number[][];
} {
    if (bytes.length > 2 * 1024 * 1024)
        fail(422, 'GLB exceeds 2 MB.');
    if (bytes.length < 28 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length)
        fail(422, 'Malformed GLB version 2 header.');
    const jsonLength = bytes.readUInt32LE(12);
    if (jsonLength > 250000 || jsonLength % 4 || 20 + jsonLength > bytes.length || bytes.readUInt32LE(16) !== 0x4e4f534a)
        fail(422, 'Invalid GLB JSON chunk.');
    let doc: any;
    try {
        doc = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
    }
    catch {
        fail(422, 'GLB JSON could not be parsed.');
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc))
        fail(422, 'GLB metadata must be an object.');
    const walk = (v: any, depth = 0) => {
        if (depth > 20)
            fail(422, 'Asset metadata is too deeply nested.');
        if (!v || typeof v !== 'object')
            return;
        for (const [k, x] of Object.entries(v)) {
            if (['uri', 'extensions', 'extensionsUsed', 'extensionsRequired', 'script', 'scripts', 'extras'].includes(k))
                fail(422, 'External URIs, scripts, extras and extensions are not accepted.');
            walk(x, depth + 1);
        }
    };
    walk(doc);
    if (doc.asset?.version !== '2.0' || doc.animations?.length || doc.skins?.length || doc.cameras?.length)
        fail(422, 'Use a static glTF 2.0 triangle mesh.');
    if (!doc || typeof doc !== 'object' || Array.isArray(doc))
        fail(422, 'GLB metadata must be an object.');
    for (const key of ['nodes', 'meshes', 'materials', 'images', 'textures', 'bufferViews', 'accessors', 'buffers', 'scenes'])
        if (doc[key] !== undefined && !Array.isArray(doc[key]))
            fail(422, `GLB ${key} must be a bounded array.`);
    if ((doc.bufferViews?.length ?? 0) > 64 || (doc.accessors?.length ?? 0) > 64)
        fail(422, 'Use at most 64 buffer views and accessors.');
    const nodes = doc.nodes ?? [], meshes = doc.meshes ?? [], materials = doc.materials ?? [], images = doc.images ?? [], textures = doc.textures ?? [];
    if (nodes.length > 32 || meshes.length > 8 || materials.length > 8 || textures.length > 4 || images.length > 4 || !meshes.length)
        fail(422, 'Limit: 32 objects, 8 meshes/materials, and 4 textures.');
    const visiting = new Set<number>(), visited = new Set<number>();
    const visit = (i: number) => {
        if (!Number.isInteger(i) || !nodes[i] || visiting.has(i))
            fail(422, 'Malformed or cyclic node graph.');
        if (visited.has(i))
            return;
        visiting.add(i);
        const n = nodes[i];
        if (n.matrix || n.translation || n.rotation || n.scale)
            fail(422, 'Bake mesh transforms before importing.');
        if (n.skin !== undefined || n.camera !== undefined)
            fail(422, 'Only static mesh nodes are supported.');
        if (n.children !== undefined && (!Array.isArray(n.children) || n.children.length > 32))
            fail(422, 'Invalid child node list.');
        if (n.mesh !== undefined && (!Number.isInteger(n.mesh) || !meshes[n.mesh]))
            fail(422, 'Invalid mesh reference.');
        for (const child of n.children ?? [])
            visit(child);
        visiting.delete(i);
        visited.add(i);
    };
    for (let i = 0; i < nodes.length; i++)
        visit(i);
    for (const scene of doc.scenes ?? []) {
        if (!scene || !Array.isArray(scene.nodes) || scene.nodes.length > 32)
            fail(422, 'Invalid scene graph.');
        for (const node of scene.nodes)
            if (!Number.isInteger(node) || !nodes[node])
                fail(422, 'Scene references an unknown node.');
    }
    const binOffset = 20 + jsonLength;
    if (binOffset + 8 > bytes.length || bytes.readUInt32LE(binOffset + 4) !== 0x004e4942)
        fail(422, 'Provide one embedded BIN chunk.');
    const binLength = bytes.readUInt32LE(binOffset);
    if (binOffset + 8 + binLength !== bytes.length)
        fail(422, 'Malformed BIN chunk size.');
    const bin = bytes.subarray(binOffset + 8);
    if (doc.buffers?.length !== 1 || doc.buffers[0].byteLength > bin.length)
        fail(422, 'Provide one bounded embedded buffer.');
    for (const view of doc.bufferViews ?? [])
        if (!view || view.buffer !== 0 || !Number.isInteger(view.byteLength) || view.byteLength < 1 || !Number.isInteger(view.byteOffset ?? 0) || (view.byteOffset ?? 0) < 0 || (view.byteOffset ?? 0) + view.byteLength > bin.length)
            fail(422, 'Invalid buffer view bounds.');
    const accessor = (index: number) => {
        const a = doc.accessors?.[index], view = doc.bufferViews?.[a?.bufferView];
        if (!Number.isInteger(index) || !a || !view || view.buffer !== 0 || a.sparse || !Number.isInteger(a.count) || a.count < 1 || a.count > 30000)
            fail(422, 'Malformed accessor.');
        const components = a.type === 'VEC3' ? 3 : a.type === 'SCALAR' ? 1 : 0, bytesPer = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType as 5121 | 5123 | 5125 | 5126];
        if (!components || !bytesPer)
            fail(422, 'Unsupported mesh accessor.');
        const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = view.byteStride ?? components * bytesPer, end = start + (a.count - 1) * stride + components * bytesPer;
        if (!Number.isInteger(start) || !Number.isInteger(stride) || start < 0 || stride < components * bytesPer || stride > 256 || start % bytesPer || end > bin.length || end > (view.byteOffset ?? 0) + view.byteLength)
            fail(422, 'Accessor exceeds its buffer.');
        return { a, start, stride, bytesPer };
    };
    const vertices: [
        number,
        number,
        number
    ][] = [], faces: number[][] = [];
    let triangles = 0;
    for (const mesh of meshes) {
        if (!mesh || !Array.isArray(mesh.primitives) || !mesh.primitives.length || mesh.primitives.length > 16)
            fail(422, 'Use one to sixteen triangle primitives per mesh.');
        for (const p of mesh.primitives) {
            if (!p || (p.mode ?? 4) !== 4 || p.targets)
                fail(422, 'Only static triangle primitives are accepted.');
            const pos = accessor(p.attributes?.POSITION);
            if (pos.a.type !== 'VEC3' || pos.a.componentType !== 5126)
                fail(422, 'Positions must be finite float32 vectors.');
            const base = vertices.length;
            for (let i = 0; i < pos.a.count; i++) {
                const at = pos.start + i * pos.stride, x = bin.readFloatLE(at), y = bin.readFloatLE(at + 4), zv = bin.readFloatLE(at + 8);
                if (![x, y, zv].every(Number.isFinite) || Math.abs(x) > manifest.footprint.width / 2 + .001 || Math.abs(zv) > manifest.footprint.depth / 2 + .001 || y < -.01 || y > 1.5)
                    fail(422, 'Geometry exceeds its declared approved footprint or height.');
                vertices.push([x, y, zv]);
            }
            let indices: number[] = [];
            if (p.indices !== undefined) {
                const a = accessor(p.indices);
                if (a.a.type !== 'SCALAR' || ![5121, 5123, 5125].includes(a.a.componentType))
                    fail(422, 'Invalid triangle indices.');
                for (let i = 0; i < a.a.count; i++) {
                    const at = a.start + i * a.stride, n = a.bytesPer === 1 ? bin.readUInt8(at) : a.bytesPer === 2 ? bin.readUInt16LE(at) : bin.readUInt32LE(at);
                    if (n >= pos.a.count)
                        fail(422, 'Triangle index is outside its mesh.');
                    indices.push(n + base);
                }
            }
            else
                indices = Array.from({ length: pos.a.count }, (_, i) => i + base);
            if (indices.length % 3)
                fail(422, 'Triangle list is incomplete.');
            triangles += indices.length / 3;
            if (triangles > 10000)
                fail(422, 'GLB exceeds 10,000 triangles.');
            for (let i = 0; i < indices.length; i += 3)
                faces.push(indices.slice(i, i + 3));
        }
    }
    if (!triangles)
        fail(422, 'The asset contains no triangles.');
    for (const im of images) {
        if (im.mimeType !== 'image/png')
            fail(422, 'Embedded textures must be PNG.');
        const v = doc.bufferViews?.[im.bufferView];
        if (!v || v.buffer !== 0)
            fail(422, 'Invalid embedded image.');
        const start = v.byteOffset ?? 0, png = bin.subarray(start, start + v.byteLength);
        if (png.length < 24 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || png.readUInt32BE(16) > 1024 || png.readUInt32BE(20) > 1024)
            fail(422, 'Texture must be a valid PNG no larger than 1024 × 1024.');
    }
    return { triangles, vertices, faces };
}
function previewSvg(mesh: ReturnType<typeof validateGlb>) { const polys = mesh.faces.slice(0, 10000).map(f => `<polygon points="${f.map(i => { const [x, y, zv] = mesh.vertices[i]; return `${100 + x * 65 - zv * 30},${130 + zv * 32 + x * 15 - y * 70}`; }).join(' ')}" fill="#ee765f" stroke="#18342f" stroke-width="0.5"/>`).join(''); return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="#f4f1e7"/>${polys}</svg>`; }
async function paymentSecret(ctx: Context) { return ((await ctx.db.prepare("SELECT value FROM brand_settings WHERE key='test_payment_secret'").get()) as Row).value as string; }
export const signTestPayment = async (ctx: Context, payload: unknown) => createHmac('sha256', (await paymentSecret(ctx))).update(canonicalString(payload)).digest('hex');
export async function registerBrand(app: FastifyInstance, ctx: Context) {
    const { db, now } = ctx;
    const testPaymentsEnabled = ctx.enableDevFixtures && process.env.NODE_ENV !== 'production' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(ctx.origin);
    const requireTestPayments = () => { if (!testPaymentsEnabled)
        fail(404, 'Test checkout is unavailable. No real payment provider is configured.'); };
    (await db.exec(`CREATE TABLE IF NOT EXISTS organizations(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,state TEXT NOT NULL,sample_brand INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),name TEXT NOT NULL,route TEXT NOT NULL,state TEXT NOT NULL,payment_state TEXT NOT NULL,holes TEXT NOT NULL,reward_styles TEXT NOT NULL,sample_brand INTEGER NOT NULL DEFAULT 0,starts_at TEXT,ends_at TEXT,started_at TEXT,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS part_styles(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),name TEXT NOT NULL,part_id TEXT NOT NULL,campaign_id TEXT NOT NULL,source_hole_id TEXT NOT NULL,asset_id TEXT,attribution TEXT NOT NULL,approved INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS style_entitlements(user_id TEXT NOT NULL REFERENCES users(id),style_id TEXT NOT NULL REFERENCES part_styles(id),campaign_id TEXT NOT NULL,acquired_at TEXT NOT NULL,PRIMARY KEY(user_id,style_id));
 CREATE TABLE IF NOT EXISTS campaign_completions(campaign_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,PRIMARY KEY(campaign_id,user_id));
 CREATE TABLE IF NOT EXISTS campaign_publications(campaign_id TEXT NOT NULL,hole_id TEXT NOT NULL,version INTEGER NOT NULL,part_count INTEGER NOT NULL,PRIMARY KEY(campaign_id,hole_id,version));
 CREATE TABLE IF NOT EXISTS managed_briefs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),json TEXT NOT NULL,status TEXT NOT NULL,quote_cents INTEGER,note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS ingestion_tokens(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),token_hash TEXT NOT NULL UNIQUE,revoked INTEGER NOT NULL DEFAULT 0,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS asset_imports(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),external_id TEXT NOT NULL,manifest TEXT NOT NULL,mesh BLOB NOT NULL,preview TEXT NOT NULL,triangles INTEGER NOT NULL,state TEXT NOT NULL,review_note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,UNIQUE(organization_id,external_id));
 CREATE TABLE IF NOT EXISTS test_payments(id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),amount INTEGER NOT NULL,state TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS payment_events(id TEXT PRIMARY KEY,payment_id TEXT NOT NULL,payload_hash TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS brand_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);`));
    (await db.prepare('INSERT OR IGNORE INTO brand_settings VALUES(?,?)').run('test_payment_secret', process.env.TEST_PAYMENT_SECRET || randomBytes(32).toString('hex')));
    (await seedBrandFixtures(ctx));
    ctx.validatePlacement.push(async (user, hole) => {
        const errors: string[] = [];
        for (const p of hole.objects) {
            if (!p.styleId)
                continue;
            const s = (await db.prepare('SELECT * FROM part_styles WHERE id=? AND approved=1').get(p.styleId)) as Row | undefined;
            if (!s || s.part_id !== p.partId)
                errors.push('Choose an approved style for this mechanical part.');
            else if (!(await db.prepare('SELECT 1 FROM style_entitlements WHERE user_id=? AND style_id=?').get(user, p.styleId)))
                errors.push('Complete the source campaign before using this style.');
        }
        return errors;
    });
    ctx.afterAttempt.push(async (e) => {
        if (!e.result.completed || e.ticket?.draft_id || e.ticket?.expedition_id || e.ticket?.daily_run_id)
            return;
        for (const c of (await db.prepare("SELECT * FROM campaigns WHERE state='live'").all()) as Row[])
            if ((await campaignContains(ctx, c, e.hole)))
                (await rewardBase(ctx, e.userId, c));
    });
    // Published snapshots remain immutable; campaign membership is a separate frozen reference list.
    // Custom campaigns therefore attach their event attribution here, without rewriting hole JSON.
    ctx.afterAttempt.push(async (e) => {
        if (!e.result.completed || e.ticket?.draft_id || e.ticket?.expedition_id || e.ticket?.daily_run_id)
            return;
        for (const c of (await db.prepare("SELECT * FROM campaigns WHERE state='live'").all()) as Row[])
            if (c.id !== e.hole.campaignId && (await campaignContains(ctx, c, e.hole)))
                (await ctx.recordEvent(e.userId, 'hole_completed', e.hole.id, c.id, { attemptId: e.result.id, strokes: e.result.strokes }));
    });
    app.addHook('onResponse', async (request, reply) => {
        if (reply.statusCode !== 200)
            return;
        let hole: HoleSnapshot | undefined, event = '';
        if (request.method === 'GET' && request.routeOptions.url === '/api/holes/:id') {
            const p = request.params as {
                id: string;
            }, q = request.query as {
                v?: string;
            };
            hole = (await ctx.readHole(p.id, q.v ? Number(q.v) : undefined, true));
            event = 'course_opened';
        }
        else if (request.method === 'POST' && request.routeOptions.url === '/api/attempts/start') {
            const b = request.body as {
                holeId: string;
                version: number;
                draftId?: string;
                expeditionId?: string;
                dailyRunId?: string;
            };
            if (!b.draftId && !b.expeditionId && !b.dailyRunId) {
                hole = (await ctx.readHole(b.holeId, b.version, true));
                event = 'hole_started';
            }
        }
        if (hole)
            for (const c of (await db.prepare("SELECT * FROM campaigns WHERE state='live'").all()) as Row[])
                if (c.id !== hole.campaignId && (await campaignContains(ctx, c, hole)))
                    (await ctx.recordEvent(request.userId || null, event, hole.id, c.id));
    });
    ctx.afterPublish.push(async (user, hole) => {
        const counts = new Map<string, number>();
        for (const p of hole.objects) {
            if (!p.styleId)
                continue;
            const style = (await db.prepare('SELECT campaign_id FROM part_styles WHERE id=? AND approved=1').get(p.styleId)) as Row | undefined;
            if (style)
                counts.set(style.campaign_id, (counts.get(style.campaign_id) ?? 0) + 1);
        }
        for (const [cid, count] of counts)
            if ((await db.prepare('INSERT OR IGNORE INTO campaign_publications VALUES(?,?,?,?)').run(cid, hole.id, hole.version, count)).changes)
                (await ctx.recordEvent(user, 'reward_part_published', hole.id, cid, { count, version: hole.version }));
    });
    app.get('/api/campaigns', async (request) => (await Promise.all(((await db.prepare("SELECT * FROM campaigns WHERE state IN ('live','scheduled','ended','suspended') ORDER BY created_at,id").all()) as Row[]).map(async (c) => (await campaignView(ctx, request.userId, c))))));
    app.get('/api/campaigns/:id', async (request) => {
        const c = (await campaign(ctx, (request.params as {
            id: string;
        }).id));
        if (!['live', 'scheduled', 'ended', 'suspended'].includes(c.state))
            (await campaignOwner(ctx, request.userId, c));
        return (await campaignView(ctx, request.userId, c));
    });
    app.get('/api/styles', async (request) => ({ styles: ((await db.prepare('SELECT * FROM part_styles WHERE approved=1').all()) as Row[]).map(publicStyle), ownedIds: ((await db.prepare('SELECT style_id FROM style_entitlements WHERE user_id=?').all(request.userId)) as Row[]).map(s => s.style_id) }));
    app.get('/api/assets/fixture', async () => ({ manifestTemplate: JSON.parse(readFileSync(new URL('../../../fixtures/asset-manifest-valid.json', import.meta.url), 'utf8')), glbBase64: readFileSync(new URL('../../../fixtures/original-cap.glb', import.meta.url)).toString('base64'), label: 'Original local fixture — change organization and campaign IDs; normal credentials and review still apply.' }));
    app.get('/api/styles/:id', async (request) => {
        const s = (await db.prepare('SELECT * FROM part_styles WHERE id=? AND approved=1').get((request.params as {
            id: string;
        }).id)) as Row | undefined;
        if (!s)
            fail(404, 'Style not found.');
        (await ctx.recordEvent(request.userId, 'origin_visited', s.source_hole_id, s.campaign_id));
        const origin = (await db.prepare('SELECT removed FROM holes WHERE id=? ORDER BY version DESC LIMIT 1').get(s.source_hole_id)) as Row | undefined;
        return { ...publicStyle(s), sourceRemoved: !!origin?.removed, alternativeUnlock: 'The ordinary mechanic remains available through developer packs and play/create levels.' };
    });
    app.get('/api/editions/:id', async (request) => {
        const e = (await db.prepare('SELECT e.*,s.cap,s.part_id,s.style_id,u.name FROM editions e JOIN edition_series s ON s.id=e.series_id JOIN users u ON u.id=e.user_id WHERE e.id=?').get((request.params as {
            id: string;
        }).id)) as Row | undefined;
        if (!e)
            fail(404, 'Edition not found.');
        return { id: e.id, seriesId: e.series_id, serial: e.serial, cap: e.cap, partId: e.part_id, styleId: e.style_id, ownerName: e.name, acquiredAt: e.acquired_at, campaignId: e.campaign_id, holeId: e.hole_id, version: e.version };
    });
    app.post('/api/campaigns/:id/claim', async (request) => await transaction(db, async () => {
        const c = (await campaign(ctx, (request.params as {
            id: string;
        }).id));
        return (await transaction(db, async () => {
            (await rewardBase(ctx, request.userId, c));
            const old = (await editionFor(ctx, request.userId, c));
            if (old)
                return { profile: (await ctx.profile(request.userId)), styles: styleIds(c), edition: old, soldOut: false };
            if (!campaignIsLive(ctx, c))
                fail(409, 'This campaign is not currently accepting claims. Earned base styles remain yours.');
            if (!(await progress(ctx, request.userId, c)).parQualified)
                fail(422, 'Clear every campaign hole at par or better to claim its limited edition.');
            const series = (await db.prepare('SELECT * FROM edition_series WHERE campaign_id=?').get(c.id)) as Row | undefined;
            if (!series)
                return { profile: (await ctx.profile(request.userId)), styles: styleIds(c), edition: null, soldOut: false };
            if (!(await db.prepare('UPDATE edition_series SET issued=issued+1 WHERE id=? AND issued<cap').run(series.id)).changes)
                return { profile: (await ctx.profile(request.userId)), styles: styleIds(c), edition: null, soldOut: true };
            const serial = ((await db.prepare('SELECT issued FROM edition_series WHERE id=?').get(series.id)) as Row).issued, proof = (await eligible(ctx, request.userId, c)).at(-1)!;
            (await db.prepare('INSERT INTO editions VALUES(?,?,?,?,?,?,?,?,?,?)').run(uid(), series.id, serial, request.userId, `edition:${series.id}:${request.userId}`, c.id, proof.hole_id, proof.version, proof.id, now()));
            (await ctx.recordEvent(request.userId, 'edition_granted', proof.hole_id, c.id, { serial, seriesId: series.id }));
            return { profile: (await ctx.profile(request.userId)), styles: styleIds(c), edition: (await editionFor(ctx, request.userId, c)), soldOut: false };
        }));
    }));
    app.get('/api/studio', async (request) => { const staff = (await ctx.profile(request.userId)).role === 'staff'; const orgs = ((await db.prepare('SELECT * FROM organizations WHERE owner_id=? OR ?=1').all(request.userId, +staff)) as Row[]).map(o => ({ id: o.id, name: o.name, state: o.state, sampleBrand: !!o.sample_brand })); const ids = new Set(orgs.map(o => o.id)); return { organizations: orgs, campaigns: (await Promise.all(((await db.prepare('SELECT * FROM campaigns').all()) as Row[]).filter(c => ids.has(c.organization_id)).map(async (c) => (await campaignView(ctx, request.userId, c))))), briefs: ((await db.prepare('SELECT * FROM managed_briefs WHERE user_id=? OR ?=1').all(request.userId, +staff)) as Row[]).map(b => ({ id: b.id, ...JSON.parse(b.json), status: b.status, quoteCents: b.quote_cents, note: b.note })), imports: ((await db.prepare('SELECT id,organization_id,external_id,manifest,triangles,state,review_note FROM asset_imports').all()) as Row[]).filter(a => ids.has(a.organization_id)).map(a => ({ id: a.id, manifest: JSON.parse(a.manifest), triangles: a.triangles, state: a.state, note: a.review_note, previewUrl: `/api/assets/${a.id}/preview.svg` })), paymentMode: testPaymentsEnabled ? 'test' : 'unavailable', verificationMode: testPaymentsEnabled ? 'local-staff' : 'staff-review' }; });
    app.post('/api/organizations', async (request) => await transaction(db, async () => {
        const body = parse<{
            name: string;
        }>(z.object({ name: z.string().trim().min(2).max(80) }).strict(), request.body), oid = uid();
        (await db.prepare('INSERT INTO organizations VALUES(?,?,?,?,0,?)').run(oid, request.userId, body.name, 'unverified', now()));
        return { id: oid, name: body.name, state: 'unverified' };
    }));
    app.post('/api/organizations/:id/request-verification', async (request) => await transaction(db, async () => {
        const o = (await organization(ctx, (request.params as {
            id: string;
        }).id));
        if (!(await owns(ctx, request.userId, o)))
            fail(403, 'This organization belongs to someone else.');
        (await db.prepare('UPDATE organizations SET state=? WHERE id=?').run('verification_pending', o.id));
        (await ctx.audit(request.userId, 'organization_verification_requested', o.id));
        return { id: o.id, state: 'verification_pending' };
    }));
    app.post('/api/organizations/:id/verify', async (request) => await transaction(db, async () => {
        (await ctx.requireRole(request, ['staff']));
        const o = (await organization(ctx, (request.params as {
            id: string;
        }).id)), body = parse<{
            decision: 'approve' | 'reject';
            note: string;
        }>(z.object({ decision: z.enum(['approve', 'reject']), note }).strict(), request.body);
        if (o.state !== 'verification_pending')
            fail(409, 'The organization has not requested verification.');
        (await transaction(db, async () => { (await db.prepare('UPDATE organizations SET state=? WHERE id=?').run(body.decision === 'approve' ? 'verified' : 'rejected', o.id)); (await ctx.audit(request.userId, 'organization_verification_' + body.decision, o.id, { note: body.note, mode: 'local-staff' })); }));
        return { id: o.id, state: body.decision === 'approve' ? 'verified' : 'rejected' };
    }));
    app.post('/api/managed-briefs', async (request) => await transaction(db, async () => { const body = parse(z.object({ contact: z.string().trim().min(3).max(200), theme: z.string().trim().min(3).max(200), requestedParts: z.array(z.enum(PART_IDS)).min(1).max(20), objective: z.string().trim().min(3).max(500), startDate: z.iso.date(), endDate: z.iso.date() }).strict().refine(v => v.endDate >= v.startDate, 'End date must follow start date.'), request.body), bid = uid(); (await db.prepare('INSERT INTO managed_briefs(id,user_id,json,status,created_at) VALUES(?,?,?,?,?)').run(bid, request.userId, JSON.stringify(body), 'submitted', now())); return { id: bid, ...body as object, status: 'submitted' }; }));
    app.post('/api/managed-briefs/:id/review', async (request) => await transaction(db, async () => {
        (await ctx.requireRole(request, ['staff']));
        const body = parse<{
            status: string;
            quoteCents?: number;
            note: string;
        }>(z.object({ status: z.enum(['reviewing', 'quoted', 'accepted', 'rejected']), quoteCents: z.number().int().min(0).max(10000000).optional(), note }).strict(), request.body), bid = (request.params as {
            id: string;
        }).id;
        if (!(await db.prepare('UPDATE managed_briefs SET status=?,quote_cents=?,note=? WHERE id=?').run(body.status, body.quoteCents ?? null, body.note, bid)).changes)
            fail(404, 'Brief not found.');
        (await ctx.audit(request.userId, 'managed_brief_review', bid, body));
        return { id: bid, ...body };
    }));
    app.post('/api/campaigns', async (request) => await transaction(db, async () => {
        const body = parse<{
            organizationId: string;
            name: string;
            holeRefs: Ref[];
            rewardStyleIds: string[];
            route: string;
            startsAt?: string;
            endsAt?: string;
        }>(z.object({ organizationId: id, name: z.string().trim().min(2).max(80), holeRefs: z.array(ref).min(1).max(9), rewardStyleIds: z.array(id).max(8), route: z.enum(['self-service', 'managed']), startsAt: z.iso.datetime().optional(), endsAt: z.iso.datetime().optional() }).strict(), request.body);
        const org = (await organization(ctx, body.organizationId));
        if (!(await owns(ctx, request.userId, org)))
            fail(403, 'This organization belongs to someone else.');
        for (const r of body.holeRefs) {
            const h = (await ctx.readHole(r.holeId, r.version));
            if (h.creatorId !== request.userId && (await ctx.profile(request.userId)).role !== 'staff')
                fail(403, 'Use course versions published by your organization owner.');
        }
        if (body.endsAt && body.startsAt && body.endsAt <= body.startsAt)
            fail(400, 'End date must follow start date.');
        const cid = uid();
        (await db.prepare('INSERT INTO campaigns VALUES(?,?,?,?,?,?,?,?,0,?,?,NULL,?)').run(cid, org.id, body.name, body.route, 'draft', 'test_pending', JSON.stringify(body.holeRefs), JSON.stringify(body.rewardStyleIds), body.startsAt ?? null, body.endsAt ?? null, now()));
        return (await campaignView(ctx, request.userId, (await campaign(ctx, cid))));
    }));
    app.post('/api/campaigns/:id/configure', async (request) => await transaction(db, async () => {
        const c = (await campaign(ctx, (request.params as {
            id: string;
        }).id));
        (await campaignOwner(ctx, request.userId, c));
        if (!['draft', 'rejected', 'verified'].includes(c.state))
            fail(409, 'Return to draft review before editing campaign content.');
        const body = parse<{
            holeRefs: Ref[];
            rewardStyleIds: string[];
        }>(z.object({ holeRefs: z.array(ref).min(1).max(9), rewardStyleIds: z.array(id).min(1).max(8) }).strict(), request.body);
        for (const r of body.holeRefs) {
            const h = (await ctx.readHole(r.holeId, r.version));
            if (h.creatorId !== (await organization(ctx, c.organization_id)).owner_id && (await ctx.profile(request.userId)).role !== 'staff')
                fail(403, 'Use your own published course versions.');
        }
        (await db.prepare('UPDATE campaigns SET holes=?,reward_styles=? WHERE id=?').run(JSON.stringify(body.holeRefs), JSON.stringify(body.rewardStyleIds), c.id));
        (await ctx.audit(request.userId, 'campaign_configured', c.id, body));
        return (await campaignView(ctx, request.userId, (await campaign(ctx, c.id))));
    }));
    app.post('/api/campaigns/:id/transition', async (request) => await transaction(db, async () => {
        const c = (await campaign(ctx, (request.params as {
            id: string;
        }).id));
        (await campaignOwner(ctx, request.userId, c));
        const body = parse<{
            state: string;
            note?: string;
        }>(z.object({ state: stateSchema, note: note.optional() }).strict(), request.body), staff = (await ctx.profile(request.userId)).role === 'staff';
        const allowed: Record<string, string[]> = { draft: ['verification_pending'], verification_pending: ['verified', 'rejected'], verified: ['content_review'], content_review: ['ready', 'rejected'], ready: ['scheduled', 'live'], scheduled: ['live', 'ended'], live: ['ended', 'suspended'], ended: [], rejected: ['draft'], suspended: ['ready', 'ended'] };
        if (!allowed[c.state]?.includes(body.state))
            fail(409, `Cannot move ${c.state} to ${body.state}.`);
        if (['verified', 'ready', 'rejected', 'suspended'].includes(body.state) && !staff)
            fail(403, 'A staff review is required for this transition.');
        if (body.state === 'verified' && (await organization(ctx, c.organization_id)).state !== 'verified')
            fail(422, 'Organization verification is still pending.');
        if (['content_review', 'ready', 'scheduled', 'live'].includes(body.state))
            (await contentReady(ctx, c));
        if (['scheduled', 'live'].includes(body.state) && !c.sample_brand && !testPaymentsEnabled)
            fail(422, 'Commercial campaign launch is unavailable. No real payment provider is configured.');
        if (['scheduled', 'live'].includes(body.state) && !['not_required', 'test_paid'].includes(c.payment_state))
            fail(422, 'Finish the labeled test checkout before launch.');
        if (body.state === 'scheduled' && (!c.starts_at || c.starts_at <= now()))
            fail(422, 'A scheduled campaign needs a future start date.');
        if (body.state === 'live' && c.starts_at && c.starts_at > now())
            fail(422, 'The campaign start date has not arrived.');
        (await transaction(db, async () => { (await db.prepare('UPDATE campaigns SET state=?,started_at=CASE WHEN ?=\'live\' THEN COALESCE(started_at,?) ELSE started_at END WHERE id=?').run(body.state, body.state, now(), c.id)); (await ctx.audit(request.userId, 'campaign_transition', c.id, { from: c.state, to: body.state, note: body.note, mode: 'local-test' })); }));
        return (await campaignView(ctx, request.userId, (await campaign(ctx, c.id))));
    }));
    app.post('/api/organizations/:id/tokens', async (request) => await transaction(db, async () => {
        const o = (await organization(ctx, (request.params as {
            id: string;
        }).id));
        if (!(await owns(ctx, request.userId, o)) || o.state !== 'verified')
            fail(403, 'Only a verified organization owner can create ingestion credentials.');
        const token = randomBytes(32).toString('base64url'), tid = uid();
        (await db.prepare('INSERT INTO ingestion_tokens VALUES(?,?,?,0,?,?)').run(tid, o.id, hash(token), ctx.clock() + 30 * 86400000, now()));
        (await ctx.audit(request.userId, 'ingestion_token_created', tid, { organizationId: o.id }));
        return { id: tid, token, expiresAt: new Date(ctx.clock() + 30 * 86400000).toISOString(), scope: 'asset-import', organizationId: o.id };
    }));
    app.post('/api/organizations/:id/tokens/:tokenId/revoke', async (request) => await transaction(db, async () => {
        const p = request.params as {
            id: string;
            tokenId: string;
        }, o = (await organization(ctx, p.id));
        if (!(await owns(ctx, request.userId, o)))
            fail(403, 'This credential belongs to someone else.');
        (await db.prepare('UPDATE ingestion_tokens SET revoked=1 WHERE id=? AND organization_id=?').run(p.tokenId, p.id));
        (await ctx.audit(request.userId, 'ingestion_token_revoked', p.tokenId));
        return { revoked: true };
    }));
    app.post('/api/assets/import', { bodyLimit: 3000000 }, async (request) => await transaction(db, async () => {
        const bearer = request.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{40,100})$/)?.[1];
        const token = bearer ? (await db.prepare('SELECT * FROM ingestion_tokens WHERE token_hash=? AND revoked=0 AND expires_at>?').get(hash(bearer), ctx.clock())) as Row | undefined : undefined;
        if (!token)
            fail(401, 'Provide a valid, unrevoked organization ingestion token.');
        const body = parse<{
            manifest: AssetManifest;
            glbBase64: string;
        }>(z.object({ manifest: assetManifestSchema, glbBase64: z.string().max(2800000).regex(/^[A-Za-z0-9+/]*={0,2}$/) }).strict(), request.body);
        if (token.organization_id !== body.manifest.organizationId)
            fail(403, 'This token is scoped to a different organization.');
        const o = (await organization(ctx, token.organization_id));
        if (o.state !== 'verified')
            fail(403, 'Organization verification is required.');
        const c = (await campaign(ctx, body.manifest.sourceCampaign));
        if (c.organization_id !== o.id)
            fail(403, 'The source campaign belongs to another organization.');
        const count = ((await db.prepare('SELECT COUNT(*) n FROM asset_imports WHERE organization_id=? AND created_at>?').get(o.id, new Date(ctx.clock() - 60000).toISOString())) as Row).n;
        if (count >= 10)
            fail(429, 'This organization can import at most ten assets per minute.');
        const maxFootprint = { bumper: [1, 1], wedge: [1.2, 1.2], rail: [8, .3], gate: [8, .3] }[body.manifest.baseMechanicId];
        if (body.manifest.footprint.width > maxFootprint[0] || body.manifest.footprint.depth > maxFootprint[1])
            fail(422, 'This geometry exceeds the approved base mechanic footprint.');
        const bytes = Buffer.from(body.glbBase64, 'base64'), mesh = validateGlb(bytes, body.manifest), assetId = uid();
        try {
            (await db.prepare('INSERT INTO asset_imports VALUES(?,?,?,?,?,?,?,\'quarantined\',\'\',?)').run(assetId, o.id, body.manifest.externalAssetId, JSON.stringify(body.manifest), bytes, previewSvg(mesh), mesh.triangles, now()));
        }
        catch (e) {
            if (String(e).includes('UNIQUE'))
                fail(409, 'This organization already imported that external asset ID.');
            throw e;
        }
        (await ctx.audit(o.owner_id, 'asset_quarantined', assetId, { organizationId: o.id, triangles: mesh.triangles }));
        return { id: assetId, state: 'quarantined', triangles: mesh.triangles, previewUrl: `/api/assets/${assetId}/preview.svg` };
    }));
    app.get('/api/assets/:id/preview.svg', async (request, reply) => {
        const a = (await db.prepare('SELECT * FROM asset_imports WHERE id=?').get((request.params as {
            id: string;
        }).id)) as Row | undefined;
        if (!a)
            fail(404, 'Asset not found.');
        if (a.state !== 'approved' && !(await owns(ctx, request.userId, (await organization(ctx, a.organization_id)))))
            fail(403, 'This asset is still quarantined.');
        return reply.type('image/svg+xml').send(a.preview);
    });
    app.get('/api/assets/:id/mesh.glb', async (request, reply) => {
        const a = (await db.prepare("SELECT mesh FROM asset_imports WHERE id=? AND state='approved'").get((request.params as {
            id: string;
        }).id)) as Row | undefined;
        if (!a)
            fail(404, 'Approved asset not found.');
        return reply.type('model/gltf-binary').send(Buffer.from(a.mesh));
    });
    app.post('/api/assets/:id/review', async (request) => await transaction(db, async () => {
        (await ctx.requireRole(request, ['staff']));
        const a = (await db.prepare('SELECT * FROM asset_imports WHERE id=?').get((request.params as {
            id: string;
        }).id)) as Row | undefined;
        if (!a)
            fail(404, 'Asset not found.');
        if (a.state !== 'quarantined')
            fail(409, 'This import already has a review decision.');
        const body = parse<{
            decision: 'approve' | 'reject';
            note: string;
        }>(z.object({ decision: z.enum(['approve', 'reject']), note }).strict(), request.body), manifest = JSON.parse(a.manifest) as AssetManifest, sid = `asset-${a.id}`;
        (await transaction(db, async () => {
            (await db.prepare('UPDATE asset_imports SET state=?,review_note=? WHERE id=?').run(body.decision === 'approve' ? 'approved' : 'rejected', body.note, a.id));
            if (body.decision === 'approve') {
                const c = (await campaign(ctx, manifest.sourceCampaign));
                (await db.prepare('INSERT INTO part_styles VALUES(?,?,?,?,?,?,?,?,1)').run(sid, a.organization_id, manifest.displayName, manifest.baseMechanicId, c.id, refs(c)[0].holeId, a.id, manifest.attribution));
                const o = (await organization(ctx, a.organization_id));
                (await db.prepare('INSERT OR IGNORE INTO style_entitlements VALUES(?,?,?,?)').run(o.owner_id, sid, c.id, now()));
                (await ctx.grant(o.owner_id, `asset-approved:${a.id}`, 'Approved brand asset', 0, 0, [manifest.baseMechanicId]));
            }
            (await ctx.audit(request.userId, 'asset_' + body.decision, a.id, { note: body.note }));
        }));
        return { id: a.id, state: body.decision === 'approve' ? 'approved' : 'rejected', styleId: body.decision === 'approve' ? sid : null };
    }));
    app.post('/api/campaigns/:id/checkout', async (request) => await transaction(db, async () => {
        requireTestPayments();
        const c = (await campaign(ctx, (request.params as {
            id: string;
        }).id));
        (await campaignOwner(ctx, request.userId, c));
        if ((await organization(ctx, c.organization_id)).state !== 'verified')
            fail(422, 'Verify the organization before test checkout.');
        const prior = (await db.prepare("SELECT * FROM test_payments WHERE campaign_id=? AND state IN ('pending','paid') ORDER BY created_at DESC LIMIT 1").get(c.id)) as Row | undefined;
        if (prior)
            return { id: prior.id, mode: 'test', label: 'Test checkout — no money charged', amountCents: prior.amount, currency: 'USD', state: prior.state };
        const pid = uid(), amount = Math.max(100, Math.min(1000000, Number(process.env.TEST_CAMPAIGN_PRICE_CENTS) || 20000));
        (await db.prepare('INSERT INTO test_payments VALUES(?,?,?,?,?,?)').run(pid, c.id, request.userId, amount, 'pending', now()));
        return { id: pid, mode: 'test', label: 'Test checkout — no money charged', amountCents: amount, currency: 'USD', state: 'pending' };
    }));
    app.post('/api/payments/test-webhook', async (request) => await transaction(db, async () => {
        requireTestPayments();
        const body = parse<{
            eventId: string;
            paymentId: string;
            status: 'paid';
            amount: number;
            currency: 'USD';
        }>(z.object({ eventId: id, paymentId: id, status: z.literal('paid'), amount: z.number().int().positive(), currency: z.literal('USD') }).strict(), request.body), signature = String(request.headers['x-test-signature'] || ''), expected = (await signTestPayment(ctx, body));
        if (!/^[a-f0-9]{64}$/.test(signature) || !timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex')))
            fail(401, 'Invalid test-provider webhook signature.');
        return (await transaction(db, async () => {
            const seen = (await db.prepare('SELECT payload_hash FROM payment_events WHERE id=?').get(body.eventId)) as Row | undefined;
            if (seen) {
                if (seen.payload_hash !== hash(body))
                    fail(409, 'The webhook event ID was reused with different data.');
                return { received: true, duplicate: true, mode: 'test' };
            }
            const payment = (await db.prepare('SELECT * FROM test_payments WHERE id=?').get(body.paymentId)) as Row | undefined;
            if (!payment || payment.amount !== body.amount)
                fail(422, 'The test payment amount or reference does not match.');
            (await db.prepare('INSERT INTO payment_events VALUES(?,?,?,?)').run(body.eventId, payment.id, hash(body), now()));
            (await db.prepare("UPDATE test_payments SET state='paid' WHERE id=?").run(payment.id));
            (await db.prepare("UPDATE campaigns SET payment_state='test_paid' WHERE id=?").run(payment.campaign_id));
            (await ctx.audit('test-provider', 'test_payment_confirmed', payment.id, { eventId: body.eventId, amount: body.amount, currency: 'USD', mode: 'test' }));
            return { received: true, duplicate: false, mode: 'test' };
        }));
    }));
    app.post('/api/payments/:id/test-complete', async (request) => {
        requireTestPayments();
        const payment = (await db.prepare('SELECT * FROM test_payments WHERE id=?').get((request.params as {
            id: string;
        }).id)) as Row | undefined;
        if (!payment)
            fail(404, 'Test payment not found.');
        (await campaignOwner(ctx, request.userId, (await campaign(ctx, payment.campaign_id))));
        const payload = { eventId: `test-${payment.id}`, paymentId: payment.id, status: 'paid', amount: payment.amount, currency: 'USD' }, response = await app.inject({ method: 'POST', url: '/api/payments/test-webhook', headers: { 'x-test-signature': (await signTestPayment(ctx, payload)) }, payload });
        if (response.statusCode !== 200)
            fail(response.statusCode, response.json().error);
        return { id: payment.id, state: 'paid', mode: 'test', label: 'Test payment completed — no money charged' };
    });
    app.get('/api/campaigns/:id/analytics', async (request) => {
        const c = (await campaign(ctx, (request.params as {
            id: string;
        }).id));
        (await campaignOwner(ctx, request.userId, c));
        const events = (await db.prepare("SELECT e.event,COUNT(*) count,COUNT(DISTINCT e.user_id) participants FROM events e LEFT JOIN users u ON u.id=e.user_id WHERE e.campaign_id=? AND COALESCE(u.role,'player')<>'staff' GROUP BY e.event").all(c.id)) as Row[];
        const attempts = (await Promise.all((await acceptedRefs(ctx, c)).map(async (r) => (await db.prepare("SELECT a.strokes,a.completed,u.email IS NOT NULL authenticated,a.user_id FROM attempts a JOIN users u ON u.id=a.user_id LEFT JOIN tickets t ON t.id=a.ticket_id WHERE a.hole_id=? AND a.version=? AND a.expedition_id IS NULL AND t.draft_id IS NULL AND u.role<>'staff'").all(r.holeId, r.version)) as Row[]))).flat();
        const scores = attempts.filter(a => a.completed).map(a => a.strokes).sort((a, b) => a - b), middle = Math.floor(scores.length / 2), median = scores.length ? (scores.length % 2 ? scores[middle] : (scores[middle - 1] + scores[middle]) / 2) : null;
        return { campaignId: c.id, events: Object.fromEntries(events.map(e => [e.event, { count: e.count, participants: e.participants }])), attempts: attempts.length, completions: scores.length, completionRate: attempts.length ? scores.length / attempts.length : null, medianStrokes: median, uniqueParticipants: new Set(attempts.map(a => a.user_id)).size, authenticatedParticipants: new Set(attempts.filter(a => a.authenticated).map(a => a.user_id)).size, guestParticipants: new Set(attempts.filter(a => !a.authenticated).map(a => a.user_id)).size, publishedPlacements: ((await db.prepare('SELECT COALESCE(SUM(part_count),0) n FROM campaign_publications WHERE campaign_id=?').get(c.id)) as Row).n, definitions: 'Unique participants use persistent server account/guest IDs. Account upgrade retains that ID; separate guest sessions are separate people for this local metric. Staff actions, draft tests and expeditions are excluded. Completed/finished attempts define the completion rate; an opened course is never counted as a completion. No emails or raw attempt histories are exposed.' };
    });
}
async function seedBrandFixtures(ctx: Context) {
    const { db, now } = ctx;
    (await transaction(db, async () => {
        (await db.prepare("INSERT OR IGNORE INTO users(id,name,role,created_at) VALUES('sample-studio','Sample studio fixture','staff',?)").run(now()));
        for (const spec of [{ id: 'cloudberry', pack: 'cloudberry', name: 'Cloudberry Soda', part: 'bumper', style: 'cloudberry-cap', styleName: 'Cloudberry bottle cap', cap: 16 }, { id: 'moss-marble', pack: 'moss-marble', name: 'Moss & Marble', part: 'gate', style: 'moss-stone-gate', styleName: 'Moss stone gate', cap: 12 }]) {
            const pack = PACKS.find(p => p.id === spec.pack)!;
            (await db.prepare('INSERT OR IGNORE INTO organizations VALUES(?,?,?,?,1,?)').run(spec.id + '-org', 'sample-studio', spec.name, 'verified', now()));
            (await db.prepare('INSERT OR IGNORE INTO campaigns VALUES(?,?,?,?,?,?,?,?,1,NULL,NULL,?,?)').run(spec.id, spec.id + '-org', spec.name, 'sample', 'live', 'not_required', JSON.stringify(pack.holeIds.map(holeId => ({ holeId, version: 1 }))), JSON.stringify(spec.id === 'moss-marble' ? [spec.style, 'moss-stone-rail'] : [spec.style]), now(), now()));
            (await db.prepare('INSERT OR IGNORE INTO part_styles VALUES(?,?,?,?,?,?,NULL,?,1)').run(spec.style, spec.id + '-org', spec.styleName, spec.part, spec.id, pack.holeIds[0], `${spec.name} · Sample brand`));
            if (spec.id === 'moss-marble')
                (await db.prepare('INSERT OR IGNORE INTO part_styles VALUES(?,?,?,?,?,?,NULL,?,1)').run('moss-stone-rail', spec.id + '-org', 'Moss stone rail', 'rail', spec.id, pack.holeIds[0], `${spec.name} · Sample brand`));
            (await db.prepare('INSERT OR IGNORE INTO edition_series VALUES(?,?,?,?,?,0)').run(spec.id + '-first-edition', spec.id, spec.part, spec.style, spec.cap));
            if (!(await db.prepare('SELECT 1 FROM audit WHERE action=? AND target_id=?').get('sample_campaign_approved', spec.id)))
                (await ctx.audit('sample-studio', 'sample_campaign_approved', spec.id, { sample: true, verification: 'fictional local fixture', content: 'official replay proofs', payment: 'not_required' }));
        }
    }));
}
