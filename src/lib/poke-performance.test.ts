import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { applyPokeInput,newPokeState,planBattle,seededRandom,upgradePokeState } from './poke-arena.ts'

test('settlement reuses immutable battle snapshots without changing the input state',()=>{
 const state=applyPokeInput(newPokeState(),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]},0).state
 state.round=planBattle(state.team,[10,50,100],0,'performance',seededRandom(2))
 const before=JSON.stringify(state)
 for(const event of state.round.events){for(const team of event.units){for(const unit of team)Object.freeze(unit);Object.freeze(team)}Object.freeze(event.units);Object.freeze(event)}
 Object.freeze(state.round.events)
 const upgraded=upgradePokeState(state)
 assert.equal(upgraded.round!.events,state.round.events)
 assert.notEqual(upgraded.round,state.round)
 assert.notEqual(upgraded.round!.paidSlots,state.round.paidSlots)
 const result=applyPokeInput(state,{action:'finish',roundId:state.round.id},state.round.duration+1)
 assert.equal(result.state.round,null)
 assert.equal(JSON.stringify(state),before)
})

test('unauthenticated progress reads stop before initializing game storage',async()=>{
 const source=readFileSync(new URL('../routes/api.poke-arena.ts',import.meta.url),'utf8')
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText
 let stores=0
 const exports:any={}
 new Function('require','exports',code)((id:string)=>{
  if(id==='@tanstack/react-router')return{createFileRoute:()=> (config:unknown)=>config}
  if(id.includes('member-auth'))return{getMemberFromRequest:async()=>null,jsonError:(error:string,status:number)=>Response.json({error},{status})}
  if(id.includes('poke-arena.server'))return{pokeStores:async()=>{stores++;throw Error('must not initialize')}}
  return{}
 },exports)
 const response=await exports.Route.server.handlers.GET({request:new Request('https://example.com/api/poke-arena')})
 assert.equal(response.status,401)
 assert.equal(stores,0)
})
