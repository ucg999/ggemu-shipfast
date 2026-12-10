import { Link } from '@tanstack/react-router'
import type { SwitchLibraryGame } from '#/lib/switch-library'
import type { Locale } from '#/lib/ggemu'

export function PcGameCard({ game, lang }: { game: SwitchLibraryGame; lang: Locale }) {
  return (
    <Link className="group overflow-hidden rounded-xl bg-base-100" to="/$locale/platform/pc/$gameId" params={{ locale: lang, gameId: game.id }}>
      <img className="aspect-[616/353] w-full object-cover" src={game.cover} alt="" />
      <div className="p-2.5 sm:py-4">
        <h2 className="font-semibold group-hover:underline sm:text-lg">{game.title}</h2>
        <p className="mt-1.5 text-xs text-base-content/55">PC · {game.publisher}</p>
      </div>
    </Link>
  )
}
