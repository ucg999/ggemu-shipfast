import type { JackpotAward } from './coin-jackpot-awards.ts'

export function planBrowserJackpotAwards(awards: JackpotAward[], previous: Record<string,number>, capacity: number) {
  const pending = {...previous}
  for(const award of awards)if(!Object.hasOwn(pending,award.roundId))pending[award.roundId]=award.coins
  let credited=0
  for(const id of Object.keys(pending)){
    const amount=Math.min(pending[id],Math.max(0,capacity-credited))
    pending[id]-=amount;credited+=amount
  }
  return {pending,credited}
}
