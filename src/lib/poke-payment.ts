export function pokeBrowserContribution(cost:number,memberBalance:number,browserBalance:number){
  if(![cost,memberBalance,browserBalance].every(value=>Number.isSafeInteger(value)&&value>=0))throw new Error('游戏币数量无效')
  const remaining=cost
  if(remaining>browserBalance)throw new Error('游戏币不足')
  return remaining
}
