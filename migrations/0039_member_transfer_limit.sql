CREATE TABLE member_daily_transfers_expanded (
  member_id TEXT NOT NULL,
  transfer_date TEXT NOT NULL,
  browser_to_member INTEGER NOT NULL DEFAULT 0 CHECK (browser_to_member BETWEEN 0 AND 9999),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (member_id, transfer_date),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

INSERT INTO member_daily_transfers_expanded
  (member_id, transfer_date, browser_to_member, updated_at)
SELECT member_id, transfer_date, browser_to_member, updated_at
FROM member_daily_transfers;

DROP TABLE member_daily_transfers;
ALTER TABLE member_daily_transfers_expanded RENAME TO member_daily_transfers;
