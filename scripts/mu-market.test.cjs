const {test}=require('node:test'),assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite')
const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm')
test('market expiration, role, capacity, wallet transfers, claim replay and sale exclusivity',async()=>{
 const sql=new DatabaseSync(':memory:')
 sql.exec("CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER DEFAULT 0);CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));INSERT INTO members(id,coin_balance) VALUES('a',0),('b',500),('c',0)")
 const db={prepare(q){let a=[];const p=sql.prepare(q);return {bind(...args){a=args;return this},run(){return {meta:p.run(...a)}},first(){return p.get(...a)},all(){return {results:p.all(...a)}}}},async transaction(f){sql.exec('BEGIN');try{const r=await f(db);sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}}
 let now=Date.now()
 const mods={}
 for(const name of ['mu-vip.server','mu-hire.server','mu-market.server']){
  const ctx={exports:{},require:id=>mods[id]||{coinLimit:()=>999999},crypto,Date:{now:()=>now},atob,btoa,process:{env:{}}}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/'+name+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,ctx)
  mods['./'+name]=ctx.exports
 }
 const api=(owner,op,options={})=>mods['./mu-market.server'].marketAction(db,owner,{role:'Hero',realm:'pocket',op,...options},JSON.parse)
 const action=mods['./mu-vip.server'].muAction
 await action(db,db,{id:'b',scope:'b'},{action:'pocketTransfer',realm:'pocket',amount:300,direction:'in',requestId:crypto.randomUUID()})
 const bytes=Buffer.alloc(4860);bytes.write('Hero',19);bytes[30]=100;bytes[32]=16;bytes.fill(255,88,848)
 const after=JSON.stringify({'char_Hero.dat':bytes.toString('base64')})
 const offer=(n,currency='coin')=>{
  bytes.set([205,0,1,0,0,0,n,128,0,14],208)
  return {title:'玩家甲',price:10,currency,slot:12,item:bytes.subarray(208,218).toString('base64'),id:crypto.randomUUID(),before:JSON.stringify({'char_Hero.dat':bytes.toString('base64')}),after}
 }
 const offers=Array.from({length:10},(_,n)=>offer(n+1,n===1?'soul':'coin'))
 for(const o of offers)await api('a','post',o)
 await assert.rejects(api('a','post',offer(11)))
 assert.equal((await api('a','stands')).stands.length,1)
 assert.equal((await api('b','browse')).rows.length,10)
 const buy={id:offers[0].id,token:crypto.randomUUID(),currency:'coin',price:10}
 await assert.rejects(api('a','buy',buy))
 await assert.rejects(api('c','buy',buy))
 // Simulate a process failure after wallet commit and before local delivery.
 sql.exec("CREATE TRIGGER fail_mail BEFORE INSERT ON mu_market_mail BEGIN SELECT RAISE(ABORT,'interrupt'); END")
 await assert.rejects(api('b','buy',buy),/interrupt/)
 assert.equal(sql.prepare('SELECT state FROM mu_market WHERE id=?').get(buy.id).state,'pending')
 await assert.rejects(api('a','cancel',{id:buy.id}))
 sql.exec('DROP TRIGGER fail_mail')
 assert.equal((await api('b','inbox')).mail.length,1)
 await api('b','buy',buy)
 await assert.rejects(api('c','buy',{...buy,token:crypto.randomUUID()}))
 const balance=id=>sql.prepare("SELECT SUM(CAST(substr(reason,1,12) AS BIGINT)) n FROM member_coin_transactions WHERE member_id=?").get(id).n
 assert.equal(balance('a'),10);assert.equal(balance('b'),290)
 const [mail]=(await api('b','inbox')).mail
 const claim={id:mail.id,token:crypto.randomUUID()}
 await api('b','claim',claim)
 await assert.rejects(api('b','claim',{...claim,token:crypto.randomUUID()}))
 await api('b','ack',claim)
 assert.equal((await api('b','claim',claim)).delivered,1)
 assert.equal((await api('b','inbox')).mail.length,0)
 const gems=n=>{const x=Buffer.alloc(20);x.writeUInt32LE(n,8);return JSON.stringify({'gems.dat':x.toString('base64')})}
 const pay={id:offers[1].id,price:10,currency:'soul',token:crypto.randomUUID(),before:gems(10),after:gems(0)}
 await assert.rejects(api('b','buy',{...pay,after:gems(1)}))
 await api('b','buy',pay)
 assert.equal((await api('a','inbox')).mail[0].amount,10)
 now+=6*86400000
 await api('a','post',offer(12))
 assert.equal((await api('a','browse')).rows.length,9)
 now+=86400000
 assert.equal((await api('a','browse')).rows.length,0)
 assert.equal((await api('a','inbox')).mail.length,10)
 assert.equal((await api('a','inbox')).mail.length,10)
})
