// Run with a private DATABASE_URL env file. Never grant by display name alone.
import {randomUUID} from 'node:crypto';
import pg from 'pg';
const [email,name,apply]=process.argv.slice(2);
if(!email||!name||apply&&apply!=='--apply')throw Error('Usage: node --env-file=<private env> tools/grant-staff.mjs <exact email> <exact name> [--apply]');
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required.');
const url=new URL(process.env.DATABASE_URL);url.searchParams.set('sslmode','verify-full');
const pool=new pg.Pool({connectionString:url.toString(),max:1});
const client=await pool.connect();
try {
 await client.query('BEGIN');
 await client.query('SELECT pg_advisory_xact_lock($1)',[48109271]);
 const {rows}=await client.query('SELECT id,name,email,role,password_hash IS NOT NULL AS registered FROM users WHERE lower(email)=lower($1) FOR UPDATE',[email.trim()]);
 if(rows.length!==1||rows[0].name!==name||!rows[0].registered)throw Error('Exact registered account identity did not match. No change made.');
 const user=rows[0];
 if(apply==='--apply'&&user.role!=='staff'){
  await client.query("UPDATE users SET role='staff' WHERE id=$1",[user.id]);
  await client.query('INSERT INTO audit(id,actor_id,action,target_id,data,created_at) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),'studio-operator','staff_access_granted',user.id,JSON.stringify({previousRole:user.role,role:'staff',reason:'Owner-authorized feedback administration'}),new Date().toISOString()]);
 }
 await client.query('COMMIT');
 console.log(JSON.stringify({id:user.id,name:user.name,previousRole:user.role,role:apply==='--apply'?'staff':user.role,applied:apply==='--apply'}));
} catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();await pool.end();}
