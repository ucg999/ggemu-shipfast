import type { DatabaseLike } from './postgres-d1.server.ts'
import { mergePlayIntervals, validatePlayIntervals, type PlayInterval } from './member-level.ts'

export const MEMBER_PLAYTIME_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS member_playtime_totals (member_id TEXT PRIMARY KEY, total_ms BIGINT NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS member_playtime_intervals (member_id TEXT NOT NULL, start_ms BIGINT NOT NULL, end_ms BIGINT NOT NULL, PRIMARY KEY(member_id,start_ms))`,
  `CREATE INDEX IF NOT EXISTS idx_member_playtime_end ON member_playtime_intervals(member_id,end_ms)`,
]

export async function readMemberPlaytime(db: DatabaseLike, memberId: string) {
  const row = await db.prepare('SELECT total_ms FROM member_playtime_totals WHERE member_id = ?').bind(memberId).first<{ total_ms: number | string }>()
  return Math.max(0, Number(row?.total_ms) || 0)
}

export async function recordMemberPlaytime(db: DatabaseLike, memberId: string, input: unknown, now = Date.now()) {
  const intervals = validatePlayIntervals(input, now)
  if (!db.transaction) throw new Error('游戏时长需要事务数据库')
  return db.transaction(tx => mergeMemberPlaytime(tx, memberId, intervals))
}

export async function mergeMemberPlaytime(tx: DatabaseLike, memberId: string, intervals: PlayInterval[]) {
  const overlapsInput = intervals.map(() => '(end_ms >= ? AND start_ms <= ?)').join(' OR ')
  const bounds = intervals.flatMap(interval => [interval.start, interval.end])
  // Lock or create the member summary before reading or changing coverage.
  const total = await tx.prepare(`INSERT INTO member_playtime_totals(member_id,total_ms) VALUES (?,0)
    ON CONFLICT(member_id) DO UPDATE SET total_ms=member_playtime_totals.total_ms
    RETURNING total_ms`).bind(memberId).first<{ total_ms: number | string }>()
  const existing = await tx.prepare(`SELECT start_ms,end_ms FROM member_playtime_intervals
    WHERE member_id=? AND (${overlapsInput})`).bind(memberId, ...bounds).all<{ start_ms: number | string; end_ms: number | string }>()
  const previous = existing.results.map(row => ({ start: Number(row.start_ms), end: Number(row.end_ms) }))
  const merged = mergePlayIntervals([...previous, ...intervals])
  const duration = (ranges: typeof merged) => ranges.reduce((sum, range) => sum + range.end - range.start, 0)
  const added = duration(merged) - duration(mergePlayIntervals(previous))
  const oldTotal = Number(total?.total_ms) || 0
  if (!added) return oldTotal

  if (previous.length) {
    await tx.prepare(`DELETE FROM member_playtime_intervals
      WHERE member_id=? AND (${overlapsInput})`).bind(memberId, ...bounds).run()
  }
  await tx.prepare(`INSERT INTO member_playtime_intervals(member_id,start_ms,end_ms)
    VALUES ${merged.map(() => '(?,?,?)').join(',')}`)
    .bind(...merged.flatMap(interval => [memberId, interval.start, interval.end])).run()
  await tx.prepare('UPDATE member_playtime_totals SET total_ms=total_ms+? WHERE member_id=?').bind(added, memberId).run()
  return oldTotal + added
}
