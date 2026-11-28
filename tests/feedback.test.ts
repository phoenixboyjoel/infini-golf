import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import type {FastifyInstance} from 'fastify';
import {createApp} from '../apps/server/src/app.ts';
import {POSTGRES_SCHEMA} from '../apps/server/src/postgres-schema.ts';

type Actor={id:string;cookie:string};
const payload=(overrides:Record<string,unknown>={})=>({idempotencyKey:randomUUID(),category:'glitch',subject:'A little glitch',message:'The moving rail surprised me.',...overrides});
const cookie=(response:{cookies:{name:string;value:string}[]})=>response.cookies.map(c=>c.name+'='+c.value).join('; ');
const api=(app:FastifyInstance,user:Actor|string,path:string,body?:unknown,method?:'GET'|'POST'|'PATCH',headers:Record<string,string>={})=>app.inject({method:method??(body===undefined?'GET':'POST'),url:'/api'+path,headers:{cookie:typeof user==='string'?user:user.cookie,...headers},...(body===undefined?{}:{payload:body as any})});
async function actor(app:FastifyInstance,role='player',registered=false):Promise<Actor>{
 const response=await app.inject('/api/session');let user={id:response.json().id,cookie:cookie(response)};
 if(registered){const upgraded=await api(app,user,'/account/upgrade',{name:'Feedback Tester',email:`${user.id}@example.test`,password:'Feedback-test-password-923'});expect(upgraded.statusCode,upgraded.body).toBe(200);user.cookie=cookie(upgraded);}
 if(role!=='player')await app.context.db.prepare('UPDATE users SET role=? WHERE id=?').run(role,user.id);
 return user;
}

