import { getCurrentMemberSession } from './member-client'

const PREFIX = 'ucg-coin-guest-rounds-v1:'
export const GUEST_ROUND_LIMIT = 5
export const GUEST_TRIAL_EXHAUSTED = 'ucg-coin-guest-trial-exhausted'

export function guestRoundsUsed(game: string) {
  try {
    const value = Number(localStorage.getItem(PREFIX + game))
    return Number.isSafeInteger(value) && value >= 0 ? Math.min(GUEST_ROUND_LIMIT, value) : GUEST_ROUND_LIMIT
  } catch { return GUEST_ROUND_LIMIT }
}

export function allowGuestRound(game: string) {
  if (getCurrentMemberSession() || guestRoundsUsed(game) < GUEST_ROUND_LIMIT) return true
  window.dispatchEvent(new Event(GUEST_TRIAL_EXHAUSTED))
  return false
}

export function consumeGuestRound(game: string) {
  if (getCurrentMemberSession()) return true
  if (!allowGuestRound(game)) return false
  try { localStorage.setItem(PREFIX + game, String(guestRoundsUsed(game) + 1)); return true }
  catch { window.dispatchEvent(new Event(GUEST_TRIAL_EXHAUSTED)); return false }
}
