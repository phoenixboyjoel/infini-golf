import {EventEmitter} from 'node:events';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import type {Database} from '../apps/server/src/db';

const harness=vi.hoisted(()=>({pool:undefined as unknown}));
vi.mock('pg',()=>({Pool:vi.fn(function(){return harness.pool;}),types:{getTypeParser:()=>String}}));
vi.mock('@vercel/functions',()=>({attachDatabasePool:vi.fn()}));
import {openPostgresDatabase} from '../apps/server/src/postgres';

type Result={rows:Record<string,unknown>[];rowCount:number};
class Client extends EventEmitter{
 queries:string[]=[];releases:(Error|undefined)[]=[];releaseError?:Error;
 run?:(sql:string)=>Promise<Result>;
 async query(sql:string):Promise<Result>{this.queries.push(sql);return this.run?this.run(sql):{rows:[{n:1}],rowCount:1};}
 release(error?:Error){this.releases.push(error);if(this.releaseError)throw this.releaseError;}
}
class Pool extends EventEmitter{
 clients:Client[]=[];checkouts=0;ended=0;endError?:Error;afterCheckout?:(client:Client)=>void;
 connect(callback:(error:Error|undefined,client?:Client)=>void){const client=this.clients[this.checkouts++];if(!client)throw Error('Unexpected extra checkout; writes must not be replayed.');callback(undefined,client);this.afterCheckout?.(client);}
 async end(){this.ended++;if(this.endError)throw this.endError;}
}
const success=():Result=>({rows:[{n:1}],rowCount:1});

