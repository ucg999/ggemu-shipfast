import { allowGuestRound, consumeGuestRound } from './coin-guest-trial'
import { MAX_BROWSER_COIN_BALANCE } from './member-coin-limits.ts'
import { flushBrowserReturns, restoreBrowserCoins } from './browser-game-returns'
import { newLocalPokerSession,loadLocalPoker,localPokerExitPlan,type LocalPokerSession } from './poker-local-wallet'
import { playPokerOffline, type PokerOfflineSession } from './poker-offline'
import { useEffect, useRef, useState } from 'react'
import { getMemberSession, syncMemberCoinBalance, useMemberSession } from './member-client'
import { readCoinBalance, addCoinBalance, spendBrowserCoinBalance, getCoinRank, COIN_BALANCE_EVENT, withBrowserCoinLock } from './coin-wallet'
import { pokerCreditLoadPlan, pokerEntryCreditAmount } from './poker-credit-policy'
import { pokerCoinAction, pokerCoinPayment, pokerCoinView, type PokerCoinAction, type PokerCoinState, type PokerCoinView } from './poker-coin-game'
import type { PokerCoinResponse, PokerFundingAction, PokerFundingResponse, PokerRankings } from './poker-coin-store'

const GUEST_KEY='ucg999-poker-credit-v2'
class PokerReplyError extends Error {}
export function usePokerCoins(){
 const member=useMemberSession()
 const [balance,setBalance]=useState(0),[playerBalance,setPlayerBalance]=useState(0),[browserCoins,setBrowserCoins]=useState(0)
 const [connected,setConnected]=useState(false),[preview,setPreview]=useState(false),[funding,setFunding]=useState(false),[error,setError]=useState('')
 const [resume,setResume]=useState<{state:PokerCoinView|null;version:number}>({state:null,version:0})
 const [rankings,setRankings]=useState<PokerRankings>({champions:[],coins:[],weeklyCoins:[]}),[rankingsLoaded,setRankingsLoaded]=useState(false),[rankingsBusy,setRankingsBusy]=useState(false),[rankingsError,setRankingsError]=useState('')
 const round=useRef<PokerCoinView|null>(null),guest=useRef<{state:PokerCoinState|null;credit:number}>({state:null,credit:0})
 const actor=useRef<string|null>(null),pending=useRef(false),generation=useRef(0),rankPending=useRef(false),ready=useRef(false),exiting=useRef(false),autoEntered=useRef(false)
 const lastHundred=useRef(0),visitId=useRef(''),offline=useRef<PokerOfflineSession|null>(null)
 const exitTask=useRef<Promise<void>|null>(null),lifecycle=useRef(0)
 const localLock=useRef<{id:string;ready:Promise<boolean>;release:()=>void}|null>(null)
 async function acquireLocalLock(id:string){
  if(localLock.current?.id===id)return localLock.current.ready
  localLock.current?.release();localLock.current=null
  if(!navigator.locks)return true
  let release!:()=>void,resolve!:(allowed:boolean)=>void
  const held=new Promise<void>(done=>{release=done}),ready=new Promise<boolean>(done=>{resolve=done})
  localLock.current={id,ready,release}
  void navigator.locks.request('ucg999-poker-local:'+id,{ifAvailable:true},async lock=>{
   resolve(Boolean(lock));if(lock)await held
  }).catch(()=>resolve(false))
  const allowed=await ready
  if(!allowed&&localLock.current?.ready===ready)localLock.current=null
  return allowed
 }
 function releaseLocalLock(){localLock.current?.release();localLock.current=null}
 const accountBalance=browserCoins
 const random=()=>crypto.getRandomValues(new Uint32Array(1))[0]/0x1_0000_0000
 const pendingKey=(id:string)=>`ucg999-poker-pending:${id}`
 const localKey=(id:string)=>'ucg999-poker-local-exit-v1:'+id
 const localFundingKey=(id:string)=>'ucg999-poker-local-funding-v1:'+id
 const localPendingKey=(id:string)=>'ucg999-poker-local-settlement-v1:'+id
 const offlineKey=(id:string)=>`ucg999-poker-offline:${id}`
 const exitKey=(id:string)=>`ucg999-poker-exit:${id}`
 async function post<T=PokerCoinResponse>(body:unknown,keepalive=false):Promise<T>{
  let last:unknown
  for(let attempt=0;attempt<2;attempt++){
   let response:Response
   try{response=await fetch('/api/poker-king',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive})}
   catch(cause){last=cause;continue}
   const value=await response.json()
   if(!response.ok)throw new PokerReplyError(value.error||'游戏币结算失败')
   return value
  }
  throw last??new Error('网络连接失败')
 }
 async function applyReturn(body:{operationId:string;visitId?:string;input?:PokerFundingAction},response:PokerFundingResponse,id=actor.current){
  await restoreBrowserCoins(body.operationId,response.browserReturned??0)
  if(!id||!body.visitId)return
  const key=offlineKey(id),saved=JSON.parse(localStorage.getItem(key)||'null') as PokerOfflineSession|null
  if(body.input?.action==='exit'){
   if(saved?.visitId===body.visitId)localStorage.removeItem(key)
   if(offline.current?.visitId===body.visitId)offline.current=null
  }else if('offlineState' in response){
   const next=body.input?.action==='offline-open'&&saved?.visitId===body.visitId?saved:{visitId:body.visitId,balance:response.balance,state:response.offlineState??null,handCounts:{},wonCoins:0,netCoins:0}
   localStorage.setItem(key,JSON.stringify(next));offline.current=next
  }
 }
 function clearPending(key:string,operationId:string){
  for(const storage of [localStorage,sessionStorage]){
   const saved=storage.getItem(key)
   if(saved&&JSON.parse(saved).operationId===operationId)storage.removeItem(key)
  }
 }
 async function recover(key:string){
  const saved=localStorage.getItem(key)||sessionStorage.getItem(key)
  if(!saved)return
  const body=JSON.parse(saved)
  try{const response=await post<PokerFundingResponse>(body);await applyReturn(body,response)}
  catch(cause){
   if(!(cause instanceof PokerReplyError))throw cause
   if(body.browserCharged)await restoreBrowserCoins(body.operationId+':refund',body.browserCharged)
  }
  clearPending(key,body.operationId)
 }
 function saveLocalPoker(id:string,value:LocalPokerSession){offline.current=value;localStorage.setItem(localKey(id),JSON.stringify(value));return value}
 async function recoverLocalFunding(id:string){
  const saved=localStorage.getItem(localFundingKey(id));if(!saved)return
  const row=JSON.parse(saved)
  await withBrowserCoinLock(()=>{const coins=readCoinBalance();if(coins===row.before){if(row.amount&&!spendBrowserCoinBalance(row.amount))throw Error('浏览器游戏币入账待恢复')}else if(coins!==row.before-row.amount)throw Error('浏览器游戏币发生变化，本地记录已保留');saveLocalPoker(id,row.next);localStorage.removeItem(localFundingKey(id))})
 }
 async function settleLocalPoker(id:string,leaving=false,keepalive=false){
  const current=offline.current as LocalPokerSession
  const saved=localStorage.getItem(localPendingKey(id))
  const plan=localPokerExitPlan(current)
  const row=saved?JSON.parse(saved):{requestId:crypto.randomUUID(),expectedMember:id,game:'poker-king',delta:plan.delta,returned:plan.browserReturned,browserReturned:plan.browserReturned,accountBalance:current.availableMember+current.memberFunded,state:leaving?null:current.state}
  localStorage.setItem(localPendingKey(id),JSON.stringify(row))
  let account=row.accountBalance
  if(row.delta){
   const response=await fetch('/api/local-coin-settlement',{method:'POST',credentials:'same-origin',keepalive,headers:{'Content-Type':'application/json'},body:JSON.stringify(row)})
   const result=await response.json();if(!response.ok)throw new PokerReplyError(result.error||'本地结算尚未完成')
   account=result.balance;syncMemberCoinBalance(id,account)
  }
  await restoreBrowserCoins(row.requestId,row.browserReturned)
  const next=newLocalPokerSession(account,crypto.randomUUID());next.state=row.state?{...row.state,pool:0}:null
  saveLocalPoker(id,next);localStorage.removeItem(localPendingKey(id))
  return{state:next.state?pokerCoinView(next.state):null,balance:0,accountBalance:account,cost:0,credited:row.browserReturned}
 }
 async function load(force=false){
  if(exitTask.current)await exitTask.current
  const version=++generation.current
  setConnected(false);setError('');autoEntered.current=false;exiting.current=false;ready.current=false
  try{
   const {member:session}=await getMemberSession({force})
   if(version!==generation.current)return
   actor.current=session?.id??null
   if(!await acquireLocalLock(session?.id??'guest'))throw new Error('扑克王已在另一个标签页打开，请先退出那个页面')
   if(version!==generation.current)return
   let state:PokerCoinView|null=null
   if(!session){
    const closing=localStorage.getItem(exitKey('guest'))
    if(closing){const returned=JSON.parse(closing);await restoreBrowserCoins(returned.operationId,returned.amount);localStorage.setItem(GUEST_KEY,JSON.stringify({state:null,credit:0}));localStorage.removeItem(exitKey('guest'))}
    if(version!==generation.current)return
    const saved=localStorage.getItem(GUEST_KEY)
    if(saved)guest.current=JSON.parse(saved)
    else{const legacy=JSON.parse(localStorage.getItem('ucg999-poker-guest-v1')||'null') as PokerCoinState|null;if(legacy?.phase==='hold')addCoinBalance(legacy.bet);guest.current={state:null,credit:0};localStorage.setItem(GUEST_KEY,JSON.stringify(guest.current))}
    state=guest.current.state?pokerCoinView(guest.current.state):null
    setBalance(guest.current.credit);setPlayerBalance(0);setPreview(false)
   }else{
    await recover(pendingKey(session.id));if(version!==generation.current)return
    await recover(exitKey(session.id));if(version!==generation.current)return
    await recoverLocalFunding(session.id)
    let local=JSON.parse(localStorage.getItem(localKey(session.id))||'null') as LocalPokerSession|null
    if(localStorage.getItem(localPendingKey(session.id))){if(!local)throw Error('本地结算记录待恢复');offline.current=local;await settleLocalPoker(session.id);local=offline.current as LocalPokerSession}
    const legacy=JSON.parse(localStorage.getItem(offlineKey(session.id))||'null') as PokerOfflineSession|null
    let available=session.coinBalance
    if(legacy){
      const body={operationId:crypto.randomUUID(),expectedMember:session.id,visitId:legacy.visitId,roundId:legacy.state?.id??null,input:{action:'exit' as const,browserCapacity:MAX_BROWSER_COIN_BALANCE-readCoinBalance(),offline:legacy}},key=exitKey(session.id)
      localStorage.setItem(key,JSON.stringify(body));const data=await post<PokerFundingResponse>(body);await applyReturn(body,data,session.id);clearPending(key,body.operationId);available=data.accountBalance
    }
    if(!local||(force&&!local.played&&!local.memberFunded&&!local.browserFunded)||(!local.played&&!local.memberFunded&&!local.browserFunded&&(local.expiresAt??0)<=Date.now()))local=saveLocalPoker(session.id,newLocalPokerSession(available,crypto.randomUUID()))
    offline.current=local;visitId.current=local.visitId
    state=local.state?pokerCoinView(local.state):null;setBalance(local.balance);setPlayerBalance(local.availableMember);setPreview(false)
   }
   if(version!==generation.current)return
   flushBrowserReturns();if(!session)visitId.current=crypto.randomUUID();setBrowserCoins(readCoinBalance());round.current=state;setResume({state,version});setConnected(true);ready.current=true
  }catch(cause){if(version===generation.current)setError(cause instanceof Error?cause.message:'连接失败，请重试')}
 }
 async function refreshRankings(sync = true){
  if(rankPending.current)return
  rankPending.current=true;setRankingsBusy(true);setRankingsError('')
  try{
   if(sync&&actor.current&&offline.current){if(!await fund({action:'checkpoint'}))throw new Error('请等待当前操作完成，再刷新排行榜')}
   const response=await fetch('/api/poker-king?rankings=1' + (sync ? '&refresh=1' : ''),{cache:'no-store'});if(!response.ok)throw new Error('排行榜暂时无法刷新');setRankings((await response.json()).rankings);setRankingsLoaded(true)}
  catch(cause){setRankingsError(cause instanceof Error?cause.message:'刷新失败')}
  finally{rankPending.current=false;setRankingsBusy(false)}
 }
 useEffect(()=>{void load();return()=>{generation.current++}},[member?.id])
 useEffect(()=>{void refreshRankings(false)},[])
 useEffect(()=>{
  const update=()=>{flushBrowserReturns();setBrowserCoins(readCoinBalance())}
  update();window.addEventListener(COIN_BALANCE_EVENT,update);window.addEventListener('storage',update)
  return()=>{window.removeEventListener(COIN_BALANCE_EVENT,update);window.removeEventListener('storage',update)}
 },[])
 const unrevealedBalance=useRef<number|null>(null)
 function revealBalance(){if(unrevealedBalance.current!==null){setBalance(unrevealedBalance.current);unrevealedBalance.current=null}}
 async function act(input:PokerCoinAction, revealLater=false):Promise<PokerCoinResponse|null>{
  if(pending.current||!connected||exiting.current)return null
  pending.current=true;setError('')
  const participant=actor.current,version=generation.current,operationId=crypto.randomUUID()
  try{
   let response:PokerCoinResponse
   if(!participant){
    if(input.action==='deal'&&!allowGuestRound('poker-king'))return null
    const outcome=pokerCoinAction(guest.current.state,input,operationId,random),payment=pokerCoinPayment(guest.current.credit,outcome)
    if(input.action==='deal'&&!consumeGuestRound('poker-king'))return null
    outcome.state.pool=Math.min(input.action==='guess'?guest.current.state!.pool-outcome.cost+payment.credited:payment.credited,payment.balance)
    guest.current={state:outcome.state,credit:payment.balance};localStorage.setItem(GUEST_KEY,JSON.stringify(guest.current))
    response={state:pokerCoinView(outcome.state),balance:payment.balance,cost:outcome.cost,credited:payment.credited}
   }else{
    if(!offline.current)throw new Error('请先连接本地牌局')
    if(localStorage.getItem(localPendingKey(participant)))throw Error('请先重试上次结算后再继续')
    const result=playPokerOffline(offline.current,input,operationId,random)
    if(result.session.localSettlement&&input.action==='deal')result.session.played=true;localStorage.setItem(result.session.localSettlement?localKey(participant):offlineKey(participant),JSON.stringify(result.session));offline.current=result.session
    response={state:pokerCoinView(result.session.state!),balance:result.session.balance,cost:result.cost,credited:result.credited}
   }
   if(version!==generation.current||participant!==actor.current||exiting.current)return null
   round.current=response.state
   if(revealLater){unrevealedBalance.current=response.balance;setBalance(response.balance-response.credited)}
   else{unrevealedBalance.current=null;setBalance(response.balance)}
   return response
  }catch(cause){setError(cause instanceof Error?cause.message:'游戏币结算失败');return null}
  finally{pending.current=false}
 }
 async function fund(request:PokerFundingAction){
  if(pending.current||!connected||exiting.current)return false
  pending.current=true;setFunding(true);setError('')
  const participant=actor.current,version=generation.current,operationId=crypto.randomUUID()
  let browserCharged=0
  try{
   let input:PokerFundingAction=request
   if(request.action==='deposit'||request.action==='load'){
    const plan=pokerCreditLoadPlan(request.amount,readCoinBalance(),participant?playerBalance:0)
    if(balance+plan.amount>99999)throw new Error('CREDIT最多可存99,999游戏币')
    input={action:'load',amount:plan.amount,browserAmount:plan.browserAmount};browserCharged=plan.browserAmount
   }else if(request.action==='offline-open')return false
   else input=request.action==='checkpoint'?request:{...request,browserCapacity:MAX_BROWSER_COIN_BALANCE-readCoinBalance()}
   let response:PokerFundingResponse
   if(!participant){
    let credit=guest.current.credit,state=guest.current.state,credited=0,cost=0
    if(input.action==='load'){
     if(!(await withBrowserCoinLock(() => spendBrowserCoinBalance(input.amount))))throw new Error('浏览器游戏币不足')
     credit+=input.amount;cost=input.amount
    }else{
     if(state?.phase==='hold'&&input.action!=='exit')throw new Error('请先完成当前换牌，再退币')
     credited=Math.min(credit,MAX_BROWSER_COIN_BALANCE-readCoinBalance());if(credited<1&&input.action!=='exit')throw new Error('没有可退游戏币，或游戏币袋已满')
     credit-=credited;if(input.action==='exit')state=null;else if(state)state={...state,pool:Math.min(state.pool,credit)}
     await restoreBrowserCoins(operationId,credited)
    }
    guest.current={state,credit};localStorage.setItem(GUEST_KEY,JSON.stringify(guest.current))
    response={state:state?pokerCoinView(state):null,balance:credit,accountBalance:0,cost,credited}
   }else if(offline.current?.localSettlement){
    if(localStorage.getItem(localPendingKey(participant)))throw Error('请先重试上次结算后再继续')
    const current=offline.current as LocalPokerSession
    if(input.action==='load'){
      const plan=loadLocalPoker(current,input.amount,readCoinBalance())
      await withBrowserCoinLock(()=>{const before=readCoinBalance();localStorage.setItem(localFundingKey(participant),JSON.stringify({before,amount:plan.browserCharged,next:plan.next}));if(plan.browserCharged&&!spendBrowserCoinBalance(plan.browserCharged))throw Error('浏览器游戏币不足');saveLocalPoker(participant,plan.next);localStorage.removeItem(localFundingKey(participant))})
      response={state:plan.next.state?pokerCoinView(plan.next.state):null,balance:plan.next.balance,accountBalance:plan.next.availableMember,cost:plan.next.balance-current.balance,credited:0}
    }else if(input.action==='checkpoint')response={state:current.state?pokerCoinView(current.state):null,balance:current.balance,accountBalance:current.availableMember,cost:0,credited:0}
    else response=await settleLocalPoker(participant,input.action==='exit')
   }else{
    const body={expectedMember:participant,input:{...input,offline:offline.current??undefined},roundId:round.current?.id??null,operationId,browserCharged,visitId:visitId.current},key=pendingKey(participant)
    await withBrowserCoinLock(() => {
      localStorage.setItem(key,JSON.stringify(body))
      if (browserCharged && !spendBrowserCoinBalance(browserCharged)) {
        localStorage.removeItem(key)
        throw new Error('浏览器游戏币不足')
      }
    })
    try{response=await post<PokerFundingResponse>(body);await applyReturn(body,response,participant);clearPending(key,body.operationId)}
    catch(cause){if(cause instanceof PokerReplyError){await restoreBrowserCoins(operationId+':refund',browserCharged);clearPending(key,body.operationId)}else setConnected(false);throw cause}
    if(!response.preview)syncMemberCoinBalance(participant,response.accountBalance)
   }
   if(version!==generation.current||participant!==actor.current||exiting.current)return false
   round.current=response.state;setBalance(response.balance);setPlayerBalance(response.accountBalance);setBrowserCoins(readCoinBalance());if(request.action!=='checkpoint')setResume({state:response.state,version:++generation.current});return true
  }catch(cause){if(cause instanceof PokerReplyError&&cause.message.includes('本次游玩已退出')){ready.current=false;setConnected(false)}setError(cause instanceof Error?cause.message:'加入或退币失败');return false}
  finally{pending.current=false;setFunding(false)}
 }
 useEffect(()=>{
  if(!connected||autoEntered.current)return
  autoEntered.current=true
  if(balance>0)return
  const amount=pokerEntryCreditAmount(getCoinRank(readCoinBalance()).min,accountBalance)
  if(amount>0)void fund({action:'deposit',amount})
 },[connected,accountBalance,balance])
 async function addHundred(){
  const now=Date.now();if(now-lastHundred.current<450)return false
  lastHundred.current=now;return fund({action:'deposit',amount:100})
 }
 const exitHandler=useRef<()=>Promise<void>>(()=>Promise.resolve())
 exitHandler.current=()=>{
  if(exitTask.current)return exitTask.current
  if(!ready.current){generation.current++;releaseLocalLock();return Promise.resolve()}
  exiting.current=true;ready.current=false;setConnected(false)
  const participant=actor.current
  const task=(async()=>{
   try{
    while(pending.current)await new Promise(resolve=>setTimeout(resolve,10))
    if(!participant){
     const operationId=crypto.randomUUID(),amount=guest.current.credit,key=exitKey('guest')
     localStorage.setItem(key,JSON.stringify({operationId,amount}))
     await restoreBrowserCoins(operationId,amount)
     guest.current={state:null,credit:0};localStorage.setItem(GUEST_KEY,JSON.stringify(guest.current));localStorage.removeItem(key)
     return
    }
    if(offline.current?.localSettlement){await settleLocalPoker(participant,true,true);return}
    const operationId=crypto.randomUUID(),body={operationId,expectedMember:participant,visitId:visitId.current,roundId:round.current?.id??null,input:{action:'exit' as const,browserCapacity:MAX_BROWSER_COIN_BALANCE-readCoinBalance(),offline:offline.current??undefined}},key=exitKey(participant)
    localStorage.setItem(key,JSON.stringify(body))
    const response=await post<PokerFundingResponse>(body,true)
    await applyReturn(body,response,participant);clearPending(key,operationId)
   }catch{/* Retain the same request for recovery after a failed exit. */}
   finally{releaseLocalLock()}
  })()
  exitTask.current=task
  void task.finally(()=>{if(exitTask.current===task)exitTask.current=null})
  return task
 }
 useEffect(()=>{
  const token=++lifecycle.current
  const leave=()=>{void exitHandler.current()},show=(event:PageTransitionEvent)=>{if(event.persisted){void load()}}
  window.addEventListener('pagehide',leave);window.addEventListener('pageshow',show)
  return()=>{
   window.removeEventListener('pagehide',leave);window.removeEventListener('pageshow',show)
   queueMicrotask(()=>{if(lifecycle.current===token)leave()})
  }
 },[])
 return{balance,accountBalance,browserCoins,playerBalance,connected,preview,error,resume,rankings,rankingsLoaded,rankingsBusy,rankingsError,act,revealBalance,fund,funding,addHundred,reload:()=>load(true),refreshRankings,member}
}
