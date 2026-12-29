import { MAX_BROWSER_COIN_TRANSFER, VIP_COIN_BALANCE } from './member-coin-limits.ts'
import { useEffect, useState, useSyncExternalStore } from 'react'

export const MEMBER_SESSION_EVENT = 'ucg999-member-session-change'
export const MEMBER_LOGIN_REQUEST_EVENT = 'ucg999-member-login-request'

export type MemberSession = {
  id: string
  username: string
  displayName: string
  coinBalance: number
  isVip?: boolean
  vipUntilMs?: number
  playerNumber: number
  needsNickname: boolean
  nicknameConflict?: boolean
  avatarRevision?: string
  playtimeMs?: number
}

let currentMember: MemberSession | null = null
type MemberSessionResult = { member: MemberSession | null; remainingToday: number; nextTransferAt: number }
let memberSessionRequest: Promise<MemberSessionResult> | null = null
let sessionRevision = 0
let memberSessionSnapshot: { expiresAt: number; value: MemberSessionResult } | undefined
const memberListeners = new Set<() => void>()
let serverClockOffsetMs = 0
export const memberServerTime = () => Date.now() + serverClockOffsetMs

function publishMember(member: MemberSession | null) {
  memberSessionSnapshot = undefined
  if (member && currentMember?.id === member.id) member = {
    ...member,
    avatarRevision: member.avatarRevision ?? currentMember.avatarRevision,
    nicknameConflict: member.nicknameConflict ?? (currentMember.displayName === member.displayName && currentMember.nicknameConflict),
    playtimeMs: Math.max(member.playtimeMs ?? 0, currentMember.playtimeMs ?? 0),
  }
  currentMember = member
  memberListeners.forEach(listener => listener())
  if (typeof window !== 'undefined') {
    document.documentElement.dataset.memberVip = member?.isVip ? 'true' : 'false'
    document.documentElement.dataset.memberLoggedIn = member ? 'true' : 'false'
    window.dispatchEvent(new CustomEvent(MEMBER_SESSION_EVENT, { detail: member }))
  }
}

export function syncMemberPlaytime(memberId: string, playtimeMs: number) {
  if (currentMember?.id === memberId && Number.isSafeInteger(playtimeMs) && playtimeMs > (currentMember.playtimeMs ?? 0)) {
    publishMember({ ...currentMember, playtimeMs })
  }
}

export function useMemberSession(enabled = true) {
  return useSyncExternalStore(
    listener => {
      if (!enabled) return () => {}
      memberListeners.add(listener)
      return () => memberListeners.delete(listener)
    },
    () => enabled ? currentMember : null,
    () => null,
  )
}

export function getCurrentMemberSession() {
  return currentMember
}

export function notifyMemberAvatarChanged(memberId: string) {
  if (currentMember?.id === memberId) publishMember({ ...currentMember, avatarRevision: crypto.randomUUID() })
}

export function syncMemberCoinBalance(memberId: string, balance: number) {
  if (!currentMember || currentMember.id !== memberId || !Number.isSafeInteger(balance) || balance < 0 || balance > VIP_COIN_BALANCE) return
  if (currentMember.coinBalance !== balance) publishMember({ ...currentMember, coinBalance: balance })
}

export function useRequiredMemberAccess(enabled = true) {
  const member = useMemberSession()
  const [checked, setChecked] = useState(!enabled)

  useEffect(() => {
    if (!enabled) {
      setChecked(true)
      return
    }
    let cancelled = false
    void getMemberSession({ reuseRecent: true }).then(({ member: sessionMember }) => {
      if (cancelled) return
      setChecked(true)
      if (!sessionMember || sessionMember.needsNickname) requestMemberLogin()
    }).catch(() => {
      if (cancelled) return
      setChecked(true)
    })
    return () => { cancelled = true }
  }, [enabled])

  return { checked, member }
}

export function requestMemberLogin() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(MEMBER_LOGIN_REQUEST_EVENT))
}

export async function getMemberSession({ reuseRecent = true, force = false } = {}): Promise<MemberSessionResult> {
  if (memberSessionRequest) return memberSessionRequest
  if (!force && reuseRecent && memberSessionSnapshot && Date.now() < memberSessionSnapshot.expiresAt) return memberSessionSnapshot.value

  const revision = sessionRevision
  memberSessionRequest = (async () => {
    const response = await fetch(force ? '/api/member?refresh=1' : '/api/member', { credentials: 'same-origin' })
    if (!response.ok) throw new Error(`member_session_request_failed:${response.status}`)
    const data = await response.json() as { member: MemberSession | null; remainingToday?: number; nextTransferAt?: number; serverNow?: number }
    if (revision !== sessionRevision) return getMemberSession()
    if (Number.isFinite(data.serverNow)) serverClockOffsetMs = data.serverNow! - Date.now()
    // Only a successful response is authoritative. A network/database error must
    // never turn a signed-in player into a guest in the browser.
    publishMember(data.member)
    const value = { member: currentMember, remainingToday: data.remainingToday ?? MAX_BROWSER_COIN_TRANSFER, nextTransferAt: data.nextTransferAt ?? 0 }
    const updatedAt = Math.min(Date.now(), Number(response.headers.get('X-Data-Updated-At')) || Date.now())
    const remaining = data.member?.vipUntilMs == null ? Infinity : Math.max(0, data.member.vipUntilMs - memberServerTime())
    memberSessionSnapshot = { expiresAt: Math.min(updatedAt + 3_600_000, Date.now() + remaining), value }
    return value
  })().finally(() => {
    if (revision === sessionRevision) memberSessionRequest = null
  })

  return memberSessionRequest
}

