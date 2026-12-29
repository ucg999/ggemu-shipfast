import { applyPokeInput, type PokeInput, type PokeState } from './poke-arena.ts'
import { MAX_MEMBER_COIN_BALANCE, VIP_COIN_BALANCE } from './member-coin-limits.ts'

export type PokeOfflineStep = { id: string; at: number; seed: number; input: PokeInput }
export type PokeOfflineBatch = { operationId: string; expectedMember: string; baseVersion: number; baseBalance: number; steps: PokeOfflineStep[] }
export type PokeOfflineJournal = PokeOfflineBatch & { state: PokeState; balance: number; pending: boolean; expiresAt?: number; browserDebit?: { before: number; amount: number }; browserCredit?: {before:number;amount:number} }

export function pokeOfflineRandom(seed: number) {
  let state = (seed >>> 0) || 0x9e3779b9
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 0x1_0000_0000 }
}
export function applyOfflinePokeStep(state: PokeState, balance: number, step: PokeOfflineStep) {
  if (!/^[a-f0-9-]{36}$/i.test(step.id) || !Number.isSafeInteger(step.at) || !Number.isInteger(step.seed) || step.seed < 0 || step.seed > 0xffffffff) throw Error('本地操作记录无效')
  const result = applyPokeInput(state, step.input, step.at, pokeOfflineRandom(step.seed), step.id)
  const browser = step.input.browserCoins ?? 0
  if (!Number.isSafeInteger(browser) || browser < 0 || browser > Math.max(0, -result.delta)) throw Error('浏览器游戏币数量无效')
  if(step.input.browserOnly&&browser!==Math.max(0,-result.delta))throw Error('新牌局仅允许使用浏览币')
  const raw = step.input.browserOnly ? balance : balance + result.delta + browser
  if (!Number.isSafeInteger(raw) || raw < 0) throw Error('游戏币余额不足或超过上限')
  const nextBalance = Math.min(balance > MAX_MEMBER_COIN_BALANCE ? VIP_COIN_BALANCE : MAX_MEMBER_COIN_BALANCE, raw)
  return { state: result.state, balance: nextBalance, delta: nextBalance - balance }
}
export function replayOfflinePoke(state: PokeState, batch: PokeOfflineBatch, now: number) {
  if (!Number.isSafeInteger(batch.baseVersion) || batch.baseVersion < 0 || !Number.isSafeInteger(batch.baseBalance) || batch.baseBalance < 0 || batch.baseBalance > VIP_COIN_BALANCE || !Array.isArray(batch.steps) || batch.steps.length > 10000) throw Error('本地结算记录无效')
  let balance = batch.baseBalance, delta = 0, previous = 0
  const ids = new Set<string>()
  for (const step of batch.steps) {
    if (!step || step.at < previous || step.at > now + 300000 || ids.has(step.id)) throw Error('本地记录顺序无效')
    const next = applyOfflinePokeStep(state, balance, step)
    state = next.state; balance = next.balance; delta += next.delta; previous = step.at; ids.add(step.id)
  }
  return { state, balance, delta }
}
