import test from 'node:test'
import assert from 'node:assert/strict'
import { runWithMemberDatabase,directMemberDatabaseUrl } from './coin-game-database.server.ts'
import { hourlyApiResponse } from './hourly-api-cache.server.ts'

test('cjddzsp account and live settlement use the coin database, unrelated reads keep their scope',async()=>{
 const config={COIN_GAMES_SUPABASE_DIRECT:'1',SUPABASE_DATABASE_URL:'postgres://fixture'}
 const requests=[new Request('https://test.local/api/raiden?game=cjddzsp&account=1'),...['deposit','cashout'].map(action=>new Request('https://test.local/api/raiden?game=cjddzsp',{method:'POST',body:JSON.stringify({action})})),new Request('https://test.local/api/local-coin-settlement',{method:'POST',body:'{"game":"cjddzsp"}'})]
 for(const request of requests)assert.equal(await runWithMemberDatabase(request,()=>directMemberDatabaseUrl(config)),config.SUPABASE_DATABASE_URL)
 assert.equal(await runWithMemberDatabase(new Request('https://test.local/api/raiden?game=cjddzsp&visits=1'),()=>directMemberDatabaseUrl(config)),undefined)
 assert.equal(directMemberDatabaseUrl(config),undefined)
})
test('cjddzsp account reuses hourly snapshots, manual refresh and confirmed settlement update immediately',async()=>{
 const cookie='ucg999_member=cjddzsp-cache-'+crypto.randomUUID();let calls=0,balance=100
 const read=async(force=false)=>hourlyApiResponse(new Request('https://test.local/api/raiden?game=cjddzsp&account=1'+(force?'&refresh=1':''),{headers:{cookie}}),async()=>{calls++;return Response.json({member:{id:'a',coinBalance:balance}})})
 await Promise.all([read(),read()]);assert.equal(calls,1)
 balance=90;await read();assert.equal(calls,1)
 assert.equal((await(await read(true)).json()).member.coinBalance,90);assert.equal(calls,2)
 const transaction=(ok:boolean)=>hourlyApiResponse(new Request('https://test.local/api/local-coin-settlement',{method:'POST',headers:{cookie},body:'{"game":"cjddzsp","delta":-7}'}),async()=>Response.json(ok?{balance:83}:{error:'retry'},{status:ok?200:409}))
 await transaction(false);await read();assert.equal(calls,2)
 balance=83;await transaction(true);assert.equal((await(await read()).json()).member.coinBalance,83);assert.equal(calls,3)
 const other=await hourlyApiResponse(new Request('https://test.local/api/raiden?game=cjddzsp&account=1',{headers:{cookie:cookie+'-other'}}),async()=>Response.json({member:null}));assert.equal((await other.json()).member,null)
})
