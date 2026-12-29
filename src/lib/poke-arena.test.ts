import { applyGuestPokeInput,restoreGuestPokeState } from './poke-arena-guest.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync,type SQLInputValue } from 'node:sqlite'
import { applyPokeInput,levelRankingForm,EVOLUTIONS,evolutionForms,evolutionLevel,upgradePokeState,BATTLE_TIME_SCALE,evolutionHint,matchupHint,isDigimon,isTailedBeast,BASES,captureChance,captureRarity,captureLineage,captureEvolutionStageLimit,captureBattleCount,rollWildEncounter,wildEncounterWeight,LEGENDS,newPokeState,planBattle,POKEMON,rankingRecords,seededRandom,type PokeState } from './poke-arena.ts'
import { compactPokeOperations,ensurePokeSchema,executePokeOperation,executePokeOffline,pokeView,readPokeRankings } from './poke-arena-store.ts'
import { replayOfflinePoke, type PokeOfflineBatch } from './poke-offline.ts'
import type { DatabaseLike,DatabaseResult,DatabaseStatement } from './postgres-d1.server.ts'

test('offline purchases and battles settle once on exit and preserve deterministic native progress', async () => {
  const {stores,wallet}=await setup(), before=await pokeView(stores,'player','测试玩家')
  const batch:PokeOfflineBatch={operationId:operation(1100),expectedMember:'player',baseVersion:before.version,baseBalance:before.balance,steps:[
    {id:operation(1101),at:10000,seed:7,input:{action:'buy',ball:'poke-ball',quantity:5}},
    {id:operation(1102),at:10001,seed:18,input:{action:'start',bets:[10,10,10]}},
  ]}
  const expected=replayOfflinePoke(before.state,batch,10001)
  assert.equal(wallet.sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,1000)
  const settled=await executePokeOffline(stores,'player','测试玩家',batch,10001)
  assert.deepEqual(settled.state,expected.state);assert.equal(settled.balance,expected.balance)
  assert.equal(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
  const retry=await executePokeOffline(stores,'player','测试玩家',batch,11000)
  assert.deepEqual(retry.state,settled.state);assert.equal(retry.balance,settled.balance)
  assert.equal(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
})

test('offline exit preserves an unpaid journal after another game spends the account balance', async () => {
  const {stores,game,wallet}=await setup(),before=await pokeView(stores,'player','测试玩家')
  const batch:PokeOfflineBatch={operationId:operation(1110),expectedMember:'player',baseVersion:before.version,baseBalance:1000,steps:[{id:operation(1111),at:10000,seed:1,input:{action:'buy',ball:'poke-ball',quantity:1}}]}
  wallet.sqlite.exec('UPDATE members SET coin_balance=0')
  await assert.rejects(executePokeOffline(stores,'player','测试玩家',batch,10000),/游戏币不足/)
  assert.equal(game.sqlite.prepare('SELECT status FROM poke_arena_operations WHERE operation_id=?').get(batch.operationId)!.status,'pending')
  wallet.sqlite.exec('UPDATE members SET coin_balance=1000')
  const recovered=await executePokeOffline(stores,'player','测试玩家',batch,11000)
  assert.equal(recovered.balance,950);assert.equal(recovered.state.balls['poke-ball'],1)
  assert.equal(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
})

test('offline exits reject account switches and profile conflicts instead of overwriting newer progress', async () => {
  const {stores,wallet}=await setup(),before=await pokeView(stores,'player','测试玩家')
  const batch:PokeOfflineBatch={operationId:operation(1120),expectedMember:'other',baseVersion:before.version,baseBalance:1000,steps:[]}
  await assert.rejects(executePokeOffline(stores,'player','测试玩家',batch),/其他账号/)
  batch.expectedMember='player'
  await executePokeOperation(stores,'player','测试玩家',operation(1121),{action:'buy',ball:'poke-ball',quantity:1})
  await assert.rejects(executePokeOffline(stores,'player','测试玩家',batch),/其他页面更新/)
  assert.equal(wallet.sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,950)
})

test('offline replay rejects duplicate actions and future timestamps before changing any server data', async () => {
  const {stores,wallet}=await setup(),before=await pokeView(stores,'player','测试玩家')
  const row={id:operation(1131),at:10000,seed:1,input:{action:'buy' as const,ball:'poke-ball',quantity:1}}
  const batch:PokeOfflineBatch={operationId:operation(1130),expectedMember:'player',baseVersion:before.version,baseBalance:1000,steps:[row,row]}
  await assert.rejects(executePokeOffline(stores,'player','测试玩家',batch,10000),/顺序/)
  batch.steps=[{...row,at:9999999}]
  await assert.rejects(executePokeOffline(stores,'player','测试玩家',batch,10000),/顺序/)
  assert.equal(wallet.sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,1000)
})

test('completed battle operations keep compact receipts while the active battle and retries remain intact',async()=>{
 const {stores,game,wallet}=await setup(),input={action:'start' as const,bets:[10,10,10]}
 const first=await executePokeOperation(stores,'player','测试玩家',operation(950),input,1000,seededRandom(18))
 assert.ok(first.state.round!.events.length>10)
 const receipt=game.sqlite.prepare('SELECT * FROM poke_arena_operations WHERE operation_id=?').get(operation(950))!
 assert.equal(receipt.status,'done');assert.equal(receipt.next_state_json,'{}');assert.equal(receipt.request_json,JSON.stringify(input))
 assert.ok(JSON.stringify(first.state).length>10000)
 const retry=await executePokeOperation(stores,'player','测试玩家',operation(950),input,1100,()=>{throw new Error('Battle must not be regenerated')})
 assert.deepEqual(retry.state,first.state);assert.equal(retry.balance,970)
 assert.equal(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
})

test('transaction rollback retains pending snapshots until a paid operation safely recovers',async()=>{
 const {stores,game,wallet}=await setup(),input={action:'buy' as const,ball:'poke-ball',quantity:5}
 let fail=true
 const wrapped:DatabaseLike={...stores.game,batch:async statements=>{
  if(fail&&statements.some(s=>(s as Statement).source.includes('UPDATE poke_arena_profiles SET state_json'))){
   fail=false
   return stores.game.batch([...statements,stores.game.prepare('INSERT INTO deliberately_missing_table VALUES(1)')])
  }
  return stores.game.batch(statements)
 }}
 await assert.rejects(executePokeOperation({...stores,game:wrapped},'player','测试玩家',operation(951),input))
 const pending=game.sqlite.prepare('SELECT status,next_state_json FROM poke_arena_operations WHERE operation_id=?').get(operation(951))!
 assert.equal(pending.status,'pending');assert.ok(String(pending.next_state_json).length>2)
 assert.equal(await compactPokeOperations(game.db),0)
 assert.equal((await pokeView(stores,'player','测试玩家')).balance,750)
 const recovered=await executePokeOperation(stores,'player','测试玩家',operation(951),input)
 assert.equal(recovered.state.balls['poke-ball'],5)
 assert.equal(game.sqlite.prepare('SELECT next_state_json FROM poke_arena_operations WHERE operation_id=?').get(operation(951))!.next_state_json,'{}')
 assert.equal(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
})

test('historical compaction is bounded, idempotent and leaves pending or busy operations and receipts untouched',async()=>{
 const {stores,game,wallet}=await setup()
 const snapshot=JSON.stringify({...newPokeState(),message:'x'.repeat(20000)})
 const insert=game.sqlite.prepare('INSERT INTO poke_arena_operations(member_id,operation_id,request_json,next_state_json,delta,base_version,status,error) VALUES(?,?,?,?,?,?,?,?)')
 for(const [id,status] of [[952,'done'],[953,'failed'],[954,'pending'],[955,'done']] as const)insert.run('player',operation(id),'{}',snapshot,-50,1,status,status==='failed'?'会员游戏币不足':null)
 game.sqlite.prepare('UPDATE poke_arena_profiles SET busy_operation_id=? WHERE member_id=?').run(operation(955),'player')
 const profile=game.sqlite.prepare('SELECT * FROM poke_arena_profiles').get(),walletBefore=wallet.sqlite.prepare('SELECT * FROM members').get()
 assert.equal(await compactPokeOperations(game.db,1),1)
 assert.equal(await compactPokeOperations(game.db,50),1)
 assert.equal(await compactPokeOperations(game.db),0)
 for(const id of [952,953])assert.equal(game.sqlite.prepare('SELECT next_state_json FROM poke_arena_operations WHERE operation_id=?').get(operation(id))!.next_state_json,'{}')
 for(const id of [954,955])assert.equal(game.sqlite.prepare('SELECT next_state_json FROM poke_arena_operations WHERE operation_id=?').get(operation(id))!.next_state_json,snapshot)
 assert.deepEqual(game.sqlite.prepare('SELECT * FROM poke_arena_profiles').get(),profile)
 assert.deepEqual(wallet.sqlite.prepare('SELECT * FROM members').get(),walletBefore)
 assert.equal(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_arena_operations').get()!.n,5)
 game.sqlite.prepare('UPDATE poke_arena_operations SET next_state_json=? WHERE operation_id=?').run(snapshot,operation(952))
 game.sqlite.exec(readFileSync(new URL('../../scripts/sql/compact-poke-snapshots.sql',import.meta.url),'utf8'))
 assert.equal(game.sqlite.prepare('SELECT changes() AS n').get()!.n,1)
 for(const id of [954,955])assert.equal(game.sqlite.prepare('SELECT next_state_json FROM poke_arena_operations WHERE operation_id=?').get(operation(id))!.next_state_json,snapshot)
 assert.deepEqual(game.sqlite.prepare('SELECT * FROM poke_arena_profiles').get(),profile)
 await assert.rejects(compactPokeOperations(game.db,51),/批次/)
})

test('reading existing profiles performs no D1 writes and unchanged rankings keep their timestamp',async()=>{
 const {stores,game}=await setup()
 const before=game.sqlite.prepare('SELECT total_changes() AS n').get()!.n
 await pokeView(stores,'player','测试玩家');await pokeView(stores,'player','测试玩家')
 assert.equal(game.sqlite.prepare('SELECT total_changes() AS n').get()!.n,before)
 game.sqlite.exec("UPDATE poke_arena_rankings SET updated_at='2000-01-01'")
 await executePokeOperation(stores,'player','测试玩家',operation(956),{action:'team',indices:[2,1,0]})
 assert.equal(game.sqlite.prepare('SELECT updated_at FROM poke_arena_rankings').get()!.updated_at,'2000-01-01')
 await executePokeOperation(stores,'player','新昵称',operation(957),{action:'team',indices:[0,1,2]})
 assert.equal(game.sqlite.prepare('SELECT nickname FROM poke_arena_rankings').get()!.nickname,'新昵称')
})
import { pokeHealth } from './poke-arena.ts'

test('three squad presets persist independently and validate owned pets',()=>{
 let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 for(let slot=0;slot<3;slot++)state=applyPokeInput(state,{action:'save-team',slot,indices:slot===1?[2,1,0]:[0,1,2]},0).state
 assert.deepEqual(state.squads,[[0,1,2],[2,1,0],[0,1,2]])
 state=applyPokeInput(state,{action:'team',indices:state.squads![1]},0).state
 assert.deepEqual(state.team,[2,1,0])
 assert.throws(()=>applyPokeInput(state,{action:'save-team',slot:3},0),/位置无效/)
 assert.throws(()=>applyPokeInput(state,{action:'save-team',slot:0,indices:[0,0,1]},0),/三只/)
 assert.deepEqual(upgradePokeState(JSON.parse(JSON.stringify(state))).squads,state.squads)
})

test('capture fights preserve wild HP, track used partners and do not pay league rewards',()=>{
 const results=new Set<boolean>()
 for(let seed=0;seed<30;seed++){
  let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
  state.wild=BASES[seed%BASES.length]
  state=applyPokeInput(state,{action:'capture-fight',indices:[0]},1000,seededRandom(seed),'capture').state
  const round=state.round!
  assert.equal(round.capture,true)
  assert.equal(round.events[0].units[0].length,1)
  assert.equal(round.events[0].units[1].length,1)
  const result=applyPokeInput(state,{action:'finish',roundId:round.id},1000+round.duration+1)
  state=result.state;results.add(round.won)
  assert.equal(result.delta,0);assert.equal(state.wins,0)
  if(round.won)assert.equal(state.wild,null)
  else{assert.ok(state.wild!==null);assert.ok(state.wildEncounter!.hp>0);assert.equal(captureBattleCount(state),1);assert.throws(()=>applyPokeInput(state,{action:'capture-fight',indices:[0]},999999),/已经出战/)}
 }
 assert.equal(results.size,2)
 assert.ok(captureChance(0,'poke-ball',.1)>captureChance(0,'poke-ball',1))
 assert.ok(captureChance(LEGENDS[0],'master-ball',.1)>captureChance(LEGENDS[0],'master-ball',1))
 assert.equal(captureChance(LEGENDS[0],'poke-ball',.1),0)
})

test('six owned pets activate automatic injury recovery and block the next match until full health',()=>{
 let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 state.owned=[...new Set([...state.owned,...BASES])].slice(0,6)
 const round=planBattle(state.team,[0,0,0],0,'injury',seededRandom(1))
 const victim=round.events.at(-1)!.units[0][0];victim.hp=0
 state.round=round
 const now=round.duration+1
 state=applyPokeInput(state,{action:'finish',roundId:round.id},now).state
 assert.equal(pokeHealth(state,victim.base,now),0)
 assert.equal(pokeHealth(state,victim.base,now+5000),Math.min(5,POKEMON[victim.base].hp))
 state.wild=null;assert.ok(!state.team.includes(victim.base));state.team=[0,1,2]
 assert.throws(()=>applyPokeInput(state,{action:'start',bets:[0,0,0]},now),/受伤宠物/)
 assert.equal(pokeHealth(state,victim.base,now+POKEMON[victim.base].hp*1000),POKEMON[victim.base].hp)
 assert.doesNotThrow(()=>applyPokeInput(state,{action:'start',bets:[0,0,0]},now+1000000))
})

type Statement=DatabaseStatement&{execute:()=>DatabaseResult;source:string}
function database(){
  const sqlite=new DatabaseSync(':memory:')
  const statement=(source:string,values:SQLInputValue[]=[]):Statement=>({source,bind:(...args)=>statement(source,args as SQLInputValue[]),first:async<T>()=>(sqlite.prepare(source).get(...values) as T)??null,all:async<T>()=>({results:sqlite.prepare(source).all(...values) as T[]}),execute:()=>({success:true,meta:{changes:Number(sqlite.prepare(source).run(...values).changes)}}),run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(source).run(...values).changes)}})})
  const db:DatabaseLike={prepare:statement,batch:async statements=>{sqlite.exec('BEGIN');try{const results=statements.map(s=>(s as Statement).execute());sqlite.exec('COMMIT');return results}catch(error){sqlite.exec('ROLLBACK');throw error}}}
  return{db,sqlite}
}
const operation=(i:number)=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`
test('mixed stakes debit browser contribution plus member remainder and retries debit once',async()=>{
 const {stores}=await setup()
 const input={action:'start' as const,bets:[50,50,50],browserCoins:100}
 const first=await executePokeOperation(stores,'player','测试玩家',operation(901),input,1000,seededRandom(1))
 assert.equal(first.balance,950)
 const retry=await executePokeOperation(stores,'player','测试玩家',operation(901),input,1000,seededRandom(1))
 assert.equal(retry.balance,950)
 const other=await setup()
 for(const [slot,browserCoins] of [151,-1,.5,NaN].entries())await assert.rejects(executePokeOperation(other.stores,'player','测试玩家',operation(902+slot),{action:'start',bets:[50,50,50],browserCoins}),/浏览器游戏币数量无效/)
 assert.equal((await pokeView(other.stores,'player','测试玩家')).balance,1000)
 const purchase=await executePokeOperation(other.stores,'player','测试玩家',operation(910),{action:'buy',ball:'poke-ball',quantity:5,browserCoins:100})
 assert.equal(purchase.balance,850);assert.equal(purchase.state.balls['poke-ball'],5)
})
async function setup(){const game=database(),wallet=database();await ensurePokeSchema(game.db);wallet.sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER NOT NULL,updated_at TEXT,is_vip INTEGER DEFAULT 0);CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));INSERT INTO members(id,coin_balance,updated_at) VALUES('player',1000,NULL);`);const stores={game:game.db,wallet:wallet.db};await executePokeOperation(stores,'player','测试玩家',operation(1),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},1000,seededRandom(1));return{stores,game,wallet}}

