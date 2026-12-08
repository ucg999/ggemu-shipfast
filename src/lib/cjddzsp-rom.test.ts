import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {protectedRom} from './protected-rom.ts'
const env={ROM_ACCESS_SECRET:'fixture-secret-not-a-live-credential-12345'},now=1000
const req=(path:string,method='GET',extra:Record<string,string>={})=>new Request('https://game.test'+path,{method,headers:{'sec-fetch-site':'same-origin','sec-fetch-mode':'cors','sec-fetch-dest':'empty',origin:'https://game.test',...extra}})
test('cjddzsp private ROM payload has the validated hash and no public archive',()=>{
 const data=Buffer.from(fs.readFileSync(new URL('./private/cjddzsp.base64',import.meta.url),'utf8').trim(),'base64')
 assert.equal(createHash('sha256').update(data).digest('hex'),'25c4dad2fde70a782e2bf8bf3ba382dfcfaa4e9c94ad3f68c0b867f8c66a3414')
 assert.equal(data.readUInt32LE(0),0x04034b50)
 assert.equal(fs.existsSync(new URL('../../public/arcade-cjddzsp/cjddzsp.zip',import.meta.url)),false)
})
test('cjddzsp fresh ROM authorization is private, session-bound and game-bound',async()=>{
 const load=()=>new Uint8Array([5,6,7]);const ticket=await protectedRom(req('/api/arcade-rom?game=cjddzsp','POST',{'X-ROM-Game':'cjddzsp'}),env,load,now,'cjddzsp');assert.equal(ticket.status,200);assert.equal(ticket.headers.get('cache-control'),'private, no-store')
 const cookie=ticket.headers.get('set-cookie')!.split(';')[0],url=(await ticket.json()).url
 assert.equal((await protectedRom(req(url,'GET',{cookie}),env,load,now,'cjddzsp')).status,200)
 assert.equal((await protectedRom(req(url),env,load,now,'cjddzsp')).status,403)
 assert.equal((await protectedRom(req(url,'GET',{cookie}),env,load,now,'jzcf')).status,403)
 assert.equal((await protectedRom(req(url,'GET',{cookie}),env,load,now+120001,'cjddzsp')).status,403)
})
