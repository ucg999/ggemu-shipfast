import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState, useRef } from 'react'
import { GameFavoriteButton } from '#/components/game-favorite-button'
import { addPspGameLike, PspLikeButton } from '#/components/psp-like-button'
import { SiteLayout } from '#/components/site-layout'
import { normalizeLocale } from '#/lib/i18n'
import { MEMBER_SESSION_EVENT, requestMemberLogin } from '#/lib/member-client'

export const Route = createFileRoute('/$locale/online-games')({
  head: () => ({ meta: [{ title: '怀旧网游 | UCG999' }] }),
  component: OnlineGames,
})

const games = [
  { id: 'mu-classic', name: '奇迹 MU · 怀旧版', cover: '/mu-classic-poster.png', genre: '角色扮演 · 1–5 人' },
  { id: 'legend-of-mir-2-html5-2001', name: '热血传奇', cover: '/online-mir2.png', genre: '角色扮演' },
  { id: 'maplestory-html5-2003', name: '冒险岛', cover: '/online-maple.png', genre: '横版冒险' },
  { id: 'kartrider-html5-2026', name: '跑跑卡丁车', cover: '/online-kart.png', genre: '休闲竞速' },
  { id: 'bomb-and-bubble-html5-2001', name: '泡泡堂', cover: '/online-bubble.png', genre: '休闲对战' },
  { id: 'stone-age-online-html5-1999', name: '石器时代', cover: '/online-stone.png', genre: '回合制冒险' },
]

function OnlineGames() {
  function countEntry(id: string) {
    void addPspGameLike(id).catch(() => {})
  }
  const locale = normalizeLocale(Route.useParams().locale)
  const [status, setStatus] = useState('loading')
  const pending = useRef(false)
  function launch() {
    const room = new URLSearchParams(location.search).get('room') ?? ''
    pending.current = false
    countEntry('mu-classic')
    location.assign('/api/mu/index.html' + (/^\d{6}$/.test(room) ? '?room=' + room : ''))
  }
  useEffect(() => {
    let revision = 0
    const direct = location.hash === '#mu-classic'
    async function check() {
      const current = ++revision
      try {
        const res = await fetch('/api/mu/session', { cache: 'no-store' })
        const local = res.ok && (await res.json()).scope === 'local-preview'
        if (current !== revision) return
        if (direct && location.hash === '#mu-classic' && (res.ok || res.status === 401)) {
          history.replaceState(history.state, '', location.pathname + location.search)
          if (res.ok) { launch(); return }
          pending.current = true
          requestMemberLogin()
        }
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
    <main className="mx-auto w-full max-w-6xl px-3 pb-6 pt-24 sm:px-6 lg:pt-8">
      <h1 className="mb-5 text-2xl font-bold">怀旧网游</h1>
      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        {games.map(({ id, name, cover, genre }) => {
          const mu = id === 'mu-classic'
          const content = <>
            <img className="aspect-[3/4] w-full object-cover" width="1086" height="1448" src={cover} alt="" />
            <div className="flex items-center justify-between gap-1 px-2 py-3 sm:px-4">
              <div className="min-w-0">
                <h2 className="text-sm font-bold sm:text-lg">{name}</h2>
                <p className="mt-1 text-xs text-slate-500">{genre}</p>
              </div>
              <PspLikeButton displayOnly className="psp-library-like" gameId={id} locale={locale} />
            </div>
          </>
          const style = 'block w-full cursor-pointer text-left transition hover:brightness-105 focus-visible:outline-offset-[-3px]'
          return <article key={id} className="overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-sm">
            {mu ? <button type="button" className={style} onClick={start} id="mu-launch" disabled={status === 'loading'}>{content}</button>
              : <a className={style} href={'/' + locale + '/games/' + id} onClick={() => countEntry(id)}>{content}</a>}
            <div className="mx-2 flex items-center justify-between border-t border-slate-100 py-2 sm:mx-4">
              <span className="text-xs text-slate-600">单机 · 联机</span>
              <GameFavoriteButton className="btn-xs border-0 text-xs [&>span]:hidden" gameId={id} name={name} platform="怀旧网游" cover={cover} locale={locale} />
            </div>
          </article>
        })}
      </div>
      <p className="mt-5 text-sm leading-6">奇迹 MU · UCG999 奇迹区进度自动保存在本机。换设备前请手动保存到账号，再用同一账号登录并导入。</p>
      {status === 'local' && <button className="text-sm underline" onClick={() => { pending.current = true; requestMemberLogin() }}>登录后使用账号存档</button>}
    </main>
  </SiteLayout>
}
