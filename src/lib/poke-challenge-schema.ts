export const CHALLENGE_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS poke_challenge_entries(member_id TEXT PRIMARY KEY,nickname TEXT NOT NULL,setup_json TEXT NOT NULL DEFAULT '{}',bankroll INTEGER NOT NULL DEFAULT 0 CHECK(bankroll>=0),max_stake INTEGER NOT NULL DEFAULT 100,status TEXT NOT NULL DEFAULT 'closed',version INTEGER NOT NULL DEFAULT 0,busy_operation_id TEXT,last_operation_id TEXT,last_match_id TEXT,locked_until INTEGER NOT NULL DEFAULT 0,wins INTEGER NOT NULL DEFAULT 0,losses INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
 `CREATE INDEX IF NOT EXISTS idx_poke_challenge_active ON poke_challenge_entries(status,locked_until,updated_at,member_id)`,
 `CREATE TABLE IF NOT EXISTS poke_challenge_funding(member_id TEXT NOT NULL,operation_id TEXT NOT NULL,request_json TEXT NOT NULL,kind TEXT NOT NULL,delta INTEGER NOT NULL,setup_json TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',error TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(member_id,operation_id))`,
 `CREATE TABLE IF NOT EXISTS poke_challenge_matches(id TEXT PRIMARY KEY,attacker TEXT NOT NULL,defender TEXT NOT NULL,attacker_name TEXT NOT NULL,defender_name TEXT NOT NULL,stake INTEGER NOT NULL,attacker_won INTEGER NOT NULL,seed INTEGER NOT NULL,setup_json TEXT NOT NULL,started_at INTEGER NOT NULL,ends_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending')`,
 `CREATE INDEX IF NOT EXISTS idx_poke_challenge_attacker ON poke_challenge_matches(attacker,started_at DESC)`,
 `CREATE INDEX IF NOT EXISTS idx_poke_challenge_defender ON poke_challenge_matches(defender,started_at DESC)`,
 `CREATE INDEX IF NOT EXISTS idx_poke_challenge_defense_report ON poke_challenge_matches(defender,ends_at DESC) WHERE status='done'`,
]
