const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript')
const source=fs.readFileSync('src/lib/mu-vip.server.ts','utf8')
const sandbox={exports:{},require:()=>({}),crypto:globalThis.crypto,TextEncoder,TextDecoder,Uint8Array,DataView,atob,btoa}
vm.runInNewContext(ts.transpileModule(source+'\nexport {checkDebit}',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,sandbox)
const check=sandbox.exports.checkDebit
async function seal(files){
 const enc=new TextEncoder(),base=await crypto.subtle.importKey('raw',enc.encode('MU_ONLINE_SOLO_CLASSIC_097K_WASM_VAULT_KEY'),'PBKDF2',false,['deriveKey'])
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode('MU_SOLO_SALT097K'),iterations:10000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt'])
 const iv=crypto.getRandomValues(new Uint8Array(12)),payload=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(files)))
 return JSON.stringify({magic:'MUSAV1',algorithm:'AES-GCM-256',iv:Buffer.from(iv).toString('base64'),payload:Buffer.from(payload).toString('base64')})
}
async function fixture(size,opts={}){
 const bytes=Buffer.alloc(size);bytes.write('Hero',19);if(size>=1336)bytes.writeUInt32LE(opts.count??20,1332)
 if(size===1472)bytes.fill(7,1336)
 const after=Buffer.from(bytes);if(size>=1336)after.writeUInt32LE(opts.remaining??17,1332)
 if(opts.tamper)after[opts.tamper]^=1
 const beforeFiles={'char_Hero.dat':bytes.toString('base64'),'other.dat':'YWJj'},afterFiles={...beforeFiles,'char_Hero.dat':after.toString('base64')}
 if(opts.other)afterFiles['other.dat']='ZA=='
 return {role:opts.role??'Hero',qty:3,before:await seal(beforeFiles),after:await seal(afterFiles)}
}
for(const size of [1336,1472])test('accepts exact three-gem debit in '+size+' byte save',async()=>check(await fixture(size)))
for(const size of [1335,1340,1473])test('rejects unknown save length '+size,async()=>assert.rejects(check(await fixture(size))))
for(const [label,opts] of Object.entries({insufficient:{count:2,remaining:0},wrongDebit:{remaining:18},characterChange:{tamper:100},questChange:{tamper:1400},otherFile:{other:true},wrongRole:{role:'Other'}}))test('rejects '+label,async()=>assert.rejects(check(await fixture(1472,opts))))
test('rejects damaged encrypted save',async()=>{const body=await fixture(1472);body.after='{}';await assert.rejects(check(body))})
