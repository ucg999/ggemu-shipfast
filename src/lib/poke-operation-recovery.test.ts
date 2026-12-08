import test from 'node:test'
import assert from 'node:assert/strict'
import { leagueBets,rejectedPokeOperation } from './poke-operation-recovery.ts'
import { planBattle } from './poke-arena.ts'

test('capture battles never overwrite three league wagers, including after reload',()=>{
  const league=planBattle([0,1,2],[10,50,100],0,'league',()=>0.5)
  assert.deepEqual(leagueBets(league),[10,50,100])
  const capture={...league,capture:true,stakes:[0]}
  assert.equal(leagueBets(capture),undefined)
  assert.equal(leagueBets({...league,stakes:[0]}),undefined)
  assert.equal(leagueBets({...league,stakes:[0,0,101]}),undefined)
  assert.equal(leagueBets(null),undefined)
})

test('only confirmed rejections release the pending journal, never uncertain failures',()=>{
  assert.equal(rejectedPokeOperation(400,{operationRejected:true,error:'每只宠物押币范围为0—100'}),true)
  assert.equal(rejectedPokeOperation(400,{error:'会员游戏币不足'}),true)
  assert.equal(rejectedPokeOperation(400,{error:'数据库暂时不可用'}),false)
  assert.equal(rejectedPokeOperation(500,{operationRejected:true}),false)
  assert.equal(rejectedPokeOperation(401,{error:'请先登录'}),false)
})
