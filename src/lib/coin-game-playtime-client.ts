import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games'
import type { PlayInterval } from './member-level'

export function getCoinRouteGameId(path: string) {
  const route = /^\/(?:zh-CN|zh-TW|en|ja)\/([^/]+)\/?$/.exec(path)?.[1]
  return COIN_ENTERTAINMENT_GAMES.find(game => 'route' in game && game.route === route)?.id ?? null
}

export type CoinPlaytimeCollector = {
  record(interval: PlayInterval): void
  flush(manual?: boolean): Promise<void>
  stop(): void
  activity: { input(event: Event): boolean; sample(pads: (Gamepad | null)[]): boolean; reset(): void }
}

export async function loadCoinPlaytimeCollector(gameId: string | null, getMemberId: () => string | null) {
  const module = await import('../../public/shared/coin-game-playtime.js')
  return module.createCoinGamePlaytime(gameId, getMemberId) as CoinPlaytimeCollector
}
