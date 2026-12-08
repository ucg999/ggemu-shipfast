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

(function installMahjongWays2Engine(root, factory) {
  const core = typeof module === "object" && module.exports
    ? require("./pg-engine-core.js")
    : root.__PG_ENGINE_CORE__;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.__PG_OFFLINE_ENGINE_MODULE__ = api;
  root.createOfflineSpinEngine = api.createOfflineSpinEngine;
}(typeof globalThis === "object" ? globalThis : self, function mahjongWays2Factory(core) {
  "use strict";

  if (!core) throw new Error("PG engine core is required");
  const {
    createTransactionIds,
    createWallet,
    evaluateWays,
    freeSpinAward,
    protobuf: { bytesField, concat, doubleField, packedField, parseSpinRequest, textField, varintField },
    resolveNextStage,
    roundMoney,
  } = core;

  const NORMAL_SYMBOLS = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const PROFILES = {
    "mahjong-ways-2": {
      hashRows: 5,
      reelLengths: [7, 7, 7, 7, 7],
      reelOffsets: [0, 7, 14, 21, 28],
      visiblePositions: [
        [2, 3, 4, 5],
        [1, 2, 3, 4, 5],
        [1, 2, 3, 4, 5],
        [1, 2, 3, 4, 5],
        [2, 3, 4, 5],
      ],
      paytable: {
        2: { 3: 10, 4: 25, 5: 50 },
        3: { 3: 8, 4: 20, 5: 40 },
        4: { 3: 6, 4: 15, 5: 30 },
        5: { 3: 5, 4: 10, 5: 15 },
        6: { 3: 3, 4: 5, 5: 12 },
        7: { 3: 3, 4: 5, 5: 12 },
        8: { 3: 2, 4: 4, 5: 10 },
        9: { 3: 1, 4: 3, 5: 6 },
        10: { 3: 1, 4: 3, 5: 6 },
      },
    },
    "mahjong-ways": {
      hashRows: 4,
      reelLengths: [6, 6, 6, 6, 6],
      reelOffsets: [0, 6, 12, 18, 24],
      visiblePositions: Array.from({ length: 5 }, () => [1, 2, 3, 4]),
      paytable: {
        2: { 3: 15, 4: 60, 5: 120 },
        3: { 3: 10, 4: 40, 5: 80 },
        4: { 3: 8, 4: 20, 5: 60 },
        5: { 3: 6, 4: 15, 5: 40 },
        6: { 3: 4, 4: 10, 5: 20 },
        7: { 3: 4, 4: 10, 5: 20 },
        8: { 3: 2, 4: 5, 5: 10 },
        9: { 3: 2, 4: 5, 5: 10 },
        10: { 3: 2, 4: 5, 5: 10 },
      },
    },
  };
  const CASCADE_MULTIPLIERS = [1, 2, 3, 5];
  const FREE_MULTIPLIERS = [2, 4, 6, 10];
  const DEFAULTS = {
    initialBalance: 100000,
    wildChance: 0.012,
    scatterChance: 0.025,
    goldChance: 0.18,
    baseHitChance: null,
    freeHitChance: null,
    cascadeHitChance: null,
    freeCascadeHitChance: null,
    maxCascadeCount: 8,
    symbolWeights: {},
    profile: "mahjong-ways-2",
    random: Math.random,
  };

  function mapIntField(field, key, value) {
    return bytesField(field, concat([varintField(1, key), varintField(2, value)]));
  }

  function winPositionsField(symbol, positions) {
    return bytesField(101, concat([
      varintField(1, symbol),
      bytesField(2, packedField(1, positions)),
    ]));
  }

  function winAmountField(symbol, amount) {
    return bytesField(102, concat([varintField(1, symbol), doubleField(2, amount)]));
  }

  function validateSettings(settings, profile) {
    const chances = [
      settings.wildChance,
      settings.scatterChance,
      settings.goldChance,
      settings.baseHitChance,
      settings.freeHitChance,
      settings.cascadeHitChance,
      settings.freeCascadeHitChance,
    ].filter((chance) => chance !== null);
    const weights = profile.normalSymbols
      .map((symbol) => Number(settings.symbolWeights[symbol] ?? 1));
    if (chances.some((chance) => chance < 0 || chance > 1)) {
      throw new Error("Symbol chances must be between 0 and 1");
    }
    if (settings.wildChance + settings.scatterChance >= 1) {
      throw new Error("wildChance + scatterChance must be less than 1");
    }
    if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)
      || weights.every((weight) => weight === 0)) {
      throw new Error("At least one paying symbol weight must be positive");
    }
    if (!Number.isInteger(settings.maxCascadeCount) || settings.maxCascadeCount < 0) {
      throw new Error("maxCascadeCount must be a non-negative integer");
    }
  }

  function createSymbolGenerator(settings, profile) {
    const weighted = profile.normalSymbols.map((symbol) => ({
      symbol,
      weight: Number(settings.symbolWeights[symbol] ?? 1),
    }));
    const totalWeight = weighted.reduce((total, item) => total + item.weight, 0);
    return function randomSymbol() {
      const value = settings.random();
      if (value < settings.wildChance) return 0;
      if (value < settings.wildChance + settings.scatterChance) return 1;
      const scaled = (value - settings.wildChance - settings.scatterChance)
        / (1 - settings.wildChance - settings.scatterChance) * totalWeight;
      let cursor = 0;
      for (const item of weighted) {
        cursor += item.weight;
        if (scaled < cursor) return item.symbol;
      }
      return weighted.at(-1).symbol;
    };
  }

  function createGoldMap(board, freeMode, settings, profile) {
    const gold = {};
    let nextId = 1;
    for (let reel = 1; reel <= 3; reel += 1) {
      for (let row = 0; row < profile.reelLengths[reel]; row += 1) {
        const position = profile.reelOffsets[reel] + row;
        const symbol = board[position];
        const isGold = symbol > 1
          && ((freeMode && reel === 2) || settings.random() < settings.goldChance);
        if (!isGold) continue;
        gold[nextId] = position;
        nextId += 1;
      }
    }
    return { gold, nextId };
  }

  function evaluate(board, request, multiplier, profile) {
    const ways = evaluateWays({
      board,
      reelLengths: profile.reelLengths,
      offsets: profile.reelOffsets,
      visiblePositions: profile.visiblePositions,
      symbols: profile.normalSymbols,
      wildSymbol: 0,
      paytable: profile.paytable,
      requireOwnSymbol: true,
    });
    const wp = {};
    const lw = {};
    const snww = {};
    const rwsp = {};
    const removed = new Set();
    for (const win of ways) {
      // Convert the original twenty-unit paytable to the displayed one-coin base.
      const amount = roundMoney(win.payout * win.ways * request.ml * request.cs / 20);
      wp[win.symbol] = win.positions;
      lw[win.symbol] = amount;
      snww[win.symbol] = win.ways;
      rwsp[win.symbol] = win.payout;
      win.positions.forEach((position) => removed.add(position));
    }
    const baseAmount = roundMoney(Object.values(lw).reduce((total, value) => total + value, 0));
    return {
      wp,
      lw,
      snww,
      rwsp,
      positions: [...removed].sort((left, right) => left - right),
      amount: Math.round((baseAmount * multiplier + Number.EPSILON) * 100) / 100,
      baseAmount,
      hasWin: removed.size > 0,
    };
  }

  function applyGoldConversions(originalBoard, win, goldBefore) {
    const board = originalBoard.slice();
    const goldAfter = { ...goldBefore };
    const converted = new Set();
    for (const [id, position] of Object.entries(goldBefore)) {
      if (!win.positions.includes(position)) continue;
      board[position] = 0;
      converted.add(position);
      delete goldAfter[id];
    }
    win.removePositions = win.positions.filter((position) => !converted.has(position));
    return { board, goldAfter };
  }

  function countScatters(board, profile) {
    return profile.visiblePositions.reduce((total, rows, reel) => total + rows
      .filter((row) => board[profile.reelOffsets[reel] + row] === 1).length, 0);
  }

  function refillBoard(state, randomSymbol, settings, profile) {
    const reels = profile.reelOffsets.map((offset, reel) => (
      state.stage.board.slice(offset, offset + profile.reelLengths[reel])
    ));
    const added = [];
    const rnss = [];
    const movedGold = {};
    const bsb = [];
    let nextGoldId = state.nextGoldId;
    for (let reel = 0; reel < reels.length; reel += 1) {
      const localPositions = state.stage.win.removePositions
        .filter((position) => Math.floor(position / profile.reelLengths[reel]) === reel)
        .map((position) => position % profile.reelLengths[reel])
        .sort((left, right) => left - right);
      const retained = reels[reel].filter((_, row) => !localPositions.includes(row));
      const newSymbols = Array.from({ length: localPositions.length }, randomSymbol);
      reels[reel] = newSymbols.concat(retained);
      added.push(newSymbols);
      rnss.push([]);

      for (const [id, absolute] of Object.entries(state.stage.goldAfter)) {
        if (Math.floor(absolute / profile.reelLengths[reel]) !== reel) continue;
        const oldRow = absolute % profile.reelLengths[reel];
        const removedBefore = localPositions.filter((row) => row < oldRow).length;
        const nextPosition = profile.reelOffsets[reel]
          + localPositions.length + oldRow - removedBefore;
        movedGold[id] = nextPosition;
        if (nextPosition !== absolute) bsb.push({ id: Number(id), from: absolute, to: nextPosition });
      }

      if (reel < 1 || reel > 3) continue;
      newSymbols.forEach((symbol, row) => {
        const isGold = symbol > 1
          && ((state.mode === "free" && reel === 2) || settings.random() < settings.goldChance);
        if (!isGold) return;
        movedGold[nextGoldId] = profile.reelOffsets[reel] + row;
        rnss[reel].push(row);
        nextGoldId += 1;
      });
    }
    return { board: reels.flat(), added, rnss, gold: movedGold, nextGoldId, bsb };
  }

  function prepareStage(originalBoard, goldBefore, request, multiplier, profile) {
    const win = evaluate(originalBoard, request, multiplier, profile);
    const conversion = applyGoldConversions(originalBoard, win, goldBefore);
    return {
      originalBoard,
      board: conversion.board,
      goldBefore,
      goldAfter: conversion.goldAfter,
      win,
      scatterCount: countScatters(originalBoard, profile),
    };
  }

  function hashMoney(value) {
    if (!value) return "0";
    return roundMoney(value).toFixed(6).replace(/0+$/u, "").replace(/\.$/u, ".0");
  }

  function makeHash(board, stage, totalBet, stageWin, win, profile) {
    const rowCount = profile.hashRows || Math.min(...profile.visiblePositions.map((rows) => rows.length));
    const columnCount = profile.reelLengths.length;
    const rows = Array.from({ length: rowCount }, (_, row) => (
      Array.from({ length: columnCount }, (__, column) => board[row + column * rowCount])
        .join(";")
    ));
    const parts = [`${stage}:${rows.join("#")}`];
    for (const [symbol, positions] of Object.entries(win.wp)) {
      const encodedPositions = positions
        .map((position) => `${Math.floor(position / rowCount)}${position % rowCount}`)
        .join("");
      parts.push(
        `R#${symbol}#${encodedPositions}#MV#${hashMoney(totalBet)}#MT#1`,
      );
    }
    parts.push(`MG#${hashMoney(stageWin)}`);
    return `${parts.join("#")}#`;
  }

  function encodeFreeSpins(free) {
    const parts = [];
    if (free.accumulatedWin) parts.push(doubleField(1, free.accumulatedWin));
    if (free.remaining) parts.push(varintField(2, free.remaining));
    parts.push(varintField(3, free.total));
    if (free.awarded) parts.push(varintField(4, free.awarded));
    return bytesField(107, concat(parts));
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
    for (const indexes of reelState.rnss) {
      parts.push(bytesField(3, indexes.length ? packedField(1, indexes) : new Uint8Array()));
    }
    return bytesField(108, concat(parts));
  }

  function encodeResponse(result, profile) {
    const parts = [
      textField(1, result.sid), textField(2, result.psid),
      varintField(3, result.st), varintField(4, result.nst), varintField(5, 2),
    ];
    if (result.aw) parts.push(doubleField(6, result.aw));
    parts.push(textField(8, "C"), textField(9, "0_C"),
      doubleField(12, result.blb), doubleField(13, result.blab), doubleField(14, result.bl),
      doubleField(15, result.tb), doubleField(16, result.tbb));
    if (result.win.hasWin) parts.push(doubleField(17, result.tw));
    parts.push(
      doubleField(18, result.np), packedField(21, [1, 11]),
      varintField(51, result.ml), doubleField(52, result.cs), packedField(53, result.board),
    );
    if (result.win.hasWin) {
      parts.push(
        doubleField(54, result.tw),
        varintField(55, Object.keys(result.win.wp).length),
      );
    }
    for (const [key, value] of Object.entries(result.fstc)) {
      parts.push(mapIntField(56, Number(key), value));
    }
    if (result.win.hasWin) parts.push(varintField(57, Object.keys(result.win.wp).length));
    if (result.win.hasWin) parts.push(textField(58, JSON.stringify(result.win.rwsp)));
    parts.push(textField(59, makeHash(
      result.board,
      result.hashIndex,
      result.tb,
      result.tw,
      result.win,
      profile,
    )));
    parts.push(varintField(71, -1));
    for (const [symbol, positions] of Object.entries(result.win.wp)) {
      parts.push(winPositionsField(Number(symbol), positions));
    }
    for (const [symbol, amount] of Object.entries(result.win.lw)) {
      parts.push(winAmountField(Number(symbol), amount));
    }
    parts.push(packedField(103, result.originalBoard));
    for (const [symbol, ways] of Object.entries(result.win.snww)) {
      parts.push(mapIntField(104, Number(symbol), ways));
    }
    for (const [id, position] of Object.entries(result.ssb)) {
      parts.push(mapIntField(105, Number(id), position));
    }
    for (const [id, position] of Object.entries(result.ss)) {
      parts.push(mapIntField(106, Number(id), position));
    }
    if (result.freeSpins) parts.push(encodeFreeSpins(result.freeSpins));
    if (result.reelState) parts.push(encodeReelState(result.reelState));
    if (result.secondaryWin) parts.push(doubleField(109, result.secondaryWin));
    if (result.win.hasWin) parts.push(packedField(110, result.win.removePositions));
    if (result.scatterCount) parts.push(varintField(111, result.scatterCount));
    if (result.mi) parts.push(varintField(112, result.mi));
    parts.push(varintField(113, result.multiplier));
    if (result.win.hasWin) parts.push(doubleField(114, result.win.baseAmount));
    return concat(parts);
  }

  function createMahjongWays2Engine(options = {}) {
    const settings = { ...DEFAULTS, ...options };
    const sourceProfile = settings.profile === "generated"
      ? settings.generatedProfile
      : PROFILES[settings.profile];
    const profile = sourceProfile ? {
      ...sourceProfile,
      normalSymbols: sourceProfile.normalSymbols || NORMAL_SYMBOLS,
    } : null;
    if (!profile) throw new Error(`Unknown Mahjong engine profile: ${settings.profile}`);
    validateSettings(settings, profile);
    const randomSymbol = createSymbolGenerator(settings, profile);
    const wallet = settings.wallet || createWallet(settings.initialBalance);
    const transactionIds = createTransactionIds();
    const state = {
      lastBoard: null,
      cascade: null,
      free: null,
      testOutcome: "random",
      queuedTestOutcome: null,
      testCascadeRemaining: 0,
      testRetriggerRemaining: 0,
    };

    function roundActive() {
      return Boolean(state.cascade || state.free);
    }

    function activateTestOutcome(outcome) {
      state.testOutcome = outcome;
      state.testCascadeRemaining = 0;
      state.testRetriggerRemaining = 0;
    }

    function applyQueuedTestOutcome() {
      if (roundActive() || state.queuedTestOutcome === null) return;
      activateTestOutcome(state.queuedTestOutcome);
      state.queuedTestOutcome = null;
    }

    function boardHasWin(board) {
      return evaluate(board, { cs: 1, ml: 1 }, 1, profile).hasWin;
    }

    function shouldHit(probability) {
      return Number.isFinite(probability) ? settings.random() < probability : null;
    }

    function uniqueBoard(hitChance = null) {
      const targetHit = shouldHit(hitChance);
      let board;
      let attempts = 0;
      do {
        board = Array.from({
          length: profile.reelLengths.reduce((total, length) => total + length, 0),
        }, randomSymbol);
        attempts += 1;
      } while (attempts < 100 && (
        (state.lastBoard && board.every((symbol, index) => symbol === state.lastBoard[index]))
        || (targetHit !== null && boardHasWin(board) !== targetHit)
      ));
      return board;
    }

    function refillForHit(pending, hitChance, forcedHit = null) {
      const targetHit = forcedHit === null ? shouldHit(hitChance) : forcedHit;
      let refill;
      let attempts = 0;
      do {
        refill = refillBoard(pending, randomSymbol, settings, profile);
        attempts += 1;
      } while (attempts < 100 && targetHit !== null && boardHasWin(refill.board) !== targetHit);
      return refill;
    }

    function testBoard(outcome) {
      const board = profile.reelOffsets.flatMap((_, reel) => (
        Array(profile.reelLengths[reel]).fill(profile.normalSymbols[reel % profile.normalSymbols.length])
      ));
      const reels = outcome === "scatter" ? 3 : (outcome === "win" ? 3 : 0);
      for (let reel = 0; reel < reels; reel += 1) {
        const position = profile.reelOffsets[reel] + profile.visiblePositions[reel][0];
        board[position] = outcome === "scatter" ? 1 : profile.normalSymbols[0];
      }
      return board;
    }

    function freeSnapshot(awarded = 0) {
      if (!state.free) return null;
      return {
        accumulatedWin: state.free.accumulatedWin,
        remaining: state.free.remaining,
        total: state.free.total,
        awarded,
      };
    }

    function awardFreeSpins(scatterCount, request, totalBet) {
      const awarded = freeSpinAward(scatterCount);
      if (!awarded) return 0;
      if (!state.free) {
        state.free = {
          remaining: 0,
          total: 0,
          accumulatedWin: 0,
          roundAccumulatedWin: 0,
          totalBet,
          request: { ...request },
          counters: {},
          lastSid: null,
          rootSid: null,
        };
      }
      state.free.remaining += awarded;
      state.free.total += awarded;
      return awarded;
    }

    function makeResult(stage, details) {
      return {
        ...details,
        board: stage.board,
        originalBoard: stage.originalBoard,
        win: stage.win,
        ssb: stage.goldBefore,
        ss: stage.goldAfter,
        scatterCount: stage.scatterCount,
      };
    }

    function createCascade(mode, stage, nextGoldId, sid, details) {
      state.cascade = { mode, stage, nextGoldId, lastSid: sid, cascadeIndex: 1, ...details };
    }

    function initialSpin(request) {
      // The native controls and wallet share the same one-to-ten coin stakes.
      const totalBet = roundMoney(request.ml * request.cs);
      if (request.cs !== 1 || ![1,2,5,10,20,50,80,100].includes(totalBet)) {
        throw new Error("请选择1、2、5、10、20、50、80、100游戏币投注");
      }
      state.cascade = null;
      state.free = null;
      const forced = ["scatter", "free", "retrigger"].includes(state.testOutcome)
        ? "scatter"
        : (["win", "cascade"].includes(state.testOutcome) ? "win" : "lose");
      const originalBoard = state.testOutcome === "random"
        ? uniqueBoard(settings.baseHitChance)
        : testBoard(forced);
      state.testCascadeRemaining = state.testOutcome === "cascade" ? 3 : 0;
      const goldState = createGoldMap(originalBoard, false, settings, profile);
      const beforeBet = wallet.getBalance();
      const afterBet = wallet.debit(totalBet);
      const stage = prepareStage(originalBoard, goldState.gold, request, 1, profile);
      const awarded = awardFreeSpins(stage.scatterCount, request, totalBet);
      wallet.credit(stage.win.amount);
      const sid = transactionIds.next(request.previousId);
      if (state.free) {
        state.free.rootSid = sid;
        state.free.roundAccumulatedWin = stage.win.amount;
      }
      state.testRetriggerRemaining = state.testOutcome === "retrigger" ? 1 : 0;
      const nextStage = resolveNextStage({
        hasWin: stage.win.hasWin,
        freeSpinsRemaining: awarded,
      });
      const result = makeResult(stage, {
        sid, psid: sid, st: 1, nst: nextStage, multiplier: 1, mi: 0,
        hashIndex: 0,
        ml: request.ml, cs: request.cs, tb: totalBet, tbb: totalBet,
        tw: stage.win.amount, aw: stage.win.amount, np: roundMoney(stage.win.amount - totalBet),
        secondaryWin: stage.win.amount,
        blb: beforeBet, blab: afterBet, bl: wallet.getBalance(), fstc: {},
        freeSpins: freeSnapshot(awarded), reelState: null,
      });
      state.lastBoard = stage.board.slice();
      if (stage.win.hasWin) {
        createCascade("paid", stage, goldState.nextId, sid, {
          totalBet, request: { ...request }, accumulatedWin: stage.win.amount, rootSid: sid,
          featureAwarded: Boolean(awarded),
        });
      } else if (state.free) state.free.lastSid = sid;
      return result;
    }

    function cascadeSpin(request) {
      const pending = state.cascade;
      const freeMode = pending.mode === "free";
      const multipliers = freeMode ? FREE_MULTIPLIERS : CASCADE_MULTIPLIERS;
      const cascadeHitChance = freeMode
        ? settings.freeCascadeHitChance
        : settings.cascadeHitChance;
      const canCascade = pending.cascadeIndex < settings.maxCascadeCount;
      const refill = refillForHit(pending, cascadeHitChance, canCascade ? null : false);
      if (canCascade && state.testOutcome !== "random") {
        const forceWin = state.testOutcome === "cascade" && state.testCascadeRemaining > 0;
        refill.board = testBoard(forceWin ? "win" : "lose");
        state.testCascadeRemaining = Math.max(0, state.testCascadeRemaining - 1);
      }
      const multiplierIndex = Math.min(pending.cascadeIndex, multipliers.length - 1);
      const multiplier = multipliers[multiplierIndex];
      const stage = prepareStage(
        refill.board,
        refill.gold,
        pending.request,
        multiplier,
        profile,
      );
      const awarded = pending.featureAwarded
        ? 0
        : awardFreeSpins(stage.scatterCount, pending.request, pending.totalBet);
      pending.featureAwarded ||= Boolean(awarded);
      const beforeWin = wallet.getBalance();
      wallet.credit(stage.win.amount);
      if (freeMode) {
        state.free.accumulatedWin = roundMoney(state.free.accumulatedWin + stage.win.amount);
        state.free.roundAccumulatedWin = roundMoney(
          state.free.roundAccumulatedWin + stage.win.amount,
        );
        state.free.counters[22] = (state.free.counters[22] || 0) + 1;
      } else {
        pending.accumulatedWin = roundMoney(pending.accumulatedWin + stage.win.amount);
        if (state.free) {
          state.free.rootSid = pending.rootSid;
          state.free.roundAccumulatedWin = pending.accumulatedWin;
          state.free.counters[4] = pending.cascadeIndex;
        }
      }
      const sid = transactionIds.next(request.previousId);
      const continues = stage.win.hasWin && canCascade;
      const nextStage = resolveNextStage({
        hasWin: continues,
        freeMode,
        freeSpinsRemaining: state.free?.remaining || 0,
      });
      const accumulatedWin = freeMode
        ? state.free.roundAccumulatedWin
        : pending.accumulatedWin;
      const result = makeResult(stage, {
        sid, psid: pending.rootSid, st: freeMode ? 22 : 4, nst: nextStage,
        multiplier, mi: multiplierIndex,
        hashIndex: freeMode
          ? Object.values(state.free.counters).reduce((total, value) => total + value, 0)
          : pending.cascadeIndex,
        ml: pending.request.ml, cs: pending.request.cs,
        tb: 0, tbb: pending.totalBet, tw: stage.win.amount, aw: accumulatedWin,
        secondaryWin: freeMode ? state.free.accumulatedWin : accumulatedWin,
        np: stage.win.amount, blb: beforeWin, blab: beforeWin, bl: wallet.getBalance(),
        fstc: freeMode ? { ...state.free.counters } : { 4: pending.cascadeIndex },
        freeSpins: freeSnapshot(awarded),
        reelState: { added: refill.added, rnss: refill.rnss, bsb: refill.bsb },
      });
      state.lastBoard = stage.board.slice();
      if (continues) {
        Object.assign(pending, {
          stage, nextGoldId: refill.nextGoldId, lastSid: sid,
          cascadeIndex: pending.cascadeIndex + 1,
        });
      } else {
        state.cascade = null;
        if (state.free && nextStage === 21) state.free.lastSid = sid;
        else if (freeMode && nextStage === 1) state.free = null;
      }
      return result;
    }

    function freeSpin(request) {
      const free = state.free;
      free.remaining = Math.max(0, free.remaining - 1);
      free.counters[21] = (free.counters[21] || 0) + 1;
      const forceRetrigger = state.testOutcome === "retrigger"
        && state.testRetriggerRemaining > 0;
      const originalBoard = state.testOutcome === "random"
        ? uniqueBoard(settings.freeHitChance)
        : testBoard(forceRetrigger ? "scatter" : "lose");
      if (forceRetrigger) state.testRetriggerRemaining -= 1;
      const goldState = createGoldMap(originalBoard, true, settings, profile);
      const stage = prepareStage(
        originalBoard,
        goldState.gold,
        free.request,
        FREE_MULTIPLIERS[0],
        profile,
      );
      const awarded = awardFreeSpins(stage.scatterCount, free.request, free.totalBet);
      const beforeWin = wallet.getBalance();
      wallet.credit(stage.win.amount);
      free.accumulatedWin = roundMoney(free.accumulatedWin + stage.win.amount);
      free.roundAccumulatedWin = roundMoney(free.roundAccumulatedWin + stage.win.amount);
      const sid = transactionIds.next(request.previousId);
      const nextStage = resolveNextStage({
        hasWin: stage.win.hasWin,
        freeMode: true,
        freeSpinsRemaining: free.remaining,
      });
      const result = makeResult(stage, {
        sid, psid: free.rootSid, st: 21, nst: nextStage,
        multiplier: FREE_MULTIPLIERS[0], mi: 0,
        hashIndex: Object.values(free.counters).reduce((total, value) => total + value, 0),
        ml: free.request.ml, cs: free.request.cs,
        tb: 0, tbb: free.totalBet, tw: stage.win.amount, aw: free.roundAccumulatedWin,
        secondaryWin: free.accumulatedWin,
        np: stage.win.amount, blb: beforeWin, blab: beforeWin, bl: wallet.getBalance(),
        fstc: { ...free.counters }, freeSpins: freeSnapshot(awarded), reelState: null,
      });
      state.lastBoard = stage.board.slice();
      if (stage.win.hasWin) {
        createCascade("free", stage, goldState.nextId, sid, {
          totalBet: free.totalBet, request: { ...free.request }, rootSid: free.rootSid,
          featureAwarded: Boolean(awarded),
        });
      } else if (nextStage === 21) free.lastSid = sid;
      else state.free = null;
      return result;
    }

    function spin(input) {
      const request = parseSpinRequest(input, { cs: 1, ml: 1 });
      applyQueuedTestOutcome();
      let result;
      if (state.cascade && request.previousId === state.cascade.lastSid) result = cascadeSpin(request);
      else if (state.free && request.previousId === state.free.lastSid) result = freeSpin(request);
      else result = initialSpin(request);
      return encodeResponse(result, profile);
    }

    function setTestOutcome(outcome) {
      const allowed = new Set(["random", "lose", "win", "cascade", "scatter", "free", "retrigger"]);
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
          feature: state.free ? { ...state.free } : null,
          roundActive: roundActive(),
          testOutcome: state.testOutcome,
          queuedTestOutcome: state.queuedTestOutcome,
        };
      },
    };
  }

  function createOfflineSpinEngine(options) {
    const engine = createMahjongWays2Engine(options);
    return {
      spin(requestBytes) {
        return engine.spin({ plainBytes: requestBytes });
      },
      getBalance() {
        return engine.snapshot().balance;
      },
      setTestOutcome: engine.setTestOutcome,
      snapshot: engine.snapshot,
    };
  }

  function detectedBoardSize(context) {
    const board = context?.fingerprint?.responseFields?.[53];
    const original = context?.fingerprint?.responseFields?.[103];
    const supported = (board?.packedLengths || [])
      .filter((length) => length > 0 && length <= 256);
    return supported.find((length) => original?.packedLengths?.includes(length)) || null;
  }

  function matches(_manifest, context) {
    const protocols = context?.fingerprint?.protocols || [];
    const fields = context?.fingerprint?.responseFields || {};
    return protocols.includes("pg-shuffle-protobuf:11")
      && Boolean(detectedBoardSize(context))
      && fields[3]?.wire === 0
      && fields[4]?.wire === 0
      && fields[108]?.wire === 2
      && fields[113]?.wire === 0;
  }

  function createEngineOptions(_manifest, context) {
    const boardSize = detectedBoardSize(context);
    if (boardSize === 30 || boardSize === 35) {
      return {
        profile: boardSize === 30 ? "mahjong-ways" : "mahjong-ways-2",
      };
    }
    const board = context?.spec?.board;
    const reelCount = board?.reelCount;
    const reelLength = board?.uniformReelLength;
    if (!reelCount || !reelLength || reelCount * reelLength !== boardSize) return {};
    const normalSymbols = board.symbols.filter((symbol) => symbol > 1);
    const paytable = {};
    for (const symbol of normalSymbols) {
      const observed = context.spec.paytable?.[symbol] || {};
      paytable[symbol] = {};
      for (let match = 3; match <= reelCount; match += 1) {
        paytable[symbol][match] = Number(observed[match] ?? observed[String(match)] ?? 1);
      }
    }
    return {
      profile: "generated",
      generatedProfile: {
        reelLengths: Array(reelCount).fill(reelLength),
        reelOffsets: Array.from({ length: reelCount }, (__, reel) => reel * reelLength),
        visiblePositions: board.visiblePositions,
        normalSymbols,
        paytable,
      },
    };
  }

  return {
    id: "mahjong-ways-family",
    priority: 100,
    coverage: "game-family",
    capabilities: ["paid", "win", "cascade", "scatterTrigger", "freeSpin", "retrigger", "balance"],
    matches,
    createEngineOptions,
    createOfflineGameEngine: createMahjongWays2Engine,
    createOfflineSpinEngine,
    createMahjongWays2Engine,
  };
}));
