import {z} from 'zod';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {FeedbackCategory,FeedbackStatus,FeedbackItem,FeedbackPage,FeedbackReceipt} from '@infini-golf/shared';
import {type Context,fail,parse,hash,uid} from './context.ts';
import {transaction,type Row} from './db.ts';

const category=z.enum(['glitch','idea','tip','other']),status=z.enum(['new','reviewing','planned','resolved']);
const singleLine=z.string().trim().refine(value=>!/[\u0000-\u001f\u007f]/.test(value),'Use a single line of plain text.');
const message=z.string().trim().min(1).max(4000).refine(value=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value),'Use plain text.');
const idempotencyKey=z.string().trim().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/,'Use an ordinary retry key.');
const pagination={page:z.coerce.number().int().min(1).max(10000).default(1),pageSize:z.coerce.number().int().min(1).max(50).default(20)};
const courseUrl=z.string().trim().max(300).refine(value=>{
 if(!value)return true;if(/[\\\s\u0000-\u001f\u007f]/.test(value))return false;
 if(/^[a-z0-9]{7}$/i.test(value))return true;
 if(value.startsWith('/')&&!value.startsWith('//'))return true;
 try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}
},'Use a course code, game path, or HTTP(S) URL.');
const submission=z.object({idempotencyKey,category,subject:singleLine.pipe(z.string().min(3).max(120)),message,courseUrl:courseUrl.optional(),device:singleLine.pipe(z.string().max(300)).optional()}).strict();
const receipt='Feedback received. You can read replies here.';
type Submission={idempotencyKey:string;category:FeedbackCategory;subject:string;message:string;courseUrl?:string;device?:string};
type PageQuery={page:number;pageSize:number;category?:FeedbackCategory;status?:FeedbackStatus;q?:string};
const feedbackId=(request:FastifyRequest)=>parse<{id:string}>(z.object({id:z.string().uuid()}).strict(),request.params).id;

async function requireAdmin(ctx:Context,request:FastifyRequest){
 const userId=ctx.requireUser(request),user=await ctx.db.prepare('SELECT role,email,password_hash FROM users WHERE id=?').get(userId);
 if(!user||user.role!=='staff'||!user.email?.trim()||!user.password_hash?.trim())fail(403,'A registered administrator account is required.');
 return userId;
}
function item(row:Row,replies:Row[],admin:boolean):FeedbackItem {
 return {id:row.id,category:row.category,subject:row.subject,message:row.message,courseUrl:row.course_url,device:row.device,status:row.status,createdAt:row.created_at,updatedAt:row.updated_at,replies:replies.map(r=>({id:r.id,message:r.message,createdAt:r.created_at})),...(admin?{author:{id:row.user_id,name:row.author_name,isGuest:!row.author_email}}:{})};
}
const readSql='SELECT f.*,u.name AS author_name,u.email AS author_email FROM feedback f JOIN users u ON u.id=f.user_id';
async function read(ctx:Context,id:string,userId?:string):Promise<FeedbackItem>{
 const row=await ctx.db.prepare(readSql+' WHERE f.id=?'+(userId?' AND f.user_id=?':'')).get(id,...(userId?[userId]:[]));
 if(!row)fail(404,'Feedback not found.');
 const replies=await ctx.db.prepare('SELECT id,message,created_at FROM feedback_replies WHERE feedback_id=? ORDER BY created_at,id').all(id);
 return item(row,replies,!userId);
}
async function page(ctx:Context,query:PageQuery,userId?:string):Promise<FeedbackPage>{
 const predicates:string[]=[],args:unknown[]=[];
 if(userId){predicates.push('f.user_id=?');args.push(userId);}
 if(query.category){predicates.push('f.category=?');args.push(query.category);}
 if(query.status){predicates.push('f.status=?');args.push(query.status);}
 if(query.q){const pattern='%'+query.q.toLowerCase().replace(/[!%_]/g,char=>'!'+char)+'%';predicates.push("(LOWER(f.subject) LIKE ? ESCAPE '!' OR LOWER(f.message) LIKE ? ESCAPE '!' OR LOWER(u.name) LIKE ? ESCAPE '!')");args.push(pattern,pattern,pattern);}
 const where=predicates.length?' WHERE '+predicates.join(' AND '):'';
 const total=Number((await ctx.db.prepare('SELECT COUNT(*) total FROM feedback f JOIN users u ON u.id=f.user_id'+where).get(...args))!.total);
 const rows=await ctx.db.prepare(readSql+where+' ORDER BY f.updated_at DESC,f.id DESC LIMIT ? OFFSET ?').all(...args,query.pageSize,(query.page-1)*query.pageSize);
 const replies=rows.length?await ctx.db.prepare('SELECT id,feedback_id,message,created_at FROM feedback_replies WHERE feedback_id IN ('+rows.map(()=>'?').join(',')+') ORDER BY created_at,id').all(...rows.map(r=>r.id)):[];
 return {items:rows.map(row=>item(row,replies.filter(reply=>reply.feedback_id===row.id),!userId)),total,page:query.page,pageSize:query.pageSize};
}

