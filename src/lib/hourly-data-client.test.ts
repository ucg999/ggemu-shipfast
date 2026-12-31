import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync('public/shared/hourly-data.js', 'utf8')
function setup(storage = new Map<string, string>(), session = new Map<string, string>(), reply?: (request: Request) => object, href = "https://test.local/", navigation = "navigate") {
  let clock = 10000000, requests: Request[] = [], fail = false
  const listeners = new Map<string, Function[]>()
  const store = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) }
  const window: any = { fetch: async (input: Request | string, init?: RequestInit) => { requests.push(new Request(typeof input === 'string' ? new URL(input, 'https://test.local') : input, init)); return Response.json(reply?.(requests.at(-1)!) ?? { visits: 10, serverNow: clock }, { status: fail ? 503 : 200 }) }, addEventListener: (key: string, fn: Function) => listeners.set(key, [...(listeners.get(key) ?? []), fn]), dispatchEvent: (event: Event) => { for (const fn of listeners.get(event.type) ?? []) fn(event) } }
  window.top = window; window.performance = { getEntriesByType: () => [{ type: navigation }] };
  class BrowserRequest extends Request { constructor(input: any, init?: RequestInit) { super(typeof input === 'string' ? new URL(input, 'https://test.local') : input, init) } }
  class Clock extends Date { static now() { return clock } }
  vm.runInNewContext(source, { window, document: { addEventListener() {} }, navigator: { locks: { request: (_: string, fn: Function) => Promise.resolve().then(() => fn()) } }, localStorage: store, sessionStorage: { getItem: (key: string) => session.get(key) ?? null, setItem: (key: string, value: string) => session.set(key, value) }, location: { origin: 'https://test.local', href }, Request: BrowserRequest, Response, Headers, URL, Date: Clock, crypto, Event, CustomEvent, setTimeout: () => 1, clearTimeout() {} })
  return { window, requests, storage, advance: (ms: number) => { clock += ms }, fail: (next: boolean) => { fail = next } }
}
test('client reads reuse one hour, manual refresh bypasses and failure does not replace a valid snapshot', async () => {
  const t = setup()
  await Promise.all([t.window.fetch('/api/member'), t.window.fetch('/api/member')]); assert.equal(t.requests.length, 1)
  t.advance(3_599_000); const cached = await (await t.window.fetch('/api/member')).json(); assert.equal(cached.serverNow, 13_599_000); assert.equal(t.requests.length, 1)
  await t.window.fetch('/api/member?refresh=1'); assert.equal(t.requests.length, 2)
  t.advance(3_600_001); t.fail(true)
  await Promise.all([t.window.fetch('/api/member'), t.window.fetch('/api/member')]); assert.equal(t.requests.length, 3)
})

test('twenty full page exits and reentries reuse the same account and game snapshots', async () => {
  const local = new Map<string, string>(), session = new Map<string, string>()
  let requests = 0
  for (let entry = 0; entry < 20; entry++) {
    const page = setup(local, session)
    await page.window.fetch('/api/member')
    await page.window.fetch('/api/raiden?account=1&game=coin-supermarketspree')
    await page.window.fetch('/api/raiden?visits=1&game=coin-supermarketspree')
    requests += page.requests.length
  }
  assert.equal(requests, 2)
})

test('exit settlement writes the confirmed balance into cached account without a new read on reentry', async () => {
  const local = new Map<string, string>(), session = new Map<string, string>()
  const page = setup(local, session, request => request.method === 'GET' ? { member: { id: 'member-a', coinBalance: 100 } } : { balance: 93 })
  await page.window.fetch('/api/member')
  await page.window.fetch('/api/local-coin-settlement', { method: 'POST', body: JSON.stringify({ expectedMember: 'member-a', delta: -7 }) })
  const next = setup(local, session)
  const result = await (await next.window.fetch('/api/raiden?game=coin-supermarketspree&account=1')).json()
  assert.equal(result.member.coinBalance, 93)
  assert.equal(next.requests.length, 0)
})
test('many clicks remain durable and merge into a single batch; failed flushes retain the exact receipt', async () => {
  const t = setup(), data = t.window.UcgHourlyData
  for (let i = 0; i < 40; i++) data.enqueue('arcade', 'coin-supermarketspree')
  assert.equal(data.pending('arcade', 'coin-supermarketspree'), 40); assert.equal(t.requests.length, 0)
  t.fail(true); await assert.rejects(data.flush()); assert.equal(data.pending('arcade', 'coin-supermarketspree'), 40)
  const first = await t.requests[0].clone().json()
  data.enqueue('arcade', 'coin-supermarketspree'); t.fail(false); await data.flush()
  const retry = await t.requests[1].clone().json(); assert.equal(retry.requestId, first.requestId); assert.equal(retry.count, 40)
  assert.equal(data.pending('arcade', 'coin-supermarketspree'), 0)
})

