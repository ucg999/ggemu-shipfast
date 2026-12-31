import { useEffect, useRef, useState, type ReactNode } from 'react'
import { checkExclusiveAccess, type Locale } from '#/lib/ggemu'
import { MEMBER_SESSION_EVENT, type MemberSession } from '#/lib/member-client'

const copy = {
  'zh-CN': ['你还没有权限可以游玩这些游戏', '返回首页'],
  'zh-TW': ['你還沒有權限可以遊玩這些遊戲', '返回首頁'],
  en: ['You don’t have permission to play these games yet.', 'Back to home'],
  ja: ['これらのゲームをプレイする権限がありません。', 'ホームに戻る'],
}

export function ExclusiveDenied({ lang }: { lang: Locale }) {
  const [message, back] = copy[lang]
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => { link.current?.focus() }, [])
  return (
    <div className="fixed inset-0 z-[2147483647] grid place-items-center bg-neutral-950 p-4">
      <div role="alertdialog" aria-modal="true" aria-labelledby="exclusive-message"
        className="w-full max-w-sm rounded-2xl border border-amber-300/25 bg-neutral-900 px-5 py-7 text-center shadow-2xl">
        <svg aria-hidden="true" className="mx-auto mb-4 size-8 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="4" y="10" width="16" height="12" rx="3" />
          <path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4" />
        </svg>
        <p id="exclusive-message" className="font-semibold text-neutral-100">{message}</p>
        <a ref={link} className="btn mt-6 rounded-full border-0 bg-amber-300 px-8 text-neutral-950 hover:bg-amber-200"
          href={'/' + lang}>{back}</a>
      </div>
    </div>
  )
}

// A router preload or history entry can outlive the session that loaded it.
export function ExclusiveAccess({ lang, children }: { lang: Locale; children: ReactNode }) {
  const [allowed, setAllowed] = useState<boolean | null>(null)
  useEffect(() => {
    let revision = 0
    const verify = async () => {
      const current = ++revision
      const ok = await checkExclusiveAccess().catch(() => false)
      if (current === revision) setAllowed(ok === true)
    }
    const clear = () => { ++revision; setAllowed(null) }
    const sessionChanged = (event: Event) => {
      if (!(event as CustomEvent<MemberSession | null>).detail?.isVip) {
        if (import.meta.env.DEV && import.meta.env.MODE === 'local-preview') {
          void verify()
          return
        }
        ++revision
        setAllowed(false)
      }
    }
    const refresh = () => { if (!document.hidden) void verify() }
    void verify()
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener(MEMBER_SESSION_EVENT, sessionChanged)
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      ++revision
      window.clearInterval(timer)
      window.removeEventListener(MEMBER_SESSION_EVENT, sessionChanged)
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  if (allowed === null) return <div aria-busy="true" className="fixed inset-0 z-[2147483647] bg-neutral-950" />
  return allowed ? children : <ExclusiveDenied lang={lang} />
}
