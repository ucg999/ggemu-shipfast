import { readFileSync } from 'node:fs'
import vm from 'node:vm'

export const journalKey = 'ucg-jzcf-wallet-v1', balanceKey = 'game-adventure-coin-balance'
export const deferred = <T = unknown>() => { let resolve!: (value: T) => void, reject!: (error: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
export function browserShared(balance = 1000) {
  const data = new Map<string, string>([[balanceKey, String(balance)]]), held = new Set<string>(), queues = new Map<string, (() => void)[]>()
  const events: string[] = []
  let fault: ((key: string, value: string) => void) | null = null
  const storage = { get length() { return data.size }, key: (index:number) => Array.from(data.keys())[index] ?? null, getItem: (key: string) => data.get(key) ?? null, setItem(key: string, value: string) { fault?.(key, String(value)); data.set(key, String(value)) }, removeItem: (key: string) => data.delete(key) }
  const locks = { request(name: string, options: unknown, callback?: (lock: object | null) => unknown): Promise<any> {
    const fn = typeof options === 'function' ? options as (lock: object | null) => unknown : callback!
    if (held.has(name) && (options as { ifAvailable?: boolean })?.ifAvailable) return Promise.resolve(fn(null))
    return new Promise((resolve, reject) => {
      const start = () => { held.add(name); events.push('lock:' + name); Promise.resolve().then(() => fn({ name })).then(resolve, reject).finally(() => { held.delete(name); events.push('unlock:' + name); queues.get(name)?.shift()?.() }) }
      if (held.has(name)) { const queue = queues.get(name) || []; queue.push(start); queues.set(name, queue) } else start()
    })
  } }
  return { data, storage, locks, events, held, balance: () => Number(data.get(balanceKey)), row: () => JSON.parse(data.get(journalKey) || 'null'), setFault: (next: typeof fault) => { fault = next } }
}

export async function flushTurns(count = 12) { for (let i = 0; i < count; i++) await new Promise<void>(resolve => setImmediate(resolve)) }
export function browserFixture(shared = browserShared(), options: { wallet?: boolean; member?: { id: string; coinBalance: number } | null; fetch?: (url: string, init?: any) => Promise<any>; nativeCredit?: number } = {}) {
  const listeners = new Map<string, ((event: any) => void)[]>(), elements = new Map<string, any>()
  for (const id of ['coin-source', 'coin-amount', 'browser-coins', 'member-coins', 'credit-coins', 'invested-coins', 'paid-coin', 'cashout', 'exit-game', 'status']) elements.set(id, { value: id === 'coin-source' ? 'browser' : '100', textContent: '', disabled: false, focus() {}, addEventListener() {}, querySelector: () => ({ disabled: false }) })
  const state = { ready: true, valid: true, held: true, idle: true, credit: options.nativeCredit || 0, active: false, collect: false, win: 0 }
  const commands: any[] = [], requests: any[] = [], deposits = new Map<string, number>(), returns = new Map<string, number>()
  const account = options.member === undefined ? { id: 'fixture-member', coinBalance: 1000 } : options.member && { ...options.member }
  let beforePost: ((body: any) => Promise<void>) | undefined
  const fetcher = options.fetch || (async (_url: string, init?: any) => {
    if (!init?.method) return Response.json({ member: account && { ...account } })
    const body = JSON.parse(init.body); requests.push(body); await beforePost?.(body)
    if (!account || body.expectedMember !== account.id) return Response.json({ error: '账号已切换' }, { status: 409 })
    if (body.action === 'deposit') {
      if (!deposits.has(body.requestId)) { const amount = Math.min(account.coinBalance, body.count); if (!amount) return Response.json({ error: '游戏币不足' }, { status: 409 }); deposits.set(body.requestId, amount); account.coinBalance -= amount }
      return Response.json({ amount: deposits.get(body.requestId), receipt: body.requestId, balance: account.coinBalance })
    }
    if (!returns.has(body.requestId)) { if (body.tickets.some((id: string) => !deposits.has(id))) return Response.json({ error: '凭据无效' }, { status: 409 }); returns.set(body.requestId, body.count); account.coinBalance += body.count }
    return Response.json({ amount: returns.get(body.requestId), balance: account.coinBalance })
  })
  const module: any = { jzcfReady: true, jzcfWalletState: state, jzcfWalletHold: true }
  Object.defineProperty(module, 'jzcfWalletCommand', { configurable: true, set(command) { commands.push(command); const before = state.credit, ok = state.held && state.idle && command.before === before && before + command.delta >= 0 && before + command.delta <= 65535; if (ok) state.credit += command.delta; module.jzcfWalletAck = { seq: command.seq, ok, before, after: state.credit } } })
  const window: any = { Module: module, UcgCoinTrial: { allowed: () => true, check() {}, consume() {} }, JzcfUI: { releaseInputs() {}, refreshControls() {} }, addEventListener(name: string, fn: (event: any) => void) { const list = listeners.get(name) || []; list.push(fn); listeners.set(name, list) }, dispatchEvent(event: any) { for (const fn of listeners.get(event.type) || []) fn(event) } }
  ;(window as any).BrowserOnlyCoins={response:async()=>Response.json({member:account})}
  const context = vm.createContext({ window, Module: module, document: { getElementById: (id: string) => elements.get(id) }, navigator: { locks: shared.locks }, localStorage: shared.storage, crypto, performance, setTimeout, clearTimeout, AbortSignal, fetch: fetcher, CustomEvent: class { type: string; detail: unknown; constructor(type: string, detail: unknown) { this.type=type; this.detail=detail } }, location: { href: '', reload() {} }, console })
  vm.runInContext(readFileSync(new URL('../../../public/shared/award-left.js', import.meta.url), 'utf8').replace(/^export /gm, ''), context)
  const journalSource = readFileSync(new URL('../../../public/shared/jzcf-wallet-journal.js', import.meta.url), 'utf8').replace(/^export /gm, '')
  vm.runInContext(journalSource + '\nwindow.Journal = { readJournal, saveJournal, clearJournal, finishRefund, recoverHeld, recoverAbandoned, browserLock };', context)
  if (options.wallet !== false) vm.runInContext(readFileSync(new URL('../../../public/arcade-jzcf/wallet.js', import.meta.url), 'utf8').replace(/^import .*\r?\n/gm, ''), context)
  return { shared, context, state, commands, requests, account, deposits, returns, journal: window.Journal, wallet: window.JzcfWallet, elements, event: (type: string, extra = {}) => window.dispatchEvent({ type, ...extra }), beforePost: (fn: typeof beforePost) => { beforePost = fn } }
}
