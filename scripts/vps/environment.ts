import { DatabaseSync } from 'node:sqlite'
import { AsyncLocalStorage } from 'node:async_hooks'
import { mkdirSync,existsSync } from 'node:fs'
import { dirname,resolve } from 'node:path'
import { productionConfig } from './production-config.mjs'
const production=productionConfig(process.env)
const filename=resolve(production?.VPS_LEADERBOARD_DB_PATH||process.env.TEST_DB_PATH||'data/test.sqlite')
if(production&&!existsSync(filename))throw Error('Verified production D1 snapshot is missing')
mkdirSync(dirname(filename),{recursive:true,mode:0o700})
const sqlite=new DatabaseSync(filename)
if(production){
 const manifest=sqlite.prepare('SELECT source_database,verified,final_cutover_snapshot FROM vps_import_manifest LIMIT 1').get()
 if(manifest?.source_database!=='eda33bf8-c72e-418b-bf78-5f307171f286'||manifest?.verified!==1)throw Error('Production D1 import is not verified')
 if(process.env.VPS_READ_ONLY!=='1'&&manifest.final_cutover_snapshot!==1)throw Error('Final cutover snapshot is required before enabling production writes')
}
sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
const scope=new AsyncLocalStorage<boolean>();let tail:Promise<unknown>=Promise.resolve()
function serialized<T>(fn:()=>T|Promise<T>):Promise<T>{if(scope.getStore())return Promise.resolve().then(fn);const result=tail.then(()=>scope.run(true,fn));tail=result.catch(()=>{});return result}
function execute(sql:string, values:unknown[]) {
 const addition=sql.match(/^ALTER TABLE\s+(\w+)\s+ADD COLUMN IF NOT EXISTS\s+(\w+)\s+([\s\S]+)$/i)
 if(addition){const [,table,column,definition]=addition;const columns=sqlite.prepare(`PRAGMA table_info(${table})`).all();if(columns.some(row=>row.name===column))return {changes:0,lastInsertRowid:0};sql=`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`}
 // SQLite has no external SQL API; routes and private file permissions enforce access.
 if(/^ALTER TABLE \w+ ENABLE ROW LEVEL SECURITY$/i.test(sql.trim()))return {changes:0,lastInsertRowid:0}
 const statement=sqlite.prepare(sql)
 if(statement.columns().length){
  const results=statement.all(...values as any[])
  const meta=sqlite.prepare('SELECT changes() AS changes,last_insert_rowid() AS lastInsertRowid').get()!
  return {changes:/^\s*(?:SELECT|PRAGMA|EXPLAIN)\b/i.test(sql)?0:Number(meta.changes),lastInsertRowid:Number(meta.lastInsertRowid),results}
 }
 return statement.run(...values as any[])
}
function prepare(source:string,values:unknown[]=[]):any {
 const sql=source.replace(/\s+FOR UPDATE\b/gi,'').replace(/\bILIKE\b/gi,'LIKE')
 return {bind:(...v:unknown[])=>prepare(source,v),first:()=>serialized(()=>sqlite.prepare(sql).get(...values as any[])||null),all:()=>serialized(()=>({results:sqlite.prepare(sql).all(...values as any[])})),run:()=>serialized(()=>{const r=execute(sql,values);return {success:true,meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)},...('results' in r?{results:r.results}:{})}})}
}
const db:any={dialect:'sqlite',prepare,transaction:(fn:any)=>scope.getStore()?Promise.resolve(fn(db)):serialized(async()=>{sqlite.exec('BEGIN IMMEDIATE');try{const r=await fn(db);sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}})}
db.batch=(statements:any[])=>db.transaction(async()=>{const results=[];for(const s of statements)results.push(await s.run());return results})
// The cabinet queue uses the same serialized connection as the leaderboard.
if(production&&process.env.VPS_READ_ONLY!=='1'){
  db.cabinetWrite=(fn:(connection:DatabaseSync)=>unknown)=>serialized(()=>fn(sqlite))
}
function limiter(limit:number){const buckets=new Map<string,{at:number,count:number}>();return {async limit({key}:{key:string}){const now=Date.now();let row=buckets.get(key);if(!row||now-row.at>=60000){row={at:now,count:0};buckets.set(key,row)}if(buckets.size>10000)for(const[k,v]of buckets)if(now-v.at>=60000)buckets.delete(k);return {success:++row.count<=limit}}}}
export const env:any={...production,XYDN_ROM_KEY:process.env.XYDN_ROM_KEY,CJBQ_ROM_KEY:process.env.CJBQ_ROM_KEY,LEADERBOARD_DB:db,ROM_ACCESS_SECRET:process.env.ROM_ACCESS_SECRET,SITE_NAME:production?'怀旧游戏厅':'游戏历险记 · 测试站',GGEMU_REFCODE:process.env.GGEMU_REFCODE||'WeRQ4T',ROM_LOAD_LIMIT:limiter(20),API_IP_LIMIT:limiter(1200),API_READ_LIMIT:limiter(120),API_WRITE_LIMIT:limiter(720),AUTH_BURST_LIMIT:limiter(30)}
