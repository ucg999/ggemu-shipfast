import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin } from '#/lib/member-auth.server'
export const Route=createFileRoute('/api/ai-companion-transcribe')({server:{handlers:{POST:async({request})=>{
  if(!import.meta.env.DEV)return Response.json({error:'语音对话暂未开放'},{status:503})
  try{
    assertSameOrigin(request)
    const origin=new URL(request.url).origin
    if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(origin))return Response.json({error:'仅本地试玩'},{status:403})
    const body=await request.text();if(body.length>810000)return Response.json({error:'语音太长，请简短说一句。'},{status:413})
    const result=await fetch('http://127.0.0.1:8897/transcribe',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(20000)})
    return new Response(await result.text(),{status:result.status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}})
  }catch(error){if(error instanceof Response)return error;return Response.json({error:'语音识别暂未连接，请稍后重试。'},{status:503})}
}}}})
