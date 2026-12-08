import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { POKEMON,newPokeState } from '../src/lib/poke-arena.ts'
import { CHALLENGE_SCHEMA } from '../src/lib/poke-challenge-schema.ts'

// This script only opens the isolated local-preview SQLite file. It cannot use D1.
const path=fileURLToPath(new URL('../tmp/poke-arena-preview.sqlite',import.meta.url))
if(!existsSync(path))throw new Error('Start the isolated local Pokémon preview before adding demo trainers')
const db=new DatabaseSync(path)
db.exec('PRAGMA busy_timeout=5000')
const ownerSnapshot=()=>JSON.stringify([
 db.prepare('SELECT * FROM members WHERE id=?').get('local-owner-00001'),
 db.prepare('SELECT * FROM poke_arena_profiles WHERE member_id=?').get('local-owner-00001'),
 db.prepare('SELECT * FROM poke_challenge_entries WHERE member_id=?').get('local-owner-00001'),
])
const before=ownerSnapshot(),index=dex=>{const pet=POKEMON.find(p=>p.dex===dex);if(!pet)throw new Error('Unknown preview species');return pet.index}
const examples=[
 ['演示·烈火教练',[4,58,77],[16,20,36],5000,1000,28,9,false],
 ['演示·水岸达人',[7,54,129],[36,20,20],3200,500,16,8,false],
 ['演示·森林巡护',[1,152,387],[16,36,20],1800,200,12,5,false],
 ['演示·雷霆少年',[172,100,125],[36,20,1],980,100,7,4,false],
 ['演示·飞行新人',[16,21,83],[16,20,20],250,50,2,3,true],
 ['演示·冠军教练',[144,133,132],[36,20,1],4600,1000,41,12,false],
]
try{
 db.exec('BEGIN IMMEDIATE')
 for(const sql of CHALLENGE_SCHEMA)db.exec(sql)
 for(const [slot,item] of examples.entries()){
  const [nickname,dexes,levels,bankroll,maxStake,wins,losses,busy]=item
  const id='local-demo-trainer-'+String(slot+1).padStart(2,'0'),team=dexes.map(index)
  const levelMap=Object.fromEntries(team.map((pet,i)=>[pet,levels[i]]))
  const state={...newPokeState(),initial:[0,1,2],owned:[...new Set([0,1,2,...team])],seen:[...new Set([0,1,2,...team])],team,levels:levelMap}
  db.prepare('INSERT OR IGNORE INTO members(id,coin_balance) VALUES(?,?)').run(id,10000-bankroll)
  db.prepare('INSERT OR IGNORE INTO poke_arena_profiles(member_id,nickname,state_json) VALUES(?,?,?)').run(id,nickname,JSON.stringify(state))
  db.prepare(`INSERT OR IGNORE INTO poke_challenge_entries(member_id,nickname,setup_json,bankroll,max_stake,status,locked_until,wins,losses)
    VALUES(?,?,?,?,?,'active',?,?,?)`).run(id,nickname,JSON.stringify({team,levels:levelMap,bankroll,maxStake}),bankroll,maxStake,busy?Date.now()+15*60*1000:0,wins,losses)
 }
 if(ownerSnapshot()!==before)throw new Error('Local owner data unexpectedly changed')
 db.exec('COMMIT')
 console.log(`Added ${examples.length} local demo trainers; the existing player account and coins are unchanged.`)
}catch(error){db.exec('ROLLBACK');throw error}finally{db.close()}
