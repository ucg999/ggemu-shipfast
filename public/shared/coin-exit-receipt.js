// Keep the same outbox key and session ID when a lobby resumes a game refund.
export function submitReceipt(game, r) {
  if (!r?.member || r.invested === r.returned) return;
  if (window.CoinNetRank) {
    window.CoinNetRank.record(r.member, r.id, r.invested, r.returned);
    return;
  }
  const id = 'coin-net-receipt:' + game + ':' + r.id;
  const body = JSON.stringify({game, expectedMember:r.member, sessionId:r.id,
    invested:r.invested, returned:r.returned, settledProfit:false});
  localStorage.setItem(id, body);
  void fetch('/api/coin-net-rankings', {
    method:'POST', credentials:'same-origin', keepalive:true, headers:{'Content-Type':'application/json'}, body
  }).then(res => { if (res.ok) localStorage.removeItem(id); }).catch(() => {});
}
