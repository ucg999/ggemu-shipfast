import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin } from '#/lib/member-auth.server'
async function proxy(request:Request){
  if(!import.meta.env.DEV)return Response.json({error:'陪玩语音暂未开放'},{status:503})
  try{
    if(request.method==='POST')assertSameOrigin(request)
    const body=request.method==='POST'?await request.text():undefined
    if(body&&body.length>8192)return Response.json({error:'请求过长'},{status:413})
    const origin=new URL(request.url).origin
    if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(origin))return Response.json({error:'仅本地试玩'},{status:403})
    const conversation=body&&JSON.parse(body).event==='conversation'
    const result=await fetch('http://127.0.0.1:8897'+(body?'/speak':'/health'),{method:request.method,headers:{Origin:origin,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(conversation?60000:45000)})
    return new Response(await result.text(),{status:result.status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}})
  }catch(error){if(error instanceof Response)return error;return Response.json({error:'陪玩语音服务未连接'},{status:503})}
}
export const Route=createFileRoute('/api/ai-companion-voice')({server:{handlers:{GET:({request})=>proxy(request),POST:({request})=>proxy(request)}}})
