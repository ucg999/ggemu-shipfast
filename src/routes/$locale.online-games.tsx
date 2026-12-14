import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState, useRef } from 'react'
import { GameFavoriteButton } from '#/components/game-favorite-button'
import { PspLikeButton } from '#/components/psp-like-button'
import { SiteLayout } from '#/components/site-layout'
import { normalizeLocale } from '#/lib/i18n'
import { MEMBER_SESSION_EVENT, requestMemberLogin } from '#/lib/member-client'

export const Route = createFileRoute('/$locale/online-games')({
  head: () => ({ meta: [{ title: '怀旧网游 · 奇迹 MU | UCG999' }] }),
  component: OnlineGames,
})

function OnlineGames() {
  const locale = normalizeLocale(Route.useParams().locale)
  const [status, setStatus] = useState('loading')
  const pending = useRef(false)
  function launch() {
    const room = new URLSearchParams(location.search).get('room') ?? ''
    location.assign('/api/mu/index.html' + (/^\d{6}$/.test(room) ? '?room=' + room : ''))
  }
  useEffect(() => {
    let revision = 0
    async function check() {
      const current = ++revision
      try {
        const res = await fetch('/api/mu/session', { cache: 'no-store' })
        const local = res.ok && (await res.json()).scope === 'local-preview'
        if (current !== revision) return
        if (local) { setStatus('local'); return }
        if (res.ok && pending.current) { launch(); return }
        setStatus(res.ok ? 'ready' : res.status === 401 ? 'guest' : 'error')
      } catch { if (current === revision) setStatus('error') }
    }
    window.addEventListener(MEMBER_SESSION_EVENT, check)
    window.addEventListener('pageshow', check)
    void check()
    return () => {
      revision++
      window.removeEventListener(MEMBER_SESSION_EVENT, check)
      window.removeEventListener('pageshow', check)
    }
  }, [])
  function start() {
    if (status === 'guest') { pending.current = true; requestMemberLogin() }
    else if (status === 'ready' || status === 'local') launch()
    else location.reload()
  }
  return <SiteLayout locale={locale}>
    <main className="mx-auto w-full max-w-5xl px-5 py-8">
      <h1 className="mb-5 text-2xl font-bold">怀旧网游</h1>
      <article className="flex flex-col overflow-hidden rounded-2xl bg-[#0b1728] text-white shadow-lg sm:flex-row">
        <img className="w-full sm:w-2/5" width="1086" height="1448" src="/mu-classic-poster.png" alt="奇迹 MU 怀旧版" />
        <div className="flex flex-1 flex-col justify-center p-7 sm:p-12">
          <p className="mb-3 text-sm text-amber-300">UCG999 奇迹区</p>
          <h2 className="text-3xl font-bold">奇迹 MU · 怀旧版</h2>
          <p className="mt-5 text-slate-200">独自探索勇者大陆，或邀请好友组队冒险。每个房间最多 5 人。</p>
          <div className="mt-5 flex items-center gap-4">
            <PspLikeButton className="rounded-full bg-white px-3 py-2" gameId="mu-classic" locale={locale} />
            <GameFavoriteButton className="btn-sm border-slate-500 text-white" gameId="mu-classic" name="奇迹 MU · 怀旧版" platform="怀旧网游" cover="/mu-classic-poster.png" locale={locale} />
          </div>
          <button onClick={start} id="mu-launch" disabled={status === 'loading'} className="mt-7 w-fit cursor-pointer rounded-lg bg-amber-400 px-7 py-3 font-bold text-slate-950 hover:bg-amber-300">
            {{loading:'检查登录状态…',ready:'进入游戏',local:'直接试玩',guest:'登录并进入',error:'重新检查登录'}[status]}
          </button>
          {status === 'local' && <button className="mt-3 w-fit cursor-pointer text-sm text-amber-200 underline" onClick={() => { pending.current = true; requestMemberLogin() }}>登录后使用账号存档</button>}
          <p className="mt-4 text-sm leading-6 text-slate-300">进度自动保存在本机。换设备前请手动保存到账号，再用同一账号登录并导入。</p>
        </div>
      </article>
    </main>
  </SiteLayout>
}
