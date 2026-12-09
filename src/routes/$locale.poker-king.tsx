import { MemberGameGate } from '#/components/member-game-gate'
import { useWantedGameplayRunning } from '#/components/member-playtime-tracker'
import { PokerWinFireworks } from '#/components/poker-win-fireworks'
import { PokerCreditControls } from '#/components/poker-credit-controls'
import { preparePokerFaces, warmPokerFaces } from '#/lib/poker-card-images'
import { usePokerCoins } from '#/lib/use-poker-coins'
import { GAME_RANKINGS_ENABLED } from '#/lib/game-rankings'
import { MemberWeeklyRewards } from '#/components/member-weekly-rewards'
import { PokerKingRankings } from '#/components/poker-king-rankings'
import type { PokerCoinView } from '#/lib/poker-coin-game'
import { requestMemberLogin } from '#/lib/member-client'
import { PokerGuessGame } from '#/components/poker-guess-game'
import { type PokerGuessResult, type PokerGuessSelection } from '#/lib/poker-guess'
import { PokerLuckyCard, pokerFaceSource } from '#/components/poker-lucky-card'
import { PokerAudio } from '#/lib/poker-king-audio'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { SiteLayout } from '#/components/site-layout'
import { normalizeLocale } from '#/lib/i18n'
import { judgeHand, autoHold, replacementMask, PAYOUTS, type PokerCard } from '#/lib/poker-king'
import '#/styles/poker-king.css'

