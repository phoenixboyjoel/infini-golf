import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { holeSchema, replaySchema, validateHole, PHYSICS_VERSION, CATALOG_VERSION, type HoleSnapshot, type Draft, type Replay, type AttemptResult, type SimOptions } from '@infini-golf/shared';
import { PARTS, COSMETICS, PACKS } from '@infini-golf/content';
import { transaction, type Row } from './db.ts';
import { type Context, type Grant, type Expedition, uid, hash, fail, parse, starterParts, issueSession } from './context.ts';
import { ensureShareLink } from './links.ts';
import { compareRatings, discoveryRatings } from './ratings.ts';
import { assertDailyCheckpointPrefix, commitDailyStage, dailyCheckpointReplay, isDailyHole, readDailyHole, refreshedDailyResult, requireDailyStage } from './daily.ts';
const scrypt = promisify(scryptCallback);
const id = z.string().min(1).max(100);
const credentials = z.object({ email: z.email().max(200).transform(v => v.toLowerCase()), password: z.string().min(10).max(200), name: z.string().trim().min(2).max(40).optional() }).strict();
const draftFromRow = (d: Row): Draft => ({ id: d.id, revision: d.revision, hole: JSON.parse(d.json), ...(d.proof_hash ? { proofHash: d.proof_hash } : {}), ...(d.published_id ? { publishedId: d.published_id } : {}) });
const add = (a: Grant, b: Grant) => { a.xp += b.xp; a.coins += b.coins; a.partIds.push(...b.partIds); };
async function committedTicketResult(ctx: Context, userId: string, attemptId: string, replay: Replay): Promise<AttemptResult> {
    const stored = (await ctx.db.prepare('SELECT result,replay FROM attempts WHERE id=? AND user_id=?').get(attemptId, userId)) as Row;
    if (hash(JSON.parse(stored.replay)) !== hash(replay))
        fail(409, 'This ticket already committed a different replay. Start the next attempt before submitting another round.');
    return (await refreshedDailyResult(ctx, userId, JSON.parse(stored.result)));
}
async function validateOwned(ctx: Context, userId: string, hole: HoleSnapshot) {
    const p = (await ctx.profile(userId));
    const result = validateHole(hole, p.entitlements.map(e => e.partId), p.editions.map(e => e.id));
    for (const instance of hole.objects) {
        if (['fairway', 'sand', 'ice', 'rough', 'water'].includes(instance.partId))
            result.errors.push('Paint floor parts into surface cells; remove the duplicate floor object.');
        if (instance.editionId) {
            const edition = p.editions.find(e => e.id === instance.editionId);
            if (edition && (edition.partId !== instance.partId || edition.styleId !== instance.styleId))
                result.errors.push('An edition must use its original part and style.');
        }
    }
    for (const check of ctx.validatePlacement)
        result.errors.push(...await check(userId, hole));
    if (result.errors.length)
        fail(422, result.errors.join(' '));
}
export function registerCore(app: FastifyInstance, ctx: Context) {
    const { db, now } = ctx;
    // Resume the existing connected attempt without resetting its timing or mode state.
    // Only the caller's still-active mode reaches this helper after the checks below.
    const resumeModeTicket = async (ticket: Row) => {
        (await db.prepare('UPDATE tickets SET expires_at=? WHERE id=? AND attempt_id IS NULL AND expires_at<=?').run(ctx.clock() + 1800000, ticket.id, ctx.clock()));
        return { ticketId: ticket.id };
    };
    app.get('/api/session', async (request) => (await ctx.profile(request.userId)));
    app.get('/api/collection', async (request) => (await ctx.profile(request.userId)));
    app.post('/api/onboarding', async (request) => {
        const body = parse<{
            skip: boolean;
        }>(z.object({ skip: z.boolean() }).strict(), request.body);
        (await transaction(db, async () => (await ctx.grant(request.userId, 'onboarding', 'Tutorial ' + (body.skip ? 'skip participation' : 'participation'), 0, 0, starterParts))));
        return (await ctx.profile(request.userId));
    });
    app.post('/api/account/upgrade', async (request, reply) => {
        const body = parse<z.infer<typeof credentials>>(credentials, request.body);
        const user = (await ctx.profile(request.userId));
        if (!user.isGuest)
            fail(409, 'This profile already has an account.');
        const salt = randomBytes(16).toString('hex');
        const digest = await scrypt(body.password, salt, 64) as Buffer;
        try {
            (await transaction(db, async () => { if (!(await db.prepare('UPDATE users SET email=?,password_hash=?,name=? WHERE id=? AND email IS NULL').run(body.email, `${salt}:${digest.toString('hex')}`, body.name || user.name, user.id)).changes)
                fail(409, 'This profile was already upgraded in another request.'); (await db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id)); (await issueSession(ctx, user.id, reply)); (await ctx.audit(user.id, 'account_upgrade', user.id)); }));
        }
        catch (error) {
            if (String(error).includes('UNIQUE'))
                fail(409, 'That email is already registered. Sign in to that account.');
            throw error;
        }
        return (await ctx.profile(user.id));
    });
    app.post('/api/account/signin', async (request, reply) => {
        const body = parse<z.infer<typeof credentials>>(credentials, request.body);
        const user = (await db.prepare('SELECT * FROM users WHERE email=?').get(body.email)) as Row | undefined;
        const [salt, stored] = (user?.password_hash || '00000000000000000000000000000000:' + ('00'.repeat(64))).split(':');
        const digest = await scrypt(body.password, salt, 64) as Buffer;
        if (!user || !timingSafeEqual(digest, Buffer.from(stored, 'hex')))
            fail(401, 'Email or password was not recognized.');
        (await issueSession(ctx, user.id, reply));
        return (await ctx.profile(user.id));
    });
    app.post('/api/account/signout', async (request, reply) => { (await db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(request.cookies.cg_session || ''))); reply.clearCookie('cg_session', { path: '/' }); return { ok: true }; });
    app.post('/api/profile', async (request) => {
        const body = parse<{
            name?: string;
            equip?: {
                kind: string;
                id: string;
            };
        }>(z.object({ name: z.string().trim().min(2).max(40).optional(), equip: z.object({ kind: z.enum(['ball', 'trail', 'caddie', 'banner', 'effect']), id }).strict().optional() }).strict(), request.body);
        return transaction(db, async () => {
            const p = await ctx.profile(request.userId);
            const item = body.equip ? COSMETICS.find(c => c.id === body.equip!.id && c.kind === body.equip!.kind) : undefined;
            if (body.equip && (!item || !p.cosmetics.includes(item.id))) fail(403, 'Earn and buy this cosmetic before equipping it.');
            if (body.name) await db.prepare('UPDATE users SET name=? WHERE id=?').run(body.name, p.id);
            if (item) await db.prepare('UPDATE users SET equipped=? WHERE id=?').run(JSON.stringify({ ...p.equipped, [item.kind]: item.id }), p.id);
            return ctx.profile(p.id);
        });
    });
    app.post('/api/shop/buy', async (request) => {
        const body = parse<{
            cosmeticId: string;
        }>(z.object({ cosmeticId: id }).strict(), request.body);
        const item = COSMETICS.find(c => c.id === body.cosmeticId);
        if (!item)
            fail(404, 'Cosmetic not found.');
        (await transaction(db, async () => {
            if ((await db.prepare('SELECT 1 FROM cosmetics WHERE user_id=? AND cosmetic_id=?').get(request.userId, item.id)))
                return;
            if (!(await db.prepare('UPDATE users SET coins=coins-? WHERE id=? AND coins>=?').run(item.price, request.userId, item.price)).changes)
                fail(409, 'Not enough earned coins yet. Complete official holes or the daily.');
            (await db.prepare('INSERT INTO purchases VALUES(?,?,?,?,?)').run(uid(), request.userId, item.id, item.price, now()));
            (await db.prepare('INSERT INTO cosmetics VALUES(?,?,?)').run(request.userId, item.id, now()));
            (await db.prepare('INSERT INTO reward_ledger VALUES(?,?,?,?,?,?,?,?)').run(uid(), request.userId, `purchase:${item.id}`, `Cosmetic: ${item.name}`, 0, -item.price, '[]', now()));
        }));
        return (await ctx.profile(request.userId));
    });
    app.get('/api/catalog', async () => ({ parts: PARTS, cosmetics: COSMETICS, packs: PACKS, holes: ((await db.prepare('SELECT h.json FROM holes h JOIN (SELECT id,MAX(version) version FROM holes GROUP BY id) m ON m.id=h.id AND m.version=h.version WHERE h.official=1 AND h.removed=0 ORDER BY h.rowid').all()) as Row[]).map(r => JSON.parse(r.json)) }));
    app.get('/api/discovery-stats', async () => Object.fromEntries(((await db.prepare("SELECT h.id,COUNT(a.id) completions FROM holes h LEFT JOIN attempts a ON a.hole_id=h.id AND a.version=h.version AND a.completed=1 AND a.expedition_id IS NULL LEFT JOIN tickets t ON t.id=a.ticket_id LEFT JOIN users u ON u.id=a.user_id WHERE h.removed=0 AND t.draft_id IS NULL AND COALESCE(u.role,'player')<>'staff' GROUP BY h.id").all()) as Row[]).map(r => [r.id, r.completions])));
    app.get('/api/discover', async (request) => {
        const q = parse<{
            q?: string;
            search?: string;
            pack?: string;
            kind?: string;
            sort?: string;
            offset?: number;
            limit?: number;
        }>(z.object({ q: z.string().max(120).optional(), search: z.string().max(120).optional(), pack: z.string().max(80).optional(), kind: z.enum(['official', 'community', 'brand']).optional(), sort: z.enum(['newest', 'title', 'clears', 'top-rated']).optional(), offset: z.coerce.number().int().min(0).max(10000).optional(), limit: z.coerce.number().int().min(1).max(60).optional() }).strict(), request.query);
        let holes = ((await db.prepare('SELECT h.* FROM holes h JOIN (SELECT id,MAX(version) AS version FROM holes GROUP BY id) m ON h.id=m.id AND h.version=m.version WHERE h.removed=0 ORDER BY h.official,h.created_at DESC').all()) as Row[]).map(row => ({ hole: JSON.parse(row.json) as HoleSnapshot, official: !!row.official, createdAt: row.created_at as string }));
        const search = (q.q ?? q.search ?? '').trim().toLowerCase();
        if (search)
            holes = holes.filter(({ hole }) => [hole.title, hole.description, hole.creatorName, ...hole.tags].join(' ').toLowerCase().includes(search));
        if (q.pack)
            holes = holes.filter(({ hole, official }) => q.pack === 'community' ? !official : hole.packId === q.pack);
        if (q.kind)
            holes = holes.filter(({ hole, official }) => q.kind === 'brand' ? !!hole.campaignId : q.kind === 'official' ? official && !hole.campaignId : !official);
        const newest = (a: typeof holes[number], b: typeof holes[number]) => b.createdAt.localeCompare(a.createdAt) || a.hole.id.localeCompare(b.hole.id);
        if (q.sort === 'top-rated' || q.sort === 'clears') {
            const ratings = (await discoveryRatings(ctx));
            holes.sort((a, b) => (q.sort === 'top-rated' ? compareRatings(ratings[a.hole.id], ratings[b.hole.id]) : (ratings[b.hole.id]?.verifiedClears || 0) - (ratings[a.hole.id]?.verifiedClears || 0)) || newest(a, b));
        }
        else if (q.sort === 'title')
            holes.sort((a, b) => a.hole.title.localeCompare(b.hole.title) || newest(a, b));
        else
            holes.sort(newest);
        // Existing callers retain the historical cap. Paged hub requests use
        // explicit smaller pages, after all filters and authoritative ranking.
        const offset = q.offset ?? 0;
        return holes.slice(offset, offset + (q.limit ?? 200)).map(({ hole }) => hole);
    });
    app.get('/api/holes/:id', async (request) => { const p = request.params as {
        id: string;
    }; const q = parse<{
        v?: number;
    }>(z.object({ v: z.coerce.number().int().positive().optional() }).strict(), request.query); const h = (await ctx.readHole(p.id, q.v)); (await ctx.recordEvent(request.userId, 'course_opened', h.id, h.campaignId)); return h; });
    app.get('/api/holes/:id/stats', async (request) => { const h = (await ctx.readHole((request.params as {
        id: string;
    }).id)); return { completions: ((await db.prepare('SELECT COUNT(*) n FROM attempts a LEFT JOIN tickets t ON t.id=a.ticket_id WHERE a.hole_id=? AND a.completed=1 AND a.expedition_id IS NULL AND t.draft_id IS NULL').get(h.id)) as Row).n, players: ((await db.prepare('SELECT COUNT(DISTINCT a.user_id) n FROM attempts a LEFT JOIN tickets t ON t.id=a.ticket_id WHERE a.hole_id=? AND a.completed=1 AND a.expedition_id IS NULL AND t.draft_id IS NULL').get(h.id)) as Row).n }; });
    app.get('/api/holes/:id/scores', async (request) => { const h = (await ctx.readHole((request.params as {
        id: string;
    }).id)); return (await db.prepare('SELECT u.name,a.strokes,a.penalties,a.elapsed_ms AS elapsedMs,a.timing_class AS timingClass,a.created_at AS createdAt FROM attempts a JOIN users u ON u.id=a.user_id LEFT JOIN tickets t ON t.id=a.ticket_id WHERE a.hole_id=? AND a.version=? AND a.completed=1 AND a.expedition_id IS NULL AND t.draft_id IS NULL ORDER BY a.strokes,a.elapsed_ms LIMIT 30').all(h.id, h.version)); });
    app.get('/api/drafts', async (request) => ((await db.prepare('SELECT * FROM drafts WHERE owner_id=? ORDER BY updated_at DESC').all(request.userId)) as Row[]).map(draftFromRow));
    app.get('/api/drafts/:id', async (request) => { const d = (await db.prepare('SELECT * FROM drafts WHERE id=? AND owner_id=?').get((request.params as {
        id: string;
    }).id, request.userId)) as Row | undefined; if (!d)
        fail(404, 'Draft not found in your collection.'); return draftFromRow(d); });
    app.post('/api/drafts', async (request) => {
        const body = parse<{
            id?: string;
            revision?: number;
            hole: HoleSnapshot;
        }>(z.object({ id: id.optional(), revision: z.number().int().positive().optional(), hole: holeSchema }).strict(), request.body);
        if (Buffer.byteLength(JSON.stringify(body.hole), 'utf8') > 512000)
            fail(400, 'The serialized hole exceeds the 512 KB limit.');
        return (await transaction(db, async () => {
            const existing = body.id ? (await db.prepare('SELECT * FROM drafts WHERE id=?').get(body.id)) as Row | undefined : undefined;
            if (body.id && !existing)
                fail(404, 'Draft not found. Save as a new draft.');
            if (existing && existing.owner_id !== request.userId)
                fail(403, 'Only the owner can edit this draft.');
            if (existing && existing.revision !== body.revision)
                fail(409, 'This draft changed in another tab. Reload the newer revision or save a copy.');
            const draftId = existing?.id || uid(), revision = (existing?.revision || 0) + 1;
            let source = body.hole.source;
            if (source) {
                const original = (await ctx.readHole(source.holeId, source.version, true));
                source = { holeId: original.id, version: original.version, creatorName: original.creatorName };
            }
            const hole: HoleSnapshot = { ...body.hole, id: draftId, version: revision, creatorId: request.userId, creatorName: (await ctx.profile(request.userId)).name, rewardPartIds: [], packId: undefined, campaignId: undefined, source };
            hole.hash = hash(hole);
            if (existing)
                (await db.prepare('UPDATE drafts SET revision=?,json=?,hash=?,proof_hash=NULL,updated_at=? WHERE id=?').run(revision, JSON.stringify(hole), hole.hash, now(), draftId));
            else
                (await db.prepare('INSERT INTO drafts VALUES(?,?,?,?,?,NULL,NULL,?)').run(draftId, request.userId, revision, JSON.stringify(hole), hole.hash, now()));
            return draftFromRow((await db.prepare('SELECT * FROM drafts WHERE id=?').get(draftId)) as Row);
        }));
    });
    app.post('/api/drafts/:id/publish', async (request) => {
        const body = parse<{
            revision: number;
        }>(z.object({ revision: z.number().int().positive() }).strict(), request.body);
        return (await transaction(db, async () => {
            const d = (await db.prepare('SELECT * FROM drafts WHERE id=? AND owner_id=?').get((request.params as {
                id: string;
            }).id, request.userId)) as Row | undefined;
            if (!d)
                fail(404, 'Draft not found.');
            if (d.revision !== body.revision)
                fail(409, 'A newer draft exists. Refresh before publishing.');
            if (d.proof_hash !== d.hash)
                fail(422, 'Complete this exact saved draft from the tee before publishing. Every saved edit needs a new clear.');
            const hole = JSON.parse(d.json) as HoleSnapshot;
            (await validateOwned(ctx, request.userId, hole));
            const existed = (await db.prepare('SELECT 1 FROM holes WHERE id=? AND version=?').get(hole.id, hole.version));
            if (!existed) {
                (await db.prepare('INSERT INTO holes VALUES(?,?,?,?,?,0,0,?)').run(hole.id, hole.version, hole.hash!, JSON.stringify(hole), request.userId, now()));
                const published = ((await db.prepare('SELECT COUNT(DISTINCT id) n FROM holes WHERE creator_id=? AND official=0').get(request.userId)) as Row).n;
                if (published <= 3)
                    (await ctx.grant(request.userId, `publish:${hole.id}`, 'Verified publication', 150, 0));
                for (const hook of ctx.afterPublish)
                    await hook(request.userId, hole);
            }
            (await db.prepare('UPDATE drafts SET published_id=? WHERE id=?').run(hole.id, d.id));
            const share = (await ensureShareLink(ctx, 'hole', hole.id, hole.version));
            return { hole, url: share.url, shareCode: share.code, sharePath: share.path };
        }));
    });
    app.post('/api/holes/:id/remix', async (request) => {
        const q = parse<{
            version?: number;
        }>(z.object({ version: z.number().int().positive().optional() }).strict(), request.body || {});
        const source = (await ctx.readHole((request.params as {
            id: string;
        }).id, q.version));
        const draftId = uid();
        const hole: HoleSnapshot = { ...source, id: draftId, version: 1, physicsVersion: PHYSICS_VERSION, catalogVersion: CATALOG_VERSION, title: ('Remix: ' + source.title).slice(0, 60), creatorId: request.userId, creatorName: (await ctx.profile(request.userId)).name, packId: undefined, campaignId: undefined, rewardPartIds: [], source: { holeId: source.id, version: source.version, creatorName: source.creatorName } };
        hole.hash = hash(hole);
        (await db.prepare('INSERT INTO drafts VALUES(?,?,1,?,?,NULL,NULL,?)').run(draftId, request.userId, JSON.stringify(hole), hole.hash, now()));
        return draftFromRow((await db.prepare('SELECT * FROM drafts WHERE id=?').get(draftId)) as Row);
    });
    const startSchema = z.object({ holeId: id, version: z.number().int().positive(), draftId: id.optional(), dailyId: id.optional(), dailyRunId: id.optional(), challengeToken: id.optional(), expeditionId: id.optional() }).strict();
    app.post('/api/attempts/start', async (request) => transaction(db, async () => {
        const body = parse<z.infer<typeof startSchema>>(startSchema, request.body);
        if ([body.draftId, body.dailyId, body.dailyRunId, body.challengeToken, body.expeditionId].filter(Boolean).length > 1)
            fail(400, 'An attempt can belong to one play mode only.');
        let hole: HoleSnapshot;
        let draft: Row | undefined;
        if (body.draftId) {
            draft = (await db.prepare('SELECT * FROM drafts WHERE id=? AND owner_id=?').get(body.draftId, request.userId)) as Row | undefined;
            if (!draft)
                fail(404, 'Draft not found.');
            hole = JSON.parse(draft.json);
            if (hole.id !== body.holeId || hole.version !== body.version)
                fail(409, 'Reload the latest saved draft before testing.');
            (await validateOwned(ctx, request.userId, hole));
        }
        else if (body.dailyRunId)
            hole = (await readDailyHole(ctx, body.holeId, body.version));
        else {
            if ((await isDailyHole(ctx, body.holeId)))
                fail(403, 'Daily-exclusive holes are played in today’s ordered Daily course.');
            hole = (await ctx.readHole(body.holeId, body.version));
        }
        let dailyDeadline: number | undefined;
        if (body.dailyRunId) {
            const run = (await requireDailyStage(ctx, request.userId, body.dailyRunId, hole.id, hole.version));
            dailyDeadline = run.deadline_at;
            const existing = (await db.prepare('SELECT id FROM tickets WHERE user_id=? AND daily_run_id=? AND attempt_id IS NULL').get(request.userId, body.dailyRunId)) as Row | undefined;
            if (existing) {
                const resumeReplay = (await dailyCheckpointReplay(ctx, existing.id));
                return { ticketId: existing.id, ...(resumeReplay ? { resumeReplay } : {}) };
            }
        }
        if (body.dailyId) {
            const daily = (await db.prepare('SELECT * FROM daily WHERE id=?').get(body.dailyId)) as Row | undefined;
            if (!daily || daily.hole_id !== hole.id || daily.version !== hole.version)
                fail(400, 'This attempt does not match the daily snapshot.');
            if (daily.date !== now().slice(0, 10))
                fail(409, 'That daily is archived. Play it as ordinary practice.');
        }
        if (body.challengeToken) {
            const challenge = (await db.prepare('SELECT * FROM challenges WHERE token=?').get(body.challengeToken)) as Row | undefined;
            const member = (await db.prepare('SELECT * FROM challenge_members WHERE token=? AND user_id=?').get(body.challengeToken, request.userId)) as Row | undefined;
            if (!challenge || !member || member.status !== 'accepted')
                fail(403, 'Accept this invitation before starting.');
            if (challenge.expires_at <= ctx.clock() || challenge.status !== 'open')
                fail(410, 'This invitation is closed or expired.');
            if ((await db.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)').get(request.userId, challenge.creator_id, challenge.creator_id, request.userId)))
                fail(403, 'This challenge is unavailable because a participant is blocked.');
            const stage = ((await db.prepare('SELECT COUNT(*) n FROM challenge_scores WHERE token=? AND user_id=?').get(body.challengeToken, request.userId)) as Row).n;
            const next = JSON.parse(challenge.holes)[stage];
            if (!next || next.holeId !== hole.id || next.version !== hole.version)
                fail(409, 'Play the next uncommitted hole in this challenge.');
            const existing = (await db.prepare('SELECT id,hole_id,version FROM tickets WHERE user_id=? AND challenge_token=? AND attempt_id IS NULL').get(request.userId, body.challengeToken)) as Row | undefined;
            if (existing) {
                if (existing.hole_id === hole.id && existing.version === hole.version)
                    return (await resumeModeTicket(existing));
                fail(409, 'Finish your current challenge attempt first.');
            }
        }
        if (body.expeditionId) {
            const e = (await loadExpedition(ctx, request.userId, body.expeditionId));
            if (e.status !== 'playing' || e.selected?.holeId !== hole.id || e.selected.version !== hole.version)
                fail(409, 'Choose this stage in your active expedition first.');
            const existing = (await db.prepare('SELECT id FROM tickets WHERE user_id=? AND expedition_id=? AND attempt_id IS NULL').get(request.userId, e.id)) as Row | undefined;
            if (existing)
                return (await resumeModeTicket(existing));
        }
        const ticketId = uid();
        (await db.prepare('INSERT INTO tickets VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL,?)').run(ticketId, request.userId, hole.id, hole.version, JSON.stringify(hole), ctx.clock(), dailyDeadline ?? ctx.clock() + 1800000, body.draftId || null, draft?.hash || null, body.dailyId || null, body.challengeToken || null, body.expeditionId || null, body.dailyRunId || null));
        (await ctx.recordEvent(request.userId, 'hole_started', hole.id, hole.campaignId));
        return { ticketId };
    }));
    const finishSchema = z.object({ ticketId: id, replay: replaySchema, idempotencyKey: z.string().min(8).max(120) }).strict();
    app.post('/api/attempts/finish', async (request) => {
        const receivedAt = ctx.clock();
        const body = parse<z.infer<typeof finishSchema>>(finishSchema, request.body);
        const existing = (await db.prepare('SELECT * FROM attempts WHERE user_id=? AND idempotency_key=?').get(request.userId, body.idempotencyKey)) as Row | undefined;
        const requestHash = hash(body);
        if (existing) {
            if (existing.request_hash !== requestHash)
                fail(409, 'This retry key belongs to a different attempt.');
            return (await refreshedDailyResult(ctx, request.userId, JSON.parse(existing.result)));
        }
        const ticket = (await db.prepare('SELECT * FROM tickets WHERE id=? AND user_id=?').get(body.ticketId, request.userId)) as Row | undefined;
        if (!ticket)
            fail(404, 'Attempt ticket not found.');
        if (ticket.attempt_id)
            return (await committedTicketResult(ctx, request.userId, ticket.attempt_id, body.replay));
        if (ticket.expires_at <= receivedAt)
            fail(410, ticket.daily_run_id ? 'This Daily course closed at midnight UTC. Start today’s course.' : ticket.challenge_token || ticket.expedition_id ? 'This connected attempt expired after 30 minutes. Reopen its challenge or expedition to resume it.' : 'This connected attempt expired after 30 minutes. Save the replay as offline practice.');
        if (ticket.daily_run_id) {
            (await requireDailyStage(ctx, request.userId, ticket.daily_run_id, ticket.hole_id, ticket.version, receivedAt));
            (await assertDailyCheckpointPrefix(ctx, ticket.id, body.replay));
        }
        else if (!ticket.draft_id)
            (await ctx.readHole(ticket.hole_id, ticket.version));
        let options: SimOptions | undefined;
        if (ticket.expedition_id) {
            const e = (await loadExpedition(ctx, request.userId, ticket.expedition_id));
            if (e.status !== 'playing')
                fail(409, 'This expedition is no longer playing this stage.');
            options = { seed: e.seed, perks: e.perks.filter(p => !e.consumed.includes(p)) };
        }
        return finishAttempt(ctx, request.userId, JSON.parse(ticket.snapshot), body.replay, body.idempotencyKey, requestHash, 'connected', ticket, options, receivedAt);
    });
    app.post('/api/attempts/offline', async (request) => {
        const body = parse<{
            holeId: string;
            version: number;
            replay: Replay;
            idempotencyKey: string;
        }>(z.object({ holeId: id, version: z.number().int().positive(), replay: replaySchema, idempotencyKey: z.string().min(8).max(120) }).strict(), request.body);
        if ((await isDailyHole(ctx, body.holeId)))
            fail(403, 'Daily competition does not accept offline attempts or practice scores.');
        const requestHash = hash(body);
        const existing = (await db.prepare('SELECT * FROM attempts WHERE user_id=? AND idempotency_key=?').get(request.userId, body.idempotencyKey)) as Row | undefined;
        if (existing) {
            if (existing.request_hash !== requestHash)
                fail(409, 'This retry key belongs to different content.');
            return { ...JSON.parse(existing.result), profile: (await ctx.profile(request.userId)) };
        }
        return finishAttempt(ctx, request.userId, (await ctx.readHole(body.holeId, body.version)), body.replay, body.idempotencyKey, requestHash, 'offline');
    });
}
export async function loadExpedition(ctx: Context, userId: string, id: string): Promise<Expedition> { const row = (await ctx.db.prepare('SELECT json FROM expeditions WHERE id=? AND user_id=?').get(id, userId)) as Row | undefined; if (!row)
    fail(404, 'Expedition not found.'); return JSON.parse(row.json); }