test('all species and capture rules retain the requested roster',()=>{assert.equal(POKEMON.length,313);assert.equal(POKEMON.filter(p=>p.dex<=151).length,151);for(const index of BASES){if(isDigimon(index)||isTailedBeast(index)){assert.equal(captureChance(index,'master-ball'),0)}else if(LEGENDS.includes(index)){assert.equal(captureChance(index,'ultra-ball'),0);assert.equal(captureChance(index,'master-ball'),.01)}else{assert.equal(captureChance(index,'master-ball'),0);assert.ok(captureChance(index,'great-ball')>captureChance(index,'poke-ball'))}}})
test('starter ownership is permanent; seen forms cannot be equipped',()=>{const initial=applyPokeInput(newPokeState(),{action:'claim',indices:[59,42,110,0,1,2,30,33,36]},0).state;assert.throws(()=>applyPokeInput(initial,{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0));initial.seen.push(48);assert.throws(()=>applyPokeInput(initial,{action:'team',indices:[59,42,48]},0));assert.throws(()=>applyPokeInput(initial,{action:'slots',indices:[48,...Array(8).fill(-1)]},0));assert.equal(initial.owned.length,9)})
test('purchase receipts are idempotent and use the member wallet',async()=>{const{stores,wallet}=await setup();const input={action:'buy' as const,ball:'poke-ball',quantity:5};let view=await executePokeOperation(stores,'player','测试玩家',operation(2),input);assert.equal(view.balance,750);assert.equal(view.state.balls['poke-ball'],5);view=await executePokeOperation(stores,'player','测试玩家',operation(2),input);assert.equal(view.balance,750);assert.equal(view.state.balls['poke-ball'],5);assert.equal(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1);await assert.rejects(executePokeOperation(stores,'player','测试玩家',operation(2),{...input,quantity:10}),/另一项/);await assert.rejects(executePokeOperation(stores,'player','测试玩家',operation(3),{action:'buy',ball:'master-ball',quantity:5}),/游戏币不足/);await assert.rejects(executePokeOperation(stores,'player','测试玩家',operation(4),{action:'buy',ball:'ultra-ball',quantity:10}),/游戏币不足/);assert.equal((await pokeView(stores,'player','测试玩家')).balance,750)})
test('wallet success followed by D1 failure recovers without double spending',async()=>{const{stores,game,wallet}=await setup();let fail=true;const wrapped:DatabaseLike={...stores.game,batch:async statements=>{if(fail&&statements.some(s=>(s as Statement).source.includes('SET state_json ='))){fail=false;throw new Error('simulated D1 outage')}return game.db.batch(statements)}};const broken={...stores,game:wrapped};await assert.rejects(executePokeOperation(broken,'player','测试玩家',operation(5),{action:'buy',ball:'great-ball',quantity:1}),/outage/);assert.equal(wallet.sqlite.prepare('SELECT coin_balance FROM members').get()!.coin_balance,900);const recovered=await executePokeOperation(broken,'player','测试玩家',operation(5),{action:'buy',ball:'great-ball',quantity:1});assert.equal(recovered.balance,900);assert.equal(recovered.state.balls['great-ball'],1);assert.equal(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)})
test('uncertain wallet acknowledgement can be retried safely',async()=>{const{stores,wallet}=await setup();let fail=true;const broken={...stores,wallet:{...stores.wallet,batch:async (statements:DatabaseStatement[])=>{const result=await wallet.db.batch(statements);if(fail){fail=false;throw new Error('network reply lost')}return result}}};await assert.rejects(executePokeOperation(broken,'player','测试玩家',operation(6),{action:'buy',ball:'poke-ball',quantity:1}),/reply lost/);const recovered=await pokeView(broken,'player','测试玩家');assert.equal(recovered.balance,950);assert.equal(recovered.state.balls['poke-ball'],1)})
test('only server battle plans determine results; each first bout settles at most once',async()=>{const{stores}=await setup();await assert.rejects(executePokeOperation(stores,'player','测试玩家',operation(7),{action:'start',bets:[101,0,0]},1000),/0—100/);const start=await executePokeOperation(stores,'player','测试玩家',operation(8),{action:'start',bets:[100,50,0]},1000,seededRandom(18));assert.equal(start.balance,850);const round=start.state.round!;await assert.rejects(executePokeOperation(stores,'player','测试玩家',operation(9),{action:'finish',roundId:round.id},1001),/尚未结束/);let expected=850;const visited=new Set<number>();let op=10;for(const event of round.events.filter(e=>e.kind==='bout')){if(visited.has(event.ally))continue;visited.add(event.ally);const input={action:'settle' as const,roundId:round.id,slot:event.ally},now=round.startedAt+Math.ceil(event.t*1000)+1;const payout=round.firstResults[event.ally]?round.stakes[event.ally]*2:0;expected+=payout;let view=await executePokeOperation(stores,'player','测试玩家',operation(op++),input,now);assert.equal(view.balance,expected);view=await executePokeOperation(stores,'player','测试玩家',operation(op++),input,now);assert.equal(view.balance,expected)}const finished=await executePokeOperation(stores,'player','测试玩家',operation(op++),{action:'finish',roundId:round.id},round.startedAt+round.duration+1,seededRandom(2));assert.equal(finished.balance,850+round.payout);assert.equal(finished.state.wins,round.won?1:0);assert.equal(finished.state.round,null);assert.deepEqual(Object.keys(rankingRecords(finished.state)),['pokemon_count','wins','best_streak'])})
test('three complete wins create a base-form encounter and never award Master Balls',()=>{let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state;for(let n=0;n<3;n++){state=applyPokeInput(state,{action:'team',indices:state.initial.slice(0,3)},n*1000000).state;let round;for(let seed=0;seed<100;seed++){const plan=planBattle(state.team,[0,0,0],n*1000000,'round-'+n,seededRandom(seed));if(plan.won){round=plan;break}}assert.ok(round);state.round=round;state=applyPokeInput(state,{action:'finish',roundId:round.id},round.startedAt+round.duration+1,seededRandom(5)).state}assert.ok(state.wild!==null&&captureLineage(state.wild)!.stage<=1);assert.equal(state.streak,3);assert.equal(state.balls['master-ball']??0,0);const before=structuredClone(state);state.balls['master-ball']=1;state.wild=8;assert.throws(()=>applyPokeInput(state,{action:'throw',ball:'master-ball'},0,()=>0),/只能捕捉/);assert.equal(state.balls['master-ball'],1);assert.equal(state.wild,8);assert.equal(before.owned.length,9)})
test('rankings include the existing metrics and individual pet levels from D1',async()=>{const{stores,game}=await setup();game.sqlite.exec(`INSERT INTO poke_arena_rankings VALUES('second','第二位',10,15,4,CURRENT_TIMESTAMP);`);const ranks=await readPokeRankings(stores.game);assert.deepEqual(Object.keys(ranks),['pokemon','wins','streak','level']);assert.equal(ranks.pokemon[0].nickname,'第二位');assert.equal(ranks.wins[0].value,15);assert.equal(ranks.streak[0].value,4)})
test('wallet credits respect the account cap without blocking progress',async()=>{const{stores,game,wallet}=await setup();const state=(await pokeView(stores,'player','测试玩家')).state as PokeState;let round;for(let seed=0;seed<100;seed++){const plan=planBattle(state.team,[100,100,100],0,'cap-round',seededRandom(seed));if(plan.payout>0){round=plan;break}}assert.ok(round);state.round=round;game.sqlite.prepare('UPDATE poke_arena_profiles SET state_json=? WHERE member_id=?').run(JSON.stringify(state),'player');wallet.sqlite.exec('UPDATE members SET coin_balance=999990');const result=await executePokeOperation(stores,'player','测试玩家',operation(70),{action:'finish',roundId:round.id},round.duration+1);assert.equal(result.balance,999999);assert.equal(result.state.round,null);assert.equal(wallet.sqlite.prepare('SELECT amount FROM member_coin_transactions').get()!.amount,9)})

test('team hints track evolution thresholds, Ditto and existing matchups',()=>{
  const base={level:36,index:57,base:57,hp:100,hits:1,offset:0,attacks:0,energy:0}
  assert.equal(evolutionHint(57,base),'1/2 命中进化')
  const pikachu={...base,index:3,hits:5,offset:2}
  assert.equal(evolutionHint(3,pikachu),'3/3 命中进化')
  assert.equal(evolutionHint(58),'接触变身')
  assert.equal(evolutionHint(1,{...base,base:58,index:1,attacks:2}),'2/3 攻击后还原')
  assert.equal(matchupHint(0,2).kind,'strong')
  assert.equal(matchupHint(0,1).kind,'weak')
})
test('battle timing governs settlement and legacy Eevee choices stay random',()=>{
  assert.equal(BATTLE_TIME_SCALE,1.2)
  const round=planBattle([0,1,2],[0,0,0],0,'slow',seededRandom(1))
  const first=round.events.find(e=>e.kind==='hit'||e.kind==='miss')!
  const firstCast=round.events.find(e=>e.kind==='cast')!
  assert.ok(first.t>=firstCast.t+.28*BATTLE_TIME_SCALE-.02)
  assert.ok(round.duration>=round.events.at(-1)!.t*1000)
  const state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
  state.team=[6,1,2];state.owned.push(6);state.eevee=20
  const a=applyPokeInput(state,{action:'start',bets:[0,0,0]},0,seededRandom(77),'same').state.round
  state.eevee=27
  const b=applyPokeInput(state,{action:'start',bets:[0,0,0]},0,seededRandom(77),'same').state.round
  assert.deepEqual(a,b)
})

test('guest battles always use zero coins and never write member profiles or rankings',async()=>{
  const {stores,game,wallet}=await setup()
  const before=Number(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_arena_rankings').get()!.n)
  let state=applyGuestPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
  assert.throws(()=>applyGuestPokeInput(state,{action:'buy',ball:'poke-ball',quantity:1},0),/游客/)
  assert.throws(()=>applyGuestPokeInput(state,{action:'start',bets:[1,0,0]},0),/零押币/)
  const started=applyGuestPokeInput(state,{action:'start',bets:[0,0,0]},1000,seededRandom(12),'guest')
  state=restoreGuestPokeState(JSON.stringify(started.state))
  assert.equal(started.balance,0)
  const round=state.round!
  const finished=applyGuestPokeInput(state,{action:'finish',roundId:round.id},1000+round.duration+1)
  assert.equal(finished.balance,0)
  assert.equal(Number(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_arena_rankings').get()!.n),before)
  assert.equal(Number(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n),0)
  assert.equal((await pokeView(stores,'player','测试玩家')).balance,1000)
})
test('every leaderboard is limited to its ten highest member records',async()=>{
  const {stores,game}=await setup()
  const insert=game.sqlite.prepare('INSERT INTO poke_arena_rankings VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)')
  for(let i=1;i<=15;i++)insert.run('rank-'+i,'玩家'+i,i,i*2,i*3)
  const ranks=await readPokeRankings(stores.game)
  for(const key of ['pokemon','wins','streak'] as const){assert.equal(ranks[key].length,10);assert.equal(ranks[key][0].member_id,'rank-15')}
})

test('new evolution chains and old Snorlax saves retain progress without granting extra catches',()=>{
 const index=(dex:number)=>POKEMON.find(p=>p.dex===dex)!.index
 for(const [base,evolved] of [[83,865],[95,208],[446,143]]){
  assert.ok(BASES.includes(index(base)));assert.ok(!BASES.includes(index(evolved)))
  assert.deepEqual(EVOLUTIONS[index(base)],[index(evolved),3])
 }
 const state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 state.owned.push(index(143));state.seen.push(index(143));state.team=[index(143),0,1];state.slots[0]=index(143);state.wins=8;state.best=5;state.balls['ultra-ball']=4
 const upgraded=upgradePokeState(state)
 assert.equal(upgraded.owned.length,state.owned.length);assert.ok(upgraded.owned.includes(index(446)))
 assert.ok(upgraded.seen.includes(index(143)));assert.deepEqual(upgraded.team,[index(446),0,1])
 assert.equal(upgraded.wins,8);assert.equal(upgraded.best,5);assert.equal(upgraded.balls['ultra-ball'],4)
 const round=planBattle([index(143),0,1],[50,0,0],0,'legacy',seededRandom(1));state.round=round
 const running=upgradePokeState(state);assert.equal(running.team[0],index(143));assert.deepEqual(running.round,round)
 const finished=applyPokeInput(running,{action:'finish',roundId:'legacy'},round.duration+1).state
 assert.ok(!finished.team.includes(index(143)))
 assert.ok(finished.levels[index(446)]>=(finished.levels[index(143)]??1))
 if(round.events.at(-1)!.units[0][0].hp>0)assert.ok(finished.team.includes(index(446)))
 else assert.equal(finished.injuries![index(446)].hp,0)
})

test('levels gate two-stage and three-stage evolutions without changing base combat stats',()=>{
 for(const base of [0,1,2,57,59])assert.equal(evolutionLevel(base),16)
 for(const stage of [11,9,13,3,60])assert.equal(evolutionLevel(stage),36)
 for(const base of [6,174,186,234])assert.equal(evolutionLevel(base),20)
 assert.equal(evolutionHint(0,undefined,15),'Lv.16 解锁进化')
 assert.equal(evolutionHint(0,undefined,16),'0/3 命中进化')
 const strip=(plan:ReturnType<typeof planBattle>)=>JSON.parse(JSON.stringify(plan,(key,value)=>key==='level'?undefined:value))
 const low=planBattle([0,1,2],[0,0,0],0,'fair',seededRandom(23),-1,{0:1,1:1,2:1})
 const higher=planBattle([0,1,2],[0,0,0],0,'fair',seededRandom(23),-1,{0:5,1:5,2:5})
 assert.deepEqual(strip(low),strip(higher))
 assert.ok(!low.events.some(e=>e.kind==='evolve'&&e.side===0))
 for(let seed=0;seed<10;seed++){
  const unlocked=planBattle([0,1,2],[0,0,0],0,'gates',seededRandom(seed),-1,{0:16,1:16,2:16})
  assert.ok(!unlocked.events.some(e=>e.units[0].some(mon=>[12,10,14].includes(mon.index))))
 }
 const snapshots=planBattle([0,1,2],[0,0,0],0,'mirror',seededRandom(4),-1,{0:16,1:36,2:20}).events[0].units
 assert.deepEqual(snapshots[0].map(m=>m.level),snapshots[1].map(m=>m.level))
 assert.deepEqual(snapshots[0].map(m=>m.hp),[POKEMON[0].hp,POKEMON[1].hp,POKEMON[2].hp])
})
test('each won bout grants one saved level even on repeated appearances; retries and finish do not double grant',async()=>{
 const {stores}=await setup()
 const start=await executePokeOperation(stores,'player','测试玩家',operation(80),{action:'start',bets:[0,0,0]},1000,seededRandom(18))
 const round=start.state.round!,bouts=round.events.filter(e=>e.kind==='bout')
 const last=bouts.at(-1)!,now=1000+Math.ceil(last.t*1000)+1
 const input={action:'settle' as const,roundId:round.id,slot:last.ally}
 let view=await executePokeOperation(stores,'player','测试玩家',operation(81),input,now)
 const expected=[0,1,2].map(slot=>1+bouts.filter(e=>e.won&&e.ally===slot).length)
 assert.deepEqual([0,1,2].map(base=>view.state.levels[base]),expected)
 view=await executePokeOperation(stores,'player','测试玩家',operation(82),input,now)
 assert.deepEqual([0,1,2].map(base=>view.state.levels[base]),expected)
 view=await executePokeOperation(stores,'player','测试玩家',operation(83),{action:'finish',roundId:round.id},1000+round.duration+1)
 assert.deepEqual([0,1,2].map(base=>view.state.levels[base]),expected)
 const reloaded=await pokeView(stores,'player','测试玩家')
 assert.deepEqual(reloaded.state.levels,view.state.levels)
 assert.equal(reloaded.balance,1000)
 const legacy=structuredClone(reloaded.state);delete (legacy as Partial<PokeState>).levels
 const upgraded=upgradePokeState(legacy)
 assert.deepEqual(upgraded.owned.map(index=>upgraded.levels[index]),Array(9).fill(1))
})

test('pet level ranking lists ten owned pets and displays unlocked evolution forms',async()=>{
 const {stores,game}=await setup()
 const insert=game.sqlite.prepare('INSERT INTO poke_arena_profiles(member_id,nickname,state_json) VALUES(?,?,?)')
 for(let i=1;i<=15;i++){
  const state=newPokeState();state.owned=[0];state.levels={0:i*3,1:999};state.seen=[0]
  insert.run('level-'+i,'等级玩家'+i,JSON.stringify(state))
 }
 const top=newPokeState()
 top.owned=[0,1,2];top.levels={0:90,1:88,2:87};top.seen=[0,1,2]
 insert.run('top','领跑玩家',JSON.stringify(top))
 const ranks=await readPokeRankings(stores.game)
 assert.equal(ranks.level.length,10)
 assert.deepEqual(ranks.level.filter(row=>row.member_id==='top').map(row=>row.value),[90,88])
 assert.equal(ranks.level[2].member_id,'level-15');assert.equal(ranks.level[2].value,45)
 assert.equal(POKEMON[ranks.level[0].pokemon_index].dex,3)
 assert.ok(ranks.level.every(row=>row.value<999))
 assert.equal(levelRankingForm(0,15),0);assert.equal(POKEMON[levelRankingForm(0,16)].dex,2)
 assert.equal(POKEMON[levelRankingForm(0,36)].dex,3)
 assert.equal(levelRankingForm(6,19),6);assert.equal(levelRankingForm(6,20,[6,22]),22)
 assert.equal(levelRankingForm(58,99),58)
})

test('all later Kanto evolutions are reachable and have synchronized offline rendering assets',()=>{
 const links=[[42,169],[44,182],[61,186],[79,199],[123,212],[117,230],[137,233],[113,242],[82,462],[108,463],[112,464],[114,465],[125,466],[126,467],[233,474],[52,863],[122,866],[123,900],[57,979]]
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex)
 const lite=JSON.parse(readFileSync(new URL('../../public/poke-arena/lite/data.json',import.meta.url),'utf8'))
 for(const [parent,dex] of links){
  const child=index(dex)
  assert.ok(child>=235);assert.ok(!BASES.includes(child));assert.equal(captureChance(child,'master-ball'),0)
  assert.ok(evolutionForms(index(parent)).includes(child),`${parent} must evolve into ${dex}`)
  assert.deepEqual(lite.roster[child],[dex,POKEMON[child].name,POKEMON[child].type,POKEMON[child].hp,POKEMON[child].attack,POKEMON[child].interval,POKEMON[child].skill])
  assert.ok(lite.bounds[dex][2]>0&&lite.heights[dex]>0)
  assert.equal(readFileSync(new URL(`../../public/poke-arena/sprites/${dex}.png`,import.meta.url)).subarray(1,4).toString(),'PNG')
 }
 for(const dex of [41,116,137,56])assert.equal(evolutionLevel(index(dex)),16)
 for(const dex of [42,117,233,57])assert.equal(evolutionLevel(index(dex)),36)
 for(const dex of [108,114,123,52])assert.equal(evolutionLevel(index(dex)),20)
})

for(const [babyDex,formDex,types] of [[674,675,['格斗','恶']],[447,448,['格斗','钢']]] as const)test(`${babyDex} starts as a catchable base and evolves into ${formDex} only after unlocked combat hits`,()=>{
 const base=POKEMON.findIndex(p=>p.dex===babyDex),evolved=POKEMON.findIndex(p=>p.dex===formDex),target=POKEMON.findIndex(p=>p.dex===242)
 assert.ok(BASES.includes(base));assert.ok(!BASES.includes(evolved));assert.ok(!LEGENDS.includes(base))
 assert.equal(captureChance(base,'master-ball'),0);assert.equal(captureChance(evolved,'master-ball'),0)
 assert.deepEqual(EVOLUTIONS[base],[evolved,3]);assert.equal(evolutionLevel(base),20)
 for(const level of [19,20]){
  const battle=planBattle([base],[0],0,'pancham',seededRandom(4),-1,{[base]:level},undefined,{team:[target],levels:{[target]:level}})
  assert.equal(battle.events[0].units[0][0].index,base)
  const changes=battle.events.filter(e=>e.kind==='evolve'&&e.side===0)
  assert.equal(changes.length,level<20?0:1)
  if(level===20){assert.equal(changes[0].units[0][0].index,evolved);assert.equal(changes[0].units[0][0].hits,3)}
 }
 const lite=JSON.parse(readFileSync(new URL('../../public/poke-arena/lite/data.json',import.meta.url),'utf8'))
 assert.deepEqual(lite.types[formDex],types)
 for(const dex of [babyDex,formDex]){
  assert.ok(lite.bounds[dex][2]>0&&lite.heights[dex]>0)
  assert.equal(readFileSync(new URL(`../../public/poke-arena/sprites/${dex}.png`,import.meta.url)).subarray(1,4).toString(),'PNG')
 }
})

test('Pichu has a viable level-one start without bypassing evolution unlocks or overpowering the sampled field',()=>{
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex),base=index(172)
 const opponents=[1,4,7,16,174,52,129,133,674,447,173,74,27,54,100,56].map(index)
 let wins=0,total=0
 for(const enemy of opponents)for(let seed=0;seed<40;seed++){
  const battle=planBattle([base],[0],0,'pichu-balance',seededRandom(seed),-1,{[base]:1},undefined,{team:[enemy],levels:{[enemy]:1}})
  total++;if(battle.won)wins++
  assert.ok(!battle.events.some(e=>e.kind==='evolve'&&e.side===0))
 }
 assert.ok(wins/total>.35&&wins/total<.65,`sampled level-one win rate ${wins}/${total}`)
 assert.deepEqual(EVOLUTIONS[base],[index(25),2]);assert.deepEqual(EVOLUTIONS[index(25)],[index(26),3])
 assert.ok(POKEMON[base].hp<POKEMON[index(25)].hp&&POKEMON[index(25)].hp<POKEMON[index(26)].hp)
 const lite=JSON.parse(readFileSync(new URL('../../public/poke-arena/lite/data.json',import.meta.url),'utf8'))
 for(const dex of [172,25,26]){assert.equal(lite.roster[index(dex)][3],POKEMON[index(dex)].hp);assert.equal(lite.roster[index(dex)][4],POKEMON[index(dex)].attack)}
})

test('wild capture combat synchronizes levels and locks the encountered second form with its capture penalty',()=>{
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex),fighter=index(10),wild=index(7),evolved=index(8)
 let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 state.owned.push(fighter);state.levels[fighter]=36;state.wild=evolved;state.wildEncounter={hp:POKEMON[evolved].hp,fought:false,failedThrows:2,base:wild,level:1}
 state=applyPokeInput(state,{action:'capture-fight',indices:[fighter]},1000,seededRandom(1),'wild-evolve').state
 const battle=state.round!
 assert.equal(battle.events[0].units[0][0].level,36);assert.equal(battle.events[0].units[1][0].level,36)
 assert.ok(!battle.events.some(e=>e.kind==='evolve'&&e.side===1))
 assert.ok(battle.events.every(e=>e.units[1][0].index===evolved))
 assert.ok(battle.events.some(e=>e.kind==='evolve'&&e.side===0))
 state=applyPokeInput(state,{action:'finish',roundId:battle.id},1000+battle.duration).state
 assert.equal(state.wild,evolved);assert.equal(state.wildEncounter?.level,36);assert.equal(state.wildEncounter?.base,wild)
 assert.equal(state.wildEncounter?.failedThrows,2);assert.ok(state.wildEncounter!.hp<=POKEMON[evolved].hp)
 assert.ok(state.seen.includes(evolved));assert.equal(state.wins,0)
 assert.ok(captureChance(evolved,'ultra-ball')<captureChance(wild,'ultra-ball'))
 assert.equal(captureLineage(evolved)?.stage,1)
 state=upgradePokeState(JSON.parse(JSON.stringify(state)));assert.equal(state.wild,evolved)
 let escaping=structuredClone(state);escaping.balls['poke-ball']=3
 {let rolls=0;escaping=applyPokeInput(escaping,{action:'throw',ball:'poke-ball'},999999,()=>rolls++===0?.999:0).state}
 assert.equal(escaping.wild,null);assert.match(escaping.message,/逃走/)
 state.balls['poke-ball']=1
 const higher=structuredClone(state);higher.levels[wild]=50
 assert.equal(applyPokeInput(higher,{action:'throw',ball:'poke-ball'},999999,()=>0).state.levels[wild],50)
 state=applyPokeInput(state,{action:'throw',ball:'poke-ball'},999999,()=>0).state
 assert.equal(state.wild,null);assert.equal(state.levels[wild],36);assert.ok(state.owned.includes(wild));assert.ok(!state.owned.includes(evolved))
 assert.ok(state.message.includes(`${POKEMON[evolved].name} Lv.36`))
})

test('capture opponents set the allied evolution ceiling while levels and fresh hit triggers still apply',()=>{
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex),base=index(172)
 for(const [dex,limit] of [[1,0],[2,1],[144,2],[249,2]]){
  const wild=index(dex)
  assert.equal(captureEvolutionStageLimit(wild),limit)
  let maximumStage=0
  for(let seed=0;seed<12;seed++){
   const battle=planBattle([base],[0],0,'capture-cap',seededRandom(seed),-1,{[base]:36},wild)
   assert.equal(battle.events[0].units[0][0].index,base)
   for(const event of battle.events){
    const stage=captureLineage(event.units[0][0].index)!.stage
    maximumStage=Math.max(maximumStage,stage);assert.ok(stage<=limit)
    assert.equal(event.units[1][0].index,wild)
    if(event.kind==='evolve'&&event.side===0){const mon=event.units[0][0];assert.equal(mon.hits,mon.index===index(25)?2:5)}
   }
  }
  assert.equal(maximumStage,limit)
 }
 for(const level of [1,16]){
  const battle=planBattle([base],[0],0,'capture-cap-level',seededRandom(0),-1,{[base]:level},index(249))
  assert.ok(battle.events.every(event=>captureLineage(event.units[0][0].index)!.stage<=(level===1?0:1)))
 }
 // Regular battles retain both sides' normal evolution rules.
 const reached=new Set<number>()
 for(let seed=0;seed<24;seed++){
  const regular=planBattle([base],[0],0,'regular',seededRandom(seed),-1,{[base]:36},undefined,{team:[base],levels:{[base]:36}})
  for(const event of regular.events)if(event.kind==='evolve'&&event.side!==undefined&&event.units[event.side][0].index===index(26))reached.add(event.side)
 }
 assert.ok(reached.has(0)&&reached.has(1))
})

