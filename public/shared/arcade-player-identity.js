(function(){
 'use strict';
 if(window.UcgArcadePlayerIdentity)return;
 let current=null,revision=0;const listeners=new Set();
 const clean=value=>Array.from(String(value||'').replace(/[\x00-\x1f\x7f]/g,'').trim()).slice(0,24).join('');
 function name(){return current?.id?(clean(current.displayName)||clean(current.username)||'玩家'):'游客'}
 function publish(member){revision++;current=member?.id?member:null;for(const listener of listeners)listener(name());window.paintWholeConsole?.(true)}
 function check(){const version=revision;window.UcgMemberAccess?.check(false).then(member=>{if(version===revision)publish(member)}).catch(()=>{if(version===revision)publish(null)})}
 window.UcgArcadePlayerIdentity={getName:name,subscribe(listener){listeners.add(listener);listener(name());return()=>listeners.delete(listener)}};
 window.addEventListener('ucg-member-access-changed',event=>publish(event.detail));
 window.addEventListener('ucg999-member-session-change',event=>publish(event.detail));
 window.addEventListener('ucg-member-logout',()=>publish(null));
 window.addEventListener('storage',event=>{if(event.key!=='ucg-member-access-revision')return;publish(null);try{if(JSON.parse(event.newValue||'null')?.loggedIn)check()}catch{}});
 check();
})();
