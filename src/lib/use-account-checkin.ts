import { useEffect, useState } from 'react'
import {
  getMemberSession,
  memberServerTime,
  requestMemberLogin,
  useMemberSession,
} from './member-client.ts'
import {
  ACCOUNT_CHECKIN_EVENT,
  hasPendingAccountCheckin,
  accountCheckinDate,
  claimAccountCheckinReward,
  readAccountCheckinSnapshot,
  refreshAccountCheckin,
  ACCOUNT_CHECKIN_SYNC_MS,
} from './account-checkin-client.ts'
export function useAccountCheckin() {
  const member = useMemberSession(),
    [state, setState] = useState(() => readAccountCheckinSnapshot()),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  useEffect(() => {
    void getMemberSession({ reuseRecent: true }).catch(() => {})
  }, [])
  useEffect(() => {
    let alive = true
    const read = () => {
      if (alive) setState(readAccountCheckinSnapshot())
    }
    const refresh = (force = true) => {
      read()
      if (member)
        void refreshAccountCheckin(force)
          .then(read)
          .catch((e) => {
            if (alive) setError(e.message)
          })
    }
    const visible = () => {
      if (!document.hidden) refresh(true)
    }
    read()
    if (member)
      void refreshAccountCheckin()
        .then(read)
        .catch((e) => {
          if (alive) setError(e.message)
        })
    window.addEventListener(ACCOUNT_CHECKIN_EVENT, read)
    window.addEventListener('storage', read)
    window.addEventListener('focus', visible)
    window.addEventListener('online', visible)
    document.addEventListener('visibilitychange', visible)
    const poll = member && !state.completed ? window.setInterval(() => {
      if (!document.hidden) refresh(false)
    }, ACCOUNT_CHECKIN_SYNC_MS) : undefined
    const next = Date.parse(accountCheckinDate() + 'T00:00:00+08:00') + 86400000
    const timer = window.setTimeout(
      () => refresh(true),
      Math.max(100, next - memberServerTime() + 100),
    )
    return () => {
      alive = false
      window.clearInterval(poll)
      window.clearTimeout(timer)
      window.removeEventListener(ACCOUNT_CHECKIN_EVENT, read)
      window.removeEventListener('storage', read)
      window.removeEventListener('focus', visible)
      window.removeEventListener('online', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [member?.id, state.day, state.completed])
  async function checkIn() {
    if (!member) {
      requestMemberLogin()
      return 0
    }
    if (busy) return 0
    setBusy(true)
    setError('')
    try {
      const amount = await claimAccountCheckinReward()
      setState(readAccountCheckinSnapshot())
      return amount
    } catch (e) {
      const message = e instanceof Error ? e.message : '签到失败'
      setError(message)
      window.alert(message)
      return 0
    } finally {
      setBusy(false)
    }
  }
  return {
    member,
    state: state.memberId === member?.id ? state : readAccountCheckinSnapshot(),
    busy,
    pending: hasPendingAccountCheckin(),
    error,
    checkIn,
  }
}
