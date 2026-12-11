import { useEffect, useState } from 'react'
import { CoinGameVisitHeart, recordCoinGameClick } from './coin-game-visits'
export async function recordCardEntry(game: string) { recordCoinGameClick(game) }
export function RaidenVisitCount({ game = 'raiden', title = '雷电' }: { game?: string; title?: string } = {}) {
  const [lit, setLit] = useState(false)
  useEffect(() => { setLit(localStorage.getItem(game + '-heart-lit') === '1') }, [game])
  return <button type="button" onClick={event => { event.preventDefault(); event.stopPropagation(); recordCoinGameClick(game); setLit(true); localStorage.setItem(game + '-heart-lit', '1') }} className={`flex shrink-0 items-center gap-1 text-xs font-normal ${lit ? 'text-rose-500' : 'text-base-content/55'}`} title="每次点击增加爱心，每小时同步，可手动更新" aria-label={`为${title}增加爱心`}><CoinGameVisitHeart game={game} title={title} inline /></button>
}
