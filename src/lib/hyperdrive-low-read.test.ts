import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { stripTypeScriptTypes } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { siteStatsRevision, notifySiteStatsChanged, waitForSiteStatsChange } from './site-stats-changes.server.ts'
import { cachedPublicRanking } from './edge-ranking-cache.server.ts'

function route(file:string, extras:Record<string,unknown>) {
 const source=fs.readFileSync(new URL('../routes/'+file,import.meta.url),'utf8').replace(/^import .*\r?\n/gm,'').replace('export const Route','const Route').replaceAll('import.meta.env.DEV','false')+'\nRoute'
 return vm.runInNewContext(stripTypeScriptTypes(source),{createFileRoute:()=>((r:unknown)=>r),Response,Request,URL,Date,Intl,console,cachedPublicRanking,GAME_RANKINGS_ENABLED:true,...extras}).server.handlers
}

test('paused game rankings do not authenticate or open a database for legacy reads or uploads', async () => {
 const handlers=route('api.raiden.ts',{GAME_RANKINGS_ENABLED:false,COIN_ENTERTAINMENT_GAMES:[],assertSameOrigin:()=>{},
  getMemberFromRequest:()=>assert.fail('unexpected authentication'),memberDb:()=>assert.fail('unexpected database access'),
 })
 const url='https://ucg999.com/api/raiden?game=raiden'
 assert.deepEqual((await (await handlers.GET({request:new Request(url)})).json()).scores,[])
 for(const body of [{score:10},{action:'rank'},{action:'gba-played'},{action:'cashout-rank'}]){
  const response=await handlers.POST({request:new Request(url,{method:'POST',body:JSON.stringify(body)})})
  assert.deepEqual(await response.json(),{ok:true,disabled:true})
 }
})

test('cashout boards share cached SQL while account lookup reuses authenticated balance',async()=>{
 let queries=0,auth=0
 const handlers=route('api.raiden.ts',{env:{},COIN_ENTERTAINMENT_GAMES:[],gbaCatalog:[],
  getMemberFromRequest:async()=>{auth++;return{id:'a',displayName:'Alpha',coinBalance:123}},
  memberDb:()=>({prepare:()=>{queries++;return{bind:()=>({all:async()=>({results:['winners','losers','times'].map(board=>({board,name:'Alpha',value:200}))})})}}}),
 })
 const get=(query:string)=>handlers.GET({request:new Request('https://ucg999.com/api/raiden?game=wildbandito&'+query)})
 const [a,b]=await Promise.all([get('ranking=1'),get('ranking=1')])
 assert.equal(a.status,200);assert.deepEqual(await a.json(),await b.json());assert.equal(queries,1);assert.equal(auth,0)
 await get('ranking=1');assert.equal(queries,1)
 await get('ranking=1&refresh=1');assert.equal(queries,2)
 await get('ranking=1&refresh=1');assert.equal(queries,2)
 const account=await(await get('account=1')).json();assert.equal(account.member.coinBalance,123);assert.equal(queries,2);assert.equal(auth,1)
})

