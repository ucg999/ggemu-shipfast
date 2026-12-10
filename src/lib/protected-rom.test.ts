import {test} from 'node:test'
import assert from 'node:assert/strict'
import {protectedRom} from './protected-rom.ts'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
const env={ROM_ACCESS_SECRET:'a'.repeat(64)}
const now=1000000,load=()=>new Uint8Array([1,2,3])
const request=(path='/api/arcade-rom',method='POST',extra:Record<string,string>={})=>new Request('https://example.com'+path,{method,headers:{Origin:'https://example.com','Sec-Fetch-Site':'same-origin','Sec-Fetch-Dest':'empty','X-ROM-Game':'tswxp',...extra}})
async function ticket(){const r=await protectedRom(request(),env,load,now);assert.equal(r.status,200);return {url:(await r.json()).url,cookie:r.headers.get('set-cookie')!.split(';')[0]}}
test('guest can load exact ROM with a session-bound ticket',async()=>{const t=await ticket();const r=await protectedRom(request(t.url,'GET',{Cookie:t.cookie}),env,load,now);assert.equal(r.status,200);assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[1,2,3]);assert.equal(r.headers.get('cache-control'),'private, no-store')})
test('copied link without its session is denied',async()=>{const t=await ticket();assert.equal((await protectedRom(request(t.url,'GET'),env,load,now)).status,403);assert.equal((await protectedRom(request(t.url,'GET',{Cookie:'ucg_rom_session=other'}),env,load,now)).status,403)})
test('expired or tampered ticket is denied',async()=>{const t=await ticket();assert.equal((await protectedRom(request(t.url,'GET',{Cookie:t.cookie}),env,load,now+120001)).status,403);assert.equal((await protectedRom(request(t.url.replace('expires=1120000','expires=1120001'),'GET',{Cookie:t.cookie}),env,load,now)).status,403)})
test('foreign origin and direct navigation are denied',async()=>{assert.equal((await protectedRom(request(undefined,'POST',{Origin:'https://other.com'}),env,load,now)).status,403);const t=await ticket();assert.equal((await protectedRom(request(t.url,'GET',{Cookie:t.cookie,'Sec-Fetch-Mode':'navigate'}),env,load,now)).status,403)})
test('no secret, excessive loads, HEAD and old public link fail closed',async()=>{assert.equal((await protectedRom(request(),{},load,now)).status,503);assert.equal((await protectedRom(request(),{...env,ROM_LOAD_LIMIT:{limit:async()=>({success:false})}},load,now)).status,429);assert.equal((await protectedRom(request(undefined,'HEAD'),env,load,now)).status,405);assert.equal((await protectedRom(request('/arcade-tswxp/tswxp.zip','GET'),env,load,now)).status,404)})

test('dahuaxy tickets are bound to the game and cannot authorize another ROM',async()=>{
 const req=request('/api/arcade-rom?game=dahuaxy','POST',{'X-ROM-Game':'dahuaxy'});
 const result=await protectedRom(req,env,load,now,'dahuaxy');assert.equal(result.status,200);
 const value=await result.json(),cookie=result.headers.get('set-cookie')!.split(';')[0];
 assert.equal((await protectedRom(request(value.url,'GET',{Cookie:cookie}),env,load,now,'dahuaxy')).status,200);
 assert.equal((await protectedRom(request(value.url,'GET',{Cookie:cookie}),env,load,now,'tswxp')).status,403);
});

test('msaiche wallet build requires its own ROM ticket and has no public ZIP',async()=>{
 const response=await protectedRom(request('/api/arcade-rom?game=msaiche','POST',{'X-ROM-Game':'msaiche'}),env,load,now,'msaiche')
 const value=await response.json(),cookie=response.headers.get('set-cookie')!.split(';')[0]
 assert.equal((await protectedRom(request(value.url,'GET',{Cookie:cookie}),env,load,now,'msaiche')).status,200)
 assert.equal((await protectedRom(request(value.url,'GET',{Cookie:cookie}),env,load,now,'tswxp')).status,403)
 assert.equal((await protectedRom(request('/arcade-msaiche/msaiche.zip','GET'),env,load,now,'msaiche')).status,404)
})

