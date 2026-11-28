import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {Client,Pool} from 'pg';
import {openDatabase,transaction,type Database} from '../apps/server/src/db.ts';
import {postgresSql} from '../apps/server/src/postgres-sql.ts';

const pause=()=>new Promise<void>(resolve=>setImmediate(resolve));
async function user(db:Database,id:string){await db.prepare("INSERT INTO users(id,name,created_at) VALUES(?,?,'2026-09-22T00:00:00Z')").run(id,'Adapter test');}

describe('async SQLite adapter',()=>{
 let db:Database;
 beforeEach(async()=>{db=await openDatabase(':memory:');});
 afterEach(async()=>{await db.close();});
 it('rolls back awaited nested writes and excludes unrelated requests from that transaction',async()=>{
  await user(db,'owner');let started!:()=>void,release!:()=>void;
  const entered=new Promise<void>(r=>{started=r;}),gate=new Promise<void>(r=>{release=r;});
  const pending=transaction(db,async()=>{await db.prepare('UPDATE users SET coins=10 WHERE id=?').run('owner');started();await gate;await transaction(db,async()=>{await db.prepare('UPDATE users SET xp=50 WHERE id=?').run('owner');});throw Error('rollback');});
  const rejected=expect(pending).rejects.toThrow('rollback');await entered;
  let readFinished=false;const unrelated=db.prepare('SELECT coins,xp FROM users WHERE id=?').get('owner').then(row=>{readFinished=true;return row;});
  await pause();expect(readFinished).toBe(false);release();await rejected;
  expect(await unrelated).toEqual({coins:0,xp:0});
 });
 it('serializes concurrent read-modify-write transactions without losing increments',async()=>{
  await user(db,'counter');await Promise.all(Array.from({length:12},()=>transaction(db,async()=>{const row=await db.prepare('SELECT coins FROM users WHERE id=?').get('counter');await pause();await db.prepare('UPDATE users SET coins=? WHERE id=?').run(row!.coins+1,'counter');})));
  expect((await db.prepare('SELECT coins FROM users WHERE id=?').get('counter'))!.coins).toBe(12);
 });
});

describe('PostgreSQL SQL contract',()=>{
 it('keeps literals intact, converts only bound placeholders, and preserves result aliases',()=>{
  expect(postgresSql("SELECT '?' AS literal,created_at AS createdAt FROM holes h WHERE id=? AND ? IS NULL ORDER BY h.rowid")).toBe('SELECT \'?\' AS literal,created_at AS "createdAt" FROM holes h WHERE id=$1 AND $2::text IS NULL ORDER BY h._rowid');
  expect(postgresSql("INSERT OR IGNORE INTO brand_settings VALUES(?,?)")).toBe('INSERT INTO brand_settings (key,value) VALUES($1,$2) ON CONFLICT DO NOTHING');
  expect(postgresSql('SELECT COUNT(*) ratingCount FROM attempts')).toBe('SELECT COUNT(*) "ratingCount" FROM attempts');
 });
 it('preserves the appended Daily ticket column and translates actual scalar/JSON expressions',()=>{
  expect(postgresSql('INSERT INTO tickets VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL,?)')).toContain('(id,user_id,hole_id,version,snapshot,started_at,expires_at,draft_id,draft_hash,daily_id,challenge_token,expedition_id,attempt_id,daily_run_id)');
  expect(postgresSql("SELECT json_extract(h.json,'$.par') FROM holes h")).toContain("((h.json)::jsonb->>'par')::integer");
  expect(postgresSql('UPDATE daily_course_runs SET elapsed_ms=MAX(elapsed_ms,?-started_at)')).toContain('GREATEST(elapsed_ms,$1-started_at)');
 });
});

