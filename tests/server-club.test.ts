import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Pool} from 'pg';
import type {FastifyInstance} from 'fastify';
import {createApp} from '../apps/server/src/app.ts';
import {hash} from '../apps/server/src/context.ts';
import {transaction} from '../apps/server/src/db.ts';
import {POSTGRES_SCHEMA,POSTGRES_FEEDBACK_SCHEMA} from '../apps/server/src/postgres-schema.ts';

type Actor={id:string;cookie:string};
const cookieOf=(response:any)=>response.cookies.filter((c:any)=>c.name==='cg_session').map((c:any)=>c.name+'='+c.value).join('; ');
const api=(app:FastifyInstance,actor:Actor|string,path:string,body?:unknown,method?:'GET'|'POST'|'DELETE'|'PATCH',headers:Record<string,string>={})=>app.inject({method:method??(body===undefined?'GET':'POST'),url:'/api'+path,headers:{cookie:typeof actor==='string'?actor:actor.cookie,...headers},...(body===undefined?{}:{payload:body as any})});
const message=(text='Hello from the clubhouse',key:string=randomUUID())=>({idempotencyKey:key,message:text});
async function actor(app:FastifyInstance,registered=true,role='player'):Promise<Actor>{
  const guest=await app.inject('/api/session');expect(guest.statusCode).toBe(200);const result={id:guest.json().id,cookie:cookieOf(guest)};
  if(registered){const response=await api(app,result,'/account/upgrade',{name:'Club '+result.id.slice(0,5),email:result.id+'@example.test',password:'Isolated-club-test-password-9271'});expect(response.statusCode,response.body).toBe(200);result.cookie=cookieOf(response);}
  if(role!=='player')await app.context.db.prepare('UPDATE users SET role=? WHERE id=?').run(role,result.id);
  return result;
}
async function storedUser(app:FastifyInstance,name='Fixture player'){
  const id=randomUUID();await app.context.db.prepare('INSERT INTO users(id,name,email,password_hash,created_at) VALUES(?,?,?,?,?)').run(id,name,id+'@example.test','isolated-fixture-hash',app.context.now());return id;
}
async function storedMessage(app:FastifyInstance,userId:string,text:string,createdAt=app.context.now()){
  const id=randomUUID();await app.context.db.prepare('INSERT INTO club_messages(id,user_id,author_name,idempotency_key,request_hash,message,created_at) VALUES(?,?,?,?,?,?,?)').run(id,userId,'Fixture author',id,hash(text),text,createdAt);return id;
}

