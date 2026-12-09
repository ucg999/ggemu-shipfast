import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { randomUUID } from 'node:crypto'
import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games.ts'
import { isCoinPlaytimeSource, getWantedGameSurface } from './wanted-activity.ts'
import { playtimeUploadDue } from '../../public/shared/playtime-policy.js'
import { createCoinPlaytimeActivity } from '../../public/shared/coin-game-playtime.js'

const source = (name: string) => fs.readFileSync(new URL('../../public/shared/' + name, import.meta.url), 'utf8')
const strip = (text: string) => text.replace(/^import .*;\r?\n/gm, '').replace(/export function /g, 'function ')
const settle = async () => { for (let n = 0; n < 100; n++) await Promise.resolve() }

function harness(options: { path?: string; storage?: any; member?: string | null; playing?: boolean } = {}) {
  let now = 1796252400000, member = options.member === undefined ? 'member-a' : options.member
  let playing = options.playing ?? true, focused = true, ok = true, hanging = false, timerId = 0, pads: any[] = []
  const data = options.storage ?? {}
  if (!data.getItem) Object.defineProperties(data, {
    getItem: { value: (key: string) => data[key] ?? null }, setItem: { value: (key: string, value: string) => { data[key] = value } },
    removeItem: { value: (key: string) => { delete data[key] } },
  })
  const eventTarget = () => {
    const listeners = new Map<string, Set<Function>>()
    return {
      addEventListener(name: string, fn: Function) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(fn) },
      removeEventListener(name: string, fn: Function) { listeners.get(name)?.delete(fn) },
      emit(name: string, event: any = {}) { for (const fn of listeners.get(name) ?? []) fn(event) },
    }
  }
  const inner = eventTarget()
  const document = { ...eventTarget(), hidden: false, hasFocus: () => focused, querySelector: () => null, querySelectorAll: () => [{ contentDocument: inner }] }
  const window = eventTarget()
  const timers = new Map<number, { fn: Function; delay: number; next: number; once?: boolean }>()
  const requests: Array<{ url: string; body: any }> = []
  const context = vm.createContext({
    playtimeUploadDue: (row) => playtimeUploadDue(row, now), window, document, location: { pathname: options.path ?? '/arcade-sdmg2p/index.html' }, localStorage: data,
    crypto: { randomUUID }, AbortController, navigator: { getGamepads: () => pads, locks: { request: async (_name: string, fn: Function) => fn() } },
    Date: class extends Date { static now() { return now } }, getPlaying: () => playing,
    setInterval(fn: Function, delay: number) { const id = ++timerId; timers.set(id, { fn, delay, next: now + delay }); return id },
    setTimeout(fn: Function, delay: number) { const id = ++timerId; timers.set(id, { fn, delay, next: now + delay, once: true }); return id },
    clearInterval(id: number) { timers.delete(id) },
    clearTimeout(id: number) { timers.delete(id) },
    fetch: async (url: string, opts: any) => {
      if (!opts?.method) return { ok: true, json: async () => ({ member: member ? { id: member } : null, serverNow: now }) }
      requests.push({ url, body: JSON.parse(opts.body) })
      if (hanging && url === '/api/coin-playtime-rankings') return new Promise((_resolve, reject) => opts.signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true }))
      return { ok, status: ok ? 200 : 503, json: async () => ({ accepted: true }) }
    },
  })
  vm.runInContext(strip(source('coin-game-playtime.js')), context)
  const loadMember = () => vm.runInContext(strip(source('member-static-playtime.js')) + '\nstartMemberGameplayClock(getPlaying);', context)
  const advance = async (count = 1) => {
    for (let i = 0; i < count; i++) {
      now += 2000
      for (const [id, timer] of [...timers]) if (now >= timer.next) { if (timer.once) timers.delete(id); else timer.next += timer.delay; timer.fn() }
      await settle()
    }
  }
  return { context, data, document, window, inner, requests, loadMember, advance, now: () => now,
    setMember(value: string | null) { member = value; window.emit('ucg-member-access-changed', { detail: value ? { id: value } : null }) },
    setPlaying(value: boolean) { playing = value }, setFocused(value: boolean) { focused = value }, setOk(value: boolean) { ok = value },
    setHanging(value: boolean) { hanging = value },
    setPads(value: any[]) { pads = value },
    input() { document.emit('pointerdown', { type: 'pointerdown', isTrusted: true }) }, coinPosts: () => requests.filter(row => row.url === '/api/coin-playtime-rankings'),
  }
}

