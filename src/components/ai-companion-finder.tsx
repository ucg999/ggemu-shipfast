import { useEffect, useRef, useState } from 'react'
import { AI_COMPANIONS, COMPANION_GAMES, companionSeats, type AiPersona } from '#/lib/ai-companion-catalog'
import { getCurrentMemberSession } from '#/lib/member-client'
import { mountLocalSettings } from '../../public/shared/ai-companion-local-settings.js'
import './ai-companion-finder.css'

const sessionKey='ucg-ai-companion-session-v1'
export function AiCompanionFinder(){
  const dialog=useRef<HTMLDialogElement>(null),settings=useRef<HTMLDivElement>(null)
  const [persona,setPersona]=useState<AiPersona>('xiaomei'),[gameId,setGame]=useState('dino'),[seats,setSeats]=useState<Record<number,AiPersona|''>>({2:'xiaomei'}),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[inGame,setInGame]=useState(false)
  const game=COMPANION_GAMES.find(g=>g.id===gameId)!,selected=Object.entries(seats).filter(([,p])=>p).map(([slot,p])=>({slot:Number(slot),persona:p}))
  useEffect(()=>{if(settings.current)return mountLocalSettings(settings.current)},[])
  useEffect(()=>{
    const params=new URLSearchParams(location.search);setInGame(params.get('ingame')==='1'&&window.parent!==window)
    if(params.get('companion')==='1'){const g=COMPANION_GAMES.find(g=>g.id===params.get('game'));if(g){setGame(g.id);setSeats({[companionSeats(g)[0]]:'xiaomei'})}open()}
    const show=(event:Event)=>{const g=COMPANION_GAMES.find(g=>g.id===(event as CustomEvent).detail?.game);if(!g)return;setGame(g.id);setSeats({[companionSeats(g)[0]]:'xiaomei'});open()}
    window.addEventListener('ucg-companion-open',show);return()=>window.removeEventListener('ucg-companion-open',show)
  },[])
  function open(){dialog.current?.showModal();setMessage('')}
  function close(){window.dispatchEvent(new Event('ucg-companion-preview-stop'));dialog.current?.close();if(inGame)window.parent.postMessage({type:'ucg-companion-finder-close'},location.origin)}
  function hire(){
    if(busy||!selected.length)return;setBusy(true)
    try{
      const member=getCurrentMemberSession(),session={source:'player-local-v1',ticket:crypto.randomUUID(),owner:member?.id||'guest-local',game,seats:selected,entered:false,nativeCredits:true}
      sessionStorage.setItem(sessionKey,JSON.stringify(session));sessionStorage.removeItem('ucg-ai-companion-pending-v1');window.dispatchEvent(new Event('ucg-companion-preview-stop'))
      if(inGame&&game.id===new URLSearchParams(location.search).get('game')){window.parent.postMessage({type:'ucg-companion-hired'},location.origin);dialog.current?.close()}
      else if(inGame)window.parent.location.assign(game.href);else location.assign(game.href)
    }catch{setBusy(false);setMessage('浏览器未能保存本局选择，请允许本站存储后重试。')}
  }
  return <>
    <button type="button" className="mini-companion-entry" onClick={open}>我要找个陪玩</button>
    <dialog ref={dialog} className="ai-finder" aria-labelledby="ai-finder-title" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
      <header><div><small>AI 陪玩</small><h2 id="ai-finder-title">这局，找个搭子</h2></div><button type="button" aria-label="关闭陪玩选择" disabled={busy} onClick={close}>×</button></header>
      <p className="ai-finder-intro">选个搭子，一起玩。</p>
      <div className="ai-personas" role="group" aria-label="选择智能陪玩">{AI_COMPANIONS.map(p=><button type="button" key={p.id} className="ai-persona" aria-pressed={persona===p.id} disabled={busy} onClick={()=>{setPersona(p.id);setSeats({[companionSeats(game)[0]]:p.id})}}><span className={'ai-avatar ai-avatar--'+p.id} style={{background:p.color}}><img src={`/shared/ai-companion/avatars/${p.id}.webp`} alt={`${p.name}头像`} width="68" height="68" /></span><strong>{p.name}</strong><small>{p.voice}</small><span>{p.style}</span></button>)}</div>
      <label className="ai-game-select">想一起玩什么<select aria-label="陪玩游戏" value={gameId} disabled={busy||inGame} onChange={e=>{const g=COMPANION_GAMES.find(g=>g.id===e.target.value)!;setGame(g.id);setSeats({[companionSeats(g)[0]]:persona})}}>{COMPANION_GAMES.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}</select></label>
      {game.team?<div className="ai-seats" role="group" aria-label="陪玩P位">{companionSeats(game).map(slot=><label key={slot}>{slot}P<select aria-label={`${slot}P陪玩`} value={seats[slot]||''} disabled={busy} onChange={e=>setSeats({...seats,[slot]:e.target.value as AiPersona})}><option value="">空位</option>{AI_COMPANIONS.map(p=><option key={p.id} value={p.id} disabled={Object.entries(seats).some(([s,id])=>Number(s)!==slot&&id===p.id)}>{p.name}</option>)}</select></label>)}</div>:<p className="ai-mode-note">这位搭子会在旁边陪你聊天、加油。</p>}
      <p className="ai-fee-note">人物和语音免费。{game.team?'队友进场和续关仍各消耗1枚游戏内余币。':'语音陪伴开始仍消耗1枚游戏内余币。'}</p>
      <div ref={settings} />
      <footer><div><span>搭子已选好</span></div><button type="button" disabled={busy||!selected.length} onClick={hire}>{busy?'正在进入…':'选好，进入游戏'}</button></footer>
      <p className="ai-finder-status" role="status">{message}</p>
    </dialog>
  </>
}
