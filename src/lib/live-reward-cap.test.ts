import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

test('live viewing awards exactly one coin per complete minute without multipliers or duplicate exit rewards', () => {
  const source = fs.readFileSync('src/routes/$locale.live.tsx', 'utf8')
  const collector = source.match(/const collectDueLiveCoins = useCallback\(\(\) => \{([\s\S]*?)\n  \}, \[\]\)/)![1]
  const award = source.match(/function addStoredLiveCoins\(amount: number\) \{([\s\S]*?)\n\}/)![1]
  let clock = 0, wallet = 0
  const context: any = { LIVE_COIN_INTERVAL_MS: 60000, Date: { now: () => clock },
    watchStartedAtRef: { current: 0 }, awardedCoinsRef: { current: 0 }, sessionCoinsRef: { current: 0 },
    readCoinBalance: () => wallet, addCoinBalance: (amount: number) => wallet = Math.min(999999, wallet + amount),
    addCoinReward: () => { throw Error('Live viewing must never use member multipliers') } }
  vm.runInNewContext('function addStoredLiveCoins(amount) {' + award + '\n}\nglobalThis.collect = () => {' + collector + '\n}', context)
  clock = 59999; context.collect(); assert.equal(wallet, 0)
  clock = 60000; context.collect(); assert.equal(wallet, 1)
  context.collect(); assert.equal(wallet, 1)
  clock = 180000; context.collect(); assert.equal(wallet, 3)
  clock = 3600000; context.collect(); assert.equal(wallet, 60)
  context.collect(); assert.equal(wallet, 60)
  wallet = 999999; clock += 60000; context.collect(); assert.equal(wallet, 999999)
  assert.equal(context.sessionCoinsRef.current, 60)
  assert.doesNotMatch(source, /\baddCoinReward\b/)
})
