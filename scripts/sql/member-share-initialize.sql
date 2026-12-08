-- Run once when provisioning a new member database; existing production table is retained.
CREATE TABLE IF NOT EXISTS homepage_share_links (token TEXT PRIMARY KEY, member_id TEXT, owner_hash TEXT NOT NULL, creator_ip_hash TEXT NOT NULL, share_day TEXT NOT NULL, created_at_ms INTEGER NOT NULL, visited_at_ms INTEGER, visitor_ip_hash TEXT, claimed_at_ms INTEGER);
CREATE INDEX IF NOT EXISTS idx_homepage_share_owner_day ON homepage_share_links(owner_hash, share_day);
CREATE INDEX IF NOT EXISTS idx_homepage_share_created_at ON homepage_share_links(created_at_ms);
