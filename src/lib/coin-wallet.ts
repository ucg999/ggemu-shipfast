import { MAX_BROWSER_COIN_BALANCE, VIP_COIN_BALANCE } from './member-coin-limits.ts'
import { getCurrentMemberSession, memberServerTime, spendMemberCoinsOptimistic } from './member-client.ts'
import { getMemberLevel, MEMBER_LEVELS } from './member-level.ts'

export const COIN_BALANCE_STORAGE_KEY = 'game-adventure-coin-balance'
export const COIN_BALANCE_EVENT = 'game-adventure-coin-balance-change'
export const MAX_COIN_BALANCE = MAX_BROWSER_COIN_BALANCE
export function browserCoinLimit() {
  return getCurrentMemberSession()?.isVip ? VIP_COIN_BALANCE : MAX_BROWSER_COIN_BALANCE
}
export function browserCoinCapacity() {
  return Math.max(0, browserCoinLimit() - readCoinBalance())
}

export async function withBrowserCoinLock<T>(operation: () => T | Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks
  return locks ? locks.request('ggemu-browser-coins', operation) : operation()
}

export type CoinRankId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master' | 'king' | 'legend'

export type CoinRank = {
  id: CoinRankId
  name: string
  icon: string
  min: number
  max: number
  multiplier: number
}

export const COIN_RANKS: ReadonlyArray<CoinRank> = [
  { id: 'bronze', name: '青铜', icon: '/images/ranks/青铜.png', min: 0, max: 99, multiplier: 1 },
  { id: 'silver', name: '白银', icon: '/images/ranks/白银.png', min: 100, max: 499, multiplier: 2 },
  { id: 'gold', name: '黄金', icon: '/images/ranks/黄金.png', min: 500, max: 999, multiplier: 3 },
  { id: 'platinum', name: '铂金', icon: '/images/ranks/铂金.png', min: 1_000, max: 1_999, multiplier: 4 },
  { id: 'diamond', name: '钻石', icon: '/images/ranks/钻石.png', min: 2_000, max: 4_999, multiplier: 5 },
  { id: 'master', name: '大师', icon: '/images/ranks/大师.png', min: 5_000, max: 9_999, multiplier: 6 },
  { id: 'king', name: '王者', icon: '/images/ranks/王者.png', min: 10_000, max: 49_999, multiplier: 8 },
  { id: 'legend', name: '传奇', icon: '/images/ranks/传奇.png', min: 50_000, max: VIP_COIN_BALANCE, multiplier: 10 },
]

const DAILY_GAME_MULTIPLIER_STORAGE_KEY = 'game-adventure-daily-game-multipliers'
const DAILY_CHECK_IN_STORAGE_KEY = 'ucg999-account-checkin-v1:'
const PENDING_RANDOM_GAME_MULTIPLIER_KEY = 'game-adventure-pending-random-game-multiplier'
const GAME_PLAY_STARTED_STORAGE_PREFIX = 'game-adventure-play-started:'

type DailyGameMultipliers = {
  date: string
  games: Record<string, number>
}

export function readCoinBalance() {
  try {
    return Math.min(
      VIP_COIN_BALANCE,
      Math.max(0, Math.floor(Number(window.localStorage.getItem(COIN_BALANCE_STORAGE_KEY)) || 0)),
    )
  } catch {
    return 0
  }
}

export function readSpendableCoinBalance() {
  return readCoinBalance() + (getCurrentMemberSession()?.coinBalance ?? 0)
}

export function readMemberCoinBalance() {
  return getCurrentMemberSession()?.coinBalance ?? 0
}

export function spendMemberCoinBalance(amount: number) {
  return spendMemberCoinsOptimistic(Math.max(0, Math.floor(amount)))
}

export function addCoinBalance(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) return readCoinBalance()
  const current = readCoinBalance()
  const next = current + Math.min(Math.max(0, browserCoinLimit() - current), Math.floor(amount))

  try {
    window.localStorage.setItem(COIN_BALANCE_STORAGE_KEY, String(next))
    window.dispatchEvent(new CustomEvent(COIN_BALANCE_EVENT, { detail: next }))
  } catch {
    return current
  }

  return next
}

