import {afterEach,beforeEach,expect,it} from 'vitest';
import type {FastifyInstance} from 'fastify';
import type {HoleSnapshot,Replay} from '@infini-golf/shared';
import {createSimulation,initSim} from '@infini-golf/sim';
import {object} from '@infini-golf/content';
import {createApp} from '../apps/server/src/app.ts';
import {hash} from '../apps/server/src/context.ts';

let app:FastifyInstance;
beforeEach(async()=>{app=await createApp({dbPath:':memory:',clock:()=>Date.parse('2026-09-21T12:00:00Z')});});
afterEach(async()=>{await app.close();});
async function guest(){const r=await app.inject('/api/session');return {id:r.json().id,cookie:r.cookies.map(c=>c.name+'='+c.value).join('; ')};}
const api=(cookie:string,path:string,body?:unknown)=>app.inject({method:body===undefined?'GET':'POST',url:'/api'+path,headers:{cookie},...(body===undefined?{}:{payload:body as any})});
const tape=(hole:HoleSnapshot,resets:number):Replay=>({physicsVersion:hole.physicsVersion,catalogVersion:hole.catalogVersion,seed:1,commands:Array.from({length:resets},()=>({type:'reset',tick:0,x:0,y:0})),endTick:0});

it('records a twelve-reset Daily DNF with zero reward and exact idempotent retries',async()=>{
 const player=await guest(),opened=await api(player.cookie,'/daily/runs',{});expect(opened.statusCode,opened.body).toBe(200);
 const {course,run}=opened.json(),hole=course.holes[0],replay=tape(hole,12),start=await api(player.cookie,'/attempts/start',{holeId:hole.id,version:hole.version,dailyRunId:run.id});expect(start.statusCode,start.body).toBe(200);
 const body={ticketId:start.json().ticketId,replay,idempotencyKey:crypto.randomUUID()};
 const checkpoint=await api(player.cookie,`/daily/runs/${run.id}/checkpoint`,{ticketId:body.ticketId,replay});expect(checkpoint.statusCode,checkpoint.body).toBe(200);
 const first=await api(player.cookie,'/attempts/finish',body);expect(first.statusCode,first.body).toBe(200);
 expect(first.json()).toMatchObject({completed:false,strokes:12,penalties:12,reward:{xp:0,coins:0,partIds:[]},dailyRun:{status:'dnf',stage:1,strokes:12}});
 for(const retry of [body,{...body,idempotencyKey:crypto.randomUUID()}]){const response=await api(player.cookie,'/attempts/finish',retry);expect(response.statusCode,response.body).toBe(200);expect(response.json().id).toBe(first.json().id);}
 expect((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts WHERE user_id=?').get(player.id))!.n).toBe(1);
 expect((await app.context.db.prepare('SELECT COUNT(*) n FROM reward_ledger WHERE user_id=?').get(player.id))!.n).toBe(0);
 const daily=(await api(player.cookie,'/daily')).json();expect(daily.leaderboard).toEqual([]);expect(daily.myBest).toBeNull();expect(daily.latestRun.status).toBe('dnf');
 const restarted=(await api(player.cookie,'/daily/runs',{})).json();expect(restarted.run).toMatchObject({status:'playing',stage:0,strokes:0});expect(restarted.run.id).not.toBe(run.id);
});

it('allows a verified reset-only incomplete attempt but refuses empty and mulligan-only tapes',async()=>{
 const player=await guest(),hole=await app.context.readHole('hello-cup');
 for(const commands of [[],[{type:'mulligan' as const,tick:0,x:0,y:0}]]){
  const start=await api(player.cookie,'/attempts/start',{holeId:hole.id,version:hole.version});
  const response=await api(player.cookie,'/attempts/finish',{ticketId:start.json().ticketId,replay:{...tape(hole,0),commands},idempotencyKey:crypto.randomUUID()});expect(response.statusCode,response.body).toBe(422);
 }
 const start=await api(player.cookie,'/attempts/start',{holeId:hole.id,version:hole.version}),replay=tape(hole,1);
 const result=await api(player.cookie,'/attempts/finish',{ticketId:start.json().ticketId,replay,idempotencyKey:crypto.randomUUID()});expect(result.statusCode,result.body).toBe(200);
 expect(result.json()).toMatchObject({completed:false,strokes:1,penalties:1,reward:{xp:0,coins:0,partIds:[]}});
 expect((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts WHERE user_id=?').get(player.id))!.n).toBe(1);
});

it('refuses a simulated shotless completion even when its reset penalty counts as a stroke',async()=>{
 const player=await guest(),source=await app.context.readHole('hello-cup'),hole=structuredClone(source);hole.id='reset-only-cup-fixture';
 const tee=hole.objects.find(o=>o.partId==='tee')!,cup=hole.objects.find(o=>o.partId==='cup')!;cup.x=tee.x;cup.y=tee.y;
 hole.objects.push(object('near-tee','spinner',tee.x-1,tee.y,90,{length:2.4,speed:'slow'}));
 await initSim();const sim=createSimulation(hole);let replay:Replay;
 try{sim.reset();sim.step(600);expect(sim.state()).toMatchObject({status:'holed',strokes:1,penalties:1});replay=sim.replay();}finally{sim.dispose();}
 await app.context.db.prepare('INSERT INTO holes VALUES(?,?,?,?,?,1,0,?)').run(hole.id,hole.version,hash(hole),JSON.stringify(hole),'studio',app.context.now());
 const start=await api(player.cookie,'/attempts/start',{holeId:hole.id,version:hole.version});expect(start.statusCode,start.body).toBe(200);
 const result=await api(player.cookie,'/attempts/finish',{ticketId:start.json().ticketId,replay,idempotencyKey:crypto.randomUUID()});expect(result.statusCode,result.body).toBe(422);expect(result.json().error).toContain('counted shot');
 expect((await app.context.db.prepare('SELECT COUNT(*) n FROM attempts WHERE user_id=?').get(player.id))!.n).toBe(0);expect((await app.context.profile(player.id)).xp).toBe(0);
});
