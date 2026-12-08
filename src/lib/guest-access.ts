const LIBRARY_DETAIL_KEY = 'ucg999-guest-library-detail'

function todayKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function claimGuestLibraryDetail(platform: 'psp' | 'switch', gameId: string) {
  if (typeof window === 'undefined') return false
  const selection = `${platform}:${gameId}`
  try {
    const stored = JSON.parse(window.localStorage.getItem(LIBRARY_DETAIL_KEY) || 'null') as { date?: string; selection?: string } | null
    if (stored?.date === todayKey()) return stored.selection === selection
    window.localStorage.setItem(LIBRARY_DETAIL_KEY, JSON.stringify({ date: todayKey(), selection }))
    return true
  } catch {
    return false
  }
}
