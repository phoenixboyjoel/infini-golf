import { createHash, randomUUID, randomBytes } from 'node:crypto';
import type { Database } from './db.ts';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { canonicalString, levelForXp, type Profile, type PartId, type HoleSnapshot, type AttemptResult, type Replay, type PerkId } from '@infini-golf/shared';
import { PARTS, COSMETICS, HOLES, LEGACY_HOLES, ARCHIVED_HOLES } from '@infini-golf/content';
import { transaction, type Row } from './db.ts';
import { ReplayVerifier } from './verifier.ts';
export const uid = () => randomUUID();
export const hash = (value: unknown) => createHash('sha256').update(typeof value === 'string' ? value : canonicalString(value)).digest('hex');
export function fail(statusCode: number, message: string): never { throw Object.assign(Error(message), { statusCode }); }
export const parse = <T>(schema: {
    safeParse: (v: unknown) => any;
}, value: unknown): T => { const p = schema.safeParse(value); if (!p.success)
    fail(400, p.error.issues.slice(0, 3).map((i: any) => `${i.path.join('.')}: ${i.message}`).join('; ')); return p.data as T; };
export const starterParts: PartId[] = ['tee', 'cup', 'fairway', 'rail', 'corner', 'diagonal'];
export type Grant = {
    xp: number;
    coins: number;
    partIds: PartId[];
};
export type VerifiedEvent = {
    userId: string;
    hole: HoleSnapshot;
    result: AttemptResult;
    replay: Replay;
    ticket?: Row;
};
export type Extension = (app: FastifyInstance, context: Context) => Promise<void> | void;
export type Expedition = {
    id: string;
    seed: number;
    stage: number;
    budget: number;
    status: 'choosing' | 'playing' | 'perk' | 'won' | 'lost' | 'abandoned';
    manifest: {
        holeId: string;
        version: number;
    }[][];
    selected?: {
        holeId: string;
        version: number;
    };
    perks: PerkId[];
    offers: PerkId[];
    history: {
        holeId: string;
        version: number;
        strokes: number;
        penalties: number;
        completed: boolean;
    }[];
    rewarded: boolean;
    consumed: PerkId[];
};
export type Context = {
    db: Database;
    origin: string;
    clock: () => number;
    verifier: ReplayVerifier;
    enableDevFixtures: boolean;
    now: () => string;
    profile: (id: string) => Promise<Profile>;
    requireUser: (request: FastifyRequest) => string;
    requireRole: (request: FastifyRequest, roles: string[]) => Promise<string>;
    grant: (id: string, key: string, event: string, xp?: number, coins?: number, parts?: PartId[]) => Promise<Grant>;
    readHole: (id: string, version?: number, allowRemoved?: boolean) => Promise<HoleSnapshot>;
    recordEvent: (userId: string | null, event: string, holeId?: string, campaignId?: string, data?: unknown) => Promise<void>;
    audit: (actorId: string, action: string, targetId: string, data?: unknown) => Promise<void>;
    afterAttempt: ((event: VerifiedEvent) => void | Promise<void>)[];
    afterPublish: ((userId: string, hole: HoleSnapshot) => void | Promise<void>)[];
    validatePlacement: ((userId: string, hole: HoleSnapshot) => string[] | Promise<string[]>)[];
};
declare module 'fastify' {
    interface FastifyRequest {
        userId: string;
    }
}
export function createContext(db: Database, options: {
    origin: string;
    clock?: () => number;
    enableDevFixtures?: boolean;
}): Context {
    const clock = options.clock || Date.now, now = () => new Date(clock()).toISOString();
    const context: Context = { db, origin: options.origin.replace(/\/$/, ''), clock, now, verifier: new ReplayVerifier(), enableDevFixtures: !!options.enableDevFixtures, afterAttempt: [], afterPublish: [], validatePlacement: [],
        requireUser(request) { if (!request.userId)
            fail(401, 'Your session expired. Reload to start a fresh guest session.'); return request.userId; },
        async requireRole(request, roles) { const id = this.requireUser(request); const u = (await db.prepare('SELECT role FROM users WHERE id=?').get(id)) as Row; if (!roles.includes(u.role))
            fail(403, 'This action requires an authorized reviewer or staff account.'); return id; },
        async profile(id) {
            const u = (await db.prepare('SELECT * FROM users WHERE id=?').get(id)) as Row;
            if (!u)
                fail(401, 'Session not found.');
            const level = levelForXp(u.xp);
            let entitlements = await db.prepare('SELECT part_id,source,acquired_at FROM entitlements WHERE user_id=? ORDER BY acquired_at,part_id').all(id);
            const owned = new Set(entitlements.map(part => part.part_id));
            const eligible = PARTS.filter(part => !part.starter && part.level > 0 && part.level <= level && !owned.has(part.id));
            // New catalog pieces honor levels already earned on the server.
            // One additive statement is safe across concurrent profile reads;
            // existing sources/dates and all currency/clear claims stay intact.
            if (eligible.length) {
                await db.prepare('INSERT OR IGNORE INTO entitlements(user_id,part_id,source,acquired_at) VALUES ' + eligible.map(() => '(?,?,?,?)').join(',')).run(...eligible.flatMap(part => [id, part.id, `Level ${part.level}`, now()]));
                entitlements = await db.prepare('SELECT part_id,source,acquired_at FROM entitlements WHERE user_id=? ORDER BY acquired_at,part_id').all(id);
            }
            const editions = ((await db.prepare(`SELECT e.*,s.cap,s.part_id,s.style_id FROM editions e JOIN edition_series s ON s.id=e.series_id WHERE e.user_id=? ORDER BY e.acquired_at`).all(id)) as Row[]).map(e => ({ id: e.id, seriesId: e.series_id, serial: e.serial, cap: e.cap, partId: e.part_id, styleId: e.style_id, ownerName: u.name, acquiredAt: e.acquired_at, campaignId: e.campaign_id, holeId: e.hole_id, version: e.version }));
            return { id, name: u.name, isGuest: !u.email, role: u.role, xp: u.xp, coins: u.coins, level, entitlements: entitlements.map(e => ({ partId: e.part_id, source: e.source, acquiredAt: e.acquired_at })), cosmetics: ((await db.prepare('SELECT cosmetic_id FROM cosmetics WHERE user_id=?').all(id)) as Row[]).map(e => e.cosmetic_id), equipped: JSON.parse(u.equipped), editions, firstClears: ((await db.prepare("SELECT DISTINCT a.hole_id FROM attempts a LEFT JOIN tickets t ON t.id=a.ticket_id WHERE a.user_id=? AND a.completed=1 AND a.expedition_id IS NULL AND a.daily_run_id IS NULL AND t.draft_id IS NULL").all(id)) as Row[]).map(e => e.hole_id) };
        },
        async grant(id, key, event, xp = 0, coins = 0, parts = []) {
            const exists = (await db.prepare('SELECT 1 FROM reward_ledger WHERE user_id=? AND claim_key=?').get(id, key));
            if (exists)
                return { xp: 0, coins: 0, partIds: [] };
            const partIds: PartId[] = [];
            for (const part of parts) {
                if ((await db.prepare('INSERT OR IGNORE INTO entitlements VALUES(?,?,?,?)').run(id, part, event, now())).changes)
                    partIds.push(part);
            }
            (await db.prepare('UPDATE users SET xp=xp+?,coins=coins+? WHERE id=?').run(xp, coins, id));
            const user = (await db.prepare('SELECT xp FROM users WHERE id=?').get(id)) as Row;
            const level = levelForXp(user.xp);
            for (const part of PARTS.filter(p => !p.starter && p.level <= level)) {
                if ((await db.prepare('INSERT OR IGNORE INTO entitlements VALUES(?,?,?,?)').run(id, part.id, `Level ${part.level}`, now())).changes)
                    partIds.push(part.id);
            }
            // The two halves of the switch mechanic are always granted together.
            if (partIds.includes('switch') || partIds.includes('gate'))
                for (const part of ['switch', 'gate'] as const) {
                    if ((await db.prepare('INSERT OR IGNORE INTO entitlements VALUES(?,?,?,?)').run(id, part, event, now())).changes)
                        partIds.push(part);
                }
            (await db.prepare('INSERT INTO reward_ledger VALUES(?,?,?,?,?,?,?,?)').run(uid(), id, key, event, xp, coins, JSON.stringify(partIds), now()));
            return { xp, coins, partIds };
        },
        async readHole(id, version, allowRemoved = false) {
            const h = (version ? (await db.prepare('SELECT * FROM holes WHERE id=? AND version=?').get(id, version)) : (await db.prepare('SELECT * FROM holes WHERE id=? ORDER BY version DESC LIMIT 1').get(id))) as Row | undefined;
            if (!h)
                fail(404, 'This hole version could not be found.');
            if (h.removed && !allowRemoved)
                fail(410, 'This hole was removed from play. Existing inventory and provenance are preserved.');
            return JSON.parse(h.json);
        },
        async recordEvent(userId, event, holeId, campaignId, data = {}) { (await db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?)').run(uid(), userId || null, campaignId || null, holeId || null, event, JSON.stringify(data), now())); },
        async audit(actorId, action, targetId, data = {}) { (await db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)').run(uid(), actorId, action, targetId, JSON.stringify(data), now())); }
    };
    return context;
}
export async function seedDatabase(context: Context) {
    const { db, now } = context;
    // Archives retain exact older versions on new installations too. Unchanged
    // latest holes can also occur in the archive; insert each identity once.
    const snapshots = new Map<string, HoleSnapshot>();
    for (const source of [...LEGACY_HOLES, ...ARCHIVED_HOLES, ...HOLES]) {
        const key = JSON.stringify([source.id, source.version]), existing = snapshots.get(key);
        if (existing && hash(existing) !== hash(source))
            throw Error(`Official content reuses frozen version ${source.id} v${source.version} with different data.`);
        snapshots.set(key, source);
    }
    (await transaction(db, async () => {
        for (const source of snapshots.values()) {
            const hole = { ...source, hash: hash(source) };
            (await db.prepare('INSERT OR IGNORE INTO holes VALUES(?,?,?,?,?,1,0,?)').run(hole.id, hole.version, hole.hash, JSON.stringify(hole), hole.creatorId, now()));
        }
    }));
}
export async function issueSession(context: Context, userId: string, reply: FastifyReply) {
    const token = randomBytes(32).toString('base64url');
    (await context.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(token), userId, context.clock() + 30 * 86400000, context.clock()));
    reply.setCookie('cg_session', token, { httpOnly: true, sameSite: 'lax', secure: context.origin.startsWith('https:'), path: '/', maxAge: 30 * 86400 });
}
export async function createGuest(context: Context, reply: FastifyReply): Promise<string> {
    return transaction(context.db, async () => {
    const id = uid();
    (await context.db.prepare('INSERT INTO users(id,name,created_at) VALUES(?,?,?)').run(id, `Golfer ${id.slice(0, 4).toUpperCase()}`, context.now()));
    // Default appearances are usable but do not mint earned coins or build parts.
    for (const kind of ['ball', 'trail', 'caddie', 'banner', 'effect']) {
        const cosmetic = COSMETICS.find(c => c.kind === kind);
        if (cosmetic)
            (await context.db.prepare('INSERT INTO cosmetics VALUES(?,?,?)').run(id, cosmetic.id, context.now()));
    }
    (await issueSession(context, id, reply));
    return id;
    });
}
