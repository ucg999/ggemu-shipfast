import type { Locale, PublicGame } from '#/lib/ggemu'
import { getPriorityGameSeo, PRIORITY_GAME_SEO } from '#/lib/priority-game-seo'
export function PriorityGameOverview({game,locale}:{game:PublicGame;locale:Locale}){
 const profile=getPriorityGameSeo(game, locale)
 if(!profile)return null
 if (game.url_slug === 'kartrider-html5-2026') {
  const english = locale === 'en'
  return <section id="kart-corners" className="scroll-mt-24 rounded-box border border-base-300 bg-base-100 p-5 sm:p-7">
   <h2 className="text-xl font-semibold">{english ? 'How to drift in KartRider: practice one corner at a time' : '跑跑卡丁车漂移技巧：用一个弯练好出弯速度'}</h2>
   <p className="mt-3 max-w-3xl text-sm leading-7 text-base-content/80">{profile.intro}</p>
   <ol className="mt-5 grid gap-3 md:grid-cols-3">
    {(english ? [
     ['Approach', 'Pick a sign or a barrier as your braking marker. Approach from the outside and slow down before you turn in.'],
     ['Drift', 'Steer toward the inside of the bend and briefly use the drift control shown in the game. Watch where the nose of the kart is pointing.'],
     ['Exit', 'As the straight comes into view, release the drift and unwind the steering. If you need several corrections, try a shorter drift next time.'],
    ] : [
     ['入弯', '找一块路牌或一段护栏作参照，靠弯道外侧接近，转向前先把速度降到能稳住路线的程度。'],
     ['漂移', '朝弯心转向，按游戏内的漂移键短漂一次。留意车头转过的角度，别一直盯着内侧护栏。'],
     ['出弯', '看见出口的直道后，结束漂移并逐渐回正方向。如果还得左右修正，下圈试着缩短漂移时间。'],
    ]).map(([title, text], index) => <li key={title} className="rounded-xl bg-base-200 p-4">
     <h3 className="font-semibold"><span className="mr-3 font-mono text-primary">0{index+1}</span>{title}</h3>
     <p className="mt-2 text-sm leading-6">{text}</p>
    </li>)}
   </ol>
   <a href={`/${locale}/online-games`} className="link link-primary mt-5 inline-block text-sm">{english ? 'Explore more classic online games' : '浏览更多怀旧网游'} →</a>
  </section>
 }
 return <section className="max-w-5xl rounded-box border border-base-300 bg-base-100 p-5 sm:p-7">
  <h2 className="text-lg font-semibold">在线游玩与版本说明</h2>
  <p className="mt-3 text-sm leading-7 text-base-content/80">{profile.intro}</p>
  <nav aria-label="相关经典游戏" className="mt-4 flex flex-wrap gap-3 text-sm">
   {locale === 'zh-CN' && /^(grand-theft-auto-|vice-city-|san-andreas-)/.test(game.url_slug ?? '') && (
    <a className="text-primary underline underline-offset-4" href="/zh-CN/platform/classic#guide-gta">GTA 系列游戏与版本对照</a>
   )}
   {Object.entries(PRIORITY_GAME_SEO).filter(([id])=>id!==game.url_slug).map(([id,entry])=><a className="text-primary underline underline-offset-4" key={id} href={`/${locale}/games/${id}`}>{entry.title.split('｜')[0]}</a>)}
  </nav>
 </section>
}
