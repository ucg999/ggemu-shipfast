(function(){
  'use strict';
  window.EJS_player='#game'; window.EJS_core='fbalpha2012_cps1'; window.EJS_gameUrl='./roms/dino.zip';
  window.EJS_gameName='恐龙快打'; window.EJS_gameID=20261020; window.EJS_pathtodata='https://cdn.emulatorjs.org/stable/data/';
  window.EJS_language='zh-CN'; window.EJS_disableAutoLang=true; window.EJS_startOnLoaded=true; window.EJS_volume=.8;
  window.EJS_controlScheme='arcade'; window.EJS_fixedSaveInterval=30000;
  window.EJS_Buttons={playPause:true,restart:true,mute:true,settings:true,fullscreen:true,saveState:true,loadState:true,screenRecord:true,gamepad:true,cheat:false,volume:true,saveSavFiles:true,loadSavFiles:true,quickSave:true,quickLoad:true,screenshot:false,cacheManager:false,exitEmulation:false};
  window.EJS_VirtualGamepadSettings=[
    {type:'dpad',location:'left',left:'50%',right:'50%',joystickInput:false,inputValues:[4,5,6,7]},
    {type:'button',text:'B',id:'arcade-b',location:'right',left:18,top:62,bold:true,input_value:0},
    {type:'button',text:'A',id:'arcade-a',location:'right',left:82,top:28,bold:true,input_value:8},
    {type:'button',text:'C',id:'arcade-c',location:'right',left:18,top:6,bold:true,input_value:9},
    {type:'button',text:'D',id:'arcade-d',location:'right',left:82,top:84,bold:true,input_value:1},
    {type:'button',text:'SELECT',id:'arcade-select',location:'center',left:-64,top:12,fontSize:12,block:true,input_value:2},
    {type:'button',text:'START',id:'arcade-start',location:'center',left:42,top:12,fontSize:12,block:true,input_value:3}
  ];
  window.EJS_ready=function(){var tip=document.getElementById('loading-tip');if(tip)tip.remove();};
})();
