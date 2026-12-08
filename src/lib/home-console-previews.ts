import type { GameSearchResult, PublicGame } from './ggemu'

export function playablePreview(url?: string) {
  return Boolean(url && /\.(?:mp4|webm)(?:[?#]|$)/i.test(url))
}

export function shufflePreviews<T>(items: readonly T[]) {
  const shuffled = [...items]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

export async function collectPreviewPage(
  read: (page: number) => Promise<GameSearchResult>,
  include: (game: PublicGame) => boolean = () => true,
) {
  const first = await read(1)
  const games = first.games.filter(include)
  for (let page = 2; page <= Math.min(first.pagination.pages, 3); page++) {
    if (games.filter(game => playablePreview(game.game_video)).length >= 12) break
    games.push(...(await read(page)).games.filter(include))
  }
  const videos = games.filter(game => playablePreview(game.game_video))
  const covers = games.filter(game => game.game_cover && !playablePreview(game.game_video))
  const picks = [...shufflePreviews(videos).slice(0, 24), ...shufflePreviews(covers).slice(0, 16)]
  return {
    games: picks.map(({ _id, url_slug, name, platform, game_cover, game_video }) =>
      ({ _id, url_slug, name, platform, game_cover, game_video })),
    pagination: first.pagination,
  }
}
