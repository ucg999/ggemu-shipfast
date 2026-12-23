import { getGameDetail } from '#/lib/ggemu'
import { games } from '#/lib/online-games'
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState, useRef } from 'react'
import { GameFavoriteButton } from '#/components/game-favorite-button'
import { addPspGameLike, PspLikeButton } from '#/components/psp-like-button'
import { SiteLayout } from '#/components/site-layout'
import { normalizeLocale } from '#/lib/i18n'
import { MEMBER_SESSION_EVENT, requestMemberLogin } from '#/lib/member-client'

export const Route = createFileRoute('/$locale/online-games')({
  head: () => ({ meta: [{ title: '怀旧网游 | UCG999' }] }),
  loader: async () => Object.fromEntries(await Promise.all(games.filter(game => game.id !== 'mu-classic').map(async game => {
    const detail = await getGameDetail({ data: { id: game.id } }).catch(() => null)
    return [game.id, typeof detail?.views_count === 'number' ? Math.max(0, detail.views_count) : null] as const
  }))),
  component: OnlineGames,
})

function OnlineGames() {
  const views = Route.useLoaderData()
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
        const guest = res.ok && ['guest', 'local-preview'].includes((await res.json()).scope)
        if (current !== revision) return
        if (direct && location.hash === '#mu-classic' && (res.ok || res.status === 401)) {
          history.replaceState(history.state, '', location.pathname + location.search)
          if (res.ok && (!guest || !new URLSearchParams(location.search).has('room'))) { launch(); return }
          pending.current = true
          requestMemberLogin()
        }
        if (guest) { setStatus('guest'); return }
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
    if (status === 'guest' && new URLSearchParams(location.search).has('room')) { pending.current = true; requestMemberLogin() }
    else if (status === 'ready' || status === 'guest') launch()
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
              {mu ? <PspLikeButton displayOnly className="psp-library-like" gameId={id} locale={locale} /> : <span className="ml-auto flex shrink-0 items-center gap-1 text-xs tabular-nums text-black/50" title="浏览次数" aria-label={views[id] == null ? '浏览次数暂不可用' : `浏览次数 ${views[id]}`}><i className="ri-heart-line" aria-hidden="true" />{views[id]?.toLocaleString(locale) ?? '—'}</span>}
            </div>
          </>
          const style = 'block w-full cursor-pointer text-left transition hover:brightness-105 focus-visible:outline-offset-[-3px]'
          return <article key={id} className="overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-sm">
            {mu ? <button type="button" className={style} onClick={start} id="mu-launch" disabled={status === 'loading'}>{content}</button>
              : <a className={style} href={'/' + locale + '/games/' + id}>{content}</a>}
            <div className="mx-2 flex items-center justify-between border-t border-slate-100 py-2 sm:mx-4">
              <span className="text-xs text-slate-600">{mu && status === 'guest' ? '游客单机 · 登录联机' : '单机 · 联机'}</span>
              <GameFavoriteButton className="btn-xs border-0 text-xs [&>span]:hidden" gameId={id} name={name} platform="怀旧网游" cover={cover} locale={locale} />
            </div>
          </article>
        })}
      </div>
      <p className="mt-5 text-sm leading-6">奇迹 MU · 怀旧版支持游客单机试玩，游客进度只保存在当前浏览器，与账号存档分开。登录后可联机，经验和掉落按房主的 VIP 等级计算。</p>
      {status === 'guest' && <button className="text-sm underline" onClick={() => { pending.current = true; requestMemberLogin() }}>登录后联机</button>}
    </main>
  </SiteLayout>
}
