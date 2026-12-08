const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{createRoot}=require('react-dom/client'),{JSDOM}=require('jsdom');
test('SPA gesture protection is installed only on game routes and removed on navigation',async()=>{
 const w=new JSDOM('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>',{url:'http://localhost/zh-CN/poker-king'}).window;global.window=w;global.document=w.document;global.IS_REACT_ACT_ENVIRONMENT=true;
 const routes=[...fs.readFileSync('src/lib/coin-entertainment-games.ts','utf8').matchAll(/route:\s*'([^']+)'/g)].map(m=>({route:m[1]}));const exports={};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/use-coin-interface-lock.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,window:w,document:w.document,require:id=>id==='react'?React:{COIN_ENTERTAINMENT_GAMES:routes}});
 function Probe({path}){exports.useCoinInterfaceLock(path);return null}const root=createRoot(w.document.getElementById('root'));
 await React.act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(Probe,{path:'/zh-CN/poker-king'}))));
 const script=w.document.querySelector('script');assert(script);assert.equal(script.dataset.manual,'true');Object.defineProperty(w.document,'currentScript',{configurable:true,value:script});vm.runInNewContext(fs.readFileSync('public/shared/arcade-interface-lock.js','utf8'),{window:w,document:w.document});
 await React.act(async()=>script.dispatchEvent(new w.Event('load')));assert(w.document.documentElement.classList.contains('ucg-arcade-interface-lock'));
 for(const {route}of routes){await React.act(async()=>root.render(React.createElement(Probe,{path:'/zh-CN/'+route})));assert(w.document.documentElement.classList.contains('ucg-arcade-interface-lock'));}
 await React.act(async()=>root.render(React.createElement(Probe,{path:'/zh-CN/mahjong'})));assert(!w.document.documentElement.classList.contains('ucg-arcade-interface-lock'));assert.equal(w.document.querySelector('meta').content,'width=device-width,initial-scale=1');
 await React.act(async()=>root.unmount());w.close();
});
