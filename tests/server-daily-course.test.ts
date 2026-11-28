import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import type {FastifyInstance} from 'fastify';
import type {DailyCourseManifest,DailyCourseRun,Replay} from '@infini-golf/shared';
import {createApp} from '../apps/server/src/app.ts';
import {generateDailySolutions} from '../packages/content/src/daily-proofs.ts';
import {createSimulation} from '@infini-golf/sim';

const monday='2026-09-21',midnight=Date.parse('2026-09-22T00:00:00Z');
let app:FastifyInstance,clock:number,temp:string|undefined;
const proofCache=new Map<string,Promise<Record<string,Replay>>>();
const proofs=(date:string)=>{if(!proofCache.has(date))proofCache.set(date,generateDailySolutions(date));return proofCache.get(date)!;};
beforeEach(async()=>{clock=Date.parse(monday+'T12:00:00Z');app=await createApp({dbPath:':memory:',clock:()=>clock,enableDevFixtures:true});});
afterEach(async()=>{await app.close();if(temp){rmSync(temp,{recursive:true,force:true});temp=undefined;}});
const cookieOf=(r:any)=>r.cookies.filter((c:any)=>c.value).map((c:any)=>c.name+'='+c.value).join('; ');
async function player(){const r=await app.inject('/api/session');return {cookie:cookieOf(r),id:r.json().id};}
const api=(cookie:string,path:string,body?:unknown)=>app.inject({method:body===undefined?'GET':'POST',url:'/api'+path,headers:{cookie},...(body===undefined?{}:{payload:body as any})});
async function start(cookie:string,restart=false){const r=await api(cookie,'/daily/runs',{restart});expect(r.statusCode,r.body).toBe(200);return r.json() as {course:DailyCourseManifest;run:DailyCourseRun};}
async function ticket(cookie:string,run:DailyCourseRun){const r=await api(cookie,'/attempts/start',{...run.nextHole,dailyRunId:run.id});expect(r.statusCode,r.body).toBe(200);return r.json().ticketId as string;}
async function finish(cookie:string,ticketId:string,replay:Replay,key:string=crypto.randomUUID()){return api(cookie,'/attempts/finish',{ticketId,replay,idempotencyKey:key});}
async function stage(cookie:string,run:DailyCourseRun,penalty=false,wallMs=20000){
 const tid=await ticket(cookie,run),proof=(await proofs(run.date))[run.nextHole!.holeId];
 const replay:Replay=penalty?{...proof,commands:[{type:'reset',tick:0,x:0,y:0},...proof.commands]}:proof;
 clock+=wallMs;const r=await finish(cookie,tid,replay);expect(r.statusCode,r.body).toBe(200);expect(r.json().completed).toBe(true);return r.json();
}
async function complete(cookie:string,penaltyStages:number[]=[],wallMs=20000){let {run}=await start(cookie);let result:any;for(let i=0;i<4;i++){result=await stage(cookie,run,penaltyStages.includes(i),wallMs);run=result.dailyRun;}expect(run.status).toBe('completed');return result;}

