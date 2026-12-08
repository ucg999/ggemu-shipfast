(function(){'use strict';
window.ToolPreferences={
ready:Promise.resolve(),
getItem:function(key){return localStorage.getItem(key);},
setItem:function(key,value){localStorage.setItem(key,value);},
removeItem:function(key){localStorage.removeItem(key);},
flush:function(){return Promise.resolve();}
};
var migration='arcade-dinodw-website-default-team-v1';
if(!localStorage.getItem(migration)){
localStorage.setItem('arcade-dinodw-companion-join-modes-v5-all-random',JSON.stringify({2:'random',3:'random'}));
localStorage.setItem(migration,'1');
}
})();
