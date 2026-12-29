import {expireVipTerms, grantFirstVipMonth} from '../../src/lib/member-vip-term.server'
import {memberDb} from '../../src/lib/member-auth.server'
import {settleDailyRewards} from '../../src/lib/daily-rewards.server'
import {runPokeMaintenance} from '../../src/lib/poke-arena-maintenance'
import {env} from './environment'
import {closeProductionDatabaseClients} from '../../src/lib/postgres-d1.server'
if(process.env.VPS_ENV!=='production'||process.env.VPS_READ_ONLY==='1')throw Error('Production writes must be enabled before running maintenance')
declare const buildVersion: string
const name=process.argv[2]
try{
 if(name==='daily-rewards'){
   await expireVipTerms(memberDb())
   console.log('Daily rewards',await settleDailyRewards(memberDb()))
 }
 else if(name==='vip-first-month' && process.argv.length===4){
   const response=await fetch('http://127.0.0.1:3302/__health',{signal:AbortSignal.timeout(5000)})
   const health=await response.json() as {ok:boolean;environment:string;readOnly:boolean;version:string}
   if(!response.ok || !health.ok || health.environment!=='production' || health.readOnly!==false || health.version!==buildVersion)
     throw Error('正式服版本或健康检查不匹配，未开通 VIP')
   console.log('First VIP month',await grantFirstVipMonth(memberDb(),process.argv[3]))
 }
 else if(name==='poke-cleanup')console.log('Pokémon maintenance',await runPokeMaintenance(env.LEADERBOARD_DB))
 else throw Error('Unknown maintenance job')
}finally{await closeProductionDatabaseClients()}
