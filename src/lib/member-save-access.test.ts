import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../../public/shared/member-save-gate.js', import.meta.url), 'utf8')
function setup(loggedIn = false) {
  let member: null | {id:string} = loggedIn ? {id:'member-a'} : null
  const writes: string[] = []
  const store = {
    save: async () => { writes.push('save'); return 'saved' },
    saveLeaveBackup: () => { writes.push('backup'); return Promise.resolve('backup') },
    saveSetting: async () => { writes.push('preference') },
    load: async () => 'old-save',
  }
  const card = { exportCard: async () => { writes.push('card') }, exportFile: () => { writes.push('file') } }
  const access = { get member(){return member}, check:async()=>member, requireSave:async()=>{if(!member)throw Error('请先登录账号后保存存档');return member} }
  const window = { UcgMemberAccess:access, gbaSaveStore:store, gbaSaveCard:card }
  const context = vm.createContext({window,console})
  vm.runInContext(source,context)
  return {store,card,writes,context,login:()=>{member={id:'member-a'}}}
}

test('guests can read old saves and retain preferences but cannot write or export progress',async()=>{
  const t=setup()
  await assert.rejects(t.store.save(),/登录/)
  await assert.rejects(t.store.saveLeaveBackup(),/登录/)
  await assert.rejects(t.card.exportCard(),/登录/)
  await assert.rejects(t.card.exportFile(),/登录/)
  assert.equal(await t.store.load(),'old-save')
  assert.deepEqual(t.writes,[])
  await t.store.saveSetting()
  assert.deepEqual(t.writes,['preference'])
})
test('a verified login enables save, backup and exports without installing wrappers twice',async()=>{
  const t=setup();t.login();vm.runInContext(source,t.context)
  assert.equal(await t.store.save(),'saved')
  await t.store.saveLeaveBackup();await t.card.exportCard();await t.card.exportFile()
  assert.deepEqual(t.writes,['save','backup','card','file'])
})
test('GBA battery persistence also requires verified membership',async()=>{
  const values:Record<string,string>={};let member:null|{id:string}=null
  const context=vm.createContext({window:{localStorage:values,UcgMemberAccess:{check:async()=>member}},console})
  vm.runInContext(fs.readFileSync(new URL('../../public/gba-web-player/core/gba.js',import.meta.url),'utf8')+';globalThis.TestCore=GameBoyAdvance;',context)
  const save=context.TestCore.prototype.storeSavedata
  const gba={SYS_ID:'gba',mmu:{save:{view:{}},cart:{code:'GAME'}},encodeBase64:()=> 'progress',WARN(){}}
  save.call(gba);await Promise.resolve();await Promise.resolve();assert.deepEqual(values,{})
  member={id:'member-a'};save.call(gba);await Promise.resolve();await Promise.resolve();assert.equal(values['gba.GAME'],'progress')
})
