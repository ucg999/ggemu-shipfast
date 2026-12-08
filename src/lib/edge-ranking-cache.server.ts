type CacheEntry = { expiresAt: number; value: unknown }

const memory = new Map<string, CacheEntry>()
const pending = new Map<string, Promise<unknown>>()
const generations = new Map<string, number>()

export async function cachedPublicRanking<T>(key: string, ttlSeconds: number, load: () => Promise<T>, force = false): Promise<T> {
  // Explicit refreshes must not reuse old memory, edge or in-flight results.
  if (force) {
    generations.set(key, (generations.get(key) ?? 0) + 1)
    const value = await cachedPublicRanking(key + ':manual-v3', 5, load)
    memory.set(key, { expiresAt: Date.now() + ttlSeconds * 1000, value })
    try {
      const cache = typeof caches === 'undefined' ? undefined : (caches as CacheStorage & { default?: Cache }).default
      await cache?.put(new Request(`https://ucg999.com/__ranking-cache/${encodeURIComponent(key)}`), Response.json(value, { headers: { 'Cache-Control': `public, max-age=${ttlSeconds}` } }))
    } catch { /* A manual result is still usable when the edge is unavailable. */ }
    return value
  }
  const current = memory.get(key)
  if (current && current.expiresAt > Date.now()) return current.value as T
  const inFlight = pending.get(key)
  if (inFlight) return inFlight as Promise<T>

  const generation = generations.get(key) ?? 0
  const task = (async () => {
    const cache = typeof caches === 'undefined' ? undefined : (caches as CacheStorage & { default?: Cache }).default
    const request = new Request(`https://ucg999.com/__ranking-cache/${encodeURIComponent(key)}`)
    try {
      const response = await cache?.match(request)
      if (response) {
        const value = await response.json() as T
        if ((generations.get(key) ?? 0) === generation) memory.set(key, { expiresAt: Date.now() + Math.min(ttlSeconds, 30) * 1000, value })
        return value
      }
    } catch (error) {
      console.warn('Ranking cache read failed', error)
    }

    const value = await load()
    if ((generations.get(key) ?? 0) !== generation) return value
    if (memory.size > 256) memory.delete(memory.keys().next().value!)
    memory.set(key, { expiresAt: Date.now() + ttlSeconds * 1000, value })
    try {
      await cache?.put(request, Response.json(value, { headers: { 'Cache-Control': `public, max-age=${ttlSeconds}` } }))
    } catch (error) {
      console.warn('Ranking cache write failed', error)
    }
    return value
  })().finally(() => { pending.delete(key) })
  pending.set(key, task)
  return task
}
