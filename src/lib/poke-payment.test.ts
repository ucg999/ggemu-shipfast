import test from 'node:test'
import assert from 'node:assert/strict'
import { pokeBrowserContribution } from './poke-payment.ts'

test('member coins are spent first and browser coins cover only the shortfall',()=>{
 assert.equal(pokeBrowserContribution(150,200,1000),0)
 assert.equal(pokeBrowserContribution(150,150,1000),0)
 assert.equal(pokeBrowserContribution(150,100,1000),50)
 assert.equal(pokeBrowserContribution(150,0,150),150)
 assert.equal(pokeBrowserContribution(0,0,0),0)
 assert.throws(()=>pokeBrowserContribution(150,100,49),/游戏币不足/)
 for(const value of [-1,.5,NaN,Infinity])assert.throws(()=>pokeBrowserContribution(value,100,100),/数量无效/)
})
