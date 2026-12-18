import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

function instance() {
 const context = vm.createContext({TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,DataView})
 for(const name of ['offline-config.js','offline-game-engine.js'])vm.runInContext(fs.readFileSync('public/135/'+name,'utf8'),context)
 const core=context.__PG_ENGINE_CORE__,config=context.__PG_OFFLINE_CONFIG__
 assert.equal(config.engine,'wild-bounty-showdown')
 assert.equal(config.initialBalance,0)
 const wallet=core.createWallet(10000)
 wallet.setState({balance:10000,enforceFunds:true,wholeUnits:false})
 return {wallet,p:core.protobuf,engine:context.__PG_OFFLINE_ENGINE_MODULE__.createOfflineGameEngine({...config.engineOptions,wallet})}
}
for(const bet of [1,2,5,10,20,50,80,100])test('赏金对决投注 '+bet+' 只扣实际档位且连消/免费旋转不重复扣款',()=>{
 for(const outcome of ['lose','win','cascade','free']){
  const {wallet,p,engine}=instance();engine.setTestOutcome(outcome)
  let count=0,debits=0,debitTotal=0,creditTotal=0,id='0'
  do{
   const result=Buffer.from(engine.spin({plainBytes:p.concat([p.textField(5,id),p.doubleField(21,1),p.varintField(22,bet)])}))
   const size=p.readVarint(result,1);id=result.toString('utf8',size.next,size.next+Number(size.value))
   for(const change of wallet.drainChanges()){
    assert.ok(Number.isFinite(change.amount)&&change.amount>=0)
    if(change.type==='debit'){debits++;debitTotal+=change.amount}else creditTotal+=change.amount
   }
   assert.ok(++count<1000)
  }while(engine.snapshot().roundActive)
  assert.equal(debits,1);assert.equal(debitTotal,bet)
  assert.ok(Math.abs(wallet.getBalance()-(10000-debitTotal+creditTotal))<0.00001)
  if(['free','retrigger'].includes(outcome))assert.ok(count>=5)
 }
})
test('赏金对决拒绝无效档位并保留余额',()=>{
 for(const bet of [0,3,101,200]){
  const {wallet,p,engine}=instance()
  assert.throws(()=>engine.spin({plainBytes:p.concat([p.doubleField(21,1),p.varintField(22,bet)])}))
  assert.equal(wallet.getBalance(),10000)
 }
})
test('赏金对决钱包与一代隔离且弃置钱包支持补退',()=>{
 const wallet=fs.readFileSync('public/wild-bounty-showdown/wallet.js','utf8')
 assert.match(wallet,/wildbountyshowdown-wallet-v1/)
 assert.doesNotMatch(wallet,/'mahjongways-wallet-v1'/)
 assert.match(fs.readFileSync('src/lib/automatic-game-refunds.ts','utf8'),/'wildbountyshowdown'/)
 assert.match(wallet,/UcgCoinTrial\.consume\('wildbountyshowdown'\)/)
})
