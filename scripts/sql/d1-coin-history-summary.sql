CREATE TABLE IF NOT EXISTS coin_history_cashout_summary (
 player_id TEXT PRIMARY KEY, coins INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coin_history_cashout_rank ON coin_history_cashout_summary(coins DESC, player_id ASC);
CREATE TABLE IF NOT EXISTS coin_history_bonus_summary (
 game_id TEXT NOT NULL, player_id TEXT NOT NULL, hits INTEGER NOT NULL, last_hit TEXT NOT NULL,
 PRIMARY KEY(game_id,player_id)
);
CREATE INDEX IF NOT EXISTS idx_coin_history_bonus_rank ON coin_history_bonus_summary(game_id,hits DESC,last_hit ASC,player_id ASC);
CREATE TRIGGER IF NOT EXISTS coin_history_cashout_insert AFTER INSERT ON leaderboard_submissions
WHEN NEW.game_id='coin-challenge' AND NEW.score>0
BEGIN
 INSERT INTO coin_history_cashout_summary(player_id,coins) VALUES(NEW.player_id,NEW.score)
 ON CONFLICT(player_id) DO UPDATE SET coins=excluded.coins WHERE excluded.coins>coins;
END;
CREATE TRIGGER IF NOT EXISTS coin_history_bonus_insert AFTER INSERT ON leaderboard_submissions
WHEN NEW.game_id IN ('coin-bonus:small-three','coin-bonus:small-four','coin-bonus:big-three','coin-bonus:big-four','coin-bonus:all-fruits','coin-bonus:all-bar','coin-bonus:five','coin-bonus:train','coin-bonus:all-stars')
BEGIN
 INSERT INTO coin_history_bonus_summary(game_id,player_id,hits,last_hit) VALUES(NEW.game_id,NEW.player_id,1,NEW.created_at)
 ON CONFLICT(game_id,player_id) DO UPDATE SET hits=hits+1,last_hit=MAX(last_hit,excluded.last_hit);
END;
INSERT INTO coin_history_cashout_summary(player_id,coins)
 SELECT player_id,MAX(score) FROM leaderboard_submissions WHERE game_id='coin-challenge' AND score>0 GROUP BY player_id
 ON CONFLICT(player_id) DO UPDATE SET coins=excluded.coins;
INSERT INTO coin_history_bonus_summary(game_id,player_id,hits,last_hit)
 SELECT game_id,player_id,COUNT(*),MAX(created_at) FROM leaderboard_submissions
 WHERE game_id IN ('coin-bonus:small-three','coin-bonus:small-four','coin-bonus:big-three','coin-bonus:big-four','coin-bonus:all-fruits','coin-bonus:all-bar','coin-bonus:five','coin-bonus:train','coin-bonus:all-stars')
 GROUP BY game_id,player_id
 ON CONFLICT(game_id,player_id) DO UPDATE SET hits=excluded.hits,last_hit=excluded.last_hit;
