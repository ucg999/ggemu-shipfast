(() => {
 'use strict';
 const config=window.MahjongGameConfig,sdmg=location.pathname.includes('sdmg2641c'), gameId=config?.driver||(sdmg?'sdmg2641c':'ougonhaib1');
 const native=()=>config?window[config.native]:sdmg?window.sdmg641Native:window.ougonNative;
 const wallet=()=>config?window[config.wallet]:sdmg?window.sdmg641Wallet:window.ougonWallet;
 const session=()=>config?window[config.session]:sdmg?window.sdmg641Streak:window.ougonRoundExit;
 const path='/sta/'+gameId+'/challenge.sta', button=document.getElementById('challenge-save');
 const dialog=document.createElement('dialog');dialog.id='challenge-paused';dialog.setAttribute('aria-labelledby','challenge-paused-title');
 dialog.innerHTML='<h2 id="challenge-paused-title">已保存并暂停</h2><p>当前牌局、得分和押分档位已保存在这个浏览器，关闭页面后重开也可以继续。</p><p>每次成功保存花费10浏览币，继续本局不再收费。请保留浏览器数据。</p><p id="challenge-resume-status" role="status"></p><button type="button" id="challenge-resume">继续游戏</button><button type="button" id="challenge-pause-exit">返回游戏库</button>';
 document.body.append(dialog);dialog.addEventListener('cancel',e=>e.preventDefault());
 let observer=false,job=null,working=false;
 const api=window.MahjongSave={paused:false,restoring:false,
  hold(){api.paused=true;window.__arcadeGame.userPaused=true;window.ArcadePower.reconcile();},
  release(){dialog.close();api.paused=false;window.__arcadeGame.userPaused=false;window.ArcadePower.reconcile();},
  show(){if(!dialog.open)dialog.showModal();},
  capture:async()=>{
   if(typeof JSMAME.save!=='function'||typeof JSMAME.load!=='function')throw Error('当前核心不支持保存，请保留页面');
   install();await new Promise(resolve=>setTimeout(resolve,200));
   if(document.hidden||window.__arcadeGame.paused)throw Error('请保持游戏页面可见后保存');
   if(Module.FS.analyzePath(path).exists)Module.FS.unlink(path);
   return runJob({kind:'save'},()=>JSMAME.save('challenge'));
  },
  restore:async(saved)=>{
   if(saved?.suspended?.version!==1||saved.suspended.game!==gameId||!saved.snapshot?.length||saved.round?.closed||saved.round?.pending)throw Error('暂停存档不完整，原记录已保留');
   install();api.restoring=true;
   try{
    Module.FS.mkdirTree('/sta/'+gameId);Module.FS.writeFile(path,new Uint8Array(saved.snapshot));
    await runJob({kind:'load',frames:0},()=>JSMAME.load('challenge'));
    const value=native().readForSaved?.(saved.native)||native().read();
    for(const key of ['credit','bet','inserted','paidOut','phase','win'])if(saved.native[key]!==undefined&&value?.[key]!==saved.native[key])throw Error('牌局恢复核对失败，请刷新重试，原存档已保留');
    window.MahjongChallenge.restore(saved.suspended.challenge);session().restore(saved.suspended.session);api.show();
   }finally{api.restoring=false;}
  },
 };
 function install(){
  if(observer)return;observer=true;
  Module.observeArcadeLoop(()=>{},()=>{
   if(!job)return;
   const current=job;
   try{
    if(current.kind==='save'){
     if(!Module.FS.analyzePath(path).exists)return;
     if(window.MahjongChallenge.blocked())throw Error('牌局正在结算，请完成当前提示后再保存');
     const snapshot=Module.FS.readFile(path).slice();
     if(snapshot.length<32)throw Error('游戏存档写入不完整');
     const state={snapshot,native:native().read(),suspended:{version:1,game:gameId,savedAt:Date.now(),challenge:window.MahjongChallenge.snapshot(),session:session().snapshot()}};
     api.hold();finish(current,null,state);
    }else if(++current.frames>=3){api.hold();finish(current,null);}
   }catch(error){finish(current,error);}
  });
 }
 function finish(current,error,value){if(job!==current)return;job=null;clearTimeout(current.timer);if(error)current.reject(error);else current.resolve(value);}
 function runJob(value,start){
  if(job)return Promise.reject(Error('保存恢复正在进行，请稍后'));
  return new Promise((resolve,reject)=>{job={...value,resolve,reject};const current=job;current.timer=setTimeout(()=>finish(current,Error('保存或恢复超时，原记录已保留')),12000);try{start();}catch(error){finish(current,error);}});
 }
 if(button)button.onclick=async()=>{
  if(working)return;working=true;button.disabled=true;
  try{await wallet().saveAndPause();api.show();}
  catch(error){document.getElementById('account-status').textContent=error.message;}
  finally{working=false;}
 };
 document.getElementById('challenge-resume').onclick=async()=>{
  if(working)return;working=true;
  const resume=document.getElementById('challenge-resume');resume.disabled=true;
  try{await wallet().resumeSaved();api.release();}
  catch(error){document.getElementById('challenge-resume-status').textContent=error.message;}
  finally{working=false;resume.disabled=false;}
 };
 document.getElementById('challenge-pause-exit').onclick=()=>location.assign('/zh-CN/mahjong');
 setInterval(()=>{if(!button)return;const state=wallet()?.state();button.disabled=working||api.paused||!state?.ready||state.busy||!state.invested||!!window.MahjongChallenge?.blocked()||!!document.querySelector('dialog[open]');},250);
})();
