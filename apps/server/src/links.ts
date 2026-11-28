import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { fail, parse, type Context } from './context.ts';
import { transaction, type Row } from './db.ts';
export type LinkTarget = {
    kind: 'hole' | 'course';
    id: string;
    version: number;
};
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codePattern = /^[A-HJ-NP-Z2-9]{7}$/;
const versionQuery = z.object({ v: z.coerce.number().int().positive().optional() }).strict();
// Codes live beside snapshots: neither assignment nor lookup alters published JSON.
export async function ensureShareLink(ctx: Context, kind: LinkTarget['kind'], id: string, version: number) {
    const existing = (await ctx.db.prepare('SELECT code FROM share_links WHERE kind=? AND target_id=? AND version=?').get(kind, id, version)) as Row | undefined;
    if (existing)
        return shareValue(ctx, existing.code);
    if (!(await ctx.db.prepare(`SELECT 1 FROM ${kind === 'hole' ? 'holes' : 'courses'} WHERE id=? AND version=?`).get(id, version)))
        fail(404, 'This published version could not be found.');
    for (let attempt = 0; attempt < 32; attempt++) {
        const code = Array.from(randomBytes(7), b => alphabet[b & 31]).join('');
        const added = (await ctx.db.prepare('INSERT OR IGNORE INTO share_links VALUES(?,?,?,?,?)').run(code, kind, id, version, ctx.now()));
        if (added.changes)
            return shareValue(ctx, code);
        const concurrent = (await ctx.db.prepare('SELECT code FROM share_links WHERE kind=? AND target_id=? AND version=?').get(kind, id, version)) as Row | undefined;
        if (concurrent)
            return shareValue(ctx, concurrent.code);
    }
    fail(503, 'A share code could not be assigned. Retry shortly.');
}
const shareValue = (ctx: Context, code: string) => ({ code, path: `/${code}`, url: `${ctx.origin}/${code}` });
async function checkTarget(ctx: Context, target: LinkTarget) {
    if (target.kind === 'hole') {
        (await ctx.readHole(target.id, target.version));
        return;
    }
    const row = (await ctx.db.prepare('SELECT json FROM courses WHERE id=? AND version=?').get(target.id, target.version)) as Row | undefined;
    if (!row)
        fail(404, 'This course version could not be found.');
    for (const ref of JSON.parse(row.json).holes)
        (await ctx.readHole(ref.holeId, ref.version));
}
export async function resolveShareLink(ctx: Context, input: string): Promise<LinkTarget> {
    const code = input.toUpperCase();
    if (!codePattern.test(code))
        fail(404, 'This course code could not be found.');
    const row = (await ctx.db.prepare('SELECT kind,target_id,version FROM share_links WHERE code=?').get(code)) as Row | undefined;
    if (!row)
        fail(404, 'This course code could not be found.');
    const target: LinkTarget = { kind: row.kind, id: row.target_id, version: row.version };
    (await checkTarget(ctx, target));
    return target;
}
export async function backfillShareLinks(ctx: Context) {
    (await transaction(ctx.db, async () => {
        for (const kind of ['hole', 'course'] as const)
            for (const row of (await ctx.db.prepare(`SELECT id,version FROM ${kind === 'hole' ? 'holes' : 'courses'}`).all()) as Row[])
                (await ensureShareLink(ctx, kind, row.id, row.version));
    }));
}
export function registerLinks(app: FastifyInstance, ctx: Context) {
    app.get('/api/links/resolve/:code', async (request) => (await resolveShareLink(ctx, (request.params as {
        code: string;
    }).code)));
    for (const kind of ['hole', 'course'] as const)
        app.get(`/api/${kind === 'hole' ? 'holes' : 'courses'}/:id/share`, async (request) => {
            const { v } = parse<{
                v?: number;
            }>(versionQuery, request.query), id = (request.params as {
                id: string;
            }).id;
            const row = (await ctx.db.prepare(`SELECT version FROM ${kind === 'hole' ? 'holes' : 'courses'} WHERE id=? ${v ? 'AND version=?' : ''} ORDER BY version DESC LIMIT 1`).get(...(v ? [id, v] : [id]))) as Row | undefined;
            if (!row)
                fail(404, 'This published version could not be found.');
            (await checkTarget(ctx, { kind, id, version: row.version }));
            return (await ensureShareLink(ctx, kind, id, row.version));
        });
}
