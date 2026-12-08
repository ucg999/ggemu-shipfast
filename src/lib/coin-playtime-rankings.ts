export type CoinPlaytimeEntry = {
  rank: number
  displayName: string
  playerNumber: number
  playtimeMs: number
}

export type CoinPlaytimeChampion = {
  dayKey: string
  displayName: string
  playerNumber: number
  playtimeMs: number
  coins: number
  paid: boolean
}

export type CoinPlaytimeRankings = {
  entries: CoinPlaytimeEntry[]
  todayEntries: CoinPlaytimeEntry[]
  dayKey: string
  todayDate: string
  updatedAt: number
  totalUpdatedAt?: number
  refreshAfterMs: number
  scope: 'coin-games'
  previousChampion: CoinPlaytimeChampion | null
}

export const COIN_PLAYTIME_REFRESH_MS = 3_600_000
export const COIN_PLAYTIME_REWARD_START_DAY = '2026-12-04'

export function coinPlaytimeDayKey(now: number) {
  return new Date(now + 8 * 3_600_000).toISOString().slice(0, 10)
}
