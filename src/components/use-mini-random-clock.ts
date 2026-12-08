import { useEffect } from 'react'
import type { RefObject } from 'react'
import { readEmbeddedGameplay } from '#/lib/embedded-gameplay'
import { isMiniRandomGame, miniTaskDay, recordMiniRandomTime } from '#/lib/mini-game-tasks'

export function useMiniRandomClock(gameId: string, host: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    if (!enabled || !isMiniRandomGame(gameId)) return
    let previous = Date.now(), wasActive = false, lastInteraction = 0
    function interact(event: Event) { if (event.isTrusted) lastInteraction = Date.now() }
    function tick() {
      const now = Date.now(), start = previous
      previous = now
      const frame = host.current?.querySelector<HTMLIFrameElement>('iframe.game-play-frame')
      const status = frame ? readEmbeddedGameplay(frame) : false
      const focusedFrame = !!frame && document.activeElement === frame
      // External players expose no native pause signal; retain the site's
      // focused-frame fallback for cross-origin games.
      if (focusedFrame || navigator.getGamepads?.().some(pad => pad && (pad.buttons.some(button => button.pressed) || pad.axes.some(axis => Math.abs(axis) > .2)))) lastInteraction = now
      const active = !!frame && frame.dataset.miniTaskReady === '1' && document.visibilityState === 'visible' && document.hasFocus()
        && status !== false && (status === true || focusedFrame) && now - lastInteraction < 180000
      if (active && wasActive) void recordMiniRandomTime(gameId, Math.min(1500, now - start), miniTaskDay(start), start, now).catch(() => {})
      wasActive = active
    }
    function suspend() { wasActive = false; previous = Date.now() }
    const timer = window.setInterval(tick, 1000)
    window.addEventListener('pointerdown', interact)
    window.addEventListener('keydown', interact)
    window.addEventListener('blur', suspend)
    document.addEventListener('visibilitychange', suspend)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pointerdown', interact)
      window.removeEventListener('keydown', interact)
      window.removeEventListener('blur', suspend)
      document.removeEventListener('visibilitychange', suspend)
    }
  }, [gameId, enabled, host])
}
