import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPokeInput,captureChance,captureRarity,isTailedBeast,LEGENDS,newPokeState,POKEMON,upgradePokeState } from './poke-arena.ts'

test('moods adjust the next throw, survive saving, and never override ball restrictions or caps',()=>{
 for(const wild of [0,...LEGENDS.filter(index=>!isTailedBeast(index))]){
  const ball=LEGENDS.includes(wild)?'master-ball':'poke-ball'
  const neutral=captureChance(wild,ball,.5)
  assert.ok(captureChance(wild,ball,.5,'angry')<neutral)
  assert.ok(captureChance(wild,ball,.5,'happy')>neutral)
  for(const mood of ['angry','happy'] as const){
   if(LEGENDS.includes(wild)){
    assert.equal(captureChance(wild,'ultra-ball',.1,mood),0)
    assert.ok(captureChance(wild,ball,0,mood)<=(captureRarity(wild)==='传说'?.1:.2))
   }else assert.equal(captureChance(wild,'master-ball',1,mood),0)
  }
 }
 const base=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 assert.ok(captureChance(0,'ultra-ball',0,'angry')<captureChance(0,'ultra-ball',0))
 base.wild=0;base.balls['poke-ball']=5;base.wildEncounter={hp:POKEMON[0].hp,fought:false}
 for(const mood of ['angry','happy'] as const){
  let rolls=0
  const first=applyPokeInput(base,{action:'throw',ball:'poke-ball'},0,()=>++rolls<3?.999:mood==='angry'?.25:.75).state
  assert.equal(first.wildEncounter?.mood,mood)
  const saved=upgradePokeState(JSON.parse(JSON.stringify(first)))
  const threshold=captureChance(0,'poke-ball',1)
  rolls=0
  const next=applyPokeInput(saved,{action:'throw',ball:'poke-ball'},1,()=>++rolls===1?threshold:.999).state
  assert.equal(next.wild===null,mood==='happy')
 }
})
