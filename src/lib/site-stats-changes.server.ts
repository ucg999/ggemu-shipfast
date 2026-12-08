// One production Node process handles both visit writes and live reads.
let revision = crypto.randomUUID()
const listeners = new Set<() => void>()

export function siteStatsRevision() {
  return revision
}

export function notifySiteStatsChanged() {
  revision = crypto.randomUUID()
  for (const wake of listeners) wake()
}

export function waitForSiteStatsChange(previous: string, signal: AbortSignal) {
  if (previous !== revision || signal.aborted) return Promise.resolve()
  // The rolling window and Beijing day can also change without a new visit.
  return new Promise<void>(resolve => {
    function wake() {
      clearTimeout(timeout)
      listeners.delete(wake)
      signal.removeEventListener('abort', wake)
      resolve()
    }
    const timeout = setTimeout(wake, 15_000)
    listeners.add(wake)
    signal.addEventListener('abort', wake, { once: true })
  })
}
