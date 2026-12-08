import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const file=['dist/server/server.js','dist/server/index.js'].find(existsSync);if(!file)throw Error('VPS server build missing')
const module=await import(pathToFileURL(resolve(file)).href);const handler=module.default||module
const server=createServer(async(req,res)=>{try{if(req.url==='/__health'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,test:true}));return}const headers=new Headers();for(const[k,v]of Object.entries(req.headers))if(v)headers.set(k,Array.isArray(v)?v.join(','):v);const protocol=headers.get('x-forwarded-proto')==='https'?'https':'http';const host=headers.get('x-forwarded-host')||headers.get('host')||'test.ucg999.com';const url=new URL(req.url||'/',protocol+'://'+host);if(url.pathname==='/'){res.writeHead(302,{Location:'/zh-CN'});res.end();return}const init={method:req.method,headers};if(!['GET','HEAD'].includes(req.method)){init.body=Readable.toWeb(req);init.duplex='half'}const response=await handler.fetch(new Request(url,init));res.statusCode=response.status;for(const[k,v]of response.headers)if(k!=='set-cookie')res.setHeader(k,v);const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('set-cookie',cookies);if(req.method==='HEAD'||!response.body){res.end();return}Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res)}catch(e){console.error(e);if(!res.headersSent)res.writeHead(500,{'Content-Type':'text/plain'});res.end('Test server request failed')}})
server.listen(Number(process.env.PORT||3301),'127.0.0.1',()=>console.log('VPS test server ready'))
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>process.exit(0)))
