import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import {resolve} from 'node:path';
import {openDatabase,type Row} from './db.ts';
import {createContext,seedDatabase,createGuest,hash,fail,type Extension} from './context.ts';
import {registerCore} from './core.ts';
import {registerSocial} from './social.ts';
import {registerPages} from './pages.ts';
import {registerCourses} from './courses.ts';
import {registerBrand} from './brand.ts';
import {registerModeration} from './moderation.ts';
import {backfillShareLinks,registerLinks} from './links.ts';
import {registerRatings} from './ratings.ts';
import {registerDaily} from './daily.ts';
import {registerFeedback} from './feedback.ts';
import {registerClub} from './club.ts';
import {registerSavedCourses} from './saved-courses.ts';
import {registerRecommendations} from './recommendations.ts';

export type AppOptions={dbPath?:string;databaseUrl?:string;origin?:string;clock?:()=>number;enableDevFixtures?:boolean;extensions?:Extension[];logger?:boolean};
export async function createApp(options:AppOptions={}){
 const app=Fastify({logger:options.logger??false,bodyLimit:600000,requestTimeout:15000});
 await app.register(cookie);
 if(process.env.VERCEL&&!options.databaseUrl&&!process.env.DATABASE_URL)throw Error('DATABASE_URL is required for durable public storage.');
 const db=await openDatabase(options.dbPath||options.databaseUrl||process.env.DATABASE_URL||process.env.DB_PATH||resolve('data/infini-golf.sqlite'));
 const ctx=createContext(db,{origin:options.origin||process.env.PUBLIC_ORIGIN||(process.env.VERCEL_URL?'https://'+process.env.VERCEL_URL:'http://127.0.0.1:3100'),clock:options.clock,enableDevFixtures:process.env.NODE_ENV!=='production'&&(options.enableDevFixtures??process.env.ENABLE_DEV_FIXTURES==='true')});
 await seedDatabase(ctx);
 app.decorate('context',ctx);app.decorateRequest('userId','');
 // One pooled connection per route invocation, with nested transactions pinned
 // to that same connection through AsyncLocalStorage.
 app.addHook('onRoute',route=>{const handler=route.handler;route.handler=function(request,reply){return db.withConnection(async()=>handler.call(this,request,reply));};});
 const counters=new Map<string,{start:number;count:number}>();
 let limitCleanupAt=0;
 const allowedOrigins=new Set([ctx.origin,...(process.env.ADDITIONAL_ORIGINS||'').split(',').map(origin=>origin.trim()).filter(Boolean)]);if(process.env.VERCEL&&process.env.VERCEL_URL)allowedOrigins.add('https://'+process.env.VERCEL_URL);if(process.env.NODE_ENV!=='production'){allowedOrigins.add('http://127.0.0.1:5173');allowedOrigins.add('http://localhost:5173');allowedOrigins.add('http://localhost:3100');}
 app.addHook('onRequest',async(request,reply)=>{
  reply.header('X-Content-Type-Options','nosniff').header('Referrer-Policy','strict-origin-when-cross-origin');
  if(request.url.startsWith('/api/admin/'))reply.header('X-Robots-Tag','noindex, nofollow');
  if(request.method!=='GET'&&request.method!=='HEAD'&&request.method!=='OPTIONS'){
   const origin=request.headers.origin;
   if((origin&&!allowedOrigins.has(origin))||request.headers['sec-fetch-site']==='cross-site')fail(403,'This action must come from the game’s own origin.');
  }
  if(request.url.startsWith('/api/')){
   reply.header('Cache-Control','private, no-store');
   // Vercel overwrites this platform header; untrusted direct clients outside
   // that platform never gain control of the rate-limit identity through it.
   const platformIp=process.env.VERCEL?request.headers['x-vercel-forwarded-for']:undefined;
   const clientIp=(Array.isArray(platformIp)?platformIp[0]:platformIp)?.split(',')[0].trim()||request.ip;
   const bucket=request.url.includes('/account/')?'auth':request.method==='GET'?'read':'write';const key=clientIp+':'+bucket;const now=ctx.clock();let limit=counters.get(key);
   if(!limit||now-limit.start>60000){limit={start:now,count:0};counters.set(key,limit);}
   const maximum=bucket==='auth'?12:bucket==='read'?600:180;
   if(db.kind==='postgres'){
    const window=Math.floor(now/60000)*60000;
    if(now-limitCleanupAt>60000){limitCleanupAt=now;await db.prepare('DELETE FROM request_limits WHERE window_start<?').run(window-86400000);}
    const stored=await db.prepare('INSERT INTO request_limits (key,window_start,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN request_limits.window_start=excluded.window_start THEN request_limits.count+1 ELSE 1 END,window_start=excluded.window_start RETURNING count').get(hash(key),window);
    if(Number(stored?.count)>maximum)fail(429,'Too many requests. Please wait a minute and retry.');
   }else if(++limit.count>maximum)fail(429,'Too many requests. Please wait a minute and retry.');
   if(counters.size>10000)for(const [k,v] of counters)if(now-v.start>60000)counters.delete(k);
   if(request.url==='/api/health'||(request.method==='POST'&&['/api/assets/import','/api/payments/test-webhook'].includes(request.url.split('?')[0])))return;
   const token=request.cookies.cg_session;const session=token?await db.prepare('SELECT user_id,expires_at FROM sessions WHERE token_hash=?').get(hash(token)) as Row|undefined:undefined;
   if(session&&session.expires_at>ctx.clock()&&(!session.user_id.startsWith('local-fixture-')||ctx.enableDevFixtures))request.userId=session.user_id;
   else if(request.method==='GET'&&request.url.split('?')[0]==='/api/session')request.userId=await createGuest(ctx,reply);
   else if(request.method==='GET'&&/^\/api\/(catalog(?:\?|$)|discover(?:\?|$)|discovery-(?:ratings|stats)(?:\?|$)|links\/resolve\/|holes\/|thumbnails\/|scorecards\/|courses(?:\/|\?|$))/.test(request.url))request.userId='';
   else fail(401,'Your session expired. Reload to start a fresh guest session; saved account progress remains available.');
  }
 });
 app.setErrorHandler((error:any,_request,reply)=>{
  const status=error.statusCode&&error.statusCode>=400?error.statusCode:500;
  if(status===500)app.log.error(error);
  reply.status(status).send({error:status===500?'The server could not complete this request. Your saved work is preserved.':error.message});
 });
 app.get('/api/health',async()=>({ok:true,product:'infini.golf',database:db.kind,schemaVersion:8}));
 await registerCore(app,ctx);await registerSocial(app,ctx);await registerCourses(app,ctx);await registerBrand(app,ctx);await registerModeration(app,ctx);await registerLinks(app,ctx);await registerRatings(app,ctx);await registerDaily(app,ctx);
 for(const extension of options.extensions||[])await extension(app,ctx);
 await registerFeedback(app,ctx);
 await registerClub(app,ctx);
 await registerSavedCourses(app,ctx);
 await registerRecommendations(app,ctx);
 await backfillShareLinks(ctx);
 await registerPages(app,ctx);
 app.addHook('onClose',async()=>{await ctx.verifier.close();await db.close();});
 await app.ready();return app;
}
declare module 'fastify' {interface FastifyInstance{context:ReturnType<typeof createContext>}}
