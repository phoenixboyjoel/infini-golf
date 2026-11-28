import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {HoleSnapshot,PerkId} from '@infini-golf/shared';
import {type Context,type Expedition,uid,hash,parse,fail} from './context.ts';
import {transaction,type Row} from './db.ts';
import {loadExpedition,saveExpedition} from './core.ts';
const id=z.string().min(1).max(100);
const ref=z.object({holeId:id,version:z.number().int().positive()}).strict();
export function makeManifest(holes:HoleSnapshot[],seed:number){
 let state=(seed>>>0)||1;
 const next=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0;};
 const pool=[...holes];for(let i=pool.length-1;i>0;i--){const j=next()%(i+1);[pool[i],pool[j]]=[pool[j],pool[i]];}
 return Array.from({length:5},(_,stage)=>[0,1].map(branch=>{const h=pool[(stage*2+branch)%pool.length];return {holeId:h.id,version:h.version};}));
}
export const PERKS:{id:PerkId;name:string;description:string}[]=[
 {id:'reserve',name:'Spare strokes',description:'Add 3 strokes to the remaining run budget.'},
 {id:'shield',name:'Water waiver',description:'Refund the next water penalty once this run.'},
 {id:'bank',name:'Bank study',description:'Extend the static bank aim preview.'},
 {id:'power',name:'Long putter',description:'Raise maximum shot power by a calibrated 15%.'},
 {id:'ice-brake',name:'Winter soles',description:'Increase braking while rolling on ice.'},
 {id:'sand-saver',name:'Sand saver',description:'Reduce the sand surface drag.'},
 {id:'phase',name:'Clock reader',description:'Preview the phase of timed moving obstacles.'},
 {id:'mulligan',name:'One more try',description:'Undo one shot to its prior state, once per run.'}
];
export function registerSocial(app:FastifyInstance,ctx:Context){
 const {db,now}=ctx;
 const refs=async()=>(await db.prepare('SELECT h.json FROM holes h JOIN (SELECT id,MAX(version) version FROM holes GROUP BY id) m ON m.id=h.id AND m.version=h.version WHERE h.official=1 AND h.removed=0 ORDER BY h.id').all()).map(r=>JSON.parse(r.json as string) as HoleSnapshot).filter(h=>!h.campaignId);
 const ensureDaily=async(date:string)=>transaction(db,async()=>{
  let d=await db.prepare('SELECT * FROM daily WHERE date=?').get(date) as Row|undefined;
  if(!d){const pool=await refs();if(!pool.length)return {id:`daily-${date}`,date,hole:null,holeId:null,version:null,title:'Unavailable course',available:false,resetAt:new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString(),archived:date!==now().slice(0,10)};const selected=pool[parseInt(hash(date).slice(0,8),16)%pool.length];await db.prepare('INSERT INTO daily VALUES(?,?,?,?)').run(`daily-${date}`,date,selected.id,selected.version);d=await db.prepare('SELECT * FROM daily WHERE date=?').get(date) as Row;}
  const record=await db.prepare('SELECT removed FROM holes WHERE id=? AND version=?').get(d.hole_id,d.version) as Row|undefined;
  const available=!!record&&!record.removed,hole=available?await ctx.readHole(d.hole_id,d.version):null;
  return {id:d.id,date:d.date,hole,holeId:d.hole_id,version:d.version,title:hole?.title||'Unavailable course',available,resetAt:new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString(),archived:date!==now().slice(0,10)};
 });
 app.get('/api/daily/legacy',async request=>{
  const q=parse<{date?:string}>(z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).strict(),request.query);const today=now().slice(0,10),date=q.date||today;
  const dateTime=Date.parse(date+'T00:00:00Z');if(!Number.isFinite(dateTime)||new Date(dateTime).toISOString().slice(0,10)!==date||date>today||dateTime<ctx.clock()-32*86400000)fail(400,'Choose today or an archive date from the previous 31 days.');
  const daily=await ensureDaily(date);const best=await db.prepare('SELECT MIN(strokes) strokes FROM attempts WHERE user_id=? AND daily_id=? AND completed=1').get(request.userId,daily.id) as Row,archive=[];
  for(let i=0;i<7;i++){const d=new Date(Date.parse(today+'T00:00:00Z')-(i+1)*86400000).toISOString().slice(0,10),item=await ensureDaily(d);archive.push({id:item.id,date:d,holeId:item.holeId,version:item.version,title:item.title,available:item.available});}
  return {...daily,best:best.strokes??null,archive};
 });
 const blocked=async(a:string,b:string)=>!!(await db.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)').get(a,b,b,a));
 const challengeView=async(token:string,userId:string)=>transaction(db,async()=>{
  const row=await db.prepare('SELECT * FROM challenges WHERE token=?').get(token) as Row|undefined;if(!row)fail(404,'Invitation not found.');if(await blocked(row.creator_id,userId))fail(403,'This invitation is not available.');
  const participants=[];
  for(const m of await db.prepare('SELECT m.*,u.name FROM challenge_members m JOIN users u ON u.id=m.user_id WHERE m.token=?').all(token) as Row[]){
   const scores=await db.prepare('SELECT stage,strokes,elapsed_ms AS elapsedMs,completed FROM challenge_scores WHERE token=? AND user_id=? ORDER BY stage').all(token,m.user_id) as Row[];
   participants.push({id:m.user_id,name:m.name,status:m.status,scores,nextHole:scores.length,strokes:scores.reduce((sum,s)=>sum+s.strokes,0),elapsedMs:scores.reduce((sum,s)=>sum+s.elapsedMs,0),finished:scores.length===JSON.parse(row.holes).length,completed:scores.every(s=>!!s.completed)});
  }
  const active=participants.filter(p=>p.status==='accepted');const finished=active.filter(p=>p.finished&&p.completed).sort((a,b)=>a.strokes-b.strokes||a.elapsedMs-b.elapsedMs);const tied=active.length>1&&active.every(p=>p.finished)&&finished[0]?finished.filter(p=>p.strokes===finished[0].strokes&&p.elapsedMs===finished[0].elapsedMs).map(p=>p.id):[];const winner=tied.length===1?tied[0]:null;
  return {token,title:row.title,creatorId:row.creator_id,holes:JSON.parse(row.holes),participants,winnerId:winner,tiedWinnerIds:tied.length>1?tied:[],status:row.expires_at<=ctx.clock()?'expired':row.status,expiresAt:new Date(row.expires_at).toISOString(),url:`${ctx.origin}/challenge/${token}`,joined:participants.some(p=>p.id===userId&&p.status==='accepted'),rules:'One committed attempt per hole. Connected wall-clock time includes pauses and is at least the verified replay duration. DNF cannot beat a completed scorecard. Exact stroke/time ties draw.'};
 });
 const createChallenge=async(userId:string,holes:{holeId:string;version:number}[],title:string)=>transaction(db,async()=>{
  for(const h of holes)await ctx.readHole(h.holeId,h.version);const token=randomBytes(24).toString('base64url');
  await db.prepare('INSERT INTO challenges VALUES(?,?,?,?,?,?,?)').run(token,userId,title,JSON.stringify(holes),ctx.clock(),ctx.clock()+14*86400000,'open');await db.prepare('INSERT INTO challenge_members VALUES(?,?,?,?)').run(token,userId,'accepted',now());return challengeView(token,userId);
 });
 app.post('/api/challenges',async request=>{const body=parse<{title:string;holes:{holeId:string;version:number}[]}>(z.object({title:z.string().trim().min(1).max(60).default('Friendly three'),holes:z.array(ref).min(1).max(9)}).strict(),request.body);return createChallenge(request.userId,body.holes,body.title);});
 app.get('/api/challenges',async request=>transaction(db,async()=>{const views=[];for(const r of await db.prepare('SELECT token FROM challenge_members WHERE user_id=? ORDER BY joined_at DESC LIMIT 50').all(request.userId) as Row[]){const c=await db.prepare('SELECT creator_id FROM challenges WHERE token=?').get(r.token) as Row;if(!await blocked(c.creator_id,request.userId))views.push(await challengeView(r.token,request.userId));}return views;}));
 app.get('/api/challenges/:token',async request=>challengeView((request.params as {token:string}).token,request.userId));
 app.post('/api/challenges/:token/accept',async request=>transaction(db,async()=>{
  const token=(request.params as {token:string}).token;const c=await challengeView(token,request.userId);if(c.status!=='open')fail(410,'This challenge is closed or expired.');
  const member=await db.prepare('SELECT status FROM challenge_members WHERE token=? AND user_id=?').get(token,request.userId) as Row|undefined;if(member?.status==='declined')fail(409,'You declined this invitation. Ask for a rematch link.');
  if(c.participants.length>=8&&!member)fail(409,'This private scorecard has reached eight players.');
  await db.prepare('INSERT OR IGNORE INTO challenge_members VALUES(?,?,?,?)').run(token,request.userId,'accepted',now());return challengeView(token,request.userId);
 }));
 app.post('/api/challenges/:token/decline',async request=>transaction(db,async()=>{const token=(request.params as {token:string}).token;await challengeView(token,request.userId);await db.prepare('INSERT INTO challenge_members VALUES(?,?,?,?) ON CONFLICT(token,user_id) DO UPDATE SET status=excluded.status').run(token,request.userId,'declined',now());return {ok:true};}));
 app.post('/api/challenges/:token/rematch',async request=>transaction(db,async()=>{const c=await challengeView((request.params as {token:string}).token,request.userId);if(!c.joined)fail(403,'Only participants can create a rematch.');return createChallenge(request.userId,c.holes,('Rematch: '+c.title).slice(0,60));}));
 app.get('/api/friends',async request=>({code:request.userId,friends:await db.prepare('SELECT f.*,u.id,u.name FROM friends f JOIN users u ON u.id=CASE WHEN f.requester_id=? THEN f.recipient_id ELSE f.requester_id END WHERE f.requester_id=? OR f.recipient_id=?').all(request.userId,request.userId,request.userId),blocked:await db.prepare('SELECT blocked_id FROM blocks WHERE user_id=?').all(request.userId)}));
 app.post('/api/friends',async request=>transaction(db,async()=>{
  const body=parse<{friendCode:string}>(z.object({friendCode:id}).strict(),request.body);if(body.friendCode===request.userId)fail(400,'Use your friend’s code.');if(!await db.prepare('SELECT id FROM users WHERE id=?').get(body.friendCode))fail(404,'Friend code not found.');if(await blocked(request.userId,body.friendCode))fail(403,'This friend request is not available.');
  await db.prepare('INSERT OR IGNORE INTO friends VALUES(?,?,?,?)').run(request.userId,body.friendCode,'pending',now());return {ok:true};
 }));
 app.post('/api/friends/:id/accept',async request=>transaction(db,async()=>{const other=(request.params as {id:string}).id;if(await blocked(other,request.userId))fail(403,'This friend request is not available.');if(!(await db.prepare("UPDATE friends SET status='accepted' WHERE requester_id=? AND recipient_id=? AND status='pending'").run(other,request.userId)).changes)fail(404,'Pending request not found.');return {ok:true};}));
 app.post('/api/blocks',async request=>transaction(db,async()=>{const body=parse<{userId:string}>(z.object({userId:id}).strict(),request.body);if(body.userId===request.userId)fail(400,'Cannot block yourself.');if(!await db.prepare('SELECT id FROM users WHERE id=?').get(body.userId))fail(404,'Player not found.');await db.prepare('INSERT OR IGNORE INTO blocks VALUES(?,?)').run(request.userId,body.userId);await db.prepare('DELETE FROM friends WHERE (requester_id=? AND recipient_id=?) OR (requester_id=? AND recipient_id=?)').run(request.userId,body.userId,body.userId,request.userId);return {ok:true};}));
 app.get('/api/expeditions',async request=>({runs:(await db.prepare('SELECT json FROM expeditions WHERE user_id=? ORDER BY updated_at DESC LIMIT 20').all(request.userId) as Row[]).map(r=>JSON.parse(r.json)),perks:PERKS}));
 app.post('/api/expeditions',async request=>transaction(db,async()=>{
  const body=parse<{seed?:number}>(z.object({seed:z.number().int().min(1).max(2147483647).optional()}).strict(),request.body||{});const seed=body.seed||randomBytes(4).readUInt32LE()%2147483647+1;const run:Expedition={id:uid(),seed,stage:0,budget:20,status:'choosing',manifest:makeManifest(await refs(),seed),perks:[],offers:[],history:[],rewarded:false,consumed:[]};
  await db.prepare('INSERT INTO expeditions VALUES(?,?,?,?)').run(run.id,request.userId,JSON.stringify(run),now());return run;
 }));
 app.get('/api/expeditions/:id',async request=>loadExpedition(ctx,request.userId,(request.params as {id:string}).id));
 app.post('/api/expeditions/:id/phase-preview',async request=>transaction(db,async()=>{const run=await loadExpedition(ctx,request.userId,(request.params as {id:string}).id);if(run.status!=='playing'||!run.perks.includes('phase')||run.consumed.includes('phase'))fail(409,'The one-use clock preview is unavailable for this expedition.');run.consumed.push('phase');await saveExpedition(ctx,request.userId,run);return {used:true,offsetTicks:120};}));
 app.post('/api/expeditions/:id/choose',async request=>transaction(db,async()=>{
  const body=parse<{choice:number}>(z.object({choice:z.number().int().min(0).max(1)}).strict(),request.body);const run=await loadExpedition(ctx,request.userId,(request.params as {id:string}).id);if(run.status!=='choosing')fail(409,'This expedition is not awaiting a hole choice.');run.selected=run.manifest[run.stage][body.choice];await ctx.readHole(run.selected.holeId,run.selected.version);run.status='playing';await saveExpedition(ctx,request.userId,run);return run;
 }));
 app.post('/api/expeditions/:id/perk',async request=>transaction(db,async()=>{
  const body=parse<{perk:PerkId}>(z.object({perk:z.enum(['reserve','shield','bank','power','ice-brake','sand-saver','phase','mulligan'])}).strict(),request.body);const run=await loadExpedition(ctx,request.userId,(request.params as {id:string}).id);if(run.status!=='perk'||!run.offers.includes(body.perk))fail(409,'Choose one of the perks offered for this stage.');if(body.perk==='reserve')run.budget+=3;else run.perks.push(body.perk);run.offers=[];run.status='choosing';await saveExpedition(ctx,request.userId,run);return run;
 }));
 app.post('/api/expeditions/:id/abandon',async request=>transaction(db,async()=>{const run=await loadExpedition(ctx,request.userId,(request.params as {id:string}).id);if(!['won','lost','abandoned'].includes(run.status)){run.status='abandoned';await saveExpedition(ctx,request.userId,run);}return run;}));
}