test('visitor write needs no member SQL, deduplicates daily and removes older months only',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE site_visitor_daily(visitor_key TEXT,visit_date TEXT,first_seen_at TEXT,last_seen_at TEXT,PRIMARY KEY(visitor_key,visit_date));INSERT INTO site_visitor_daily VALUES('old','2000-01-01','2000','2000');`)
 let auth=0,statements=0
 const handlers=route('api.owner-site-stats.ts',{env:{},readRecentVisitorActivity:async()=>1,siteStatsRevision,notifySiteStatsChanged,waitForSiteStatsChange,
  assertSameOrigin:()=>{},jsonError:(error:string,status=400)=>Response.json({error},{status}),
  getMemberFromRequest:async()=>{auth++;return{id:'owner',playerNumber:1}},
  memberDb:()=>({prepare:(sql:string)=>{statements++;assert(!sql.includes('CREATE'));return{bind:(...args:unknown[])=>({run:async()=>({meta:db.prepare(sql).run(...args as any[])}),first:async()=>db.prepare(sql).get(...args as any[])})}}}),
 })
 const request=()=>new Request('https://ucg999.com/api/owner-site-stats',{method:'POST',body:JSON.stringify({guestKey:'guest:abcdefghijklmnop'})})
 await handlers.POST({request:request()});await handlers.POST({request:request()})
 assert.equal(auth,0);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM site_visitor_daily').get()?.n,1)
 const response=await handlers.GET({request:new Request('https://ucg999.com/api/owner-site-stats')})
 const body=await response.json();assert.equal(body.today,1);assert.equal(body.month,1);assert.equal(auth,1);assert.equal(statements,4)
 const waiting=handlers.GET({request:new Request('https://ucg999.com/api/owner-site-stats?since='+body.revision)})
 await new Promise(resolve=>setTimeout(resolve,10))
 await handlers.POST({request:new Request('https://ucg999.com/api/owner-site-stats',{method:'POST',body:JSON.stringify({guestKey:'guest:secondvisitor1234'})})})
 const updated=await(await waiting).json();assert.equal(updated.today,2);assert.equal(updated.month,2);assert.notEqual(updated.revision,body.revision)
})

test('invalid share actions issue no schema or database queries',async()=>{
 let queries=0
 const handlers=route('api.home-share-reward.ts',{assertSameOrigin:()=>{},memberDb:()=>{queries++;throw Error('unexpected database')},jsonError:(error:string,status=400)=>Response.json({error},{status})})
 const response=await handlers.POST({request:new Request('https://ucg999.com/api/home-share-reward',{method:'POST',body:'{"action":"invalid"}'})})
 assert.equal(response.status,400);assert.equal(queries,0)
})

test('five ranking panels load once, reuse tabs and reopening, and refresh only on demand',async()=>{
 for(const file of ['mahjong-ways/ranks.js','emoji-riches/ranks.js','wild-bandito/ranks.js','arcade-tswxp/info-v6.js','arcade-lthyp/ranks.js']){
  const elements=new Map<string,any>();const tabs=['win','loss','time'].map(rank=>({dataset:{rank},setAttribute(){}}))
  const element=(id:string)=>{if(!elements.has(id))elements.set(id,{textContent:'',replaceChildren(){},append(){},showModal(){},close(){},addEventListener(){},querySelectorAll:()=>tabs});return elements.get(id)}
  const calls:string[]=[]
  const context={document:{getElementById:element,createElement:()=>element('created')},window:{},renderArcadePodium(){},fetch:async(url:string)=>{calls.push(url);return{ok:true,json:async()=>({winners:[],losers:[],times:[]})}},AbortSignal,console}
  vm.runInNewContext(fs.readFileSync(new URL('../../public/'+file,import.meta.url),'utf8'),context)
  const settle=()=>new Promise(resolve=>setImmediate(resolve))
  element('open-ranks').onclick();await settle();element('close-ranks').onclick();element('open-ranks').onclick();await settle()
  tabs[1].onclick();await settle();assert.equal(calls.length,1,file)
  element('refresh-ranks').onclick();await settle();assert.equal(calls.length,2,file);assert(calls[1].includes('refresh=1'))
 }
})

test('daily visitor reporting follows real interactions across midnight without timers or repeat reports',async()=>{
 const source=fs.readFileSync(new URL('../components/wanted-playtime-tracker.tsx',import.meta.url),'utf8')
 const body=source.slice(source.indexOf('function useSiteVisitorPresence()'),source.indexOf('export function getWantedGuestKey()'))+'\nuseSiteVisitorPresence()'
 const listeners=new Map<string,Function>();const stored=new Map<string,string>();let day='2026-11-26',reports=0
 vm.runInNewContext(body,{useEffect:(effect:Function)=>effect(),Intl:{DateTimeFormat:class{format(){return day}}},Date,
  document:{visibilityState:'visible'},window:{addEventListener:(name:string,fn:Function)=>listeners.set(name,fn),removeEventListener:()=>{}},
  localStorage:{getItem:(key:string)=>stored.get(key),setItem:(key:string,value:string)=>stored.set(key,value)},navigator:{},
  getWantedGuestKey:()=>'guest:abcdefghijklmnop',fetch:async()=>{reports++;return{ok:true}},
 })
 const settle=()=>new Promise(resolve=>setImmediate(resolve));await settle();assert.equal(reports,1)
 for(let i=0;i<5;i++)listeners.get('pointerdown')!();await settle();assert.equal(reports,1)
 day='2026-11-27';listeners.get('keydown')!();await settle();assert.equal(reports,2)
 assert.deepEqual([...listeners.keys()],['pointerdown','keydown'])
})
