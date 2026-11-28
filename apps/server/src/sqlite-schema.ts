import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';


export function openSqliteDatabase(path:string):DatabaseSync {
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
  const db=new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  db.exec(`CREATE TABLE IF NOT EXISTS migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);`);
  if(!db.prepare('SELECT 1 FROM migrations WHERE version=1').get()){
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE,password_hash TEXT,role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('player','reviewer','staff')),xp INTEGER NOT NULL DEFAULT 0 CHECK(xp>=0),coins INTEGER NOT NULL DEFAULT 0 CHECK(coins>=0),equipped TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL);
      CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL);
      CREATE TABLE entitlements(user_id TEXT NOT NULL REFERENCES users(id),part_id TEXT NOT NULL,source TEXT NOT NULL,acquired_at TEXT NOT NULL,PRIMARY KEY(user_id,part_id));
      CREATE TABLE cosmetics(user_id TEXT NOT NULL REFERENCES users(id),cosmetic_id TEXT NOT NULL,acquired_at TEXT NOT NULL,PRIMARY KEY(user_id,cosmetic_id));
      CREATE TABLE reward_ledger(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),claim_key TEXT NOT NULL,event TEXT NOT NULL,xp INTEGER NOT NULL,coins INTEGER NOT NULL,parts TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,claim_key));
      CREATE TABLE purchases(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),cosmetic_id TEXT NOT NULL,price INTEGER NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,cosmetic_id));
      CREATE TABLE holes(id TEXT NOT NULL,version INTEGER NOT NULL,hash TEXT NOT NULL,json TEXT NOT NULL,creator_id TEXT NOT NULL,official INTEGER NOT NULL DEFAULT 0,removed INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,PRIMARY KEY(id,version));
      CREATE TRIGGER immutable_hole BEFORE UPDATE OF id,version,hash,json,creator_id,official ON holes BEGIN SELECT RAISE(ABORT,'Published hole snapshots are immutable'); END;
      CREATE TABLE drafts(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),revision INTEGER NOT NULL,json TEXT NOT NULL,hash TEXT NOT NULL,proof_hash TEXT,published_id TEXT,updated_at TEXT NOT NULL);
      CREATE TABLE tickets(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),hole_id TEXT NOT NULL,version INTEGER NOT NULL,snapshot TEXT NOT NULL,started_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,draft_id TEXT,draft_hash TEXT,daily_id TEXT,challenge_token TEXT,expedition_id TEXT,attempt_id TEXT);
      CREATE TABLE attempts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),ticket_id TEXT UNIQUE REFERENCES tickets(id),idempotency_key TEXT NOT NULL,request_hash TEXT NOT NULL,hole_id TEXT NOT NULL,version INTEGER NOT NULL,strokes INTEGER NOT NULL,penalties INTEGER NOT NULL,completed INTEGER NOT NULL,elapsed_ms INTEGER NOT NULL,timing_class TEXT NOT NULL,replay TEXT NOT NULL,result TEXT NOT NULL,daily_id TEXT,challenge_token TEXT,expedition_id TEXT,created_at TEXT NOT NULL,UNIQUE(user_id,idempotency_key));
      CREATE TABLE clear_proofs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),draft_id TEXT NOT NULL REFERENCES drafts(id),hash TEXT NOT NULL,attempt_id TEXT NOT NULL REFERENCES attempts(id),created_at TEXT NOT NULL,UNIQUE(draft_id,hash));
      CREATE TABLE daily(id TEXT PRIMARY KEY,date TEXT NOT NULL UNIQUE,hole_id TEXT NOT NULL,version INTEGER NOT NULL,FOREIGN KEY(hole_id,version) REFERENCES holes(id,version));
      CREATE TABLE challenges(token TEXT PRIMARY KEY,creator_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,holes TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'open');
      CREATE TABLE challenge_members(token TEXT NOT NULL REFERENCES challenges(token),user_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL DEFAULT 'accepted',joined_at TEXT NOT NULL,PRIMARY KEY(token,user_id));
      CREATE TABLE challenge_scores(token TEXT NOT NULL REFERENCES challenges(token),user_id TEXT NOT NULL REFERENCES users(id),stage INTEGER NOT NULL,attempt_id TEXT NOT NULL REFERENCES attempts(id),strokes INTEGER NOT NULL,elapsed_ms INTEGER NOT NULL,completed INTEGER NOT NULL,PRIMARY KEY(token,user_id,stage));
      CREATE TABLE friends(requester_id TEXT NOT NULL REFERENCES users(id),recipient_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined')),created_at TEXT NOT NULL,PRIMARY KEY(requester_id,recipient_id),CHECK(requester_id<>recipient_id));
      CREATE TABLE blocks(user_id TEXT NOT NULL REFERENCES users(id),blocked_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(user_id,blocked_id),CHECK(user_id<>blocked_id));
      CREATE TABLE expeditions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),json TEXT NOT NULL,updated_at TEXT NOT NULL);
      CREATE TABLE events(id TEXT PRIMARY KEY,user_id TEXT,campaign_id TEXT,hole_id TEXT,event TEXT NOT NULL,data TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL);
      CREATE TABLE edition_series(id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL,part_id TEXT NOT NULL,style_id TEXT NOT NULL,cap INTEGER NOT NULL CHECK(cap>0),issued INTEGER NOT NULL DEFAULT 0 CHECK(issued>=0 AND issued<=cap));
      CREATE TABLE editions(id TEXT PRIMARY KEY,series_id TEXT NOT NULL REFERENCES edition_series(id),serial INTEGER NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),claim_key TEXT NOT NULL,campaign_id TEXT NOT NULL,hole_id TEXT NOT NULL,version INTEGER NOT NULL,attempt_id TEXT NOT NULL,acquired_at TEXT NOT NULL,UNIQUE(series_id,serial),UNIQUE(series_id,user_id),UNIQUE(claim_key));
      CREATE TABLE audit(id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,action TEXT NOT NULL,target_id TEXT NOT NULL,data TEXT NOT NULL,created_at TEXT NOT NULL);
      CREATE INDEX attempt_hole ON attempts(hole_id,version,completed);
      CREATE INDEX attempt_user ON attempts(user_id,hole_id,completed);
      CREATE INDEX event_campaign ON events(campaign_id,event);
      INSERT INTO migrations VALUES(1,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
      COMMIT;`);
  }
  if(!db.prepare('SELECT 1 FROM migrations WHERE version=2').get()){
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE courses(id TEXT NOT NULL,version INTEGER NOT NULL,owner_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,description TEXT NOT NULL,hash TEXT NOT NULL,json TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(id,version));
      CREATE TRIGGER immutable_course BEFORE UPDATE ON courses BEGIN SELECT RAISE(ABORT,'Published course manifests are immutable'); END;
      INSERT INTO migrations VALUES(2,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
      COMMIT;`);
  }
  if(!db.prepare('SELECT 1 FROM migrations WHERE version=3').get()){
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE share_links(code TEXT PRIMARY KEY CHECK(length(code)=7),kind TEXT NOT NULL CHECK(kind IN ('hole','course')),target_id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>0),created_at TEXT NOT NULL,UNIQUE(kind,target_id,version));
      CREATE TRIGGER immutable_share_link BEFORE UPDATE ON share_links BEGIN SELECT RAISE(ABORT,'Published share links are immutable'); END;
      CREATE TABLE hole_ratings(user_id TEXT NOT NULL REFERENCES users(id),hole_id TEXT NOT NULL,version INTEGER NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,hole_id,version),FOREIGN KEY(hole_id,version) REFERENCES holes(id,version));
      CREATE INDEX rating_hole ON hole_ratings(hole_id,version);
      INSERT INTO migrations VALUES(3,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
      COMMIT;`);
  }
  if(!db.prepare('SELECT 1 FROM migrations WHERE version=4').get()){
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE daily_courses(id TEXT PRIMARY KEY,date TEXT NOT NULL UNIQUE,json TEXT NOT NULL,hash TEXT NOT NULL,starts_at INTEGER NOT NULL,reset_at INTEGER NOT NULL,created_at TEXT NOT NULL);
      CREATE TRIGGER immutable_daily_course BEFORE UPDATE ON daily_courses BEGIN SELECT RAISE(ABORT,'Daily course manifests are immutable'); END;
      CREATE TABLE daily_course_holes(id TEXT NOT NULL,version INTEGER NOT NULL,course_id TEXT NOT NULL REFERENCES daily_courses(id),stage INTEGER NOT NULL CHECK(stage BETWEEN 0 AND 3),json TEXT NOT NULL,hash TEXT NOT NULL,PRIMARY KEY(id,version),UNIQUE(course_id,stage));
      CREATE TRIGGER immutable_daily_hole BEFORE UPDATE ON daily_course_holes BEGIN SELECT RAISE(ABORT,'Daily hole snapshots are immutable'); END;
      CREATE TABLE daily_course_runs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),course_id TEXT NOT NULL REFERENCES daily_courses(id),date TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('playing','completed','dnf','abandoned')),started_at INTEGER NOT NULL,deadline_at INTEGER NOT NULL,finished_at INTEGER,strokes INTEGER NOT NULL DEFAULT 0,elapsed_ms INTEGER NOT NULL DEFAULT 0);
      CREATE UNIQUE INDEX daily_playing_run ON daily_course_runs(user_id,date) WHERE status='playing';
      CREATE INDEX daily_leaderboard ON daily_course_runs(course_id,status,strokes,elapsed_ms);
      ALTER TABLE tickets ADD COLUMN daily_run_id TEXT REFERENCES daily_course_runs(id);
      ALTER TABLE attempts ADD COLUMN daily_run_id TEXT REFERENCES daily_course_runs(id);
      CREATE UNIQUE INDEX daily_open_ticket ON tickets(daily_run_id) WHERE daily_run_id IS NOT NULL AND attempt_id IS NULL;
      CREATE TABLE daily_course_scores(run_id TEXT NOT NULL REFERENCES daily_course_runs(id),stage INTEGER NOT NULL CHECK(stage BETWEEN 0 AND 3),attempt_id TEXT NOT NULL UNIQUE REFERENCES attempts(id),hole_id TEXT NOT NULL,version INTEGER NOT NULL,strokes INTEGER NOT NULL,elapsed_ms INTEGER NOT NULL,completed INTEGER NOT NULL,received_at INTEGER NOT NULL,PRIMARY KEY(run_id,stage));
      CREATE TRIGGER immutable_daily_score BEFORE UPDATE ON daily_course_scores BEGIN SELECT RAISE(ABORT,'Daily stage results are immutable'); END;
      INSERT INTO migrations VALUES(4,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
      COMMIT;`);
  }
  if(!db.prepare('SELECT 1 FROM migrations WHERE version=5').get()){
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE daily_replay_checkpoints(ticket_id TEXT PRIMARY KEY REFERENCES tickets(id),replay TEXT NOT NULL,hash TEXT NOT NULL,saved_at TEXT NOT NULL);
      INSERT INTO migrations VALUES(5,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
      COMMIT;`);
  }
  if(!db.prepare('SELECT 1 FROM migrations WHERE version=6').get()){
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE feedback(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),idempotency_key TEXT NOT NULL,request_hash TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN ('glitch','idea','tip','other')),subject TEXT NOT NULL CHECK(length(subject) BETWEEN 3 AND 120),message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 4000),course_url TEXT NOT NULL DEFAULT '' CHECK(length(course_url)<=300),device TEXT NOT NULL DEFAULT '' CHECK(length(device)<=300),status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','planned','resolved')),created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(user_id,idempotency_key));
      CREATE TABLE feedback_replies(id TEXT PRIMARY KEY,feedback_id TEXT NOT NULL REFERENCES feedback(id),author_id TEXT NOT NULL REFERENCES users(id),idempotency_key TEXT NOT NULL,request_hash TEXT NOT NULL,message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 4000),created_at TEXT NOT NULL,UNIQUE(author_id,idempotency_key));
      CREATE INDEX feedback_user_updated ON feedback(user_id,updated_at,id);
      CREATE INDEX feedback_user_created ON feedback(user_id,created_at);
      CREATE INDEX feedback_queue ON feedback(status,category,updated_at,id);
      CREATE INDEX feedback_reply_thread ON feedback_replies(feedback_id,created_at,id);
      INSERT INTO migrations(version,applied_at) VALUES(6,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
      COMMIT;`);
  }
  if(!db.prepare('SELECT 1 FROM migrations WHERE version=7').get()){
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE club_messages(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),author_name TEXT NOT NULL,idempotency_key TEXT NOT NULL,request_hash TEXT NOT NULL,message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 500),created_at TEXT NOT NULL,removed_at TEXT,removed_by TEXT REFERENCES users(id),UNIQUE(user_id,idempotency_key));
      CREATE TABLE club_presence(user_id TEXT PRIMARY KEY REFERENCES users(id),last_seen TEXT NOT NULL);
      CREATE TABLE club_mutes(user_id TEXT NOT NULL REFERENCES users(id),muted_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,PRIMARY KEY(user_id,muted_id),CHECK(user_id<>muted_id));
      CREATE TABLE club_reports(id TEXT PRIMARY KEY,message_id TEXT NOT NULL REFERENCES club_messages(id),reporter_id TEXT NOT NULL REFERENCES users(id),message_snapshot TEXT NOT NULL,reason TEXT NOT NULL CHECK(reason IN ('spam','harassment','unsafe','other')),status TEXT NOT NULL CHECK(status IN ('open','resolved')),created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(reporter_id,message_id));
      CREATE TABLE club_restrictions(user_id TEXT PRIMARY KEY REFERENCES users(id),until_at TEXT NOT NULL,reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 300),staff_id TEXT NOT NULL REFERENCES users(id),updated_at TEXT NOT NULL);
      CREATE INDEX club_feed ON club_messages(removed_at,created_at,id);
      CREATE INDEX club_message_rate ON club_messages(user_id,created_at);
      CREATE INDEX club_presence_recent ON club_presence(last_seen,user_id);
      CREATE INDEX club_report_queue ON club_reports(status,created_at,id);
      CREATE INDEX club_report_rate ON club_reports(reporter_id,created_at);
      INSERT INTO migrations(version,applied_at) VALUES(7,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
      COMMIT;`);
  }
  if(!db.prepare('SELECT 1 FROM migrations WHERE version=8').get()){
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE saved_courses(user_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('hole','course')),target_id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>0),saved_at TEXT NOT NULL,PRIMARY KEY(user_id,kind,target_id,version));
      CREATE INDEX saved_course_order ON saved_courses(user_id,saved_at,kind,target_id,version);
      INSERT INTO migrations(version,applied_at) VALUES(8,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
      COMMIT;`);
  }
  return db;
}
