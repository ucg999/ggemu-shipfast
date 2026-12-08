import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, memberDb } from '#/lib/member-auth.server'
import { settleKof97 } from '#/lib/kof97-challenge.server'

export const Route=createFileRoute('/api/kof97-challenge')({server:{handlers:{GET:async({request})=>{
  try{
    const member=await getMemberFromRequest(request)
    if(!member)return Response.json({memberId:null,balance:0},{headers:{'Cache-Control':'no-store'}})
    const db=import.meta.env.DEV&&member.id==='local-owner-00001'?(await import('#/lib/raiden-local.server')).localRaidenDb:memberDb()
    const row=await db.prepare('SELECT coin_balance FROM members WHERE id=?').bind(member.id).first<{coin_balance:number}>()
    return Response.json({memberId:member.id,balance:Number(row?.coin_balance||0)},{headers:{'Cache-Control':'no-store'}})
  }catch(error){return Response.json({error:error instanceof Error?error.message:'余额读取失败'},{status:503})}
},POST:async({request})=>{
  try{
    assertSameOrigin(request)
    const member=await getMemberFromRequest(request)
    if(!member)return Response.json({error:'请先登录账号'},{status:401})
    const text=await request.text()
    if(text.length>4096)throw Error('请求内容过长')
    const body=JSON.parse(text)
    if(body.expectedMember!==member.id)throw Error('账号已切换，请使用本轮投币账号结算')
    const db=import.meta.env.DEV&&member.id==='local-owner-00001'?(await import('#/lib/raiden-local.server')).localRaidenDb:memberDb()
    return Response.json(await settleKof97(db,member.id,body),{headers:{'Cache-Control':'no-store'}})
  }catch(error){if(error instanceof Response)return error;return Response.json({error:error instanceof Error?error.message:'结算失败，请重试'},{status:400})}
}}}})