it('freezes four exclusive dated holes and advances the UTC day with real weekday difficulty',async()=>{
 const user=await player(),regular=await app.context.db.prepare('SELECT id,version,json,hash FROM holes ORDER BY id,version').all();
 const first=(await api(user.cookie,'/daily')).json();expect(first).toMatchObject({date:monday,weekday:'Monday',difficultyLevel:1,resetAt:'2026-09-22T00:00:00.000Z',archived:false,activeRun:null,latestRun:null,myBest:null});expect(first.holes).toHaveLength(4);expect(new Set(first.holes.map((h:any)=>h.id)).size).toBe(4);
 const stored=await app.context.db.prepare('SELECT json,hash FROM daily_courses WHERE date=?').get(monday);
 expect((await api(user.cookie,'/daily')).json().holes).toEqual(first.holes);await expect(app.context.db.prepare('UPDATE daily_courses SET json=? WHERE date=?').run('{}',monday)).rejects.toThrow(/immutable/);
 await expect(app.context.db.prepare('UPDATE daily_course_holes SET json=? WHERE id=?').run('{}',first.holes[0].id)).rejects.toThrow(/immutable/);
 for(const path of ['/catalog','/discover','/discovery-ratings'])expect((await api(user.cookie,path)).body).not.toContain(first.holes[0].id);
 expect(await app.context.db.prepare('SELECT id,version,json,hash FROM holes ORDER BY id,version').all()).toEqual(regular);
 clock=midnight-1;expect((await api(user.cookie,'/daily')).json().date).toBe(monday);clock=midnight;
 const next=(await api(user.cookie,'/daily')).json();expect(next.date).toBe('2026-09-22');expect(next.difficultyLevel).toBe(2);expect(next.holes.map((h:any)=>h.id)).not.toEqual(first.holes.map((h:any)=>h.id));
 expect((await api(user.cookie,'/daily?date='+monday)).json()).toMatchObject({archived:true,holes:first.holes});expect(await app.context.db.prepare('SELECT json,hash FROM daily_courses WHERE date=?').get(monday)).toEqual(stored);
 expect((await api(user.cookie,'/daily?date=2026-09-20')).json().difficultyLevel).toBe(7);
 for(const date of ['2026-09-23','2026-02-30','2026-08-01'])expect((await api(user.cookie,'/daily?date='+date)).statusCode).toBe(400);
 expect((await api(user.cookie,'/daily/runs',{date:monday})).statusCode).toBe(400);
});

it('resumes one current run and its original ticket across reload and a long pause, with ownership and ordered-stage checks',async()=>{
 const user=await player(),other=await player(),starts=await Promise.all([start(user.cookie),start(user.cookie)]);expect(starts[0].run.id).toBe(starts[1].run.id);
 const {run,course}=starts[0],tid=await ticket(user.cookie,run),before=await app.context.db.prepare('SELECT started_at,snapshot FROM tickets WHERE id=?').get(tid);
 expect((await api(other.cookie,`/daily/runs/${run.id}`)).statusCode).toBe(404);expect((await api(other.cookie,'/attempts/start',{...run.nextHole,dailyRunId:run.id})).statusCode).toBe(404);
 expect((await api(user.cookie,'/attempts/start',{holeId:course.holes[1].id,version:1,dailyRunId:run.id})).statusCode).toBe(409);
 expect((await api(user.cookie,'/attempts/start',{...run.nextHole,dailyRunId:run.id,expeditionId:'other-mode'})).statusCode).toBe(400);
 clock+=31*60000;const resumed=await start(user.cookie);expect(resumed.run.id).toBe(run.id);expect(resumed.run.elapsedMs).toBe(31*60000);expect(await ticket(user.cookie,resumed.run)).toBe(tid);expect(await app.context.db.prepare('SELECT started_at,snapshot FROM tickets WHERE id=?').get(tid)).toEqual(before);
 const result=await finish(user.cookie,tid,(await proofs(monday))[run.nextHole!.holeId]);expect(result.statusCode,result.body).toBe(200);expect(result.json().dailyRun.stage).toBe(1);expect(result.json().dailyRun.elapsedMs).toBe(31*60000);
 expect((await api(user.cookie,'/daily')).json().leaderboard).toHaveLength(0);
});

