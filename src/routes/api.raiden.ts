import { arcadeLibrary } from '#/lib/arcade-library'
import {depositCjddzspCoins,returnCjddzspCoins} from '#/lib/cjddzsp-wallet.server'
import {depositDahuaxyCoins,returnDahuaxyCoins} from '#/lib/dahuaxy-wallet.server'
import { env } from 'cloudflare:workers'
import { readSupabasePublicRanking } from '#/lib/supabase-public-rankings.server'
import {depositLthypCoins,returnLthypCoins} from '#/lib/lthyp-wallet.server'
import {depositMgdhCoins,returnMgdhCoins} from '#/lib/mgdh-wallet.server'
import { cachedPublicRanking } from '#/lib/edge-ranking-cache.server'
import {depositWildBanditoCoins,returnWildBanditoCoins} from '#/lib/wild-bandito-wallet.server'
import {depositSupermarketSpreeCoins,returnSupermarketSpreeCoins} from '#/lib/supermarket-spree-wallet.server'
import {depositEmojiRichesCoins,returnEmojiRichesCoins} from '#/lib/emoji-riches-wallet.server'
import {depositMahjongWaysCoins,returnMahjongWaysCoins} from '#/lib/mahjong-ways-wallet.server'
import {depositJbellCoins,returnJbellCoins} from '#/lib/jbell-wallet.server'
import {depositXypmdCoins,returnXypmdCoins} from '#/lib/xypmd-wallet.server'
import {depositChessc2Coins,returnChessc2Coins} from '#/lib/chessc2-wallet.server'
import {depositSdmg2pCoins,returnSdmg2pCoins} from '#/lib/sdmg2p-wallet.server'
import {depositKlxyjCoins,returnKlxyjCoins} from '#/lib/klxyj-wallet.server'
import { saveTswxpRank } from '#/lib/tswxp-rank.server'
import { depositTswxpCoins, returnTswxpCoins } from '#/lib/tswxp-wallet.server'
import { returnChallengeCoins } from '#/lib/mahjong-challenge-wallet.server'
import { depositOugonCoins, returnOugonCoins, purchaseOugonGolden } from '#/lib/ougon-wallet.server'
import { COIN_ENTERTAINMENT_GAMES } from '#/lib/coin-entertainment-games'
import { createFileRoute } from '@tanstack/react-router'
import {depositTarzanCoins,returnTarzanCoins,reserveTarzanCoins,activateTarzanCoin,tarzanCoinStock} from '#/lib/tarzan-wallet.server'
import { saveRaidenScore } from '#/lib/raiden-rankings'
import { assertSameOrigin, getMemberFromRequest, memberDb, sha256 } from '#/lib/member-auth.server'
import type { DatabaseLike } from '#/lib/postgres-d1.server'
import { raidenWeek, reserveRaidenCoins, activateRaidenCoin, purchaseRaidenCoin, saveRaidenWeekly, settleRaidenWeeks, claimRaidenWeekly } from '#/lib/raiden-weekly'
import { mdMinitoolGames } from '#/lib/md-minitool-games'
import gbaCatalog from '../../public/gba-web-player/catalog.json'

