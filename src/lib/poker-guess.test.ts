import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendPokerGuessHistory, drawPokerGuessCard, drawPokerEntertainmentGuess, pokerGuessStake, settlePokerGuess, type PokerGuessResult } from './poker-guess.ts'

test('entertainment guesses draw every card equally without inspecting the selected bets',()=>{
 const selections=[{color:{choice:'red' as const,stake:1},suit:null},{color:null,suit:{choice:0,stake:99},size:{choice:'big' as const,stake:10}}]
 for(let index=0;index<54;index++)for(const selection of selections){
  let calls=0
  const random=()=>{calls++;return (index+.5)/54}
  assert.deepEqual(drawPokerEntertainmentGuess(selection,random),drawPokerGuessCard(()=>(index+.5)/54))
  assert.equal(calls,1)
 }
})

test('random guesses retain both wild joker payouts',()=>{
 const selection={color:{choice:'red' as const,stake:1},suit:{choice:0,stake:1},size:{choice:'big' as const,stake:1}}
 let calls=0
 const card=drawPokerEntertainmentGuess(selection,()=>{calls++;return .999999})
 assert.equal(card.rank,0)
 assert.equal(settlePokerGuess(card,selection).payout,7)
 assert.equal(calls,1)
})

test('red/black returns stake plus even-money profit and suit returns stake plus double profit',()=>{
 assert.equal(settlePokerGuess({rank:7,suit:1},{color:{choice:'red',stake:10},suit:null}).payout,20)
 assert.equal(settlePokerGuess({rank:7,suit:1},{color:null,suit:{choice:1,stake:10}}).payout,30)
 const both=settlePokerGuess({rank:7,suit:1},{color:{choice:'red',stake:10},suit:{choice:1,stake:10}})
 assert.equal(both.stake,20);assert.equal(both.payout,50);assert.equal(both.net,30)
 const split=settlePokerGuess({rank:7,suit:3},{color:{choice:'red',stake:10},suit:{choice:1,stake:10}})
 assert.equal(split.payout,20);assert.equal(split.net,0);assert.equal(split.colorWon,true);assert.equal(split.suitWon,false)
})
test('both jokers win all selected guess types; orange diamonds are red and green clubs are black',()=>{
 for(const suit of [0,1])for(const color of ['red','black'] as const)for(const target of [0,1,2,3]){
  const r=settlePokerGuess({rank:0,suit},{color:{choice:color,stake:5},suit:{choice:target,stake:2}})
  assert.equal(r.payout,16);assert.equal(r.colorWon,true);assert.equal(r.suitWon,true)
 }
 assert.equal(settlePokerGuess({rank:14,suit:3},{color:{choice:'red',stake:1},suit:null}).colorWon,true)
 assert.equal(settlePokerGuess({rank:14,suit:2},{color:{choice:'black',stake:1},suit:null}).colorWon,true)
})
test('guess stakes require a selection, positive integers and a combined total within the win pool',()=>{
 assert.throws(()=>pokerGuessStake({color:null,suit:null},10))
 assert.throws(()=>pokerGuessStake({color:{choice:'red',stake:6},suit:{choice:1,stake:5}},10))
 for(const stake of [-1,1.5,NaN,Infinity])assert.throws(()=>pokerGuessStake({color:{choice:'red',stake},suit:null},10))
 assert.equal(pokerGuessStake({color:{choice:'red',stake:5},suit:{choice:1,stake:5}},10),10)
})
test('all 54 cards can be drawn and history retains the seven newest cards',()=>{
 const cards=Array.from({length:54},(_,i)=>drawPokerGuessCard(()=>(i+.5)/54))
 assert.equal(new Set(cards.map(c=>`${c.rank}:${c.suit}`)).size,54)
 assert.equal(cards.filter(c=>c.rank===0).length,2)
 let history:PokerGuessResult[]=[]
 for(let i=0;i<10;i++){const selection={color:{choice:'red' as const,stake:1},suit:null};const card=cards[i];history=appendPokerGuessHistory(history,{id:String(i),card,selection,...settlePokerGuess(card,selection)})}
 assert.deepEqual(history.map(r=>r.id),['3','4','5','6','7','8','9'])
 assert.equal(appendPokerGuessHistory(history,history[6]).length,7)
})

test('size guesses treat A as small, 8 through K as big, and 7 as a push in every suit',()=>{
 for(const suit of [0,1,2,3])for(let rank=2;rank<=14;rank++)for(const choice of ['small','big'] as const){
  const result=settlePokerGuess({rank,suit},{color:null,suit:null,size:{choice,stake:10}})
  const small=rank===14||rank<=6
  const won=rank!==7&&(choice==='small'?small:!small)
  assert.equal(result.sizeWon,won)
  assert.equal(result.sizePush,rank===7)
  assert.equal(result.payout,rank===7?10:won?20:0)
  assert.equal(result.net,rank===7?0:won?10:-10)
 }
})

test('size push refunds only its own stake and jokers win all three selected guesses',()=>{
 const selection={color:{choice:'red' as const,stake:3},suit:{choice:1,stake:4},size:{choice:'big' as const,stake:5}}
 const push=settlePokerGuess({rank:7,suit:0},selection)
 assert.equal(push.stake,12);assert.equal(push.payout,5);assert.equal(push.net,-7)
 assert.equal(push.colorWon,false);assert.equal(push.suitWon,false);assert.equal(push.sizePush,true)
 for(const suit of [0,1])for(const choice of ['small','big'] as const){
  const result=settlePokerGuess({rank:0,suit},{...selection,size:{choice,stake:5}})
  assert.equal(result.payout,28);assert.equal(result.net,16)
  assert.equal(result.sizeWon,true);assert.equal(result.sizePush,false)
 }
 assert.equal(pokerGuessStake(selection,12),12)
 assert.throws(()=>pokerGuessStake(selection,11))
 for(const stake of [-1,1.5,NaN,Infinity])assert.throws(()=>pokerGuessStake({color:null,suit:null,size:{choice:'small',stake}},10))
 assert.throws(()=>pokerGuessStake({color:null,suit:null,size:{choice:'invalid' as 'small',stake:1}},10))
})

test('zero stakes skip each guess independently and all-zero selections cannot start',()=>{
 const selection={color:{choice:'red' as const,stake:0},suit:{choice:1,stake:0},size:{choice:'small' as const,stake:0}}
 assert.throws(()=>pokerGuessStake(selection,10))
 const color=settlePokerGuess({rank:0,suit:0},{...selection,color:{choice:'red',stake:2}})
 assert.equal(color.stake,2);assert.equal(color.payout,4)
 assert.equal(color.colorWon,true);assert.equal(color.suitWon,false);assert.equal(color.sizeWon,false)
 const suit=settlePokerGuess({rank:7,suit:1},{...selection,suit:{choice:1,stake:2}})
 assert.equal(suit.payout,6);assert.equal(suit.colorWon,false);assert.equal(suit.sizePush,false)
 const size=settlePokerGuess({rank:14,suit:1},{...selection,size:{choice:'small',stake:2}})
 assert.equal(size.payout,4);assert.equal(size.colorWon,false);assert.equal(size.suitWon,false)
})
