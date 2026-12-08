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
      const data = JSON.parse(raw) as Journal
      if (!playtimeUploadDue(data)) continue
      if (!data.sealed && Date.now() - data.updatedAt < 60_000) continue
      if (data.memberId !== memberId || getCurrentMemberSession()?.id !== memberId) break
      if (memberId === 'local-owner-00001') {
        const totalKey = 'ggemu-local-test-playtime'
        const total = Number(localStorage.getItem(totalKey) || 0) + data.intervals.reduce((sum, r) => sum + r.end - r.start, 0)
        localStorage.setItem(totalKey, String(total)); syncMemberPlaytime(memberId, total)
      } else {
        const response = await fetch('/api/member', {
          method: 'POST', credentials: 'same-origin', keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'game-playtime', ...data }),
        })
        if (!response.ok) break
        const result = await response.json() as { playtimeMs: number }
        syncMemberPlaytime(memberId, result.playtimeMs)
      }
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
      void getMemberSession().then(({ member }) => {
        if (member?.id === 'local-owner-00001') syncMemberPlaytime(member.id, Number(localStorage.getItem('ggemu-local-test-playtime') || 0))
      }).catch(() => {})
    }
    refresh()
    const manualRefresh = (event: Event) => { (event as CustomEvent).detail?.waits?.push(Promise.resolve().then(async () => { const id = getCurrentMemberSession()?.id; if (id) await flush(id); refresh() })) }
    window.addEventListener('ucg999-playtime-sync', manualRefresh)
    return () => {
      window.removeEventListener('ucg999-playtime-sync', manualRefresh)
          }
  }, [])
  const member = useMemberSession()
  const path = useRouterState({ select: state => state.location.pathname })
  const cartridge = useSyncExternalStore(subscribeCartridgePlaytime, hasActiveCartridge, () => false)
  const eligible = isMemberGameRoute(path) || cartridge
  useEffect(() => {
    if (!member) return
    const memberId = member.id
    if (memberId === 'local-owner-00001') syncMemberPlaytime(memberId, Number(localStorage.getItem('ggemu-local-test-playtime') || 0))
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
      return Boolean(coinGameId) || Date.now() - lastInput <= 120_000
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
      previousActive = active; last = now
      if (now - lastSaved >= 15_000) { persist(); lastSaved = now }
      if (intervals.length >= 50 || intervals.length && memberServerTime() - intervals[0].start >= 280_000) seal(false)
      if (now - lastFlush >= 60_000) { if (playtimeUploadDue({intervals})) seal(false); void flush(memberId); lastFlush = now }
    }
    function externalGameFocused() { return document.activeElement instanceof HTMLIFrameElement }
    const hide = () => { tick(); seal(); previousActive = false }
    const blur = () => { coinTime?.activity.reset(); previousActive = false; last = Date.now() }
    const visibility = () => { if (document.hidden) { tick(); persist(); previousActive = false } else { last = Date.now() } }
    const manual = (event: Event) => { tick(); seal(false); lastFlush = Date.now(); (event as CustomEvent).detail?.waits?.push(flush(memberId)) }
    const reconnect = () => void flush(memberId)
    attach(document)
    const timer = window.setInterval(tick, 2000)
    const storageSync = (event: StorageEvent) => { if (event.key === 'ucg999-playtime-sync-request') manual(new CustomEvent('ucg999-playtime-sync')) }
    window.addEventListener('storage', storageSync)
    window.addEventListener('ucg999-playtime-sync', manual)
    window.addEventListener('pagehide', hide)
    window.addEventListener('blur', blur)
    window.addEventListener('online', reconnect)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      tick(); seal(); clearInterval(timer)
      disposed = true; coinTime?.stop()
      window.removeEventListener('storage', storageSync)
      window.removeEventListener('ucg999-playtime-sync', manual)
      window.removeEventListener('pagehide', hide); window.removeEventListener('online', reconnect)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', visibility)
      documents.forEach(doc => inputEvents.forEach(name => doc.removeEventListener(name, interact, true)))
      frames.forEach(frame => frame.removeEventListener('load', scan))
    }
  }, [member?.id, eligible, path])
  return null
}
