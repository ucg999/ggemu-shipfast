import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { addCoinReward } from './coin-wallet.ts'
import { calculateGameCoinAward, resolveGameSessionMultiplier, GAME_SESSION_COIN_CAP, PRO_GAME_SESSION_COIN_CAP } from './game-session-coins.ts'

test('guest GGemu gameplay earns check-in-multiplied coins while keeping periodic and final session limits', () => {
  const source=fs.readFileSync('src/routes/$locale.games.$gameId.play.tsx','utf8')
  const body=source.match(/const collectDueSessionCoins = useCallback\(\(\) => \{([\s\S]*?)\n  \}, \[isProGame\]\)/)![1]
  for(const isProGame of [false,true])for(const streak of [1,3,1000]){
    let clock=0;const values=new Map<string,string>()
    const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`
    values.set('game-adventure-daily-challenge',JSON.stringify({lastCompletedDate:today,streak}))
    Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)},dispatchEvent(){}}})
    try{
      const context:any={isProGame,GAME_SESSION_COIN_CAP,PRO_GAME_SESSION_COIN_CAP,calculateGameCoinAward,resolveGameSessionMultiplier,
        activePlayTimeRef:{current:0},playStartedAtRef:{current:0},coinMultiplierRef:{current:1000},awardedCoinsRef:{current:0},sessionCoinsRef:{current:0},
        getCurrentActivePlayTime:()=>clock,getCurrentMemberSession:()=>null,addStoredGameCoins:(amount:number,remaining:number)=>addCoinReward(amount,remaining).awarded}
      vm.runInNewContext('globalThis.collect = () => {'+body+'\n}',context)
      clock=299999;assert.equal(context.collect().coins,0)
      const first=Math.min((isProGame?10:5)*streak,isProGame?100:50)
      clock=300000;assert.equal(context.collect().coins,first)
      assert.equal(context.collect().coins,first)
      clock=30000000;assert.equal(context.collect().coins,isProGame?100:50)
      assert.equal(context.collect().coins,isProGame?100:50)
    }finally{Reflect.deleteProperty(globalThis,'window')}
  }
})
