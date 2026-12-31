import {returnMachine} from '/shared/machine-return.js'
import { awardLeft } from '/shared/award-left.js'
const shifts = awardLeft()
import {browserLock,readBrowser,writeBrowser,BALANCE_EVENT} from '/shared/jzcf-wallet-journal.js'
const $=id=>document.getElementById(id)
const storage='meirenxj-wasm-wallet-v1'
const dlg=$('settle'),ok=$('confirmPay'),info=$('info')
const sleep=n=>new Promise(r=>setTimeout(r,n))
let row=null,busy=false,timeout,quote,owned=false,sequence=0,blocked=false
function save(){
 if(row)localStorage.setItem(storage,JSON.stringify(row))
 else localStorage.removeItem(storage)
}
function message(text){
 $('notice').textContent=text;$('notice').hidden=false
 clearTimeout(timeout);timeout=setTimeout(()=>{timeout=null;balance()},3000)
}
function balance(){
 const coins=readBrowser()
 const hint='浏览币 '+coins+' · 单击投 1，双击投 '+Math.min(coins,1000)
 if(!timeout)$('notice').textContent=hint
 $('coin').title=hint
}
window.addEventListener(BALANCE_EVENT,balance)
window.addEventListener('storage',balance)
function idle(){
 return !Module.msaicheBooting&&Module.msaicheCredit>=0&&!Module.msaicheActive&&!Module.msaicheCollect&&!Module.msaicheWin&&!Module.msaichePaying&&!Module.msaicheBetTotal
}
window.meirenxjPlaying=()=>owned&&!blocked&&!!row&&!!Module.msaicheActive&&!document.hidden
let lastTurnover
window.bwCheckpoint=()=>{
 const turnover=Module.bwMeters?.[2]
 if(turnover!==lastTurnover){
  lastTurnover=turnover
  shifts.start()
 }
 if(shifts.observe(Module.msaicheWin,Module.msaicheCredit,!Module.msaicheActive && Module.msaicheCredit>=0)){
  if(['本次中奖已左移 2 次','请在中奖后左移'].includes($('notice').textContent)){clearTimeout(timeout);timeout=null;balance()}
 }
 if(!owned||!row||row.pending||blocked||Module.msaicheCredit<0)return
 const cash=Module.msaicheCredit
 if(row.cash!==cash){
  row.cash=cash
  try{save()}catch{blocked=true;message('保存失败，请保留页面并检查浏览器存储')}
 }
}
async function change(before,delta){
 const seq=++sequence
 Module.msaicheWalletHold=false
 Module.msaicheWalletCommand={id:row.id,seq,before,delta}
 const until=performance.now()+10000
 while(Module.msaicheWalletAck?.seq!==seq){
  if(performance.now()>until)throw Error('机台未响应，请刷新恢复')
  await sleep(15)
 }
 return Module.msaicheWalletAck.ok
}
function refund(){
 const p=row.pending
 if(p.before===undefined){p.before=readBrowser();save()}
 if(readBrowser()===p.before)writeBrowser(p.before+p.amount)
 else if(readBrowser()!==p.before+p.amount)throw Error('浏览币有变化，请保留记录核对')
 if(row.member)window.CoinNetRank.record(row.member,row.id,row.invested,p.amount)
 localStorage.removeItem(storage);row=null
 return p.amount
}
async function deposit(requested){
 if(!idle())throw Error('请先完成本局并收分')
 await browserLock(async()=>{
  if(leaving)return
  const cash=Module.msaicheCredit,before=readBrowser()
  const amount=Math.min(requested,before)
  if(amount<1)throw Error('浏览币不足 · 当前 '+before)
  if(cash+amount>9999)throw Error('机台余额上限 9999')
  if(cash!==(row?.cash??0))throw Error('机台余额有变化，请刷新核对')
  row??={id:crypto.randomUUID(),cash:0,invested:0,member:window.UcgMemberAccess.member?.id||null}
  row.pending={kind:'deposit',amount,before};save()
  writeBrowser(before-amount)
  if(!await change(cash,amount)){
   writeBrowser(before);row.pending=null;save();throw Error('投币未入机，余额已退回')
  }
  row.cash=cash+amount;row.invested+=amount;row.pending=null;save()
  message('已投 '+amount+' · 剩余 '+readBrowser()+' 浏览币')
 })
}
function openPay(){
 stop();ok.disabled=true;quote=null
 if(!dlg.open)dlg.showModal()
 const cash=Module.msaicheCredit,invested=row?.invested||0
 $('summary').textContent='浏览币 '+readBrowser()+' · 已投 '+invested+' · 可退 '+Math.max(cash,0)+' · 净赢 '+(cash-invested)
 if(!invested){info.textContent='请先投币';return}
 if(!idle()){info.textContent='请完成本局并收分后再退币';return}
 if(readBrowser()+cash>(globalThis.UcgMemberAccess?.member?.isVip || globalThis.document?.documentElement?.dataset?.memberVip === "true" ? 9999999 : 999999)){info.textContent='浏览币将超过上限，请先腾出余额';return}
 info.textContent=row.member?'退回浏览币，按本局账号得币记榜。':'游客退回浏览币，不计入会员榜。'
 quote=cash;ok.disabled=false
}
async function run(fn){
 if(!owned||blocked){message('请确认没有其他美人心计标签页，刷新后重试');return}
 if(busy)return
 busy=true
 try{await fn()}catch(e){
  if(row?.pending)blocked=true
  message(e.message);if(dlg.open)info.textContent=e.message
 }finally{busy=false}
}
$('rankBtn').onclick=()=>$('coin-net-open').click()
$('cancel').onclick=()=>dlg.close()
$('refund').onclick=()=>window.hit('Payout')
ok.onclick=()=>run(async()=>{
 if(quote===null||ok.disabled)return
 ok.disabled=true
 if(!idle()||Module.msaicheCredit!==quote)return openPay()
 await browserLock(async()=>{
  if(readBrowser()+quote>(globalThis.UcgMemberAccess?.member?.isVip || globalThis.document?.documentElement?.dataset?.memberVip === "true" ? 9999999 : 999999))throw Error('浏览币将超过上限')
  row.pending={kind:'refund',amount:quote};save()
  if(!await change(quote,-quote)){
   row.pending=null;save();throw Error('请先完成本局并收分')
  }
  const amount=refund()
  Module.msaicheWalletHold=false
  dlg.close();message('已退 '+amount+' 浏览币 · 余额 '+readBrowser())
 })
})
const bits={Start:8,High:10,Low:9,Single:11,Double:15,Right:12,Left:13}
window.machineKey=k=>run(async()=>{
 if(k==='Payout')return openPay()
 if(k==='Coin'||k==='Bulk'){
  if(window.UcgCoinTrial.check('meirenxj'))await deposit(k==='Bulk'?1000:1)
  return
 }

 const bet=k.startsWith('Bet')
 const start=k==='Start'&&!Module.msaicheCollect&&!Module.msaicheWin
 if((bet||start)&&!window.UcgCoinTrial.check('meirenxj'))return
 if(!row?.invested)throw Error('请先投币 · 浏览币 '+readBrowser())
 if(k==='Left'){
  const reason=shifts.take(Module.msaicheWin,!Module.msaicheActive)
  if(reason)throw Error(reason)
 }
 const all=k==='BetAll'
 if(all){
  if(Module.msaicheActive||Module.msaicheCollect||Module.msaicheWin||Module.msaichePaying)throw Error('请先完成本局并收分')
  if(Module.meirenStep!==1)throw Error('机台正在准备，请稍后再试')
  if(Module.msaicheCredit<8)throw Error('全押需要 8 分，请先投币')
  if(Module.meirenBetMax>=Module.meirenBetLimit)throw Error('已有押注达到上限')
 }
 if(['High','Low','Single','Double'].includes(k))shifts.guess(Module.msaicheWin,Module.msaicheCredit)
 else if(k==='Right'||k==='Start')shifts.cancelGuess()
 const previous=Module.bwMeters[2]
 const bit=bet?Number(k.slice(3))-1:bits[k]
 if(bit===undefined)return
 Module.msaicheInput=all?0xff:1<<bit
 await sleep(bet?50:105)
 Module.msaicheInput=0
 await sleep(bet?34:75)
 if(start&&Module.bwMeters[2]>previous)window.UcgCoinTrial.consume('meirenxj')
})
let leaving=false
const departure=new Promise(resolve=>window.addEventListener('pagehide',()=>{
 leaving=true
 if(owned){
  try{window.bwCheckpoint()}catch{/* Keep last saved balance. */}
  owned=false
  try{if(row)localStorage.setItem('ucg-machine-exit',crypto.randomUUID())}catch{/* Durable receipt retained. */}
  Module.msaicheInput=0
  Module.msaicheWalletHold=true
 }
 resolve()
},{once:true}))
navigator.locks.request('meirenxj-session',{ifAvailable:true},async lock=>{
 if(!lock){message('美人心计已在其他标签页打开');return}
 try{
  const amount=await returnMachine('meirenxj')
  if(leaving)return
  balance()
  await window.UcgMemberAccess.check(false).catch(()=>null)
  if(leaving)return
  if(amount!==undefined)message('上次机台余额已退回 '+amount+' 浏览币')
  else message('可用浏览币 '+readBrowser())
  owned=true
 }catch(e){message(e.message);return}
 await departure
 try{await returnMachine('meirenxj')}catch{/* Lobby or next visit retries the receipt. */}
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
