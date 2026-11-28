// Dedicated PostgreSQL schema. Legacy JSON and INSERT column order are intentionally retained.
export const TABLE_COLUMNS:Record<string,string[]> = {
  "migrations": [
    "version",
    "applied_at"
  ],
  "users": [
    "id",
    "name",
    "email",
    "password_hash",
    "role",
    "xp",
    "coins",
    "equipped",
    "created_at"
  ],
  "sessions": [
    "token_hash",
    "user_id",
    "expires_at",
    "created_at"
  ],
  "entitlements": [
    "user_id",
    "part_id",
    "source",
    "acquired_at"
  ],
  "cosmetics": [
    "user_id",
    "cosmetic_id",
    "acquired_at"
  ],
  "reward_ledger": [
    "id",
    "user_id",
    "claim_key",
    "event",
    "xp",
    "coins",
    "parts",
    "created_at"
  ],
  "purchases": [
    "id",
    "user_id",
    "cosmetic_id",
    "price",
    "created_at"
  ],
  "holes": [
    "id",
    "version",
    "hash",
    "json",
    "creator_id",
    "official",
    "removed",
    "created_at"
  ],
  "drafts": [
    "id",
    "owner_id",
    "revision",
    "json",
    "hash",
    "proof_hash",
    "published_id",
    "updated_at"
  ],
  "tickets": [
    "id",
    "user_id",
    "hole_id",
    "version",
    "snapshot",
    "started_at",
    "expires_at",
    "draft_id",
    "draft_hash",
    "daily_id",
    "challenge_token",
    "expedition_id",
    "attempt_id",
    "daily_run_id"
  ],
  "attempts": [
    "id",
    "user_id",
    "ticket_id",
    "idempotency_key",
    "request_hash",
    "hole_id",
    "version",
    "strokes",
    "penalties",
    "completed",
    "elapsed_ms",
    "timing_class",
    "replay",
    "result",
    "daily_id",
    "challenge_token",
    "expedition_id",
    "created_at",
    "daily_run_id"
  ],
  "clear_proofs": [
    "id",
    "user_id",
    "draft_id",
    "hash",
    "attempt_id",
    "created_at"
  ],
  "daily": [
    "id",
    "date",
    "hole_id",
    "version"
  ],
  "challenges": [
    "token",
    "creator_id",
    "title",
    "holes",
    "created_at",
    "expires_at",
    "status"
  ],
  "challenge_members": [
    "token",
    "user_id",
    "status",
    "joined_at"
  ],
  "challenge_scores": [
    "token",
    "user_id",
    "stage",
    "attempt_id",
    "strokes",
    "elapsed_ms",
    "completed"
  ],
  "friends": [
    "requester_id",
    "recipient_id",
    "status",
    "created_at"
  ],
  "blocks": [
    "user_id",
    "blocked_id"
  ],
  "expeditions": [
    "id",
    "user_id",
    "json",
    "updated_at"
  ],
  "events": [
    "id",
    "user_id",
    "campaign_id",
    "hole_id",
    "event",
    "data",
    "created_at"
  ],
  "edition_series": [
    "id",
    "campaign_id",
    "part_id",
    "style_id",
    "cap",
    "issued"
  ],
  "editions": [
    "id",
    "series_id",
    "serial",
    "user_id",
    "claim_key",
    "campaign_id",
    "hole_id",
    "version",
    "attempt_id",
    "acquired_at"
  ],
  "audit": [
    "id",
    "actor_id",
    "action",
    "target_id",
    "data",
    "created_at"
  ],
  "courses": [
    "id",
    "version",
    "owner_id",
    "title",
    "description",
    "hash",
    "json",
    "created_at"
  ],
  "share_links": [
    "code",
    "kind",
    "target_id",
    "version",
    "created_at"
  ],
  "hole_ratings": [
    "user_id",
    "hole_id",
    "version",
    "rating",
    "created_at",
    "updated_at"
  ],
  "daily_courses": [
    "id",
    "date",
    "json",
    "hash",
    "starts_at",
    "reset_at",
    "created_at"
  ],
  "daily_course_holes": [
    "id",
    "version",
    "course_id",
    "stage",
    "json",
    "hash"
  ],
  "daily_course_runs": [
    "id",
    "user_id",
    "course_id",
    "date",
    "status",
    "started_at",
    "deadline_at",
    "finished_at",
    "strokes",
    "elapsed_ms"
  ],
  "daily_course_scores": [
    "run_id",
    "stage",
    "attempt_id",
    "hole_id",
    "version",
    "strokes",
    "elapsed_ms",
    "completed",
    "received_at"
  ],
  "daily_replay_checkpoints": [
    "ticket_id",
    "replay",
    "hash",
    "saved_at"
  ],
  "organizations": [
    "id",
    "owner_id",
    "name",
    "state",
    "sample_brand",
    "created_at"
  ],
  "campaigns": [
    "id",
    "organization_id",
    "name",
    "route",
    "state",
    "payment_state",
    "holes",
    "reward_styles",
    "sample_brand",
    "starts_at",
    "ends_at",
    "started_at",
    "created_at"
  ],
  "part_styles": [
    "id",
    "organization_id",
    "name",
    "part_id",
    "campaign_id",
    "source_hole_id",
    "asset_id",
    "attribution",
    "approved"
  ],
  "style_entitlements": [
    "user_id",
    "style_id",
    "campaign_id",
    "acquired_at"
  ],
  "campaign_completions": [
    "campaign_id",
    "user_id",
    "created_at"
  ],
  "campaign_publications": [
    "campaign_id",
    "hole_id",
    "version",
    "part_count"
  ],
  "managed_briefs": [
    "id",
    "user_id",
    "json",
    "status",
    "quote_cents",
    "note",
    "created_at"
  ],
  "ingestion_tokens": [
    "id",
    "organization_id",
    "token_hash",
    "revoked",
    "expires_at",
    "created_at"
  ],
  "asset_imports": [
    "id",
    "organization_id",
    "external_id",
    "manifest",
    "mesh",
    "preview",
    "triangles",
    "state",
    "review_note",
    "created_at"
  ],
  "test_payments": [
    "id",
    "campaign_id",
    "user_id",
    "amount",
    "state",
    "created_at"
  ],
  "payment_events": [
    "id",
    "payment_id",
    "payload_hash",
    "created_at"
  ],
  "brand_settings": [
    "key",
    "value"
  ],
  "reports": [
    "id",
    "reporter_id",
    "target_type",
    "target_id",
    "version",
    "reason",
    "note",
    "status",
    "resolution",
    "staff_id",
    "created_at"
  ],
  "review_recommendations": [
    "id",
    "report_id",
    "reviewer_id",
    "action",
    "note",
    "confirmed",
    "created_at"
  ],
  "appeals": [
    "id",
    "report_id",
    "user_id",
    "note",
    "status",
    "decision_note",
    "created_at"
  ]
};

