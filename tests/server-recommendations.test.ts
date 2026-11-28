import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import type {FastifyInstance} from 'fastify';
import type {HoleSnapshot,RecommendationsPage} from '@infini-golf/shared';
import {HOLES,PACKS,ARCHIVED_HOLES,LEGACY_HOLES} from '@infini-golf/content';
import {createApp} from '../apps/server/src/app.ts';
import {hash} from '../apps/server/src/context.ts';
import {recommendationQuery} from '../apps/server/src/recommendations.ts';
import {postgresSql} from '../apps/server/src/postgres-sql.ts';

let app:FastifyInstance;
const latestVersion=(id:string)=>HOLES.find(hole=>hole.id===id)!.version;
const progression=PACKS.filter(pack=>!pack.sampleBrand);
const nextAfterGreen=()=>progression[progression.findIndex(pack=>pack.id==='green-room')+1].holeIds;
const path=(id:string,version=1)=>'/api/holes/'+encodeURIComponent(id)+'/recommendations?v='+version;
async function recommendations(id:string,version=1){const reply=await app.inject(path(id,version));expect(reply.statusCode,reply.body).toBe(200);return reply.json() as RecommendationsPage;}
async function published(id:string,creatorId:string,difficulty:HoleSnapshot['difficulty']='gentle',patch:Partial<HoleSnapshot>={}){
  const value:HoleSnapshot={...HOLES[0],id,version:1,creatorId,creatorName:'Public creator',difficulty,title:'Public '+id,...patch};value.hash=hash(value);
  await app.context.db.prepare('INSERT INTO holes(id,version,hash,json,creator_id,official,removed,created_at) VALUES(?,?,?,?,?,0,0,?)').run(value.id,value.version,value.hash,JSON.stringify(value),value.creatorId,app.context.now());return value;
}
async function onlyFixtures(){await app.context.db.prepare('UPDATE holes SET removed=1').run();}

