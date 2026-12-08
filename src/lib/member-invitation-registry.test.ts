import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { ensureInvitationRegistry,invitationRegistrationStatement,findInvitationRegistration } from './member-invitation-registry.ts'
import type { DatabaseLike,DatabaseStatement } from './postgres-d1.server.ts'

function setup(){
 const sqlite=new DatabaseSync(':memory:')
 sqlite.exec('CREATE TABLE members(id TEXT PRIMARY KEY,display_name TEXT);CREATE TABLE codes(key TEXT PRIMARY KEY)')
 const prepare=(sql:string,values:unknown[]=[]):DatabaseStatement=>({
  bind:(...args:unknown[])=>prepare(sql,args),
  first:async<T>()=>(sqlite.prepare(sql).get(...values as never[]) as T)??null,
  all:async<T>()=>({results:sqlite.prepare(sql).all(...values as never[]) as T[]}),
  run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(sql).run(...values as never[]).changes)}}),
 })
 const db:DatabaseLike={prepare,batch:async statements=>{sqlite.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());sqlite.exec('COMMIT');return result}catch(error){sqlite.exec('ROLLBACK');throw error}}}
 return{db,sqlite}
}
const hash=async(code:string)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))).toString('hex')
test('new invitation registrations retain the exact member and player number after rename or reclamation',async()=>{
 const {db,sqlite}=setup();await ensureInvitationRegistry(db)
 sqlite.exec("INSERT INTO members VALUES('id-1','昵称')")
 await invitationRegistrationStatement(db,await hash('UCG-TEST-CODE'),'id-1','player123',123).run()
 let row=await findInvitationRegistration(db,'  ucg-test-code ')
 assert.equal(row?.player_number,123);assert.equal(row.username,'player123');assert.equal(row.member_id,'id-1');assert.ok(row.registered_at);assert.equal(row.account_exists,1)
 sqlite.exec("UPDATE members SET display_name='新昵称' WHERE id='id-1'")
 row=await findInvitationRegistration(db,'UCG-TEST-CODE');assert.equal(row?.display_name,'新昵称');assert.equal(row.player_number,123)
 sqlite.exec("DELETE FROM members WHERE id='id-1'")
 row=await findInvitationRegistration(db,'UCG-TEST-CODE');assert.equal(row?.account_exists,0);assert.equal(row.player_number,123)
 assert.equal(await findInvitationRegistration(db,'UNKNOWN'),null)
})
test('invitation consumption, account and registration history commit together or roll back together',async()=>{
 const {db,sqlite}=setup();await ensureInvitationRegistry(db)
 const register=(id:string,code:string,number:number)=>db.batch([
  db.prepare('INSERT INTO codes VALUES(?)').bind(code),
  db.prepare('INSERT INTO members VALUES(?,?)').bind(id,id),
  invitationRegistrationStatement(db,code,id,id,number),
 ])
 await register('first','hash-1',1)
 await assert.rejects(register('second','hash-1',2))
 await assert.rejects(register('first','hash-2',2))
 await assert.rejects(register('third','hash-3',0))
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM members').get()!.n,1)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM codes').get()!.n,1)
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM member_invitation_registrations').get()!.n,1)
})
