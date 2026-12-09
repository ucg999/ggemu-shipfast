import { COIN_PLAYTIME_REFRESH_MS, coinPlaytimeDayKey, type CoinPlaytimeRankings } from './coin-playtime-rankings'

const KEY = 'ucg999-coin-playtime-rankings-v2'
let memory: CoinPlaytimeRankings | null = null
let pending: Promise<CoinPlaytimeRankings> | null = null

export function readCoinTimeCache() {
  try { memory ??= JSON.parse(sessionStorage.getItem(KEY) || 'null') } catch { /* Storage is optional. */ }
  return memory && Math.floor(memory.updatedAt / COIN_PLAYTIME_REFRESH_MS) === Math.floor(Date.now() / COIN_PLAYTIME_REFRESH_MS) && memory.todayDate === coinPlaytimeDayKey(Date.now()) ? memory : null
}

export async function fetchCoinTimeRankings(manual = false) {
  const cached = readCoinTimeCache()
  if (!manual && cached) return cached
  if (pending) return pending
  pending = (async () => {
    const response = await fetch('/api/coin-playtime-rankings', {
      cache: 'no-store', signal: AbortSignal.timeout(15_000),
      headers: manual ? { 'X-Data-Refresh': '1' } : {},
    })
    const result = await response.json()
    if (!response.ok || !Array.isArray(result.entries) || !Array.isArray(result.todayEntries) || !Number.isFinite(result.updatedAt)) throw new Error('排行读取失败')
    memory = result as CoinPlaytimeRankings
    try { sessionStorage.setItem(KEY, JSON.stringify(memory)) } catch { /* Keep the in-memory cache. */ }
    return memory
  })().finally(() => { pending = null })
  return pending
}
