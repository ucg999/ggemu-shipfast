export function readEmbeddedGameplay(frame: { contentWindow: unknown }): boolean | null {
  try {
    const player = frame.contentWindow as { GGEMU_WANTED_GAME_RUNNING?: () => boolean; GGEMU_GAME_RUNNING?: () => boolean } | null
    if (typeof player?.GGEMU_WANTED_GAME_RUNNING === 'function') return Boolean(player.GGEMU_WANTED_GAME_RUNNING())
    if (typeof player?.GGEMU_GAME_RUNNING === 'function') return Boolean(player.GGEMU_GAME_RUNNING())
  } catch { /* Cross-origin games retain their focused-frame fallback. */ }
  return null
}