test('all 22 catalog games have an independent scope and are excluded from wanted surfaces', () => {
  const h = harness()
  for (const game of COIN_ENTERTAINMENT_GAMES) {
    const path = 'path' in game ? game.path : '/zh-CN/' + game.route
    assert.equal(vm.runInContext(`getCoinPlaytimeGameId(${JSON.stringify(path)})`, h.context), game.id)
    assert.equal(isCoinPlaytimeSource(null, path), true)
    assert.equal(isCoinPlaytimeSource(game.id), true)
    if ('route' in game) assert.equal(getWantedGameSurface(path, ''), null)
  }
  for (const path of ['/zh-CN/mahjong', '/arcade-online/dino/index.html', '/fc', '/gba', '/arcade-sdmg2p/help.html']) {
    assert.equal(vm.runInContext(`getCoinPlaytimeGameId(${JSON.stringify(path)})`, h.context), null)
    assert.equal(isCoinPlaytimeSource(null, path), false)
  }
  assert.equal(getWantedGameSurface('/gba', '?cartridge=kirby'), 'gba')
})

test('coin clock uploads every ten minutes while account checkpoints sync during play', async () => {
  const h = harness(); h.loadMember(); await settle()
  for (let i = 0; i < 299; i++) { h.input(); await h.advance() }
  assert.equal(h.coinPosts().length, 0)
  assert.ok(h.requests.some(r => r.url === '/api/member-playtime'))
  h.input(); await h.advance()
  assert.ok(h.coinPosts().length > 1)
  assert.equal(h.coinPosts()[0].body.gameId, 'coin-sdmg2p')
  assert.equal(h.coinPosts()[0].body.memberId, 'member-a')
  assert.ok(h.coinPosts().every(r => r.body.intervals.reduce((n: number, interval: any) => n + interval.end - interval.start, 0) <= 300_000))
  assert.equal(h.requests.filter(r => r.url === '/api/wanted').length, 0)
  h.window.emit('pagehide'); h.window.emit('ucg999-coin-playtime-sync'); await settle()
  assert.equal(h.coinPosts().flatMap(r => r.body.intervals).reduce((n: number, r: any) => n + r.end - r.start, 0), 598_000)
  assert.ok(h.requests.some(r => r.url === '/api/member-playtime'))
})

test('guests do not rank; logged-in idle, background and paused game pages count presence', async () => {
  for (const mode of ['guest', 'hidden', 'unfocused', 'paused', 'idle']) {
    const h = harness({ member: mode === 'guest' ? null : 'member-a', playing: mode !== 'paused' })
    h.loadMember(); await settle()
    if (mode !== 'idle') h.input()
    if (mode === 'hidden') h.document.hidden = true
    if (mode === 'unfocused') h.setFocused(false)
    await h.advance(35); h.window.emit('pagehide'); h.window.emit('ucg999-coin-playtime-sync'); await settle()
    assert.equal(h.coinPosts().length > 0, mode !== 'guest', mode)
  }
})

test('the activity window accepts real presses only and gamepad movement requires an established changed state', () => {
  const clock = createCoinPlaytimeActivity()
  for (const event of [
    { type: 'pointermove', isTrusted: true }, { type: 'pointerdown', isTrusted: false },
    { type: 'keydown', isTrusted: true, repeat: true }, { type: 'click', isTrusted: true },
  ]) assert.equal(clock.input(event, 1000), false)
  assert.equal(clock.sample([], 1000), false)
  assert.equal(clock.input({ type: 'touchstart', isTrusted: true }, 1000), true)
  assert.equal(clock.sample([], 121000), true)
  assert.equal(clock.sample([], 121001), false)
  clock.reset()
  const pad = (pressed: boolean, axis = 0) => [{ index: 0, id: 'pad-a', connected: true, buttons: [{ pressed }], axes: [axis] }]
  assert.equal(clock.sample(pad(true), 130000), false, 'connecting an already-held pad is not a new press')
  assert.equal(clock.sample(pad(false), 132000), false, 'release alone does not renew time')
  assert.equal(clock.sample(pad(true), 134000), true)
  assert.equal(clock.sample(pad(true), 254001), false, 'a steady held button expires')
  assert.equal(clock.sample(pad(true, .2), 256000), false, 'small analog jitter cannot renew time')
  assert.equal(clock.sample(pad(true, .6), 258000), true)
  clock.reset()
  assert.equal(clock.sample(pad(true, -.7), 260000), false, 'background changes only establish a new baseline')
  assert.equal(clock.sample(pad(false, 0), 262000), false)
  assert.equal(clock.sample(pad(false, -.7), 264000), true)
  clock.reset()
  clock.sample([], 270000)
  assert.equal(clock.sample(pad(true), 272000), false, 'reconnected held controls are not fresh input')
})

