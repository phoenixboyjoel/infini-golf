import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import {replaySchema,type AttemptResult,type DailyCourseManifest,type DailyCourseRun,type DailyCourseScore,type DailyCourseView,type DailyRunResponse,type HoleSnapshot,type Replay} from '@infini-golf/shared';
import {generateDailyCourse} from '@infini-golf/content';
import {fail,hash,parse,uid,type Context} from './context.ts';
import {transaction,type Row} from './db.ts';

const dayMs=86400000;
const dateSchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
function dateStart(date:string){const ms=Date.parse(date+'T00:00:00Z');if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)fail(400,'Choose a valid UTC calendar date.');return ms;}
async function courseRow(ctx:Context,id:string){const row=await ctx.db.prepare('SELECT * FROM daily_courses WHERE id=?').get(id) as Row|undefined;if(!row)fail(404,'Daily course not found.');return row;}
export async function ensureDailyCourse(ctx:Context,date:string):Promise<DailyCourseManifest>{
 const existing=await ctx.db.prepare('SELECT json FROM daily_courses WHERE date=?').get(date) as Row|undefined;if(existing)return JSON.parse(existing.json);
 const start=dateStart(date),generated=generateDailyCourse(date);
 const course:DailyCourseManifest={...generated,holes:generated.holes.map(h=>({...h,hash:hash(h)}))};
 if(course.date!==date||course.holes.length!==4||new Set(course.holes.map(h=>h.id)).size!==4)fail(500,'Daily generation did not produce four unique holes.');
 return transaction(ctx.db,async()=>{
  const prior=await ctx.db.prepare('SELECT json FROM daily_courses WHERE date=?').get(date) as Row|undefined;if(prior)return JSON.parse(prior.json);
  await ctx.db.prepare('INSERT INTO daily_courses VALUES(?,?,?,?,?,?,?)').run(course.id,date,JSON.stringify(course),hash(course),start,start+dayMs,ctx.now());
  for(const [stage,h] of course.holes.entries())await ctx.db.prepare('INSERT INTO daily_course_holes VALUES(?,?,?,?,?,?)').run(h.id,h.version,course.id,stage,JSON.stringify(h),h.hash!);
  return course;
 });
}
export async function isDailyHole(ctx:Context,id:string,version?:number){return !!(await ctx.db.prepare(`SELECT 1 FROM daily_course_holes WHERE id=?${version?' AND version=?':''}`).get(...(version?[id,version]:[id])));}
export async function readDailyHole(ctx:Context,id:string,version:number):Promise<HoleSnapshot>{
 const row=await ctx.db.prepare('SELECT json FROM daily_course_holes WHERE id=? AND version=?').get(id,version) as Row|undefined;if(!row)fail(404,'This Daily course hole could not be found.');return JSON.parse(row.json);
}
export async function dailyCheckpointReplay(ctx:Context,ticketId:string):Promise<Replay|undefined>{
 const saved=await ctx.db.prepare('SELECT replay FROM daily_replay_checkpoints WHERE ticket_id=?').get(ticketId) as Row|undefined;return saved?JSON.parse(saved.replay):undefined;
}
export async function assertDailyCheckpointPrefix(ctx:Context,ticketId:string,replay:Replay){
 const saved=await dailyCheckpointReplay(ctx,ticketId);if(!saved)return;
 if(replay.physicsVersion!==saved.physicsVersion||replay.catalogVersion!==saved.catalogVersion||replay.seed!==saved.seed||replay.endTick<saved.endTick||replay.commands.length<saved.commands.length||saved.commands.some((c,i)=>hash(c)!==hash(replay.commands[i]))||replay.commands.slice(saved.commands.length).some(c=>c.tick<saved.endTick))fail(409,'This replay changes or removes saved Daily play. Resume the saved ball and stroke count, or restart the whole course.');
}
async function ownedRun(ctx:Context,userId:string,id:string){const row=await ctx.db.prepare('SELECT * FROM daily_course_runs WHERE id=? AND user_id=?').get(id,userId) as Row|undefined;if(!row)fail(404,'This Daily run does not belong to your player.');return row;}
export async function dailyRunView(ctx:Context,userId:string,id:string):Promise<DailyCourseRun>{return transaction(ctx.db,async()=>{
 const run=await ownedRun(ctx,userId,id),course=JSON.parse((await courseRow(ctx,run.course_id)).json) as DailyCourseManifest;
 const scores=(await ctx.db.prepare('SELECT stage,strokes,elapsed_ms AS elapsedMs,completed FROM daily_course_scores WHERE run_id=? ORDER BY stage').all(id)).map(r=>({stage:Number(r.stage),strokes:Number(r.strokes),elapsedMs:Number(r.elapsedMs),completed:!!r.completed}));
 const status=run.status==='playing'&&ctx.clock()>=run.deadline_at?'expired':run.status,stage=scores.length,next=course.holes[stage];
 return {id:run.id,date:run.date,courseId:run.course_id,status,stage,startedAt:run.started_at,elapsedMs:run.status==='playing'?Math.max(run.elapsed_ms,Math.min(ctx.clock(),run.deadline_at)-run.started_at):run.elapsed_ms,strokes:run.strokes,scores,...(status==='playing'&&next?{nextHole:{holeId:next.id,version:next.version}}:{}),resetAt:new Date(run.deadline_at).toISOString()};
});}
export async function refreshedDailyResult(ctx:Context,userId:string,result:AttemptResult):Promise<AttemptResult>{
 return {...result,profile:await ctx.profile(userId),...(result.dailyRun?{dailyRun:await dailyRunView(ctx,userId,result.dailyRun.id)}:{})};
}
export async function requireDailyStage(ctx:Context,userId:string,runId:string,holeId:string,version:number,receivedAt=ctx.clock()):Promise<Row&{stage:number}>{
 const run=await ownedRun(ctx,userId,runId);
 if(receivedAt<run.started_at||receivedAt>=run.deadline_at)fail(410,'This Daily course closed at midnight UTC. Start today’s course for a new score.');
 if(run.status!=='playing')fail(409,'This Daily run ended or was restarted. Open your current whole-course run.');
 const stage=(await ctx.db.prepare('SELECT COUNT(*) n FROM daily_course_scores WHERE run_id=?').get(runId) as Row).n;
 const next=await ctx.db.prepare('SELECT id,version FROM daily_course_holes WHERE course_id=? AND stage=?').get(run.course_id,stage) as Row|undefined;
 if(!next||next.id!==holeId||next.version!==version)fail(409,'Play the next hole in this Daily run in order.');
 return {...run,stage};
}
// Called inside the same transaction that records the verified attempt.
export async function commitDailyStage(ctx:Context,userId:string,ticket:Row,result:AttemptResult,receivedAt:number){
 const run=await requireDailyStage(ctx,userId,ticket.daily_run_id,result.holeId,result.version,receivedAt);
 await ctx.db.prepare('INSERT INTO daily_course_scores VALUES(?,?,?,?,?,?,?,?,?)').run(run.id,run.stage,result.id,result.holeId,result.version,result.strokes,result.elapsedMs,+result.completed,receivedAt);
 const scores=await ctx.db.prepare('SELECT SUM(strokes) strokes FROM daily_course_scores WHERE run_id=?').get(run.id) as Row;
 const completed=result.completed&&run.stage===3,status=!result.completed?'dnf':completed?'completed':'playing';
 const previous=await ctx.db.prepare('SELECT received_at FROM daily_course_scores WHERE run_id=? AND stage=?').get(run.id,run.stage-1) as Row|undefined;
 // Include time between holes even if a client submits simulated ticks faster than wall time.
 const between=Math.max(0,ticket.started_at-(previous?.received_at??run.started_at));
 const elapsed=Math.max(receivedAt-run.started_at,run.elapsed_ms+between+result.elapsedMs);
 if(run.started_at+elapsed>=run.deadline_at)fail(410,'This Daily run cannot finish within its UTC window, including the verified play time.');
 await ctx.db.prepare('UPDATE daily_course_runs SET status=?,finished_at=?,strokes=?,elapsed_ms=? WHERE id=?').run(status,status==='playing'?null:receivedAt,scores.strokes,elapsed,run.id);
 if(completed&&(await ctx.db.prepare('SELECT role FROM users WHERE id=?').get(userId) as Row).role==='player'){
  const grant=await ctx.grant(userId,`daily:daily-${run.date}`,'Daily Course completion',100,50);
  result.reward.xp+=grant.xp;result.reward.coins+=grant.coins;result.reward.partIds.push(...grant.partIds);
 }
 result.dailyRun=await dailyRunView(ctx,userId,run.id);
}
export async function dailyLeaderboard(ctx:Context,courseId:string):Promise<DailyCourseScore[]>{
 const rows=await ctx.db.prepare(`WITH best AS (
  SELECT r.*,u.name,ROW_NUMBER() OVER(PARTITION BY r.user_id ORDER BY r.strokes,r.elapsed_ms,r.finished_at,r.id) personal
  FROM daily_course_runs r JOIN users u ON u.id=r.user_id WHERE r.course_id=? AND r.status='completed' AND u.role='player'
  AND (SELECT COUNT(*) FROM daily_course_scores s WHERE s.run_id=r.id AND s.completed=1)=4)
 SELECT * FROM best WHERE personal=1 ORDER BY strokes,elapsed_ms,finished_at,id`).all(courseId) as Row[];
 let rank=0;return rows.map((r,i)=>{if(!i||r.strokes!==rows[i-1].strokes||r.elapsed_ms!==rows[i-1].elapsed_ms)rank=i+1;return {rank,userId:r.user_id,name:r.name,strokes:r.strokes,elapsedMs:r.elapsed_ms,completedAt:new Date(r.finished_at).toISOString(),runId:r.id};});
}
async function runResponse(ctx:Context,userId:string,id:string):Promise<DailyRunResponse>{const run=await dailyRunView(ctx,userId,id);return {course:JSON.parse((await courseRow(ctx,run.courseId)).json),run,serverNow:ctx.now()};}
export function registerDaily(app:FastifyInstance,ctx:Context){
 app.post('/api/daily/runs/:id/checkpoint',{bodyLimit:24000},async request=>{
  const receivedAt=ctx.clock(),runId=(request.params as {id:string}).id;
  const body=parse<{ticketId:string;replay:Replay}>(z.object({ticketId:z.string().uuid(),replay:replaySchema}).strict(),request.body);
  if(body.replay.endTick>120*600)fail(422,'Daily replay checkpoints fit within ten simulated minutes.');
  const ticket=await ctx.db.prepare('SELECT * FROM tickets WHERE id=? AND user_id=? AND daily_run_id=?').get(body.ticketId,request.userId,runId) as Row|undefined;if(!ticket)fail(404,'Daily attempt ticket not found for this run and player.');
  const replayHash=hash(body.replay),ack=(r:Row)=>({ticketId:ticket.id,commandCount:JSON.parse(r.replay).commands.length,endTick:JSON.parse(r.replay).endTick,savedAt:r.saved_at});
  const saved=await ctx.db.prepare('SELECT * FROM daily_replay_checkpoints WHERE ticket_id=?').get(ticket.id) as Row|undefined;if(saved?.hash===replayHash)return ack(saved);
  if(ticket.attempt_id)fail(409,'This Daily hole has already been submitted.');
  await requireDailyStage(ctx,request.userId,runId,ticket.hole_id,ticket.version,receivedAt);await assertDailyCheckpointPrefix(ctx,ticket.id,body.replay);
  const verified=await ctx.verifier.verify(JSON.parse(ticket.snapshot),body.replay);if(!verified.valid)fail(422,verified.error||'The Daily replay checkpoint failed simulation verification.');
  return transaction(ctx.db,async()=>{
   const latest=await ctx.db.prepare('SELECT * FROM daily_replay_checkpoints WHERE ticket_id=?').get(ticket.id) as Row|undefined;if(latest?.hash===replayHash)return ack(latest);
   const current=await ctx.db.prepare('SELECT attempt_id FROM tickets WHERE id=?').get(ticket.id) as Row;if(current.attempt_id)fail(409,'This Daily hole was submitted while its checkpoint was being verified.');
   await requireDailyStage(ctx,request.userId,runId,ticket.hole_id,ticket.version,receivedAt);await assertDailyCheckpointPrefix(ctx,ticket.id,body.replay);
   const checkpoint={replay:JSON.stringify(body.replay),saved_at:ctx.now()};
   await ctx.db.prepare('INSERT INTO daily_replay_checkpoints VALUES(?,?,?,?) ON CONFLICT(ticket_id) DO UPDATE SET replay=excluded.replay,hash=excluded.hash,saved_at=excluded.saved_at').run(ticket.id,checkpoint.replay,replayHash,checkpoint.saved_at);
   return ack(checkpoint);
  });
 });
 app.get('/api/daily',async request=>transaction(ctx.db,async()=>{
  const {date}=parse<{date?:string}>(z.object({date:dateSchema.optional()}).strict(),request.query),today=ctx.now().slice(0,10),selected=date||today,start=dateStart(selected);
  if(selected>today||start<dateStart(today)-31*dayMs)fail(400,'Choose today or a Daily course from the previous 31 UTC dates.');
  const course=await ensureDailyCourse(ctx,selected),all=await dailyLeaderboard(ctx,course.id),latest=await ctx.db.prepare('SELECT id FROM daily_course_runs WHERE user_id=? AND course_id=? ORDER BY started_at DESC,rowid DESC LIMIT 1').get(request.userId,course.id) as Row|undefined;
  const latestRun=latest?await dailyRunView(ctx,request.userId,latest.id):null,archive:DailyCourseView['archive']=[];
  for(let i=0;i<7;i++){const c=await ensureDailyCourse(ctx,new Date(dateStart(today)-(i+1)*dayMs).toISOString().slice(0,10));archive.push({id:c.id,date:c.date,title:c.title,weekday:c.weekday,difficultyLevel:c.difficultyLevel,available:true});}
  const view:DailyCourseView={...course,available:true,serverNow:ctx.now(),resetAt:new Date(start+dayMs).toISOString(),archived:selected!==today,leaderboard:all.slice(0,100),myBest:all.find(r=>r.userId===request.userId)||null,activeRun:latestRun?.status==='playing'?latestRun:null,latestRun,archive};
  return view;
 }));
 app.post('/api/daily/runs',async request=>{
  const {restart}=parse<{restart?:boolean}>(z.object({restart:z.boolean().optional()}).strict(),request.body||{});
  return transaction(ctx.db,async()=>{
   const date=ctx.now().slice(0,10),course=await ensureDailyCourse(ctx,date),start=dateStart(date);
   const active=await ctx.db.prepare("SELECT id FROM daily_course_runs WHERE user_id=? AND date=? AND status='playing'").get(request.userId,date) as Row|undefined;
   if(active&&!restart)return runResponse(ctx,request.userId,active.id);
   if(active)await ctx.db.prepare("UPDATE daily_course_runs SET status='abandoned',finished_at=?,elapsed_ms=MAX(elapsed_ms,?-started_at) WHERE id=?").run(ctx.clock(),ctx.clock(),active.id);
   const id=uid();await ctx.db.prepare("INSERT INTO daily_course_runs VALUES(?,?,?,?,'playing',?,?,NULL,0,0)").run(id,request.userId,course.id,date,ctx.clock(),start+dayMs);
   return runResponse(ctx,request.userId,id);
  });
 });
 app.get('/api/daily/runs/:id',async request=>runResponse(ctx,request.userId,(request.params as {id:string}).id));
}
