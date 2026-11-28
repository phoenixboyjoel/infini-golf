import {AsyncLocalStorage} from 'node:async_hooks';
import {Pool,types,type PoolClient,type QueryResult} from 'pg';
import {attachDatabasePool} from '@vercel/functions';
import type {Database,Row,Statement} from './db.ts';
import {POSTGRES_SCHEMA,POSTGRES_FEEDBACK_SCHEMA,POSTGRES_CLUB_SCHEMA,POSTGRES_SAVED_COURSES_SCHEMA} from './postgres-schema.ts';
import {postgresExtensionDdl,postgresSql} from './postgres-sql.ts';

// Stable across processes: business write transactions retain SQLite's one-writer boundary.
const WRITE_LOCK=48109271,SCHEMA_LOCK=48109272;
type ClientLease={client:PoolClient;assertHealthy:()=>void;discard:(error:unknown)=>void;release:()=>void};
type Scope={lease:ClientLease;transaction:boolean;queue:{tail:Promise<void>}};
const numberParser=(value:string)=>{const n=Number(value);if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)throw Error('Database numeric value exceeds the supported range.');return n;};
function normalizeError(error:any):never {if(error?.code==='23505')error.message='UNIQUE constraint failed: '+error.message;throw error;}

function checkout(pool:Pool):Promise<ClientLease>{
 return new Promise((resolve,reject)=>pool.connect((error,client)=>{
  if(error){reject(error);return;}
  if(!client){reject(Error('Database connection was not available.'));return;}
  let connectionError:Error|undefined,discardReason:Error|undefined;
  const onError=(error:Error)=>{connectionError??=error;discardReason??=error;};
  // pg removes its idle error listener before handing out a client. Attach ours
  // inside the checkout callback, before even the awaiting caller can resume.
  client.on('error',onError);
  resolve({client,assertHealthy(){if(connectionError)throw connectionError;},
   discard(error){discardReason??=error instanceof Error?error:Error('Database connection cleanup failed.');},
   release(){try{client.release(discardReason);}finally{client.removeListener('error',onError);}}
  });
 }));
}
async function withClient<T>(pool:Pool,fn:(lease:ClientLease)=>Promise<T>):Promise<T>{
 const lease=await checkout(pool);let failed=false;
 try{lease.assertHealthy();const result=await fn(lease);lease.assertHealthy();return result;}
 catch(error){failed=true;throw error;}
 finally{try{lease.release();}catch(error){if(!failed)throw error;}}
}
class PostgresDatabase implements Database {
 readonly kind='postgres' as const;
 private readonly scope=new AsyncLocalStorage<Scope>();
 constructor(private readonly pool:Pool){}
 async withConnection<T>(fn:()=>Promise<T>):Promise<T>{
  if(this.scope.getStore())return fn();
  return withClient(this.pool,async lease=>{
   const scope:Scope={lease,transaction:false,queue:{tail:Promise.resolve()}};
   try{return await this.scope.run(scope,fn);}finally{await scope.queue.tail;}
  });
 }
 private clientQuery(scope:Scope,sql:string,args:any[]=[]):Promise<QueryResult<Row>>{
  // Promise.all views share a pinned connection. Start the next query only
  // after its predecessor settles; a failure must not strand rollback/release.
  const result=scope.queue.tail.then(()=>{scope.lease.assertHealthy();return scope.lease.client.query(sql,args);});
  scope.queue.tail=result.then(()=>{},()=>{});return result;
 }
 private async query(sql:string,args:any[]=[]):Promise<QueryResult<Row>>{
  const scope=this.scope.getStore(),text=postgresSql(sql),values=args.map(v=>v===undefined?null:v);
  try{return await(scope?this.clientQuery(scope,text,values):this.pool.query(text,values));}catch(error){return normalizeError(error);}
 }
 prepare(sql:string):Statement{return {
  get:async(...args)=>(await this.query(sql,args)).rows[0],
  all:async(...args)=>(await this.query(sql,args)).rows,
  run:async(...args)=>({changes:(await this.query(sql,args)).rowCount??0})
 };}
 async exec(sql:string){const scope=this.scope.getStore(),text=postgresExtensionDdl(sql);try{await(scope?this.clientQuery(scope,text):this.pool.query(text));}catch(error){normalizeError(error);}}
 async transaction<T>(fn:()=>Promise<T>):Promise<T>{
  if(this.scope.getStore()?.transaction)return fn();
  return this.withConnection(async()=>{
   const scope=this.scope.getStore()!;await this.clientQuery(scope,'BEGIN');
   try{await this.clientQuery(scope,'SELECT pg_advisory_xact_lock($1)',[WRITE_LOCK]);const result=await this.scope.run({...scope,transaction:true},fn);await this.clientQuery(scope,'COMMIT');return result;}
   catch(error){try{await this.clientQuery(scope,'ROLLBACK');}catch(rollbackError){scope.lease.discard(rollbackError);}throw error;}
  });
 }
 async close(){await this.pool.end();}
}
export async function openPostgresDatabase(connectionString:string):Promise<Database>{
 const pool=new Pool({connectionString,max:4,idleTimeoutMillis:5000,connectionTimeoutMillis:10000,application_name:'infini-golf',types:{getTypeParser(oid:number,format?:any){return oid===20||oid===1700?numberParser:types.getTypeParser(oid,format);}}});
 pool.on('error',()=>{/* Query failures surface per request; never print connection URLs. */});
 if(process.env.VERCEL)attachDatabasePool(pool);
 try{
  await withClient(pool,async lease=>{
   const query=(sql:string,args?:any[])=>{lease.assertHealthy();return lease.client.query(sql,args);};
   try{
    await query('BEGIN');await query('SELECT pg_advisory_xact_lock($1)',[SCHEMA_LOCK]);
    await query('CREATE TABLE IF NOT EXISTS infini_schema_migrations(version BIGINT PRIMARY KEY,applied_at TEXT NOT NULL)');
    const existing=await query('SELECT 1 FROM infini_schema_migrations WHERE version=1');
    if(!existing.rowCount){await query(POSTGRES_SCHEMA);await query('INSERT INTO infini_schema_migrations VALUES(1,$1)',[new Date().toISOString()]);}
    const feedback=await query('SELECT 1 FROM infini_schema_migrations WHERE version=2');
    if(!feedback.rowCount){await query(POSTGRES_FEEDBACK_SCHEMA);await query('INSERT INTO infini_schema_migrations(version,applied_at) VALUES(2,$1)',[new Date().toISOString()]);}
    const club=await query('SELECT 1 FROM infini_schema_migrations WHERE version=3');
    if(!club.rowCount){await query(POSTGRES_CLUB_SCHEMA);await query('INSERT INTO infini_schema_migrations(version,applied_at) VALUES(3,$1)',[new Date().toISOString()]);}
    const saved=await query('SELECT 1 FROM infini_schema_migrations WHERE version=4');
    if(!saved.rowCount){await query(POSTGRES_SAVED_COURSES_SCHEMA);await query('INSERT INTO infini_schema_migrations(version,applied_at) VALUES(4,$1)',[new Date().toISOString()]);}
    await query('COMMIT');
   }catch(error){try{await query('ROLLBACK');}catch(rollbackError){lease.discard(rollbackError);}throw error;}
  });
  return new PostgresDatabase(pool);
 }catch(error){try{await pool.end();}catch{/* Preserve the startup failure. */}throw error;}
}
