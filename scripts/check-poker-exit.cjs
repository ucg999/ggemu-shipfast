const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{JSDOM}=require('jsdom'),{createRoot}=require('react-dom/client'),{webcrypto}=require('node:crypto');
const source=ts.transpileModule(fs.readFileSync('src/lib/use-poker-coins.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check){for(let i=0;i<100;i++){let ok;await React.act(async()=>{await pause(10);ok=check()});if(ok)return}throw Error('Hook deadline');}
async function setup({guest=false,stale=false,strict=false}={}){
 const dom=new JSDOM('<div id="root"></div><div id="other"></div>',{url:'http://localhost:3000/zh-CN/poker-king'}),w=dom.window;
 global.window=w;global.document=w.document;global.IS_REACT_ACT_ENVIRONMENT=true;
 const member=guest?null:{id:'member-1',coinBalance:5000},held=new Set(),requests=[],closed=new Set(stale?['closed-visit']:[]),returns=new Set(),receipts=new Map();let credits=0,delay=null;
 const locks={request(name,arg,fn){if(typeof arg==='function'){fn=arg;arg={}}if(held.has(name))return Promise.resolve(fn(null));held.add(name);return Promise.resolve(fn({})).finally(()=>held.delete(name))}};
 Object.defineProperty(w.navigator,'locks',{value:locks});Object.defineProperty(global,'navigator',{configurable:true,value:w.navigator});
 w.localStorage.setItem('game-adventure-coin-balance','2000');
 if(stale)w.localStorage.setItem('ucg999-poker-offline:member-1',JSON.stringify({visitId:'closed-visit',balance:100,state:null,handCounts:{},wonCoins:0}));
 const coin={readCoinBalance:()=>+w.localStorage.getItem('game-adventure-coin-balance'),getCoinRank:()=>({min:0}),COIN_BALANCE_EVENT:'coin-change',withBrowserCoinLock:fn=>Promise.resolve().then(fn),spendBrowserCoinBalance(amount){let current=this.readCoinBalance();if(current<amount)return false;w.localStorage.setItem('game-adventure-coin-balance',String(current-amount));return true},addCoinBalance(amount){w.localStorage.setItem('game-adventure-coin-balance',String(coin.readCoinBalance()+amount))}};
 // Imported functions are called unbound by the hook.
 coin.spendBrowserCoinBalance=amount=>{const current=coin.readCoinBalance();if(current<amount)return false;w.localStorage.setItem('game-adventure-coin-balance',String(current-amount));return true};
 const mocks={react:React,'./coin-guest-trial':{allowGuestRound:()=>true,consumeGuestRound:()=>true},'./member-coin-limits.ts':{MAX_BROWSER_COIN_BALANCE:999999},'./browser-game-returns':{flushBrowserReturns(){},async restoreBrowserCoins(id,amount){if(!returns.has(id)){returns.add(id);coin.addCoinBalance(amount)}}},'./poker-offline':{},'./member-client':{useMemberSession:()=>member,getMemberSession:async()=>({member}),syncMemberCoinBalance(){}},'./coin-wallet':coin,'./poker-credit-policy':{pokerEntryCreditAmount:()=>0,pokerCreditLoadPlan:(amount,browser)=>({amount,browserAmount:Math.min(amount,browser)})},'./poker-coin-game':{pokerCoinView:s=>s}};
 async function fetch(url,init){if(!init)return {ok:true,json:async()=>({rankings:{champions:[],coins:[],weeklyCoins:[]}})};
  const body=JSON.parse(init.body);requests.push(body);if(delay&&body.input.action==='load')await delay;
  if(receipts.has(body.operationId))return {ok:true,json:async()=>receipts.get(body.operationId)};
  if(closed.has(body.visitId)&&body.input.action!=='exit')return {ok:false,json:async()=>({error:'本次游玩已退出，请重新进入'})};
  let result={state:null,balance:body.input.offline?.balance??100,accountBalance:5000,offlineState:null,browserReturned:0};
  if(body.input.action==='load')result.balance+=body.input.amount;
  if(body.input.action==='exit'){result.browserReturned=closed.has(body.visitId)?0:result.balance;result.balance=0;closed.add(body.visitId);credits+=result.browserReturned;}
  receipts.set(body.operationId,result);return {ok:true,json:async()=>result};
 }
 const exports={};vm.runInNewContext(source,{require:name=>{if(!(name in mocks))throw Error(name);return mocks[name]},exports,window:w,document:w.document,navigator:w.navigator,localStorage:w.localStorage,sessionStorage:w.sessionStorage,crypto:webcrypto,fetch,console,queueMicrotask,setTimeout,clearTimeout});
 let wallet,other;function Probe(){wallet=exports.usePokerCoins();return null}function Other(){other=exports.usePokerCoins();return null}
 const root=createRoot(w.document.getElementById('root')),otherRoot=createRoot(w.document.getElementById('other'));
 await React.act(async()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(Probe)):React.createElement(Probe)));
 await until(()=>wallet.connected||wallet.error);
 return {w,requests,held,coin,wallet:()=>wallet,credits:()=>credits,async other(){await React.act(async()=>otherRoot.render(React.createElement(Other)));await until(()=>other?.connected||other?.error);return other},async closeOther(){await React.act(async()=>otherRoot.unmount());await pause(20)},delay(p){delay=p},async leave(){await React.act(async()=>w.dispatchEvent(new w.Event('pagehide')));await until(()=>!held.size)},async dispose(){await React.act(async()=>{root.unmount();otherRoot.unmount()});await pause(30);w.close()}};
}
test('StrictMode cleanup does not close a live visit; pagehide returns all credit once',async()=>{
 const s=await setup({strict:true});try{assert(s.wallet().connected);assert.equal(s.requests.filter(b=>b.input.action==='exit').length,0);await s.leave();assert.equal(s.credits(),100);assert.equal(s.coin.readCoinBalance(),2100);await s.leave();assert.equal(s.credits(),100)}finally{await s.dispose()}
});
test('a stale closed visit is discarded and reopened with a fresh visit ID',async()=>{
 const s=await setup({stale:true});try{assert(s.wallet().connected);assert.equal(s.wallet().error,'');const opens=s.requests.filter(b=>b.input.action==='offline-open');assert.equal(opens.length,2);assert.equal(opens[0].visitId,'closed-visit');assert.notEqual(opens[1].visitId,'closed-visit')}finally{await s.dispose()}
});
test('guest duplicate pages cannot spend or return the active guest pool',async()=>{
 const s=await setup({guest:true});try{await React.act(async()=>{await s.wallet().fund({action:'deposit',amount:50})});const before=s.coin.readCoinBalance();const other=await s.other();assert.match(other.error,/另一个标签页/);await s.closeOther();assert.equal(s.coin.readCoinBalance(),before);await s.leave();assert.equal(s.coin.readCoinBalance(),2000);assert.equal(JSON.parse(s.w.localStorage.getItem('ucg999-poker-credit-v2')).credit,0)}finally{await s.dispose()}
});
test('exit waits for an in-flight deposit and refunds the resulting full credit',async()=>{
 const s=await setup();try{let release;const blocked=new Promise(r=>release=r);s.delay(blocked);let funding;await React.act(async()=>{funding=s.wallet().fund({action:'deposit',amount:10})});await until(()=>s.requests.some(b=>b.input.action==='load'));await React.act(async()=>s.w.dispatchEvent(new s.w.Event('pagehide')));assert(s.held.size>0);await React.act(async()=>{release();await funding});await until(()=>!s.held.size);assert.equal(s.credits(),110);assert.equal(s.coin.readCoinBalance(),2100)}finally{await s.dispose()}
});
