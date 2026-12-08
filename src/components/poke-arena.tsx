import { GAME_RANKINGS_ENABLED } from '#/lib/game-rankings'
import { allowGuestRound, consumeGuestRound } from '#/lib/coin-guest-trial'
import { applyPokeInput } from '#/lib/poke-arena'
import { readCoinBalance,spendBrowserCoinBalance,addCoinBalance,COIN_BALANCE_EVENT } from '#/lib/coin-wallet'
import { useCallback,useEffect,useRef,useState } from 'react'
import type { ReactNode,PointerEvent as ReactPointerEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { MemberAccountButton } from './member-account'
import { useWantedGameplayRunning } from './member-playtime-tracker'
import { requestMemberLogin,useMemberSession } from '#/lib/member-client'
import { pokeHealth,catalogNumber,catalogRegion,DEX_REGIONS,isDigimon,isTailedBeast,evolutionHint,matchupHint,BALLS,BASES,ballSprite,captureChance,captureRarity,captureBattleCount,COLORS,LEGENDS,newPokeState,POKEMON,REGIONS,STARTER_GROUPS,STARTER_PICK_COUNT,sprite,TYPES,TYPE_NAMES,TYPE_MATCHUPS,type Unit,type BattleEvent,type PokeInput,type PokeState } from '#/lib/poke-arena'
import type { Locale } from '#/lib/ggemu'
import spriteBounds from '#/lib/poke-arena-sprite-bounds.json'
import './poke-arena.css'
import { PokeOfflineSession } from '#/lib/poke-offline-client'
import { leagueBets } from '#/lib/poke-operation-recovery'

type View={state:PokeState|null;balance:number;serverNow?:number;authenticated?:boolean;preview?:boolean}
type RankRow={member_id:string;nickname:string;value:number;pokemon_index?:number}
type Ranks={pokemon:RankRow[];wins:RankRow[];streak:RankRow[];level:RankRow[]}
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))

function TeamPortrait({index}:{index?:number}){
  if(index===undefined)return <div className="pa-team-portrait pa-unknown-portrait"><img src={ballSprite('poke-ball')} alt="未知宠物"/></div>
  const bounds=(spriteBounds as Record<string,number[]>)[POKEMON[index].dex]??[0,0,96,96,96,96]
  const [x,y,width,height,canvasWidth,canvasHeight]=bounds,scale=100/Math.max(width,height)
  return <div className="pa-team-portrait"><img src={sprite(index)} alt="" style={{width:`${canvasWidth*scale}%`,height:`${canvasHeight*scale}%`,left:`${(100-width*scale)/2-x*scale}%`,top:`${(100-height*scale)/2-y*scale}%`}}/></div>
}

function TeamDragCard({slot,locked,name,onReorder,children}:{slot:number;locked:boolean;name:string;onReorder:(from:number,to:number)=>void;children:ReactNode}){
  const origin=useRef<{id:number;x:number;y:number;active:boolean}|null>(null)
  const [offset,setOffset]=useState<{x:number;y:number}|null>(null)
  const finish=(event:ReactPointerEvent<HTMLDivElement>,cancel=false)=>{
    const start=origin.current
    if(!start||start.id!==event.pointerId)return
    let target=slot
    if(start.active&&!cancel&&!locked){
      const cards=event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[data-team-slot]')??[]
      for(const card of cards){
        if(Number(card.dataset.teamSlot)===slot)continue
        const r=card.getBoundingClientRect()
        if(event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom)target=Number(card.dataset.teamSlot)
      }
    }
    origin.current=null;setOffset(null)
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId)
    if(target!==slot)onReorder(slot,target)
  }
  return <div data-team-slot={slot} className={`pa-team-row pa-reorder-card${offset?' is-dragging':''}`} tabIndex={locked?-1:0} aria-label={name+'，第'+(slot+1)+'位，可拖动排序或使用方向键'} style={offset?{transform:`translate(${offset.x}px,${offset.y}px)`}:undefined}
    onPointerDown={event=>{
      if(locked||event.button!==0||(event.target as HTMLElement).closest('input,button,label'))return
      origin.current={id:event.pointerId,x:event.clientX,y:event.clientY,active:false}
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event=>{
      const start=origin.current
      if(!start||start.id!==event.pointerId||locked)return
      const x=event.clientX-start.x,y=event.clientY-start.y
      if(!start.active&&Math.max(Math.abs(x),Math.abs(y))<8)return
      start.active=true;setOffset({x,y})
    }} onPointerUp={event=>finish(event)} onPointerCancel={event=>finish(event,true)}
    onKeyDown={event=>{
      if(locked||event.target!==event.currentTarget)return
      const direction=['ArrowLeft','ArrowUp'].includes(event.key)?-1:['ArrowRight','ArrowDown'].includes(event.key)?1:0
      const count=event.currentTarget.parentElement?.querySelectorAll('[data-team-slot]').length??0
      if(direction){event.preventDefault();const target=slot+direction;if(target>=0&&target<count)onReorder(slot,target)}
    }}>{children}</div>
}

