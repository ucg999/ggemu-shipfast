const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const {JSDOM}=require('jsdom');
const code=fs.readFileSync(require('node:path').join(__dirname,'../public/arcade-msaiche/wallet.js'),'utf8');
const KEY='ucg-msaiche-wallet-v1',BALANCE='game-adventure-coin-balance';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test){for(let i=0;i<100;i++){if(test())return;await sleep(10);}throw Error('Wallet deadline');}
async function setup(browser=2500,memberBalance=5000,options={}){
 const dom=new JSDOM('<main><p id="status"></p><button id="coin-pool"></button>'+Array.from({length:16},(_,i)=>'<button data-bit="'+i+'"></button>').join('')+'</main>',{url:'http://localhost:3000/arcade-msaiche/'}),w=dom.window;
 if(options.storage)Object.defineProperty(w,'localStorage',{value:options.storage});
 if(w.localStorage.getItem(BALANCE)===null)w.localStorage.setItem(BALANCE,String(browser));if(options.record)w.localStorage.setItem(KEY,JSON.stringify(options.record));
 const session=new Map();let tail=Promise.resolve();const locks={request(name,arg,fn){if(typeof arg==='function'){fn=arg;arg={};}if(name==='ggemu-browser-coins'){const next=tail.then(()=>fn({}));tail=next.catch(()=>{});return next;}if(arg.ifAvailable&&session.has(name))return Promise.resolve(fn(null));session.set(name,true);return Promise.resolve(fn({})).finally(()=>session.delete(name));}};
 Object.defineProperty(w.navigator,'locks',{value:options.locks||locks});
 let credit=0,input=0;const amounts=[],calls=[],deposits=new Map(),returns=new Map();
 const Module={msaicheCredit:0,msaicheBetTotal:0,msaicheWin:0,msaicheActive:false,msaicheCollect:false,msaichePaying:false,msaicheBooting:false};
 Object.defineProperty(Module,'msaicheWalletCommand',{set(c){amounts.push(c.delta);if(c.before!==Module.msaicheCredit)throw Error('Native credit mismatch');Module.msaicheCredit+=c.delta;const ack=()=>{Module.msaicheWalletAck={id:c.id,seq:c.seq,ok:true};};if(options.ackDelay&&amounts.length>1)setTimeout(ack,options.ackDelay);else ack();}});
 Object.defineProperty(Module,'msaicheInput',{get:()=>input,set:v=>{input=v;if(v&(1<<14))Module.msaicheCredit%=10;}});
 w.Module=Module;w.UcgCoinTrial={allowed:()=>!options.expired,check:()=>!options.expired,consume:()=>true};w.UcgMemberAccess={check:async()=>null};
 async function fetch(url,init={}){if(!init.method||init.method==='GET')return {ok:true,json:async()=>({member:options.guest?null:{id:'m',displayName:'测试会员',coinBalance:memberBalance}})};
  const b=JSON.parse(init.body);calls.push(b);if(b.action==='deposit'){let data=deposits.get(b.requestId);if(!data){const amount=Math.min(b.count,memberBalance);if(amount<1)return {ok:false,status:409,json:async()=>({error:'游戏币不足'})};memberBalance-=amount;data={receipt:b.requestId,amount,balance:memberBalance};deposits.set(b.requestId,data);}return {ok:true,json:async()=>data};}
  if(!returns.has(b.requestId)){assert(b.tickets.every(t=>deposits.has(t)),'Return requires real deposit');memberBalance+=b.count;returns.set(b.requestId,b.count);}return {ok:true,json:async()=>({amount:b.count,balance:memberBalance})};
 }
 vm.runInNewContext(fs.readFileSync('public/shared/arcade-interface-lock.js','utf8'),{window:w,document:w.document});
 vm.runInNewContext(code,{window:w,document:w.document,localStorage:w.localStorage,navigator:w.navigator,Module,CustomEvent:w.CustomEvent,crypto:webcrypto,performance,fetch,AbortSignal,setTimeout,clearTimeout,console});
 await until(()=>Module.msaicheCredit>0||w.document.getElementById('status').textContent);
 return {dom,w,Module,amounts,calls,browser:()=>+w.localStorage.getItem(BALANCE),balance:()=>memberBalance,record:()=>JSON.parse(w.localStorage.getItem(KEY)||'null'),async spend(){Module.msaicheCredit=0;w.MsaicheWallet.frame();await until(()=>Module.msaicheCredit>0);},close(){w.dispatchEvent(new w.Event('pagehide'));w.close();}};
}
test('automatic funding uses browser batches of 999 and exact leftovers before member coins',async()=>{
 const s=await setup(2500);assert.equal(s.Module.msaicheCredit,999);assert.equal(s.browser(),1501);assert.equal(s.calls.length,0);
 await s.spend();assert.equal(s.Module.msaicheCredit,999);assert.equal(s.browser(),502);
 await s.spend();assert.equal(s.Module.msaicheCredit,502);assert.equal(s.browser(),0);
 await s.spend();assert.equal(s.Module.msaicheCredit,999);assert.equal(s.balance(),4001);assert.equal(s.record().source,'member');
 s.close();
});
test('nonempty pools and pending bets do not automatically refill',async()=>{
 const s=await setup(10);s.w.MsaicheWallet.frame();await sleep(40);assert.equal(s.amounts.length,1);
 s.Module.msaicheCredit=0;s.Module.msaicheBetTotal=10;s.w.MsaicheWallet.frame();await sleep(40);assert.equal(s.amounts.length,1);
 s.Module.msaicheBetTotal=0;await s.spend();assert.equal(s.Module.msaicheCredit,999);s.close();
});
test('a double click charges exactly 100, without either single-click charge',async()=>{
 const s=await setup(2500),pool=s.w.document.getElementById('coin-pool');
 pool.dispatchEvent(new s.w.MouseEvent('click',{detail:1}));pool.dispatchEvent(new s.w.MouseEvent('click',{detail:2}));pool.dispatchEvent(new s.w.MouseEvent('dblclick',{detail:2}));
 await sleep(380);assert.equal(s.Module.msaicheCredit,1099);assert.equal(s.browser(),1401);assert.deepEqual(s.amounts,[999,100]);s.close();
});
test('single click adds one and manual cashout returns the exact browser balance once',async()=>{
 const s=await setup(2000),pool=s.w.document.getElementById('coin-pool');pool.dispatchEvent(new s.w.MouseEvent('click',{detail:1}));await sleep(380);
 assert.equal(s.Module.msaicheCredit,1000);assert.equal(s.browser(),1000);
 await s.w.MsaicheWallet.cashout();assert.equal(s.Module.msaicheCredit,0);assert.equal(s.browser(),2000);await s.w.MsaicheWallet.cashout();assert.equal(s.browser(),2000);
 s.w.MsaicheWallet.frame();await sleep(40);assert.equal(s.Module.msaicheCredit,0);s.close();
});
test('member balances below 999 fund their exact remaining amount',async()=>{
 const s=await setup(0,83);assert.equal(s.Module.msaicheCredit,83);assert.equal(s.balance(),0);assert.deepEqual(s.amounts,[83]);s.close();
});
test('reopening refunds the old browser checkpoint before starting a fresh pool',async()=>{
 const s=await setup(100,5000,{record:{id:'old',source:'browser',memberId:null,receipts:[],credit:320}});
 assert.equal(s.Module.msaicheCredit,420);assert.equal(s.browser(),0);assert.equal(s.calls.length,0);s.close();
});