test('divine beasts cap at 20% and legendary captures at 10%, both start at 1%',()=>{
 for(const index of LEGENDS.filter(index=>!isTailedBeast(index))){
  const maximum=captureRarity(index)==='传说'?.1:.2
  assert.equal(captureChance(index,'master-ball',1),.01)
  assert.equal(captureChance(index,'master-ball',.1),maximum)
  assert.equal(captureChance(index,'master-ball',1/POKEMON[index].hp),maximum)
  let before=0
  for(const ratio of [1,.9,.75,.5,.25,.1,0,-1]){
   const chance=captureChance(index,'master-ball',ratio)
   assert.ok(chance>=.01&&chance<=maximum);assert.ok(chance>=before);before=chance
   for(const ball of ['poke-ball','great-ball','ultra-ball'])assert.equal(captureChance(index,ball,ratio),0)
  }
  assert.equal(captureChance(index,'master-ball',2),.01)
 }
 assert.equal(captureChance(0,'master-ball',1),0)
})

test('wild encounter distribution favors first forms and common species and excludes every third form',()=>{
 const random=seededRandom(440),counts=new Map<string,number>(),eligible=new Map<string,number>(),samples=120000
 let first=0,second=0
 for(const mon of POKEMON)if(captureLineage(mon.index)?.stage===0&&wildEncounterWeight(mon.index)>0){const tier=captureRarity(mon.index);eligible.set(tier,(eligible.get(tier)??0)+1)}
 for(let n=0;n<samples;n++){
  const index=rollWildEncounter(random),stage=captureLineage(index)!.stage
  assert.ok(stage===0||stage===1)
  if(stage===0){first++;const tier=captureRarity(index);counts.set(tier,(counts.get(tier)??0)+1)}else second++
 }
 assert.ok(first/samples>.84&&first/samples<.86);assert.ok(second>0)
 const frequency=['普通','少见','稀有','神兽','传说'].map(tier=>(counts.get(tier)??0)/eligible.get(tier)!)
 for(let n=1;n<frequency.length;n++)assert.ok(frequency[n-1]>frequency[n],JSON.stringify(frequency))
 for(const mon of POKEMON)if((captureLineage(mon.index)?.stage??0)>=2)assert.equal(wildEncounterWeight(mon.index),0)
 const a=seededRandom(7),b=seededRandom(7)
 for(let n=0;n<100;n++)assert.equal(rollWildEncounter(a),rollWildEncounter(b))
})

