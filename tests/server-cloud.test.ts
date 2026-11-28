import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import type {FastifyInstance} from 'fastify';
import type {DailyCourseRun,HoleSnapshot,Replay} from '@infini-golf/shared';
import {createApp} from '../apps/server/src/app.ts';
import {getHole} from '../packages/content/src/legacy.ts';
import {generateDailySolutions} from '../packages/content/src/daily-proofs.ts';
import {SOLUTIONS,solutionForHole} from './server-fixtures.ts';

if(process.env.INFINI_TEST_CLOUD==='1')process.loadEnvFile('.env.cloud-validation');
const cloudUrl=process.env.TEST_DATABASE_URL||(process.env.INFINI_TEST_CLOUD==='1'?process.env.DATABASE_URL_UNPOOLED:undefined);
const origin='https://infinigolf.vercel.app';
describe.skipIf(!cloudUrl)('actual PostgreSQL domain workflows across independent app instances',()=>{
 let admin:Pool,a:FastifyInstance,b:FastifyInstance,databaseUrl:string;
 let clock=Date.parse('2026-09-21T12:00:00Z');
 const schema='infini_test_'+randomUUID().replaceAll('-',''),errors:string[]=[];
 const options=()=>({databaseUrl,origin,clock:()=>clock,enableDevFixtures:false});
 const watch=(app:FastifyInstance)=>{vi.spyOn(app.log,'error').mockImplementation((error:any)=>{errors.push(String(error?.code||'')+' '+String(error?.message||error));});return app;};
 beforeAll(async()=>{
  const direct=new URL(cloudUrl!);direct.hostname=direct.hostname.replace('-pooler.','.');direct.searchParams.set('sslmode','verify-full');
  admin=new Pool({connectionString:direct.toString(),max:1});await admin.query(`CREATE SCHEMA ${schema}`);
  direct.searchParams.set('options',`-c search_path=${schema}`);databaseUrl=direct.toString();
  [a,b]=await Promise.all([createApp(options()).then(watch),createApp(options()).then(watch)]);
 },120000);
 afterAll(async()=>{
  await Promise.all([a?.close(),b?.close()]);
  if(admin){if(!/^infini_test_[a-f0-9]{32}$/.test(schema))throw Error('Unsafe test schema name.');await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}
 },30000);
 const cookieOf=(response:any)=>response.cookies.filter((c:any)=>c.name==='cg_session').map((c:any)=>c.name+'='+c.value).join('; ');
 async function request(app:FastifyInstance,cookie:string,path:string,body?:unknown,status=200){
  const response=await app.inject({method:body===undefined?'GET':'POST',url:'/api'+path,headers:{cookie,origin},...(body===undefined?{}:{payload:body as any})});
  expect(response.statusCode,path+' '+response.body+' '+errors.join('\n')).toBe(status);return response;
 }
 async function guest(app=a){const r=await request(app,'','/session');expect(r.headers['cache-control']).toContain('no-store');return {id:r.json().id,cookie:cookieOf(r)};}
 async function clear(app:FastifyInstance,cookie:string,holeId:string,version=1,extras:Record<string,unknown>={},input?:Replay){
  const ticket=await request(app,cookie,'/attempts/start',{holeId,version,...extras});clock+=30000;
  const replay=input||solutionForHole(await app.context.readHole(holeId,version));
  return (await request(app,cookie,'/attempts/finish',{ticketId:ticket.json().ticketId,replay,idempotencyKey:randomUUID()})).json();
 }
 it('retains a guest cookie and inventory after an application pool closes and reopens',async()=>{
  const player=await guest();await request(a,player.cookie,'/onboarding',{skip:true});
  expect((await request(b,player.cookie,'/session')).json()).toMatchObject({id:player.id,role:'player'});
  await a.close();a=watch(await createApp(options()));
  const recovered=(await request(a,player.cookie,'/session')).json();expect(recovered.id).toBe(player.id);expect(recovered.entitlements).toHaveLength(6);
 },120000);
 it('verifies concurrent exact finishes once across pools and retains authenticated account identity',async()=>{
  const player=await guest(),ticket=(await request(a,player.cookie,'/attempts/start',{holeId:'hello-cup',version:1})).json();clock+=30000;
  const payload={ticketId:ticket.ticketId,replay:SOLUTIONS['hello-cup'],idempotencyKey:randomUUID()};
  const results=await Promise.all([request(a,player.cookie,'/attempts/finish',payload),request(b,player.cookie,'/attempts/finish',{...payload,idempotencyKey:randomUUID()})]);
  expect(results[0].json().id).toBe(results[1].json().id);
  const profile=(await request(b,player.cookie,'/collection')).json();expect(profile).toMatchObject({xp:150,coins:25});expect(profile.entitlements).toHaveLength(6);
  expect((await a.context.db.prepare('SELECT COUNT(*) n FROM attempts WHERE user_id=?').get(player.id))!.n).toBe(1);
  expect((await a.context.db.prepare('SELECT COUNT(*) n FROM reward_ledger WHERE user_id=? AND claim_key=?').get(player.id,'first:hello-cup'))!.n).toBe(1);
  await request(b,player.cookie,'/attempts/finish',{...payload,idempotencyKey:randomUUID(),replay:{...payload.replay,endTick:payload.replay.endTick+1}},409);
  const email=randomUUID()+'@example.invalid',password='cloud-test-password-9271';
  const upgraded=await request(a,player.cookie,'/account/upgrade',{email,password,name:'Cloud player'});expect(upgraded.json().id).toBe(player.id);
  const other=await guest(b),signed=await request(b,other.cookie,'/account/signin',{email,password});expect(signed.json()).toMatchObject({id:player.id,xp:150,coins:25});
 },120000);
 it('publishes verified immutable drafts/course codes and preserves public rating result aliases',async()=>{
  const creator=await guest(),visitor=await guest(b);await request(a,creator.cookie,'/onboarding',{skip:true});
  const source=structuredClone(getHole('hello-cup')!);source.title='Cloud snapshot original';
  const draft=(await request(a,creator.cookie,'/drafts',{hole:source})).json();
  await request(a,creator.cookie,`/drafts/${draft.id}/publish`,{revision:1},422);
  expect((await clear(a,creator.cookie,draft.id,1,{draftId:draft.id},SOLUTIONS['hello-cup'])).completed).toBe(true);
  const published=(await request(b,creator.cookie,`/drafts/${draft.id}/publish`,{revision:1})).json();expect(published.shareCode).toMatch(/^[A-HJ-NP-Z2-9]{7}$/);
  expect((await request(b,'','/links/resolve/'+published.shareCode)).json()).toEqual({kind:'hole',id:draft.id,version:1});
  const frozen=(await request(b,'',`/holes/${draft.id}?v=1`)).json() as HoleSnapshot;
  const course=(await request(a,creator.cookie,'/courses',{title:'Cloud one-hole course',holes:[{holeId:draft.id,version:1}]})).json();
  expect((await request(b,'','/links/resolve/'+course.shareCode)).json()).toEqual({kind:'course',id:course.id,version:1});
  await request(a,creator.cookie,'/courses',{id:course.id,revision:1,title:'Cloud course revised',holes:[{holeId:draft.id,version:1}]});
  expect((await request(b,'',`/courses/${course.id}?v=1`)).json().title).toBe('Cloud one-hole course');
  await request(a,creator.cookie,'/drafts',{id:draft.id,revision:1,hole:{...draft.hole,title:'Unpublished newer title'}});
  expect((await request(b,'',`/holes/${draft.id}?v=1`)).json()).toEqual(frozen);
  await expect(a.context.db.prepare('UPDATE holes SET json=? WHERE id=?').run('{}',draft.id)).rejects.toThrow(/immutable/);
  expect((await clear(b,visitor.cookie,draft.id,1,{},SOLUTIONS['hello-cup'])).completed).toBe(true);
  await request(b,visitor.cookie,`/holes/${draft.id}/rating`,{version:1,rating:5});
  const ratings=(await request(a,'','/discovery-ratings')).json();expect(ratings[draft.id]).toMatchObject({ratingAverage:5,ratingCount:1,verifiedClears:1});
  expect((await request(a,'','/discover?sort=top-rated')).json().some((h:any)=>h.id===draft.id)).toBe(true);
  const page=await b.inject('/'+published.shareCode);expect(page.statusCode).toBe(200);expect(page.body).toContain('Cloud snapshot original');expect(page.body).toContain('og:title');
  expect((await request(b,'',`/thumbnails/${draft.id}.svg?v=1`)).headers['content-type']).toContain('image/svg+xml');
 },120000);
 it('commits ordered friend scorecards and resumes expedition stage/perk state across pools',async()=>{
  const first=await guest(),second=await guest(b),refs=[{holeId:'hello-cup',version:1},{holeId:'bank-on-it',version:1}];
  const challenge=(await request(a,first.cookie,'/challenges',{title:'Cloud friends',holes:refs})).json();await request(b,second.cookie,`/challenges/${challenge.token}/accept`,{});
  for(const ref of refs){await clear(a,first.cookie,ref.holeId,ref.version,{challengeToken:challenge.token});await clear(b,second.cookie,ref.holeId,ref.version,{challengeToken:challenge.token});}
  const card=(await request(b,first.cookie,`/challenges/${challenge.token}`)).json();expect(card.participants.every((p:any)=>p.finished&&p.completed)).toBe(true);expect(card.tiedWinnerIds).toHaveLength(2);
  const rematch=(await request(a,first.cookie,`/challenges/${challenge.token}/rematch`,{})).json();expect(rematch.holes).toEqual(refs);expect(rematch.token).not.toBe(challenge.token);
  const explorer=await guest(),run=(await request(a,explorer.cookie,'/expeditions',{seed:3})).json();
  const playing=(await request(b,explorer.cookie,`/expeditions/${run.id}/choose`,{choice:0})).json(),h=await b.context.readHole(playing.selected.holeId,playing.selected.version);
  const done=await clear(b,explorer.cookie,h.id,h.version,{expeditionId:run.id},{...solutionForHole(h),seed:3});expect(done.completed).toBe(true);expect(done.reward.xp).toBe(0);
  const resumed=(await request(a,explorer.cookie,`/expeditions/${run.id}`)).json();expect(resumed).toMatchObject({stage:1,status:'perk',budget:20-done.strokes});
  expect((await request(a,explorer.cookie,`/expeditions/${run.id}/perk`,{perk:resumed.offers[0]})).json().status).toBe('choosing');
  await request(b,second.cookie,`/expeditions/${run.id}`,undefined,404);
 },120000);
 it('persists Daily checkpoints and verifies all four stages into one ranked, rewarded full run',async()=>{
  const player=await guest(),opened=(await request(a,player.cookie,'/daily/runs',{})).json(),proofs=await generateDailySolutions(opened.course.date);
  let run=opened.run as DailyCourseRun;const expected:number[]=[];
  for(let stage=0;stage<4;stage++){
   const app=stage%2?a:b,hole=opened.course.holes[stage],ticket=(await request(app,player.cookie,'/attempts/start',{holeId:hole.id,version:hole.version,dailyRunId:run.id})).json(),replay=proofs[hole.id];
   if(stage===0){const first=replay.commands[0],partial={...replay,commands:[first],endTick:first.tick+12};await request(a,player.cookie,`/daily/runs/${run.id}/checkpoint`,{ticketId:ticket.ticketId,replay:partial});expect((await request(b,player.cookie,'/attempts/start',{holeId:hole.id,version:hole.version,dailyRunId:run.id})).json()).toEqual({ticketId:ticket.ticketId,resumeReplay:partial});}
   await request(app,player.cookie,`/daily/runs/${run.id}/checkpoint`,{ticketId:ticket.ticketId,replay});clock+=30000;
   const result=(await request(app,player.cookie,'/attempts/finish',{ticketId:ticket.ticketId,replay,idempotencyKey:randomUUID()})).json();expect(result.completed).toBe(true);expected.push(result.strokes);run=result.dailyRun;
   expect(run.stage).toBe(stage+1);expect(result.reward).toMatchObject({xp:stage===3?100:0,coins:stage===3?50:0});
  }
  expect(run).toMatchObject({status:'completed',strokes:expected.reduce((x,y)=>x+y,0)});
  const daily=(await request(b,player.cookie,'/daily')).json();expect(daily.activeRun).toBeNull();expect(daily.myBest).toMatchObject({rank:1,userId:player.id,runId:run.id,strokes:run.strokes});expect(daily.leaderboard).toHaveLength(1);
  const profile=(await request(a,player.cookie,'/collection')).json();expect(profile).toMatchObject({xp:100,coins:50,firstClears:[]});
  expect((await a.context.db.prepare('SELECT COUNT(*) n FROM reward_ledger WHERE user_id=? AND claim_key=?').get(player.id,'daily:daily-'+run.date))!.n).toBe(1);
  expect((await request(b,player.cookie,`/daily/runs/${run.id}`)).json().run).toMatchObject({id:run.id,status:'completed',scores:run.scores});
 },120000);
 it('reads sample brand/provenance surfaces and disables staff fixtures and test payments publicly',async()=>{
  const player=await guest();
  const campaigns=(await request(a,player.cookie,'/campaigns')).json();expect(campaigns).toHaveLength(2);
  for(const campaign of campaigns){const detail=(await request(b,player.cookie,'/campaigns/'+campaign.id)).json();expect(detail.progress).toMatchObject({completed:0,total:3});}
  const styles=(await request(a,player.cookie,'/styles')).json();expect(styles.styles.length).toBeGreaterThanOrEqual(3);expect(styles.ownedIds).toEqual([]);
  for(const style of styles.styles)expect((await request(b,player.cookie,'/styles/'+style.id)).json().id).toBe(style.id);
  const fixtures=(await request(a,player.cookie,'/dev/fixtures')).json();expect(fixtures).toMatchObject({enabled:false,roles:[]});
  await request(a,player.cookie,'/dev/fixtures/staff',{},404);await request(b,player.cookie,'/review-queue',undefined,403);
  await request(a,player.cookie,'/payments/nonexistent/test-complete',{},404);await request(b,'','/payments/test-webhook',{},404);
  expect((await request(a,player.cookie,'/reports')).json()).toEqual([]);expect((await request(b,player.cookie,'/studio')).json()).toMatchObject({organizations:[],campaigns:[],briefs:[],imports:[],paymentMode:'unavailable',verificationMode:'staff-review'});
  expect(errors).toEqual([]);
 },120000);
});
