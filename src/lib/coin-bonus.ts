export type BonusKind = 'free' | 'small-three' | 'small-four' | 'fruit-double' | 'all-bar' | 'five' | 'random-lights' | 'big-three' | 'all-fruits' | 'big-four' | 'train' | 'all-stars'
export type BonusPlan = { kind: BonusKind; title: string; targets: number[]; simultaneous: boolean; fruitDouble?: boolean; allStars?: boolean; train?: boolean }
export const BONUS_NAMES: Record<BonusKind, string> = {
  free: '免费灯一轮', 'small-three': '小三元', 'small-four': '小四喜', 'fruit-double': '水果翻倍', 'all-bar': '全盘 BAR', five: '五分天下',
  'random-lights': '随机送灯', 'big-three': '大三元', 'big-four': '大四喜', 'all-fruits': '全水果', train: '开火车', 'all-stars': '满天星',
}
// Index 23 becomes the bell x2 in the local experimental panel.
export const BONUS_CELLS = [
  [1,10],[3,10],[7,50],[7,100],[7,25],[0,5],[2,10],[4,20],
  [4,3],[-1,0],[0,5],[1,2],[1,10],[3,10],[6,3],[6,20],
  [0,5],[2,2],[2,10],[5,20],[5,3],[-1,0],[0,5],[3,2],
] as const
const BASE = [5,10,10,10,20,20,20,100]
const FRUITS = new Set([0,1,2,4])
export const BONUS_KIND_WEIGHTS: Record<'lucky'|'gold', [BonusKind,number][]> = {
  lucky: [['free',55],['small-three',30],['small-four',15],['fruit-double',12],['all-bar',5],['five',2]],
  gold: [['random-lights',75],['big-three',12],['big-four',5],['all-fruits',4],['train',3],['all-stars',2]],
}
function pick<T>(items: readonly T[], random: () => number): T { return items[Math.min(items.length-1,Math.floor(random()*items.length))] }
function sample<T>(items: readonly T[], count: number, random: () => number): T[] {
  const pool = [...items], result: T[] = []
  while (result.length < count && pool.length) result.push(pool.splice(Math.min(pool.length-1,Math.floor(random()*pool.length)),1)[0])
  return result
}
export function chooseBonusKind(mode: 'lucky' | 'gold', _hits: number, random = Math.random): BonusKind {
  // Every reward is available from the first trigger. Larger rewards simply
  // receive progressively smaller weights instead of being unlocked by hits.
  const weighted = BONUS_KIND_WEIGHTS[mode]
  let roll=random()*weighted.reduce((sum,item)=>sum+item[1],0)
  for (const [kind,weight] of weighted) { roll-=weight; if (roll<0) return kind }
  return weighted[weighted.length-1][0]
}
export function makeBonusPlan(kind: BonusKind, random = Math.random): BonusPlan {
  const symbols=BONUS_CELLS.flatMap(([option],index)=>option>=0?[index]:[])
  let targets: number[]=[]
  switch (kind) {
    case 'small-three': targets=[11,17,23]; break
    case 'small-four': targets=[5,10,16,22]; break
    case 'all-bar': targets=[4,3,2]; break
    case 'five': targets=sample([0,1,2,3,4,5,6,7],5,random).map(option=>pick(symbols.filter(index=>BONUS_CELLS[index][0]===option),random)); break
    case 'big-three': targets=[15,7,19]; break
    case 'big-four': targets=[15,7,19,3]; break
    case 'all-fruits': targets=[7,8,10,11,12,16,17,18,22,0,5,6]; break
    case 'train': {
      const length=3+Math.min(4,Math.floor(random()*5))
      const start=Math.min(23,Math.floor(random()*24))
      targets=Array.from({length},(_,index)=>(start+index)%24)
      break
    }
    case 'all-stars': targets=Array.from({length:24},(_,i)=>i); break
    case 'random-lights': targets=Array.from({length:random()<0.5?2:3},()=>pick(symbols,random)); break
    default: targets=[pick(symbols,random)]
  }
  return {kind,title:BONUS_NAMES[kind],targets,simultaneous:['small-three','five','big-three','train','all-stars'].includes(kind),fruitDouble:kind==='fruit-double',allStars:kind==='all-stars',train:kind==='train'}
}
export function bonusPayout(plan: BonusPlan, bets: readonly number[]): number {
  if (plan.allStars) return BASE.reduce((sum,multiplier,option)=>sum+(bets[option]??0)*multiplier,0)
  return plan.targets.reduce((sum,index)=>{
    const [option,multiplier]=BONUS_CELLS[index]
    return sum+(option<0?0:(bets[option]??0)*multiplier*(plan.fruitDouble&&FRUITS.has(option)?2:1))
  },0)
}

export function expectedBonusPayout(mode:'lucky'|'gold',bets:readonly number[]) {
  const symbols=BONUS_CELLS.filter(([option])=>option>=0)
  const paid=([option,multiplier]:readonly number[])=>option<0?0:(bets[option]??0)*multiplier
  const average=symbols.reduce((sum,cell)=>sum+paid(cell),0)/symbols.length
  const expected=(kind:BonusKind)=>{
    if(kind==='free')return average
    if(kind==='random-lights')return average*2.5
    if(kind==='train')return BONUS_CELLS.reduce((sum,cell)=>sum+paid(cell),0)/24*5
    if(kind==='fruit-double')return symbols.reduce((sum,cell)=>sum+paid(cell)*(FRUITS.has(cell[0])?2:1),0)/symbols.length
    if(kind==='five')return Array.from({length:8},(_,option)=>{
      const cells=symbols.filter(cell=>cell[0]===option)
      return cells.reduce((sum,cell)=>sum+paid(cell),0)/cells.length
    }).reduce((sum,value)=>sum+value,0)*5/8
    return bonusPayout(makeBonusPlan(kind,()=>0),bets)
  }
  const weighted=BONUS_KIND_WEIGHTS[mode]
  return weighted.reduce((sum,[kind,weight])=>sum+expected(kind)*weight,0)/weighted.reduce((sum,[,weight])=>sum+weight,0)
}