test('an explicitly encountered second form survives save upgrades before fighting',()=>{
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex)
 const state=newPokeState();state.wild=index(35);state.wildEncounter={hp:POKEMON[state.wild].hp,fought:false,base:index(173),level:1}
 assert.equal(upgradePokeState(JSON.parse(JSON.stringify(state))).wild,index(35))
})

test('capture encounters permit three distinct partners and preserve accumulated damage and throws across reloads',()=>{
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex),fighters=[10,13,129].map(index),wild=index(146)
 let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 state.owned.push(...fighters);state.wild=wild;state.wildEncounter={hp:POKEMON[wild].hp,fought:false,failedThrows:2}
 let now=1000,hp=POKEMON[wild].hp
 for(const [slot,fighter] of fighters.entries()){
  state=applyPokeInput(state,{action:'capture-fight',indices:[fighter]},now,seededRandom(1),'capture-'+slot).state
  const battle=state.round!
  assert.equal(battle.events[0].units[1][0].hp,hp);assert.equal(captureBattleCount(state),slot+1)
  assert.equal(state.wildEncounter?.failedThrows,2)
  assert.throws(()=>applyPokeInput(state,{action:'capture-fight',indices:[0]},now),/对战正在进行/)
  now+=battle.duration
  state=applyPokeInput(state,{action:'finish',roundId:battle.id},now).state;now++
  assert.equal(state.wild,wild);assert.ok(state.wildEncounter!.hp<hp);hp=state.wildEncounter!.hp
  state=upgradePokeState(JSON.parse(JSON.stringify(state)))
  if(slot<2)assert.throws(()=>applyPokeInput(state,{action:'capture-fight',indices:[fighter]},now+1000000),/已经出战/)
 }
 assert.deepEqual(state.wildEncounter?.fighters,fighters)
 assert.throws(()=>applyPokeInput(state,{action:'capture-fight',indices:[0]},now),/最多派出三只/)
 assert.equal(state.wins,0);assert.equal(state.streak,0)
 state.balls['master-ball']=3
 {let rolls=0;state=applyPokeInput(state,{action:'throw',ball:'master-ball'},now,()=>rolls++===0?.999:0).state}
 assert.equal(state.wild,null);assert.match(state.message,/逃走/)
})

