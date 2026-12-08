import test from 'node:test'
import assert from 'node:assert/strict'
import { BASES,LEGENDS,planBattle,seededRandom } from './poke-arena.ts'

test('league opponents are drawn from the eligible roster independently of wagers and team strength',()=>{
 const draw=(seed:number,team:number[],bets:number[],levels:Record<string,number>={})=>
  planBattle(team,bets,0,'random-league',seededRandom(seed),-1,levels).events[0].units[1].map(mon=>mon.base)
 const seen=new Set<number>()
 for(let seed=0;seed<1000;seed++){
  const foes=draw(seed,[0,1,2],[0,0,0])
  assert.deepEqual(foes,draw(seed,[2,0,1],[100,100,100],{0:55,1:36,2:20}))
  assert.equal(new Set(foes).size,3)
  assert.ok(foes.every(index=>BASES.includes(index)))
  assert.ok(foes.filter(index=>LEGENDS.includes(index)).length<=1)
  foes.forEach(index=>seen.add(index))
 }
 assert.ok(seen.size>BASES.length*.9)
})
