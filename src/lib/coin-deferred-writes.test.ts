import { test } from 'node:test'
import assert from 'node:assert/strict'
import { queueCoinCommunityWrite, flushCoinCommunityWrites } from './coin-deferred-writes.ts'

test('scores remain local during play and failed exit writes survive for an idempotent retry',async()=>{
  const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),originalFetch=globalThis.fetch
  const saved=new Map<string,string>(),sent:string[]=[]
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>saved.get(key)??null,setItem:(key:string,value:string)=>saved.set(key,value)}})
  let fail=true
  globalThis.fetch=async(_url,options)=>{
    const body=JSON.parse(String(options?.body));sent.push(body.submissionKey)
    return new Response('{}',{status:body.submissionKey==='second'&&fail?503:200})
  }
  try {
    queueCoinCommunityWrite('test',{action:'score',submissionKey:'first',score:10})
    queueCoinCommunityWrite('test',{action:'score',submissionKey:'first',score:10})
    queueCoinCommunityWrite('test',{action:'bonus-hit',submissionKey:'second',kind:'small-four'})
    assert.equal(sent.length,0)
    await Promise.all([flushCoinCommunityWrites('test'),flushCoinCommunityWrites('test')])
    assert.deepEqual(sent,['first','second'])
    fail=false;await flushCoinCommunityWrites('test')
    assert.deepEqual(sent,['first','second','second'])
    assert.deepEqual(JSON.parse(saved.values().next().value!),[])
  } finally {
    globalThis.fetch=originalFetch
    if(originalStorage)Object.defineProperty(globalThis,'localStorage',originalStorage);else Reflect.deleteProperty(globalThis,'localStorage')
  }
})
