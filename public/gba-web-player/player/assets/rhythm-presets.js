(function () {
  'use strict';
  // BRIJ Chinese v1.1: grade 3 is playable; keep earned OK (4) and Superb (5).
  var stageIds=[41,42,43,44,45,46,47,48,2,39,34,36,20,21,23,16,18,10,32,4,26,37,7,19,22,31,25,27,29,35,14,5,8,17,33,6,13,40,9,30,0,15,24,38,11,3,1,12];
  var definitions=[
    {id:'unlock',name:'关卡全开',note:'一次开放全部48个主关卡，含综合关与后期关。不改已有评价、奖牌和 Perfect 记录；取消不会重新锁关。返回选关界面后可选，请存档保留。'},
    {id:'minigames',name:'小游戏全开',note:'将解锁用奖牌补至48枚，开放玩具、鼓课程与无尽小游戏。不改小游戏分数或 Perfect 记录；取消不会重新锁定，请存档保留。'}
  ];
  window.GBA_RHYTHM_PRESETS={mount:function (gba,dialog) {
    var inputs={},section=document.createElement('details');
    section.className='rhythm-fixed-cheats';section.open=true;
    var title=document.createElement('summary');title.textContent='内置金手指';section.appendChild(title);
    var warning=document.createElement('p');warning.textContent='使用金手指有风险，建议先存档。默认关闭，读档或退出后自动取消勾选；取消勾选不会撤销已经解锁的内容，请存档保留。';section.appendChild(warning);
    var feedback=document.createElement('p');feedback.hidden=true;feedback.setAttribute('role','status');section.appendChild(feedback);
    function savePointer(){
      var m=gba.mmu,p=m.load32(0x030046a8)>>>0;
      // Reject an uninitialised or mismatched save buffer before any progress writes.
      return !(p&3)&&p>=0x02000000&&p+0x3b04<=0x02040000&&(m.load32(p)>>>0)===0x00514952&&(m.load32(p+4)>>>0)===0x3b04&&(m.load32(0x089d7980)>>>0)===0x03001338?p:0;
    }
    function unlock(p){
      var m=gba.mmu,grades=stageIds.map(function(id){return m.loadU8(p+0x16+id);});
      if(grades.some(function(value){return value>5;}))throw new Error('关卡记录异常，已停止解锁。请先备份存档。');
      // The website has no achievement leaderboard; retain only native unlock writes.
      stageIds.forEach(function(id,i){if(grades[i]<3)m.store8(p+0x16+id,3);});
    }
    function minigames(p){
      var m=gba.mmu,count=m.loadU8(p+0x29e),hubs=[50,51,52];
      if(count>49||hubs.some(function(id){return m.loadU8(p+0x16+id)>5;}))throw new Error('小游戏记录异常，已停止解锁。请先备份存档。');
      // Keep the verified native unlock operation independent of platform rankings.
      if(count<48)m.store8(p+0x29e,48);
      hubs.forEach(function(id){if(m.loadU8(p+0x16+id)<3)m.store8(p+0x16+id,3);});
    }
    function apply(id){
      feedback.hidden=true;
      try{
        var p=savePointer();
        if(inputs[id].checked&&!p)throw new Error('游戏存档区尚未准备好，请进入游戏后重试。');
        if(id==='unlock'&&inputs.unlock.checked){unlock(p);feedback.textContent='已开放48个主关卡。返回选关界面后可选择，请存档保留。';feedback.hidden=false;}
        if(id==='minigames'&&inputs.minigames.checked){minigames(p);feedback.textContent='已解锁小游戏。返回游戏选择界面后可用，请存档保留。';feedback.hidden=false;}
      }catch(error){inputs[id].checked=false;feedback.textContent=error.message;feedback.hidden=false;}
    }
    definitions.forEach(function(item){
      var label=document.createElement('label'),input=document.createElement('input'),copy=document.createElement('span'),name=document.createElement('strong'),note=document.createElement('small');
      input.type='checkbox';input.setAttribute('data-fixed-cheat',item.id);name.textContent=item.name;note.textContent=item.note;
      copy.appendChild(name);copy.appendChild(note);label.appendChild(input);label.appendChild(copy);section.appendChild(label);inputs[item.id]=input;input.addEventListener('change',function(){apply(item.id);});
    });
    var anchor=dialog.querySelector('.speed-options');anchor.parentNode.insertBefore(section,anchor.nextSibling);
    function disable(){Object.keys(inputs).forEach(function(id){inputs[id].checked=false;});feedback.hidden=true;}
    var defrost=gba.defrost;gba.defrost=function(){disable();return defrost.apply(this,arguments);};
    ['pagehide','beforeunload'].forEach(function(event){window.addEventListener(event,disable);});
    document.addEventListener('visibilitychange',function(){if(document.hidden)disable();});
    window.gbaRhythmPresets={disableAll:disable,definitions:definitions};
  }};
})();
