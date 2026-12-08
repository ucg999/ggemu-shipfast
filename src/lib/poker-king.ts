export type PokerCard = { rank: number; suit: number }
const NATURAL_PAYOUTS = [ {name:'皇家同花顺',multiplier:250},{name:'同花顺',multiplier:50},{name:'四条',multiplier:25},{name:'葫芦',multiplier:9},{name:'同花',multiplier:6},{name:'顺子',multiplier:4},{name:'三条',multiplier:3},{name:'两对',multiplier:2},{name:'J 以上一对',multiplier:1} ]
export const PAYOUTS = [{name:'五条',multiplier:500}, ...NATURAL_PAYOUTS]
export function newDeck(random = Math.random): PokerCard[] {
 const deck = Array.from({length:52},(_,i)=>({rank:i%13+2,suit:Math.floor(i/13)}))
 deck.push({rank:0,suit:0}, {rank:0,suit:1})
 for(let i=deck.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
 return deck
}
function judgeNaturalHand(hand: PokerCard[]) {
 const ranks=hand.map(c=>c.rank).sort((a,b)=>a-b)
 const counts=new Map<number,number>();ranks.forEach(r=>counts.set(r,(counts.get(r)??0)+1))
 const groups=[...counts.values()].sort((a,b)=>b-a)
 const flush=hand.every(c=>c.suit===hand[0].suit)
 const straight=counts.size===5&&(ranks[4]-ranks[0]===4||ranks.join(',')==='2,3,4,5,14')
 const index=flush&&straight?(ranks[0]===10?0:1):groups[0]===4?2:groups[0]===3&&groups[1]===2?3:flush?4:straight?5:groups[0]===3?6:groups[0]===2&&groups[1]===2?7:[...counts].some(([r,n])=>r>=11&&n===2)?8:-1
 return index<0?{name:'未成牌',multiplier:0}:NATURAL_PAYOUTS[index]
}

function resolveHandUncached(hand: PokerCard[]) {
 const natural=hand.filter(card=>card.rank!==0)
 if(hand.length===5 && natural.length===4 && new Set(natural.map(card=>card.suit)).size===4 && natural.every(card=>card.rank===natural[0].rank)) return {award:PAYOUTS[0],resolved:hand}
 if(natural.length===5) return {award:judgeNaturalHand(hand),resolved:hand}
 const candidates=Array.from({length:52},(_,i)=>({rank:i%13+2,suit:Math.floor(i/13)})).filter(card=>!natural.some(held=>held.rank===card.rank&&held.suit===card.suit))
 let best={award:{name:'未成牌',multiplier:0},resolved:hand}
 function visit(index:number,next:PokerCard[]) {
  if(index===hand.length){const award=judgeNaturalHand(next);if(award.multiplier>best.award.multiplier)best={award,resolved:[...next]};return}
  if(hand[index].rank!==0){next.push(hand[index]);visit(index+1,next);next.pop();return}
  for(const card of candidates){
   if(next.some(used=>used.rank===card.rank&&used.suit===card.suit))continue
   next.push(card);visit(index+1,next);next.pop()
   if(best.award.multiplier===250)break
  }
 }
 visit(0,[])
 return best
}
const resolvedHands = new Map<string, ReturnType<typeof resolveHandUncached>>()
function resolveHand(hand: PokerCard[]) {
 const key = hand.map(card=>`${card.rank}:${card.suit}`).join(',')
 const cached = resolvedHands.get(key)
 if(cached)return cached
 const result = resolveHandUncached(hand)
 const snapshot = {award:{...result.award},resolved:result.resolved.map(card=>({...card}))}
 if(resolvedHands.size>=128)resolvedHands.delete(resolvedHands.keys().next().value!)
 resolvedHands.set(key,snapshot)
 return snapshot
}
export function judgeHand(hand: PokerCard[]) { return resolveHand(hand).award }

export function autoHold(hand: PokerCard[]): boolean[] {
 const {award,resolved}=resolveHand(hand)
 if(award.multiplier===0) return hand.map(card=>card.rank===0)
 if(['五条','皇家同花顺','同花顺','葫芦','同花','顺子'].includes(award.name))return hand.map(()=>true)
 return resolved.map((card,index)=>hand[index].rank===0||resolved.filter(other=>other.rank===card.rank).length>=2)
}

export function replacementMask(held: boolean[], selected: boolean[]): boolean[] {
 return selected.some(Boolean) ? [...selected] : held.map(value=>!value)
}

export function drawPokerHand(deck: PokerCard[], hand: PokerCard[], changing: boolean[]) {
 const remaining = [...deck]
 const next = Array.from({ length: 5 }, (_, index) => {
  const card = changing[index] ? remaining.pop() : hand[index]
  if (!card) throw new Error('牌组不足，无法发牌')
  return { ...card }
 })
 return { hand: next, remaining }
}

export function luckyCardAward(hand: PokerCard[], extra: PokerCard, bet: number, paid: number) {
 const cards=[...hand,extra]
 let best={name:'未成牌',multiplier:0}
 for(let excluded=0;excluded<cards.length;excluded++) {
  const award=judgeHand(cards.filter((_,index)=>index!==excluded))
  if(award.multiplier>best.multiplier) best=award
 }
 return { ...best, total:best.multiplier*bet, additional:Math.max(0,best.multiplier*bet-paid) }
}
