import {useEffect} from 'react'
import {recoverAutomaticGameRefunds} from '#/lib/automatic-game-refunds'
import {syncMemberCoinBalance} from '#/lib/member-client'
import {hourlyData} from '#/lib/hourly-data-client'
export function AutomaticGameRefundRecovery(){
 useEffect(()=>{
  let running=false
  const settled=(event:Event)=>{const member=(event as CustomEvent).detail;if(member)syncMemberCoinBalance(member.id,member.coinBalance)}
  const recover=async()=>{if(running)return;running=true;try{hourlyData()?.restore?.();await recoverAutomaticGameRefunds(syncMemberCoinBalance)}finally{running=false}}
  const visible=()=>{if(!document.hidden)void recover()}
  window.addEventListener('ucg-member-balance-settled',settled)
  void recover()
  window.addEventListener('online',recover);window.addEventListener('focus',recover);window.addEventListener('pageshow',recover);document.addEventListener('visibilitychange',visible)
  const timer=setInterval(recover,15000)
  return()=>{clearInterval(timer);window.removeEventListener('online',recover);window.removeEventListener('focus',recover);window.removeEventListener('pageshow',recover);window.removeEventListener('ucg-member-balance-settled',settled);document.removeEventListener('visibilitychange',visible)}
 },[])
 return null
}
