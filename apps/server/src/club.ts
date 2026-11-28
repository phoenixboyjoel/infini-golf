import {z} from 'zod';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {ClubAdminPage,ClubFeed,ClubMessage,ClubReportReason} from '@infini-golf/shared';
import {type Context,fail,parse,hash,uid} from './context.ts';
import {transaction,type Row} from './db.ts';

const retryKey=z.string().trim().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/);
const plainText=(maximum:number)=>z.string().trim().min(1).max(maximum).refine(value=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value),'Use plain text without control characters.');
const reportReason=z.enum(['spam','harassment','unsafe','other']);
const reportStatus=z.enum(['open','resolved']);
const registeredSql="email IS NOT NULL AND trim(email)<>'' AND password_hash IS NOT NULL AND trim(password_hash)<>''";
const messageView=(row:Row):ClubMessage=>({id:row.id,author:{id:row.user_id,name:row.author_name},message:row.message,createdAt:row.created_at});
const pathId=(request:FastifyRequest)=>parse<{id:string}>(z.object({id:z.string().uuid()}).strict(),request.params).id;
function viewer(ctx:Context,request:FastifyRequest){
  const userId=ctx.requireUser(request),expected=request.headers['x-club-viewer'];
  if(expected!==undefined&&expected!==userId)fail(409,'Your account changed. Reload the Club before continuing.');
  return userId;
}

async function account(ctx:Context,request:FastifyRequest,staff=false){
  const userId=viewer(ctx,request),user=await ctx.db.prepare('SELECT id,name,role,email,password_hash FROM users WHERE id=?').get(userId);
  if(!user?.email?.trim()||!user.password_hash?.trim()||(staff&&user.role!=='staff'))fail(403,staff?'A registered staff account is required.':'Sign in to a registered account to join the conversation.');
  return user;
}
async function targetAccount(ctx:Context,userId:string){
  const user=await ctx.db.prepare('SELECT id,name FROM users WHERE id=? AND '+registeredSql).get(userId);
  if(!user)fail(404,'This registered player could not be found.');
  return user;
}
async function restriction(ctx:Context,userId:string){return ctx.db.prepare('SELECT until_at FROM club_restrictions WHERE user_id=? AND until_at>?').get(userId,ctx.now());}
async function maySpeak(ctx:Context,userId:string){if(await restriction(ctx,userId))fail(403,'Your Club posting access is temporarily restricted. You can still read, mute and report.');}