export async function registerFeedback(app:FastifyInstance,ctx:Context){
 const {db}=ctx;
 app.get('/api/feedback',async request=>page(ctx,parse<PageQuery>(z.object(pagination).strict(),request.query),ctx.requireUser(request)));
 app.get('/api/feedback/:id',async request=>read(ctx,feedbackId(request),ctx.requireUser(request)));
 app.post('/api/feedback',async request=>transaction(db,async()=>{
  const userId=ctx.requireUser(request),body=parse<Submission>(submission,request.body),requestHash=hash({...body,courseUrl:body.courseUrl||'',device:body.device||''});
  const previous=await db.prepare('SELECT id,request_hash FROM feedback WHERE user_id=? AND idempotency_key=?').get(userId,body.idempotencyKey);
  if(previous){if(previous.request_hash!==requestHash)fail(409,'This retry key belongs to different feedback.');return {feedback:await read(ctx,previous.id,userId),receipt} satisfies FeedbackReceipt;}
  const count=async(milliseconds:number)=>Number((await db.prepare('SELECT COUNT(*) total FROM feedback WHERE user_id=? AND created_at>?').get(userId,new Date(ctx.clock()-milliseconds).toISOString()))!.total);
  if(await count(3600000)>=5||await count(86400000)>=20)fail(429,'You can send five feedback messages per hour and twenty per day. Please try again later.');
  const id=uid(),now=ctx.now();
  await db.prepare('INSERT INTO feedback(id,user_id,idempotency_key,request_hash,category,subject,message,course_url,device,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id,userId,body.idempotencyKey,requestHash,body.category,body.subject,body.message,body.courseUrl||'',body.device||'','new',now,now);
  return {feedback:await read(ctx,id,userId),receipt} satisfies FeedbackReceipt;
 }));
 app.get('/api/admin/feedback',async request=>{await requireAdmin(ctx,request);return page(ctx,parse<PageQuery>(z.object({...pagination,category:category.optional(),status:status.optional(),q:singleLine.pipe(z.string().max(100)).optional()}).strict(),request.query));});
 app.get('/api/admin/feedback/:id',async request=>{await requireAdmin(ctx,request);return read(ctx,feedbackId(request));});
 app.post('/api/admin/feedback/:id/replies',async request=>transaction(db,async()=>{
  const authorId=await requireAdmin(ctx,request),id=feedbackId(request),body=parse<{idempotencyKey:string;message:string}>(z.object({idempotencyKey,message}).strict(),request.body),requestHash=hash({id,message:body.message});
  await read(ctx,id);
  const previous=await db.prepare('SELECT request_hash FROM feedback_replies WHERE author_id=? AND idempotency_key=?').get(authorId,body.idempotencyKey);
  if(previous){if(previous.request_hash!==requestHash)fail(409,'This retry key belongs to a different reply.');return read(ctx,id);}
  const replyId=uid(),now=ctx.now();
  await db.prepare('INSERT INTO feedback_replies(id,feedback_id,author_id,idempotency_key,request_hash,message,created_at) VALUES(?,?,?,?,?,?,?)').run(replyId,id,authorId,body.idempotencyKey,requestHash,body.message,now);
  await db.prepare('UPDATE feedback SET updated_at=? WHERE id=?').run(now,id);
  await ctx.audit(authorId,'feedback_replied',id,{replyId});
  return read(ctx,id);
 }));
 app.patch('/api/admin/feedback/:id',async request=>transaction(db,async()=>{
  const authorId=await requireAdmin(ctx,request),id=feedbackId(request),body=parse<{status:FeedbackStatus}>(z.object({status}).strict(),request.body),previous=await read(ctx,id);
  if(previous.status!==body.status){await db.prepare('UPDATE feedback SET status=?,updated_at=? WHERE id=?').run(body.status,ctx.now(),id);await ctx.audit(authorId,'feedback_status_changed',id,{from:previous.status,to:body.status});}
  return read(ctx,id);
 }));
}
