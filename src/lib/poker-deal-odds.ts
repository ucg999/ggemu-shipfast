import { newDeck, drawPokerHand, autoHold, judgeHand } from './poker-king.ts'

// Scale paying hands together so the relative weights of the prizes stay intact.
// This is a candidate deck acceptance weight, not the player's final win rate.
const PAYING_DECK_FACTOR = 0.4
const baseWeights = new Map([
  [1, .7], [2, .55], [3, .44], [4, .4], [6, .3],
  [9, .25], [25, .18], [50, .1], [250, .1], [500, .12],
])

export function pokerDealWeight(multiplier: number) {
  if (multiplier === 0) return 1
  return (baseWeights.get(multiplier) ?? .03) * PAYING_DECK_FACTOR
}

// Choose the whole deck before showing any card. Held cards and payouts stay fixed.
export function newPokerDealDeck(random = Math.random) {
  let deck = newDeck(random)
  for (let attempt = 0; attempt < 8; attempt++) {
    const initial = drawPokerHand(deck, [], Array(5).fill(true))
    const changing = autoHold(initial.hand).map(held => !held)
    const projected = drawPokerHand(initial.remaining, initial.hand, changing)
    if (random() < pokerDealWeight(judgeHand(projected.hand).multiplier)) return deck
    if (attempt < 7) deck = newDeck(random)
  }
  return deck
}
