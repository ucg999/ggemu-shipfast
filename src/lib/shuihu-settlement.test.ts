import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const source = ['shared/coin-exit-receipt.js','arcade-shuihu/settlement.js']
  .map(path => fs.readFileSync(new URL('../../public/' + path, import.meta.url),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
const coins = 'game-adventure-coin-balance'
const key = 'ucg-shuihu-wallet-v1'
function setup(state = 'idle', score = 0) {
  const values = new Map([[coins,'900'],[key,JSON.stringify({
    id:'test', member:'test-player', invested:100, snapshot:{state, credit:91, score}
  })]])
  const receipts: unknown[][] = []
  let fail = false
  const recover = vm.runInNewContext(source + '\nrecoverShuihu', {
    crypto, structuredClone, CustomEvent,
    navigator:{ locks:{ request:async (_key:string,...args:any[]) => args.at(-1)(true) } },
    window:{dispatchEvent(){}, CoinNetRank:{record:(...row:unknown[]) => receipts.push(row)}},
    localStorage:{
      getItem:(k:string) => values.get(k),
      setItem:(k:string,v:string) => {
        if (fail && k === key && !JSON.parse(v).pending) throw Error('write interrupted')
        values.set(k,v)
      }
    }
  })
  return {recover, receipts, values, read:()=>JSON.parse(values.get(key)!), interrupt:(v:boolean)=>{fail=v}}
}

for (const state of ['win','revealed','choose']) {
  test('水浒传 ' + state + ' 已确认得分按 1:1 退回且只计一次',async () => {
    const t = setup(state, 30)
    await t.recover()
    await t.recover()
    assert.equal(t.values.get(coins),'1021')
    assert.equal(t.read().snapshot.score,0)
    assert.equal(t.read().snapshot.credit,0)
    assert.deepEqual(t.receipts,[['test-player','test',100,121]])
  })
}

test('水浒传未开奖退出只退余分且保留本局',async () => {
  const t = setup('spin')
  await t.recover()
  assert.equal(t.values.get(coins),'991')
  assert.equal(t.read().snapshot.state,'spin')
  assert.equal(t.read().returned,91)
  assert.equal(t.receipts.length,0)
})

test('水浒传入账后写入中断，重试不重复退币',async () => {
  const t = setup()
  t.interrupt(true)
  await assert.rejects(t.recover(),/write interrupted/)
  assert.equal(t.values.get(coins),'991')
  t.interrupt(false)
  await t.recover()
  assert.equal(t.values.get(coins),'991')
  assert.equal(t.read().invested,0)
  assert.deepEqual(t.receipts,[['test-player','test',100,91]])
})
