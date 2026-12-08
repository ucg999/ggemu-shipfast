import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {stripTypeScriptTypes} from 'node:module'
import {GAME_RANKINGS_ENABLED} from './game-rankings.ts'
// Existing namespace/validation cases explicitly simulate the historical enabled
// feature; production-disabled behavior is exercised separately below.
function setup(game='mahjongways',rankingsEnabled=true){
 let member:any=null;const calls:any[]=[],reads:{sql:string;patterns:string[]}[]=[]
 const source=fs.readFileSync(new URL('../routes/api.raiden.ts',import.meta.url),'utf8').replace(/^import .*\r?\n/gm,'').replace('export const Route','const Route').replaceAll('import.meta.env.DEV','false')+'\nRoute'
 const database={prepare:(sql:string)=>({bind:(...patterns:string[])=>({all:async()=>{
  reads.push({sql,patterns});
  // The current low-read API fetches all three boards with one UNION query.
  if(sql.includes('WITH winners AS'))return {results:[{board:'winners',name:'winner',value:525},{board:'losers',name:'loser',value:150},{board:'times',name:'timer',value:3600000}]};
  return {results:sql.includes('p.total_ms AS value')?[{name:'timer',value:3600000}]:patterns[0].includes('cashout-win-')?[{name:'winner',value:525}]:[{name:'loser',value:150}]};
 }})})};
 const context={GAME_RANKINGS_ENABLED:rankingsEnabled,env:{},readSupabasePublicRanking:async()=>null,depositLthypCoins:async(...a:any[])=>{calls.push(["lthyp-deposit",...a]);return {amount:a[3],balance:99}},returnLthypCoins:async(...a:any[])=>{calls.push(["lthyp-return",...a]);return {amount:a[4],balance:100}},depositMgdhCoins:async(...a:any[])=>{calls.push(['mgdh-deposit',...a]);return {amount:a[3],balance:99}},returnMgdhCoins:async(...a:any[])=>{calls.push(['mgdh-return',...a]);return {amount:a[4],balance:100}},cachedPublicRanking:async(_key,_ttl,load)=>load(),COIN_ENTERTAINMENT_GAMES:[],gbaCatalog:[],createFileRoute:()=>((r:any)=>r),Response,URL,console,assertSameOrigin(){},getMemberFromRequest:async()=>member,memberDb:()=>database,depositSupermarketSpreeCoins:async(...a:any[])=>{calls.push(['supermarket-deposit',...a]);return {amount:a[3],balance:99}},returnSupermarketSpreeCoins:async(...a:any[])=>{calls.push(['supermarket-return',...a]);return {amount:a[4],balance:100}},depositWildBanditoCoins:async(...a:any[])=>{calls.push(['bandito-deposit',...a]);return {amount:a[3],balance:99}},returnWildBanditoCoins:async(...a:any[])=>{calls.push(['bandito-return',...a]);return {amount:a[4],balance:100}},depositEmojiRichesCoins:async(...a:any[])=>{calls.push(['emoji-deposit',...a]);return {amount:a[3],balance:99}},returnEmojiRichesCoins:async(...a:any[])=>{calls.push(['emoji-return',...a]);return {amount:a[4],balance:100}},depositMahjongWaysCoins:async(...a:any[])=>{calls.push(['deposit',...a]);return {amount:a[3],balance:99}},returnMahjongWaysCoins:async(...a:any[])=>{calls.push(['return',...a]);return {amount:a[4],balance:100}},saveTswxpRank:async(...a:any[])=>calls.push(['rank',...a])}
 const route:any=vm.runInNewContext(stripTypeScriptTypes(source),context)
 const post=(action:string,extra={})=>route.server.handlers.POST({request:new Request('https://example.com/api/raiden?game='+game,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,rankVersion:2,...extra})})})
 return {post,get:()=>route.server.handlers.GET({request:new Request('https://example.com/api/raiden?game='+game+'&ranking=1')}),calls,reads,login:()=>{member={id:'member-a',displayName:'test'}}}
}
test('guest and switched-account requests cannot debit, return or submit ranks',async()=>{
 const t=setup();for(const action of ['deposit','cashout','rank','cashout-rank'])assert.equal((await t.post(action)).status,401)
 t.login();for(const action of ['deposit','cashout','rank','cashout-rank'])assert.equal((await t.post(action,{expectedMember:'other'})).status,409)
 assert.equal(t.calls.length,0)
})
test('Mahjong Ways requests use dedicated wallet and cumulative ranking namespace',async()=>{
 const t=setup();t.login();const expectedMember='member-a',device=crypto.randomUUID()
 assert.equal((await t.post('deposit',{expectedMember,count:1,requestId:device})).status,200)
 assert.equal((await t.post('cashout',{expectedMember,count:1,requestId:device,tickets:[device]})).status,200)
 assert.equal((await t.post('rank',{expectedMember,device,elapsedMs:1000,score:4})).status,200)
 assert.equal(t.calls[0][0],'deposit');assert.equal(t.calls[1][0],'return');assert.equal(t.calls[2][2],'arcade:mahjongways:time-v2:member:member-a')
})

