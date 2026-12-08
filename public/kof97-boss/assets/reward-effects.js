(function(){
 'use strict';
 const result=document.createElement('div');result.id='result-reward';result.hidden=true;document.getElementById('result-message').after(result);
 const celebrated=new Set();
 function node(tag,className,text){const element=document.createElement(tag);element.className=className;if(text!==undefined)element.textContent=text;return element;}
 function show(target,options){
  const signature=JSON.stringify(options);if(target.dataset.reward===signature){target.hidden=false;return;}
  target.dataset.reward=signature;target.hidden=false;target.className='coin-reward';
  target.replaceChildren();
  const badge=node('span','reward-label',options.label),line=node('span','reward-value');
  line.append(node('span','reward-emblem','★'),node('strong','reward-number',(options.plus?'+':'')+Number(options.amount).toLocaleString('zh-CN')),node('span','reward-unit','金币'));
  target.append(badge,line,node('span','reward-detail',options.detail));
  if(options.multiplier)target.append(node('span','reward-multiplier','×'+options.multiplier+' 连胜奖励'));
  if(options.celebrate&&!celebrated.has(options.key)){
   celebrated.add(options.key);target.classList.add('is-celebrating');
   const coins=node('span','reward-coins');coins.setAttribute('aria-hidden','true');
   for(let i=0;i<12;i++){const coin=node('i','','★'),angle=(i/12)*Math.PI*2;coin.style.setProperty('--coin-x',Math.round(Math.cos(angle)*120)+'px');coin.style.setProperty('--coin-y',Math.round(Math.sin(angle)*65)+'px');coin.style.setProperty('--coin-delay',(i%4)*45+'ms');coins.append(coin);}
   target.append(coins);
  }
 }
 function stop(){document.querySelectorAll('.coin-reward').forEach(element=>{element.classList.remove('is-celebrating');element.querySelector('.reward-coins')?.remove();});}
 function reset(){stop();celebrated.clear();for(const element of [result,document.getElementById('choice-amount')]){element.hidden=true;element.replaceChildren();delete element.dataset.reward;}}
 window.Kof97Rewards={show,stop,reset,result};
})();
