import { MAX_MEMBER_COIN_BALANCE } from './member-coin-limits.ts'
import { COIN_WEEKLY_REWARDS_SQL } from './coin-weekly-rewards.server.ts'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server'

type Channel = 'coin-challenge' | 'red-blue-arena' | 'ghost-hunter'
type Award = { period_key: string; reward_coins: number; reward_type: string }

export async function claimOriginalGameRewards(db: DatabaseLike, memberId: string, channel: Channel) {
  const pending = channel === 'coin-challenge' ? COIN_WEEKLY_REWARDS_SQL
    : channel === 'ghost-hunter'
      ? `SELECT period_key, reward_coins, 'ghost' AS reward_type FROM ghost_hunter_weekly_settlements WHERE champion_player_id = ? AND reward_coins > 0 AND reward_applied = 0`
      : `SELECT period_key, reward_coins, 'arena' AS reward_type FROM arena_weekly_settlements WHERE arrest_player_id = ? AND reward_coins > 0 AND reward_applied = 0`
  const bindings = channel === 'coin-challenge' ? [memberId, memberId] : [memberId]
  const eligible = `SELECT period_key, reward_coins, reward_type FROM (${pending}) AS pending WHERE datetime('now') < datetime(period_key, '+7 days', '+19 hours')`
  const awards = await db.prepare(eligible + ' ORDER BY period_key, reward_type').bind(...bindings).all<Award>()
  if (!awards.results.length) return 0

  // All balances, receipts and settlement flags commit in one Postgres transaction.
  // The member row serializes concurrent claims, and every eligibility check is
  // repeated after that lock instead of trusting the earlier display snapshot.
  const statements: DatabaseStatement[] = [db.prepare('UPDATE members SET coin_balance = coin_balance WHERE id = ?').bind(memberId)]
  for (const award of awards.results) {
    const key = `original-game:v1:${channel}:${award.reward_type}:${award.period_key}:${memberId}`
    const table = channel === 'coin-challenge'
      ? award.reward_type === 'bomb' ? 'coin_challenge_bomb_weekly_settlements' : 'coin_challenge_weekly_settlements'
      : channel === 'ghost-hunter' ? 'ghost_hunter_weekly_settlements' : 'arena_weekly_settlements'
    const playerColumn = channel === 'red-blue-arena' ? 'arrest_player_id' : 'champion_player_id'
    statements.push(
      db.prepare(`INSERT INTO original_game_reward_receipts (reward_key, member_id, coins)
        SELECT ?, m.id, LEAST(p.reward_coins, GREATEST(0, ${MAX_MEMBER_COIN_BALANCE} - m.coin_balance))
        FROM members m JOIN (${eligible}) AS p ON p.period_key = ? AND p.reward_type = ?
        WHERE m.id = ? ON CONFLICT(reward_key) DO NOTHING`)
        .bind(key, ...bindings, award.period_key, award.reward_type, memberId),
      db.prepare(`UPDATE members SET coin_balance = coin_balance + (SELECT coins FROM original_game_reward_receipts WHERE reward_key = ?), updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND EXISTS (SELECT 1 FROM original_game_reward_receipts WHERE reward_key = ? AND applied = 0)`)
        .bind(key, memberId, key),
      db.prepare(`INSERT OR IGNORE INTO member_coin_transactions (member_id, amount, balance_after, reason, idempotency_key)
        SELECT m.id, r.coins, m.coin_balance, 'original_game_weekly_reward', r.reward_key
        FROM members m JOIN original_game_reward_receipts r ON r.member_id = m.id
        WHERE r.reward_key = ? AND r.applied = 0 AND r.coins > 0`).bind(key),
      db.prepare(`UPDATE ${table} SET reward_applied = 1, settled_at = CURRENT_TIMESTAMP
        WHERE period_key = ? AND ${playerColumn} = ? AND EXISTS
        (SELECT 1 FROM original_game_reward_receipts WHERE reward_key = ? AND applied = 0)`)
        .bind(award.period_key, memberId, key),
      db.prepare(`UPDATE original_game_reward_receipts SET applied = 1 WHERE reward_key = ? AND applied = 0 RETURNING coins`).bind(key),
    )
  }
  const results = await db.batch(statements)
  return results.reduce((sum, result, index) => index > 0 && index % 5 === 0 ? sum + Number(result.results?.[0]?.coins ?? 0) : sum, 0)
}
