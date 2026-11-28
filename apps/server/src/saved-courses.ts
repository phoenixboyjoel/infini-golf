import {z} from 'zod';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {HoleSnapshot,SavedCourseEntry,SavedCoursesPage,SavedCourseTarget} from '@infini-golf/shared';
import {type Context,fail,parse} from './context.ts';
import {transaction} from './db.ts';
import {readCourse} from './courses.ts';
import {ensureShareLink} from './links.ts';

const LIMIT=100;
const targetSchema=z.object({kind:z.enum(['hole','course']),id:z.string().min(1).max(100),version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER)}).strict();
const key=(id:string,version:number)=>JSON.stringify([id,version]);
function viewer(ctx:Context,request:FastifyRequest){
  const userId=ctx.requireUser(request),expected=request.headers['x-saved-viewer'];
  if(expected!==undefined&&expected!==userId)fail(409,'Your account changed. Reload your saved courses before continuing.');
  return userId;
}

async function savedPage(ctx:Context,userId:string):Promise<SavedCoursesPage>{
  // Only identity and date are stored in the bookmark. Re-read public metadata
  // every time, including all constituent holes of an immutable course version.
  const rows=await ctx.db.prepare("SELECT s.kind,s.target_id,s.version,s.saved_at,h.json AS hole_json,h.removed,c.json AS course_json,l.code FROM saved_courses s LEFT JOIN holes h ON s.kind='hole' AND h.id=s.target_id AND h.version=s.version LEFT JOIN courses c ON s.kind='course' AND c.id=s.target_id AND c.version=s.version LEFT JOIN share_links l ON l.kind=s.kind AND l.target_id=s.target_id AND l.version=s.version WHERE s.user_id=? ORDER BY s.saved_at DESC,s.kind,s.target_id,s.version DESC LIMIT ?").all(userId,LIMIT);
  const courses=new Map<string,any>(),refs=new Map<string,{holeId:string;version:number}>();
  for(const row of rows)if(row.kind==='course'&&row.course_json){
    const course=JSON.parse(row.course_json);courses.set(key(row.target_id,row.version),course);
    for(const ref of course.holes)refs.set(key(ref.holeId,ref.version),ref);
  }
  const holes=new Set<string>();
  // At most 100 saved courses x 9 holes: one bounded query, not 900 round trips.
  if(refs.size){
    const values=[...refs.values()],where=values.map(()=>'(id=? AND version=?)').join(' OR ');
    for(const hole of await ctx.db.prepare('SELECT id,version FROM holes WHERE removed=0 AND ('+where+')').all(...values.flatMap(ref=>[ref.holeId,ref.version])))holes.add(key(hole.id,hole.version));
  }
  const items:SavedCourseEntry[]=[];
  for(const row of rows){
    const target:SavedCourseTarget={kind:row.kind,id:row.target_id,version:row.version};
    const unavailable:SavedCourseEntry={target,savedAt:row.saved_at,available:false,title:'Course unavailable'};
    const course=courses.get(key(target.id,target.version));
    if(target.kind==='hole'&&(!row.hole_json||row.removed)||target.kind==='course'&&(!course||!course.holes.length||course.holes.some((ref:any)=>!holes.has(key(ref.holeId,ref.version))))){items.push(unavailable);continue;}
    const content=target.kind==='hole'?JSON.parse(row.hole_json) as HoleSnapshot:course;
    const path=row.code?'/'+row.code:(await ensureShareLink(ctx,target.kind,target.id,target.version)).path;
    items.push({target,savedAt:row.saved_at,available:true,title:content.title,creatorName:content.creatorName,par:content.par,holeCount:target.kind==='hole'?1:content.holes.length,path,thumbnail:target.kind==='hole'?{id:target.id,version:target.version}:{id:content.holes[0].holeId,version:content.holes[0].version}});
  }
  return {viewerId:userId,items,limit:LIMIT};
}

export function registerSavedCourses(app:FastifyInstance,ctx:Context){
  app.get('/api/saved-courses',async request=>{const userId=viewer(ctx,request);parse(z.object({}).strict(),request.query);return savedPage(ctx,userId);});
  app.put('/api/saved-courses',async request=>transaction(ctx.db,async()=>{
    const userId=viewer(ctx,request),target=parse<SavedCourseTarget>(targetSchema,request.body);
    const exists=await ctx.db.prepare('SELECT 1 FROM saved_courses WHERE user_id=? AND kind=? AND target_id=? AND version=?').get(userId,target.kind,target.id,target.version);
    if(!exists){
      if(target.kind==='hole')await ctx.readHole(target.id,target.version);else await readCourse(ctx,target.id,target.version);
      if(Number((await ctx.db.prepare('SELECT COUNT(*) total FROM saved_courses WHERE user_id=?').get(userId))!.total)>=LIMIT)fail(429,'You can save up to 100 courses. Remove one before saving another.');
      await ensureShareLink(ctx,target.kind,target.id,target.version);
      await ctx.db.prepare('INSERT INTO saved_courses(user_id,kind,target_id,version,saved_at) VALUES(?,?,?,?,?)').run(userId,target.kind,target.id,target.version,ctx.now());
    }
    return savedPage(ctx,userId);
  }));
  app.delete('/api/saved-courses',async request=>transaction(ctx.db,async()=>{
    const userId=viewer(ctx,request),target=parse<SavedCourseTarget>(targetSchema,request.body);
    await ctx.db.prepare('DELETE FROM saved_courses WHERE user_id=? AND kind=? AND target_id=? AND version=?').run(userId,target.kind,target.id,target.version);
    return savedPage(ctx,userId);
  }));
}
