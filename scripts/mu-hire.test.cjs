const {test}=require('node:test'),assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite')
const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm')
test('MU hire exclusivity, lock, timed delivery, expiry and save isolation',async()=>{
 const sql=new DatabaseSync(':memory:')
 const db={prepare(q){let a=[];const p=sql.prepare(q);return {bind(...args){a=args;return this},run(){return {meta:p.run(...a)}},first(){return p.get(...a)},all(){return {results:p.all(...a)}}}},transaction:f=>f(db)}
 let now=Date.now()
 const ctx={exports:{},require:()=>({VipError:Error}),crypto,Date:{now:()=>now},atob,btoa}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/mu-hire.server.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,ctx)
 const api=(owner,op,options={})=>ctx.exports.hireAction(db,owner,{role:'Test',realm:'pocket',op,...options})
 const bytes=Buffer.alloc(4860);bytes[30]=100;bytes[32]=16;bytes[208]=35
 await api('a','publish',{actor:bytes.toString('base64'),title:'测试',portrait:'data:image/jpeg;base64,/9j/AA=='})
 const {rows:[{id}]}=await api('b','list')
 assert.equal((await api('a','locks')).locks.length,1)
 await assert.rejects(api('a','reserve',{id}))
 await assert.rejects(api('a','reserve',{id,role:'Alt'}))
 assert.equal((await api('a','list',{role:'Alt'})).rows[0].mine,true)
 const r=await api('b','reserve',{id}),lease={id,token:r.token}
 assert.equal(Buffer.from(r.actor,'base64')[208],255)
 await assert.rejects(api('c','reserve',{id}))
 await assert.rejects(api('a','remove'))
 await api('b','start',lease)
 await api('b','pulse',{...lease,growth:{level:101,xp:63753420}})
 await api('b','pulse',{...lease,growth:{level:100,xp:63753419}})
 assert.equal((await api('a','list')).rows[0].level,101)
 assert.equal((await api('a','locks')).growth[0].xp,63753420)
 for(let i=1;i<=10;i++){now+=60000;await api('b','pulse',lease);if(i<10)assert.ok(!(await api('a','inbox')).id)}
 await api('b','pulse',lease)
 const gift=await api('a','inbox')
 assert.ok([13,14].includes(gift.gem))
 assert.ok(!(await api('a','inbox')).id)
 now+=62000
 const retry=await api('a','inbox')
 assert.equal(retry.id,gift.id)
 await api('a','ack',retry)
 assert.ok(!(await api('a','inbox')).id)
 now+=130000
 await assert.rejects(api('b','pulse',lease))
 await api('a','remove')
 assert.equal((await api('a','locks')).growth[0].level,101)
 assert.equal((await api('a','locks')).locks.length,0)
})


test('Raid role locks, same-account exclusion, relocation and escrow conservation',async()=>{
 const sql=new DatabaseSync(':memory:')
 const db={prepare(q){let a=[];const p=sql.prepare(q);return {bind(...args){a=args;return this},run(){return {meta:p.run(...a)}},first(){return p.get(...a)},all(){return {results:p.all(...a)}}}},transaction:f=>f(db)}
 let now=Date.now()
 const ctx={exports:{},require:()=>({VipError:Error}),crypto,Date:{now:()=>now},atob,btoa}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/mu-hire.server.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,ctx)
 const api=(owner,op,options={})=>ctx.exports.hireAction(db,owner,{role:'Test',realm:'pocket',op,...options})
 const bytes=Buffer.alloc(4860);bytes[30]=100;bytes[32]=16;bytes[208]=35

 const order={actor:bytes.toString('base64'),title:'派出',dispatch:crypto.randomUUID()}
 await api('a','raidSend',order)
 await api('a','raidSend',order)
 await api('a','raidSend',{...order,dispatch:crypto.randomUUID(),role:'Alt'})
 assert.equal((await api('a','raidStatus')).raids.length,2)
 assert.equal((await api('a','locks')).locks.length,2)
 await assert.rejects(api('a','raidSend',{...order,dispatch:crypto.randomUUID(),role:'Alt'}))
 await api('a','raidRecall',{role:'Alt'})
 assert.equal((await api('a','locks')).locks.length,1)
 await assert.rejects(api('a','publish',{...order,portrait:'data:image/jpeg;base64,/9j/AA=='}))
 await assert.rejects(api('a','remove'))
 assert.equal((await api('a','locks')).locks[0].raid,true)
 assert.equal((await api('b','list')).rows.length,0)
 const status=async()=>(await api('a','raidStatus')).raids[0]||{}
 const first=await status()
 const world=async owner=>(await api(owner,'raidWorld',{map:(await status()).map})).world[0]
 assert.equal(await world('a'),undefined)
 now+=3600000
 assert.notEqual((await status()).map,first.map)
 const ticket=await world('b')
 await api('b','raidLoss',{...ticket,gems:[13,14,13,14,13]})
 await api('b','raidLoss',{...ticket,gems:[13,14,13,14,13]})
 assert.equal((await status()).bless,13)
 assert.equal((await status()).soul,12)
 await assert.rejects(api('b','raidLoss',{...await world('b'),gems:[13,13,13,13,13,13]}))
 await assert.rejects(api('b','raidLoss',{...await world('b'),gems:[]}))
 let total=0
 while((await status()).role){
  const old=await status(),one=await world('b'),two=await world('c')
  const win=await api('b','raidWin',one)
  assert.deepEqual(await api('b','raidWin',one),win)
  total+=win.bless+win.soul
  assert.ok(win.bless+win.soul>=3&&win.bless+win.soul<=5)
  await assert.rejects(api('c','raidWin',two))
  if((await status()).role)assert.notEqual((await status()).map,old.map)
 }
 assert.equal((await api('a','locks')).locks.length,0)
 assert.equal(sql.prepare('SELECT count(*) n FROM mu_hire_rewards').get().n,45)
 assert.ok(total>=23)
 await api('a','raidSend',{...order,dispatch:crypto.randomUUID()})
 await api('a','raidRecall')
 assert.equal(sql.prepare('SELECT count(*) n FROM mu_hire_rewards').get().n,65)
})
