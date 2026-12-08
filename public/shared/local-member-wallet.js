(() => {
  'use strict';
  if (window.UcgLocalMemberWallet) return;
  const available = round => Math.max(0, Number(round.baseMemberBalance || 0) - Object.values(round.localDeposits || {}).reduce((sum, row) => sum + row.amount, 0));
  async function post(game, body, candidates, save) {
    if (!['deposit', 'cashout', 'golden'].includes(body.action)) return null;
    const rounds = candidates.filter(row => row?.offlineMember && row.source === 'member' && (row.memberId || row.owner) === body.expectedMember);
    const round = rounds.find(row => [row.pending?.id, row.deposit?.id, row.refund?.id, row.payout?.id, row.retirement?.id, row.goldenRequestId].includes(body.requestId))
      || rounds.find(row => body.tickets?.length && body.tickets.every(id => row.localDeposits?.[id]));
    if (!round) return null;
    if (body.action === 'deposit' || body.action === 'golden') {
      round.localDeposits ||= {};
      const previous = round.localDeposits[body.requestId];
      if (previous) return previous;
      const requested = body.action === 'golden' ? 10 : body.count ?? 1, amount = Math.min(requested, available(round));
      if (body.action === 'golden' && (game !== 'ougonhaib1' || amount !== 10)) throw Error('游戏币不足10个');
      if (!Number.isSafeInteger(requested) || requested < 1 || requested > 999999 || !amount) throw Error('游戏币不足');
      const result = { amount, balance: available(round) - amount };
      round.localDeposits[body.requestId] = result; await save(); return result;
    }
    round.localRefunds ||= {};
    if (!Number.isSafeInteger(body.count) || body.count < 0 || body.count > 999999) throw Error('本地退币金额无效');
    if (round.localRefunds[body.requestId]) return round.localRefunds[body.requestId];
    const invested = Object.values(round.localDeposits || {}).reduce((sum, row) => sum + row.amount, 0);
    const delta = body.count - invested;
    let result = { amount: body.count, balance: round.baseMemberBalance, duplicate: false };
    if (delta) {
      const response = await fetch('/api/local-coin-settlement', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game, expectedMember: body.expectedMember, requestId: body.requestId, delta, returned: body.count }) });
      result = await response.json(); if (!response.ok) throw Error(result.error || '本地结算未完成，记录已保留');
    }
    round.localRefunds[body.requestId] = result; await save(); return result;
  }
  const ticketKey = (game, owner) => 'ucg-local-ticket-ledger-v1:' + game + ':' + owner;
  const legacyIds = { tarzanc: new Set(), wlcc: new Set() };
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index) || '';
      const game = key.startsWith('tarzanc-') ? 'tarzanc' : key.startsWith('wlcc-coin-') ? 'wlcc' : null;
      if (game) for (const id of (localStorage.getItem(key) || '').match(/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/gi) || []) legacyIds[game].add(id);
    }
  } catch { /* Legacy recovery will still use the existing wallet handlers. */ }
  const readTickets = (game, owner) => JSON.parse(localStorage.getItem(ticketKey(game, owner)) || 'null');
  const writeTickets = (game, owner, ledger) => localStorage.setItem(ticketKey(game, owner), JSON.stringify(ledger));
  const ticketAvailable = ledger => Math.max(0, ledger.baseBalance - Object.values(ledger.tickets).filter(row => !row.closed).reduce((sum, row) => sum + row.amount, 0));
  function observeTickets(game, body, result, member) {
    if (!body.expectedMember) return;
    const owner = body.expectedMember;
    const ledger = readTickets(game, owner) || { baseBalance: member?.coinBalance || 0, tickets: {}, legacy: [], refunds: {} };
    if (Number.isSafeInteger(result.balance)) ledger.baseBalance = result.balance;
    if (['stock','coin-stock','reserve','coin-reserve'].includes(body.action)) {
      const rows = (result.tickets || []).map(row => typeof row === 'string' ? { ticket: row, amount: 1 } : row);
      ledger.legacy = [...new Map([...ledger.legacy, ...rows].map(row => [row.ticket, row])).values()];
    }
    if (['activate','coin-activate'].includes(body.action)) ledger.legacy = ledger.legacy.filter(row => row.ticket !== body.ticket);
    if (body.action === 'cashout') ledger.legacy = ledger.legacy.filter(row => !body.tickets?.includes(row.ticket));
    writeTickets(game, owner, ledger);
  }
  async function tickets(game, body, member) {
    const owner = body.expectedMember;
    if (!owner) return null;
    let ledger = readTickets(game, owner);
    if (!ledger) return null;
    if (ledger.pending) { await leaveTickets(game, owner); ledger = readTickets(game, owner); }
    if (body.action === 'stock' || body.action === 'coin-stock') {
      const rows = [...ledger.legacy, ...Object.entries(ledger.tickets).filter(([, row]) => !row.closed && !row.used).map(([ticket, row]) => ({ ticket, amount: row.amount }))];
      return { memberId: owner, tickets: game === 'wlcc' ? rows.map(row => row.ticket) : rows, balance: ticketAvailable(ledger) };
    }
    if (body.action === 'reserve' || body.action === 'coin-reserve') {
      if (game !== 'wlcc' && ledger.legacy.length) return null;
      const requested = body.count || 1;
      if (!Array.isArray(body.tickets) || body.tickets.length > 256 || body.tickets.some(id => typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) || !Number.isSafeInteger(requested) || requested < 1 || requested > 1000) throw Error('投币额度无效');
      if (body.tickets.some(id => legacyIds[game]?.has(id) && !ledger.tickets[id])) return null;
      for (const ticket of body.replaceTickets || []) if (ledger.tickets[ticket] && !ledger.tickets[ticket].used) ledger.tickets[ticket].closed = true;
      const result = [];
      for (const ticket of body.tickets) {
        if (ledger.legacy.some(row => row.ticket === ticket)) return null;
        if (!ledger.tickets[ticket]) { const amount = Math.min(requested, ticketAvailable(ledger)); if (!amount) break; ledger.tickets[ticket] = { amount, used: false, closed: false }; }
        const row = ledger.tickets[ticket]; if (!row.closed) result.push({ ticket, amount: row.amount });
      }
      writeTickets(game, owner, ledger);
      return { tickets: game === 'wlcc' ? result.map(row => row.ticket) : result, balance: ticketAvailable(ledger), duplicate: false };
    }
    if (body.action === 'activate' || body.action === 'coin-activate') {
      const row = ledger.tickets[body.ticket]; if (!row || (row.closed && !row.used)) return null;
      row.used = true; writeTickets(game, owner, ledger); return { ok: true, amount: row.amount, balance: ticketAvailable(ledger) };
    }
    if (body.action === 'cashout') {
      if (!Number.isSafeInteger(body.count) || body.count < 0 || body.count > 999999) throw Error('本地退币金额无效');
      if (ledger.refunds[body.requestId]) return ledger.refunds[body.requestId];
      if (!body.tickets?.every(ticket => ledger.tickets[ticket])) return null;
      const total = body.tickets.reduce((sum, ticket) => sum + (ledger.tickets[ticket].closed ? 0 : ledger.tickets[ticket].amount), 0);
      const delta = body.count - total;
      let result = { amount: body.count, balance: ledger.baseBalance };
      if (delta) { const response = await fetch('/api/local-coin-settlement', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game, expectedMember: owner, requestId: body.requestId, delta, returned: body.count }) }); result = await response.json(); if (!response.ok) throw Error(result.error || '本地结算记录已保留'); }
      for (const ticket of body.tickets) ledger.tickets[ticket].closed = true;
      ledger.baseBalance = result.balance; ledger.refunds[body.requestId] = result; writeTickets(game, owner, ledger); return result;
    }
    return null;
  }
  const ticketExits = new Map();
  function leaveTickets(game, owner) {
    const key = ticketKey(game, owner);
    if (!ticketExits.has(key)) ticketExits.set(key, leaveTicketWork(game, owner).finally(() => ticketExits.delete(key)));
    return ticketExits.get(key);
  }
  async function leaveTicketWork(game, owner) {
    if (!owner) return;
    let ledger = readTickets(game, owner); if (!ledger) return;
    const ids = Object.keys(ledger.tickets).filter(id => ledger.tickets[id].used && !ledger.tickets[id].closed);
    if (!ledger.pending && !ids.length) return;
    ledger.pending ||= { ids, requestId: crypto.randomUUID(), amount: ids.reduce((sum, id) => sum + ledger.tickets[id].amount, 0) }; writeTickets(game, owner, ledger);
    const pending = ledger.pending;
    const response = await fetch('/api/local-coin-settlement', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game, expectedMember: owner, requestId: pending.requestId, delta: -pending.amount, returned: 0 }) });
    const result = await response.json(); if (!response.ok) throw Error(result.error || '本地投币记录已保留');
    ledger = readTickets(game, owner);
    for (const id of pending.ids) if (ledger.tickets[id]) ledger.tickets[id].closed = true;
    ledger.baseBalance = result.balance; delete ledger.pending; writeTickets(game, owner, ledger);
  }
  window.UcgLocalMemberWallet = { available, post, tickets, observeTickets, leaveTickets };
})();
