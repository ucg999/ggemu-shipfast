import assert from 'node:assert/strict'
import test from 'node:test'
import { getMemberSession } from './member-client.ts'
import { COIN_BALANCE_STORAGE_KEY, readCoinBalance } from './coin-wallet.ts'
import { MINI_TASK_KEY, miniCheckinReward, hasMiniReward, markMiniRandomGame, recordMiniRandomTime, RANDOM_TASK_TARGET_MS, claimMiniReward, miniTaskDay, readMiniTasks, recordMiniTaskPlay, recoverMiniTasks, toggleMiniFavorite } from './mini-game-tasks.ts'

function storage() {
  const values = new Map<string, string>()
  let failure: ((key: string, value: string) => boolean) | undefined
  const store = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { if (failure?.(key, value)) throw Error('Storage blocked'); values.set(key, value) } }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => values.get('session:' + key) ?? null, setItem: (key: string, value: string) => values.set('session:' + key, value) } })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: store, dispatchEvent() {} } })
  return { values, fail: (condition?: typeof failure) => { failure = condition } }
}

async function setTestMember(loggedIn: boolean) {
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement: { dataset: {} } } })
  const fetch = globalThis.fetch
  globalThis.fetch = async () => Response.json({ member: loggedIn ? {
    id: '1', username: 'player', displayName: 'Player', coinBalance: 0, playerNumber: 1, needsNickname: false,
  } : null })
  try { await getMemberSession() } finally { globalThis.fetch = fetch }
}

test('incomplete tasks cannot claim; distinct play and favorites persist with once-only rewards', async (t) => {
  storage()
  t.after(() => setTestMember(false))
  await assert.rejects(claimMiniReward('start'), /完成任务/)
  await assert.rejects(claimMiniReward('login'), /登录/)
  await recordMiniTaskPlay('one'); await recordMiniTaskPlay('one')
  assert.deepEqual(readMiniTasks().played, ['one'])
  await assert.rejects(claimMiniReward('start'), /完成任务/)
  await setTestMember(true)
  assert.equal(await claimMiniReward('start'), 10)
  assert.equal(await claimMiniReward('start'), 0)
  await recordMiniTaskPlay('two'); await recordMiniTaskPlay('three')
  assert.equal(await claimMiniReward('three'), 20)
  await toggleMiniFavorite('one'); await toggleMiniFavorite('one')
  assert(readMiniTasks().favoriteToday)
  assert.equal(await claimMiniReward('favorite'), 10)
  assert.equal(readCoinBalance(), 40)
})

test('sign-in pays 100 from day seven onward, Beijing daily reset preserves favorites', async () => {
  const { values } = storage()
  assert.equal(miniTaskDay(Date.UTC(2026, 10, 28, 15, 59)), '2026-11-28')
  assert.equal(miniTaskDay(Date.UTC(2026, 10, 28, 16, 0)), '2026-11-29')
  await toggleMiniFavorite('one')
  for (let day = 1; day <= 9; day++) {
    const state = readMiniTasks()
    state.day = miniTaskDay(Date.now() - 86400000)
    state.lastCheckin = state.day; state.streak = day - 1
    values.set(MINI_TASK_KEY, JSON.stringify({ state }))
    assert.equal(await claimMiniReward('signin'), [10, 20, 30, 40, 50, 60, 100, 100, 100][day - 1])
    assert.equal(await claimMiniReward('signin'), 0)
    assert.deepEqual(readMiniTasks().favorites, ['one'])
    assert.equal(readMiniTasks().played.length, 0)
  }
  assert.equal(readCoinBalance(), 510)
  assert.equal(miniCheckinReward(30), 100)
})

test('blocked wallet write recovers once without losing the old wallet', async () => {
  const store = storage()
  store.fail(key => key === COIN_BALANCE_STORAGE_KEY)
  await assert.rejects(claimMiniReward('signin'), /blocked/)
  assert.equal(readCoinBalance(), 0)
  store.fail()
  await recoverMiniTasks()
  assert.equal(readCoinBalance(), 10)
  assert.equal(await claimMiniReward('signin'), 0)
})

test('finalization failure recovers a paid reward without paying it again', async () => {
  const store = storage()
  store.fail((key, value) => key === MINI_TASK_KEY && !JSON.parse(value).pending)
  await assert.rejects(claimMiniReward('signin'), /blocked/)
  assert.equal(readCoinBalance(), 10)
  store.fail()
  await recoverMiniTasks()
  assert.equal(await claimMiniReward('signin'), 0)
  assert.equal(readCoinBalance(), 10)
})

test('ambiguous pending reward never overwrites other coins or duplicates payment', async () => {
  const store = storage()
  store.fail((key, value) => key === MINI_TASK_KEY && !JSON.parse(value).pending)
  await assert.rejects(claimMiniReward('signin'))
  store.fail()
  store.values.set(COIN_BALANCE_STORAGE_KEY, '15')
  await assert.rejects(recoverMiniTasks(), /核对/)
  assert.equal(readCoinBalance(), 15)
})


test('red-dot eligibility clears when all currently completed rewards are claimed', async () => {
  storage()
  assert(hasMiniReward(readMiniTasks(), false))
  await claimMiniReward('signin')
  assert(!hasMiniReward(readMiniTasks(), false))
  await toggleMiniFavorite('one')
  assert(hasMiniReward(readMiniTasks(), false))
  await claimMiniReward('favorite')
  assert(!hasMiniReward(readMiniTasks(), false))
  assert(hasMiniReward(readMiniTasks(), true))
})

test('random play requires selection, merges overlaps and pays 100 per 30 minutes five times daily', async (t) => {
  storage()
  t.after(() => setTestMember(false))
  const start = Date.now(), target = RANDOM_TASK_TARGET_MS, day = miniTaskDay()
  await recordMiniRandomTime('game', target, day, start, start + target)
  assert.equal(readMiniTasks().randomMs, undefined)
  markMiniRandomGame('game')
  await recordMiniRandomTime('other', target, day, start, start + target)
  assert.equal(readMiniTasks().randomMs, undefined)
  await recordMiniRandomTime('game', target - 1000, day, start, start + target - 1000)
  await assert.rejects(claimMiniReward('random'), /完成任务/)
  await recordMiniRandomTime('game', 1000, day, start + target - 1000, start + target)
  await recordMiniRandomTime('game', target, day, start, start + target)
  assert.equal(readMiniTasks().randomMs, target)
  await assert.rejects(claimMiniReward('random'), /完成任务/)
  await setTestMember(true)
  for (let round = 1; round <= 5; round++) {
    if (round > 1) await recordMiniRandomTime('game', target, day, start + (round - 1) * target, start + round * target)
    assert.equal(await claimMiniReward('random'), 100)
    assert.equal(readMiniTasks().randomClaims, round)
    if (round < 5) await assert.rejects(claimMiniReward('random'), /完成任务/)
  }
  assert.equal(await claimMiniReward('random'), 0)
  assert.equal(readCoinBalance(), 500)
  assert.equal(readMiniTasks().randomMs, 5 * target)
})
