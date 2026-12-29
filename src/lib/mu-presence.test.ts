import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MuPresence } from './mu-presence.ts'

test('MU presence deduplicates accounts across realms and counts distinct guests',()=>{
  const p=new MuPresence()
  assert.equal(p.touch('member:one',0),1)
  assert.equal(p.touch('member:one',1),1)
  assert.equal(p.touch('guest:a',2),2)
  assert.equal(p.touch('guest:a',3),2)
  assert.equal(p.touch('guest:b',4),3)
})
test('heartbeat keeps a player online and five-minute expiry removes closed pages',()=>{
  const p=new MuPresence()
  p.touch('member:gone',0);p.touch('member:playing',0)
  p.touch('member:playing',120000);p.touch('member:playing',240000)
  assert.equal(p.touch('member:playing',300001),1)
  assert.equal(new MuPresence().touch('member:playing',300001),1)
})
