CREATE TABLE auth_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE auth_codes (
  email TEXT PRIMARY KEY NOT NULL,
  challenge_id TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  verified_with TEXT
);
--> statement-breakpoint
CREATE INDEX auth_codes_issued_at ON auth_codes (issued_at);
--> statement-breakpoint
CREATE TABLE auth_registrations (
  token_hash TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX auth_registrations_email ON auth_registrations (email);
--> statement-breakpoint
CREATE INDEX auth_registrations_expires_at ON auth_registrations (expires_at);
--> statement-breakpoint
CREATE TABLE auth_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES auth_accounts (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX auth_sessions_account_id ON auth_sessions (account_id);
--> statement-breakpoint
CREATE INDEX auth_sessions_expires_at ON auth_sessions (expires_at);
--> statement-breakpoint
CREATE TABLE auth_rate_limits (
  bucket TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);
--> statement-breakpoint
CREATE INDEX auth_rate_limits_window_start ON auth_rate_limits (window_start);
--> statement-breakpoint
CREATE TABLE auth_review_bindings (
  legacy_hash TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES auth_accounts (id) ON DELETE CASCADE,
  bound_at INTEGER NOT NULL
);
