import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { stripTypeScriptTypes } from 'node:module'

const source = readFileSync(new URL('../../public/shared/member-game-gate.js', import.meta.url), 'utf8')
async function flush() { for (let i=0;i<80;i++) await Promise.resolve() }
function setup(member: any = null, unavailable = false) {
 const loaded: string[] = [], events: Record<string, Function> = {}, statuses: any[] = []
 const status = {textContent:''}, button: any = {}, retry: any = {}
 const panel: any = {style:{},setAttribute(){},remove(){},querySelector:(selector:string)=>selector==='[data-login]'?button:selector==='[data-retry]'?retry:status}
 const scripts=['player.js','wallet.js','ranks.js'].map(src=>({attributes:[],dataset:{memberSrc:src}}))
 const document = {
  readyState:'complete',head:{append(){}},createElement:(tag:string)=>tag==='section'?panel:{setAttribute(){}},
  body:{append:(node:any)=>{if(node.src){loaded.push(node.src);queueMicrotask(()=>node.onload())}else statuses.push(node)}},
  querySelectorAll:()=>scripts,addEventListener(){},
 }
 const access={get member(){return member},check:async()=>{if(unavailable)throw Error('账号验证失败');return member},login:async()=>member}
 const window:any={UcgMemberAccess:access,addEventListener:(name:string,fn:Function)=>events[name]=fn};window.parent=window
 runInNewContext(source,{document,window,location:{reload(){}},setInterval(){}})
 return {loaded,status,button,retry,setMember:(value:any)=>member=value}
}

test('guests never execute game or wallet scripts',async()=>{
 const t=setup();await flush();assert.deepEqual(t.loaded,[]);assert.match(t.status.textContent,/登录账号/)
})
test('members load game scripts in their original order',async()=>{
 const t=setup({id:'member-a'});await flush();assert.deepEqual(t.loaded,['player.js','wallet.js','ranks.js'])
})
test('account service failure keeps access closed and can be retried',async()=>{
 const t=setup(null,true);await flush();assert.deepEqual(t.loaded,[]);assert.match(t.status.textContent,/账号验证失败/)
})
test('logging in unlocks the scripts once',async()=>{
 const t=setup();await flush();t.setMember({id:'member-a'});await t.button.onclick();await flush();assert.deepEqual(t.loaded,['player.js','wallet.js','ranks.js']);await t.button.onclick();await flush();assert.equal(t.loaded.length,3)
})

function api(file:string) {
  const ts=readFileSync(new URL(`../routes/${file}`,import.meta.url),'utf8')
    .replace(/^import .*$/gm,'').replace('export const Route =','const Route =').replaceAll('import.meta.env.DEV','false')
  const context:any={Response,URL,console,COIN_ENTERTAINMENT_GAMES:[],gbaCatalog:[],
    createFileRoute:()=> (route:unknown)=>route,assertSameOrigin(){},getMemberFromRequest:async()=>null,
    jsonError:(error:string,status=400)=>Response.json({error},{status}),
    memberDb:()=>assert.fail('Guest must never reach wallet or ranking storage')}
  runInNewContext(stripTypeScriptTypes(ts)+';globalThis.route=Route;',context)
  return context.route.server.handlers
}
test('all three arcade payment and ranking endpoints reject guests before writes',async()=>{
  const handler=api('api.raiden.ts').POST
  for(const game of ['wlcc','tarzanc','ougonhaib1']){
    for(const action of ['deposit','rank']){
      const request=new Request(`https://example.test/api/raiden?game=${game}`,{method:'POST',body:JSON.stringify({action})})
      const result=await handler({request});assert.ok([401,503].includes(result.status),`${game} ${action}: access or maintenance denial`)
    }
  }
})
test('coin entertainment jackpot endpoint refuses anonymous browser-coin operations',async()=>{
  const handler=api('api.coin-jackpot.ts').POST
  const request=new Request('https://example.test/api/coin-jackpot',{method:'POST',body:JSON.stringify({action:'presence',guestId:'11111111-1111-4111-8111-111111111111'})})
  const result=await handler({request});assert.equal(result.status,401)
})
