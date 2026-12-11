import { useEffect, useSyncExternalStore } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { hasActiveCartridge, subscribeCartridgePlaytime } from '#/lib/cartridge-playtime'
import { getCurrentMemberSession, getMemberSession, memberServerTime, syncMemberPlaytime, useMemberSession } from '#/lib/member-client'
import { isMemberGameRoute, isCoinGameplayRoute, mergePlayIntervals, type PlayInterval } from '#/lib/member-level'
import { readEmbeddedGameplay } from '#/lib/embedded-gameplay'
import { getCoinRouteGameId, loadCoinPlaytimeCollector, type CoinPlaytimeCollector } from '#/lib/coin-game-playtime-client'
import { playtimeUploadDue } from '../../public/shared/playtime-policy.js'

const PREFIX = 'ggemu-member-playtime-v1:'
const LOCK = 'ggemu-member-playtime-active-tab'
type Journal = { memberId: string; intervals: PlayInterval[]; sealed: boolean; updatedAt: number }
let flushing: Promise<void> | null = null
const runningGames = new Set<symbol>()
const wantedGames = new Set<symbol>()
export const hasRunningWantedGameplay = () => wantedGames.size > 0 || runningGames.size > 0

export function useMemberGameplayRunning(active: boolean) {
  useGameplayStatus(runningGames, active)
}

export function useWantedGameplayRunning(active: boolean) {
  useGameplayStatus(wantedGames, active)
}

function useGameplayStatus(games: Set<symbol>, active: boolean) {
  useEffect(() => {
    if (!active) return
    const token = Symbol()
    games.add(token)
    return () => { games.delete(token) }
  }, [games, active])
}

async function flush(memberId: string) {
  if (flushing) return flushing
  if (getCurrentMemberSession()?.id !== memberId) return
  const send = async () => {
    const keys = Object.keys(localStorage).filter(key => key.startsWith(`${PREFIX}${memberId}:`)).sort()
    for (const key of keys) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      let data: Journal
      try { data = JSON.parse(raw) as Journal } catch { continue }
      if (!playtimeUploadDue(data)) continue
      if (!data.sealed && Date.now() - data.updatedAt < 60_000) continue
      if (data.memberId !== memberId || getCurrentMemberSession()?.id !== memberId) break
      const response = await fetch('/api/member-playtime', {
        method: 'POST', credentials: 'same-origin', keepalive: true, signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, intervals: data.intervals }),
      })
      if (response.status === 400) continue
      if (!response.ok) break
      const result = await response.json() as { playtimeMs: number }
      syncMemberPlaytime(memberId, result.playtimeMs)
      // A sealed journal is immutable until it is acknowledged.
      if (localStorage.getItem(key) === raw) localStorage.removeItem(key)
    }
  }
  flushing = (navigator.locks ? navigator.locks.request('ggemu-member-playtime-upload', send) : send())
    .catch(() => { /* Keep the journal for the next reconnect. */ }).finally(() => { flushing = null })
  return flushing
}

