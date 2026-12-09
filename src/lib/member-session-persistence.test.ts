import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getCurrentMemberSession, getMemberSession, logoutMember, submitEmailLogin } from './member-client.ts'

test('a guest read started before email login cannot sign the member out', async t => {
  let finishGuestRead!: (response: Response) => void
  const guestRead = new Promise<Response>(resolve => { finishGuestRead = resolve })
  const member = { id: 'fixture', username: 'fixture', displayName: '玩家', playerNumber: 2, coinBalance: 0, needsNickname: false }
  let loggedIn = false
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    if (init?.method === 'DELETE') return new Response(null, { status: 503 })
    if (init?.method === 'POST') loggedIn = true
    return loggedIn ? Response.json({ member }) : guestRead
  })
  const previous = getMemberSession()
  await submitEmailLogin('member@example.invalid', '123456', '')
  finishGuestRead(Response.json({ member: null }))
  assert.equal((await previous).member?.id, member.id)
  await assert.rejects(logoutMember())
  assert.equal(getCurrentMemberSession()?.id, member.id)
})
