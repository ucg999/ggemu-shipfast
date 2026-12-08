import { newDeck, drawPokerHand, autoHold, judgeHand } from './poker-king.ts'

// Entertainment dealing weights, calibrated against the automatic hold policy.
// Choose the whole deck before showing any card; held cards and payouts stay fixed.
export function pokerDealWeight(multiplier: number) {
  if (multiplier === 0) return 1
  if (multiplier === 1) return .7
  if (multiplier === 2) return .55
  if (multiplier === 3) return .44
  if (multiplier === 4) return .4
  if (multiplier === 6) return .3
  if (multiplier === 9) return .25
  if (multiplier === 25) return .18
  if (multiplier === 50) return .1
  if (multiplier === 250) return .1
  if (multiplier === 500) return .12
  return .03
}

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
