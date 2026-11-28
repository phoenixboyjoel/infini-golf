import {afterEach,beforeEach,expect,it} from 'vitest';
import type {FastifyInstance} from 'fastify';
import type {HoleSnapshot} from '@infini-golf/shared';
import {createApp} from '../apps/server/src/app.ts';
import {hash} from '../apps/server/src/context.ts';
import {transaction} from '../apps/server/src/db.ts';
import {solutionForHole} from './server-fixtures.ts';

let app:FastifyInstance,template:HoleSnapshot;
beforeEach(async()=>{app=await createApp({dbPath:':memory:',clock:()=>Date.parse('2026-09-23T12:00:00Z')});template=await app.context.readHole('hello-cup',2);});
afterEach(async()=>{await app.close();});
async function fixture(id:string,patch:Partial<HoleSnapshot>={},createdAt='2025-01-01T00:00:00.000Z',official=0,removed=0){
 const hole:HoleSnapshot={...structuredClone(template),id,version:1,title:id,description:'A discovery fixture.',creatorId:'discovery-fixture-owner',creatorName:'Fixture maker',packId:'discovery-fixture',rewardPartIds:[],campaignId:undefined,...patch,hash:undefined};hole.hash=hash(hole);
 await app.context.db.prepare('INSERT INTO holes VALUES(?,?,?,?,?,?,?,?)').run(hole.id,hole.version,hole.hash,JSON.stringify(hole),hole.creatorId,official,removed,createdAt);return JSON.parse(JSON.stringify(hole)) as HoleSnapshot;
}
async function discover(query=''){const response=await app.inject('/api/discover'+(query?'?'+query:''));expect(response.statusCode,response.body).toBe(200);return response.json() as HoleSnapshot[];}
const ids=(holes:HoleSnapshot[])=>holes.map(hole=>hole.id);
async function player(){const response=await app.inject('/api/session');return {id:response.json().id,cookie:response.cookies[0].name+'='+response.cookies[0].value};}
async function post(cookie:string,path:string,payload:unknown){return app.inject({method:'POST',url:'/api'+path,headers:{cookie},payload:payload as any});}
async function clear(cookie:string,hole:HoleSnapshot){
 const ticket=await post(cookie,'/attempts/start',{holeId:hole.id,version:hole.version});expect(ticket.statusCode,ticket.body).toBe(200);
 const result=await post(cookie,'/attempts/finish',{ticketId:ticket.json().ticketId,replay:solutionForHole(template),idempotencyKey:crypto.randomUUID()});expect(result.statusCode,result.body).toBe(200);expect(result.json().completed).toBe(true);
}

it('finds title, description, creator and pack matches older than the historical 200-hole window',async()=>{
 const target=await fixture('older-discovery-match',{title:'Patient Clover',description:'The hidden marshmallow path.',creatorName:'Quiet Acorn',packId:'forgotten-pack'});
 await transaction(app.context.db,async()=>{for(let index=0;index<205;index++)await fixture('newer-'+String(index).padStart(3,'0'),{},'2026-09-22T12:00:00.000Z');});
 const legacy=await discover('sort=newest');expect(legacy).toHaveLength(200);expect(ids(legacy)).not.toContain(target.id);
 for(const q of ['patient clover','MARSHMALLOW',' quiet acorn '])expect(await discover('sort=newest&limit=12&q='+encodeURIComponent(q))).toEqual([target]);
 expect(await discover('pack=forgotten-pack&limit=12')).toEqual([target]);
 expect(await discover('pack=community&q=marshmallow&offset=0&limit=12')).toEqual([target]);
 expect(await discover('search=marshmallow&kind=community')).toEqual([target]);
 expect(await discover('kind=official&q=marshmallow')).toEqual([]);
});

it('sorts before stable pagination, excludes removed latest versions, and leaves immutable snapshots unchanged',async()=>{
 const zulu=await fixture('page-zulu',{title:'Zulu'},'2025-01-03T00:00:00.000Z');
 const alpha=await fixture('page-alpha',{title:'Alpha'},'2025-01-01T00:00:00.000Z');
 const beta=await fixture('page-beta',{title:'Beta'},'2025-01-02T00:00:00.000Z');
 await fixture('page-removed',{title:'Removed'});await fixture('page-removed',{title:'Removed newest',version:2},'2025-01-05T00:00:00.000Z',0,1);
 await fixture('page-legacy',{title:'Replaced old title'});const latest=await fixture('page-legacy',{title:'Delta latest',version:2},'2025-01-04T00:00:00.000Z');
 const before=await app.context.db.prepare('SELECT id,version,json,hash FROM holes ORDER BY id,version').all();
 expect(await discover('pack=discovery-fixture&sort=title&limit=2')).toEqual([alpha,beta]);
 expect(await discover('pack=discovery-fixture&sort=title&offset=2&limit=2')).toEqual([latest,zulu]);
 expect(await discover('pack=discovery-fixture&sort=newest&offset=1&limit=2')).toEqual([zulu,beta]);
 expect(await discover('pack=discovery-fixture&offset=10000&limit=12')).toEqual([]);
 expect(ids(await discover('pack=community&sort=title&limit=60'))).not.toContain('page-removed');
 expect(await discover('q=Replaced')).toEqual([]);
 expect(await app.context.db.prepare('SELECT id,version,json,hash FROM holes ORDER BY id,version').all()).toEqual(before);
});

it('uses independent current-version clears and existing confidence rankings before pagination',async()=>{
 const popular=await fixture('ranking-popular',{title:'Popular clover',packId:'rank-fixture'}),perfect=await fixture('ranking-perfect',{title:'Perfect clover',packId:'rank-fixture'}),one=await player(),two=await player();
 await clear(one.cookie,popular);await clear(two.cookie,popular);await clear(one.cookie,perfect);await clear(one.cookie,perfect);await clear(one.cookie,perfect);
 for(const user of [one,two])expect((await post(user.cookie,`/holes/${popular.id}/rating`,{version:1,rating:4})).statusCode).toBe(200);
 expect((await post(one.cookie,`/holes/${perfect.id}/rating`,{version:1,rating:5})).statusCode).toBe(200);
 expect(await discover('pack=rank-fixture&sort=clears&limit=1')).toEqual([popular]);
 expect(await discover('pack=rank-fixture&sort=clears&offset=1&limit=1')).toEqual([perfect]);
 expect(await discover('pack=rank-fixture&sort=top-rated&limit=1')).toEqual([perfect]);
 await app.context.db.prepare("UPDATE users SET role='staff' WHERE id=?").run(one.id);
 expect(await discover('pack=rank-fixture&sort=top-rated&limit=1')).toEqual([popular]);
 const ratings=(await app.inject('/api/discovery-ratings')).json();expect(ratings[popular.id]).toMatchObject({verifiedClears:1,ratingCount:1});expect(ratings[perfect.id]).toMatchObject({verifiedClears:0,ratingCount:0});
});

it('validates page bounds and query enums while accepting an empty search and the legacy query spelling',async()=>{
 for(const query of ['offset=-1','offset=1.5','offset=10001','offset=nope','limit=0','limit=61','limit=1.2','limit=','sort=random','kind=private','q='+('x'.repeat(121)),'pack='+('x'.repeat(81)),'unexpected=true']){
  const response=await app.inject('/api/discover?'+query);expect(response.statusCode,query+': '+response.body).toBe(400);
 }
 expect((await discover('q=&offset=0&limit=12')).length).toBe(12);
 expect(await discover('q='+encodeURIComponent('Hello, Cup'))).toEqual(await discover('search='+encodeURIComponent('Hello, Cup')));
});
