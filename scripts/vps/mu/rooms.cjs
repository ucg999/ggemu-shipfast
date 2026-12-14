const http=require('node:http'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path')
const rooms=new Map(),secret=()=>crypto.randomBytes(18).toString('hex')
function expire(){
 for(const [id,r] of rooms){
  for(const [n,m] of r)if(Date.now()-m.time>90000)r.delete(n)
  if(!r.has(0))rooms.delete(id)
 }
}
setInterval(expire,30000).unref()
function signal({op,room,id,key,to,sdp}){
 expire()
 if(op==='create'){
  if(rooms.size>=20)throw Error('测试房间已满')
  do{room=String(crypto.randomInt(100000,1000000))}while(rooms.has(room))
  rooms.set(room,new Map())
 }
 const r=rooms.get(room)
 if(!r)throw Error('房间不存在或已关闭')
 if(op==='create'||op==='join'){
  id=0;while(r.has(id))id++
  if(id>=5)throw Error('房间已满，最多 5 人')
  key=secret()
  r.set(id,{key,time:Date.now(),queue:[]})
  return {room,id,key}
 }
 const m=r.get(id)
 if(!m||m.key!==key)throw Error('已离开房间')
 m.time=Date.now()
 if(op==='leave'){r.delete(id);if(!id)rooms.delete(room);return {}}
 if(op==='send'){
  if(!r.has(to)||(id===0)===(to===0)||typeof sdp!=='string'||sdp.length>24000||r.get(to).queue.length>=20)throw Error('连接请求无效')
  r.get(to).queue.push({from:id,sdp})
 }
 return {players:r.size,queue:op==='poll'?m.queue.splice(0):[]}
}
const assets=require('./assets.cjs')
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Cross-Origin-Opener-Policy','same-origin')
 res.setHeader('Cross-Origin-Embedder-Policy','require-corp')
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 try{
  const u=new URL(req.url,'http://localhost')
  if(u.pathname==='/signal'&&req.method==='POST'){
   if(req.headers.origin!=='http://'+req.headers.host||!req.headers['content-type']?.startsWith('application/json'))throw Error('请求无效')
   let s='';for await(const c of req){s+=c;if(s.length>26000)throw Error('消息过长')}
   res.setHeader('Content-Type','application/json')
   return res.end(JSON.stringify(signal(JSON.parse(s))))
  }
  const name=u.pathname==='/'?'index.html':u.pathname.slice(1)
  const mime={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript; charset=utf-8',wasm:'application/wasm',data:'application/octet-stream',png:'image/png',ico:'image/x-icon',jpg:'image/jpeg',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2'}[path.extname(name).slice(1)]
  if(!mime || !assets.has(name)){res.writeHead(404);return res.end()}
  assets.send(name,mime,res)
 }catch(e){res.writeHead(400);res.end(JSON.stringify({error:req.url==='/signal'?e.message:'资源加载失败'}))}
}).listen(8096,'127.0.0.1',()=>console.log('http://127.0.0.1:8096/'))