it('accepts an exact concurrent stage retry only once, rejects changed replay identity, and forbids ordinary/offline/creator paths',async()=>{
 const user=await player(),{run}=await start(user.cookie),tid=await ticket(user.cookie,run),proof=(await proofs(monday))[run.nextHole!.holeId];clock+=20000;
 const results=await Promise.all([finish(user.cookie,tid,proof,'concurrent-daily-a'),finish(user.cookie,tid,proof,'concurrent-daily-b')]);expect(results.map(r=>r.statusCode)).toEqual([200,200]);expect(results[0].json().id).toBe(results[1].json().id);expect(results[0].json().dailyRun.stage).toBe(1);
 const changed={...proof,commands:proof.commands.map(c=>({...c,tick:c.tick+10})),endTick:proof.endTick+10};expect((await finish(user.cookie,tid,changed,'changed-daily-replay')).statusCode).toBe(409);
 expect((await app.context.db.prepare('SELECT COUNT(*) n FROM daily_course_scores WHERE run_id=?').get(run.id) as any).n).toBe(1);
 const holeId=run.nextHole!.holeId;
 expect((await api(user.cookie,'/attempts/start',{holeId,version:1})).statusCode).toBe(403);
 expect((await api(user.cookie,'/attempts/offline',{holeId,version:1,replay:proof,idempotencyKey:'offline-daily-forgery'})).statusCode).toBe(403);
 expect((await api(user.cookie,`/holes/${holeId}/remix`,{})).statusCode).toBe(404);expect((await api(user.cookie,`/holes/${holeId}/rating`,{version:1,rating:5})).statusCode).toBe(404);
 const profile=(await api(user.cookie,'/session')).json();expect(profile.xp).toBe(0);expect(profile.coins).toBe(0);expect(profile.firstClears).not.toContain(holeId);
});

it('scores the full run including gaps and reloads and grants the course reward once per UTC date',async()=>{
 const user=await player();let {run}=await start(user.cookie);const began=clock;let result:any;
 for(let i=0;i<4;i++){clock+=5000;result=await stage(user.cookie,run);run=result.dailyRun;if(i<3){expect(result.reward).toEqual({xp:0,coins:0,partIds:[]});expect((await start(user.cookie)).run.id).toBe(run.id);}}
 expect(run.status).toBe('completed');expect(run.stage).toBe(4);expect(run.elapsedMs).toBe(clock-began);expect(run.elapsedMs).toBe(100000);expect(run.strokes).toBe(run.scores.reduce((sum,s)=>sum+s.strokes,0));expect(result.reward).toMatchObject({xp:100,coins:50});
 const view=(await api(user.cookie,'/daily')).json();expect(view.activeRun).toBeNull();expect(view.latestRun.id).toBe(run.id);expect(view.myBest).toMatchObject({rank:1,userId:user.id,runId:run.id,strokes:run.strokes,elapsedMs:100000});
 const repeated=await complete(user.cookie);expect(repeated.reward).toEqual({xp:0,coins:0,partIds:[]});const profile=(await api(user.cookie,'/session')).json();expect(profile.xp).toBe(100);expect(profile.coins).toBe(50);expect(profile.firstClears).toHaveLength(0);
 expect((await app.context.db.prepare("SELECT COUNT(*) n FROM reward_ledger WHERE user_id=? AND claim_key=?").get(user.id,`daily:daily-${monday}`) as any).n).toBe(1);
});

it('keeps one best complete run per player and never combines the best individual holes from separate runs',async()=>{
 const user=await player(),first=await complete(user.cookie,[0,1]),second=await complete(user.cookie,[2,3]);
 expect(first.dailyRun.strokes).toBe(second.dailyRun.strokes);expect(first.dailyRun.scores[0].strokes).toBeGreaterThan(second.dailyRun.scores[0].strokes);
 const stitched=first.dailyRun.scores.reduce((sum:number,s:any,i:number)=>sum+Math.min(s.strokes,second.dailyRun.scores[i].strokes),0);
 const view=(await api(user.cookie,'/daily')).json();expect(view.leaderboard).toHaveLength(1);expect(view.myBest.strokes).toBe(first.dailyRun.strokes);expect(view.myBest.strokes).toBeGreaterThan(stitched);expect([first.dailyRun.id,second.dailyRun.id]).toContain(view.myBest.runId);
});

