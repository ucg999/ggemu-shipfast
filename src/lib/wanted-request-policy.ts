import { isWantedPlayableRoute, getWantedGameSurface, isCoinPlaytimeSource } from './wanted-activity.ts'

export function canStartWantedClock(path: string, search: string, cartridge = false) {
  return (isWantedPlayableRoute(path) || cartridge) && !getWantedGameSurface(path, search) && !isCoinPlaytimeSource(null, path)
}