if(process.env.INFINI_TEST_CLOUD==='1')process.loadEnvFile('.env.cloud-validation');
const cloudUrl=process.env.TEST_DATABASE_URL||(process.env.INFINI_TEST_CLOUD==='1'?process.env.DATABASE_URL_UNPOOLED:undefined);
describe.skipIf(!cloudUrl)('actual PostgreSQL adapter in an isolated disposable schema',()=>{
 let admin:Pool,a:Database,b:Database;
 const schema='infini_test_'+randomUUID().replaceAll('-','');
 beforeAll(async()=>{
  const direct=new URL(cloudUrl!);direct.hostname=direct.hostname.replace('-pooler.','.');direct.searchParams.set('sslmode','verify-full');
  admin=new Pool({connectionString:direct.toString(),max:1});await admin.query(`CREATE SCHEMA ${schema}`);
  const url=new URL(direct);url.searchParams.set('options',`-c search_path=${schema}`);
  // Exercise simultaneous cold starts against the same previously empty schema.
  [a,b]=await Promise.all([openDatabase(url.toString()),openDatabase(url.toString())]);
 },30000);
 afterAll(async()=>{
  await Promise.all([a?.close(),b?.close()]);
  if(admin){if(!/^infini_test_[a-f0-9]{32}$/.test(schema))throw Error('Unsafe test schema name.');await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}
 });
 it('stores 64-bit clocks, camelCase aliases, binary assets and exact immutable snapshot bytes',async()=>{
  await user(a,'pg-owner');const json='{"title":"Literal ? rowid","par":3}';
  await a.prepare('INSERT INTO holes VALUES(?,?,?,?,?,1,0,?)').run('frozen',1,'abc',json,'pg-owner','2026-09-22T00:00:00Z');
  expect((await a.prepare('INSERT OR IGNORE INTO holes VALUES(?,?,?,?,?,1,0,?)').run('frozen',1,'changed','{}','pg-owner','later')).changes).toBe(0);
  const hole=await b.prepare('SELECT json,created_at AS createdAt FROM holes WHERE id=? ORDER BY rowid').get('frozen');expect(hole).toEqual({json,createdAt:'2026-09-22T00:00:00Z'});
  await expect(a.prepare('UPDATE holes SET json=? WHERE id=?').run('{}','frozen')).rejects.toThrow('immutable');
  expect((await a.prepare('UPDATE holes SET removed=1 WHERE id=?').run('frozen')).changes).toBe(1);
  await a.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run('clock','pg-owner',1780000000000,1770000000000);expect((await b.prepare('SELECT expires_at FROM sessions WHERE token_hash=?').get('clock'))!.expires_at).toBe(1780000000000);
  await a.prepare('INSERT INTO organizations VALUES(?,?,?,?,0,?)').run('pg-org','pg-owner','Test org','verified','now');
  const bytes=Buffer.from([0,1,127,255]);await a.prepare('INSERT INTO asset_imports VALUES(?,?,?,?,?,?,?,\'quarantined\',\'\',?)').run('pg-asset','pg-org','external','{}',bytes,'<svg/>',1,'now');expect((await b.prepare('SELECT mesh FROM asset_imports WHERE id=?').get('pg-asset'))!.mesh).toEqual(bytes);
 });
 it('serializes independent pools and rolls back nested awaited writes',async()=>{
  const original=Client.prototype.query;let active=0,maxActive=0;
  // Observe actual driver calls on one pinned client, not merely ordered results.
  Client.prototype.query=function(this:Client,...args:any[]){active++;maxActive=Math.max(maxActive,active);try{const result=(original as any).apply(this,args);return result.finally(()=>{active--;});}catch(error){active--;throw error;}} as any;
  try{
   await a.withConnection(async()=>{const rows=await Promise.all(Array.from({length:6},(_,i)=>a.prepare('SELECT ?::integer n').get(i)));expect(rows.map(r=>r!.n)).toEqual([0,1,2,3,4,5]);
    await transaction(a,async()=>{await Promise.all([a.exec('SELECT 1'),a.prepare('SELECT 2 n').get(),a.prepare('SELECT 3 n').all()]);});
   });expect(maxActive).toBe(1);
  }finally{Client.prototype.query=original;}
  await user(a,'pg-counter');await Promise.all(Array.from({length:8},(_,i)=>transaction(i%2?a:b,async()=>{const db=i%2?a:b;const row=await db.prepare('SELECT coins FROM users WHERE id=?').get('pg-counter');await pause();await db.prepare('UPDATE users SET coins=? WHERE id=?').run(row!.coins+1,'pg-counter');})));
  expect((await a.prepare('SELECT coins FROM users WHERE id=?').get('pg-counter'))!.coins).toBe(8);
  await expect(transaction(a,async()=>{await a.prepare('UPDATE users SET coins=999 WHERE id=?').run('pg-counter');await transaction(a,async()=>{await a.prepare('UPDATE users SET xp=99 WHERE id=?').run('pg-counter');});throw Error('rollback');})).rejects.toThrow('rollback');
  expect(await b.prepare('SELECT coins,xp FROM users WHERE id=?').get('pg-counter')).toEqual({coins:8,xp:0});
 });
 it('enforces one finite claim across pools and remains usable after a rejected transaction',async()=>{
  await a.prepare('INSERT INTO edition_series VALUES(?,?,?,?,?,0)').run('pg-series','campaign','bumper','style',1);
  const claims=await Promise.all([a,b].map(db=>transaction(db,async()=>{const result=await db.prepare('UPDATE edition_series SET issued=issued+1 WHERE id=? AND issued<cap').run('pg-series');return result.changes;})));
  expect(claims.sort()).toEqual([0,1]);
  await expect(transaction(a,async()=>{await a.prepare('INSERT INTO brand_settings VALUES(?,?)').run('unique','first');await a.prepare('INSERT INTO brand_settings VALUES(?,?)').run('unique','second');})).rejects.toThrow('UNIQUE');
  expect(await b.prepare('SELECT value FROM brand_settings WHERE key=?').get('unique')).toBeUndefined();
 });
});
