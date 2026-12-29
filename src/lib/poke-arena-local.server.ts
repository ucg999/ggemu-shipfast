import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import type { SQLInputValue } from 'node:sqlite'
import type { DatabaseLike,DatabaseResult,DatabaseStatement } from './postgres-d1.server'
import { POKE_SCHEMA } from './poke-arena-store.ts'
const sqlite=new DatabaseSync(fileURLToPath(new URL('../../tmp/poke-arena-preview.sqlite',import.meta.url)))
sqlite.exec(`CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY,coin_balance INTEGER NOT NULL,updated_at TEXT);
CREATE TABLE IF NOT EXISTS member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));
INSERT OR IGNORE INTO members(id,coin_balance,updated_at) VALUES('local-owner-00001',1000,NULL);`)
if (!sqlite.prepare('PRAGMA table_info(members)').all().some(row => row.name === 'is_vip')) {
  sqlite.exec('ALTER TABLE members ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0')
}
for(const query of POKE_SCHEMA)sqlite.exec(query)
type LocalStatement=DatabaseStatement&{execute:()=>DatabaseResult}
function statement(query:string,values:SQLInputValue[]=[]):LocalStatement{
  const execute=():DatabaseResult=>({success:true,meta:{changes:Number(sqlite.prepare(query).run(...values).changes)}})
  return{execute,bind:(...args)=>statement(query,args as SQLInputValue[]),first:async<T>()=>(sqlite.prepare(query).get(...values) as T)??null,all:async<T>()=>({results:sqlite.prepare(query).all(...values) as T[]}),run:async()=>execute()}
}
const db:DatabaseLike={prepare:statement,batch:async statements=>{sqlite.exec('BEGIN');try{const results=statements.map(s=>(s as LocalStatement).execute());sqlite.exec('COMMIT');return results}catch(error){sqlite.exec('ROLLBACK');throw error}}}
export const localPokeStores={game:db,wallet:db}