test('legacy capture battles already fought consume one of the three slots',()=>{
 const state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 state.wild=1;state.wildEncounter={hp:100,fought:true,failedThrows:1}
 const next=applyPokeInput(state,{action:'capture-fight',indices:[0]},1000,seededRandom(0),'legacy-second').state
 assert.equal(captureBattleCount(next),2);assert.equal(next.round!.events[0].units[1][0].hp,100)
})

test('capture ratings distinguish identity from evolution and preserve special Master Ball rules',()=>{
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex)
 assert.equal(captureRarity(index(129)),'普通');assert.equal(captureRarity(index(20)),'少见');assert.equal(captureRarity(index(133)),'稀有')
 assert.equal(captureRarity(index(132)),'稀有');assert.equal(captureRarity(index(144)),'神兽');assert.equal(captureRarity(index(249)),'传说')
 const rates=[1,2,3].map(dex=>captureChance(index(dex),'poke-ball'))
 assert.ok(rates[0]>rates[1]&&rates[1]>rates[2])
 assert.ok(Math.abs(rates[1]/rates[0]-.8)<1e-9)
 assert.ok(captureChance(index(133),'poke-ball')<captureChance(index(129),'poke-ball'))
 assert.equal(captureChance(index(3),'master-ball'),0);assert.equal(captureChance(index(249),'master-ball'),.01)
 assert.equal(captureChance(index(249),'ultra-ball',.01),0)
 assert.equal(captureChance(-1,'poke-ball'),0)
})

