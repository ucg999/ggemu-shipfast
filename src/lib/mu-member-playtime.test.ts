import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../../public/shared/mu-member-playtime.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export function','function')
test('MU uses native playing state, excludes dialogs/loading and binds the original account',()=>{
 let outerDialog=false,innerDialog=false,state=0,calls=0;let playing:()=>boolean,owner:()=>string
 const child={hidden:false,querySelector:()=>innerDialog}
 const frame={hidden:false,closest:()=>null,contentDocument:child,contentWindow:{Module:{_mu_mobile:(action:number)=>{assert.equal(action,0);return state}}}}
 const document={querySelector:(selector:string)=>selector==='iframe'?frame:outerDialog}
 const context={window:{muMemberId:'original'},document,startMemberGameplayClock:(p:()=>boolean,o:()=>string)=>{calls++;playing=p;owner=o}}
 vm.runInNewContext(source,context);assert.equal(calls,1);assert.equal(playing!(),false)
 state=1;assert.equal(playing!(),true)
 innerDialog=true;assert.equal(playing!(),false);innerDialog=false
 outerDialog=true;assert.equal(playing!(),false);outerDialog=false
 frame.hidden=true;assert.equal(playing!(),false);frame.hidden=false
 child.hidden=true;assert.equal(playing!(),false);child.hidden=false
 context.window.muMemberId='another';assert.equal(owner!(),'original')
 vm.runInNewContext(source,context);assert.equal(calls,1)
})
