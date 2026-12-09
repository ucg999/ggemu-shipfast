import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {randomUUID} from 'node:crypto'
const script=readFileSync(new URL('../../public/arcade-tarzanc/wallet.js',import.meta.url),'utf8')
async function flush(){for(let i=0;i<100;i++)await Promise.resolve()}
function setup(balance=1500,opts:any={}){
 const entries:Map<string,string>=opts.entries||new Map(),server=opts.server||{balance,rows:new Map<string,any>()};
 if(opts.count||!entries.has('tarzanc-coin-count-v2'))entries.set('tarzanc-coin-count-v2',String(opts.count||100));
 if(opts.browserCoins)entries.set('game-adventure-coin-balance',String(opts.browserCoins));
 const labels:any={'#member-coins':{},'#reserved-coins':{},'#invested-coins':{}};
 const coin:any={},out:any={},notice:any={},intervals:Function[]=[],events:any={},calls:any[]=[];let clock=0,hold=!!opts.hold,lose=!!opts.lose,release:Function=()=>{};
 const game={booted:!opts.unbooted,paused:false,credit:0,win:0,bet:0};
 const window:any={tarzanGame:game,addEventListener:(n:string,f:Function)=>events[n]=f,tarzanDeliverCoins:async(n:number)=>{game.credit+=n}};
 const fetch=async(url:string,options?:any)=>{
  if(url==='/api/member'){calls.push('account');return{ok:true,json:async()=>({member:opts.guest?null:{id:'member',coinBalance:server.balance}})}}
  if(url.includes('stock=1'))return{ok:true,json:async()=>({memberId:'member',balance:server.balance,tickets:[...server.rows.values()].filter((r:any)=>r.state==='reserved').map((r:any)=>({ticket:r.ticket,amount:r.amount}))})};
  const b=JSON.parse(options.body);calls.push(b.action);
  if(b.action==='reserve'){
   let rows=b.tickets.map((id:string)=>server.rows.get(id)).filter(Boolean);
   if(!rows.length){for(const id of b.replaceTickets||[]){const row=server.rows.get(id);if(!row||row.state!=='reserved')throw Error('invalid exchange');server.balance+=row.amount;row.state='returned'}let budget=1000;for(const ticket of b.tickets){if(server.balance<1||budget<1)break;const amount=Math.min(b.count||100,server.balance,budget);server.balance-=amount;budget-=amount;const row={ticket,amount,state:'reserved'};server.rows.set(ticket,row);rows.push(row)}}
   if(lose){lose=false;throw Error('lost acknowledgement')}
   if(!rows.length)return{ok:false,status:409,json:async()=>({error:'游戏币不足5个'})};
   return{ok:true,json:async()=>({balance:server.balance,tickets:rows.filter((r:any)=>r.state==='reserved').map((r:any)=>({ticket:r.ticket,amount:r.amount}))})}
  }
  if(b.action==='activate'){if(hold)await new Promise<void>(r=>release=r);server.rows.get(b.ticket).state='active';return{ok:true,json:async()=>({})}}
  if(b.action==='cashout'&&opts.failCashout)return{ok:false,status:503,json:async()=>({error:'暂时断网'})};
  if(b.action==='cashout'){const invalid=b.tickets.filter((id:string)=>!server.rows.has(id)||server.rows.get(id).state==='returned');if(invalid.length)return{ok:false,status:409,json:async()=>({error:'投币记录不匹配或已退币',invalidTickets:invalid})};for(const id of b.tickets){assert.notEqual(server.rows.get(id).state,'returned');server.rows.get(id).state='returned'}server.balance+=b.count;return{ok:true,json:async()=>({amount:b.count,balance:server.balance})}}
  throw Error('unexpected request')
 };
 runInNewContext(script,{AbortSignal,CustomEvent:class{},window,tarzanGame:game,crypto:{randomUUID},navigator:{},document:{hidden:false,querySelector:(s:string)=>s==='#paid-coin'?coin:s==='#cashout'?out:s==='#account-status'?notice:labels[s]||null},localStorage:{getItem:(k:string)=>entries.get(k)||null,setItem:(k:string,v:string)=>entries.set(k,v),removeItem:(k:string)=>entries.delete(k)},fetch,Date:{now:()=>clock},performance:{now:()=>clock},setInterval:(f:Function)=>intervals.push(f),setTimeout:(f:Function)=>f(),pulse:()=>{game.credit=0}});
 return{labels,server,entries,game,calls,notice,coin:()=>coin.onclick(),out:()=>out.onclick(),tick:async()=>{await flush();clock+=10000;intervals.forEach(f=>f());await flush()},release:async()=>{hold=false;release();await flush()}};
}
test('prepared coin enters immediately while activation is still pending',async()=>{
 const t=setup(1500,{hold:true});await t.tick();assert.equal(t.server.balance,500);assert.equal(t.calls.filter(v=>v==='reserve').length,1);
 await t.coin();assert.equal(t.game.credit,5000);await t.coin();assert.equal(t.game.credit,10000);assert.equal(t.calls.filter(v=>v==='account').length,1);assert.equal(t.server.balance,500);await t.release();
 await t.out();assert.equal(t.server.balance,1500);assert.equal(t.game.credit,0);await t.tick();assert.equal(t.server.balance,1500);
});
test('small balance prepares only available coins and does not poll empty funds',async()=>{
 const t=setup(138);await t.tick();await t.coin();await t.coin();assert.equal(t.game.credit,6900);for(let i=0;i<5;i++)await t.tick();assert.equal(t.calls.filter(v=>v==='reserve').length,1);await t.out();assert.equal(t.server.balance,138);
});
test('lost reserve acknowledgement recovers the same batch without another debit',async()=>{
 const t=setup(1500,{lose:true});await t.tick();assert.equal(t.server.balance,500);await t.tick();assert.equal(t.server.balance,500);await t.coin();assert.equal(t.game.credit,5000);
});
test('reopened browser can refund all unused server stock before first preparation tick',async()=>{
 const t=setup(1500);await t.tick();const again=setup(0,{server:t.server});await again.out();assert.equal(again.server.balance,1500);await again.tick();assert.equal(again.server.balance,1500);
});
test('no automatic debit before the game is ready',async()=>{const t=setup(1500,{unbooted:true});await t.tick();assert.ok(t.calls.every(v=>v==='account'));assert.equal(t.server.balance,1500)});

