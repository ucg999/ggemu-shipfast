import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCoinGameSession } from './coin-game-session.ts'

test('account discovery cannot change an already funded browser round', () => {
  const session = createCoinGameSession()
  assert.deepEqual(session.begin(), { kind: 'browser' })
  session.verify('member-a')
  assert.deepEqual(session.begin(), { kind: 'browser' })
  session.complete()
  assert.deepEqual(session.begin(), { kind: 'member', id: 'member-a' })
  session.verify('member-b')
  assert.deepEqual(session.begin(), { kind: 'member', id: 'member-a' })
})

test('exit waits for the round and refunds before reset; duplicate exits share one operation', async () => {
  const session = createCoinGameSession(), calls: string[] = []
  session.begin()
  let finish!: () => void
  const round = new Promise<void>(resolve => { finish = resolve })
  const actions = { waitForRound: () => round, refund: async () => { calls.push('refund') }, reset: async () => { calls.push('reset') }, leave: () => { calls.push('leave') } }
  const first = session.exit(actions)
  assert.equal(session.exit(actions), first)
  assert.throws(() => session.begin(), /退币退出/)
  assert.deepEqual(calls, [])
  finish(); await first
  assert.deepEqual(calls, ['refund', 'reset', 'leave'])
})

test('failed refund retains ownership and never resets or leaves', async () => {
  const session = createCoinGameSession()
  session.verify('member-a'); session.begin()
  await assert.rejects(session.exit({ waitForRound: async () => {}, refund: async () => { throw Error('offline') }, reset: async () => assert.fail(), leave: () => assert.fail() }), /offline/)
  assert.deepEqual(session.owner(), { kind: 'member', id: 'member-a' })
})