it('ranks lowest complete strokes then whole-run time with equal ranks and stable rows for exact ties',async()=>{
 const a=await player(),b=await player(),c=await player();const first=await complete(a.cookie),second=await complete(b.cookie);await complete(c.cookie,[0],10000);
 expect(first.dailyRun.strokes).toBe(second.dailyRun.strokes);expect(first.dailyRun.elapsedMs).toBe(second.dailyRun.elapsedMs);
 const before=(await api(a.cookie,'/daily')).json().leaderboard;expect(before.map((r:any)=>r.rank)).toEqual([1,1,3]);expect(before.slice(0,2).map((r:any)=>r.userId)).toEqual([a.id,b.id]);expect((await api(b.cookie,'/daily')).json().leaderboard).toEqual(before);
 const faster=await complete(b.cookie,[],18000);expect(faster.dailyRun.elapsedMs).toBeLessThan(first.dailyRun.elapsedMs);const after=(await api(a.cookie,'/daily')).json().leaderboard;expect(after.map((r:any)=>r.userId)).toEqual([b.id,a.id,c.id]);expect(after.map((r:any)=>r.rank)).toEqual([1,2,3]);
});

it('excludes DNF, partial runs and privileged identities and restarts from hole one without carrying scores',async()=>{
 const user=await player();let {run}=await start(user.cookie);const tid=await ticket(user.cookie,run),proof=(await proofs(monday))[run.nextHole!.holeId];clock+=1000;
 const dnf=await finish(user.cookie,tid,{...proof,commands:[proof.commands[0]],endTick:1});expect(dnf.statusCode,dnf.body).toBe(200);expect(dnf.json().dailyRun.status).toBe('dnf');expect((await api(user.cookie,'/daily')).json().myBest).toBeNull();
 const restarted=await start(user.cookie);expect(restarted.run.id).not.toBe(run.id);expect(restarted.run.stage).toBe(0);expect(restarted.run.strokes).toBe(0);
 const partial=await stage(user.cookie,restarted.run);const fresh=await start(user.cookie,true);expect(fresh.run.stage).toBe(0);expect(fresh.run.scores).toHaveLength(0);expect((await api(user.cookie,`/daily/runs/${partial.dailyRun.id}`)).json().run.status).toBe('abandoned');
 for(const role of ['staff','reviewer']){const person=await player(),fixture=await api(person.cookie,`/dev/fixtures/${role}`,{}),cookie=cookieOf(fixture);const result=await complete(cookie);expect(result.reward).toEqual({xp:0,coins:0,partIds:[]});}
 expect((await api(user.cookie,'/daily')).json().leaderboard).toHaveLength(0);
});

