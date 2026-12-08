import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'
import type { PokerCard } from '#/lib/poker-king'
import { luckyCoverExit, luckyDragOffset, type LuckyOffset } from '#/lib/poker-lucky-drag'
import { MobileCardFocus } from './mobile-card-focus'

import { pokerFaceSource } from '#/lib/poker-card-images'
export { pokerFaceSource } from '#/lib/poker-card-images'

export function PokerLuckyCard({ children, extra, onReveal }: { children: ReactNode; extra: PokerCard | null; onReveal: () => void }) {
  const extraKey = extra ? `${extra.rank}:${extra.suit}` : null
  const area = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{width:number;height:number;left:number;top:number;areaHeight:number} | null>(null)
  const [packed,setPacked] = useState(false)
  useLayoutEffect(() => {
    if (!extra || !area.current) { setLayout(null); setPacked(false); return }
    const wrapper = area.current
    const hand = wrapper.querySelector<HTMLElement>('.pk-hand')!
    const cards = Array.from(hand.querySelectorAll<HTMLElement>('.pk-card'))
    let frame=0, frame2=0
    function arrange() {
      setPacked(false)
      cards.forEach(card=>{card.removeAttribute('style')})
      hand.removeAttribute('style')
      const bounds=wrapper.getBoundingClientRect()
      const handBounds=hand.getBoundingClientRect()
      const boxes=cards.map(card=>card.getBoundingClientRect())
      const first=boxes[0]
      if (!first) return
      const areaHeight=Math.max(handBounds.height,first.height+55)
      const top=Math.max(8,(areaHeight-first.height-35)/2)
      const extraLeft=Math.max(8,bounds.width-first.width-12)
      const stackStep=Math.min(first.width*.34,Math.max(0,(extraLeft-first.width-20)/4))
      hand.style.height=areaHeight+'px'
      hand.style.position='relative'
      hand.style.display='block'
      boxes.forEach((box,index)=>{
        const card=cards[index]
        Object.assign(card.style,{position:'absolute',left:(box.left-bounds.left)+'px',top:(box.top-handBounds.top)+'px',width:box.width+'px',height:box.height+'px',margin:'0',zIndex:String(index+1),transform:'translate(0,0)',transition:'none'})
        card.style.setProperty('--pack-x',(8+index*stackStep-(box.left-bounds.left))+'px')
        card.style.setProperty('--pack-y',(top-(box.top-handBounds.top))+'px')
      })
      setLayout({width:first.width,height:first.height,left:extraLeft,top,areaHeight})
      frame=requestAnimationFrame(()=>{frame2=requestAnimationFrame(()=>{
        cards.forEach(card=>{card.style.transition='transform 900ms cubic-bezier(.22,.65,.28,1)';card.style.transform='translate(var(--pack-x),var(--pack-y))'})
        setPacked(true)
      })})
    }
    arrange()
    window.addEventListener('resize',arrange)
    return ()=>{cancelAnimationFrame(frame);cancelAnimationFrame(frame2);window.removeEventListener('resize',arrange);hand.removeAttribute('style');cards.forEach(card=>card.removeAttribute('style'))}
  }, [extraKey])
  const [offset, setOffset] = useState<LuckyOffset>({ x: 0, y: 0 })
  const offsetRef = useRef<LuckyOffset>({ x: 0, y: 0 })
  const [stage, setStage] = useState<'entering' | 'covered' | 'opening' | 'revealed'>('entering')
  const cover = useRef<HTMLDivElement>(null)
  const pointer = useRef<{ id: number; startX: number; startY: number; startOffset: LuckyOffset } | null>(null)
  const opened = useRef(false)
  const callback = useRef(onReveal)
  callback.current = onReveal
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!extra) return
    setStage('entering');setOffset({x:0,y:0});offsetRef.current={x:0,y:0};pointer.current=null;opened.current=false
    const entrance = setTimeout(() => setStage('covered'), 2050)
    return () => { clearTimeout(entrance); if (revealTimer.current) clearTimeout(revealTimer.current) }
  }, [extraKey])

  function open() {
    if (opened.current || stage !== 'covered') return
    opened.current = true
    pointer.current = null
    const exit = luckyCoverExit(offsetRef.current)
    offsetRef.current = exit
    setOffset(exit)
    setStage('opening')
    revealTimer.current = setTimeout(() => { setStage('revealed'); callback.current() }, 380)
  }

  function moveTo(next: LuckyOffset) {
    const value = { x: Math.max(-50, Math.min(50, next.x)), y: Math.max(-50, Math.min(50, next.y)) }
    offsetRef.current = value
    setOffset(value)
    if (Math.max(Math.abs(value.x), Math.abs(value.y)) >= 50) open()
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (stage !== 'covered' || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, startOffset: offsetRef.current }
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const origin = pointer.current
    if (!origin || event.pointerId !== origin.id || stage !== 'covered') return
    const height = cover.current?.offsetHeight ?? 1
    const width = cover.current?.offsetWidth ?? 1
    moveTo(luckyDragOffset(origin.startOffset, event.clientX - origin.startX, event.clientY - origin.startY, width, height))
  }

  return <div ref={area} className={`pk-card-area ${extra&&layout?'pk-lucky-continuous':''} ${packed?'pk-lucky-packed':''} pk-lucky-${stage}`}>
    {children}
    {extra && layout && <div className="pk-lucky-extra" style={{position:'absolute',width:layout.width,height:layout.height,left:layout.left,top:layout.top}}>
      <MobileCardFocus active={stage === 'covered'} revealed={stage === 'revealed'} opening={stage === 'opening'} title="神之一手">
      <div className="pk-lucky-window">
        <div className="pk-lucky-face"><img src={pokerFaceSource(extra)} alt={stage === 'revealed' ? '已揭开的第六张神之一手' : '第六张神之一手'} draggable={false} /></div>
        {stage !== 'revealed' && <div ref={cover} className="pk-lucky-cover"
          style={{ transform: `translate(${offset.x}%, ${offset.y}%)` }}
          role="slider" aria-label="上下左右抽动盖牌，移动到一半自动开牌" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(Math.max(Math.abs(offset.x),Math.abs(offset.y))*2))}
          aria-valuetext={`已移动 ${Math.min(100,Math.round(Math.max(Math.abs(offset.x),Math.abs(offset.y))*2))}%`} aria-disabled={stage !== 'covered'} tabIndex={stage === 'covered' ? 0 : -1}
          onPointerDown={start} onPointerMove={drag} onPointerUp={() => { pointer.current = null }} onPointerCancel={() => { pointer.current = null }}
          onKeyDown={event => {
            if (stage !== 'covered') return
            if (['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(event.key)) {
              event.preventDefault()
              const current = offsetRef.current
              moveTo({x:current.x+(event.key==='ArrowRight'?10:event.key==='ArrowLeft'?-10:0),y:current.y+(event.key==='ArrowDown'?10:event.key==='ArrowUp'?-10:0)})
            }
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open() }
          }}>
          <img src="/poker-king/cards/back-blue.png" alt="可拖动的蓝色盖牌" draggable={false} />
        </div>}
      </div>
      </MobileCardFocus>
      <span>{stage === 'revealed' ? '神之一手已开' : stage === 'opening' ? '开牌！' : '↔ ↕ 上下左右抽动'}</span>
      <button type="button" className="pk-lucky-reveal" disabled={stage !== 'covered'} onClick={open}>直接开牌</button>
    </div>}
  </div>
}
