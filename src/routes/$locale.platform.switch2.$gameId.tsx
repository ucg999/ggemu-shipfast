import { createFileRoute, notFound } from '@tanstack/react-router'
import { SwitchGameDetail } from './$locale.platform.switch.$gameId'
import { normalizeLocale } from '#/lib/i18n'
import { SWITCH2_LIBRARY_GAMES } from '#/lib/switch-library'

export const Route = createFileRoute('/$locale/platform/switch2/$gameId')({
  loader: ({ params }) => {
    const game = SWITCH2_LIBRARY_GAMES.find(item => item.id === params.gameId)
    if (!game) throw notFound()
    return game
  },
  head: ({ loaderData }) => loaderData ? { meta: [{ title: loaderData.title + '｜Switch 2 游戏库' }] } : {},
  component: () => <SwitchGameDetail game={Route.useLoaderData()} lang={normalizeLocale(Route.useParams().locale)} platform="switch2" />,
})