describe('checked-out PostgreSQL disconnects (injected driver; no database connection)',()=>{
 let pool:Pool,opened:Database|undefined;
 beforeEach(()=>{pool=new Pool();harness.pool=pool;opened=undefined;});
 afterEach(async()=>{await opened?.close();});
 async function open(...requestClients:Client[]){const startup=new Client();pool.clients=[startup,...requestClients];opened=await openPostgresDatabase('injected-driver-only');return {db:opened,startup};}

 it('listens before checkout resumes and rejects startup instead of emitting an uncaught client error',async()=>{
  const startup=new Client(),disconnect=Error('Connection terminated unexpectedly');pool.clients=[startup];
  pool.afterCheckout=client=>{expect(client.emit('error',disconnect)).toBe(true);};
  await expect(openPostgresDatabase('injected-driver-only')).rejects.toBe(disconnect);
  expect(startup.queries).toEqual([]);expect(startup.releases).toEqual([disconnect]);expect(startup.listenerCount('error')).toBe(0);expect(pool.ended).toBe(1);
 });

 it('handles a migration disconnect, discards the dead client, and preserves it through shutdown failure',async()=>{
  const startup=new Client(),disconnect=Error('Migration connection terminated');pool.clients=[startup];pool.endError=Error('Pool shutdown failed');
  startup.run=async sql=>{if(sql.startsWith('CREATE TABLE')){expect(startup.emit('error',disconnect)).toBe(true);throw disconnect;}return success();};
  await expect(openPostgresDatabase('injected-driver-only')).rejects.toBe(disconnect);
  expect(startup.queries.filter(sql=>sql.startsWith('CREATE TABLE'))).toHaveLength(1);expect(startup.queries).not.toContain('COMMIT');expect(startup.queries).not.toContain('ROLLBACK');
  expect(startup.releases).toEqual([disconnect]);expect(startup.listenerCount('error')).toBe(0);expect(pool.ended).toBe(1);
 });

 it('keeps the original migration failure when rollback and release also fail',async()=>{
  const startup=new Client(),migration=Error('Migration failed'),rollback=Error('Rollback failed');pool.clients=[startup];startup.releaseError=Error('Release failed');
  startup.run=async sql=>{if(sql.startsWith('CREATE TABLE'))throw migration;if(sql==='ROLLBACK')throw rollback;return success();};
  await expect(openPostgresDatabase('injected-driver-only')).rejects.toBe(migration);
  expect(startup.queries.at(-1)).toBe('ROLLBACK');expect(startup.releases).toEqual([rollback]);expect(startup.listenerCount('error')).toBe(0);expect(pool.ended).toBe(1);
 });

 it('rejects a disconnect between transaction queries without replaying a write, then permits a fresh request',async()=>{
  const client=new Client(),next=new Client(),disconnect=Error('Transaction connection terminated');const {db}=await open(client,next);let callbacks=0;
  await expect(db.transaction(async()=>{callbacks++;await db.prepare('UPDATE users SET coins=coins+1').run();expect(client.emit('error',disconnect)).toBe(true);})).rejects.toBe(disconnect);
  expect(callbacks).toBe(1);expect(client.queries.filter(sql=>sql.startsWith('UPDATE'))).toHaveLength(1);expect(client.queries).not.toContain('COMMIT');expect(client.releases).toEqual([disconnect]);expect(client.listenerCount('error')).toBe(0);
  await expect(db.withConnection(()=>db.prepare('SELECT 1 n').get())).resolves.toEqual({n:1});expect(next.releases).toEqual([undefined]);expect(pool.checkouts).toBe(3);
 });

 it('does not run queued sibling queries after the pinned client fails',async()=>{
  const client=new Client(),disconnect=Error('Active query connection terminated');const {db}=await open(client);
  client.run=async sql=>{if(sql==='SELECT 1 n'){expect(client.emit('error',disconnect)).toBe(true);throw disconnect;}return success();};
  await expect(db.withConnection(()=>Promise.all([db.prepare('SELECT 1 n').get(),db.prepare('SELECT 2 n').get(),db.prepare('SELECT 3 n').get()]))).rejects.toBe(disconnect);
  expect(client.queries).toEqual(['SELECT 1 n']);expect(client.releases).toEqual([disconnect]);expect(client.listenerCount('error')).toBe(0);
 });

 it('rejects a lifetime disconnect even when the callback has no more database work',async()=>{
  const client=new Client(),disconnect=Error('Connection lost after read');const {db}=await open(client);
  await expect(db.withConnection(async()=>{await db.prepare('SELECT 1 n').get();expect(client.emit('error',disconnect)).toBe(true);return 'must not report success';})).rejects.toBe(disconnect);
  expect(client.releases).toEqual([disconnect]);expect(client.listenerCount('error')).toBe(0);
 });

 it('preserves the original transaction failure when rollback and release fail',async()=>{
  const client=new Client(),original=Error('Business operation failed'),rollback=Error('Rollback failed');const {db}=await open(client);client.releaseError=Error('Release failed');
  client.run=async sql=>{if(sql==='ROLLBACK')throw rollback;return success();};
  await expect(db.transaction(async()=>{await db.prepare('UPDATE users SET coins=coins+1').run();throw original;})).rejects.toBe(original);
  expect(client.queries.at(-1)).toBe('ROLLBACK');expect(client.releases).toEqual([rollback]);expect(client.listenerCount('error')).toBe(0);
 });

 it('cleans listeners on successful startup and nested transactions and reuses one pinned checkout',async()=>{
  const client=new Client();const {db,startup}=await open(client);
  await expect(db.withConnection(()=>db.transaction(async()=>{expect(client.listenerCount('error')).toBe(1);return db.transaction(async()=>{const rows=await Promise.all([db.prepare('SELECT 1 n').get(),db.prepare('SELECT 2 n').get()]);return rows.length;});}))).resolves.toBe(2);
  expect(startup.releases).toEqual([undefined]);expect(startup.listenerCount('error')).toBe(0);expect(client.releases).toEqual([undefined]);expect(client.listenerCount('error')).toBe(0);
  expect(client.queries.filter(sql=>sql==='BEGIN')).toHaveLength(1);expect(client.queries.filter(sql=>sql==='COMMIT')).toHaveLength(1);expect(pool.checkouts).toBe(2);
 });

 it('returns a healthy rolled-back client to the pool after an ordinary business failure',async()=>{
  const client=new Client(),original=Error('Validation failed');const {db}=await open(client);
  await expect(db.transaction(async()=>{throw original;})).rejects.toBe(original);
  expect(client.queries.at(-1)).toBe('ROLLBACK');expect(client.releases).toEqual([undefined]);expect(client.listenerCount('error')).toBe(0);
 });

 it('surfaces release failure when there was no earlier operation failure',async()=>{
  const client=new Client(),release=Error('Release failed');const {db}=await open(client);client.releaseError=release;
  await expect(db.withConnection(async()=>42)).rejects.toBe(release);expect(client.releases).toEqual([undefined]);expect(client.listenerCount('error')).toBe(0);
 });
});