it('rejects an in-flight result if its run was restarted while verification was running',async()=>{
 const user=await player(),{run}=await start(user.cookie),tid=await ticket(user.cookie,run),proof=(await proofs(monday))[run.nextHole!.holeId],verify=app.context.verifier.verify.bind(app.context.verifier);
 app.context.verifier.verify=async(...args)=>{const verified=await verify(...args);await start(user.cookie,true);return verified;};clock+=20000;
 const result=await finish(user.cookie,tid,proof);expect(result.statusCode,result.body).toBe(409);expect((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts WHERE daily_run_id=?').get(run.id) as any).n).toBe(0);expect((await api(user.cookie,'/daily')).json().activeRun.stage).toBe(0);
});

it('closes submissions exactly at midnight and prevents archived or expired runs earning scores',async()=>{
 const user=await player();clock=midnight-300000;let {run}=await start(user.cookie);for(let i=0;i<3;i++)run=(await stage(user.cookie,run)).dailyRun;
 const tid=await ticket(user.cookie,run),proof=(await proofs(monday))[run.nextHole!.holeId];clock=midnight;
 expect((await finish(user.cookie,tid,proof)).statusCode).toBe(410);expect((await api(user.cookie,`/daily/runs/${run.id}`)).json().run.status).toBe('expired');
 const archive=(await api(user.cookie,'/daily?date='+monday)).json();expect(archive.archived).toBe(true);expect(archive.leaderboard).toHaveLength(0);expect(archive.activeRun).toBeNull();
 const today=await start(user.cookie);expect(today.run.date).toBe('2026-09-22');expect(today.run.id).not.toBe(run.id);
 expect((await api(user.cookie,'/attempts/start',{...run.nextHole,dailyRunId:run.id})).statusCode).toBe(410);expect((await api(user.cookie,'/session')).json().xp).toBe(0);
});

it('accepts a fourth request received before midnight even if verification finishes afterward, without moving its day or elapsed time',async()=>{
 const user=await player();clock=midnight-300000;let {run}=await start(user.cookie);for(let i=0;i<3;i++)run=(await stage(user.cookie,run)).dailyRun;
 const tid=await ticket(user.cookie,run),proof=(await proofs(monday))[run.nextHole!.holeId],verify=app.context.verifier.verify.bind(app.context.verifier);clock=midnight-1;
 app.context.verifier.verify=async(...args)=>{const result=await verify(...args);clock=midnight+5000;return result;};
 const result=await finish(user.cookie,tid,proof,'before-midnight-last-stage');expect(result.statusCode,result.body).toBe(200);expect(result.json().dailyRun).toMatchObject({status:'completed',date:monday,elapsedMs:299999});expect(result.json().reward).toMatchObject({xp:100,coins:50});
 const old=(await api(user.cookie,'/daily?date='+monday)).json();expect(old.myBest.completedAt).toBe('2026-09-21T23:59:59.999Z');expect((await api(user.cookie,'/daily')).json().myBest).toBeNull();
 expect((await finish(user.cookie,tid,proof,'after-midnight-exact-retry')).json().id).toBe(result.json().id);expect((await app.context.db.prepare('SELECT COUNT(*) n FROM daily_course_scores WHERE run_id=?').get(run.id) as any).n).toBe(4);
});

it('preserves a manifest, partial run and original ticket across service restart without changing legacy daily history',async()=>{
 await app.close();temp=mkdtempSync(join(tmpdir(),'infini-daily-course-'));const dbPath=join(temp,'persist.sqlite');app=await createApp({dbPath,clock:()=>clock});
 const user=await player();await api(user.cookie,'/daily/legacy');const legacy=await app.context.db.prepare('SELECT * FROM daily ORDER BY date').all();let {run,course}=await start(user.cookie);run=(await stage(user.cookie,run)).dailyRun;const tid=await ticket(user.cookie,run),started=run.startedAt;
 await app.close();clock+=60000;app=await createApp({dbPath,clock:()=>clock});const resumed=await start(user.cookie);expect(resumed.course).toEqual(course);expect(resumed.run).toMatchObject({id:run.id,startedAt:started,stage:1});expect(await ticket(user.cookie,resumed.run)).toBe(tid);
 run=resumed.run;for(let i=1;i<4;i++)run=(await stage(user.cookie,run)).dailyRun;expect(run.status).toBe('completed');expect(run.elapsedMs).toBe(140000);expect(await app.context.db.prepare('SELECT * FROM daily ORDER BY date').all()).toEqual(legacy);
});

it('enforces simulated-time minimums including gaps and prevents a previously granted legacy bonus being duplicated',async()=>{
 const user=await player();await app.context.grant(user.id,`daily:daily-${monday}`,'Historical single-hole Daily reward',100,50);let {run}=await start(user.cookie),minimum=0;
 for(let i=0;i<4;i++){clock+=3000;const proof=(await proofs(monday))[run.nextHole!.holeId];minimum+=3000+Math.round(proof.endTick/120*1000);const result=await stage(user.cookie,run,false,0);run=result.dailyRun;if(i===3)expect(result.reward).toEqual({xp:0,coins:0,partIds:[]});}
 expect(run.elapsedMs).toBe(minimum);expect((await api(user.cookie,'/session')).json()).toMatchObject({xp:100,coins:50});
 const near=await player();clock=midnight-1;const late=await start(near.cookie),tid=await ticket(near.cookie,late.run);const denied=await finish(near.cookie,tid,(await proofs(monday))[late.run.nextHole!.holeId]);expect(denied.statusCode,denied.body).toBe(410);expect((await app.context.db.prepare('SELECT COUNT(*) n FROM daily_course_scores WHERE run_id=?').get(late.run.id) as any).n).toBe(0);
});

it('persists a bad current-hole shot and reset across service restart and requires the final replay to keep both',async()=>{
 await app.close();temp=mkdtempSync(join(tmpdir(),'infini-daily-checkpoint-'));const dbPath=join(temp,'persist.sqlite');app=await createApp({dbPath,clock:()=>clock});
 const user=await player();let {run,course}=await start(user.cookie);for(let i=0;i<3;i++)run=(await stage(user.cookie,run)).dailyRun;
 const tid=await ticket(user.cookie,run),hole=course.holes[3],proof=(await proofs(monday))[hole.id],sim=createSimulation(hole);
 expect(sim.shoot(100,0)).toBe(true);sim.step(12);const first=sim.replay(),path=`/daily/runs/${run.id}/checkpoint`;
 const savedShot=await api(user.cookie,path,{ticketId:tid,replay:first});expect(savedShot.statusCode,savedShot.body).toBe(200);expect(savedShot.json().commandCount).toBe(1);
 sim.reset();const reset=sim.replay(),expected=sim.state();sim.dispose();const savedReset=await api(user.cookie,path,{ticketId:tid,replay:reset});expect(savedReset.statusCode,savedReset.body).toBe(200);expect(savedReset.json().commandCount).toBe(2);
 const repeated=await api(user.cookie,path,{ticketId:tid,replay:reset});expect(repeated.json()).toEqual(savedReset.json());expect((await app.context.db.prepare('SELECT COUNT(*) n FROM daily_replay_checkpoints WHERE ticket_id=?').get(tid) as any).n).toBe(1);
 await app.close();clock+=60000;app=await createApp({dbPath,clock:()=>clock});const resumed=await api(user.cookie,'/attempts/start',{...run.nextHole,dailyRunId:run.id});expect(resumed.json()).toEqual({ticketId:tid,resumeReplay:reset});
 const restored=createSimulation(hole);for(const command of resumed.json().resumeReplay.commands){restored.step(command.tick-restored.state().tick);if(command.type==='shot')restored.shoot(command.x,command.y);else restored.reset();}restored.step(reset.endTick-restored.state().tick);expect(restored.state()).toEqual(expected);expect(restored.state().strokes).toBe(2);restored.dispose();
 expect((await finish(user.cookie,tid,proof,'trimmed-after-reload')).statusCode).toBe(409);
 expect((await api(user.cookie,path,{ticketId:tid,replay:first})).statusCode).toBe(409);
 const finalReplay={...proof,commands:[...reset.commands,...proof.commands.map(c=>({...c,tick:c.tick+reset.endTick}))],endTick:proof.endTick+reset.endTick};clock+=20000;
 const final=await finish(user.cookie,tid,finalReplay);expect(final.statusCode,final.body).toBe(200);expect(final.json().dailyRun.status).toBe('completed');expect(final.json().strokes).toBe(proof.commands.filter(c=>c.type==='shot').length+2);
 expect(final.json().dailyRun.scores.slice(0,3)).toEqual(run.scores);expect((await api(user.cookie,path,{ticketId:tid,replay:reset})).json()).toEqual(savedReset.json());
});

it('validates checkpoint simulation and authority and rejects command mutation, time rewind and retroactive insertion',async()=>{
 const user=await player(),outsider=await player(),{run}=await start(user.cookie),tid=await ticket(user.cookie,run),proof=(await proofs(monday))[run.nextHole!.holeId],path=`/daily/runs/${run.id}/checkpoint`;
 const partial={...proof,commands:[proof.commands[0]],endTick:12};
 expect((await api(outsider.cookie,path,{ticketId:tid,replay:partial})).statusCode).toBe(404);
 expect((await api(user.cookie,path,{ticketId:tid,replay:{...partial,commands:[{...partial.commands[0],x:1000,y:1000}]}})).statusCode).toBe(422);
 expect((await api(user.cookie,path,{ticketId:tid,replay:{...partial,endTick:72001}})).statusCode).toBe(422);
 const saved=await api(user.cookie,path,{ticketId:tid,replay:partial});expect(saved.statusCode,saved.body).toBe(200);
 for(const replay of [
  {...partial,endTick:11},
  {...partial,commands:[]},
  {...partial,seed:2},
  {...partial,commands:[{...partial.commands[0],x:partial.commands[0].x+1}]},
  {...partial,commands:[...partial.commands,{type:'reset',tick:11,x:0,y:0}]}
 ])expect((await api(user.cookie,path,{ticketId:tid,replay})).statusCode).toBe(409);
 const oversized=await app.inject({method:'POST',url:'/api'+path,headers:{cookie:user.cookie,'content-type':'application/json'},payload:JSON.stringify({ticketId:tid,replay:partial})+' '.repeat(24000)});expect(oversized.statusCode).toBe(413);
 const restart=await start(user.cookie,true);expect(restart.run.id).not.toBe(run.id);expect((await api(user.cookie,path,{ticketId:tid,replay:{...partial,endTick:13}})).statusCode).toBe(409);
});

it('rechecks checkpoint prefix after async verification so racing writes cannot erase newly accepted play',async()=>{
 const user=await player(),{run}=await start(user.cookie),tid=await ticket(user.cookie,run),proof=(await proofs(monday))[run.nextHole!.holeId],path=`/daily/runs/${run.id}/checkpoint`;
 const later={...proof,commands:[proof.commands[0]],endTick:12},earlier={...later,endTick:6};
 const results=await Promise.all([api(user.cookie,path,{ticketId:tid,replay:later}),api(user.cookie,path,{ticketId:tid,replay:earlier})]);expect(results.map(r=>r.statusCode)).toEqual([200,409]);
 expect((await api(user.cookie,'/attempts/start',{...run.nextHole,dailyRunId:run.id})).json().resumeReplay).toEqual(later);
 const original=app.context.verifier.verify.bind(app.context.verifier);let injected=false;
 app.context.verifier.verify=async(...args)=>{const result=await original(...args);if(!injected){injected=true;const reset={...later,commands:[...later.commands,{type:'reset' as const,tick:12,x:0,y:0}]};const r=await api(user.cookie,path,{ticketId:tid,replay:reset});expect(r.statusCode,r.body).toBe(200);}return result;};
 clock+=20000;const trimmedFinish=await finish(user.cookie,tid,proof);expect(trimmedFinish.statusCode,trimmedFinish.body).toBe(409);expect((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts WHERE daily_run_id=?').get(run.id) as any).n).toBe(0);
});

it('starts and finishes Daily holes without normal-hole reads or brand response-hook errors',async()=>{
 const user=await player(),{run}=await start(user.cookie),original=app.context.readHole.bind(app.context),unexpected:string[]=[];
 app.context.readHole=(id,...args)=>{if(id.startsWith('daily-'))unexpected.push(id);return original(id,...args);};
 const errors=vi.spyOn(app.log,'error');try{await stage(user.cookie,run);await new Promise(resolve=>setImmediate(resolve));expect(unexpected).toEqual([]);expect(errors).not.toHaveBeenCalled();}finally{errors.mockRestore();}
 expect((await app.context.db.prepare('SELECT COUNT(*) n FROM campaign_completions WHERE user_id=?').get(user.id) as any).n).toBe(0);
});
