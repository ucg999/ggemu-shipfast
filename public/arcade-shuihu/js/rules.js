'use strict';
// Each row lists payouts for 3, 4, 5 and a full board.
const Rules = (() => {
  const pay = [null,[2,5,20,50],[3,10,40,100],[5,15,60,150],
    [7,20,100,250],[10,30,160,400],[15,40,200,500],
    [20,80,400,1000],[50,200,1000,2500],[0,0,2000,5000]];
  const lines = ['11111','00000','22222','01210','21012','00100','22122','12221','10001']
    .map(p => [...p].map((r,c) => Number(r)*5+c));
  const ring = [0,4,2,8,1,3,0,6,4,2,1,7,0,5,3,1,4,6,0,5,2,1,3,7];
  const bonusPay = [0,2,5,10,20,50,70,100,200];

  // 出图权重，依次为图案 1～9（斧头 … 忠义堂、龙）；数值越大越常出现
  const weights = [24,20,16,13,10,8,6,4,6];
  // 每局额外出现“三龙连线”（触发小玛莉）的概率
  const dragonChance = 1/300;
  const weightTotal = weights.reduce((a,w)=>a+w,0);

  function pick() {
    let n = Math.random()*weightTotal;
    return weights.findIndex(w => (n-=w)<0)+1 || 1;
  }

  function roll() {
    const board = Array.from({length:15},pick);
    if (Math.random()<dragonChance) {
      const line = lines[Math.floor(Math.random()*lines.length)];
      const start = Math.random()<.5 ? 0 : 2;
      line.slice(start,start+3).forEach(i => { board[i]=9; });
    }
    return board;
  }

  function edge(board, cells) {
    const icon = board[cells.find(i => board[i] !== 9)] || 9;
    const n = cells.findIndex(i => board[i] !== icon && board[i] !== 9);
    const ids = n < 0 ? cells : cells.slice(0,n);
    if (ids.length < 3) return null;
    const stop = ids.findIndex(i => board[i] !== 9);
    return {ids,icon,mult:pay[icon][ids.length-3],bonus:Math.max(0,(stop<0?ids.length:stop)-2)};
  }

  function evaluate(board, bet) {
    const same = board.every(x => x===board[0]);
    const all = same ? pay[board[0]][3] : board.every(x=>x<=3) ? 15 :
      board.every(x=>x>=4 && x<=6) ? 50 : 0;
    if (all) return {win:all*bet*9, bonus:board[0]===9 ? 27 : 0,
      hits:[{line:-1,ids:board.map((_,i)=>i),mult:all,icon:same?board[0]:0}]};
    const hits=[];
    lines.forEach((cells,line)=>{
      const left=edge(board,cells);
      const right=edge(board,[...cells].reverse());
      if (left) hits.push({...left,line});
      if (!right) return;
      if (left?.ids.length===5) {
        hits.at(-1).bonus=Math.max(left.bonus,right.bonus);
      } else hits.push({...right,line});
    });
    return {hits,win:hits.reduce((a,h)=>a+h.mult*bet,0),bonus:hits.reduce((a,h)=>a+h.bonus,0)};
  }

  function dice(a,b) {
    const side=a+b===7?'和':a+b<7?'小':'大';
    return {side,mult:side==='和'?6:a===b?4:2};
  }

  function bonus(icons,slot) {
    const match = ring[slot];
    const count = Math.max(...icons.map(x => icons.filter(y=>x===y).length));
    const extra = count===4?500:count===3?20:0;
    const base = icons.filter(x=>x===match).length*bonusPay[match];
    return {match,extra,base,mult:base+extra};
  }
  return {roll,evaluate,lines,ring,dice,bonus};
})();
if(typeof module!=='undefined') module.exports=Rules;