export const Route = createFileRoute('/$locale/poker-king')({
 head: () => ({ meta: [{ title: '扑克王 · 原创街机扑克' }] }),
 validateSearch: (search:Record<string,unknown>)=>({effectPreview:import.meta.env.DEV&&search.effectPreview==='fullhouse'?'fullhouse':undefined}),
 component: () => <MemberGameGate locale={Route.useParams().locale} name="扑克王"><PokerKingPage/></MemberGameGate>,
})
function PokerKingPage(){
 const search=Route.useSearch()
 return import.meta.env.DEV&&search.effectPreview==='fullhouse'?<PokerGlowPreview/>:<PokerKing/>
}
function PokerGlowPreview(){
 const [celebration,setCelebration]=useState(1)
 const lang=normalizeLocale(Route.useParams().locale)
 const cards=[{rank:14,suit:0},{rank:14,suit:1},{rank:14,suit:2},{rank:13,suit:1},{rank:13,suit:0}]
 return <SiteLayout locale={lang}><div className="pk-page"><header className="pk-heading"><Link to="/$locale/poker-king" params={{locale:lang}} search={{effectPreview:undefined}}>← 返回扑克王</Link><span>效果预览</span></header><main className="pk-machine"><div className="pk-title"><span>♠</span><div><small>THE POKER KING</small><h1>葫芦中奖</h1></div><span>♥</span></div><section className="pk-table"><div className="pk-status">全屏烟花 · 五张牌闪烁金色边框光<small>葫芦及以上牌型</small></div><div className="pk-hand">{cards.map((card,index)=><Card key={index} card={card} held={false} faceDown={false} flipDelay={0} animating={false} highWin disabled onClick={()=>{}}/>)}</div><button type="button" className="pk-play" onClick={()=>setCelebration(value=>value+1)}>再放烟花</button></section></main><PokerWinFireworks key={celebration}/></div></SiteLayout>
}
const suits = ['♠', '♥', '♣', '♦']
const labels = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
function Card({ card, held, onClick, disabled, faceDown, flipDelay, animating, highWin }: { card: PokerCard | undefined; held: boolean; onClick: () => void; disabled: boolean; faceDown: boolean; flipDelay: number; animating: boolean; highWin: boolean }) {
 const suit = suits[card?.suit ?? 0]
 return <button className={`pk-card pk-flip-card ${held ? 'held' : ''} ${faceDown || !card ? 'is-down' : ''} ${animating ? 'is-animating' : ''} ${highWin ? 'pk-high-win' : ''}`} disabled={disabled} onClick={onClick} aria-label={card ? `${card.rank===0?(card.suit===0?'红王（万能）':'黑王（万能）'):labels[card.rank]+suit}${held ? ' 已留牌' : ''}` : '未发牌'} aria-pressed={held}>
 <span className="pk-card-inner" style={{ transitionDelay: `${flipDelay}ms` }}><span className="pk-face pk-front">{card && <img src={pokerFaceSource(card)} decoding="async" alt={card.rank===0?(card.suit===0?'红王（万能）':'黑王（万能）'):labels[card.rank]+suit} draggable={false}/>}</span><span className="pk-face pk-reverse"><img src="/poker-king/cards/back-blue.png" alt="蓝色花纹牌背" draggable={false}/></span></span>
 {held && <span className="pk-held">留牌 HOLD</span>}
 </button>
}
function PokerKing() {
 const lang=normalizeLocale(Route.useParams().locale)
 const wallet=usePokerCoins(), coins=wallet.balance
 const [displayCoins,setDisplayCoins]=useState(coins)
 const displayedCoins=useRef(coins)
 useEffect(()=>{
  const from=displayedCoins.current
  if(coins<=from){displayedCoins.current=coins;setDisplayCoins(coins);return}
  const started=performance.now(),duration=Math.min(2400,Math.max(900,(coins-from)*8))
  let frame=0
  const tick=(now:number)=>{
   const progress=Math.min(1,(now-started)/duration)
   const value=Math.round(from+(coins-from)*(1-Math.pow(1-progress,2)))
   displayedCoins.current=value;setDisplayCoins(value)
   if(progress<1)frame=requestAnimationFrame(tick)
  }
  frame=requestAnimationFrame(tick)
  return()=>cancelAnimationFrame(frame)
 },[coins])
 const [bet,setBet]=useState(1), [hand,setHand]=useState<PokerCard[]>([]), [held,setHeld]=useState<boolean[]>([false,false,false,false,false])
 const [phase,setPhase]=useState<'ready'|'hold'|'done'>('ready'), [result,setResult]=useState(''), [win,setWin]=useState(0)
 const [awardHighlight,setAwardHighlight]=useState('')
 const [celebration,setCelebration]=useState(0)
 function celebrate(name:string){if(PAYOUTS.some(hand=>hand.name===name&&hand.multiplier>=9))setCelebration(value=>value+1)}
 const [guessOpen,setGuessOpen]=useState(false), [guessPending,setGuessPending]=useState<PokerGuessResult | null>(null), [guessLast,setGuessLast]=useState<PokerGuessResult | null>(null), [guessHistory,setGuessHistory]=useState<PokerGuessResult[]>([])
 const guessReceipt=useRef<PokerCoinView | null>(null), roundWon=useRef(false)
 const [lucky,setLucky]=useState<PokerCard | null>(null), [luckyRevealed,setLuckyRevealed]=useState(false)
 const luckyOutcome=useRef<PokerCoinView | null>(null), luckySettled=useRef(false), roundStake=useRef(1)
 const [swap,setSwap]=useState([false,false,false,false,false])
 const audio=useRef<PokerAudio | null>(null), [muted,setMuted]=useState(false)
 const [busy,setBusy]=useState(false), [faceDown,setFaceDown]=useState([true,true,true,true,true])
 useWantedGameplayRunning(phase==='hold'||busy||guessOpen||Boolean(lucky&&!luckyRevealed))
 const [flipDelays,setFlipDelays]=useState([0,0,0,0,0])
 useEffect(warmPokerFaces,[])
 const lock=useRef(false), timers=useRef<ReturnType<typeof setTimeout>[]>([]), roundVersion=useRef(0), roundReset=useRef<ReturnType<typeof setTimeout> | null>(null)
 function sound(kind:Parameters<PokerAudio['play']>[0]){if(!audio.current)audio.current=new PokerAudio();audio.current.unlock();audio.current.play(kind)}
 useEffect(()=>()=>{roundVersion.current++;timers.current.forEach(clearTimeout);if(roundReset.current)clearTimeout(roundReset.current);audio.current?.dispose();audio.current=null},[])
 useEffect(()=>{
  const state=wallet.resume.state
  roundVersion.current++;timers.current.forEach(clearTimeout);timers.current=[];if(roundReset.current)clearTimeout(roundReset.current)
  lock.current=false;setBusy(false);setGuessOpen(false);setGuessPending(null);guessReceipt.current=null
  setSwap([false,false,false,false,false])
  if(!state){setHand([]);setPhase('ready');setWin(0);setResult('');setLucky(null);setFaceDown([true,true,true,true,true]);setAwardHighlight('');roundWon.current=false;return}
  setBet(state.bet);roundStake.current=state.bet;setHand(state.hand);setPhase(state.phase);setWin(state.pool);setResult(state.result)
  roundWon.current=state.handWon;setAwardHighlight(state.handWon?state.result:'');setLucky(state.extra);setLuckyRevealed(!!state.extra);luckySettled.current=!!state.extra
  setFaceDown([false,false,false,false,false]);setHeld(state.phase==='hold'?autoHold(state.hand):[false,false,false,false,false]);setGuessHistory(state.history)
 },[wallet.resume.version])
 function later(fn:()=>void,delay:number){const timer=setTimeout(()=>{timers.current=timers.current.filter(id=>id!==timer);fn()},delay);timers.current.push(timer)}
 function openGuess() {
  if(phase!=='done'||win<1||lock.current||(lucky&&!luckyRevealed))return
  if(roundReset.current){clearTimeout(roundReset.current);roundReset.current=null}
  setGuessLast(null);setGuessOpen(true);sound('hold')
 }
 async function beginGuess(selection:PokerGuessSelection) {
  if(!guessOpen||phase!=='done'||guessReceipt.current||lock.current||win<1)return false
  lock.current=true
  try {
   const response=await wallet.act({action:'guess',selection},true);if(!response)return false
   const receipt=response.state.history.at(-1)!
   guessReceipt.current=response.state;setGuessPending(receipt);setWin(current=>Math.max(0,current-response.cost));sound('deal');return true
  }finally{lock.current=false}
 }
 function revealGuess() {
  const state=guessReceipt.current;if(!state)return
  wallet.revealBalance()
  guessReceipt.current=null;setWin(state.pool);setGuessHistory(state.history);setGuessLast(state.history.at(-1)!);setGuessPending(null)
  sound(state.history.at(-1)!.net>0?'win':'lose')
 }
 function closeGuess(){if(!guessReceipt.current&&!lock.current)setGuessOpen(false)}
 async function startLucky() {
  if(phase!=='done'||roundWon.current||guessOpen||coins<roundStake.current||lock.current||lucky)return
  lock.current=true;setBusy(true)
  try {
   const response=await wallet.act({action:'lucky'},true);if(!response)return
   luckyOutcome.current=response.state;luckySettled.current=false
   if(roundReset.current){clearTimeout(roundReset.current);roundReset.current=null}
   setFaceDown([false,false,false,false,false]);setHeld([false,false,false,false,false]);setSwap([false,false,false,false,false])
   setLuckyRevealed(false);setLucky(response.state.extra);sound('deal')
  }finally{lock.current=false;setBusy(false)}
 }
 function revealLucky() {
  const state=luckyOutcome.current;if(!state||luckySettled.current)return
  wallet.revealBalance()
  luckySettled.current=true;roundWon.current=state.handWon;setLuckyRevealed(true);setResult(state.result);setWin(state.pool);setAwardHighlight(state.handWon?state.result:'')
  if(state.handWon)celebrate(state.result)
  sound(state.pool>=250*state.bet?'jackpot':state.pool>0?'win':'flip')
 }
 async function play() {
  if(lock.current||wallet.funding||!wallet.connected||guessOpen||(lucky&&!luckyRevealed)||(phase!=='hold'&&coins<bet))return
  if(roundReset.current){clearTimeout(roundReset.current);roundReset.current=null}
  lock.current=true;setBusy(true)
  if(phase!=='hold')setCelebration(0)
  const drawing=phase==='hold', changing=drawing?replacementMask(held,swap):Array(5).fill(true), version=++roundVersion.current
  const previousFaces=[...faceDown], closeStarted=performance.now()
  const closeDuration=changing.some((change,index)=>change&&!previousFaces[index])?600:0
  setFlipDelays([0,0,0,0,0]);setFaceDown(changing);sound('deal')
  const response=await wallet.act(drawing?{action:'draw',changing}:{action:'deal',bet},drawing)
  if(roundVersion.current!==version)return
  if(!response){setFaceDown(previousFaces);lock.current=false;setBusy(false);return}
  const state=response.state, next=state.hand
  await Promise.all([
   preparePokerFaces(next.filter((_,index)=>changing[index])),
   new Promise<void>(resolve=>setTimeout(resolve,Math.max(0,closeDuration-(performance.now()-closeStarted)))),
  ])
  if(roundVersion.current!==version)return
  if(!drawing){roundWon.current=false;setGuessLast(null);setLucky(null);setLuckyRevealed(false);luckySettled.current=false;roundStake.current=state.bet;setSwap([false,false,false,false,false]);setHeld([false,false,false,false,false]);setWin(0);setResult('')}
  let count=0
  const delays=changing.map(change=>change?120+count++*320:0)
  setHand(next);setFlipDelays(delays);setFaceDown([false,false,false,false,false])
  changing.forEach((change,index)=>{if(change)later(()=>sound('flip'),delays[index])})
  // CSS staggers the cards in one render instead of one state update per card.
  later(()=>{
   if(roundVersion.current!==version)return
   setFlipDelays([0,0,0,0,0])
   if(drawing){
    wallet.revealBalance()
    roundWon.current=state.handWon;setAwardHighlight(state.handWon?state.result:'');setResult(state.result);setWin(state.pool);setPhase('done');sound(state.pool>=250*state.bet?'jackpot':state.handWon?'win':'lose')
    if(state.handWon)celebrate(state.result)
    if(state.handWon)roundReset.current=setTimeout(()=>{setFaceDown([true,true,true,true,true]);setHeld([false,false,false,false,false]);setSwap([false,false,false,false,false]);roundReset.current=null},1600)
   }else{setSwap([false,false,false,false,false]);setHeld(autoHold(next));setResult(judgeHand(next).name);setPhase('hold')}
   lock.current=false;setBusy(false)
  },count?120+(count-1)*320+600+40:0)
 }

 return <SiteLayout locale={lang}><div className="pk-page"><header className="pk-heading"><Link to="/$locale/mahjong" params={{ locale: lang }}>← 可以赚游戏币的游戏</Link><span>{wallet.preview?'本地测试游戏币':'游戏币游玩 · 最高押100币'} <button type="button" aria-pressed={!muted} onClick={()=>{const next=!muted;setMuted(next);if(!audio.current)audio.current=new PokerAudio();audio.current.setMuted(next);audio.current.unlock()}}>{muted?'🔇 音效关':'🔊 音效开'}</button></span></header><main className="pk-machine"><div className="pk-title"><span>♠</span><div><small>THE POKER KING</small><h1>扑克王</h1></div><span>♥</span></div><div className="pk-layout"><aside className="pk-paytable"><h2>牌型奖励 <small>本局押分 {bet} · 奖励游戏币</small></h2>{PAYOUTS.map(p=><div key={p.name} className={awardHighlight===p.name?'active':''}><span>{p.name}</span><b>{(p.multiplier*bet).toLocaleString()}</b></div>)}<p>J 以上的一对起奖<br/>54 张牌 · 红黑双王万能<br/>五条：四张同点数＋一张王</p></aside><section className="pk-table"><PokerCreditControls accountBalance={wallet.accountBalance} credit={coins} disabled={!wallet.connected||busy||guessOpen||(!!lucky&&!luckyRevealed)} cashoutDisabled={phase==='hold'} funding={wallet.funding} error={wallet.error} onFund={wallet.fund}/><div className="pk-meters"><button type="button" className="pk-credit-meter" title="双击加入100游戏币" aria-label={`CREDIT ${coins}，双击加入100游戏币`} disabled={busy||wallet.funding||guessOpen||!wallet.connected} onDoubleClick={()=>void wallet.addHundred()} onKeyDown={event=>{if(event.key==='Enter')void wallet.addHundred()}}><small>游戏币余额 CREDIT</small><b>{displayCoins.toLocaleString()}</b></button><div><small>奖励 WIN</small><b className="pk-gold">{win.toLocaleString()}</b></div></div><div className="pk-status" role="status">{busy?'翻牌中…':lucky&&!luckyRevealed?'神之一手 · 叠牌后，抽动盖牌猜牌':phase==='hold'?'点击牌面翻背选换，再点一次取消':phase==='done'?(win?`${result} · 获得 ${win} 游戏币`:roundWon.current?'本轮奖金已结算，可以开始新一局':'本轮未中奖，可选择神之一手或再来一局'):'好牌在手，王者开局'}<small>{lucky?(luckyRevealed?'六张选最佳五张 · 本轮奖励已结算':'上下左右抽动一半自动开牌'):phase==='hold'?(!held.some(Boolean)&&!swap.some(Boolean)?'未留牌，直接换新五张':swap.some(Boolean)?'背面牌会被换掉，正面牌保留':'已自动留住成型牌，其余牌换新'):'FIVE CARD DRAW'}</small></div><PokerLuckyCard extra={lucky} onReveal={revealLucky}><div className="pk-hand">{Array.from({length:5},(_,i)=><Card key={i} card={hand[i]} held={held[i]} faceDown={faceDown[i]} flipDelay={flipDelays[i]} animating={busy} highWin={!busy&&phase==='done'&&PAYOUTS.some(award=>award.name===awardHighlight&&award.multiplier>=9)} disabled={busy||!!lucky||phase!=='hold'} onClick={()=>{setFlipDelays([0,0,0,0,0]);sound('flip');const next=!swap[i];setSwap(values=>values.map((v,j)=>j===i?next:v));setFaceDown(values=>values.map((v,j)=>j===i?next:v));setHeld(values=>values.map((v,j)=>j===i?!next:v))}}/>)}</div></PokerLuckyCard><div className="pk-controls"><div className="pk-bets"><small>本局押分</small><div className="pk-bet-options">{[1,5,10,25,50,100].map(n=><button key={n} disabled={busy||phase==='hold'||(!!lucky&&!luckyRevealed)} className={bet===n?'selected':''} onClick={()=>{sound('bet');setBet(n)}}>{n}</button>)}</div><div className="pk-bet-step"><button type="button" aria-label="押分减少1分" disabled={busy||phase==='hold'||(!!lucky&&!luckyRevealed)||bet<=1} onClick={()=>{sound('bet');setBet(n=>Math.max(1,n-1))}}>−1</button><span>{bet} 游戏币</span><button type="button" aria-label="押分增加1分" disabled={busy||phase==='hold'||(!!lucky&&!luckyRevealed)||bet>=100} onClick={()=>{sound('bet');setBet(n=>Math.min(100,n+1))}}>＋1</button></div></div><div className="pk-action-buttons"><button className="pk-play" disabled={!wallet.connected||wallet.funding||busy||(!!lucky&&!luckyRevealed)||(phase!=='hold'&&coins<bet)} onClick={play}>{busy?'翻牌中…':phase==='hold'?'换牌 · 开奖':phase==='ready'?'开始发牌':'再来一局'}<small>{phase==='hold'?`更换 ${replacementMask(held,swap).filter(Boolean).length} 张`:`${bet} 游戏币 / 局`}</small></button><button type="button" className="pk-lucky-button" disabled={wallet.funding||busy||guessOpen||phase!=='done'||roundWon.current||coins<roundStake.current||!!lucky} onClick={startLucky} title={`本轮未中奖时可用一次，扣除本局相同押分 ${roundStake.current} 游戏币`}>神之一手<small>{lucky?'本轮已使用':phase==='done'&&roundWon.current?'已中奖不可用':phase==='done'&&coins<roundStake.current?'游戏币不足':phase==='done'?`再扣 ${roundStake.current} 游戏币`:'未中奖时可用'}</small></button><button type="button" className="pk-guess-button" disabled={wallet.funding||busy||phase!=='done'||win<1||!!guessPending||(!!lucky&&!luckyRevealed)} onClick={openGuess}>猜一猜<small>{phase==='done'&&win>0?'可用奖金 '+win+' 游戏币':'中奖后可选'}</small></button></div></div>{wallet.error&&<p className="pk-wallet-error" role="alert">{wallet.error}</p>}{!wallet.connected&&<button className="pk-refill" onClick={()=>void wallet.reload()}>重新连接游戏币账户</button>}{coins<bet&&phase!=='hold'&&wallet.connected&&<p className="pk-wallet-error">CREDIT不足，请先加入游戏币或降低押注。</p>}{!wallet.member&&<button className="pk-refill" onClick={requestMemberLogin}>登录会员，连接游戏币账号</button>}</section></div>{!GAME_RANKINGS_ENABLED && <MemberWeeklyRewards pokerOnly />}<PokerKingRankings loaded={wallet.rankingsLoaded} loading={wallet.rankingsBusy} error={wallet.rankingsError} rankings={wallet.rankings} preview={wallet.preview} onRefresh={()=>void wallet.refreshRankings()}/></main>{guessOpen&&<PokerGuessGame pool={win} suggestedStake={roundStake.current} pending={guessPending} last={guessLast} history={guessHistory} onGuess={beginGuess} onReveal={revealGuess} onClose={closeGuess}/>}{celebration>0&&<PokerWinFireworks key={celebration}/>}</div></SiteLayout>
}

