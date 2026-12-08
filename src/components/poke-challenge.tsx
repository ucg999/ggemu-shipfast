import { useCallback,useEffect,useRef,useState } from 'react'
import type { ReactNode } from 'react'
import { BASES,POKEMON,TYPES,catalogNumber,catalogRegion,DEX_REGIONS,ballSprite,evolutionHint,sprite,type BattlePlan,type BattleEvent } from '#/lib/poke-arena'
import { challengeEnrollmentIssue } from '#/lib/poke-challenge'
import type { ChallengeInput,ChallengeView } from '#/lib/poke-challenge-store'
import { getMemberSession,requestMemberLogin } from '#/lib/member-client'
import { COIN_BALANCE_EVENT, MAX_COIN_BALANCE, readCoinBalance } from '#/lib/coin-wallet'
import { flushBrowserReturns, restoreBrowserCoins } from '#/lib/browser-game-returns'
import './poke-challenge.css'
import { PokeTeamDragCard } from './poke-team-drag-card'

type Playback={battle:BattlePlan;match:{id:string;attacker:string;defender:string;stake:number;won:boolean;startedAt:number;endsAt:number}}
export function PokeChallenge({owned,initialTeam,memberId,onClose,onBalance,locale='zh-CN',screen='setup',accountControl}:{owned:number[];initialTeam:number[];memberId?:string;onClose:()=>void;onBalance:(balance:number)=>void;locale?:string;screen?:'setup'|'opponents';accountControl?:ReactNode}){
 const options=owned.filter(i=>BASES.includes(i)),[team,setTeam]=useState(initialTeam.length===3?[...initialTeam]:options.slice(0,3))
 const [bankroll,setBankroll]=useState(1000),[maxStake,setMaxStake]=useState(100),[view,setView]=useState<ChallengeView|null>(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmJoin,setConfirmJoin]=useState(false)
 const [confirmAction,setConfirmAction]=useState<'enroll'|'opponents'>('enroll')
 const [pickerSlot,setPickerSlot]=useState<number|null>(null),[petQuery,setPetQuery]=useState(''),[petRegion,setPetRegion]=useState('全部')
 const [challengeStakes,setChallengeStakes]=useState<Record<string,number>>({})
 const [loadedAt,setLoadedAt]=useState(0)
 const [loading,setLoading]=useState(false)
 const [playback,setPlayback]=useState<Playback|null>(null),[elapsed,setElapsed]=useState(0),[ready,setReady]=useState(false)
 const [live,setLive]=useState<BattleEvent|null>(null)
 const frame=useRef<HTMLIFrameElement>(null),pending=useRef<{id:string;input:ChallengeInput}|null>(null),cursor=useRef(-1),offset=useRef(0),working=useRef(false)
 const loadingRequest=useRef<{id:number;key:string|undefined;promise:Promise<ChallengeView>}|null>(null),loadGeneration=useRef(0)
 const depositEdited=useRef(false),depositDefaulted=useRef<string|undefined>(undefined)
 const withdrawalKey = memberId ? `ucg999-poke-challenge-withdrawal:${memberId}` : null
 useEffect(()=>{
  flushBrowserReturns()
  window.addEventListener(COIN_BALANCE_EVENT,flushBrowserReturns)
  return()=>window.removeEventListener(COIN_BALANCE_EVENT,flushBrowserReturns)
 },[])
 useEffect(()=>{
  if(!withdrawalKey)return
  try{
   const saved=localStorage.getItem(withdrawalKey)
   if(saved){pending.current=JSON.parse(saved);setError('有一笔退币待确认，请重试同步。')}
  }catch{setError('无法读取浏览器退币记录。')}
 },[withdrawalKey])
 const send=useCallback((event:unknown)=>frame.current?.contentWindow?.postMessage({type:'poke-view',event},location.origin),[])
 const load=useCallback(()=>{
  if(loadingRequest.current&&loadingRequest.current.key===memberId)return loadingRequest.current.promise
  setLoading(true)
  const requestId=++loadGeneration.current
  const promise:Promise<ChallengeView>=(async()=>{
   const response=await fetch('/api/poke-arena?challenge=1',{credentials:'same-origin',cache:'no-store'}),data=await response.json()
   if(!response.ok)throw new Error(data.error??'训练家挑战暂时无法连接')
   if(loadingRequest.current?.id===requestId){
    setView(data);setLoadedAt(Date.now());onBalance(data.balance);offset.current=data.serverNow-Date.now()
    if(memberId&&depositDefaulted.current!==memberId&&!depositEdited.current){setBankroll(Math.min(1000,Math.max(0,data.balance)));depositDefaulted.current=memberId}
   }
   return data as ChallengeView
  })().finally(()=>{if(loadingRequest.current?.id===requestId){loadingRequest.current=null;setLoading(false)}})
  loadingRequest.current={id:requestId,key:memberId,promise};return promise
 },[onBalance,memberId])
 useEffect(()=>{
  if(!memberId)return
  let active=true
  const refresh=()=>{if(active&&!working.current)void load().catch(cause=>{if(active)setError(cause.message)})}
  refresh()
  return()=>{active=false}
 },[memberId,load])
 useEffect(()=>{if(team.length!==3&&options.length>=3)setTeam(initialTeam.length===3?[...initialTeam]:options.slice(0,3))},[owned,initialTeam])
 useEffect(()=>{
  if(view?.own?.team.length!==3)return
  let next=[...view.own.team]
  try{const saved=JSON.parse(sessionStorage.getItem('poke-challenge-order:'+memberId)||'null');if(Array.isArray(saved)&&saved.length===3&&new Set(saved).size===3&&saved.every(i=>next.includes(i)))next=saved}catch{}
  setTeam(next)
 },[view?.own?.memberId,view?.own?.status,memberId,screen])
 useEffect(()=>{
  const listener=(event:MessageEvent)=>{if(event.origin===location.origin&&event.source===frame.current?.contentWindow&&event.data?.type==='poke-ready')setReady(true)}
  window.addEventListener('message',listener);return()=>window.removeEventListener('message',listener)
 },[])
 useEffect(()=>{
  if(!ready||!playback)return
  const round=playback.battle;cursor.current=-1
  const tick=()=>{
   const time=Math.max(0,(Date.now()+offset.current-round.startedAt)/1000);setElapsed(time)
   while(cursor.current+1<round.events.length&&round.events[cursor.current+1].t<=time){const event=round.events[++cursor.current];send(event);setLive(event)}
  }
  tick();const timer=setInterval(tick,100);return()=>clearInterval(timer)
 },[playback,ready,send])
 async function perform(input:ChallengeInput){
  if(working.current)return
  working.current=true;setBusy(true);setError('');setConfirmJoin(false)
  try{
   if(input.action==='exit'&&input.browserCapacity===undefined){
    const browserCapacity=MAX_COIN_BALANCE-readCoinBalance()
    if(browserCapacity===0&&(view?.own?.bankroll??0)>0)throw new Error('浏览器游戏币袋已满，请先使用部分游戏币再取回')
    input={action:'exit',browserCapacity}
   }
   if(pending.current&&JSON.stringify(pending.current.input)!==JSON.stringify(input))throw new Error('上次操作待确认，请先重试同步')
   pending.current??={id:crypto.randomUUID(),input}
   if(input.action==='exit'&&withdrawalKey)localStorage.setItem(withdrawalKey,JSON.stringify(pending.current))
   const response=await fetch('/api/poke-arena',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'challenge',operationId:pending.current.id,input})}),data=await response.json()
   if(!response.ok)throw new Error(data.error??'挑战操作失败')
   if(input.action==='exit'&&withdrawalKey){
    await restoreBrowserCoins('poke-challenge:'+pending.current.id,Number(data.browserReturned)||0)
    localStorage.removeItem(withdrawalKey)
   }
   pending.current=null;setView(data);onBalance(data.balance);offset.current=data.serverNow-Date.now()
   if(data.battle){setLive(null);setElapsed(0);setReady(false);setPlayback({battle:data.battle,match:data.match});cursor.current=-1}
   void getMemberSession().catch(()=>{})
   return data
  }catch(cause){
   setError(cause instanceof Error?cause.message:'挑战操作失败')
   try{const latest=await load();if(!latest.own?.pending&&pending.current?.input.action!=='exit')pending.current=null}catch{}
  }finally{working.current=false;setBusy(false)}
 }
 async function watch(id:string){
  if(busy)return
  setBusy(true);setError('')
  try{
   const response=await fetch('/api/poke-arena?challenge=1&match='+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store'}),data=await response.json()
   if(!response.ok)throw new Error(data.error??'无法读取对战')
   // Replay past matches locally without another wager or state update.
   data.battle.startedAt=Date.now()+offset.current;setLive(null);setElapsed(0);setReady(false);setPlayback(data)
  }catch(cause){setError(cause instanceof Error?cause.message:'读取失败')}finally{setBusy(false)}
 }
 const own=view?.own,active=Boolean(own&&!['closed','out'].includes(own.status)),now=Date.now()+offset.current,locked=Boolean(own&&own.lockedUntil>now)
 const reorder=(from:number,to:number)=>setTeam(current=>{const next=[...current];if(from>=0&&to>=0&&from<next.length&&to<next.length)[next[from],next[to]]=[next[to],next[from]];return next})
 const choosePet=(index:number)=>{
  if(pickerSlot===null||!options.includes(index))return
  setTeam(current=>{const next=[...current],previous=next[pickerSlot],other=next.indexOf(index);if(other>=0&&other!==pickerSlot)next[other]=previous;next[pickerSlot]=index;return next})
  setPickerSlot(null);setPetQuery('')
 }
 const chooseOpponent=()=>{try{sessionStorage.setItem('poke-challenge-order:'+memberId,JSON.stringify(team))}catch{}window.location.assign(`/${locale}/poke-trainers`)}
 const stakeLimit=(stage:ChallengeView['stages'][number])=>Math.min(own?.bankroll??0,own?.maxStake??0,stage.bankroll,stage.maxStake)
 const chosenStake=(stage:ChallengeView['stages'][number])=>challengeStakes[stage.memberId]??Math.min(100,stakeLimit(stage))
 const closeScreen=()=>{if(screen==='opponents'&&team.length===3){try{sessionStorage.setItem('poke-challenge-order:'+memberId,JSON.stringify(team))}catch{}}onClose()}
 const setupIssue=challengeEnrollmentIssue({team,levels:{},bankroll,maxStake},options,view?.balance??null),setupValid=!setupIssue
 const confirmTeam=()=>{setConfirmAction('enroll');setConfirmJoin(true)}
 const findOpponent=()=>{if(active)chooseOpponent();else{setConfirmAction('opponents');setConfirmJoin(true)}}
 const confirmAndBegin=async()=>{const result=await perform({action:'join',team,bankroll,maxStake});if(result&&confirmAction==='opponents')chooseOpponent()}
 const picture=(index:number)=><img draggable={false} src={sprite(index)} alt={POKEMON[index].name}/>
 const battleTeam=(side:number)=><div className="pc-live-team">{(live??playback?.battle.events[0])?.units[side].map((mon,slot)=>{
  const pet=POKEMON[mon.index],active=slot===(side===0?live?.ally??0:live?.enemy??0)
  return <div className={`pc-live-pet ${active?'is-active':''} ${mon.hp<=0?'is-out':''}`} key={slot}>{picture(mon.index)}<div><b>{pet.name} <small>Lv.{mon.level??1}</small></b><small>{(TYPES[pet.dex]??[pet.type]).join(' / ')}</small><meter min={0} max={pet.hp} value={mon.hp} aria-label={pet.name+'血量'}/><small>{Math.ceil(mon.hp)} / {pet.hp} · {evolutionHint(mon.index,mon)}</small></div></div>
 })}</div>
 return <div className={screen==='opponents'?'pc-backdrop pc-page':'pc-backdrop'}><section className="pc-panel" role={screen==='setup'?'dialog':undefined} aria-modal={screen==='setup'?true:undefined} aria-label="挑战训练家">
  <header><div><small>TRAINER CHALLENGE</small><h2>{screen==='opponents'?'选择对手':'挑战训练家'}</h2><p>{screen==='opponents'?'查看训练家的队伍游戏币与挑战战绩 · 仅手动刷新':'队伍共同带币 · 整场3对3结算'}</p></div><div className="pc-header-actions">{accountControl}<button onClick={closeScreen} aria-label={screen==='opponents'?'返回队伍设置':'关闭挑战模式'}>{screen==='opponents'?'← 返回队伍设置':'✕'}</button></div></header>
  {!memberId?<div className="pc-empty"><p>登录会员后，设置队伍并转入游戏币即可加入挑战。</p><button onClick={()=>requestMemberLogin()}>登录会员</button></div>:<>
  {error&&<div className="pc-error" role="alert">{error}{pending.current&&<button disabled={busy} onClick={()=>void perform(pending.current!.input)}>重试同步</button>}</div>}
  {playback?<div className="pc-playback" key={playback.battle.id+':'+playback.battle.startedAt}>
   <div className="pc-versus"><b>{playback.match.attacker}</b><span>VS · {playback.match.stake} 币</span><b>{playback.match.defender}</b></div>
   <div className="pc-duel-shell">{battleTeam(0)}<iframe ref={frame} src="/poke-arena/lite/index.html" title="玩家挑战战斗画面" onLoad={()=>frame.current?.contentWindow?.postMessage({type:'poke-ping'},location.origin)}/>{battleTeam(1)}</div>
   <div className="pc-battle-result">{elapsed*1000>=playback.battle.duration?(playback.match.won?'本场胜利，队伍游戏币 +':'本场落败，队伍游戏币 −')+playback.match.stake:'双方自动战斗中 · 胜负已由服务器确认，关闭页面仍会计入战绩'}</div>
   <button onClick={()=>{setPlayback(null);setReady(false);void load().catch(()=>{})}}>返回舞台</button>
  </div>:<>
  <div className="pc-funds"><span>会员余额 <b>{view?.balance??'…'}</b></span><span>队伍资金 <b>{own?.bankroll??0}</b></span><span>{own?.wins??0} 胜 / {own?.losses??0} 负</span></div>
  <div className="pc-refresh-row"><small>{loadedAt?'上次刷新 '+new Date(loadedAt).toLocaleTimeString('zh-CN'):'正在加载…'}</small><button disabled={busy||loading} onClick={()=>{setError('');void load().catch(cause=>setError(cause.message))}}>{loading?'刷新中…':'手动刷新'}</button></div>
  {screen==='opponents'?<>
   {own?.status==='active'?<section className="pc-team-section"><h3>我的出场顺序 <small>直接拖动卡片换位</small></h3><div className="pc-team">{team.map((i,slot)=><PokeTeamDragCard key={slot} slot={slot} name={POKEMON[i].name} locked={busy||locked} onReorder={reorder}><span className="pc-slot">{slot+1}号出场</span>{picture(i)}<b>{POKEMON[i].name}</b></PokeTeamDragCard>)}</div></section>:<p className="pc-note">请先返回竞技台保存出战队伍并携带游戏币，再挑战其他训练家。</p>}
   <section className="pc-trainer-list" aria-label="已报名训练家"><h3>已设置出战队伍的训练家</h3>{view?.stages.filter(stage=>stage.memberId!==memberId).length?<div className="pc-trainer-grid">{view.stages.filter(stage=>stage.memberId!==memberId).map(stage=><article className="pc-trainer-row" key={stage.memberId}>
     <div className="pc-trainer-identity"><div><h3 title={stage.nickname}>{stage.nickname}</h3><small>{stage.lockedUntil>now?'对战中':'可挑战'}</small></div><div className="pc-thumbs">{stage.team.map(i=><span key={i}>{picture(i)}</span>)}</div></div>
     <div className="pc-row-stat"><small>队伍游戏币</small><strong>{stage.bankroll.toLocaleString()}</strong></div>
     <div className="pc-row-stat"><small>挑战战绩</small><strong>{stage.wins}胜 / {stage.losses}负</strong></div>
     <label className="pc-row-stat pc-row-stake"><small>挑战游戏币 · ≤{stakeLimit(stage)}</small><input type="number" inputMode="numeric" step={1} min={1} max={stakeLimit(stage)} aria-label={'挑战 '+stage.nickname+' 的游戏币'} value={chosenStake(stage)} disabled={busy||own?.status!=='active'||stakeLimit(stage)<1} onChange={event=>setChallengeStakes(current=>({...current,[stage.memberId]:Number(event.target.value)}))}/></label>
     <button className="pc-primary" aria-label={'挑战 '+stage.nickname} title={'本次挑战 '+chosenStake(stage)+' 游戏币'} disabled={busy||locked||stage.lockedUntil>now||own?.status!=='active'||own?.pending||!Number.isSafeInteger(chosenStake(stage))||chosenStake(stage)<1||chosenStake(stage)>stakeLimit(stage)} onClick={()=>void perform({action:'match',order:team,targetId:stage.memberId,stake:chosenStake(stage)})}>挑战</button>
    </article>)}</div>:<p className="pc-note">暂无其他训练家报名。稍后可点击“手动刷新”查看。</p>}</section>
   <section className="pc-history-section"><h3>我的最近挑战</h3>{view?.history.length?view.history.map(row=><button className="pc-history" key={row.id} disabled={busy} onClick={()=>void watch(row.id)}><span>{row.attacker} 对 {row.defender}</span><b data-won={row.won}>{row.won?'+':'−'}{row.stake}</b><small>查看对战 ›</small></button>):<p className="pc-note">离线期间的挑战也会登记在这里。</p>}</section>
  </>:<>
  <section className="pc-team-section"><h3>{active?'出战队伍 · 本次顺序':'出战队伍'} <small>拖动调整挑战顺序；防守每场随机出场</small></h3>
   <div className="pc-team">{[0,1,2].map(slot=><PokeTeamDragCard key={slot} slot={slot} name={POKEMON[team[slot]]?.name??'待选择宠物'} locked={busy||locked||Boolean(own?.pending)} onReorder={reorder}><span className="pc-slot">{slot+1}号出场</span>{team[slot]!==undefined?picture(team[slot]):<img src={ballSprite('poke-ball')} alt="待选择"/>}
    <b>{POKEMON[team[slot]]?.name??'待选择'}</b>{!active&&<button type="button" disabled={busy} onClick={()=>{setPetQuery('');setPickerSlot(slot)}} aria-label={`从图鉴选择第${slot+1}只宠物`}>从图鉴选择</button>}
   </PokeTeamDragCard>)}</div>
   {!active?<><div className="pc-settings"><label>队伍携带游戏币<input type="number" min={1} max={view?.balance} value={bankroll} onChange={e=>{depositEdited.current=true;setBankroll(Number(e.target.value))}}/><small>会员可转入 {view?.balance??0} 币</small></label><label>每场最多押币<input type="number" min={1} value={maxStake} onChange={e=>setMaxStake(Number(e.target.value))}/><small>按双方设置及剩余资金取较小值</small></label></div>
    </>:null}
   <div className="pc-actions pc-deploy-actions"><button className="pc-primary" disabled={busy||loading||active||locked||!setupValid} onClick={confirmTeam}>{active?'队伍已确定':'确定出战队伍'}</button><button disabled={busy||loading||(active?(own?.status!=='active'||own?.pending):locked||!setupValid)} onClick={findOpponent}>找人挑战</button></div>
   {!active&&<p className={setupIssue||locked?'pc-setup-issue':'pc-note'}>{locked?'上一场仍在进行，结束后可重新设置。':setupIssue||'确定出战队伍：只报名待战；找人挑战：进入列表主动选择对手。'}<small>挑战使用会员游戏币，不含浏览器游戏币；确认后才会转入队伍资金。</small></p>}
   {active&&<><p className="pc-note">{locked?'本场对战进行中，可先查看对手，结束后再发起挑战。':own?.status==='parked'?'已退出，剩余游戏币待领取。':'队伍已确定，可以离开页面等待其他训练家挑战，也可以点击“找人挑战”主动选择对手。'}</p><button disabled={busy||locked||own?.pending} onClick={()=>void perform({action:'exit'})}>退出并取回 {own?.bankroll??0} 游戏币</button></>}
   <button className="pc-view-trainers" disabled={busy} onClick={chooseOpponent}>查看已报名训练家和战绩 →</button>
   {own?.status==='parked'&&<p className="pc-note">队伍已退出舞台。剩余游戏币仍保留在队伍中，浏览器游戏币袋有空位后可继续领取。</p>}
   <p className="pc-note">报名后即使离线，也会被其他玩家挑战。获胜从对方队伍赢同额游戏币，输光则下台。对战中锁定资金，结束后可退出取回；退出后才能更换队员；防守每场随机出场。挑战使用报名时的等级，战绩独立于常规场。</p>
  </section>

  </>}
  </>}
  {pickerSlot!==null&&<div className="pc-dex-backdrop" onClick={()=>setPickerSlot(null)}><section className="pc-pet-picker" role="dialog" aria-modal="true" aria-label="从图鉴选择宠物" onClick={e=>e.stopPropagation()}><header><div><h3>从图鉴选择第 {pickerSlot+1} 只宠物</h3><p>已拥有的初始形态可出战；已在队伍中的宠物会交换位置。</p></div><button onClick={()=>setPickerSlot(null)} aria-label="关闭选宠图鉴">✕</button></header><div className="pc-dex-regions" role="group" aria-label="出战图鉴地区">{['全部',...DEX_REGIONS.filter(name=>options.some(i=>catalogRegion(POKEMON[i].dex)===name))].map(name=><button key={name} type="button" aria-pressed={petRegion===name} onClick={()=>setPetRegion(name)}>{name}</button>)}</div><input aria-label="搜索出战图鉴" placeholder="搜索名字或编号" value={petQuery} onChange={e=>setPetQuery(e.target.value)}/><div className="pc-pet-picker-grid">{options.filter(i=>(petRegion==='全部'||catalogRegion(POKEMON[i].dex)===petRegion)&&(!petQuery||POKEMON[i].name.includes(petQuery)||catalogNumber(POKEMON[i].dex).includes(petQuery.toUpperCase()))).sort((a,b)=>POKEMON[a].dex-POKEMON[b].dex).map(i=><button type="button" key={i} className={team.includes(i)?'in-team':''} onClick={()=>choosePet(i)}><small>#{catalogNumber(POKEMON[i].dex)}</small>{picture(i)}<b>{POKEMON[i].name}</b><small>{(TYPES[POKEMON[i].dex]??[POKEMON[i].type]).join(' / ')}</small><small>{team.includes(i)?'队伍第 '+(team.indexOf(i)+1)+' 位':'选择出战'}</small></button>)}</div>{!options.length&&<p className="pc-note">请先在常规模式领取初始宠物。</p>}</section></div>}
  {confirmJoin&&<div className="pc-confirm"><section><h3>{confirmAction==='enroll'?'确定出战队伍？':'保存队伍并寻找对手？'}</h3><p>从会员余额转入 <b>{bankroll}</b> 游戏币作为队伍资金。你离线期间，这支队伍也可能被挑战。</p><p>每场押币不超过 <b>{maxStake}</b> 游戏币。{confirmAction==='enroll'?'确认后只登记队伍，不会主动开始对战。':'确认后进入对手列表，由你选择训练家并发起挑战。'}</p><div><button onClick={()=>setConfirmJoin(false)}>返回设置</button><button className="pc-primary" disabled={busy} onClick={()=>void confirmAndBegin()}>{confirmAction==='enroll'?'确定出战队伍':'保存并找人挑战'}</button></div></section></div>}
  </>}
 </section></div>
}