const arcadeVisitGames = new Set<string>(arcadeLibrary.map(game => game.id))
const coinVisitGames = new Set<string>(COIN_ENTERTAINMENT_GAMES.map(game => game.id))
const weeklyPrizeGames = new Set(['raiden','dino','dinodw','ffight','captcomm','wof','knights','karatblz'])
const browserOnlyArcadeGames = new Set([...weeklyPrizeGames, 'fireshrk', 'sf2cemtbd', 'md-story-of-thor-v1'])
const games = new Set([...weeklyPrizeGames,'md-story-of-thor-v1','sf2cemtbd','wlcc','tarzanc','ougonhaib1','tswxp','klxyj104cn','sdmg2p','fireshrk','chessc2','xypmd','jbell','cjddzsp','dahuaxy','mahjongways','emojiriches','wildbandito','supermarketspree','mgdh','lthyp'])
type RankingCache = { at:number; week:string; scores:unknown[]; times:unknown[]; weekly:unknown[]; names:string[] }
const caches = new Map<string,RankingCache>()
function gameScope(request:Request, allowGba = false){
 const game = new URL(request.url).searchParams.get('game') || 'raiden'
 if(!games.has(game) && !(allowGba && (coinVisitGames.has(game) || arcadeVisitGames.has(game) || mdMinitoolGames.some(entry => entry.id === game) || gbaCatalog.some(entry => entry.id === game))))throw Response.json({error:'游戏不存在'},{status:404})
 return {game, prefix:game==='raiden'?'':`arcade:${game}:`, periodPrefix:game==='raiden'?'':game+':'}
}
async function rankingDb():Promise<DatabaseLike>{
  if(import.meta.env.DEV)return (await import('#/lib/raiden-local.server')).localRaidenDb
  return memberDb()
}
function readCompanionNames() {
  return cachedPublicRanking('arcade-companion-names-v1', 3600, async () => {
    const db = await rankingDb()
    const { results } = await db.prepare('SELECT display_name FROM members WHERE display_name <> ? ORDER BY player_number LIMIT 100').bind('').all<{ display_name: string }>()
    return [...new Set(results.map(row => row.display_name))]
  })
}
function ensureArcadeWeeklySettlement(db: DatabaseLike, week: string, periodPrefix: string) {
  return cachedPublicRanking('arcade-weekly-settlement:' + week, 3600, async () => {
    await settleRaidenWeeks(db, week, periodPrefix)
    return true
  })
}
async function readWeeklyAwards(db: DatabaseLike, request: Request, guest: string, prefix: string, periodPrefix: string) {
  const member = await getMemberFromRequest(request)
  const actor = member ? prefix + `member:${member.id}` : /^[a-f0-9-]{36}$/.test(guest) ? prefix + `guest:${await sha256(guest)}` : null
  if (!member || !actor) return []
  const { results } = await db.prepare('SELECT period_key,amount FROM raiden_weekly_awards WHERE actor_key=? AND claimed=0 ORDER BY period_key').bind(actor).all<{period_key:string;amount:number}>()
  return results.map(row => ({ ...row, period_key: row.period_key.slice(periodPrefix.length) }))
}
async function gbaRanksData(game: (typeof gbaCatalog)[number]) {
  const db = await rankingDb()
  const prefix = `gba:${game.id}:%`
  const query = (metric: 'best_score' | 'total_ms') => db.prepare(`SELECT COALESCE(m.display_name,p.display_name) AS name,p.${metric} AS value FROM raiden_players p JOIN members m ON m.id=p.member_id WHERE p.actor_key LIKE ? AND p.${metric}>0 ORDER BY p.${metric} DESC,p.actor_key LIMIT 20`).bind(prefix).all<{name: string; value: number | string}>()
  const [dex, time, players] = await Promise.all([
    game.dexRanking ? query('best_score') : { results: [] },
    query('total_ms'),
    db.prepare(`SELECT COALESCE(m.display_name,p.display_name) AS name, COUNT(*) OVER() AS total FROM raiden_players p JOIN members m ON m.id=p.member_id WHERE p.actor_key LIKE ? ORDER BY p.best_score DESC,p.total_ms DESC,p.actor_key LIMIT 100`).bind(prefix).all<{name:string;total:number|string}>(),
  ])
  const rows = (result: typeof dex) => result.results.map(row => ({ name: row.name, value: Number(row.value) }))
  return { dex: rows(dex), time: rows(time), players: players.results.map(row => row.name), playerCount: Number(players.results[0]?.total || 0) }
}
export const Route = createFileRoute('/api/raiden')({ server: { handlers: {
  GET: async ({ request }) => {
    const url = new URL(request.url)
    const requestedGame = url.searchParams.get('game') || 'raiden'
    if (!GAME_RANKINGS_ENABLED && url.searchParams.get('companionNames') === '1') {
      return Response.json({ names: [], disabled: true })
    }
    if (browserOnlyArcadeGames.has(requestedGame) || gbaCatalog.some(game => game.id === requestedGame)) {
      if (url.searchParams.get('visits') !== '1') {
        return Response.json({ member: null, names: [], scores: [], times: [], weekly: [], awards: [], disabled: true })
      }
    }
    if (!GAME_RANKINGS_ENABLED && !['account', 'profile', 'companionNames', 'stock', 'visits'].some(key => url.searchParams.get(key) === '1')) {
      return Response.json({ scores: [], times: [], weekly: [], winners: [], losers: [], dex: [], time: [], players: [], awards: [] })
    }
    const gbaGame = gbaCatalog.find(entry => entry.id === url.searchParams.get('game'))
    if (gbaGame && url.searchParams.get('ranking') === '1') {
      try { return await cachedArcadeResponse(request, 'gba:' + gbaGame.id, () => gbaRanksData(gbaGame)) }
      catch { return Response.json({error:'排行榜暂时无法读取'},{status:503}) }
    }
    const visitsOnly = url.searchParams.get('visits') === '1'
    let scope:ReturnType<typeof gameScope>
    try{scope=gameScope(request, visitsOnly)}catch(error){if(error instanceof Response)return error;throw error}
    const {game,prefix,periodPrefix}=scope
    if (url.searchParams.get('profile') === '1') {
      const member = await getMemberFromRequest(request)
      let awards: Awaited<ReturnType<typeof readWeeklyAwards>> = []
      if (GAME_RANKINGS_ENABLED && member && weeklyPrizeGames.has(game) && url.searchParams.get('awards') === '1') {
        try {
          const db = await rankingDb()
          const week = periodPrefix + raidenWeek()
          await ensureArcadeWeeklySettlement(db, week, periodPrefix)
          awards = await readWeeklyAwards(db, request, '', prefix, periodPrefix)
        } catch (error) {
          console.error('Arcade weekly awards unavailable', error)
        }
      }
      return Response.json({ member: member ? { id: member.id, displayName: member.displayName } : null, awards }, { headers: { 'Cache-Control': 'private,no-store' } })
    }
    if (url.searchParams.get('companionNames') === '1') {
      return Response.json({ names: await readCompanionNames() }, { headers: { 'Cache-Control': 'public,max-age=300' } })
    }
    if (url.searchParams.get('awardsOnly') === '1') {
      if (!weeklyPrizeGames.has(game)) return Response.json({ awards: [] }, { headers: { 'Cache-Control': 'private,no-store' } })
      const db = await rankingDb()
      await ensureArcadeWeeklySettlement(db, periodPrefix + raidenWeek(), periodPrefix)
      const awards = await readWeeklyAwards(db, request, url.searchParams.get('guest') || '', prefix, periodPrefix)
      return Response.json({ awards }, { headers: { 'Cache-Control': 'private,no-store' } })
    }
    if(['tswxp','klxyj104cn','sdmg2p','chessc2','xypmd','jbell','cjddzsp','dahuaxy','mahjongways','emojiriches','wildbandito','supermarketspree','mgdh','lthyp'].includes(game)&&url.searchParams.get('account')==='1'){
      const member=await getMemberFromRequest(request)
      if(!member)return Response.json({member:null},{headers:{'Cache-Control':'no-store'}})
      return Response.json({member:{id:member.id,displayName: member.displayName, isVip: member.isVip, coinBalance: Number(member.coinBalance||0)}},{headers:{'Cache-Control':'no-store'}})
    }
    if (game === 'tarzanc' && url.searchParams.get('stock') === '1') {
      const member=await getMemberFromRequest(request)
      if(!member)return Response.json({error:'请先登录会员账号'},{status:401})
      try{return Response.json({memberId:member.id,...await tarzanCoinStock(await rankingDb(),member)},{headers:{'Cache-Control':'no-store'}})}catch{return Response.json({error:'预备额度暂时无法读取'},{status:503})}
    }
    if(['mahjongways','tswxp','emojiriches','wildbandito','supermarketspree','lthyp'].includes(game)&&url.searchParams.get('ranking')==='1'){
      try{
        const data = await cachedPublicRanking('arcade-cashout-summary-v1:' + game, 3600, async () => {
        const db=await rankingDb();
        const scoreSuffix = game === 'mahjongways' ? '-v2:member:%' : '-v1:member:%'
        const top = (board: string, metric: 'best_score' | 'total_ms') => `SELECT '${board}' AS board, m.display_name AS name, p.${metric} AS value, p.actor_key
          FROM raiden_players p JOIN members m ON m.id=p.member_id
          WHERE p.actor_key LIKE ? AND p.${metric}>0 ORDER BY p.${metric} DESC,p.actor_key LIMIT 20`
        const { results } = await db.prepare(`WITH winners AS (${top('winners', 'best_score')}),
          losers AS (${top('losers', 'best_score')}), times AS (${top('times', 'total_ms')})
          SELECT * FROM winners UNION ALL SELECT * FROM losers UNION ALL SELECT * FROM times
          ORDER BY value DESC, actor_key`).bind(
          prefix + 'cashout-win' + scoreSuffix, prefix + 'cashout-loss' + scoreSuffix,
          prefix + (game === 'mahjongways' ? 'time-v2:member:%' : 'member:%'),
        ).all<{ board: 'winners' | 'losers' | 'times'; name: string; value: number | string }>()
        const rankings = { winners: [], losers: [], times: [] } as Record<'winners' | 'losers' | 'times', { name: string; value: number }[]>
        for (const row of results) rankings[row.board].push({ name: row.name, value: Number(row.value) / (row.board === 'times' ? 1 : 100) })
        return rankings
        }, url.searchParams.get('refresh') === '1');
        return Response.json(data,{headers:{'Cache-Control':'no-store'}});
      }catch{return Response.json({error:'排行榜暂时无法读取'},{status:503})}
    }
    if (game === 'tarzanc' || game === 'ougonhaib1' || game === 'tswxp' || game === 'klxyj104cn' || game === 'sdmg2p' || game === 'chessc2' || game === 'xypmd' || game === 'jbell' || game === 'cjddzsp' || game === 'dahuaxy' || game === 'mahjongways' || game === 'emojiriches' || game === 'wildbandito' || game === 'supermarketspree' || game === 'mgdh' || game === 'lthyp') {
      try {
        return await cachedArcadeResponse(request, game + ':scores-times', async () => {
        const db=await rankingDb()
        const query=(metric:'best_score'|'total_ms')=>db.prepare(`SELECT m.display_name AS name,p.${metric} AS value FROM raiden_players p JOIN members m ON m.id=p.member_id WHERE p.actor_key LIKE ? AND p.${metric}>0 ORDER BY p.${metric} DESC,p.actor_key LIMIT 20`).bind(prefix+(metric==='best_score'&&!['tswxp','klxyj104cn','sdmg2p','chessc2','xypmd','jbell','cjddzsp','dahuaxy','mahjongways','emojiriches','wildbandito','supermarketspree','mgdh','lthyp'].includes(game)?'wins-v1:member:%':'member:%')).all<{name:string;value:number|string}>()
        const [scores,times]=await Promise.all([query('best_score'),query('total_ms')])
        const rows=(result:typeof scores)=>result.results.map(row=>({name:row.name,value:Number(row.value)}))
        return {scores:rows(scores),times:rows(times)}
        })
      } catch {return Response.json({error:'排行榜暂时无法读取'},{status:503})}
    }
    if (game === 'wlcc' && (url.searchParams.get('times') === '1' || url.searchParams.get('payout') === '1')) {
      return cachedArcadeResponse(request, game + (url.searchParams.get('payout') === '1' ? ':payout' : ':time'), async () => {
      const db = await rankingDb()
      const payout = url.searchParams.get('payout') === '1'
      const metric = payout ? 'best_score' : 'total_ms'
      const rows = await db.prepare(`SELECT m.display_name AS name,p.${metric} AS value FROM raiden_players p JOIN members m ON m.id=p.member_id WHERE p.actor_key LIKE ? AND p.${metric}>0 ORDER BY p.${metric} DESC,p.actor_key LIMIT 20`).bind(prefix+(payout?'wins-v1:member:%':'member:%')).all()
      return {[payout ? 'payouts' : 'times']:rows.results}
      })
    }
    const db = await rankingDb()
    let cache=caches.get(game)
    if(visitsOnly){
      if (game === 'coin-xydn') {
        // Drain legacy likes atomically, including delayed submissions from older tabs.
        await db.transaction(async tx => {
          const legacy = await tx.prepare("DELETE FROM psp_game_likes WHERE game_id='coin-xydn' RETURNING like_count").first<{ like_count: number }>()
          if (legacy && Number(legacy.like_count) > 0) {
            await tx.prepare("INSERT INTO raiden_visit_totals(game,visits) VALUES ('coin-xydn',?) ON CONFLICT(game) DO UPDATE SET visits=raiden_visit_totals.visits+excluded.visits").bind(Number(legacy.like_count)).run()
          }
        })
      }
      const row=await cachedPublicRanking('arcade-visits-hourly-v3:' + game, 3600, () => db.prepare('SELECT visits FROM raiden_visit_totals WHERE game=?').bind(game).first<{visits:number|string}>(), game === 'coin-xydn' || url.searchParams.get('refresh') === '1')
      const cacheControl = games.has(game) ? 'public,max-age=60' : 'no-store'
      return Response.json({visits:Number(row?.visits||0)},{headers:{'Cache-Control':cacheControl}})
    }
    const force=url.searchParams.get('refresh')==='1'
    const week=periodPrefix+raidenWeek()
    if (!cache || cache.week!==week || Date.now() - cache.at >= 3_600_000 || force && Date.now()-cache.at>=60_000) {
      if (weeklyPrizeGames.has(game)) await ensureArcadeWeeklySettlement(db,week,periodPrefix)
      const actorFilter=prefix?(game==='wlcc'?'p.actor_key LIKE ? AND m.id IS NOT NULL':'p.actor_key LIKE ?'):'(p.actor_key LIKE \'member:%\' OR p.actor_key LIKE \'guest:%\')'
      const actorParams=prefix?[prefix+'%']:[]
      const scores = await db.prepare(`SELECT p.actor_key, COALESCE(m.display_name,p.display_name) AS name,p.best_score AS value FROM raiden_players p JOIN members m ON m.id=p.member_id WHERE ${actorFilter} AND p.best_score>0 ORDER BY p.best_score DESC,p.actor_key LIMIT 20`).bind(...actorParams).all()
      const times = await db.prepare(`SELECT p.actor_key, COALESCE(m.display_name,p.display_name) AS name,p.total_ms AS value FROM raiden_players p JOIN members m ON m.id=p.member_id WHERE ${actorFilter} AND p.total_ms>0 ORDER BY p.total_ms DESC,p.actor_key LIMIT 20`).bind(...actorParams).all()
      const names = await readCompanionNames()
      const weekly=await db.prepare(`SELECT p.actor_key,COALESCE(m.display_name,p.display_name) AS name,s.best_score AS value FROM raiden_weekly_scores s JOIN raiden_players p ON p.actor_key=s.actor_key JOIN members m ON m.id=p.member_id WHERE s.period_key=? ${game==='wlcc'?'AND m.id IS NOT NULL':''} ORDER BY s.best_score DESC,s.achieved_ms,s.actor_key LIMIT 20`).bind(week).all()
      cache = { at: Date.now(),week, scores: scores.results, times: times.results,weekly:weekly.results, names }
      caches.set(game,cache)
    }
    const publicRows = async (rows:unknown[]) => Promise.all(rows.map(async value=>{const row=value as {actor_key:string;name:string;value:number};return {name:row.name,value:row.value,participant:await sha256(row.actor_key)}}))
    const awards=url.searchParams.get('publicOnly') === '1' ? [] : await readWeeklyAwards(db, request, url.searchParams.get('guest') || '', prefix, periodPrefix)
    return Response.json({...cache,week:raidenWeek(),awards,scores:await publicRows(cache.scores),times:await publicRows(cache.times),weekly:await publicRows(cache.weekly)}, { headers: { 'Cache-Control': 'private,no-store' } })
  },
  POST: async ({ request }) => {
    try {
      assertSameOrigin(request)
      const body = await request.json() as { action?:string;challenge?:boolean;rankVersion?:number;winsCents?:number;lossesCents?:number;replaceTickets?:string[];tickets?:string[];ticket?:string;count?:number;requestId?:string;funding?:'browser'|'member';expectedMember?:string|null;period?:string;guest?: string; device?: string; elapsedMs?: number; score?: number;coinTicket?:string;weeklyScore?:number }
      const requestedGame = new URL(request.url).searchParams.get('game') || 'raiden'
      if ((browserOnlyArcadeGames.has(requestedGame) || gbaCatalog.some(game => game.id === requestedGame)) && body.action !== 'heart' && body.action !== 'visit') {
        if (body.action === 'claim-week') return Response.json({ error: '街机周榜已暂停' }, { status: 410 })
        if (['coin-stock', 'coin-reserve', 'coin-activate', 'coin'].includes(body.action ?? '') && body.funding !== 'browser') {
          return Response.json({ error: '请刷新游戏，街机投币已改用浏览币' }, { status: 409 })
        }
        return Response.json({ ok: true, disabled: true })
      }
      if (!GAME_RANKINGS_ENABLED && (!body.action || ['rank', 'cashout-rank', 'wins-rank', 'gba-played', 'gba-rank', 'time', 'payout'].includes(body.action))) {
        return Response.json({ ok: true, disabled: true })
      }
      const joining = body.action === 'gba-played'
      const gbaGame = (body.action === 'gba-rank' || joining) && gbaCatalog.find(entry => entry.id === new URL(request.url).searchParams.get('game'))
      const {game,prefix,periodPrefix}=gameScope(request, body.action === 'visit' || body.action === 'heart' || Boolean(gbaGame))
      if (body.action === 'wins-rank' && ['tarzanc','wlcc','ougonhaib1'].includes(game)) {
        const member = await getMemberFromRequest(request)
        if (!member) return Response.json({error:'请先登录会员账号'},{status:401})
        if (body.expectedMember !== member.id) return Response.json({error:'账号已切换'},{status:409})
        if (!/^[a-f0-9-]{36}$/.test(body.device||'') || !Number.isSafeInteger(body.score) || body.score!<0 || body.score!>2_000_000_000) return Response.json({error:'榜单数据无效'},{status:400})
        await saveTswxpRank(await rankingDb(),prefix+'wins-v1:member:'+member.id,member.id,member.displayName,body.device!,0,body.score!)
        return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}})
      }
      if(game==='wlcc' && !['visit','heart'].includes(body.action||'') && !await getMemberFromRequest(request))return Response.json({error:'请先登录会员账号'},{status:401})
      if(game==='ougonhaib1'||game==='tswxp'||game==='klxyj104cn'||game==='sdmg2p'||game==='chessc2'||game==='xypmd'||game==='jbell'||game==='cjddzsp'||game==='dahuaxy'||game==='mahjongways'||game==='emojiriches'||game==='wildbandito'||game==='supermarketspree'||game==='mgdh'||game==='lthyp') {
        if(!['deposit','cashout','rank',...(game==='ougonhaib1'?['golden']:[]),...(['mahjongways','tswxp','emojiriches','wildbandito','supermarketspree','lthyp'].includes(game)?['cashout-rank']:[])].includes(body.action||''))return Response.json({error:'此操作尚未开放'},{status:400})
        const member=await getMemberFromRequest(request)
        if(!member)return Response.json({error:'请先登录会员账号'},{status:401})
        if(body.expectedMember!==member.id)return Response.json({error:'账号已切换，请恢复本局原账号'},{status:409})
        if(game==='mahjongways'&&['rank','cashout-rank'].includes(body.action||'')&&body.rankVersion!==2)return Response.json({error:'排行榜已重置，请退币后重新打开游戏'},{status:409});
        if(['tswxp','emojiriches','wildbandito','supermarketspree','lthyp'].includes(game)&&body.action==='cashout-rank'&&body.rankVersion!==1)return Response.json({error:'榜单版本无效'},{status:409});
        if(body.action==='golden') {
          try{return Response.json(await purchaseOugonGolden(await rankingDb(),member,body.requestId!),{headers:{'Cache-Control':'no-store'}})}
          catch(error){return Response.json({error:error instanceof Error?error.message:'开启失败，请重试'},{status:409})}
        }
        if(['mahjongways','tswxp','emojiriches','wildbandito','supermarketspree','lthyp'].includes(game)&&body.action==='cashout-rank'){
          if(!/^[a-f0-9-]{36}$/.test(body.device||'')||![body.winsCents,body.lossesCents].every(value=>Number.isSafeInteger(value)&&value!>=0&&value!<=2_000_000_000))return Response.json({error:'榜单数据无效'},{status:400});
          const db=await rankingDb();
          await saveTswxpRank(db,prefix+'cashout-win'+(game==='mahjongways'?'-v2:member:':'-v1:member:')+member.id,member.id,member.displayName,body.device!,0,body.winsCents!);
          await saveTswxpRank(db,prefix+'cashout-loss'+(game==='mahjongways'?'-v2:member:':'-v1:member:')+member.id,member.id,member.displayName,body.device!,0,body.lossesCents!);
          return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
        }
        if(body.action==='rank'){
          if(!/^[a-f0-9-]{36}$/.test(body.device||'')||!Number.isSafeInteger(body.elapsedMs)||body.elapsedMs!<0||body.elapsedMs!>3_600_000_000||!Number.isSafeInteger(body.score)||body.score!<0||body.score!>(['tswxp','klxyj104cn','sdmg2p','chessc2','xypmd','jbell','cjddzsp','dahuaxy','mahjongways','emojiriches','wildbandito','supermarketspree','mgdh','lthyp'].includes(game)?2_000_000_000:999999))return Response.json({error:'榜单数据无效'},{status:400})
          await (['tswxp','klxyj104cn','sdmg2p','chessc2','xypmd','jbell','cjddzsp','dahuaxy','mahjongways','emojiriches','wildbandito','supermarketspree','mgdh','lthyp'].includes(game)?saveTswxpRank:saveRaidenScore)(await rankingDb(),prefix+(game==='mahjongways'?'time-v2:member:':'member:')+member.id,member.id,member.displayName,body.device!,body.elapsedMs!,body.score!)
          return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}})
        }
        if(game==='ougonhaib1'&&body.action==='cashout'&&body.challenge){
          try{return Response.json(await returnChallengeCoins(await rankingDb(),member,body.requestId!,body.tickets!,body.count!,'ougonhaib1'),{headers:{'Cache-Control':'no-store'}})}
          catch(error){return Response.json({error:error instanceof Error?error.message:'结算未完成，请重试'},{status:409})}
        }
        try {return Response.json(body.action==='deposit'
          ?await (game==='lthyp'?depositLthypCoins(await rankingDb(),member,body.requestId!,body.count):game==='mgdh'?depositMgdhCoins(await rankingDb(),member,body.requestId!,body.count):game==='supermarketspree'?depositSupermarketSpreeCoins(await rankingDb(),member,body.requestId!,body.count):game==='wildbandito'?depositWildBanditoCoins(await rankingDb(),member,body.requestId!,body.count):game==='emojiriches'?depositEmojiRichesCoins(await rankingDb(),member,body.requestId!,body.count):game==='mahjongways'?depositMahjongWaysCoins(await rankingDb(),member,body.requestId!,body.count):game==='cjddzsp'?depositCjddzspCoins(await rankingDb(),member,body.requestId!,body.count):game==='dahuaxy'?depositDahuaxyCoins(await rankingDb(),member,body.requestId!,body.count):game==='jbell'?depositJbellCoins(await rankingDb(),member,body.requestId!,body.count):game==='xypmd'?depositXypmdCoins(await rankingDb(),member,body.requestId!,body.count):game==='chessc2'?depositChessc2Coins(await rankingDb(),member,body.requestId!,body.count):game==='sdmg2p'?depositSdmg2pCoins(await rankingDb(),member,body.requestId!,body.count):game==='klxyj104cn'?depositKlxyjCoins(await rankingDb(),member,body.requestId!,body.count):game==='tswxp'?depositTswxpCoins(await rankingDb(),member,body.requestId!,body.count):depositOugonCoins(await rankingDb(),member,body.requestId!,true))
          :await (game==='lthyp'?returnLthypCoins:game==='mgdh'?returnMgdhCoins:game==='supermarketspree'?returnSupermarketSpreeCoins:game==='wildbandito'?returnWildBanditoCoins:game==='emojiriches'?returnEmojiRichesCoins:game==='mahjongways'?returnMahjongWaysCoins:game==='cjddzsp'?returnCjddzspCoins:game==='dahuaxy'?returnDahuaxyCoins:game==='jbell'?returnJbellCoins:game==='xypmd'?returnXypmdCoins:game==='chessc2'?returnChessc2Coins:game==='sdmg2p'?returnSdmg2pCoins:game==='klxyj104cn'?returnKlxyjCoins:game==='tswxp'?returnTswxpCoins:returnOugonCoins)(await rankingDb(),member,body.requestId!,body.tickets!,body.count!),{headers:{'Cache-Control':'no-store'}})}
        catch(error){return Response.json({error:error instanceof Error?error.message:'结算未完成，请重试'},{status:409})}
      }
      if(coinVisitGames.has(game) && body.action!=='visit')return Response.json({error:'此入口仅记录进入次数'},{status:400})
      if(game==='tarzanc') {
        if(!['rank','deposit','cashout','reserve','activate'].includes(body.action||''))return Response.json({error:'此操作尚未开放'},{status:400})
        const member=await getMemberFromRequest(request)
        if(!member)return Response.json({error:'请先登录会员账号'},{status:401})
        if(body.action==='reserve'||body.action==='activate'){
          if(body.expectedMember!==member.id)return Response.json({error:'账号已切换，请恢复原账号后重试'},{status:409})
          try{return Response.json(body.action==='reserve'?await reserveTarzanCoins(await rankingDb(),member,body.tickets!,body.count,body.replaceTickets):await activateTarzanCoin(await rankingDb(),member,body.ticket!),{headers:{'Cache-Control':'no-store'}})}catch(error){return Response.json({error:error instanceof Error?error.message:'操作失败，请重试'},{status:409})}
        }
        if(body.action==='cashout'){
          if(!/^[a-f0-9-]{36}$/.test(body.requestId||''))return Response.json({error:'退币请求无效'},{status:400})
          if(body.expectedMember!==member.id)return Response.json({error:'账号已切换，请恢复原账号后重试'},{status:409})
          try{return Response.json(await returnTarzanCoins(await rankingDb(),member,body.requestId!,body.tickets!,body.count!),{headers:{'Cache-Control':'no-store'}})}
          catch(error){return Response.json({error:error instanceof Error?error.message:'退币失败，请重试',invalidTickets:(error as {invalidTickets?:string[]})?.invalidTickets},{status:409})}
        }
        if(body.action==='deposit'){
          if(!/^[a-f0-9-]{36}$/.test(body.requestId||''))return Response.json({error:'投币请求无效'},{status:400})
          if(body.expectedMember!==member.id)return Response.json({error:'账号已切换，请重新打开游戏'},{status:409})
          try{return Response.json(await depositTarzanCoins(await rankingDb(),member,body.requestId!),{headers:{'Cache-Control':'no-store'}})}
          catch(error){return Response.json({error:error instanceof Error?error.message:'投币失败，请重试'},{status:409})}
        }
        if(!/^[a-f0-9-]{36}$/.test(body.device||'')||!Number.isSafeInteger(body.elapsedMs)||body.elapsedMs!<0||body.elapsedMs!>3_600_000_000||!Number.isSafeInteger(body.score)||body.score!<0||body.score!>999999)return Response.json({error:'榜单数据无效'},{status:400})
        if(body.expectedMember!==member.id)return Response.json({error:'账号已切换，请重新打开游戏'},{status:409})
        await saveRaidenScore(await rankingDb(),prefix+'member:'+member.id,member.id,member.displayName,body.device!,body.elapsedMs!,body.score!)
        return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}})
      }
      if (game === 'wlcc' && !['visit', 'coin', 'coin-stock', 'coin-reserve', 'coin-activate', 'time', 'payout'].includes(body.action ?? '')) return Response.json({error:'此游戏仅支持投币'},{status:400})
      if (!/^[a-f0-9-]{36}$/.test(body.device || '') || !/^[a-f0-9-]{36}$/.test(body.guest || '')) return Response.json({error:'请求标识无效'},{status:400})
      if (gbaGame) {
        const elapsedMs = body.elapsedMs ?? 0
        const caught = body.score ?? 0
        const maxCaught = gbaGame.dexRanking ? 414 : 0
        if (!joining && (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0 || elapsedMs > 3_600_000_000 || !Number.isInteger(caught) || caught < 0 || caught > maxCaught || (!caught && !elapsedMs))) return Response.json({error:'排行榜数据不正确'},{status:400})
        const member = await getMemberFromRequest(request)
        if (!member) return Response.json({error:'请先登录会员账号'},{status:401})
        const actor = `gba:${gbaGame.id}:` + (member ? `member:${member.id}` : `guest:${await sha256(body.guest!)}`)
        const db = await rankingDb()
        const name = member?.displayName || `游客${body.guest!.slice(0,6).toUpperCase()}`
        if (joining) {
          await db.prepare('INSERT OR IGNORE INTO raiden_players(actor_key,member_id,display_name) VALUES (?,?,?)').bind(actor,member?.id ?? null,name).run()
          return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}})
        }
        await saveRaidenScore(db, actor, member?.id ?? null, name, body.device!, elapsedMs, caught)
        return Response.json(await gbaRanksData(gbaGame), { headers: { 'Cache-Control': 'no-store' } })
      }
      if(body.action==='visit'||body.action==='heart'){
        if(!/^[a-f0-9-]{36}$/.test(body.requestId||''))return Response.json({error:'进入请求无效'},{status:400})
        const increment=body.count??1
        if(!Number.isInteger(increment)||increment<1||increment>1000)return Response.json({error:'爱心数量无效'},{status:400})
        const db=await rankingDb()
        if (body.action === 'heart') {
          const row = await db.prepare(`INSERT INTO raiden_visit_totals(game, visits) VALUES (?, ?)
            ON CONFLICT(game) DO UPDATE SET visits=raiden_visit_totals.visits+excluded.visits
            RETURNING visits`).bind(game, increment).first<{ visits: number | string }>()
          return Response.json({ ok: true, visits: Number(row?.visits ?? 0) }, { headers: { 'Cache-Control': 'no-store' } })
        }
        if (!import.meta.env.DEV && db.transaction) {
          // Insert the receipt and apply its increment atomically in one PostgreSQL statement.
          const applied = await db.prepare(`WITH accepted AS (
            INSERT INTO raiden_visits(request_id,created_ms) VALUES (?,?)
            ON CONFLICT(request_id) DO NOTHING RETURNING request_id
          )
          INSERT INTO raiden_visit_totals(game,visits)
          SELECT ?,? FROM accepted
          ON CONFLICT(game) DO UPDATE SET visits=raiden_visit_totals.visits+excluded.visits
          RETURNING visits`).bind(body.requestId, Date.now(), game, increment).first<{visits:number|string}>()
          const row = applied ?? await db.prepare('SELECT visits FROM raiden_visit_totals WHERE game=?').bind(game).first<{visits:number|string}>()
          return Response.json({ok:true,visits:Number(row?.visits??0)},{headers:{'Cache-Control':'no-store'}})
        }
        if(!db.transaction)throw Error('数据库需要事务支持')
        const visits=await db.transaction(async tx=>{
          await tx.prepare('INSERT OR IGNORE INTO raiden_visit_totals(game) VALUES (?)').bind(game).run()
          const inserted=await tx.prepare('INSERT INTO raiden_visits(request_id,created_ms) VALUES (?,?) ON CONFLICT(request_id) DO NOTHING RETURNING request_id').bind(body.requestId,Date.now()).first()
          const row=inserted?await tx.prepare('UPDATE raiden_visit_totals SET visits=visits+? WHERE game=? RETURNING visits').bind(increment,game).first<{visits:number|string}>():await tx.prepare('SELECT visits FROM raiden_visit_totals WHERE game=?').bind(game).first<{visits:number|string}>()
          return Number(row?.visits||0)
        })
        return Response.json({ok:true,visits},{headers:{'Cache-Control':'no-store'}})
      }
      const member = await getMemberFromRequest(request)
      const actor = prefix+(member ? `member:${member.id}` : `guest:${await sha256(body.guest!)}`)
      const name = member?.displayName || `游客${body.guest!.slice(0,6).toUpperCase()}`
      const db = await rankingDb()
      if(['coin-stock','coin-reserve','coin-activate'].includes(body.action||'')){
        if(!member||(member.id!==body.expectedMember))return Response.json({error:'账号已切换，请重新进入游戏'},{status:409})
        try{
          if(body.action==='coin-stock')return Response.json({tickets:(await db.prepare('SELECT request_id FROM raiden_coin_receipts WHERE actor_key=? AND funding=? ORDER BY created_ms,request_id LIMIT 100').bind(actor,'reserve:'+body.device).all<{request_id:string}>()).results.map(row=>row.request_id)},{headers:{'Cache-Control':'no-store'}})
          if(body.action==='coin-reserve'){
            if(!Array.isArray(body.tickets))return Response.json({error:'投币请求无效'},{status:400})
            return Response.json(await reserveRaidenCoins(db,actor,member.id,name,body.device!,body.tickets),{headers:{'Cache-Control':'no-store'}})
          }
          if(!/^[a-f0-9-]{36}$/.test(body.ticket||'')||!/^[a-f0-9-]{36}$/.test(body.requestId||''))return Response.json({error:'投币请求无效'},{status:400})
          return Response.json(await activateRaidenCoin(db,actor,body.device!,body.ticket!,body.requestId!),{headers:{'Cache-Control':'no-store'}})
        }catch(error){return Response.json({error:error instanceof Error?error.message:'投币准备失败'},{status:409})}
      }
      if(body.action==='coin'){
        if(!/^[a-f0-9-]{36}$/.test(body.requestId||'')||!['browser','member'].includes(body.funding||''))return Response.json({error:'投币请求无效'},{status:400})
        if(body.funding==='member'&&(member?.id??null)!==body.expectedMember)return Response.json({error:'账号已切换，请恢复原账号后继续投币'},{status:409})
        try{return Response.json(await purchaseRaidenCoin(db,actor,member?.id??null,name,body.requestId!,body.funding!),{headers:{'Cache-Control':'no-store'}})}catch(error){return Response.json({error:error instanceof Error?error.message:'投币失败'},{status:409})}
      }
      if(body.action==='claim-week'){
        if((member?.id??null)!==body.expectedMember)return Response.json({error:'账号已切换，请恢复原账号后继续领奖'},{status:409})
        if(!/^[a-f0-9-]{36}$/.test(body.requestId||'')||!/^\d{4}-\d{2}-\d{2}$/.test(body.period||'')||body.period!>=raidenWeek())return Response.json({error:'领奖请求无效'},{status:400})
        try{return Response.json(await claimRaidenWeekly(db,actor,member?.id??null,periodPrefix+body.period!,body.requestId!),{headers:{'Cache-Control':'no-store'}})}catch(error){return Response.json({error:error instanceof Error?error.message:'领奖失败'},{status:409})}
      }
      if(!Number.isSafeInteger(body.elapsedMs)||body.elapsedMs!<0||body.elapsedMs!>3_600_000_000||!Number.isInteger(body.score)||body.score!<0||body.score!>99_999_999)return Response.json({error:'成绩数据无效'},{status:400})
      if (game === 'wlcc' && (body.action === 'time' ? body.score !== 0 : body.elapsedMs !== 0 || body.score! <= 0)) return Response.json({error:'榜单数据无效'},{status:400})
      if (game === 'fireshrk' && (body.score !== 0 || body.weeklyScore)) return Response.json({error:'鲛鲛鲛当前仅提供时长榜'},{status:400})
      if (!member) return Response.json({error:'请先登录会员账号'},{status:401})
      await saveRaidenScore(db,actor,member?.id??null,name,body.device!,body.elapsedMs!,body.score!)
      if (game === 'wlcc') return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}})
      if(/^[a-f0-9-]{36}$/.test(body.coinTicket||'')&&Number.isInteger(body.weeklyScore)&&body.weeklyScore!>0&&body.weeklyScore!<=99_999_999)await saveRaidenWeekly(db,actor,body.coinTicket!,body.weeklyScore!)
      return Response.json({ok:true,name},{headers:{'Cache-Control':'no-store'}})
    } catch(error) { if(error instanceof Response)return error; return Response.json({error:'成绩同步失败，请稍后重试'},{status:503}) }
  },
} } })

async function cachedArcadeResponse(request: Request, key: string, load: () => Promise<unknown>) {
  const data = await cachedPublicRanking('arcade-public-https-v3:' + key, 3600, async () => {
    const separator = key.lastIndexOf(':')
    const game = key.slice(0, separator)
    const board = key.slice(separator + 1)
    const remote = await readSupabasePublicRanking(env, game, board)
    return remote ?? await load()
  }, new URL(request.url).searchParams.get('refresh') === '1')
  return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } })
}
import { GAME_RANKINGS_ENABLED } from '#/lib/game-rankings'
