export function tarzanDepositAmount(balance:number){
 if(!Number.isSafeInteger(balance)||balance<5)throw Error('游戏币不足5个，无法投币')
 return Math.min(100,balance)
}
