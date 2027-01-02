import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {previewDatabase} from './raiden-preview-database.server.ts'
import {jzcfTopTen,recordJzcfResult} from './jzcf-rankings.server.ts'
import {offlineRequest} from './dcity-offline.server.ts'
import {serveDcity} from './dcity-assets.server.ts'

for (const production of [false,true]) test((production?'VPS':'preview')+' authenticated, cross-account reservation and final credit remain isolated',async()=>{
 const db=new DatabaseSync(':memory:')
 if(production)db.exec(readFileSync('scripts/vps/dcity-schema.sql','utf8'))
 else db.exec('CREATE TABLE dcity_orders(id TEXT PRIMARY KEY,payload TEXT NOT NULL)')
 db.exec(readFileSync('migrations/0001_create_leaderboards.sql','utf8'))
 const board='coin-dcity-net-v1',ranking=previewDatabase(db)
 const scores=async()=> (await jzcfTopTen(ranking,board)).map(r=>[r.player_id,r.nickname,r.net])
 const root='http://127.0.0.1:18786',id=crypto.randomUUID()
 const request=new Request(root+'/api/dcity/offline.js',{method:'HEAD'})
 assert.equal((await serveDcity(request,async()=>({id}))).status,404)
 assert.equal((await serveDcity(request,async()=>({id}),true)).status,200)
 assert.equal((await serveDcity(request,async()=>null,true)).status,401)
 const send=(owner:string,data:object,origin=root)=>offlineRequest(new Request(root+'/api/dcity/offline',{
   method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({owner,...data})}),owner,'测试昵称',()=>{assert.ok(!production);return db},production?async run=>run(db):undefined)
 const join={op:'enroll',seat:-1,id,limit:500000,weapon:1,power:50,target:0,minutes:5}
 assert.equal((await send('x',{...join,limit:500001})).status,409)
 assert.equal((await send('',join)).status,401)
 assert.equal((await send('x',{...join,owner:'other'})).status,403)
 assert.equal((await send('x',join,'http://localhost:2000')).status,403)
 assert.equal((await send('x',{...join,weapon:2})).status,409)
 assert.equal((await send('x',join)).status,200)
 const host={op:'take',room:crypto.randomUUID(),idle:0,seat:2,free:[3]}
 const [first,second]=await Promise.all([send('host',host),send('host2',{...host,room:crypto.randomUUID()})])
 const orders=(await first.json()).seats
 assert.equal(orders.length,1)
 assert.equal(orders[0].seat,3)
 assert.equal(orders[0].name,'测试昵称')
 assert.equal((await second.json()).seats.length,0)
 assert.equal(orders[0].weapon,1)
 const receipt={op:'close',room:host.room,results:[{lease:orders[0].lease,spent:100,won:200,cash:500100,elapsedMs:12000}]}
 for(let i=0;i<2;i++)assert.equal((await send('host',receipt)).status,200)
 assert.deepEqual(await scores(),[['x','测试昵称',100]])
 const next=await (await send('host2',{...host,room:crypto.randomUUID()})).json()
 const seat=next.seats[0]
 assert.equal(seat.weapon,1)
 assert.equal(seat.limit,500100)
 assert.equal(seat.elapsedMs,12000)
 assert.equal(seat.minutes,0)
 const report={op:'report',lease:seat.lease,spent:50,won:90,cash:500140,elapsedMs:288000,done:true}
 for(let i=0;i<2;i++)assert.equal((await send('host2',report)).status,200)
 assert.equal((await (await send('x',{op:'status',id})).json()).phase,'waiting')
 const result=await (await send('x',{op:'cancel',id})).json()
 assert.equal(result.phase,'cancelled')
 assert.equal(result.won-result.spent,140)
 assert.equal(result.rankGain,140)
 assert.deepEqual(await scores(),[['x','测试昵称',140]])
 await recordJzcfResult(ranking,{id:'x',displayName:'测试昵称'},{invested:10,returned:40,sessionId:crypto.randomUUID()},board)
 assert.deepEqual(await scores(),[['x','测试昵称',170]])
 const again={...join,id:crypto.randomUUID(),minutes:0}
 await send('x',again)
 const room={...host,room:crypto.randomUUID()}
 const [guest]=(await (await send('host3',room)).json()).seats
 const current={op:'report',lease:guest.lease,spent:5,won:15,cash:again.limit+10,elapsedMs:13000}
 await send('host3',current)
 const start={op:'soloStart',token:crypto.randomUUID()}
 for(let i=0;i<2;i++)assert.equal((await send('x',start)).status,200)
 assert.equal((await send('x',{...start,token:crypto.randomUUID()})).status,409)
 assert.equal((await (await send('host3',current)).json()).active,true)
 assert.equal((await (await send('x',{op:'status',id:again.id})).json()).phase,'playing')
 assert.deepEqual(await scores(),[['x','测试昵称',170]])
 await send('x',{op:'soloEnd',token:start.token})
 assert.equal((await (await send('host3',current)).json()).active,true)
 assert.deepEqual(await scores(),[['x','测试昵称',170]])
 const close={op:'close',room:room.room,results:[current]}
 for(let i=0;i<2;i++)assert.equal((await send('host3',close)).status,200)
 assert.deepEqual(await scores(),[['x','测试昵称',180]])
 const waiting=await (await send('x',{op:'status',id:again.id})).json()
 assert.equal(waiting.phase,'waiting')
 assert.equal(waiting.rounds,1)
 const lookup=await (await send('x',{op:'current'})).json()
 assert.equal(lookup.order.id,again.id)
 assert.equal(lookup.order.won-lookup.order.spent,10)
 assert.equal((await (await send('other',{op:'current'})).json()).order,null)
 const update={...again,op:'update',revision:0,power:75}
 assert.equal((await send('other',update)).status,409)
 assert.equal((await (await send('x',update)).json()).power,75)
 assert.equal((await send('x',update)).status,409)
 assert.equal((await (await send('x',{op:'cancel',id:again.id})).json()).phase,'cancelled')
 const reportOnly=await (await send('x',{op:'current'})).json()
 assert.equal(reportOnly.order,null)
 assert.equal(reportOnly.recent.id,again.id)
 assert.equal(reportOnly.recent.won-reportOnly.recent.spent,10)
 assert.equal((await (await send('other',{op:'current'})).json()).recent,null)
 assert.deepEqual(await scores(),[['x','测试昵称',180]])
 db.close()
})

