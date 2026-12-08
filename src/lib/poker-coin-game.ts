import { drawPokerHand, judgeHand, luckyCardAward, type PokerCard } from './poker-king.ts'
import { newPokerDealDeck } from './poker-deal-odds.ts'
import { appendPokerGuessHistory, drawPokerEntertainmentGuess, settlePokerGuess, pokerGuessStake, type PokerGuessResult, type PokerGuessSelection } from './poker-guess.ts'

export const POKER_MAX_BET = 100
export type PokerCoinAction = { action: 'deal'; bet: number } | { action: 'draw'; changing: boolean[] } | { action: 'lucky' } | { action: 'guess'; selection: PokerGuessSelection }
export type PokerCoinState = {
  id: string; bet: number; hand: PokerCard[]; deck: PokerCard[]; phase: 'hold' | 'done'
  pool: number; result: string; handWon: boolean; extra: PokerCard | null; history: PokerGuessResult[]
}
export type PokerCoinView = Omit<PokerCoinState, 'deck'>
export type PokerCoinOutcome = { state: PokerCoinState; cost: number; payout: number; handHit: string | null; coinWin: number }
export const pokerCoinView = ({ deck: _deck, ...state }: PokerCoinState): PokerCoinView => state

export function pokerCoinAction(previous: PokerCoinState | null, input: PokerCoinAction, operationId: string, random = Math.random): PokerCoinOutcome {
  let state: PokerCoinState
  let cost = 0, payout = 0, handHit: string | null = null, coinWin = 0
  if (input.action === 'deal') {
    if (!Number.isInteger(input.bet) || input.bet < 1 || input.bet > POKER_MAX_BET) throw new Error('每局押注为1～100游戏币')
    if (previous?.phase === 'hold') throw new Error('请先完成当前换牌')
    const draw = drawPokerHand(newPokerDealDeck(random), [], Array(5).fill(true))
    state = { id: operationId, bet: input.bet, hand: draw.hand, deck: draw.remaining, phase: 'hold', pool: 0, result: '', handWon: false, extra: null, history: previous?.history ?? [] }
    cost = input.bet
  } else {
    if (!previous) throw new Error('请先开始一局')
    state = structuredClone(previous)
    if (input.action === 'draw') {
      if (state.phase !== 'hold') throw new Error('本局已开奖')
      if (!Array.isArray(input.changing) || input.changing.length !== 5 || input.changing.some(value => typeof value !== 'boolean')) throw new Error('换牌选择无效')
      const draw = drawPokerHand(state.deck, state.hand, input.changing)
      state.hand = draw.hand; state.deck = draw.remaining; state.phase = 'done'
      const award = judgeHand(state.hand)
      state.result = award.name; state.pool = payout = award.multiplier * state.bet
      state.handWon = payout > 0; handHit = state.handWon ? award.name : null
      coinWin = payout
    } else if (input.action === 'lucky') {
      if (state.phase !== 'done' || state.handWon || state.extra) throw new Error('只有未中奖的牌局可使用一次神之一手')
      // Draw uniformly from the remaining cards, independent of deal weighting.
      const index = Math.min(state.deck.length - 1, Math.floor(random() * state.deck.length))
      state.extra = state.deck.splice(index, 1)[0]
      const award = luckyCardAward(state.hand, state.extra, state.bet, 0)
      state.result = award.name; state.pool = payout = award.total; cost = state.bet
      state.handWon = payout > 0; handHit = state.handWon ? award.name : null; coinWin = payout
    } else if (input.action === 'guess') {
      if (state.phase !== 'done' || state.pool < 1) throw new Error('本局没有可用奖金')
      cost = pokerGuessStake(input.selection, state.pool)
      const card = drawPokerEntertainmentGuess(input.selection, random)
      const receipt = { id: operationId, card, selection: input.selection, ...settlePokerGuess(card, input.selection) }
      payout = receipt.payout; state.pool += payout - cost
      state.history = appendPokerGuessHistory(state.history, receipt)
      // Returned stakes and seven-push refunds are not additional winnings.
      coinWin = Math.max(0, payout - cost)
    } else throw new Error('操作无效')
  }
  return { state, cost, payout, handHit, coinWin }
}

export function pokerCoinPayment(balance: number, outcome: Pick<PokerCoinOutcome, 'cost' | 'payout' | 'coinWin'>) {
  if (!Number.isSafeInteger(balance) || balance < outcome.cost) throw new Error('游戏币不足')
  const credited = Math.min(outcome.payout, Math.max(0, 99_999 - (balance - outcome.cost)))
  return { balance: balance - outcome.cost + credited, delta: credited - outcome.cost, credited, coinWin: Math.min(outcome.coinWin, credited) }
}
