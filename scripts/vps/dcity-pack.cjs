// Publish only authenticated, encrypted cabinet data in source control.
// At build time the private assets are verified and restored outside dist/client.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const base=path.resolve(__dirname,'../..')
function run(mode,game='dcity'){
 if(!['dcity','ylwq'].includes(game))throw Error('Unknown cabinet')
 const pack=path.join(base,'game-packs',game)
 const file=path.join(pack,'manifest.json')
 const key=crypto.hkdfSync('sha256',fs.readFileSync(process.env.MU_PACK_KEY_PATH||'/var/lib/ggemu-production/mu-pack.key'),game,'cabinet-data-v1',32)
 const hash=data=>crypto.createHash('sha256').update(data).digest('hex')
 const assets=path.join(base,'private',game,'data')
 const valid=name=>game==='ylwq'?/^(?:fish(?:-jit-modules)?|wine-core)\.zip$/.test(name):/^(?:dcity-jit-modules\.zip|map\.json|wine-core\.zip|r2\/[a-f0-9]{24}\.bin)$/.test(name)
 if(!['pack','restore','verify'].includes(mode))throw Error('Specify pack, restore or verify')
 const write=mode==='pack'
 if(write)fs.mkdirSync(pack,{recursive:true})
 const manifest=write?{}:JSON.parse(fs.readFileSync(file,'utf8'))
 const names=write?fs.readdirSync(assets,{recursive:true}).map(f=>f.replaceAll('\\','/')).filter(valid).sort():Object.keys(manifest)
 if(game==='ylwq'?names.length!==3:!names.includes('map.json')||!names.includes('wine-core.zip')||names.length<100)throw Error('Missing game files')
 for(const name of names){
   if(!valid(name))throw Error('Invalid asset path')
   const dest=path.join(assets,name)
   const data=write?fs.readFileSync(dest):null
   const digest=write?hash(data):manifest[name]
   if(!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid asset hash')
   const blob=path.join(pack,digest+'.bin')
   if(write&&!fs.existsSync(blob)){
     const iv=crypto.randomBytes(12),enc=crypto.createCipheriv('aes-256-gcm',key,iv)
     enc.setAAD(Buffer.from(digest))
     const out=Buffer.concat([enc.update(data),enc.final()])
     fs.writeFileSync(blob,Buffer.concat([iv,enc.getAuthTag(),out]),{flag:'wx'})
   }
   const bytes=fs.readFileSync(blob)
   const dec=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
   dec.setAAD(Buffer.from(digest))
   dec.setAuthTag(bytes.subarray(12,28))
   const original=Buffer.concat([dec.update(bytes.subarray(28)),dec.final()])
   if(hash(original)!==digest)throw Error('Invalid game file: '+name)
   if(mode==='restore'){
     fs.mkdirSync(path.dirname(dest),{recursive:true})
     fs.writeFileSync(dest,original)
   }
   manifest[name]=digest
 }
 if(write)fs.writeFileSync(file,JSON.stringify(manifest,null,2)+'\n')
 if(game==='ylwq'&&mode!=='verify')require('./ylwq-stream.cjs')(assets)
 console.log(game,'verified',names.length)
}
if(require.main===module)run(process.argv[2],process.argv[3])
module.exports=run
