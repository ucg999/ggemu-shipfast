import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decryptRom } from './encrypted-rom.ts'
test('encrypted server ROM authenticates the key, ciphertext and game scope', async () => {
  const rawKey = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt'])
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('ggemu:xydn:v1')},key,new Uint8Array([1,2,3])))
  const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  const bytes = new Uint8Array([...iv,...encrypted]), payload = 'v1:'+encode(bytes), secret = encode(rawKey)
  assert.deepEqual([...await decryptRom(payload,secret)], [1,2,3])
  await assert.rejects(decryptRom(payload,undefined))
  await assert.rejects(decryptRom(payload,encode(new Uint8Array(32))))
  bytes[bytes.length-1] ^= 1
  await assert.rejects(decryptRom('v1:'+encode(bytes),secret))
})