test('Pichu evolves after two hits and Pikachu needs three more, with Raichu still locked until level 36',()=>{
 const base=57,target=POKEMON.findIndex(p=>p.dex===242)
 for(const level of [16,35,36]){
  const battle=planBattle([base],[0],0,'pichu-five-hits',seededRandom(4),-1,{[base]:level},undefined,{team:[target],levels:{[target]:level}})
  const evolved=battle.events.filter(e=>e.kind==='evolve'&&e.side===0).map(e=>e.units[0][0])
  assert.equal(evolved[0].index,3);assert.equal(evolved[0].hits,2)
  if(level<36)assert.ok(!evolved.some(mon=>mon.index===15))
  else{assert.equal(evolved[1].index,15);assert.equal(evolved[1].hits,5)}
  assert.equal(battle.events[0].units[0][0].index,base)
 }
})

test('added legends are catchable with complete local sprites and one-per-team rules',()=>{
 const legends=[249,250,251,642,643].map(dex=>POKEMON.findIndex(p=>p.dex===dex))
 const lite=JSON.parse(readFileSync(new URL('../../public/poke-arena/lite/data.json',import.meta.url),'utf8'))
 for(const index of legends){
  assert.ok(index>=263);assert.ok(BASES.includes(index));assert.ok(LEGENDS.includes(index))
  assert.equal(captureChance(index,'master-ball'),.01);assert.equal(captureChance(index,'ultra-ball'),0)
  assert.equal(evolutionLevel(index),0);assert.ok(lite.legendaries.includes(index));assert.ok(lite.heights[POKEMON[index].dex]>0)
  assert.equal(readFileSync(new URL(`../../public/poke-arena/sprites/${POKEMON[index].dex}.png`,import.meta.url)).subarray(1,4).toString(),'PNG')
 }
 const state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 state.owned.push(...legends)
 assert.throws(()=>applyPokeInput(state,{action:'team',indices:legends.slice(0,3)},1),/最多选择一只神兽/)
 assert.throws(()=>applyPokeInput(state,{action:'team',indices:[legends[3],legends[4],0]},1),/最多选择一只神兽/)
 assert.deepEqual(applyPokeInput(state,{action:'team',indices:[legends[0],0,1]},1).state.team,[legends[0],0,1])
})

