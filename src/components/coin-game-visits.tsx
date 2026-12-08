import { useEffect, useState } from 'react'
import { hourlyData } from '#/lib/hourly-data-client'
export function recordCoinGameClick(game: string) { hourlyData()?.enqueue('arcade', game) }
export function CoinGameVisitHeart({ game, title, inline = false }: { game: string; title: string; inline?: boolean }) {
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    let alive = true, base = 0
    const update = () => { base = Math.max(base, hourlyData()?.confirmed('arcade', game) ?? 0); if (alive) setCount(base + (hourlyData()?.pending('arcade', game) ?? 0)) }
    const refresh = (force = false) => void fetch(`/api/raiden?game=${game}&visits=1${force ? '&refresh=1' : ''}`).then(response => response.ok ? response.json() : null).then(data => { if (Number.isSafeInteger(data?.visits)) { base = data.visits; update() } }).catch(() => {})
    refresh()
    const timer = window.setInterval(() => refresh(), 3_600_000)
    const manual = () => refresh(true)
    window.addEventListener('ucg-heart-queued', update)
    window.addEventListener('ucg-hearts-synced', update)
    window.addEventListener('ucg-hourly-data-refresh', manual)
    return () => { alive = false; clearInterval(timer); window.removeEventListener('ucg-heart-queued', update); window.removeEventListener('ucg-hearts-synced', update); window.removeEventListener('ucg-hourly-data-refresh', manual) }
  }, [game])
  return <span className={`${inline ? '' : 'absolute bottom-3 right-3'} flex items-center gap-1 text-xs text-rose-600`} aria-label={`${title}点击次数：${count ?? '读取中'}`} title="每点击一次游戏卡片，爱心加1；每小时同步，可手动更新"><span aria-hidden="true">♥</span>{count === null ? '—' : count.toLocaleString()}</span>
}
