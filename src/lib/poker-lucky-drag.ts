export type LuckyOffset = { x: number; y: number }
export function luckyDragOffset(origin: LuckyOffset, dx: number, dy: number, width: number, height: number): LuckyOffset {
  const clamp = (value: number) => Math.max(-50, Math.min(50, value))
  return { x: clamp(origin.x + dx / Math.max(1, width) * 100), y: clamp(origin.y + dy / Math.max(1, height) * 100) }
}
export function luckyCoverExit(offset: LuckyOffset): LuckyOffset {
  return Math.abs(offset.x) > Math.abs(offset.y)
    ? { x: offset.x < 0 ? -125 : 125, y: 0 }
    : { x: 0, y: offset.y < 0 ? -125 : 125 }
}
