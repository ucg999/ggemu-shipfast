import { MAX_BROWSER_COIN_BALANCE } from './member-coin-limits.ts'
import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import { getMemberSession } from './member-client'
import { unseenJackpotAwards, type JackpotAward } from './coin-jackpot-awards'
import { planBrowserJackpotAwards } from './coin-jackpot-browser'
import { addCoinBalance, readCoinBalance, COIN_BALANCE_EVENT, withBrowserCoinLock } from './coin-wallet'
import type { JackpotCompareRound, JackpotRound, JackpotView } from './coin-jackpot-rules'
import { JACKPOT_MIN_ROUND_MS, chooseJackpotRound, COIN_COMPARE_WIN_CHANCE, type OfflineJackpotEvent } from './coin-jackpot-rules'

const offlineFlushes = new Map<string, Promise<void>>()

type PendingRound = { roundId: string; deducted: number; settleAfter?: number; action?: 'finish' | 'finishCompare' }

export function useCoinJackpot(enabled: boolean, memberId?: string) {
  const [view, setView] = useState<JackpotView | null>(null)
  const [connected, setConnected] = useState(false)
  const [won, setWon] = useState(0)
  const [wonToBrowser,setWonToBrowser] = useState(false)
  const [winVersion, setWinVersion] = useState(0)
  const snapshotRevision = useRef(0)
  const syncPending = useRef<(() => Promise<void>) | null>(null)
  const [preview, setPreview] = useState(false)
  const guestRef = useRef('')
  const localPlans = useRef(new Map<string,OfflineJackpotEvent>())
  const [pendingAward,setPendingAward] = useState(false)
  const offlineKey = `coin-jackpot-offline:${memberId ?? 'guest'}`
  const pendingKey = `coin-jackpot-pending:${memberId ?? 'guest'}`
  const creditGuestAwards = async(awards:JackpotAward[])=>{
    const credit=()=>{
      const key='coin-jackpot-browser-awards'
      const previous=JSON.parse(localStorage.getItem(key)||'{}') as Record<string,number>
      const before=readCoinBalance(),plan=planBrowserJackpotAwards(awards,previous,MAX_BROWSER_COIN_BALANCE-before)
      localStorage.setItem(key,JSON.stringify(plan.pending))
      if(plan.credited>0){
        addCoinBalance(plan.credited)
        if(readCoinBalance()!==before+plan.credited){
          const retry=planBrowserJackpotAwards(awards,previous,0)
          localStorage.setItem(key,JSON.stringify(retry.pending))
          throw new Error('浏览器奖金暂未保存')
        }
      }
    }
    await withBrowserCoinLock(credit)
  }
  const announceAwards = (awards: JackpotAward[], toBrowser = false) => {
    const key = `coin-jackpot-awards:${toBrowser ? 'guest' : memberId ?? 'guest'}`
    let seen: string[] = []
    try { seen = JSON.parse(localStorage.getItem(key) || '[]') } catch {}
    const next = unseenJackpotAwards(awards, Array.isArray(seen) ? seen : [])
    localStorage.setItem(key, JSON.stringify(next.seen))
    if (next.coins > 0) { setWon(next.coins); setWinVersion(version => version + 1) }
  }
  const getGuestId = () => {
    if (guestRef.current) return guestRef.current
    try {
      const stored = localStorage.getItem('coin-jackpot-guest')
      guestRef.current = stored && /^[a-f0-9-]{36}$/i.test(stored) ? stored : crypto.randomUUID()
      localStorage.setItem('coin-jackpot-guest', guestRef.current)
    } catch { guestRef.current = crypto.randomUUID() }
    return guestRef.current
  }
  const readPending = (): PendingRound[] => {
    try {
      const parsed = JSON.parse(localStorage.getItem(pendingKey) || '[]')
      return Array.isArray(parsed) ? parsed.filter(item => item && /^[a-f0-9-]{36}$/i.test(item.roundId) && Number.isFinite(item.deducted) && item.deducted >= 0) : []
    } catch { return [] }
  }
  const savePending = (rounds: PendingRound[]) => {
    try { localStorage.setItem(pendingKey, JSON.stringify(rounds.slice(-32))) } catch {}
  }
  const post = async (body: Record<string, unknown>, keepalive = false) => {
    const response = await fetch('/api/coin-jackpot', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, guestId: getGuestId() }), keepalive, signal: AbortSignal.timeout(keepalive ? 30000 : 10000),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || '奖池暂时无法连接')
    return result
  }
  const refresh = useCallback(async (force = true) => {
    if (!enabled) return
    if (force) await syncPending.current?.()
    const revision = snapshotRevision.current
    try {
      const response = await fetch(`/api/coin-jackpot${force ? '?refresh=1' : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) })
      if (!response.ok) throw new Error('unavailable')
      const result = await response.json() as JackpotView & { preview?: boolean }
      if (revision !== snapshotRevision.current) return
      startTransition(() => {
        setView(result)
        setPreview(Boolean(result.preview))
        setConnected(true)
      })
    } catch { startTransition(() => setConnected(false)) }
  }, [enabled])

  const settleLegacy = async (round: { roundId: string; settleAfter?: number } | null, deducted = 0, action: 'finish' | 'finishCompare' = 'finish') => {
    if (!enabled || !round) return
    const pending = readPending()
    if (!pending.some(item => item.roundId === round.roundId)) savePending([...pending, { roundId: round.roundId, deducted, settleAfter: round.settleAfter, action }])
    // Settlement remains in the background if registration used most of the
    // animation time. Waiting here avoids early-receipt database retries.
    const settleDelay = Math.min(JACKPOT_MIN_ROUND_MS, Math.max(0, (round.settleAfter ?? 0) - Date.now()))
    if (settleDelay > 0) await new Promise(resolve => setTimeout(resolve, settleDelay))
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await post({ action, roundId: round.roundId, deducted }) as { amount: number; coins: number; contribution?: number; preview?: boolean; replayed?: boolean; destination?:string }
        if(result.coins>0&&result.destination==='browser')await creditGuestAwards([{roundId:round.roundId,coins:result.coins}])
        savePending(readPending().filter(item => item.roundId !== round.roundId))
        snapshotRevision.current++
        if (result.replayed) void refresh(true)
        startTransition(() => {
          if (!result.replayed) setView(current => ({ ...current, amount: result.amount }))
          setConnected(true)
          setPreview(Boolean(result.preview))
        })
        if (result.coins > 0) { setWonToBrowser(result.destination==='browser');announceAwards([{ roundId: round.roundId, coins: result.coins }],result.destination==='browser'); if (!result.preview&&result.destination!=='browser') await getMemberSession().catch(() => null) }
        return
      } catch {
        startTransition(() => setConnected(false))
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 700 * (attempt + 1)))
      }
    }
  }

  useEffect(() => {
    void refresh(false)
    if (!enabled) return
    for (const item of readPending()) void settleLegacy({ roundId: item.roundId, settleAfter: item.settleAfter }, item.deducted, item.action === 'finishCompare' ? 'finishCompare' : 'finish')
  }, [enabled, memberId, refresh])

  function readOffline(key=offlineKey): OfflineJackpotEvent[] {
    try { const rows=JSON.parse(localStorage.getItem(key)||'[]'); return Array.isArray(rows)?rows:[] } catch { return [] }
  }
  async function flushOffline(key=offlineKey,guestOnly=!memberId) {
    if(!enabled)return
    const existing=offlineFlushes.get(key)
    if(existing)return existing
    const task=(async()=>{
      while(readOffline(key).length){
        const events=readOffline(key).slice(0,256)
        const result=await post({action:'offline-settle',events,guestOnly},true) as JackpotView & {acknowledged:string[];coins:number;preview:boolean;awards:JackpotAward[];destination:'browser'|'member'}
        const ids=new Set(result.acknowledged)
        if(!events.every(event=>ids.has(event.roundId)))throw new Error('累计记录尚未完全保存')
        if(result.destination==='browser')await creditGuestAwards(result.awards ?? [])
        localStorage.setItem(key,JSON.stringify(readOffline(key).filter(event=>!ids.has(event.roundId))))
        snapshotRevision.current++
        setView({amount:result.amount,online:result.online,lastWinner:result.lastWinner});setConnected(true);setPreview(result.preview)
        if(result.coins>0){setWonToBrowser(result.destination==='browser');announceAwards(result.awards ?? [],result.destination==='browser');if(!result.preview&&result.destination==='member')void getMemberSession().catch(()=>{})}
      }
      setPendingAward(false)
    })().catch(()=>{setConnected(false)}).finally(()=>{offlineFlushes.delete(key)})
    offlineFlushes.set(key,task);return task
  }
  syncPending.current = () => flushOffline()
  useEffect(()=>{
    if(!enabled)return
    const retry=()=>{void creditGuestAwards([]).catch(()=>{})}
    retry();window.addEventListener(COIN_BALANCE_EVENT,retry)
    return()=>window.removeEventListener(COIN_BALANCE_EVENT,retry)
  },[enabled])
  useEffect(()=>{
    if(!enabled)return
    void flushOffline()
    const leave=()=>{void flushOffline();if(memberId)void flushOffline('coin-jackpot-offline:guest',true)}
    window.addEventListener('pagehide',leave)
    return()=>{window.removeEventListener('pagehide',leave);leave()}
  },[enabled,memberId])
  useEffect(()=>{
    if(!enabled)return
    const connectionId=crypto.randomUUID()
    let stopped=false,loading=false
    const leave=()=>{void post({action:'presence-leave',connectionId,guestOnly:!memberId},true).catch(()=>{})}
    // Shared presence and pool snapshots never block local spin animations.
    const sync=async()=>{
      if(document.visibilityState!=='visible'){leave();return}
      if(stopped||loading)return
      loading=true
      try{
        if(stopped||document.visibilityState!=='visible')return
        const revision=snapshotRevision.current
        const result=await post({action:'presence',connectionId,guestOnly:!memberId}) as JackpotView & {preview:boolean}
        if(stopped||document.visibilityState!=='visible'){leave();return}
        if(revision===snapshotRevision.current)setView(result)
        else setView(current=>current?{...current,online:result.online}:result)
        setConnected(true);setPreview(result.preview)
      }catch{if(!stopped)setConnected(false)}finally{loading=false}
    }
    void sync()
    const timer=window.setInterval(()=>void sync(),3_600_000)
    window.addEventListener('online',sync)
    document.addEventListener('visibilitychange',sync)
    window.addEventListener('pagehide',leave)
    return()=>{
      stopped=true
      window.clearInterval(timer)
      window.removeEventListener('online',sync)
      document.removeEventListener('visibilitychange',sync)
      window.removeEventListener('pagehide',leave)
      leave()
    }
  },[enabled,memberId])
  const prepare = async (bets:number[],mode:string,modeRounds:number,available:number):Promise<JackpotRound|null>=>{
    if(!enabled||mode!=='normal')return null
    const roundId=crypto.randomUUID(),plan=chooseJackpotRound(bets,mode,modeRounds,Math.random,available)
    localPlans.current.set(roundId,{roundId,kind:'spin',target:plan.target,penaltyTarget:plan.penaltyTarget,penalty:Math.min(plan.penalty,Math.max(0,Math.floor(available))),deducted:0,stake:0})
    return {roundId,target:plan.target,penaltyTarget:plan.penaltyTarget}
  }
  const prepareCompare=async(stake:number):Promise<JackpotCompareRound|null>=>{
    if(!enabled||stake<1)return null
    const roundId=crypto.randomUUID(),playerWins=Math.random()<COIN_COMPARE_WIN_CHANCE
    if(!playerWins)localPlans.current.set(roundId,{roundId,kind:'compare',target:0,penaltyTarget:0,penalty:0,deducted:0,stake})
    return {roundId,playerWins}
  }
  const settle=async(round:{roundId:string}|null,deducted=0)=>{
    if(!enabled||!round)return
    const event=localPlans.current.get(round.roundId)
    if(!event)return
    const rows=readOffline()
    if(!rows.some(row=>row.roundId===event.roundId)){
      rows.push({...event,deducted});localStorage.setItem(offlineKey,JSON.stringify(rows))
      // The server decides against the current shared pool, never a stale UI value.
      if(event.kind==='spin'&&event.target===9&&event.penalty>0&&deducted>0){
        setPendingAward(true)
      }
      // Keep contributions durable locally; only exit, recovery or an explicit
      // manual update submits them against the current shared pool.
    }
    localPlans.current.delete(round.roundId)
  }
  return {
    view,connected,won,wonToBrowser,winVersion,preview,pendingAward,prepare,prepareCompare,refresh,
    finish:settle,
    finishCompare:(round:JackpotCompareRound|null)=>round&&!round.playerWins?settle(round):Promise.resolve(),
    dismissWin:()=>setWon(0),
  }
}
