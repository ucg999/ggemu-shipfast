// Generate the transport files locally from the verified cabinet archives.
// Only byte-identical Wine entries can share storage. Never repack inner PIC files.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
function split(dir){
 const wine=fs.readFileSync(path.join(dir,'wine-core.zip')),app=fs.readFileSync(path.join(dir,'fish.zip'))
 if(hash(wine)!=='2250dcd769c19670343ed4e86b7bab715a55acf71901eb82a3a02de208987f4d'||
    hash(app)!=='05205cf7a1c138d82729cebd0270e71ec2143298128da8f1074db1ba3152c09a')throw Error('Recheck YLWQ file layout')
 const copies=[],seen=new Map(),unique=[]
 let last=0
 for(let i=0;wine.readUInt32LE(i)===0x04034b50;){
   const start=i+30+wine.readUInt16LE(i+26)+wine.readUInt16LE(i+28)
   const len=wine.readUInt32LE(i+18)
   i=start+len
   if(len<1024)continue
   const data=wine.subarray(start,i),key=hash(data),prev=seen.get(key)
   if(prev!==undefined&&data.equals(wine.subarray(prev,prev+len))){
     copies.push([start,prev,len])
     unique.push(wine.subarray(last,start));last=i
   }else seen.set(key,start)
 }
 unique.push(wine.subarray(last))
 const files={}
 function write(name,data){
   fs.writeFileSync(path.join(dir,name+'.bin'),data)
   files[name]=[data.length,hash(data)]
 }
 write('runtime',Buffer.concat(unique))
 // The executable, DLLs, saved data, ZIP directory and loading screens come first.
 // The ZIP mount reads every local header with 1 KiB lookahead. Include
 // both ends of each entry at startup, even for assets read much later.
 const spans={start:[],audio:[],reef:[],water:[],fish:[]}
 const groups={'PIC/Back.zip':'reef','PIC/Fishes.zip':'fish','PIC/Set.zip':'fish','PIC/UI.zip':'fish','PIC/Water.zip':'water'}
 last=0
 for(let i=0;app.readUInt32LE(i)===0x04034b50;){
   const endName=i+30+app.readUInt16LE(i+26)
   const name=app.toString('utf8',i+30,endName)
   const start=endName+app.readUInt16LE(i+28)
   const len=app.readUInt32LE(i+18)
   i=start+len
   const group=groups[name]||(/^Eff\/[1234]\.mp3$/.test(name)?'audio':null)
   if(!group||len<131072)continue
   spans.start.push([last,start+8192])
   last=i-65536
   spans[group].push([start+8192,last])
 }
 spans.start.push([last,app.length])
 for(const [name,ranges] of Object.entries(spans)){
   write(name,Buffer.concat(ranges.map(([a,b])=>app.subarray(a,b))))
 }
 const layout=Buffer.from(JSON.stringify({files,copies,spans}))
 fs.writeFileSync(path.join(dir,'layout.json'),layout)
 console.log('YLWQ layout',hash(layout),Object.fromEntries(Object.entries(files).map(([k,v])=>[k,v[0]])))
}
module.exports=split
if(require.main===module)split(path.resolve('private/ylwq/data'))
