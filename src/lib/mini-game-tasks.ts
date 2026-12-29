import { browserCoinCapacity, browserCoinLimit } from './coin-wallet.ts'
import {claimAccountCheckinReward,readAccountCheckinSnapshot} from './account-checkin-client.ts'
import { getCurrentMemberSession } from './member-client.ts'
import { COIN_BALANCE_STORAGE_KEY, COIN_BALANCE_EVENT, readCoinBalance, withBrowserCoinLock } from './coin-wallet.ts'

export const MINI_TASK_EVENT = 'ucg-mini-tasks-changed'
export const MINI_TASK_KEY = 'ucg-mini-game-tasks-v1'
export const RANDOM_TASK_TARGET_MS = 30 * 60_000
export const miniCheckinReward = (streak: number) => Math.max(1, Math.floor(streak)) * 10
export type MiniReward = 'login' | 'start' | 'three' | 'favorite' | 'signin' | 'random'
export type MiniTaskState = {
  day: string; played: string[]; favoriteToday: boolean; favorites: string[];
  claims: Partial<Record<MiniReward, boolean>>; earned: number; streak: number; lastCheckin: string; randomMs?: number; randomClaims?: number; randomThrough?: number;
}
type Journal = { state: MiniTaskState; pending?: { before: number; after: number } }

export function miniTaskDay(now = Date.now()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
function empty(): MiniTaskState {
  return { day: miniTaskDay(), played: [], favoriteToday: false, favorites: [], claims: {}, earned: 0, streak: 0, lastCheckin: '' }
}
function readJournal(): Journal {
  const raw = localStorage.getItem(MINI_TASK_KEY)
  if (!raw) return { state: empty() }
  const parsed = JSON.parse(raw) as Journal
  if (!parsed.state || !Array.isArray(parsed.state.played) || !Array.isArray(parsed.state.favorites) || !parsed.state.claims) throw Error('任务记录无法读取，请保留浏览器数据并反馈问题。')
  return parsed
}
function today(state: MiniTaskState): MiniTaskState {
  return state.day === miniTaskDay() ? state : { ...empty(), favorites: state.favorites, streak: state.streak, lastCheckin: state.lastCheckin }
}
function publish() { window.dispatchEvent(new Event(MINI_TASK_EVENT)) }
function save(state: MiniTaskState) { localStorage.setItem(MINI_TASK_KEY, JSON.stringify({ state })); publish() }

// A durable intent precedes wallet writes. Retry finalizes the same payment;
// an ambiguous balance is never overwritten or awarded a second time.
function recover(): MiniTaskState {
  const journal = readJournal()
  if (journal.pending) {
    const { before, after } = journal.pending
    if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after) || after <= before || after > browserCoinLimit()) throw Error('奖励记录异常，请反馈问题。')
    const balance = readCoinBalance()
    if (balance !== before && balance !== after) throw Error('上次任务奖励需要核对，请保留浏览器数据并反馈问题。')
    if (balance === before) {
      localStorage.setItem(COIN_BALANCE_STORAGE_KEY, String(after))
      if (readCoinBalance() !== after) throw Error('奖励保存失败，请重试。')
    }
    save(journal.state)
    window.dispatchEvent(new Event(COIN_BALANCE_EVENT))
  }
  return today(journal.state)
}
export function readMiniTasks() { const state=today(readJournal().state),checkin=readAccountCheckinSnapshot();return{...state,streak:checkin.streak,lastCheckin:checkin.lastDate,claims:{...state.claims,signin:checkin.completed}} }
export function recoverMiniTasks() { return withBrowserCoinLock(() => { const state = recover(); publish(); return state }) }
export function nextMiniStreak(state: MiniTaskState) {
  if (state.lastCheckin === miniTaskDay()) return state.streak
  return state.lastCheckin === miniTaskDay(Date.now() - 86400000) ? state.streak + 1 : 1
}
export function miniTaskEligible(state: MiniTaskState, loggedIn = !!getCurrentMemberSession()) {
  const count = state.randomClaims ?? (state.claims.random ? 1 : 0)
  return { login: loggedIn, start: loggedIn && state.played.length >= 1, three: loggedIn && state.played.length >= 3, favorite: state.favoriteToday, signin: loggedIn && !readAccountCheckinSnapshot().completed, random: loggedIn && count < 5 && (state.randomMs ?? 0) >= (count + 1) * RANDOM_TASK_TARGET_MS }
}
export function hasMiniReward(state: MiniTaskState, loggedIn = !!getCurrentMemberSession()) {
  return (loggedIn && !readAccountCheckinSnapshot().completed) || state.earned < 2000 && Object.entries(miniTaskEligible(state, loggedIn)).some(([key, eligible]) => eligible && !state.claims[key as MiniReward])
}
export async function claimMiniReward(key: MiniReward) {
  if(key === 'signin'){const amount=await claimAccountCheckinReward();publish();return amount}
  return withBrowserCoinLock(() => {
    const state = recover()
    if (state.claims[key]) return 0
    const eligible = miniTaskEligible(state)
    if (!eligible[key]) throw Error(key === 'login' ? '请先登录网站。' : '请先完成任务。')
    const rewards = { login: 5, start: 10, three: 20, favorite: 10, random: 100 }
    const before = readCoinBalance(), amount = Math.min(rewards[key], 2000 - state.earned, browserCoinCapacity())
    if (amount <= 0) throw Error('今日奖励或浏览器游戏币已达上限。')
    const next: MiniTaskState = { ...state, claims: { ...state.claims, [key]: true }, earned: state.earned + amount }
    if (key === 'random') { next.randomClaims = (state.randomClaims ?? 0) + 1; next.claims.random = next.randomClaims >= 5 }
    localStorage.setItem(MINI_TASK_KEY, JSON.stringify({ state: next, pending: { before, after: before + amount } }))
    recover()
    return amount
  })
}
export async function recordMiniTaskPlay(id: string) {
  await withBrowserCoinLock(() => {
    const state = recover()
    if (!state.played.includes(id)) save({ ...state, played: [...state.played, id] })
  })
}
export async function toggleMiniFavorite(id: string) {
  await withBrowserCoinLock(() => {
    const state = recover(), exists = state.favorites.includes(id)
    save({ ...state, favoriteToday: state.favoriteToday || !exists, favorites: exists ? state.favorites.filter(item => item !== id) : [...state.favorites, id] })
  })
}

