import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {POKEMON,BASES,EVOLUTIONS,evolutionLevel,catalogNumber,captureLineage,captureChance,levelRankingForm,newPokeState,applyPokeInput,planBattle,seededRandom,upgradePokeState} from './poke-arena.ts'

const forms=[90001,90002,90003,90004].map(dex=>POKEMON.findIndex(mon=>mon.dex===dex))

test('Agumon has a complete four-stage lineage, local assets and a distinct catalog namespace',()=>{
 const lite=JSON.parse(readFileSync(new URL('../../public/poke-arena/lite/data.json',import.meta.url),'utf8'))
 forms.forEach((index,stage)=>{
  assert.ok(index>=272)
  assert.equal(catalogNumber(POKEMON[index].dex),`D00${stage+1}`)
  assert.equal(captureLineage(index)?.base,forms[0])
  assert.equal(captureLineage(index)?.stage,stage)
  assert.equal(BASES.includes(index),stage===0)
  assert.equal(evolutionLevel(index),[16,36,55,0][stage])
  if(stage<3)assert.deepEqual(EVOLUTIONS[index],[forms[stage+1],3])
  assert.deepEqual(lite.roster[index].slice(0,2),[POKEMON[index].dex,POKEMON[index].name])
  assert.ok(existsSync(new URL(`../../public/poke-arena/sprites/${POKEMON[index].dex}.png`,import.meta.url)))
 })
 for(const [level,stage] of [[1,0],[16,1],[36,2],[55,3]])assert.equal(levelRankingForm(forms[0],level),forms[stage])
 assert.equal(catalogNumber(1),'0001')
})

test('Agumon evolves after three hits per stage, and starts a fresh battle in its base form',()=>{
 const index=(dex:number)=>POKEMON.findIndex(mon=>mon.dex===dex)
 const battle=planBattle([forms[0]],[0],0,'agumon',seededRandom(0),-1,{[forms[0]]:55},undefined,{team:[index(129),index(10),index(13)],levels:{}})
 const evolved=battle.events.filter(event=>event.kind==='evolve'&&event.side===0).map(event=>event.units[0][0])
 assert.deepEqual(evolved.map(mon=>mon.index),forms.slice(1))
 assert.deepEqual(evolved.map(mon=>mon.hits),[3,6,9])
 assert.equal(battle.events[0].units[0][0].index,forms[0])
})

test('WarGreymon has competitive final-form damage while Water opponents remain a counter',()=>{
 const war=forms[3]
 const sample=(dex:number)=>{
  const foe=POKEMON.findIndex(mon=>mon.dex===dex)
  let wins=0
  for(let seed=0;seed<200;seed++)for(const side of [0,1]){
   const own=side?foe:war,enemy=side?war:foe
   const battle=planBattle([own],[0],0,'balance',seededRandom(seed),-1,{},undefined,{team:[enemy],levels:{}})
   wins+=Number(side?!battle.won:battle.won)
  }
  return wins/400
 }
 assert.ok(sample(9)<.45)
 const charizard=sample(6)
 assert.ok(charizard>.35&&charizard<.7)
 assert.ok(sample(150)<.86)
})

test('the Agumon lineage can reach its ultimate form and compete when starting in base form',()=>{
 const agumon=forms[0],charmander=POKEMON.findIndex(mon=>mon.dex===4)
 let wins=0,ultimate=0
 const levels={[agumon]:55,[charmander]:55}
 for(let seed=0;seed<300;seed++)for(const side of [0,1]){
  const own=side?charmander:agumon,enemy=side?agumon:charmander
  const battle=planBattle([own],[0],0,'lineage-balance',seededRandom(seed),-1,levels,undefined,{team:[enemy],levels})
  assert.equal(battle.events[0].units[side?1:0][0].index,agumon)
  wins+=Number(side?!battle.won:battle.won)
  ultimate+=Number(battle.events.some(event=>event.kind==='evolve'&&event.side===(side?1:0)&&event.units[event.side][0].index===forms[3]))
 }
 assert.ok(wins/600>.45&&wins/600<.65)
 assert.ok(ultimate/600>.75)
})
