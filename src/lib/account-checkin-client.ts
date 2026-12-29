import { browserCoinCapacity, browserCoinLimit } from './coin-wallet.ts'
import { getCurrentMemberSession, memberServerTime } from './member-client.ts'
import {
  COIN_BALANCE_STORAGE_KEY,
  COIN_BALANCE_EVENT,
  readCoinBalance,
  withBrowserCoinLock,
} from './coin-wallet.ts'
export const ACCOUNT_CHECKIN_EVENT = 'ucg999-account-checkin-change'
export const ACCOUNT_CHECKIN_SYNC_MS = 15_000
export const ACCOUNT_CHECKIN_KEY = 'ucg999-account-checkin-v1:'
export type AccountCheckin = {
  memberId: string
  day: string
  lastDate: string
  streak: number
  completed: boolean
  nextStreak: number
  reward: number
  initialized?: boolean
}
export const accountCheckinDate = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(memberServerTime())
const fallback = (memberId = ''): AccountCheckin => ({
  memberId,
  day: accountCheckinDate(),
  lastDate: '',
  streak: 0,
  completed: false,
  nextStreak: 1,
  reward: 10,
})
export function readAccountCheckinSnapshot(): AccountCheckin {
  const id = getCurrentMemberSession()?.id
  if (!id || typeof window === 'undefined') return fallback()
  try {
    const v = JSON.parse(
      localStorage.getItem(ACCOUNT_CHECKIN_KEY + id) || 'null',
    )
    if (v?.memberId === id && v.day === accountCheckinDate()) return v
  } catch {}
  return fallback(id)
}
function publish(state: AccountCheckin) {
  localStorage.setItem(
    ACCOUNT_CHECKIN_KEY + state.memberId,
    JSON.stringify(state),
  )
  window.dispatchEvent(new Event(ACCOUNT_CHECKIN_EVENT))
}
export function readLegacyAccountCheckin() {
  const candidates: Array<{ lastDate: string; streak: number }> = []
  for (const key of [
    'game-adventure-daily-challenge',
    'ucg-mini-game-tasks-v1',
  ]) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || 'null'),
        v = parsed?.state || parsed,
        lastDate = v?.lastCompletedDate || v?.lastCheckin,
        streak = Number(v?.streak)
      if (
        typeof lastDate === 'string' &&
        Number.isSafeInteger(streak) &&
        streak > 0
      )
        candidates.push({ lastDate, streak })
    } catch {}
  }
  return candidates.sort(
    (a, b) => b.lastDate.localeCompare(a.lastDate) || b.streak - a.streak,
  )[0]
}
export function hasPendingAccountCheckin() {
  const id = getCurrentMemberSession()?.id
  if (!id) return false
  try {
    return !!localStorage.getItem(ACCOUNT_CHECKIN_KEY + 'pending:' + id)
  } catch {
    return false
  }
}
const loads = new Map<string, Promise<AccountCheckin>>(),
  loaded = new Map<string, number>()
export function refreshAccountCheckin(force = false): Promise<AccountCheckin> {
  const id = getCurrentMemberSession()?.id
  if (!id) return Promise.resolve(fallback())
  if (loads.has(id)) return loads.get(id)!
  if (!force && !hasPendingAccountCheckin() && readAccountCheckinSnapshot().initialized && Date.now() - (loaded.get(id) || 0) < ACCOUNT_CHECKIN_SYNC_MS - 1000)
    return Promise.resolve(readAccountCheckinSnapshot())
  const task = (async () => {
    if (hasPendingAccountCheckin()) await claimAccountCheckinReward()
    const before = readAccountCheckinSnapshot()
    let r = await fetch('/api/member-checkin', {
        credentials: 'same-origin',
        cache: 'no-store',
      }),
      v = await r.json()
    if (r.ok && v.state?.initialized === false) {
      r = await fetch('/api/member-checkin', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'initialize',
          memberId: id,
          legacy: readLegacyAccountCheckin(),
        }),
      })
      v = await r.json()
    }
    if (!r.ok || v.state?.memberId !== id)
      throw Error(v.error || '签到记录读取失败')
    // A claim in another tab can finish while this GET is still in flight.
    const current = readAccountCheckinSnapshot()
    if (!before.completed && !v.state.completed && current.completed && current.memberId === id && current.day === v.state.day)
      return current
    publish(v.state)
    loaded.set(id, Date.now())
    return v.state
  })().finally(() => loads.delete(id))
  loads.set(id, task)
  return task
}
async function claimAccountCheckinRewardOnce() {
  const id = getCurrentMemberSession()?.id
  if (!id) throw Error('请先登录账号')
  return withBrowserCoinLock(async () => {
    const key = ACCOUNT_CHECKIN_KEY + 'pending:' + id
    let journal = JSON.parse(localStorage.getItem(key) || 'null')
    if (!journal) {
      journal = { memberId: id, requestId: crypto.randomUUID() }
      localStorage.setItem(key, JSON.stringify(journal))
    }
    if (!journal.result) {
      const capacity = browserCoinCapacity()
      if (capacity <= 0) throw Error('浏览币已满，请先使用或转存部分浏览币')
      const r = await fetch('/api/member-checkin', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId: id,
            requestId: journal.requestId,
            capacity,
            legacy: readLegacyAccountCheckin(),
          }),
        }),
        v = await r.json()
      if (!r.ok) throw Error(v.error || '签到失败，请重试')
      if (
        v.state?.memberId !== id ||
        v.receipt !== journal.requestId ||
        !Number.isSafeInteger(v.amount) ||
        v.amount < 0
      )
        throw Error('签到奖励核对失败')
      journal.result = v
      localStorage.setItem(key, JSON.stringify(journal))
    }
    if (getCurrentMemberSession()?.id !== id)
      throw Error('账号已切换，请登录原账号完成签到奖励')
    const { state, amount } = journal.result
    if (amount && !journal.paid) {
      if (!journal.transfer) {
        const before = readCoinBalance()
        if (before + amount > browserCoinLimit())
          throw Error('浏览币空间不足，请先使用部分浏览币后重试')
        journal.transfer = { before, after: before + amount }
        localStorage.setItem(key, JSON.stringify(journal))
      }
      const { before, after } = journal.transfer,
        current = readCoinBalance()
      if (current !== before && current !== after)
        throw Error('签到奖励待核对，请保留浏览器数据')
      if (current === before)
        localStorage.setItem(COIN_BALANCE_STORAGE_KEY, String(after))
      if (readCoinBalance() !== after) throw Error('签到奖励写入失败，请重试')
      journal.paid = true
      localStorage.setItem(key, JSON.stringify(journal))
      window.dispatchEvent(new Event(COIN_BALANCE_EVENT))
    }
    publish(state)
    localStorage.removeItem(key)
    return amount
  })
}

const claims = new Map<string, Promise<number>>()
export function claimAccountCheckinReward(): Promise<number> {
  const id = getCurrentMemberSession()?.id
  if (!id) return Promise.reject(Error('请先登录账号'))
  const pending = claims.get(id)
  if (pending) return pending
  const promise = claimAccountCheckinRewardOnce().finally(() =>
    claims.delete(id),
  )
  claims.set(id, promise)
  return promise
}

