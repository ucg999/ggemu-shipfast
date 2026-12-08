import type { DatabaseLike } from './postgres-d1.server.ts'
import { MAX_MEMBER_COIN_BALANCE } from './member-coin-limits.ts'
import { COIN_PLAYTIME_REWARD_START_DAY, coinPlaytimeDayKey } from './coin-playtime-rankings.ts'

export const COIN_PLAYTIME_REWARD_CRON = '30 21 * * *'
export const COIN_PLAYTIME_REWARD_COINS = 1000
const DAY_MS = 86_400_000
const MAX_SETTLEMENTS_PER_RUN = 31

export const COIN_PLAYTIME_REWARD_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS coin_game_playtime_settlements (
    day_key TEXT PRIMARY KEY,
    member_id TEXT,
    display_name TEXT,
    player_number BIGINT,
    total_ms BIGINT NOT NULL DEFAULT 0 CHECK(total_ms >= 0),
    coins INTEGER NOT NULL DEFAULT 0 CHECK(coins >= 0),
    settled_ms BIGINT NOT NULL,
    paid_ms BIGINT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coin_game_playtime_unpaid
    ON coin_game_playtime_settlements(paid_ms,day_key)`,
]

type Settlement = {
  day_key: string; member_id: string | null; display_name: string | null
  player_number: number | string | null; total_ms: number | string
  coins: number | string; settled_ms: number | string; paid_ms: number | string | null
}

export type CoinPlaytimeChampion = {
  dayKey: string; displayName: string; playerNumber: number
  playtimeMs: number; coins: number; paid: boolean
}

function previousDay(dayKey: string, days = 1) {
  return new Date(Date.parse(dayKey + 'T00:00:00Z') - days * DAY_MS).toISOString().slice(0, 10)
}

export function latestCoinSettlementDay(now = Date.now()) {
  // Daily client uploads start at Shanghai 05:00; settle at 05:30.
  return previousDay(coinPlaytimeDayKey(now - 5.5 * 3_600_000))
}

async function settleDay(db: DatabaseLike, dayKey: string, now: number) {
  if (dayKey < COIN_PLAYTIME_REWARD_START_DAY) return { settled: false, paid: false, pending: false }
  if (!db.transaction) throw new Error('Coin playtime rewards require transaction support')
  return db.transaction(async tx => {
    const inserted = await tx.prepare(`INSERT INTO coin_game_playtime_settlements(day_key,settled_ms)
      VALUES (?,?) ON CONFLICT(day_key) DO NOTHING RETURNING day_key`).bind(dayKey, now).first<{ day_key: string }>()
    if (inserted) {
      const winner = await tx.prepare(`SELECT p.member_id,m.display_name,m.player_number,p.total_ms
        FROM coin_game_playtime_daily p JOIN members m ON m.id=p.member_id
        WHERE p.day_key=? AND p.total_ms>0 AND m.player_number IS NOT NULL AND m.player_number>0
        ORDER BY p.total_ms DESC,m.player_number ASC,m.id ASC LIMIT 1`).bind(dayKey)
        .first<{ member_id: string; display_name: string; player_number: number | string; total_ms: number | string }>()
      if (winner) {
        await tx.prepare(`UPDATE coin_game_playtime_settlements
          SET member_id=?,display_name=?,player_number=?,total_ms=?,coins=? WHERE day_key=?`)
          .bind(winner.member_id, winner.display_name, winner.player_number, winner.total_ms, COIN_PLAYTIME_REWARD_COINS, dayKey).run()
      } else {
        // Empty days are frozen too; late reports cannot create a retroactive reward.
        await tx.prepare('UPDATE coin_game_playtime_settlements SET paid_ms=? WHERE day_key=?').bind(now, dayKey).run()
      }
    }
    // The unique day row serializes concurrent cron and request-driven settlements.
    const frozen = await tx.prepare(`UPDATE coin_game_playtime_settlements SET settled_ms=settled_ms
      WHERE day_key=? RETURNING day_key,member_id,display_name,player_number,total_ms,coins,settled_ms,paid_ms`).bind(dayKey).first<Settlement>()
    if (!frozen?.member_id || Number(frozen.coins) <= 0 || frozen.paid_ms !== null) return { settled: Boolean(inserted), paid: false, pending: false }
    const coins = Number(frozen.coins)
    const receipt = 'coin-game-playtime:daily:' + dayKey
    const prior = await tx.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?')
      .bind(frozen.member_id, receipt).first<{ amount: number | string }>()
    if (prior && Number(prior.amount) !== coins) throw new Error('Coin playtime reward receipt mismatch')
    if (!prior) {
      const member = await tx.prepare(`UPDATE members SET coin_balance=coin_balance+?
        WHERE id=? AND coin_balance<=? RETURNING coin_balance`).bind(coins, frozen.member_id, MAX_MEMBER_COIN_BALANCE - coins)
        .first<{ coin_balance: number | string }>()
      // Keep the frozen award intact when the member has insufficient balance space.
      if (!member) return { settled: Boolean(inserted), paid: false, pending: true }
      await tx.prepare(`INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key)
        VALUES (?,?,?,'coin_game_playtime_daily_reward',?)`).bind(frozen.member_id, coins, member.coin_balance, receipt).run()
    }
    await tx.prepare('UPDATE coin_game_playtime_settlements SET paid_ms=? WHERE day_key=?').bind(now, dayKey).run()
    return { settled: Boolean(inserted), paid: !prior, pending: false }
  })
}

export async function settleCoinPlaytimeDays(db: DatabaseLike, now = Date.now()) {
  const latestDay = latestCoinSettlementDay(now)
  // December 4 is the first eligible play day; its reward is due December 5 at 05:30.
  if (latestDay < COIN_PLAYTIME_REWARD_START_DAY) return { checkedDays: 0, settledDays: 0, paidDays: 0, pendingDays: 0 }
  const windowStart = previousDay(latestDay, MAX_SETTLEMENTS_PER_RUN - 1)
  const earliestDay = windowStart < COIN_PLAYTIME_REWARD_START_DAY ? COIN_PLAYTIME_REWARD_START_DAY : windowStart
  const known = await db.prepare(`SELECT day_key FROM coin_game_playtime_settlements
    WHERE day_key>=? AND day_key<=?`).bind(earliestDay, latestDay).all<{ day_key: string }>()
  const existing = new Set(known.results.map(row => row.day_key))
  const days: string[] = []
  for (let offset = MAX_SETTLEMENTS_PER_RUN - 1; offset >= 0; offset--) {
    const day = previousDay(latestDay, offset)
    if (day >= COIN_PLAYTIME_REWARD_START_DAY && !existing.has(day)) days.push(day)
  }
  // Freeze empty days together so a new, empty board does not open 31 transactions.
  const empty = days.length ? await db.prepare(`WITH candidates(day_key) AS (VALUES ${days.map(() => '(?)').join(',')})
    INSERT INTO coin_game_playtime_settlements(day_key,settled_ms,paid_ms)
    SELECT c.day_key,?,? FROM candidates c
    WHERE NOT EXISTS (
      SELECT 1 FROM coin_game_playtime_daily p JOIN members m ON m.id=p.member_id
      WHERE p.day_key=c.day_key AND p.total_ms>0 AND m.player_number IS NOT NULL AND m.player_number>0
    )
    ON CONFLICT(day_key) DO NOTHING RETURNING day_key`).bind(...days, now, now).all<{ day_key: string }>() : { results: [] }
  const frozenEmptyDays = new Set(empty.results.map(row => row.day_key))
  // Older frozen prizes are never discarded or starved by accounts that are still full.
  if (days.length < MAX_SETTLEMENTS_PER_RUN) {
    const pending = await db.prepare(`SELECT s.day_key FROM coin_game_playtime_settlements s
      JOIN members m ON m.id=s.member_id
      WHERE s.paid_ms IS NULL AND s.coins>0 AND s.day_key>=? AND s.day_key<=?
        AND m.coin_balance<=?
      ORDER BY s.day_key ASC LIMIT 31`).bind(COIN_PLAYTIME_REWARD_START_DAY, latestDay, MAX_MEMBER_COIN_BALANCE - COIN_PLAYTIME_REWARD_COINS).all<{ day_key: string }>()
    days.push(...pending.results.map(row => row.day_key).filter(day => !days.includes(day)).slice(0, MAX_SETTLEMENTS_PER_RUN - days.length))
  }
  const summary = { checkedDays: days.length, settledDays: frozenEmptyDays.size, paidDays: 0, pendingDays: 0 }
  for (const day of days.sort()) {
    if (frozenEmptyDays.has(day)) continue
    const result = await settleDay(db, day, now)
    summary.settledDays += Number(result.settled)
    summary.paidDays += Number(result.paid)
    summary.pendingDays += Number(result.pending)
  }
  return summary
}

export async function readPreviousCoinChampion(db: DatabaseLike, now = Date.now()): Promise<CoinPlaytimeChampion | null> {
  const dayKey = previousDay(coinPlaytimeDayKey(now))
  if (dayKey < COIN_PLAYTIME_REWARD_START_DAY || dayKey > latestCoinSettlementDay(now)) return null
  const row = await db.prepare(`SELECT day_key,display_name,player_number,total_ms,coins,paid_ms
    FROM coin_game_playtime_settlements WHERE day_key=? AND member_id IS NOT NULL AND coins>0`)
    .bind(dayKey).first<Settlement>()
  if (!row) return null
  return {
    dayKey: row.day_key, displayName: row.display_name?.trim() || `玩家${String(row.player_number).padStart(5, '0')}`,
    playerNumber: Number(row.player_number), playtimeMs: Number(row.total_ms), coins: Number(row.coins), paid: row.paid_ms !== null,
  }
}
