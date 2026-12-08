(function installPgEngineCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.__PG_ENGINE_CORE__ = api;
}(typeof globalThis === "object" ? globalThis : self, function pgEngineCoreFactory() {
  "use strict";

  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder();
  const STAGES = Object.freeze({
    PAID: 1,
    PAID_CASCADE: 4,
    FREE: 21,
    FREE_CASCADE: 22,
  });

  function roundMoney(value) {
    return Math.round((Number(value) + Number.EPSILON) * 1000000) / 1000000;
  }

  function createRandomTools(random = Math.random) {
    function chance(probability) {
      return random() < probability;
    }

    function pick(values) {
      if (!values.length) throw new Error("Cannot pick from an empty collection");
      return values[Math.min(values.length - 1, Math.floor(random() * values.length))];
    }

    function shuffle(values) {
      const result = values.slice();
      for (let index = result.length - 1; index > 0; index -= 1) {
        const target = Math.floor(random() * (index + 1));
        [result[index], result[target]] = [result[target], result[index]];
      }
      return result;
    }

    function weightedPick(items, weightOf = (item) => item.weight) {
      const total = items.reduce((sum, item) => sum + Number(weightOf(item)), 0);
      if (!(total > 0)) throw new Error("At least one weight must be positive");
      let cursor = random() * total;
      for (const item of items) {
        cursor -= Number(weightOf(item));
        if (cursor < 0) return item;
      }
      return items.at(-1);
    }

    return { chance, pick, random, shuffle, weightedPick };
  }

  function createWallet(initialBalance = 100000) {
    let balance = Number(initialBalance);
    let maximum = Infinity;
    let enforceFunds = false;
    let wholeUnits = false;
    let changes = [];
    if (!Number.isFinite(balance)) throw new Error("Initial balance must be finite");
    return {
      credit(amount) {
        const before = balance;
        const value = wholeUnits ? Math.floor(Number(amount)) : Number(amount);
        balance = roundMoney(Math.min(maximum, balance + value));
        const applied = roundMoney(balance - before);
        if (applied > 0) changes.push({ type: "credit", amount: applied });
        return balance;
      },
      debit(amount) {
        const value = wholeUnits ? Math.floor(Number(amount)) : Number(amount);
        if (enforceFunds && value > balance) throw new Error("Insufficient wallet balance");
        balance = roundMoney(balance - value);
        if (value > 0) changes.push({ type: "debit", amount: roundMoney(value) });
        return balance;
      },
      drainChanges() {
        const pending = changes;
        changes = [];
        return pending;
      },
      getBalance() {
        return roundMoney(balance);
      },
      setState(state) {
        const nextBalance = Number(state?.balance);
        const nextMaximum = Number(state?.maximum);
        if (!Number.isFinite(nextBalance)) throw new Error("Wallet balance must be finite");
        balance = roundMoney(nextBalance);
        maximum = Number.isFinite(nextMaximum) ? nextMaximum : Infinity;
        enforceFunds = Boolean(state?.enforceFunds);
        wholeUnits = Boolean(state?.wholeUnits);
        changes = [];
        return balance;
      },
    };
  }

  function createTransactionIds(options = {}) {
    const now = options.now || Date.now;
    let counter = 0n;
    let last = options.initialId == null ? BigInt(now()) * 1000000n : BigInt(options.initialId);
    return {
      next(previousId) {
        counter += 1n;
        const timed = BigInt(now()) * 1000000n + counter;
        let candidate = timed > last ? timed : last + 1n;
        if (previousId != null && /^\d+$/u.test(String(previousId))) {
          const afterPrevious = BigInt(previousId) + 1n;
          if (afterPrevious > candidate) candidate = afterPrevious;
        }
        last = candidate;
        return last.toString();
      },
    };
  }

  function freeSpinAward(scatterCount, options = {}) {
    const minimum = options.minimum ?? 3;
    if (scatterCount < minimum) return 0;
    return (options.base ?? 10) + (scatterCount - minimum) * (options.extra ?? 2);
  }

  function resolveNextStage({ hasWin, freeMode = false, freeSpinsRemaining = 0 }) {
    if (hasWin) return freeMode ? STAGES.FREE_CASCADE : STAGES.PAID_CASCADE;
    return freeSpinsRemaining > 0 ? STAGES.FREE : STAGES.PAID;
  }

  function reelOffsets(reelLengths) {
    const offsets = [];
    let offset = 0;
    for (const length of reelLengths) {
      offsets.push(offset);
      offset += length;
    }
    return offsets;
  }

  function evaluateWays(options) {
    const offsets = options.offsets || reelOffsets(options.reelLengths);
    const wins = [];
    for (const symbol of options.symbols) {
      const positions = [];
      let ways = 1;
      let matchedReels = 0;
      let ownSymbolFound = false;
      for (let reel = 0; reel < options.reelLengths.length; reel += 1) {
        const rows = options.visiblePositions?.[reel]
          || Array.from({ length: options.reelLengths[reel] }, (_, row) => row);
        const matches = [];
        for (const row of rows) {
          const position = offsets[reel] + row;
          const value = options.board[position];
          if (value === symbol || value === options.wildSymbol) {
            matches.push(position);
            ownSymbolFound ||= value === symbol;
          }
        }
        if (!matches.length) break;
        matchedReels += 1;
        ways *= matches.length;
        positions.push(...matches);
      }
      if (matchedReels < (options.minimumReels ?? 3)) continue;
      if (options.requireOwnSymbol && !ownSymbolFound) continue;
      const payout = options.paytable[symbol]?.[matchedReels];
      if (payout == null) continue;
      wins.push({ symbol, positions, ways, matchedReels, payout });
    }
    return wins;
  }

  function concat(parts) {
    const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  }

  function varint(input) {
    let value = BigInt.asUintN(64, BigInt(input));
    const bytes = [];
    do {
      let byte = Number(value & 0x7fn);
      value >>= 7n;
      if (value) byte |= 0x80;
      bytes.push(byte);
    } while (value);
    return Uint8Array.from(bytes);
  }

  function tag(field, wire) {
    return varint(field * 8 + wire);
  }

  function varintField(field, value) {
    return concat([tag(field, 0), varint(value)]);
  }

  function doubleField(field, value) {
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setFloat64(0, Number(value), true);
    return concat([tag(field, 1), bytes]);
  }

  function bytesField(field, value) {
    const bytes = value instanceof Uint8Array ? value : textEncoder.encode(String(value));
    return concat([tag(field, 2), varint(bytes.length), bytes]);
  }

  function textField(field, value) {
    return bytesField(field, textEncoder.encode(String(value)));
  }

  function packedField(field, values) {
    return bytesField(field, concat(values.map(varint)));
  }

  function readVarint(bytes, start) {
    let value = 0n;
    let shift = 0n;
    let index = start;
    while (index < bytes.length && shift < 70n) {
      const byte = bytes[index];
      value |= BigInt(byte & 0x7f) << shift;
      index += 1;
      if ((byte & 0x80) === 0) return { value, next: index };
      shift += 7n;
    }
    throw new Error("Invalid protobuf varint");
  }

  function parseSpinRequest(input, defaults = {}) {
    const bytes = input?.plainBytes || input?.bytes || input;
    const request = {
      previousId: defaults.previousId ?? "0",
      cs: defaults.cs ?? 0.3,
      ml: defaults.ml ?? 2,
    };
    let index = 0;
    while (bytes && index < bytes.length) {
      const fieldTag = readVarint(bytes, index);
      index = fieldTag.next;
      const field = Number(fieldTag.value >> 3n);
      const wire = Number(fieldTag.value & 7n);
      if (wire === 0) {
        const value = readVarint(bytes, index);
        if (field === 22) request.ml = Number(value.value);
        index = value.next;
      } else if (wire === 1) {
        if (index + 8 > bytes.length) throw new Error("Truncated protobuf double");
        const value = new DataView(bytes.buffer, bytes.byteOffset + index, 8).getFloat64(0, true);
        if (field === 21) request.cs = value;
        index += 8;
      } else if (wire === 2) {
        const length = readVarint(bytes, index);
        const start = length.next;
        index = start + Number(length.value);
        if (index > bytes.length) throw new Error("Truncated protobuf bytes");
        if (field === 5) request.previousId = textDecoder.decode(bytes.slice(start, index));
      } else if (wire === 5) {
        index += 4;
      } else {
        throw new Error(`Unsupported request wire type ${wire}`);
      }
    }
    return request;
  }

  return {
    createRandomTools,
    createTransactionIds,
    createWallet,
    evaluateWays,
    freeSpinAward,
    protobuf: {
      bytesField,
      concat,
      doubleField,
      packedField,
      parseSpinRequest,
      readVarint,
      tag,
      textField,
      varint,
      varintField,
    },
    reelOffsets,
    resolveNextStage,
    roundMoney,
    STAGES,
  };
}));

