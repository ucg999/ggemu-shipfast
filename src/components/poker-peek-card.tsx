import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import type { PokerCard } from '#/lib/poker-king'
import { luckyCoverExit, luckyDragOffset, type LuckyOffset } from '#/lib/poker-lucky-drag'
import { pokerFaceSource } from './poker-lucky-card'
import { MobileCardFocus } from './mobile-card-focus'

export function PokerPeekCard({ card, roundKey, active, onReveal }: { card?: PokerCard; roundKey: string; active: boolean; onReveal: () => void }) {
  const [offset, setOffset] = useState<LuckyOffset>({ x: 0, y: 0 })
  const currentOffset = useRef<LuckyOffset>({ x: 0, y: 0 })
  const [stage, setStage] = useState<'covered' | 'opening' | 'revealed'>('covered')
  const [ready, setReady] = useState(false)
  const [imageError, setImageError] = useState(false)
  const cover = useRef<HTMLDivElement>(null)
  const pointer = useRef<{ id: number; x: number; y: number; offset: LuckyOffset } | null>(null)
  const opened = useRef(false)
  const callback = useRef(onReveal)
  callback.current = onReveal
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    setOffset({ x: 0, y: 0 }); currentOffset.current = { x: 0, y: 0 }
    setStage('covered'); setReady(false); setImageError(false); opened.current = false; pointer.current = null
    let cancelled = false
    const image = new Image()
    if (card) { image.src = pokerFaceSource(card); void image.decode().catch(() => {}).then(() => { if (!cancelled) setReady(true) }) }
    const deadline = setTimeout(() => { if (!cancelled) setReady(true) }, 4000)
    return () => { cancelled = true; clearTimeout(deadline); if (timer.current) clearTimeout(timer.current) }
  }, [roundKey])

  function reveal() {
    if (!active || !ready || opened.current || stage !== 'covered') return
    opened.current = true; pointer.current = null
    const exit = luckyCoverExit(currentOffset.current)
    setOffset(exit); currentOffset.current = exit; setStage('opening')
    timer.current = setTimeout(() => { setStage('revealed'); callback.current() }, 380)
  }
  function move(next: LuckyOffset) {
    currentOffset.current = next; setOffset(next)
    if (Math.max(Math.abs(next.x), Math.abs(next.y)) >= 50) reveal()
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (!active || !ready || stage !== 'covered' || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: currentOffset.current }
  }
  function drag(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    if (!start || start.id !== event.pointerId || stage !== 'covered') return
    move(luckyDragOffset(start.offset, event.clientX - start.x, event.clientY - start.y, cover.current?.offsetWidth ?? 1, cover.current?.offsetHeight ?? 1))
  }
  return <div className={`pk-guess-peek pk-lucky-${stage}`}>
    <MobileCardFocus active={active && ready && stage === 'covered'} revealed={stage === 'revealed'} opening={stage === 'opening'} title="猜一猜">
    <div className="pk-lucky-window">
      <div className="pk-lucky-face">{card && (imageError ? <strong>{card.rank === 0 ? 'JOKER' : `${['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'][card.rank]}${['♠', '♥', '♣', '♦'][card.suit]}`}</strong> : <img src={pokerFaceSource(card)} alt={stage === 'revealed' ? '本次开出的猜牌' : '待揭开的猜牌'} decoding="sync" draggable={false} onError={() => setImageError(true)} />)}</div>
      {stage !== 'revealed' && <div ref={cover} className="pk-lucky-cover" role="slider" tabIndex={active && ready ? 0 : -1}
        aria-label="猜牌盖牌，上下左右抽动一半开牌" aria-disabled={!active || !ready || stage !== 'covered'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(Math.max(Math.abs(offset.x), Math.abs(offset.y)) * 2))}
        style={{ transform: `translate(${offset.x}%,${offset.y}%)` }} onPointerDown={down} onPointerMove={drag} onPointerUp={() => { pointer.current = null }} onPointerCancel={() => { pointer.current = null }}
        onKeyDown={event => {
          if (!active || !ready || stage !== 'covered') return
          if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
            event.preventDefault()
            move({ x: Math.max(-50, Math.min(50, offset.x + (event.key === 'ArrowRight' ? 10 : event.key === 'ArrowLeft' ? -10 : 0))), y: Math.max(-50, Math.min(50, offset.y + (event.key === 'ArrowDown' ? 10 : event.key === 'ArrowUp' ? -10 : 0))) })
          }
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); reveal() }
        }}><img src="/poker-king/cards/back-blue.png" alt="蓝色盖牌" draggable={false} /></div>}
    </div>
    </MobileCardFocus>
    <button type="button" className="pk-guess-direct" disabled={!active || !ready || stage !== 'covered'} onClick={reveal}>{active ? ready ? '直接开牌' : '牌面准备中…' : stage === 'revealed' ? '已开牌' : '选好后再开牌'}</button>
  </div>
}
