import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
test('repeat migration initializes time rankings without fabricating members or rewards',()=>{
 const file=join(mkdtempSync(join(tmpdir(),'vps-migration-')),'test.sqlite')
 for(let i=0;i<2;i++)execFileSync(process.execPath,['scripts/vps/migrate.mjs'],{env:{...process.env,TEST_DB_PATH:file},stdio:'pipe'})
 const db=new DatabaseSync(file)
 for(const table of ['members','coin_game_playtime_daily','coin_game_playtime_totals','coin_game_playtime_intervals','coin_game_playtime_settlements'])assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n,0)
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');db.close()
})
