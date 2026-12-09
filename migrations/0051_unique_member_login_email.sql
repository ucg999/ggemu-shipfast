CREATE TABLE IF NOT EXISTS member_recovery_emails (
  member_id TEXT PRIMARY KEY,
  email TEXT,
  pending_email TEXT,
  pending_hash TEXT,
  pending_expires BIGINT
);

CREATE UNIQUE INDEX IF NOT EXISTS member_login_email_unique
  ON member_recovery_emails (lower(trim(email)))
  WHERE email IS NOT NULL AND trim(email) <> '';
