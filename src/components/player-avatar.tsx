import { useEffect, useState, type CSSProperties, type ImgHTMLAttributes } from 'react'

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

export function VipBadge() {
  return <span role="img" aria-label="VIP" title="VIP" className="inline-flex shrink-0 align-middle"
    style={{ width: '1.28em', height: '1.28em', marginInlineStart: '.32em', filter: 'drop-shadow(0 1px 1px #9a4c0033)' }}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1 23 6 21 16 12 23 3 16 1 6Z" fill="#aa5008"/>
      <path d="M12 2 22 6.5 20 15.6 12 21.5 4 15.6 2 6.5Z" fill="#ffbd21"/>
      <path d="M12 2 22 6.5 12 12 2 6.5Z" fill="#ffe987"/>
      <path d="M12 12 22 6.5 20 15.6 12 21.5Z" fill="#f0900a"/>
      <path d="M6.2 6.6h3.6v6a2.2 2.2 0 0 0 4.4 0v-6h3.6v6a5.8 5.5 0 0 1-11.6 0Z" fill="#713404"/>
    </svg>
  </span>
}

// Older game boards store player numbers alongside historical nicknames.
// Resolve the current badges for each rendered group in one public request.
const waiting = new Map<number, Set<(vip: boolean) => void>>()
async function fetchBadges() {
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
    } catch { /* A badge lookup must not block the ranking. */ }
  }
}

export function PlayerBadge({ playerNumber }: { playerNumber?: number | null }) {
  const [vip, setVip] = useState<number | null>(null)
  useEffect(() => {
    if (!playerNumber) return
    if (!waiting.size) queueMicrotask(fetchBadges)
    const callbacks = waiting.get(playerNumber) ?? new Set<(vip: boolean) => void>()
    const update = (value: boolean) => setVip(value ? playerNumber : null)
    callbacks.add(update)
    waiting.set(playerNumber, callbacks)
    return () => { callbacks.delete(update) }
  }, [playerNumber])
  return vip && vip === playerNumber ? <VipBadge /> : null
}
