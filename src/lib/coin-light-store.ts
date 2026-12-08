type Update<T> = T | ((current: T) => T)
export function createCoinLightStore() {
  let state = { active: 0, lit: [] as number[] }
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach(listener => listener())
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    setActive(update: Update<number>) {
      const active = typeof update === 'function' ? update(state.active) : update
      if (active === state.active) return
      state = { ...state, active }; notify()
    },
    setLit(update: Update<number[]>) {
      const lit = typeof update === 'function' ? update(state.lit) : update
      if (lit.length === state.lit.length && lit.every((value, i) => value === state.lit[i])) return
      state = { ...state, lit }; notify()
    },
  }
}
