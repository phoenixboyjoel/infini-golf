import {afterEach,beforeEach,expect,it} from 'vitest';
import {setImmediate} from 'node:timers/promises';
import type {FastifyInstance} from 'fastify';
import {COSMETICS} from '@infini-golf/content';
import {createApp} from '../apps/server/src/app.ts';
import {solutionForHole} from './server-fixtures.ts';

let app:FastifyInstance;
beforeEach(async()=>{app=await createApp({dbPath:':memory:',clock:()=>Date.parse('2026-09-22T12:00:00Z')});});
afterEach(async()=>{await app.close();});
async function player(){const response=await app.inject('/api/session');expect(response.statusCode,response.body).toBe(200);return {id:response.json().id,cookie:response.cookies.filter(c=>c.value).map(c=>c.name+'='+c.value).join('; ')};}
async function post(cookie:string,path:string,payload:unknown){return app.inject({method:'POST',url:'/api'+path,headers:{cookie},payload:payload as any});}

it('preserves both owned cosmetic slots when two profile requests overlap',async()=>{
 const user=await player(),ball=COSMETICS.find(c=>c.kind==='ball')!,trail=COSMETICS.find(c=>c.kind==='trail')!;
 const profile=app.context.profile.bind(app.context);
 // Yield the read response to another request, like an asynchronous database.
 // Correct transaction boundaries serialize the read/merge/write together.
 app.context.profile=async id=>{const snapshot=await profile(id);await setImmediate();return snapshot;};
 const results=await Promise.all([ball,trail].map(item=>post(user.cookie,'/profile',{equip:{kind:item.kind,id:item.id}})));
 expect(results.map(r=>r.statusCode),results.map(r=>r.body).join('\n')).toEqual([200,200]);
 expect((await profile(user.id)).equipped).toMatchObject({ball:ball.id,trail:trail.id});
});

it.each(['daily','challenge','expedition'] as const)('creates one open attempt ticket for concurrent %s starts',async mode=>{
 const user=await player();let payload:Record<string,unknown>,column:string,modeId:string;
 if(mode==='daily'){
  const started=await post(user.cookie,'/daily/runs',{});expect(started.statusCode,started.body).toBe(200);
  const run=started.json().run;modeId=run.id;column='daily_run_id';payload={...run.nextHole,dailyRunId:run.id};
 }else if(mode==='challenge'){
  const ref={holeId:'hello-cup',version:2},created=await post(user.cookie,'/challenges',{title:'Concurrent ticket test',holes:[ref]});expect(created.statusCode,created.body).toBe(200);
  modeId=created.json().token;column='challenge_token';payload={...ref,challengeToken:modeId};
 }else{
  const created=await post(user.cookie,'/expeditions',{seed:3});expect(created.statusCode,created.body).toBe(200);
  modeId=created.json().id;column='expedition_id';
  const choice=await post(user.cookie,`/expeditions/${modeId}/choose`,{choice:0});expect(choice.statusCode,choice.body).toBe(200);
  payload={...choice.json().selected,expeditionId:modeId};
 }
 const results=await Promise.all(Array.from({length:4},()=>post(user.cookie,'/attempts/start',payload)));
 expect(results.map(r=>r.statusCode),results.map(r=>r.body).join('\n')).toEqual([200,200,200,200]);
 const ids=results.map(r=>r.json().ticketId);expect(new Set(ids).size).toBe(1);expect(ids[0]).toBeTruthy();
 const rows=await app.context.db.prepare(`SELECT id FROM tickets WHERE user_id=? AND ${column}=? AND attempt_id IS NULL`).all(user.id,modeId);
 expect(rows.map(row=>row.id)).toEqual([ids[0]]);
 const resumed=await post(user.cookie,'/attempts/start',payload);expect(resumed.statusCode,resumed.body).toBe(200);expect(resumed.json().ticketId).toBe(ids[0]);
});

it('commits a current expedition clear after a future branch is removed, refuses that branch, and preserves the eventual win reward',async()=>{
 const user=await player(),created=await post(user.cookie,'/expeditions',{seed:3});expect(created.statusCode,created.body).toBe(200);
 const original=created.json(),future=original.manifest[1][0];
 const load=async()=>{const response=await app.inject({url:`/api/expeditions/${original.id}`,headers:{cookie:user.cookie}});expect(response.statusCode,response.body).toBe(200);return response.json();};
 let run=original;
 for(let stage=0;stage<5;stage++){
  if(stage===1){
   const before=await load(),refused=await post(user.cookie,`/expeditions/${run.id}/choose`,{choice:0});
   expect(refused.statusCode,refused.body).toBe(410);expect(await load()).toEqual(before);
  }
  const chosen=await post(user.cookie,`/expeditions/${run.id}/choose`,{choice:stage===1?1:0});expect(chosen.statusCode,chosen.body).toBe(200);run=chosen.json();
  const hole=await app.context.readHole(run.selected.holeId,run.selected.version),started=await post(user.cookie,'/attempts/start',{...run.selected,expeditionId:run.id});expect(started.statusCode,started.body).toBe(200);
  if(stage===0){
   // Match moderation's visibility change after the current ticket is issued;
   // the immutable future snapshot itself remains intact for perk analysis.
   expect(future.holeId).not.toBe(hole.id);
   const saved=await app.context.db.prepare('SELECT json,hash FROM holes WHERE id=? AND version=?').get(future.holeId,future.version);
   expect((await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run(future.holeId,future.version)).changes).toBe(1);
   expect(await app.context.db.prepare('SELECT json,hash FROM holes WHERE id=? AND version=?').get(future.holeId,future.version)).toEqual(saved);
  }
  const result=await post(user.cookie,'/attempts/finish',{ticketId:started.json().ticketId,replay:{...solutionForHole(hole),seed:3},idempotencyKey:crypto.randomUUID()});
  expect(result.statusCode,result.body).toBe(200);const verified=result.json();expect(verified.completed).toBe(true);
  expect(verified.reward).toEqual({xp:stage===4?100:0,coins:stage===4?50:0,partIds:[]});
  expect((await app.context.db.prepare('SELECT attempt_id FROM tickets WHERE id=?').get(started.json().ticketId))?.attempt_id).toBe(verified.id);
  run=await load();expect(run.stage).toBe(stage+1);expect(run.history).toHaveLength(stage+1);expect(run.history[stage]).toMatchObject({holeId:hole.id,version:hole.version,completed:true,strokes:verified.strokes});
  if(stage<4){
   expect(run.status).toBe('perk');const perk=run.offers.find((p:string)=>['reserve','bank','phase','shield','mulligan'].includes(p));expect(perk).toBeTruthy();
   const picked=await post(user.cookie,`/expeditions/${run.id}/perk`,{perk});expect(picked.statusCode,picked.body).toBe(200);run=picked.json();
  }
 }
 expect(run.status).toBe('won');expect(run.rewarded).toBe(true);
 expect(await app.context.profile(user.id)).toMatchObject({xp:100,coins:50});
 expect((await app.context.db.prepare('SELECT COUNT(*) n FROM reward_ledger WHERE user_id=? AND claim_key=?').get(user.id,'expedition-day:2026-09-22'))?.n).toBe(1);
});
