export const COIN_COMPARE_WIN_CHANCE = .5
export const JACKPOT_THRESHOLD = 100
export const JACKPOT_MIN_ROUND_MS = 5_000
export const JACKPOT_SYNC_THRESHOLD = 95
export const COIN_TRACK_OPTIONS = [1, 3, 7, 7, 7, 0, 2, 4, 4, null, 0, 1, 1, 3, 6, 6, 0, 2, 2, 5, 5, null, 0, 3] as const
export const COIN_TRACK_MULTIPLIERS = [10, 10, 50, 100, 25, 5, 10, 20, 3, 1, 5, 2, 10, 10, 3, 20, 5, 2, 10, 20, 3, 1, 5, 2] as const
export type JackpotRound = { roundId: string; target: number; penaltyTarget: number; settleAfter?: number }
export type JackpotView = { amount: number; online?: number; lastWinner?: { id: string; name: string; coins: number } | null }
export type JackpotCompareRound = { roundId: string; playerWins: boolean; settleAfter?: number }
export type OfflineJackpotEvent = {
  roundId: string; kind: 'spin' | 'compare'; target: number; penaltyTarget: number
  penalty: number; deducted: number; stake: number
}

export function compareLossContribution(stake: number) {
  return Math.floor(Math.min(9999, Math.max(0, Number.isFinite(stake) ? stake : 0)) / 2)
}

export function nextJackpotDisplay(current: number | null, actual: number, replayed = false, won = 0, contribution = 1) {
  // Low pools follow this player's settled rounds. Synchronize globally near
  // the prize threshold and on retries, wins, or a previously visible high pool.
  if (replayed) return current ?? actual
  if (current === null || won > 0 || actual >= JACKPOT_SYNC_THRESHOLD || current >= JACKPOT_SYNC_THRESHOLD) return actual
  return current + contribution
}

const groups = [
  ['x2', 14, [11, 17, 23]], ['x3', 14, [8, 14, 20]], ['five', 22.25, [5, 10, 16, 22]],
  ['ten', 17.25, [0, 1, 6, 12, 13, 18]], ['bomb', 5.5, [9]], ['ghost', 5.5, [4]],
  ['twenty', 8.75, [7, 15, 19]], ['gold', 5.5, [2]], ['lucky', 5.5, [21]], ['hundred', 1.75, [3]],
] as const

function baseLandingChoices(bets: readonly number[]) {
  const coverage = bets.filter(bet => bet > 0).length / 8
  const stake = Math.min(1, bets.reduce((sum, bet) => sum + bet, 0) / 12)
  const risk = Math.min(1, coverage * .6 + stake * .4)
  const wageredScale = Math.max(.4, 1 - coverage * .35 - stake * .25)
  return groups.flatMap(([name, weight, cells]) => cells.map(cell => {
    const option = COIN_TRACK_OPTIONS[cell]
    const special = ['bomb', 'ghost', 'gold', 'lucky'].includes(name)
    const wagered = !special && option !== null && (bets[option] ?? 0) > 0
    const boost = ['x2', 'x3', 'five'].includes(name) ? 1 + risk * .8 : 1
    const reduction = ['ten', 'twenty', 'hundred'].includes(name) ? 1 - risk * .55 : 1
    return { cell: Number(cell), weight: weight / cells.length * boost * reduction * (wagered ? wageredScale : 1) }
  }))
}

const choiceCache=new Map<string,{cell:number;weight:number}[]>()

const SPECIAL_CELLS = [2, 4, 9, 21]

// Special cells keep their fixed, equal base chance. Only ordinary symbols
// participate in return weighting; bonus prizes and penalties are excluded.
export function coinEntertainmentChoices(bets: readonly number[], _available=Number.POSITIVE_INFINITY) {
  const base=baseLandingChoices(bets)
  const regular=base.filter(item=>!SPECIAL_CELLS.includes(item.cell))
  const special=base.filter(item=>SPECIAL_CELLS.includes(item.cell))
  const specialWeight=special.reduce((sum,item)=>sum+item.weight,0)
  const totalWeight=100
  const regularWeight=totalWeight-specialWeight
  const stake=bets.reduce((sum,value)=>sum+value,0)
  const key=bets.join(',')
  const cached=choiceCache.get(key);if(cached)return cached
  const pay=(cell:number)=>{const option=COIN_TRACK_OPTIONS[cell];return option===null?0:(bets[option]??0)*COIN_TRACK_MULTIPLIERS[cell]}
  const weighted=(factor:number)=>regular.map(item=>({...item,weight:item.weight*Math.max(.02,Math.exp(-factor*pay(item.cell)/Math.max(1,stake)))}))
  const expected=(items:typeof regular)=>items.reduce((sum,item)=>sum+item.weight*pay(item.cell),0)/items.reduce((sum,item)=>sum+item.weight,0)*regularWeight/totalWeight
  let selected=regular
  if(stake>0&&expected(regular)>stake*.84){
    let low=0,high=.125
    while(high<=32){
      const candidate=weighted(high)
      if(expected(candidate)<expected(selected))selected=candidate
      if(expected(candidate)<=stake*.84){
        for(let attempt=0;attempt<26;attempt++){
          const middle=(low+high)/2
          if(expected(weighted(middle))>stake*.84)low=middle;else high=middle
        }
        selected=weighted(high);break
      }
      low=high;high*=2
    }
  }
  const sum=selected.reduce((value,item)=>value+item.weight,0)
  const choices=[...special,...selected.map(item=>({...item,weight:item.weight/sum*regularWeight}))]
  if(choiceCache.size>=128)choiceCache.delete(choiceCache.keys().next().value!)
  choiceCache.set(key,choices)
  return choices
}

export function chooseJackpotRound(bets: number[], mode: string, modeRounds: number, random = Math.random, available=Number.POSITIVE_INFINITY) {
  const choices=mode==='normal'?coinEntertainmentChoices(bets,available):COIN_TRACK_OPTIONS.map((_,cell)=>({cell,weight:1}))
  let roll = random() * choices.reduce((sum, choice) => sum + choice.weight, 0)
  let target = choices.at(-1)!.cell
  for (const choice of choices) {
    if (roll < choice.weight) { target = choice.cell; break }
    roll -= choice.weight
  }
  const exits = [2, 4, 21, 9]
  if (mode !== 'normal') {
    if (modeRounds >= 3 || random() < 1 / (4 - Math.max(0, modeRounds))) {
      target = exits[Math.floor(random() * exits.length)]
    } else if (exits.includes(target)) {
      const candidates = COIN_TRACK_OPTIONS.map((option, index) => ({ option, index })).filter(item => item.option !== null && !exits.includes(item.index))
      target = candidates[Math.floor(random() * candidates.length)].index
    }
  }
  const candidates = COIN_TRACK_OPTIONS.map((option, index) => ({ option, index })).filter(item => item.option !== null)
  const penaltyTarget = candidates[Math.floor(random() * candidates.length)].index
  const option = COIN_TRACK_OPTIONS[penaltyTarget]!
  return { target, penaltyTarget, penalty: mode === 'normal' && target === 9 ? bets[option] * COIN_TRACK_MULTIPLIERS[penaltyTarget] : 0 }
}
