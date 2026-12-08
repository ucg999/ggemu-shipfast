export type JackpotAward = { roundId: string; coins: number }

// Replayed receipts can recover a lost response without repeating celebrations.
export function unseenJackpotAwards(awards: JackpotAward[], seen: string[]) {
  const ids = new Set(seen)
  let coins = 0
  for (const award of awards) {
    if (ids.has(award.roundId)) continue
    ids.add(award.roundId)
    coins += award.coins
  }
  return { coins, seen: [...ids].slice(-256) }
}