test('cashout rankings use separate cumulative win and loss namespaces in hundredths',async()=>{
 const t=setup();t.login();const expectedMember='member-a',device=crypto.randomUUID();
 assert.equal((await t.post('cashout-rank',{expectedMember,device,winsCents:525,lossesCents:150})).status,200);
 assert.equal(t.calls[0][2],'arcade:mahjongways:cashout-win-v2:member:member-a');assert.equal(t.calls[0].at(-1),525);
 assert.equal(t.calls[1][2],'arcade:mahjongways:cashout-loss-v2:member:member-a');assert.equal(t.calls[1].at(-1),150);
 for(const bad of [-1,NaN,0.5,2_000_000_001])assert.equal((await t.post('cashout-rank',{expectedMember,device,winsCents:bad,lossesCents:0})).status,400);
});

test('public cashout leaderboards read the new totals in two-decimal coin units',async()=>{
 const t=setup();const r=await t.get();assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{winners:[{name:'winner',value:5.25}],losers:[{name:'loser',value:1.5}],times:[{name:'timer',value:3600000}]});
 assert.equal(t.reads.length,1);assert.match(t.reads[0].sql,/UNION ALL/);
 assert.deepEqual(t.reads[0].patterns,['arcade:mahjongways:cashout-win-v2:member:%','arcade:mahjongways:cashout-loss-v2:member:%','arcade:mahjongways:time-v2:member:%']);
});

test('pre-reset clients cannot reupload old rankings but wallet actions keep working',async()=>{const t=setup();t.login();const expectedMember='member-a',device=crypto.randomUUID();for(const action of ['rank','cashout-rank'])assert.equal((await t.post(action,{expectedMember,device,rankVersion:1,elapsedMs:0,score:100,winsCents:100,lossesCents:100})).status,409);assert.equal(t.calls.length,0);assert.equal((await t.post('deposit',{expectedMember,requestId:device,count:1,rankVersion:1})).status,200);});

test('Tarzan five-line cashout rankings use their own version-one member namespaces',async()=>{const t=setup('tswxp');assert.equal((await t.post('cashout-rank')).status,401);t.login();const payload={rankVersion:1,expectedMember:'member-a',device:crypto.randomUUID(),winsCents:200,lossesCents:100};assert.equal((await t.post('cashout-rank',payload)).status,200);assert.equal(t.calls[0][2],'arcade:tswxp:cashout-win-v1:member:member-a');assert.equal(t.calls[1][2],'arcade:tswxp:cashout-loss-v1:member:member-a');assert.deepEqual(await(await t.get()).json(),{winners:[{name:'winner',value:5.25}],losers:[{name:'loser',value:1.5}],times:[{name:'timer',value:3600000}]});});

