import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games.ts'

export function isCoinGameplayRoute(path: string) {
  const route = /^\/[^/]+\/([^/]+)\/?$/.exec(path)?.[1]
  return Boolean(route && (['lucky-grand-slam', 'poke-trainers'].includes(route) || COIN_ENTERTAINMENT_GAMES.some(game => 'route' in game && game.route === route)))
}

export const MEMBER_LEVELS = [
  { id: 'newbie', name: '新手', hours: 0, multiplier: 1 },
  { id: 'bronze', name: '青铜', hours: 1, multiplier: 1 },
  { id: 'silver', name: '白银', hours: 5, multiplier: 2 },
  { id: 'gold', name: '黄金', hours: 20, multiplier: 3 },
  { id: 'platinum', name: '铂金', hours: 50, multiplier: 4 },
  { id: 'diamond', name: '钻石', hours: 100, multiplier: 5 },
  { id: 'master', name: '大师', hours: 300, multiplier: 6 },
  { id: 'king', name: '王者', hours: 600, multiplier: 8 },
  { id: 'legend', name: '传奇', hours: 1000, multiplier: 10 },
] as const

export function getMemberLevel(playtimeMs = 0) {
  const value = Number.isFinite(playtimeMs) ? Math.max(0, playtimeMs) : 0
  return [...MEMBER_LEVELS].reverse().find(level => value >= level.hours * 3_600_000) ?? MEMBER_LEVELS[0]
}

export function getNextMemberLevel(playtimeMs = 0) {
  return MEMBER_LEVELS.find(level => level.hours * 3_600_000 > playtimeMs) ?? null
}

export function formatPlaytime(ms: number, english = false) {
  const minutes = Math.floor(Math.max(0, Number(ms) || 0) / 60_000)
  return english ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${Math.floor(minutes / 60)}小时${minutes % 60}分钟`
}

export type PlayInterval = { start: number; end: number }

export function mergePlayIntervals(intervals: PlayInterval[]) {
  const merged: PlayInterval[] = []
  for (const item of [...intervals].sort((a, b) => a.start - b.start)) {
    const previous = merged[merged.length - 1]
    if (previous && item.start <= previous.end) previous.end = Math.max(previous.end, item.end)
    else merged.push({ ...item })
  }
  return merged
}

export function validatePlayIntervals(value: unknown, now = Date.now()): PlayInterval[] {
  if (!Array.isArray(value) || !value.length || value.length > 60) throw new Error('游戏时长提交无效')
  const ranges = value as PlayInterval[]
  if (ranges.some(r => !r || !Number.isSafeInteger(r.start) || !Number.isSafeInteger(r.end)
    || r.start < now - 7 * 86_400_000 || r.end > now + 2000 || r.end <= r.start || r.end - r.start > 300_000)) throw new Error('游戏时长范围无效')
  const merged = mergePlayIntervals(ranges)
  if (merged.reduce((sum, r) => sum + r.end - r.start, 0) > 300_000) throw new Error('游戏时长提交过长')
  return merged
}

export function isMemberGameRoute(path: string) {
  return /^\/(fc|gb|gba)\/?$/.test(path)
    || /\/games\/[^/]+\/play\/?$/.test(path)
    || isCoinGameplayRoute(path)
    || /^\/[^/]+\/play-my-rom\/?$/.test(path)
}
