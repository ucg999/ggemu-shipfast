import type { Locale, PublicGame } from '#/lib/ggemu'
import { getPriorityGameSeo, PRIORITY_GAME_SEO } from '#/lib/priority-game-seo'
export function PriorityGameOverview({game,locale}:{game:PublicGame;locale:Locale}){
 const profile=locale==='zh-CN'?getPriorityGameSeo(game):undefined
 if(!profile)return null
 return <section className="max-w-5xl rounded-box border border-base-300 bg-base-100 p-5 sm:p-7">
  <h2 className="text-lg font-semibold">在线游玩与版本说明</h2>
  <p className="mt-3 text-sm leading-7 text-base-content/80">{profile.intro}</p>
  <nav aria-label="相关经典游戏" className="mt-4 flex flex-wrap gap-3 text-sm">{Object.entries(PRIORITY_GAME_SEO).filter(([id])=>id!==game.url_slug).map(([id,entry])=><a className="text-primary underline underline-offset-4" key={id} href={`/${locale}/games/${id}`}>{entry.title.split('｜')[0]}</a>)}</nav>
 </section>
}
