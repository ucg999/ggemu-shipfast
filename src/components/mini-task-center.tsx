import { browserCoinLimit } from '#/lib/coin-wallet.ts'
import {useAccountCheckin} from '#/lib/use-account-checkin'
import {ACCOUNT_CHECKIN_EVENT, refreshAccountCheckin} from '#/lib/account-checkin-client'
import { useEffect, useRef, useState } from 'react'
import { useGlobalCoinBalance } from './home/coin-rewards'
import { MEMBER_LOGIN_REQUEST_EVENT, useMemberSession } from '#/lib/member-client'
import { MINI_TASK_EVENT, claimMiniReward, miniCheckinReward, hasMiniReward, miniTaskEligible, miniTaskDay, readMiniTasks, recoverMiniTasks } from '#/lib/mini-game-tasks'
import type { MiniReward, MiniTaskState } from '#/lib/mini-game-tasks'
import './mini-task-center.css'

export function MiniTaskCenter() {
  const dialog = useRef<HTMLDialogElement>(null)
  const member = useMemberSession()
  const accountCheckin = useAccountCheckin()
  const { balance } = useGlobalCoinBalance()
  const [state, setState] = useState<MiniTaskState | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const refresh = () => { try { setState(readMiniTasks()) } catch (error) { setMessage(String(error instanceof Error ? error.message : error)) } }
    refresh()
    window.addEventListener(MINI_TASK_EVENT, refresh)
    window.addEventListener(ACCOUNT_CHECKIN_EVENT, refresh)
    window.addEventListener('storage', refresh)
    document.addEventListener('visibilitychange', refresh)
    let midnightTimer: number
    function scheduleMidnight() {
      const next = Date.parse(`${miniTaskDay()}T00:00:00+08:00`) + 86400000
      midnightTimer = window.setTimeout(() => { refresh(); scheduleMidnight() }, Math.max(100, next - Date.now() + 50))
    }
    scheduleMidnight()
    return () => { window.removeEventListener(MINI_TASK_EVENT, refresh);window.removeEventListener(ACCOUNT_CHECKIN_EVENT, refresh); window.removeEventListener('storage', refresh); document.removeEventListener('visibilitychange', refresh); window.clearTimeout(midnightTimer) }
  }, [])
  async function open() {
    setMessage('')
    try { await recoverMiniTasks();setState(readMiniTasks()) } catch (error) { setMessage(error instanceof Error ? error.message : '任务暂时无法读取') }
    dialog.current?.showModal()
    if (member) {
      try { await refreshAccountCheckin(true) }
      catch { setMessage('暂时无法同步签到，请稍后重试。') }
    }
  }
  async function claim(key: MiniReward) {
    if (busy) return
    setBusy(true)
    try { const amount = await claimMiniReward(key); setMessage(amount ? `已领取 ${amount} 游戏币，已存入当前浏览器。` : '今天已领取过这项奖励。') }
    catch (error) { setMessage(error instanceof Error ? error.message : '领取失败，请重试') }
    finally { setBusy(false) }
  }
  const streak = accountCheckin.state.completed ? accountCheckin.state.streak : accountCheckin.state.nextStreak
  const activeDay = (Math.max(1, streak) - 1) % 7
  const weekStart = Math.floor((Math.max(1, streak) - 1) / 7) * 7
  const claimable = !!state && balance < browserCoinLimit() && hasMiniReward(state, !!member)
  const randomCount = state?.randomClaims ?? 0
  const randomReady = !!state && miniTaskEligible(state, !!member).random
  const randomMinutes = randomCount >= 5 ? 30 : Math.min(30, Math.floor(Math.max(0, (state?.randomMs ?? 0) - randomCount * 1800000) / 60000))
  const tasks: Array<{ key: MiniReward; icon: string; title: string; reward: number; progress: number; total: number }> = [
    { key: 'start', icon: '🎮', title: '启动 1 款游戏', reward: 10, progress: Math.min(1, state?.played.length ?? 0), total: 1 },
    { key: 'three', icon: '🕹️', title: '玩 3 款不同游戏', reward: 20, progress: Math.min(3, state?.played.length ?? 0), total: 3 },
    { key: 'favorite', icon: '♡', title: '收藏 1 款游戏', reward: 10, progress: state?.favoriteToday ? 1 : 0, total: 1 },
  ]
  function goPlay(favorite = false) {
    dialog.current?.close()
    const selector = favorite ? '.mini-favorite' : '.mini-game-cover'
    document.querySelector<HTMLElement>(selector)?.focus()
  }
  return <>
    <button type="button" className="mini-task-entry" aria-label={claimable ? '任务中心，有奖励可领取' : '任务中心'} onClick={() => void open()}>任务中心{claimable && <span className="mini-task-dot" aria-hidden="true" />}</button>
    <dialog ref={dialog} className="mini-task-dialog" aria-labelledby="mini-task-title" onClick={event => { if (event.target === dialog.current && (event.clientX < dialog.current.getBoundingClientRect().left || event.clientX > dialog.current.getBoundingClientRect().right || event.clientY < dialog.current.getBoundingClientRect().top || event.clientY > dialog.current.getBoundingClientRect().bottom)) dialog.current.close() }}>
      <header><h2 id="mini-task-title">任务中心</h2><span className="mini-task-balance">🪙 {balance.toLocaleString()}</span><button type="button" aria-label="关闭任务中心" onClick={() => dialog.current?.close()}>×</button></header>
      <div className="mini-task-columns">
        <section className="mini-task-checkin" aria-label="登录与签到">
          <div className="mini-task-total"><div><strong>今日任务奖励</strong><span>{state?.earned ?? 0} / 2000</span></div><progress max="2000" value={state?.earned ?? 0} aria-label="今日任务奖励进度" /></div>
          <div className="mini-task-row mini-login-task"><span className="mini-task-icon">📅</span><div><h3>每日登录</h3><p>+5 游戏币</p></div><button disabled={busy || !!state?.claims.login} onClick={() => member ? void claim('login') : window.dispatchEvent(new Event(MEMBER_LOGIN_REQUEST_EVENT))}>{state?.claims.login ? '今日已领取 ✓' : member ? '领取' : '去登录'}{member && !state?.claims.login && <span className="mini-task-dot" aria-hidden="true" />}</button></div>
          {member && <><div className="mini-task-section-title"><h3>每日签到</h3><span>连续 {accountCheckin.state.streak} 天</span></div>
          <div className="mini-seven-days">{Array.from({ length: 7 }, (_, index) => { const day = weekStart + index + 1, reward = miniCheckinReward(day); return <button type="button" key={day} aria-label={`第${day}天签到，${reward}游戏币`} aria-current={index === activeDay ? 'step' : undefined} disabled={busy || index !== activeDay || (accountCheckin.state.completed && !accountCheckin.pending)} onClick={() => void claim('signin')}><strong>第{day}天</strong><span aria-hidden="true">{index === 6 ? '🎁' : '🪙'}</span><small>{index === activeDay && accountCheckin.pending ? '补领奖励' : index === activeDay && accountCheckin.state.completed ? '已签到 ✓' : `+${reward}`}</small>{index === activeDay && !accountCheckin.state.completed && <span className="mini-task-dot" aria-hidden="true" />}</button> })}</div>
          <p className="mini-task-hint">连续签到天数×10币，不封顶；中断后从第1天开始。同一账号所有设备每天共用一次签到，奖励发到签到的当前浏览器。</p></>}
        </section>
        <section className="mini-daily-tasks" aria-label="每日任务与奖励"><div className="mini-task-section-title"><h3>每日任务与奖励</h3></div>
          <div className="mini-task-row"><span className="mini-task-icon" aria-hidden="true">🎲</span><div><h3>玩主页随机游戏 30 分钟</h3><p>{randomMinutes}/30 分钟 · +100 币/次</p><p>今日已领 {randomCount}/5 次</p></div><button disabled={busy || randomCount >= 5} onClick={() => !member ? window.dispatchEvent(new Event(MEMBER_LOGIN_REQUEST_EVENT)) : randomReady ? void claim('random') : window.location.assign('/zh-CN?miniTask=random')}>{randomCount >= 5 ? '今日已领满' : !member ? '登录领奖' : randomReady ? '领取奖励' : '去完成'}{randomReady && <span className="mini-task-dot" aria-hidden="true" />}</button></div>
          {tasks.map(task => <div className="mini-task-row" key={task.key}><span className="mini-task-icon" aria-hidden="true">{task.icon}</span><div><h3>{task.title}</h3><p><span className="mini-task-progress">{task.progress}/{task.total}</span> · +{task.reward} 币</p></div><button type="button" disabled={busy || !!state?.claims[task.key]} onClick={() => task.key !== 'favorite' && !member ? window.dispatchEvent(new Event(MEMBER_LOGIN_REQUEST_EVENT)) : task.progress >= task.total ? void claim(task.key) : goPlay(task.key === 'favorite')}>{state?.claims[task.key] ? '已领取 ✓' : task.key !== 'favorite' && !member ? '登录领奖' : task.progress >= task.total ? '领取奖励' : '去完成'}{task.progress >= task.total && !state?.claims[task.key] && <span className="mini-task-dot" aria-hidden="true" />}</button></div>)}
        </section>
      </div>
      <footer><p role="status">{message || '小工具每日任务奖励存入当前浏览器，每日按北京时间重置。'}</p></footer>
    </dialog>
  </>
}

