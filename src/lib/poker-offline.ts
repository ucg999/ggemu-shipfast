import { pokerCoinAction, pokerCoinPayment, type PokerCoinAction, type PokerCoinState } from './poker-coin-game.ts'
import { PAYOUTS } from './poker-king.ts'

export type PokerOfflineSnapshot = {
  balance: number
  state: PokerCoinState | null
  handCounts: Record<string, number>
  wonCoins: number
  netCoins?: number
}
export type PokerOfflineSession = PokerOfflineSnapshot & { visitId: string; localSettlement?: boolean; availableMember?: number; memberFunded?: number; browserFunded?: number; played?: boolean; expiresAt?: number }

export function playPokerOffline(session: PokerOfflineSession, input: PokerCoinAction, operationId: string, random = Math.random) {
  const outcome = pokerCoinAction(session.state, input, operationId, random)
  const payment = pokerCoinPayment(session.balance, outcome)
  outcome.state.pool = Math.min(input.action === 'guess' ? session.state!.pool - outcome.cost + payment.credited : payment.credited, payment.balance)
  const handCounts = { ...session.handCounts }
  if (outcome.handHit) handCounts[outcome.handHit] = (handCounts[outcome.handHit] ?? 0) + 1
  const wonCoins = input.action === 'guess' ? Math.max(0, payment.credited - outcome.cost) : payment.credited
  return { session: { ...session, state: outcome.state, balance: payment.balance, handCounts, wonCoins: session.wonCoins + wonCoins, netCoins: (session.netCoins ?? 0) + payment.delta }, cost: outcome.cost, credited: payment.credited }
}

export function validatePokerOfflineSnapshot(value: PokerOfflineSnapshot) {
  const integer = (n: number, max: number) => Number.isSafeInteger(n) && n >= 0 && n <= max
  if (!value || !integer(value.balance, 99999) || !integer(value.wonCoins, 1e12)
    || (value.netCoins !== undefined && (!Number.isSafeInteger(value.netCoins) || Math.abs(value.netCoins) > 1e12))
    || !value.handCounts || typeof value.handCounts !== 'object' || Array.isArray(value.handCounts)
    || Object.entries(value.handCounts).some(([name, count]) => !PAYOUTS.some(hand => hand.name === name) || !integer(count, 1e9))) throw new Error('本地成绩格式无效，请保留进度后重试')
  if (value.state !== null) {
    const state = value.state
    if (!state || !['hold', 'done'].includes(state.phase) || !integer(state.bet, 100) || state.bet < 1
      || !integer(state.pool, 99999) || state.pool > value.balance || typeof state.id !== 'string'
      || !Array.isArray(state.hand) || state.hand.length !== 5 || !Array.isArray(state.deck) || state.deck.length > 49
      || !Array.isArray(state.history) || state.history.length > 7) throw new Error('本地牌局格式无效')
    const cards = [...state.hand, ...state.deck, ...(state.extra ? [state.extra] : [])]
    if (cards.some(card => !card || !Number.isInteger(card.rank) || !Number.isInteger(card.suit)
      || (card.rank === 0 ? card.suit < 0 || card.suit > 1 : card.rank < 2 || card.rank > 14 || card.suit < 0 || card.suit > 3))
      || new Set(cards.map(card => `${card.rank}:${card.suit}`)).size !== cards.length) throw new Error('本地牌组格式无效')
  }
  return value
}
