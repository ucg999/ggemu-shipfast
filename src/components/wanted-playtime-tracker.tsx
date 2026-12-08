import { createActivityThrottle, getWantedGameSurface, WantedActivityClock, isWantedPlayableRoute } from '#/lib/wanted-activity'
import { hasRunningWantedGameplay } from '#/components/member-playtime-tracker'
import { getCurrentMemberSession, useMemberSession } from '#/lib/member-client'
import { readEmbeddedGameplay } from '#/lib/embedded-gameplay'
import { hasActiveCartridge, subscribeCartridgePlaytime } from '#/lib/cartridge-playtime'
import { useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { ensureWantedSession } from '../../public/shared/wanted-session.js'
import { canStartWantedClock } from '#/lib/wanted-request-policy'

const GUEST_KEY_STORAGE = 'ucg999-wanted-guest-key'
const FEATURED_GAME_STORAGE = 'ucg999-wanted-featured-game'
const PENDING_SUBMISSIONS_STORAGE = 'ucg999-wanted-pending-submissions'
const ACTIVE_GAME_TAB_STORAGE = 'ucg999-wanted-active-game-tab'
const ACTIVE_ONLINE_TAB_STORAGE = 'ucg999-wanted-active-online-tab'
const IDLE_TIMEOUT_MS = 3 * 60_000
let activeFeaturedGame: { path: string; multiplier: number } | null = null
let pendingFlush: Promise<void> | null = null
const inFlightPayloads = new Set<string>()

async function sendPendingSubmission(payload: string) {
  inFlightPayloads.add(payload)
  try {
    return await fetch('/api/wanted', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true })
  } finally { inFlightPayloads.delete(payload) }
}

function readPendingSubmissions() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PENDING_SUBMISSIONS_STORAGE) || '[]')
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(-512) : []
  } catch {
    return []
  }
}

function writePendingSubmissions(items: string[]) {
  try {
    if (items.length) window.localStorage.setItem(PENDING_SUBMISSIONS_STORAGE, JSON.stringify(items.slice(-512)))
    else window.localStorage.removeItem(PENDING_SUBMISSIONS_STORAGE)
  } catch {
    // A live request is still attempted when storage is unavailable.
  }
}

function queuePendingSubmission(payload: string) {
  const items = readPendingSubmissions()
  if (!items.includes(payload)) writePendingSubmissions([...items, payload])
}

function removePendingSubmission(payload: string) {
  writePendingSubmissions(readPendingSubmissions().filter(item => item !== payload))
}

function flushPendingSubmissions() {
  if (!getCurrentMemberSession()) return Promise.resolve()
  if (pendingFlush) return pendingFlush
  pendingFlush = (async () => {
    await Promise.resolve()
    const entries = readPendingSubmissions().filter(payload => !inFlightPayloads.has(payload))
    for (let index = 0; index < entries.length; index += 16) {
      try {
        const chunk = entries.slice(index, index + 16)
        const parsed = chunk.map(payload => JSON.parse(payload) as { submissionKey: string; expectedMember?: string })
        const submissions = parsed.filter(item => !item.expectedMember || item.expectedMember === getCurrentMemberSession()?.id)
        if (!submissions.length || !getCurrentMemberSession()) continue
        const response = await sendPendingSubmission(JSON.stringify({ action: 'session-batch', submissions }))
        if (!response.ok) break
        const { completed } = await response.json() as { completed: string[] }
        const keys = new Set(completed)
        chunk.forEach((payload, i) => { if (keys.has(parsed[i].submissionKey)) removePendingSubmission(payload) })
      } catch { break }
    }
  })().finally(() => { pendingFlush = null })
  return pendingFlush
}