export function setCoinBalance(amount: number) {
  const next = Math.min(Math.max(readCoinBalance(), browserCoinLimit()), Math.max(0, Math.floor(Number(amount) || 0)))
  try {
    window.localStorage.setItem(COIN_BALANCE_STORAGE_KEY, String(next))
    window.dispatchEvent(new CustomEvent(COIN_BALANCE_EVENT, { detail: next }))
  } catch {
    return readCoinBalance()
  }
  return next
}

export function getCoinRank(balance = readCoinBalance()) {
  const safeBalance = Math.min(VIP_COIN_BALANCE, Math.max(0, Math.floor(balance)))
  return [...COIN_RANKS].reverse().find(rank => safeBalance >= rank.min) ?? COIN_RANKS[0]
}

export function hasCoinRank(requiredRank: CoinRankId, _balance = readCoinBalance()) {
  const currentIndex = MEMBER_LEVELS.findIndex(rank => rank.id === getMemberLevel(getCurrentMemberSession()?.playtimeMs).id)
  const requiredIndex = MEMBER_LEVELS.findIndex(rank => rank.id === requiredRank)
  return requiredIndex >= 0 && currentIndex >= requiredIndex
}

export function addCoinReward(amount: number, maximumAward = MAX_COIN_BALANCE) {
  const current = readCoinBalance()
  const isMember = Boolean(getCurrentMemberSession())
  const rankMultiplier = isMember ? getMemberLevel(getCurrentMemberSession()?.playtimeMs).multiplier : 1
  const checkInMultiplier = getDailyCheckInMultiplier()
  const multiplier = isMember ? combineCoinMultipliers(rankMultiplier, checkInMultiplier) : checkInMultiplier
  const requested = calculateCappedCoinReward(amount, multiplier, maximumAward)
  const balance = requested > 0 ? addCoinBalance(requested) : current
  return { awarded: Math.max(0, balance - current), balance, checkInMultiplier, multiplier, rankMultiplier }
}

export function combineCoinMultipliers(rankMultiplier: number, checkInMultiplier: number) {
  const rank = Math.max(1, Math.floor(Number(rankMultiplier) || 1))
  const checkIn = Math.max(1, Math.floor(Number(checkInMultiplier) || 1))
  return rank + checkIn
}

export function calculateCappedCoinReward(
  amount: number,
  multiplier: number,
  maximumAward = MAX_COIN_BALANCE,
) {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  const safeMultiplier = Number.isFinite(multiplier)
    ? Math.max(0, Math.floor(multiplier))
    : 0
  const rewardLimit = Number.isFinite(maximumAward)
    ? Math.max(0, Math.floor(maximumAward))
    : MAX_COIN_BALANCE
  return Math.min(Math.floor(amount) * safeMultiplier, rewardLimit)
}

export function getDailyCheckInMultiplier() {
 if(typeof window==='undefined')return 1
 const id=getCurrentMemberSession()?.id;if(!id)return 1
 try{const state=JSON.parse(window.localStorage.getItem(DAILY_CHECK_IN_STORAGE_KEY+id)||'null');const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(memberServerTime());return state?.memberId===id&&state.day===day&&state.completed?Math.max(1,Math.floor(Number(state.streak))||1):1}catch{return 1}
}

export function pickRandomGameCoinMultiplier() {
  const choices = Math.random() < 0.8
    ? [2, 2, 2, 2, 3, 3, 3, 4, 4, 5]
    : [6, 6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 9, 9, 10]
  return choices[Math.floor(Math.random() * choices.length)] ?? 2
}

export function prepareRandomGameCoinMultiplier() {
  if (!getCurrentMemberSession()) return 1
  const multiplier = pickRandomGameCoinMultiplier()
  try {
    window.sessionStorage.setItem(PENDING_RANDOM_GAME_MULTIPLIER_KEY, String(multiplier))
  } catch {
    // Random navigation still works when session storage is unavailable.
  }
  return multiplier
}

