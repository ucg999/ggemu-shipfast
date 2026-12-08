import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newPokerDealDeck, pokerDealWeight } from './poker-deal-odds.ts'
import { drawPokerHand, PAYOUTS } from './poker-king.ts'

test('controlled dealing keeps both jokers and a complete unique deck with bounded work',()=>{
  let calls=0
  const deck=newPokerDealDeck(()=>{calls++;return .5})
  assert.equal(deck.length,54)
  assert.equal(new Set(deck.map(card=>`${card.rank}:${card.suit}`)).size,54)
  assert.equal(deck.filter(card=>card.rank===0).length,2)
  assert.ok(calls<=8*54)
  const initial=drawPokerHand(deck,[],Array(5).fill(true))
  const changing=[false,true,false,true,false]
  const final=drawPokerHand(initial.remaining,initial.hand,changing)
  assert.deepEqual(final.hand.filter((_,i)=>!changing[i]),initial.hand.filter((_,i)=>!changing[i]))
  assert.deepEqual(final.hand.filter((_,i)=>changing[i]),initial.remaining.slice(-2).reverse())
})

test('all paying hands remain possible and the displayed reward table is unchanged',()=>{
  assert.equal(pokerDealWeight(0),1)
  for(const hand of PAYOUTS)assert.ok(pokerDealWeight(hand.multiplier)>0&&pokerDealWeight(hand.multiplier)<1)
  assert.equal(PAYOUTS.find(hand=>hand.name==='五条')?.multiplier,500)
  assert.equal(PAYOUTS.find(hand=>hand.name==='葫芦')?.multiplier,9)
})
