import { createServerFn } from '@tanstack/react-start'
import { getGameDetail } from './ggemu'
import games from './pokemon-topic-games.json'

export const getPokemonTopicViews = createServerFn({ method: 'GET' }).handler(async () => {
  const counts: Record<string, number | null> = {}
  let next = 0
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < games.length) {
      const game = games[next++]
      const detail = await getGameDetail({ data: { id: game.url_slug } }).catch(() => null)
      counts[game.url_slug] = typeof detail?.views_count === 'number' ? Math.max(0, detail.views_count) : null
    }
  }))
  return counts
})
