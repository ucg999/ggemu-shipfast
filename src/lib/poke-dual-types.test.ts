import test from 'node:test'
import assert from 'node:assert/strict'
import { damageMultiplier,matchupHint,POKEMON,TYPES,TYPE_NAMES,TYPE_MATCHUPS } from './poke-arena.ts'

const index=(dex:number)=>{
  const result=POKEMON.findIndex(mon=>mon.dex===dex)
  assert.ok(result>=0)
  return result
}

test('both defensive types contribute, double weaknesses double the existing weakness bonus',()=>{
  assert.equal(damageMultiplier('电',index(7)),1.5)
  assert.equal(damageMultiplier('电',index(130)),3)
  assert.equal(damageMultiplier('岩石',index(6)),3)
  assert.equal(damageMultiplier('火',index(46)),3)
  assert.equal(damageMultiplier('草',index(74)),3)
  assert.equal(damageMultiplier('水',index(6)),1.5)
  assert.equal(damageMultiplier('冰',index(6)),1)
  assert.equal(damageMultiplier('火',index(130)),.75)
  assert.equal(damageMultiplier('电',index(74)),0)
  assert.equal(damageMultiplier('地面',index(6)),0)
  assert.equal(damageMultiplier('电',index(16)),1.5)
  assert.equal(matchupHint(index(25),index(130)).kind,'strong')
})

test('every roster form follows its actual type chart without adding flight ability as another type',()=>{
  for(const mon of POKEMON)for(const attack of TYPE_NAMES){
    const types=[...new Set(TYPES[mon.dex]??[mon.type])]
    const product=types.reduce((value,defense)=>value*TYPE_MATCHUPS[attack][defense],1)
    const expected=product===0?0:product>1?1.5*product/2:product<1?.75*product/.5:1
    assert.equal(damageMultiplier(attack,mon.index),expected,`${mon.name} / ${attack}`)
  }
})