test('cashout does not wait for delayed activation or fetch the member again',async()=>{
 const t=setup(1500,{hold:true});await t.tick();await t.coin();const calls=t.calls.filter(v=>v==='account').length;
 await t.out();assert.equal(t.server.balance,1500);assert.equal(t.calls.filter(v=>v==='account').length,calls);assert.equal(JSON.parse(t.entries.get('tarzanc-activation:member')!).length,0);
 await t.tick();assert.equal(t.server.balance,1500);
});

test('balance labels separate account, unused reserve and actual inserted coins',async()=>{const t=setup(1500);await t.tick();assert.equal(t.labels['#member-coins'].textContent,'500');assert.equal(t.labels['#reserved-coins'].textContent,'1,000');await t.coin();assert.equal(t.labels['#invested-coins'].textContent,'100');assert.equal(t.labels['#reserved-coins'].textContent,'900');await t.out();assert.equal(t.labels['#member-coins'].textContent,'1,500');assert.equal(t.labels['#reserved-coins'].textContent,'0');assert.equal(t.labels['#invested-coins'].textContent,'0')});

test('guest browser coins require no member debit and winnings return to browser',async()=>{const t=setup(1500,{guest:true,browserCoins:138});await t.tick();assert.equal(t.server.balance,1500);await t.coin();assert.equal(t.game.credit,5000);assert.equal(t.entries.get('game-adventure-coin-balance'),'38');t.game.credit=6500;await t.out();assert.equal(t.entries.get('game-adventure-coin-balance'),'168');assert.equal(t.server.balance,1500);assert.equal(t.game.credit,0);assert.ok(t.calls.every(v=>v==='account'))});
test('member refund failure leaves original game credit untouched',async()=>{const t=setup(1500,{failCashout:true});await t.tick();await t.coin();await t.out();assert.equal(t.game.credit,5000);assert.equal(t.server.balance,500);assert.equal(t.notice.textContent,'暂时断网');assert.ok(t.entries.get('tarzanc-pending-return:member'))});

