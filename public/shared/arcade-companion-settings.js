import './ai-companion-runtime.js?v=13';
if(location.pathname.startsWith('/raiden-online/'))document.documentElement.dataset.arcadeGame='raiden';
// Keep old storage intact; remove retired website actions from every arcade UI.
document.querySelectorAll('[data-action="save"],[data-action="mid-join"]').forEach(b=>{b.hidden=true;b.disabled=true;b.tabIndex=-1;b.setAttribute('aria-hidden','true')});
document.querySelectorAll('[data-action="cheats"]').forEach(b=>b.textContent='陪玩设置');
const title=document.querySelector('#cheats-title');if(title)title.textContent='陪玩设置';
if(document.documentElement.dataset.arcadeGame==='sf2cemtbd'){const tag=document.querySelector('.join-mode-tag');if(tag)tag.textContent='语音陪伴 · 啦啦队';document.querySelector('[data-action="rescue-companions"]')?.setAttribute('hidden','');}
document.querySelector('.dino-voice-controls')?.remove();
document.querySelectorAll('#cheats-dialog .companion-row,#cheats-dialog .companion-choices').forEach(e=>e.hidden=true);
document.querySelectorAll('#cheats-dialog .cheat-help').forEach(e=>e.hidden=true);
document.addEventListener('click',e=>{if(e.target.closest('[data-action="save"],[data-action="mid-join"],[data-save-slot],[data-load-slot]')){e.preventDefault();e.stopImmediatePropagation()}},true);
// Keep the native game still while choosing or funding a companion.
const panels=['utility-menu','cheats-dialog','hold-dialog','combo-dialog'].map(id=>document.getElementById(id)).filter(Boolean);let resumeAfterPanels=false;
function syncPanelPause(){const game=window.__arcadeGame;if(!game?.loaded)return;const open=panels.some(p=>!p.hidden);if(open&&!game.paused){resumeAfterPanels=true;game.pause()}else if(!open&&resumeAfterPanels&&!document.hidden){resumeAfterPanels=false;game.runStable()}}
for(const panel of panels)new MutationObserver(syncPanelPause).observe(panel,{attributes:true,attributeFilter:['hidden']});document.addEventListener('visibilitychange',syncPanelPause);
const desktop=matchMedia('(min-width:1000px) and (hover:hover) and (pointer:fine)'),controls=document.querySelector('.controls'),stick=document.querySelector('.dpad');
if(controls&&stick){
 const nav=document.createElement('nav');nav.className='ai-left-actions';nav.setAttribute('aria-label','陪玩和菜单');controls.append(nav);
 const moves=[...document.querySelectorAll('.function-bar [data-action="cheats"],.function-bar [data-action="menu"]')].map(button=>{const anchor=document.createComment('desktop-left-action');button.before(anchor);return {button,anchor}});
 function layout(){if(desktop.matches){for(const {button}of moves)if(button.parentNode!==nav)nav.append(button);nav.hidden=false;const b=stick.getBoundingClientRect(),r=controls.getBoundingClientRect();nav.style.left=Math.max(8,b.left-r.left+b.width/2-72)+'px';nav.style.top=(b.bottom-r.top+30)+'px'}else{for(const {button,anchor}of moves)anchor.after(button);nav.hidden=true}const bar=document.querySelector('.function-bar');if(bar)bar.hidden=desktop.matches&&![...bar.querySelectorAll('button')].some(b=>!b.hidden&&b.getAttribute('aria-hidden')!=='true'&&getComputedStyle(b).display!=='none');window.paintWholeConsole?.(true)}
 desktop.addEventListener('change',layout);window.addEventListener('resize',layout);window.addEventListener('ucg-companion-actions-changed',layout);new ResizeObserver(layout).observe(stick);layout();
}