test('baby lineages migrate owned levels, health and squads without resetting saved battles',()=>{
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex)
 const pairs=[[35,173],[39,174],[106,236],[107,236],[124,238],[125,239],[126,240],[122,439],[113,440]]
 for(const [parent,baby] of pairs){
  const before=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
  before.owned.push(index(parent));before.team=[index(parent),0,1];before.slots[0]=index(parent);before.squads=[[index(parent),0,1],[],[]]
  before.levels[index(parent)]=36;before.injuries={[index(parent)]:{hp:0,healingAt:1000}}
  const after=upgradePokeState(before)
  assert.ok(BASES.includes(index(baby)));assert.ok(!BASES.includes(index(parent)))
  assert.equal(after.owned.length,before.owned.length);assert.ok(after.owned.includes(index(baby)))
  assert.equal(after.levels[index(baby)],36);assert.ok(after.seen.includes(index(parent)))
  assert.equal(after.team[0],index(baby));assert.equal(after.squads![0][0],index(baby));assert.equal(after.slots[0],index(baby))
  assert.equal(after.injuries![index(baby)].hp,0);assert.equal(after.injuries![index(baby)].healingAt,1000)
  const round=planBattle([index(parent)],[0],0,'old-baby',seededRandom(4));before.round=round
  const running=upgradePokeState(before);assert.deepEqual(running.round,round);assert.equal(running.team[0],index(parent))
 }
 assert.equal(evolutionForms(index(236)).length,3)
 for(const dex of [106,107,237])assert.ok(evolutionForms(index(236)).includes(index(dex)))
 for(const dex of [173,174,239,240,439,440])assert.equal(evolutionLevel(index(dex)),16)
 for(const dex of [35,39,125,126,122,113])assert.equal(evolutionLevel(index(dex)),36)
 for(const dex of [236,238])assert.equal(evolutionLevel(index(dex)),20)
})

test('new random branches occur in combat and the three-stage Porygon line obeys level unlocks',()=>{
 const index=(dex:number)=>POKEMON.findIndex(p=>p.dex===dex)
 for(const dex of [44,61,79,123,52]){
  const base=index(dex),seen=new Set<number>()
  for(let seed=0;seed<30;seed++){
   const round=planBattle([base],[0],0,'branches',seededRandom(seed),-1,{[base]:36},undefined,{team:[index(242)],levels:{[index(242)]:36}})
   for(const event of round.events)if(event.kind==='evolve'&&event.side===0)seen.add(event.units[0][0].index)
  }
  for(const form of evolutionForms(base))assert.ok(seen.has(form),`missing branch ${dex} -> ${POKEMON[form].dex}`)
 }
 const base=index(137)
 for(const level of [1,16,36]){
  const round=planBattle([base],[0],0,'porygon',seededRandom(4),-1,{[base]:level},undefined,{team:[index(242)],levels:{[index(242)]:level}})
  const forms=round.events.filter(e=>e.kind==='evolve'&&e.side===0).map(e=>POKEMON[e.units[0][0].index].dex)
  assert.deepEqual(forms,level<16?[]:level<36?[233]:[233,474])
  assert.equal(round.events[0].units[0][0].index,base)
 }
})

