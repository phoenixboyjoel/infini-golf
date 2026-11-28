import {createHash} from 'node:crypto';
import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import type {FastifyInstance} from 'fastify';
import {ARCHIVED_HOLES,ARCHIVED_SOLUTIONS,HOLES,LEGACY_HOLES} from '@infini-golf/content';
import {SCENERY_ASSETS,PART_IDS,canonicalString,holeSchema,sceneryFootprint,sceneryPlacementIssue,validateHole,type HoleSnapshot,type SceneryPlacement} from '@infini-golf/shared';
import {createSimulation,initSim} from '@infini-golf/sim';
import {createApp} from '../apps/server/src/app';
import legacySolutions from '../packages/content/src/legacy-solutions.json';

const base=()=>structuredClone(ARCHIVED_HOLES.find(h=>h.id==='hello-cup'&&h.version===2)!);
const prop=(patch:Partial<SceneryPlacement>={}):SceneryPlacement=>({id:'garden-piece',assetId:'tea-cottage',x:-3,y:4,rotation:0,scale:1,...patch});
const digest=(value:unknown)=>createHash('sha256').update(canonicalString(value)).digest('hex');
const own=['tee','cup','fairway','rail','corner','diagonal'];

it('offers twelve distinct free visual assets without adding mechanical parts',()=>{
 expect(SCENERY_ASSETS).toHaveLength(12);expect(new Set(SCENERY_ASSETS.map(a=>a.id)).size).toBe(12);
 for(const asset of SCENERY_ASSETS){expect(asset.name.length).toBeGreaterThan(0);expect([asset.width,asset.depth,asset.height].every(n=>Number.isFinite(n)&&n>0)).toBe(true);expect(PART_IDS as readonly string[]).not.toContain(asset.id);}
 const h=base();h.width=64;h.scenery=SCENERY_ASSETS.map((asset,index)=>prop({id:'scenery-'+index,assetId:asset.id,x:2+index*4,y:-3,rotation:index*30,scale:.75}));
 expect(validateHole(h,own,[]).errors).toEqual([]);
});

it('preserves absent scenery and canonical hashes of already published snapshots',()=>{
 for(const hole of [...LEGACY_HOLES,...ARCHIVED_HOLES,...HOLES]){const parsed=holeSchema.parse(hole);expect(Object.hasOwn(parsed,'scenery')).toBe(false);expect(canonicalString(parsed),`${hole.id} v${hole.version}`).toBe(canonicalString(hole));}
 const frozen=[
  [LEGACY_HOLES.find(h=>h.id==='hello-cup')!,'08c14736f687f734b128c9900bc8ef6b926407585e9398c58398e7ca36c751d3'],
  [base(),'ffe004cb5e78c00a666f8b3b598a3c1384e73b38089e694b274bd0354d06f6d1'],
  [HOLES.find(h=>h.id==='windmill-welcome')!,'2d2700af5f9ad672bda57270a50fbce9c82bcf006f9b4626ca2f33a16300d45a'],
 ] as const;
 for(const [hole,expected] of frozen)expect(digest(hole)).toBe(expected);
 expect(digest({...base(),scenery:[prop()]})).not.toBe(digest(base()));
});

it.each([
 {assetId:'unapproved-logo'},{scale:.49},{scale:1.51},{scale:NaN},{x:Infinity},{x:-6.01},{y:70.01},{rotation:-1},{rotation:360},{rotation:45.5},{id:''},{id:'x'.repeat(81)},{styleId:'cloudberry-cap'},{editionId:'foreign-edition'},{url:'https://example.invalid/model.glb'},
])('rejects malformed or authority-bearing scenery fields %j',patch=>{
 expect(holeSchema.safeParse({...base(),scenery:[{...prop(),...patch}]}).success).toBe(false);
});

it('bounds scenery at 48 entries and accepts the documented half/full-size endpoints',()=>{
 const h=base();h.width=64;h.height=64;h.scenery=Array.from({length:48},(_,index)=>prop({id:'piece-'+index,assetId:SCENERY_ASSETS[index%12].id,x:14+(index%8)*3,y:2+Math.floor(index/8)*3,scale:.5}));
 expect(validateHole(h,own).errors).toEqual([]);expect(holeSchema.safeParse({...h,scenery:[...h.scenery,prop({id:'overflow'})]}).success).toBe(false);
 expect(validateHole({...base(),scenery:[prop({scale:1.5})]},own).errors).toEqual([]);
});

