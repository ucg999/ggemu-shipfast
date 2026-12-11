import { gameCardLinkEvents } from './game-card-entry'
import { Link } from '@tanstack/react-router'
import type { SwitchLibraryGame } from '#/lib/switch-library'
import { PspLikeButton } from './psp-like-button'
import type { Locale } from '#/lib/ggemu'

export function PcGameCard({ game, lang }: { game: SwitchLibraryGame; lang: Locale }) {
  return (
    <article className="group relative overflow-hidden rounded-xl bg-base-100">
      <img className="aspect-[616/353] w-full object-cover" src={game.cover} alt="" />
      <div className="game-card-info p-2.5 sm:py-4">
        <h2 className="flex items-center gap-1 font-semibold sm:text-lg">
          <Link {...gameCardLinkEvents(game.id, 'psp')} className="truncate after:absolute after:inset-0 hover:underline" to="/$locale/platform/pc/$gameId" params={{ locale: lang, gameId: game.id }}>{game.title}</Link>
        </h2>
        <p className="mt-1.5 text-xs text-base-content/55">PC · {game.publisher}</p>
        <PspLikeButton className="psp-library-like" gameId={game.id} locale={lang} />
      </div>
    </article>
  )
}
