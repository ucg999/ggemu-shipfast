import { flushPokerResults } from './poker-results.ts'
import { restoreBrowserCoins } from './browser-game-returns.ts'
import { MAX_BROWSER_COIN_BALANCE } from './member-coin-limits.ts'
import { readCoinBalance } from './coin-wallet.ts'

let pending: Promise<void> | null = null

// A live game owns the same lock; another tab must never settle its snapshot.
export function flushPokerExitReturns() {
  if (typeof window === 'undefined' || !navigator.locks || /\/poker-king\/?$/.test(window.location.pathname)) return Promise.resolve()
  return pending ??= (async () => {
    void flushPokerResults().catch(()=>{})
    const owners = new Set<string>()
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? ''
      for (const prefix of ['ucg999-poker-offline:', 'ucg999-poker-exit:']) {
        if (key.startsWith(prefix)) owners.add(key.slice(prefix.length))
      }
    }
    if (localStorage.getItem('ucg999-poker-credit-v2')) owners.add('guest')
    for (const owner of owners) {
      await navigator.locks.request('ucg999-poker-local:' + owner, { ifAvailable: true }, async lock => {
        if (!lock) return
        const exitKey = 'ucg999-poker-exit:' + owner
        if (owner === 'guest') {
          const guest = JSON.parse(localStorage.getItem('ucg999-poker-credit-v2') || 'null')
          let body = JSON.parse(localStorage.getItem(exitKey) || 'null')
          if (!body && guest?.credit > 0) {
            body = { operationId: crypto.randomUUID(), amount: guest.credit }
            localStorage.setItem(exitKey, JSON.stringify(body))
          }
          if (!body) return
          await restoreBrowserCoins(body.operationId, body.amount)
          localStorage.setItem('ucg999-poker-credit-v2', JSON.stringify({ state: null, credit: 0 }))
          localStorage.removeItem(exitKey)
          return
        }
        // An unresolved top-up needs its original receipt replayed in the game first.
        if (localStorage.getItem('ucg999-poker-pending:' + owner)) return
        const offlineKey = 'ucg999-poker-offline:' + owner
        const snapshot = JSON.parse(localStorage.getItem(offlineKey) || 'null')
        let body = JSON.parse(localStorage.getItem(exitKey) || 'null')
        if (!body && snapshot?.visitId) {
          body = { operationId: crypto.randomUUID(), expectedMember: owner, visitId: snapshot.visitId,
            roundId: snapshot.state?.id ?? null, input: { action: 'exit',
              browserCapacity: MAX_BROWSER_COIN_BALANCE - readCoinBalance(), offline: snapshot } }
          localStorage.setItem(exitKey, JSON.stringify(body))
        }
        if (!body) return
        const response = await fetch('/api/poker-king', { method: 'POST', credentials: 'same-origin',
          signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, expectedMember: owner }) })
        if (!response.ok) return
        const result = await response.json()
        await restoreBrowserCoins(body.operationId, result.browserReturned ?? 0)
        const saved = JSON.parse(localStorage.getItem(offlineKey) || 'null')
        if (saved?.visitId === body.visitId) localStorage.removeItem(offlineKey)
        localStorage.removeItem(exitKey)
      }).catch(() => {})
    }
  })().finally(() => { pending = null })
}
