import { useEffect,useRef,useState } from 'react'
import type { ChallengeDefenseReport } from '#/lib/poke-challenge-store'

export function PokeDefenseReport({memberId}:{memberId:string}){
 const [report,setReport]=useState<ChallengeDefenseReport|null>(null)
 const request=useRef<{memberId:string;promise:Promise<ChallengeDefenseReport>}|null>(null)
 const key='poke-defense-report:'+memberId
 useEffect(()=>{
  let active=true
  setReport(null)
  if(request.current?.memberId!==memberId){
   let since=0
   try{since=Number(localStorage.getItem(key)??0)}catch{}
   const promise=fetch('/api/poke-arena?challenge=1&report=1&since='+encodeURIComponent(since),{credentials:'same-origin',cache:'no-store'}).then(async response=>{
    if(!response.ok)throw new Error('无法读取离线战报')
    return await response.json() as ChallengeDefenseReport
   })
   request.current={memberId,promise}
  }
  void request.current.promise.then(data=>{if(active&&data.total>0)setReport(data)}).catch(()=>{})
  return()=>{active=false}
 },[memberId,key])
 if(!report)return null
 const close=()=>{
  try{localStorage.setItem(key,String(report.through))}catch{}
  setReport(null)
 }
 return <div className="pa-dialog-backdrop"><section className="pa-dialog" role="dialog" aria-modal="true" aria-labelledby="pa-defense-title">
  <header><h2 id="pa-defense-title">离线队伍战报</h2><button onClick={close} aria-label="关闭离线战报">×</button></header>
  <p>自上次查看以来，你的防守队伍被挑战 {report.total} 场，{report.wins} 胜 / {report.total-report.wins} 负。</p>
  <p>队伍游戏币变化：<strong>{report.coins>=0?'+':''}{report.coins}</strong></p>
  <div className="pa-defense-matches">{report.matches.map(match=><p key={match.id}><span>{match.attacker} · {new Date(match.endsAt).toLocaleString('zh-CN')}</span><b>{match.won?'防守胜利':'防守落败'} {match.won?'+':'−'}{match.stake} 游戏币</b></p>)}</div>
  {report.total>report.matches.length&&<small>以上显示最近 10 场，汇总包含全部新战报。</small>}
  <button className="pa-primary" onClick={close}>知道了</button>
 </section></div>
}
