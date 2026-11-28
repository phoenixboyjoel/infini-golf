import {AsyncLocalStorage} from 'node:async_hooks';
import {openSqliteDatabase} from './sqlite-schema.ts';

export type Row=Record<string,any>;
export type WriteResult={changes:number;lastInsertRowid?:number|bigint};
export interface Statement {
 get(...args:any[]):Promise<Row|undefined>;
 all(...args:any[]):Promise<Row[]>;
 run(...args:any[]):Promise<WriteResult>;
}
export interface Database {
 readonly kind:'sqlite'|'postgres';
 prepare(sql:string):Statement;
 exec(sql:string):Promise<void>;
 transaction<T>(fn:()=>Promise<T>):Promise<T>;
 withConnection<T>(fn:()=>Promise<T>):Promise<T>;
 close():Promise<void>;
}

/** Awaited local operations must not enter another request's SQLite transaction. */
class SqliteDatabase implements Database {
 readonly kind='sqlite' as const;
 private readonly raw:ReturnType<typeof openSqliteDatabase>;
 private readonly scope=new AsyncLocalStorage<boolean>();
 private tail:Promise<void>=Promise.resolve();
 private closed=false;
 constructor(path:string){this.raw=openSqliteDatabase(path);}
 private async exclusive<T>(fn:()=>T|Promise<T>):Promise<T>{
  const previous=this.tail;let release!:()=>void;this.tail=new Promise<void>(resolve=>{release=resolve;});
  await previous;
  try{if(this.closed)throw Error('Database is closed.');return await fn();}finally{release();}
 }
 private operation<T>(fn:()=>T):Promise<T>{return this.scope.getStore()?Promise.resolve().then(fn):this.exclusive(fn);}
 prepare(sql:string):Statement{return {
  get:(...args)=>this.operation(()=>this.raw.prepare(sql).get(...args) as Row|undefined),
  all:(...args)=>this.operation(()=>this.raw.prepare(sql).all(...args) as Row[]),
  run:(...args)=>this.operation(()=>{const r=this.raw.prepare(sql).run(...args);return {changes:Number(r.changes),lastInsertRowid:r.lastInsertRowid};})
 };}
 exec(sql:string){return this.operation(()=>this.raw.exec(sql));}
 async transaction<T>(fn:()=>Promise<T>):Promise<T>{
  if(this.scope.getStore())return fn();
  return this.exclusive(()=>this.scope.run(true,async()=>{
   this.raw.exec('BEGIN IMMEDIATE');
   try{const result=await fn();this.raw.exec('COMMIT');return result;}catch(error){this.raw.exec('ROLLBACK');throw error;}
  }));
 }
 withConnection<T>(fn:()=>Promise<T>){return fn();}
 async close(){if(this.closed)return;await this.exclusive(()=>{this.raw.close();this.closed=true;});}
}

export async function openDatabase(pathOrUrl:string):Promise<Database>{
 if(/^postgres(?:ql)?:\/\//i.test(pathOrUrl)){const {openPostgresDatabase}=await import('./postgres.ts');return openPostgresDatabase(pathOrUrl);}
 if(process.env.VERCEL)throw Error('DATABASE_URL must point to durable PostgreSQL storage on Vercel. Local SQLite is disabled there.');
 return new SqliteDatabase(pathOrUrl);
}
export function transaction<T>(db:Database,fn:()=>Promise<T>):Promise<T>{return db.transaction(fn);}
