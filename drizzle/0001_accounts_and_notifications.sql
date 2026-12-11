CREATE TABLE IF NOT EXISTS accounts (email TEXT PRIMARY KEY, member_id TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, salt TEXT NOT NULL, access_role TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, profile TEXT NOT NULL, created TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS account_sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS account_tokens (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, purpose TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS email_jobs (id TEXT PRIMARY KEY, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0, lease_until INTEGER NOT NULL DEFAULT 0, sent_at TEXT, last_error TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS email_jobs_pending ON email_jobs(status,next_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS account_sessions_email ON account_sessions(email);
