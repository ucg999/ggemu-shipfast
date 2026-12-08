import { createFileRoute } from '@tanstack/react-router'
import { SiteLayout } from '#/components/site-layout'
import { MiniGameLibrary } from '#/components/mini-game-library'
import { normalizeLocale } from '#/lib/i18n'
import { arcadeLibrary } from '#/lib/arcade-library'

export const Route = createFileRoute('/$locale/multiplayer')({
  head: () => ({ meta: [{ title: '可以找陪玩小姐姐的街机游戏｜怀旧游戏厅' }] }),
  component: MultiplayerPage,
})

function MultiplayerPage() {
  const locale = normalizeLocale(Route.useParams().locale)
  const english = locale === 'en'
  return <SiteLayout locale={locale}>
    <MiniGameLibrary arcade title={english ? 'Arcade Games with Female Companions' : '可以找陪玩小姐姐的街机游戏'} games={arcadeLibrary.map(game => ({ ...game, title: english ? game.english : game.title }))} />
  </SiteLayout>
}
