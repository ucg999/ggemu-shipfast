CREATE TABLE member_browser_coin_transfer_cooldowns (
  member_id TEXT NOT NULL PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  next_transfer_at_ms INTEGER NOT NULL CHECK (next_transfer_at_ms >= 0)
);

INSERT INTO member_browser_coin_transfer_cooldowns (member_id, next_transfer_at_ms)
SELECT member_id, CAST(strftime('%s', MAX(updated_at)) AS INTEGER) * 1000 + 43200000
FROM member_daily_transfers
GROUP BY member_id;

CREATE TABLE member_daily_transfers_with_cooldown (
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  transfer_date TEXT NOT NULL,
  browser_to_member INTEGER NOT NULL DEFAULT 0 CHECK (browser_to_member >= 0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (member_id, transfer_date)
);

INSERT INTO member_daily_transfers_with_cooldown
SELECT member_id, transfer_date, browser_to_member, updated_at FROM member_daily_transfers;

DROP TABLE member_daily_transfers;
ALTER TABLE member_daily_transfers_with_cooldown RENAME TO member_daily_transfers;