(function installSupermarketSpreeEngine(root, factory) {
  const core = typeof module === "object" && module.exports
    ? require("./pg-engine-core.js")
    : root.__PG_ENGINE_CORE__;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.__PG_OFFLINE_ENGINE_MODULE__ = api;
  root.createSupermarketSpreeEngine = api.createSupermarketSpreeEngine;
}(typeof globalThis === "object" ? globalThis : self, function supermarketSpreeFactory(core) {
  "use strict";

  if (!core) throw new Error("PG engine core is required");
  const {
    createRandomTools,
    createTransactionIds,
    createWallet,
    freeSpinAward: sharedFreeSpinAward,
    resolveNextStage,
    roundMoney,
  } = core;

  const COLUMNS = 6;
  const ROWS = 6;
  const BOARD_SIZE = COLUMNS * ROWS;
  const SCATTER = 1;
  const MULTIPLIER = 90;
  const NORMAL_SYMBOLS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const PAYTABLE = {
    2: [40, 60, 80, 100, 150, 200, 300],
    3: [30, 50, 60, 80, 100, 150, 250],
    4: [25, 40, 50, 60, 80, 100, 200],
    5: [20, 30, 40, 50, 60, 80, 150],
    6: [20, 25, 30, 40, 50, 60, 100],
    7: [10, 15, 20, 30, 40, 50, 80],
    8: [9, 10, 15, 20, 30, 40, 60],
    9: [8, 9, 10, 15, 20, 30, 50],
    10: [6, 8, 9, 10, 15, 25, 40],
    11: [5, 6, 8, 9, 10, 20, 30],
  };
  const DEFAULTS = {
    initialBalance: 100000,
    baseHitChance: 0.45,
    freeHitChance: 0.5,
    baseFeatureChance: 0.0002,
    freeRetriggerChance: 0.01,
    cascadeChance: 0.1,
    baseMultiplierChance: 0.035,
    freeMultiplierChance: 0.1,
    random: Math.random,
  };

  function countMap(values) {
    const counts = {};
    for (const value of values) counts[value] = (counts[value] || 0) + 1;
    return counts;
  }

  function payoutIndex(count) {
    if (count >= 15) return 6;
    if (count >= 13) return 5;
    if (count === 12) return 4;
    return count - 8;
  }

  function flatten(values) {
    return values.reduce((result, current) => result.concat(current), []);
  }

  function createSupermarketSpreeEngine(options = {}) {
    const settings = { ...DEFAULTS, ...options };
    const { chance, pick, shuffle } = createRandomTools(settings.random);
    const wallet = settings.wallet || createWallet(settings.initialBalance);
    const transactionIds = createTransactionIds();
    let pendingStage = 1;
    let round = null;
    let feature = null;
    let testOutcome = "random";
    let queuedTestOutcome = null;
    let testCascadeRemaining = 0;
    let testRetriggerRemaining = 0;

    function roundActive() {
      return pendingStage !== 1 || Boolean(feature?.remaining > 0);
    }

    function activateTestOutcome(outcome) {
      testOutcome = outcome;
      testCascadeRemaining = 0;
      testRetriggerRemaining = 0;
    }

    function applyQueuedTestOutcome() {
      if (roundActive() || queuedTestOutcome === null) return;
      activateTestOutcome(queuedTestOutcome);
      queuedTestOutcome = null;
    }

    function parseRequest(input) {
      const params = input instanceof URLSearchParams ? input : new URLSearchParams(String(input || ""));
      const cs = Number(params.get("cs"));
      const ml = Number(params.get("ml"));
      return {
        cs: Number.isFinite(cs) && cs > 0 ? cs : 0.3,
        ml: Number.isFinite(ml) && ml > 0 ? ml : 2,
        pf: Number(params.get("pf")) || 2,
        wk: params.get("wk") || "0_C",
        previousId: params.get("id") || "0",
      };
    }

    function fillNormals(pool, limit, excluded = null) {
      const counts = countMap(pool);
      while (pool.length < limit) {
        const candidates = NORMAL_SYMBOLS.filter((symbol) => symbol !== excluded && (counts[symbol] || 0) < 7);
        const symbol = pick(candidates.length ? candidates : NORMAL_SYMBOLS.filter((item) => item !== excluded));
        counts[symbol] = (counts[symbol] || 0) + 1;
        pool.push(symbol);
      }
    }

    function multiplierValue(freeMode) {
      if (!freeMode) return pick([2, 2, 2, 2, 2, 3, 4, 5]);
      return pick([5, 5, 5, 8, 10, 10, 15, 20, 30, 50]);
    }

    function losingBoard() {
      return Array.from({ length: BOARD_SIZE }, (_, index) => NORMAL_SYMBOLS[index % NORMAL_SYMBOLS.length]);
    }

    function createBoard({ freeMode, forceWin, featureTrigger }) {
      const scatterCount = featureTrigger
        ? (freeMode ? 2 : pick([3, 3, 3, 4, 5]))
        : (freeMode ? (chance(0.3) ? 1 : 0) : (chance(0.25) ? 1 : (chance(0.05) ? 2 : 0)));
      const hasMultiplier = chance(freeMode ? settings.freeMultiplierChance : settings.baseMultiplierChance);
      const multiplierCount = hasMultiplier ? (chance(0.12) ? 2 : 1) : 0;
      const winner = forceWin ? pick(NORMAL_SYMBOLS) : null;
      const winnerCount = forceWin ? pick([8, 8, 8, 9, 9, 10, 11, 12]) : 0;
      const pool = Array(winnerCount).fill(winner);
      fillNormals(pool, BOARD_SIZE - scatterCount - multiplierCount, winner);
      for (let index = 0; index < scatterCount; index += 1) pool.push(SCATTER);
      for (let index = 0; index < multiplierCount; index += 1) pool.push(MULTIPLIER);
      const board = shuffle(pool);
      const multipliers = {};
      board.forEach((symbol, position) => {
        if (symbol === MULTIPLIER) multipliers[position] = multiplierValue(freeMode);
      });
      return { board, multipliers, newMultiplierPositions: Object.keys(multipliers).map(Number) };
    }

    function evaluate(board, cs, ml) {
      const positions = {};
      board.forEach((symbol, position) => {
        if (!PAYTABLE[symbol]) return;
        (positions[symbol] ||= []).push(position);
      });
      const wp = {};
      const sw = {};
      const wsc = {};
      const rwsp = {};
      for (const symbol of NORMAL_SYMBOLS) {
        const matches = positions[symbol] || [];
        if (matches.length < 8) continue;
        const basePayout = PAYTABLE[symbol][payoutIndex(matches.length)];
        wp[symbol] = matches;
        wsc[symbol] = matches.length;
        rwsp[symbol] = basePayout;
        sw[symbol] = roundMoney(basePayout * cs * ml);
      }
      const winningSymbols = Object.keys(wp);
      return {
        wp: winningSymbols.length ? wp : null,
        sw: winningSymbols.length ? sw : null,
        wsc: winningSymbols.length ? wsc : null,
        rwsp: winningSymbols.length ? rwsp : null,
        wpl: winningSymbols.length ? flatten(Object.values(wp)) : null,
        cashWin: roundMoney(Object.values(sw).reduce((sum, value) => sum + value, 0)),
      };
    }

    function multiplierTotal(multipliers) {
      const total = Object.values(multipliers || {}).reduce((sum, value) => sum + Number(value), 0);
      return total || 1;
    }

    function collapseBoard(currentBoard, winningPositions, oldMultipliers, freeMode, forceWin) {
      const removed = new Set(winningPositions || []);
      const board = Array(BOARD_SIZE);
      const multipliers = {};
      const additions = {};
      const newPositions = [];
      const openPositions = [];

      for (let column = 0; column < COLUMNS; column += 1) {
        const survivors = [];
        for (let row = 0; row < ROWS; row += 1) {
          const position = column * ROWS + row;
          if (!removed.has(position)) survivors.push({ symbol: currentBoard[position], multiplier: oldMultipliers?.[position] });
        }
        const needed = ROWS - survivors.length;
        const inserted = [];
        for (let row = 0; row < needed; row += 1) {
          const useMultiplier = chance((freeMode ? settings.freeMultiplierChance : settings.baseMultiplierChance) / 12);
          const symbol = useMultiplier ? MULTIPLIER : pick(NORMAL_SYMBOLS);
          inserted.push({ symbol, multiplier: useMultiplier ? multiplierValue(freeMode) : null, fresh: true });
        }
        const combined = inserted.concat(survivors);
        additions[column] = inserted.map((item) => item.symbol);
        combined.forEach((item, row) => {
          const position = column * ROWS + row;
          board[position] = item.symbol;
          if (item.multiplier) multipliers[position] = item.multiplier;
          if (item.fresh) openPositions.push(position);
          if (item.fresh && item.multiplier) newPositions.push(position);
        });
      }

      if (forceWin && openPositions.length) {
        const counts = countMap(board.filter((symbol) => PAYTABLE[symbol]));
        const candidate = NORMAL_SYMBOLS
          .map((symbol) => ({ symbol, needed: Math.max(0, 8 - (counts[symbol] || 0)) }))
          .filter((item) => item.needed > 0 && item.needed <= openPositions.length)
          .sort((left, right) => left.needed - right.needed)[0];
        if (candidate) {
          for (const position of openPositions.slice(0, candidate.needed)) {
            board[position] = candidate.symbol;
            delete multipliers[position];
          }
        }
      }

      for (const column of Object.keys(additions)) {
        const count = additions[column].length;
        additions[column] = board.slice(Number(column) * ROWS, Number(column) * ROWS + count);
      }
      return { board, multipliers, additions, newMultiplierPositions: newPositions.filter((position) => board[position] === MULTIPLIER) };
    }

    function freeSpinsAward(freeMode, scatterCount) {
      return sharedFreeSpinAward(scatterCount, freeMode
        ? { minimum: 2, base: 5, extra: 0 }
        : { minimum: 3, base: 10, extra: 2 });
    }

    function freeState(added = 0) {
      if (!feature) return null;
      return { s: feature.remaining, ts: feature.total, aw: roundMoney(feature.accumulatedWin), ...(added ? { rw: added } : {}) };
    }

    function gameWinType(totalWin, totalBet) {
      const ratio = totalBet > 0 ? totalWin / totalBet : 0;
      if (ratio >= 35) return 4;
      if (ratio >= 15) return 3;
      if (ratio >= 5) return 2;
      if (ratio >= 3) return 1;
      return -1;
    }

    function hashBoard(stage, board, evaluation, totalBet, multiplier, accumulated) {
      const columns = [];
      for (let column = 0; column < COLUMNS; column += 1) {
        columns.push(board.slice(column * ROWS, column * ROWS + ROWS).join(";"));
      }
      const winning = evaluation.wp ? Object.keys(evaluation.wp).join(";") : "";
      return `${stage}:${columns.join("#")}#R#${winning}#MV#${totalBet}#MT#${multiplier}#MG#${accumulated}#`;
    }

    function responseObject({
      stage, nextStage, sid, psid, request, board, evaluation, beforeBalance, afterBet,
      totalBet, totalWin, accumulatedRaw, lastRaw, additions, previousMultipliers,
      multipliers, newMultiplierPositions, cascadeCount, addedFreeSpins,
    }) {
      const finalStage = !evaluation.wp;
      const tm = multiplierTotal(multipliers);
      const award = finalStage ? totalWin : 0;
      const scatterCount = board.filter((symbol) => symbol === SCATTER).length;
      const spin = {
        wp: evaluation.wp,
        lwa: finalStage ? roundMoney(lastRaw) : 0,
        sw: evaluation.sw,
        sc: scatterCount,
        wsc: evaluation.wsc,
        wpl: evaluation.wpl,
        cls: additions || null,
        tm,
        fs: freeState(addedFreeSpins),
        sm: Object.keys(multipliers || {}).length ? multipliers : null,
        bsm: previousMultipliers && Object.keys(previousMultipliers).length ? previousMultipliers : null,
        nmk: newMultiplierPositions?.length ? newMultiplierPositions : (stage === 1 || stage === 21 ? null : []),
        afw: evaluation.wp ? roundMoney(accumulatedRaw) : 0,
        gwt: finalStage ? gameWinType(award, round.totalBet) : -1,
        pmt: null,
        ab: null,
        ml: request.ml,
        cs: request.cs,
        rl: board,
        ctw: evaluation.cashWin,
        cwc: finalStage && round.hadWin ? 1 : 0,
        fstc: cascadeCount ? { [stage]: cascadeCount } : null,
        pcwc: 0,
        rwsp: evaluation.rwsp,
        hashr: hashBoard(stage === 1 || stage === 21 ? 0 : 1, board, evaluation, totalBet, tm, accumulatedRaw),
        fb: null,
        sid,
        psid,
        st: stage,
        nst: nextStage,
        pf: request.pf,
        aw: award,
        wid: 0,
        wt: "C",
        wk: request.wk,
        wbn: null,
        wfg: null,
        blb: roundMoney(beforeBalance),
        blab: roundMoney(afterBet),
        bl: wallet.getBalance(),
        tb: totalBet,
        tbb: round.totalBet,
        tw: award,
        np: stage === 1 ? roundMoney(-totalBet) : award,
        ocr: null,
        mr: null,
        ge: [1, 11],
      };
      return { dt: { si: spin }, err: null };
    }

    function startStage(request, freeMode) {
      const stage = freeMode ? 21 : 1;
      const totalBet = freeMode ? 0 : roundMoney(20 * request.cs * request.ml);
      if (!freeMode && (request.ml !== 1 || ![1,2,5,10,20,50,80,100].includes(totalBet))) throw new Error("请选择有效的投注档位");
      const beforeBalance = wallet.getBalance();
      const afterBet = freeMode ? beforeBalance : wallet.debit(totalBet);
      if (freeMode) feature.remaining = Math.max(0, feature.remaining - 1);
      const trigger = testOutcome === "random"
        ? chance(freeMode ? settings.freeRetriggerChance : settings.baseFeatureChance)
        : (freeMode
          ? testOutcome === "retrigger" && testRetriggerRemaining > 0
          : ["scatter", "free", "retrigger"].includes(testOutcome));
      if (freeMode && trigger && testOutcome === "retrigger") testRetriggerRemaining -= 1;
      const forceWin = testOutcome === "random"
        ? chance(freeMode ? settings.freeHitChance : settings.baseHitChance)
        : (!freeMode && ["win", "cascade"].includes(testOutcome));
      if (!freeMode) testCascadeRemaining = testOutcome === "cascade" ? 1 : 0;
      const generated = createBoard({ freeMode, forceWin, featureTrigger: trigger });
      const evaluation = evaluate(generated.board, request.cs, request.ml);
      const scatterCount = generated.board.filter((symbol) => symbol === SCATTER).length;
      const addedFreeSpins = freeSpinsAward(freeMode, scatterCount);
      if (addedFreeSpins) {
        if (!feature) feature = { remaining: 0, total: 0, accumulatedWin: 0 };
        feature.remaining += addedFreeSpins;
        feature.total += addedFreeSpins;
      }
      const sid = transactionIds.next(request.previousId);
      const rootSid = freeMode ? feature.rootSid : sid;
      if (!freeMode && feature) {
        feature.rootSid = sid;
        feature.totalBet = totalBet;
      }
      if (!freeMode) testRetriggerRemaining = testOutcome === "retrigger" ? 1 : 0;
      round = {
        board: generated.board,
        multipliers: generated.multipliers,
        request,
        totalBet: freeMode ? feature.totalBet : totalBet,
        accumulatedRaw: evaluation.cashWin,
        rootSid,
        cascadeCount: 0,
        freeMode,
        hadWin: Boolean(evaluation.wp),
      };
      const nextStage = resolveNextStage({
        hasWin: Boolean(evaluation.wp),
        freeMode,
        freeSpinsRemaining: feature?.remaining || 0,
      });
      const totalWin = evaluation.wp ? 0 : 0;
      pendingStage = nextStage;
      return responseObject({
        stage, nextStage, sid, psid: rootSid, request, board: generated.board, evaluation,
        beforeBalance, afterBet, totalBet, totalWin, accumulatedRaw: evaluation.cashWin,
        lastRaw: 0, additions: null, previousMultipliers: null,
        multipliers: generated.multipliers, newMultiplierPositions: generated.newMultiplierPositions,
        cascadeCount: 0, addedFreeSpins,
      });
    }

    function cascadeStage() {
      const stage = round.freeMode ? 22 : 4;
      const beforeBalance = wallet.getBalance();
      const previousMultipliers = round.multipliers;
      const previousEvaluation = evaluate(round.board, round.request.cs, round.request.ml);
      const winningPositions = previousEvaluation.wpl || [];
      const forceWin = testOutcome === "random"
        ? round.cascadeCount < 6 && chance(settings.cascadeChance)
        : testOutcome === "cascade" && testCascadeRemaining > 0;
      testCascadeRemaining = Math.max(0, testCascadeRemaining - 1);
      const collapsed = collapseBoard(
        round.board, winningPositions, previousMultipliers, round.freeMode, forceWin,
      );
      if (testOutcome !== "random" && !forceWin) {
        collapsed.board = losingBoard();
        collapsed.multipliers = {};
        collapsed.newMultiplierPositions = [];
      }
      const evaluation = evaluate(collapsed.board, round.request.cs, round.request.ml);
      round.cascadeCount += 1;
      round.board = collapsed.board;
      round.multipliers = collapsed.multipliers;
      round.accumulatedRaw = roundMoney(round.accumulatedRaw + evaluation.cashWin);
      round.hadWin ||= Boolean(evaluation.wp);

      let nextStage = resolveNextStage({
        hasWin: Boolean(evaluation.wp),
        freeMode: round.freeMode,
        freeSpinsRemaining: feature?.remaining || 0,
      });
      let totalWin = 0;
      if (!evaluation.wp) {
        totalWin = roundMoney(round.accumulatedRaw * multiplierTotal(round.multipliers));
        wallet.credit(totalWin);
        if (round.freeMode && feature) feature.accumulatedWin = roundMoney(feature.accumulatedWin + totalWin);
      }
      const sid = transactionIds.next(round.request.previousId);
      pendingStage = nextStage;
      return responseObject({
        stage, nextStage, sid, psid: round.rootSid, request: round.request,
        board: collapsed.board, evaluation, beforeBalance, afterBet: beforeBalance,
        totalBet: 0, totalWin, accumulatedRaw: round.accumulatedRaw,
        lastRaw: round.accumulatedRaw, additions: collapsed.additions,
        previousMultipliers, multipliers: collapsed.multipliers,
        newMultiplierPositions: collapsed.newMultiplierPositions,
        cascadeCount: round.cascadeCount, addedFreeSpins: 0,
      });
    }

    function spin(requestBody) {
      const request = parseRequest(requestBody);
      applyQueuedTestOutcome();
      if (pendingStage === 4 || pendingStage === 22) return cascadeStage();
      if (pendingStage === 21 && feature?.remaining > 0) return startStage(request, true);
      if (pendingStage === 21) pendingStage = 1;
      if (feature && feature.remaining <= 0) feature = null;
      return startStage(request, false);
    }

    function setTestOutcome(outcome) {
      const allowed = new Set(["random", "lose", "win", "cascade", "scatter", "free", "retrigger"]);
      const selected = allowed.has(outcome) ? outcome : "random";
      if (roundActive()) queuedTestOutcome = selected;
      else activateTestOutcome(selected);
      return selected;
    }

    function snapshot() {
      return {
        balance: wallet.getBalance(),
        pendingStage,
        feature: feature ? { ...feature } : null,
        roundActive: roundActive(),
        testOutcome,
        queuedTestOutcome,
      };
    }

    return { setTestOutcome, spin, snapshot };
  }

  function matches(_manifest, context) {
    const fingerprint = context?.fingerprint;
    const keys = new Set(fingerprint?.json?.spinKeys || []);
    return fingerprint?.protocols?.includes("json")
      && fingerprint.json?.boardLengths?.includes(36)
      && !fingerprint.json?.nestedWinPositions
      && ["tm", "sm", "nmk", "afw"].some((key) => keys.has(key));
  }

  return {
    id: "supermarket-spree",
    priority: 100,
    coverage: "game-family",
    capabilities: ["paid", "win", "cascade", "scatterTrigger", "freeSpin", "retrigger", "balance"],
    matches,
    createOfflineGameEngine(options) {
      const engine = createSupermarketSpreeEngine(options);
      return {
        setTestOutcome: engine.setTestOutcome,
        spin(request) {
          return engine.spin(request.text);
        },
        snapshot: engine.snapshot,
      };
    },
    createSupermarketSpreeEngine,
  };
}));
