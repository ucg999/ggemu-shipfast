import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { MuPresence } from './mu-presence.ts'

// Execute the actual route's presence branch without loading database adapters.
const source=fs.readFileSync(new URL('./mu-game.server.ts',import.meta.url),'utf8')
const branch=source.slice(source.indexOf('  const headers = new Headers'),source.indexOf("  if (path === 'heroes')")).replace('(status: number)','(status)')
const serve=new Function('hunts','muPresence',`return async (request,path)=>{${branch}return new Response(null,{status:404})}`)(new Map([['a',{scope:'account'}],['b',{scope:'account'}],['g',{scope:'guest'}]]),new MuPresence())
const visitor='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
function req(key='a',scope='account',origin='https://example.test',body=JSON.stringify({visitor})){
 return new Request('https://example.test/api/mu/presence',{method:'POST',headers:{origin,'content-type':'application/json','x-mu-hunt':key,'x-mu-account':scope},body})
}
test('MU online route counts both realms once per account, plus guests',async()=>{
 assert.equal((await (await serve(req(),'presence')).json()).online,1)
 assert.equal((await (await serve(req('b'),'presence')).json()).online,1)
 assert.equal((await (await serve(req('g','guest'),'presence')).json()).online,2)
})
test('MU online route rejects missing game sessions, wrong origin/account, malformed payload and GET',async()=>{
 assert.equal((await serve(req('missing'),'presence')).status,403)
 assert.equal((await serve(req('a','guest'),'presence')).status,403)
 assert.equal((await serve(req('a','account','https://other.test'),'presence')).status,403)
 assert.equal((await serve(req('a','account','https://example.test','{}'),'presence')).status,400)
 assert.equal((await serve(new Request('https://example.test/api/mu/presence'),'presence')).status,405)
})
