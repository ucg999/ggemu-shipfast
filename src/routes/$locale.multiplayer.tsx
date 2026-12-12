import { createFileRoute } from '@tanstack/react-router'
import { SiteLayout } from '#/components/site-layout'
import { MiniGameLibrary } from '#/components/mini-game-library'
import { normalizeLocale } from '#/lib/i18n'
import { arcadeLibrary } from '#/lib/arcade-library'

export const Route = createFileRoute('/$locale/multiplayer')({
  head: () => ({ meta: [{ title: '改版街机游戏（可陪玩）｜怀旧游戏厅' }] }),
  component: MultiplayerPage,
})

function MultiplayerPage() {
  const locale = normalizeLocale(Route.useParams().locale)
  const english = locale === 'en'
  return <SiteLayout locale={locale}>
    <MiniGameLibrary arcade title={english ? 'Modified Arcade Games (Companions Available)' : '改版街机游戏（可陪玩）'} games={arcadeLibrary.map(game => ({ ...game, title: english ? game.english : game.title }))} />
  </SiteLayout>
}