describe('private feedback APIs and SQLite migration',()=>{
 let app:FastifyInstance,now:number,temp:string|undefined;
 beforeEach(async()=>{now=Date.parse('2026-09-22T12:00:00Z');app=await createApp({dbPath:':memory:',clock:()=>now});});
 afterEach(async()=>{await app.close();if(temp){const directory=resolve(temp);if(dirname(directory)!==resolve(tmpdir())||!basename(directory).startsWith('infini-feedback-test-'))throw Error('Unsafe temporary test path.');await rm(directory,{recursive:true,force:true});temp=undefined;}});

 it('returns a trimmed private receipt, hides other players, and preserves history during account upgrade',async()=>{
  const owner=await actor(app),other=await actor(app),body=payload({subject:'  Sample issue  ',message:'  Please keep this private.  ',courseUrl:'TNACJCY',device:' Desktop Chrome '});
  const submitted=await api(app,owner,'/feedback',body);expect(submitted.statusCode,submitted.body).toBe(200);
  const result=submitted.json();expect(result).toMatchObject({receipt:'Feedback received. You can read replies here.',feedback:{subject:'Sample issue',message:'Please keep this private.',courseUrl:'TNACJCY',device:'Desktop Chrome',status:'new',replies:[]}});expect(result.feedback.author).toBeUndefined();
  expect((await api(app,other,'/feedback/'+result.feedback.id)).statusCode).toBe(404);
  expect((await api(app,other,'/feedback')).json()).toMatchObject({items:[],total:0,page:1,pageSize:20});
  const upgraded=await api(app,owner,'/account/upgrade',{email:'owner@example.test',password:'Feedback-test-password-923',name:'Feedback Owner'});expect(upgraded.statusCode).toBe(200);owner.cookie=cookie(upgraded);
  expect((await api(app,owner,'/feedback')).json().items.map((item:any)=>item.id)).toEqual([result.feedback.id]);
 });

 it('requires a password-backed staff account on every admin route and denies unauthenticated access',async()=>{
  const owner=await actor(app),id=(await api(app,owner,'/feedback',payload())).json().feedback.id;
  for(const path of ['/feedback','/feedback/'+id,'/admin/feedback','/admin/feedback/'+id])expect((await api(app,'',path)).statusCode).toBe(401);
  for(const denied of [owner,await actor(app,'player',true),await actor(app,'reviewer',true),await actor(app,'staff',false)]){
   expect((await api(app,denied,'/admin/feedback')).statusCode).toBe(403);
   expect((await api(app,denied,'/admin/feedback/'+id)).statusCode).toBe(403);
   expect((await api(app,denied,`/admin/feedback/${id}/replies`,{idempotencyKey:randomUUID(),message:'No privilege'})).statusCode).toBe(403);
   expect((await api(app,denied,'/admin/feedback/'+id,{status:'resolved'},'PATCH')).statusCode).toBe(403);
  }
  const staff=await actor(app,'staff',true),allowed=await api(app,staff,'/admin/feedback/'+id);expect(allowed.statusCode).toBe(200);expect(allowed.json().author).toMatchObject({id:owner.id,isGuest:true});expect(allowed.body).not.toContain('password_hash');expect(allowed.body).not.toContain('@example.test');
  await app.context.db.prepare('UPDATE users SET password_hash=NULL WHERE id=?').run(staff.id);expect((await api(app,staff,'/admin/feedback')).statusCode).toBe(403);
 });

 it('stores concurrent matching submissions once, rejects changed retries, and checks retries before quota',async()=>{
  const owner=await actor(app),body=payload();const results=await Promise.all(Array.from({length:3},()=>api(app,owner,'/feedback',body)));
  expect(results.map(r=>r.statusCode)).toEqual([200,200,200]);expect(new Set(results.map(r=>r.json().feedback.id)).size).toBe(1);
  expect((await api(app,owner,'/feedback',{...body,message:'A different issue'})).statusCode).toBe(409);
  for(let n=1;n<5;n++)expect((await api(app,owner,'/feedback',payload())).statusCode).toBe(200);
  expect((await api(app,owner,'/feedback',payload())).statusCode).toBe(429);
  expect((await api(app,owner,'/feedback',body)).statusCode).toBe(200);
  for(let hour=1;hour<=3;hour++){now+=3600001;for(let n=0;n<5;n++)expect((await api(app,owner,'/feedback',payload())).statusCode).toBe(200);}
  now+=3600001;expect((await api(app,owner,'/feedback',payload())).statusCode).toBe(429);expect((await app.context.db.prepare('SELECT COUNT(*) n FROM feedback WHERE user_id=?').get(owner.id))!.n).toBe(20);
  now+=86400001;expect((await api(app,owner,'/feedback',payload())).statusCode).toBe(200);
 });

 it('enforces strict lengths, enums, safe course text, pagination and literal search bounds',async()=>{
  const owner=await actor(app);
  for(const patch of [{category:'payment'},{subject:'  '},{subject:'x'.repeat(121)},{message:' '},{message:'x'.repeat(4001)},{message:'bad\u0000text'},{courseUrl:'javascript:alert(1)'},{courseUrl:'//elsewhere.test/'},{courseUrl:'https://name:secret@example.test'},{courseUrl:'a'.repeat(301)},{device:'x'.repeat(301)},{status:'resolved'},{userId:owner.id}])expect((await api(app,owner,'/feedback',payload(patch))).statusCode,JSON.stringify(patch).slice(0,70)).toBe(400);
  for(const courseUrl of ['/h/hello-cup?v=2','https://infini.golf/TNACJCY','TNACJCY'])expect((await api(app,owner,'/feedback',payload({courseUrl}))).statusCode).toBe(200);
  for(const query of ['page=0','page=10001','pageSize=51','page=1.2','unexpected=true'])expect((await api(app,owner,'/feedback?'+query)).statusCode).toBe(400);
  const staff=await actor(app,'staff',true);for(const query of ['q='+('x'.repeat(101)),'category=secret','status=hidden'])expect((await api(app,staff,'/admin/feedback?'+query)).statusCode).toBe(400);
 });

 it('applies ownership and filters before pagination with stable literal case-insensitive search',async()=>{
  const owner=await actor(app),other=await actor(app),staff=await actor(app,'staff',true),ids:string[]=[];
  for(let i=0;i<5;i++){now++;ids.push((await api(app,owner,'/feedback',payload({category:i%2?'idea':'glitch',subject:i===2?'100% FUN_idea':`Issue number ${i}`}))).json().feedback.id);}
  for(let i=0;i<5;i++){now++;await api(app,other,'/feedback',payload({subject:'Different player issue'}));}
  const first=(await api(app,owner,'/feedback?pageSize=2')).json(),second=(await api(app,owner,'/feedback?pageSize=2&page=2')).json();expect(first).toMatchObject({total:5,page:1,pageSize:2});expect(first.items.map((i:any)=>i.id)).toEqual(ids.slice(3).reverse());expect(second.items.map((i:any)=>i.id)).toEqual(ids.slice(1,3).reverse());expect(first.items.every((i:any)=>!i.author)).toBe(true);
  const searched=(await api(app,staff,'/admin/feedback?q='+encodeURIComponent('% FUN_'))).json();expect(searched.total).toBe(1);expect(searched.items[0].id).toBe(ids[2]);
  expect((await api(app,staff,'/admin/feedback?q='+encodeURIComponent("%' OR 1=1 --"))).json().total).toBe(0);
  await api(app,staff,'/admin/feedback/'+ids[1],{status:'planned'},'PATCH');const filtered=(await api(app,staff,'/admin/feedback?category=idea&status=planned&pageSize=1')).json();expect(filtered.total).toBe(1);expect(filtered.items[0].id).toBe(ids[1]);
 });

 it('commits replies and status with audits once and rolls back a reply when its audit fails',async()=>{
  const owner=await actor(app),staff=await actor(app,'staff',true),id=(await api(app,owner,'/feedback',payload())).json().feedback.id,body={idempotencyKey:randomUUID(),message:'  Thanks. A fix is planned.  '};now+=1000;
  const replies=await Promise.all([api(app,staff,`/admin/feedback/${id}/replies`,body),api(app,staff,`/admin/feedback/${id}/replies`,body)]);expect(replies.map(r=>r.statusCode)).toEqual([200,200]);expect(replies[0].json().replies).toHaveLength(1);expect(replies[0].json().replies[0].message).toBe('Thanks. A fix is planned.');
  expect((await api(app,staff,`/admin/feedback/${id}/replies`,{...body,message:'Changed'})).statusCode).toBe(409);
  for(let i=0;i<2;i++)expect((await api(app,staff,'/admin/feedback/'+id,{status:'reviewing'},'PATCH')).statusCode).toBe(200);
  const own=(await api(app,owner,'/feedback/'+id)).json();expect(own.status).toBe('reviewing');expect(own.replies).toHaveLength(1);expect(own.author).toBeUndefined();expect(own.updatedAt).toBe(new Date(now).toISOString());
  expect((await app.context.db.prepare('SELECT COUNT(*) n FROM audit WHERE action=? AND target_id=?').get('feedback_replied',id))!.n).toBe(1);expect((await app.context.db.prepare('SELECT COUNT(*) n FROM audit WHERE action=? AND target_id=?').get('feedback_status_changed',id))!.n).toBe(1);
  const audit=app.context.audit;app.context.audit=async()=>{throw Error('Deliberate audit storage failure');};now+=1000;
  try{expect((await api(app,staff,`/admin/feedback/${id}/replies`,{idempotencyKey:randomUUID(),message:'Must roll back'})).statusCode).toBe(500);}finally{app.context.audit=audit;}
  const retained=(await api(app,owner,'/feedback/'+id)).json();expect(retained.replies).toHaveLength(1);expect(retained.updatedAt).toBe(own.updatedAt);
 });

 it('keeps feedback responses private and rejects cross-origin writes',async()=>{
  const owner=await actor(app),staff=await actor(app,'staff',true),response=await api(app,owner,'/feedback',payload()),id=response.json().feedback.id;
  for(const [user,path] of [[owner,'/feedback'],[owner,'/feedback/'+id],[staff,'/admin/feedback'],[staff,'/admin/feedback/'+id]] as const){const read=await api(app,user,path);expect(read.headers['cache-control']).toContain('no-store');}
  expect(response.headers['cache-control']).toContain('no-store');
  expect((await api(app,owner,'/feedback',payload(),undefined,{origin:'https://attacker.example'})).statusCode).toBe(403);
  expect((await api(app,staff,'/admin/feedback/'+id,{status:'resolved'},'PATCH',{'sec-fetch-site':'cross-site'})).statusCode).toBe(403);
 });

 it('upgrades a populated version-five SQLite database without changing old rows and reopens feedback',async()=>{
  await app.close();temp=await mkdtemp(join(tmpdir(),'infini-feedback-test-'));const path=join(temp,'isolated.sqlite');app=await createApp({dbPath:path,clock:()=>now});const owner=await actor(app);
  await app.context.db.prepare('UPDATE users SET xp=150,coins=25 WHERE id=?').run(owner.id);const before=await app.context.db.prepare('SELECT * FROM holes WHERE id=? AND version=1').get('hello-cup');await app.close();
  // Reconstruct the actual previous schema in this disposable file only.
  const old=new DatabaseSync(path);old.exec('DROP TABLE saved_courses; DROP TABLE club_reports; DROP TABLE club_messages; DROP TABLE club_presence; DROP TABLE club_mutes; DROP TABLE club_restrictions; DROP TABLE feedback_replies; DROP TABLE feedback; DELETE FROM migrations WHERE version>=6;');old.close();
  app=await createApp({dbPath:path,clock:()=>now});expect((await api(app,owner,'/session')).json()).toMatchObject({id:owner.id,xp:150,coins:25});expect(await app.context.db.prepare('SELECT * FROM holes WHERE id=? AND version=1').get('hello-cup')).toEqual(before);expect((await app.context.db.prepare('SELECT MAX(version) version FROM migrations').get())!.version).toBe(8);
  const id=(await api(app,owner,'/feedback',payload())).json().feedback.id;await app.close();app=await createApp({dbPath:path,clock:()=>now});expect((await api(app,owner,'/feedback/'+id)).statusCode).toBe(200);expect((await api(app,owner,'/feedback')).json().total).toBe(1);
 });
});

