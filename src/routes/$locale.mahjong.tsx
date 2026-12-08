import { createFileRoute } from '@tanstack/react-router'
import { normalizeLocale } from '#/lib/i18n'
import { CoinEntertainmentLibrary } from '#/components/coin-entertainment-library'
import { getCoinEntertainmentTitle } from '#/lib/coin-entertainment-games'
export const Route = createFileRoute('/$locale/mahjong')({
  head: ({ params }) => ({ meta: [{ title: getCoinEntertainmentTitle(normalizeLocale(params.locale)) + '｜怀旧游戏厅' }] }),
  component: () => <CoinEntertainmentLibrary locale={normalizeLocale(Route.useParams().locale)} />,
})
