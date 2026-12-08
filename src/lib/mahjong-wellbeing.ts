// One browser ledger for the ordinary arcade-mahjong category, never coin games.
export const MAHJONG_WELLBEING_KEY = 'ucg999-mahjong-wellbeing-v1'
export const HOUR = 3_600_000
const DAY = 24 * HOUR
const OFFSET = 8 * HOUR
export type MahjongWellbeingRecord = {
  day: number; total: number; continuous: number; lastPlayed: number;
  restUntil: number; accountedUntil: number; clock: number
}
export type MahjongWellbeingStatus = { reason: 'rest' | 'daily' | null; until: number; total: number; continuous: number }
export const mahjongDay = (now: number) => Math.floor((now + OFFSET) / DAY)
export const mahjongNextDay = (now: number) => (mahjongDay(now) + 1) * DAY - OFFSET
export function readMahjongWellbeing(raw: string | null, now: number): MahjongWellbeingRecord {
  let value: Partial<MahjongWellbeingRecord> = {}
  try { value = JSON.parse(raw || '{}') || {} } catch { /* Empty initial ledger. */ }
  const nonnegative = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0 ? Number(n) : 0
  return {
    day: Number.isSafeInteger(value.day) ? value.day! : mahjongDay(now),
    total: nonnegative(value.total), continuous: nonnegative(value.continuous),
    lastPlayed: nonnegative(value.lastPlayed), restUntil: nonnegative(value.restUntil),
    accountedUntil: nonnegative(value.accountedUntil), clock: nonnegative(value.clock),
  }
}
export function mahjongWellbeingStatus(row: MahjongWellbeingRecord, now: number, member: boolean): MahjongWellbeingStatus {
  const time = Math.max(now, row.clock), daily = member ? 4 * HOUR : 2 * HOUR
  const total = row.day === mahjongDay(time) ? row.total : 0
  // A midnight rollover never shortens an already required one-hour rest.
  const dailyUntil = total >= daily ? mahjongNextDay(time) : 0
  const restUntil = row.restUntil > time ? row.restUntil : 0
  const reason = dailyUntil >= restUntil && dailyUntil ? 'daily' : restUntil ? 'rest' : null
  return { reason, until: Math.max(dailyUntil, restUntil), total, continuous: row.continuous }
}
export function advanceMahjongWellbeing(row: MahjongWellbeingRecord, start: number, end: number, active: boolean, member: boolean) {
  const next = { ...row }, now = Math.max(end, row.clock)
  const continuousLimit = HOUR, dailyLimit = member ? 4 * HOUR : 2 * HOUR
  // Tick intervals are small. Union them against the shared ledger to avoid double counting tabs.
  let cursor = Math.max(start, end - 10_000, next.accountedUntil)
  if (next.restUntil && cursor >= next.restUntil || next.lastPlayed && cursor - next.lastPlayed >= HOUR) {
    next.continuous = 0; next.restUntil = 0
  }
  while (active && cursor < end) {
    if (cursor < next.restUntil) break
    if (next.day !== mahjongDay(cursor)) { next.day = mahjongDay(cursor); next.total = 0 }
    if (next.continuous >= continuousLimit) { next.restUntil = Math.max(cursor, next.lastPlayed) + HOUR; break }
    if (next.total >= dailyLimit) break
    const delta = Math.min(end - cursor, mahjongNextDay(cursor) - cursor, continuousLimit - next.continuous, dailyLimit - next.total)
    next.total += delta; next.continuous += delta; cursor += delta; next.lastPlayed = cursor
    if (next.continuous >= continuousLimit) next.restUntil = cursor + HOUR
  }
  if (next.day !== mahjongDay(now)) { next.day = mahjongDay(now); next.total = 0 }
  if (next.restUntil && now >= next.restUntil || next.lastPlayed && now - next.lastPlayed >= HOUR) {
    next.continuous = 0; next.restUntil = 0
  }
  // Login changes do not bypass the shared continuous limit.
  if (active && next.continuous >= continuousLimit && !next.restUntil) next.restUntil = now + HOUR
  next.clock = now
  if (active) next.accountedUntil = Math.max(next.accountedUntil, end)
  return next
}
