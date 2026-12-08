import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
const [sqlFile,manifestFile,target]=process.argv.slice(2)
if(!target||fs.existsSync(target))throw Error('Provide SQL, manifest and a new staging database path; existing databases are never overwritten')
const bytes=fs.readFileSync(sqlFile),manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'))
if(manifest.database!=='eda33bf8-c72e-418b-bf78-5f307171f286'||manifest.sha256!==createHash('sha256').update(bytes).digest('hex'))throw Error('D1 snapshot identity/hash mismatch')
const db=new DatabaseSync(target)
try{
 db.exec('PRAGMA journal_mode=MEMORY; PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE;')
 db.exec(bytes.toString('utf8'))
 db.exec('COMMIT; PRAGMA foreign_keys=ON;')
 if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Imported database integrity failed')
 const foreignKeys=db.prepare('PRAGMA foreign_key_check').all();if(foreignKeys.length)throw Error('Imported foreign-key check failed')
 const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all()
 const counts=Object.fromEntries(tables.map(({name})=>[name,db.prepare('SELECT count(*) AS n FROM "'+name.replaceAll('"','""')+'"').get().n]))
 if(!tables.some(t=>t.name==='leaderboard_scores')||!tables.some(t=>t.name==='poke_arena_profiles'))throw Error('Required production D1 tables missing')
 db.exec('CREATE TABLE vps_import_manifest(source_database TEXT NOT NULL,source_sha256 TEXT NOT NULL,verified INTEGER NOT NULL,final_cutover_snapshot INTEGER NOT NULL,imported_at TEXT NOT NULL)')
 db.prepare('INSERT INTO vps_import_manifest VALUES(?,?,1,?,?)').run(manifest.database,manifest.sha256,Number(manifest.finalCutoverSnapshot===true),new Date().toISOString())
 fs.chmodSync(target,0o600)
 fs.writeFileSync(target+'.verification.json',JSON.stringify({sourceSha256:manifest.sha256,integrity:'ok',foreignKeys:'ok',finalCutoverSnapshot:manifest.finalCutoverSnapshot===true,counts},null,2),{mode:0o600})
 console.log(JSON.stringify({imported:true,tableCount:tables.length,integrity:'ok',finalCutoverSnapshot:manifest.finalCutoverSnapshot===true}))
}finally{db.close()}