test('YLWQ supports six seats with independent reservations, device locks and net gains',async()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync('scripts/vps/dcity-schema.sql','utf8'))
 db.exec(readFileSync('migrations/0001_create_leaderboards.sql','utf8'))
 const root='http://127.0.0.1:18786',id=crypto.randomUUID(),room=crypto.randomUUID()
 const send=(owner:string,data:object,game='ylwq')=>offlineRequest(new Request(root+'/api/'+game+'/offline',{
   method:'POST',headers:{origin:root,'content-type':'application/json'},body:JSON.stringify({owner,...data})}),owner,owner,undefined,async run=>run(db))
 const join={op:'enroll',id,seat:5,power:99,limit:500000,weapon:0,speed:2,target:0}
 const host={op:'take',seat:0,room,idle:0,free:[1,2,3,4,5],token:crypto.randomUUID(),hostCash:1000}
 const current=async(game:string)=>(await (await send('player',{op:'current'},game)).json()).order
 for(const invalid of [{seat:6},{power:100},{weapon:1},{limit:500001}]){
   assert.equal((await send('player',{...join,...invalid})).status,409)
 }
 assert.equal((await send('player',join,'dcity')).status,409)
 assert.equal((await send('player',{...join,seat:2},'dcity')).status,200)
 assert.equal((await send('player',join)).status,200)
 for(const game of ['dcity','ylwq']){
   assert.equal((await send('player',{op:'soloStart',token:crypto.randomUUID()},game)).status,200)
 }
 for(let i=1;i<5;i++)assert.equal((await send('member'+i,{...join,id:crypto.randomUUID(),seat:-1})).status,200)
 assert.deepEqual(await (await send('host',host)).json(),{seats:[]})
 assert.equal((await send('host',{op:'soloStart',token:host.token})).status,200)
 for(const invalid of [{hostCash:0},{hostCash:undefined},{token:crypto.randomUUID()}]){
   assert.deepEqual(await (await send('host',{...host,...invalid})).json(),{seats:[]})
 }
 assert.equal((await current('ylwq')).phase,'waiting')
 const {seats}=await (await send('host',host)).json()
 assert.deepEqual(seats.map((s:{seat:number})=>s.seat).sort(),host.free)
 assert.ok(seats.every((s:{speed:number})=>s.speed===0))
 assert.equal((await current('dcity')).speed,2)
 assert.equal((await current('ylwq')).assigned,5)
 assert.equal((await current('dcity')).phase,'waiting')
 const results=seats.map((s:{lease:string,seat:number})=>({lease:s.lease,cash:s.seat===5?500099:499901,spent:99,won:s.seat===5?198:0}))
 for(let i=0;i<2;i++)assert.equal((await send('host',{op:'close',room,results})).status,200)
 assert.equal((await current('ylwq')).phase,'waiting')
 assert.equal((await current('ylwq')).rankGain,99)
 assert.equal((await current('dcity')).rankGain,0)
 const board=previewDatabase(db)
 assert.deepEqual((await jzcfTopTen(board,'coin-ylwq-net-v1')).map(r=>[r.player_id,r.net]),[['player',99]])
 assert.deepEqual(await jzcfTopTen(board,'coin-dcity-net-v1'),[])
 assert.equal((await send('player',{op:'cancel',id})).status,200)
 assert.equal(await current('ylwq'),null)
 assert.equal((await current('dcity')).id,id)
 db.close()
})

test('YLWQ and Dcity cannot serve each other’s game files',async()=>{
 const get=(file:string)=>serveDcity(new Request('https://ucg999.com/api/'+file,{method:'HEAD'}),async()=>({id:'member'}),true)
 for(const path of ['ylwq/index.html','ylwq/cover.webp','ylwq/guest.js','ylwq/load.js','ylwq/engine/boxedwine.html']){
   assert.equal((await get(path)).status,200,path)
 }
 for(const path of ['dcity/data/fish.zip','ylwq/data/map.json','ylwq/data/dcity-jit-modules.zip','ylwq/data/save.dat','ylwq/YLWQ.exe']){
   assert.equal((await get(path)).status,404,path)
 }
})
