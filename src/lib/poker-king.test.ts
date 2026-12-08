import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newDeck, judgeHand } from './poker-king.ts'
import { drawPokerHand } from './poker-king.ts'
import { luckyDragOffset, luckyCoverExit } from './poker-lucky-drag.ts'
test('deck has 54 unique cards including two distinct jokers',()=>{const d=newDeck();assert.equal(new Set(d.map(c=>`${c.rank}:${c.suit}`)).size,54)})

test('a draw fixes the five card faces, keeps held cards and never mutates the previous hand or deck',()=>{
 const deck=newDeck(), original=[...deck], hand=deck.slice(-5), rest=deck.slice(0,-5)
 const draw=drawPokerHand(rest,hand,[false,true,false,true,false])
 assert.deepEqual(deck,original)
 assert.deepEqual(rest,deck.slice(0,-5))
 assert.deepEqual(draw.hand.filter((_,i)=>i%2===0),[hand[0],hand[2],hand[4]])
 assert.equal(draw.remaining.length,rest.length-2)
 assert.equal(new Set([...draw.remaining,...draw.hand].map(c=>`${c.rank}:${c.suit}`)).size,52)
 assert.deepEqual(drawPokerHand(draw.remaining,draw.hand,[false,false,false,false,false]).hand,draw.hand)
})

test('lucky cover can open left, right, up and down using the matching card dimension',()=>{
 for(const [dx,dy] of [[-50,0],[50,0],[0,-100],[0,100]]) {
  const offset=luckyDragOffset({x:0,y:0},dx,dy,100,200)
  assert.equal(Math.max(Math.abs(offset.x),Math.abs(offset.y)),50)
  const exit=luckyCoverExit(offset)
  assert.equal(Math.max(Math.abs(exit.x),Math.abs(exit.y)),125)
  assert.equal(Math.sign(exit.x),Math.sign(dx))
  assert.equal(Math.sign(exit.y),Math.sign(dy))
 }
 assert.deepEqual(luckyDragOffset({x:20,y:-10},10,-20,100,200),{x:30,y:-20})
})

test('five of a kind requires four natural suits plus exactly one joker for every rank',()=>{
 for(let rank=2;rank<=14;rank++) {
  const four=[0,1,2,3].map(suit=>({rank,suit}))
  for(const suit of [0,1]) assert.equal(judgeHand([...four,{rank:0,suit}]).name,'五条')
  assert.equal(judgeHand([...four.slice(0,3),{rank:0,suit:0},{rank:0,suit:1}]).name,'四条')
 }
})
test('all winning categories and ace-low straight',()=>{
 const cases: [number[],number[],string][]=[[[10,11,12,13,14],[0,0,0,0,0],'皇家同花顺'],[[2,3,4,5,14],[1,1,1,1,1],'同花顺'],[[7,7,7,7,2],[0,1,2,3,0],'四条'],[[3,3,3,4,4],[0,1,2,0,1],'葫芦'],[[2,5,7,9,13],[0,0,0,0,0],'同花'],[[2,3,4,5,14],[0,1,2,3,0],'顺子'],[[3,3,3,8,9],[0,1,2,0,1],'三条'],[[2,2,4,4,9],[0,1,0,1,2],'两对'],[[11,11,2,4,9],[0,1,0,1,2],'J 以上一对'],[[10,10,2,4,9],[0,1,0,1,2],'未成牌']]
 for(const [r,s,name] of cases)assert.equal(judgeHand(r.map((rank,i)=>({rank,suit:s[i]}))).name,name)
})

