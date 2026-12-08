import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, memberDb } from '#/lib/member-auth.server'
import { depositSdmg641Coins } from '#/lib/sdmg641-wallet.server'
import { returnChallengeCoins } from '#/lib/mahjong-challenge-wallet.server'
export const Route = createFileRoute('/api/sdmg641')({ server: { handlers: {
 POST: async ({request}) => {
  try {
   assertSameOrigin(request)
   const body=await request.json() as {action?:string;requestId?:string;expectedMember?:string;tickets?:string[];count?:number}
   if(!['deposit','cashout'].includes(body.action||''))return Response.json({error:'本游戏不支持退币'},{status:400})
   const member=await getMemberFromRequest(request)
   if(!member)return Response.json({error:'请先登录会员账号'},{status:401})
   if(body.expectedMember!==member.id)return Response.json({error:'账号已切换，请恢复本局原账号'},{status:409})
   return Response.json(await (body.action==='deposit'?depositSdmg641Coins(import.meta.env.DEV?(await import('#/lib/raiden-local.server')).localRaidenDb:memberDb(),member,body.requestId||''):returnChallengeCoins(import.meta.env.DEV?(await import('#/lib/raiden-local.server')).localRaidenDb:memberDb(),member,body.requestId||'',body.tickets!,body.count!,'sdmg2641c')),{headers:{'Cache-Control':'no-store'}})
  } catch(error) {return Response.json({error:error instanceof Error?error.message:'投币未完成，请重试'},{status:409,headers:{'Cache-Control':'no-store'}})}
 }
}}})
