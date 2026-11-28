import { afterEach, beforeEach, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { getHole } from '../packages/content/src/legacy.ts';
import type { Replay } from '@infini-golf/shared';
import { SOLUTIONS, solutionForHole } from './server-fixtures.ts';
import { createApp } from '../apps/server/src/app.ts';
import { loadExpedition, saveExpedition } from '../apps/server/src/core.ts';
let app: FastifyInstance, clock: number;
beforeEach(async () => { clock = Date.parse('2026-09-22T12:00:00Z'); app = await createApp({ dbPath: ':memory:', clock: () => clock, enableDevFixtures: true }); });
afterEach(async () => app.close());
const cookies = (response: any) => response.cookies.filter((c: any) => c.value).map((c: any) => c.name + '=' + c.value).join('; ');
async function guest() { const r = await app.inject('/api/session'); return { cookie: cookies(r), id: r.json().id }; }
const api = (cookie: string, path: string, payload?: unknown) => app.inject({ method: payload === undefined ? 'GET' : 'POST', url: '/api' + path, headers: { cookie }, ...(payload === undefined ? {} : { payload: payload as any }) });
async function staff() { const p = await guest(), r = await api(p.cookie, '/dev/fixtures/staff', {}); expect(r.statusCode, r.body).toBe(200); return { cookie: cookies(r), id: r.json().id }; }
async function start(cookie: string, holeId = 'hello-cup', extra: Record<string, unknown> = {}) { const r = await api(cookie, '/attempts/start', { holeId, version: 1, ...extra }); expect(r.statusCode, r.body).toBe(200); return r.json().ticketId as string; }
const finish = (cookie: string, ticketId: string, replay: Replay = SOLUTIONS['hello-cup']) => api(cookie, '/attempts/finish', { ticketId, replay, idempotencyKey: crypto.randomUUID() });
async function challenge(cookie: string) { const r = await api(cookie, '/challenges', { title: 'Resume after a break', holes: [{ holeId: 'hello-cup', version: 1 }, { holeId: 'bank-on-it', version: 1 }] }); expect(r.statusCode, r.body).toBe(200); return r.json().token as string; }
async function report(cookie: string, target: Record<string, unknown>, reason = 'offensive') { const r = await api(cookie, '/reports', { ...target, reason, note: 'Local workflow regression evidence.' }); expect(r.statusCode, r.body).toBe(200); return r.json().id as string; }
async function resolve(cookie: string, id: string, action: string) { const r = await api(cookie, `/reports/${id}/resolve`, { action, note: 'Independent staff decision for this specific report.' }); expect(r.statusCode, r.body).toBe(200); return r.json(); }
async function appeal(cookie: string, id: string) { const r = await api(cookie, `/reports/${id}/appeal`, { note: 'Please reconsider this specific reported issue.' }); expect(r.statusCode, r.body).toBe(200); return r.json().id as string; }
async function decide(cookie: string, id: string, decision = 'reinstate') { const r = await api(cookie, `/appeals/${id}/resolve`, { decision, note: 'Evidence for this report was independently reconsidered.' }); expect(r.statusCode, r.body).toBe(200); return r.json(); }
it('resumes an expired challenge ticket once, retaining original elapsed time and frozen hole', async () => {
    const a = await guest(), outsider = await guest(), token = await challenge(a.cookie), tid = await start(a.cookie, 'hello-cup', { challengeToken: token });
    const original = (await app.context.db.prepare('SELECT * FROM tickets WHERE id=?').get(tid)) as any;
    clock += 31 * 60000;
    expect((await finish(a.cookie, tid)).statusCode).toBe(410);
    expect((await api(outsider.cookie, '/attempts/start', { holeId: 'hello-cup', version: 1, challengeToken: token })).statusCode).toBe(403);
    const resumed = await Promise.all([start(a.cookie, 'hello-cup', { challengeToken: token }), start(a.cookie, 'hello-cup', { challengeToken: token })]);
    expect(resumed).toEqual([tid, tid]);
    const renewed = (await app.context.db.prepare('SELECT * FROM tickets WHERE id=?').get(tid)) as any;
    expect(renewed.started_at).toBe(original.started_at);
    expect(renewed.snapshot).toBe(original.snapshot);
    expect(renewed.expires_at).toBe(clock + 30 * 60000);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM tickets WHERE challenge_token=?').get(token)) as any).n).toBe(1);
    const result = await finish(a.cookie, tid);
    expect(result.statusCode, result.body).toBe(200);
    expect(result.json().elapsedMs).toBe(31 * 60000);
    expect((await finish(a.cookie, tid)).json().id).toBe(result.json().id);
    const scorecard = (await api(a.cookie, `/challenges/${token}`)).json();
    expect(scorecard.participants[0].nextHole).toBe(1);
    expect(scorecard.participants[0].scores).toHaveLength(1);
    expect(await start(a.cookie, 'bank-on-it', { challengeToken: token })).not.toBe(tid);
});
it('does not renew a blocked challenge or commit a round after the invitation expires during verification', async () => {
    const host = await guest(), player = await guest(), token = await challenge(host.cookie);
    expect((await api(player.cookie, `/challenges/${token}/accept`, {})).statusCode).toBe(200);
    const blockedTicket = await start(player.cookie, 'hello-cup', { challengeToken: token });
    clock += 31 * 60000;
    await api(host.cookie, '/blocks', { userId: player.id });
    expect((await api(player.cookie, '/attempts/start', { holeId: 'hello-cup', version: 1, challengeToken: token })).statusCode).toBe(403);
    expect(((await app.context.db.prepare('SELECT expires_at FROM tickets WHERE id=?').get(blockedTicket)) as any).expires_at).toBeLessThan(clock);
    const row = (await app.context.db.prepare('SELECT expires_at FROM challenges WHERE token=?').get(token)) as any;
    clock = row.expires_at - 1000;
    const tid = await start(host.cookie, 'hello-cup', { challengeToken: token });
    const verify = app.context.verifier.verify.bind(app.context.verifier);
    app.context.verifier.verify = async (...args) => { const result = await verify(...args); clock += 2000; return result; };
    expect((await finish(host.cookie, tid)).statusCode).toBe(410);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts').get()) as any).n).toBe(0);
    expect((await api(host.cookie, '/attempts/start', { holeId: 'hello-cup', version: 1, challengeToken: token })).statusCode).toBe(410);
});
it('renews an expedition without resetting its budget or consumed perks, and refuses abandoned runs', async () => {
    const a = await guest(), created = (await api(a.cookie, '/expeditions', { seed: 1 })).json(), run = (await loadExpedition(app.context, a.id, created.id));
    // A persisted server-owned checkpoint isolates recovery of already-consumed resources.
    run.manifest = Array.from({ length: 5 }, () => [{ holeId: 'hello-cup', version: 1 }, { holeId: 'bank-on-it', version: 1 }]);
    run.budget = 17;
    run.perks = ['phase', 'mulligan'];
    run.consumed = ['phase', 'mulligan'];
    (await saveExpedition(app.context, a.id, run));
    await api(a.cookie, `/expeditions/${run.id}/choose`, { choice: 0 });
    const checkpoint = (await loadExpedition(app.context, a.id, run.id)), tid = await start(a.cookie, 'hello-cup', { expeditionId: run.id });
    clock += 31 * 60000;
    expect((await finish(a.cookie, tid)).statusCode).toBe(410);
    expect(await start(a.cookie, 'hello-cup', { expeditionId: run.id })).toBe(tid);
    expect((await loadExpedition(app.context, a.id, run.id))).toEqual(checkpoint);
    const illegal = { ...SOLUTIONS['hello-cup'], commands: [{ type: 'mulligan' as const, tick: 0, x: 0, y: 0 }, ...SOLUTIONS['hello-cup'].commands] };
    expect((await finish(a.cookie, tid, illegal)).statusCode).toBe(422);
    expect((await api(a.cookie, `/expeditions/${run.id}/phase-preview`, {})).statusCode).toBe(409);
    const result = await finish(a.cookie, tid);
    expect(result.statusCode, result.body).toBe(200);
    expect(result.json().reward.xp).toBe(0);
    const after = (await loadExpedition(app.context, a.id, run.id));
    expect(after.budget).toBe(16);
    expect(after.stage).toBe(1);
    expect(after.consumed).toEqual(checkpoint.consumed);
    await api(a.cookie, `/expeditions/${run.id}/perk`, { perk: after.offers[0] });
    await api(a.cookie, `/expeditions/${run.id}/choose`, { choice: 0 });
    const abandonedTicket = await start(a.cookie, 'hello-cup', { expeditionId: run.id });
    clock += 31 * 60000;
    await api(a.cookie, `/expeditions/${run.id}/abandon`, {});
    expect((await api(a.cookie, '/attempts/start', { holeId: 'hello-cup', version: 1, expeditionId: run.id })).statusCode).toBe(409);
    expect(((await app.context.db.prepare('SELECT expires_at FROM tickets WHERE id=?').get(abandonedTicket)) as any).expires_at).toBeLessThan(clock);
});
it('keeps independent hole removals through unrelated allow/fix decisions and releases only the appealed holds', async () => {
    const reviewer = await staff(), a = await guest(), b = await guest(), target = { holeId: 'hello-cup', version: 1 };
    const removal = await report(a.cookie, target), suspension = await report(b.cookie, target, 'spam'), allowed = await report(a.cookie, target, 'broken-play'), fix = await report(b.cookie, target, 'misleading-sponsorship');
    await resolve(reviewer.cookie, removal, 'remove');
    await resolve(reviewer.cookie, suspension, 'suspend');
    expect((await resolve(reviewer.cookie, allowed, 'allow')).contentRemoved).toBe(true);
    expect((await resolve(reviewer.cookie, fix, 'request_fix')).contentRemoved).toBe(true);
    const unrelated = await appeal(a.cookie, allowed);
    expect((await decide(reviewer.cookie, unrelated)).contentRemoved).toBe(true);
    expect((await api(a.cookie, '/holes/hello-cup?v=1')).statusCode).toBe(410);
    const first = await appeal(a.cookie, removal);
    expect((await decide(reviewer.cookie, first)).contentRemoved).toBe(true);
    expect((await api(a.cookie, '/holes/hello-cup?v=1')).statusCode).toBe(410);
    const second = await appeal(b.cookie, suspension);
    expect((await decide(reviewer.cookie, second)).contentRemoved).toBe(false);
    expect((await api(a.cookie, '/holes/hello-cup?v=1')).statusCode).toBe(200);
    await decide(reviewer.cookie, first);
    expect((await api(a.cookie, '/holes/hello-cup?v=1')).statusCode).toBe(200);
    expect(((await app.context.db.prepare("SELECT COUNT(*) n FROM reports WHERE status='resolved' AND resolution IN ('remove','suspend')").get()) as any).n).toBe(2);
});
async function importAsset(staffCookie: string, approve: boolean) {
    const credential = await api(staffCookie, '/organizations/cloudberry-org/tokens', {}), fixture = (await api(staffCookie, '/assets/fixture')).json();
    const imported = await app.inject({ method: 'POST', url: '/api/assets/import', headers: { authorization: `Bearer ${credential.json().token}` }, payload: { manifest: { ...fixture.manifestTemplate, organizationId: 'cloudberry-org', sourceCampaign: 'cloudberry' }, glbBase64: fixture.glbBase64 } });
    expect(imported.statusCode, imported.body).toBe(200);
    const assetId = imported.json().id as string;
    if (approve)
        expect((await api(staffCookie, `/assets/${assetId}/review`, { decision: 'approve', note: 'Approved original geometry for the moderation regression.' })).statusCode).toBe(200);
    return assetId;
}
it('independent asset removals apply across report versions and restore only after the last hold is released', async () => {
    const reviewer = await staff(), a = await guest(), b = await guest(), assetId = await importAsset(reviewer.cookie, true);
    const first = await report(a.cookie, { assetId, version: 1 }), second = await report(b.cookie, { assetId, version: 9 }, 'spam');
    await resolve(reviewer.cookie, first, 'remove');
    await resolve(reviewer.cookie, second, 'suspend');
    const one = await appeal(a.cookie, first);
    expect((await decide(reviewer.cookie, one)).contentRemoved).toBe(true);
    expect((await api(a.cookie, `/assets/${assetId}/mesh.glb`)).statusCode).toBe(404);
    expect((await api(a.cookie, '/styles')).json().styles.some((s: any) => s.id === `asset-${assetId}`)).toBe(false);
    const two = await appeal(b.cookie, second);
    expect((await decide(reviewer.cookie, two)).contentRemoved).toBe(false);
    expect((await api(a.cookie, `/assets/${assetId}/mesh.glb`)).statusCode).toBe(200);
    expect((await api(a.cookie, '/styles')).json().styles.some((s: any) => s.id === `asset-${assetId}`)).toBe(true);
});
it('allowing or reinstating an unapproved imported asset cannot bypass geometry quarantine', async () => {
    const reviewer = await staff(), a = await guest(), assetId = await importAsset(reviewer.cookie, false);
    const allowed = await report(a.cookie, { assetId }, 'broken-play');
    await resolve(reviewer.cookie, allowed, 'allow');
    expect(((await app.context.db.prepare('SELECT state FROM asset_imports WHERE id=?').get(assetId)) as any).state).toBe('quarantined');
    const removed = await report(a.cookie, { assetId });
    await resolve(reviewer.cookie, removed, 'remove');
    await decide(reviewer.cookie, await appeal(a.cookie, removed));
    expect(((await app.context.db.prepare('SELECT state FROM asset_imports WHERE id=?').get(assetId)) as any).state).toBe('quarantined');
    expect((await api(a.cookie, `/assets/${assetId}/mesh.glb`)).statusCode).toBe(404);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM part_styles WHERE asset_id=?').get(assetId)) as any).n).toBe(0);
});
it('a staff member cannot reinstate their own content through another reporter’s appeal', async () => {
    const owner = await guest(), reporter = await guest(), reviewer = await staff();
    await api(owner.cookie, '/onboarding', { skip: true });
    const d = (await api(owner.cookie, '/drafts', { hole: getHole('hello-cup') })).json();
    expect((await finish(owner.cookie, await start(owner.cookie, d.id, { draftId: d.id }))).statusCode).toBe(200);
    expect((await api(owner.cookie, `/drafts/${d.id}/publish`, { revision: 1 })).statusCode).toBe(200);
    // Server-side role fixture only; ordinary clients cannot assign this role.
    (await app.context.db.prepare("UPDATE users SET role='staff' WHERE id=?").run(owner.id));
    const rid = await report(reporter.cookie, { holeId: d.id, version: 1 });
    await resolve(reviewer.cookie, rid, 'remove');
    const aid = await appeal(reporter.cookie, rid);
    expect((await api(owner.cookie, `/appeals/${aid}/resolve`, { decision: 'reinstate', note: 'The content owner must not decide this appeal.' })).statusCode).toBe(403);
    expect((await api(reporter.cookie, `/holes/${d.id}?v=1`)).statusCode).toBe(410);
});
it('keeps today playable when a frozen archive entry is removed, without exposing its geometry', async () => {
    const a = await guest(), before = (await api(a.cookie, '/daily/legacy')).json(), past = before.archive.find((h: any) => h.holeId !== before.hole.id);
    expect(past).toBeTruthy();
    (await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run(past.holeId, past.version));
    const response = await api(a.cookie, '/daily/legacy');
    expect(response.statusCode, response.body).toBe(200);
    const after = response.json();
    expect(after.available).toBe(true);
    expect(after.hole.hash).toBe(before.hole.hash);
    expect(after.archive.find((h: any) => h.date === past.date)).toEqual({ ...past, title: 'Unavailable course', available: false });
    const unavailable = await api(a.cookie, `/daily/legacy?date=${past.date}`);
    expect(unavailable.statusCode).toBe(200);
    expect(unavailable.json()).toMatchObject({ id: past.id, holeId: past.holeId, version: past.version, available: false, hole: null, archived: true, title: 'Unavailable course' });
    expect(unavailable.body).not.toContain('surfaces');
    expect(unavailable.body).not.toContain('objects');
    expect((await api(a.cookie, '/attempts/start', { holeId: past.holeId, version: past.version })).statusCode).toBe(410);
    expect(((await app.context.db.prepare('SELECT hole_id,version FROM daily WHERE id=?').get(past.id)) as any)).toMatchObject({ hole_id: past.holeId, version: past.version });
});
it('preserves today’s frozen reference while unavailable and restores the same daily after reinstatement', async () => {
    const a = await guest(), before = (await api(a.cookie, '/daily/legacy')).json();
    (await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run(before.holeId, before.version));
    const removed = await api(a.cookie, '/daily/legacy');
    expect(removed.statusCode, removed.body).toBe(200);
    expect(removed.json()).toMatchObject({ id: before.id, available: false, hole: null, holeId: before.holeId, version: before.version });
    expect((await api(a.cookie, '/attempts/start', { holeId: before.holeId, version: before.version, dailyId: before.id })).statusCode).toBe(410);
    (await app.context.db.prepare('UPDATE holes SET removed=0 WHERE id=? AND version=?').run(before.holeId, before.version));
    const restored = (await api(a.cookie, '/daily/legacy')).json();
    expect(restored.available).toBe(true);
    expect(restored.hole.hash).toBe(before.hole.hash);
    expect(restored.id).toBe(before.id);
});
it('returns an unavailable daily without fabricating a reference when the official pool is empty', async () => {
    const a = await guest();
    (await app.context.db.prepare('UPDATE holes SET removed=1 WHERE official=1').run());
    const response = await api(a.cookie, '/daily/legacy');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ available: false, hole: null, holeId: null, version: null });
    expect(response.json().archive.every((h: any) => !h.available && h.holeId === null)).toBe(true);
    expect(((await app.context.db.prepare('SELECT COUNT(*) n FROM daily').get()) as any).n).toBe(0);
});