test('Emoji Riches uses its own wallet, authenticates members and stores independent cumulative cashout boards',async()=>{const t=setup('emojiriches');for(const action of ['deposit','cashout','cashout-rank'])assert.equal((await t.post(action)).status,401);t.login();const expectedMember='member-a',device=crypto.randomUUID();assert.equal((await t.post('deposit',{expectedMember,requestId:device,count:100})).status,200);assert.equal((await t.post('cashout',{expectedMember,requestId:device,tickets:[device],count:105})).status,200);assert.equal(t.calls[0][0],'emoji-deposit');assert.equal(t.calls[1][0],'emoji-return');assert.equal((await t.post('cashout-rank',{rankVersion:1,expectedMember,device,winsCents:525,lossesCents:150})).status,200);assert.equal(t.calls[2][2],'arcade:emojiriches:cashout-win-v1:member:member-a');assert.equal(t.calls[3][2],'arcade:emojiriches:cashout-loss-v1:member:member-a');assert.deepEqual(await(await t.get()).json(),{winners:[{name:'winner',value:5.25}],losers:[{name:'loser',value:1.5}],times:[{name:'timer',value:3600000}]});assert.equal((await t.post('cashout-rank',{expectedMember,device,winsCents:1,lossesCents:0})).status,409);assert.equal((await t.post('cashout-rank',{rankVersion:1,expectedMember:'other',device,winsCents:1,lossesCents:0})).status,409);});

test('Wild Bandito uses its own wallet, authenticates members and stores independent cumulative cashout boards',async()=>{const t=setup('wildbandito');for(const action of ['deposit','cashout','cashout-rank'])assert.equal((await t.post(action)).status,401);t.login();const expectedMember='member-a',device=crypto.randomUUID();assert.equal((await t.post('deposit',{expectedMember,requestId:device,count:100})).status,200);assert.equal((await t.post('cashout',{expectedMember,requestId:device,tickets:[device],count:105})).status,200);assert.equal(t.calls[0][0],'bandito-deposit');assert.equal(t.calls[1][0],'bandito-return');assert.equal((await t.post('cashout-rank',{rankVersion:1,expectedMember,device,winsCents:525,lossesCents:150})).status,200);assert.equal(t.calls[2][2],'arcade:wildbandito:cashout-win-v1:member:member-a');assert.equal(t.calls[3][2],'arcade:wildbandito:cashout-loss-v1:member:member-a');assert.deepEqual(await(await t.get()).json(),{winners:[{name:'winner',value:5.25}],losers:[{name:'loser',value:1.5}],times:[{name:'timer',value:3600000}]});assert.equal((await t.post('cashout-rank',{expectedMember,device,winsCents:1,lossesCents:0})).status,409);assert.equal((await t.post('cashout-rank',{rankVersion:1,expectedMember:'other',device,winsCents:1,lossesCents:0})).status,409);});

test('MGDH wallet authenticates ownership and uses isolated wallet and member rank namespaces',async()=>{const t=setup('mgdh');for(const action of ['rank','deposit','cashout'])assert.equal((await t.post(action)).status,401);t.login();const expectedMember='member-a',device=crypto.randomUUID();for(const action of ['rank','deposit','cashout'])assert.equal((await t.post(action,{expectedMember:'other'})).status,409);assert.equal((await t.post('rank',{expectedMember,device,elapsedMs:1000,score:5})).status,200);assert.equal(t.calls[0][2],'arcade:mgdh:member:member-a');assert.equal((await t.post('deposit',{expectedMember,requestId:device,count:1})).status,200);assert.equal((await t.post('cashout',{expectedMember,requestId:device,tickets:[device],count:2})).status,200);assert.equal(t.calls[1][0],'mgdh-deposit');assert.equal(t.calls[2][0],'mgdh-return');const r=await t.get();assert.equal(r.status,200);const rows=await r.json();assert(Array.isArray(rows.scores));assert(Array.isArray(rows.times));});

