import {memberDb} from '../../src/lib/member-auth.server'
import {settleCoinPlaytimeDays} from '../../src/lib/coin-playtime-rewards.server'
import {runPokeMaintenance} from '../../src/lib/poke-arena-maintenance'
import {env} from './environment'
import {closeProductionDatabaseClients} from '../../src/lib/postgres-d1.server'
if(process.env.VPS_ENV!=='production'||process.env.VPS_READ_ONLY==='1')throw Error('Production writes must be enabled before running maintenance')
const name=process.argv[2]
try{
 if(name==='daily-rewards')console.log('Daily rewards',await settleCoinPlaytimeDays(memberDb()))
 else if(name==='poke-cleanup')console.log('Pokémon maintenance',await runPokeMaintenance(env.LEADERBOARD_DB))
 else throw Error('Unknown maintenance job')
}finally{await closeProductionDatabaseClients()}
