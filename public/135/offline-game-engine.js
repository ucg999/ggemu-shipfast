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

(function installWildBountyEngine(root, factory) {
  const core = typeof module === "object" && module.exports
    ? require("./pg-engine-core.js")
    : root.__PG_ENGINE_CORE__;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.__PG_OFFLINE_ENGINE_MODULE__ = api;
}(typeof globalThis === "object" ? globalThis : self, function wildBountyFactory(core) {
  "use strict";

  if (!core) throw new Error("PG engine core is required");
  const {
    createRandomTools,
    createTransactionIds,
    createWallet,
    evaluateWays,
    protobuf: { bytesField, concat, doubleField, packedField, parseSpinRequest, varintField },
    roundMoney,
  } = core;

  const REEL_LENGTHS = [3, 4, 5, 5, 4, 3];
  const REEL_OFFSETS = [0, 3, 7, 12, 17, 21];
  const NORMAL_SYMBOLS = [2, 3, 4, 5, 6, 7, 8, 9];
  const MAX_SCATTER_COUNT = 2;
  const PAYTABLE = {
    2: { 3: 10, 4: 25, 5: 50, 6: 100 },
    3: { 3: 8, 4: 20, 5: 40, 6: 80 },
    4: { 3: 5, 4: 10, 5: 20, 6: 40 },
    5: { 3: 5, 4: 10, 5: 15, 6: 30 },
    6: { 3: 2, 4: 4, 5: 6, 6: 12 },
    7: { 3: 2, 4: 4, 5: 6, 6: 12 },
    8: { 3: 1, 4: 2, 5: 4, 6: 8 },
    9: { 3: 1, 4: 2, 5: 4, 6: 8 },
  };
  const DEFAULTS = {
    initialBalance: 100000,
    baseHitChance: 0.47,
    freeHitChance: 0.5,
    cascadeHitChance: 0.19,
    freeCascadeHitChance: 0.18,
    maxCascadeCount: 2,
    goldChance: 0.08,
    scatterChance: 0.01,
    featureChance: 0.001,
    freeSpinCount: 5,
    random: Math.random,
  };

  function reelForPosition(position) {
    for (let reel = REEL_OFFSETS.length - 1; reel >= 0; reel -= 1) {
      if (position >= REEL_OFFSETS[reel]) return reel;
    }
    return 0;
  }

  function positionCode(position) {
    const reel = reelForPosition(position);
    return `${reel}${position - REEL_OFFSETS[reel]}`;
  }

  function createWildBountyEngine(options = {}) {
    const settings = { ...DEFAULTS, ...options };
    const random = settings.random;
    const { chance, pick } = createRandomTools(random);
    const wallet = settings.wallet || createWallet(settings.initialBalance);
    const transactionIds = createTransactionIds();
    let round = null;
    let free = null;
    let stageCounts = {};
    let testOutcome = "random";
    let queuedTestOutcome = null;
    let testCascadeRemaining = 0;

    function randomSymbol() {
      return chance(settings.scatterChance) ? 1 : pick(NORMAL_SYMBOLS);
    }

    function limitScatters(board) {
      const scatterPositions = board
        .map((symbol, position) => symbol === 1 ? position : -1)
        .filter((position) => position >= 0);
      for (const position of scatterPositions.slice(MAX_SCATTER_COUNT)) {
        board[position] = pick(NORMAL_SYMBOLS);
      }
      return board;
    }

    function randomBoard() {
      return limitScatters(Array.from({ length: 24 }, randomSymbol));
    }

    function evaluate(board, cs, ml, multiplier) {
      const wins = evaluateWays({
        board,
        reelLengths: REEL_LENGTHS,
        offsets: REEL_OFFSETS,
        symbols: NORMAL_SYMBOLS,
        wildSymbol: 0,
        paytable: PAYTABLE,
      }).map(({ symbol, positions, ways, payout }) => {
        const baseWin = roundMoney(payout * ways * cs * ml / 20);
        return { symbol, positions, ways, payout, baseWin, win: roundMoney(baseWin * multiplier) };
      });
      return {
        wins,
        baseWin: roundMoney(wins.reduce((total, win) => total + win.baseWin, 0)),
        win: roundMoney(wins.reduce((total, win) => total + win.win, 0)),
      };
    }

    function forceWin(board) {
      const symbol = pick(NORMAL_SYMBOLS);
      for (let reel = 0; reel < 3; reel += 1) {
        const row = Math.floor(random() * REEL_LENGTHS[reel]);
        board[REEL_OFFSETS[reel] + row] = symbol;
      }
      return board;
    }

    function outcomeBoard(hit, cs, ml, multiplier) {
      for (let attempt = 0; attempt < 200; attempt += 1) {
        const board = randomBoard();
        if (Boolean(evaluate(board, cs, ml, multiplier).wins.length) === hit) return board;
      }
      const board = randomBoard();
      return hit ? forceWin(board) : NORMAL_SYMBOLS.flatMap((symbol) => [symbol, symbol, symbol]).slice(0, 24);
    }

    function scatterBoard(cs, ml) {
      const board = outcomeBoard(false, cs, ml, 1);
      for (const position of [REEL_OFFSETS[0], REEL_OFFSETS[1], REEL_OFFSETS[2]]) board[position] = 1;
      return board;
    }

    function createGoldPositions() {
      const positions = [];
      for (let position = 7; position <= 16; position += 1) {
        if (chance(settings.goldChance)) positions.push(position);
      }
      return new Set(positions);
    }

    function convertWinningGold(board, gold, evaluation) {
      const allWinPositions = new Set(evaluation.wins.flatMap((win) => win.positions));
      const converted = [...gold].filter((position) => allWinPositions.has(position));
      for (const position of converted) {
        board[position] = 0;
        gold.delete(position);
      }
      return converted;
    }

    function collapse(state) {
      const nextBoard = [];
      const nextGold = new Set();
      const nextWild = new Set();
      const newSymbols = [];
      const newGoldFlags = [];
      const retainedScatterCount = state.board.reduce((count, symbol, position) => (
        count + (symbol === 1 && !state.removals.has(position) ? 1 : 0)
      ), 0);
      let scatterSlots = Math.max(0, MAX_SCATTER_COUNT - retainedScatterCount);

      function refillSymbol() {
        const symbol = randomSymbol();
        if (symbol !== 1) return symbol;
        if (scatterSlots > 0) {
          scatterSlots -= 1;
          return symbol;
        }
        return pick(NORMAL_SYMBOLS);
      }

      for (let reel = 0; reel < REEL_LENGTHS.length; reel += 1) {
        const start = REEL_OFFSETS[reel];
        const kept = [];
        for (let row = 0; row < REEL_LENGTHS[reel]; row += 1) {
          const position = start + row;
          if (!state.removals.has(position)) {
            kept.push({
              symbol: state.board[position],
              gold: state.gold.has(position),
              wild: state.wild.has(position),
            });
          }
        }
        const added = Array.from({ length: REEL_LENGTHS[reel] - kept.length }, refillSymbol);
        const flags = added.map(() => (reel === 2 || reel === 3) && chance(settings.goldChance) ? 1 : 0);
        const entries = added.map((symbol, index) => ({ symbol, gold: Boolean(flags[index]), wild: false })).concat(kept);
        for (let row = 0; row < entries.length; row += 1) {
          const position = start + row;
          nextBoard[position] = entries[row].symbol;
          if (entries[row].gold) nextGold.add(position);
          if (entries[row].wild) nextWild.add(position);
        }
        newSymbols.push(added);
        newGoldFlags.push(flags);
      }
      return { board: nextBoard, gold: nextGold, wild: nextWild, newSymbols, newGoldFlags };
    }

    function collapsedOutcome(hit, request) {
      let candidate = collapse(round);
      for (let attempt = 0; attempt < 200; attempt += 1) {
        if (Boolean(evaluate(candidate.board, request.cs, request.ml, round.multiplier).wins.length) === hit) {
          return candidate;
        }
        candidate = collapse(round);
      }
      return candidate;
    }

    function gameWinType(win, bet) {
      const ratio = bet > 0 ? win / bet : 0;
      if (ratio >= 35) return 4;
      if (ratio >= 15) return 3;
      if (ratio >= 5) return 2;
      if (ratio >= 3) return 1;
      return -1;
    }

    function hashString(stage, board, evaluation, bet, multiplier, win) {
      const rows = [];
      for (let row = 0; row < 5; row += 1) {
        const values = [];
        for (let reel = 0; reel < REEL_LENGTHS.length; reel += 1) {
          if (row < REEL_LENGTHS[reel]) values.push(board[REEL_OFFSETS[reel] + row]);
        }
        rows.push(values.join(";"));
      }
      const winText = evaluation.wins.map((item) => (
        `R#${item.symbol}#${item.positions.map(positionCode).join("")}#MV#${bet}#MT#${multiplier}#`
      )).join("");
      return `${stage}:${rows.join("#")}#${winText}MG#${win}#`;
    }

    function mapMessage(field, key, value, valueField) {
      return bytesField(field, concat([varintField(1, key), valueField(2, value)]));
    }

    function positionsMessage(field, key, positions) {
      return bytesField(field, concat([
        varintField(1, key),
        bytesField(2, packedField(1, positions)),
      ]));
    }

    function repeatedArrays(field, arrays) {
      return arrays.map((values) => bytesField(field, values.length ? packedField(1, values) : new Uint8Array()));
    }

    function encodeResponse(data) {
      const parts = [
        bytesField(1, data.sid),
        bytesField(2, data.psid),
        varintField(3, data.stage),
        varintField(4, data.nextStage),
        varintField(5, 2),
      ];
      if (data.accumulatedWin > 0) parts.push(doubleField(6, data.accumulatedWin));
      parts.push(bytesField(8, "C"), bytesField(9, "0_C"));
      parts.push(
        doubleField(12, data.balanceBefore),
        doubleField(13, data.balanceAfterBet),
        doubleField(14, data.balance),
      );
      if (data.totalBet > 0) parts.push(doubleField(15, data.totalBet));
      parts.push(doubleField(16, data.baseBet));
      if (data.stageWin > 0) parts.push(doubleField(17, data.stageWin));
      if (data.stage === 1) parts.push(doubleField(18, roundMoney(data.stageWin - data.totalBet)));
      else if (data.stageWin > 0) parts.push(doubleField(18, data.stageWin));
      parts.push(packedField(21, [1, 11]));
      parts.push(varintField(51, data.ml), doubleField(52, data.cs), packedField(53, data.board));
      if (data.stageWin > 0) {
        parts.push(doubleField(54, data.stageWin), varintField(55, data.cascadeIndex + 1));
        if (data.stage === 1) parts.push(varintField(57, 1));
      }
      for (const [stage, count] of Object.entries(data.stageCounts)) {
        parts.push(bytesField(56, concat([varintField(1, Number(stage)), varintField(2, count)])));
      }
      if (data.evaluation.wins.length) {
        const rwsp = Object.fromEntries(data.evaluation.wins.map((win) => [win.symbol, win.payout]));
        parts.push(bytesField(58, JSON.stringify(rwsp)));
      }
      parts.push(bytesField(59, hashString(
        data.cascadeIndex,
        data.originalBoard,
        data.evaluation,
        data.totalBet,
        data.multiplier,
        data.stageWin,
      )));
      parts.push(varintField(71, gameWinType(data.stageWin, data.baseBet)));
      for (const win of data.evaluation.wins) {
        parts.push(positionsMessage(101, win.symbol, win.positions));
        parts.push(mapMessage(102, win.symbol, win.win, doubleField));
        parts.push(mapMessage(103, win.symbol, win.ways, varintField));
      }
      const allWinPositions = [...new Set(data.evaluation.wins.flatMap((win) => win.positions))];
      if (allWinPositions.length) parts.push(packedField(104, allWinPositions));
      if (data.removals.length) parts.push(packedField(105, data.removals));
      parts.push(packedField(106, data.originalBoard));
      if (data.isCascade) parts.push(...repeatedArrays(107, data.newSymbols));
      const scatterCount = data.board.filter((symbol) => symbol === 1).length;
      if (scatterCount) parts.push(varintField(108, scatterCount));
      parts.push(varintField(109, data.multiplier), varintField(110, data.nextMultiplier));
      if (data.goldBefore.length) parts.push(packedField(111, data.goldBefore));
      if (data.goldAfter.length) parts.push(packedField(112, data.goldAfter));
      if (data.isCascade) parts.push(...repeatedArrays(113, data.newGoldFlags));
      if (data.converted.length) parts.push(packedField(114, data.converted));
      if (data.accumulatedWin > 0) parts.push(doubleField(115, data.accumulatedWin));
      if (data.evaluation.baseWin > 0) parts.push(doubleField(117, data.evaluation.baseWin));
      if (data.freeState) {
        parts.push(bytesField(119, concat([
          ...(data.freeState.remaining > 0 ? [varintField(1, data.freeState.remaining)] : []),
          varintField(2, data.freeState.total),
          ...(data.freeState.win > 0 ? [doubleField(4, data.freeState.win)] : []),
        ])));
      }
      return concat(parts);
    }

    function settleStage({ request, stage, board, gold, wild, multiplier, cascadeIndex, newSymbols, newGoldFlags }) {
      const baseBet = roundMoney(request.cs * request.ml);
      if(request.cs !== 1 || ![1,2,5,10,20,50,80,100].includes(baseBet)) throw new Error('请选择有效投注档位');
      const totalBet = stage === 1 ? baseBet : 0;
      const isFree = stage === 21 || stage === 22;
      const isCascade = stage === 4 || stage === 22;
      if (stage === 1) stageCounts = {};
      else stageCounts[stage] = (stageCounts[stage] || 0) + 1;
      const balanceBefore = wallet.getBalance();
      const balanceAfterBet = wallet.debit(totalBet);
      const originalBoard = board.slice();
      const goldBefore = [...gold];
      const evaluation = evaluate(board, request.cs, request.ml, multiplier);
      const converted = convertWinningGold(board, gold, evaluation);
      for (const position of converted) wild.add(position);
      const protectedWilds = new Set(converted);
      const allWinPositions = new Set(evaluation.wins.flatMap((win) => win.positions));
      const removals = [...allWinPositions].filter((position) => !protectedWilds.has(position));
      const balance = wallet.credit(evaluation.win);
      const previousAccumulated = stage === 1
        ? 0
        : round?.accumulatedWin ?? free?.accumulatedWin ?? 0;
      const accumulatedWin = roundMoney(previousAccumulated + evaluation.win);
      const sid = transactionIds.next(request.previousId);
      const roundId = stage === 1 ? sid : round?.roundId || free?.roundId || sid;
      const psid = roundId;
      const scatterCount = board.filter((symbol) => symbol === 1).length;
      const featureTrigger = !free && scatterCount >= 3;
      if (featureTrigger) {
        free = {
          remaining: settings.freeSpinCount,
          total: settings.freeSpinCount,
          win: 0,
          accumulatedWin,
          roundId,
        };
      } else if (isFree && free) {
        free.win = roundMoney(free.win + evaluation.win);
        free.accumulatedWin = accumulatedWin;
      }
      const hasWin = evaluation.wins.length > 0;
      const nextStage = hasWin
        ? (isFree ? 22 : 4)
        : featureTrigger || free?.remaining > 0
          ? 21
          : 1;
      const nextMultiplier = hasWin ? multiplier * 2 : (isFree ? 8 : 1);
      const data = {
        sid,
        psid,
        stage,
        nextStage,
        balanceBefore,
        balanceAfterBet,
        balance,
        totalBet,
        baseBet,
        stageWin: evaluation.win,
        accumulatedWin,
        cs: request.cs,
        ml: request.ml,
        board,
        originalBoard,
        evaluation,
        removals,
        goldBefore,
        goldAfter: [...gold],
        converted,
        multiplier,
        nextMultiplier,
        cascadeIndex,
        newSymbols: newSymbols || Array.from({ length: 6 }, () => []),
        newGoldFlags: newGoldFlags || Array.from({ length: 6 }, () => []),
        isFree,
        isCascade,
        stageCounts: { ...stageCounts },
        freeState: free ? { remaining: free.remaining, total: free.total, win: free.win } : null,
      };
      if (nextStage === 4 || nextStage === 22) {
        round = {
          roundId,
          request,
          board,
          gold,
          wild,
          removals: new Set(removals),
          multiplier: nextMultiplier,
          cascadeIndex: cascadeIndex + 1,
          accumulatedWin,
          free: isFree,
        };
      } else {
        round = null;
      }
      const response = encodeResponse(data);
      if (nextStage === 1) free = null;
      return response;
    }

    function spin(input) {
      const request = parseSpinRequest(input, { cs: 0.9, ml: 10 });
      if (!round && !free && queuedTestOutcome !== null) {
        testOutcome = queuedTestOutcome;
        queuedTestOutcome = null;
        testCascadeRemaining = 0;
      }
      if (round) {
        const forceWin = testOutcome === "cascade" && testCascadeRemaining > 0;
        const cascadeHitChance = round.free
          ? settings.freeCascadeHitChance
          : settings.cascadeHitChance;
        const canCascade = round.cascadeIndex < settings.maxCascadeCount;
        const collapsed = testOutcome === "random"
          ? collapsedOutcome(canCascade && chance(cascadeHitChance), request)
          : collapsedOutcome(forceWin, request);
        testCascadeRemaining = Math.max(0, testCascadeRemaining - 1);
        return settleStage({
          request,
          stage: round.free ? 22 : 4,
          board: collapsed.board,
          gold: collapsed.gold,
          wild: collapsed.wild,
          multiplier: round.multiplier,
          cascadeIndex: round.cascadeIndex,
          newSymbols: collapsed.newSymbols,
          newGoldFlags: collapsed.newGoldFlags,
        });
      }
      if (free?.remaining > 0) {
        free.remaining -= 1;
        const hit = testOutcome === "random"
          ? chance(settings.freeHitChance)
          : ["win", "cascade"].includes(testOutcome);
        testCascadeRemaining = testOutcome === "cascade" ? 1 : 0;
        return settleStage({
          request,
          stage: 21,
          board: outcomeBoard(hit, request.cs, request.ml, 8),
          gold: createGoldPositions(),
          wild: new Set(),
          multiplier: 8,
          cascadeIndex: 0,
        });
      }
      const feature = ["scatter", "free"].includes(testOutcome)
        || (testOutcome === "random" && chance(settings.featureChance));
      const hit = testOutcome === "random"
        ? chance(settings.baseHitChance)
        : ["win", "cascade"].includes(testOutcome);
      testCascadeRemaining = testOutcome === "cascade" ? 1 : 0;
      const board = feature
        ? scatterBoard(request.cs, request.ml)
        : outcomeBoard(hit, request.cs, request.ml, 1);
      return settleStage({
        request,
        stage: 1,
        board,
        gold: createGoldPositions(),
        wild: new Set(),
        multiplier: 1,
        cascadeIndex: 0,
      });
    }

    function setTestOutcome(outcome) {
      const allowed = new Set(["random", "lose", "win", "cascade", "scatter", "free"]);
      const selected = allowed.has(outcome) ? outcome : "random";
      if (round || free) queuedTestOutcome = selected;
      else {
        testOutcome = selected;
        testCascadeRemaining = 0;
      }
      return selected;
    }

    return {
      setTestOutcome,
      spin,
      snapshot() {
        return {
          balance: wallet.getBalance(),
          pendingCascade: Boolean(round),
          roundId: round?.roundId || free?.roundId || null,
          free: free ? { ...free } : null,
          roundActive: Boolean(round || free),
          testOutcome,
          queuedTestOutcome,
        };
      },
    };
  }

  function matches(_manifest, context) {
    const fingerprint = context?.fingerprint;
    const fields = fingerprint?.responseFields || {};
    return fingerprint?.protocols?.includes("pg-shuffle-protobuf:9")
      && fields[53]?.packedLengths?.includes(24)
      && fields[106]?.packedLengths?.includes(24)
      && fields[109]?.wire === 0
      && fields[110]?.wire === 0;
  }

  return {
    id: "wild-bounty-showdown",
    priority: 100,
    coverage: "game-family",
    capabilities: ["paid", "win", "cascade", "scatterTrigger", "freeSpin", "balance"],
    matches,
    createOfflineGameEngine: createWildBountyEngine,
    createWildBountyEngine,
  };
}));
