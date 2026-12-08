(function(){
'use strict';
var data=Object.create(null),tail=Promise.resolve(),mini=window.xhs&&window.xhs.miniTool,native=false;
var key='sf2cemtbd-settings-v1',tool;
function persist(){var snapshot=JSON.stringify(data);tail=tail.catch(function(){}).then(function(){return tool.ready;}).then(function(){if(native)return mini.setStorage({key:key,data:snapshot});});tail.catch(function(error){console.warn('设置未能保存',error);});}
tool=window.ToolPreferences={
getItem:function(name){return Object.prototype.hasOwnProperty.call(data,name)?data[name]:null;},
setItem:function(name,value){data[name]=String(value);persist();},
removeItem:function(name){delete data[name];persist();},
flush:function(){return tail;},
ready:Promise.resolve().then(async function(){
document.documentElement.style.setProperty('--tool-height',window.innerHeight+'px');
if(!mini){data['arcade-sf2cemtbd-companion-join-modes-v5-all-random']=JSON.stringify({2:'random',3:'off'});return;}
var options=window.xhs.launchOptions;if(!options&&mini.getLaunchOptions)options=await mini.getLaunchOptions();
var version=Math.floor(Number(options&&options.miniToolEnv&&options.miniToolEnv.buildVersion)/1000);
if(!version||version<9460||!mini.getStorage||!mini.setStorage||!mini.getStorageInfo)throw Error('当前客户端无法保存设置，请更新小红书后再试');
native=true;
var info=await mini.getStorageInfo();if((info.keys||[]).indexOf(key)>=0){var result=await mini.getStorage({key:key});if(result.data)data=JSON.parse(result.data);}
if(!data['arcade-sf2cemtbd-companion-join-modes-v5-all-random'])data['arcade-sf2cemtbd-companion-join-modes-v5-all-random']=JSON.stringify({2:'random',3:'off'});
})
};
tool.ready.catch(function(error){console.warn(error);});
window.addEventListener('resize',function(){document.documentElement.style.setProperty('--tool-height',window.innerHeight+'px');});
})();