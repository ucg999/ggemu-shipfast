import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function MobileCardFocus({ children, active, revealed, opening = false, title }: {
  children: ReactNode; active: boolean; revealed: boolean; opening?: boolean; title: string
}) {
  const source = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const largeCard = useRef<HTMLDivElement>(null)
  const origin = useRef<DOMRect | null>(null)
  const animation = useRef<Animation | null>(null)
  const closing = useRef(false)
  const [expanded, setExpanded] = useState(false)

  function expand() {
    if (expanded || !active || !window.matchMedia('(max-width: 800px), (pointer: coarse)').matches) return false
    origin.current = source.current!.getBoundingClientRect()
    closing.current = false
    setExpanded(true)
    return true
  }
  function returnToTable() {
    if (closing.current) return
    closing.current = true
    const card = largeCard.current, target = source.current?.getBoundingClientRect()
    if (!card || !target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setExpanded(false); return }
    const bounds = card.getBoundingClientRect()
    animation.current?.cancel()
    animation.current = card.animate([
      { transform: 'none' },
      { transform: `translate(${target.x + target.width / 2 - bounds.x - bounds.width / 2}px,${target.y + target.height / 2 - bounds.y - bounds.height / 2}px) scale(${target.width / bounds.width},${target.height / bounds.height})` },
    ], { duration: 300, easing: 'ease-in-out', fill: 'forwards' })
    void animation.current.finished.then(() => setExpanded(false)).catch(() => {})
  }
  useLayoutEffect(() => {
    if (!expanded) return
    const modal = dialog.current!, card = largeCard.current!
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    modal.showModal()
    const bounds = card.getBoundingClientRect(), from = origin.current
    if (from && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      animation.current = card.animate([
        { transform: `translate(${from.x + from.width / 2 - bounds.x - bounds.width / 2}px,${from.y + from.height / 2 - bounds.y - bounds.height / 2}px) scale(${from.width / bounds.width},${from.height / bounds.height})` },
        { transform: 'none' },
      ], { duration: 260, easing: 'ease-out' })
    }
    return () => {
      animation.current?.cancel()
      modal.close()
      document.body.style.overflow = overflow
    }
  }, [expanded])
  useEffect(() => {
    if (!expanded || !revealed) return
    const timer = window.setTimeout(returnToTable, 700)
    return () => window.clearTimeout(timer)
  }, [expanded, revealed])

  return <div ref={source} className="pk-card-zoom-source"
    onPointerDownCapture={event => { if (expand()) { event.preventDefault(); event.stopPropagation() } }}
    onKeyDownCapture={event => { if ((event.key === 'Enter' || event.key === ' ') && expand()) { event.preventDefault(); event.stopPropagation() } }}>
    {!expanded && children}
    {expanded && createPortal(<dialog ref={dialog} className={`pk-card-zoom-dialog ${opening ? 'pk-lucky-opening' : ''}`} aria-label={`${title}全屏抽牌`}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); returnToTable() }}>
      <header><strong>{title}</strong><button type="button" aria-label="缩回牌桌" onClick={returnToTable}>✕</button></header>
      <div ref={largeCard} className="pk-card-zoom-stage">{children}</div>
      <p>{revealed ? '已开牌，正在缩回牌桌' : '上下左右抽动盖牌 · 抽开后自动缩回'}</p>
    </dialog>, document.body)}
  </div>
}
