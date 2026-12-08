import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {POKEMON,BASES,EVOLUTIONS,catalogNumber,catalogRegion,isDigimon,evolutionLevel,levelRankingForm,captureChance,wildEncounterWeight,rollWildEncounter,newPokeState,applyPokeInput,planBattle,seededRandom} from './poke-arena.ts'

const index=(dex:number)=>POKEMON.findIndex(mon=>mon.dex===dex)
const forms=[90005,90006,90007,90008].map(index)

test('Gabumon has four local forms, three-hit evolutions and stable appended catalog numbers',()=>{
 const lite=JSON.parse(readFileSync(new URL('../../public/poke-arena/lite/data.json',import.meta.url),'utf8'))
 forms.forEach((i,stage)=>{
  assert.equal(i,276+stage)
  assert.equal(catalogNumber(POKEMON[i].dex),`D00${stage+5}`)
  assert.equal(catalogRegion(POKEMON[i].dex),'数码宝贝')
  assert.equal(BASES.includes(i),stage===0)
  assert.equal(evolutionLevel(i),[16,36,55,0][stage])
  if(stage<3)assert.deepEqual(EVOLUTIONS[i],[i+1,3])
  assert.deepEqual(lite.roster[i].slice(0,2),[POKEMON[i].dex,POKEMON[i].name])
  assert.equal(lite.bounds[POKEMON[i].dex].length,6)
  assert.ok(lite.bounds[POKEMON[i].dex][2]>0)
  assert.ok(existsSync(new URL(`../../public/poke-arena/sprites/${POKEMON[i].dex}.png`,import.meta.url)))
 })
 for(const [level,stage] of [[1,0],[16,1],[36,2],[55,3]])assert.equal(levelRankingForm(forms[0],level),forms[stage])
 const battle=planBattle([forms[0]],[0],0,'gabumon',seededRandom(0),-1,{[forms[0]]:55},undefined,{team:[index(129),index(10),index(13)],levels:{}})
 const evolved=battle.events.filter(e=>e.kind==='evolve'&&e.side===0).map(e=>e.units[0][0])
 assert.deepEqual(evolved.map(mon=>mon.index),forms.slice(1))
 assert.deepEqual(evolved.map(mon=>mon.hits),[3,6,9])
})

test('all Digimon are excluded from encounters and every ball, including persisted encounters',()=>{
 for(const mon of POKEMON.filter(p=>isDigimon(p.index))){
  assert.equal(wildEncounterWeight(mon.index),0)
  for(const ball of ['poke-ball','great-ball','ultra-ball','master-ball']){
   assert.equal(captureChance(mon.index,ball,0,'happy'),0)
   const state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state;state.wild=mon.index;state.balls[ball]=1
   assert.throws(()=>applyPokeInput(state,{action:'throw',ball},1,()=>0),/不可捕捉/)
   assert.equal(state.balls[ball],1)
  }
 }
 const random=seededRandom(204)
 for(let n=0;n<20000;n++)assert.ok(!isDigimon(rollWildEncounter(random)))
})

test('catalog regions use species origins, including later evolutions and Hisui',()=>{
 for(const [dex,region] of [[1,'关都'],[151,'关都'],[152,'城都'],[169,'城都'],[252,'丰缘'],[387,'神奥'],[494,'合众'],[650,'卡洛斯'],[722,'阿罗拉'],[810,'伽勒尔'],[899,'洗翠'],[906,'帕底亚']] as const)assert.equal(catalogRegion(dex),region)
 for(const mon of POKEMON)assert.notEqual(catalogRegion(mon.dex),'其他')
})
