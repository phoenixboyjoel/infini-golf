import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { CATALOG_VERSION, LEGACY_CATALOG_VERSION, LEGACY_PHYSICS_VERSION, PHYSICS_VERSION, type HoleSnapshot, type Replay } from '@infini-golf/shared';
import { createApp } from '../apps/server/src/app.ts';
const origin = 'http://127.0.0.1:3100';
const legacyReplay: Replay = { physicsVersion: LEGACY_PHYSICS_VERSION, catalogVersion: LEGACY_CATALOG_VERSION, seed: 1, commands: [{ type: 'shot', tick: 0, x: 0, y: -412 }], endTick: 232 };
let app: FastifyInstance, temp: string | undefined;
beforeEach(async () => { app = await createApp({ dbPath: ':memory:' }); });
afterEach(async () => { await app.close(); if (temp) {
    rmSync(temp, { recursive: true, force: true });
    temp = undefined;
} });
async function guest() { const r = await app.inject('/api/session'); return { id: r.json().id, cookie: r.cookies[0].name + '=' + r.cookies[0].value }; }
async function api(cookie: string, path: string, body?: unknown) { return app.inject({ method: body === undefined ? 'GET' : 'POST', url: '/api' + path, headers: { cookie, origin }, ...(body === undefined ? {} : { payload: body as any }) }); }
async function clear(cookie: string, holeId: string, version = 1, draftId?: string, replay: Replay = legacyReplay) {
    const t = await api(cookie, '/attempts/start', { holeId, version, ...(draftId ? { draftId } : {}) });
    expect(t.statusCode, t.body).toBe(200);
    const r = await api(cookie, '/attempts/finish', { ticketId: t.json().ticketId, replay, idempotencyKey: crypto.randomUUID() });
    expect(r.statusCode, r.body).toBe(200);
    return r.json();
}
async function publish(cookie: string, title = 'Short course code', previous?: {
    id: string;
    revision: number;
    hole: HoleSnapshot;
}) {
    await api(cookie, '/onboarding', { skip: true });
    const hole = { ...(previous?.hole || (await app.context.readHole('hello-cup', 1))), title };
    const d = await api(cookie, '/drafts', { ...(previous ? { id: previous.id, revision: previous.revision } : {}), hole });
    expect(d.statusCode, d.body).toBe(200);
    expect((await clear(cookie, d.json().id, d.json().revision, d.json().id)).completed).toBe(true);
    const published = await api(cookie, `/drafts/${d.json().id}/publish`, { revision: d.json().revision });
    expect(published.statusCode, published.body).toBe(200);
    return { ...published.json(), draft: d.json() };
}
it('backfills every snapshot code without changing snapshots or creating anonymous users', async () => {
    const before = (await app.context.db.prepare('SELECT id,version,json,hash FROM holes ORDER BY id,version').all());
    const users = ((await app.context.db.prepare('SELECT COUNT(*) n FROM users').get()) as any).n;
    const a = await app.inject('/api/holes/hello-cup/share?v=1');
    expect(a.statusCode, a.body).toBe(200);
    expect(a.json().code).toMatch(/^[A-HJ-NP-Z2-9]{7}$/);
    expect(a.json()).toEqual({ code: a.json().code, path: '/' + a.json().code, url: origin + '/' + a.json().code });
    const reads = await Promise.all([app.inject('/api/holes/hello-cup/share?v=1'), app.inject('/api/links/resolve/' + a.json().code.toLowerCase()), app.inject('/api/discovery-ratings'), app.inject('/api/discovery-stats')]);
    for (const r of reads) {
        expect(r.statusCode, r.body).toBe(200);
        expect(r.cookies).toHaveLength(0);
    }
    expect(reads[0].json()).toEqual(a.json());
    expect(reads[1].json()).toEqual({ kind: 'hole', id: 'hello-cup', version: 1 });
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM share_links').get()) as any).n).toBe(before.length);
    expect((await app.context.db.prepare('SELECT id,version,json,hash FROM holes ORDER BY id,version').all())).toEqual(before);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM users').get()) as any).n).toBe(users);
    await expect(app.context.db.prepare("UPDATE share_links SET version=999 WHERE code=?").run(a.json().code)).rejects.toThrow(/immutable/);
});
it('gives published hole and course versions permanent distinct codes with frozen metadata and legacy access', async () => {
    const owner = await guest(), first = await publish(owner.cookie, 'First frozen title'), second = await publish(owner.cookie, 'Second frozen title', first.draft);
    expect(first.shareCode).not.toBe(second.shareCode);
    expect(first.url).toBe(origin + first.sharePath);
    const oldPage = await app.inject(first.sharePath);
    expect(oldPage.statusCode).toBe(200);
    expect(oldPage.body).toContain('<title>First frozen title — infini.golf</title>');
    expect(oldPage.body).toContain(`content="${origin}${first.sharePath}"`);
    expect(oldPage.body).toContain(`/share-images/holes/${first.hole.id}.png?v=1`);
    expect((await app.inject(`/h/${first.hole.id}?v=1`)).body).toContain('First frozen title');
    expect((await app.inject('/api/links/resolve/' + first.shareCode)).json()).toEqual({ kind: 'hole', id: first.hole.id, version: 1 });
    const retry = await api(owner.cookie, `/drafts/${second.hole.id}/publish`, { revision: 2 });
    expect(retry.json().shareCode).toBe(second.shareCode);
    const course = (await api(owner.cookie, '/courses', { title: 'First ordered course', holes: [{ holeId: first.hole.id, version: 1 }] })).json();
    const newer = await api(owner.cookie, '/courses', { id: course.id, revision: 1, title: 'New ordered course', holes: [{ holeId: second.hole.id, version: 2 }] });
    expect(newer.statusCode, newer.body).toBe(200);
    expect(newer.json().shareCode).not.toBe(course.shareCode);
    expect((await app.inject('/api/links/resolve/' + course.shareCode)).json()).toEqual({ kind: 'course', id: course.id, version: 1 });
    expect((await app.inject(course.sharePath)).body).toContain('First ordered course');
    expect((await app.inject(`/c/${course.id}?v=1`)).body).toContain('First ordered course');
    expect((await app.inject(`/api/courses/${course.id}/share?v=1`)).json().code).toBe(course.shareCode);
});
it('short links enforce removal and unknown-code handling without exposing removed metadata', async () => {
    const owner = await guest(), p = await publish(owner.cookie, 'Private removed title');
    const course = (await api(owner.cookie, '/courses', { title: 'Blocked ordered course', holes: [{ holeId: p.hole.id, version: 1 }] })).json();
    (await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=1').run(p.hole.id));
    for (const path of [p.sharePath, course.sharePath, '/api/links/resolve/' + p.shareCode, '/api/links/resolve/' + course.shareCode, `/api/holes/${p.hole.id}/share?v=1`, `/api/courses/${course.id}/share?v=1`]) {
        const r = await app.inject(path);
        expect(r.statusCode, path).toBe(410);
        expect(r.body).not.toContain('Private removed title');
    }
    const unknown = await app.inject('/api/links/resolve/NOTREAL');
    expect(unknown.statusCode).toBe(404);
    expect((await app.inject('/ZZZZZZZ')).statusCode).toBe(404);
    (await app.context.db.prepare('UPDATE holes SET removed=0 WHERE id=?').run(p.hole.id));
    expect((await app.inject('/api/links/resolve/' + p.shareCode)).statusCode).toBe(200);
});
it('migrates an existing database and persists short links, ratings and session identity through restart', async () => {
    await app.close();
    temp = mkdtempSync(join(tmpdir(), 'infini-links-'));
    const dbPath = join(temp, 'existing.sqlite');
    app = await createApp({ dbPath });
    const player = await guest();
    await clear(player.cookie, 'hello-cup');
    const original = (await app.context.db.prepare('SELECT id,version,json,hash FROM holes ORDER BY id,version').all());
    (await app.context.db.exec('DROP TABLE hole_ratings; DROP TABLE share_links; DELETE FROM migrations WHERE version=3;'));
    await app.close();
    app = await createApp({ dbPath });
    expect((await app.context.db.prepare('SELECT id,version,json,hash FROM holes ORDER BY id,version').all())).toEqual(original);
    const link = (await app.inject('/api/holes/hello-cup/share?v=1')).json();
    const vote = await api(player.cookie, '/holes/hello-cup/rating', { version: 1, rating: 4 });
    expect(vote.statusCode, vote.body).toBe(200);
    const profile = (await api(player.cookie, '/session')).json();
    await app.close();
    app = await createApp({ dbPath });
    expect((await app.inject('/api/holes/hello-cup/share?v=1')).json()).toEqual(link);
    expect((await api(player.cookie, '/session')).json()).toEqual(profile);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM hole_ratings').get()) as any).n).toBe(1);
    expect((await api(player.cookie, '/holes/hello-cup/rating', { version: 1, rating: 5 })).json()).toMatchObject({ ratingAverage: 5, ratingCount: 1, verifiedClears: 1, myRating: 5 });
});
it('rejects unauthenticated, unplayed, unfinished, creator and staff ratings', async () => {
    const owner = await guest(), player = await guest(), p = await publish(owner.cookie);
    expect((await app.inject({ method: 'POST', url: `/api/holes/${p.hole.id}/rating`, payload: { version: 1, rating: 5 } })).statusCode).toBe(401);
    expect((await api(player.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating: 5 })).statusCode).toBe(403);
    expect((await clear(player.cookie, p.hole.id, 1, undefined, { ...legacyReplay, endTick: 1 })).completed).toBe(false);
    expect((await api(player.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating: 5 })).statusCode).toBe(403);
    await clear(owner.cookie, p.hole.id);
    expect((await api(owner.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating: 5 })).statusCode).toBe(403);
    await clear(player.cookie, p.hole.id);
    (await app.context.db.prepare("UPDATE users SET role='staff' WHERE id=?").run(player.id));
    expect((await api(player.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating: 5 })).statusCode).toBe(403);
    expect((await app.inject('/api/discovery-ratings')).json()[p.hole.id]).toMatchObject({ ratingAverage: null, ratingCount: 0, verifiedClears: 0 });
});
it('upserts one rating per verified player and version without rewarding votes or repeat clears', async () => {
    const owner = await guest(), one = await guest(), two = await guest(), p = await publish(owner.cookie);
    await clear(one.cookie, p.hole.id);
    await clear(one.cookie, p.hole.id);
    await clear(two.cookie, p.hole.id);
    const before = (await api(one.cookie, '/session')).json();
    const updates = await Promise.all([2, 5].map(rating => api(one.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating })));
    expect(updates.every(r => r.statusCode === 200 && r.json().ratingCount === 1)).toBe(true);
    await api(one.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating: 5 });
    const final = await api(two.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating: 3 });
    expect(final.json()).toMatchObject({ ratingAverage: 4, ratingCount: 2, verifiedClears: 2, myRating: 3 });
    expect((await api(one.cookie, '/session')).json()).toEqual(before);
    for (const rating of [0, 6, 2.5, '5'])
        expect((await api(one.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating })).statusCode).toBe(400);
    const next = await publish(owner.cookie, 'New version without inherited votes', p.draft);
    expect((await api(one.cookie, `/holes/${p.hole.id}/rating`, { version: 2, rating: 5 })).statusCode).toBe(403);
    expect((await app.inject('/api/discovery-ratings')).json()[p.hole.id]).toEqual({ version: 2, ratingAverage: null, ratingCount: 0, verifiedClears: 0 });
    expect((await api(one.cookie, `/holes/${p.hole.id}/rating`, { version: 1, rating: 4 })).json().ratingCount).toBe(2);
    (await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run(next.hole.id, 2));
    expect((await app.inject('/api/discovery-ratings')).json()[p.hole.id]).toBeUndefined();
    expect((await api(one.cookie, `/holes/${p.hole.id}/rating`, { version: 2, rating: 5 })).statusCode).toBe(410);
});
it('sorts top-rated discovery by real confidence while removing staff influence and repeat-clear inflation', async () => {
    const owner = await guest(), established = await publish(owner.cookie, 'Several players agree'), single = await publish(owner.cookie, 'One perfect score');
    const players = [];
    for (let i = 0; i < 4; i++) {
        const player = await guest();
        players.push(player);
        await clear(player.cookie, established.hole.id);
        expect((await api(player.cookie, `/holes/${established.hole.id}/rating`, { version: 1, rating: 4 })).statusCode).toBe(200);
    }
    await clear(players[0].cookie, single.hole.id);
    await api(players[0].cookie, `/holes/${single.hole.id}/rating`, { version: 1, rating: 5 });
    const sorted = (await app.inject('/api/discover?kind=community&sort=top-rated')).json();
    expect(sorted.map((h: any) => h.id).slice(0, 2)).toEqual([established.hole.id, single.hole.id]);
    (await app.context.db.prepare("UPDATE users SET role='reviewer' WHERE id=?").run(players[0].id));
    const ratings = (await app.inject('/api/discovery-ratings')).json();
    expect(ratings[established.hole.id]).toMatchObject({ ratingAverage: 4, ratingCount: 3, verifiedClears: 3 });
    expect(ratings[single.hole.id]).toMatchObject({ ratingAverage: null, ratingCount: 0, verifiedClears: 0 });
});
it('upgrades remixes to current physics and keeps legacy source bytes and share references intact', async () => {
    const player = await guest(), before = (await app.context.db.prepare('SELECT json,hash FROM holes WHERE id=? AND version=1').get('hello-cup'));
    const old = (await app.inject('/api/holes/hello-cup/share?v=1')).json();
    const draft = await api(player.cookie, '/holes/hello-cup/remix', { version: 1 });
    expect(draft.statusCode, draft.body).toBe(200);
    expect(draft.json().hole).toMatchObject({ physicsVersion: PHYSICS_VERSION, catalogVersion: CATALOG_VERSION, source: { holeId: 'hello-cup', version: 1 } });
    expect((await app.context.db.prepare('SELECT json,hash FROM holes WHERE id=? AND version=1').get('hello-cup'))).toEqual(before);
    expect((await app.inject('/api/holes/hello-cup/share?v=1')).json()).toEqual(old);
});
