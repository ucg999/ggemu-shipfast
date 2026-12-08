(function(){
  'use strict';
  var button=document.querySelector('[data-action="mid-join"]');
  var panel=document.getElementById('cheats-dialog');
  var status=document.getElementById('status');
  var overlay=document.createElement('div');
  var last=-1,busy=false;
  overlay.id='fireshrk-mid-join';
  overlay.className='fireshrk-mid-join';
  overlay.hidden=true;
  overlay.setAttribute('role','status');
  document.querySelector('.screen-ratio').appendChild(overlay);
  function note(msg){
    status.textContent=msg;
    status.style.display='block';
    clearTimeout(note.timer);
    note.timer=setTimeout(function(){status.style.display='none';},3200);
  }
  function wait(ms){return new Promise(function(resolve){setTimeout(resolve,ms);});}

  panel.addEventListener('change',function(event){
    if(event.target.name==='game-speed'){
      var currentGame=window.__arcadeGame;
      if(currentGame)currentGame.setSpeed(Number(event.target.value));
      return;
    }
    if(event.target.name!=='companion-mode')return;
    var enabled=event.target.value==='on';
    var game=window.__arcadeGame;
    if(game)game.companion.setAllowed(enabled);
    try{localStorage.setItem('fireshrk-team-allowed',enabled?'on':'off');}catch(error){}
  });
  function loadScene(game,index){
    var scene=window.FIRESHRK_JOIN_SCENES[index],src=atob(scene.data);
    if(src.length!==game.coreStateLength)throw new Error('加入场景与当前版本不匹配');
    var state=game.freeze(),data=new Uint8Array(src.length);
    for(var i=0;i<src.length;i++)data[i]=src.charCodeAt(i);
    state.cpu.native=data.buffer;
    game.defrost(state);
    var team=window.FireshrkTeam;
    if(team.read(game,team.one)!==1||team.read(game,team.two)!==1||team.read(game,0x1eb8)!==scene.nativeStage)throw new Error('加入场景暂不可用');
    return scene.stage;
  }
  async function join(){
    if(busy)return;
    var game=window.__arcadeGame,team=window.FireshrkTeam;
    if(!game||!game.loaded||game.paused||!document.getElementById('loading-tip').hidden)
      return note('请等游戏加载完成再加入');
    if(!game.companion.allowed)return note('请先在玩家乱入里开启允许联机');
    var credits=team.read(game,team.credit);
    if(credits<1)return note('请先投币，再中途加入');
    if(!Array.isArray(window.FIRESHRK_JOIN_SCENES)||window.FIRESHRK_JOIN_SCENES.length!==10||
       window.FIRESHRK_JOIN_SCENES.some(function(scene,index){return scene.stage!==index+1;}))
      return note('加入场景未准备好');
    var backup=game.freeze();
    busy=true;button.disabled=true;
    overlay.textContent='正在寻找游戏局';
    overlay.hidden=false;
    try{
      await wait(1600);
      if(document.hidden)throw new Error('已取消加入，游戏币已保留');
      var choices=window.FIRESHRK_JOIN_SCENES.map(function(_,index){return index;}).filter(function(index){return index!==last;});
      var selected=choices[Math.floor(Math.random()*choices.length)];
      var stage=loadScene(game,selected);
      team.fullPower(game,1);
      team.fullPower(game,2);
      team.write(game,team.credit,credits-1);
      game.startedByPlayer=true;
      game.startRequest=null;
      game.companion.adoptScene();
      last=selected;
      game.joinedStage=stage;
      overlay.textContent='你已加入游戏';
      await wait(1000);
    }catch(error){
      game.defrost(backup);
      note(error.message||'加入失败，游戏币已保留');
    }finally{
      overlay.hidden=true;
      button.disabled=false;busy=false;
    }
  }
  button.addEventListener('pointerup',function(event){event.preventDefault();join();});
  button.addEventListener('click',function(event){if(event.detail===0)join();});
})();





