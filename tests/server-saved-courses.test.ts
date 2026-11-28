import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Pool} from 'pg';
import type {FastifyInstance} from 'fastify';
import type {SavedCoursesPage,SavedCourseTarget} from '@infini-golf/shared';
import {createApp} from '../apps/server/src/app.ts';
import {hash} from '../apps/server/src/context.ts';
import {transaction} from '../apps/server/src/db.ts';
import {POSTGRES_SCHEMA,POSTGRES_FEEDBACK_SCHEMA,POSTGRES_CLUB_SCHEMA} from '../apps/server/src/postgres-schema.ts';

type Actor={id:string;cookie:string};
const cookieOf=(response:any)=>response.cookies.filter((c:any)=>c.name==='cg_session').map((c:any)=>c.name+'='+c.value).join('; ');
const hole=(id='hello-cup',version=1):SavedCourseTarget=>({kind:'hole',id,version});
const request=(app:FastifyInstance,actor:Actor|string,method:'GET'|'PUT'|'DELETE'='GET',body?:unknown,headers:Record<string,string>={})=>app.inject({method,url:'/api/saved-courses',headers:{cookie:typeof actor==='string'?actor:actor.cookie,...headers},...(body===undefined?{}:{payload:body as any})});
async function guest(app:FastifyInstance):Promise<Actor>{const response=await app.inject('/api/session');expect(response.statusCode).toBe(200);return {id:response.json().id,cookie:cookieOf(response)};}
async function upgrade(app:FastifyInstance,actor:Actor){const response=await app.inject({method:'POST',url:'/api/account/upgrade',headers:{cookie:actor.cookie},payload:{email:actor.id+'@example.test',password:'Saved-course-test-password-9271',name:'Saved course player'}});expect(response.statusCode,response.body).toBe(200);expect(response.json().id).toBe(actor.id);return {...actor,cookie:cookieOf(response)};}
async function course(app:FastifyInstance,owner:Actor,version=1,id:string=randomUUID(),refs=[hole()]){
  const holes=await Promise.all(refs.map(async target=>{const snapshot=await app.context.readHole(target.id,target.version);return {holeId:snapshot.id,version:snapshot.version,title:snapshot.title,par:snapshot.par,hash:snapshot.hash};}));
  const value={id,version,creatorId:owner.id,creatorName:'Course author',title:'Pinned collection '+version,description:'Saved-course fixture',holes,par:holes.reduce((sum,h)=>sum+h.par,0),createdAt:app.context.now()};
  await app.context.db.prepare('INSERT INTO courses(id,version,owner_id,title,description,hash,json,created_at) VALUES(?,?,?,?,?,?,?,?)').run(id,version,owner.id,value.title,value.description,hash(value),JSON.stringify(value),value.createdAt);
  return {kind:'course',id,version} as SavedCourseTarget;
}
async function fillUnavailable(app:FastifyInstance,actor:Actor,count:number){
  // Existing bookmarks may outlive their targets; use that supported state to
  // test the cap without creating a hundred unrelated published test greens.
  await app.context.db.prepare('INSERT INTO saved_courses(user_id,kind,target_id,version,saved_at) VALUES '+Array.from({length:count},()=>"(?,'hole',?,1,?)").join(',')).run(...Array.from({length:count},(_,i)=>[actor.id,'unavailable-'+i,app.context.now()]).flat());
}