export function consumeRandomGameCoinMultiplier(gameId: string) {
  if (!gameId || !getCurrentMemberSession()) return 1
  try {
    const multiplier = Math.max(1, Math.min(20, Math.floor(Number(window.sessionStorage.getItem(PENDING_RANDOM_GAME_MULTIPLIER_KEY))) || 1))
    window.sessionStorage.removeItem(PENDING_RANDOM_GAME_MULTIPLIER_KEY)
    if (multiplier > 1) setDailyGameCoinMultiplier(gameId, multiplier)
    return multiplier
  } catch {
    return 1
  }
}

export function spendCoinBalance(amount: number) {
  const cost = Math.max(0, Math.floor(amount))
  const current = readCoinBalance()
  if (cost === 0) return true
  const browserCost = Math.min(current, cost)
  const memberCost = cost - browserCost
  if (memberCost > 0 && !spendMemberCoinsOptimistic(memberCost)) return false
  if (!browserCost) return true

  const next = current - browserCost
  try {
    window.localStorage.setItem(COIN_BALANCE_STORAGE_KEY, String(next))
    window.dispatchEvent(new CustomEvent(COIN_BALANCE_EVENT, { detail: next }))
    return true
  } catch {
    return false
  }
}

export function spendBrowserCoinBalance(amount: number) {
  const cost = Math.max(0, Math.floor(amount))
  const current = readCoinBalance()
  if (cost === 0) return true
  if (current < cost) return false
  const next = current - cost
  try {
    window.localStorage.setItem(COIN_BALANCE_STORAGE_KEY, String(next))
    window.dispatchEvent(new CustomEvent(COIN_BALANCE_EVENT, { detail: next }))
    return true
  } catch {
    return false
  }
}

export function setDailyGameCoinMultiplier(gameId: string, multiplier: number) {
  if (!gameId || multiplier < 2 || !getCurrentMemberSession()) return
  const safeMultiplier = Math.max(2, Math.min(20, Math.floor(multiplier)))
  const today = getLocalDateKey(new Date())
  const current = readDailyGameMultipliers()
  const games = current.date === today ? current.games : {}

  try {
    window.localStorage.setItem(
      DAILY_GAME_MULTIPLIER_STORAGE_KEY,
      JSON.stringify({ date: today, games: { ...games, [gameId]: safeMultiplier } }),
    )
  } catch {
    // The game remains playable when storage is unavailable.
  }
}

export function getDailyGameCoinMultiplier(gameId: string) {
  if (!getCurrentMemberSession()) return 1
  const current = readDailyGameMultipliers()
  if (current.date !== getLocalDateKey(new Date())) return 1
  return Math.max(1, Math.min(20, Math.floor(Number(current.games[gameId])) || 1))
}

export function markGamePlayStarted(gameId: string) {
  if (!gameId) return
  try {
    window.localStorage.setItem(
      `${GAME_PLAY_STARTED_STORAGE_PREFIX}${gameId}`,
      String(Date.now()),
    )
  } catch {
    // The timer falls back to the game screen load time.
  }
}

export function consumeGamePlayStartedAt(gameId: string) {
  const key = `${GAME_PLAY_STARTED_STORAGE_PREFIX}${gameId}`
  try {
    const startedAt = Number(window.localStorage.getItem(key))
    window.localStorage.removeItem(key)
    return Number.isFinite(startedAt) && startedAt > Date.now() - 60_000
      ? startedAt
      : Date.now()
  } catch {
    return Date.now()
  }
}

function readDailyGameMultipliers(): DailyGameMultipliers {
  try {
    const stored = window.localStorage.getItem(DAILY_GAME_MULTIPLIER_STORAGE_KEY)
    const parsed = stored ? (JSON.parse(stored) as Partial<DailyGameMultipliers>) : null
    return {
      date: typeof parsed?.date === 'string' ? parsed.date : '',
      games: parsed?.games && typeof parsed.games === 'object' ? parsed.games : {},
    }
  } catch {
    return { date: '', games: {} }
  }
}

function getLocalDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
