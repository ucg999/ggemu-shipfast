import { BASES, LEGENDS, planBattle, seededRandom } from './poke-arena.ts'

export type ChallengeSetup={team:number[];levels:Record<string,number>;bankroll:number;maxStake:number}
export function validateChallengeSetup(setup:ChallengeSetup,owned:number[]){
 if(!Array.isArray(setup.team)||setup.team.length!==3||new Set(setup.team).size!==3||setup.team.some(i=>!BASES.includes(i)||!owned.includes(i)))throw new Error('请选择三只已拥有且不重复的初始宠物')
 if(setup.team.filter(i=>LEGENDS.includes(i)).length>1)throw new Error('每队最多一只神兽')
 if(!Number.isSafeInteger(setup.bankroll)||setup.bankroll<1)throw new Error('队伍携带游戏币须为正整数')
 if(!Number.isSafeInteger(setup.maxStake)||setup.maxStake<1)throw new Error('每场押币设置须为正整数')
}
export function challengeEnrollmentIssue(setup:ChallengeSetup,owned:number[],balance:number|null){
 if(balance===null)return '正在读取会员余额…'
 try{validateChallengeSetup(setup,owned)}catch(error){return error instanceof Error?error.message:'请检查出战队伍'}
 return setup.bankroll>balance?'携带金额超过会员余额，请调低金额':''
}
export function challengeBattle(a:ChallengeSetup,b:ChallengeSetup,seed:number,now:number,id:string){
 return planBattle([...a.team],[0,0,0],now,id,seededRandom(seed),-1,a.levels,undefined,{team:[...b.team],levels:b.levels})
}
export function shuffleChallengeDefender(team:number[],seed:number){
 const shuffled=[...team],random=seededRandom(seed^0x6d2b79f5)
 for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]]}
 return shuffled
}
export function transferChallengeFunds(winner:number,loser:number,stake:number){
 if(!Number.isSafeInteger(stake)||stake<1||stake>loser)throw new Error('挑战金额无效')
 if(!Number.isSafeInteger(winner+stake))throw new Error('挑战资金已达上限')
 return{winner:winner+stake,loser:loser-stake}
}
