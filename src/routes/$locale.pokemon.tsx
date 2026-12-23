import { RaidenVisitCount } from '#/components/raiden-visit-count'
import { PspLikeButton } from '#/components/psp-like-button'
import { gameCardLinkEvents } from '#/components/game-card-entry'
import { getPokemonTopicViews } from '#/lib/pokemon-topic-views'
import { getLocalizedSeoLinks } from '#/lib/seo'
import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { SiteLayout } from '#/components/site-layout'
import { normalizeLocale } from '#/lib/i18n'
import { getPokemonTopicGames } from '#/lib/pokemon-topic'
import { getPlatformLabel } from '#/lib/platform-label'
import { getCachedImageUrl } from '#/lib/image-url'

export const Route = createFileRoute('/$locale/pokemon')({
 head:({params})=>({links:getLocalizedSeoLinks({locale:normalizeLocale(params.locale),origin:'https://ucg999.com',path:'/pokemon'}),meta:[{title:'宝可梦专题｜口袋妖怪游戏合集'},{name:'description',content:'宝可梦、口袋妖怪、神奇宝贝系列游戏合集，包含GBA、GB、GBC、NDS、N64、小工具与卡带游戏。'}]}),
 loader:()=>getPokemonTopicViews(),
 component:PokemonTopicPage,
})
function PokemonTopicPage(){
 const views=Route.useLoaderData()
 const locale=normalizeLocale(Route.useParams().locale)
 const english=locale==='en',traditional=locale==='zh-TW'
 const title=english?'Pokémon Collection':traditional?'寶可夢專題':'宝可梦专题'
 const [query,setQuery]=useState(''),[platform,setPlatform]=useState('all'),[source,setSource]=useState('all')
 const games=useMemo(()=>getPokemonTopicGames(locale),[locale])
 const platforms=[...new Set(games.map(game=>game.platform))]
 const normalizedQuery=query.trim().toLocaleLowerCase()
 const visible=games.filter(game=>(platform==='all'||game.platform===platform)&&(source==='all'||game.source===source)&&(!normalizedQuery||`${game.title} ${game.id}`.toLocaleLowerCase().includes(normalizedQuery)))
 const sourceLabels={library:english?'Game Library':'游戏库',minitool:english?'Mini Games':'小工具',cartridge:english?'Cartridges':'卡带'}
 return <SiteLayout locale={locale}>
  <section className="mx-auto max-w-7xl px-3 py-4 sm:px-5 sm:py-6">
   <header className="mb-4 flex items-center gap-3">
    <span aria-hidden="true" className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-slate-800 bg-white"><span className="absolute inset-x-0 top-0 h-1/2 border-b-2 border-slate-800 bg-red-500"/><span className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-slate-800 bg-white"/></span>
    <div><h1 className="text-xl font-bold sm:text-2xl">{title}</h1><p className="text-xs text-base-content/60">{english?`${games.length} games · Pokémon and Pocket Monsters`:`宝可梦 · 口袋妖怪 · 神奇宝贝，共 ${games.length} 款`}</p></div>
   </header>
   <div className="mb-3 flex gap-2">
    <label className="input input-bordered flex min-w-0 flex-1 items-center gap-2"><span aria-hidden="true">⌕</span><input className="w-full min-w-0" aria-label={english?'Search Pokémon games':'搜索宝可梦游戏'} placeholder={english?'Search games':'搜索游戏名称'} value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <select aria-label={english?'Game source':'游戏来源'} className="select select-bordered w-24 sm:w-32" value={source} onChange={event=>setSource(event.target.value)}><option value="all">{english?'All sources':'全部来源'}</option>{Object.entries(sourceLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
   </div>
   <nav aria-label={english?'Platforms':'游戏平台'} className="mb-4 flex flex-wrap gap-2">{['all',...platforms].map(value=><button type="button" key={value} aria-pressed={platform===value} onClick={()=>setPlatform(value)} className={`rounded-full border px-3 py-1.5 text-xs transition ${platform===value?'border-red-500 bg-red-500 text-white':'border-base-300 bg-base-200 hover:border-red-400'}`}>{value==='all'?(english?'All':'全部'):getPlatformLabel(value,locale)}</button>)}</nav>
   <p className="mb-2 text-xs text-base-content/55" aria-live="polite">{english?`${visible.length} games`:`共 ${visible.length} 款游戏`}</p>
   <div className="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
    {visible.map(game=>{
     const localId=game.id.slice(game.id.indexOf(':')+1)
     const heartId=game.source==='cartridge'?'gb-'+localId:localId
     const entryEvents=game.source==='library'?{}:gameCardLinkEvents(heartId,game.source==='cartridge'?'psp':'arcade')
     return <div key={game.id} className="group block min-w-0">
     <a href={game.href} {...entryEvents} aria-label={game.title}>
     <div className={`overflow-hidden rounded-lg border border-base-300 bg-base-200`}><img alt={game.title} src={getCachedImageUrl(game.cover,320)} width={320} height={320} loading="lazy" decoding="async" className={`aspect-square w-full object-cover transition group-hover:scale-105`}/></div></a>
     <div className="mt-1.5 flex items-center gap-1.5"><h2 className="min-w-0 flex-1 line-clamp-2 text-xs font-semibold leading-snug sm:text-sm"><a href={game.href} {...entryEvents}>{game.title}</a></h2>{game.source==='minitool'?<RaidenVisitCount game={heartId} title={game.title}/>:game.source==='cartridge'?<PspLikeButton gameId={heartId} locale={locale}/>:<span className="ml-auto flex shrink-0 items-center gap-1 text-xs tabular-nums text-base-content/50" title={english?'Views':'浏览次数'} aria-label={views[game.id]==null?(english?'View count unavailable':'浏览次数暂不可用'):`${english?'Views':'浏览次数'} ${views[game.id]}`}><i className="ri-heart-line" aria-hidden="true"/>{views[game.id]?.toLocaleString(locale)??'—'}</span>}</div>
     <p className="mt-1 text-[10px] text-base-content/60 sm:text-xs">{getPlatformLabel(game.platform,locale)}{game.year?` · ${game.year}`:''}{game.source!=='library'?` · ${sourceLabels[game.source]}`:''}</p>
    </div>})}
   </div>
   {!visible.length?<p className="py-12 text-center text-sm text-base-content/60">{english?'No games found.':'没有找到相关游戏，试试其他名称或平台。'}</p>:null}
  </section>
 </SiteLayout>
}