test('jzcf ticket loads only its own private ROM and refuses missing, copied or expired authorization',async()=>{
 const response=await protectedRom(request('/api/arcade-rom?game=jzcf','POST',{'X-ROM-Game':'jzcf'}),env,load,now,'jzcf')
 assert.equal(response.status,200)
 const value=await response.json(),cookie=response.headers.get('set-cookie')!.split(';')[0]
 assert.equal(new URL(value.url,'https://example.com').searchParams.get('game'),'jzcf')
 const accepted=await protectedRom(request(value.url,'GET',{Cookie:cookie}),env,load,now,'jzcf')
 assert.equal(accepted.status,200);assert.deepEqual([...new Uint8Array(await accepted.arrayBuffer())],[1,2,3])
 for(const game of ['tswxp','dahuaxy','msaiche'] as const)assert.equal((await protectedRom(request(value.url,'GET',{Cookie:cookie}),env,load,now,game)).status,403)
 assert.equal((await protectedRom(request(value.url,'GET'),env,load,now,'jzcf')).status,403)
 assert.equal((await protectedRom(request(value.url,'GET',{Cookie:'ucg_rom_session=other'}),env,load,now,'jzcf')).status,403)
 assert.equal((await protectedRom(request(value.url,'GET',{Cookie:cookie}),env,load,now+120001,'jzcf')).status,403)
 assert.equal((await protectedRom(request('/arcade-jzcf/jzcf.zip','GET'),env,load,now,'jzcf')).status,404)
 assert.equal((await protectedRom(request('/api/arcade-rom?game=jzcf','POST',{'X-ROM-Game':'msaiche'}),env,load,now,'jzcf')).status,403)
})

test('jzcf private ROM matches the verified source ZIP and is absent from public assets',()=>{
 const bytes=Buffer.from(readFileSync(new URL('./private/jzcf.base64',import.meta.url),'utf8').trim(),'base64')
 assert.equal(bytes.length,1771962)
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'2ee59a4014be3009acf17f9c6f91452203d0a295fc36cbbc7493cf1c6d4a1706')
 assert.equal(bytes.readUInt32LE(0),0x04034b50)
 assert.equal(existsSync(new URL('../../public/arcade-jzcf/jzcf.zip',import.meta.url)),false)
})
for (const [game,dir,hash] of [
 ['ougonhaib1','ougonhai','f3ee8ad7fa07035af630a72c39fc9ecba7b8dfaf682935cdd2b4e82aeb06616e'],
 ['sdmg2641c','sdmg2641c','b935698155c6ce632d7498bb06cb4be461740943a54b0127b58255d1cfcc68f0'],
] as const) test(game+' private ROM and session-bound delivery',async()=>{
 const bytes=Buffer.from(readFileSync(new URL('./private/'+game+'.base64',import.meta.url),'utf8'),'base64')
 assert.equal(existsSync(new URL('../../public/arcade-'+dir+'/'+game+'.zip',import.meta.url)),false)
 const grant=await protectedRom(request('/api/arcade-rom?game='+game,'POST',{'X-ROM-Game':game}),env,()=>bytes,now,game)
 const {url}=await grant.json(),cookie=grant.headers.get('set-cookie')!.split(';')[0]
 const received=await protectedRom(request(url,'GET',{Cookie:cookie}),env,()=>bytes,now,game)
 assert.equal(createHash('sha256').update(new Uint8Array(await received.arrayBuffer())).digest('hex'),hash)
 assert.equal((await protectedRom(request(url,'GET'),env,()=>bytes,now,game)).status,403)
 assert.equal((await protectedRom(request(url,'GET',{Cookie:cookie}),env,()=>bytes,now+120001,game)).status,403)
})
