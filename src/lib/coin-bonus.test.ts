import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseBonusKind, makeBonusPlan, bonusPayout, expectedBonusPayout, BONUS_CELLS } from './coin-bonus.ts'

test('bonus expectation matches actual reward plans and remains linear across bets',()=>{
 let seed=17291
 const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}
 for(const mode of ['lucky','gold'] as const){
  const bets=Array(8).fill(1),expected=expectedBonusPayout(mode,bets)
  const separate=Array.from({length:8},(_,option)=>expectedBonusPayout(mode,Array.from({length:8},(_,i)=>i===option?1:0))).reduce((sum,value)=>sum+value,0)
  assert.ok(Math.abs(expected-separate)<1e-9)
  let paid=0
  for(let i=0;i<20000;i++)paid+=bonusPayout(makeBonusPlan(chooseBonusKind(mode,0,random),random),bets)
  assert.ok(Math.abs(paid/20000-expected)<1.2)
 }
})

test('all lucky and gold rewards are available immediately with rarer rewards weighted lower', () => {
  const lucky = Array.from({length:10_000},(_,i)=>chooseBonusKind('lucky',0,()=>i/10_000))
  const gold = Array.from({length:10_000},(_,i)=>chooseBonusKind('gold',0,()=>i/10_000))
  for (const kind of ['free','small-three','small-four','fruit-double','all-bar','five'] as const) assert.equal(lucky.includes(kind),true)
  for (const kind of ['random-lights','big-three','all-fruits','big-four','train','all-stars'] as const) assert.equal(gold.includes(kind),true)
  assert.ok(lucky.filter(kind=>kind==='free').length > lucky.filter(kind=>kind==='five').length)
  assert.ok(gold.filter(kind=>kind==='random-lights').length > gold.filter(kind=>kind==='all-stars').length)
})
test('named jackpots stop on the specified distinct cells', () => {
  assert.deepEqual(makeBonusPlan('small-three').targets,[11,17,23])
  assert.deepEqual(makeBonusPlan('all-bar').targets.map(i=>BONUS_CELLS[i][1]),[25,100,50])
  assert.deepEqual(makeBonusPlan('big-three').targets.map(i=>BONUS_CELLS[i]),[[6,20],[4,20],[5,20]])
  assert.deepEqual(makeBonusPlan('all-fruits').targets,[7,8,10,11,12,16,17,18,22,0,5,6])
  assert.ok(makeBonusPlan('all-fruits').targets.every(index=>[0,1,2,4].includes(BONUS_CELLS[index][0])))
  assert.equal(makeBonusPlan('all-fruits').simultaneous,false)
  assert.equal(makeBonusPlan('big-four').targets.length,4)
  assert.equal(makeBonusPlan('big-four').simultaneous,false)
  const five=makeBonusPlan('five',()=>0)
  assert.equal(new Set(five.targets.map(i=>BONUS_CELLS[i][0])).size,5)
  assert.equal(makeBonusPlan('all-stars').targets.length,24)
  assert.equal(makeBonusPlan('random-lights',()=>0).targets.length,2)
  assert.equal(makeBonusPlan('random-lights',()=>0.99).targets.length,3)
  assert.deepEqual(makeBonusPlan('train',()=>0).targets,[0,1,2])
  assert.deepEqual(makeBonusPlan('train',()=>0.99).targets,[23,0,1,2,3,4,5])
})
test('only wagered symbols pay; fruits alone double; gold has no blanket multiplier', () => {
  assert.equal(bonusPayout(makeBonusPlan('all-bar'),[0,0,0,0,0,0,0,2]),350)
  assert.equal(bonusPayout(makeBonusPlan('big-three'),[0,0,0,0,1,2,3,0]),120)
  assert.equal(bonusPayout(makeBonusPlan('small-three'),[0,1,2,3,0,0,0,0]),12)
  assert.equal(bonusPayout(makeBonusPlan('all-stars'),[1,0,0,0,0,0,0,2]),205)
  const doubled=makeBonusPlan('fruit-double')
  for (const [index,expected] of [[0,20],[1,10],[3,100],[7,40],[15,20],[19,20]]) {
    assert.equal(bonusPayout({...doubled,targets:[index]},Array(8).fill(1)),expected)
  }
  assert.equal(bonusPayout(makeBonusPlan('five'),Array(8).fill(0)),0)
})


test('small four stops on four distinct apples sequentially and pays only apple bets', () => {
  const plan=makeBonusPlan('small-four')
  assert.equal(plan.simultaneous,false)
  assert.deepEqual(plan.targets,[5,10,16,22])
  assert.equal(new Set(plan.targets).size,4)
  assert.ok(plan.targets.every(index=>BONUS_CELLS[index][0]===0))
  assert.equal(bonusPayout(plan,[2,0,0,0,0,0,0,0]),40)
  assert.equal(bonusPayout(plan,[0,3,3,3,3,3,3,3]),0)
})
