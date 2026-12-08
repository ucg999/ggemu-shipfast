(() => {
  'use strict';
  const integerText=value=>String(value).replace(/^(\d[\d,]*)\.0+$/, '$1');
  function formatPanel(){
    const root=document.getElementById('game-overlay');
    if(!root?.textContent.includes('投注设置'))return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){const value=integerText(node.nodeValue.trim());if(value!==node.nodeValue.trim())node.nodeValue=node.nodeValue.replace(node.nodeValue.trim(),value);}
  }
  const observer=new MutationObserver(formatPanel);
  observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true});
  formatPanel();
  let currencyInstalled=false;
  function formatFooter(){
    if(!globalThis.__require)return false;
    let footer;
    try {
      const utils=globalThis.__require('Utils');
      if(!currencyInstalled){
        if(typeof utils.formatCurrency!=='function')return false;
        const format=utils.formatCurrency;
        utils.formatCurrency=function(){return integerText(format.apply(this,arguments));};
        currencyInstalled=true;
      }
      footer=globalThis.__require('SettingMenuHelper').settingMenuHelper?.settingInfoFooter;
    } catch { return false; }
    if(!footer?.betAmountLabel)return false;
    footer.betAmountLabel.string=integerText(footer.betAmountLabel.string);
    return true;
  }
  if(!formatFooter()){
    let attempts=0;
    const timer=setInterval(()=>{if(formatFooter()||++attempts>=600)clearInterval(timer);},100);
    addEventListener('pagehide',()=>clearInterval(timer),{once:true});
  }
})();
