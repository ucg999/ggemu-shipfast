import type { PokerCard } from './poker-king.ts'

export type GuessColor = 'red' | 'black'
export type GuessSize = 'small' | 'big'
export type PokerGuessSelection = {
  color: { choice: GuessColor; stake: number } | null
  suit: { choice: number; stake: number } | null
  size?: { choice: GuessSize; stake: number } | null
}
export type PokerGuessResult = {
  id: string; card: PokerCard; selection: PokerGuessSelection
  stake: number; payout: number; net: number; colorWon: boolean; suitWon: boolean; sizeWon: boolean; sizePush: boolean
}

export function pokerGuessStake(selection: PokerGuessSelection, available: number) {
  if (!selection.color && !selection.suit && !selection.size) throw new Error('请选择红黑、花色或大小')
  if (selection.size && !['small', 'big'].includes(selection.size.choice)) throw new Error('大小选择无效')
  if (selection.color && !['red', 'black'].includes(selection.color.choice)) throw new Error('红黑选择无效')
  if (selection.suit && (!Number.isInteger(selection.suit.choice) || selection.suit.choice < 0 || selection.suit.choice > 3)) throw new Error('花色选择无效')
  for (const guess of [selection.color, selection.suit, selection.size]) {
    if (guess && (!Number.isSafeInteger(guess.stake) || guess.stake < 0)) throw new Error('参与积分不能为负数，且必须是整数')
  }
  const total = (selection.color?.stake ?? 0) + (selection.suit?.stake ?? 0) + (selection.size?.stake ?? 0)
  if (total === 0) throw new Error('请至少选择一项并填写大于0的积分')
  if (!Number.isSafeInteger(total) || total > available) throw new Error('参与积分不能超过本轮可用奖金')
  return total
}

export function drawPokerGuessCard(random = Math.random): PokerCard {
  const index = Math.min(53, Math.max(0, Math.floor(random() * 54)))
  if (index >= 52) return { rank: 0, suit: index - 52 }
  return { rank: index % 13 + 2, suit: Math.floor(index / 13) }
}

export function drawPokerEntertainmentGuess(selection: PokerGuessSelection, random = Math.random): PokerCard {
  pokerGuessStake(selection, Number.MAX_SAFE_INTEGER)
  return drawPokerGuessCard(random)
}

export function settlePokerGuess(card: PokerCard, selection: PokerGuessSelection) {
  const wild = card.rank === 0 && (card.suit === 0 || card.suit === 1)
  if (!wild && (!Number.isInteger(card.rank) || card.rank < 2 || card.rank > 14 || !Number.isInteger(card.suit) || card.suit < 0 || card.suit > 3)) throw new Error('猜牌无效')
  const stake = pokerGuessStake(selection, Number.MAX_SAFE_INTEGER)
  const color: GuessColor = card.suit % 2 === 1 ? 'red' : 'black'
  const colorWon = !!selection.color && selection.color.stake > 0 && (wild || selection.color.choice === color)
  const suitWon = !!selection.suit && selection.suit.stake > 0 && (wild || selection.suit.choice === card.suit)
  // Aces count as 1; sevens push only the size bet, leaving other bets independent.
  const rank = card.rank === 14 ? 1 : card.rank
  const sizePush = !!selection.size && selection.size.stake > 0 && !wild && rank === 7
  const sizeWon = !!selection.size && selection.size.stake > 0 && (wild || (selection.size.choice === 'small' ? rank >= 1 && rank <= 6 : rank >= 8 && rank <= 13))
  // Payout includes the original stake: even money returns 2x, 2:1 returns 3x.
  const payout = (colorWon ? selection.color!.stake * 2 : 0) + (suitWon ? selection.suit!.stake * 3 : 0)
    + (sizeWon ? selection.size!.stake * 2 : sizePush ? selection.size!.stake : 0)
  return { stake, payout, net: payout - stake, colorWon, suitWon, sizeWon, sizePush }
}

export function appendPokerGuessHistory(history: PokerGuessResult[], result: PokerGuessResult) {
  return [...history.filter(item => item.id !== result.id), result].slice(-7)
}