test('automatic play continues beyond two minutes without new input', async () => {
  const h = harness(); h.loadMember(); await settle(); h.input()
  for (let i = 0; i < 100; i++) {
    h.document.emit('pointermove', { type: 'pointermove', isTrusted: true })
    h.document.emit('keydown', { type: 'keydown', isTrusted: true, repeat: true })
    h.document.emit('pointerdown', { type: 'pointerdown', isTrusted: false })
    await h.advance()
  }
  h.window.emit('ucg999-coin-playtime-sync'); await settle()
  const duration = () => h.coinPosts().flatMap(row => row.body.intervals).reduce((sum, row) => sum + row.end - row.start, 0)
  assert.equal(duration(), 198000)
  h.input(); await h.advance(10); h.window.emit('ucg999-coin-playtime-sync'); await settle()
  assert.equal(duration(), 218000, 'new input does not change continuous presence')
})

test('pause, background and lost focus do not interrupt coin presence', async () => {
  for (const mode of ['paused', 'hidden', 'unfocused']) {
    const h = harness(); h.loadMember(); await settle(); h.input(); await h.advance(10)
    if (mode === 'paused') h.setPlaying(false)
    if (mode === 'hidden') h.document.hidden = true
    if (mode === 'unfocused') h.setFocused(false)
    await h.advance()
    h.setPlaying(true); h.document.hidden = false; h.setFocused(true)
    await h.advance(10); h.window.emit('ucg999-coin-playtime-sync'); await settle()
    assert.equal(h.coinPosts().flatMap(row => row.body.intervals).reduce((sum, row) => sum + row.end - row.start, 0), 40000, mode)
    h.input(); await h.advance(3); h.window.emit('ucg999-coin-playtime-sync'); await settle()
    assert.equal(h.coinPosts().flatMap(row => row.body.intervals).reduce((sum, row) => sum + row.end - row.start, 0), 46000, mode)
  }
})

test('static coin timers do not require gamepad input', async () => {
  const h = harness(), pad = { index: 0, id: 'pad-a', buttons: [{ pressed: true }], axes: [0] }
  h.setPads([pad]); h.loadMember(); await settle(); await h.advance(10)
  h.window.emit('ucg999-coin-playtime-sync'); await settle()
  assert.ok(h.coinPosts().length > 0)
  pad.buttons[0].pressed = false; await h.advance()
  pad.buttons[0].pressed = true; await h.advance(75)
  h.window.emit('ucg999-coin-playtime-sync'); await settle()
  assert.equal(h.coinPosts().flatMap(row => row.body.intervals).reduce((sum, row) => sum + row.end - row.start, 0), 170000)
})

test('HTML5 pages count presence while ready and while spinning', async () => {
  const h = harness({ path: '/mahjong-ways/index.html', playing: false }); h.loadMember(); await settle()
  h.inner.emit('pointerdown', { type: 'pointerdown', isTrusted: true }); await h.advance(10)
  h.setPlaying(true); h.inner.emit('pointerdown', { type: 'pointerdown', isTrusted: true }); await h.advance(10); h.window.emit('pagehide'); h.window.emit('ucg999-coin-playtime-sync'); await settle()
  assert.equal(h.coinPosts()[0].body.gameId, 'coin-mahjongways')
  assert.equal(h.coinPosts()[0].body.intervals[0].end - h.coinPosts()[0].body.intervals[0].start, 38_000)
})

test('retry preserves exact batch IDs, old lifetime journals are never reclassified', async () => {
  const h = harness(); h.data['ggemu-member-playtime-v1:member-a:old'] = JSON.stringify({ memberId: 'member-a', intervals: [{ start: h.now() - 5000, end: h.now() }], sealed: true })
  h.loadMember(); await settle(); h.setOk(false); h.input(); await h.advance(30); h.window.emit('pagehide'); h.window.emit('ucg999-coin-playtime-sync'); await settle()
  const failed = h.coinPosts()[0].body
  assert.ok(Object.keys(h.data).some(key => key.startsWith('ucg999-coin-playtime-v1:')))
  h.setPlaying(false); h.setOk(true); h.window.emit('online'); h.window.emit('ucg999-coin-playtime-sync'); await settle()
  assert.deepEqual(h.coinPosts()[1].body, failed)
  assert.equal(Object.keys(h.data).filter(key => key.startsWith('ucg999-coin-playtime-v1:')).length, 0)
})

test('account switching never sends an old member journal under the new identity', async () => {
  const h = harness(); h.loadMember(); await settle(); h.input(); await h.advance(10)
  h.setMember('member-b'); await h.advance(20)
  assert.equal(h.coinPosts().every(r => r.body.memberId === 'member-b'), true)
  assert.ok(Object.keys(h.data).some(key => key.startsWith('ucg999-coin-playtime-v1:member-a:')))
  h.setMember('member-a'); h.setPlaying(false); h.window.emit('online'); h.window.emit('ucg999-coin-playtime-sync'); await settle()
  assert.equal(h.coinPosts().at(-1)?.body.memberId, 'member-a')
})

