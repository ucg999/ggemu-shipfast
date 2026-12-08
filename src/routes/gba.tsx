import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { recordMiniTaskPlay } from '#/lib/mini-game-tasks'

import { GbaCartridgeLibrary } from '#/components/gba-cartridge-library'
import gbaCatalog from '../../public/gba-web-player/catalog.json'

export const Route = createFileRoute('/gba')({
  validateSearch: (search: Record<string, unknown>) => ({
    cartridge: typeof search.cartridge === 'string' ? search.cartridge : undefined,
  }),
  head: ({ match }) => ({
    meta: [
      { title: `${gbaCatalog.find(game => game.id === match.search.cartridge)?.title ?? '小工具游戏'}｜UCG999 怀旧游戏厅` },
      {
        name: 'description',
        content: '按类别选择 GBA、MD 小工具游戏，在浏览器游玩，支持触屏、键盘、手柄、存读档与存档卡备份。',
      },
    ],
  }),
  component: GbaPlayerPage,
})

function GbaPlayerPage() {
  const { cartridge } = Route.useSearch()
  const game = gbaCatalog.find(entry => entry.id === cartridge)
  const player = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const id = game?.id
    if (!id) return
    function onPlay(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== player.current?.contentWindow) return
      if (event.data?.type === 'ucg-mini-game-play' && event.data.gameId === id) void recordMiniTaskPlay(id).catch(() => {})
    }
    window.addEventListener('message', onPlay)
    return () => window.removeEventListener('message', onPlay)
  }, [game?.id])
  if (!game) return <GbaCartridgeLibrary lang="zh-CN" showCollection={false} />

  const playerSrc = `/gba-web-player/player/index.html?v=20261129-mobile-landscape1&cartridge=${encodeURIComponent(game.id)}`
  return (
    <iframe
      ref={player}
      data-wanted-game
      key={game.id}
      allow="autoplay; fullscreen; gamepad; web-share"
      src={playerSrc}
      title={`${game.title} · GBA游戏机`}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100dvh',
        border: 0,
        background: '#d6d6d8',
      }}
    />
  )
}