describe('Saved courses exact versions, ownership and migration',()=>{
  let app:FastifyInstance,temp:string|undefined,now:number;
  beforeEach(async()=>{now=Date.parse('2026-09-25T12:00:00Z');app=await createApp({dbPath:':memory:',clock:()=>now});});
  afterEach(async()=>{await app?.close();if(temp){const path=resolve(temp);if(dirname(path)!==resolve(tmpdir())||!basename(path).startsWith('infini-saved-test-'))throw Error('Unsafe temporary saved-course path.');await rm(path,{recursive:true,force:true});temp=undefined;}});

  it('requires a real session, binds optional viewer identity and rejects malformed or cross-origin mutations',async()=>{
    for(const method of ['GET','PUT','DELETE'] as const)expect((await request(app,'',method,method==='GET'?undefined:hole())).statusCode).toBe(401);
    const owner=await guest(app),other=await guest(app);
    for(const method of ['GET','PUT','DELETE'] as const){const reply=await request(app,owner,method,method==='GET'?undefined:hole(),{'x-saved-viewer':other.id});expect(reply.statusCode).toBe(409);expect(reply.json().error).toBe('Your account changed. Reload your saved courses before continuing.');}
    expect((await request(app,owner)).json()).toEqual({viewerId:owner.id,items:[],limit:100});
    for(const body of [{...hole(),userId:other.id},{...hole(),version:0},{...hole(),version:1.2},{...hole(),version:'1'},{...hole(),version:Infinity},{...hole(),kind:'daily'},{...hole(),id:''},{...hole(),id:'x'.repeat(101)}])expect((await request(app,owner,'PUT',body)).statusCode).toBe(400);
    expect((await app.inject({url:'/api/saved-courses?userId='+other.id,headers:{cookie:owner.cookie}})).statusCode).toBe(400);
    for(const method of ['PUT','DELETE'] as const)expect((await request(app,owner,method,hole(),{origin:'https://attacker.example'})).statusCode).toBe(403);
    for(const method of ['GET','PUT','DELETE'] as const){const reply=await request(app,owner,method,method==='GET'?undefined:hole(),{'x-saved-viewer':owner.id});expect(reply.statusCode,reply.body).toBe(200);expect(reply.headers['cache-control']).toContain('no-store');}
  });

  it('retains guest bookmarks through account upgrade/sign-in and isolates each user including deletion',async()=>{
    let owner=await guest(app);const other=await guest(app),target=hole();
    const first=(await request(app,owner,'PUT',target)).json();expect(first.items).toHaveLength(1);owner=await upgrade(app,owner);
    expect((await request(app,owner)).json()).toEqual(first);expect((await request(app,other)).json().items).toEqual([]);
    expect((await request(app,other,'DELETE',target)).json().items).toEqual([]);expect((await request(app,owner)).json().items).toHaveLength(1);
    const signed=await app.inject({method:'POST',url:'/api/account/signin',headers:{cookie:other.cookie},payload:{email:owner.id+'@example.test',password:'Saved-course-test-password-9271'}});expect(signed.statusCode).toBe(200);
    const recovered=await request(app,{id:owner.id,cookie:cookieOf(signed)});expect(recovered.json()).toEqual(first);expect(recovered.body).not.toContain('@example.test');expect(recovered.body).not.toContain('password');
  });

  it('pins separate hole and collection versions with exact public codes and untouched snapshots',async()=>{
    const owner=await guest(app),old=hole(),newer=hole('hello-cup',2),one=await course(app,owner),two=await course(app,owner,2,one.id,[newer,hole('bank-on-it')]);
    const before=await app.context.db.prepare('SELECT * FROM holes WHERE id=? ORDER BY version').all(old.id);
    for(const target of [old,newer,one,two]){now++;const reply=await request(app,owner,'PUT',target);expect(reply.statusCode,reply.body).toBe(200);}
    const items:SavedCoursesPage['items']=(await request(app,owner)).json().items;expect(items).toHaveLength(4);expect(items.map(item=>item.target)).toEqual([two,one,newer,old]);
    expect(items[0]).toMatchObject({title:'Pinned collection 2',holeCount:2,creatorName:'Course author',thumbnail:{id:newer.id,version:2}});expect(items[1]).toMatchObject({title:'Pinned collection 1',holeCount:1,thumbnail:{id:old.id,version:1}});
    for(const item of items){expect(item.path).toMatch(/^\/[A-HJ-NP-Z2-9]{7}$/);const resolved=await app.inject('/api/links/resolve'+item.path);expect(resolved.json()).toEqual(item.target);}
    expect(new Set(items.map(item=>item.path)).size).toBe(4);expect(await app.context.db.prepare('SELECT * FROM holes WHERE id=? ORDER BY version').all(old.id)).toEqual(before);
  });

  it('refuses private drafts, daily-exclusive holes, missing versions and removed course constituents',async()=>{
    const owner=await guest(app);await app.inject({method:'POST',url:'/api/onboarding',headers:{cookie:owner.cookie},payload:{skip:true}});
    const draft=await app.inject({method:'POST',url:'/api/drafts',headers:{cookie:owner.cookie},payload:{hole:await app.context.readHole('hello-cup',1)}});expect(draft.statusCode,draft.body).toBe(200);
    const daily=await app.inject({url:'/api/daily',headers:{cookie:owner.cookie}});expect(daily.statusCode,daily.body).toBe(200);
    for(const target of [hole(draft.json().id),hole(daily.json().holes[0].id),hole('missing'),hole('hello-cup',999),{kind:'course',id:'missing',version:1}])expect((await request(app,owner,'PUT',target)).statusCode).toBe(404);
    const collection=await course(app,owner);await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=1').run('hello-cup');
    for(const target of [hole(),collection])expect((await request(app,owner,'PUT',target)).statusCode).toBe(410);
    expect((await request(app,owner)).json().items).toEqual([]);
  });

  it('redacts unavailable metadata without losing removal/retry or the original version when reinstated',async()=>{
    const owner=await guest(app),other=await guest(app),collection=await course(app,owner),targets=[hole(),hole('hello-cup',2),collection];
    for(const target of targets)await request(app,owner,'PUT',target);
    const original=(await request(app,owner)).json() as SavedCoursesPage;
    await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=1').run('hello-cup');
    const hidden=(await request(app,owner)).json() as SavedCoursesPage;
    for(const target of [hole(),collection]){const item=hidden.items.find(item=>JSON.stringify(item.target)===JSON.stringify(target))!;expect(item).toEqual({target,savedAt:original.items.find(item=>JSON.stringify(item.target)===JSON.stringify(target))!.savedAt,available:false,title:'Course unavailable'});expect((await request(app,owner,'PUT',target)).statusCode).toBe(200);expect((await request(app,other,'PUT',target)).statusCode).toBe(410);}
    expect(hidden.items.find(item=>item.target.kind==='hole'&&item.target.version===2)!.available).toBe(true);
    await app.context.db.prepare('UPDATE holes SET removed=0 WHERE id=? AND version=1').run('hello-cup');expect((await request(app,owner)).json()).toEqual(original);
    await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=1').run('hello-cup');
    for(let i=0;i<2;i++)expect((await request(app,owner,'DELETE',collection)).statusCode).toBe(200);expect((await request(app,owner)).json().items).toHaveLength(2);
  });

  it('serializes the last available slot and retries before the cap without moving the original save date',async()=>{
    const owner=await guest(app);await fillUnavailable(app,owner,99);
    const replies=await Promise.all([request(app,owner,'PUT',hole()),request(app,owner,'PUT',hole('bank-on-it'))]);expect(replies.map(reply=>reply.statusCode).sort()).toEqual([200,429]);
    const page=(await request(app,owner)).json() as SavedCoursesPage,saved=page.items.find(item=>item.available)!;expect(page.items).toHaveLength(100);now+=1000;
    const retry=await Promise.all([request(app,owner,'PUT',saved.target),request(app,owner,'PUT',saved.target)]);expect(retry.map(reply=>reply.statusCode)).toEqual([200,200]);expect(retry[0].json()).toEqual(page);expect(retry[1].json()).toEqual(page);
    await request(app,owner,'DELETE',saved.target);const missing=saved.target.id==='hello-cup'?hole('bank-on-it'):hole();expect((await request(app,owner,'PUT',missing)).statusCode).toBe(200);expect((await app.context.db.prepare('SELECT COUNT(*) total FROM saved_courses WHERE user_id=?').get(owner.id))!.total).toBe(100);
  });

  it('batches visibility checks for a full library of nine-hole collections',async()=>{
    const owner=await guest(app),base=await app.context.readHole('hello-cup',1);
    await transaction(app.context.db,async()=>{for(let i=0;i<100;i++){
      const refs=[];for(let j=0;j<9;j++){const id=`saved-batch-${i}-${j}`,value={...base,id};await app.context.db.prepare('INSERT INTO holes(id,version,hash,json,creator_id,created_at) VALUES(?,1,?,?,?,?)').run(id,hash(value),JSON.stringify(value),owner.id,app.context.now());refs.push(hole(id));}
      const target=await course(app,owner,1,randomUUID(),refs);await app.context.db.prepare('INSERT INTO saved_courses(user_id,kind,target_id,version,saved_at) VALUES(?,?,?,?,?)').run(owner.id,target.kind,target.id,target.version,app.context.now());
    }});
    const result=await request(app,owner);expect(result.statusCode,result.body).toBe(200);expect(result.json().items).toHaveLength(100);expect(result.json().items.every((item:any)=>item.available&&item.holeCount===9)).toBe(true);
  });

  it('upgrades populated SQLite schema seven, preserves earlier rows, and reopens saved versions',async()=>{
    await app.close();temp=await mkdtemp(join(tmpdir(),'infini-saved-test-'));const path=join(temp,'isolated.sqlite');app=await createApp({dbPath:path,clock:()=>now});const owner=await upgrade(app,await guest(app));
    await app.context.db.prepare('UPDATE users SET xp=150,coins=25 WHERE id=?').run(owner.id);
    const feedback=await app.inject({method:'POST',url:'/api/feedback',headers:{cookie:owner.cookie},payload:{idempotencyKey:randomUUID(),category:'idea',subject:'Earlier feedback',message:'Keep my note'}});expect(feedback.statusCode).toBe(200);
    const club=await app.inject({method:'POST',url:'/api/club/messages',headers:{cookie:owner.cookie},payload:{idempotencyKey:randomUUID(),message:'Keep my Club message'}});expect(club.statusCode).toBe(200);
    const queries=['SELECT * FROM users WHERE id=?','SELECT * FROM sessions WHERE user_id=?','SELECT * FROM feedback WHERE user_id=?','SELECT * FROM club_messages WHERE user_id=?'];const before=await Promise.all(queries.map(query=>app.context.db.prepare(query).all(owner.id))),frozen=await app.context.db.prepare('SELECT * FROM holes ORDER BY id,version').all();await app.close();
    const prior=new DatabaseSync(path);prior.exec('DROP TABLE saved_courses; DELETE FROM migrations WHERE version=8;');prior.close();
    app=await createApp({dbPath:path,clock:()=>now});expect((await app.context.db.prepare('SELECT MAX(version) version FROM migrations').get())!.version).toBe(8);expect(await Promise.all(queries.map(query=>app.context.db.prepare(query).all(owner.id)))).toEqual(before);expect(await app.context.db.prepare('SELECT * FROM holes ORDER BY id,version').all()).toEqual(frozen);
    const saved=(await request(app,owner,'PUT',hole())).json();await app.close();app=await createApp({dbPath:path,clock:()=>now});expect((await request(app,owner)).json()).toEqual(saved);expect((await app.inject('/api/health')).json().schemaVersion).toBe(8);
  });
});

