import { cachedPublicRanking } from './edge-ranking-cache.server.ts'
import { COIN_PLAYTIME_REFRESH_MS, coinPlaytimeDayKey, type CoinPlaytimeRankings } from './coin-playtime-rankings.ts'

export async function readCachedCoinPlaytimeRankings(request: Request, load: () => Promise<CoinPlaytimeRankings>, environment = 'production') {
  const url = new URL(request.url)
  const manual = request.headers.get('X-Data-Refresh') === '1' || url.searchParams.get('refresh') === '1'
  const key = `coin-game-playtime-v4:${environment}:${coinPlaytimeDayKey(Date.now())}:${Math.floor(Date.now() / COIN_PLAYTIME_REFRESH_MS)}`
  // Refresh after uploading must read new records. The shared manual cache still
  // coalesces repeated clicks for five seconds, without reusing the minute source.
  const current = await cachedPublicRanking(key, COIN_PLAYTIME_REFRESH_MS / 1000, manual ? load : () => cachedPublicRanking(`${key}:source`, 60, load), manual)
  // Only today's board follows the ten-minute refresh. The cumulative board keeps its own
  // daily snapshot, changing keys at Beijing 05:00 even after a manual refresh.
  const day = Math.floor((Date.now() + 3 * 3_600_000) / 86_400_000)
  const total = await cachedPublicRanking(`coin-game-total-daily-v1:${environment}:${day}`, 86400,
    async () => ({ entries: current.entries, updatedAt: current.updatedAt }))
  return { ...current, entries: total.entries, totalUpdatedAt: total.updatedAt }
}
