import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { type Context, fail, parse, uid, issueSession, hash } from './context.ts';
import { transaction, type Row } from './db.ts';
const text = z.string().trim().min(3).max(1000), id = z.string().min(1).max(100);
async function report(ctx: Context, rid: string) {
    const r = (await ctx.db.prepare('SELECT * FROM reports WHERE id=?').get(rid)) as Row | undefined;
    if (!r)
        fail(404, 'Report not found.');
    return r;
}
async function target(ctx: Context, r: Row): Promise<{
    ownerId: string;
    title: string;
    previewUrl: string;
    removed: boolean;
}> {
    if (r.target_type === 'hole') {
        const h = (await ctx.readHole(r.target_id, r.version, true)), record = (await ctx.db.prepare('SELECT removed FROM holes WHERE id=? AND version=?').get(r.target_id, r.version)) as Row;
        return { ownerId: h.creatorId, title: h.title, previewUrl: `/api/thumbnails/${encodeURIComponent(h.id)}.svg?v=${h.version}`, removed: !!record.removed };
    }
    const a = (await ctx.db.prepare('SELECT a.*,o.owner_id FROM asset_imports a JOIN organizations o ON o.id=a.organization_id WHERE a.id=?').get(r.target_id)) as Row | undefined;
    if (!a)
        fail(404, 'Reported asset not found.');
    return { ownerId: a.owner_id, title: JSON.parse(a.manifest).displayName, previewUrl: `/api/assets/${a.id}/preview.svg`, removed: a.state === 'removed' };
}
async function setRemoved(ctx: Context, r: Row, removed: boolean) {
    if (r.target_type === 'hole')
        (await ctx.db.prepare('UPDATE holes SET removed=? WHERE id=? AND version=?').run(+removed, r.target_id, r.version));
    else {
        // Reinstatement cannot substitute for the separate catalog approval workflow.
        const catalogued = !!(await ctx.db.prepare('SELECT 1 FROM part_styles WHERE asset_id=?').get(r.target_id));
        (await ctx.db.prepare('UPDATE asset_imports SET state=? WHERE id=?').run(removed ? 'removed' : catalogued ? 'approved' : 'quarantined', r.target_id));
        (await ctx.db.prepare('UPDATE part_styles SET approved=? WHERE asset_id=?').run(+!removed, r.target_id));
    }
}
async function hasActiveRemoval(ctx: Context, r: Row): Promise<boolean> {
    // Each resolved report owns its hold. An unrelated allow/request-fix or appeal
    // cannot override it. Existing persisted reports already provide this ledger.
    return !!(await ctx.db.prepare(`SELECT 1 FROM reports r WHERE r.target_type=? AND r.target_id=?
  AND (r.target_type='asset' OR r.version=?) AND r.status='resolved' AND r.resolution IN ('remove','suspend')
  AND NOT EXISTS(SELECT 1 FROM appeals a WHERE a.report_id=r.id AND a.status='reinstate') LIMIT 1`).get(r.target_type, r.target_id, r.version));
}
export async function registerModeration(app: FastifyInstance, ctx: Context) {
    const { db, now } = ctx;
    (await db.exec(`CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id),target_type TEXT NOT NULL,target_id TEXT NOT NULL,version INTEGER NOT NULL,reason TEXT NOT NULL,note TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open',resolution TEXT,staff_id TEXT,created_at TEXT NOT NULL,UNIQUE(reporter_id,target_type,target_id,version,reason));
 CREATE TABLE IF NOT EXISTS review_recommendations(id TEXT PRIMARY KEY,report_id TEXT NOT NULL REFERENCES reports(id),reviewer_id TEXT NOT NULL REFERENCES users(id),action TEXT NOT NULL,note TEXT NOT NULL,confirmed INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,UNIQUE(report_id,reviewer_id));
 CREATE TABLE IF NOT EXISTS appeals(id TEXT PRIMARY KEY,report_id TEXT NOT NULL REFERENCES reports(id),user_id TEXT NOT NULL REFERENCES users(id),note TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',decision_note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,UNIQUE(report_id,user_id));`));
    app.post('/api/reports', async (request) => await transaction(db, async () => {
        const body = parse<{
            holeId?: string;
            version?: number;
            assetId?: string;
            reason: string;
            note?: string;
        }>(z.object({ holeId: id.optional(), version: z.number().int().positive().optional(), assetId: id.optional(), reason: z.enum(['offensive', 'impersonation', 'spam', 'misleading-sponsorship', 'exploit', 'broken-play']), note: z.string().trim().max(1000).optional() }).strict().refine(v => !!v.holeId !== !!v.assetId, 'Choose one course version or asset.').refine(v => !v.holeId || !!v.version, 'A course report needs its exact version.'), request.body), kind = body.holeId ? 'hole' : 'asset', targetId = body.holeId || body.assetId!, version = body.version || 1;
        (await target(ctx, { target_type: kind, target_id: targetId, version }));
        const duplicate = (await db.prepare('SELECT id,status FROM reports WHERE reporter_id=? AND target_type=? AND target_id=? AND version=? AND reason=?').get(request.userId, kind, targetId, version, body.reason)) as Row | undefined;
        if (duplicate)
            return duplicate;
        const count = ((await db.prepare('SELECT COUNT(*) n FROM reports WHERE reporter_id=? AND created_at>?').get(request.userId, new Date(ctx.clock() - 86400000).toISOString())) as Row).n;
        if (count >= 10)
            fail(429, 'You can submit up to ten distinct reports per day.');
        const rid = uid();
        (await db.prepare('INSERT INTO reports(id,reporter_id,target_type,target_id,version,reason,note,created_at) VALUES(?,?,?,?,?,?,?,?)').run(rid, request.userId, kind, targetId, version, body.reason, body.note || '', now()));
        (await ctx.audit(request.userId, 'report_submitted', rid, { targetType: kind, targetId, version, reason: body.reason }));
        return { id: rid, status: 'open' };
    }));
    // Apply visibility before the cap; unrelated recent reports must not hide a creator's older case.
    const ownerPredicate = `(EXISTS (SELECT 1 FROM holes h WHERE r.target_type='hole' AND h.id=r.target_id AND h.version=r.version AND h.creator_id=?)
      OR EXISTS (SELECT 1 FROM asset_imports a JOIN organizations o ON o.id=a.organization_id WHERE r.target_type='asset' AND a.id=r.target_id AND o.owner_id=?))`;
    app.get('/api/reports', async (request) => {
        const rows = await db.prepare(`SELECT r.* FROM reports r WHERE r.reporter_id=? OR ${ownerPredicate} ORDER BY r.created_at DESC,r.id DESC LIMIT 300`).all(request.userId, request.userId, request.userId) as Row[];
        return Promise.all(rows.map(async (r) => ({ id: r.id, targetType: r.target_type, targetId: r.target_id, version: r.version, reason: r.reason, note: r.note, status: r.status, resolution: r.resolution, target: await target(ctx, r), appeals: await db.prepare('SELECT id,note,status,decision_note AS decisionNote FROM appeals WHERE report_id=? AND user_id=?').all(r.id, request.userId) })));
    });
    app.get('/api/review-queue', async (request) => {
        await ctx.requireRole(request, ['reviewer', 'staff']);
        const rows = await db.prepare(`SELECT r.* FROM reports r WHERE r.status IN ('open','reviewed') AND r.reporter_id<>? AND NOT ${ownerPredicate} ORDER BY r.created_at,r.id LIMIT 100`).all(request.userId, request.userId, request.userId) as Row[];
        return Promise.all(rows.map(async (r) => ({ id: r.id, targetType: r.target_type, targetId: r.target_id, version: r.version, reason: r.reason, note: r.note, status: r.status, target: await target(ctx, r), recommendations: await db.prepare('SELECT action,note,confirmed,created_at AS createdAt FROM review_recommendations WHERE report_id=?').all(r.id) })));
    });
    app.post('/api/reports/:id/recommend', async (request) => await transaction(db, async () => {
        (await ctx.requireRole(request, ['reviewer', 'staff']));
        const r = (await report(ctx, (request.params as {
            id: string;
        }).id));
        if (r.status === 'resolved')
            fail(409, 'This report already has a staff decision.');
        if (r.reporter_id === request.userId || (await target(ctx, r)).ownerId === request.userId)
            fail(403, 'You cannot review your own report or content.');
        const body = parse<{
            action: string;
            note: string;
        }>(z.object({ action: z.enum(['allow', 'request_fix', 'escalate', 'remove']), note: text }).strict(), request.body);
        if ((await db.prepare('SELECT 1 FROM review_recommendations WHERE report_id=? AND reviewer_id=?').get(r.id, request.userId)))
            fail(409, 'Your recommendation is already recorded.');
        (await transaction(db, async () => { (await db.prepare('INSERT INTO review_recommendations VALUES(?,?,?,?,?,0,?)').run(uid(), r.id, request.userId, body.action, body.note, now())); (await db.prepare("UPDATE reports SET status='reviewed' WHERE id=?").run(r.id)); (await ctx.audit(request.userId, 'review_recommended', r.id, body)); }));
        return { id: r.id, status: 'reviewed', action: body.action, contentRemoved: false };
    }));
    app.post('/api/reports/:id/resolve', async (request) => await transaction(db, async () => {
        (await ctx.requireRole(request, ['staff']));
        const r = (await report(ctx, (request.params as {
            id: string;
        }).id));
        if (r.reporter_id === request.userId || (await target(ctx, r)).ownerId === request.userId)
            fail(403, 'A different staff member must resolve your own report or content.');
        const body = parse<{
            action: string;
            note: string;
        }>(z.object({ action: z.enum(['allow', 'request_fix', 'remove', 'suspend']), note: text }).strict(), request.body);
        if (r.status === 'resolved')
            return { id: r.id, status: 'resolved', resolution: r.resolution };
        (await transaction(db, async () => {
            const remove = body.action === 'remove' || body.action === 'suspend';
            if (remove)
                (await setRemoved(ctx, r, true));
            (await db.prepare("UPDATE reports SET status='resolved',resolution=?,staff_id=? WHERE id=?").run(body.action, request.userId, r.id));
            for (const recommendation of (await db.prepare('SELECT * FROM review_recommendations WHERE report_id=?').all(r.id)) as Row[]) {
                const useful = recommendation.action === body.action || (remove && ['remove', 'escalate'].includes(recommendation.action));
                if (!useful)
                    continue;
                (await db.prepare('UPDATE review_recommendations SET confirmed=1 WHERE id=?').run(recommendation.id));
                const confirmed = ((await db.prepare('SELECT COUNT(*) n FROM review_recommendations WHERE reviewer_id=? AND confirmed=1').get(recommendation.reviewer_id)) as Row).n;
                if (confirmed >= 3)
                    (await ctx.grant(recommendation.reviewer_id, 'review-milestone:3', 'Three staff-confirmed useful reviews', 50, 0, ['bumper']));
            }
            (await ctx.audit(request.userId, 'report_resolved', r.id, { ...body, targetType: r.target_type, targetId: r.target_id, version: r.version }));
        }));
        return { id: r.id, status: 'resolved', resolution: body.action, contentRemoved: (await target(ctx, r)).removed };
    }));
    app.post('/api/reports/:id/appeal', async (request) => await transaction(db, async () => {
        const r = (await report(ctx, (request.params as {
            id: string;
        }).id));
        if (r.status !== 'resolved')
            fail(409, 'Wait for a staff decision before requesting a review.');
        if (request.userId !== r.reporter_id && request.userId !== (await target(ctx, r)).ownerId)
            fail(403, 'Only the reporter or content creator can appeal.');
        const body = parse<{
            note: string;
        }>(z.object({ note: text }).strict(), request.body), old = (await db.prepare('SELECT id,status FROM appeals WHERE report_id=? AND user_id=?').get(r.id, request.userId)) as Row | undefined;
        if (old)
            return old;
        const aid = uid();
        (await db.prepare('INSERT INTO appeals(id,report_id,user_id,note,created_at) VALUES(?,?,?,?,?)').run(aid, r.id, request.userId, body.note, now()));
        (await ctx.audit(request.userId, 'appeal_submitted', aid, { reportId: r.id }));
        return { id: aid, status: 'pending' };
    }));
    app.get('/api/appeals', async (request) => { (await ctx.requireRole(request, ['staff'])); return (await db.prepare('SELECT id,report_id AS reportId,note,status,created_at AS createdAt FROM appeals ORDER BY created_at DESC LIMIT 100').all()); });
    app.post('/api/appeals/:id/resolve', async (request) => await transaction(db, async () => {
        (await ctx.requireRole(request, ['staff']));
        const a = (await db.prepare('SELECT * FROM appeals WHERE id=?').get((request.params as {
            id: string;
        }).id)) as Row | undefined;
        if (!a)
            fail(404, 'Appeal not found.');
        const r = (await report(ctx, a.report_id));
        if (a.user_id === request.userId || r.reporter_id === request.userId || (await target(ctx, r)).ownerId === request.userId)
            fail(403, 'A different staff member must decide this appeal.');
        const body = parse<{
            decision: 'reinstate' | 'uphold';
            note: string;
        }>(z.object({ decision: z.enum(['reinstate', 'uphold']), note: text }).strict(), request.body);
        if (a.status !== 'pending')
            return { id: a.id, status: a.status };
        (await transaction(db, async () => {
            (await db.prepare('UPDATE appeals SET status=?,decision_note=? WHERE id=?').run(body.decision, body.note, a.id));
            if (body.decision === 'reinstate')
                (await setRemoved(ctx, r, (await hasActiveRemoval(ctx, r))));
            (await ctx.audit(request.userId, 'appeal_resolved', a.id, body));
        }));
        return { id: a.id, status: body.decision, contentRemoved: (await target(ctx, r)).removed };
    }));
    app.get('/api/moderation/audit', async (request) => { (await ctx.requireRole(request, ['staff'])); return ((await db.prepare('SELECT action,target_id AS targetId,data,created_at AS createdAt FROM audit ORDER BY rowid DESC LIMIT 100').all()) as Row[]).map(a => ({ ...a, data: JSON.parse(a.data) })); });
    app.post('/api/reviewers/:id/approve', async (request) => await transaction(db, async () => {
        (await ctx.requireRole(request, ['staff']));
        const body = parse<{
            note: string;
        }>(z.object({ note: text }).strict(), request.body), user = (request.params as {
            id: string;
        }).id, p = (await ctx.profile(user));
        if (p.role === 'staff')
            fail(409, 'Staff roles cannot be changed here.');
        (await db.prepare("UPDATE users SET role='reviewer' WHERE id=?").run(user));
        (await ctx.audit(request.userId, 'reviewer_trust_approved', user, { note: body.note, policy: 'staff-nominated, quality-confirmed milestones' }));
        return { approved: true };
    }));
    const fixtures = ctx.enableDevFixtures && process.env.NODE_ENV !== 'production' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(ctx.origin);
    app.get('/api/dev/fixtures', async (request) => ({ enabled: fixtures, roles: fixtures ? ['staff', 'reviewer'] : [], canReturn: fixtures && !!request.cookies.cg_fixture_return }));
    if (fixtures) {
        for (const role of ['staff', 'reviewer'] as const)
            app.post(`/api/dev/fixtures/${role}`, async (request, reply) => await transaction(db, async () => {
                if (!request.userId.startsWith('local-fixture-') && request.cookies.cg_session)
                    reply.setCookie('cg_fixture_return', request.cookies.cg_session, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 1800 });
                const user = `local-fixture-${role}`;
                (await db.prepare('INSERT OR IGNORE INTO users(id,name,role,created_at) VALUES(?,?,?,?)').run(user, `Local ${role} fixture`, role, now()));
                (await issueSession(ctx, user, reply));
                (await ctx.audit(user, 'local_fixture_session', user, { mode: 'explicitly-enabled-local-test' }));
                return (await ctx.profile(user));
            }));
        app.post('/api/dev/fixtures/return', async (request, reply) => await transaction(db, async () => {
            const token = request.cookies.cg_fixture_return;
            const session = token ? (await db.prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?').get(hash(token), ctx.clock())) as Row | undefined : undefined;
            if (!session || session.user_id.startsWith('local-fixture-'))
                fail(401, 'The saved player session expired. Sign in again to recover an account.');
            (await issueSession(ctx, session.user_id, reply));
            reply.clearCookie('cg_fixture_return', { path: '/' });
            return (await ctx.profile(session.user_id));
        }));
    }
}