test('stale returned receipt does not block refund of current game and is removed after recovery',async()=>{const t=setup(1500);await t.tick();await t.coin();const stale=randomUUID();t.server.rows.set(stale,{ticket:stale,amount:100,state:'returned'});const receipts=JSON.parse(t.entries.get('tarzanc-open-receipts:member')!);receipts.push(stale);t.entries.set('tarzanc-open-receipts:member',JSON.stringify(receipts));await t.out();assert.equal(t.server.balance,1500);assert.equal(t.game.credit,0);assert.equal(t.entries.get('tarzanc-open-receipts:member'),'[]');assert.ok(t.entries.get('tarzanc-return-recovery:member'))});

test('forced close forfeits inserted credit but returns unused member reserve exactly once',async()=>{
 const t=setup(1500);await t.tick();await t.coin();t.game.credit=8500;
 const reopened=setup(0,{server:t.server,entries:t.entries});await flush();
 assert.equal(reopened.game.credit,0);assert.equal(reopened.server.balance,1400);
 const twice=setup(0,{server:t.server,entries:t.entries});await flush();assert.equal(twice.server.balance,1400);
});
test('forced close never returns a delivered but not yet activated reserved ticket',async()=>{
 const t=setup(1500,{hold:true});await t.tick();await t.coin();
 const reopened=setup(0,{server:t.server,entries:t.entries});await flush();assert.equal(reopened.server.balance,1400);assert.equal(reopened.game.credit,0);
});
test('forced close discards browser game credit without debiting the remaining browser balance',async()=>{
 const t=setup(0,{guest:true,browserCoins:138});await t.tick();await t.coin();t.game.credit=8500;
 const reopened=setup(0,{guest:true,entries:t.entries});await flush();assert.equal(reopened.game.credit,0);assert.equal(reopened.entries.get('game-adventure-coin-balance'),'38');assert.equal(reopened.entries.has('tarzanc-round-source'),false);
});

test('all four selections deliver the selected number for browser and member funds',async()=>{
 for(const count of [1,10,100,1000])for(const guest of [true,false]){
  const t=setup(2000,{count,guest,browserCoins:guest?2000:0});await t.tick();await t.coin();assert.equal(t.game.credit,count*50);assert.equal(t.labels['#invested-coins'].textContent,count.toLocaleString('zh-CN'));
  await t.out();if(guest)assert.equal(t.entries.get('game-adventure-coin-balance'),'2000');else assert.equal(t.server.balance,2000);
 }
});
test('switching reserved denominations preserves the already inserted game credit',async()=>{
 const t=setup(1500);await t.tick();await t.coin();assert.equal(t.game.credit,5000);
 t.entries.set('tarzanc-coin-count-v2','1');await t.coin();assert.equal(t.game.credit,5050);
 t.entries.set('tarzanc-coin-count-v2','1000');await t.coin();assert.equal(t.game.credit,55050);
 await t.out();assert.equal(t.server.balance,1500);
});
test('a remaining one coin can be inserted even when 1000 is selected',async()=>{
 for(const guest of [false,true]){const t=setup(1,{count:1000,guest,browserCoins:guest?1:0});await t.tick();await t.coin();assert.equal(t.game.credit,50);}
});

test('fresh preferences default to one coin and fractional refunds round down',async()=>{
 const t=setup(0,{guest:true,browserCoins:5});
 t.entries.delete('tarzanc-coin-count-v2');
 await t.tick();await t.coin();
 assert.equal(t.game.credit,50);
 assert.equal(t.entries.get('game-adventure-coin-balance'),'4');
 t.game.credit=99;await t.out();
 assert.equal(t.entries.get('game-adventure-coin-balance'),'5');
 assert.equal(t.game.credit,0);
});

test('browser-only never prepares or spends member coins on empty browser',async()=>{const t=setup(1500);await t.tick();await t.coin();await t.tick();assert.equal(t.server.balance,1500);assert.equal(t.game.credit,0);assert.ok(t.calls.every(call=>call==='account'))});
