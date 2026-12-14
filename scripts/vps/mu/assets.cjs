const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib')
const root=path.resolve(__dirname,'../../../game-packs/mu')
const manifest=require(path.join(root,'manifest.json'))
const key=fs.readFileSync(process.env.MU_PACK_KEY_PATH||'/var/lib/ggemu-production/mu-pack.key')
function read(name){
 const {hash}=manifest.files[name]
 const buf=fs.readFileSync(path.join(root,hash+'.bin'))
 const dec=crypto.createDecipheriv('aes-256-gcm',key,buf.subarray(0,12))
 dec.setAAD(Buffer.from(name))
 dec.setAuthTag(buf.subarray(12,28))
 return Buffer.concat([dec.update(buf.subarray(28)),dec.final()])
}
function has(name){return name==='shell_login.data'||Object.hasOwn(manifest.files,name)}
function send(name,mime,res){
 if(name!=='shell_login.data'){
  const data=read(name)
  res.writeHead(200,{'Content-Type':mime,'Content-Length':data.length})
  return res.end(data)
 }
 // Legacy browsers without DecompressionStream need the original byte stream.
 res.writeHead(200,{'Content-Type':mime,'Content-Length':manifest.size})
 let index=0
 function next(){
  if(res.destroyed)return
  if(index===manifest.chunks.length)return res.end()
  try{
   zlib.gunzip(read(manifest.chunks[index++]),(err,chunk)=>{
    if(err||res.destroyed)return res.destroy()
    if(res.write(chunk))next()
    else res.once('drain',next)
   })
  }catch{res.destroy()}
 }
 next()
}
if(require.main===module){
 const check=crypto.createHash('sha256')
 for(const [name,info] of Object.entries(manifest.files)){
  if(crypto.createHash('sha256').update(read(name)).digest('hex')!==info.hash)throw Error(name)
 }
 for(const name of manifest.chunks)check.update(zlib.gunzipSync(read(name)))
 if(check.digest('hex')!==manifest.source)throw Error('MU data verification failed')
 console.log('MU verified',Object.keys(manifest.files).length,manifest.size)
}
module.exports={send,has}
