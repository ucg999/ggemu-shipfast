import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { randomUUID } from 'node:crypto'
import ts from 'typescript'
import { playtimeUploadDue } from '../../public/shared/playtime-policy.js'
import * as memberLevel from './member-level.ts'

type Interval = { start: number; end: number }
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }

// Execute the actual React tracker effects with the actual shared input policy.
// React and its account/router dependencies are the only mocked boundaries.
async function harness(path: string, options: { wanted?: boolean; playing?: boolean } = {}) {
  let now = 1_796_255_940_000, focused = true, pads: any[] = [], timerId = 0
  const member = { id: 'member-a' }, data: Record<string, any> = {}
  const requests: any[] = [], loadedGames: string[] = []
  const effects: Array<() => void> = []
  const timers = new Map<number, Function>()
  Object.defineProperties(data, {
    getItem: { value: (key: string) => data[key] ?? null },
    setItem: { value: (key: string, value: string) => { data[key] = value } },
    removeItem: { value: (key: string) => { delete data[key] } },
  })
  const eventTarget = () => {
    const listeners = new Map<string, Set<Function>>()
    return {
      addEventListener(name: string, callback: Function) {
        if (!listeners.has(name)) listeners.set(name, new Set())
        listeners.get(name)!.add(callback)
      },
      removeEventListener(name: string, callback: Function) { listeners.get(name)?.delete(callback) },
      emit(type: string, event: any = {}) { for (const callback of listeners.get(type) ?? []) callback({ type, ...event }) },
    }
  }
  const document = {
    ...eventTarget(), hidden: false, activeElement: null,
    hasFocus: () => focused, querySelectorAll: () => [],
  }
  const window = {
    ...eventTarget(),
    setInterval(callback: Function, delay: number) {
      assert.equal(delay, 2000, 'the tracker samples gameplay every two seconds')
      timers.set(++timerId, callback)
      return timerId
    },
  }
  const context = vm.createContext({
    window, document, localStorage: data, crypto: { randomUUID }, AbortSignal,
    Date: class extends Date { static now() { return now } },
    navigator: { getGamepads: () => pads },
    HTMLIFrameElement: class {},
    CustomEvent: class { type: string; detail: any; constructor(type: string, options: any = {}) { this.type = type; this.detail = options.detail } },
    clearInterval(id: number) { timers.delete(id) },
    fetch: async (url: string, options: any) => {
      requests.push({ url, body: JSON.parse(options.body) })
      return { ok: true, json: async () => ({ playtimeMs: 0 }) }
    },
  })
  const evaluate = (url: URL, imports: Record<string, any> = {}) => {
    const output = ts.transpileModule(fs.readFileSync(url, 'utf8'), {
      fileName: url.pathname,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText
    const module = { exports: {} as any }
    const run = vm.runInContext('(function(exports, require, module) {' + output + '\n})', context)
    run(module.exports, (name: string) => {
      assert.ok(Object.hasOwn(imports, name), 'unexpected module dependency: ' + name)
      return imports[name]
    }, module)
    return module.exports
  }
  const shared = evaluate(new URL('../../public/shared/coin-game-playtime.js', import.meta.url))
  const tracker = evaluate(new URL('../components/member-playtime-tracker.tsx', import.meta.url), {
    '../../public/shared/playtime-policy.js': {playtimeUploadDue:(row:any)=>playtimeUploadDue(row,now)},
    react: {
      useEffect(effect: Function) { const cleanup = effect(); if (cleanup) effects.push(cleanup) },
      useSyncExternalStore: (_subscribe: Function, snapshot: Function) => snapshot(),
    },
    '@tanstack/react-router': { useRouterState: ({ select }: any) => select({ location: { pathname: path } }) },
    '#/lib/cartridge-playtime': { hasActiveCartridge: () => false, subscribeCartridgePlaytime() {} },
    '#/lib/member-client': {
      getCurrentMemberSession: () => member, getMemberSession: async () => ({ member }),
      memberServerTime: () => now, syncMemberPlaytime() {}, useMemberSession: () => member,
    },
    '#/lib/member-level': memberLevel,
    '#/lib/embedded-gameplay': { readEmbeddedGameplay: () => null },
    '#/lib/coin-game-playtime-client': {
      getCoinRouteGameId: shared.getCoinPlaytimeGameId,
      loadCoinPlaytimeCollector: async (gameId: string) => {
        loadedGames.push(gameId)
        return {
          activity: shared.createCoinPlaytimeActivity(),
          flush: async () => {}, stop() {},
        }
      },
    },
  })
  let stopPlaying: (() => void) | undefined
  const setPlaying = (active: boolean) => {
    stopPlaying?.(); stopPlaying = undefined
    if (active) {
      const count = effects.length
      tracker[options.wanted ? 'useWantedGameplayRunning' : 'useMemberGameplayRunning'](true)
      assert.equal(effects.length, count + 1)
      stopPlaying = effects.pop()
    }
  }
  setPlaying(options.playing !== false)
  tracker.MemberPlaytimeTracker()
  await settle()
  return {
    document, window, get intervals(): Interval[] { return requests.flatMap(row => row.body.intervals) }, requests, loadedGames, setPlaying,
    now: () => now,
    input(type = 'pointerdown', extra: any = {}) { document.emit(type, { isTrusted: true, ...extra }) },
    setPads(value: any[]) { pads = value },
    setFocused(value: boolean) { focused = value },
    async advance(count = 1) {
      for (let i = 0; i < count; i++) { now += 2000; for (const callback of [...timers.values()]) callback(); await settle() }
    },
    async duration() {
      const waits: Promise<void>[] = []
      window.emit('ucg999-playtime-sync', { detail: { waits } })
      await Promise.all(waits)
      return requests.filter(row => row.url === '/api/member-playtime').flatMap(row => row.body.intervals)
        .reduce((sum: number, interval: Interval) => sum + interval.end - interval.start, 0)
    },
  }
}

for (const route of ['poker-king', 'poke-arena', 'red-blue-arena', 'ghost-hunter']) {
  test(`React ${route}: running/automatic animation does not extend the real-input window`, async () => {
    const h = await harness('/zh-CN/' + route, { wanted: route === 'red-blue-arena' })
    assert.deepEqual(h.loadedGames, ['coin-' + route])
    await h.advance(80)
    assert.equal(await h.duration(), 0, 'a ready/running game alone is not human play')
    h.input()
    const firstInput = h.now()
    for (let i = 0; i < 100; i++) {
      h.input('pointermove'); h.input('keydown', { repeat: true }); h.input('pointerdown', { isTrusted: false })
      await h.advance()
    }
    assert.equal(await h.duration(), 118_000)
    assert.ok(h.intervals.every(row => row.end <= firstInput + 120_000))
    const beforeResume = h.intervals.length, resumedAt = h.now()
    h.input('keydown', { repeat: false }); await h.advance(10)
    assert.equal(await h.duration(), 136_000, 'resuming does not recover time spent idle')
    assert.ok(h.intervals.slice(beforeResume).every(row => row.start >= resumedAt + 2000))
    assert.ok(h.requests.every(row => row.url === '/api/member-playtime'))
    assert.equal(h.requests.filter(row => row.url === '/api/wanted').length, 0)
  })
}

for (const reason of ['blur', 'hidden', 'paused']) {
  test(`React coin activity resets after ${reason} and requires another real operation`, async () => {
    const h = await harness('/zh-CN/poker-king')
    h.input(); await h.advance(10)
    assert.equal(await h.duration(), 18_000)
    if (reason === 'blur') { h.setFocused(false); h.window.emit('blur') }
    if (reason === 'hidden') { h.document.hidden = true; h.document.emit('visibilitychange') }
    if (reason === 'paused') h.setPlaying(false)
    await h.advance(2)
    h.setFocused(true); h.document.hidden = false; h.setPlaying(true)
    h.document.emit('visibilitychange')
    await h.advance(10)
    assert.equal(await h.duration(), 18_000, 'focus/visibility/resumed animation cannot restart the input window')
    h.input('touchstart'); await h.advance(3)
    assert.equal(await h.duration(), 22_000)
  })
}

test('React coin gamepad changes resume time but a held control and small analog jitter expire', async () => {
  const h = await harness('/zh-CN/ghost-hunter')
  const pad = { index: 0, id: 'pad', connected: true, buttons: [{ pressed: true }], axes: [0] }
  h.setPads([pad]); await h.advance(10)
  assert.equal(await h.duration(), 0, 'a connected held button is only a baseline')
  pad.buttons[0].pressed = false; await h.advance()
  pad.buttons[0].pressed = true; await h.advance(75)
  assert.equal(await h.duration(), 120_000, 'held button state cannot renew the window')
  pad.axes[0] = .2; await h.advance(10)
  assert.equal(await h.duration(), 120_000)
  pad.axes[0] = .6; await h.advance(3)
  assert.equal(await h.duration(), 124_000)
})

test('React non-coin running-game behavior is preserved and never loads a coin collector', async () => {
  const h = await harness('/zh-CN/games/retro-demo/play')
  await h.advance(100)
  assert.deepEqual(h.loadedGames, [])
  assert.equal(await h.duration(), 198_000, 'existing non-coin running status continues to accrue account time')
  h.document.hidden = true; h.document.emit('visibilitychange'); await h.advance(10)
  assert.equal(await h.duration(), 198_000, 'existing background protection remains in effect')
})