export function WantedPlaytimeTracker() {
  useSiteVisitorPresence()
  const memberId = useMemberSession()?.id
  // The ranking page has no active game clock, but manual refresh must still
  // acknowledge persisted checkpoints from games that have already closed.
  useEffect(() => {
    if (!memberId) return
    const manual = (event: Event) => { (event as CustomEvent).detail?.waits?.push(flushPendingSubmissions()) }
    window.addEventListener('ucg999-playtime-sync', manual)
    return () => window.removeEventListener('ucg999-playtime-sync', manual)
  }, [memberId])

  const pathname = useRouterState({ select: state => state.location.pathname })
  const hash = useRouterState({ select: state => state.location.hash })
  const search = useRouterState({ select: state => state.location.searchStr })
  const surface = getWantedGameSurface(pathname, search)
  useEffect(() => {
    if (!surface || !memberId) return
    let active = true
    let stop: (() => void) | undefined
    const moduleUrl = '/shared/wanted-game-playtime.js?v=requests1'
    void import(/* @vite-ignore */ moduleUrl).then(({ startWantedGameplayClock }) => {
      if (!active) return
      stop = startWantedGameplayClock(() => {
        if (surface === 'coin-game') return hasRunningWantedGameplay()
        const iframe = document.querySelector<HTMLIFrameElement>('iframe[data-wanted-game]')
        const player = iframe?.contentWindow as (Window & { GGEMU_WANTED_GAME_RUNNING?: () => boolean }) | null
        try { return Boolean(player?.GGEMU_WANTED_GAME_RUNNING?.()) } catch { return false }
      }, memberId)
    }).catch(() => {})
    return () => { active = false; stop?.() }
  }, [pathname, search, surface, memberId])
  const cartridgePlaying = useSyncExternalStore(subscribeCartridgePlaytime, hasActiveCartridge, () => false)
  const playing = isWantedPlayableRoute(pathname) || cartridgePlaying
  const proMode = isProRoute(pathname, hash)
  const featuredMultiplier = getFeaturedGameMultiplier(pathname)
  const featuredGame = featuredMultiplier !== null
  const eligibleGame = Boolean(memberId && canStartWantedClock(pathname, search, cartridgePlaying))
  const elapsedRef = useRef(0)
  const previousTickRef = useRef(0)
  const sessionRef = useRef('')
  const submittedSecondsRef = useRef(0)
  const submissionIndexRef = useRef(0)
  const submittingRef = useRef(false)
  const finalizedRef = useRef(false)
  const pendingFinalRef = useRef(false)


  useEffect(() => {
    elapsedRef.current = 0
    previousTickRef.current = Date.now()
    sessionRef.current = crypto.randomUUID()
    submittedSecondsRef.current = 0
    submissionIndexRef.current = 0
    submittingRef.current = false
    finalizedRef.current = false
    pendingFinalRef.current = false
    if (!eligibleGame) return
    const activity = new WantedActivityClock()
    const tabId = crypto.randomUUID()
    let lastInteractionAt = 0
    let lastGameLockWriteAt = Number.NEGATIVE_INFINITY
    const acceptInteraction = createActivityThrottle(1000)
    const claimGameTab = (now: number, force = false) => {
      if (!force && now - lastGameLockWriteAt < 2000) return
      writeActiveGameTab(tabId, now)
      lastGameLockWriteAt = now
    }
    const guestKey = getWantedGuestKey()
    const guestName = `游客${guestKey.slice(-5).toUpperCase()}`
    const sessionType = featuredGame ? 'featured' : proMode ? 'pro' : 'game'
    let verified = false, verification: Promise<unknown> | null = null
    const verify = () => {
      if (verified || verification) return
      verification = ensureWantedSession({ sessionType, guestKey, expectedMember: memberId })
        .then((ok: boolean) => { verified = ok }).finally(() => { verification = null })
    }
    void flushPendingSubmissions()

    const tick = () => {
      const now = Date.now()
      if (document.visibilityState !== 'visible') {
        previousTickRef.current = now
        return
      }
      const activeTab = readActiveGameTab()
      const focusedGameFrame = document.activeElement instanceof HTMLIFrameElement
      if (eligibleGame && document.visibilityState === 'visible' && focusedGameFrame) {
        lastInteractionAt = now
        claimGameTab(now)
        activity.interact(true)
      }
      const isActiveGame = eligibleGame
        && document.hasFocus()
        && (() => {
          const signals = Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe')).filter(frame => frame.isConnected && frame.getBoundingClientRect().width > 0).map(readEmbeddedGameplay).filter(value => value !== null)
          return !signals.length || signals.some(Boolean)
        })()
        && document.visibilityState === 'visible'
        && now - lastInteractionAt <= IDLE_TIMEOUT_MS
        && activeTab?.tabId === tabId
        && now - activeTab.at <= 5_000
      if (isActiveGame) {
        verify()
        activity.tick(now - previousTickRef.current)
        claimGameTab(now)
      }
      elapsedRef.current = activity.elapsed
      previousTickRef.current = now
    }
    const submitSession = (final = false, force = false, sendNow = true) => {
      if (final && finalizedRef.current) return
      if (submittingRef.current) {
        if (final) pendingFinalRef.current = true
        return
      }
      tick()
      const totalSeconds = Math.min(12 * 60 * 60, Math.floor(elapsedRef.current / 1_000))
      const previousSubmittedSeconds = submittedSecondsRef.current
      const seconds = totalSeconds - previousSubmittedSeconds
      if (seconds < (final || force ? 1 : 300)) return
      if (final) finalizedRef.current = true
      submittingRef.current = true
      submittedSecondsRef.current = totalSeconds
      submissionIndexRef.current += 1
      const payload = JSON.stringify({ action: 'session', sessionType, guestKey, guestName, expectedMember: memberId, seconds, submissionKey: `wanted-v2:${sessionType}:${sessionRef.current}:${submissionIndexRef.current}` })
      queuePendingSubmission(payload)
      if (!sendNow) { submittingRef.current = false; return }
      if (final) {
        submittingRef.current = false
        if (readPendingSubmissions().includes(payload)) void flushPendingSubmissions()
        else void sendPendingSubmission(payload).catch(() => {})
        return
      }
      void sendPendingSubmission(payload)
        .then(response => {
          if (!response.ok) throw new Error(`wanted_session_failed:${response.status}`)
          removePendingSubmission(payload)
        })
        .catch(() => { if (final) finalizedRef.current = false })
        .finally(() => {
          submittingRef.current = false
          if (pendingFinalRef.current) {
            pendingFinalRef.current = false
            submitSession(true)
          }
        })
    }
    const registerInteraction = (event: Event) => {
      if (!eligibleGame || document.visibilityState !== 'visible' || !event.isTrusted) return
      const now = Date.now()
      if (!acceptInteraction(now)) {
        lastInteractionAt = now
        return
      }
      tick()
      lastInteractionAt = now
      claimGameTab(now, true)
      activity.interact(true)
    }
    const registerFocusedGameFrame = () => {
      if (eligibleGame && document.visibilityState === 'visible' && document.activeElement instanceof HTMLIFrameElement) {
        tick()
        lastInteractionAt = Date.now()
        claimGameTab(lastInteractionAt, true)
        activity.interact(true)
      }
    }
    // Wheel/touch/key events capture user scrolling without rewarding scripted scrolling.
    const events = ['click', 'wheel', 'keydown', 'touchstart', 'touchmove', 'pointerdown', 'pointermove']
    const documents = new Set<Document>()
    const onFrameLoad = (event: Event) => {
      const target = event.target as HTMLIFrameElement | null
      if (target?.tagName !== 'IFRAME') return
      try { if (target.contentDocument) attach(target.contentDocument) } catch { /* Cross-origin game frames remain isolated. */ }
    }
    const attach = (doc: Document) => {
      if (documents.has(doc)) return
      documents.add(doc)
      events.forEach(name => doc.addEventListener(name, registerInteraction, { capture: true, passive: true }))
      doc.addEventListener('load', onFrameLoad, true)
      doc.querySelectorAll('iframe').forEach(frame => {
        try { if (frame.contentDocument) attach(frame.contentDocument) } catch { /* Cross-origin frames require their own activity integration. */ }
      })
    }
    attach(document)
    let lastSyncAt = Date.now()
    const timer = window.setInterval(() => {
      submitSession(false, false, false)
      if (Date.now() - lastSyncAt >= 3_600_000) {
        submitSession(false, true, false); lastSyncAt = Date.now(); void flushPendingSubmissions()
      }
    }, 2_000)
    window.addEventListener('blur', registerFocusedGameFrame)
    const manual = (event: Event) => { submitSession(false, true, false); lastSyncAt = Date.now(); (event as CustomEvent).detail?.waits?.push(flushPendingSubmissions()) }
    const storageSync = (event: StorageEvent) => { if (event.key === 'ucg999-playtime-sync-request') { submitSession(false, true, false); void flushPendingSubmissions() } }
    window.addEventListener('ucg999-playtime-sync', manual); window.addEventListener('storage', storageSync)
    const submitFinalSession = () => { submitSession(true); void flushPendingSubmissions() }
    window.addEventListener('pagehide', submitFinalSession)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('blur', registerFocusedGameFrame)
      window.removeEventListener('ucg999-playtime-sync', manual); window.removeEventListener('storage', storageSync)
      window.removeEventListener('pagehide', submitFinalSession)
      documents.forEach(doc => {
        events.forEach(name => doc.removeEventListener(name, registerInteraction, true))
        doc.removeEventListener('load', onFrameLoad, true)
      })
      submitSession(true); void flushPendingSubmissions()
    }
  }, [pathname, featuredGame, featuredMultiplier, playing, proMode, eligibleGame, memberId])

  return null
}