export async function submitMemberCredentials(action: 'login' | 'register' | 'reset-password', username: string, password: string, recoveryCode?: string, invitationCode?: string, email?: string, emailCode?: string) {
  const response = await fetch('/api/member', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, username, password, recoveryCode, invitationCode, ...(action === 'register' ? { email, emailCode } : {}) }),
  })
  const data = await response.json() as { error?: string; member?: MemberSession; recoveryCode?: string; needsNickname?: boolean; serverNow?: number; suggestEmailBinding?: boolean }
  if (!response.ok || !data.member) throw new Error(data.error || '操作失败')
  return { ...acceptLogin(data.member,data), suggestEmailBinding: data.suggestEmailBinding === true }
}

function acceptLogin(member: MemberSession, data: {serverNow?: number; recoveryCode?: string; needsNickname?: boolean}) {
  sessionRevision++
  memberSessionRequest = null
  if (Number.isFinite(data.serverNow)) serverClockOffsetMs = data.serverNow! - Date.now()
  publishMember(member)
  try { localStorage.setItem('ucg-member-access-revision', JSON.stringify({ loggedIn: true, at: Date.now() })) } catch { /* Login does not depend on browser storage. */ }
  return { member, recoveryCode: data.recoveryCode, needsNickname: data.needsNickname ?? false }
}

export async function submitEmailLogin(email: string, emailCode: string, invitationCode: string) {
  const response = await fetch('/api/member', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'email-code-login', email, emailCode, invitationCode }),
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || '登录失败，请重试')
  if (data.needsInvitation && typeof data.exchangeTicket === 'string') return { ticket: data.exchangeTicket as string }
  if (!data.member) throw Error('登录未完成，请重试')
  acceptLogin(data.member,data)
  return { member: data.member as MemberSession }
}

export async function updateMemberNickname(nickname: string) {
  const response = await fetch('/api/member', {
    method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'set-nickname', nickname }),
  })
  const data = await response.json() as { error?: string; member?: MemberSession }
  if (!response.ok || !data.member) throw new Error(data.error || '昵称保存失败')
  publishMember(data.member)
  return data.member
}

export async function updateMemberPassword(action: 'change-password' | 'new-recovery-code', currentPassword: string, newPassword?: string) {
  const response = await fetch('/api/member', {
    method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, currentPassword, newPassword }),
  })
  const data = await response.json() as { error?: string; recoveryCode?: string }
  if (!response.ok) throw new Error(data.error || '操作失败')
  return data
}

export async function logoutMember() {
  const response = await fetch('/api/member', { method: 'DELETE', credentials: 'same-origin' })
  if (!response.ok) throw Error('退出登录失败，请重试')
  sessionRevision++
  memberSessionRequest = null
  publishMember(null)
  try { localStorage.setItem('ucg-member-access-revision', JSON.stringify({ loggedIn: false, at: Date.now() })) } catch { /* Logout still completes. */ }
  window.dispatchEvent(new Event('ucg-member-logout'))
}

export async function transferBrowserCoinsToMember(amount: number, expectedMember: string, idempotencyKey: string) {
  const response = await fetch('/api/member', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, expectedMember, idempotencyKey }),
  })
  const data = await response.json() as { error?: string; member?: MemberSession; availableTomorrow?: boolean; remainingToday?: number; transferred?: number; nextTransferAt?: number }
  if (!response.ok) throw Object.assign(new Error(data.error || '转入失败'), { rejected: [400, 404, 429].includes(response.status) })
  if (data.member?.id !== expectedMember || data.transferred !== amount) throw Error('转入回执异常，请重新打开账号核对')
  if (currentMember?.id === expectedMember) {
    sessionRevision++
    memberSessionRequest = null
    publishMember(data.member)
  }
  return { member: data.member, availableTomorrow: data.availableTomorrow, remainingToday: data.remainingToday ?? 0, transferred: data.transferred, nextTransferAt: data.nextTransferAt ?? 0 }
}

export function spendMemberCoinsOptimistic(amount: number) {
  const cost = Math.max(0, Math.floor(amount))
  if (cost === 0) return true
  if (!currentMember || currentMember.coinBalance < cost) return false

  const previous = currentMember
  publishMember({ ...previous, coinBalance: previous.coinBalance - cost })
  if (previous.id === 'local-owner-00001') return true
  void fetch('/api/member', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'spend', amount: cost, idempotencyKey: crypto.randomUUID() }),
  }).then(async (response) => {
    const data = await response.json() as { member?: MemberSession }
    if (!response.ok || !data.member) throw new Error('member_coin_spend_failed')
    publishMember(data.member)
  }).catch(async () => {
    const account = await getMemberSession().catch(() => null)
    if (!account?.member) publishMember(previous)
  })
  return true
}
