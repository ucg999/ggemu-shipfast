import { applyPokeInput, type PokeInput, type PokeState } from './poke-arena.ts'
import { pokeBrowserContribution } from './poke-payment.ts'
import { pokeOfflineRandom, type PokeOfflineJournal } from './poke-offline.ts'
import { readCoinBalance, spendBrowserCoinBalance, addCoinBalance, withBrowserCoinLock } from './coin-wallet'
import { syncMemberCoinBalance } from './member-client'
import { browserCoinLimit } from './coin-wallet.ts'
import { VIP_COIN_BALANCE } from './member-coin-limits.ts'

type View = { state: PokeState; balance: number; version: number; serverNow?: number }
export class PokeOfflineSession {
  private journal?: PokeOfflineJournal
  private release?: () => void
  private syncing?: Promise<View | undefined>
  private offset = 0
  private closed = false
  readonly key: string
  readonly memberId: string
  constructor(memberId: string) { this.memberId = memberId; this.key = 'poke-offline-session-v1:' + memberId }
  private save() { localStorage.setItem(this.key, JSON.stringify(this.journal)) }
  private reset(view: View) {
    this.journal = { operationId: crypto.randomUUID(), expectedMember: this.memberId, baseVersion: view.version, baseBalance: view.balance, balance: view.balance, state: view.state, steps: [], pending: false, expiresAt: Date.now() + 3_600_000 }
    this.offset = (view.serverNow ?? Date.now()) - Date.now(); this.save()
  }
  private reconcileBrowserDebit() {
    const debit = this.journal?.browserDebit
    if (!debit) { this.reconcileBrowserCredit(); return }
    const coins = readCoinBalance()
    if (coins === debit.before) { if (!spendBrowserCoinBalance(debit.amount)) throw Error('浏览器游戏币入账待恢复') }
    else if (coins !== debit.before - debit.amount) throw Error('浏览器游戏币发生变化，本地记录已保留，请导出后核对')
    delete this.journal!.browserDebit; this.save(); this.reconcileBrowserCredit()
  }
  private reconcileBrowserCredit(){
    const credit=this.journal?.browserCredit;if(!credit)return
    const current=readCoinBalance(),after=Math.min(Math.max(credit.before,browserCoinLimit()),credit.before+credit.amount)
    if(current===credit.before)addCoinBalance(after-current)
    else if(current!==after)throw Error('浏览币变化，奖励记录已保留，请导出后核对')
    delete this.journal!.browserCredit;this.save()
  }
  async open() {
    const acquired = await new Promise<boolean>((resolve, reject) => {
      if (!navigator.locks) { resolve(false); return }
      void navigator.locks.request('poke-offline:' + this.memberId, { ifAvailable: true }, async lock => {
        if (!lock) { resolve(false); return }
        await new Promise<void>(release => { this.release = release; resolve(true) })
      }).catch(reject)
    })
    if (!acquired) throw Error('此账号的竞技台已在另一个页面打开，请先退出那一页')
    try {
      if (this.closed) throw Error('页面已关闭')
      const saved = localStorage.getItem(this.key)
      if (saved) {
        this.journal = JSON.parse(saved)
        if (this.journal?.expectedMember !== this.memberId) throw Error('本地记录账号不匹配')
        this.reconcileBrowserDebit()
        // A lost exit response is reconciled with the original receipt first.
        if (this.journal.pending) await this.settle(false)
        if (this.journal.steps.length || (this.journal.expiresAt ?? 0) > Date.now()) return { state: this.journal.state, balance: this.journal.balance, authenticated: true }
      }
      const legacyKey = 'poke-wallet-pending:' + this.memberId
      const legacy = localStorage.getItem(legacyKey)
      if (legacy) {
        const pending = JSON.parse(legacy)
        const result = await fetch('/api/poke-arena', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: legacy })
        const data = await result.json()
        if (!result.ok && !data.operationRejected) throw Error(data.error || '上次记录待恢复')
        if (!result.ok && pending.input?.browserCoins) addCoinBalance(pending.input.browserCoins)
        localStorage.removeItem(legacyKey)
      }
      const response = await fetch('/api/poke-arena', { credentials: 'same-origin', cache: 'no-store' })
      const view = await response.json()
      if (!response.ok || !view.state) throw Error(view.error || '本地进度暂时无法连接')
      if (this.closed) throw Error('页面已关闭')
      this.reset(view)
      return { ...view, authenticated: true }
    } catch (error) { this.release?.(); this.release = undefined; throw error }
  }
  async act(input: PokeInput) {
    return withBrowserCoinLock(()=>{
    const current = this.journal
    if (!current || current.pending || this.syncing) throw Error('请先完成上次本地记录的同步')
    const id = crypto.randomUUID(), seed = crypto.getRandomValues(new Uint32Array(1))[0]
    const at = Math.max(Date.now() + this.offset, current.steps.at(-1)?.at ?? 0)
    const outcome = applyPokeInput(current.state, input, at, pokeOfflineRandom(seed), id)
    const before = readCoinBalance(), browserCoins = pokeBrowserContribution(Math.max(0, -outcome.delta), 0, before)
    const balance = current.balance
    if (!Number.isSafeInteger(balance) || balance < 0 || balance > VIP_COIN_BALANCE) throw Error('游戏币余额不足或超过上限')
    const next: PokeOfflineJournal = { ...current, state: outcome.state, balance, steps: [...current.steps, { id, seed, at, input: { ...input, browserOnly:true, browserCoins } }], ...(browserCoins ? { browserDebit: { before, amount: browserCoins } } : {}), ...(outcome.delta>0?{browserCredit:{before,amount:outcome.delta}}:{}) }
    if (next.steps.length > 10000 || JSON.stringify(next.steps).length > 850000) throw Error('本次本地记录较多，请先点手动同步后继续')
    this.journal = next; this.save(); this.reconcileBrowserDebit()
    return { state: next.state, balance, authenticated: true }
    })
  }
  settle(leaving = false, keepalive = false): Promise<View | undefined> {
    if (this.syncing) return this.syncing
    const journal = this.journal
    if (!journal || (!journal.steps.length && !journal.pending)) {
      if (leaving) { this.release?.(); this.release = undefined }
      return Promise.resolve(undefined)
    }
    journal.pending = true; this.save()
    const batch = { operationId: journal.operationId, expectedMember: this.memberId, baseVersion: journal.baseVersion, baseBalance: journal.baseBalance, steps: journal.steps }
    const body = JSON.stringify({ mode: 'offline-settle', batch })
    this.syncing = (async () => {
      // Large keepalive payloads stay journaled for recovery on the next entry.
      if (keepalive && new TextEncoder().encode(body).length > 60000) throw Error('本地记录已保留，将在下次进入时同步')
      const response = await fetch('/api/poke-arena', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, keepalive, body })
      const data = await response.json()
      if (!response.ok) throw Error(data.error || '结算未完成，本地记录已保留')
      syncMemberCoinBalance(this.memberId, data.balance)
      this.reset(data)
      return data as View
    })().finally(() => { this.syncing = undefined; if (leaving) { this.release?.(); this.release = undefined } })
    return this.syncing
  }
  close() { this.closed = true; return this.settle(true, true).finally(() => { this.release?.(); this.release = undefined }) }
  async refresh() {
    if (this.journal?.steps.length || this.journal?.pending) return this.settle(false)
    const response = await fetch('/api/poke-arena?refresh=1', { credentials: 'same-origin', cache: 'no-store' })
    const view = await response.json()
    if (!response.ok) throw Error(view.error || '暂时无法更新')
    this.reset(view)
    return view as View
  }
}