function useSiteVisitorPresence() {
  useEffect(() => {
    const formatter = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})
    const key = 'ucg-visitor-reported-day'
    let pending = false
    const report = () => {
      if (pending || document.visibilityState !== 'visible') return
      const day = formatter.format(new Date())
      try { if (localStorage.getItem(key) === day) return } catch {}
      const send = async () => {
        try { if (localStorage.getItem(key) === day) return } catch {}
        const response = await fetch('/api/owner-site-stats', {
          method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({guestKey:getWantedGuestKey()}),keepalive:true,
        })
        if (response.ok) { try { localStorage.setItem(key, day) } catch {} }
      }
      pending = true
      void (navigator.locks ? navigator.locks.request('ucg-visitor-report', send) : send())
        .catch(() => {}).finally(() => { pending = false })
    }
    report()
    window.addEventListener('pointerdown', report)
    window.addEventListener('keydown', report)
    return () => {
      window.removeEventListener('pointerdown', report)
      window.removeEventListener('keydown', report)
    }
  }, [])
}

export function getWantedGuestKey() {
  try {
    const stored = window.localStorage.getItem(GUEST_KEY_STORAGE)
    if (/^guest:[a-zA-Z0-9_-]{12,72}$/.test(stored ?? '')) return stored!
    const next = `guest:${crypto.randomUUID().replaceAll('-', '')}`
    window.localStorage.setItem(GUEST_KEY_STORAGE, next)
    return next
  } catch {
    return `guest:${crypto.randomUUID().replaceAll('-', '')}`
  }
}

