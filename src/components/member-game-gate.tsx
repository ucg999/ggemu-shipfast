import { useEffect, useState, type ReactNode } from 'react'
import { getMemberSession, requestMemberLogin, useMemberSession } from '#/lib/member-client'
import { GUEST_TRIAL_EXHAUSTED } from '#/lib/coin-guest-trial'

export function MemberGameGate({ children }: { children: ReactNode; locale: string; name: string }) {
  const member = useMemberSession()
  const [exhausted, setExhausted] = useState(false)
  useEffect(() => {
    void getMemberSession({ reuseRecent: true }).catch(() => {})
    const show = () => setExhausted(true)
    window.addEventListener(GUEST_TRIAL_EXHAUSTED, show)
    return () => window.removeEventListener(GUEST_TRIAL_EXHAUSTED, show)
  }, [])
  return <>{children}{exhausted && !member ? <div role="dialog" aria-label="游客试玩结束" className="fixed bottom-4 left-1/2 z-[9999] w-[min(92vw,360px)] -translate-x-1/2 rounded-xl border border-base-300 bg-base-100 p-5 shadow-xl">
    <p className="mb-3 text-sm">本款游戏的 5 局游客试玩已用完，登录账号后可继续玩。当前余币仍可退回。</p>
    <button className="btn btn-sm" onClick={requestMemberLogin}>登录账号</button>
    <button className="btn btn-sm btn-ghost ml-2" onClick={() => setExhausted(false)}>返回游戏</button>
  </div> : null}</>
}
