import fs from 'node:fs'
import {managedSchemaNoop} from '../../src/lib/vps-managed-schema.ts'
import {COIN_PLAYTIME_SCHEMA} from '../../src/lib/coin-playtime-rankings.server.ts'
import {MEMBER_PLAYTIME_SCHEMA} from '../../src/lib/member-playtime.server.ts'
import {JACKPOT_SCHEMA} from '../../src/lib/coin-jackpot.server.ts'
import {POKER_COIN_SCHEMA,POKER_COIN_PRIVATE_TABLES} from '../../src/lib/poker-coin-store.ts'
const modulePath='/srv/ggemu-test/app/node_modules/postgres/src/index.js'
const {default:postgres}=await import(modulePath)
const {url}=JSON.parse(fs.readFileSync('/root/vps-production-db.private.json','utf8'))
const sql=postgres(url,{ssl:'require',max:1,prepare:false,fetch_types:false,connect_timeout:12})
const checks=[...COIN_PLAYTIME_SCHEMA,...MEMBER_PLAYTIME_SCHEMA,...JACKPOT_SCHEMA,...POKER_COIN_SCHEMA].filter(s=>/^CREATE\b/.test(s.trim()))
checks.push(
 'CREATE TABLE IF NOT EXISTS member_password_reset_codes(member_id TEXT PRIMARY KEY,code_hash TEXT NOT NULL,expires_at BIGINT NOT NULL)',
 ...['created_at_ms','visited_at_ms','claimed_at_ms'].map(c=>`ALTER TABLE homepage_share_links ALTER COLUMN ${c} TYPE BIGINT`),
 'CREATE INDEX IF NOT EXISTS idx_homepage_share_owner_day ON homepage_share_links(owner_hash, share_day)',
 'CREATE INDEX IF NOT EXISTS idx_homepage_share_created_at ON homepage_share_links(created_at_ms)',
 'ALTER TABLE member_registration_emails ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0',
 'ALTER TABLE member_recovery_emails ADD COLUMN IF NOT EXISTS pending_attempts INTEGER NOT NULL DEFAULT 0',
 ...['homepage_share_links','member_registration_emails','member_recovery_emails',...POKER_COIN_PRIVATE_TABLES].map(t=>`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`),
 ...['credit_coins BIGINT NOT NULL DEFAULT 0','credit_enabled INTEGER NOT NULL DEFAULT 0','return_to_browser INTEGER NOT NULL DEFAULT 0','offline_visit_id TEXT','visit_net_coins BIGINT NOT NULL DEFAULT 0'].map(c=>'ALTER TABLE poker_king_sessions ADD COLUMN IF NOT EXISTS '+c)
)
try{
 const missing=[]
 await sql.begin('read only',async tx=>{for(const statement of checks){try{await managedSchemaNoop(tx,statement)}catch(e){missing.push(statement)}}})
 fs.writeFileSync('/root/vps-schema-required.sql','BEGIN;\n'+missing.map(s=>s.trim().replace(/;$/,'')+';').join('\n')+'\nCOMMIT;\n',{mode:0o600})
 fs.writeFileSync('/root/vps-schema-audit.json',JSON.stringify({checks:checks.length,missing},null,2),{mode:0o600})
 console.log(JSON.stringify({checks:checks.length,missing}))
}finally{await sql.end({timeout:3})}
