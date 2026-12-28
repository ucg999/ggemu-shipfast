import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'

// Offline integration check. Supply the engine and config from the deployed build.
const [, , enginePath, configPath] = process.argv
const context = vm.createContext({ TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView })
function loadBuildFile(path, expectedHash) {
  const source = readFileSync(path)
  assert.equal(createHash('sha256').update(source).digest('hex'), expectedHash)
  vm.runInContext(source.toString('utf8'), context, { filename: path })
}
loadBuildFile(enginePath, '6a2c422e6389ec867f025cf98ed31e183013f8ad3acdc00f687903683f1bc17f')
loadBuildFile(configPath, '3e454811a16469821937a32f9d0c9d6e2e8fea1b79f889e7e55f668331b1453b')
const options = context.__PG_OFFLINE_CONFIG__.engineOptions
assert.equal(options.profile, 'mahjong-ways-2')
const core = context.__PG_ENGINE_CORE__
const p = core.protobuf
const output = mkdtempSync(join(tmpdir(), 'gg74-rounds-'))
for (const outcome of ['random', 'lose', 'win', 'cascade', 'free', 'retrigger']) {
  const wallet = core.createWallet(100000)
  wallet.setState({ balance: 100000, enforceFunds: true, wholeUnits: false })
  const engine = context.__PG_OFFLINE_ENGINE_MODULE__.createOfflineGameEngine({ ...options, wallet })
  engine.setTestOutcome(outcome)
  const replies = []
  let previousId = '0'
  let debits = 0
  let totalChange = 0
  do {
    const plainBytes = p.concat([p.textField(5, previousId), p.doubleField(21, 0.3), p.varintField(22, 2)])
    const bytes = Buffer.from(engine.spin({ plainBytes }))
    assert.equal(bytes[0], 10, 'expected spin ID in first protobuf field')
    const size = p.readVarint(bytes, 1)
    previousId = bytes.toString('utf8', size.next, size.next + Number(size.value))
    assert.ok(previousId.length)
    replies.push(bytes.toString('base64'))
    for (const change of wallet.drainChanges()) {
      assert.ok(Number.isFinite(change.amount) && change.amount >= 0)
      assert.ok(['debit', 'credit'].includes(change.type))
      if (change.type === 'debit') debits++
      totalChange += change.type === 'debit' ? -change.amount : change.amount
    }
    assert.ok(replies.length < 1000, 'round did not terminate')
  } while (engine.snapshot().roundActive)
  assert.equal(debits, 1)
  assert.ok(Math.abs(wallet.getBalance() - 100000 - totalChange) < 0.00001)
  if (['cascade', 'free', 'retrigger'].includes(outcome)) assert.ok(replies.length > 1)
  const roundId = randomUUID()
  const path = join(output, roundId + '.json')
  writeFileSync(path, JSON.stringify({ roundId, replies, balance: wallet.getBalance() }), { flag: 'wx' })
  const restored = JSON.parse(readFileSync(path, 'utf8'))
  assert.equal(restored.roundId, roundId)
  assert.deepEqual(restored.replies, replies)
  console.log(outcome, replies.length, 'responses, final test balance', restored.balance)
}
