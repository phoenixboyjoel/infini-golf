import {afterEach,describe,expect,it} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import type {FastifyInstance} from 'fastify';
import {ARCHIVED_HOLES,HOLES,LEGACY_HOLES,PARTS} from '@infini-golf/content';
import {createApp} from '../apps/server/src/app';
import {openDatabase,transaction} from '../apps/server/src/db';
import {createContext,hash,seedDatabase} from '../apps/server/src/context';
import {ensureShareLink} from '../apps/server/src/links';
import {solutionForHole} from './server-fixtures';

const clock=()=>Date.parse('2026-09-25T12:00:00Z');
const identities=(holes:typeof HOLES)=>new Set(holes.map(hole=>JSON.stringify([hole.id,hole.version])));
let app:FastifyInstance|undefined,temporary:string|undefined;
async function guest(){const response=await app!.inject('/api/session');return {id:response.json().id,cookie:response.cookies.map(cookie=>cookie.name+'='+cookie.value).join('; ')};}
async function clear(cookie:string,holeId:string,version?:number){
 const hole=await app!.context.readHole(holeId,version),headers={cookie};
 const started=await app!.inject({method:'POST',url:'/api/attempts/start',headers,payload:{holeId:hole.id,version:hole.version}});expect(started.statusCode,started.body).toBe(200);
 const payload={ticketId:started.json().ticketId,replay:solutionForHole(hole),idempotencyKey:crypto.randomUUID()};
 const result=await app!.inject({method:'POST',url:'/api/attempts/finish',headers,payload});expect(result.statusCode,result.body).toBe(200);expect(result.json().completed).toBe(true);return {result:result.json(),payload};
}
afterEach(async()=>{
 await app?.close();app=undefined;
 if(temporary){const target=resolve(temporary),root=resolve(tmpdir());if(!target.startsWith(root+sep)||!target.slice(root.length+1).startsWith('infini-official-revisions-'))throw Error('Unexpected temporary directory.');rmSync(target,{recursive:true,force:true});temporary=undefined;}
});