it('checks full rotated bounds against floor clearance and the six-tile outer margin',()=>{
 const h=base(),wide=prop({x:-.5,y:4});expect(sceneryPlacementIssue(h,wide)).toMatch(/playing surface|green/i);
 const turned={...wide,rotation:90};expect(sceneryPlacementIssue(h,turned)).toBeUndefined();expect(sceneryFootprint(turned).maxX).toBeCloseTo(.425);
 expect(sceneryPlacementIssue(h,prop({x:-4.8}))).toBeUndefined();expect(sceneryPlacementIssue(h,prop({x:-4.81}))).toMatch(/six tiles/i);
 expect(sceneryPlacementIssue(h,prop({x:h.width+5}))).toMatch(/six tiles/i);
 const floorCollision=prop({assetId:'lantern-post',x:2,y:3});expect(holeSchema.safeParse({...h,scenery:[floorCollision]}).success).toBe(true);expect(validateHole({...h,scenery:[floorCollision]}).errors.join(' ')).toMatch(/playing surface|green/i);
});

it('prevents overlapping props and duplicate IDs, including collisions with gameplay part IDs',()=>{
 const a=prop(),h={...base(),scenery:[a]};expect(sceneryPlacementIssue(h,a,a.id)).toBeUndefined();expect(sceneryPlacementIssue(h,prop({id:'other',y:4.5}))).toMatch(/space between/i);
 expect(validateHole({...h,scenery:[a,prop({x:-3,y:8})]}).errors.join(' ')).toMatch(/IDs must be unique/);
 expect(validateHole({...h,scenery:[prop({id:h.objects[0].id})]}).errors.join(' ')).toMatch(/IDs must be unique/);
});

it.each(['legacy','current'] as const)('%s simulation and replay are identical with optional scenery',async version=>{
 await initSim();const h=version==='legacy'?structuredClone(LEGACY_HOLES.find(h=>h.id==='hello-cup')!):base(),replay=version==='legacy'?legacySolutions['hello-cup']:ARCHIVED_SOLUTIONS['hello-cup'];
 const decorated={...h,scenery:[prop()]};expect(validateHole(decorated).errors).toEqual([]);const plain=createSimulation(h),dressed=createSimulation(decorated);
 try{for(const command of replay.commands){while(plain.state().tick<command.tick){plain.step();dressed.step();expect(dressed.state()).toEqual(plain.state());}expect(command.type).toBe('shot');expect(plain.shoot(command.x,command.y)).toBe(true);expect(dressed.shoot(command.x,command.y)).toBe(true);}while(plain.state().tick<replay.endTick&&plain.state().status==='rolling'){plain.step();dressed.step();expect(dressed.state()).toEqual(plain.state());}expect(dressed.state().status).toBe('holed');expect(dressed.replay()).toEqual(plain.replay());}
 finally{plain.dispose();dressed.dispose();}
});

