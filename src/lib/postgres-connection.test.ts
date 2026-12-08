import { test } from 'node:test'
import assert from 'node:assert/strict'
import { postgresClientOptions } from './postgres-d1.server.ts'

test('Hyperdrive current and legacy proxy addresses use the binding connection protocol', () => {
  for (const host of ['abc.workers.alt', 'abc.hyperdrive.local']) {
    assert.equal(postgresClientOptions(`postgres://user:pass@${host}:5432/postgres`).ssl, undefined)
  }
  assert.equal(postgresClientOptions('postgres://user:pass@future-proxy:5432/postgres', { hyperdrive: true }).ssl, undefined)
})

test('direct database connections continue to require TLS and cannot match proxy names in credentials or path', () => {
  for (const url of [
    'postgres://user:pass@db.example.com:5432/postgres',
    'postgres://user.hyperdrive.local:pass@db.example.com:5432/postgres',
    'postgres://user:pass@db.example.com:5432/db.workers.alt',
  ]) assert.equal(postgresClientOptions(url).ssl, 'require')
})
