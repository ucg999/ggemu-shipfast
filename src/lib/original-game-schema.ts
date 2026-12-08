// Fresh forward-only storage: no data is copied from D1 or legacy public tables.
export const ORIGINAL_GAME_SCHEMA = [
  "CREATE SCHEMA IF NOT EXISTS original_game",
  "CREATE TABLE IF NOT EXISTS leaderboard_games (\n  game_id TEXT PRIMARY KEY,\n  display_name TEXT NOT NULL,\n  ranking_mode TEXT NOT NULL DEFAULT 'high_score'\n    CHECK (ranking_mode IN ('high_score', 'low_time', 'most_wins')),\n  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)",
  "CREATE TABLE IF NOT EXISTS leaderboard_players (\n  player_id TEXT PRIMARY KEY,\n  nickname TEXT NOT NULL CHECK (length(nickname) BETWEEN 1 AND 24),\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)",
  "CREATE TABLE IF NOT EXISTS leaderboard_scores (\n  id BIGSERIAL PRIMARY KEY,\n  game_id TEXT NOT NULL,\n  player_id TEXT NOT NULL,\n  period_type TEXT NOT NULL DEFAULT 'all'\n    CHECK (period_type IN ('all', 'daily', 'weekly')),\n  period_key TEXT NOT NULL DEFAULT 'all',\n  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),\n  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),\n  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),\n  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),\n  metadata_json TEXT,\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (game_id) REFERENCES leaderboard_games(game_id) ON DELETE CASCADE,\n  FOREIGN KEY (player_id) REFERENCES leaderboard_players(player_id) ON DELETE CASCADE,\n  UNIQUE (game_id, player_id, period_type, period_key)\n)",
  "CREATE INDEX IF NOT EXISTS idx_leaderboard_high_score\n  ON leaderboard_scores (game_id, period_type, period_key, score DESC, duration_ms ASC, updated_at ASC)",
  "CREATE INDEX IF NOT EXISTS idx_leaderboard_low_time\n  ON leaderboard_scores (game_id, period_type, period_key, duration_ms ASC, score DESC, updated_at ASC)",
  "CREATE TABLE IF NOT EXISTS leaderboard_submissions (\n  id BIGSERIAL PRIMARY KEY,\n  submission_key TEXT NOT NULL UNIQUE,\n  game_id TEXT NOT NULL,\n  player_id TEXT NOT NULL,\n  score INTEGER NOT NULL DEFAULT 0,\n  duration_ms INTEGER,\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)",
  "CREATE INDEX IF NOT EXISTS idx_leaderboard_submissions_created_at\n  ON leaderboard_submissions (created_at)",
  "INSERT INTO leaderboard_games (game_id, display_name, ranking_mode) VALUES\n  ('red-blue-arena', '红蓝竞技场', 'most_wins'),\n  ('ghost-hunter', '幽灵捕手', 'high_score'),\n  ('coin-challenge', '游戏币娱乐游戏', 'high_score') ON CONFLICT DO NOTHING",
  "CREATE TABLE IF NOT EXISTS arena_weekly_coin_scores (\n  player_id TEXT NOT NULL,\n  period_key TEXT NOT NULL,\n  won_coins INTEGER NOT NULL DEFAULT 0 CHECK (won_coins >= 0),\n  lost_coins INTEGER NOT NULL DEFAULT 0 CHECK (lost_coins >= 0),\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (player_id, period_key),\n  FOREIGN KEY (player_id) REFERENCES leaderboard_players(player_id) ON DELETE CASCADE\n)",
  "CREATE INDEX IF NOT EXISTS idx_arena_weekly_bounty\n  ON arena_weekly_coin_scores(period_key, won_coins DESC, updated_at ASC)",
  "CREATE INDEX IF NOT EXISTS idx_arena_weekly_arrest\n  ON arena_weekly_coin_scores(period_key, lost_coins DESC, updated_at ASC)",
  "CREATE TABLE IF NOT EXISTS arena_weekly_settlements (\n  period_key TEXT PRIMARY KEY,\n  bounty_player_id TEXT,\n  bounty_coins INTEGER NOT NULL DEFAULT 0,\n  arrest_player_id TEXT,\n  arrest_coins INTEGER NOT NULL DEFAULT 0,\n  reward_coins INTEGER NOT NULL DEFAULT 0,\n  reward_applied INTEGER NOT NULL DEFAULT 0 CHECK (reward_applied IN (0, 1)),\n  settled_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)",
  "CREATE TABLE IF NOT EXISTS coin_challenge_weekly_cashouts (\n  player_id TEXT NOT NULL,\n  period_key TEXT NOT NULL,\n  cashout_coins INTEGER NOT NULL DEFAULT 0 CHECK (cashout_coins >= 0),\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (player_id, period_key),\n  FOREIGN KEY (player_id) REFERENCES leaderboard_players(player_id) ON DELETE CASCADE\n)",
  "CREATE INDEX IF NOT EXISTS idx_coin_challenge_weekly_cashouts\n  ON coin_challenge_weekly_cashouts(period_key, cashout_coins DESC, updated_at ASC)",
  "CREATE TABLE IF NOT EXISTS coin_challenge_weekly_settlements (\n  period_key TEXT PRIMARY KEY,\n  champion_player_id TEXT,\n  cashout_coins INTEGER NOT NULL DEFAULT 0,\n  reward_coins INTEGER NOT NULL DEFAULT 5000,\n  reward_applied INTEGER NOT NULL DEFAULT 0 CHECK (reward_applied IN (0, 1)),\n  settled_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)",
  "CREATE TABLE IF NOT EXISTS ghost_hunter_weekly_settlements (\n  period_key TEXT PRIMARY KEY,\n  champion_player_id TEXT,\n  champion_score INTEGER NOT NULL DEFAULT 0 CHECK (champion_score >= 0),\n  reward_coins INTEGER NOT NULL DEFAULT 1000 CHECK (reward_coins >= 0),\n  reward_applied INTEGER NOT NULL DEFAULT 0 CHECK (reward_applied IN (0, 1)),\n  settled_at TIMESTAMP,\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)",
  "CREATE INDEX IF NOT EXISTS idx_ghost_hunter_weekly_pending\n  ON ghost_hunter_weekly_settlements (champion_player_id, reward_applied, period_key)",
  "CREATE TABLE IF NOT EXISTS coin_challenge_weekly_special_hits (\n  player_id TEXT NOT NULL,\n  period_key TEXT NOT NULL,\n  bomb_hits INTEGER NOT NULL DEFAULT 0 CHECK (bomb_hits >= 0),\n  ghost_hits INTEGER NOT NULL DEFAULT 0 CHECK (ghost_hits >= 0),\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (player_id, period_key),\n  FOREIGN KEY (player_id) REFERENCES leaderboard_players(player_id) ON DELETE CASCADE\n)",
  "CREATE INDEX IF NOT EXISTS idx_coin_challenge_weekly_special_hits\n  ON coin_challenge_weekly_special_hits(period_key, bomb_hits DESC, ghost_hits DESC, updated_at ASC)",
  "CREATE TABLE IF NOT EXISTS coin_challenge_bomb_weekly_settlements (\n  period_key TEXT PRIMARY KEY,\n  champion_player_id TEXT,\n  hit_count INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),\n  reward_coins INTEGER NOT NULL DEFAULT 1000 CHECK (reward_coins >= 0),\n  reward_applied INTEGER NOT NULL DEFAULT 0 CHECK (reward_applied IN (0, 1)),\n  settled_at TIMESTAMP,\n  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)",
  "CREATE INDEX IF NOT EXISTS idx_coin_challenge_bomb_weekly_pending\n  ON coin_challenge_bomb_weekly_settlements(champion_player_id, reward_applied, period_key)",
  "CREATE TABLE IF NOT EXISTS original_game_cashout_summary (\n player_id TEXT PRIMARY KEY REFERENCES leaderboard_players(player_id),\n cashout_coins INTEGER NOT NULL CHECK (cashout_coins >= 0),\n updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)",
  "CREATE INDEX IF NOT EXISTS idx_original_game_cashout_summary ON original_game_cashout_summary(cashout_coins DESC, updated_at ASC, player_id)",
  "CREATE TABLE IF NOT EXISTS original_game_bonus_summary (\n player_id TEXT NOT NULL REFERENCES leaderboard_players(player_id),\n kind TEXT NOT NULL,\n hit_count INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),\n updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n PRIMARY KEY(player_id, kind)\n)",
  "CREATE INDEX IF NOT EXISTS idx_original_game_bonus_summary ON original_game_bonus_summary(kind, hit_count DESC, updated_at ASC)",
  "CREATE TABLE IF NOT EXISTS original_game_reward_receipts (\n reward_key TEXT PRIMARY KEY,\n member_id TEXT NOT NULL,\n coins INTEGER NOT NULL CHECK (coins >= 0),\n applied INTEGER NOT NULL DEFAULT 0 CHECK (applied IN (0, 1)),\n created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n)"
] as const

export const ORIGINAL_GAME_TABLES = [
  "leaderboard_games",
  "leaderboard_players",
  "leaderboard_scores",
  "leaderboard_submissions",
  "arena_weekly_coin_scores",
  "arena_weekly_settlements",
  "coin_challenge_weekly_cashouts",
  "coin_challenge_weekly_settlements",
  "ghost_hunter_weekly_settlements",
  "coin_challenge_weekly_special_hits",
  "coin_challenge_bomb_weekly_settlements",
  "original_game_cashout_summary",
  "original_game_bonus_summary",
  "original_game_reward_receipts"
] as const

export function qualifyOriginalGameSql(sql: string) {
 const tables=new Set<string>(ORIGINAL_GAME_TABLES)
 return sql.replace(/'(?:''|[^'])*'|\b[a-z_][a-z_0-9]*\b/gi,(token,offset:number,source:string)=>tables.has(token)&&source[offset-1]!=='.'?'original_game.'+token:token)
}
