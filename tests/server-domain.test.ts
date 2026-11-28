import { beforeEach, afterEach, it, expect } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { getHole } from '../packages/content/src/legacy.ts';
import { PHYSICS_VERSION, CATALOG_VERSION, type Replay } from '@infini-golf/shared';
import { SOLUTIONS, solutionForHole } from './server-fixtures.ts';
import { createApp } from '../apps/server/src/app.ts';
let app: FastifyInstance, clock = 0;
beforeEach(async () => { clock = Date.parse('2026-09-22T12:00:00Z'); app = await createApp({ dbPath: ':memory:', clock: () => clock }); });
afterEach(async () => app.close());
async function guest() { const r = await app.inject('/api/session'); return r.cookies[0].name + '=' + r.cookies[0].value; }
async function api(cookie: string, path: string, body?: unknown) { return app.inject({ method: body === undefined ? 'GET' : 'POST', url: '/api' + path, headers: { cookie }, ...(body === undefined ? {} : { payload: body as any }) }); }
async function complete(cookie: string, holeId: string, extras: Record<string, unknown> = {}, replay?: Replay, version = 1) { const t = await api(cookie, '/attempts/start', { holeId, version, ...extras }); expect(t.statusCode, t.body).toBe(200); clock += 2000; const r = await api(cookie, '/attempts/finish', { ticketId: t.json().ticketId, replay: replay || solutionForHole((await app.context.readHole(holeId, version))), idempotencyKey: crypto.randomUUID() }); expect(r.statusCode, r.body).toBe(200); return r.json(); }
async function publish(cookie: string) { const hole = structuredClone(getHole('hello-cup')!); const saved = await api(cookie, '/drafts', { hole }); const d = saved.json(); await complete(cookie, d.id, { draftId: d.id }, SOLUTIONS['hello-cup']); const p = await api(cookie, `/drafts/${d.id}/publish`, { revision: 1 }); expect(p.statusCode, p.body).toBe(200); return p.json().hole; }
it('publishes a three-hole immutable manifest, rejects borrowed holes, and freezes old ordering', async () => {
    const a = await guest(), b = await guest();
    await api(a, '/onboarding', { skip: true });
    const holes = [];
    for (let i = 0; i < 3; i++)
        holes.push(await publish(a));
    const refs = holes.map(h => ({ holeId: h.id, version: h.version }));
    const first = await api(a, '/courses', { title: 'Three little greens', holes: refs });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().holes).toHaveLength(3);
    expect((await api(b, '/courses', { title: 'Borrowed', holes: refs })).statusCode).toBe(403);
    const updated = await api(a, '/courses', { id: first.json().id, revision: 1, title: 'Reverse greens', holes: [...refs].reverse() });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().version).toBe(2);
    const frozen = (await api(b, `/courses/${first.json().id}?v=1`)).json();
    expect(frozen.holes.map((h: any) => h.holeId)).toEqual(refs.map(h => h.holeId));
    expect((await app.inject(`/c/${first.json().id}?v=1`)).body).toContain('Three little greens');
    expect((await api(a, '/courses', { id: first.json().id, revision: 1, title: 'Stale', holes: refs })).statusCode).toBe(409);
    (await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=?').run(refs[1].holeId));
    expect((await api(b, `/courses/${first.json().id}?v=1`)).statusCode).toBe(410);
    expect((await api(a, '/courses')).json()).toHaveLength(0);
});
it('caps publication XP at three distinct holes, grants alternate level unlocks, and never rewards testing as public play', async () => {
    const a = await guest();
    await api(a, '/onboarding', { skip: true });
    for (let i = 0; i < 4; i++)
        await publish(a);
    const p = (await api(a, '/session')).json();
    expect(p.xp).toBe(450);
    expect(p.level).toBe(2);
    expect(p.entitlements.some((e: any) => e.partId === 'bumper')).toBe(true);
    expect(p.firstClears).toHaveLength(0);
});
it('deducts coins atomically once and applies purchased appearances through ownership', async () => {
    const a = await guest();
    expect((await api(a, '/profile', { equip: { kind: 'ball', id: 'ball-coral' } })).statusCode).toBe(403);
    expect((await api(a, '/shop/buy', { cosmeticId: 'ball-coral' })).statusCode).toBe(409);
    for (const h of ['hello-cup', 'bank-on-it', 'sand-wishes', 'rough-edges', 'waterline'])
        await complete(a, h);
    const initial = (await api(a, '/session')).json();
    expect(initial.coins).toBe(125);
    const [first, repeat] = await Promise.all([api(a, '/shop/buy', { cosmeticId: 'ball-coral' }), api(a, '/shop/buy', { cosmeticId: 'ball-coral' })]);
    expect(first.statusCode).toBe(200);
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json().coins).toBe(5);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM purchases').get()) as any).n).toBe(1);
    expect((await api(a, '/profile', { equip: { kind: 'ball', id: 'ball-coral' } })).json().equipped.ball).toBe('ball-coral');
});
it('does not duplicate a reward when simultaneous requests submit one ticket with different keys', async () => {
    const a = await guest(), t = (await api(a, '/attempts/start', { holeId: 'hello-cup', version: 1 })).json();
    const results = await Promise.all(['first-request', 'second-request'].map(idempotencyKey => api(a, '/attempts/finish', { ticketId: t.ticketId, replay: SOLUTIONS['hello-cup'], idempotencyKey })));
    expect(results.every(r => r.statusCode === 200), results.map(r => r.body).join('\n')).toBe(true);
    expect(results[0].json().id).toBe(results[1].json().id);
    const profile = (await api(a, '/session')).json();
    expect(profile.xp).toBe(150);
    expect(profile.coins).toBe(25);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts').get()) as any).n).toBe(1);
});
it('accepts an exact replay retry under a new key but rejects a different replay on a committed ticket', async () => {
    const a = await guest(), t = (await api(a, '/attempts/start', { holeId: 'hello-cup', version: 1 })).json();
    const replay = SOLUTIONS['hello-cup'], delayed = { ...replay, commands: replay.commands.map(c => ({ ...c, tick: c.tick + 10 })), endTick: replay.endTick + 10 };
    const first = await api(a, '/attempts/finish', { ticketId: t.ticketId, replay, idempotencyKey: 'original-connected-replay' });
    expect(first.statusCode, first.body).toBe(200);
    const retry = await api(a, '/attempts/finish', { ticketId: t.ticketId, replay: structuredClone(replay), idempotencyKey: 'new-key-identical-replay' });
    expect(retry.statusCode, retry.body).toBe(200);
    expect(retry.json().id).toBe(first.json().id);
    const changed = await api(a, '/attempts/finish', { ticketId: t.ticketId, replay: delayed, idempotencyKey: 'new-key-different-replay' });
    expect(changed.statusCode).toBe(409);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts').get()) as any).n).toBe(1);
    expect((await api(a, '/session')).json().xp).toBe(150);
});
it('commits only one of two different legal replays racing for the same ticket', async () => {
    const a = await guest(), t = (await api(a, '/attempts/start', { holeId: 'hello-cup', version: 1 })).json();
    const replay = SOLUTIONS['hello-cup'], delayed = { ...replay, commands: replay.commands.map(c => ({ ...c, tick: c.tick + 10 })), endTick: replay.endTick + 10 };
    const results = await Promise.all([replay, delayed].map((r, i) => api(a, '/attempts/finish', { ticketId: t.ticketId, replay: r, idempotencyKey: 'racing-legal-replay-' + i })));
    expect(results.map(r => r.statusCode).sort(), results.map(r => r.body).join('\n')).toEqual([200, 409]);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts').get()) as any).n).toBe(1);
    expect((await api(a, '/session')).json().xp).toBe(150);
});
it('rechecks removals after the replay worker returns and refuses zero-shot outcomes', async () => {
    const a = await guest();
    const t = (await api(a, '/attempts/start', { holeId: 'hello-cup', version: 1 })).json();
    const noShot = { physicsVersion: PHYSICS_VERSION, catalogVersion: CATALOG_VERSION, seed: 1, commands: [{ type: 'reset', tick: 0, x: 0, y: 0 }], endTick: 1 };
    expect((await api(a, '/attempts/finish', { ticketId: t.ticketId, replay: noShot, idempotencyKey: 'no-shot-request' })).statusCode).toBe(422);
    const original = app.context.verifier.verify.bind(app.context.verifier);
    app.context.verifier.verify = async (...args) => { const valid = await original(...args); (await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=?').run('hello-cup')); return valid; };
    const removed = await api(a, '/attempts/finish', { ticketId: t.ticketId, replay: SOLUTIONS['hello-cup'], idempotencyKey: 'removed-request' });
    expect(removed.statusCode).toBe(410);
    expect((await api(a, '/session')).json().xp).toBe(0);
});
it('preserves an expired session’s data and refuses authenticated writes until renewed', async () => {
    const a = await guest();
    await api(a, '/onboarding', { skip: true });
    const old = (await api(a, '/session')).json();
    clock += 31 * 86400000;
    expect((await api(a, '/profile', { name: 'Expired write' })).statusCode).toBe(401);
    expect((await app.context.profile(old.id)).entitlements).toHaveLength(6);
    const fresh = await api(a, '/session');
    expect(fresh.json().id).not.toBe(old.id);
});
it('finishes all five real expedition stages, applies offered perks, and bounds repeated win rewards', async () => {
    const a = await guest();
    async function run() {
        let state = (await api(a, '/expeditions', { seed: 3 })).json();
        for (let stage = 0; stage < 5; stage++) {
            state = (await api(a, `/expeditions/${state.id}/choose`, { choice: 0 })).json();
            expect(state.selected).toBeTruthy();
            const result = await complete(a, state.selected.holeId, { expeditionId: state.id }, { ...solutionForHole((await app.context.readHole(state.selected.holeId, state.selected.version))), seed: 3 }, state.selected.version);
            expect(result.completed).toBe(true);
            state = (await api(a, `/expeditions/${state.id}`)).json();
            if (stage < 4) {
                expect(state.status).toBe('perk');
                const perk = state.offers.find((p: string) => ['reserve', 'bank', 'phase', 'shield', 'mulligan'].includes(p));
                expect(perk, JSON.stringify(state.offers)).toBeTruthy();
                state = (await api(a, `/expeditions/${state.id}/perk`, { perk })).json();
            }
        }
        expect(state.status).toBe('won');
        expect(state.history).toHaveLength(5);
        return state;
    }
    await run();
    const first = (await api(a, '/session')).json();
    expect(first.xp).toBe(100);
    expect(first.coins).toBe(50);
    await run();
    const repeated = (await api(a, '/session')).json();
    expect(repeated.xp).toBe(100);
    expect(repeated.coins).toBe(50);
});
it('records a lost run and prevents a consumed or unoffered perk from becoming a free retry', async () => {
    const a = await guest();
    let state = (await api(a, '/expeditions', { seed: 3 })).json();
    expect((await api(a, `/expeditions/${state.id}/perk`, { perk: 'reserve' })).statusCode).toBe(409);
    state = (await api(a, `/expeditions/${state.id}/choose`, { choice: 0 })).json();
    const replay: Replay = { physicsVersion: PHYSICS_VERSION, catalogVersion: CATALOG_VERSION, seed: 3, commands: [{ type: 'shot', tick: 0, x: 100, y: 0 }], endTick: 1 };
    const result = await complete(a, state.selected.holeId, { expeditionId: state.id }, replay, state.selected.version);
    expect(result.completed).toBe(false);
    expect(result.reward.xp).toBe(0);
    const lost = (await api(a, `/expeditions/${state.id}`)).json();
    expect(lost.status).toBe('lost');
    expect(lost.budget).toBe(19);
    expect((await api(a, `/expeditions/${state.id}/choose`, { choice: 0 })).statusCode).toBe(409);
});
it('does not create competing guest cookies for parallel public catalog and discovery reads', async () => {
    const count = ((await app.context.db.prepare('SELECT COUNT(*) n FROM users').get()) as any).n;
    const reads = await Promise.all(['/api/catalog', '/api/discover', '/api/holes/hello-cup?v=1', '/api/thumbnails/hello-cup.svg?v=1'].map(url => app.inject(url)));
    for (const read of reads) {
        expect(read.statusCode).toBe(200);
        expect(read.cookies).toHaveLength(0);
    }
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM users').get()) as any).n).toBe(count);
    expect((await app.inject('/api/collection')).statusCode).toBe(401);
    await guest();
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM users').get()) as any).n).toBe(count + 1);
});
it('bounds concurrent replay verification and keeps the health route responsive', async () => {
    const a = await guest();
    const pending = Array.from({ length: 12 }, (_, n) => api(a, '/attempts/offline', { holeId: 'hello-cup', version: 1, replay: SOLUTIONS['hello-cup'], idempotencyKey: 'queue-bound-' + n }));
    expect((await app.inject('/api/health')).statusCode).toBe(200);
    const results = await Promise.all(pending);
    expect(results.filter(r => r.statusCode === 503).length).toBeGreaterThanOrEqual(3);
    expect(results.every(r => [200, 503].includes(r.statusCode))).toBe(true);
    expect((await api(a, '/session')).json().xp).toBe(150);
});
