import { Link } from '@tanstack/react-router'
import type { Locale } from '#/lib/ggemu'

export function PokerKingCard({ lang, coinMode = false }: { lang: Locale; coinMode?: boolean }) {
  const title = lang === 'zh-TW' ? '撲克王' : lang === 'en' ? 'Poker King' : lang === 'ja' ? 'ポーカーキング' : '扑克王'
  return (
    <Link to="/$locale/poker-king" params={{ locale: lang }} search={{ effectPreview: undefined }} aria-label={title}
      className={`group relative flex aspect-square min-w-0 flex-col items-center justify-center overflow-hidden rounded-md border border-emerald-400/40 bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-950 text-white ${coinMode?'':'lg:aspect-[4/3]'}`}>
      <span aria-hidden="true" className="flex h-[64%] w-[82%] items-center justify-center gap-1 transition-transform duration-300 group-hover:scale-105">
        <img src="/poker-king/ace-flat.png" alt="" className="max-h-[85%] w-[28%] -rotate-12 object-contain" loading="lazy" />
        <img src="/poker-king/heart-king-flat.png" alt="" className="max-h-[85%] w-[28%] object-contain" loading="lazy" />
        <img src="/poker-king/club-king-flat.png" alt="" className="max-h-[85%] w-[28%] rotate-12 object-contain" loading="lazy" />
      </span>
      <span className="mt-2 text-center text-xs font-bold sm:text-sm">{title}</span>
    </Link>
  )
}
