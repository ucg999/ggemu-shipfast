import type { DatabaseLike } from './postgres-d1.server.ts'
import { mergePlayIntervals, validatePlayIntervals, type PlayInterval } from './member-level.ts'

export const MEMBER_PLAYTIME_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS member_vip_playtime_periods (
    member_id TEXT NOT NULL, start_ms BIGINT NOT NULL, end_ms BIGINT CHECK(end_ms >= start_ms),
    PRIMARY KEY(member_id,start_ms))`,
  `CREATE TABLE IF NOT EXISTS member_playtime_totals (member_id TEXT PRIMARY KEY, total_ms BIGINT NOT NULL DEFAULT 0, vip_bonus_ms BIGINT NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS member_playtime_intervals (member_id TEXT NOT NULL, start_ms BIGINT NOT NULL, end_ms BIGINT NOT NULL, PRIMARY KEY(member_id,start_ms))`,
  `CREATE INDEX IF NOT EXISTS idx_member_playtime_end ON member_playtime_intervals(member_id,end_ms)`,
]

export async function readMemberPlaytime(db: DatabaseLike, memberId: string) {
  const row = await db.prepare('SELECT total_ms + vip_bonus_ms AS total_ms FROM member_playtime_totals WHERE member_id = ?').bind(memberId).first<{ total_ms: number | string }>()
  return Math.max(0, Number(row?.total_ms) || 0)
}

export async function recordMemberPlaytime(db: DatabaseLike, memberId: string, input: unknown, now = Date.now()) {
  const intervals = validatePlayIntervals(input, now)
  if (!db.transaction) throw new Error('游戏时长需要事务数据库')
  return db.transaction(tx => mergeMemberPlaytime(tx, memberId, intervals))
}

// Both lists are sorted real-time ranges. Never extend coverage to represent VIP credit.
export function newCoverage(input: PlayInterval[], existing: PlayInterval[]) {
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

function vipBonus({ start, end }: PlayInterval, periods: PlayInterval[]) {
  let ms = 0
  for (const vip of periods) {
    if (vip.start >= end) break
    ms += Math.max(0, Math.min(end, vip.end) - Math.max(start, vip.start))
  }
  return ms
}

export async function mergeMemberPlaytime(tx: DatabaseLike, memberId: string, intervals: PlayInterval[]) {
  const overlapsInput = intervals.map(() => '(end_ms >= ? AND start_ms <= ?)').join(' OR ')
  const bounds = intervals.flatMap(interval => [interval.start, interval.end])
  // Lock or create the member summary before reading or changing coverage.
  const total = await tx.prepare(`INSERT INTO member_playtime_totals(member_id,total_ms) VALUES (?,0)
    ON CONFLICT(member_id) DO UPDATE SET total_ms=member_playtime_totals.total_ms
    RETURNING total_ms + vip_bonus_ms AS total_ms`).bind(memberId).first<{ total_ms: number | string }>()
  // One snapshot for real coverage and VIP periods, even for delayed/offline reports.
  const rows = await tx.prepare(`SELECT start_ms,end_ms,0 AS vip FROM member_playtime_intervals
    WHERE member_id=? AND (${overlapsInput})
    UNION ALL SELECT start_ms,end_ms,1 AS vip FROM member_vip_playtime_periods
    WHERE member_id=? AND start_ms < ? AND (end_ms IS NULL OR end_ms > ?)
    ORDER BY start_ms`).bind(memberId, ...bounds, memberId, intervals[intervals.length - 1].end, intervals[0].start)
    .all<{ start_ms: number | string; end_ms: number | string | null; vip: number }>()
  const previous: PlayInterval[] = [], vip: PlayInterval[] = []
  for (const row of rows.results) {
    const list = row.vip ? vip : previous
    list.push({ start: Number(row.start_ms), end: row.end_ms == null ? Infinity : Number(row.end_ms) })
  }
  const periods = mergePlayIntervals(vip)
  const fresh = newCoverage(intervals, previous)
  const added = fresh.reduce((sum, range) => sum + range.end - range.start, 0)
  const bonus = fresh.reduce((sum, range) => sum + vipBonus(range, periods), 0)
  const oldTotal = Number(total?.total_ms) || 0
  if (!added) return oldTotal
  const merged = mergePlayIntervals([...previous, ...intervals])

  if (previous.length) {
    await tx.prepare(`DELETE FROM member_playtime_intervals
      WHERE member_id=? AND (${overlapsInput})`).bind(memberId, ...bounds).run()
  }
  await tx.prepare(`INSERT INTO member_playtime_intervals(member_id,start_ms,end_ms)
    VALUES ${merged.map(() => '(?,?,?)').join(',')}`)
    .bind(...merged.flatMap(interval => [memberId, interval.start, interval.end])).run()
  await tx.prepare('UPDATE member_playtime_totals SET total_ms=total_ms+?, vip_bonus_ms=vip_bonus_ms+? WHERE member_id=?')
    .bind(added, bonus, memberId).run()
  return oldTotal + added + bonus
}
