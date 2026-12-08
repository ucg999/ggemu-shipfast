import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games.ts'

export function isWantedPlayableRoute(pathname: string) {
  return /\/games\/[^/]+\/play(?:\/|$)/.test(pathname) || /^\/(?:fc|gb)\/?$/.test(pathname) || /^\/[^/]+\/play-my-rom\/?$/.test(pathname)
}

export function weightedPlayMinutes(minutes: number, activeMinutes: unknown, multiplier: number) {
  const value = Number(activeMinutes)
  const active = Number.isFinite(value) ? Math.min(minutes, Math.max(0, Math.floor(value))) : 0
  return minutes + active * (multiplier - 1)
}

export class WantedActivityClock {
  elapsed = 0
  private interacted = false
  tick(delta: number) { this.elapsed += Math.max(0, Math.min(5000, delta)) }
  interact(trusted: boolean) { if (trusted) this.interacted = true }
  activeMinutes(limit: number) { return this.interacted ? Math.min(limit, Math.floor(this.elapsed / 60000)) : 0 }
}

export function createActivityThrottle(intervalMs: number) {
  let lastAcceptedAt = Number.NEGATIVE_INFINITY
  return (now: number) => {
    if (now >= lastAcceptedAt && now - lastAcceptedAt < intervalMs) return false
    lastAcceptedAt = now
    return true
  }
}
const wantedCoinRoutes = new Set<string>(['lucky-grand-slam', 'poke-trainers'])

export function isCoinPlaytimeSource(gameId: unknown, pathname = '') {
  return COIN_ENTERTAINMENT_GAMES.some(game => game.id === gameId
    || ('path' in game ? game.path === pathname || game.path.endsWith('/index.html') && game.path.slice(0, -10) === pathname
      : new RegExp(`^/(?:zh-CN|zh-TW|en|ja)/${game.route}/?$`).test(pathname)))
}

export function getWantedGameSurface(pathname: string, search: string) {
  if (/^\/gba\/?$/.test(pathname) && new URLSearchParams(search).get('cartridge')) return 'gba'
  const route = /^\/[^/]+\/([^/]+)\/?$/.exec(pathname)?.[1]
  return route && wantedCoinRoutes.has(route) ? 'coin-game' : null
}
