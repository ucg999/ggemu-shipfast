import { applyPokeInput,newPokeState,upgradePokeState,type PokeInput,type PokeState } from './poke-arena.ts'

export const GUEST_STORAGE_KEY='ucg999-poke-arena-guest-v1'
export function applyGuestPokeInput(state:PokeState,input:PokeInput,now:number,random=Math.random,id='guest-round'){
  if(input.action==='buy')throw new Error('游客游戏币为 0，登录会员后可购买宠物球')
  if(input.action==='start'&&(!Array.isArray(input.bets)||input.bets.some(bet=>bet!==0)))throw new Error('游客只能进行零押币对战')
  const result=applyPokeInput(state,input,now,random,id)
  if(result.delta!==0)throw new Error('游客不能使用会员游戏币')
  return{state:result.state,balance:0,authenticated:false}
}
export function restoreGuestPokeState(raw:string|null):PokeState{
  if(raw){try{const state=JSON.parse(raw) as PokeState;if(state.v===1&&Array.isArray(state.initial)&&Array.isArray(state.owned)&&Array.isArray(state.team)&&(!state.round||(Array.isArray(state.round.stakes)&&state.round.stakes.every(bet=>bet===0)&&state.round.payout===0)))return upgradePokeState(state)}catch{}}
  return newPokeState()
}
