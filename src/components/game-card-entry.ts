import { addPspGameLike } from './psp-like-button'
import { recordCoinGameClick } from './coin-game-visits'

export function recordGameCardEntry(game: string, kind: 'psp' | 'arcade') {
  if (kind === 'psp') void addPspGameLike(game).catch(() => {})
  else recordCoinGameClick(game)
}

export function gameCardLinkEvents(game: string, kind: 'psp' | 'arcade') {
  return {
    onClick: () => recordGameCardEntry(game, kind),
    onAuxClick: (event: { button: number }) => { if (event.button === 1) recordGameCardEntry(game, kind) },
  }
}