describe('public completed-hole recommendations',()=>{
  beforeEach(async()=>{app=await createApp({dbPath:':memory:',clock:()=>Date.parse('2026-09-25T12:00:00Z')});});
  afterEach(async()=>{await app.close();});
  it('follows authored studio order, advances at a collection end and returns current stored versions',async()=>{
    const first=await recommendations('hello-cup',1);expect(first.items.map(item=>[item.hole.id,item.hole.version,item.relation])).toEqual(['bank-on-it','sand-wishes','rough-edges'].map(id=>[id,latestVersion(id),'collection']));
    const next=await recommendations('cold-feet',2);expect(next.items.map(item=>[item.hole.id,item.relation])).toEqual(nextAfterGreen().slice(0,3).map(id=>[id,'explore']));
    // Authored sequence takes precedence over matching difficulty inside a pack.
    const varied=await recommendations('cross-breeze',2);expect(varied.items.map(item=>item.hole.id)).toEqual(['spin-class','opening-time','second-opinion']);
    expect(await recommendations('cross-breeze',2)).toEqual(varied);
  });

  it('prioritizes the exact source creator then difficulty with a stable fallback and truthful relation',async()=>{
    await onlyFixtures();await published('source','alice','gentle');await published('source','bob','tricky',{version:2});
    await published('a-alice','alice','tricky');await published('b-alice','alice','gentle');await published('c-other','other','gentle');await published('d-bob','bob','tricky');await published('z-other','other','tricky');
    const old=await recommendations('source',1);expect(old.items.map(item=>[item.hole.id,item.relation])).toEqual([['b-alice','creator'],['a-alice','creator'],['c-other','explore']]);
    const current=await recommendations('source',2);expect(current.items.map(item=>[item.hole.id,item.relation])).toEqual([['d-bob','creator'],['a-alice','explore'],['z-other','explore']]);
    expect(old.items.every(item=>item.hole.id!=='source')).toBe(true);expect(current.items.every(item=>item.hole.id!=='source')).toBe(true);
    await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=2').run('source');expect(await recommendations('source',1)).toEqual(old);expect((await app.inject(path('source',2))).statusCode).toBe(410);
  });

  it('never falls back to an older candidate when its newest version is removed',async()=>{
    const version=latestVersion('bank-on-it')+1;
    await published('bank-on-it','studio','gentle',{version,title:'New immutable bank',packId:'green-room'});
    expect((await recommendations('hello-cup',1)).items[0].hole).toMatchObject({id:'bank-on-it',version,title:'New immutable bank'});
    await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run('bank-on-it',version);
    const result=await recommendations('hello-cup',2);expect(result.items.map(item=>item.hole.id)).toEqual(['sand-wishes','rough-edges','waterline']);expect(result.items).toHaveLength(3);
  });

  it('skips hidden progression entries and whole unavailable packs without resurrecting old versions',async()=>{
    const next=nextAfterGreen();
    await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run(next[0],latestVersion(next[0]));
    expect((await recommendations('cold-feet',1)).items[0].hole.id).toBe(next[1]);
    for(const id of next)await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run(id,latestVersion(id));
    const following=progression[progression.findIndex(pack=>pack.holeIds===next)+1];
    expect((await recommendations('cold-feet',1)).items[0].hole.id).toBe(following.holeIds[0]);
  });

  it('keeps sample-brand collection replay order and offers exploration after the final official collection',async()=>{
    expect((await recommendations('fizz-finale',1)).items.slice(0,2).map(item=>[item.hole.id,item.relation])).toEqual([['cap-hop','collection'],['bottle-line','collection']]);
    const last=progression.at(-1)!,source=last.holeIds.at(-1)!;
    const result=await recommendations(source,latestVersion(source));expect(result.items).toHaveLength(3);expect(result.items[0].hole.packId).not.toBe(last.id);expect(result.items[0].relation).toBe('explore');
  });

  it('does not treat community copies of a studio pack as authored collection members',async()=>{
    await onlyFixtures();await published('source','studio','gentle',{packId:'green-room'});await published('clone','community','gentle',{packId:'green-room'});await published('studio-peer','studio','tricky',{packId:'green-room'});await published('different','other','gentle',{packId:'other'});
    expect((await recommendations('source')).items.map(item=>[item.hole.id,item.relation])).toEqual([['studio-peer','collection'],['clone','explore'],['different','explore']]);
  });

  it('excludes private drafts and generated Daily holes, returns fewer results honestly, and makes no player or snapshot mutations',async()=>{
    const session=await app.inject('/api/session'),cookie=session.cookies.map(item=>item.name+'='+item.value).join('; ');
    await app.inject({method:'POST',url:'/api/onboarding',headers:{cookie},payload:{skip:true}});
    const draft=await app.inject({method:'POST',url:'/api/drafts',headers:{cookie},payload:{hole:HOLES[0]}});expect(draft.statusCode).toBe(200);
    const daily=await app.inject({url:'/api/daily',headers:{cookie}});expect(daily.statusCode).toBe(200);
    await onlyFixtures();await published('only-source','creator');
    for(const id of [draft.json().id,daily.json().holes[0].id])expect((await app.inject(path(id))).statusCode).toBe(404);
    const tables=['users','sessions','reward_ledger','holes','drafts','share_links','daily_courses','daily_course_holes'];
    const before=await Promise.all(tables.map(table=>app.context.db.prepare('SELECT * FROM '+table).all()));
    const reply=await app.inject(path('only-source'));expect(reply.statusCode).toBe(200);expect(reply.json()).toEqual({items:[]});expect(reply.headers['set-cookie']).toBeUndefined();
    expect(await Promise.all(tables.map(table=>app.context.db.prepare('SELECT * FROM '+table).all()))).toEqual(before);
    await published('one-other','someone');expect((await recommendations('only-source')).items).toHaveLength(1);
  });

  it('requires an exact positive source version, rejects removed/missing sources and bounds the response contract',async()=>{
    for(const query of ['','?v=0','?v=-1','?v=1.2','?v=bad','?v=2&limit=100','?v=2&v=1','?v=9007199254740992'])expect((await app.inject('/api/holes/hello-cup/recommendations'+query)).statusCode).toBe(400);
    expect((await app.inject(path('unknown',1))).statusCode).toBe(404);expect((await app.inject(path('hello-cup',999))).statusCode).toBe(404);
    await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=1').run('hello-cup');expect((await app.inject(path('hello-cup',1))).statusCode).toBe(410);
    const result=await recommendations('hello-cup',2);expect(Object.keys(result)).toEqual(['items']);for(const item of result.items)expect(Object.keys(item).sort()).toEqual(['hole','relation']);
  });

  it('keeps ranking input bound and emits the appropriate portable JSON access and database limit',()=>{
    const source={...HOLES[0],packId:"pack' OR 1=1 --"},sqlite=recommendationQuery(source,'sqlite'),pg=recommendationQuery(source,'postgres');
    expect(sqlite.sql).toContain("json_extract(h.json,'$.packId')");expect(pg.sql).toContain("h.json::jsonb->>'packId'");expect(sqlite.args).toEqual(pg.args);
    for(const query of [sqlite,pg]){expect(query.sql).not.toContain(source.packId);expect(query.args).toContain(source.packId);expect(query.sql).toContain('MAX(version) version FROM holes GROUP BY id');expect(query.sql).toMatch(/LIMIT 3$/);expect(query.sql.match(/\?/g)).toHaveLength(query.args.length);}
    const translated=postgresSql(pg.sql);expect(translated).not.toContain('?');expect(translated).not.toContain('json_extract');expect(translated).toContain("h.json::jsonb->>'difficulty'");expect(translated).toContain('$'+pg.args.length);
  });
});

