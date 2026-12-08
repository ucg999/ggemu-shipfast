import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unseenJackpotAwards } from './coin-jackpot-awards.ts'

test('lost-response retries and repeated receipt IDs celebrate only once',()=>{
  const awards=[{roundId:'a',coins:101},{roundId:'a',coins:101}]
  const first=unseenJackpotAwards(awards,[])
  assert.equal(first.coins,101)
  assert.equal(unseenJackpotAwards(awards,first.seen).coins,0)
  assert.equal(unseenJackpotAwards([{roundId:'b',coins:101}],first.seen).coins,101)
})
