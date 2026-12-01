CREATE TABLE reviews (
  id TEXT PRIMARY KEY NOT NULL,
  owner_hash TEXT NOT NULL,
  code TEXT NOT NULL,
  section TEXT,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  workload INTEGER CHECK (workload BETWEEN 0 AND 40),
  difficulty INTEGER CHECK (difficulty BETWEEN 1 AND 5),
  assessment TEXT CHECK (assessment IN ('exam', 'project', 'mixed', 'coursework', 'other')),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 10 AND 1600),
  created_at TEXT NOT NULL,
  updated_at TEXT,
  UNIQUE (owner_hash, code)
);
--> statement-breakpoint
CREATE INDEX reviews_created_at ON reviews (created_at DESC, id DESC);
--> statement-breakpoint
CREATE TABLE review_reports (
  review_id TEXT NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  reporter_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('off-topic', 'harassment', 'privacy', 'other')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (review_id, reporter_hash)
);
