import { useEffect } from 'react'
import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games'

type InterfaceLock = { install: (document: Document) => () => void }
declare global { interface Window { UcgArcadeInterfaceLock?: InterfaceLock } }
let loading: Promise<InterfaceLock> | null = null
const routes = new Set<string>(['coin-challenge', ...COIN_ENTERTAINMENT_GAMES.flatMap(game => 'route' in game ? [game.route] : [])])

function loadLock() {
  if (window.UcgArcadeInterfaceLock) return Promise.resolve(window.UcgArcadeInterfaceLock)
  return loading ??= new Promise<InterfaceLock>((resolve, reject) => {
    const css = document.createElement('link')
    css.rel = 'stylesheet'; css.href = '/shared/arcade-interface-lock.css?v=settings3'
    document.head.append(css)
    const script = document.createElement('script')
    script.src = '/shared/arcade-interface-lock.js?v=settings3'; script.dataset.manual = 'true'
    script.onload = () => window.UcgArcadeInterfaceLock ? resolve(window.UcgArcadeInterfaceLock) : reject(new Error('Interface lock unavailable'))
    script.onerror = () => { loading = null; reject(new Error('Interface lock unavailable')) }
    document.head.append(script)
  })
}

export function useCoinInterfaceLock(pathname: string) {
  useEffect(() => {
    if (!routes.has(pathname.replace(/\/+$/, '').split('/').pop() ?? '')) return
    let active = true, release: (() => void) | undefined
    void loadLock().then(lock => { if (active) release = lock.install(document) }).catch(() => {})
    return () => { active = false; release?.() }
  }, [pathname])
}