function TeamStatus({mon,index,opponent,active=false,level=1}:{mon?:Unit;index:number;opponent?:number;active?:boolean;level?:number}){
  const data=POKEMON[index],hp=mon?.hp??data.hp,detail=evolutionHint(index,mon,level),hint=detail.includes('命中进化')?'可进化':detail.includes('解锁进化')?'成长中':detail.includes('攻击后还原')?'变身中':detail,matchup=opponent===undefined?null:matchupHint(index,opponent)
  return <div className={`pa-mon-info ${hp<=0?'fainted':''}`}>
    <div className="pa-mon-name"><b>{data.name} <i className="pa-level">Lv.{mon?.level??level}</i></b><span>{hp<=0?'倒下':active?'出战中':'候场'}</span></div>
    <small className="pa-mon-types">{(TYPES[data.dex]??[data.type]).join(' / ')}{matchup&&<em data-matchup={matchup.kind} title={matchup.text}>{matchup.symbol} {matchup.text}</em>}</small>
    <div className="pa-health"><meter aria-label={data.name+'血量'} min={0} max={data.hp} value={hp}/><small>{Math.ceil(hp)} / {data.hp}</small></div>
    <small className="pa-evolution">{hint}</small>
  </div>
}

export function PokeArena({locale}:{locale:Locale;initialChallengeOpen?:boolean}){
  const challengeOpen=false
  const offlineSession=useRef<PokeOfflineSession|null>(null)
  const member=useMemberSession()
  const [state,setState]=useState<PokeState>(newPokeState)
  const stateRef=useRef(state)
  const [captureFighter,setCaptureFighter]=useState(-1)
  useEffect(()=>setCaptureFighter(-1),[state.wild,state.wildEncounter?.battles])
  const [healthNow,setHealthNow]=useState(Date.now())
  useEffect(()=>{const timer=setInterval(()=>setHealthNow(Date.now()),1000);return()=>clearInterval(timer)},[])
  const [playerCoins,setBalance]=useState(0)
  const [browserCoins,setBrowserCoins]=useState(0)
  const balance=browserCoins
  useEffect(()=>{const update=()=>setBrowserCoins(readCoinBalance());update();window.addEventListener(COIN_BALANCE_EVENT,update);window.addEventListener('storage',update);return()=>{window.removeEventListener(COIN_BALANCE_EVENT,update);window.removeEventListener('storage',update)}},[])
  const [busy,setBusy]=useState(false),busyRef=useRef(false)
  const [error,setError]=useState(''),[authenticated,setAuthenticated]=useState(false)
  const [accountRefresh,setAccountRefresh]=useState(0)
  const [dialog,setDialog]=useState<'dex'|'shop'|'rankings'|'types'|null>(null)
  const [choices,setChoices]=useState<number[]>([]),[region,setRegion]=useState(0)
  const [bets,setBets]=useState([0,0,0]),[ball,setBall]=useState('poke-ball'),[quantity,setQuantity]=useState(1)
  const [dexPage,setDexPage]=useState(0),[ownedOnly,setOwnedOnly]=useState(false),[query,setQuery]=useState(''),[dexRegion,setDexRegion]=useState('全部')
  const [ranks,setRanks]=useState<Ranks>({pokemon:[],wins:[],streak:[],level:[]}),[rankTab,setRankTab]=useState<keyof Ranks>('pokemon')
  const [ranksBusy,setRanksBusy]=useState(false),[ranksError,setRanksError]=useState(''),ranksPending=useRef(false)
  const [muted,setMuted]=useState(false),[engineReady,setEngineReady]=useState(false),[frameError,setFrameError]=useState(false)
  const [playback,setPlayback]=useState<BattleEvent|null>(null),[elapsed,setElapsed]=useState(0),[celebrating,setCelebrating]=useState(false)
  useWantedGameplayRunning(Boolean(engineReady && !dialog && !challengeOpen && state.round && elapsed * 1000 < state.round.duration))
  const rendererUrl='/poke-arena/lite/index.html'
  const frame=useRef<HTMLIFrameElement>(null),clockOffset=useRef(0),pending=useRef<{operationId:string;input:PokeInput}|null>(null)
  const roundCursor=useRef({id:'',index:-1}),finishing=useRef('')
  const retryAfter=useRef(0)
  const emit=useCallback((event:Record<string,unknown>)=>{frame.current?.contentWindow?.postMessage({type:'poke-view',event},location.origin)},[])
  const commit=useCallback((view:View)=>{if(view.state){stateRef.current=view.state;setState(view.state);const wagers=leagueBets(view.state.round);if(wagers)setBets(wagers)}setBalance(view.balance);if(view.serverNow)clockOffset.current=view.serverNow-Date.now();setAuthenticated(view.authenticated!==false)},[])
  useEffect(()=>{
    let active=true
    pending.current=null;setPlayback(null);setEngineReady(false);setFrameError(false)
    commit({state:newPokeState(),balance:0,authenticated:false});setBusy(true);busyRef.current=true;setError('')
    if(!member?.id){
      let state=newPokeState()
      try{const saved=localStorage.getItem('poke-guest-trial-state-v1');if(saved)state=JSON.parse(saved)}catch{}
      commit({state,balance:readCoinBalance(),authenticated:false});setBusy(false);busyRef.current=false
      return()=>{active=false;busyRef.current=false}
    }
    const session=new PokeOfflineSession(member.id);offlineSession.current=session
    void session.open().then(view=>{if(active)commit(view)}).catch(error=>{if(active)setError(error.message)}).finally(()=>{if(active){setBusy(false);busyRef.current=false}})
    const leave=()=>{void session.close().catch(()=>{})}
    window.addEventListener('pagehide',leave)
    return()=>{active=false;window.removeEventListener('pagehide',leave);leave();if(offlineSession.current===session)offlineSession.current=null}
  },[member?.id,commit,accountRefresh])
  async function syncOffline(exit=false){
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setError('')
    try{
      const view=(await offlineSession.current?.settle(exit))??(!exit?await offlineSession.current?.refresh():undefined)
      if(view)commit({...view,authenticated:true})
      if(exit)window.location.href='/'+locale+'/mahjong'
    }catch(error){setError(error instanceof Error?error.message:'同步未完成，本地进度已保留')}
    finally{busyRef.current=false;setBusy(false)}
  }
  function exportOffline(){
    const data=member?.id?localStorage.getItem('poke-offline-session-v1:'+member.id):localStorage.getItem('poke-guest-trial-state-v1')
    if(!data)return
    const url=URL.createObjectURL(new Blob([data],{type:'application/json'})),link=document.createElement('a')
    link.href=url;link.download='宝可梦竞技台-本地进度.json';link.click();URL.revokeObjectURL(url)
  }
  const perform=useCallback(async(input:PokeInput)=>{
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setError('')
    const previous=stateRef.current
    try{
      let view:View
      if(!member?.id){
        const starting=input.action==='start'||input.action==='capture-fight'
        if(starting&&!allowGuestRound('poke-arena'))return undefined
        const result=applyPokeInput(previous,input,Date.now(),Math.random,crypto.randomUUID())
        if(result.delta<0&&readCoinBalance() < -result.delta)throw new Error('浏览游戏币不足')
        if(starting&&!consumeGuestRound('poke-arena'))return undefined
        if(result.delta<0&&!spendBrowserCoinBalance(-result.delta))throw new Error('浏览游戏币不足')
        if(result.delta>0)addCoinBalance(result.delta)
        localStorage.setItem('poke-guest-trial-state-v1',JSON.stringify(result.state))
        view={state:result.state,balance:readCoinBalance(),authenticated:false}
      }else{
      if(!authenticated||!offlineSession.current){requestMemberLogin();throw new Error('请先连接会员账户')}
      view=await offlineSession.current.act(input)
      }
      if(input.action==='throw'&&previous.wild!==null){emit({kind:'throw',index:previous.wild,ball:input.ball,caught:view.state?.message.startsWith('捕捉成功！')===true});await wait(4200)}
      if(input.action==='team'||input.action==='start')setPlayback(null)
      if(input.action==='finish'){setCelebrating(true);window.setTimeout(()=>setCelebrating(false),2300)}
      commit(view)
      return view
    }catch(cause){retryAfter.current=Date.now()+3000;setError(cause instanceof Error?cause.message:'操作失败，请重试');return undefined}
    finally{busyRef.current=false;setBusy(false)}
  },[commit,emit,member?.id,authenticated,playerCoins])
  const recoveredOperation=useRef('')
  useEffect(()=>{
    const operation=pending.current
    if(busy||!authenticated||!operation||recoveredOperation.current===operation.operationId)return
    recoveredOperation.current=operation.operationId
    void perform(operation.input)
  },[busy,authenticated,perform])
  useEffect(()=>{
    const listener=(event:MessageEvent)=>{if(event.origin===location.origin&&event.source===frame.current?.contentWindow&&event.data?.type==='poke-ready'){setEngineReady(true);setFrameError(false)}}
    window.addEventListener('message',listener);return()=>window.removeEventListener('message',listener)
  },[])
  useEffect(()=>{if(!state.initial.length)return;const timer=window.setTimeout(()=>{if(!engineReady)setFrameError(true)},30000);return()=>clearTimeout(timer)},[state.initial.length,engineReady])
  useEffect(()=>{if(engineReady)emit({kind:'mute',muted})},[engineReady,muted,emit])
  useEffect(()=>{
    if(!engineReady||state.round||celebrating)return
    setPlayback(null)
    emit(state.wild!==null?{kind:'capture',index:state.wild}:{kind:'idle',team:state.team})
  },[engineReady,state.round,state.wild,state.team,celebrating,emit])
  useEffect(()=>{
    const round=state.round
    if(!round)return
    if(roundCursor.current.id!==round.id){roundCursor.current={id:round.id,index:-1};finishing.current=''}
    const tick=()=>{
      const time=Math.max(0,(Date.now()+clockOffset.current-round.startedAt)/1000);setElapsed(time)
      let last=roundCursor.current.index
      while(last+1<round.events.length&&round.events[last+1].t<=time)last++
      if(last>roundCursor.current.index){
        const start=roundCursor.current.index<0&&time>2?last:roundCursor.current.index+1
        for(let i=start;i<=last;i++)if(engineReady)emit(round.events[i] as unknown as Record<string,unknown>)
        setPlayback(round.events[last]);if(engineReady)roundCursor.current.index=last
      }
      if(Date.now()<retryAfter.current||busyRef.current)return
      if(pending.current){void perform(pending.current.input);return}
      if(time*1000>=round.duration&&finishing.current!==round.id){finishing.current=round.id;void perform({action:'finish',roundId:round.id}).then(view=>{if(!view)finishing.current=''})}
      else{const due=round.events.find((e,index)=>e.kind==='bout'&&e.t<time&&!(round.levelledBouts??[]).includes(index));if(due)void perform({action:'settle',roundId:round.id,slot:due.ally})}
    }
    tick();const timer=window.setInterval(tick,100);return()=>clearInterval(timer)
  },[state.round,engineReady,perform,emit])
  const refreshRanks=useCallback(async()=>{
    if(ranksPending.current)return
    ranksPending.current=true;setRanksBusy(true);setRanksError('')
    try{const response=await fetch('/api/poke-arena?rankings=1&refresh=1',{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error);setRanks(data.rankings)}
    catch{setRanksError('排行榜暂时无法读取，请手动重试')}
    finally{ranksPending.current=false;setRanksBusy(false)}
  },[])
  useEffect(()=>{if(dialog==='rankings')void refreshRanks()},[dialog,refreshRanks])
  const picksNeeded=STARTER_PICK_COUNT-state.initial.length,starterPreview=[...state.initial,...choices]
  const choose=(index:number)=>setChoices(current=>current.includes(index)?current.filter(i=>i!==index):current.length<picksNeeded?[...current,index]:current)
  const toggleTeam=(index:number)=>{const team=state.team.includes(index)?state.team.filter(i=>i!==index):state.team.length<3?[...state.team,index]:state.team;if(team===state.team){setError('队伍已满，请先移出一只宠物');return}void perform({action:'team',indices:team})}
  const reorder=(from:number,to:number)=>{const team=[...state.team];const [index]=team.splice(from,1);team.splice(to,0,index);void perform({action:'team',indices:team})}
  const openDex=()=>{setOwnedOnly(false);setDexPage(0);setQuery('');setDexRegion('全部');setDialog('dex')}
  const hasInitial=state.initial.length>0,round=state.round,wild=celebrating?null:state.wild,locked=busy||Boolean(round)||celebrating
  const revealed=new Set(round?.events.filter(e=>e.kind==='deploy'&&e.t<=elapsed).map(e=>e.enemy)??(playback?.kind==='finish'?[0,1,2]:[]))
  const currentUnits=playback?.units
  const battlePortraits=<div className="pa-battle-portraits" aria-label="双方宠物存活状态">{[0,1].map(side=><div className="pa-battle-side" key={side}><span>{side===0?'我方':'对方'}</span>{[0,1,2].map(slot=>{
    const mon=currentUnits?.[side]?.[slot]
    const index=side===0?(mon?.index??state.team[slot]):revealed.has(slot)?mon?.index:undefined
    const defeated=Boolean(mon&&mon.hp<=0)
    const name=index===undefined?'待出场宠物':POKEMON[index].name
    return <div key={slot} className={`pa-battle-mini ${defeated?'defeated':''}`} title={name+(defeated?' · 已败':'')} aria-label={name+(defeated?'已败':'')}><img src={index===undefined?ballSprite('poke-ball'):sprite(index)} alt={name}/>{defeated&&<b aria-hidden="true">×</b>}</div>
  })}</div>)}</div>
  const opponentOf=(side:number)=>{if(!playback)return undefined;const slot=side===0?playback.enemy:playback.ally;return side===0&&!revealed.has(slot)?undefined:playback.units[1-side][slot]?.index}
  const enemyTeam=<section className="pa-enemy-team"><div className="pa-section-heading"><h2><span className="pa-wide-label">对手队伍 / TEAM B</span><span className="pa-short-label">对手队伍</span> <small>3/3</small></h2></div><p className="pa-muted">出场前以宠物球隐藏 · 按顺序接力</p><div className="pa-team-list">{[0,1,2].map(slot=>{const mon=currentUnits?.[1][slot],hidden=!mon||!revealed.has(slot);return <div key={slot} className={`pa-team-row pa-enemy-row ${!hidden&&mon.hp<=0?'fainted':''}`}><TeamPortrait index={hidden?undefined:mon.index}/>{hidden?<div><b>未知宠物 {slot+1}</b><small>等待出场</small></div>:<TeamStatus mon={mon} index={mon.index} opponent={opponentOf(1)} active={Boolean(round)&&playback?.enemy===slot}/>}</div>})}</div><div className="pa-terrain-notes"><p>水系可在水中战斗</p><p>仅限水域的宠物跃起攻击</p><p>飞行宠物可飞越水面</p></div></section>
  const known=new Set([...state.seen,...(round?.events.filter(e=>e.t<=elapsed).flatMap(e=>[e.units[0][e.ally].index,e.units[1][e.enemy].index])??[])])
  const dex=POKEMON.filter(p=>(dexRegion==='全部'||catalogRegion(p.dex)===dexRegion)&&(!ownedOnly||state.owned.includes(p.index))&&(!query||(known.has(p.index)&&p.name.includes(query))||String(p.dex).includes(query)||catalogNumber(p.dex).includes(query.toUpperCase()))).sort((a,b)=>a.dex-b.dex)
  const captureBattles=captureBattleCount(state),captureOptions=state.owned.filter(index=>BASES.includes(index)&&!state.wildEncounter?.fighters?.includes(index)&&pokeHealth(state,index,healthNow+clockOffset.current)>=POKEMON[index].hp)
  const totalBet=bets.reduce((a,b)=>a+b,0)
  const updateBet=(slot:number,value:number)=>setBets(current=>current.map((v,i)=>i===slot?Math.min(100,Math.max(0,Math.floor(value)||0)):v))

  const startBattleButton=<button className="pa-primary" disabled={locked||!engineReady||state.team.length!==3||totalBet>balance||state.team.some(index=>pokeHealth(state,index,healthNow+clockOffset.current)<POKEMON[index].hp)} onClick={()=>void perform({action:'start',bets})}>{round?'对战进行中…':busy?'正在确认…':!engineReady?'竞技台加载中…':'开始对战 →'}</button>

  return <div className="poke-page">
    <div className="pa-topbar"><header className="pa-header"><div><Link to="/$locale/original-games" params={{locale}} className="pa-back">← 原创游戏</Link><h1>宝可梦竞技台 <span>BETA2.0</span></h1><p className="pa-game-subtitle">水陆竞技场 / 游动 · 闪避 · 进化 · 决胜</p></div><div className="pa-header-actions"><MemberAccountButton locale={locale}/></div></header>
    <div className="pa-status"><span>可用游戏币 <strong>{balance}</strong></span><span>拥有 {state.owned.length} · 胜场 {state.wins} · 连胜 {state.streak}</span><div className="pa-toolbar" aria-label="竞技台功能"><button onClick={()=>openDex()} disabled={!hasInitial}><span className="pa-wide-label">收集图鉴</span><span className="pa-short-label">图鉴</span></button><button onClick={()=>setDialog('shop')} disabled={!hasInitial}><span className="pa-wide-label">宠物球商店</span><span className="pa-short-label">商店</span></button><span className="pa-challenge-entry">单机模式</span><button disabled={busy||!authenticated} onClick={()=>void syncOffline(false)}>手动同步</button><button disabled={busy||!authenticated} onClick={()=>void syncOffline(true)}>保存并退出</button><button onClick={exportOffline}>导出本地进度</button>{GAME_RANKINGS_ENABLED && <button className="pa-ranking-shortcut" onClick={()=>setDialog('rankings')}><span className="pa-wide-label">排行榜</span><span className="pa-short-label">排行</span></button>}<button onClick={()=>setDialog('types')}><span className="pa-wide-label">属性表</span><span className="pa-short-label">属性</span></button><button className="pa-sound-entry" aria-label={muted?'开启音效':'关闭音效'} aria-pressed={!muted} onClick={()=>setMuted(v=>!v)}><span className="pa-wide-label">{muted?'静音':'音效开'}</span><span className="pa-short-label">音效</span></button></div></div></div>
    {error&&<div className="pa-message error" role="alert">{error}{pending.current&&<button onClick={()=>{const input=pending.current?.input;if(input)void perform(input)}}>重试同步</button>}</div>}
    {!authenticated&&!!member?<section className="pa-welcome"><h2>{busy?'正在连接账户…':'登录后使用账户游戏币'}</h2><p>押币、买球和宠物进度保存在会员账户中。</p><button className="pa-primary" onClick={requestMemberLogin}>登录会员账户</button><button disabled={busy} onClick={()=>setAccountRefresh(v=>v+1)}>重新连接</button></section>:(!hasInitial||state.initial.length===3&&!round)?<section className="pa-welcome"><div className="pa-eyebrow">你的冒险，从九位伙伴开始</div><h2>{hasInitial?'补领 6 只初始伙伴':'选择初始伙伴'}</h2><p>{hasInitial?'原先的 3 只继续保留，补选的伙伴会编入尚未设置的队伍。':'任选 9 只，可跨地区混搭。按选择顺序每 3 只编成一队，领取后不能重选。'}</p>{[0,1,2].map(team=><section key={team}><b>队伍 {team+1}</b><div className="pa-initial-team">{[0,1,2].map(offset=>team*3+offset).map(slot=><div key={slot}>{starterPreview[slot]!==undefined?<><img src={sprite(starterPreview[slot])} alt=""/><b>{POKEMON[starterPreview[slot]].name}</b></>:<span>选择伙伴 {slot+1}</span>}</div>)}</div></section>)}<div className="pa-region-tabs">{REGIONS.map((name,i)=><button key={name} aria-pressed={region===i} onClick={()=>setRegion(i)}>{name.replace('御三家','')}</button>)}</div><div className="pa-starters">{STARTER_GROUPS[region].map(index=><button key={index} className={choices.includes(index)?'selected':''} disabled={busy||state.initial.includes(index)} onClick={()=>choose(index)}><span>#{catalogNumber(POKEMON[index].dex)}</span><img src={sprite(index)} alt={POKEMON[index].name}/><b>{POKEMON[index].name}</b><small style={{color:'#'+COLORS[POKEMON[index].type]}}>{POKEMON[index].type} · HP {POKEMON[index].hp}</small><em>{state.initial.includes(index)?'已领取':choices.includes(index)?'已选择':'选择伙伴'}</em></button>)}</div><button className="pa-primary pa-claim" disabled={choices.length!==picksNeeded||busy} onClick={()=>void perform({action:'claim',indices:choices})}>{busy?'正在保存…':`确认领取 ${choices.length}/${picksNeeded} 位伙伴`}</button><p className="pa-muted">连续赢下三场完整对战，随机初始宠物会来到竞技台。投球成功后，才能加入收藏。</p></section>:<>
      {wild===null&&<div className="pa-mobile-battle"><span>{`本场预押 ${totalBet} 游戏币`}</span>{startBattleButton}</div>}<main className="pa-layout"><section className="pa-stage-wrap">{battlePortraits}<div className="pa-stage-label"><span>{wild!==null?`野生的${POKEMON[wild].name}出现了` : round?`第 ${Math.floor(elapsed)} 秒 · ${playback?.kind==='bout'?'胜者展示':'对战中'}`:celebrating?'胜利展示':state.message}</span><span>{3-state.streak%3} 胜后可捕捉</span></div><div className="pa-stage"><iframe ref={frame} title="宝可梦竞技台战斗画面" src={rendererUrl} onLoad={()=>{setEngineReady(false);frame.current?.contentWindow?.postMessage({type:'poke-ping'},location.origin)}} allow="autoplay; fullscreen"/><div className={`pa-engine-status ${engineReady?'ready':''}`}>{frameError?<><b>战斗画面加载较慢</b><button onClick={()=>{setFrameError(false);if(frame.current)frame.current.src=rendererUrl+(rendererUrl.includes('?')?'&':'?')+'reload='+Date.now()}}>重新加载画面</button></>:<>正在加载竞技台…<small>正在准备宠物和竞技场</small></>}</div></div></section>
<section className="pa-controls">{wild!==null?<><div className="pa-section-heading"><h2>投球捕捉</h2><span>#{catalogNumber(POKEMON[wild].dex)} · {captureRarity(wild)} · Lv.{!round&&captureFighter>=0?(state.levels[captureFighter]??1):(state.wildEncounter?.level??1)}</span></div><div className="pa-capture-fight"><div className="pa-section-heading"><p>野生宠物 <strong>{state.wildEncounter?.hp??POKEMON[wild].hp}/{POKEMON[wild].hp}</strong></p><small>已出战 {captureBattles}/3</small></div>{captureBattles<3?<><select aria-label="捕捉对战出场宠物" value={captureFighter} disabled={busy||!!round||!captureOptions.length} onChange={event=>setCaptureFighter(Number(event.target.value))}><option value={-1}>{captureOptions.length?'选择出战伙伴':'暂无可出战的伙伴'}</option>{captureOptions.map(index=><option key={index} value={index}>{POKEMON[index].name} · Lv.{state.levels[index]??1}</option>)}</select><button type="button" disabled={busy||!!round||captureFighter<0||!engineReady} onClick={()=>void perform({action:'capture-fight',indices:[captureFighter]})}>{round?'对战中…':'派出对战'}</button></>:<small>{round?'对战中…':'伙伴已全部出战'}</small>}</div><p className="pa-muted">削弱它，再投球。</p><div className="pa-capture-balls">{BALLS.map(item=><button key={item.id} className={ball===item.id?'selected':''} disabled={busy} onClick={()=>setBall(item.id)}><img src={ballSprite(item.id)} alt=""/><b>{item.name}</b><small>库存 {state.balls[item.id]??0}</small>{captureChance(wild,item.id)===0&&<small>不可使用</small>}</button>)}</div><button className="pa-primary" disabled={busy||!!round||!engineReady||(state.balls[ball]??0)===0||captureChance(wild,ball,(state.wildEncounter?.hp??POKEMON[wild].hp)/POKEMON[wild].hp)===0} onClick={()=>void perform({action:'throw',ball})}>{busy?'宠物球摇晃中…':'投掷'+BALLS.find(b=>b.id===ball)?.name}</button><div className="pa-split"><button disabled={busy} onClick={()=>setDialog('shop')}>去商店买球</button><button disabled={busy||!!round} onClick={()=>void perform({action:'leave'})}>离开</button></div></>:<><div className="pa-section-heading"><h2><span className="pa-wide-label">你的队伍 / TEAM A</span><span className="pa-short-label">出战队伍</span> <small>{state.team.length}/3</small></h2><button disabled={locked} onClick={()=>openDex()}>更换宠物</button></div>{state.team.some(index=>pokeHealth(state,index,healthNow+clockOffset.current)<POKEMON[index].hp)&&<p className="pa-injury">队伍中有宠物正在疗伤，请在图鉴更换，或等待回满血。</p>}<div className="pa-squad-presets" aria-label="三个队伍预设">{[0,1,2].map(slot=>{const team=state.squads?.[slot]??[];const selected=team.length===3&&team.every((index,i)=>state.team[i]===index);const injured=team.some(index=>pokeHealth(state,index,healthNow+clockOffset.current)<POKEMON[index].hp);return <section key={slot} className={selected?'selected':''}><b>队伍 {slot+1}</b><div className="pa-squad-icons">{team.length?team.map(index=><img key={index} src={sprite(index)} alt={POKEMON[index].name} title={POKEMON[index].name}/>):<small>未保存</small>}</div><button type="button" disabled={locked||team.length!==3||injured||selected} onClick={()=>void perform({action:'team',indices:team})}>{selected?'使用中':injured?'疗伤中':'使用'}</button><button type="button" disabled={locked||state.team.length!==3} onClick={()=>void perform({action:'save-team',slot,indices:[...state.team]})}>保存当前</button></section>})}</div><div className="pa-wager-presets"><span>每只押币</span>{[0,10,50,100].map(amount=><button key={amount} type="button" disabled={locked} aria-pressed={bets.every(value=>value===amount)} onClick={()=>setBets([amount,amount,amount])}>{amount===0?'全清':amount+' 币'}</button>)}</div><div className="pa-team-list">{state.team.map((base,slot)=>{const mon=currentUnits?.[0][slot],index=mon?.index??base;return <TeamDragCard key={base} slot={slot} locked={locked} name={POKEMON[index].name} onReorder={reorder}><TeamPortrait index={index}/><div><TeamStatus mon={mon} index={index} level={state.levels[base]??1} opponent={opponentOf(0)} active={Boolean(round)&&playback?.ally===slot}/></div><label>押币 0—100<input aria-label={POKEMON[index].name+'押币'} type="number" inputMode="numeric" min={0} max={100} step={1} value={bets[slot]} disabled={locked} onChange={e=>updateBet(slot,Number(e.target.value))}/><span className="pa-wager-step"><button type="button" aria-label={POKEMON[index].name+'减少10币'} disabled={locked||bets[slot]<=0} onClick={()=>updateBet(slot,bets[slot]-10)}>−10</button><button type="button" aria-label={POKEMON[index].name+'增加10币'} disabled={locked||bets[slot]>=100} onClick={()=>updateBet(slot,bets[slot]+10)}>＋10</button></span></label></TeamDragCard>})}{Array.from({length:Math.max(0,3-state.team.length)},(_,slot)=><button key={'empty-'+slot} type="button" className="pa-team-empty" disabled={locked} onClick={()=>{openDex();setOwnedOnly(true)}}><span className="pa-plus">＋</span><b>选择出战宠物</b><small>从图鉴选择健康伙伴</small></button>)}</div><div className="pa-bet-summary"><span>本场预押</span><strong>{totalBet} 游戏币</strong></div><p className="pa-muted pa-wager-help">每只宠物首次出战结算一次：获胜返还本金加同额奖励，落败扣除本金。游戏币场开战后不能取消押币。</p></>}
      <div className="pa-side-summary"><b>SQUARE ARENA</b><strong>{String(Math.floor(elapsed/60)).padStart(2,'0')}:{String(Math.floor(elapsed%60)).padStart(2,'0')}</strong><p>中央：完整陆地圆台<br/>外围：正方形水面</p><p>当前 {state.streak} 连胜 · 再赢 {3-state.streak%3} 局可捕捉</p>{GAME_RANKINGS_ENABLED && <button onClick={()=>setDialog('rankings')}>战绩排行榜</button>}</div></section>{enemyTeam}</main>
      <div className="pa-bottom-bar"><div className="pa-footer-notes"><div className="pa-message" aria-live="polite">{state.message}</div></div>{wild===null&&<div className="pa-start-desktop">{startBattleButton}</div>}</div>
    </>}
    {dialog&&<div className="pa-dialog-backdrop" onClick={()=>{if(!busy)setDialog(null)}}><section className="pa-dialog" role="dialog" aria-modal="true" aria-label={dialog==='shop'?'宠物球商店':dialog==='dex'?'宠物图鉴':dialog==='types'?'属性表':'战绩排行榜'} onClick={e=>e.stopPropagation()}><header><div><h2>{dialog==='shop'?'宠物球商店':dialog==='rankings'?'战绩排行榜':dialog==='types'?'18 属性表':'宠物图鉴'}</h2><p>{dialog==='rankings'?'':dialog==='types'?'横向滑动查看完整属性表。':dialog==='shop'?`余额 ${balance} 游戏币 · 大师球每颗 500 游戏币`:''}</p></div><button aria-label="关闭窗口" onClick={()=>setDialog(null)}>✕</button></header>
{dialog==='types'?<><div className="pa-type-scroll"><table className="pa-type-table"><thead><tr><th>攻击／防御</th>{TYPE_NAMES.map(type=><th key={type}>{type}</th>)}</tr></thead><tbody>{TYPE_NAMES.map(attack=><tr key={attack}><th>{attack}</th>{TYPE_NAMES.map(defense=>{const value=TYPE_MATCHUPS[attack][defense];return <td key={defense} data-value={value}>{value===1?'·':value===0.5?'½':value}</td>})}</tr>)}</tbody></table></div></>:dialog==='shop'?<><div className="pa-segment pa-quantity">{[1,5,10].map(q=><button key={q} aria-pressed={quantity===q} onClick={()=>setQuantity(q)}>×{q}</button>)}</div><div className="pa-shop-grid">{BALLS.map(item=><article key={item.id}><img src={ballSprite(item.id)} alt=""/><h3>{item.name}</h3><p>{item.description}</p><strong>{item.purchasable?item.price+' 游戏币 / 个':'活动限定'}</strong><small>已拥有 {state.balls[item.id]??0} 个</small><button disabled={!item.purchasable||locked||balance<item.price*quantity} onClick={()=>void perform({action:'buy',ball:item.id,quantity})}>{item.purchasable?`购买 ×${quantity} · ${item.price*quantity}`:'仅限活动获得'}</button></article>)}</div><p className="pa-muted">购买和库存保存后立即生效。大师球仅用于捕捉神兽和传说宠物。</p></>:dialog==='rankings'?<><div className="pa-section-heading"><button disabled={ranksBusy} onClick={()=>void refreshRanks()}>{ranksBusy?'刷新中…':'手动刷新'}</button></div>{ranksError&&<p role="alert">{ranksError}</p>}<div className="pa-region-tabs">{([['pokemon','宝可梦数量'],['wins','累计胜场'],['streak','最高连胜'],['level','宠物等级']] as const).map(([key,title])=><button key={key} aria-pressed={rankTab===key} onClick={()=>setRankTab(key)}>{title}</button>)}</div><ol className="pa-ranks">{ranks[rankTab].slice(0,10).map((row,index)=><li className={rankTab==='level'?'pa-pet-level-row':undefined} key={row.member_id+':'+(row.pokemon_index??'member')}><span>{index+1}</span>{rankTab==='level'&&row.pokemon_index!==undefined?<><div className="pa-rank-pet"><TeamPortrait index={row.pokemon_index}/><b>{POKEMON[row.pokemon_index].name}</b></div><div className="pa-rank-owner"><small>拥有者</small><b>{row.nickname}</b></div></>:<b>{row.nickname}</b>}<strong>{rankTab==='level'?'Lv.':''}{row.value}</strong></li>)}</ol>{!ranks[rankTab].length&&<div className="pa-empty">还没有记录，完成第一场挑战吧。</div>}</>:<><p className="pa-dex-count">全部宠物 <strong>{POKEMON.length}</strong> 只 · 已拥有 <strong>{state.owned.length}</strong> 只 · 当前筛选 {dex.length} 只</p><div className="pa-dex-regions" role="group" aria-label="图鉴地区">{['全部',...DEX_REGIONS.filter(name=>POKEMON.some(p=>catalogRegion(p.dex)===name))].map(name=><button key={name} type="button" aria-pressed={dexRegion===name} onClick={()=>{setDexRegion(name);setDexPage(0)}}>{name}</button>)}</div><div className="pa-dex-tools"><input aria-label="搜索宠物" placeholder="搜索已见过的名字或图鉴编号" value={query} onChange={e=>{setQuery(e.target.value);setDexPage(0)}}/><label><input type="checkbox" checked={ownedOnly} onChange={e=>{setOwnedOnly(e.target.checked);setDexPage(0)}}/>只看已拥有</label></div><div className="pa-dex-grid">{dex.slice(dexPage*12,(dexPage+1)*12).map(p=>{const seen=known.has(p.index),owned=state.owned.includes(p.index),hp=pokeHealth(state,p.index,healthNow+clockOffset.current),injured=owned&&hp<p.hp;return <article key={p.index} className={injured?'pa-healing':undefined}><div className="pa-dex-card-head"><span>#{catalogNumber(p.dex)}</span><small>{injured?'疗伤中':owned?'已拥有':seen?'已见过':'未发现'}</small></div>{seen?<TeamPortrait index={p.index}/>:<span className="pa-unknown">？</span>}<h3 title={seen?`${p.skill} / ${p.melee}`:undefined}>{seen?p.name:'？？？'}</h3><div className="pa-dex-card-meta">{seen?<span className="pa-capture-tier" data-tier={captureRarity(p.index)} data-legend={LEGENDS.includes(p.index)}>{isTailedBeast(p.index)?'尾兽':isDigimon(p.index)?'数码宝贝':captureRarity(p.index)}</span>:<span>评级：？</span>}{owned&&<small className="pa-dex-level">Lv.{state.levels[p.index]??1}</small>}</div><p>{seen?(TYPES[p.dex]??[p.type]).join('/'):'属性：？'}</p><small className={injured?'pa-dex-hp pa-injury':'pa-dex-hp pa-health'}>{owned?`${Math.ceil(hp)}/${p.hp} 血${injured?' · 疗伤中':''}`:'　'}</small>{owned&&BASES.includes(p.index)?<button disabled={locked||injured&&!state.team.includes(p.index)} onClick={()=>toggleTeam(p.index)}>{state.team.includes(p.index)?'移出队伍':injured?'疗伤中':'加入队伍'}</button>:<span className="pa-muted">{!seen?'等待发现':(isDigimon(p.index)||isTailedBeast(p.index))?'不可捕捉':BASES.includes(p.index)?'需要投球捕获':'战斗中进化'}</span>}</article>})}</div>{!dex.length&&<div className="pa-empty">暂无符合条件的宠物</div>}<footer className="pa-pagination"><button disabled={dexPage===0} onClick={()=>setDexPage(p=>p-1)}>上一页</button><span>{dexPage+1} / {Math.max(1,Math.ceil(dex.length/12))}</span><button disabled={(dexPage+1)*12>=dex.length} onClick={()=>setDexPage(p=>p+1)}>下一页</button></footer></>}
    </section></div>}
  </div>
}
