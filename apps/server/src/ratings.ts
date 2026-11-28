import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { fail, parse, type Context } from './context.ts';
import { transaction, type Row } from './db.ts';
export type RatingSummary = {
    version: number;
    ratingAverage: number | null;
    ratingCount: number;
    verifiedClears: number;
};
// One independent player counts once, irrespective of repeat clears or retries.
// Qualifying play is an actual published version, without creator-test or expedition perks.
const eligibleClear = `SELECT 1 FROM attempts a LEFT JOIN tickets t ON t.id=a.ticket_id
 WHERE a.hole_id=h.id AND a.version=h.version AND a.user_id=r.user_id
 AND a.completed=1 AND a.strokes>0 AND a.expedition_id IS NULL AND t.draft_id IS NULL`;
export async function discoveryRatings(ctx: Context): Promise<Record<string, RatingSummary>> {
    const rows = (await ctx.db.prepare(`SELECT h.id,h.version,
  (SELECT AVG(r.rating) FROM hole_ratings r JOIN users u ON u.id=r.user_id WHERE r.hole_id=h.id AND r.version=h.version AND r.user_id<>h.creator_id AND u.role='player' AND EXISTS(${eligibleClear})) ratingAverage,
  (SELECT COUNT(*) FROM hole_ratings r JOIN users u ON u.id=r.user_id WHERE r.hole_id=h.id AND r.version=h.version AND r.user_id<>h.creator_id AND u.role='player' AND EXISTS(${eligibleClear})) ratingCount,
  (SELECT COUNT(DISTINCT a.user_id) FROM attempts a JOIN users u ON u.id=a.user_id LEFT JOIN tickets t ON t.id=a.ticket_id WHERE a.hole_id=h.id AND a.version=h.version AND a.user_id<>h.creator_id AND u.role='player' AND a.completed=1 AND a.strokes>0 AND a.expedition_id IS NULL AND t.draft_id IS NULL) verifiedClears
 FROM holes h JOIN (SELECT id,MAX(version) version FROM holes GROUP BY id) m ON m.id=h.id AND m.version=h.version WHERE h.removed=0`).all()) as Row[];
    return Object.fromEntries(rows.map(r => [r.id, { version: r.version, ratingAverage: r.ratingAverage, ratingCount: r.ratingCount, verifiedClears: r.verifiedClears }]));
}
export async function ratingSummary(ctx: Context, id: string, version: number): Promise<RatingSummary> {
    const ratings = (await ctx.db.prepare(`SELECT AVG(r.rating) ratingAverage,COUNT(*) ratingCount FROM hole_ratings r JOIN users u ON u.id=r.user_id JOIN holes h ON h.id=r.hole_id AND h.version=r.version WHERE r.hole_id=? AND r.version=? AND r.user_id<>h.creator_id AND u.role='player' AND EXISTS(${eligibleClear})`).get(id, version)) as Row;
    const clears = (await ctx.db.prepare("SELECT COUNT(DISTINCT a.user_id) n FROM attempts a JOIN users u ON u.id=a.user_id JOIN holes h ON h.id=a.hole_id AND h.version=a.version LEFT JOIN tickets t ON t.id=a.ticket_id WHERE a.hole_id=? AND a.version=? AND a.user_id<>h.creator_id AND u.role='player' AND a.completed=1 AND a.strokes>0 AND a.expedition_id IS NULL AND t.draft_id IS NULL").get(id, version)) as Row;
    return { version, ratingAverage: ratings.ratingAverage, ratingCount: ratings.ratingCount, verifiedClears: clears.n };
}
export function compareRatings(a: RatingSummary | undefined, b: RatingSummary | undefined) {
    const countA = a?.ratingCount || 0, countB = b?.ratingCount || 0;
    // Three neutral prior votes temper one-off perfect scores; no prior is displayed as a real rating.
    const confidence = (r: RatingSummary | undefined) => r?.ratingCount ? ((r.ratingAverage || 0) * r.ratingCount + 9) / (r.ratingCount + 3) : 0;
    return Number(countB > 0) - Number(countA > 0) || confidence(b) - confidence(a) || countB - countA || (b?.verifiedClears || 0) - (a?.verifiedClears || 0);
}
export function registerRatings(app: FastifyInstance, ctx: Context) {
    app.get('/api/discovery-ratings', async () => (await discoveryRatings(ctx)));
    app.post('/api/holes/:id/rating', async (request) => {
        const userId = ctx.requireUser(request), input = parse<{
            version: number;
            rating: number;
        }>(z.object({ version: z.number().int().positive(), rating: z.number().int().min(1).max(5) }).strict(), request.body);
        return (await transaction(ctx.db, async () => {
            const hole = (await ctx.readHole((request.params as {
                id: string;
            }).id, input.version)), user = (await ctx.db.prepare('SELECT role FROM users WHERE id=?').get(userId)) as Row;
            if (hole.creatorId === userId || user.role !== 'player')
                fail(403, 'Ratings are reserved for independent players of this published green.');
            const clear = (await ctx.db.prepare('SELECT 1 FROM attempts a LEFT JOIN tickets t ON t.id=a.ticket_id WHERE a.user_id=? AND a.hole_id=? AND a.version=? AND a.completed=1 AND a.strokes>0 AND a.expedition_id IS NULL AND t.draft_id IS NULL LIMIT 1').get(userId, hole.id, hole.version));
            if (!clear)
                fail(403, 'Complete this published version before rating it.');
            (await ctx.db.prepare('INSERT INTO hole_ratings VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,hole_id,version) DO UPDATE SET rating=excluded.rating,updated_at=excluded.updated_at').run(userId, hole.id, hole.version, input.rating, ctx.now(), ctx.now()));
            return { ...(await ratingSummary(ctx, hole.id, hole.version)), myRating: input.rating };
        }));
    });
}
