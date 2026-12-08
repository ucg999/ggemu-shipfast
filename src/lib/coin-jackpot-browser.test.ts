import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planBrowserJackpotAwards } from './coin-jackpot-browser.ts'

test('guest prizes credit once across retries and retain overflow until wallet space is available',()=>{
 const awards=[{roundId:'a',coins:101},{roundId:'a',coins:101}]
 const first=planBrowserJackpotAwards(awards,{},1000)
 assert.equal(first.credited,101)
 assert.equal(planBrowserJackpotAwards(awards,first.pending,1000).credited,0)
 const capped=planBrowserJackpotAwards([{roundId:'b',coins:101}],first.pending,5)
 assert.equal(capped.credited,5);assert.equal(capped.pending.b,96)
 const retry=planBrowserJackpotAwards([{roundId:'b',coins:101}],capped.pending,1000)
 assert.equal(retry.credited,96)
 assert.equal(planBrowserJackpotAwards(awards,retry.pending,1000).credited,0)
})