export const POSTGRES_SCHEMA = `
CREATE TABLE IF NOT EXISTS request_limits(key TEXT PRIMARY KEY,window_start BIGINT NOT NULL,count BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS migrations(version BIGINT PRIMARY KEY, applied_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE,password_hash TEXT,role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('player','reviewer','staff')),xp BIGINT NOT NULL DEFAULT 0 CHECK(xp>=0),coins BIGINT NOT NULL DEFAULT 0 CHECK(coins>=0),equipped TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at BIGINT NOT NULL,created_at BIGINT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS entitlements(user_id TEXT NOT NULL REFERENCES users(id),part_id TEXT NOT NULL,source TEXT NOT NULL,acquired_at TEXT NOT NULL,PRIMARY KEY(user_id,part_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS cosmetics(user_id TEXT NOT NULL REFERENCES users(id),cosmetic_id TEXT NOT NULL,acquired_at TEXT NOT NULL,PRIMARY KEY(user_id,cosmetic_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS reward_ledger(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),claim_key TEXT NOT NULL,event TEXT NOT NULL,xp BIGINT NOT NULL,coins BIGINT NOT NULL,parts TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,claim_key),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS purchases(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),cosmetic_id TEXT NOT NULL,price BIGINT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,cosmetic_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS holes(id TEXT NOT NULL,version BIGINT NOT NULL,hash TEXT NOT NULL,json TEXT NOT NULL,creator_id TEXT NOT NULL,official BIGINT NOT NULL DEFAULT 0,removed BIGINT NOT NULL DEFAULT 0,created_at TEXT NOT NULL,PRIMARY KEY(id,version),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),revision BIGINT NOT NULL,json TEXT NOT NULL,hash TEXT NOT NULL,proof_hash TEXT,published_id TEXT,updated_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS daily_courses(id TEXT PRIMARY KEY,date TEXT NOT NULL UNIQUE,json TEXT NOT NULL,hash TEXT NOT NULL,starts_at BIGINT NOT NULL,reset_at BIGINT NOT NULL,created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS daily_course_runs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),course_id TEXT NOT NULL REFERENCES daily_courses(id),date TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('playing','completed','dnf','abandoned')),started_at BIGINT NOT NULL,deadline_at BIGINT NOT NULL,finished_at BIGINT,strokes BIGINT NOT NULL DEFAULT 0,elapsed_ms BIGINT NOT NULL DEFAULT 0,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),hole_id TEXT NOT NULL,version BIGINT NOT NULL,snapshot TEXT NOT NULL,started_at BIGINT NOT NULL,expires_at BIGINT NOT NULL,draft_id TEXT,draft_hash TEXT,daily_id TEXT,challenge_token TEXT,expedition_id TEXT,attempt_id TEXT,daily_run_id TEXT REFERENCES daily_course_runs(id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),ticket_id TEXT UNIQUE REFERENCES tickets(id),idempotency_key TEXT NOT NULL,request_hash TEXT NOT NULL,hole_id TEXT NOT NULL,version BIGINT NOT NULL,strokes BIGINT NOT NULL,penalties BIGINT NOT NULL,completed BIGINT NOT NULL,elapsed_ms BIGINT NOT NULL,timing_class TEXT NOT NULL,replay TEXT NOT NULL,result TEXT NOT NULL,daily_id TEXT,challenge_token TEXT,expedition_id TEXT,created_at TEXT NOT NULL,UNIQUE(user_id,idempotency_key),daily_run_id TEXT REFERENCES daily_course_runs(id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS clear_proofs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),draft_id TEXT NOT NULL REFERENCES drafts(id),hash TEXT NOT NULL,attempt_id TEXT NOT NULL REFERENCES attempts(id),created_at TEXT NOT NULL,UNIQUE(draft_id,hash),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS daily(id TEXT PRIMARY KEY,date TEXT NOT NULL UNIQUE,hole_id TEXT NOT NULL,version BIGINT NOT NULL,FOREIGN KEY(hole_id,version) REFERENCES holes(id,version),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS challenges(token TEXT PRIMARY KEY,creator_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,holes TEXT NOT NULL,created_at BIGINT NOT NULL,expires_at BIGINT NOT NULL,status TEXT NOT NULL DEFAULT 'open',_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS challenge_members(token TEXT NOT NULL REFERENCES challenges(token),user_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL DEFAULT 'accepted',joined_at TEXT NOT NULL,PRIMARY KEY(token,user_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS challenge_scores(token TEXT NOT NULL REFERENCES challenges(token),user_id TEXT NOT NULL REFERENCES users(id),stage BIGINT NOT NULL,attempt_id TEXT NOT NULL REFERENCES attempts(id),strokes BIGINT NOT NULL,elapsed_ms BIGINT NOT NULL,completed BIGINT NOT NULL,PRIMARY KEY(token,user_id,stage),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS friends(requester_id TEXT NOT NULL REFERENCES users(id),recipient_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined')),created_at TEXT NOT NULL,PRIMARY KEY(requester_id,recipient_id),CHECK(requester_id<>recipient_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS blocks(user_id TEXT NOT NULL REFERENCES users(id),blocked_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(user_id,blocked_id),CHECK(user_id<>blocked_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS expeditions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),json TEXT NOT NULL,updated_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,user_id TEXT,campaign_id TEXT,hole_id TEXT,event TEXT NOT NULL,data TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS edition_series(id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL,part_id TEXT NOT NULL,style_id TEXT NOT NULL,cap BIGINT NOT NULL CHECK(cap>0),issued BIGINT NOT NULL DEFAULT 0 CHECK(issued>=0 AND issued<=cap),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS editions(id TEXT PRIMARY KEY,series_id TEXT NOT NULL REFERENCES edition_series(id),serial BIGINT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),claim_key TEXT NOT NULL,campaign_id TEXT NOT NULL,hole_id TEXT NOT NULL,version BIGINT NOT NULL,attempt_id TEXT NOT NULL,acquired_at TEXT NOT NULL,UNIQUE(series_id,serial),UNIQUE(series_id,user_id),UNIQUE(claim_key),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,action TEXT NOT NULL,target_id TEXT NOT NULL,data TEXT NOT NULL,created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS courses(id TEXT NOT NULL,version BIGINT NOT NULL,owner_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,description TEXT NOT NULL,hash TEXT NOT NULL,json TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(id,version),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS share_links(code TEXT PRIMARY KEY CHECK(length(code)=7),kind TEXT NOT NULL CHECK(kind IN ('hole','course')),target_id TEXT NOT NULL,version BIGINT NOT NULL CHECK(version>0),created_at TEXT NOT NULL,UNIQUE(kind,target_id,version),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS hole_ratings(user_id TEXT NOT NULL REFERENCES users(id),hole_id TEXT NOT NULL,version BIGINT NOT NULL,rating BIGINT NOT NULL CHECK(rating BETWEEN 1 AND 5),created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,hole_id,version),FOREIGN KEY(hole_id,version) REFERENCES holes(id,version),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS daily_course_holes(id TEXT NOT NULL,version BIGINT NOT NULL,course_id TEXT NOT NULL REFERENCES daily_courses(id),stage BIGINT NOT NULL CHECK(stage BETWEEN 0 AND 3),json TEXT NOT NULL,hash TEXT NOT NULL,PRIMARY KEY(id,version),UNIQUE(course_id,stage),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS daily_course_scores(run_id TEXT NOT NULL REFERENCES daily_course_runs(id),stage BIGINT NOT NULL CHECK(stage BETWEEN 0 AND 3),attempt_id TEXT NOT NULL UNIQUE REFERENCES attempts(id),hole_id TEXT NOT NULL,version BIGINT NOT NULL,strokes BIGINT NOT NULL,elapsed_ms BIGINT NOT NULL,completed BIGINT NOT NULL,received_at BIGINT NOT NULL,PRIMARY KEY(run_id,stage),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS daily_replay_checkpoints(ticket_id TEXT PRIMARY KEY REFERENCES tickets(id),replay TEXT NOT NULL,hash TEXT NOT NULL,saved_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS organizations(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,state TEXT NOT NULL,sample_brand BIGINT NOT NULL DEFAULT 0,created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),name TEXT NOT NULL,route TEXT NOT NULL,state TEXT NOT NULL,payment_state TEXT NOT NULL,holes TEXT NOT NULL,reward_styles TEXT NOT NULL,sample_brand BIGINT NOT NULL DEFAULT 0,starts_at TEXT,ends_at TEXT,started_at TEXT,created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS part_styles(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),name TEXT NOT NULL,part_id TEXT NOT NULL,campaign_id TEXT NOT NULL,source_hole_id TEXT NOT NULL,asset_id TEXT,attribution TEXT NOT NULL,approved BIGINT NOT NULL DEFAULT 0,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS style_entitlements(user_id TEXT NOT NULL REFERENCES users(id),style_id TEXT NOT NULL REFERENCES part_styles(id),campaign_id TEXT NOT NULL,acquired_at TEXT NOT NULL,PRIMARY KEY(user_id,style_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS campaign_completions(campaign_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,PRIMARY KEY(campaign_id,user_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS campaign_publications(campaign_id TEXT NOT NULL,hole_id TEXT NOT NULL,version BIGINT NOT NULL,part_count BIGINT NOT NULL,PRIMARY KEY(campaign_id,hole_id,version),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS managed_briefs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),json TEXT NOT NULL,status TEXT NOT NULL,quote_cents BIGINT,note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS ingestion_tokens(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),token_hash TEXT NOT NULL UNIQUE,revoked BIGINT NOT NULL DEFAULT 0,expires_at BIGINT NOT NULL,created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS asset_imports(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),external_id TEXT NOT NULL,manifest TEXT NOT NULL,mesh BYTEA NOT NULL,preview TEXT NOT NULL,triangles BIGINT NOT NULL,state TEXT NOT NULL,review_note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,UNIQUE(organization_id,external_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS test_payments(id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),amount BIGINT NOT NULL,state TEXT NOT NULL,created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS payment_events(id TEXT PRIMARY KEY,payment_id TEXT NOT NULL,payload_hash TEXT NOT NULL,created_at TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS brand_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL,_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id),target_type TEXT NOT NULL,target_id TEXT NOT NULL,version BIGINT NOT NULL,reason TEXT NOT NULL,note TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open',resolution TEXT,staff_id TEXT,created_at TEXT NOT NULL,UNIQUE(reporter_id,target_type,target_id,version,reason),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS review_recommendations(id TEXT PRIMARY KEY,report_id TEXT NOT NULL REFERENCES reports(id),reviewer_id TEXT NOT NULL REFERENCES users(id),action TEXT NOT NULL,note TEXT NOT NULL,confirmed BIGINT NOT NULL DEFAULT 0,created_at TEXT NOT NULL,UNIQUE(report_id,reviewer_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE TABLE IF NOT EXISTS appeals(id TEXT PRIMARY KEY,report_id TEXT NOT NULL REFERENCES reports(id),user_id TEXT NOT NULL REFERENCES users(id),note TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',decision_note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,UNIQUE(report_id,user_id),_rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE);
CREATE INDEX IF NOT EXISTS attempt_hole ON attempts(hole_id,version,completed);
CREATE INDEX IF NOT EXISTS attempt_user ON attempts(user_id,hole_id,completed);
CREATE INDEX IF NOT EXISTS event_campaign ON events(campaign_id,event);
CREATE INDEX IF NOT EXISTS rating_hole ON hole_ratings(hole_id,version);
CREATE UNIQUE INDEX IF NOT EXISTS daily_playing_run ON daily_course_runs(user_id,date) WHERE status='playing';
CREATE INDEX IF NOT EXISTS daily_leaderboard ON daily_course_runs(course_id,status,strokes,elapsed_ms);
CREATE UNIQUE INDEX IF NOT EXISTS daily_open_ticket ON tickets(daily_run_id) WHERE daily_run_id IS NOT NULL AND attempt_id IS NULL;
CREATE OR REPLACE FUNCTION infini_immutable_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Published snapshots are immutable'; END $$;
CREATE TRIGGER immutable_hole BEFORE UPDATE OF id,version,hash,json,creator_id,official ON holes FOR EACH ROW EXECUTE FUNCTION infini_immutable_snapshot();
CREATE TRIGGER immutable_course BEFORE UPDATE ON courses FOR EACH ROW EXECUTE FUNCTION infini_immutable_snapshot();
CREATE TRIGGER immutable_share_link BEFORE UPDATE ON share_links FOR EACH ROW EXECUTE FUNCTION infini_immutable_snapshot();
CREATE TRIGGER immutable_daily_course BEFORE UPDATE ON daily_courses FOR EACH ROW EXECUTE FUNCTION infini_immutable_snapshot();
CREATE TRIGGER immutable_daily_hole BEFORE UPDATE ON daily_course_holes FOR EACH ROW EXECUTE FUNCTION infini_immutable_snapshot();
CREATE TRIGGER immutable_daily_score BEFORE UPDATE ON daily_course_scores FOR EACH ROW EXECUTE FUNCTION infini_immutable_snapshot();
INSERT INTO migrations(version,applied_at) VALUES(1,to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT DO NOTHING;
INSERT INTO migrations(version,applied_at) VALUES(2,to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT DO NOTHING;
INSERT INTO migrations(version,applied_at) VALUES(3,to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT DO NOTHING;
INSERT INTO migrations(version,applied_at) VALUES(4,to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT DO NOTHING;
INSERT INTO migrations(version,applied_at) VALUES(5,to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT DO NOTHING;
`;

