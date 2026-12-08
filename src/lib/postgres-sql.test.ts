import { test } from 'node:test'
import assert from 'node:assert/strict'
import { translatePostgresSql } from './postgres-sql.ts'
import { ORIGINAL_GAME_SCHEMA, qualifyOriginalGameSql } from './original-game-schema.ts'

test('weekly expiry, maxima and batch idempotency use PostgreSQL-compatible syntax', () => {
  const sql = translatePostgresSql(`INSERT INTO coin_challenge_weekly_cashouts(player_id,period_key,cashout_coins)
    SELECT ?, ?, ? WHERE changes() > 0 ON CONFLICT(player_id,period_key)
    DO UPDATE SET cashout_coins = MAX(cashout_coins, excluded.cashout_coins)`, 0)
  assert.ok(sql.includes('WHERE 0 > 0'))
  assert.ok(sql.includes('GREATEST(coin_challenge_weekly_cashouts.cashout_coins, excluded.cashout_coins)'))
  assert.ok(sql.includes('$1, $2, $3'))
  assert.equal(translatePostgresSql("SELECT '?' AS literal, ? AS input"), "SELECT '?' AS literal, $1 AS input")
  assert.ok(translatePostgresSql("SELECT datetime('now') < datetime(period_key, '+7 days', '+19 hours')").includes("CAST(period_key AS TIMESTAMP) + INTERVAL '7 days 19 hours'"))
})

test('forward storage qualifies only original-game tables and leaves account ledger in public', () => {
  const sql = qualifyOriginalGameSql("SELECT 'leaderboard_players' AS label FROM leaderboard_players JOIN members ON members.id = leaderboard_players.player_id")
  assert.ok(sql.includes("'leaderboard_players' AS label"))
  assert.ok(sql.includes('FROM original_game.leaderboard_players JOIN members'))
  assert.equal(qualifyOriginalGameSql('SELECT * FROM original_game.leaderboard_players'), 'SELECT * FROM original_game.leaderboard_players')
  assert.ok(ORIGINAL_GAME_SCHEMA.some(sql => sql.includes('original_game_reward_receipts')))
  assert.ok(!ORIGINAL_GAME_SCHEMA.some(sql => /(?:FROM|JOIN)\s+(?:public\.)?(?:leaderboard_submissions|members)\b/i.test(sql)))
})