if(process.env.INFINI_TEST_CLOUD==='1')process.loadEnvFile('.env.cloud-validation');
const cloudUrl=process.env.TEST_DATABASE_URL||(process.env.INFINI_TEST_CLOUD==='1'?process.env.DATABASE_URL_UNPOOLED:undefined);
describe.skipIf(!cloudUrl)('actual PostgreSQL recommendation ordering in a disposable schema',()=>{
  let admin:Pool;
  const schema='infini_test_'+randomUUID().replaceAll('-','');
  beforeAll(async()=>{
    const direct=new URL(cloudUrl!);direct.hostname=direct.hostname.replace('-pooler.','.');direct.searchParams.set('sslmode','verify-full');
    admin=new Pool({connectionString:direct.toString(),max:1});await admin.query(`CREATE SCHEMA ${schema}`);
    const scoped=new URL(direct);scoped.searchParams.set('options',`-c search_path=${schema}`);
    app=await createApp({databaseUrl:scoped.toString(),clock:()=>Date.parse('2026-09-25T12:00:00Z')});
  },120000);
  afterAll(async()=>{await app?.close();if(admin){if(!/^infini_test_[a-f0-9]{32}$/.test(schema))throw Error('Unsafe disposable recommendations schema.');await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}},30000);

  it('ranks authored studio order and community creators while excluding removed newest versions',async()=>{
    const rows=await app.context.db.prepare('SELECT id,version,hash,json FROM holes').all();
    expect(rows).toHaveLength(new Set([...LEGACY_HOLES,...ARCHIVED_HOLES,...HOLES].map(hole=>hole.id+':'+hole.version)).size);
    for(const source of ARCHIVED_HOLES){const row=rows.find(hole=>hole.id===source.id&&hole.version===source.version)!;expect(row.hash).toBe(hash(source));expect(JSON.parse(row.json)).toEqual({...source,hash:hash(source)});}
    await app.context.db.prepare('INSERT INTO users(id,name,xp,coins,created_at) VALUES(?,?,?,?,?)').run('old-level-player','Existing level player',200,73,app.context.now());
    const profiles=await Promise.all(Array.from({length:3},()=>app.context.profile('old-level-player')));
    for(const profile of profiles){expect(profile).toEqual(profiles[0]);expect(profile).toMatchObject({xp:200,coins:73,level:2,firstClears:[]});expect(profile.entitlements.find(part=>part.partId==='waterfall')).toMatchObject({source:'Level 2'});}
    expect(await app.context.db.prepare('SELECT COUNT(*) n FROM entitlements WHERE user_id=? AND part_id=?').get('old-level-player','waterfall')).toEqual({n:1});
    expect(await app.context.db.prepare('SELECT COUNT(*) n FROM reward_ledger WHERE user_id=?').get('old-level-player')).toEqual({n:0});
    expect((await recommendations('hello-cup',1)).items.map(item=>[item.hole.id,item.hole.version,item.relation])).toEqual(['bank-on-it','sand-wishes','rough-edges'].map(id=>[id,latestVersion(id),'collection']));
    expect((await recommendations('cold-feet',2)).items.map(item=>item.hole.id)).toEqual(nextAfterGreen().slice(0,3));
    expect((await recommendations('cross-breeze',2)).items.map(item=>item.hole.id)).toEqual(['spin-class','opening-time','second-opinion']);
    const version=latestVersion('bank-on-it')+1;
    await published('bank-on-it','studio','gentle',{version,packId:'green-room',title:'Cloud latest bank'});
    expect((await recommendations('hello-cup',1)).items[0].hole).toMatchObject({id:'bank-on-it',version,title:'Cloud latest bank'});
    await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run('bank-on-it',version);
    expect((await recommendations('hello-cup',2)).items.map(item=>item.hole.id)).toEqual(['sand-wishes','rough-edges','waterline']);
    await onlyFixtures();await published('source','alice','gentle');await published('a-alice','alice','tricky');await published('b-alice','alice','gentle');await published('c-other','other','gentle');await published('d-other','other','tricky');
    expect((await recommendations('source')).items.map(item=>[item.hole.id,item.relation])).toEqual([['b-alice','creator'],['a-alice','creator'],['c-other','explore']]);
    await published('b-alice','alice','gentle',{version:2});await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=2').run('b-alice');
    const result=await recommendations('source');expect(result.items.map(item=>[item.hole.id,item.relation])).toEqual([['a-alice','creator'],['c-other','explore'],['d-other','explore']]);expect(await recommendations('source')).toEqual(result);
  },120000);
});
