import type { Locale } from '#/lib/ggemu'
import { recordCoinGameClick } from './coin-game-visits'

export function CoinFruitCard({ lang, videoAligned = false, hideTitle = false }: { lang: Locale; videoAligned?: boolean; hideTitle?: boolean }) {
  const title = lang === 'zh-TW' ? '金錢豹' : '金钱豹'
  if (videoAligned) {
    return (
      <div className="relative aspect-[4/3] min-w-0">
        <a className="group relative mx-auto block aspect-square w-3/4" href="/arcade-msaiche/index.html" onClick={() => recordCoinGameClick('coin-fruit')} aria-label={title}>
          <span className="absolute inset-x-0 bottom-full pb-1 text-center text-xs font-bold leading-5 text-base-content sm:text-sm">{title}</span>
          <span className="block h-full w-full overflow-hidden rounded-md bg-black">
            <img src="/coin-game-posters/msaiche.webp" alt={title} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
          </span>
        </a>
      </div>
    )
  }
  return (
    <a className="group relative block aspect-square overflow-hidden rounded-md bg-black lg:aspect-[4/3] lg:rounded-sm" href="/arcade-msaiche/index.html" onClick={() => recordCoinGameClick('coin-fruit')} aria-label={title}>
      <img src="/coin-game-posters/msaiche.webp" alt={title} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
      {!hideTitle && <span className="absolute inset-x-0 bottom-0 bg-black/75 px-2 py-1 text-center text-sm font-bold text-white">{title}</span>}
    </a>
  )
}
