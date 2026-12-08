export function createTimedMemoryCache<T>(ttlMs: number, now = Date.now) {
  const entries = new Map<string, { expiresAt: number; value: T }>()
  return {
    get(key: string) {
      const entry = entries.get(key)
      if (!entry) return undefined
      if (entry.expiresAt <= now()) { entries.delete(key); return undefined }
      return entry.value
    },
    set(key: string, value: T) {
      entries.delete(key)
      if (entries.size >= 24) entries.delete(entries.keys().next().value!)
      entries.set(key, { expiresAt: now() + ttlMs, value })
    },
  }
}