test('two touch clicks with detail one also charge exactly 100',async()=>{
 const s=await setup(2500),pool=s.w.document.getElementById('coin-pool');
 pool.dispatchEvent(new s.w.MouseEvent('click',{detail:1}));pool.dispatchEvent(new s.w.MouseEvent('click',{detail:1}));
 await sleep(380);assert.equal(s.Module.msaicheCredit,1099);assert.deepEqual(s.amounts,[999,100]);s.close();
});
test('an insufficient manual member deposit does not strand the existing pool',async()=>{
 const s=await setup(0,999);assert.equal(s.Module.msaicheCredit,999);await s.w.MsaicheWallet.fund(100);
 assert.equal(s.record().deposit,null);assert.equal(s.Module.msaicheCredit,999);assert(s.w.MsaicheWallet.canPlay());
 await s.w.MsaicheWallet.cashout();assert.equal(s.balance(),999);s.close();
});

function sharedPages(){
 const data=new Map(),held=new Set();let tail=Promise.resolve();
 return {storage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)},locks:{request(name,arg,fn){
  if(typeof arg==='function'){fn=arg;arg={};}
  if(name==='ggemu-browser-coins'){let next=tail.then(()=>fn({}));tail=next.catch(()=>{});return next;}
  if(held.has(name))return Promise.resolve(fn(null));held.add(name);return Promise.resolve(fn({})).finally(()=>held.delete(name));
 }}};
}
test('closing a duplicate page cannot overwrite or refund the active game',async()=>{
 const shared=sharedPages(),first=await setup(2000,5000,shared);
 first.Module.msaicheCredit=875;first.w.MsaicheWallet.frame();
 const saved=first.w.localStorage.getItem(KEY),second=await setup(2000,5000,shared);
 assert.match(second.w.document.getElementById('status').textContent,/另一个页面/);
 second.close();await sleep(40);
 assert.equal(first.w.localStorage.getItem(KEY),saved);assert.equal(first.browser(),1001);assert(first.w.MsaicheWallet.canPlay());
 await first.w.MsaicheWallet.cashout();assert.equal(first.browser(),1876);first.close();
});
test('closing the owner returns browser credit once before another page starts',async()=>{
 const shared=sharedPages(),first=await setup(2000,5000,shared);
 first.Module.msaicheCredit=800;first.w.MsaicheWallet.frame();
 first.w.dispatchEvent(new first.w.Event('pagehide'));
 await until(()=>first.record()===null);assert.equal(first.browser(),1801);
 first.w.dispatchEvent(new first.w.Event('pagehide'));await sleep(20);assert.equal(first.browser(),1801);
 const next=await setup(2000,5000,shared);assert.equal(next.Module.msaicheCredit,999);assert.equal(next.browser(),802);
 await next.w.MsaicheWallet.cashout();assert.equal(next.browser(),1801);next.close();first.w.close();
});
test('an exit preserves a concurrent shared browser balance change',async()=>{
 const shared=sharedPages(),first=await setup(2000,5000,shared);
 await shared.locks.request('ggemu-browser-coins',()=>shared.storage.setItem(BALANCE,951));
 first.w.dispatchEvent(new first.w.Event('pagehide'));await until(()=>first.record()===null);
 assert.equal(first.browser(),1950);first.w.close();
});

test('exit during an in-flight deposit retains ownership until the exact refund is complete',async()=>{
 const shared=sharedPages(),first=await setup(2000,5000,{...shared,ackDelay:120});
 const pending=first.w.MsaicheWallet.fund(100);await until(()=>first.amounts.length===2);
 first.w.dispatchEvent(new first.w.Event('pagehide'));
 const blocked=await setup(2000,5000,shared);assert.match(blocked.w.document.getElementById('status').textContent,/另一个页面/);blocked.close();
 await pending;await until(()=>first.record()===null);assert.equal(first.browser(),2000);first.w.close();
});
