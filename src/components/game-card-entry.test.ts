import { describe, expect, it, vi } from 'vitest'
const api = vi.hoisted(() => ({ psp: vi.fn(async () => ({})), arcade: vi.fn() }))
vi.mock('./psp-like-button', () => ({ addPspGameLike: api.psp }))
vi.mock('./coin-game-visits', () => ({ recordCoinGameClick: api.arcade }))
import { gameCardLinkEvents } from './game-card-entry'
describe.each(['psp','arcade'] as const)('%s game card', kind => {
  it('records each entry once including middle click, without counting right click', () => {
    vi.clearAllMocks()
    const events = gameCardLinkEvents('new-game', kind)
    events.onClick(); events.onClick(); events.onAuxClick({ button: 1 }); events.onAuxClick({ button: 2 })
    expect(api[kind].mock.calls).toEqual([['new-game'],['new-game'],['new-game']])
    expect(api[kind === 'psp' ? 'arcade' : 'psp']).not.toHaveBeenCalled()
  })
})
