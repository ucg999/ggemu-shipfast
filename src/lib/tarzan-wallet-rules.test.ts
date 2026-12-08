import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tarzanDepositAmount} from './tarzan-wallet-rules.ts'
test('Tarzan deposits at most 100 coins and preserves the 1:1 rate',()=>{
 for(const [balance,amount]of [[1000,100],[100,100],[99,99],[38,38],[5,5]])assert.equal(tarzanDepositAmount(balance),amount)
})
test('Tarzan rejects insufficient and malformed balances without charging',()=>{
 for(const balance of [0,1,4,-1,NaN,Infinity,38.5])assert.throws(()=>tarzanDepositAmount(balance))
})
