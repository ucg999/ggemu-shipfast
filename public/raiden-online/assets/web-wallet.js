(function () {
 'use strict';
 const balanceKey = 'game-adventure-coin-balance';
 let rawHeld = false;
 let nextCoinAt = 0;
 let queue = Promise.resolve();
 const read = () => Math.max(0, Math.min(9999999, Math.floor(Number(localStorage.getItem(balanceKey)) || 0)));
 function playable() {
  const game = window.__arcadeGame;
  return game && game.loaded && game.coinsReady!==false && !game.paused && !document.hidden && typeof game.pulsePaidCoin === 'function';
 }
 function display() {
  const button = document.querySelector?.('.system-buttons [data-key="2"]');
  if (!button) return;
  const available = read();
  const game = window.__arcadeGame;
  const credits = game?.loaded ? (game.getMidJoinCredits?.() ?? game.getJoinCredits?.() ?? null) : null;
  const label = button.querySelector('span');
  const text = game?.loaded&&game.coinsReady===false?'启动中':credits === null ? '投币' : '投币 · ' + credits;
  if (label && label.textContent !== text) label.textContent = text;
  const disabled=String(available===0||game?.coinsReady===false);
  if(button.getAttribute('aria-disabled')!==disabled)button.setAttribute('aria-disabled',disabled);
  const title=game?.coinsReady===false?'游戏正在启动，请稍候':available?'投币：每次扣 1 浏览币':'浏览币不足';
  if(button.title!==title)button.title=title;
 }
 function notice(text) {
  const status = document.getElementById?.('status');
  if (!status) return;
  status.textContent = text;
  status.style.display = 'block';
  setTimeout(() => { status.style.display = 'none'; }, 3500);
 }
 window.requestRaidenCoin = function () {
  if (!playable()) return Promise.resolve();
  const deliver = async () => {
   const delay = nextCoinAt - Date.now();
   if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
   if (!playable()) return;
   const transact = () => {
    const balance = read();
    if (balance < 1) { notice('浏览币不足，请先获取游戏币'); window.dispatchEvent(new CustomEvent('ucg-ai-companion-insufficient',{detail:{slot:1,reason:'browser-balance'}})); return; }
    const ticket = crypto.randomUUID();
    const remaining = balance - 1;
    localStorage.setItem(balanceKey, String(remaining));
    const previousTicket = window.raidenCoinTicket;
    window.raidenCoinTicket = ticket;
    try {
     window.__arcadeGame.pulsePaidCoin();
    } catch (error) {
     localStorage.setItem(balanceKey, String(balance));
     window.raidenCoinTicket = previousTicket;
     throw error;
    }
    nextCoinAt = Date.now() + 240;
    window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change', { detail: remaining }));
    display();
   };
   if (navigator.locks) await navigator.locks.request('ggemu-browser-coins', transact);
   else transact();
  };
  queue = queue.then(deliver).catch(error => notice(error.message || '投币失败'));
  return queue;
 };
 window.raidenCoinInput = function (value) {
  const wants = (value & 4) === 0;
  if (wants && !rawHeld) void window.requestRaidenCoin();
  rawHeld = wants;
  return value | 4;
 };
 window.addEventListener('load', () => {
  display();
  setInterval(display, 500);
 });
 window.addEventListener('storage', event => { if (event.key === balanceKey) display(); });
})();
