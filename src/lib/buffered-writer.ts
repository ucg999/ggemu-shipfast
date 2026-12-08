export function createBufferedWriter<T>(write: (value: T) => void, delayMs = 100) {
  let pending: { value: T } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const cancel = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    pending = null
  }
  const flush = () => {
    const next = pending
    cancel()
    if (next) write(next.value)
  }
  return {
    queue(value: T) {
      pending = { value }
      timer ??= setTimeout(flush, delayMs)
    },
    flush, cancel,
  }
}
