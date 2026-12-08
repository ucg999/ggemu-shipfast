import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { migratePreviewMemberColumns, previewDatabase } from './raiden-preview-database.server.ts'
const sqlite = new DatabaseSync(fileURLToPath(new URL('../../tmp/raiden-preview.sqlite', import.meta.url)))
sqlite.exec(`CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY,display_name TEXT,player_number INTEGER);
INSERT OR IGNORE INTO members(id,display_name,player_number) VALUES('local-owner-00001','游戏历险记',1);
CREATE TABLE IF NOT EXISTS raiden_players(actor_key TEXT PRIMARY KEY,member_id TEXT,display_name TEXT NOT NULL,best_score INTEGER DEFAULT 0,total_ms INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS raiden_devices(actor_key TEXT,device TEXT,elapsed_ms INTEGER DEFAULT 0,PRIMARY KEY(actor_key,device));`)
sqlite.exec(`CREATE TABLE IF NOT EXISTS member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));
CREATE TABLE IF NOT EXISTS raiden_coin_receipts(request_id TEXT PRIMARY KEY,actor_key TEXT,funding TEXT,period_key TEXT,created_ms INTEGER);
CREATE TABLE IF NOT EXISTS raiden_weekly_scores(period_key TEXT,actor_key TEXT,best_score INTEGER,achieved_ms INTEGER,PRIMARY KEY(period_key,actor_key));
CREATE TABLE IF NOT EXISTS raiden_weekly_awards(period_key TEXT PRIMARY KEY,actor_key TEXT,amount INTEGER DEFAULT 2000,claimed INTEGER DEFAULT 0,claim_request TEXT);
CREATE TABLE IF NOT EXISTS raiden_visit_totals(game TEXT PRIMARY KEY,visits INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS raiden_visits(request_id TEXT PRIMARY KEY,created_ms INTEGER);`)
migratePreviewMemberColumns(sqlite)
export const localRaidenDb=previewDatabase(sqlite)
