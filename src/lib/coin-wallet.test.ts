import test from 'node:test'
import assert from 'node:assert/strict'

import { addCoinBalance, calculateCappedCoinReward, combineCoinMultipliers, getCoinRank, setCoinBalance } from './coin-wallet.ts'

test('a blocked storage write leaves the reported balance at the last saved value', () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => '12', setItem: () => { throw new Error('Storage blocked') } } },
  })
  try {
    assert.equal(addCoinBalance(5), 12)
    assert.equal(setCoinBalance(1), 12)
  } finally {
    Reflect.deleteProperty(globalThis, 'window')
  }
})

test('coin ranks cover every balance without gaps', () => {
  const cases = [
    [0, 'bronze', 1],
    [99, 'bronze', 1],
    [100, 'silver', 2],
    [500, 'gold', 3],
    [1_000, 'platinum', 4],
    [2_000, 'diamond', 5],
    [5_000, 'master', 6],
    [10_000, 'king', 8],
    [50_000, 'legend', 10],
    [999_999, 'legend', 10],
  ] as const

  for (const [balance, id, multiplier] of cases) {
    const rank = getCoinRank(balance)
    assert.equal(rank.id, id)
    assert.equal(rank.multiplier, multiplier)
  }
})

test('rank and daily check-in multipliers are added', () => {
  assert.equal(combineCoinMultipliers(1, 1), 2)
  assert.equal(combineCoinMultipliers(8, 3), 11)
  assert.equal(combineCoinMultipliers(10, 7), 17)
})

test('final gameplay rewards stay within the remaining session allowance', () => {
  assert.equal(calculateCappedCoinReward(30, 2, 40), 40)
  assert.equal(calculateCappedCoinReward(5, 20, 5), 5)
  assert.equal(calculateCappedCoinReward(30, 2, 0), 0)
})
