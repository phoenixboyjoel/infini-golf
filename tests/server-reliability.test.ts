import { beforeAll, beforeEach, afterEach, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { FastifyInstance } from 'fastify';
import { getHole } from '../packages/content/src/legacy.ts';
import { initSim, createSimulation } from '@infini-golf/sim';
import type { HoleSnapshot, PerkId, Replay, Simulation } from '@infini-golf/shared';
import { SOLUTIONS, solutionForHole } from './server-fixtures.ts';
import { createApp } from '../apps/server/src/app.ts';
import { loadExpedition, saveExpedition } from '../apps/server/src/core.ts';
let app: FastifyInstance, clock = 0;
beforeAll(initSim);
beforeEach(async () => { clock = Date.parse('2026-09-22T12:00:00Z'); app = await createApp({ dbPath: ':memory:', clock: () => clock }); });
afterEach(async () => app.close());
async function guest() { const r = await app.inject('/api/session'); return { cookie: r.cookies[0].name + '=' + r.cookies[0].value, id: r.json().id }; }
async function api(cookie: string, path: string, body?: unknown) { return app.inject({ method: body === undefined ? 'GET' : 'POST', url: '/api' + path, headers: { cookie }, ...(body === undefined ? {} : { payload: body as any }) }); }
async function ticket(cookie: string, holeId: string, extras: Record<string, unknown> = {}, version = 1) { const r = await api(cookie, '/attempts/start', { holeId, version, ...extras }); expect(r.statusCode, r.body).toBe(200); return r.json().ticketId as string; }
async function finish(cookie: string, ticketId: string, replay: Replay) { return api(cookie, '/attempts/finish', { ticketId, replay, idempotencyKey: crypto.randomUUID() }); }
function roll(sim: Simulation) { let limit = 4000; while (sim.state().status === 'rolling' && limit-- > 0)
    sim.step(); return sim.state(); }
function appendSolution(sim: Simulation, replay: Replay) { const offset = sim.state().tick; for (const command of replay.commands) {
    sim.step(offset + command.tick - sim.state().tick);
    if (command.type === 'shot')
        expect(sim.shoot(command.x, command.y)).toBe(true);
    else if (command.type === 'reset')
        sim.reset();
} sim.step(offset + replay.endTick - sim.state().tick); }
async function fixtureRun(cookie: string, userId: string, hole: HoleSnapshot, perks: PerkId[]) {
    const created = (await api(cookie, '/expeditions', { seed: 1 })).json();
    const run = (await loadExpedition(app.context, userId, created.id));
    // Persist a server-owned checkpoint to isolate specific perk/resource transitions.
    // Manifest generation itself is tested separately across 100 real seeds.
    run.manifest = Array.from({ length: 5 }, () => [{ holeId: hole.id, version: hole.version }, { holeId: 'hello-cup', version: 1 }]);
    run.perks = perks;
    (await saveExpedition(app.context, userId, run));
    expect((await api(cookie, `/expeditions/${run.id}/choose`, { choice: 0 })).statusCode).toBe(200);
    return run.id;
}
it('restores published holes, earned rewards, draft proofs, and another player’s verified score after SQLite restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'infini-golf-restart-'));
    const dbPath = join(dir, 'state.sqlite');
    await app.close();
    app = await createApp({ dbPath, clock: () => clock });
    const a = await guest(), b = await guest();
    for (const name of ['hello-cup', 'bank-on-it'])
        expect((await finish(a.cookie, await ticket(a.cookie, name), SOLUTIONS[name])).statusCode).toBe(200);
    const d = (await api(a.cookie, '/drafts', { hole: structuredClone(getHole('hello-cup')!) })).json();
    expect((await finish(a.cookie, await ticket(a.cookie, d.id, { draftId: d.id }), SOLUTIONS['hello-cup'])).statusCode).toBe(200);
    const published = await api(a.cookie, `/drafts/${d.id}/publish`, { revision: 1 });
    expect(published.statusCode, published.body).toBe(200);
    const other = await finish(b.cookie, await ticket(b.cookie, d.id), SOLUTIONS['hello-cup']);
    expect(other.json().completed).toBe(true);
    const before = (await api(a.cookie, '/session')).json();
    const proof = (await api(a.cookie, `/drafts/${d.id}`)).json().proofHash;
    await app.close();
    app = await createApp({ dbPath, clock: () => clock });
    const after = (await api(a.cookie, '/session')).json();
    expect(after).toEqual(before);
    expect(after.entitlements.some((p: any) => p.partId === 'bumper')).toBe(true);
    expect((await api(a.cookie, `/drafts/${d.id}`)).json().proofHash).toBe(proof);
    expect((await api(b.cookie, `/holes/${d.id}?v=1`)).json().hash).toBe(published.json().hole.hash);
    expect((await api(b.cookie, `/holes/${d.id}/scores`)).json()).toHaveLength(1);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts WHERE id=?').get(other.json().id)) as any).n).toBe(1);
    await app.close();
    app = await createApp({ dbPath: ':memory:', clock: () => clock });
    rmSync(dir, { recursive: true, force: true });
});
it('accepts exactly one of two concurrent edits based on the same draft revision', async () => {
    const a = await guest();
    const d = (await api(a.cookie, '/drafts', { hole: getHole('hello-cup') })).json();
    const responses = await Promise.all(['Left tab', 'Right tab'].map(title => api(a.cookie, '/drafts', { id: d.id, revision: 1, hole: { ...d.hole, title } })));
    expect(responses.map(r => r.statusCode).sort()).toEqual([200, 409]);
    const saved = (await api(a.cookie, `/drafts/${d.id}`)).json();
    expect(saved.revision).toBe(2);
    expect(saved.hole.title).toBe(responses.find(r => r.statusCode === 200)!.json().hole.title);
});
it('awards a first offline clear once when the reconnect outbox is delivered twice concurrently', async () => {
    const a = await guest();
    const payload = { holeId: 'bank-on-it', version: 1, replay: SOLUTIONS['bank-on-it'], idempotencyKey: 'offline-first-delivery' };
    const results = await Promise.all([api(a.cookie, '/attempts/offline', payload), api(a.cookie, '/attempts/offline', payload)]);
    expect(results.map(r => r.statusCode)).toEqual([200, 200]);
    expect(results[0].json().id).toBe(results[1].json().id);
    expect(results[0].json().timingClass).toBe('offline');
    const p = (await api(a.cookie, '/session')).json();
    expect(p.xp).toBe(150);
    expect(p.coins).toBe(25);
    expect(p.entitlements.filter((e: any) => e.partId === 'bumper')).toHaveLength(1);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts').get()) as any).n).toBe(1);
});
it('expires connected tickets while allowing a valid replay to recover as separately timed offline play', async () => {
    const a = await guest();
    const tid = await ticket(a.cookie, 'hello-cup');
    clock += 31 * 60000;
    expect((await finish(a.cookie, tid, SOLUTIONS['hello-cup'])).statusCode).toBe(410);
    const recovered = await api(a.cookie, '/attempts/offline', { holeId: 'hello-cup', version: 1, replay: SOLUTIONS['hello-cup'], idempotencyKey: 'expired-ticket-recovery' });
    expect(recovered.statusCode).toBe(200);
    expect(recovered.json().timingClass).toBe('offline');
    expect(recovered.json().completed).toBe(true);
});
it('does not grant yesterday’s daily bonus after UTC midnight and rejects client-supplied timing claims', async () => {
    const a = await guest();
    clock = Date.parse('2026-09-22T23:59:58Z');
    const day = (await api(a.cookie, '/daily/legacy')).json();
    const tid = await ticket(a.cookie, day.hole.id, { dailyId: day.id }, day.hole.version), replay = solutionForHole(day.hole);
    expect((await api(a.cookie, '/attempts/finish', { ticketId: tid, replay, idempotencyKey: 'fake-client-timing', finishedAt: '2026-09-22T23:59:59Z' })).statusCode).toBe(400);
    clock = Date.parse('2026-09-23T00:00:02Z');
    const result = await finish(a.cookie, tid, replay);
    expect(result.statusCode, result.body).toBe(200);
    expect(result.json().reward.coins).toBe(25);
    expect(result.json().reward.xp).toBe(150);
    expect(((await app.context.db.prepare("SELECT COUNT(*) n FROM reward_ledger WHERE claim_key LIKE 'daily:%'").get()) as any).n).toBe(0);
});
it('hides removed official snapshots from discovery and catalog and refuses new direct-link reward attempts', async () => {
    const a = await guest();
    (await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=?').run('hello-cup'));
    expect((await api(a.cookie, '/discover')).json().some((h: any) => h.id === 'hello-cup')).toBe(false);
    expect((await api(a.cookie, '/catalog')).json().holes.some((h: any) => h.id === 'hello-cup')).toBe(false);
    expect((await api(a.cookie, '/holes/hello-cup?v=1')).statusCode).toBe(410);
    expect((await api(a.cookie, '/attempts/start', { holeId: 'hello-cup', version: 1 })).statusCode).toBe(410);
});
it('persists a used mulligan resource, rejects re-use next stage, and rejects its replay in ordinary play', async () => {
    const a = await guest(), hole = getHole('hello-cup')!;
    const runId = await fixtureRun(a.cookie, a.id, hole, ['mulligan']);
    const sim = createSimulation(hole, { perks: ['mulligan'], seed: 1 });
    sim.shoot(100, 0);
    sim.step(12);
    expect(sim.mulligan?.()).toBe(true);
    appendSolution(sim, SOLUTIONS['hello-cup']);
    expect(sim.state().status).toBe('holed');
    const replay = sim.replay();
    sim.dispose();
    const first = await finish(a.cookie, await ticket(a.cookie, hole.id, { expeditionId: runId }), replay);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().strokes).toBe(1);
    const checkpoint = (await loadExpedition(app.context, a.id, runId));
    expect(checkpoint.consumed).toEqual(['mulligan']);
    expect(checkpoint.offers).toContain('reserve');
    const before = checkpoint.budget;
    expect((await api(a.cookie, `/expeditions/${runId}/perk`, { perk: 'reserve' })).json().budget).toBe(before + 3);
    await api(a.cookie, `/expeditions/${runId}/choose`, { choice: 0 });
    expect((await finish(a.cookie, await ticket(a.cookie, hole.id, { expeditionId: runId }), replay)).statusCode).toBe(422);
    expect((await api(a.cookie, '/attempts/offline', { holeId: hole.id, version: 1, replay, idempotencyKey: 'illegal-classic-mulligan' })).statusCode).toBe(422);
});
it('consumes the shield once across expedition stages and derives the next water penalty on the server', async () => {
    const a = await guest(), hole = getHole('waterline')!;
    const runId = await fixtureRun(a.cookie, a.id, hole, ['shield']);
    const sim = createSimulation(hole, { perks: ['shield'], seed: 1 });
    sim.shoot(0, -400);
    roll(sim);
    expect(sim.state().consumedPerks).toContain('shield');
    expect(sim.state().penalties).toBe(0);
    appendSolution(sim, SOLUTIONS.waterline);
    expect(sim.state().status).toBe('holed');
    const replay = sim.replay();
    sim.dispose();
    const first = await finish(a.cookie, await ticket(a.cookie, hole.id, { expeditionId: runId }), replay);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().penalties).toBe(0);
    const checkpoint = (await loadExpedition(app.context, a.id, runId));
    expect(checkpoint.consumed).toContain('shield');
    await api(a.cookie, `/expeditions/${runId}/perk`, { perk: 'reserve' });
    await api(a.cookie, `/expeditions/${runId}/choose`, { choice: 0 });
    const second = await finish(a.cookie, await ticket(a.cookie, hole.id, { expeditionId: runId }), replay);
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json().penalties).toBe(1);
    expect(second.json().strokes).toBe(first.json().strokes + 1);
});
it('accepts actual authorized power, ice, and sand replays and isolates preview perks from ordinary scores', async () => {
    const a = await guest();
    for (const [perk, holeId] of [['power', 'hello-cup'], ['ice-brake', 'cold-feet'], ['sand-saver', 'sand-wishes'], ['bank', 'hello-cup'], ['phase', 'hello-cup']] as [
        PerkId,
        string
    ][]) {
        const hole = getHole(holeId)!;
        let replay: Replay | undefined;
        for (let power = 240; power <= 650 && !replay; power += 5) {
            const sim = createSimulation(hole, { perks: [perk], seed: 1 });
            sim.shoot(0, -power);
            roll(sim);
            if (sim.state().status === 'holed')
                replay = sim.replay();
            sim.dispose();
        }
        expect(replay, `A real ${perk} solution`).toBeTruthy();
        const runId = await fixtureRun(a.cookie, a.id, hole, [perk]);
        const result = await finish(a.cookie, await ticket(a.cookie, hole.id, { expeditionId: runId }), replay!);
        expect(result.statusCode, result.body).toBe(200);
        expect(result.json().completed).toBe(true);
        expect(result.json().reward.xp).toBe(0);
    }
    const profile = (await api(a.cookie, '/session')).json();
    expect(profile.firstClears).toHaveLength(0);
    expect(profile.xp).toBe(0);
    expect(profile.coins).toBe(0);
});
it('does not resurrect an expedition abandoned while its replay is being verified', async () => {
    const a = await guest(), hole = getHole('hello-cup')!;
    const runId = await fixtureRun(a.cookie, a.id, hole, []);
    const tid = await ticket(a.cookie, hole.id, { expeditionId: runId });
    const original = app.context.verifier.verify.bind(app.context.verifier);
    app.context.verifier.verify = async (...args) => { const result = await original(...args); expect((await api(a.cookie, `/expeditions/${runId}/abandon`, {})).json().status).toBe('abandoned'); return result; };
    const finished = await finish(a.cookie, tid, SOLUTIONS['hello-cup']);
    expect(finished.statusCode).toBe(409);
    const persisted = (await loadExpedition(app.context, a.id, runId));
    expect(persisted.status).toBe('abandoned');
    expect(persisted.history).toHaveLength(0);
});
it('persists clock preview consumption once per expedition and protects ownership', async () => {
    const a = await guest(), b = await guest(), hole = getHole('spin-class')!;
    const runId = await fixtureRun(a.cookie, a.id, hole, ['phase']);
    expect((await api(b.cookie, `/expeditions/${runId}/phase-preview`, {})).statusCode).toBe(404);
    const results = await Promise.all([api(a.cookie, `/expeditions/${runId}/phase-preview`, {}), api(a.cookie, `/expeditions/${runId}/phase-preview`, {})]);
    expect(results.map(r => r.statusCode).sort()).toEqual([200, 409]);
    expect((await api(a.cookie, `/expeditions/${runId}`)).json().consumed).toContain('phase');
    expect((await api(a.cookie, `/expeditions/${runId}/phase-preview`, {})).statusCode).toBe(409);
});
