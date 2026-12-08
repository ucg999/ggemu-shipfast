import type { PokerCard } from './poker-king.ts'

export function pokerFaceSource(card: PokerCard) {
  if (card.rank === 0) return `/poker-king/cards/joker_${card.suit === 0 ? 'red' : 'black'}.png`
  const rank = ({ 11: 'jack', 12: 'queen', 13: 'king', 14: '1' } as Record<number, string>)[card.rank] ?? String(card.rank)
  return `/poker-king/four-color/${['spade', 'heart', 'club', 'diamond'][card.suit]}_${rank}.svg?v=classic-white-border-20261026`
}

const faces = new Map<string, { image: HTMLImageElement; ready: Promise<void> }>()
function loadFace(card: PokerCard) {
  const source = pokerFaceSource(card)
  const cached = faces.get(source)
  if (cached) return cached.ready
  const image = new Image()
  image.decoding = 'async'; image.src = source
  const ready = image.decode().catch(() => { faces.delete(source) })
  faces.set(source, { image, ready })
  return ready
}

export async function preparePokerFaces(cards: PokerCard[]) {
  if (typeof Image === 'undefined') return
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      Promise.all(cards.map(loadFace)),
      new Promise<void>(resolve => { timeout = setTimeout(resolve, 4000) }),
    ])
  } finally { if (timeout) clearTimeout(timeout) }
}

// Independent lanes keep one slow image from blocking all the other faces.
export function warmPokerFaces() {
  const cards = Array.from({ length: 54 }, (_, index) => index >= 52 ? { rank: 0, suit: index - 52 } : { rank: index % 13 + 2, suit: Math.floor(index / 13) })
  let cancelled = false, offset = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const lane = async () => {
    while (!cancelled && offset < cards.length) {
      const card = cards[offset++]
      await preparePokerFaces([card])
    }
  }
  timer = setTimeout(() => { for (let index = 0; index < 6; index++) void lane() }, 0)
  return () => { cancelled = true; if (timer) clearTimeout(timer) }
}
