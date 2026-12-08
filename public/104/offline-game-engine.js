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

(function installWildBanditoEngine(root, factory) {
  const core = typeof module === "object" && module.exports
    ? require("./pg-engine-core.js")
    : root.__PG_ENGINE_CORE__;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.__PG_OFFLINE_ENGINE_MODULE__ = api;
}(typeof globalThis === "object" ? globalThis : self, function wildBanditoFactory(core) {
  "use strict";

  if (!core) throw new Error("PG engine core is required");
  const {
    createTransactionIds,
    createWallet,
    evaluateWays,
    protobuf: { bytesField, concat, doubleField, packedField, parseSpinRequest, textField, varintField },
    roundMoney,
  } = core;

  // Wild Bandito (game 104)：5 轴 × 5 格，每轴第 0 格为隐藏缓冲格，第 1~4 格可见（1024 路）。
  // 字段布局、阶段流转和倍率规则均按 workspaces/104-wild-bandito 的 375 条源站 Spin 归纳。
  const REEL_COUNT = 5;
  const REEL_LENGTH = 5;
  const BOARD_SIZE = REEL_COUNT * REEL_LENGTH;
  const VISIBLE_ROWS = [1, 2, 3, 4];
  const REEL_LENGTHS = Array(REEL_COUNT).fill(REEL_LENGTH);
  const REEL_OFFSETS = Array.from({ length: REEL_COUNT }, (_, reel) => reel * REEL_LENGTH);
  const VISIBLE_POSITIONS = Array.from({ length: REEL_COUNT }, () => VISIBLE_ROWS);
  const WILD = 0;
  const SCATTER = 1;
  const NORMAL_SYMBOLS = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const GOLD_REELS = [1, 2, 3];
  const PAYTABLE = {
    2: { 3: 10, 4: 25, 5: 50 },
    3: { 3: 8, 4: 20, 5: 40 },
    4: { 3: 6, 4: 15, 5: 30 },
    5: { 3: 5, 4: 10, 5: 15 },
    6: { 3: 3, 4: 5, 5: 12 },
    7: { 3: 3, 4: 5, 5: 12 },
    8: { 3: 2, 4: 4, 5: 10 },
    9: { 3: 1, 4: 3, 5: 6 },
    10: { 3: 1, 4: 3, 5: 6 },
  };
  const BASE_BET_UNITS = 20;
  const DEFAULTS = {
    initialBalance: 100000,
    wildChance: 0,
    scatterChance: 0.013,
    // 源站基础局金色牌在第 2/3/4 轴的观测比例约为 24% / 24% / 14%。
    goldChances: { 1: 0.24, 2: 0.24, 3: 0.14 },
    // 源站免费局中间轴几乎全部为金色牌。
    freeMiddleReelGold: true,
    // 源站基础局可见格符号分布（%）。
    symbolWeights: { 2: 5.5, 3: 6.2, 4: 7.1, 5: 12.3, 6: 10.2, 7: 10.4, 8: 13.9, 9: 16.7, 10: 16.4 },
    baseHitChance: null,
    freeHitChance: null,
    cascadeHitChance: null,
    freeCascadeHitChance: null,
    maxCascadeCount: 8,
    freeSpinBase: 12,
    freeSpinPerExtraScatter: 2,
    // 采集样本中没有免费局重触发，前端路径未验证，因此免费局内最多出现 2 个 Scatter。
    freeMaxScatters: 2,
    random: Math.random,
  };

  function hashMoney(value) {
    if (!value) return "0";
    return roundMoney(value).toFixed(6).replace(/0+$/u, "").replace(/\.$/u, ".0");
  }

  function jsonNumber(value) {
    return Number.isInteger(value) ? `${value}.0` : String(value);
  }

  function mapIntField(field, key, value) {
    return bytesField(field, concat([varintField(1, key), varintField(2, value)]));
  }

  function visiblePosition(position) {
    return position % REEL_LENGTH !== 0;
  }

  function reelOf(position) {
    return Math.floor(position / REEL_LENGTH);
  }

  function validateSettings(settings) {
    const chances = [
      settings.wildChance,
      settings.scatterChance,
      ...Object.values(settings.goldChances || {}),
      settings.baseHitChance,
      settings.freeHitChance,
      settings.cascadeHitChance,
      settings.freeCascadeHitChance,
    ].filter((chance) => chance !== null && chance !== undefined);
    if (chances.some((chance) => !(chance >= 0 && chance <= 1))) {
      throw new Error("Wild Bandito chances must be between 0 and 1");
    }
    if (settings.wildChance + settings.scatterChance >= 1) {
      throw new Error("wildChance + scatterChance must be less than 1");
    }
    const weights = NORMAL_SYMBOLS.map((symbol) => Number(settings.symbolWeights?.[symbol] ?? 1));
    if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)
      || weights.every((weight) => weight === 0)) {
      throw new Error("At least one paying symbol weight must be positive");
    }
    if (!Number.isInteger(settings.maxCascadeCount) || settings.maxCascadeCount < 0) {
      throw new Error("maxCascadeCount must be a non-negative integer");
    }
  }

  function createWildBanditoEngine(options = {}) {
    const settings = {
      ...DEFAULTS,
      ...options,
      goldChances: { ...DEFAULTS.goldChances, ...(options.goldChances || {}) },
      symbolWeights: { ...DEFAULTS.symbolWeights, ...(options.symbolWeights || {}) },
    };
    validateSettings(settings);
    const random = settings.random;
    const wallet = settings.wallet || createWallet(settings.initialBalance);
    const transactionIds = createTransactionIds();
    const weighted = NORMAL_SYMBOLS.map((symbol) => ({
      symbol,
      weight: Number(settings.symbolWeights[symbol] ?? 1),
    }));
    const totalWeight = weighted.reduce((total, item) => total + item.weight, 0);
    const state = {
      round: null,
      cascade: null,
      free: null,
      lastBoard: null,
      testOutcome: "random",
      queuedTestOutcome: null,
      testCascadeRemaining: 0,
    };

    function chance(probability) {
      return random() < probability;
    }

    function randomSymbol() {
      const value = random();
      if (value < settings.wildChance) return WILD;
      if (value < settings.wildChance + settings.scatterChance) return SCATTER;
      const scaled = (value - settings.wildChance - settings.scatterChance)
        / (1 - settings.wildChance - settings.scatterChance) * totalWeight;
      let cursor = 0;
      for (const item of weighted) {
        cursor += item.weight;
        if (scaled < cursor) return item.symbol;
      }
      return weighted.at(-1).symbol;
    }

    function randomNormalSymbol() {
      let symbol;
      do symbol = randomSymbol(); while (symbol <= SCATTER);
      return symbol;
    }

    function countScatters(board) {
      let count = 0;
      for (let position = 0; position < BOARD_SIZE; position += 1) {
        if (visiblePosition(position) && board[position] === SCATTER) count += 1;
      }
      return count;
    }

    function capScatters(board, maximum) {
      let seen = 0;
      for (let position = 0; position < BOARD_SIZE; position += 1) {
        if (board[position] !== SCATTER) continue;
        if (!visiblePosition(position)) continue;
        seen += 1;
        if (seen > maximum) board[position] = randomNormalSymbol();
      }
      return board;
    }

    function evaluate(board, request, multiplier) {
      const ways = evaluateWays({
        board,
        reelLengths: REEL_LENGTHS,
        offsets: REEL_OFFSETS,
        visiblePositions: VISIBLE_POSITIONS,
        symbols: NORMAL_SYMBOLS,
        wildSymbol: WILD,
        paytable: PAYTABLE,
        requireOwnSymbol: true,
      });
      const wp = {};
      const lw = {};
      const snww = {};
      const rwsp = {};
      const positions = [];
      for (const win of ways) {
        wp[win.symbol] = win.positions;
        lw[win.symbol] = roundMoney(win.payout * win.ways * request.ml * request.cs);
        snww[win.symbol] = win.ways;
        rwsp[win.symbol] = win.payout;
        for (const position of win.positions) {
          if (!positions.includes(position)) positions.push(position);
        }
      }
      const baseAmount = roundMoney(Object.values(lw).reduce((total, value) => total + value, 0));
      return {
        wp,
        lw,
        snww,
        rwsp,
        positions,
        baseAmount,
        amount: roundMoney(baseAmount * multiplier),
        hasWin: positions.length > 0,
      };
    }

    function boardHasWin(board) {
      return evaluate(board, { cs: 1, ml: 1 }, 1).hasWin;
    }

    function shouldHit(probability) {
      return Number.isFinite(probability) ? chance(probability) : null;
    }

    function goldChanceFor(reel, freeMode) {
      if (freeMode && settings.freeMiddleReelGold && reel === 2) return 1;
      return Number(settings.goldChances[reel] ?? 0);
    }

    function createGoldMap(board, freeMode) {
      const gold = {};
      let nextId = 1;
      for (const reel of GOLD_REELS) {
        for (let row = 0; row < REEL_LENGTH; row += 1) {
          const position = REEL_OFFSETS[reel] + row;
          if (board[position] <= SCATTER) continue;
          if (!chance(goldChanceFor(reel, freeMode))) continue;
          gold[nextId] = position;
          nextId += 1;
        }
      }
      return { gold, nextId };
    }

    function evaluateStage(originalBoard, goldBefore, request, multiplier) {
      const win = evaluate(originalBoard, request, multiplier);
      const board = originalBoard.slice();
      const goldAfter = { ...goldBefore };
      const converted = [];
      const convertedPositions = new Set();
      for (const [id, position] of Object.entries(goldBefore)) {
        if (!win.positions.includes(position)) continue;
        board[position] = WILD;
        converted.push(Number(id));
        convertedPositions.add(position);
        delete goldAfter[id];
      }
      win.removePositions = win.positions.filter((position) => !convertedPositions.has(position));
      return {
        originalBoard,
        board,
        goldBefore,
        goldAfter,
        converted,
        win,
        scatterCount: countScatters(originalBoard),
      };
    }

    function refillBoard(pending, freeMode) {
      const source = pending.stage;
      const reels = REEL_OFFSETS.map((offset) => source.board.slice(offset, offset + REEL_LENGTH));
      const added = [];
      const rnss = [];
      const bsb = [];
      const gold = {};
      let nextGoldId = pending.nextGoldId;
      for (let reel = 0; reel < REEL_COUNT; reel += 1) {
        const removedRows = source.win.removePositions
          .filter((position) => reelOf(position) === reel)
          .map((position) => position % REEL_LENGTH)
          .sort((left, right) => left - right);
        const retained = reels[reel].filter((_, row) => !removedRows.includes(row));
        const newSymbols = Array.from({ length: removedRows.length }, randomSymbol);
        reels[reel] = newSymbols.concat(retained);
        added.push(newSymbols);
        rnss.push([]);
        for (const [id, absolute] of Object.entries(source.goldAfter)) {
          if (reelOf(absolute) !== reel) continue;
          const oldRow = absolute % REEL_LENGTH;
          const removedAbove = removedRows.filter((row) => row < oldRow).length;
          const next = REEL_OFFSETS[reel] + removedRows.length + oldRow - removedAbove;
          gold[id] = next;
          if (next !== absolute) bsb.push({ id: Number(id), from: absolute, to: next });
        }
        if (!GOLD_REELS.includes(reel)) continue;
        newSymbols.forEach((symbol, row) => {
          if (symbol <= SCATTER || !chance(goldChanceFor(reel, freeMode))) return;
          gold[nextGoldId] = REEL_OFFSETS[reel] + row;
          rnss[reel].push(row);
          nextGoldId += 1;
        });
      }
      const board = reels.flat();
      if (freeMode) capScatters(board, settings.freeMaxScatters);
      return { board, added, rnss, bsb, gold, nextGoldId, converted: source.converted };
    }

    function uniqueBoard(hitChance, freeMode) {
      const targetHit = shouldHit(hitChance);
      let board;
      let attempts = 0;
      do {
        board = Array.from({ length: BOARD_SIZE }, randomSymbol);
        if (freeMode) capScatters(board, settings.freeMaxScatters);
        attempts += 1;
      } while (attempts < 100 && (
        (state.lastBoard && board.every((symbol, index) => symbol === state.lastBoard[index]))
        || (targetHit !== null && boardHasWin(board) !== targetHit)
      ));
      return board;
    }

    function refillForHit(pending, freeMode, hitChance, forcedHit = null) {
      const targetHit = forcedHit === null ? shouldHit(hitChance) : forcedHit;
      let refill;
      let attempts = 0;
      do {
        refill = refillBoard(pending, freeMode);
        attempts += 1;
      } while (attempts < 100 && targetHit !== null && boardHasWin(refill.board) !== targetHit);
      return refill;
    }

    function testBoard(outcome) {
      // 每轴整列使用不同符号，保证默认无奖。
      const board = Array.from({ length: BOARD_SIZE }, (_, position) => NORMAL_SYMBOLS[reelOf(position)]);
      for (let reel = 0; reel < 3; reel += 1) {
        if (outcome === "win") board[REEL_OFFSETS[reel] + 1] = NORMAL_SYMBOLS[0];
        if (outcome === "scatter") board[REEL_OFFSETS[reel] + 2] = SCATTER;
      }
      return board;
    }

    function awardFreeSpins(scatterCount) {
      if (scatterCount < 3) return 0;
      return settings.freeSpinBase + (scatterCount - 3) * settings.freeSpinPerExtraScatter;
    }

    function startFree(awarded) {
      state.free = {
        remaining: awarded,
        total: awarded,
        multiplier: 1,
        totalWin: 0,
        spinAcc: 0,
        lastSid: null,
      };
    }

    function freeSnapshot(awarded = 0) {
      const free = state.free;
      if (!free) return null;
      return {
        totalWin: free.totalWin,
        remaining: free.remaining,
        multiplier: free.multiplier,
        total: free.total,
        awarded,
      };
    }

    function roundAccumulated() {
      return roundMoney((state.round?.baseAcc || 0) + (state.free?.totalWin || 0));
    }

    function makeHash(result) {
      const rows = VISIBLE_ROWS.map((row) => (
        REEL_OFFSETS.map((offset) => result.board[offset + row]).join(";")
      ));
      const parts = [`${result.hashIndex}:${rows.join("#")}`];
      for (const [symbol, positions] of Object.entries(result.win.wp)) {
        const encoded = positions
          .map((position) => `${reelOf(position)}${(position % REEL_LENGTH) - 1}`)
          .join("");
        parts.push(`R#${symbol}#${encoded}#MV#${hashMoney(result.tb)}#MT#${result.hashMultiplier}`);
      }
      if (!result.win.hasWin) parts.push(`MV#${hashMoney(result.tb)}#MT#${result.hashMultiplier}`);
      parts.push(`MG#${hashMoney(result.tw)}`);
      return `${parts.join("#")}#`;
    }

    function encodeReelState(reelState) {
      const parts = [];
      for (const move of reelState.bsb) {
        parts.push(bytesField(1, concat([
          varintField(1, move.id),
          bytesField(2, concat([varintField(1, move.from), varintField(2, move.to)])),
        ])));
      }
      for (const symbols of reelState.added) {
        parts.push(bytesField(2, symbols.length ? packedField(1, symbols) : new Uint8Array()));
      }
      for (const rows of reelState.rnss) {
        parts.push(bytesField(3, rows.length ? packedField(1, rows) : new Uint8Array()));
      }
      if (reelState.converted.length) parts.push(packedField(4, reelState.converted));
      return bytesField(111, concat(parts));
    }

    function encodeFree(free) {
      const parts = [];
      if (free.totalWin) parts.push(doubleField(1, free.totalWin));
      if (free.remaining) parts.push(varintField(2, free.remaining));
      parts.push(varintField(3, free.multiplier));
      parts.push(varintField(4, free.total));
      if (free.awarded) parts.push(varintField(5, free.awarded));
      return bytesField(112, concat(parts));
    }

    function encodeResponse(result) {
      const { win } = result;
      const parts = [
        textField(1, result.sid), textField(2, result.psid),
        varintField(3, result.st), varintField(4, result.nst), varintField(5, 2),
      ];
      if (result.aw) parts.push(doubleField(6, result.aw));
      parts.push(textField(8, "C"), textField(9, "0_C"),
        doubleField(12, result.blb), doubleField(13, result.blab), doubleField(14, result.bl));
      if (result.tb) parts.push(doubleField(15, result.tb));
      parts.push(doubleField(16, result.tbb));
      if (win.hasWin) parts.push(doubleField(17, result.tw));
      if (result.np) parts.push(doubleField(18, result.np));
      parts.push(
        packedField(21, [result.freeSpins ? 2 : 1, 11]),
        varintField(51, result.ml), doubleField(52, result.cs), packedField(53, result.board),
      );
      if (win.hasWin) {
        parts.push(doubleField(54, result.tw), varintField(55, result.winIndex));
      }
      for (const [stage, count] of Object.entries(result.fstc)) {
        parts.push(mapIntField(56, Number(stage), count));
      }
      if (win.hasWin && result.st === 1) parts.push(varintField(57, 1));
      if (win.hasWin) {
        const rwsp = Object.entries(win.rwsp)
          .map(([symbol, payout]) => `"${symbol}":${jsonNumber(payout)}`)
          .join(",");
        parts.push(textField(58, `{${rwsp}}`));
      }
      parts.push(textField(59, makeHash(result)), varintField(71, -1));
      for (const [symbol, positions] of Object.entries(win.wp)) {
        parts.push(bytesField(101, concat([
          varintField(1, Number(symbol)),
          bytesField(2, packedField(1, positions)),
        ])));
      }
      for (const [symbol, amount] of Object.entries(win.lw)) {
        parts.push(bytesField(102, concat([varintField(1, Number(symbol)), doubleField(2, amount)])));
      }
      if (result.scatterCount) parts.push(varintField(103, result.scatterCount));
      parts.push(packedField(104, result.originalBoard), varintField(105, result.baseMultiplier));
      for (const [id, position] of Object.entries(result.ssb)) parts.push(mapIntField(106, Number(id), position));
      for (const [id, position] of Object.entries(result.ss)) parts.push(mapIntField(107, Number(id), position));
      if (win.hasWin) parts.push(packedField(108, win.removePositions));
      for (const [symbol, ways] of Object.entries(win.snww)) parts.push(mapIntField(109, Number(symbol), ways));
      if (result.acc !== null) parts.push(doubleField(110, result.acc));
      if (result.reelState) parts.push(encodeReelState(result.reelState));
      if (result.freeSpins) parts.push(encodeFree(result.freeSpins));
      return concat(parts);
    }

    function baseResult(stage, details) {
      return {
        ...details,
        board: stage.board,
        originalBoard: stage.originalBoard,
        win: stage.win,
        ssb: stage.goldBefore,
        ss: stage.goldAfter,
        scatterCount: stage.scatterCount,
        tw: stage.win.amount,
      };
    }

    function forcedBoard(freeMode) {
      if (state.testOutcome === "random") return null;
      const scatter = ["scatter", "free"].includes(state.testOutcome) && !freeMode;
      return testBoard(scatter ? "scatter" : (["win", "cascade"].includes(state.testOutcome) ? "win" : "lose"));
    }

    function initialSpin(request) {
      const totalBet = roundMoney(BASE_BET_UNITS * request.ml * request.cs);
      if (request.ml !== 1 || ![1,2,5,10,20,50,80,100].includes(totalBet)) throw new Error("请选择1、2、5、10、20、50、80、100游戏币投注");
      state.cascade = null;
      state.free = null;
      state.round = {
        rootSid: null,
        request: { ...request },
        totalBet,
        counters: {},
        baseAcc: 0,
        featureAwarded: false,
      };
      const round = state.round;
      const originalBoard = forcedBoard(false) || uniqueBoard(settings.baseHitChance, false);
      state.testCascadeRemaining = state.testOutcome === "cascade" ? 2 : 0;
      const goldState = createGoldMap(originalBoard, false);
      const beforeBet = wallet.getBalance();
      const afterBet = wallet.debit(totalBet);
      const stage = evaluateStage(originalBoard, goldState.gold, request, 1);
      wallet.credit(stage.win.amount);
      round.baseAcc = stage.win.amount;
      // 源站在连消链结束（无奖阶段）时才结算 Scatter 并进入免费局。
      const awarded = stage.win.hasWin ? 0 : awardFreeSpins(stage.scatterCount);
      if (awarded) {
        startFree(awarded);
        round.featureAwarded = true;
      }
      const sid = transactionIds.next(request.previousId);
      round.rootSid = sid;
      const nst = stage.win.hasWin ? 4 : (state.free ? 21 : 1);
      const result = baseResult(stage, {
        sid, psid: sid, st: 1, nst,
        aw: roundAccumulated(),
        blb: beforeBet, blab: afterBet, bl: wallet.getBalance(),
        tb: totalBet, tbb: totalBet,
        np: roundMoney(stage.win.amount - totalBet),
        ml: request.ml, cs: request.cs,
        winIndex: 1,
        fstc: {},
        hashIndex: 0,
        hashMultiplier: 1,
        baseMultiplier: 1,
        acc: stage.win.hasWin ? round.baseAcc : null,
        reelState: null,
        freeSpins: freeSnapshot(awarded),
      });
      state.lastBoard = stage.board.slice();
      if (stage.win.hasWin) {
        state.cascade = { mode: "paid", stage, nextGoldId: goldState.nextId, lastSid: sid, cascadeIndex: 1 };
      } else if (state.free) {
        state.free.lastSid = sid;
      }
      return result;
    }

    function cascadeSpin(request) {
      const pending = state.cascade;
      const round = state.round;
      const freeMode = pending.mode === "free";
      const free = state.free;
      if (freeMode) free.multiplier += 1;
      const multiplier = freeMode ? free.multiplier : pending.cascadeIndex + 1;
      const canCascade = pending.cascadeIndex < settings.maxCascadeCount;
      const hitChance = freeMode ? settings.freeCascadeHitChance : settings.cascadeHitChance;
      const refill = refillForHit(pending, freeMode, hitChance, canCascade ? null : false);
      if (canCascade && state.testOutcome !== "random") {
        const forceWin = state.testOutcome === "cascade" && state.testCascadeRemaining > 0;
        refill.board = testBoard(forceWin ? "win" : "lose");
        refill.gold = {};
        state.testCascadeRemaining = Math.max(0, state.testCascadeRemaining - 1);
      }
      const stage = evaluateStage(refill.board, refill.gold, round.request, multiplier);
      const counterStage = freeMode ? 22 : 4;
      round.counters[counterStage] = (round.counters[counterStage] || 0) + 1;
      let awarded = 0;
      if (!freeMode && !round.featureAwarded && !stage.win.hasWin) {
        awarded = awardFreeSpins(stage.scatterCount);
        if (awarded) {
          startFree(awarded);
          round.featureAwarded = true;
        }
      }
      const beforeWin = wallet.getBalance();
      wallet.credit(stage.win.amount);
      if (freeMode) {
        free.spinAcc = roundMoney(free.spinAcc + stage.win.amount);
        free.totalWin = roundMoney(free.totalWin + stage.win.amount);
      } else {
        round.baseAcc = roundMoney(round.baseAcc + stage.win.amount);
      }
      const sid = transactionIds.next(request.previousId);
      // 达到 maxCascadeCount 后只会尽量生成无奖补位；若仍中奖则如实继续连消，避免“中奖却结束”的非法阶段。
      const continues = stage.win.hasWin;
      const remaining = state.free?.remaining || 0;
      const nst = continues ? counterStage : (state.free && remaining > 0 ? 21 : 1);
      const result = baseResult(stage, {
        sid, psid: round.rootSid, st: counterStage, nst,
        aw: roundAccumulated(),
        blb: beforeWin, blab: beforeWin, bl: wallet.getBalance(),
        tb: 0, tbb: round.totalBet,
        np: stage.win.amount,
        ml: round.request.ml, cs: round.request.cs,
        winIndex: pending.cascadeIndex + 1,
        fstc: { ...round.counters },
        hashIndex: Object.values(round.counters).reduce((total, value) => total + value, 0),
        hashMultiplier: multiplier,
        baseMultiplier: freeMode ? 1 : multiplier,
        acc: freeMode ? free.spinAcc : round.baseAcc,
        reelState: { added: refill.added, rnss: refill.rnss, bsb: refill.bsb, converted: refill.converted },
        freeSpins: freeSnapshot(awarded),
      });
      state.lastBoard = stage.board.slice();
      if (continues) {
        Object.assign(pending, {
          stage,
          nextGoldId: refill.nextGoldId,
          lastSid: sid,
          cascadeIndex: pending.cascadeIndex + 1,
        });
      } else {
        state.cascade = null;
        if (state.free && nst === 21) state.free.lastSid = sid;
        else if (nst === 1) state.free = null;
      }
      return result;
    }

    function freeSpin(request) {
      const round = state.round;
      const free = state.free;
      free.remaining = Math.max(0, free.remaining - 1);
      free.spinAcc = 0;
      round.counters[21] = (round.counters[21] || 0) + 1;
      const originalBoard = forcedBoard(true) || uniqueBoard(settings.freeHitChance, true);
      if (state.testOutcome === "cascade") state.testCascadeRemaining = 2;
      const goldState = createGoldMap(originalBoard, true);
      const stage = evaluateStage(originalBoard, goldState.gold, round.request, free.multiplier);
      const beforeWin = wallet.getBalance();
      wallet.credit(stage.win.amount);
      free.spinAcc = stage.win.amount;
      free.totalWin = roundMoney(free.totalWin + stage.win.amount);
      const sid = transactionIds.next(request.previousId);
      const nst = stage.win.hasWin ? 22 : (free.remaining > 0 ? 21 : 1);
      const result = baseResult(stage, {
        sid, psid: round.rootSid, st: 21, nst,
        aw: roundAccumulated(),
        blb: beforeWin, blab: beforeWin, bl: wallet.getBalance(),
        tb: 0, tbb: round.totalBet,
        np: stage.win.amount,
        ml: round.request.ml, cs: round.request.cs,
        winIndex: 1,
        fstc: { ...round.counters },
        hashIndex: Object.values(round.counters).reduce((total, value) => total + value, 0),
        hashMultiplier: free.multiplier,
        baseMultiplier: 1,
        acc: stage.win.hasWin ? free.spinAcc : null,
        reelState: null,
        freeSpins: freeSnapshot(0),
      });
      state.lastBoard = stage.board.slice();
      if (stage.win.hasWin) {
        state.cascade = { mode: "free", stage, nextGoldId: goldState.nextId, lastSid: sid, cascadeIndex: 1 };
      } else if (nst === 21) {
        free.lastSid = sid;
      } else {
        state.free = null;
      }
      return result;
    }

    function roundActive() {
      return Boolean(state.cascade || state.free);
    }

    function activateTestOutcome(outcome) {
      state.testOutcome = outcome;
      state.testCascadeRemaining = 0;
    }

    function applyQueuedTestOutcome() {
      if (roundActive() || state.queuedTestOutcome === null) return;
      activateTestOutcome(state.queuedTestOutcome);
      state.queuedTestOutcome = null;
    }

    function spin(input) {
      const request = parseSpinRequest(input, { cs: 0.3, ml: 2 });
      applyQueuedTestOutcome();
      let result;
      if (state.cascade && request.previousId === state.cascade.lastSid) result = cascadeSpin(request);
      else if (state.free && state.free.remaining > 0 && request.previousId === state.free.lastSid) {
        result = freeSpin(request);
      } else result = initialSpin(request);
      return encodeResponse(result);
    }

    function setTestOutcome(outcome) {
      const allowed = new Set(["random", "lose", "win", "cascade", "scatter", "free"]);
      const selected = allowed.has(outcome) ? outcome : "random";
      if (roundActive()) state.queuedTestOutcome = selected;
      else activateTestOutcome(selected);
      return selected;
    }

    return {
      setTestOutcome,
      spin,
      snapshot() {
        return {
          balance: wallet.getBalance(),
          pendingCascade: Boolean(state.cascade),
          free: state.free && state.free.remaining > 0 ? { ...state.free } : null,
          roundActive: roundActive(),
          testOutcome: state.testOutcome,
          queuedTestOutcome: state.queuedTestOutcome,
        };
      },
    };
  }

  function matches(_manifest, context) {
    const fingerprint = context?.fingerprint;
    const fields = fingerprint?.responseFields || {};
    return Boolean(fingerprint?.protocols?.includes("pg-shuffle-protobuf:5"))
      && fields[3]?.wire === 0
      && fields[4]?.wire === 0
      && Boolean(fields[53]?.packedLengths?.includes(BOARD_SIZE))
      && Boolean(fields[104]?.packedLengths?.includes(BOARD_SIZE))
      && fields[105]?.wire === 0
      && fields[111]?.wire === 2
      && fields[112]?.wire === 2;
  }

  return {
    id: "wild-bandito",
    priority: 110,
    coverage: "game-family",
    capabilities: ["paid", "win", "cascade", "scatterTrigger", "freeSpin", "balance"],
    matches,
    createOfflineGameEngine: createWildBanditoEngine,
    createWildBanditoEngine,
  };
}));