describe('isolated server scenery persistence and creator authority',()=>{
 let app:FastifyInstance;
 beforeEach(async()=>{app=await createApp({dbPath:':memory:'});});afterEach(async()=>{await app.close();});
 async function guest(){const response=await app.inject('/api/session');return {id:response.json().id,cookie:response.cookies[0].name+'='+response.cookies[0].value};}
 const api=(cookie:string,path:string,payload?:unknown)=>app.inject({method:payload===undefined?'GET':'POST',url:'/api'+path,headers:{cookie,origin:'http://127.0.0.1:3100'},...(payload===undefined?{}:{payload:payload as any})});
 async function save(cookie:string,hole:HoleSnapshot,id?:string,revision?:number){const r=await api(cookie,'/drafts',{hole,...(id?{id,revision}:{})});expect(r.statusCode,r.body).toBe(200);return r.json();}
 async function proof(cookie:string,draft:{id:string;revision:number}){const start=await api(cookie,'/attempts/start',{holeId:draft.id,version:draft.revision,draftId:draft.id});expect(start.statusCode,start.body).toBe(200);const finish=await api(cookie,'/attempts/finish',{ticketId:start.json().ticketId,replay:ARCHIVED_SOLUTIONS['hello-cup'],idempotencyKey:crypto.randomUUID()});expect(finish.statusCode,finish.body).toBe(200);expect(finish.json().completed).toBe(true);}

 it('saves, reads, verifies and publishes exact scenery versions while preserving old links',async()=>{
  const owner=await guest(),other=await guest();await api(owner.cookie,'/onboarding',{skip:true});
  const draft=await save(owner.cookie,{...base(),scenery:[prop()]});expect(draft.hole.scenery).toEqual([prop()]);expect((await api(owner.cookie,'/drafts/'+draft.id)).json().hole.scenery).toEqual([prop()]);expect((await api(other.cookie,'/drafts/'+draft.id)).statusCode).toBe(404);
  expect((await api(other.cookie,'/drafts',{id:draft.id,revision:1,hole:draft.hole})).statusCode).toBe(403);
  await proof(owner.cookie,draft);const published=await api(owner.cookie,`/drafts/${draft.id}/publish`,{revision:1});expect(published.statusCode,published.body).toBe(200);
  const frozen=(await app.inject(`/api/holes/${draft.id}?v=1`)).json();expect(frozen.scenery).toEqual([prop()]);
  const revised=await save(owner.cookie,{...draft.hole,scenery:[prop({x:-3,y:7,rotation:45,scale:.75})]},draft.id,1);expect(revised.hole.hash).not.toBe(frozen.hash);expect(revised.proofHash).toBeUndefined();expect((await api(owner.cookie,`/drafts/${draft.id}/publish`,{revision:2})).statusCode).toBe(422);
  await proof(owner.cookie,revised);const next=await api(owner.cookie,`/drafts/${draft.id}/publish`,{revision:2});expect(next.statusCode,next.body).toBe(200);expect(next.json().shareCode).not.toBe(published.json().shareCode);
  expect((await app.inject('/api/links/resolve/'+published.json().shareCode)).json()).toEqual({kind:'hole',id:draft.id,version:1});expect((await app.inject(`/api/holes/${draft.id}?v=1`)).json()).toEqual(frozen);expect((await app.inject(`/api/holes/${draft.id}?v=2`)).json().scenery).toEqual(revised.hole.scenery);
 });

 it('keeps repairable overlaps in drafts but rejects testing; malformed assets cannot be saved',async()=>{
  const owner=await guest();await api(owner.cookie,'/onboarding',{skip:true});const draft=await save(owner.cookie,{...base(),scenery:[prop({x:4,y:5})]});
  expect((await api(owner.cookie,'/drafts/'+draft.id)).json().hole.scenery).toEqual([prop({x:4,y:5})]);const start=await api(owner.cookie,'/attempts/start',{holeId:draft.id,version:1,draftId:draft.id});expect(start.statusCode).toBe(422);expect(start.body).toMatch(/playing surface|green/i);
  expect((await api(owner.cookie,'/drafts',{hole:{...base(),scenery:[{...prop(),assetId:'unknown'}]}})).statusCode).toBe(400);expect((await api(owner.cookie,'/drafts',{hole:{...base(),scenery:[{...prop(),editionId:'forged'}]}})).statusCode).toBe(400);
 });

 it('free scenery does not grant campaign styles or bypass existing style and edition ownership',async()=>{
  const owner=await guest();await api(owner.cookie,'/onboarding',{skip:true});const stylesBefore=(await api(owner.cookie,'/styles')).json().ownedIds;
  const free=await save(owner.cookie,{...base(),scenery:[prop()]});await proof(owner.cookie,free);expect((await api(owner.cookie,`/drafts/${free.id}/publish`,{revision:1})).statusCode).toBe(200);expect((await api(owner.cookie,'/styles')).json().ownedIds).toEqual(stylesBefore);
  for(const extra of [{styleId:'moss-stone-rail'},{editionId:'somebody-elses-edition'}]){
   const hole={...base(),scenery:[prop()]};Object.assign(hole.objects.find(p=>p.partId==='rail')!,extra);const draft=await save(owner.cookie,hole);const start=await api(owner.cookie,'/attempts/start',{holeId:draft.id,version:1,draftId:draft.id});expect(start.statusCode,start.body).toBe(422);expect(start.body).toMatch(/style|campaign|edition/i);
  }
  expect((await api(owner.cookie,'/styles')).json().ownedIds).toEqual(stylesBefore);
 });
});