test('wild encounters can flee on any failed throw or remain beyond five, with visible moods',()=>{
 for(const wild of [0,LEGENDS[0]]){
  let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
  state.wild=wild;state.balls={'master-ball':20,'poke-ball':20}
  state.wildEncounter={hp:POKEMON[wild].hp,fought:false}
  const ball=LEGENDS.includes(wild)?'master-ball':'poke-ball'
  const escape=(source:PokeState)=>{let rolls=0;return applyPokeInput(source,{action:'throw',ball},1,()=>rolls++===0?.999:0).state}
  const firstEscape=escape(state)
  assert.equal(firstEscape.wild,null);assert.equal(firstEscape.wildEncounter,undefined);assert.match(firstEscape.message,/逃走/)
  assert.equal(firstEscape.balls[ball],19)
  for(let attempt=1;attempt<=8;attempt++){
   let rolls=0
   state=applyPokeInput(state,{action:'throw',ball},attempt,()=>++rolls<=2?.999:attempt%2?.25:.75).state
   assert.equal(state.wild,wild);assert.equal(state.wildEncounter?.failedThrows,attempt)
   assert.match(state.message,attempt%2?/很生气/:/很高兴/)
   state=upgradePokeState(JSON.parse(JSON.stringify(state)))
  }
  const caught=applyPokeInput(state,{action:'throw',ball},9,()=>0).state
  assert.equal(caught.wild,null);assert.ok(caught.owned.includes(wild));assert.match(caught.message,/捕捉成功/)
  const escaped=escape(state)
  assert.equal(escaped.wild,null);assert.equal(escaped.wildEncounter,undefined);assert.match(escaped.message,/逃走/)
  assert.equal(escaped.balls[ball],11)
  assert.throws(()=>applyPokeInput(escaped,{action:'throw',ball},10),/没有野生/)
 }
})

test('invalid throws do not count and capture battles preserve failed throws',()=>{
 let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 state.wild=LEGENDS[0];state.balls={'poke-ball':10};state.wildEncounter={hp:POKEMON[state.wild].hp,fought:false,failedThrows:3}
 assert.throws(()=>applyPokeInput(state,{action:'throw',ball:'poke-ball'},1),/大师球/)
 assert.throws(()=>applyPokeInput(state,{action:'throw',ball:'master-ball'},1),/库存/)
 assert.equal(state.wildEncounter.failedThrows,3)
 state=applyPokeInput(state,{action:'capture-fight',indices:[0]},1000,seededRandom(2),'catch-limit').state
 assert.equal(state.wildEncounter?.failedThrows,3)
 state=applyPokeInput(state,{action:'finish',roundId:'catch-limit'},1000+state.round!.duration,()=>0).state
 if(state.wild!==null)assert.equal(state.wildEncounter?.failedThrows,3)
 for(const ratio of [0,.01,.5,1]){
  assert.ok(captureChance(LEGENDS[0],'master-ball',ratio)<=.2)
  assert.equal(captureChance(LEGENDS[0],'ultra-ball',ratio),0)
 }
})

test('Master Balls cost 500 each with atomic member coin receipts and bulk pricing',async()=>{
 const {stores,wallet}=await setup();wallet.sqlite.exec('UPDATE members SET coin_balance=60000')
 const input={action:'buy' as const,ball:'master-ball',quantity:1}
 let view=await executePokeOperation(stores,'player','测试玩家',operation(200),input)
 assert.equal(view.balance,59500);assert.equal(view.state.balls['master-ball'],1)
 view=await executePokeOperation(stores,'player','测试玩家',operation(200),input)
 assert.equal(view.balance,59500);assert.equal(view.state.balls['master-ball'],1)
 view=await executePokeOperation(stores,'player','测试玩家',operation(201),{...input,quantity:10})
 assert.equal(view.balance,54500);assert.equal(view.state.balls['master-ball'],11)
 view=await pokeView(stores,'player','测试玩家');assert.equal(view.balance,54500);assert.equal(view.state.balls['master-ball'],11)
 assert.equal(captureChance(0,'master-ball'),0);assert.equal(captureChance(LEGENDS[0],'master-ball'),.01)
})

test('all ranged attacks can clash; stronger attacks alone deal reduced breakthrough damage',()=>{
 let normal=false,mixed=false,beams=false,total=0
 for(let seed=0;seed<30;seed++){
  const round=planBattle([0,1,2],[0,0,0],0,'clash',seededRandom(seed))
  for(let i=0;i<round.events.length;i++){
   const e=round.events[i];if(e.kind!=='clash')continue;total++
   const powers=e.powers!,skills=e.skills!,charged=skills.map(s=>s!=='攻击')
   normal||=!charged[0]&&!charged[1];mixed||=charged[0]!==charged[1];beams||=charged[0]&&charged[1]
   assert.equal(e.winner,powers[0]===powers[1]?-1:powers[0]>powers[1]?0:1)
   const next=round.events[i+1]
   if(e.winner!==-1){assert.equal(next.clash,true);assert.equal(next.side,e.winner);const side=e.winner!,slot=side===0?e.enemy:e.ally;assert.equal(e.units[1-side][slot].hp-next.units[1-side][slot].hp,Math.min(e.units[1-side][slot].hp,Math.max(1,powers[side]-Math.floor(powers[1-side]*.65))))}
  }
  const starts=round.events.filter(e=>e.kind==='cast').slice(0,2);if(starts.length===2)assert.ok(starts[0].t<=starts[1].t)
 }
 assert.ok(total>0&&normal&&mixed&&beams)
})

test('unlocked evolution still requires fresh hits every match and never persists the battle form',()=>{
 let evolutions=0
 for(let seed=0;seed<8;seed++){
  let state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
  state.levels={0:16,1:16,2:16}
  state=applyPokeInput(state,{action:'start',bets:[0,0,0]},1000,seededRandom(seed),'first').state
  const first=state.round!
  assert.deepEqual(first.events[0].units[0].map(m=>[m.index,m.hits,m.offset]),[[0,0,0],[1,0,0],[2,0,0]])
  for(const e of first.events){
   if(e.kind==='evolve'&&e.side===0&&e.units[0][e.ally].base===0){assert.equal(e.units[0][e.ally].hits,3);evolutions++}
  }
  state=applyPokeInput(state,{action:'finish',roundId:'first'},1000+first.duration+1).state
  assert.deepEqual(state.team,first.events.at(-1)!.units[0].filter(mon=>mon.hp>0).map(mon=>mon.base));assert.deepEqual(state.owned,[0,1,2,30,33,36,59,62,65]);state.team=[0,1,2]
  state=applyPokeInput(state,{action:'start',bets:[0,0,0]},1000000+first.duration,seededRandom(seed+20),'second').state
  assert.deepEqual(state.round!.events[0].units[0].map(m=>[m.index,m.hits,m.offset,m.attacks]),[[0,0,0,0],[1,0,0,0],[2,0,0,0]])
 }
 assert.ok(evolutions>0)
})
 
test('legacy starter top-up preserves existing progress and fills missing squad presets once',()=>{
 const old={...newPokeState(),initial:[0,1,2],owned:[0,1,2,8],seen:[0,1,2,8],team:[8,0,1],levels:{0:16},squads:[[8,0,1],[],[]],wins:12}
 const picks=[30,33,36,59,62,65]
 assert.throws(()=>applyPokeInput(old,{action:'claim',indices:[0,...picks.slice(1)]},0),/不能重选/)
 const {state}=applyPokeInput(old,{action:'claim',indices:picks},0)
 assert.deepEqual(state.initial,[0,1,2,...picks])
 assert.deepEqual(state.owned,[0,1,2,8,...picks])
 assert.deepEqual(state.squads,[[8,0,1],picks.slice(0,3),picks.slice(3)])
 assert.deepEqual(state.team,old.team)
 assert.equal(state.levels[0],16)
 assert.equal(state.wins,12)
 assert.throws(()=>applyPokeInput(state,{action:'claim',indices:picks},0),/不能重选/)
})
