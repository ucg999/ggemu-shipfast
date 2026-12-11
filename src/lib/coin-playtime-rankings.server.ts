import { mergeMemberPlaytime } from './member-playtime.server.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'
import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games.ts'
import { mergePlayIntervals, validatePlayIntervals, type PlayInterval } from './member-level.ts'
import { COIN_PLAYTIME_REFRESH_MS, coinPlaytimeDayKey, type CoinPlaytimeRankings } from './coin-playtime-rankings.ts'
import { COIN_PLAYTIME_REWARD_SCHEMA, readPreviousCoinChampion } from './coin-playtime-rewards.server.ts'

export const COIN_PLAYTIME_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS coin_game_playtime_totals (
    member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    total_ms BIGINT NOT NULL DEFAULT 0 CHECK(total_ms >= 0))`,
  `CREATE TABLE IF NOT EXISTS coin_game_playtime_intervals (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    start_ms BIGINT NOT NULL, end_ms BIGINT NOT NULL CHECK(end_ms > start_ms),
    PRIMARY KEY(member_id,start_ms))`,
  `CREATE TABLE IF NOT EXISTS coin_game_playtime_daily (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    day_key TEXT NOT NULL, total_ms BIGINT NOT NULL DEFAULT 0 CHECK(total_ms >= 0),
    PRIMARY KEY(member_id,day_key))`,
  `CREATE INDEX IF NOT EXISTS idx_coin_game_playtime_end ON coin_game_playtime_intervals(member_id,end_ms)`,
  `CREATE INDEX IF NOT EXISTS idx_coin_game_playtime_total ON coin_game_playtime_totals(total_ms DESC,member_id)`,
  `CREATE INDEX IF NOT EXISTS idx_coin_game_playtime_daily ON coin_game_playtime_daily(day_key,total_ms DESC,member_id)`,
  ...COIN_PLAYTIME_REWARD_SCHEMA,
]

const eligibleGames = new Set<string>(COIN_ENTERTAINMENT_GAMES.map(game => game.id))
type Submission = { memberId?: unknown; gameId?: unknown; batchId?: unknown; intervals?: unknown }
export class CoinPlaytimeError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

function newCoverage(input: PlayInterval[], existing: PlayInterval[]) {
  const result: PlayInterval[] = []
  for (const interval of input) {
    let cursor = interval.start
    for (const covered of existing) {
      if (covered.end <= cursor) continue
      if (covered.start >= interval.end) break
      if (covered.start > cursor) result.push({ start: cursor, end: covered.start })
      cursor = Math.max(cursor, covered.end)
      if (cursor >= interval.end) break
    }
    if (cursor < interval.end) result.push({ start: cursor, end: interval.end })
  }
  return result
}

function dailyDurations(intervals: PlayInterval[]) {
  const days = new Map<string, number>()
  for (const interval of intervals) {
    let start = interval.start
    while (start < interval.end) {
      const nextMidnight = (Math.floor((start + 8 * 3_600_000) / 86_400_000) + 1) * 86_400_000 - 8 * 3_600_000
      const end = Math.min(interval.end, nextMidnight)
      const day = coinPlaytimeDayKey(start)
      days.set(day, (days.get(day) ?? 0) + end - start)
      start = end
    }
  }
  return days
}

export async function recordCoinGamePlaytime(db: DatabaseLike, memberId: string, submission: Submission, now = Date.now()) {
  if (submission.memberId !== memberId) throw new CoinPlaytimeError('账号已切换，请重新登录', 409)
  if (typeof submission.gameId !== 'string' || !eligibleGames.has(submission.gameId)) throw new CoinPlaytimeError('游戏不在赚游戏币目录中', 400)
  if (typeof submission.batchId !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(submission.batchId)) throw new CoinPlaytimeError('游戏时长批次无效', 400)
  let intervals: PlayInterval[]
  try { intervals = validatePlayIntervals(submission.intervals, now) }
  catch { throw new CoinPlaytimeError('游戏时长范围无效', 400) }
  if (!db.transaction) throw new Error('Coin playtime requires transaction support')
  const overlap = intervals.map(() => '(end_ms >= ? AND start_ms <= ?)').join(' OR ')
  const bounds = intervals.flatMap(interval => [interval.start, interval.end])
  return db.transaction(async tx => {
    await mergeMemberPlaytime(tx, memberId, intervals)
    // The summary row serializes concurrent submissions across games and devices.
    const total = await tx.prepare(`INSERT INTO coin_game_playtime_totals(member_id,total_ms) VALUES (?,0)
      ON CONFLICT(member_id) DO UPDATE SET total_ms=coin_game_playtime_totals.total_ms
      RETURNING total_ms`).bind(memberId).first<{ total_ms: number | string }>()
    const rows = await tx.prepare(`SELECT start_ms,end_ms FROM coin_game_playtime_intervals
      WHERE member_id=? AND (${overlap}) ORDER BY start_ms`).bind(memberId, ...bounds).all<{ start_ms: number | string; end_ms: number | string }>()
    const previous = rows.results.map(row => ({ start: Number(row.start_ms), end: Number(row.end_ms) }))
    const addedIntervals = newCoverage(intervals, previous)
    const addedMs = addedIntervals.reduce((sum, interval) => sum + interval.end - interval.start, 0)
    const totalMs = Number(total?.total_ms) || 0
    if (!addedMs) return { totalMs, addedMs: 0 }
    if (previous.length) await tx.prepare(`DELETE FROM coin_game_playtime_intervals WHERE member_id=? AND (${overlap})`).bind(memberId, ...bounds).run()
    const merged = mergePlayIntervals([...previous, ...intervals])
    await tx.prepare(`INSERT INTO coin_game_playtime_intervals(member_id,start_ms,end_ms)
      VALUES ${merged.map(() => '(?,?,?)').join(',')}`).bind(...merged.flatMap(interval => [memberId, interval.start, interval.end])).run()
    await tx.prepare('UPDATE coin_game_playtime_totals SET total_ms=total_ms+? WHERE member_id=?').bind(addedMs, memberId).run()
    for (const [day, duration] of dailyDurations(addedIntervals)) {
      await tx.prepare(`INSERT INTO coin_game_playtime_daily(member_id,day_key,total_ms) VALUES (?,?,?)
        ON CONFLICT(member_id,day_key) DO UPDATE SET total_ms=coin_game_playtime_daily.total_ms+excluded.total_ms`).bind(memberId, day, duration).run()
    }
    return { totalMs: totalMs + addedMs, addedMs }
  })
}

export async function readCoinPlaytimeRankings(db: DatabaseLike, now = Date.now()): Promise<CoinPlaytimeRankings> {
  const dayKey = coinPlaytimeDayKey(now)
  // One bounded query returns both public boards without reading account balances.
  const { results } = await db.prepare(`WITH total_leaders AS (
    SELECT 'total' AS board,m.display_name,m.player_number,p.total_ms
    FROM coin_game_playtime_totals p JOIN members m ON m.id=p.member_id
    WHERE p.total_ms>0 AND m.player_number IS NOT NULL AND m.player_number>0
    ORDER BY p.total_ms DESC,m.player_number ASC,m.id ASC LIMIT 100
  ), today_leaders AS (
    SELECT 'today' AS board,m.display_name,m.player_number,p.total_ms
    FROM coin_game_playtime_daily p JOIN members m ON m.id=p.member_id
    WHERE p.day_key=? AND p.total_ms>0 AND m.player_number IS NOT NULL AND m.player_number>0
    ORDER BY p.total_ms DESC,m.player_number ASC,m.id ASC LIMIT 10
  ) SELECT * FROM total_leaders UNION ALL SELECT * FROM today_leaders
    ORDER BY board,total_ms DESC,player_number ASC`).bind(dayKey).all<{ board: string; display_name: string; player_number: number | string; total_ms: number | string }>()
  const entries = (board: string) => results.filter(row => row.board === board).map((row, index) => ({
    rank: index + 1, displayName: row.display_name?.trim() || `玩家${String(row.player_number).padStart(5, '0')}`,
    playerNumber: Number(row.player_number), playtimeMs: Number(row.total_ms),
  }))
  const previousChampion = await readPreviousCoinChampion(db, now)
  return { entries: entries('total'), todayEntries: entries('today'), dayKey, todayDate: dayKey, updatedAt: now, refreshAfterMs: COIN_PLAYTIME_REFRESH_MS, scope: 'coin-games', previousChampion }
}