test('KOF settlement refreshes only the owning account snapshot and reentry does not read it again', async () => {
  const local = new Map<string, string>(), session = new Map<string, string>()
  const page = setup(local, session, request => request.method === 'GET' ? { member: { id: 'kof-owner', coinBalance: 1000 } } : { balance: 1200 })
  await page.window.fetch('/api/member', { credentials: 'same-origin' })
  await page.window.fetch('/api/kof97-challenge', { method: 'POST', body: JSON.stringify({ expectedMember: 'kof-owner', action: 'finish' }) })
  const next = setup(local, session)
  assert.equal((await (await next.window.fetch('/api/member', { credentials: 'same-origin' })).json()).member.coinBalance, 1200)
  assert.equal(next.requests.length, 0)
  next.advance(3_600_001)
  await next.window.fetch('/api/member', { credentials: 'same-origin' })
  assert.equal(next.requests.length, 1)

  const other = setup(new Map(), new Map(), request => request.method === 'GET' ? { member: { id: 'other-owner', coinBalance: 42 } } : { balance: 9999 })
  await other.window.fetch('/api/member')
  await other.window.fetch('/api/kof97-challenge', { method: 'POST', body: JSON.stringify({ expectedMember: 'kof-owner', action: 'finish' }) })
  const requestCount = other.requests.length
  await other.window.fetch('/api/member')
  assert.equal(other.requests.length, requestCount + 1)
})
test('a new page recovers previously queued hearts instead of dropping them on navigation', async () => {
  const first = setup(); first.window.UcgHourlyData.enqueue('psp', 'test-game')
  const next = setup(first.storage); assert.equal(next.window.UcgHourlyData.pending('psp', 'test-game'), 1)
  await next.window.UcgHourlyData.flush(); const body = await next.requests[0].json(); assert.equal(body.gameId, 'test-game'); assert.equal(body.count, 1); assert.match(body.batchId, /^[a-f0-9-]{36}$/i)
})

test('browser Back restores confirmed child-page settlement into the suspended parent cache without a read', async () => {
  const local = new Map<string,string>(), session = new Map<string,string>()
  const parent = setup(local,session,()=>({member:{id:'a',coinBalance:100}}))
  await parent.window.fetch('/api/member')
  const child = setup(local,session,()=>({balance:93}))
  await child.window.fetch('/api/local-coin-settlement',{method:'POST',body:JSON.stringify({expectedMember:'a',delta:-7})})
  let settled: any
  parent.window.addEventListener('ucg-member-balance-settled',(event:CustomEvent)=>{settled=event.detail})
  parent.window.dispatchEvent(new Event('pageshow'))
  assert.equal(settled.coinBalance,93)
  assert.equal((await (await parent.window.fetch('/api/member')).json()).member.coinBalance,93)
  assert.equal(parent.requests.length,1)
})

test('Jzcf keeps its own hourly preview read and refills confirmed member balance after live funding', async () => {
  const local = new Map<string,string>(), session = new Map<string,string>()
  const page = setup(local, session, request => request.method === 'GET' ? { member: { id: 'jzcf-owner', coinBalance: request.url.endsWith('/api/member') ? 9000 : 1000 } } : { balance: 900 })
  await page.window.fetch('/api/member')
  await Promise.all([page.window.fetch('/api/jzcf'), page.window.fetch('/api/jzcf')]); assert.equal(page.requests.length, 2)
  assert.equal((await (await page.window.fetch('/api/jzcf')).json()).member.coinBalance, 1000)
  await page.window.fetch('/api/jzcf', { method: 'POST', body: JSON.stringify({ action: 'deposit', expectedMember: 'jzcf-owner', count: 100 }) })
  assert.equal((await (await page.window.fetch('/api/jzcf')).json()).member.coinBalance, 900); assert.equal(page.requests.length, 3)
  const next = setup(local, session)
  assert.equal((await (await next.window.fetch('/api/jzcf')).json()).member.coinBalance, 900); assert.equal(next.requests.length, 0)
  next.fail(true); await next.window.fetch('/api/jzcf', { method: 'POST', body: '{"action":"cashout","expectedMember":"jzcf-owner","count":900}' })
  assert.equal((await (await next.window.fetch('/api/jzcf')).json()).member.coinBalance, 900); assert.equal(next.requests.length, 1)
  next.fail(false); await next.window.fetch('/api/jzcf?refresh=1'); assert.equal(next.requests.length, 2)
})

test('live owner statistics bypass browser snapshots', async () => {
  let count = 0
  const page = setup(undefined, undefined, () => ({ today: ++count }))
  for (const expected of [1, 2]) {
    assert.equal((await (await page.window.fetch('/api/owner-site-stats')).json()).today, expected)
  }
})
test('each real game reload enqueues exactly once, ordinary loads and library refreshes do not', () => {
  for (const [path, kind, id] of [
    ['/zh-CN/games/wiggie-waggie-arcade-1994','psp','wiggie-waggie-arcade-1994'],
    ['/zh-TW/games/6a8fd99f407b36a9717cbf69/play','psp','wow-new-fantasia-arcade-2002'],
    ['/en/games/excelsior-arcade-1995/play/','psp','excelsior-arcade-1995'],
    ['/en/platform/pc/pc-demo','psp','pc-demo'], ['/zh-CN/platform/switch2/switch2-1','psp','switch2-1'],
    ['/fc?cartridge=demo','psp','fc-demo'], ['/gb?cartridge=demo','psp','gb-demo'], ['/gba?cartridge=demo','arcade','demo'],
    ['/arcade-xydn/index.html','psp','coin-xydn'], ['/arcade-online/dino/','arcade','dino'], ['/zh-CN/poker-king','arcade','coin-poker-king']
  ]) {
    const storage = new Map<string,string>(), href = 'https://test.local'+path
    for (const [navigation,expected] of [['navigate',0],['reload',1],['reload',2],['back_forward',2]] as const) {
      const t=setup(storage,new Map(),undefined,href,navigation)
      assert.equal(t.window.UcgHourlyData.pending(kind,id),expected,path)
    }
  }
  const t=setup(new Map(),new Map(),undefined,'https://test.local/zh-CN/platform/psp','reload')
  assert.equal(t.storage.has('ucg-hourly-hearts-v1'),false)
})
