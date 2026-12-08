type DeferredWrite = { id: string; body: Record<string, unknown> }
const flushing = new Map<string, Promise<void>>()
const keyFor = (memberId: string) => `coin-community-offline:${memberId}`

function read(key: string): DeferredWrite[] {
  const value = JSON.parse(localStorage.getItem(key) || '[]')
  return Array.isArray(value) ? value : []
}

export function queueCoinCommunityWrite(memberId: string, body: Record<string, unknown>) {
  const id = String(body.submissionKey), key = keyFor(memberId), rows = read(key)
  if (!rows.some(row => row.id === id)) {
    rows.push({ id, body })
    localStorage.setItem(key, JSON.stringify(rows))
  }
}

export function flushCoinCommunityWrites(memberId: string) {
  const key = keyFor(memberId), existing = flushing.get(key)
  if (existing) return existing
  const task = (async () => {
    while (read(key).length) {
      const batch = read(key).slice(0, 6)
      const results = await Promise.all(batch.map(async row => {
        try {
          const response = await fetch('/api/coin-challenge-community', {
            method: 'POST', credentials: 'same-origin', keepalive: true,
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row.body),
            signal: AbortSignal.timeout(15000),
          })
          return response.ok ? row.id : null
        } catch { return null }
      }))
      const saved = new Set(results.filter(id => id !== null))
      localStorage.setItem(key, JSON.stringify(read(key).filter(row => !saved.has(row.id))))
      if (saved.size !== batch.length) return
    }
  })().finally(() => { flushing.delete(key) })
  flushing.set(key, task)
  return task
}