export function MemberPlaytimeTracker() {
  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return
      void getMemberSession().catch(() => {})
    }
    refresh()
    const reconnect = () => { const id = getCurrentMemberSession()?.id; if (id) void flush(id) }
    window.addEventListener('online', reconnect)
    const manualRefresh = (event: Event) => { (event as CustomEvent).detail?.waits?.push(Promise.resolve().then(async () => { const id = getCurrentMemberSession()?.id; if (id) await flush(id); refresh() })) }
    window.addEventListener('ucg999-playtime-sync', manualRefresh)
    return () => {
      window.removeEventListener('ucg999-playtime-sync', manualRefresh)
      window.removeEventListener('online', reconnect)
    }
  }, [])
  const member = useMemberSession()
  const path = useRouterState({ select: state => state.location.pathname })
  const cartridge = useSyncExternalStore(subscribeCartridgePlaytime, hasActiveCartridge, () => false)
  const eligible = isMemberGameRoute(path) || cartridge
  useEffect(() => {
    if (!member) return
    const memberId = member.id
    void flush(memberId)
    if (!eligible) return
    const coinGameId = getCoinRouteGameId(path)
    let coinTime: CoinPlaytimeCollector | undefined
    let disposed = false
    if (coinGameId) void loadCoinPlaytimeCollector(coinGameId, () => getCurrentMemberSession()?.id ?? null).then(clock => {
      if (disposed) clock.stop()
      else coinTime = clock
    }).catch(() => {})
    const tabId = crypto.randomUUID()
    let intervals: PlayInterval[] = []
    let journalKey = `${PREFIX}${memberId}:${crypto.randomUUID()}`
    let last = Date.now(), lastInput = 0, lastSaved = last, lastFlush = last
    let previousActive = false
    const documents = new Set<Document>()
    const frames = new Set<HTMLIFrameElement>()
    const inputEvents = ['pointerdown', 'pointermove', 'keydown', 'touchstart']
    const interact = (event: Event) => {
      if (!event.isTrusted || document.hidden) return
      if (coinGameId && !coinTime?.activity.input(event)) return
      lastInput = Date.now()
      try { localStorage.setItem(LOCK, JSON.stringify({ tabId, at: lastInput })) } catch { /* Skip duplicate-unsafe ticks. */ }
    }
    const attach = (doc: Document) => {
      if (documents.has(doc)) return
      documents.add(doc)
      inputEvents.forEach(name => doc.addEventListener(name, interact, { passive: true, capture: true }))
      doc.querySelectorAll('iframe').forEach(frame => {
        if (!frames.has(frame)) { frames.add(frame); frame.addEventListener('load', scan) }
        try { if (frame.contentDocument) attach(frame.contentDocument) } catch { /* External games remain isolated. */ }
      })
    }
    function scan() { documents.forEach(doc => attachFrames(doc)); attach(document) }
    function attachFrames(doc: Document) {
      doc.querySelectorAll('iframe').forEach(frame => {
        if (!frames.has(frame)) { frames.add(frame); frame.addEventListener('load', scan) }
        try { if (frame.contentDocument) attach(frame.contentDocument) } catch { /* Cross-origin frame. */ }
      })
    }
    const persist = (sealed = false) => {
      if (!intervals.length) return true
      try { localStorage.setItem(journalKey, JSON.stringify({ memberId, intervals, sealed, updatedAt: Date.now() } satisfies Journal)); return true } catch { return false }
    }
    const seal = (upload = true) => {
      if (intervals.length && !persist(true)) return
      intervals = []; journalKey = `${PREFIX}${memberId}:${crypto.randomUUID()}`
      if (upload) void flush(memberId)
    }
    const inactive = () => { coinTime?.activity.reset(); return false }
    const running = () => {
      if (document.hidden || !document.hasFocus()) return inactive()
      // Account/settings dialogs and the download-ad gate are not gameplay.
      if (Array.from(document.querySelectorAll('[role="dialog"],dialog[open]')).some(el => (el as HTMLElement).offsetWidth > 0 && !el.querySelector('iframe'))) return inactive()
      if (isCoinGameplayRoute(path) && !hasRunningWantedGameplay()) return inactive()
      let ownedGame = false, ownedRunning = false, externalFocused = false
      frames.forEach(frame => {
        if (!frame.isConnected || frame.getBoundingClientRect().width === 0) return
        try {
          const status = readEmbeddedGameplay(frame)
          if (status !== null) { ownedGame = true; ownedRunning ||= status }
          else if (document.activeElement === frame && /^https:\/\/ggemu\.com\/[^/]+\/(game\/|play-my-rom)/.test(frame.src)) externalFocused = true
        } catch {
          externalFocused ||= document.activeElement === frame && /^https:\/\/ggemu\.com\/[^/]+\/(game\/|play-my-rom)/.test(frame.src)
        }
      })
      if ((ownedGame || cartridge || /^\/(fc|gb|gba)\/?$/.test(path)) && !ownedRunning) return inactive()
      const pads = Array.from(navigator.getGamepads?.() ?? [])
      if (coinGameId && !coinTime?.activity.sample(pads)) return false
      const gamepadActive = pads.some(pad => pad && (pad.buttons.some(button => button.pressed) || pad.axes.some(axis => Math.abs(axis) > 0.2)))
      if (coinGameId || externalFocused || runningGames.size > 0 || gamepadActive) {
        // Running animations and automatic rounds cannot renew coin-game activity.
        if (!coinGameId) lastInput = Date.now()
        try {
          const lock = JSON.parse(localStorage.getItem(LOCK) || 'null') as { tabId: string; at: number } | null
          if (!lock || lock.tabId === tabId || Date.now() - lock.at > 5000) localStorage.setItem(LOCK, JSON.stringify({ tabId, at: Date.now() }))
        } catch { return false }
      }
      return Boolean(coinGameId) || Date.now() - lastInput <= 180_000
    }
    const tick = () => {
      const now = Date.now()
      scan()
      let active = running()
      try {
        const lock = JSON.parse(localStorage.getItem(LOCK) || 'null') as { tabId: string; at: number } | null
        if (active && externalGameFocused()) {
          if (!lock || lock.tabId === tabId || now - lock.at > 5000) localStorage.setItem(LOCK, JSON.stringify({ tabId, at: now }))
        }
        const current = JSON.parse(localStorage.getItem(LOCK) || 'null') as { tabId: string; at: number } | null
        active &&= current?.tabId === tabId
        if (active) localStorage.setItem(LOCK, JSON.stringify({ tabId, at: now }))
      } catch { active = false }
      if (active && previousActive && now > last && now - last <= 5000) {
        const end = memberServerTime()
        intervals = mergePlayIntervals([...intervals, { start: end - (now - last), end }])

      }
      if (!active && previousActive) seal()
      previousActive = active; last = now
      if (now - lastSaved >= 15_000) { persist(); lastSaved = now }
      if (intervals.length >= 50 || intervals.length && memberServerTime() - intervals[0].start >= 280_000) seal(false)
      if (now - lastFlush >= 10_000) { seal(false); void flush(memberId); lastFlush = now }
    }
    function externalGameFocused() { return document.activeElement instanceof HTMLIFrameElement }
    const hide = () => { tick(); seal(); previousActive = false }
    const blur = () => { coinTime?.activity.reset(); previousActive = false; seal(); last = Date.now() }
    const visibility = () => { if (document.hidden) hide(); else last = Date.now() }
    const manual = (event: Event) => { tick(); seal(false); lastFlush = Date.now(); (event as CustomEvent).detail?.waits?.push(flush(memberId)) }
    attach(document)
    const timer = window.setInterval(tick, 2000)
    const storageSync = (event: StorageEvent) => { if (event.key === 'ucg999-playtime-sync-request') manual(new CustomEvent('ucg999-playtime-sync')) }
    window.addEventListener('storage', storageSync)
    window.addEventListener('ucg999-playtime-sync', manual)
    window.addEventListener('pagehide', hide)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      tick(); seal(); clearInterval(timer)
      disposed = true; coinTime?.stop()
      window.removeEventListener('storage', storageSync)
      window.removeEventListener('ucg999-playtime-sync', manual)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', visibility)
      documents.forEach(doc => inputEvents.forEach(name => doc.removeEventListener(name, interact, true)))
      frames.forEach(frame => frame.removeEventListener('load', scan))
    }
  }, [member?.id, eligible, path])
  return null
}
