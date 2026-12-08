import { MemberGameGate } from '#/components/member-game-gate'
import { createFileRoute } from '@tanstack/react-router'
import { PokeArena } from '#/components/poke-arena'
import { normalizeLocale } from '#/lib/i18n'
export const Route=createFileRoute('/$locale/poke-arena')({ssr:false,validateSearch:(search:Record<string,unknown>):{challenge?:boolean}=>({challenge:search.challenge==='1'||search.challenge===1||search.challenge===true?true:undefined}),head:()=>({meta:[{title:'宝可梦竞技台｜原创游戏'},{name:'description',content:'像素宝可梦自动竞技，三连胜捕捉伙伴，支持手机横屏与竖屏。'}]}),component:()=> <MemberGameGate locale={Route.useParams().locale} name="宝可梦竞技台"><PokeArena locale={normalizeLocale(Route.useParams().locale)} initialChallengeOpen={Route.useSearch().challenge}/></MemberGameGate>})
