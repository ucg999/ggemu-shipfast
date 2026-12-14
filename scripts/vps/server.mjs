import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {existsSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const file=['dist/server/server.js','dist/server/index.js'].find(existsSync)
if(!file)throw Error('VPS server build missing')
const module=await import(pathToFileURL(resolve(file)).href),handler=module.default||module
const production=process.env.VPS_ENV==='production',readOnly=process.env.VPS_READ_ONLY==='1'
const version=JSON.parse(readFileSync('package.json','utf8')).version
if(production && !readOnly) await import('./mu/rooms.cjs')
const server=createServer(async(req,res)=>{
 try{
  if(req.url==='/__health'){
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
   res.end(JSON.stringify({ok:true,environment:production?'production':'test',readOnly,version}));return
  }
  if(readOnly&&!['GET','HEAD','OPTIONS'].includes(req.method)){
   res.writeHead(503,{'Content-Type':'text/plain','Retry-After':'60'});res.end('Production preflight: writes disabled');return
  }
  const headers=new Headers()
  for(const[k,v]of Object.entries(req.headers))if(v)headers.set(k,Array.isArray(v)?v.join(','):v)
  const protocol=headers.get('x-forwarded-proto')==='https'?'https':'http'
  const host=headers.get('x-forwarded-host')||headers.get('host')||(production?'ucg999.com':'test.ucg999.com')
  const url=new URL(req.url||'/',protocol+'://'+host)
  if(production&&!['ucg999.com','www.ucg999.com'].includes(url.hostname)){
   res.writeHead(421);res.end('Unknown host');return
  }
  if(url.pathname==='/'){
   res.writeHead(302,{Location:'/zh-CN'+url.search});res.end();return
  }
  const init={method:req.method,headers}
  if(!['GET','HEAD'].includes(req.method)){init.body=Readable.toWeb(req);init.duplex='half'}
  const response=await handler.fetch(new Request(url,init))
  res.statusCode=response.status
  for(const[k,v]of response.headers)if(k!=='set-cookie')res.setHeader(k,v)
  const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('set-cookie',cookies)
  if(req.method==='HEAD'||!response.body){res.end();return}
  Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res)
 }catch(e){console.error(e);if(!res.headersSent)res.writeHead(500,{'Content-Type':'text/plain'});res.end('Server request failed')}
})
server.listen(Number(process.env.PORT||(production?3302:3301)),'127.0.0.1',()=>console.log('VPS server ready',{production,readOnly,version}))
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>process.exit(0)))
