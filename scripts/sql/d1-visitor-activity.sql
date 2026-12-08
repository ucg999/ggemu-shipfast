CREATE TABLE IF NOT EXISTS site_recent_activity(visitor_key TEXT PRIMARY KEY,last_seen_ms INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_site_recent_activity_seen ON site_recent_activity(last_seen_ms);
