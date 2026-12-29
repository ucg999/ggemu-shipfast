const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript')
const source=fs.readFileSync('src/lib/mu-vip.server.ts','utf8')
const sandbox={exports:{},require:id=>id==='./member-coin-limits.ts'?require('../src/lib/member-coin-limits.ts'):{},crypto:globalThis.crypto,TextEncoder,TextDecoder,Uint8Array,DataView,atob,btoa}
vm.runInNewContext(ts.transpileModule(source+'\nexport {checkDebit}',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,sandbox)
const check=sandbox.exports.checkDebit
async function seal(files){
 const enc=new TextEncoder(),base=await crypto.subtle.importKey('raw',enc.encode('MU_ONLINE_SOLO_CLASSIC_097K_WASM_VAULT_KEY'),'PBKDF2',false,['deriveKey'])
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode('MU_SOLO_SALT097K'),iterations:10000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt'])
 const iv=crypto.getRandomValues(new Uint8Array(12)),payload=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(files)))
 return JSON.stringify({magic:'MUSAV1',algorithm:'AES-GCM-256',iv:Buffer.from(iv).toString('base64'),payload:Buffer.from(payload).toString('base64')})
}
async function fixture(size,opts={}){
 const bytes=Buffer.alloc(size);bytes.write('Hero',19);if(size>=1336)bytes.writeUInt32LE(opts.count??20,opts.action==='life'?1328:1332)
 if(size===1472)bytes.fill(7,1336)
 const after=Buffer.from(bytes);if(size>=1336)after.writeUInt32LE(opts.remaining??17,opts.action==='life'?1328:1332)
 if(opts.tamper)after[opts.tamper]^=1
 const beforeFiles={'char_Hero.dat':bytes.toString('base64'),'other.dat':'YWJj'},afterFiles={...beforeFiles,'char_Hero.dat':after.toString('base64')}
 if(opts.other)afterFiles['other.dat']='ZA=='
 return {role:opts.role??'Hero',action:opts.action||'creation',qty:opts.qty??3,before:await seal(beforeFiles),after:await seal(afterFiles)}
}
for(const size of [1336,1472,1492,1540,1576,1604,1632,1652,4856,4860])test('accepts exact three-gem debit in '+size+' byte save',async()=>check(await fixture(size)))
for(const size of [1335,1340,1473])test('rejects unknown save length '+size,async()=>assert.rejects(check(await fixture(size))))
for(const [label,opts] of Object.entries({insufficient:{count:2,remaining:0},wrongDebit:{remaining:18},characterChange:{tamper:100},questChange:{tamper:1400},otherFile:{other:true},wrongRole:{role:'Other'}}))test('rejects '+label,async()=>assert.rejects(check(await fixture(1472,opts))))
test('rejects damaged encrypted save',async()=>{const body=await fixture(1472);body.after='{}';await assert.rejects(check(body))})

test('VIP2 life and VIP3 creation amounts, shared daily cap and retries',async()=>{
 const {DatabaseSync}=require('node:sqlite'),sql=new DatabaseSync(':memory:')
 sql.exec("CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));INSERT INTO members(id,coin_balance) VALUES('a',0),('b',0)")
 const db={prepare(q){const st=sql.prepare(q);let a=[];return{bind(...v){a=v;return this},async first(){return st.get(...a)},async run(){return{meta:{changes:st.run(...a).changes}}}}}},coins={...db,async transaction(fn){sql.exec('BEGIN');try{let r=await fn(db);sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}}
 // Initialize this database using a fresh module instance.
 const box={...sandbox,exports:{}}
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,box)
 await box.exports.initMu(db)
 for(const [id,tier,action,amount] of [['a',2,'life',1000],['b',3,'creation',10000]]){
  sql.prepare('INSERT INTO mu_vip_codes(digest,tier,owner,expires) VALUES(?,?,?,?)').run(id,tier,id,Date.now()+86400000)
  const body={...await fixture(1472,{action,qty:1,remaining:19}),requestId:crypto.randomUUID(),day:box.exports.muDay(Date.now())}
  const user={scope:id,id};await box.exports.muAction(db,coins,user,body);await box.exports.muAction(db,coins,user,body)
  assert.equal(sql.prepare('SELECT coin_balance FROM members WHERE id=?').get(id).coin_balance,amount)
  await assert.rejects(box.exports.muAction(db,coins,user,{...body,requestId:crypto.randomUUID()}),/已经兑换/)
 }
 sql.prepare("UPDATE mu_vip_codes SET tier=3 WHERE owner='a'").run()
 const changed={...await fixture(1472,{action:'creation',qty:1,remaining:19}),requestId:crypto.randomUUID(),day:box.exports.muDay(Date.now())}
 await assert.rejects(box.exports.muAction(db,coins,{scope:'a',id:'a'},changed),/已经兑换/)
 sql.exec("DELETE FROM member_coin_transactions;UPDATE mu_vip_codes SET tier=2 WHERE owner='a'")
 await assert.rejects(box.exports.muAction(db,coins,{scope:'a',id:'a'},changed),/VIP等级/)
 const tooMany={...await fixture(1472,{action:'life'}),requestId:crypto.randomUUID(),day:changed.day}
 await assert.rejects(box.exports.muAction(db,coins,{scope:'a',id:'a'},tooMany),/最多 1/)
 sql.close()
})

test('shared gem debit affects only the requested gem in the account bank',async()=>{
 for(const [action,offset] of [['life',12],['creation',16]]){
  const bytes=Buffer.alloc(1492);bytes.write('Hero',19);bytes[1472]=19
  const bank=Buffer.alloc(20);bank.writeUInt32LE(120001,offset)
  const files={'char_Hero.dat':bytes.toString('base64'),'gems.dat':bank.toString('base64')}
  const body={role:'Hero',action,qty:1,before:await seal(files)}
  bank.writeUInt32LE(120000,offset)
  const after=()=>seal({...files,'gems.dat':bank.toString('base64')})
  await check({...body,after:await after()})
  bank[0]++
  await assert.rejects(check({...body,after:await after()}))
 }
})

test('pet extension is preserved during gem debit',async()=>assert.rejects(check(await fixture(1604,{tamper:1492}))))
test('Gengar extension is preserved during gem debit',async()=>assert.rejects(check(await fixture(1652,{tamper:1632}))))
test('Pikachu backpacks are preserved during gem debit',async()=>assert.rejects(check(await fixture(4856,{tamper:1700}))))
test('golden summon unlocks are preserved during gem debit',async()=>assert.rejects(check(await fixture(4860,{tamper:4856}))))
