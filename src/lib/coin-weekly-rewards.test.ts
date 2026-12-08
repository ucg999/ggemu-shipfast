import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { SQLInputValue } from 'node:sqlite'
import { test } from 'node:test'
import { COIN_WEEKLY_REWARDS_SQL, settleBombWeeklyRewards } from './coin-weekly-rewards.server.ts'
import type { DatabaseStatement } from './postgres-d1.server.ts'

const week = '2026-10-19'
const nextWeek = '2026-10-26'

function fixture() {
  const sqlite = new DatabaseSync(':memory:')
  for (const file of ['0001_create_leaderboards.sql', '0026_coin_challenge_weekly_cashouts.sql', '0030_coin_challenge_bomb_weekly.sql']) {
    sqlite.exec(readFileSync(new URL(`../../migrations/${file}`, import.meta.url), 'utf8'))
  }
  for (const id of ['a', 'b', 'c']) sqlite.prepare('INSERT INTO leaderboard_players(player_id, nickname) VALUES (?, ?)').run(id, id)
  sqlite.prepare('INSERT INTO coin_challenge_weekly_cashouts(player_id, period_key, cashout_coins) VALUES (?, ?, ?)').run('a', week, 999)
  sqlite.prepare('INSERT INTO coin_challenge_weekly_settlements(period_key, champion_player_id, cashout_coins, reward_coins) VALUES (?, ?, ?, ?)').run(week, 'a', 999, 2000)
  function statement(sql: string, values: SQLInputValue[] = []): DatabaseStatement {
    return {
      bind: (...args) => statement(sql, args as SQLInputValue[]),
      async first<T>() { return (sqlite.prepare(sql).get(...values) as T | undefined) ?? null },
      async all<T>() { return { results: sqlite.prepare(sql).all(...values) as T[] } },
      async run() { return { success: true, meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } } },
    }
  }
  const db = { prepare: statement, async batch() { throw new Error('Unexpected batch') } }
  const hits = (id: string, count: number) => sqlite.prepare('INSERT INTO coin_challenge_weekly_special_hits(player_id, period_key, bomb_hits) VALUES (?, ?, ?)').run(id, week, count)
  const pending = (id: string) => sqlite.prepare(COIN_WEEKLY_REWARDS_SQL).all(id, id)
  return { sqlite, db, hits, pending }
}

test('cashout champion keeps the cashout prize and the bomb prize passes to the next player', async () => {
  const f = fixture()
  try {
    f.hits('a', 100); f.hits('b', 50); f.hits('c', 20)
    await settleBombWeeklyRewards(f.db, nextWeek)
    assert.equal(f.sqlite.prepare('SELECT champion_player_id FROM coin_challenge_bomb_weekly_settlements').get()?.champion_player_id, 'b')
    assert.deepEqual(f.pending('a').map(row => row.reward_type), ['cashout'])
    assert.deepEqual(f.pending('b').map(row => row.reward_type), ['bomb'])
    await settleBombWeeklyRewards(f.db, nextWeek)
    assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM coin_challenge_bomb_weekly_settlements').get()?.n, 1)
  } finally { f.sqlite.close() }
})

test('an overlapping unclaimed legacy bomb award is reassigned without touching a paid award', async () => {
  const f = fixture()
  try {
    f.hits('a', 100); f.hits('b', 50)
    f.sqlite.prepare('INSERT INTO coin_challenge_bomb_weekly_settlements(period_key, champion_player_id, hit_count) VALUES (?, ?, ?)').run(week, 'a', 100)
    assert.equal(f.pending('a').length, 1)
    await settleBombWeeklyRewards(f.db, nextWeek)
    assert.equal(f.sqlite.prepare('SELECT champion_player_id FROM coin_challenge_bomb_weekly_settlements').get()?.champion_player_id, 'b')
    f.sqlite.prepare('UPDATE coin_challenge_bomb_weekly_settlements SET champion_player_id = ?, reward_applied = 1').run('a')
    await settleBombWeeklyRewards(f.db, nextWeek)
    assert.equal(f.sqlite.prepare('SELECT champion_player_id FROM coin_challenge_bomb_weekly_settlements').get()?.champion_player_id, 'a')
    assert.equal(f.pending('a').length, 0)
  } finally { f.sqlite.close() }
})

test('no bomb prize is issued when the only ranked player is the cashout champion', async () => {
  const f = fixture()
  try {
    f.hits('a', 100)
    await settleBombWeeklyRewards(f.db, nextWeek)
    const result = f.sqlite.prepare('SELECT champion_player_id, reward_applied FROM coin_challenge_bomb_weekly_settlements').get()
    assert.equal(result?.champion_player_id, null)
    assert.equal(result?.reward_applied, 1)
    assert.equal(f.pending('a').length, 1)
  } finally { f.sqlite.close() }
})

test('prizes in different weeks remain independent', () => {
  const f = fixture()
  try {
    f.sqlite.prepare('INSERT INTO coin_challenge_bomb_weekly_settlements(period_key, champion_player_id, hit_count) VALUES (?, ?, ?)').run('2026-10-12', 'a', 80)
    assert.equal(f.pending('a').length, 2)
  } finally { f.sqlite.close() }
})