describe('official content archives and revisions',()=>{
 it('seeds every frozen identity once and serves only latest versions in public catalog/discovery',async()=>{
  app=await createApp({dbPath:':memory:',clock});
  const expected=identities([...LEGACY_HOLES,...ARCHIVED_HOLES,...HOLES]);
  const rows=await app.context.db.prepare('SELECT id,version,hash,json,created_at FROM holes').all();
  expect(new Set(rows.map(row=>JSON.stringify([row.id,row.version])))).toEqual(expected);
  expect(rows).toHaveLength(expected.size);
  for(const source of [...LEGACY_HOLES,...ARCHIVED_HOLES]){
   const stored=rows.find(row=>row.id===source.id&&row.version===source.version)!;
   expect(stored.hash).toBe(hash(source));expect(JSON.parse(stored.json)).toEqual({...source,hash:hash(source)});
  }
  const latest=HOLES.map(hole=>[hole.id,hole.version]).sort();
  for(const path of ['/api/catalog','/api/discover']){
   const reply=await app.inject(path);expect(reply.statusCode,reply.body).toBe(200);
   const holes=path.endsWith('catalog')?reply.json().holes:reply.json();expect(holes.map((hole:any)=>[hole.id,hole.version]).sort()).toEqual(latest);
  }
  await seedDatabase(app.context);
  expect(await app.context.db.prepare('SELECT id,version,hash,json,created_at FROM holes').all()).toEqual(rows);
 });

 it('rejects a changed archived identity before any seed write when its version was not increased',async()=>{
  app=await createApp({dbPath:':memory:',clock});
  const unchanged=HOLES.find(hole=>ARCHIVED_HOLES.some(old=>old.id===hole.id&&old.version===hole.version))!;
  const title=unchanged.title,before=await app.context.db.prepare('SELECT id,version,hash,json,created_at FROM holes').all();
  try{unchanged.title='Conflicting release fixture';await expect(seedDatabase(app.context)).rejects.toThrow('Official content reuses frozen version');}
  finally{unchanged.title=title;}
  expect(await app.context.db.prepare('SELECT id,version,hash,json,created_at FROM holes').all()).toEqual(before);
 });

 it('adds revisions to an old SQLite installation without changing snapshots, inventory, balances, saved refs or share codes',async()=>{
  temporary=mkdtempSync(join(tmpdir(),'infini-official-revisions-'));const path=join(temporary,'isolated.sqlite');
  const old=await openDatabase(path),ctx=createContext(old,{origin:'http://127.0.0.1:3100',clock});
  const archived=ARCHIVED_HOLES.find(hole=>hole.id==='hello-cup')!,stamp='2026-09-22T12:00:00.000Z';
  let link:{code:string;path:string;url:string},before:any[]=[];
  try{
   await transaction(old,async()=>{
    for(const source of [...LEGACY_HOLES,...ARCHIVED_HOLES])await old.prepare('INSERT OR IGNORE INTO holes(id,version,hash,json,creator_id,official,removed,created_at) VALUES(?,?,?,?,?,1,0,?)').run(source.id,source.version,hash(source),JSON.stringify({...source,hash:hash(source)}),source.creatorId,stamp);
    await old.prepare('INSERT INTO users(id,name,xp,coins,created_at) VALUES(?,?,?,?,?)').run('existing-player','Existing player',380,175,stamp);
    await old.prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)').run(hash('old-content-session'),'existing-player',clock()+86400000,clock()-1000);
    await old.prepare('INSERT INTO entitlements(user_id,part_id,source,acquired_at) VALUES(?,?,?,?)').run('existing-player','windmill','Existing earned piece',stamp);
    await old.prepare('INSERT INTO saved_courses(user_id,kind,target_id,version,saved_at) VALUES(?,?,?,?,?)').run('existing-player','hole',archived.id,archived.version,stamp);
    link=await ensureShareLink(ctx,'hole',archived.id,archived.version);
   });
   before=await old.prepare('SELECT id,version,hash,json,created_at FROM holes ORDER BY id,version').all();
  }finally{await ctx.verifier.close();await old.close();}
  app=await createApp({dbPath:path,clock});
  for(const row of before)expect(await app.context.db.prepare('SELECT id,version,hash,json,created_at FROM holes WHERE id=? AND version=?').get(row.id,row.version)).toEqual(row);
  const headers={cookie:'cg_session=old-content-session'};
  const profile=(await app.inject({url:'/api/session',headers})).json();
  expect(profile).toMatchObject({id:'existing-player',xp:380,coins:175});
  expect(profile.entitlements.find((part:any)=>part.partId==='windmill')).toEqual({partId:'windmill',source:'Existing earned piece',acquiredAt:stamp});
  expect(profile.entitlements.map((part:any)=>part.partId).sort()).toEqual(PARTS.filter(part=>!part.starter&&part.level>0&&part.level<=profile.level).map(part=>part.id).sort());
  expect(profile.firstClears).toEqual([]);expect(await app.context.db.prepare('SELECT COUNT(*) n FROM reward_ledger WHERE user_id=?').get('existing-player')).toEqual({n:0});
  const saved=(await app.inject({url:'/api/saved-courses',headers})).json();expect(saved.items).toHaveLength(1);expect(saved.items[0]).toMatchObject({target:{kind:'hole',id:archived.id,version:archived.version},savedAt:stamp,path:link!.path,available:true});
  expect((await app.inject('/api/links/resolve/'+link!.code)).json()).toEqual({kind:'hole',id:archived.id,version:archived.version});
  expect((await app.inject('/api/holes/'+archived.id+'?v='+archived.version)).json().hash).toBe(hash(archived));
  const latest=HOLES.find(hole=>hole.id===archived.id)!;expect((await app.inject('/api/holes/'+archived.id)).json().version).toBe(latest.version);
  if(latest.version!==archived.version)expect((await app.inject('/api/holes/'+archived.id+'/share?v='+latest.version)).json().code).not.toBe(link!.code);
  await app.close();app=await createApp({dbPath:path,clock});
  expect((await app.inject({url:'/api/session',headers})).json()).toEqual(profile);expect((await app.inject({url:'/api/saved-courses',headers})).json()).toEqual(saved);
 });

 it('reconciles only server-earned level parts once under concurrent profile reads and preserves source dates',async()=>{
  app=await createApp({dbPath:':memory:',clock});const player=await guest(),headers={cookie:player.cookie};
  expect((await app.inject({url:'/api/session?level=99&xp=999999',headers})).json().entitlements).toEqual([]);
  const spoofed=await app.inject({method:'POST',url:'/api/profile',headers,payload:{xp:999999,level:99,entitlements:[{partId:'waterfall'}]}});expect(spoofed.statusCode).toBe(400);
  await app.context.db.prepare('UPDATE users SET xp=200,coins=73 WHERE id=?').run(player.id);
  const replies=await Promise.all(Array.from({length:4},()=>app!.inject({url:'/api/session',headers}))),profiles=replies.map(reply=>{expect(reply.statusCode,reply.body).toBe(200);return reply.json();});
  for(const profile of profiles){expect(profile).toEqual(profiles[0]);expect(profile).toMatchObject({xp:200,coins:73,level:2,firstClears:[]});expect(profile.entitlements.every((part:any)=>part.source==='Level 2')).toBe(true);expect(profile.entitlements.map((part:any)=>part.partId)).toContain('waterfall');expect(profile.entitlements.some((part:any)=>part.partId==='tee')).toBe(false);}
  expect(await app.context.db.prepare('SELECT COUNT(*) n FROM entitlements WHERE user_id=? AND part_id=?').get(player.id,'waterfall')).toEqual({n:1});
  expect(await app.context.db.prepare('SELECT COUNT(*) n FROM reward_ledger WHERE user_id=?').get(player.id)).toEqual({n:0});
  await seedDatabase(app.context);expect((await app.inject({url:'/api/session',headers})).json()).toEqual(profiles[0]);
  const credentials={email:'level-player@example.test',password:'Level-player-test-pass'};
  const upgraded=await app.inject({method:'POST',url:'/api/account/upgrade',headers,payload:credentials});expect(upgraded.statusCode,upgraded.body).toBe(200);
  const upgradedCookie=upgraded.cookies.map(cookie=>cookie.name+'='+cookie.value).join('; ');
  expect((await app.inject({method:'POST',url:'/api/account/signout',headers:{cookie:upgradedCookie},payload:{}})).statusCode).toBe(200);
  const fresh=await guest(),signedIn=await app.inject({method:'POST',url:'/api/account/signin',headers:{cookie:fresh.cookie},payload:credentials});expect(signedIn.statusCode,signedIn.body).toBe(200);
  expect(signedIn.json()).toEqual({...profiles[0],isGuest:false});
 });

 it('does not resurrect archived versions or removed latest snapshots during reseeding',async()=>{
  app=await createApp({dbPath:':memory:',clock});const latest=HOLES.find(hole=>hole.id==='bank-on-it')!;
  await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=?').run(latest.id,latest.version);
  await seedDatabase(app.context);
  expect((await app.inject('/api/holes/'+latest.id)).statusCode).toBe(410);
  expect((await app.inject('/api/discover')).json().some((hole:any)=>hole.id===latest.id)).toBe(false);
  const recommendation=await app.inject('/api/holes/hello-cup/recommendations?v=1');expect(recommendation.statusCode,recommendation.body).toBe(200);expect(recommendation.json().items.some((item:any)=>item.hole.id===latest.id)).toBe(false);
  expect((await app.inject('/api/holes/'+latest.id+'?v=1')).statusCode).toBe(200);
 });

 it('persists a verified new waterfall lesson unlock across retries, replays and server restart',async()=>{
  temporary=mkdtempSync(join(tmpdir(),'infini-official-revisions-'));const path=join(temporary,'isolated.sqlite');app=await createApp({dbPath:path,clock});
  expect(PARTS.find(part=>part.id==='waterfall')).toMatchObject({sourceHoleId:'waterfall-walk',level:2});
  const player=await guest(),earned=await clear(player.cookie,'waterfall-walk');
  expect(earned.result.reward.partIds).toContain('waterfall');expect(earned.result.reward.coins).toBe(25);
  const original=earned.result.profile.entitlements.find((part:any)=>part.partId==='waterfall');expect(original).toBeTruthy();
  const retry=await app.inject({method:'POST',url:'/api/attempts/finish',headers:{cookie:player.cookie},payload:earned.payload});expect(retry.statusCode,retry.body).toBe(200);expect(retry.json().id).toBe(earned.result.id);
  await app.close();app=await createApp({dbPath:path,clock});
  const profile=(await app.inject({url:'/api/session',headers:{cookie:player.cookie}})).json();expect(profile).toEqual(earned.result.profile);
  const replayed=await clear(player.cookie,'waterfall-walk');expect(replayed.result.reward).toEqual({xp:0,coins:0,partIds:[]});expect(replayed.result.profile).toEqual(profile);
  expect(await app.context.db.prepare('SELECT COUNT(*) n FROM entitlements WHERE user_id=? AND part_id=?').get(player.id,'waterfall')).toEqual({n:1});
  expect(replayed.result.profile.entitlements.find((part:any)=>part.partId==='waterfall')).toEqual(original);
 });

 it('grants the level-two waterfall alternative from verified old-version play without duplicating first-clear currency',async()=>{
  app=await createApp({dbPath:':memory:',clock});const player=await guest();
  await clear(player.cookie,'hello-cup',1);const earned=await clear(player.cookie,'bank-on-it',1);
  expect(earned.result.profile.level).toBeGreaterThanOrEqual(2);expect(earned.result.profile.firstClears).not.toContain('waterfall-walk');
  expect(earned.result.profile.entitlements.find((part:any)=>part.partId==='waterfall')).toMatchObject({source:'Level 2'});
  const again=await clear(player.cookie,'bank-on-it',1);expect(again.result.reward).toEqual({xp:0,coins:0,partIds:[]});expect(again.result.profile).toEqual(earned.result.profile);
 });
});
