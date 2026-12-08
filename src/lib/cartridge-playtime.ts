const active = new Set<symbol>()
const listeners = new Set<() => void>()

export function startCartridgePlaytime() {
  const token = Symbol()
  active.add(token)
  listeners.forEach(listener => listener())
  return () => {
    active.delete(token)
    listeners.forEach(listener => listener())
  }
}

export const hasActiveCartridge = () => active.size > 0
export const subscribeCartridgePlaytime = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
