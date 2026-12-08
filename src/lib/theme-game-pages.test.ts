import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { loadThemeGamePage } from './theme-game-pages.ts'
import type { GameSearchResult } from './ggemu.ts'

function fixture(counts: Record<string, number>) {
  const calls: any[] = []
  const fetcher = async ({ data }: any): Promise<GameSearchResult> => {
    calls.push(data)
    const name = data.platform || 'all', total = counts[name] || 0
    const start = (data.page - 1) * data.limit
    return { games: Array.from({ length: Math.max(0, Math.min(data.limit, total - start)) }, (_, i) => ({ _id: `${name}-${start + i}` })), pagination: { total, page: data.page, limit: data.limit, pages: Math.ceil(total / data.limit) } }
  }
  return { calls, fetcher }
}
test('large catalog requests one visible page and reuses it on revisit', async () => {
  const f = fixture({ large: 10000 }), options = { platforms: ['large'], locale: 'zh-CN' as const, page: 1, query: '' }
  const first = await loadThemeGamePage(f.fetcher, options)
  assert.equal(first.games.length, 24); assert.equal(first.pagination.total, 10000); assert.equal(f.calls.length, 1)
  await loadThemeGamePage(f.fetcher, options); assert.equal(f.calls.length, 1)
  const second = await loadThemeGamePage(f.fetcher, { ...options, page: 2 })
  assert.equal(second.games[0]._id, 'large-24'); assert.equal(f.calls.length, 2)
})
test('merged boundary pages have no gaps or duplicates and do not drain either catalog', async () => {
  const f = fixture({ mergedA: 29, mergedB: 2000 })
  const result = await loadThemeGamePage(f.fetcher, { platforms: ['mergedA','mergedB'], locale: 'zh-CN', page: 2, query: '' })
  assert.deepEqual(result.games.map(x => x._id), [...Array.from({length:5},(_,i)=>`mergedA-${i+24}`),...Array.from({length:19},(_,i)=>`mergedB-${i}`)])
  assert.equal(f.calls.length, 3); assert.equal(result.pagination.total, 2029)
})
test('search, locale and newest ordering use separate cached pages', async () => {
  const f = fixture({ all: 2000 }), options = { platforms: [undefined], locale: 'en' as const, page: 1, query: ' mario ', newest: true }
  await loadThemeGamePage(f.fetcher, options)
  assert.equal(f.calls[0].query,'mario'); assert.equal(f.calls[0].sort,'newest')
  await loadThemeGamePage(f.fetcher,{...options,locale:'ja'}); assert.equal(f.calls.length,2)
  await loadThemeGamePage(f.fetcher,{...options,query:'zelda'}); assert.equal(f.calls.length,3)
})
test('superseded navigation never continues into later pages', async () => {
  const f = fixture({ cancelled: 10000 }); let current = true
  const fetcher = async (o:any) => { const value=await f.fetcher(o); current=false; return value }
  await assert.rejects(loadThemeGamePage(fetcher,{platforms:['cancelled'],locale:'zh-CN',page:20,query:''},()=>current), {name:'AbortError'})
  assert.equal(f.calls.length,1)
})
