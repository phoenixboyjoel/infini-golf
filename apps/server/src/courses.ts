import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Context } from './context.ts';
import { uid, hash, parse, fail } from './context.ts';
import { transaction, type Row } from './db.ts';
import { ensureShareLink } from './links.ts';
export async function readCourse(ctx: Context, id: string, version?: number) {
    const row = (version ? (await ctx.db.prepare('SELECT json FROM courses WHERE id=? AND version=?').get(id, version)) : (await ctx.db.prepare('SELECT json FROM courses WHERE id=? ORDER BY version DESC LIMIT 1').get(id))) as Row | undefined;
    if (!row)
        fail(404, 'This course version could not be found.');
    const course = JSON.parse(row.json);
    for (const h of course.holes)
        (await ctx.readHole(h.holeId, h.version));
    return course;
}
export function registerCourses(app: FastifyInstance, ctx: Context) {
    const { db, now } = ctx;
    app.post('/api/courses', async (request) => {
        const input = parse<{
            id?: string;
            revision?: number;
            title: string;
            description: string;
            holes: {
                holeId: string;
                version: number;
            }[];
        }>(z.object({ id: z.string().uuid().optional(), revision: z.number().int().positive().optional(), title: z.string().trim().min(1).max(60), description: z.string().max(280).default(''), holes: z.array(z.object({ holeId: z.string().min(1).max(100), version: z.number().int().positive() }).strict()).min(1).max(9) }).strict(), request.body);
        return (await transaction(db, async () => {
            const prior = input.id ? (await db.prepare('SELECT * FROM courses WHERE id=? ORDER BY version DESC LIMIT 1').get(input.id)) as Row | undefined : undefined;
            if (input.id && !prior)
                fail(404, 'Course not found. Create a new course instead.');
            if (prior && prior.owner_id !== request.userId)
                fail(403, 'Only the course creator can publish a new version.');
            if (prior && input.revision !== prior.version)
                fail(409, 'This course has a newer version. Reload it before publishing.');
            if (new Set(input.holes.map(h => h.holeId)).size !== input.holes.length)
                fail(422, 'Choose distinct holes for this course.');
            const holes = await Promise.all(input.holes.map(async (ref) => { const h = (await ctx.readHole(ref.holeId, ref.version)); if (h.creatorId !== request.userId)
                fail(403, 'Publish and verify your own holes before adding them to your course. Remix another creator’s hole first.'); return { holeId: h.id, version: h.version, title: h.title, par: h.par, hash: h.hash }; }));
            const course = { id: prior?.id || uid(), version: (prior?.version || 0) + 1, title: input.title, description: input.description, creatorId: request.userId, creatorName: (await ctx.profile(request.userId)).name, holes, par: holes.reduce((sum, h) => sum + h.par, 0), createdAt: now(), hash: '' };
            course.hash = hash(course);
            (await db.prepare('INSERT INTO courses VALUES(?,?,?,?,?,?,?,?)').run(course.id, course.version, request.userId, course.title, course.description, course.hash, JSON.stringify(course), now()));
            const share = (await ensureShareLink(ctx, 'course', course.id, course.version));
            return { ...course, url: share.url, shareCode: share.code, sharePath: share.path };
        }));
    });
    app.get('/api/courses', async (request) => {
        const q = parse<{
            mine?: string;
        }>(z.object({ mine: z.enum(['true', 'false']).optional() }).strict(), request.query);
        const rows = await db.prepare(`SELECT c.* FROM courses c JOIN (SELECT id,MAX(version) version FROM courses GROUP BY id) m ON m.id=c.id AND m.version=c.version ${q.mine === 'true' ? 'WHERE c.owner_id=?' : ''} ORDER BY c.created_at DESC LIMIT 100`).all(...(q.mine === 'true' ? [request.userId] : []));
        const courses = [];
        for (const row of rows) {
            try { courses.push(await readCourse(ctx, row.id, row.version)); }
            catch (error: any) { if (![404, 410].includes(error.statusCode)) throw error; }
        }
        return courses;
    });
    app.get('/api/courses/:id', async (request) => { const q = parse<{
        v?: number;
    }>(z.object({ v: z.coerce.number().int().positive().optional() }).strict(), request.query); return (await readCourse(ctx, (request.params as {
        id: string;
    }).id, q.v)); });
}