export async function saveExpedition(ctx: Context, userId: string, run: Expedition) { (await ctx.db.prepare('UPDATE expeditions SET json=?,updated_at=? WHERE id=? AND user_id=?').run(JSON.stringify(run), ctx.now(), run.id, userId)); }
async function finishAttempt(ctx: Context, userId: string, hole: HoleSnapshot, replay: Replay, key: string, requestHash: string, timing: 'connected' | 'offline', ticket?: Row, options?: SimOptions, receivedAt = ctx.clock()): Promise<AttemptResult> {
    const { db, now } = ctx;
    const hasShot = replay.commands.some(c => c.type === 'shot');
    if ((!hasShot && !replay.commands.some(c => c.type === 'reset')) || replay.endTick > 120 * 600)
        fail(422, 'Replay must contain a shot or reset and fit within ten simulated minutes.');
    if (replay.commands.some(c => c.type === 'mulligan') && !options?.perks?.includes('mulligan'))
        fail(422, 'Mulligans are only valid with the expedition perk.');
    const verified = await ctx.verifier.verify(hole, replay, options);
    if (!verified.valid)
        fail(422, verified.error || 'Replay failed simulation verification.');
    if (verified.completed && (!hasShot || verified.strokes <= verified.penalties))
        fail(422, 'A qualifying clear requires at least one counted shot.');
    return (await transaction(db, async () => {
        // A moderation decision may land while the worker is verifying the replay.
        if (!ticket?.draft_id && !ticket?.daily_run_id)
            (await ctx.readHole(hole.id, hole.version));
        const retry = (await db.prepare('SELECT * FROM attempts WHERE user_id=? AND idempotency_key=?').get(userId, key)) as Row | undefined;
        if (retry) {
            if (retry.request_hash !== requestHash)
                fail(409, 'Retry key already used.');
            return (await refreshedDailyResult(ctx, userId, JSON.parse(retry.result)));
        }
        if (ticket) {
            const current = (await db.prepare('SELECT attempt_id FROM tickets WHERE id=?').get(ticket.id)) as Row;
            if (current.attempt_id)
                return (await committedTicketResult(ctx, userId, current.attempt_id, replay));
        }
        if (ticket?.daily_run_id) {
            (await requireDailyStage(ctx, userId, ticket.daily_run_id, hole.id, hole.version, receivedAt));
            (await assertDailyCheckpointPrefix(ctx, ticket.id, replay));
        }
        if (ticket?.expedition_id) {
            const run = (await loadExpedition(ctx, userId, ticket.expedition_id));
            if (run.status !== 'playing' || run.selected?.holeId !== hole.id || run.selected.version !== hole.version)
                fail(409, 'The expedition changed while this attempt was being verified. Resume its current checkpoint.');
        }
        if (ticket?.challenge_token) {
            const member = (await db.prepare('SELECT status FROM challenge_members WHERE token=? AND user_id=?').get(ticket.challenge_token, userId)) as Row | undefined;
            if (member?.status !== 'accepted')
                fail(409, 'You are no longer participating in this challenge.');
            const c = (await db.prepare('SELECT creator_id,status,expires_at FROM challenges WHERE token=?').get(ticket.challenge_token)) as Row;
            if (c.expires_at <= ctx.clock())
                fail(410, 'This invitation has expired.');
            if (c.status !== 'open' || (await db.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)').get(userId, c.creator_id, c.creator_id, userId)))
                fail(403, 'This challenge is no longer available to you.');
        }
        const reward: Grant = { xp: 0, coins: 0, partIds: [] };
        const attemptId = uid();
        const official = (await db.prepare('SELECT official FROM holes WHERE id=? AND version=?').get(hole.id, hole.version)) as Row | undefined;
        // Authoritative elapsed time includes pauses and network time for connected attempts.
        const elapsedMs = timing === 'connected' ? Math.max(Math.round(replay.endTick / 120 * 1000), (ticket?.daily_run_id ? receivedAt : ctx.clock()) - ticket!.started_at) : Math.round(replay.endTick / 120 * 1000);
        const result: AttemptResult = { id: attemptId, holeId: hole.id, version: hole.version, strokes: verified.strokes, penalties: verified.penalties, completed: verified.completed, elapsedMs, timingClass: timing, reward, profile: (await ctx.profile(userId)) };
        (await db.prepare('INSERT INTO attempts VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(attemptId, userId, ticket?.id || null, key, requestHash, hole.id, hole.version, verified.strokes, verified.penalties, +verified.completed, elapsedMs, timing, JSON.stringify(replay), '{}', ticket?.daily_id || null, ticket?.challenge_token || null, ticket?.expedition_id || null, now(), ticket?.daily_run_id || null));
        if (ticket)
            (await db.prepare('UPDATE tickets SET attempt_id=? WHERE id=?').run(attemptId, ticket.id));
        if (verified.completed) {
            if (ticket?.draft_id) {
                const d = (await db.prepare('SELECT hash FROM drafts WHERE id=?').get(ticket.draft_id)) as Row | undefined;
                if (d?.hash === ticket.draft_hash) {
                    (await db.prepare('INSERT OR IGNORE INTO clear_proofs VALUES(?,?,?,?,?,?)').run(uid(), userId, ticket.draft_id, ticket.draft_hash, attemptId, now()));
                    (await db.prepare('UPDATE drafts SET proof_hash=? WHERE id=? AND hash=?').run(ticket.draft_hash, ticket.draft_id, ticket.draft_hash));
                }
            }
            else if (!ticket?.expedition_id && official?.official && hole.creatorId !== userId) {
                add(reward, (await ctx.grant(userId, `first:${hole.id}`, 'First clear: ' + hole.title, 100, 25, hole.rewardPartIds)));
                if (verified.strokes <= hole.par)
                    add(reward, (await ctx.grant(userId, `par:${hole.id}`, 'First par clear: ' + hole.title, 50)));
                if (hole.id === 'hello-cup')
                    add(reward, (await ctx.grant(userId, 'onboarding', 'Tutorial completion', 0, 0, starterParts)));
            }
            if (!ticket?.draft_id && !ticket?.expedition_id && !ticket?.daily_run_id && !official?.official && hole.creatorId !== userId) {
                const player = (await db.prepare('SELECT email,role FROM users WHERE id=?').get(userId)) as Row;
                const creator = (await db.prepare('SELECT 1 FROM users WHERE id=?').get(hole.creatorId));
                // Account-only creator XP prevents disposable guest loops; unique player/course lifetime, daily cap 250.
                if (creator && player.email && player.role === 'player') {
                    const used = ((await db.prepare("SELECT COALESCE(SUM(xp),0) n FROM reward_ledger WHERE user_id=? AND event='Other-player clear' AND created_at LIKE ?").get(hole.creatorId, now().slice(0, 10) + '%')) as Row).n;
                    if (used < 250)
                        (await ctx.grant(hole.creatorId, `visitor:${hole.id}:${userId}`, 'Other-player clear', 25));
                }
            }
            (await ctx.recordEvent(userId, 'hole_completed', hole.id, hole.campaignId, { strokes: verified.strokes, attemptId }));
        }
        if (ticket?.challenge_token) {
            const stage = ((await db.prepare('SELECT COUNT(*) n FROM challenge_scores WHERE token=? AND user_id=?').get(ticket.challenge_token, userId)) as Row).n;
            (await db.prepare('INSERT INTO challenge_scores VALUES(?,?,?,?,?,?,?)').run(ticket.challenge_token, userId, stage, attemptId, verified.strokes, elapsedMs, +verified.completed));
        }
        if (ticket?.expedition_id) {
            const e = (await loadExpedition(ctx, userId, ticket.expedition_id));
            e.budget = Math.max(0, e.budget - verified.strokes);
            e.history.push({ holeId: hole.id, version: hole.version, strokes: verified.strokes, penalties: verified.penalties, completed: verified.completed });
            for (const perk of verified.state.consumedPerks || [])
                if (!e.consumed.includes(perk))
                    e.consumed.push(perk);
            e.stage++;
            e.selected = undefined;
            e.status = !verified.completed || e.budget <= 0 ? 'lost' : e.stage >= 5 ? 'won' : 'perk';
            if (e.status === 'won') {
                add(reward, (await ctx.grant(userId, `expedition-day:${now().slice(0, 10)}`, 'Pocket Tour completion', 100, 50)));
                e.rewarded = true;
            }
            if (e.status === 'perk')
                e.offers = (await expeditionOffers(ctx, e));
            (await saveExpedition(ctx, userId, e));
        }
        if (ticket?.daily_run_id)
            (await commitDailyStage(ctx, userId, ticket, result, receivedAt));
        for (const hook of ctx.afterAttempt)
            await hook({ userId, hole, result, replay, ticket });
        result.profile = (await ctx.profile(userId));
        (await db.prepare('UPDATE attempts SET result=? WHERE id=?').run(JSON.stringify(result), attemptId));
        return result;
    }));
}
export async function expeditionOffers(ctx: Context, e: Expedition) {
    // Perk analysis reads frozen mechanics; moderation of an unchosen future
    // branch must not discard the clear of the current valid stage.
    const remaining = await Promise.all(e.manifest.slice(e.stage).flat().map(h => ctx.readHole(h.holeId, h.version, true)));
    const mechanics = new Set(remaining.flatMap(h => [...h.objects.map(o => o.partId), ...h.surfaces.map(s => s.kind)]));
    const eligible = (['reserve', 'shield', 'bank', 'power', 'ice-brake', 'sand-saver', 'phase', 'mulligan'] as const).filter(p => !e.perks.includes(p) || p === 'reserve').filter(p => p === 'shield' ? mechanics.has('water') : p === 'ice-brake' ? mechanics.has('ice') : p === 'sand-saver' ? mechanics.has('sand') : p === 'phase' ? mechanics.has('swing') || mechanics.has('spinner') : true);
    const offset = (e.seed + e.stage) % eligible.length;
    return [...eligible.slice(offset), ...eligible.slice(0, offset)].slice(0, 3);
}
