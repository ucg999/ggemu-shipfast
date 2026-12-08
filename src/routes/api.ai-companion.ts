import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, memberDb } from '#/lib/member-auth.server'
import { settleAiCompanion, CompanionError } from '#/lib/ai-companion-wallet.server'
export const Route=createFileRoute('/api/ai-companion')({server:{handlers:{GET:async({request})=>{
  if(!import.meta.env.DEV)return Response.json({available:false},{headers:{'Cache-Control':'no-store'}})
  const member=await getMemberFromRequest(request)
  if(!member)return Response.json({available:true,member:null},{headers:{'Cache-Control':'private, no-store'}})
  if(member.id!=='local-owner-00001')return Response.json({available:false,member:null},{headers:{'Cache-Control':'private, no-store'}})
  return Response.json({available:true,member},{headers:{'Cache-Control':'private, no-store'}})
},POST:async({request})=>{
  try{
    assertSameOrigin(request)
    // Hosted speech is not configured yet. Do not charge production for a local-only service.
    if(!import.meta.env.DEV)return Response.json({error:'陪玩模式正在本地试玩，暂未开放',code:'UNAVAILABLE'},{status:503})
    const member=await getMemberFromRequest(request)
    if(!member)return Response.json({error:'请先登录账号再找陪玩',code:'LOGIN_REQUIRED'},{status:401})
    if(member.id!=='local-owner-00001')return Response.json({error:'当前陪玩仅使用本地试玩账号',code:'UNAVAILABLE'},{status:503})
    const text=await request.text();if(text.length>4096)throw Error('请求过长')
    const body=JSON.parse(text)
    if(body.expectedMember!==member.id)return Response.json({error:'账号已切换，请重新选择陪玩',code:'OWNER_CHANGED'},{status:409})
    const db=member.id==='local-owner-00001'?(await import('#/lib/raiden-local.server')).localRaidenDb:memberDb()
    return Response.json(await settleAiCompanion(db,member.id,body),{headers:{'Cache-Control':'private, no-store'}})
  }catch(error){if(error instanceof Response)return error;return Response.json({error:error instanceof Error?error.message:'陪玩邀请失败，请重试',code:error instanceof CompanionError?error.code:'RETRY'},{status:409})}
}}}})
