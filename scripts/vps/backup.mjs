import fs from 'node:fs'
import path from 'node:path'
import {DatabaseSync,backup} from 'node:sqlite'
import {createGzip} from 'node:zlib'
import {createHash} from 'node:crypto'
import {pipeline} from 'node:stream/promises'
import {spawn} from 'node:child_process'
if(process.env.VPS_ENV!=='production'||!process.env.SUPABASE_DATABASE_URL||!process.env.VPS_LEADERBOARD_DB_PATH)throw Error('Production backup configuration missing')
const directory='/var/backups/ggemu-production'
fs.mkdirSync(directory,{recursive:true,mode:0o700})
const stamp=new Date(Date.now()+8*3600000).toISOString().slice(0,19).replace(/[-:]/g,'')
const base=path.join(directory,'ggemu-'+stamp),temporary=base+'.sqlite',compressed=temporary+'.gz',pgFile=base+'.pgdump'
const source=new DatabaseSync(process.env.VPS_LEADERBOARD_DB_PATH,{readOnly:true})
try{await backup(source,temporary)}finally{source.close()}
fs.chmodSync(temporary,0o600)
const check=new DatabaseSync(temporary,{readOnly:true})
try{if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('SQLite backup integrity failed')}finally{check.close()}
await pipeline(fs.createReadStream(temporary),createGzip(),fs.createWriteStream(compressed,{flags:'wx',mode:0o600}))
fs.unlinkSync(temporary)
const url=new URL(process.env.SUPABASE_DATABASE_URL),output=fs.openSync(pgFile,'wx',0o600)
const child=spawn('pg_dump',['--format=custom','--enable-row-security','--schema=public','--no-owner','--no-privileges'],{env:{...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGDATABASE:url.pathname.slice(1),PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGSSLMODE:'require'},stdio:['ignore',output,'inherit']})
const exit=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve)})
fs.closeSync(output);if(exit!==0)throw Error('PostgreSQL backup failed: '+exit)
async function digest(file){const hash=createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);return hash.digest('hex')}
const manifest={at:new Date().toISOString(),version:JSON.parse(fs.readFileSync('package.json','utf8')).version,sqlite:{file:path.basename(compressed),bytes:fs.statSync(compressed).size,sha256:await digest(compressed)},postgres:{file:path.basename(pgFile),bytes:fs.statSync(pgFile).size,sha256:await digest(pgFile)}}
fs.writeFileSync(base+'.manifest.json',JSON.stringify(manifest,null,2),{mode:0o600})
const cutoff=Date.now()-7*86400000
for(const name of fs.readdirSync(directory)){
 if(!/^ggemu-\d{8}T\d{6}(?:\.sqlite(?:\.gz)?|\.pgdump|\.manifest\.json)$/.test(name))continue
 const file=path.join(directory,name),info=fs.lstatSync(file)
 if(info.isFile()&&info.mtimeMs<cutoff)fs.unlinkSync(file)
}
console.log(JSON.stringify({backupComplete:true,at:manifest.at,sqliteBytes:manifest.sqlite.bytes,postgresBytes:manifest.postgres.bytes,retentionDays:7}))
