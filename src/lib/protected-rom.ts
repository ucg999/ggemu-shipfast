const encoder=new TextEncoder()
const cookieName='ucg_rom_session'
export type RomEnvironment={ROM_ACCESS_SECRET?:string;ROM_LOAD_LIMIT?:{limit(input:{key:string}):Promise<{success:boolean}>}}
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
const error=(status:number,message:string)=>Response.json({error:message},{status,headers})
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
async function key(secret:string){return crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])}
function session(request:Request){return request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1)}
export async function protectedRom(request:Request,env:RomEnvironment,load:()=>Uint8Array|Promise<Uint8Array>,now=Date.now(),game:'xfkddz'|'qiandd'|'meirenxj'|'baowang'|'cjbq'|'xydn'|'tswxp'|'dahuaxy'|'msaiche'|'jzcf'|'cjddzsp'|'tenkaibb'|'ougonhaib1'|'sdmg2641c'='tswxp'){
 const url=new URL(request.url)
 if(['/arcade-xfkddz/xfkddz.zip','/arcade-qiandd/qiandd.zip','/arcade-meirenxj/meirenxj.zip','/arcade-baowang/baowang.zip','/arcade-cjbq/cjbq.zip','/arcade-xydn/xydn.zip','/arcade-tswxp/tswxp.zip','/arcade-dahuaxy/dahuaxy.zip','/arcade-msaiche/msaiche.zip','/arcade-jzcf/jzcf.zip'].includes(url.pathname))return error(404,'资源不存在')
 if(!['POST','GET'].includes(request.method))return error(405,'请求方式无效')
 if(!env.ROM_ACCESS_SECRET||env.ROM_ACCESS_SECRET.length<32)return error(503,'受保护资源尚未配置')
 if(request.headers.get('sec-fetch-site')!=='same-origin'||request.headers.get('sec-fetch-mode')==='navigate'||!['','empty'].includes(request.headers.get('sec-fetch-dest')||''))return error(403,'请从游戏页面加载')
 if(env.ROM_LOAD_LIMIT&&! (await env.ROM_LOAD_LIMIT.limit({key:request.headers.get('cf-connecting-ip')||'local'})).success)return error(429,'加载过于频繁，请稍后再试')
 const signingKey=await key(env.ROM_ACCESS_SECRET)
 if(request.method==='POST'){
  if(request.headers.get('origin')!==url.origin||request.headers.get('x-rom-game')!==game)return error(403,'请求来源无效')
  const sid=session(request)||crypto.randomUUID(),expires=now+120000
  const message=`${game}:${expires}:${sid}`
  const signature=hex(await crypto.subtle.sign('HMAC',signingKey,encoder.encode(message)))
  return Response.json({url:`/api/arcade-rom?game=${game}&expires=${expires}&signature=${signature}`},{headers:{...headers,'Set-Cookie':`${cookieName}=${sid}; HttpOnly; SameSite=Strict; Path=/api/arcade-rom; Max-Age=1800${url.protocol==='https:'?'; Secure':''}`}})
 }
 const sid=session(request),expires=Number(url.searchParams.get('expires')),signature=url.searchParams.get('signature')||''
 if(!sid||!Number.isSafeInteger(expires)||expires<=now||expires>now+120000||!/^[0-9a-f]{64}$/.test(signature))return error(403,'加载凭证已失效，请重新进入游戏')
 const bytes=Uint8Array.from(signature.match(/../g)!,x=>parseInt(x,16))
 if(!await crypto.subtle.verify('HMAC',signingKey,bytes,encoder.encode(`${game}:${expires}:${sid}`)))return error(403,'加载凭证无效')
 try{return new Response((await load()).slice().buffer as ArrayBuffer,{headers:{...headers,'Content-Type':'application/octet-stream','Cross-Origin-Resource-Policy':'same-origin'}})}
 catch{return error(503,'游戏资源暂时不可用，请稍后重试')}
}
