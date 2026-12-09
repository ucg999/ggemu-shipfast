CREATE TABLE IF NOT EXISTS member_invitation_code_pool (
  invitation_hash TEXT PRIMARY KEY,
  invitation_code TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS member_invitation_exchanges (
  request_hash TEXT PRIMARY KEY,
  invitation_hash TEXT NOT NULL UNIQUE,
  invitation_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'active')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invitation_hash) REFERENCES member_invitation_code_pool(invitation_hash)
);

CREATE TRIGGER IF NOT EXISTS member_invitation_exchange_unused
BEFORE INSERT ON member_invitation_exchanges
WHEN EXISTS (SELECT 1 FROM member_auth_limits WHERE key = 'invite:' || NEW.invitation_hash)
  OR EXISTS (SELECT 1 FROM member_invitation_registrations WHERE invitation_hash = NEW.invitation_hash)
BEGIN
  SELECT RAISE(IGNORE);
END;

CREATE TRIGGER IF NOT EXISTS member_invitation_registration_not_reserved
BEFORE INSERT ON member_auth_limits
WHEN EXISTS (
  SELECT 1 FROM member_invitation_exchanges
  WHERE 'invite:' || invitation_hash = NEW.key AND status = 'reserved'
)
BEGIN
  SELECT RAISE(ABORT, 'invitation_reserved');
END;
