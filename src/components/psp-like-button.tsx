import { useEffect, useState } from 'react'

import type { Locale } from '#/lib/ggemu'
import { fetchWithTimeoutRetry } from '#/lib/fetch-with-timeout-retry'
import { hourlyData } from '#/lib/hourly-data-client'

let cachedLikes: Record<string, number> | null = null
let serverLikes: Record<string, number> = {}
const knownLikeIds = new Set<string>(['home-console-mode'])
function mergedLikes() {
  const hourly = hourlyData()
  return Object.fromEntries([...new Set([...Object.keys(serverLikes), ...knownLikeIds])].map(game => [game, Math.max(serverLikes[game] ?? 0, hourly?.confirmed('psp', game) ?? 0) + (hourly?.pending('psp', game) ?? 0)]))
}
let cachedLiked = new Set<string>()
let likesRequest: Promise<Record<string, number>> | null = null
let expiresAt = 0
const listeners = new Set<(likes: Record<string, number>) => void>()

function publish(likes: Record<string, number>) {
  cachedLikes = likes
  listeners.forEach(listener => listener(likes))
}

function loadLikes(force = false) {
  if (!force && cachedLikes && expiresAt > Date.now()) return Promise.resolve(mergedLikes())
  if (!likesRequest) likesRequest = fetchWithTimeoutRetry('/api/psp-likes' + (force ? '?refresh=1' : '')).then(async response => {
    if (!response.ok) throw new Error('psp_likes_unavailable')
    const data = await response.json() as { likes?: Record<string, number>; liked?: string[] }
    serverLikes = data.likes ?? {}
    const likes = mergedLikes()
    expiresAt = Math.min(Date.now(), Number(response.headers.get('X-Data-Updated-At')) || Date.now()) + 3_600_000
    cachedLiked = new Set(data.liked ?? [])
    publish(likes)
    return likes
  }).finally(() => { likesRequest = null })
  return likesRequest
}

export function useGameLikeCounts(enabled = true) {
  const [likes, setLikes] = useState<Record<string, number>>(() => cachedLikes ?? {})
  useEffect(() => {
    if (!enabled) return
    listeners.add(setLikes)
    void loadLikes().then(setLikes).catch(() => {})
    const timer = window.setInterval(() => void loadLikes().catch(() => {}), 3_600_000)
    return () => { listeners.delete(setLikes); clearInterval(timer) }
  }, [enabled])
  return likes
}

export async function addPspGameLike(gameId: string) {
  knownLikeIds.add(gameId)
  const hourly = hourlyData()
  if (hourly) {
    hourly.enqueue('psp', gameId)
    const likes = mergedLikes()
    const likeCount = likes[gameId] ?? 0
    cachedLiked.add(gameId)
    publish(likes)
    return { likeCount, liked: true, incremented: true }
  }
  const response = await fetchWithTimeoutRetry('/api/psp-likes', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gameId }) })
  const data = await response.json() as { error?: string; likeCount?: number; liked?: boolean; incremented?: boolean }
  if (!response.ok || typeof data.likeCount !== 'number') throw new Error(data.error || 'like_failed')
  cachedLiked.add(gameId)
  serverLikes[gameId] = data.likeCount
  publish({ ...(cachedLikes ?? {}), [gameId]: data.likeCount })
  return data
}

export function PspLikeButton({ gameId, locale, className = '', labelSubject, icon = 'heart', displayOnly = false }: { displayOnly?: boolean; gameId: string; locale: Locale; className?: string; labelSubject?: string; icon?: 'heart' | 'thumb' }) {
  const [count, setCount] = useState(() => cachedLikes?.[gameId] ?? 0)
  const [liked, setLiked] = useState(() => cachedLiked.has(gameId))
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    knownLikeIds.add(gameId)
    const sync = (likes: Record<string, number>) => { setCount(likes[gameId] ?? 0); setLiked(cachedLiked.has(gameId)) }
    const reconcile = () => sync(mergedLikes())
    const events = ['pageshow', 'focus', 'storage', 'ucg-heart-queued', 'ucg-hearts-synced']
    events.forEach(name => window.addEventListener(name, reconcile))
    reconcile()
    listeners.add(sync)
    void loadLikes().then(sync).catch(() => {})
    return () => { listeners.delete(sync); events.forEach(name => window.removeEventListener(name, reconcile)) }
  }, [gameId])

  const label = labelSubject ? `${labelSubject}，当前 ${count} 个赞` : locale === 'en' ? `Like this game, ${count} likes` : `给这款游戏点赞，当前 ${count} 个赞`

  async function like(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault(); event.stopPropagation()
    if (busy) return
    setBusy(true); setCount(value => value + 1)
    try {
      const data = await addPspGameLike(gameId)
      cachedLiked.add(gameId); setLiked(true)
      setCount(data.likeCount ?? 0)
    } catch (cause) {
      setNotice(cause instanceof Error && cause.message !== 'like_failed' ? cause.message : (locale === 'en' ? 'Like failed. Please try again.' : '点赞失败，请稍后重试'))
      window.setTimeout(() => setNotice(''), 2400)
      cachedLikes = null
      void loadLikes().then(likes => setCount(likes[gameId] ?? 0)).catch(() => setCount(value => Math.max(0, value - 1)))
    } finally { setBusy(false) }
  }

  if (displayOnly) return <span className={`psp-like-wrap ${className}`}><span className="psp-like-button is-liked" aria-label={label}><i aria-hidden="true" className="ri-heart-fill" /><span>{count.toLocaleString()}</span></span></span>
  return <span className={`psp-like-wrap ${className}`}>
    {notice ? <span className="psp-like-notice" role="status">{notice}</span> : null}
    <button aria-label={label} className={`psp-like-button ${liked ? 'is-liked' : ''}`} disabled={busy} onClick={like} title={label} type="button">{icon === 'thumb' ? <svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M7 10v11H3V10h4Zm0 0 5-7c2-1 3 1 2 4l-1 3h6a2 2 0 0 1 2 2l-2 7a3 3 0 0 1-3 2H7" /></svg> : <i aria-hidden="true" className={liked ? 'ri-heart-fill' : 'ri-heart-line'} />}<span>{count.toLocaleString()}</span></button>
  </span>
}
