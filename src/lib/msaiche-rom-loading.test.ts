import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { loadLocalPreviewRomSecret } from '../../scripts/local-preview-rom-env.mjs'

const code=fs.readFileSync(new URL('../../public/arcade-msaiche/player.js',import.meta.url),'utf8')
const start=code.indexOf('async function loadMsaicheRom('),end=code.indexOf('\n(async()=>',start)
const origin='http://localhost:3000'
function fixture(responses: Response[]) {
 const calls: { url: string; init: any }[]=[]
 const scope=vm.createContext({URL,Uint8Array,location:{href:origin+'/arcade-msaiche/index.html',origin},fetch:async(url:string,init:any)=>{
  calls.push({url,init});assert.ok(responses.length,'unexpected extra fetch');return responses.shift()!
 }})
 vm.runInContext(code.slice(start,end),scope)
 return {calls,load:()=>vm.runInContext('loadMsaicheRom()',scope)}
}
const ticket=()=>Response.json({url:'/api/arcade-rom?game=msaiche&expires=123&signature=test'})
const zip=()=>new Response(new Uint8Array([80,75,3,4,1,2]))

test('msaiche loader reports failed authorization and never requests an undefined ticket URL',async()=>{
 const f=fixture([Response.json({error:'受保护资源尚未配置'},{status:503})])
 await assert.rejects(f.load(),/受保护资源尚未配置/);assert.equal(f.calls.length,1)
})
test('msaiche loader rejects malformed and foreign ticket URLs before fetching a payload',async()=>{
 for(const value of [{},{url:'https://other.example/api/arcade-rom?game=msaiche'},{url:'/api/arcade-rom?game=tswxp'}]){
  const f=fixture([Response.json(value)]);await assert.rejects(f.load(),/凭证/);assert.equal(f.calls.length,1)
 }
})
test('msaiche loader retains same-origin cookies and never caches ticket or protected ROM',async()=>{
 const f=fixture([ticket(),zip()]);assert.deepEqual(Array.from(await f.load()),[80,75,3,4,1,2])
 assert.equal(f.calls[0].init.method,'POST');assert.equal(f.calls[0].init.headers['X-ROM-Game'],'msaiche')
 for(const c of f.calls){assert.equal(c.init.credentials,'same-origin');assert.equal(c.init.cache,'no-store')}
})
test('msaiche loader renews an expired session ticket once and stops after a second refusal',async()=>{
 const f=fixture([ticket(),Response.json({error:'expired'},{status:403}),ticket(),zip()]);assert.equal((await f.load()).length,6);assert.equal(f.calls.length,4)
 const denied=fixture([ticket(),Response.json({error:'expired'},{status:403}),ticket(),Response.json({error:'加载凭证无效'},{status:403})])
 await assert.rejects(denied.load(),/加载凭证无效/);assert.equal(denied.calls.length,4)
})
test('msaiche loader rejects a successful HTML error page instead of writing it as a ROM',async()=>{
 const f=fixture([ticket(),new Response('<html>error</html>')]);await assert.rejects(f.load(),/响应无效/)
})
test('local preview imports only the ROM signing secret while preserving explicit process configuration',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'msaiche-rom-config-')),file=path.join(directory,'.dev.vars')
 t.after(()=>{fs.rmSync(file,{force:true});fs.rmdirSync(directory)})
 fs.writeFileSync(file,'ROM_ACCESS_SECRET="'+ 'a'.repeat(64)+'"\nOTHER_PRIVATE_VALUE=never-export\n')
 const local:Record<string,string>={};loadLocalPreviewRomSecret('local-preview',local,file)
 assert.deepEqual(Object.keys(local),['ROM_ACCESS_SECRET']);assert.equal(local.ROM_ACCESS_SECRET.length,64)
 const explicit={ROM_ACCESS_SECRET:'configured'};loadLocalPreviewRomSecret('local-preview',explicit,file);assert.equal(explicit.ROM_ACCESS_SECRET,'configured')
 const production={};loadLocalPreviewRomSecret('production',production,file);assert.deepEqual(production,{})
 const missing={};loadLocalPreviewRomSecret('local-preview',missing,path.join(directory,'missing'));assert.deepEqual(missing,{})
})
