import { afterEach, beforeEach, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { HOLES, LEGACY_HOLES, ARCHIVED_HOLES } from '@infini-golf/content';
import { CATALOG_VERSION, PHYSICS_VERSION, LEGACY_PHYSICS_VERSION, type HoleSnapshot, type Replay } from '@infini-golf/shared';
import { createApp } from '../apps/server/src/app.ts';
import { SOLUTIONS as legacySolutions, solutionForHole } from './server-fixtures.ts';
import { thumbnail } from '../apps/server/src/pages.ts';
let app: FastifyInstance;
beforeEach(async () => { app = await createApp({ dbPath: ':memory:', enableDevFixtures: true }); });
afterEach(async () => app.close());
async function guest() { const r = await app.inject('/api/session'); return { id: r.json().id, cookie: r.cookies[0].name + '=' + r.cookies[0].value }; }
async function api(cookie: string, path: string, body?: unknown) { return app.inject({ method: body === undefined ? 'GET' : 'POST', url: '/api' + path, headers: { cookie }, ...(body === undefined ? {} : { payload: body as any }) }); }
async function clear(cookie: string, id: string, version: number, replay?: Replay) {
    const t = await api(cookie, '/attempts/start', { holeId: id, version });
    expect(t.statusCode, t.body).toBe(200);
    const result = await api(cookie, '/attempts/finish', { ticketId: t.json().ticketId, replay: replay || solutionForHole((await app.context.readHole(id, version))), idempotencyKey: crypto.randomUUID() });
    expect(result.statusCode, result.body).toBe(200);
    expect(result.json().completed).toBe(true);
    return result.json();
}
const packIds = ['cap-hop', 'bottle-line', 'fizz-finale'];
it('adds the complete starter kit after direct Uphill Garden play without losing toys or duplicating rewards', async () => {
    const user = await guest(), starter = ['tee', 'cup', 'fairway', 'rail', 'corner', 'diagonal'], toys = ['ramp', 'windmill', 'loop', 'cat'];
    expect((await api(user.cookie, '/session')).json().entitlements).toHaveLength(0);
    const earned = await clear(user.cookie, 'uphill-garden', 1), earnedParts = earned.profile.entitlements;
    expect(earnedParts.map((p: any) => p.partId).sort()).toEqual([...toys].sort());
    expect(earned.profile.firstClears).toContain('uphill-garden');
    expect(earned.reward.partIds.sort()).toEqual([...toys].sort());
    const onboarding = await api(user.cookie, '/onboarding', { skip: true });
    expect(onboarding.statusCode, onboarding.body).toBe(200);
    const ready = onboarding.json();
    expect(ready.id).toBe(user.id);
    expect(ready.entitlements.map((p: any) => p.partId).sort()).toEqual([...starter, ...toys].sort());
    for (const part of earnedParts)
        expect(ready.entitlements.find((p: any) => p.partId === part.partId)).toEqual(part);
    expect(ready.xp).toBe(earned.profile.xp);
    expect(ready.coins).toBe(earned.profile.coins);
    expect(ready.firstClears).toEqual(earned.profile.firstClears);
    expect((await api(user.cookie, '/onboarding', { skip: true })).json()).toEqual(ready);
    const repeated = await clear(user.cookie, 'uphill-garden', 1);
    expect(repeated.reward).toEqual({ xp: 0, coins: 0, partIds: [] });
    expect(repeated.profile).toEqual(ready);
    expect(((await app.context.db.prepare("SELECT COUNT(*) n FROM reward_ledger WHERE user_id=? AND claim_key='onboarding'").get(user.id)) as any).n).toBe(1);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM entitlements WHERE user_id=?').get(user.id)) as any).n).toBe(10);
});
it('seeds distinct legacy and current versions while catalog, daily and new expeditions select current content', async () => {
    for (const legacy of LEGACY_HOLES) {
        const old = (await app.context.readHole(legacy.id, 1)), current = (await app.context.readHole(legacy.id));
        expect(old.physicsVersion).toBe(LEGACY_PHYSICS_VERSION);
        expect(current.version).toBe(HOLES.find(hole=>hole.id===legacy.id)!.version);
        expect(current.physicsVersion).toBe(PHYSICS_VERSION);
        expect(current.hash).not.toBe(old.hash);
    }
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM holes').get()) as any).n).toBe(new Set([...LEGACY_HOLES,...ARCHIVED_HOLES,...HOLES].map(hole=>hole.id+':'+hole.version)).size);
    const catalog = (await app.inject('/api/catalog')).json().holes;
    expect(catalog).toHaveLength(HOLES.length);
    expect(new Set(catalog.map((h: any) => h.id)).size).toBe(HOLES.length);
    expect(catalog.every((h: any) => h.physicsVersion === PHYSICS_VERSION)).toBe(true);
    const user = await guest(), daily = (await api(user.cookie, '/daily')).json();
    expect(daily.holes).toHaveLength(4);
    expect(daily.holes.every((h: any) => h.physicsVersion === PHYSICS_VERSION)).toBe(true);
    const run = (await api(user.cookie, '/expeditions', { seed: 7 })).json();
    for (const r of run.manifest.flat())
        expect((await app.context.readHole(r.holeId, r.version)).physicsVersion).toBe(PHYSICS_VERSION);
    const old = (await app.inject('/api/holes/hello-cup/share?v=1')).json(), current = (await app.inject('/api/holes/hello-cup/share?v=2')).json();
    expect(old.code).not.toBe(current.code);
    expect((await app.inject('/api/links/resolve/' + old.code)).json().version).toBe(1);
});
it('awards a sample pack after all three actual current clears and retains the exact current edition proof', async () => {
    const user = await guest(), before = (await app.context.db.prepare('SELECT holes FROM campaigns WHERE id=?').get('cloudberry'));
    const campaign = (await api(user.cookie, '/campaigns')).json().find((c: any) => c.id === 'cloudberry');
    expect(campaign.holes).toEqual(packIds.map(holeId => ({ holeId, version: 2 })));
    const results = [];
    for (const id of packIds)
        results.push(await clear(user.cookie, id, 2));
    expect((await api(user.cookie, '/styles')).json().ownedIds).toContain('cloudberry-cap');
    const claim = await api(user.cookie, '/campaigns/cloudberry/claim', {});
    expect(claim.statusCode, claim.body).toBe(200);
    expect(claim.json().edition).toMatchObject({ holeId: 'fizz-finale', version: 2, serial: 1 });
    const proof = (await app.context.db.prepare('SELECT attempt_id,version FROM editions WHERE id=?').get(claim.json().edition.id)) as any;
    expect(proof.attempt_id).toBe(results.at(-1)!.id);
    expect(proof.version).toBe(2);
    const rows = (await app.context.db.prepare('SELECT * FROM editions WHERE user_id=?').all(user.id));
    for (const id of packIds)
        await clear(user.cookie, id, 1, legacySolutions[id]);
    expect((await api(user.cookie, '/campaigns/cloudberry/claim', {})).json().edition.id).toBe(claim.json().edition.id);
    expect((await app.context.db.prepare('SELECT * FROM editions WHERE user_id=?').all(user.id))).toEqual(rows);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM campaign_completions WHERE user_id=? AND campaign_id=?').get(user.id, 'cloudberry')) as any).n).toBe(1);
    expect((await app.context.db.prepare('SELECT holes FROM campaigns WHERE id=?').get('cloudberry'))).toEqual(before);
});
it('combines approved legacy and current sample clears without carrying unrelated versions into commercial reviews', async () => {
    const user = await guest();
    // A separately reviewed commercial fixture keeps its exact original references.
    (await app.context.db.prepare("INSERT INTO campaigns VALUES(?,?,?,?,?,?,?,?,0,NULL,NULL,?,?)").run('pinned-commercial', 'cloudberry-org', 'Version-reviewed fixture', 'self-service', 'live', 'test_paid', JSON.stringify(packIds.map(holeId => ({ holeId, version: 1 }))), '[]', app.context.now(), app.context.now()));
    await clear(user.cookie, 'cap-hop', 1);
    await clear(user.cookie, 'bottle-line', 2);
    const proof = await clear(user.cookie, 'fizz-finale', 2);
    const campaigns = (await api(user.cookie, '/campaigns')).json();
    expect(campaigns.find((c: any) => c.id === 'cloudberry').progress).toMatchObject({ completed: 3, total: 3, parQualified: true });
    expect(campaigns.find((c: any) => c.id === 'pinned-commercial').progress.completed).toBe(1);
    expect(campaigns.find((c: any) => c.id === 'pinned-commercial').holes.every((h: any) => h.version === 1)).toBe(true);
    const claim = await api(user.cookie, '/campaigns/cloudberry/claim', {});
    expect(claim.statusCode, claim.body).toBe(200);
    const edition = (await app.context.db.prepare('SELECT attempt_id,version FROM editions WHERE id=?').get(claim.json().edition.id)) as any;
    expect(edition).toMatchObject({ attempt_id: proof.id, version: 2 });
    expect((await api(user.cookie, '/campaigns/pinned-commercial/claim', {})).statusCode).toBe(422);
});
it('verifies each replay with its frozen physics version and never awards a mismatched stream', async () => {
    const user = await guest(), current = solutionForHole((await app.context.readHole('hello-cup', 2)));
    for (const [version, replay] of [[2, legacySolutions['hello-cup']], [1, current]] as const) {
        const t = (await api(user.cookie, '/attempts/start', { holeId: 'hello-cup', version })).json();
        const rejected = await api(user.cookie, '/attempts/finish', { ticketId: t.ticketId, replay, idempotencyKey: crypto.randomUUID() });
        expect(rejected.statusCode, rejected.body).toBe(422);
    }
    expect((await api(user.cookie, '/session')).json().xp).toBe(0);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts').get()) as any).n).toBe(0);
    await clear(user.cookie, 'hello-cup', 1);
    await clear(user.cookie, 'hello-cup', 2);
    expect((await api(user.cookie, '/session')).json().xp).toBe(150);
});
it('excludes real expedition clears from ratings while allowing independently verified ordinary offline play', async () => {
    const user = await guest(), run = (await api(user.cookie, '/expeditions', { seed: 3 })).json(), chosen = (await api(user.cookie, `/expeditions/${run.id}/choose`, { choice: 0 })).json().selected;
    const hole = (await app.context.readHole(chosen.holeId, chosen.version)), proof = solutionForHole(hole);
    const ticket = (await api(user.cookie, '/attempts/start', { holeId: hole.id, version: hole.version, expeditionId: run.id })).json();
    const finish = await api(user.cookie, '/attempts/finish', { ticketId: ticket.ticketId, replay: { ...proof, seed: 3 }, idempotencyKey: crypto.randomUUID() });
    expect(finish.statusCode, finish.body).toBe(200);
    expect(finish.json().completed).toBe(true);
    expect((await api(user.cookie, `/holes/${hole.id}/rating`, { version: hole.version, rating: 5 })).statusCode).toBe(403);
    expect((await app.inject('/api/discovery-ratings')).json()[hole.id].verifiedClears).toBe(0);
    const offline = await api(user.cookie, '/attempts/offline', { holeId: hole.id, version: hole.version, replay: proof, idempotencyKey: crypto.randomUUID() });
    expect(offline.statusCode, offline.body).toBe(200);
    expect(offline.json().completed).toBe(true);
    expect((await api(user.cookie, `/holes/${hole.id}/rating`, { version: hole.version, rating: 4 })).json()).toMatchObject({ ratingAverage: 4, ratingCount: 1, verifiedClears: 1 });
});
it('accepts a 64-cell board draft above the old request cap and renders new mechanics and height markers in its thumbnail', async () => {
    const user = await guest(), hole: HoleSnapshot = { ...(await app.context.readHole('hello-cup', 2)), width: 64, height: 64, title: 'Large elevated workshop', surfaces: Array.from({ length: 4096 }, (_, i) => ({ x: i % 64, y: Math.floor(i / 64), kind: 'fairway', elevation: 1 })), objects: [] };
    hole.objects = Array.from({ length: 400 }, (_, i) => ({ id: String(i).padEnd(80, 'x'), partId: i === 0 ? 'tee' : i === 1 ? 'cup' : 'rail', x: 2 + i % 60, y: 2 + Math.floor(i / 60), elevation: 1, rotation: 0, styleId: 's'.repeat(80), editionId: 'e'.repeat(100), config: { length: 2, linkId: 'l'.repeat(80), direction: 0, variant: 'inside' } }));
    const bytes = Buffer.byteLength(JSON.stringify(hole));
    expect(bytes).toBeGreaterThan(300000);
    expect(bytes).toBeLessThanOrEqual(512000);
    const saved = await api(user.cookie, '/drafts', { hole });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json().hole.surfaces).toHaveLength(4096);
    const image = thumbnail({ ...hole, physicsVersion: PHYSICS_VERSION, catalogVersion: CATALOG_VERSION, objects: ['ramp', 'loop', 'windmill', 'cat'].map((partId, i) => ({ id: partId, partId: partId as any, x: 2 + i * 2, y: 3, elevation: 1, rotation: 0, config: {} })) });
    for (const part of ['ramp', 'loop', 'windmill', 'cat'])
        expect(image).toContain(`data-part="${part}"`);
    expect(image).toContain('data-elevation="1"');
});