describe('Infinigolf Club durable permissions and moderation',()=>{
  let app:FastifyInstance,now:number,temp:string|undefined;
  beforeEach(async()=>{now=Date.parse('2026-09-23T12:00:00Z');app=await createApp({dbPath:':memory:',clock:()=>now});});
  afterEach(async()=>{await app.close();if(temp){const directory=resolve(temp);if(dirname(directory)!==resolve(tmpdir())||!basename(directory).startsWith('infini-club-test-'))throw Error('Unsafe temporary Club test path.');await rm(directory,{recursive:true,force:true});temp=undefined;}});

  it('lets guest sessions read but requires registered accounts for all participation and registered staff for moderation',async()=>{
    const guest=await actor(app,false),player=await actor(app),staff=await actor(app,true,'staff'),guestStaff=await actor(app,false,'staff'),reviewer=await actor(app,true,'reviewer');
    expect((await api(app,'','/club')).statusCode).toBe(401);
    expect((await api(app,guest,'/club')).json()).toMatchObject({messages:[],people:[],muted:[],canPost:false,restrictedUntil:null});
    const sent=await api(app,player,'/club/messages',message());expect(sent.statusCode).toBe(200);const id=sent.json().id;
    for(const user of [guest,guestStaff]){
      for(const [path,body,method] of [['/club/messages',message(),'POST'],['/club/presence',{},'POST'],['/club/presence',undefined,'DELETE'],['/club/mutes',{userId:player.id,muted:true},'POST'],['/club/reports',{messageId:id,reason:'spam'},'POST'],['/club/messages/'+id,undefined,'DELETE']] as const)expect((await api(app,user,path,body,method)).statusCode,path).toBe(403);
    }
    for(const user of [guest,player,reviewer,guestStaff]){
      expect((await api(app,user,'/admin/club')).statusCode).toBe(403);
      expect((await api(app,user,'/admin/club/reports/'+randomUUID(),{status:'resolved'},'PATCH')).statusCode).toBe(403);
      expect((await api(app,user,'/admin/club/restrictions',{userId:player.id,hours:24,reason:'Test restriction'})).statusCode).toBe(403);
    }
    expect((await api(app,staff,'/admin/club')).statusCode).toBe(200);
    await app.context.db.prepare('UPDATE users SET password_hash=NULL WHERE id=?').run(staff.id);
    expect((await api(app,staff,'/admin/club')).statusCode).toBe(403);
  });

  it('validates plain text and derives identity from the session without exposing private account fields',async()=>{
    const user=await actor(app),guest=await actor(app,false);
    for(const body of [message(' '),message('x'.repeat(501)),message('bad\u0000text'),message('bad\u0085text'),message('spoof\u202ename'),{...message(),userId:guest.id},{...message(),author:{id:guest.id,name:'Staff'}},{...message(),idempotencyKey:'short'}])expect((await api(app,user,'/club/messages',body)).statusCode).toBe(400);
    const sent=await api(app,user,'/club/messages',message('  <b>Hello</b>\nSecond line  '));expect(sent.statusCode).toBe(200);expect(sent.json()).toMatchObject({author:{id:user.id},message:'<b>Hello</b>\nSecond line'});
    const feed=await api(app,guest,'/club');expect(feed.json().messages).toHaveLength(1);expect(feed.body).not.toMatch(/password_hash|email|role|idempotency|request_hash/);expect(feed.headers['cache-control']).toContain('no-store');expect(sent.headers['cache-control']).toContain('no-store');
    expect((await api(app,user,'/club/messages',message(),undefined,{origin:'https://attacker.example'})).statusCode).toBe(403);
    expect((await api(app,user,'/club/messages/'+sent.json().id,undefined,'DELETE',{'sec-fetch-site':'cross-site'})).statusCode).toBe(403);
  });

  it('rejects stale tab identities before reading personalized data or posting under another account',async()=>{
    const first=await actor(app),second=await actor(app),headers={'x-club-viewer':first.id};
    expect((await api(app,first,'/club',undefined,'GET',headers)).json().viewerId).toBe(first.id);
    const stale=await api(app,second,'/club',undefined,'GET',headers);expect(stale.statusCode).toBe(409);expect(stale.json().error).toBe('Your account changed. Reload the Club before continuing.');
    expect((await api(app,second,'/club/messages',message(),undefined,headers)).statusCode).toBe(409);
    expect((await api(app,second,'/club/presence',{},undefined,headers)).statusCode).toBe(409);
    expect((await app.context.db.prepare('SELECT COUNT(*) total FROM club_messages').get())!.total).toBe(0);
    expect((await api(app,second,'/club/messages',message(),undefined,{'x-club-viewer':second.id})).statusCode).toBe(200);
  });

  it('serializes matching and different retries, enforces durable rate boundaries, and never bypasses limits by deleting',async()=>{
    const user=await actor(app),body=message();const replies=await Promise.all([api(app,user,'/club/messages',body),api(app,user,'/club/messages',body),api(app,user,'/club/messages',message('Competing message'))]);
    expect(replies.map(r=>r.statusCode)).toEqual([200,200,429]);expect(replies[0].json().id).toBe(replies[1].json().id);
    expect((await api(app,user,'/club/messages',{...body,message:'Changed retry'})).statusCode).toBe(409);
    const id=replies[0].json().id;await api(app,user,'/club/messages/'+id,undefined,'DELETE');
    expect((await api(app,user,'/club/messages',body)).statusCode).toBe(410);
    now+=2999;expect((await api(app,user,'/club/messages',message())).statusCode).toBe(429);
    now++;expect((await api(app,user,'/club/messages',message())).statusCode).toBe(200);
    for(let n=0;n<18;n++){now+=3000;expect((await api(app,user,'/club/messages',message())).statusCode).toBe(200);}
    expect((await app.context.db.prepare('SELECT COUNT(*) total FROM club_messages WHERE user_id=?').get(user.id))!.total).toBe(20);
    now+=2999;expect((await api(app,user,'/club/messages',message())).statusCode).toBe(429);
    now++;expect((await api(app,user,'/club/messages',message())).statusCode).toBe(200);
  });

  it('filters removals and personal mutes before the latest-eighty limit, returning chronological public messages',async()=>{
    const reader=await actor(app),author=await actor(app),muted=await actor(app),expected:string[]=[];
    await transaction(app.context.db,async()=>{
      for(let i=0;i<85;i++)expected.push(await storedMessage(app,author.id,'Visible '+i,new Date(now-100000+i*1000).toISOString()));
      for(let i=0;i<90;i++)await storedMessage(app,muted.id,'Muted '+i,new Date(now+i).toISOString());
    });
    expect((await api(app,reader,'/club/mutes',{userId:muted.id,muted:true})).statusCode).toBe(200);
    const feed=(await api(app,reader,'/club')).json();expect(feed.messages.map((m:any)=>m.id)).toEqual(expected.slice(5));expect(feed.muted).toEqual([{id:muted.id,name:'Club '+muted.id.slice(0,5)}]);
    await api(app,author,'/club/messages/'+expected.at(-1),undefined,'DELETE');
    expect((await api(app,reader,'/club')).json().messages.map((m:any)=>m.id)).toEqual(expected.slice(4,-1));
    expect((await api(app,author,'/club')).json().messages.some((m:any)=>m.author.id===muted.id)).toBe(true);
    await api(app,reader,'/club/mutes',{userId:muted.id,muted:false});expect((await api(app,reader,'/club')).json().muted).toEqual([]);
  });

  it('shows only thirty recent registered, unmuted people and handles explicit exit and ninety-second expiry',async()=>{
    const reader=await actor(app),guest=await actor(app,false),ids:string[]=[];
    await transaction(app.context.db,async()=>{for(let i=0;i<33;i++){const id=await storedUser(app,'Present '+i);ids.push(id);await app.context.db.prepare('INSERT INTO club_presence(user_id,last_seen) VALUES(?,?)').run(id,new Date(now-i).toISOString());}});
    await app.context.db.prepare('INSERT INTO club_presence(user_id,last_seen) VALUES(?,?)').run(guest.id,app.context.now());
    await api(app,reader,'/club/mutes',{userId:ids[0],muted:true});const feed=(await api(app,reader,'/club')).json();expect(feed.people.map((p:any)=>p.id)).toEqual(ids.slice(1,31));
    expect((await api(app,reader,'/club/presence',{userId:guest.id})).statusCode).toBe(400);
    expect((await api(app,reader,'/club/presence',{})).statusCode).toBe(200);expect((await api(app,reader,'/club')).json().people.some((p:any)=>p.id===reader.id)).toBe(true);
    await api(app,reader,'/club/presence',undefined,'DELETE');expect((await api(app,reader,'/club')).json().people.some((p:any)=>p.id===reader.id)).toBe(false);
    now+=90000;expect((await api(app,reader,'/club')).json().people).toEqual([]);
  });

  it('bounds personal mutes transactionally at one hundred while keeping retries and unmute usable',async()=>{
    const reader=await actor(app),ids:string[]=[];await transaction(app.context.db,async()=>{for(let i=0;i<101;i++){const id=await storedUser(app);ids.push(id);if(i<99)await app.context.db.prepare('INSERT INTO club_mutes(user_id,muted_id,created_at) VALUES(?,?,?)').run(reader.id,id,app.context.now());}});
    const results=await Promise.all(ids.slice(99).map(userId=>api(app,reader,'/club/mutes',{userId,muted:true})));expect(results.map(r=>r.statusCode).sort()).toEqual([200,429]);
    expect((await api(app,reader,'/club/mutes',{userId:ids[0],muted:true})).statusCode).toBe(200);
    expect((await api(app,reader,'/club/mutes',{userId:reader.id,muted:true})).statusCode).toBe(400);
    expect((await api(app,reader,'/club/mutes',{userId:randomUUID(),muted:true})).statusCode).toBe(404);
    await api(app,reader,'/club/mutes',{userId:ids[0],muted:false});expect((await api(app,reader,'/club/mutes',{userId:ids[100],muted:true})).statusCode).toBe(200);expect((await api(app,reader,'/club')).json().muted).toHaveLength(100);
  });

  it('deduplicates reports before durable minute/day quotas and bounds staff pagination',async()=>{
    const reporter=await actor(app),author=await actor(app),staff=await actor(app,true,'staff'),ids:string[]=[];
    for(let i=0;i<21;i++)ids.push(await storedMessage(app,author.id,'Report fixture '+i));
    const body={messageId:ids[0],reason:'spam'},same=await Promise.all([api(app,reporter,'/club/reports',body),api(app,reporter,'/club/reports',body)]);expect(same.map(r=>r.statusCode)).toEqual([200,200]);
    expect((await api(app,reporter,'/club/reports',{...body,reason:'other'})).statusCode).toBe(409);
    for(let i=1;i<20;i++){if(i%5===0)now+=60001;expect((await api(app,reporter,'/club/reports',{messageId:ids[i],reason:'spam'})).statusCode).toBe(200);if(i%5===4)expect((await api(app,reporter,'/club/reports',{messageId:ids[i+1],reason:'spam'})).statusCode).toBe(429);}
    now+=60001;expect((await api(app,reporter,'/club/reports',{messageId:ids[20],reason:'spam'})).statusCode).toBe(429);expect((await api(app,reporter,'/club/reports',body)).statusCode).toBe(200);
    const page=(await api(app,staff,'/admin/club')).json();expect(page).toMatchObject({total:20,page:1,pageSize:20});expect(page.reports).toHaveLength(20);expect((await api(app,staff,'/admin/club?page=2')).json().reports).toEqual([]);
    for(const query of ['page=0','page=1.2','page=10001','status=secret','pageSize=500'])expect((await api(app,staff,'/admin/club?'+query)).statusCode).toBe(400);
  });

  it('enforces owner/staff removals and preserves only staff-visible report snapshots with transactional audits',async()=>{
    const author=await actor(app),reporter=await actor(app),staff=await actor(app,true,'staff'),sent=(await api(app,author,'/club/messages',message('Private moderation evidence'))).json();
    await api(app,reporter,'/club/reports',{messageId:sent.id,reason:'harassment'});const report=(await api(app,staff,'/admin/club')).json().reports[0];
    expect((await api(app,reporter,'/club/messages/'+sent.id,undefined,'DELETE')).statusCode).toBe(403);
    const audit=app.context.audit;app.context.audit=async()=>{throw Error('Audit failure');};try{expect((await api(app,staff,'/club/messages/'+sent.id,undefined,'DELETE')).statusCode).toBe(500);}finally{app.context.audit=audit;}
    expect((await api(app,author,'/club')).json().messages).toHaveLength(1);
    for(let i=0;i<2;i++)expect((await api(app,staff,'/club/messages/'+sent.id,undefined,'DELETE')).statusCode).toBe(200);
    expect((await api(app,reporter,'/club')).body).not.toContain('Private moderation evidence');
    const retained=(await api(app,staff,'/admin/club')).json().reports[0];expect(retained).toMatchObject({removed:true,message:sent,reporter:{id:reporter.id}});
    for(let i=0;i<2;i++)expect((await api(app,staff,'/admin/club/reports/'+report.id,{status:'resolved'},'PATCH')).statusCode).toBe(200);
    expect((await api(app,staff,'/admin/club')).json().total).toBe(0);expect((await api(app,staff,'/admin/club?status=resolved')).json().total).toBe(1);
    expect((await app.context.db.prepare('SELECT COUNT(*) total FROM audit WHERE action=?').get('club_message_removed'))!.total).toBe(1);expect((await app.context.db.prepare('SELECT COUNT(*) total FROM audit WHERE action=?').get('club_report_status_changed'))!.total).toBe(1);
    await api(app,staff,'/admin/club/reports/'+report.id,{status:'open'},'PATCH');expect((await api(app,staff,'/admin/club')).json().total).toBe(1);
  });

  it('restricts posting/presence until the exact deadline while retaining safety tools and audited lifting',async()=>{
    const user=await actor(app),other=await actor(app),staff=await actor(app,true,'staff'),own=(await api(app,user,'/club/messages',message())).json(),foreign=(await api(app,other,'/club/messages',message('Other player'))).json();
    await api(app,user,'/club/presence',{});const start=now;
    expect((await api(app,staff,'/admin/club/restrictions',{userId:user.id,hours:24,reason:'  Repeated spam  '})).statusCode).toBe(200);
    expect((await api(app,user,'/club')).json()).toMatchObject({canPost:false,restrictedUntil:new Date(start+86400000).toISOString()});expect((await api(app,other,'/club')).json().people).toEqual([]);
    expect((await api(app,user,'/club/messages',message())).statusCode).toBe(403);expect((await api(app,user,'/club/presence',{})).statusCode).toBe(403);
    expect((await api(app,user,'/club/mutes',{userId:other.id,muted:true})).statusCode).toBe(200);expect((await api(app,user,'/club/reports',{messageId:foreign.id,reason:'other'})).statusCode).toBe(200);expect((await api(app,user,'/club/messages/'+own.id,undefined,'DELETE')).statusCode).toBe(200);
    expect((await api(app,staff,'/admin/club')).json().restrictions).toMatchObject([{user:{id:user.id},reason:'Repeated spam'}]);
    now=start+86400000;expect((await api(app,user,'/club')).json()).toMatchObject({canPost:true,restrictedUntil:null});expect((await api(app,user,'/club/messages',message())).statusCode).toBe(200);
    await api(app,staff,'/admin/club/restrictions',{userId:user.id,hours:168,reason:'Another restriction'});await api(app,staff,'/admin/club/restrictions',{userId:user.id,hours:0,reason:'Reviewed and lifted'});expect((await api(app,user,'/club')).json().canPost).toBe(true);expect((await api(app,staff,'/admin/club')).json().restrictions).toEqual([]);
    expect((await app.context.db.prepare('SELECT COUNT(*) total FROM audit WHERE action=?').get('club_restriction_lifted'))!.total).toBe(1);
    for(const patch of [{hours:1,reason:'x'},{hours:24,reason:' '},{hours:24,reason:'x'.repeat(301)}])expect((await api(app,staff,'/admin/club/restrictions',{userId:user.id,...patch})).statusCode).toBe(400);
  });

  it('migrates a populated SQLite schema six without changing old rows and durably reopens Club messages',async()=>{
    await app.close();temp=await mkdtemp(join(tmpdir(),'infini-club-test-'));const path=join(temp,'isolated.sqlite');app=await createApp({dbPath:path,clock:()=>now});const user=await actor(app);
    const feedback=await api(app,user,'/feedback',{idempotencyKey:randomUUID(),category:'idea',subject:'Preserve my feedback',message:'An earlier message'});expect(feedback.statusCode).toBe(200);
    const beforeUser=await app.context.db.prepare('SELECT * FROM users WHERE id=?').get(user.id),beforeHole=await app.context.db.prepare('SELECT * FROM holes WHERE id=? AND version=1').get('hello-cup'),beforeFeedback=await app.context.db.prepare('SELECT * FROM feedback WHERE id=?').get(feedback.json().feedback.id);await app.close();
    const old=new DatabaseSync(path);old.exec('DROP TABLE saved_courses; DROP TABLE club_reports; DROP TABLE club_presence; DROP TABLE club_mutes; DROP TABLE club_restrictions; DROP TABLE club_messages; DELETE FROM migrations WHERE version>=7;');old.close();
    app=await createApp({dbPath:path,clock:()=>now});expect((await app.context.db.prepare('SELECT MAX(version) version FROM migrations').get())!.version).toBe(8);expect(await app.context.db.prepare('SELECT * FROM users WHERE id=?').get(user.id)).toEqual(beforeUser);expect(await app.context.db.prepare('SELECT * FROM holes WHERE id=? AND version=1').get('hello-cup')).toEqual(beforeHole);expect(await app.context.db.prepare('SELECT * FROM feedback WHERE id=?').get(feedback.json().feedback.id)).toEqual(beforeFeedback);
    const sent=(await api(app,user,'/club/messages',message())).json();await app.close();app=await createApp({dbPath:path,clock:()=>now});expect((await api(app,user,'/club')).json().messages).toEqual([sent]);
  });
});

