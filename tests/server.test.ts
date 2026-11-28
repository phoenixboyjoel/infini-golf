import { beforeEach, afterEach, describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { HoleSnapshot, Replay } from '@infini-golf/shared';
import { HOLES, getHole, object } from '../packages/content/src/legacy.ts';
import { SOLUTIONS, solutionForHole } from './server-fixtures.ts';
import { createApp } from '../apps/server/src/app.ts';
import { makeManifest } from '../apps/server/src/social.ts';
let app: FastifyInstance;
let clock = Date.parse('2026-09-22T12:00:00Z');
beforeEach(async () => { clock = Date.parse('2026-09-22T12:00:00Z'); app = await createApp({ dbPath: ':memory:', clock: () => clock }); });
afterEach(async () => { await app.close(); });
async function guest() { const r = await app.inject('/api/session'); return { cookie: r.cookies[0].name + '=' + r.cookies[0].value, profile: r.json() }; }
async function api(cookie: string, path: string, body?: unknown) { return app.inject({ method: body === undefined ? 'GET' : 'POST', url: '/api' + path, headers: { cookie, origin: 'http://127.0.0.1:3100' }, ...(body === undefined ? {} : { payload: body as any }) }); }
async function clear(cookie: string, holeId: string, extras: Record<string, unknown> = {}, replay?: Replay, version = 1) { const t = await api(cookie, '/attempts/start', { holeId, version, ...extras }); expect(t.statusCode, t.body).toBe(200); clock += 1000; const r = await api(cookie, '/attempts/finish', { ticketId: t.json().ticketId, replay: replay || solutionForHole((await app.context.readHole(holeId, version))), idempotencyKey: crypto.randomUUID() }); expect(r.statusCode, r.body).toBe(200); return r.json(); }
async function draft(cookie: string, extraObjects: HoleSnapshot['objects'] = []) { const hole = structuredClone(getHole('hello-cup')!); hole.objects.push(...extraObjects); hole.title = 'A real player hole'; const saved = await api(cookie, '/drafts', { hole }); expect(saved.statusCode, saved.body).toBe(200); return saved.json(); }
describe('persistent authoritative creator loop', () => {
    it('grants tutorial and earned bumper once, verifies publication, and records an independent player', async () => {
        const a = await guest();
        expect(a.profile.entitlements).toHaveLength(0);
        await clear(a.cookie, 'hello-cup');
        const earned = await clear(a.cookie, 'bank-on-it');
        expect(earned.profile.entitlements.some((e: any) => e.partId === 'bumper')).toBe(true);
        const repeated = await clear(a.cookie, 'bank-on-it');
        expect(repeated.reward).toEqual({ xp: 0, coins: 0, partIds: [] });
        const d = await draft(a.cookie, [object('earned-bumper', 'bumper', 6, 6.5)]);
        expect((await api(a.cookie, `/drafts/${d.id}/publish`, { revision: d.revision })).statusCode).toBe(422);
        const result = await clear(a.cookie, d.id, { draftId: d.id }, SOLUTIONS['hello-cup'], d.revision);
        expect(result.completed).toBe(true);
        const publish = await api(a.cookie, `/drafts/${d.id}/publish`, { revision: d.revision });
        expect(publish.statusCode, publish.body).toBe(200);
        expect(publish.json().url).toBe(`http://127.0.0.1:3100/${publish.json().shareCode}`);
        expect((await app.inject(`/api/links/resolve/${publish.json().shareCode}`)).json()).toEqual({ kind: 'hole', id: d.id, version: 1 });
        const b = await guest();
        const publicHole = await api(b.cookie, `/holes/${d.id}?v=1`);
        expect(publicHole.json().objects.find((o: any) => o.id === 'earned-bumper')).toBeTruthy();
        const other = await clear(b.cookie, d.id, {}, SOLUTIONS['hello-cup']);
        expect(other.completed).toBe(true);
        expect(other.profile.id).not.toBe(result.profile.id);
        expect(other.reward.xp).toBe(0);
        const scores = await api(b.cookie, `/holes/${d.id}/scores`);
        expect(scores.json()).toHaveLength(1);
        await expect(app.context.db.prepare('UPDATE holes SET json=? WHERE id=?').run('{}', d.id)).rejects.toThrow(/immutable/);
    });
    it('invalidates exact clear proofs on save, rejects concurrent revisions, and keeps old snapshots', async () => {
        const a = await guest();
        await api(a.cookie, '/onboarding', { skip: true });
        const d = await draft(a.cookie);
        await clear(a.cookie, d.id, { draftId: d.id }, SOLUTIONS['hello-cup']);
        await api(a.cookie, `/drafts/${d.id}/publish`, { revision: 1 });
        const oldTicket = await api(a.cookie, '/attempts/start', { holeId: d.id, version: 1, draftId: d.id });
        const newer = await api(a.cookie, '/drafts', { id: d.id, revision: 1, hole: { ...d.hole, title: 'Edited title' } });
        expect(newer.statusCode).toBe(200);
        expect(newer.json().proofHash).toBeUndefined();
        expect((await api(a.cookie, '/drafts', { id: d.id, revision: 1, hole: d.hole })).statusCode).toBe(409);
        const oldClear = await api(a.cookie, '/attempts/finish', { ticketId: oldTicket.json().ticketId, replay: SOLUTIONS['hello-cup'], idempotencyKey: crypto.randomUUID() });
        expect(oldClear.statusCode).toBe(200);
        expect((await api(a.cookie, `/drafts/${d.id}/publish`, { revision: 2 })).statusCode).toBe(422);
        expect((await api(a.cookie, `/holes/${d.id}?v=1`)).json().title).toBe('A real player hole');
    });
    it('enforces draft ownership, construction access, and edition provenance before verification', async () => {
        const a = await guest(), b = await guest();
        await api(a.cookie, '/onboarding', { skip: true });
        const d = await draft(a.cookie, [object('locked', 'portal', 4, 5, 0, { linkId: 'locked-other' }), object('locked-other', 'portal', 6, 4, 0, { linkId: 'locked' })]);
        expect((await api(b.cookie, `/drafts/${d.id}`)).statusCode).toBe(404);
        expect((await api(b.cookie, '/drafts', { id: d.id, revision: 1, hole: d.hole })).statusCode).toBe(403);
        const locked = await api(a.cookie, '/attempts/start', { holeId: d.id, version: 1, draftId: d.id });
        expect(locked.statusCode).toBe(422);
        expect(locked.body).toContain('unlock portal');
        const editionDraft = await draft(a.cookie, [{ ...object('foreign', 'rail', 6, 6), editionId: 'somebody-elses-edition' }]);
        const foreign = await api(a.cookie, '/attempts/start', { holeId: editionDraft.id, version: 1, draftId: editionDraft.id });
        expect(foreign.statusCode).toBe(422);
        expect(foreign.body).toContain('edition');
    });
    it('uses worker simulation and rejects score claims, forged commands, perks, and replay retries with changed payloads', async () => {
        const a = await guest();
        const t = await api(a.cookie, '/attempts/start', { holeId: 'hello-cup', version: 1 });
        const body = { ticketId: t.json().ticketId, replay: SOLUTIONS['hello-cup'], idempotencyKey: 'replay-key-12345' };
        expect((await api(a.cookie, '/attempts/finish', { ...body, strokes: 0 })).statusCode).toBe(400);
        expect((await api(a.cookie, '/attempts/finish', { ...body, replay: { ...body.replay, commands: [{ type: 'shot', tick: 0, x: 1000, y: 1000 }] } })).statusCode).toBe(422);
        const r = await api(a.cookie, '/attempts/finish', body);
        expect(r.statusCode, r.body).toBe(200);
        expect(r.json().strokes).toBe(1);
        expect((await api(a.cookie, '/attempts/finish', body)).json().id).toBe(r.json().id);
        expect((await api(a.cookie, '/attempts/finish', { ...body, replay: { ...body.replay, endTick: body.replay.endTick + 1 } })).statusCode).toBe(409);
        const offline = { holeId: 'hello-cup', version: 1, replay: SOLUTIONS['hello-cup'], idempotencyKey: 'offline-key-12345' };
        const o = await api(a.cookie, '/attempts/offline', offline);
        expect(o.statusCode, o.body).toBe(200);
        expect(o.json().timingClass).toBe('offline');
        expect(o.json().reward.xp).toBe(0);
        expect((await api(a.cookie, '/attempts/offline', offline)).json().id).toBe(o.json().id);
    });
    it('upgrades the same identity and recovers the account while rejecting CSRF and client role mutation', async () => {
        const a = await guest();
        await api(a.cookie, '/onboarding', { skip: true });
        const upgrade = await api(a.cookie, '/account/upgrade', { email: 'test@example.invalid', password: 'long-test-password', name: 'Maple' });
        expect(upgrade.statusCode, upgrade.body).toBe(200);
        expect(upgrade.json().id).toBe(a.profile.id);
        expect(upgrade.json().entitlements).toHaveLength(6);
        const b = await guest();
        const signin = await api(b.cookie, '/account/signin', { email: 'test@example.invalid', password: 'long-test-password' });
        expect(signin.statusCode, signin.body).toBe(200);
        expect(signin.json().id).toBe(a.profile.id);
        const cookie = signin.cookies[0].name + '=' + signin.cookies[0].value;
        expect((await api(cookie, '/profile', { role: 'staff' })).statusCode).toBe(400);
        const csrf = await app.inject({ method: 'POST', url: '/api/profile', headers: { cookie, origin: 'https://evil.invalid' }, payload: { name: 'Hijacked' } });
        expect(csrf.statusCode).toBe(403);
    });
    it('retains guests, immutable courses, and inventory after closing and reopening SQLite', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'infini-golf-test-'));
        const file = join(dir, 'state.sqlite');
        await app.close();
        app = await createApp({ dbPath: file });
        const a = await guest();
        await api(a.cookie, '/onboarding', { skip: true });
        const d = await draft(a.cookie);
        await app.close();
        app = await createApp({ dbPath: file });
        expect((await api(a.cookie, '/session')).json().id).toBe(a.profile.id);
        expect((await api(a.cookie, '/session')).json().entitlements).toHaveLength(6);
        expect((await api(a.cookie, `/drafts/${d.id}`)).json().id).toBe(d.id);
        await app.close();
        app = await createApp({ dbPath: ':memory:' });
        rmSync(dir, { recursive: true, force: true });
    });
});
describe('frozen scorecards, server UTC daily, and expedition persistence', () => {
    it('resumes a three-hole two-player challenge and commits one attempt per stage', async () => {
        const a = await guest(), b = await guest();
        const refs = ['hello-cup', 'bank-on-it', 'sand-wishes'].map(holeId => ({ holeId, version: 1 }));
        const created = await api(a.cookie, '/challenges', { holes: refs, title: 'Real friends' });
        expect(created.statusCode, created.body).toBe(200);
        const token = created.json().token;
        expect((await api(b.cookie, '/attempts/start', { ...refs[0], challengeToken: token })).statusCode).toBe(403);
        await api(b.cookie, `/challenges/${token}/accept`, {});
        const first = await clear(a.cookie, 'hello-cup', { challengeToken: token });
        expect(first.completed).toBe(true);
        expect((await api(a.cookie, `/challenges/${token}`)).json().participants.find((p: any) => p.id === a.profile.id).nextHole).toBe(1);
        expect((await api(a.cookie, '/attempts/start', { ...refs[0], challengeToken: token })).statusCode).toBe(409);
        for (const h of refs.slice(1))
            await clear(a.cookie, h.holeId, { challengeToken: token });
        for (const h of refs)
            await clear(b.cookie, h.holeId, { challengeToken: token });
        const card = (await api(b.cookie, `/challenges/${token}`)).json();
        expect(card.participants.every((p: any) => p.finished && p.completed)).toBe(true);
        expect(card.winnerId).toBeNull();
        expect(card.tiedWinnerIds).toHaveLength(2);
        const rematch = await api(b.cookie, `/challenges/${token}/rematch`, {});
        expect(rematch.json().holes).toEqual(refs);
        expect(rematch.json().token).not.toBe(token);
    });
    it('preserves legacy daily snapshots as ordinary rewards with server UTC archive bounds', async () => {
        const a = await guest();
        const d = (await api(a.cookie, '/daily/legacy')).json();
        expect(d.archive).toHaveLength(7);
        expect(d.date).toBe('2026-09-22');
        const done = await clear(a.cookie, d.hole.id, { dailyId: d.id }, undefined, d.hole.version);
        expect(done.reward.coins).toBe(25);
        expect((await clear(a.cookie, d.hole.id, { dailyId: d.id }, undefined, d.hole.version)).reward.coins).toBe(0);
        expect((await api(a.cookie, '/daily/legacy?date=2026-09-23')).statusCode).toBe(400);
        clock = Date.parse('2026-09-23T00:00:00Z');
        expect((await api(a.cookie, '/daily/legacy')).json().date).toBe('2026-09-23');
        expect((await api(a.cookie, '/attempts/start', { holeId: d.hole.id, version: d.hole.version, dailyId: d.id })).statusCode).toBe(409);
        expect((await api(a.cookie, '/daily/legacy?date=2026-09-22')).json().hole.hash).toBe(d.hole.hash);
    });
    it('creates 100 valid deterministic branching manifests and persists choices without touching classic scores', async () => {
        const official = HOLES.filter(h => !h.campaignId);
        for (let seed = 1; seed <= 100; seed++) {
            const manifest = makeManifest(official, seed);
            expect(manifest).toEqual(makeManifest(official, seed));
            expect(manifest).toHaveLength(5);
            expect(new Set(manifest.flat().map(r => r.holeId)).size).toBe(10);
            for (const stage of manifest)
                expect(stage).toHaveLength(2);
        }
        const a = await guest();
        const r = (await api(a.cookie, '/expeditions', { seed: 3 })).json();
        const choice = await api(a.cookie, `/expeditions/${r.id}/choose`, { choice: 0 });
        expect(choice.json().status).toBe('playing');
        const selected = choice.json().selected, replay = { ...solutionForHole((await app.context.readHole(selected.holeId, selected.version))), seed: 3 };
        const done = await clear(a.cookie, selected.holeId, { expeditionId: r.id }, replay, selected.version);
        expect(done.completed).toBe(true);
        expect(done.reward.xp).toBe(0);
        const checkpoint = (await api(a.cookie, `/expeditions/${r.id}`)).json();
        expect(checkpoint.stage).toBe(1);
        expect(checkpoint.status).toBe('perk');
        expect(checkpoint.budget).toBe(20 - done.strokes);
        const perk = await api(a.cookie, `/expeditions/${r.id}/perk`, { perk: checkpoint.offers[0] });
        expect(perk.json().status).toBe('choosing');
        expect((await api(a.cookie, '/session')).json().firstClears).toHaveLength(0);
        const b = await guest();
        expect((await api(b.cookie, `/expeditions/${r.id}`)).statusCode).toBe(404);
    });
    it('serves crawler metadata and a real course SVG without executing JavaScript', async () => {
        const page = await app.inject('/h/hello-cup?v=1');
        expect(page.statusCode).toBe(200);
        expect(page.body).toContain('og:title');
        expect(page.body).toContain('Hello, Cup');
        const image = await app.inject('/api/thumbnails/hello-cup.svg?v=1');
        expect(image.statusCode, image.body).toBe(200);
        expect(image.headers['content-type']).toContain('image/svg+xml');
        expect(image.body).toContain('<rect');
        expect(image.body).toContain('<circle');
    });
});