export async function registerClub(app:FastifyInstance,ctx:Context){
  const {db}=ctx;
  app.get('/api/club',async request=>{
    parse(z.object({}).strict(),request.query);
    const userId=viewer(ctx,request),user=await db.prepare('SELECT id FROM users WHERE id=? AND '+registeredSql).get(userId),limited=await restriction(ctx,userId);
    const rows=await db.prepare('SELECT m.* FROM club_messages m WHERE m.removed_at IS NULL AND NOT EXISTS(SELECT 1 FROM club_mutes b WHERE b.user_id=? AND b.muted_id=m.user_id) ORDER BY m.created_at DESC,m.id DESC LIMIT 80').all(userId);
    const people=await db.prepare("SELECT u.id,u.name FROM club_presence p JOIN users u ON u.id=p.user_id WHERE p.last_seen>? AND u.email IS NOT NULL AND trim(u.email)<>'' AND u.password_hash IS NOT NULL AND trim(u.password_hash)<>'' AND NOT EXISTS(SELECT 1 FROM club_mutes b WHERE b.user_id=? AND b.muted_id=u.id) AND NOT EXISTS(SELECT 1 FROM club_restrictions r WHERE r.user_id=u.id AND r.until_at>?) ORDER BY p.last_seen DESC,u.id LIMIT 30").all(new Date(ctx.clock()-90000).toISOString(),userId,ctx.now());
    const muted=await db.prepare('SELECT u.id,u.name FROM club_mutes b JOIN users u ON u.id=b.muted_id WHERE b.user_id=? ORDER BY b.created_at,u.id LIMIT 100').all(userId);
    return {viewerId:userId,messages:rows.reverse().map(messageView),people:people.map(p=>({id:p.id,name:p.name})),muted:muted.map(p=>({id:p.id,name:p.name})),serverNow:ctx.now(),canPost:!!user&&!limited,restrictedUntil:limited?.until_at??null} satisfies ClubFeed;
  });
  app.post('/api/club/messages',async request=>transaction(db,async()=>{
    const user=await account(ctx,request),body=parse<{idempotencyKey:string;message:string}>(z.object({idempotencyKey:retryKey,message:plainText(500)}).strict(),request.body),requestHash=hash(body.message);
    const prior=await db.prepare('SELECT * FROM club_messages WHERE user_id=? AND idempotency_key=?').get(user.id,body.idempotencyKey);
    if(prior){if(prior.request_hash!==requestHash)fail(409,'This retry key belongs to a different message.');if(prior.removed_at)fail(410,'This message has been removed.');return messageView(prior);}
    await maySpeak(ctx,user.id);
    const recent=await db.prepare('SELECT COUNT(*) total,MAX(created_at) latest FROM club_messages WHERE user_id=? AND created_at>?').get(user.id,new Date(ctx.clock()-60000).toISOString());
    if(Number(recent!.total)>=20||(recent!.latest&&recent!.latest>new Date(ctx.clock()-3000).toISOString()))fail(429,'Wait three seconds between messages, with no more than twenty per minute.');
    const row={id:uid(),user_id:user.id,author_name:user.name,message:body.message,created_at:ctx.now()};
    await db.prepare('INSERT INTO club_messages(id,user_id,author_name,idempotency_key,request_hash,message,created_at) VALUES(?,?,?,?,?,?,?)').run(row.id,row.user_id,row.author_name,body.idempotencyKey,requestHash,row.message,row.created_at);
    return messageView(row);
  }));
  app.delete('/api/club/messages/:id',async request=>transaction(db,async()=>{
    const user=await account(ctx,request),id=pathId(request),row=await db.prepare('SELECT user_id,removed_at FROM club_messages WHERE id=?').get(id);
    if(!row)fail(404,'Message not found.');if(row.user_id!==user.id&&user.role!=='staff')fail(403,'Only its author or registered staff can remove this message.');
    if(!row.removed_at){await db.prepare('UPDATE club_messages SET removed_at=?,removed_by=? WHERE id=?').run(ctx.now(),user.id,id);await ctx.audit(user.id,'club_message_removed',id,{authorId:row.user_id});}
    return {ok:true};
  }));
  app.post('/api/club/presence',async request=>transaction(db,async()=>{
    const user=await account(ctx,request);parse(z.object({}).strict(),request.body??{});await maySpeak(ctx,user.id);
    await db.prepare('INSERT INTO club_presence(user_id,last_seen) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET last_seen=excluded.last_seen').run(user.id,ctx.now());return {ok:true};
  }));
  app.delete('/api/club/presence',async request=>transaction(db,async()=>{const user=await account(ctx,request);await db.prepare('DELETE FROM club_presence WHERE user_id=?').run(user.id);return {ok:true};}));
  app.post('/api/club/mutes',async request=>transaction(db,async()=>{
    const user=await account(ctx,request),body=parse<{userId:string;muted:boolean}>(z.object({userId:z.string().min(1).max(100),muted:z.boolean()}).strict(),request.body);
    if(body.userId===user.id)fail(400,'Choose another player to mute.');await targetAccount(ctx,body.userId);
    if(!body.muted){await db.prepare('DELETE FROM club_mutes WHERE user_id=? AND muted_id=?').run(user.id,body.userId);return {ok:true};}
    if(await db.prepare('SELECT 1 FROM club_mutes WHERE user_id=? AND muted_id=?').get(user.id,body.userId))return {ok:true};
    if(Number((await db.prepare('SELECT COUNT(*) total FROM club_mutes WHERE user_id=?').get(user.id))!.total)>=100)fail(429,'You can mute up to one hundred people. Unmute someone before adding another.');
    await db.prepare('INSERT INTO club_mutes(user_id,muted_id,created_at) VALUES(?,?,?)').run(user.id,body.userId,ctx.now());return {ok:true};
  }));
  app.post('/api/club/reports',async request=>transaction(db,async()=>{
    const user=await account(ctx,request),body=parse<{messageId:string;reason:ClubReportReason}>(z.object({messageId:z.string().uuid(),reason:reportReason}).strict(),request.body);
    const prior=await db.prepare('SELECT reason FROM club_reports WHERE reporter_id=? AND message_id=?').get(user.id,body.messageId);
    if(prior){if(prior.reason!==body.reason)fail(409,'You already reported this message for a different reason.');return {ok:true};}
    const row=await db.prepare('SELECT * FROM club_messages WHERE id=?').get(body.messageId);if(!row)fail(404,'Message not found.');if(row.removed_at)fail(410,'This message has already been removed.');
    const count=await db.prepare('SELECT COUNT(*) total,SUM(CASE WHEN created_at>? THEN 1 ELSE 0 END) minute_count FROM club_reports WHERE reporter_id=? AND created_at>?').get(new Date(ctx.clock()-60000).toISOString(),user.id,new Date(ctx.clock()-86400000).toISOString());
    if(Number(count!.total)>=20||Number(count!.minute_count)>=5)fail(429,'You can report five messages per minute and twenty per day. Please wait before reporting another.');
    await db.prepare('INSERT INTO club_reports(id,message_id,reporter_id,message_snapshot,reason,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(uid(),row.id,user.id,JSON.stringify(messageView(row)),body.reason,'open',ctx.now(),ctx.now());return {ok:true};
  }));
  app.get('/api/admin/club',async request=>{
    await account(ctx,request,true);const q=parse<{status:'open'|'resolved';page:number}>(z.object({status:reportStatus.default('open'),page:z.coerce.number().int().min(1).max(10000).default(1)}).strict(),request.query);
    const total=Number((await db.prepare('SELECT COUNT(*) total FROM club_reports WHERE status=?').get(q.status))!.total),pageSize=20;
    const rows=await db.prepare('SELECT r.*,u.name AS reporter_name,m.removed_at FROM club_reports r JOIN users u ON u.id=r.reporter_id JOIN club_messages m ON m.id=r.message_id WHERE r.status=? ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?').all(q.status,pageSize,(q.page-1)*pageSize);
    const restrictions=await db.prepare('SELECT r.*,u.name FROM club_restrictions r JOIN users u ON u.id=r.user_id WHERE r.until_at>? ORDER BY r.until_at DESC,r.user_id LIMIT 100').all(ctx.now());
    return {reports:rows.map(r=>({id:r.id,message:JSON.parse(r.message_snapshot) as ClubMessage,reporter:{id:r.reporter_id,name:r.reporter_name},reason:r.reason,status:r.status,createdAt:r.created_at,removed:!!r.removed_at})),total,page:q.page,pageSize,restrictions:restrictions.map(r=>({user:{id:r.user_id,name:r.name},until:r.until_at,reason:r.reason}))} satisfies ClubAdminPage;
  });
  app.patch('/api/admin/club/reports/:id',async request=>transaction(db,async()=>{
    const staff=await account(ctx,request,true),id=pathId(request),body=parse<{status:'open'|'resolved'}>(z.object({status:reportStatus}).strict(),request.body),prior=await db.prepare('SELECT status FROM club_reports WHERE id=?').get(id);
    if(!prior)fail(404,'Report not found.');if(prior.status!==body.status){await db.prepare('UPDATE club_reports SET status=?,updated_at=? WHERE id=?').run(body.status,ctx.now(),id);await ctx.audit(staff.id,'club_report_status_changed',id,{from:prior.status,to:body.status});}return {ok:true};
  }));
  app.post('/api/admin/club/restrictions',async request=>transaction(db,async()=>{
    const staff=await account(ctx,request,true),body=parse<{userId:string;hours:0|24|168;reason:string}>(z.object({userId:z.string().min(1).max(100),hours:z.union([z.literal(0),z.literal(24),z.literal(168)]),reason:plainText(300)}).strict(),request.body);
    await targetAccount(ctx,body.userId);const prior=await db.prepare('SELECT until_at FROM club_restrictions WHERE user_id=?').get(body.userId);
    if(body.hours===0){if(prior){await db.prepare('DELETE FROM club_restrictions WHERE user_id=?').run(body.userId);await ctx.audit(staff.id,'club_restriction_lifted',body.userId,{reason:body.reason,previousUntil:prior.until_at});}}
    else{const until=new Date(ctx.clock()+body.hours*3600000).toISOString();await db.prepare('INSERT INTO club_restrictions(user_id,until_at,reason,staff_id,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET until_at=excluded.until_at,reason=excluded.reason,staff_id=excluded.staff_id,updated_at=excluded.updated_at').run(body.userId,until,body.reason,staff.id,ctx.now());await db.prepare('DELETE FROM club_presence WHERE user_id=?').run(body.userId);await ctx.audit(staff.id,'club_restriction_set',body.userId,{until,reason:body.reason,previousUntil:prior?.until_at??null});}return {ok:true};
  }));
}
