import { useEffect, useState, type CSSProperties, type ImgHTMLAttributes, type ReactNode } from 'react'

export function FramedAvatarImage({ src, className, style, ...imageProps }: {
  src: string; className: string; style?: CSSProperties
} & Pick<ImgHTMLAttributes<HTMLImageElement>, 'onError' | 'loading' | 'decoding'>) {
  return <picture className={className} style={style}>
    <source media="(prefers-reduced-motion: reduce)" srcSet={src + '&motion=still'} />
    <img {...imageProps} src={src} alt="" className="block h-full w-full object-contain" />
  </picture>
}

export function PlayerAvatar({ playerNumber, size = '2.25rem' }: { playerNumber?: number | null; size?: string }) {
  const [failed, setFailed] = useState<number | null>(null)
  const style = { width: size, height: size }
  if (!playerNumber || failed === playerNumber) {
    return <svg aria-hidden="true" viewBox="0 0 64 64" style={style} className="inline-block shrink-0 rounded-full align-middle">
      <rect width="64" height="64" fill="#e3e4e6" />
      <g fill="#616773"><circle cx="32" cy="24" r="10" /><path d="M12 56a20 20 0 0 1 40 0z" /></g>
    </svg>
  }
  return <FramedAvatarImage loading="lazy" decoding="async" src={'/api/member-avatar?player=' + playerNumber}
    style={style} className="inline-block shrink-0 align-middle" onError={() => setFailed(playerNumber)} />
}

// Historical leaderboards store player numbers, so resolve their current VIP status in batches.
const waiting = new Map<number, Set<(vip: boolean) => void>>()
async function fetchVipStatus() {
  const batch = new Map(waiting)
  waiting.clear()
  const players = [...batch.keys()]
  while (players.length) {
    const group = players.splice(0, 50)
    try {
      const response = await fetch('/api/member-avatar?badges=' + group.join(','))
      if (!response.ok) continue
      const vip = new Set<number>(await response.json())
      group.forEach(id => batch.get(id)?.forEach(set => set(vip.has(id))))
    } catch { /* A VIP lookup must not block the ranking. */ }
  }
}

export function PlayerName({ children, playerNumber, isVip, surface }: {
  children: ReactNode
  playerNumber?: number | null
  isVip?: boolean
  surface?: 'light' | 'dark'
}) {
  const [vip, setVip] = useState<number | null>(null)
  useEffect(() => {
    if (!playerNumber || isVip !== undefined) return
    if (!waiting.size) queueMicrotask(fetchVipStatus)
    const callbacks = waiting.get(playerNumber) ?? new Set<(vip: boolean) => void>()
    const update = (value: boolean) => setVip(value ? playerNumber : null)
    callbacks.add(update)
    waiting.set(playerNumber, callbacks)
    return () => { callbacks.delete(update) }
  }, [playerNumber, isVip])
  const active = isVip ?? (vip !== null && vip === playerNumber)
  if (!active) return <>{children}</>
  return <span className="vip-player-name" data-surface={surface}>{children}</span>
}
