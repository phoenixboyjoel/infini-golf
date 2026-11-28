import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import type {FastifyInstance} from 'fastify';
import {HOLES} from '@infini-golf/content';
import {createApp} from '../apps/server/src/app.ts';
import {hash} from '../apps/server/src/context.ts';
import {ensureShareLink} from '../apps/server/src/links.ts';
import {ShareImageRenderer,shareImageSvg} from '../apps/server/src/share-images.ts';
import {thumbnail} from '../apps/server/src/pages.ts';

const origin='https://infini.golf';
function verifyPng(body:Buffer){
 expect(body.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
 expect(body.readUInt32BE(16)).toBe(1200);expect(body.readUInt32BE(20)).toBe(630);expect(body[24]).toBe(8);
 const chunks:Buffer[]=[];for(let offset=8;offset<body.length;){const size=body.readUInt32BE(offset),kind=body.toString('ascii',offset+4,offset+8);if(kind==='IDAT')chunks.push(body.subarray(offset+8,offset+8+size));offset+=12+size;}
 expect(inflateSync(Buffer.concat(chunks)).length).toBeGreaterThan(1200*630*3);expect(body.length).toBeLessThan(3000000);
}

describe('public share metadata and actual PNG rendering',()=>{
 let app:FastifyInstance;
 beforeEach(async()=>{app=await createApp({dbPath:':memory:',origin,clock:()=>Date.parse('2026-09-23T12:00:00Z')});});
 afterEach(async()=>{await app.close();});
 async function published(title='My published green',version=1,id=randomUUID()){
  const h={...structuredClone(HOLES[0]),id,version,title,creatorId:'share-owner',creatorName:'Share Creator',description:'A tiny challenge & a big smile.'};
  await app.context.db.prepare('INSERT OR IGNORE INTO users(id,name,created_at) VALUES(?,?,?)').run('share-owner','Share Creator',app.context.now());
  await app.context.db.prepare('INSERT INTO holes(id,version,hash,json,creator_id,official,removed,created_at) VALUES(?,?,?,?,?,0,0,?)').run(id,version,hash(h),JSON.stringify(h),h.creatorId,app.context.now());
  return {hole:h,share:await ensureShareLink(app.context,'hole',id,version)};
 }
 async function course(){
  const holes=[];for(let i=0;i<5;i++){const h=await published('Ordered green '+i);holes.push({holeId:h.hole.id,version:h.hole.version,title:h.hole.title,par:h.hole.par});}
  const c={id:randomUUID(),version:1,title:'Five little greens',description:'An ordered course.',creatorId:'share-owner',creatorName:'Share Creator',holes,par:15,createdAt:app.context.now()};
  await app.context.db.prepare('INSERT INTO courses(id,version,owner_id,title,description,hash,json,created_at) VALUES(?,?,?,?,?,?,?,?)').run(c.id,c.version,c.creatorId,c.title,c.description,hash(c),JSON.stringify(c),c.createdAt);
  return {course:c,share:await ensureShareLink(app.context,'course',c.id,c.version)};
 }
 it('serves real fixed-size PNGs for home, hole, course and Daily without creating anonymous state',async()=>{
  const c=await course(),users=(await app.context.db.prepare('SELECT COUNT(*) n FROM users').get())!.n;
  for(const path of ['/share-images/home.png','/share-images/range.png','/share-images/holes/hello-cup.png?v=1',`/share-images/courses/${c.course.id}.png?v=1`,'/share-images/daily.png?date=2026-09-23']){
   const response=await app.inject(path);expect(response.statusCode,response.body.slice(0,200)).toBe(200);expect(response.headers['content-type']).toContain('image/png');expect(response.headers['cache-control']).toContain('must-revalidate');expect(response.headers['set-cookie']).toBeUndefined();verifyPng(response.rawPayload);
   const cached=await app.inject({url:path,headers:{'if-none-match':String(response.headers.etag)}});expect(cached.statusCode,path).toBe(304);expect(cached.rawPayload.length).toBe(0);
  }
  expect((await app.context.db.prepare('SELECT COUNT(*) n FROM users').get())!.n).toBe(users);expect((await app.context.db.prepare('SELECT COUNT(*) n FROM daily_courses').get())!.n).toBe(0);
 });
 it('provides public range metadata without copying a claimed score into the preview',async()=>{
  for(const path of ['/range','/range/?score=3000&utm_source=friend']){const r=await app.inject(path);expect(r.statusCode).toBe(200);expect(r.body).toContain('<title>Meadow Range — infini.golf</title>');expect(r.body).toContain('<link rel="canonical" href="https://infini.golf/range">');expect(r.body).toContain('https://infini.golf/share-images/range.png');expect(r.body).not.toContain('3000');expect(r.headers['set-cookie']).toBeUndefined();}
 });
 it('shares approved artwork and Club entry without leaking conversation text or indexing moderation',async()=>{
  for(const path of ['/','/club','/club/?message=private-text&user=private-player']){
   const response=await app.inject(path);expect(response.statusCode).toBe(200);expect(response.body).toContain('https://infini.golf/art/infini-golf-landscape.png');expect(response.body).toContain('property="og:image:width" content="1672"');expect(response.body).toContain('property="og:image:height" content="941"');expect(response.headers['set-cookie']).toBeUndefined();
   if(path!=='/'){expect(response.body).toContain('<title>Infinigolf Club — infini.golf</title>');expect(response.body).toContain('<link rel="canonical" href="https://infini.golf/club">');expect(response.body).not.toContain('private-text');expect(response.body).not.toContain('private-player');}
  }
  for(const path of ['/admin/club','/admin/club/']){const response=await app.inject(path);expect(response.headers['x-robots-tag']).toContain('noindex');expect(response.headers['cache-control']).toContain('no-store');expect(response.body).not.toContain('property="og:image"');}
 });
 it('freezes canonical/OG/Twitter metadata per version and escapes user text without duplicate tags',async()=>{
  const first=await published('A "tiny" <script> & green'),second=await published('Newer title',2,first.hole.id);
  for(const path of [first.share.path.toLowerCase()+'?utm_source=friend',`/h/${first.hole.id}?v=1&utm_medium=chat`,`/embed/h/${first.hole.id}?v=1`]){
   const response=await app.inject(path);expect(response.statusCode,response.body).toBe(200);expect(response.body).toContain(`<link rel="canonical" href="${first.share.url}">`);expect(response.body).toContain(`<meta property="og:url" content="${first.share.url}">`);expect(response.body).toContain(`/share-images/holes/${first.hole.id}.png?v=1`);expect(response.body).not.toContain('Newer title');expect(response.body).not.toContain('<script> & green');expect(response.body).toContain('A &quot;tiny&quot; &lt;script&gt; &amp; green');
   for(const tag of ['og:image','og:image:width','og:image:height','og:image:type','twitter:image'])expect(response.body.match(new RegExp(`(?:name|property)="${tag}"`,'g'))).toHaveLength(1);
   expect(response.body).toContain('content="1200"');expect(response.body).toContain('content="630"');expect(response.body).toContain('content="image/png"');expect(response.body).not.toContain('utm_source');
  }
  expect((await app.inject(second.share.path)).body).toContain('Newer title');const c=await course();for(const path of [c.share.path,`/c/${c.course.id}?v=1`])expect((await app.inject(path)).body).toContain(`/share-images/courses/${c.course.id}.png?v=1`);
 });
 it('rechecks removal before cached PNG/304 and blocks private drafts and all members of a removed course',async()=>{
  const h=await published('Removed private-looking title'),c=await course(),holePath=`/share-images/holes/${h.hole.id}.png?v=1`,coursePath=`/share-images/courses/${c.course.id}.png?v=1`;
  const first=await app.inject(holePath),collection=await app.inject(coursePath);expect(first.statusCode).toBe(200);expect(collection.statusCode).toBe(200);
  await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=1').run(h.hole.id);await app.context.db.prepare('UPDATE holes SET removed=1 WHERE id=? AND version=1').run(c.course.holes[4].holeId);
  for(const [path,etag] of [[holePath,first.headers.etag],[coursePath,collection.headers.etag],[h.share.path,undefined],[c.share.path,undefined]] as const){const r=await app.inject({url:path,headers:etag?{'if-none-match':String(etag)}:{}});expect(r.statusCode,path).toBe(410);expect(r.headers['cache-control']).toContain('no-store');expect(r.body).not.toContain('Removed private-looking title');expect(r.body).not.toContain('Five little greens');}
  const draftId=randomUUID();await app.context.db.prepare('INSERT INTO drafts(id,owner_id,revision,json,hash,updated_at) VALUES(?,?,?,?,?,?)').run(draftId,'share-owner',1,JSON.stringify({...h.hole,id:draftId,title:'Never public draft'}),'draft-hash',app.context.now());
  for(const path of [`/share-images/holes/${draftId}.png?v=1`,`/h/${draftId}?v=1`]){const r=await app.inject(path);expect(r.statusCode).toBe(404);expect(r.body).not.toContain('Never public draft');}
 });
 it('uses dated Daily metadata with no run identity and preserves private noindex pages',async()=>{
  const dated=await app.inject('/daily?date=2026-09-22&utm_source=friend');expect(dated.statusCode).toBe(200);expect(dated.body).toContain('Daily Course');expect(dated.body).toContain(`${origin}/daily?date=2026-09-22`);expect(dated.body).toContain('/share-images/daily.png?date=2026-09-22');expect(dated.body).not.toContain('utm_source');
  const today=await app.inject('/daily');expect(today.body).toContain(`${origin}/daily?date=2026-09-23`);
  for(const path of ['/admin/feedback','/feedback','/daily?date=2026-09-23&run=private-run-token']){const r=await app.inject(path);expect(r.headers['x-robots-tag']).toContain('noindex');expect(r.headers['cache-control']).toContain('no-store');expect(r.body).not.toContain('property="og:image"');expect(r.body).not.toContain('private-run-token');}
  for(const path of ['/share-images/daily.png?date=2026-02-30','/share-images/daily.png?date=2026-09-24','/share-images/daily.png?date=2025-01-01','/share-images/holes/hello-cup.png?v=1&width=99999'])expect((await app.inject(path)).statusCode,path).toBe(400);
  expect((await app.inject('/api/thumbnails/hello-cup.svg?v=1')).headers['content-type']).toContain('image/svg+xml');
 });
});

describe('bounded share image rendering',()=>{
 it('renders a maximum-size board with distinct cell heights while bounding social-only elevation labels',async()=>{
  const h={...structuredClone(HOLES[0]),width:64,height:64,surfaces:Array.from({length:4096},(_,i)=>({x:i%64,y:Math.floor(i/64),elevation:i/512,kind:'fairway' as const}))};
  const preview=thumbnail(h,{maxElevationLabels:12,includeCellTitles:false});expect(preview.match(/data-elevation=/g)).toHaveLength(12);expect(preview.match(/width="1" height="1"/g)).toHaveLength(4096);
  const image=await new ShareImageRenderer().png(shareImageSvg({title:'A tall little garden',eyebrow:'64 × 64 board',description:'A real maximum-size preview',footer:'infini.golf',previews:[preview]}));verifyPng(image.body);
 });
 it('actually paints both bundled font families instead of silently dropping social-card text',async()=>{
  const renderer=new ShareImageRenderer(),start='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="white"/>',blank=await renderer.png(start+'</svg>');
  for(const family of ['Manrope','DM Sans']){
   const text=await renderer.png(start+`<text x="60" y="150" font-family="${family}" font-weight="${family==='Manrope'?700:400}" font-size="64" fill="#18342f">infini.golf — Share your green</text></svg>`);
   expect(text.body.equals(blank.body),family+' must produce visible glyph pixels').toBe(false);expect(text.body.length).toBeGreaterThan(blank.body.length+1000);
  }
 });
 it('escapes XML text and bounds the card layout without accepting user image URLs',()=>{
  const svg=shareImageSvg({title:'<script>alert("x")</script> & golf',eyebrow:'<bad>',description:'x '.repeat(3000),footer:'javascript:alert(1)',previews:[]});expect(svg).not.toContain('<script>');expect(svg).not.toContain('<bad>');expect(svg).toContain('&lt;script&gt;');expect(svg).not.toContain('href=');expect(svg.length).toBeLessThan(5000);
 });
 it('deduplicates pending renders, rejects overload and enforces byte/entry/expiry limits',async()=>{
  let now=0,calls=0,release!:()=>void;const gate=new Promise<void>(r=>release=r);
  const renderer=new ShareImageRenderer({maxPending:1,maxEntries:2,maxBytes:8,ttlMs:10,clock:()=>now,render:async svg=>{calls++;await gate;return Buffer.from(svg);}});
  const first=renderer.png('one'),duplicate=renderer.png('one');await expect(renderer.png('other')).rejects.toMatchObject({statusCode:503});release();expect((await first).body).toEqual((await duplicate).body);expect(calls).toBe(1);
  await renderer.png('two');expect(renderer.size).toBe(2);await renderer.png('three');expect(renderer.size).toBe(2);expect(renderer.byteLength).toBeLessThanOrEqual(8);
  now=11;await renderer.png('three');expect(calls).toBe(4);renderer.clear();expect(renderer.size).toBe(0);expect(renderer.byteLength).toBe(0);
  await expect(renderer.png('x'.repeat(1500001))).rejects.toMatchObject({statusCode:503});
  const oversized=new ShareImageRenderer({render:async()=>Buffer.alloc(3000001)});await expect(oversized.png('small-svg')).rejects.toMatchObject({statusCode:503});expect(oversized.size).toBe(0);
 });
});
