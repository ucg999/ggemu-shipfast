import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PokerPeekCard } from './poker-peek-card'
import { pokerFaceSource } from './poker-lucky-card'
import { pokerGuessStake, type GuessColor, type GuessSize, type PokerGuessResult, type PokerGuessSelection } from '#/lib/poker-guess'

function GuessHistory({ history }: { history: PokerGuessResult[] }) {
  const row = useRef<HTMLDivElement>(null)
  const positions = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const next = new Map<string, number>()
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    row.current?.querySelectorAll<HTMLElement>('[data-history-id]').forEach(element => {
      const id = element.dataset.historyId!, left = element.getBoundingClientRect().left
      const old = positions.current.get(id)
      if (animate) element.animate(old === undefined ? [{ transform: 'translateX(32px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }] : [{ transform: `translateX(${old - left}px)` }, { transform: 'translateX(0)' }], { duration: 420, easing: 'ease-out' })
      next.set(id, left)
    })
    positions.current = next
  }, [history])
  return <section className="pk-guess-history" aria-label="最近7张猜牌记录">
    <div className="pk-guess-history-heading"><span>开牌记录</span><small>最近7张 · 新牌在右</small></div>
    <div ref={row} className="pk-guess-history-row">
      {!history.length && <span className="pk-guess-empty">猜过的牌会依次移到这里</span>}
      {history.map(item => <div className="pk-guess-history-card" key={item.id} data-history-id={item.id} title={`返还 ${item.payout} 游戏币，净变化 ${item.net > 0 ? '+' : ''}${item.net} 游戏币`}>
        <img src={pokerFaceSource(item.card)} alt={item.card.rank === 0 ? '万能王' : `${item.card.rank === 14 ? 'A' : item.card.rank === 13 ? 'K' : item.card.rank === 12 ? 'Q' : item.card.rank === 11 ? 'J' : item.card.rank}${['♠', '♥', '♣', '♦'][item.card.suit]}`} draggable={false} />
        <small className={item.net >= 0 ? 'gain' : 'loss'}>{item.net > 0 ? '+' : ''}{item.net}</small>
      </div>)}
    </div>
  </section>
}

export function PokerGuessGame({ pool, suggestedStake, pending, last, history, onGuess, onReveal, onClose }: {
  pool: number; suggestedStake: number; pending: PokerGuessResult | null; last: PokerGuessResult | null; history: PokerGuessResult[]
  onGuess: (selection: PokerGuessSelection) => boolean | Promise<boolean>; onReveal: () => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [phase, setPhase] = useState<'choosing' | 'peeking' | 'result'>('choosing')
  const [color, setColor] = useState<GuessColor | null>(null)
  const [suit, setSuit] = useState<number | null>(null)
  const [size, setSize] = useState<GuessSize | null>(null)
  const initial = Math.max(1, Math.min(pool, suggestedStake))
  const [colorStake, setColorStake] = useState(initial)
  const [suitStake, setSuitStake] = useState(initial)
  const [sizeStake, setSizeStake] = useState(initial)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  useEffect(() => {
    dialog.current?.showModal()
    return () => { dialog.current?.close() }
  }, [])
  const selection: PokerGuessSelection = { color: color && colorStake !== 0 ? { choice: color, stake: colorStake } : null, suit: suit !== null && suitStake !== 0 ? { choice: suit, stake: suitStake } : null, size: size && sizeStake !== 0 ? { choice: size, stake: sizeStake } : null }
  const total = (color ? colorStake : 0) + (suit !== null ? suitStake : 0) + (size ? sizeStake : 0)
  let validationError = ''
  try { pokerGuessStake(selection, pool) }
  catch (cause) { validationError = cause instanceof Error ? cause.message : '参与游戏币无效' }
  const canGuess = phase === 'choosing' && !validationError && !submitting
  async function confirm() {
    if (phase !== 'choosing' || submittingRef.current) return
    submittingRef.current = true; setSubmitting(true)
    try {
      pokerGuessStake(selection, pool)
      if (!await onGuess(selection)) { setError('本次暂时不能开始，请检查游戏币余额或稍后重试'); return }
      setError(''); setPhase('peeking')
    } catch (cause) { setError(cause instanceof Error ? cause.message : '参与游戏币无效') }
    finally { submittingRef.current = false; setSubmitting(false) }
  }
  function again() {
    if (pool < 1) return
    setColorStake(Math.max(0, Math.min(colorStake, pool)))
    setSuitStake(Math.max(0, Math.min(suitStake, pool)))
    setSizeStake(Math.max(0, Math.min(sizeStake, pool)))
    setPhase('choosing'); setError('')
  }
  const current = pending ?? last
  return <dialog ref={dialog} className="pk-guess-dialog" aria-labelledby="pk-guess-title" onCancel={event => { event.preventDefault(); if (phase !== 'peeking'&&!submittingRef.current) onClose() }}>
    <header className="pk-guess-header"><div><small>POKER KING</small><h2 id="pk-guess-title">猜一猜</h2></div><button type="button" disabled={phase === 'peeking'||submitting} onClick={onClose} aria-label="关闭猜一猜">✕</button></header>
    <GuessHistory history={history} />
    <div className="pk-guess-body">
      <div className="pk-guess-display"><PokerPeekCard card={phase === 'choosing' ? undefined : current?.card} roundKey={phase === 'choosing' ? 'choosing' : current?.id ?? 'pending'} active={phase === 'peeking'} onReveal={() => { onReveal(); setPhase('result') }} />
        <div className="pk-guess-message" role="status">{phase === 'choosing' ? '三项可同时猜 · 填0不参与 · 大小王万能全中' : phase === 'peeking' ? '上下左右慢慢抽开盖牌' : <>{last?.card.rank === 0 && <strong>万能王！已参与的猜法全部猜中</strong>}{last?.selection.color && <span>红黑：{last.colorWon ? '猜中' : '未中'}　</span>}{last?.selection.suit && <span>花色：{last.suitWon ? '猜中' : '未中'}</span>}{last?.selection.size && <span>大小：{last.sizePush ? '7 和局，退回大小押分' : last.sizeWon ? '猜中' : '未中'}　</span>}<strong>返还 {last?.payout ?? 0} 游戏币 · 净变化 {(last?.net ?? 0) > 0 ? '+' : ''}{last?.net ?? 0} 游戏币</strong></>}</div>
        <div className="pk-guess-actions">{phase === 'choosing' ? <button className="pk-play" type="button" disabled={!canGuess} onClick={confirm}>{submitting?'游戏币结算中…':'确定，猜一猜'}</button> : phase === 'peeking' ? <button className="pk-play" type="button" disabled>抽开盖牌开奖</button> : <button className="pk-play" type="button" disabled={pool < 1} onClick={again}>{pool > 0 ? '再猜一次' : '奖金已用完'}</button>}
          <button className="pk-guess-collect" type="button" disabled={phase === 'peeking'||submitting} onClick={onClose}>{phase === 'choosing' ? '不猜，保留奖金' : pool > 0 ? '收下奖金' : '结束猜牌'}</button>
        </div>
      </div>
      <div className="pk-guess-options"><div className="pk-guess-pool">可用奖金 <strong>{pool.toLocaleString()}</strong><span>分</span></div>
        <fieldset disabled={phase !== 'choosing' || pool < 1 || submitting}><legend>比大小 <small>猜中净赚1倍 · 7为和</small></legend><div className="pk-guess-choices">
          <button type="button" className={size === 'small' ? 'selected' : ''} aria-pressed={size === 'small'} onClick={() => setSize(size === 'small' ? null : 'small')}>小 · A～6</button>
          <button type="button" className={size === 'big' ? 'selected' : ''} aria-pressed={size === 'big'} onClick={() => setSize(size === 'big' ? null : 'big')}>大 · 8～K</button>
        </div><label>参与游戏币<input aria-label="大小参与游戏币" type="number" min={0} max={pool} step={1} value={sizeStake} onChange={event => setSizeStake(Number(event.target.value))} inputMode="numeric" /></label></fieldset>
        <fieldset disabled={phase !== 'choosing' || pool < 1 || submitting}><legend>猜红黑 <small>猜中净赚1倍</small></legend><div className="pk-guess-choices">
          <button type="button" className={color === 'red' ? 'selected red' : 'red'} aria-pressed={color === 'red'} onClick={() => setColor(color === 'red' ? null : 'red')}>♥ ♦ 红</button>
          <button type="button" className={color === 'black' ? 'selected black' : 'black'} aria-pressed={color === 'black'} onClick={() => setColor(color === 'black' ? null : 'black')}>♠ ♣ 黑</button>
        </div><label>参与游戏币<input aria-label="红黑参与游戏币" type="number" min={0} max={pool} step={1} value={colorStake} onChange={event => setColorStake(Number(event.target.value))} inputMode="numeric" /></label></fieldset>
        <fieldset disabled={phase !== 'choosing' || pool < 1 || submitting}><legend>猜花色 <small>猜中净赚2倍</small></legend><div className="pk-guess-choices suits">{[{ icon: '♥', name: '红桃', value: 1, tone: 'red' }, { icon: '♠', name: '黑桃', value: 0, tone: 'black' }, { icon: '♦', name: '方块', value: 3, tone: 'orange' }, { icon: '♣', name: '梅花', value: 2, tone: 'green' }].map(item => <button type="button" key={item.value} className={`${item.tone} ${suit === item.value ? 'selected' : ''}`} aria-pressed={suit === item.value} onClick={() => setSuit(suit === item.value ? null : item.value)}><b>{item.icon}</b><span>{item.name}</span></button>)}</div><label>参与游戏币<input aria-label="花色参与游戏币" type="number" min={0} max={pool} step={1} value={suitStake} onChange={event => setSuitStake(Number(event.target.value))} inputMode="numeric" /></label></fieldset>

        {phase === 'choosing' && <div className="pk-guess-cost">本次使用 <b>{Number.isFinite(total) ? total : 0}</b> 游戏币</div>}
        {phase === 'choosing' && total > pool && <p className="pk-guess-over-budget" role="alert">奖金不足！可用 {pool} 游戏币，本次超出 {total - pool} 游戏币，请减少参与游戏币。</p>}
        {phase === 'choosing' && validationError && !(total > pool) && <p className="pk-guess-validation" role="status">{!color && suit === null && !size ? '请先点击“小 / 大”“红 / 黑”或一种花色，再确定。' : validationError}</p>}
        {error && <p className="pk-guess-error" role="alert">{error}</p>}

      </div>
    </div>
  </dialog>
}
