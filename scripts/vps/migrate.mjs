import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { COIN_PLAYTIME_SCHEMA } from '../../src/lib/coin-playtime-rankings.server.ts'
if(process.env.VPS_ENV==='production')throw Error('Test schema bootstrap is forbidden in production; use a verified D1 snapshot')
const file=path.resolve(process.env.TEST_DB_PATH||'data/test.sqlite');fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});const db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS vps_migrations(name TEXT PRIMARY KEY);')
const files=fs.readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort().map(f=>'migrations/'+f).concat(['scripts/sql/member-share-initialize.sql','scripts/sql/member-visitor-initialize.sql','scripts/sql/d1-visitor-activity.sql','scripts/sql/d1-coin-history-summary.sql'])
for(const file of files){if(db.prepare('SELECT name FROM vps_migrations WHERE name=?').get(file))continue;db.exec('BEGIN');try{db.exec(fs.readFileSync(file,'utf8'));db.prepare('INSERT INTO vps_migrations VALUES(?)').run(file);db.exec('COMMIT');console.log('Applied',file)}catch(e){db.exec('ROLLBACK');throw new Error(file+': '+e.message)}}
// This isolated SQLite environment does not receive Supabase's pre-provisioned
// member tables. Initialize the shared schema without executing award settlement.
db.exec('BEGIN');try{for(const sql of COIN_PLAYTIME_SCHEMA)db.exec(sql);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
db.close()
