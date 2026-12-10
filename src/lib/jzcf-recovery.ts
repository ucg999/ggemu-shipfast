import { syncMemberCoinBalance } from './member-client.ts'

let pending: Promise<void> | null = null
export function flushJzcfReturn() {
  if (typeof window === 'undefined' || !navigator.locks || !localStorage.getItem('ucg-jzcf-wallet-v1')) return Promise.resolve()
  return pending ??= (async () => {
    const moduleUrl = '/shared/jzcf-wallet-journal.js?v=net-season-2'
    // An absolute URL keeps Vite from adding ?import to this public static module.
    const journal = await import(/* @vite-ignore */ new URL(moduleUrl, window.location.href).href)
    await journal.recoverAbandoned(syncMemberCoinBalance)
  })().catch(() => {}).finally(() => { pending = null })
}