const RANDOM_SELECTION_KEY = 'ucg-mini-random-selection-v1'
export function markMiniRandomGame(id: string) {
  try { sessionStorage.setItem(RANDOM_SELECTION_KEY, JSON.stringify({ id, day: miniTaskDay() })) } catch { /* Random navigation remains available. */ }
}
export function isMiniRandomGame(id: string) {
  try { const selected = JSON.parse(sessionStorage.getItem(RANDOM_SELECTION_KEY) || 'null'); return selected?.id === id } catch { return false }
}
export async function recordMiniRandomTime(id: string, milliseconds: number, day: string, intervalStart: number, intervalEnd: number) {
  if (!isMiniRandomGame(id) || day !== miniTaskDay() || !Number.isFinite(milliseconds) || !Number.isFinite(intervalStart) || !Number.isFinite(intervalEnd) || milliseconds <= 0) return
  await withBrowserCoinLock(() => {
    const state = recover()
    if (state.claims.random) return
    // Merge overlaps across tabs and persist a monotonic cursor for this day.
    const last = state.randomThrough ?? 0
    const elapsed = Math.max(0, Math.min(milliseconds, intervalEnd - Math.max(last, intervalStart)))
    if (elapsed <= 0) return
    save({ ...state, randomMs: Math.min(5 * RANDOM_TASK_TARGET_MS, (state.randomMs ?? 0) + elapsed), randomThrough: intervalEnd })
  })
}
