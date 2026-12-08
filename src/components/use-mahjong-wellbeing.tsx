import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { getCurrentMemberSession, getMemberSession } from '#/lib/member-client'
import { MAHJONG_WELLBEING_KEY, advanceMahjongWellbeing, readMahjongWellbeing, mahjongWellbeingStatus } from '#/lib/mahjong-wellbeing'
import type { MahjongWellbeingStatus } from '#/lib/mahjong-wellbeing'

export function useMahjongWellbeing(enabled: boolean, host: RefObject<HTMLElement | null>, playing: boolean) {
  const [status, setStatus] = useState<MahjongWellbeingStatus | null>(null)
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const playingRef = useRef(playing)
  playingRef.current = playing
  useEffect(() => {
    if (!enabled) return
    let last = Date.now(), disposed = false, pending = false, identityReady = false
    // Reuse the existing account cache; no extra periodic account requests.
    void getMemberSession({ reuseRecent: true }).catch(() => {}).finally(() => { identityReady = true; void tick() })
    async function tick() {
      if (pending || disposed || !identityReady) return
      pending = true
      const update = () => {
        if (disposed) return
        const now = Date.now(), start = last; last = now
        try {
          const member = !!getCurrentMemberSession()?.id
          const row = readMahjongWellbeing(localStorage.getItem(MAHJONG_WELLBEING_KEY), now)
          const frame = host.current?.querySelector<HTMLIFrameElement>('iframe.game-play-frame')
          const active = playingRef.current && !document.hidden && !!frame && frame.dataset.miniTaskReady === '1'
          const next = advanceMahjongWellbeing(row, start, now, active, member)
          const raw = JSON.stringify(next)
          localStorage.setItem(MAHJONG_WELLBEING_KEY, raw)
          setStatus(mahjongWellbeingStatus(next, now, member)); setStorageError(false); setReady(true)
        } catch { setStorageError(true); setReady(true) }
      }
      try {
        if (navigator.locks) await navigator.locks.request('ucg999-mahjong-wellbeing', update)
        else update()
      } finally { pending = false }
    }
    void tick()
    const timer = window.setInterval(() => void tick(), 1000)
    const visibility = () => void tick()
    const storage = (event: StorageEvent) => {
      if (event.key !== MAHJONG_WELLBEING_KEY) return
      // Other tabs only read the broadcast; writing back would create an event loop.
      const now = Date.now()
      setStatus(mahjongWellbeingStatus(readMahjongWellbeing(event.newValue, now), now, !!getCurrentMemberSession()?.id))
    }
    window.addEventListener('storage', storage)
    window.addEventListener('pageshow', visibility)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      disposed = true
      clearInterval(timer)
      window.removeEventListener('storage', storage)
      window.removeEventListener('pageshow', visibility)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [enabled, host])
  return { blocked: enabled && (!ready || storageError || !!status?.reason), status: enabled ? status : null, storageError: enabled && storageError }
}

export function MahjongWellbeingNotice({ status, storageError, onExit }: {
  status: MahjongWellbeingStatus | null; storageError: boolean; onExit: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const seconds = Math.max(0, Math.ceil(((status?.until || 0) - Date.now()) / 1000))
  const countdown = `${Math.floor(seconds / 3600)}小时${Math.floor(seconds % 3600 / 60)}分${seconds % 60}秒`
  return <dialog ref={dialog} onKeyDown={event => event.stopPropagation()} onCancel={event => event.preventDefault()} aria-label="健康游戏提醒" className="m-auto w-[min(90vw,380px)] rounded-xl border border-amber-300/40 bg-zinc-900 p-6 text-center text-white shadow-2xl backdrop:bg-black/80">
    <h2 className="text-xl font-bold">健康游戏提醒</h2>
    <p className="mt-4 leading-7">娱乐游戏，不可以长时间游戏。</p>
    <p className="mt-3 leading-7">{storageError ? '无法保存游戏时长，请允许浏览器存储后刷新重试。' : status?.reason === 'daily' ? '今日累计游戏时长已达上限，今天不能继续游戏。' : '连续游戏时长已达上限，需要休息1小时，暂时不能继续游戏。'}</p>
    {!storageError && <p className="mt-3 text-amber-200" role="status">距离恢复游戏：{countdown}</p>}
    <p className="mt-4 text-xs leading-6 text-white/60">游客：连续1小时，每天最多2小时。<br />账号：连续1小时，每天最多4小时。<br />连续限时后休息1小时；每天北京时间零点重置累计时长。赚币游戏不计入。</p>
    <button type="button" onClick={onExit} className="mt-5 rounded-lg bg-amber-300 px-6 py-2 font-bold text-zinc-900">返回游戏库</button>
  </dialog>
}
