import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type Spark = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; size: number }
type Burst = { at: number; x: number; y: number; color: string; launched: boolean }
const COLORS = ['#ffe49a', '#ff83c8', '#73d9ff', '#b1ff9d', '#bda0ff', '#ffb66e']

export function PokerWinFireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => { setVisible(true) }, [])

  useEffect(() => {
    if (!visible) return
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0, height = 0, frame = 0
    let sparks: Spark[] = []
    const resize = () => {
      width = window.innerWidth; height = window.innerHeight
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize, { passive: true })
    const positions = [[.5,.29],[.2,.22],[.8,.24],[.36,.45],[.72,.4],[.17,.64],[.55,.2],[.86,.62]]
    const bursts: Burst[] = positions.slice(0, reduced ? 3 : positions.length).map(([x,y],index) => ({
      at: reduced ? index * 220 : index < 3 ? 0 : 320 + (index - 3) * 320,
      x, y, color: COLORS[index % COLORS.length], launched: false,
    }))
    const start = performance.now()
    let previous = start
    const duration = reduced ? 1900 : 5000
    const animate = (now: number) => {
      const elapsed = now - start, dt = Math.min(.04, Math.max(0, (now - previous) / 1000))
      previous = now
      if (elapsed >= duration) { window.removeEventListener('resize',resize); setVisible(false); return }
      context.clearRect(0, 0, width, height)
      context.globalCompositeOperation = 'lighter'
      for (const burst of bursts) {
        const time = elapsed - burst.at
        if (time < 0) continue
        const x = width * burst.x, y = height * burst.y
        if (!reduced && burst.at > 0 && time < 320) {
          const progress = time / 320, rocketY = height + (y - height) * (1 - (1 - progress) ** 2)
          context.globalAlpha = .85; context.strokeStyle = burst.color; context.lineWidth = 2
          context.beginPath(); context.moveTo(x,rocketY + 32); context.lineTo(x,rocketY); context.stroke()
          context.fillStyle = '#fff5d0'; context.beginPath(); context.arc(x,rocketY,2.5,0,Math.PI*2); context.fill()
          continue
        }
        if (!burst.launched) {
          burst.launched = true
          const count = reduced ? 22 : width < 600 ? 65 : 95
          const radius = Math.min(width,height) * (reduced ? .1 : .36)
          for (let index = 0; index < count; index++) {
            const angle = index / count * Math.PI * 2 + Math.random() * .06
            const speed = radius * (.45 + Math.random() * .65)
            const life = reduced ? .8 : 1.25 + Math.random() * .65
            sparks.push({ x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,life,maxLife:life,color:burst.color,size:1+Math.random()*1.5 })
          }
        }
      }
      for (const spark of sparks) {
        const lastX=spark.x,lastY=spark.y
        spark.life-=dt; if(spark.life<=0)continue
        const drag=Math.exp(-1.3*dt)
        spark.vx*=drag; spark.vy=spark.vy*drag+48*dt
        spark.x+=spark.vx*dt; spark.y+=spark.vy*dt
        const fade=spark.life/spark.maxLife
        context.globalAlpha=Math.min(1,fade*1.8)
        context.strokeStyle=spark.color; context.lineWidth=spark.size
        context.beginPath();context.moveTo(lastX-(spark.x-lastX)*2,lastY-(spark.y-lastY)*2);context.lineTo(spark.x,spark.y);context.stroke()
        context.fillStyle=spark.color;context.beginPath();context.arc(spark.x,spark.y,spark.size*1.35,0,Math.PI*2);context.fill()
        if(fade>.65){context.fillStyle='#fff5dc';context.fillRect(spark.x-1,spark.y-1,2,2)}
      }
      sparks=sparks.filter(spark=>spark.life>0)
      context.globalAlpha=1
      frame=requestAnimationFrame(animate)
    }
    frame=requestAnimationFrame(animate)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize',resize) }
  }, [visible])

  return visible && typeof document !== 'undefined' ? createPortal(
    <canvas ref={canvasRef} className="pk-win-fireworks" style={{position:'fixed',inset:0,width:'100vw',height:'100vh',zIndex:400,pointerEvents:'none',contain:'strict'}} aria-hidden="true" />, document.body,
  ) : null
}
