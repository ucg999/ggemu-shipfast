import assert from 'node:assert/strict'
import test from 'node:test'
import { collectPreviewPage, playablePreview, shufflePreviews } from './home-console-previews.ts'

test('finds a video after a cover-only page and keeps catalogue totals', async () => {
  const pages: number[] = []
  const result = await collectPreviewPage(async page => {
    pages.push(page)
    return { games: [{ name: 'game', game_cover: '/cover.jpg', game_video: page === 2 ? '/play.webm?v=3' : undefined }],
      pagination: { page, pages: 2, limit: 1, total: 2 } }
  })
  assert.deepEqual(pages, [1, 2])
  assert.equal(result.pagination.total, 2)
  assert.equal(result.games[0].game_video, '/play.webm?v=3')
  assert.equal(playablePreview('https://example.com/watch'), false)
})

test('an active platform only samples matching games and stops after enough videos', async () => {
  const games = Array.from({ length: 14 }, (_, i) => ({ name: 'game'+i, platform: i ? 'Arcade' : 'other', game_video: '/v'+i+'.mp4' }))
  const sample = await collectPreviewPage(async page => {
    assert.equal(page, 1)
    return { games, pagination: { page, pages: 5, total: 500, limit: 100 } }
  }, game => game.platform === 'Arcade')
  assert.equal(sample.games.length, 13)
  assert.ok(sample.games.every(g => g.platform === 'Arcade'))
  assert.equal(new Set(shufflePreviews(games)).size, games.length)
})