export function markWantedFeaturedGame(gameId: string, multiplier: number) {
  try {
    if (gameId.trim()) window.sessionStorage.setItem(FEATURED_GAME_STORAGE, JSON.stringify({ gameId: gameId.trim(), multiplier }))
  } catch {
    // The game still opens normally when browser storage is unavailable.
  }
}

function isProRoute(pathname: string, hash: string) {
  return /\/PRO(?:\/|$)/i.test(pathname) || hash.replace(/^#/, '').toUpperCase() === 'PRO'
}

function getFeaturedGameMultiplier(pathname: string) {
  const match = pathname.match(/\/games\/([^/]+)\/play(?:\/|$)/)
  if (!match) {
    activeFeaturedGame = null
    return null
  }
  if (activeFeaturedGame?.path === pathname) return activeFeaturedGame.multiplier
  try {
    const stored = window.sessionStorage.getItem(FEATURED_GAME_STORAGE)
    if (!stored) return null
    const parsed = JSON.parse(stored) as { gameId?: unknown; multiplier?: unknown }
    if (decodeURIComponent(match[1]) !== parsed.gameId) return null
    const multiplier = [10, 20, 50, 100, 150, 200].includes(Number(parsed.multiplier)) ? Number(parsed.multiplier) : 10
    activeFeaturedGame = { path: pathname, multiplier }
    window.sessionStorage.removeItem(FEATURED_GAME_STORAGE)
    return multiplier
  } catch {
    return null
  }
}

function readActiveGameTab() {
  return readTabLock(ACTIVE_GAME_TAB_STORAGE)
}

function writeActiveGameTab(tabId: string, at: number) {
  writeTabLock(ACTIVE_GAME_TAB_STORAGE, tabId, at)
}

function readTabLock(storageKey: string) {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey) || 'null') as { tabId?: unknown; at?: unknown } | null
    if (value && typeof value.tabId === 'string' && Number.isFinite(Number(value.at))) return { tabId: value.tabId, at: Number(value.at) }
  } catch {
    // Without shared storage, duplicate time across tabs cannot be safely prevented.
  }
  return null
}

function writeTabLock(storageKey: string, tabId: string, at: number) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify({ tabId, at }))
  } catch {
    // Storage-disabled browsers simply cannot claim a cross-tab timer lock.
  }
}
