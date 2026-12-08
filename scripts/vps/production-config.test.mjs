import { test } from 'node:test'
import assert from 'node:assert/strict'
import { productionConfig } from './production-config.mjs'
const valid = {VPS_ENV:'production',SUPABASE_DATABASE_URL:'postgres://app:example@db.example.com/postgres',SUPABASE_PUBLIC_API_URL:'https://example.supabase.co',SUPABASE_PUBLIC_API_KEY:'test-key',RESEND_API_KEY:'test-mail-key',MEMBER_RECOVERY_FROM:'Game <test@example.com>',ROM_ACCESS_SECRET:'test-only',VPS_LEADERBOARD_DB_PATH:'/var/lib/ggemu-production/leaderboard.sqlite'}
test('test mode does not activate production bindings',()=>assert.equal(productionConfig({}),null))
test('production requires every real service binding',()=>assert.throws(()=>productionConfig({VPS_ENV:'production'}),/configuration missing/))
test('production rejects accidental test account/database settings',()=>assert.throws(()=>productionConfig({...valid,TEST_DB_PATH:'data/test.sqlite'}),/forbidden/))
test('production rejects a test directory and accepts isolated production configuration',()=>{assert.throws(()=>productionConfig({...valid,VPS_LEADERBOARD_DB_PATH:'/var/lib/ggemu-test/test.sqlite'}),/dedicated/);assert.equal(productionConfig(valid).SUPABASE_DATABASE_URL,valid.SUPABASE_DATABASE_URL)})