/** Incremental migration after the original cloud schema; never rebuild existing tables. */
export const POSTGRES_FEEDBACK_SCHEMA=`
CREATE TABLE feedback(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),idempotency_key TEXT NOT NULL,request_hash TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN ('glitch','idea','tip','other')),subject TEXT NOT NULL CHECK(length(subject) BETWEEN 3 AND 120),message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 4000),course_url TEXT NOT NULL DEFAULT '' CHECK(length(course_url)<=300),device TEXT NOT NULL DEFAULT '' CHECK(length(device)<=300),status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','planned','resolved')),created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(user_id,idempotency_key));
CREATE TABLE feedback_replies(id TEXT PRIMARY KEY,feedback_id TEXT NOT NULL REFERENCES feedback(id),author_id TEXT NOT NULL REFERENCES users(id),idempotency_key TEXT NOT NULL,request_hash TEXT NOT NULL,message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 4000),created_at TEXT NOT NULL,UNIQUE(author_id,idempotency_key));
CREATE INDEX feedback_user_updated ON feedback(user_id,updated_at,id);
CREATE INDEX feedback_user_created ON feedback(user_id,created_at);
CREATE INDEX feedback_queue ON feedback(status,category,updated_at,id);
CREATE INDEX feedback_reply_thread ON feedback_replies(feedback_id,created_at,id);
INSERT INTO migrations(version,applied_at) VALUES(6,to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT DO NOTHING;
`;

/** The Club is appended to existing feedback-era databases without changing old rows. */
export const POSTGRES_CLUB_SCHEMA=`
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
INSERT INTO migrations(version,applied_at) VALUES(7,to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT DO NOTHING;
`;

/** Bookmarks refer to frozen public versions; they never copy private metadata. */
export const POSTGRES_SAVED_COURSES_SCHEMA=`
CREATE TABLE saved_courses(user_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('hole','course')),target_id TEXT NOT NULL,version BIGINT NOT NULL CHECK(version>0),saved_at TEXT NOT NULL,PRIMARY KEY(user_id,kind,target_id,version));
CREATE INDEX saved_course_order ON saved_courses(user_id,saved_at,kind,target_id,version);
INSERT INTO migrations(version,applied_at) VALUES(8,to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT DO NOTHING;
`;