if(process.env.INFINI_TEST_CLOUD==='1')process.loadEnvFile('.env.cloud-validation');
const cloudUrl=process.env.TEST_DATABASE_URL||(process.env.INFINI_TEST_CLOUD==='1'?process.env.DATABASE_URL_UNPOOLED:undefined);
describe.skipIf(!cloudUrl)('actual PostgreSQL saved-course migration and independent-instance safety',()=>{
  let admin:Pool,a:FastifyInstance,b:FastifyInstance,url:string;let now=Date.parse('2026-09-25T12:00:00Z');
  const schema='infini_test_'+randomUUID().replaceAll('-',''),options=()=>({databaseUrl:url,clock:()=>now});
  beforeAll(async()=>{
    const direct=new URL(cloudUrl!);direct.hostname=direct.hostname.replace('-pooler.','.');direct.searchParams.set('sslmode','verify-full');admin=new Pool({connectionString:direct.toString(),max:1});await admin.query(`CREATE SCHEMA ${schema}`);
    const scoped=new URL(direct);scoped.searchParams.set('options',`-c search_path=${schema}`);url=scoped.toString();const prior=new Pool({connectionString:url,max:1});
    try{await prior.query(POSTGRES_SCHEMA);await prior.query(POSTGRES_FEEDBACK_SCHEMA);await prior.query(POSTGRES_CLUB_SCHEMA);await prior.query('CREATE TABLE infini_schema_migrations(version BIGINT PRIMARY KEY,applied_at TEXT NOT NULL)');await prior.query("INSERT INTO infini_schema_migrations(version,applied_at) VALUES(1,'before-saved'),(2,'before-saved'),(3,'before-saved')");await prior.query("INSERT INTO users(id,name,xp,coins,created_at) VALUES('preserved-user','Prior player',150,25,'before-saved')");await prior.query("INSERT INTO holes(id,version,hash,json,creator_id,created_at) VALUES('preserved-hole',1,'old-hash','{\"title\":\"Frozen original\"}','preserved-user','before-saved')");await prior.query("INSERT INTO feedback(id,user_id,idempotency_key,request_hash,category,subject,message,status,created_at,updated_at) VALUES('preserved-feedback','preserved-user','old-feedback','old-hash','idea','Prior feedback','Keep my feedback','new','before-saved','before-saved')");await prior.query("INSERT INTO club_messages(id,user_id,author_name,idempotency_key,request_hash,message,created_at) VALUES('preserved-message','preserved-user','Prior player','old-club','old-hash','Keep my Club message','before-saved')");}finally{await prior.end();}
    [a,b]=await Promise.all([createApp(options()),createApp(options())]);
  },120000);
  afterAll(async()=>{await Promise.all([a?.close(),b?.close()]);if(admin){if(!/^infini_test_[a-f0-9]{32}$/.test(schema))throw Error('Unsafe disposable saved-course schema.');await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}},30000);

  it('applies application migration eight once after cloud migration three without changing earlier rows',async()=>{
    expect(await a.context.db.prepare('SELECT xp,coins FROM users WHERE id=?').get('preserved-user')).toEqual({xp:150,coins:25});expect((await a.context.db.prepare('SELECT json FROM holes WHERE id=?').get('preserved-hole'))!.json).toBe('{"title":"Frozen original"}');expect((await a.context.db.prepare('SELECT message FROM feedback WHERE id=?').get('preserved-feedback'))!.message).toBe('Keep my feedback');expect((await a.context.db.prepare('SELECT message FROM club_messages WHERE id=?').get('preserved-message'))!.message).toBe('Keep my Club message');
    expect((await a.context.db.prepare('SELECT MAX(version) version FROM migrations').get())!.version).toBe(8);expect((await a.context.db.prepare('SELECT COUNT(*) total FROM infini_schema_migrations WHERE version=4').get())!.total).toBe(1);
  });
  it('keeps exact-version saves, cap/retry atomicity, unavailable redaction and account ownership across pools and restart',async()=>{
    let owner=await guest(a);const other=await guest(b),target=hole(),collection=await course(a,owner);
    const replies=await Promise.all([request(a,owner,'PUT',target),request(b,owner,'PUT',target)]);expect(replies.map(reply=>reply.statusCode),replies.map(reply=>reply.body).join('\n')).toEqual([200,200]);expect(replies[1].json()).toEqual(replies[0].json());
    await request(b,owner,'PUT',hole('hello-cup',2));await request(a,owner,'PUT',collection);const saved=(await request(b,owner)).json();expect(saved.items).toHaveLength(3);expect((await request(a,other)).json().items).toEqual([]);expect((await request(b,other,'DELETE',target)).json().items).toEqual([]);
    owner=await upgrade(a,owner);await a.close();a=await createApp(options());expect((await request(a,owner)).json()).toEqual(saved);expect((await request(b,owner,'DELETE',target,{'x-saved-viewer':other.id})).statusCode).toBe(409);
    await a.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=1').run('hello-cup');const hidden=(await request(b,owner)).json() as SavedCoursesPage;expect(hidden.items.filter(item=>!item.available)).toHaveLength(2);for(const item of hidden.items.filter(item=>!item.available))expect(Object.keys(item).sort()).toEqual(['available','savedAt','target','title']);expect((await request(b,other,'PUT',target)).statusCode).toBe(410);expect((await request(a,owner,'PUT',target)).statusCode).toBe(200);
    const limited=await guest(a);await fillUnavailable(a,limited,99);const cap=await Promise.all([request(a,limited,'PUT',hole('hello-cup',2)),request(b,limited,'PUT',hole('bank-on-it'))]);expect(cap.map(reply=>reply.statusCode).sort()).toEqual([200,429]);const full=(await request(b,limited)).json() as SavedCoursesPage;expect(full.items).toHaveLength(100);now+=1000;expect((await request(a,limited,'PUT',full.items.find(item=>item.available)!.target)).json()).toEqual(full);
    for(const server of [a,b])expect((await request(server,owner,'DELETE',collection)).statusCode).toBe(200);expect((await request(a,owner)).json().items).toHaveLength(2);
  },120000);
});