test('joker chooses best replacement',()=>{assert.equal(judgeHand([{rank:0,suit:0},...[10,11,12,13].map(rank=>({rank,suit:1}))]).name,'皇家同花顺');assert.equal(judgeHand([{rank:0,suit:0},...[0,1,2].map(suit=>({rank:7,suit})),{rank:2,suit:0}]).name,'四条')})
import { autoHold } from './poker-king.ts'
test('four matching ranks with joker is highest award and all held',()=>{const h=[...[0,1,2,3].map(suit=>({rank:8,suit})),{rank:0,suit:0}];assert.equal(judgeHand(h).multiplier,500);assert.deepEqual(autoHold(h),[true,true,true,true,true])})
test('hold scoring groups only and respect wild joker',()=>{assert.deepEqual(autoHold([{rank:12,suit:0},{rank:12,suit:1},{rank:2,suit:0},{rank:6,suit:0},{rank:9,suit:1}]),[true,true,false,false,false]);assert.deepEqual(autoHold([{rank:0,suit:0},{rank:7,suit:1},{rank:7,suit:0},{rank:2,suit:0},{rank:9,suit:1}]),[true,true,true,false,false])})
import { replacementMask } from './poker-king.ts'
test('replace all when nothing is held, otherwise respect explicit picks or automatic holds',()=>{
 assert.deepEqual(replacementMask([false,false,false,false,false],[false,false,false,false,false]),[true,true,true,true,true])
 assert.deepEqual(replacementMask([true,true,false,false,false],[false,false,false,false,false]),[false,false,true,true,true])
 assert.deepEqual(replacementMask([false,false,false,false,false],[false,true,false,false,false]),[false,true,false,false,false])
 assert.deepEqual(replacementMask([true,true,true,true,true],[false,false,false,false,false]),[false,false,false,false,false])
})

test('two jokers independently form best hand and auto-hold scoring cards',()=>{
 const jokers=[{rank:0,suit:0},{rank:0,suit:1}]
 assert.equal(newDeck().filter(card=>card.rank===0).length,2)
 assert.equal(judgeHand([...jokers,{rank:10,suit:2},{rank:12,suit:2},{rank:14,suit:2}]).name,'皇家同花顺')
 assert.equal(judgeHand([...jokers,{rank:8,suit:0},{rank:8,suit:1},{rank:8,suit:2}]).name,'四条')
 const hand=[...jokers,{rank:7,suit:0},{rank:7,suit:1},{rank:2,suit:2}]
 assert.equal(judgeHand(hand).name,'四条')
 assert.deepEqual(autoHold(hand),[true,true,true,true,false])
})
import { luckyCardAward } from './poker-king.ts'

test('repeated hand evaluation stays correct after an input hand is edited',()=>{
 const hand=[{rank:11,suit:0},{rank:11,suit:1},{rank:2,suit:2},{rank:5,suit:0},{rank:9,suit:3}]
 const original=structuredClone(hand)
 assert.equal(judgeHand(hand).name,'J 以上一对')
 hand[1].rank=3
 assert.equal(judgeHand(hand).name,'未成牌')
 assert.deepEqual(autoHold(original),[true,true,false,false,false])
})
test('six-card bonus selects the best five and only credits the improvement',()=>{
 const h=[{rank:10,suit:1},{rank:11,suit:1},{rank:12,suit:1},{rank:13,suit:1},{rank:2,suit:0}]
 const best=luckyCardAward(h,{rank:14,suit:1},10,0)
 assert.equal(best.name,'皇家同花顺');assert.equal(best.additional,2500)
 const pair=[{rank:12,suit:0},{rank:12,suit:1},{rank:3,suit:0},{rank:7,suit:1},{rank:9,suit:2}]
 assert.equal(luckyCardAward(pair,{rank:2,suit:2},10,10).additional,0)
 assert.equal(luckyCardAward(pair,{rank:12,suit:2},10,10).additional,20)
 assert.equal(luckyCardAward([{rank:8,suit:0},{rank:8,suit:1},{rank:8,suit:2},{rank:8,suit:3},{rank:2,suit:2}],{rank:0,suit:0},1,25).name,'五条')
 assert.equal(luckyCardAward([...pair.slice(0,3),{rank:0,suit:0},{rank:0,suit:1}],{rank:12,suit:2},1,25).name,'四条')
})