test('LTHYP wallet authenticates ownership and uses isolated wallet and member rank namespaces',async()=>{const t=setup('lthyp');for(const action of ['rank','deposit','cashout'])assert.equal((await t.post(action)).status,401);t.login();const expectedMember='member-a',device=crypto.randomUUID();for(const action of ['rank','deposit','cashout'])assert.equal((await t.post(action,{expectedMember:'other'})).status,409);assert.equal((await t.post('rank',{expectedMember,device,elapsedMs:1000,score:5})).status,200);assert.equal(t.calls[0][2],'arcade:lthyp:member:member-a');assert.equal((await t.post('deposit',{expectedMember,requestId:device,count:1})).status,200);assert.equal((await t.post('cashout',{expectedMember,requestId:device,tickets:[device],count:2})).status,200);assert.equal(t.calls[1][0],'lthyp-deposit');assert.equal(t.calls[2][0],'lthyp-return');const r=await t.get();assert.equal(r.status,200);const rows=await r.json();assert(Array.isArray(rows.winners));assert(Array.isArray(rows.losers));assert(Array.isArray(rows.times));});

 test('LTHYP cumulative cashout win and loss totals have independent namespaces and a time board',async()=>{const t=setup('lthyp');assert.equal((await t.post('cashout-rank')).status,401);t.login();const expectedMember='member-a',device=crypto.randomUUID();assert.equal((await t.post('cashout-rank',{rankVersion:1,expectedMember,device,winsCents:500,lossesCents:200})).status,200);assert.equal(t.calls[0][2],'arcade:lthyp:cashout-win-v1:member:member-a');assert.equal(t.calls[1][2],'arcade:lthyp:cashout-loss-v1:member:member-a');const board=await(await t.get()).json();assert.deepEqual(board.winners,[{name:'winner',value:5.25}]);assert(Array.isArray(board.times));});

 test('recent cashout games expose cumulative playtime in milliseconds alongside both coin boards',async()=>{for(const game of ['mahjongways','emojiriches','wildbandito','lthyp']){const t=setup(game),r=await t.get();assert.equal(r.status,200);const body=await r.json();assert.deepEqual(body.times,[{name:'timer',value:3600000}]);assert(Array.isArray(body.winners));assert(Array.isArray(body.losers));}});

for(const [game,depositName,returnName] of [
 ['mahjongways','deposit','return'],['emojiriches','emoji-deposit','emoji-return'],
 ['wildbandito','bandito-deposit','bandito-return'],['supermarketspree','supermarket-deposit','supermarket-return'],
])test(`${game}: production-disabled rankings leave authenticated deposits and refunds available`,async()=>{
 assert.equal(GAME_RANKINGS_ENABLED,false,'the production feature flag remains disabled');
 const t=setup(game,false),expectedMember='member-a',requestId=crypto.randomUUID(),refundId=crypto.randomUUID();
 for(const action of ['deposit','cashout'])assert.equal((await t.post(action,{expectedMember,requestId,count:10,tickets:[requestId]})).status,401);
 t.login();
 for(const action of ['deposit','cashout'])assert.equal((await t.post(action,{expectedMember:'other',requestId,count:10,tickets:[requestId]})).status,409);
 assert.equal(t.calls.length,0);
 const deposit=await t.post('deposit',{expectedMember,requestId,count:10});
 assert.equal(deposit.status,200);assert.deepEqual(await deposit.json(),{amount:10,balance:99});
 const refund=await t.post('cashout',{expectedMember,requestId:refundId,count:14,tickets:[requestId]});
 assert.equal(refund.status,200);assert.deepEqual(await refund.json(),{amount:14,balance:100});
 assert.deepEqual(t.calls.map(call=>call[0]),[depositName,returnName]);
 assert.equal(t.calls[0][2].id,expectedMember);assert.equal(t.calls[0][3],requestId);assert.equal(t.calls[0][4],10);
 assert.equal(t.calls[1][2].id,expectedMember);assert.equal(t.calls[1][3],refundId);assert.deepEqual(t.calls[1][4],[requestId]);assert.equal(t.calls[1][5],14);
 for(const action of ['rank','cashout-rank']){
  const result=await t.post(action,{expectedMember,device:crypto.randomUUID(),rankVersion:game==='mahjongways'?2:1,elapsedMs:1000,score:4,winsCents:100,lossesCents:50});
  assert.equal(result.status,200);assert.deepEqual(await result.json(),{ok:true,disabled:true});
 }
 const rankings=await t.get();assert.equal(rankings.status,200);
 assert.deepEqual(await rankings.json(),{scores:[],times:[],weekly:[],winners:[],losers:[],dex:[],time:[],players:[],awards:[]});
 assert.equal(t.calls.length,2,'disabled rank submissions never reach a write helper');
 assert.equal(t.reads.length,0,'disabled leaderboards never query the database');
});
