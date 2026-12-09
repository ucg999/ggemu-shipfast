import {test} from 'node:test'
import assert from 'node:assert/strict'
import {browserShared,browserFixture,flushTurns} from './fixtures/jzcf-browser-wallet.ts'
test('gold pig ignores member selection and moves only browser funds',async()=>{const t=browserFixture(browserShared(100));await flushTurns();t.elements.get('coin-source').value='member';await t.wallet.fund(10);assert.equal(t.shared.balance(),90);assert.equal(t.state.credit,10);assert.equal(t.requests.length,0);assert.equal(t.account!.coinBalance,1000);await t.wallet.cashout();assert.equal(t.shared.balance(),100)});
test('gold pig refuses empty browser balance without member debit',async()=>{const t=browserFixture(browserShared(0));await flushTurns();await t.wallet.fund(10);assert.equal(t.state.credit,0);assert.equal(t.requests.length,0);assert.equal(t.account!.coinBalance,1000)});
