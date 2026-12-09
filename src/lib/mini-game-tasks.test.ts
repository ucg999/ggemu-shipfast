import assert from 'node:assert/strict'
import test, {afterEach} from 'node:test'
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
  try { await getMemberSession({reuseRecent:false}) } finally { globalThis.fetch = fetch }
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

afterEach(()=>setTestMember(false))
test('guest sign-in is unavailable, rewards remain streak times ten, and daily reset preserves favorites',async()=>{const {values}=storage();await setTestMember(false);assert.equal(miniTaskDay(Date.UTC(2026,10,28,15,59)),'2026-11-28');assert.equal(miniTaskDay(Date.UTC(2026,10,28,16)),'2026-11-29');await assert.rejects(claimMiniReward('signin'),/登录/);assert.equal(miniCheckinReward(7),70);assert.equal(miniCheckinReward(30),300);await toggleMiniFavorite('one');const state=readMiniTasks();state.day=miniTaskDay(Date.now()-86400000);values.set(MINI_TASK_KEY,JSON.stringify({state}));assert.deepEqual(readMiniTasks().favorites,['one']);assert.equal(readMiniTasks().played.length,0);assert.equal(hasMiniReward(readMiniTasks(),false),false)})

test('blocked wallet write recovers once without losing the old wallet', async () => {
  const store = storage()
  await toggleMiniFavorite('one')
  store.fail(key => key === COIN_BALANCE_STORAGE_KEY)
  await assert.rejects(claimMiniReward('favorite'), /blocked/)
  assert.equal(readCoinBalance(), 0)
  store.fail()
  await recoverMiniTasks()
  assert.equal(readCoinBalance(), 10)
  assert.equal(await claimMiniReward('favorite'), 0)
})

test('finalization failure recovers a paid reward without paying it again', async () => {
  const store = storage()
  await toggleMiniFavorite('one')
  store.fail((key, value) => key === MINI_TASK_KEY && !JSON.parse(value).pending)
  await assert.rejects(claimMiniReward('favorite'), /blocked/)
  assert.equal(readCoinBalance(), 10)
  store.fail()
  await recoverMiniTasks()
  assert.equal(await claimMiniReward('favorite'), 0)
  assert.equal(readCoinBalance(), 10)
})

test('ambiguous pending reward never overwrites other coins or duplicates payment', async () => {
  const store = storage()
  await toggleMiniFavorite('one')
  store.fail((key, value) => key === MINI_TASK_KEY && !JSON.parse(value).pending)
  await assert.rejects(claimMiniReward('favorite'))
  store.fail()
  store.values.set(COIN_BALANCE_STORAGE_KEY, '15')
  await assert.rejects(recoverMiniTasks(), /核对/)
  assert.equal(readCoinBalance(), 15)
})


test('guests have no sign-in reward dot while other completed tasks remain claimable',async()=>{storage();await setTestMember(false);assert(!hasMiniReward(readMiniTasks(),false));await toggleMiniFavorite('one');assert(hasMiniReward(readMiniTasks(),false));await claimMiniReward('favorite');assert(!hasMiniReward(readMiniTasks(),false));assert(hasMiniReward(readMiniTasks(),true))})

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