if(process.env.INFINI_TEST_CLOUD==='1')process.loadEnvFile('.env.cloud-validation');
const cloudUrl=process.env.TEST_DATABASE_URL||(process.env.INFINI_TEST_CLOUD==='1'?process.env.DATABASE_URL_UNPOOLED:undefined);
describe.skipIf(!cloudUrl)('actual PostgreSQL feedback migration and cross-pool persistence',()=>{
 let admin:Pool,a:FastifyInstance,b:FastifyInstance,url:string;const schema='infini_test_'+randomUUID().replaceAll('-','');
 const frozen='{"title":"Existing frozen feedback migration proof","par":3}';
 beforeAll(async()=>{
  const direct=new URL(cloudUrl!);direct.hostname=direct.hostname.replace('-pooler.','.');direct.searchParams.set('sslmode','verify-full');admin=new Pool({connectionString:direct.toString(),max:1});await admin.query(`CREATE SCHEMA ${schema}`);
  const scoped=new URL(direct);scoped.searchParams.set('options',`-c search_path=${schema}`);url=scoped.toString();const old=new Pool({connectionString:url,max:1});
  try{await old.query(POSTGRES_SCHEMA);await old.query('CREATE TABLE infini_schema_migrations(version BIGINT PRIMARY KEY,applied_at TEXT NOT NULL)');await old.query("INSERT INTO infini_schema_migrations(version,applied_at) VALUES(1,'before-feedback')");await old.query("INSERT INTO users(id,name,xp,coins,created_at) VALUES('preserved-owner','Prior player',150,25,'before-feedback')");await old.query("INSERT INTO holes(id,version,hash,json,creator_id,created_at) VALUES('preserved-hole',1,'prior-hash',$1,'preserved-owner','before-feedback')",[frozen]);}finally{await old.end();}
  [a,b]=await Promise.all([createApp({databaseUrl:url}),createApp({databaseUrl:url})]);
 },120000);
 afterAll(async()=>{await Promise.all([a?.close(),b?.close()]);if(admin){if(!/^infini_test_[a-f0-9]{32}$/.test(schema))throw Error('Unsafe disposable schema name.');await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}},30000);

 it('increments the old cloud schema once and preserves profiles and immutable bytes',async()=>{
  expect(await a.context.db.prepare('SELECT xp,coins FROM users WHERE id=?').get('preserved-owner')).toEqual({xp:150,coins:25});expect((await a.context.db.prepare('SELECT json FROM holes WHERE id=?').get('preserved-hole'))!.json).toBe(frozen);
  expect((await a.context.db.prepare('SELECT MAX(version) version FROM migrations').get())!.version).toBe(8);expect((await a.context.db.prepare('SELECT COUNT(*) n FROM infini_schema_migrations WHERE version=2').get())!.n).toBe(1);
 });
 it('shares private receipts, idempotent staff replies and literal filtered pages across pools and reopen',async()=>{
  const owner=await actor(a),other=await actor(b),staff=await actor(a,'staff',true),body=payload({subject:'100% cloud_question',courseUrl:'TNACJCY'});
  const submitted=await Promise.all([api(a,owner,'/feedback',body),api(b,owner,'/feedback',body)]);expect(submitted.map(r=>r.statusCode),submitted.map(r=>r.body).join('\n')).toEqual([200,200]);const id=submitted[0].json().feedback.id;expect(submitted[1].json().feedback.id).toBe(id);expect((await api(b,other,'/feedback/'+id)).statusCode).toBe(404);expect((await api(b,owner,'/admin/feedback')).statusCode).toBe(403);
  const reply={idempotencyKey:randomUUID(),message:'This is safely stored.'},answers=await Promise.all([api(a,staff,`/admin/feedback/${id}/replies`,reply),api(b,staff,`/admin/feedback/${id}/replies`,reply)]);expect(answers.map(r=>r.statusCode),answers.map(r=>r.body).join('\n')).toEqual([200,200]);expect(answers[0].json().replies).toHaveLength(1);
  const changed=await api(b,staff,'/admin/feedback/'+id,{status:'resolved'},'PATCH');expect(changed.statusCode,changed.body).toBe(200);const filtered=await api(a,staff,'/admin/feedback?status=resolved&q='+encodeURIComponent('% cloud_'));expect(filtered.statusCode,filtered.body).toBe(200);expect(filtered.json()).toMatchObject({total:1,page:1,pageSize:20});
  await a.close();a=await createApp({databaseUrl:url});const retained=await api(a,owner,'/feedback/'+id);expect(retained.statusCode,retained.body).toBe(200);expect(retained.json()).toMatchObject({status:'resolved',replies:[{message:'This is safely stored.'}]});expect(retained.json().author).toBeUndefined();expect((await a.context.db.prepare('SELECT COUNT(*) n FROM audit WHERE action=? AND target_id=?').get('feedback_replied',id))!.n).toBe(1);
 },120000);
});
