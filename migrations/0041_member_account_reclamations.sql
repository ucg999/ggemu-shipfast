CREATE TABLE member_account_reclamations (
  username TEXT PRIMARY KEY,
  member_id TEXT NOT NULL UNIQUE,
  player_number INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason = 'inactive_one_month'),
  reclaimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
