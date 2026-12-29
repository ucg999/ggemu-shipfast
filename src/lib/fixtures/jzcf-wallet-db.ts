import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import { migratePreviewMemberColumns, previewDatabase } from '../raiden-preview-database.server.ts'
import type { DatabaseLike, DatabaseStatement } from '../postgres-d1.server.ts'

export const testMember = { id: 'jzcf-test-member', displayName: '测试会员' }
export function walletFixture(balance = 2500) {
  const sqlite = new DatabaseSync(':memory:')
  // Exercise the actual preview transaction queue without opening the preview or production database.
  const source = readFileSync(new URL('../raiden-local.server.ts', import.meta.url), 'utf8')
    .replace(/^import .*\r?\n/gm, '')
    .replace(/^const sqlite = .*\r?\n/m, 'const sqlite = fixtureSqlite\n')
    .replace('export const localRaidenDb', 'const localRaidenDb') + '\nlocalRaidenDb'
  const db = vm.runInNewContext(stripTypeScriptTypes(source), { fixtureSqlite: sqlite, migratePreviewMemberColumns, previewDatabase }) as DatabaseLike
  sqlite.prepare('INSERT INTO members(id,display_name,coin_balance) VALUES(?,?,?)').run(testMember.id, testMember.displayName, balance)
  return {
    db, sqlite,
    balance: (id = testMember.id) => Number(sqlite.prepare('SELECT coin_balance FROM members WHERE id=?').get(id)!.coin_balance),
    ledger: () => sqlite.prepare('SELECT * FROM member_coin_transactions').all(),
    failOnce(pattern: RegExp): DatabaseLike {
      let failed = false
      return { ...db, transaction: operation => db.transaction!(tx => operation({ ...tx, prepare(query) {
        const original = tx.prepare(query)
        function wrap(statement: DatabaseStatement): DatabaseStatement {
          return { ...statement, bind: (...values) => wrap(statement.bind(...values)), run: async () => {
            if (!failed && pattern.test(query)) { failed = true; throw Error('injected write failure') }
            return statement.run()
          } }
        }
        return wrap(original)
      } })) }
    },
  }
}
