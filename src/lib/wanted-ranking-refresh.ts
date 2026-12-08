// Public ranking snapshots rotate at Beijing 05:00; weekly awards keep their schedule.
export function wantedRankingDay(now = Date.now()) {
  return Math.floor((now + 3 * 3_600_000) / 86_400_000)
}

export function wantedRankingCacheKey(periodKey: string, now = Date.now()) {
  return `wanted-public-game-only-daily-v1-${periodKey}-${wantedRankingDay(now)}`
}
