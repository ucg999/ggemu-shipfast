import { createFileRoute, notFound } from '@tanstack/react-router'
import { SwitchGameDetail } from './$locale.platform.switch.$gameId'
import { getPcGames } from '#/lib/pc-library'
import { normalizeLocale } from '#/lib/i18n'

export const Route = createFileRoute('/$locale/platform/pc/$gameId')({
  loader: ({ params }) => {
    const game = getPcGames(normalizeLocale(params.locale)).find(item => item.id === params.gameId)
    if (!game) throw notFound()
    return game
  },
  head: ({ loaderData }) => loaderData ? { meta: [{ title: loaderData.title + ' | PC' }, { name: 'description', content: loaderData.description }] } : {},
  component: PcGameDetail,
})

function PcGameDetail() {
  return <SwitchGameDetail game={Route.useLoaderData()} lang={normalizeLocale(Route.useParams().locale)} platform="pc" />
}
