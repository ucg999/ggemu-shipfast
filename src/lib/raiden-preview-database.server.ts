import type { DatabaseSync } from 'node:sqlite'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'

export function migratePreviewMemberColumns(sqlite:DatabaseSync) {
 const columns=new Set((sqlite.prepare('PRAGMA table_info(members)').all() as {name:string}[]).map(row=>row.name))
 if(!columns.has('is_vip'))sqlite.exec('ALTER TABLE members ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0')
 if(!columns.has('coin_balance'))sqlite.exec('ALTER TABLE members ADD COLUMN coin_balance INTEGER NOT NULL DEFAULT 1000')
 if(!columns.has('updated_at')){
  sqlite.exec('BEGIN')
  try{
   // These receipts could not apply their balance update while this column was absent.
   sqlite.exec("DELETE FROM member_coin_transactions WHERE idempotency_key LIKE 'local-coin-exit:%' AND reason LIKE 'local_coin_exit:%'")
   sqlite.exec('ALTER TABLE members ADD COLUMN updated_at TEXT')
   sqlite.exec('COMMIT')
  }catch(error){sqlite.exec('ROLLBACK');throw error}
 }
}

export function previewDatabase(sqlite:DatabaseSync):DatabaseLike {
 function prepare(sql:string,values:unknown[]=[]):DatabaseStatement{return {
  bind:(...args)=>prepare(sql,args),
  first:async<T>()=>(sqlite.prepare(sql).get(...values as never[]) as T)??null,
  all:async<T>()=>({results:sqlite.prepare(sql).all(...values as never[]) as T[]}),
  run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(sql).run(...values as never[]).changes)}}),
 }}
 const batch=async(statements:DatabaseStatement[])=>{const results=[];for(const statement of statements)results.push(await statement.run());return results}
 const transactionDb:DatabaseLike={prepare,batch}
 let tail:Promise<unknown>=Promise.resolve()
 function transaction<T>(operation:(db:DatabaseLike)=>Promise<T>):Promise<T>{
  const result=tail.then(async()=>{sqlite.exec('BEGIN');try{const value=await operation(transactionDb);sqlite.exec('COMMIT');return value}catch(error){sqlite.exec('ROLLBACK');throw error}})
  tail=result.catch(()=>{});return result
 }
 return {prepare,batch:statements=>transaction(()=>batch(statements)),transaction}
}
