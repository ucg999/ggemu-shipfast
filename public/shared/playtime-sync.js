export async function requestPlaytimeSync() {
 const waits=[];
 const notify=(win,depth=0)=>{
  try{
   win.dispatchEvent(new win.CustomEvent('ucg999-playtime-sync',{detail:{waits}}));
   if(depth<3)for(const frame of win.document.querySelectorAll('iframe'))if(frame.contentWindow)notify(frame.contentWindow,depth+1);
  }catch{ /* External players keep their existing exit submission. */ }
 };
 notify(window);
 try{localStorage.setItem('ucg999-playtime-sync-request',crypto.randomUUID());}catch{}
 await Promise.race([Promise.allSettled(waits),new Promise(resolve=>setTimeout(resolve,8000))]);
}
