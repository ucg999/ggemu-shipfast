import { useEffect, useRef, useState } from 'react'
import { getCurrentMemberSession, getMemberSession, useMemberSession } from '#/lib/member-client'

const arcadeBoards = [
  ['raiden', '雷电'], ['dino', '恐龙快打'], ['ffight', '快打旋风'], ['captcomm', '名将'],
  ['wof', '三国志Ⅱ'], ['knights', '圆桌骑士'], ['karatblz', '斗神光辉'], ['dinodw', '恐龙快打无双版'],
] as const
const communityBoards = [
  ['coin-challenge', '游戏币娱乐退币周榜'], ['ghost-hunter', '幽灵捕手连续过关周榜'],
  ['red-blue-arena', '红蓝竞技场逮捕令周榜'],
] as const

type Award = { id: string; group: string; title: string; period: string; rank: number; coins: number; endpoint: string; body: Record<string, string> }
type AwardRow = { periodKey: string; coins: number; rank?: number; kind?: string }

async function json<T>(url: string, body?: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin', cache: 'no-store',
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || '暂时无法读取周榜奖励，请重试')
  return result as T
}

async function checkBoard(endpoint: string, group: string, title: string, body: Record<string, string>, byPeriod = false) {
  const data = await json<{ pendingRewards: AwardRow[] }>(endpoint + (endpoint.includes('?') ? '&' : '?') + 'rewardsOnly=1')
  return (data.pendingRewards ?? []).map(row => ({
    endpoint, group: byPeriod ? group + ':' + row.periodKey : group,
    id: group + ':' + row.periodKey + ':' + (row.kind ?? ''),
    title: row.kind === 'bomb' ? '游戏币娱乐炸弹周榜' : title,
    period: row.periodKey, rank: Number(row.rank ?? 1), coins: Number(row.coins),
    body: byPeriod ? { ...body, periodKey: row.periodKey } : body,
  }))
}

async function checkArcade(game: string, title: string): Promise<Award[]> {
  const endpoint = '/api/raiden?game=' + game
  const data = await json<{ awards: { period_key: string; amount: number }[] }>(endpoint + '&awardsOnly=1')
  return (data.awards ?? []).map(row => ({
    endpoint, group: game + ':' + row.period_key, id: game + ':' + row.period_key, title: title + '周榜',
    period: row.period_key, coins: Number(row.amount), rank: 1,
    body: { action: 'claim-week', period: row.period_key, requestId: crypto.randomUUID(), guest: crypto.randomUUID(), device: crypto.randomUUID() },
  }))
}

export function MemberWeeklyRewards({ pokerOnly = false }: { pokerOnly?: boolean } = {}) {
  const memberId = useMemberSession()?.id
  const dialog = useRef<HTMLDialogElement>(null)
  const claimingRef = useRef(false)
  const [awards, setAwards] = useState<Award[]>([])
  const [dismissed, setDismissed] = useState(false)
  const [claiming, setClaiming] = useState('')
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setAwards([])
    setDismissed(false)
    setClaiming('')
    setStatus('')
    setFailed(false)
    if (!memberId || window.top !== window.self) return
    let active = true
    const receive = (rows: Award[]) => {
      if (active && getCurrentMemberSession()?.id === memberId && rows.length) setAwards(previous => [...previous, ...rows.filter(row => row.coins > 0)])
    }
    const checkPoker = () => checkBoard('/api/poker-king', 'poker', '扑克王净赢周榜', { action: 'claim-weekly-reward' }, true)
    const checks = pokerOnly ? [checkPoker] : [
      ...communityBoards.map(([channel, title]) => () => checkBoard('/api/coin-challenge-community?channel=' + channel, channel, title, { action: 'claim-weekly-reward', channel })),
      checkPoker,
      ...arcadeBoards.map(([game, title]) => () => checkArcade(game, title)),
    ]
    async function loadBoards() {
      for (let i = 0; i < checks.length && active; i += 4) {
        await Promise.allSettled(checks.slice(i, i + 4).map(check => check().then(receive)))
      }
    }
    void loadBoards()
    return () => { active = false }
  }, [memberId, pokerOnly])

  const visible = Boolean(memberId && !dismissed && (awards.length || status))
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (visible && !element.open) element.showModal()
    else if (!visible && element.open) element.close()
  }, [visible])

  async function claim(award: Award) {
    if (!memberId || getCurrentMemberSession()?.id !== memberId || claimingRef.current) return
    claimingRef.current = true
    setClaiming(award.group)
    setStatus('')
    setFailed(false)
    try {
      const result = await json<{ amount?: number; coins?: number; duplicate?: boolean }>(award.endpoint, { ...award.body, expectedMember: memberId })
      if (getCurrentMemberSession()?.id !== memberId) return
      setAwards(previous => previous.filter(row => row.group !== award.group))
      const coins = result.duplicate ? 0 : Number(result.coins ?? result.amount ?? 0)
      setStatus(coins > 0 ? `已领取 ${coins.toLocaleString()} 游戏币，已存入你的会员账号。` : '这项奖励已领取或已过期。')
      void getMemberSession().catch(() => {})
    } catch (error) {
      if (getCurrentMemberSession()?.id !== memberId) return
      setFailed(true)
      setStatus(error instanceof Error ? error.message : '领取失败，请重试。')
    } finally {
      claimingRef.current = false
      setClaiming('')
    }
  }

  const groups = Array.from(new Set(awards.map(row => row.group)))
  return <dialog ref={dialog} aria-label="周榜奖励" onCancel={event => { event.preventDefault(); if (!claiming) setDismissed(true) }}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-amber-400/40 bg-base-100 p-5 text-base-content shadow-2xl backdrop:bg-black/60 sm:p-6">
    <h2 className="text-xl font-bold">{awards.length ? '恭喜你获得周榜奖励！' : '周榜领奖结果'}</h2>
    {groups.map(group => {
      const rows = awards.filter(row => row.group === group)
      return <section className="mt-3 rounded-xl border border-base-300 bg-base-200 p-3" key={group}>
        {rows.map(row => <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-1" key={row.id}>
          <span><strong>{row.title}第{row.rank === 1 ? '一' : row.rank === 2 ? '二' : row.rank === 3 ? '三' : row.rank}名</strong><small className="ml-1 opacity-70">（{row.period} 当周）</small></span>
          <strong className="text-sm">{row.coins.toLocaleString()} 游戏币</strong>
        </p>)}
        <button type="button" className="btn btn-warning mt-2 w-full" disabled={Boolean(claiming)} onClick={() => void claim(rows[0])}>
          {claiming === group ? '领取中…' : '领取游戏币'}
        </button>
      </section>
    })}
    {status ? <p role={failed ? 'alert' : 'status'} className="mt-3 text-sm">{status}</p> : null}
    <button type="button" className="btn btn-ghost mt-3 w-full" disabled={Boolean(claiming)} onClick={() => setDismissed(true)}>{awards.length ? '稍后领取' : '确定'}</button>
  </dialog>
}
