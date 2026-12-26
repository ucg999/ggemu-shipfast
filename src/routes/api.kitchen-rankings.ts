import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, jsonError, originalGameDb, memberDb } from '#/lib/member-auth.server'
import { kitchenRun, kitchenTop, kitchenWeek, kitchenPrize, kitchenPool } from '#/lib/kitchen-rankings.server'

const headers={'Cache-Control':'private, no-store'}
export const Route=createFileRoute('/api/kitchen-rankings')({server:{handlers:{
  GET:async({request})=>{
    const db=originalGameDb(),now=Date.now()
    const member=await getMemberFromRequest(request)
    const [all,week,prize,pool]=await Promise.all([
      kitchenTop(db,10),kitchenTop(db,10,kitchenWeek(now)),
      kitchenPrize(db,memberDb(),member?.id,false,now),kitchenPool(db,now),
    ])
    const publicRows=(rows:typeof all)=>rows.map(({name,value})=>({name,value}))
    return Response.json({rankings:publicRows(all),weekly:publicRows(week),prize,pool},{headers})
  },
  POST:async({request})=>{
    assertSameOrigin(request)
    const member=await getMemberFromRequest(request)
    if(!member)return jsonError('请登录开局账号',401)
    try {
      const body=await request.json()
      if(body?.action==='claim'){
        if(body.member!==member.id)return jsonError('请重新登录',409)
        const prize=await kitchenPrize(originalGameDb(),memberDb(),member.id,true)
        if(!prize.eligible)return jsonError('仅上周冠军可以领取',403)
        return Response.json(prize,{headers})
      }
      return Response.json(await kitchenRun(originalGameDb(),member,body),{headers})
    }catch(error){
      if(error instanceof RangeError)return jsonError(error.message,409)
      if(error instanceof SyntaxError)return jsonError('请求无效',400)
      throw error
    }
  }
}}})
