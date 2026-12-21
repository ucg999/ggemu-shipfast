import { flushJzcfRanks } from '/shared/jzcf-wallet-journal.js?v=cycle1';

const panel = document.getElementById('ranks');
const rows = document.getElementById('rank-rows');
const status = document.getElementById('rank-status');
let request = 0;
const totals = document.getElementById('machine-total');
const rounds = document.getElementById('machine-rounds');
const cache = 'jzcf-public-totals-v1';
function showTotals(data) {
  if (!Number.isSafeInteger(data?.invested) || data.invested < 0) return;
  rounds.textContent=Number.isSafeInteger(data.rounds) && data.rounds>=0 ? data.rounds.toLocaleString('zh-CN') : '—';
  totals.textContent=data.invested.toLocaleString('zh-CN');
}
try { showTotals(JSON.parse(localStorage.getItem(cache))); } catch {}
window.addEventListener('jzcf-totals', event=>showTotals(event.detail));
void fetch('/api/jzcf-rankings?machine=1',{cache:'no-store',priority:'low',signal:AbortSignal.timeout(8000)})
  .then(r=>r.ok?r.json():null).then(data=>{
    if(!data)return;
    showTotals(data);
    localStorage.setItem(cache,JSON.stringify(data));
  }).catch(()=>{});

function textCell(className, text) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}
document.getElementById('open-ranks').addEventListener('click', async () => {
  window.JzcfUI?.releaseInputs();
  panel.showModal();
  const current = ++request;
  rows.replaceChildren();
  status.textContent = '正在读取…';
  try {
    await flushJzcfRanks();
    const response = await fetch('/api/jzcf-rankings', {cache:'no-store'});
    if (!response.ok) throw Error();
    const {rankings} = await response.json();
    if (current !== request) return;
    for (const [index, player] of rankings.entries()) {
      const li = document.createElement('li');
      li.append(textCell('rank-place', index + 1));
      if (player.playerNumber) {
        const image = document.createElement('img');
        image.className = 'rank-avatar';
        image.alt = '';
        image.src = '/api/member-avatar?player=' + encodeURIComponent(player.playerNumber);
        li.append(image);
      }
      li.append(textCell('rank-name', player.name), textCell('rank-score', player.net.toLocaleString('zh-CN') + ' 币'));
      rows.append(li);
    }
    status.textContent = rankings.length ? '' : '暂无排行记录';
  } catch { if (current === request) status.textContent = '排行榜暂时无法读取'; }
});
