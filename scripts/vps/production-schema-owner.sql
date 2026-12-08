-- Apply as project owner after taking a verified backup. Preserves all rows.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
ALTER TABLE homepage_share_links ALTER COLUMN created_at_ms TYPE BIGINT;
ALTER TABLE homepage_share_links ALTER COLUMN visited_at_ms TYPE BIGINT;
ALTER TABLE homepage_share_links ALTER COLUMN claimed_at_ms TYPE BIGINT;
REVOKE CREATE ON SCHEMA public FROM ggemu_vps;
COMMIT;
SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='homepage_share_links' AND column_name IN ('created_at_ms','visited_at_ms','claimed_at_ms');
