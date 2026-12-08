import { BONUS_RANK_NAMES } from './coin-bonus-ranking.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'

type CashoutRow={display_name:string;coins:number}
type ChampionRow={game_id:string;display_name:string;hits:number}
export type HistoricalRankings={singleCashouts:CashoutRow[];bonusChampions:{kind:string;displayName:string;count:number}[]}

export async function readHistoricalRankingData(db:DatabaseLike,forward=false):Promise<HistoricalRankings>{
 const kinds=Object.keys(BONUS_RANK_NAMES),keys=kinds.map(kind=>forward?kind:'coin-bonus:'+kind)
 const [cashouts,champions]=await Promise.all([
  db.prepare(forward?`
   SELECT p.nickname AS display_name, s.cashout_coins AS coins
   FROM original_game_cashout_summary s JOIN leaderboard_players p ON p.player_id=s.player_id
   ORDER BY s.cashout_coins DESC,s.updated_at ASC,s.player_id ASC LIMIT 3
  `:`
   SELECT p.nickname AS display_name,s.coins
   FROM coin_history_cashout_summary s JOIN leaderboard_players p ON p.player_id=s.player_id
   ORDER BY s.coins DESC,s.player_id ASC LIMIT 3
  `).all<CashoutRow>(),
  db.prepare(`
   WITH kinds(game_id) AS (VALUES ${keys.map(() => '(?)').join(',')})
   SELECT k.game_id,p.nickname AS display_name,s.${forward ? 'hit_count' : 'hits'} AS hits
   FROM kinds k JOIN ${forward ? 'original_game_bonus_summary' : 'coin_history_bonus_summary'} s
    ON s.${forward ? 'kind' : 'game_id'}=k.game_id AND s.player_id=(
     SELECT x.player_id FROM ${forward ? 'original_game_bonus_summary' : 'coin_history_bonus_summary'} x
     JOIN leaderboard_players member ON member.player_id=x.player_id
     WHERE x.${forward ? 'kind' : 'game_id'}=k.game_id
     ORDER BY x.${forward ? 'hit_count' : 'hits'} DESC,x.${forward ? 'updated_at' : 'last_hit'} ASC,x.player_id ASC LIMIT 1
    )
   JOIN leaderboard_players p ON p.player_id=s.player_id
  `).bind(...keys).all<ChampionRow>(),
 ])
 const winners=new Map(champions.results.map(row=>[row.game_id,row]))
 return{singleCashouts:cashouts.results,bonusChampions:kinds.map((kind,index)=>{
  const row=winners.get(keys[index]);return{kind,displayName:row?.display_name??'',count:Number(row?.hits??0)}
 })}
}
