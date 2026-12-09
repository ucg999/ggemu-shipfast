CREATE TABLE IF NOT EXISTS member_invitation_registrations (
  invitation_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  player_number INTEGER NOT NULL CHECK (player_number BETWEEN 1 AND 99999),
  registered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_member_invitation_player_number
  ON member_invitation_registrations(player_number);
