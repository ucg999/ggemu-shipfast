import type { DatabaseLike } from './postgres-d1.server'

// Include already-applied awards in the exclusion so claiming in two requests
// cannot bypass the one-prize-per-player rule for the same weekly period.
export const COIN_WEEKLY_REWARDS_SQL = `
  SELECT c.period_key, c.reward_coins, 'cashout' AS reward_type
  FROM coin_challenge_weekly_settlements c
  WHERE c.champion_player_id = ? AND c.reward_coins > 0 AND c.reward_applied = 0
    AND NOT EXISTS (
      SELECT 1 FROM coin_challenge_bomb_weekly_settlements b
      WHERE b.period_key = c.period_key AND b.champion_player_id = c.champion_player_id
        AND b.reward_applied = 1 AND b.reward_coins > 0
    )
  UNION ALL
  SELECT b.period_key, b.reward_coins, 'bomb' AS reward_type
  FROM coin_challenge_bomb_weekly_settlements b
  WHERE b.champion_player_id = ? AND b.reward_coins > 0 AND b.reward_applied = 0
    AND NOT EXISTS (
      SELECT 1 FROM coin_challenge_weekly_settlements c
      WHERE c.period_key = b.period_key AND c.champion_player_id = b.champion_player_id
        AND c.reward_coins > 0
    )
`

export async function settleBombWeeklyRewards(db: DatabaseLike, currentKey: string) {
  const periods = await db.prepare(`
    SELECT DISTINCT s.period_key
    FROM coin_challenge_weekly_special_hits s
    LEFT JOIN coin_challenge_bomb_weekly_settlements b ON b.period_key = s.period_key
    LEFT JOIN coin_challenge_weekly_settlements c ON c.period_key = s.period_key
    WHERE s.period_key < ? AND (
      b.period_key IS NULL OR
      (b.reward_applied = 0 AND b.champion_player_id = c.champion_player_id)
    )
    ORDER BY s.period_key ASC LIMIT 8
  `).bind(currentKey).all<{ period_key: string }>()

  for (const { period_key: periodKey } of periods.results) {
    const champion = await db.prepare(`
      SELECT s.player_id, (s.bomb_hits + s.ghost_hits) AS hit_count
      FROM coin_challenge_weekly_special_hits s
      WHERE s.period_key = ? AND (s.bomb_hits + s.ghost_hits) > 0
        AND s.player_id <> COALESCE(
          (SELECT champion_player_id FROM coin_challenge_weekly_settlements WHERE period_key = ?),
          (SELECT player_id FROM coin_challenge_weekly_cashouts
            WHERE period_key = ? AND cashout_coins > 0
            ORDER BY cashout_coins DESC, updated_at ASC, player_id ASC LIMIT 1),
          ''
        )
      ORDER BY hit_count DESC, s.updated_at ASC, s.player_id ASC LIMIT 1
    `).bind(periodKey, periodKey, periodKey).first<{ player_id: string; hit_count: number }>()
    await db.prepare(`
      INSERT INTO coin_challenge_bomb_weekly_settlements
        (period_key, champion_player_id, hit_count, reward_coins, reward_applied)
      VALUES (?, ?, ?, 1000, ?)
      ON CONFLICT(period_key) DO UPDATE SET
        champion_player_id = excluded.champion_player_id,
        hit_count = excluded.hit_count,
        reward_coins = excluded.reward_coins,
        reward_applied = excluded.reward_applied
      WHERE coin_challenge_bomb_weekly_settlements.reward_applied = 0
        AND EXISTS (
          SELECT 1 FROM coin_challenge_weekly_settlements c
          WHERE c.period_key = coin_challenge_bomb_weekly_settlements.period_key
            AND c.champion_player_id = coin_challenge_bomb_weekly_settlements.champion_player_id
        )
    `).bind(periodKey, champion?.player_id ?? null, Math.max(0, Number(champion?.hit_count) || 0), champion ? 0 : 1).run()
  }
}
