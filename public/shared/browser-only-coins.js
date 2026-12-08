(()=>{
 'use strict';
 window.BrowserOnlyCoins={
  async response(){
    const access=window.UcgMemberAccess;
    let member=access?.member||window.__UCG_MEMBER_ACCESS__||null;
    if(access){try{member=await access.check(false);}catch{}}
    return{ok:true,json:async()=>({member:member?{...member}:null})};
  }
 };
 function apply(){
  for(const id of ['coin-source','funding']){const el=document.getElementById(id);if(el?.tagName==='SELECT'){el.value='browser';for(const option of el.options)if(option.value==='member'){option.disabled=true;option.hidden=true;}el.hidden=true;const label=el.closest('label');if(label&&!label.querySelector('#coin-amount'))label.hidden=true;}}
  for(const id of ['member-coins','wlcc-member-balance']){const member=document.getElementById(id);if(member){const wrapper=member.closest('span');if(wrapper)wrapper.hidden=true;else member.hidden=true;}}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply,{once:true});else apply();
})();
