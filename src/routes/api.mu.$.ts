import { createFileRoute } from '@tanstack/react-router'
import { serveMu } from '#/lib/mu-game.server'

export const Route = createFileRoute('/api/mu/$')({
  server: {
    handlers: {
      GET: ({ request, params }) => serveMu(request, params._splat ?? ''),
      POST: ({ request, params }) => serveMu(request, params._splat ?? ''),
    },
  },
})