if(process.env.INFINI_TEST_CLOUD==='1')process.loadEnvFile('.env.cloud-validation');
const cloudUrl=process.env.TEST_DATABASE_URL||(process.env.INFINI_TEST_CLOUD==='1'?process.env.DATABASE_URL_UNPOOLED:undefined);
describe.skipIf(!cloudUrl)('actual PostgreSQL Club migration and independent-instance safety',()=>{
  let admin:Pool,a:FastifyInstance,b:FastifyInstance,url:string;let now=Date.parse('2026-09-23T12:00:00Z');
  const schema='infini_test_'+randomUUID().replaceAll('-',''),options=()=>({databaseUrl:url,clock:()=>now});
  beforeAll(async()=>{
    const direct=new URL(cloudUrl!);direct.hostname=direct.hostname.replace('-pooler.','.');direct.searchParams.set('sslmode','verify-full');admin=new Pool({connectionString:direct.toString(),max:1});await admin.query(`CREATE SCHEMA ${schema}`);
    const scoped=new URL(direct);scoped.searchParams.set('options',`-c search_path=${schema}`);url=scoped.toString();const prior=new Pool({connectionString:url,max:1});
    try{await prior.query(POSTGRES_SCHEMA);await prior.query(POSTGRES_FEEDBACK_SCHEMA);await prior.query('CREATE TABLE infini_schema_migrations(version BIGINT PRIMARY KEY,applied_at TEXT NOT NULL)');await prior.query("INSERT INTO infini_schema_migrations(version,applied_at) VALUES(1,'before-club'),(2,'before-club')");await prior.query("INSERT INTO users(id,name,xp,coins,created_at) VALUES('preserved-user','Prior member',150,25,'before-club')");await prior.query("INSERT INTO feedback(id,user_id,idempotency_key,request_hash,category,subject,message,status,created_at,updated_at) VALUES('preserved-feedback','preserved-user','old-feedback','old-hash','idea','Prior feedback','Keep my earlier feedback','new','before-club','before-club')");}finally{await prior.end();}
    [a,b]=await Promise.all([createApp(options()),createApp(options())]);
  },120000);
  afterAll(async()=>{await Promise.all([a?.close(),b?.close()]);if(admin){if(!/^infini_test_[a-f0-9]{32}$/.test(schema))throw Error('Unsafe disposable Club schema.');await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}},30000);
  it('applies one incremental migration after schema six while preserving old accounts and feedback',async()=>{
    expect(await a.context.db.prepare('SELECT xp,coins FROM users WHERE id=?').get('preserved-user')).toEqual({xp:150,coins:25});expect((await a.context.db.prepare('SELECT message FROM feedback WHERE id=?').get('preserved-feedback'))!.message).toBe('Keep my earlier feedback');expect((await a.context.db.prepare('SELECT MAX(version) version FROM migrations').get())!.version).toBe(8);expect((await a.context.db.prepare('SELECT COUNT(*) total FROM infini_schema_migrations WHERE version=3').get())!.total).toBe(1);
  });
  it('shares one retry-safe message, rate budget, mutes, reports and audited restrictions across pools and restart',async()=>{
    const owner=await actor(a),reader=await actor(b),staff=await actor(a,true,'staff'),body=message('Cloud Club message');
    const replies=await Promise.all([api(a,owner,'/club/messages',body),api(b,owner,'/club/messages',body)]);expect(replies.map(r=>r.statusCode),replies.map(r=>r.body).join('\n')).toEqual([200,200]);const sent=replies[0].json();expect(replies[1].json()).toEqual(sent);
    expect((await api(b,owner,'/club/messages',message('Too soon'))).statusCode).toBe(429);expect((await api(b,reader,'/club')).json().messages).toEqual([sent]);
    await api(a,owner,'/club/presence',{});expect((await api(b,reader,'/club')).json().people).toContainEqual({id:owner.id,name:sent.author.name});
    await api(b,reader,'/club/mutes',{userId:owner.id,muted:true});expect((await api(a,reader,'/club')).json()).toMatchObject({messages:[],people:[]});
    const report={messageId:sent.id,reason:'spam'};expect((await Promise.all([api(a,reader,'/club/reports',report),api(b,reader,'/club/reports',report)])).map(r=>r.statusCode)).toEqual([200,200]);
    const queue=(await api(a,staff,'/admin/club')).json();expect(queue.total).toBe(1);expect(queue.reports[0].message).toEqual(sent);
    expect((await api(b,staff,'/admin/club/restrictions',{userId:owner.id,hours:24,reason:'Cloud moderation'})).statusCode).toBe(200);expect((await api(a,owner,'/club/messages',message())).statusCode).toBe(403);expect((await api(a,owner,'/club')).json().canPost).toBe(false);
    await api(b,staff,'/club/messages/'+sent.id,undefined,'DELETE');await api(a,staff,'/admin/club/reports/'+queue.reports[0].id,{status:'resolved'},'PATCH');
    await a.close();a=await createApp(options());const reopened=(await api(a,staff,'/admin/club?status=resolved')).json();expect(reopened).toMatchObject({total:1,reports:[{removed:true,message:sent}],restrictions:[{user:{id:owner.id}}]});expect((await api(a,owner,'/club/messages',body)).statusCode).toBe(410);
    expect((await a.context.db.prepare('SELECT COUNT(*) total FROM club_messages WHERE user_id=?').get(owner.id))!.total).toBe(1);expect((await a.context.db.prepare('SELECT COUNT(*) total FROM audit WHERE action=?').get('club_message_removed'))!.total).toBe(1);
    now+=86400000;expect((await api(b,owner,'/club')).json().canPost).toBe(true);
  },120000);
});