test('a hung upload aborts after ten seconds and preserves its exact journal for retry', async () => {
  const h = harness(); h.loadMember(); await settle(); h.input(); await h.advance(10)
  h.setPlaying(false); h.setHanging(true)
  const waits: Promise<unknown>[] = []
  h.window.emit('ucg999-coin-playtime-sync', { detail: { waits } }); await settle()
  const failed = h.coinPosts()[0].body
  let finished = false
  void Promise.all(waits).then(() => { finished = true })
  await h.advance(4); assert.equal(finished, false)
  await h.advance(); assert.equal(finished, true)
  assert.ok(Object.keys(h.data).some(key => key.startsWith('ucg999-coin-playtime-v1:')))
  h.setHanging(false); h.window.emit('online'); h.window.emit('ucg999-coin-playtime-sync'); await settle()
  assert.deepEqual(h.coinPosts()[1].body, failed)
  assert.equal(Object.keys(h.data).filter(key => key.startsWith('ucg999-coin-playtime-v1:')).length, 0)
})

test('verified login recovers persisted independent journals without waiting for the hourly timer', async () => {
  for (const delayedLogin of [false, true]) {
    const h = harness({ member: delayedLogin ? null : 'member-a' })
    const batchId = randomUUID()
    h.data['ucg999-coin-playtime-v1:member-a:' + batchId] = JSON.stringify({
      memberId: 'member-a', gameId: 'coin-tarzanc', batchId, sealed: true,
      updatedAt: h.now() - 3_610_000, intervals: [{ start: h.now() - 3_612_000, end: h.now() - 3_610_000 }],
    })
    h.loadMember(); await settle()
    if (delayedLogin) {
      assert.equal(h.coinPosts().length, 0)
      h.setMember('member-a'); await settle()
    }
    assert.equal(h.coinPosts().length, 1)
    assert.equal(h.coinPosts()[0].body.batchId, batchId)
    assert.equal(h.coinPosts()[0].body.memberId, 'member-a')
  }
})

test('two game tabs share the effective gameplay lock and leave no overlapping sampled intervals', async () => {
  const shared = {}, a = harness({ storage: shared }), b = harness({ path: '/arcade-tarzanc/index.html', storage: shared })
  a.loadMember(); b.loadMember(); await settle(); a.input(); b.input()
  for (let i = 0; i < 35; i++) { await a.advance(); await b.advance() }
  a.window.emit('pagehide'); b.window.emit('pagehide'); a.window.emit('ucg999-coin-playtime-sync'); b.window.emit('ucg999-coin-playtime-sync'); await settle()
  const batches = [...a.coinPosts(), ...b.coinPosts()].map(row => row.body)
  const unique = new Map(batches.map(row => [row.batchId, row]))
  assert.equal([...unique.values()].flatMap(row => row.intervals).reduce((n, row) => n + row.end - row.start, 0), 68_000)
})

test('coin wanted clocks are disabled even if an older entrypoint calls them', () => {
  const h = harness()
  vm.runInContext(strip(source('wanted-game-playtime.js')) + '\nstartWantedGameplayClock(()=>true,"member-a");', h.context)
  assert.equal(h.requests.length, 0)
})

test('manual refresh sends coin journals only, hiding and repeated refresh add no extra time', async () => {
  const h = harness(); h.loadMember(); await settle(); h.input(); await h.advance(30)
  h.document.hidden = true; h.document.emit('visibilitychange'); await settle()
  const accountWrites = h.requests.filter(row => row.url === '/api/member-playtime').length
  assert.ok(accountWrites > 0)
  const waits: Promise<unknown>[] = []
  h.window.emit('ucg999-coin-playtime-sync', { detail: { waits } }); await Promise.all(waits)
  assert.equal(h.coinPosts().length, 1)
  assert.equal(h.requests.filter(row => row.url === '/api/member-playtime').length, accountWrites)
  h.window.emit('storage', { key: 'ucg999-coin-playtime-sync-request' }); await settle()
  assert.equal(h.coinPosts().length, 1)
})

test('closing the owning page lets another page continue without overlap', async () => {
 const shared={},a=harness({storage:shared}),b=harness({storage:shared,path:'/mahjong-ways/index.html'});
 a.loadMember();b.loadMember();await settle();for(let i=0;i<10;i++){await a.advance();await b.advance();}
 a.window.emit('pagehide');await settle();for(let i=0;i<10;i++){await a.advance();await b.advance();}
 b.window.emit('ucg999-coin-playtime-sync');await settle();
 const rows=b.coinPosts().flatMap(r=>r.body.intervals).sort((x,y)=>x.start-y.start);
 assert.ok(rows.length>=2);for(let i=1;i<rows.length;i++)assert.ok(rows[i].start>=rows[i-1].end);
 assert.equal(rows.reduce((sum,r)=>sum+r.end-r.start,0),36000);
});
