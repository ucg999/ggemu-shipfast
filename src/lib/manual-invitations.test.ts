import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

test('new coin-exchange requests are rejected while already issued codes remain recoverable', async () => {
  const source=fs.readFileSync('src/routes/api.member.ts','utf8')
  const block=source.slice(source.indexOf("          if (body.action === 'reserve-invitation'"),source.indexOf("          const action = body.action === 'register'"))
  let existing:any=null
  const context:any={Response,memberDb:()=>({}),sha256:async(value:string)=>value,findInvitationExchange:async()=>existing,
    activateInvitationExchange:async()=>existing,INVITATION_EXCHANGE_PRICE:100,jsonError:(error:string,status:number)=>({error,status})}
  vm.runInNewContext('globalThis.run = async (body) => {'+block+'\n}',context)
  const request={action:'reserve-invitation',requestId:crypto.randomUUID()}
  const denied=await context.run(request);assert.equal(denied.status,403);assert.match(denied.error,/人工发放/)
  existing={invitation_code:'UCG-ABCDE-FGHIJ',status:'active',used:0}
  assert.equal((await (await context.run(request)).json()).code,existing.invitation_code)
  const form=fs.readFileSync('src/components/member-account.tsx','utf8')
  assert.doesNotMatch(form,/InvitationCodeExchange/)
  assert.match(form,/required value=\{invitationCode\}/)
})
