-- Additive SQLite tables only. Use the current live leaderboard connection.
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS dcity_orders(id TEXT PRIMARY KEY,payload TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS dcity_orders_phase ON dcity_orders(json_extract(payload,'$.phase'));
CREATE TABLE IF NOT EXISTS dcity_solo(owner TEXT PRIMARY KEY,token TEXT NOT NULL,until INTEGER NOT NULL);
COMMIT;
