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

(function installPgClusterEngine(root, factory) {
  const core = typeof module === "object" && module.exports
    ? require("./pg-engine-core.js")
    : root.__PG_ENGINE_CORE__;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.__PG_OFFLINE_ENGINE_MODULE__ = api;
  root.createPgCluster6x6Engine = api.createPgCluster6x6Engine;
}(typeof globalThis === "object" ? globalThis : self, function pgClusterFactory(core) {
  "use strict";

  if (!core) throw new Error("PG engine core is required");
  const { createRandomTools, createTransactionIds, createWallet, roundMoney } = core;

  // Emoji Riches（114）：6×6 粘性赢奖重转。规则来自源站游戏规则文本、赔付表配置
  // （114/b978e8a0b1.3f501.json）和 workspaces/114-emoji-riches 的 407 条 Spin：
  // - 横竖相连 5 个以上同符号成为中奖组合，百搭可替代；
  // - 中奖时先不派彩：中奖符号、百搭和夺宝留在原位，其余格子重转；
  // - 重转后中奖格子增加则继续重转，否则按“当前组合总额 × 倍数”一次派彩；
  // - 基础局倍数 = 盘面百搭数 × 2（无百搭为 1）；免费局倍数 = 本轮免费累计百搭数 × 2；
  // - 一次旋转结束时盘面有 3 个以上夺宝触发 10 次免费旋转，每多 1 个加 2 次。
  const COLUMNS = 6;
  const ROWS = 6;
  const BOARD_SIZE = COLUMNS * ROWS;
  const WILD = 0;
  const SCATTER = 1;
  const PAYING_SYMBOLS = [2, 3, 4, 5, 6, 7, 8, 9];
  const SIZE_KEYS = Array.from({ length: 32 }, (_, index) => 36 - index);
  function table(values) {
    return Object.fromEntries(SIZE_KEYS.map((size, index) => [size, values[index]]));
  }
  const PAYTABLE = {
    2: table([4000, 3500, 3000, 2800, 2500, 2200, 1800, 1500, 1200, 1000, 800, 600, 400, 300, 250, 200,
      160, 140, 120, 100, 90, 80, 70, 60, 50, 40, 30, 25, 20, 15, 10, 8]),
    3: table([2500, 2000, 1500, 1000, 800, 600, 500, 400, 350, 300, 250, 200, 180, 160, 140, 120,
      100, 95, 90, 80, 75, 70, 40, 35, 30, 25, 18, 15, 12, 10, 7, 6]),
    4: table([1200, 400, 380, 360, 340, 320, 300, 280, 260, 240, 220, 200, 130, 120, 110, 100,
      95, 90, 85, 75, 65, 60, 25, 20, 18, 16, 14, 12, 10, 8, 6, 5]),
    5: table([1200, 400, 380, 360, 340, 320, 300, 280, 260, 240, 220, 200, 130, 120, 110, 100,
      95, 90, 80, 70, 60, 50, 25, 20, 18, 16, 14, 12, 10, 8, 6, 5]),
    6: table([1000, 360, 340, 320, 300, 280, 260, 240, 220, 200, 190, 180, 95, 90, 85, 80,
      75, 70, 65, 60, 55, 45, 18, 16, 14, 12, 10, 8, 6, 5, 4, 3]),
    7: table([1000, 360, 340, 320, 300, 280, 260, 240, 220, 200, 190, 180, 95, 90, 85, 80,
      75, 70, 65, 60, 55, 45, 18, 16, 14, 12, 10, 8, 6, 5, 4, 3]),
    8: table([800, 300, 280, 260, 240, 220, 200, 190, 180, 170, 160, 150, 80, 70, 65, 60,
      55, 50, 45, 40, 35, 30, 16, 14, 12, 10, 8, 6, 5, 4, 3, 2]),
    9: table([800, 300, 280, 260, 240, 220, 200, 190, 180, 170, 160, 150, 80, 70, 65, 60,
      55, 50, 45, 40, 35, 30, 16, 14, 12, 10, 8, 6, 5, 4, 3, 2]),
  };
  const BASE_BET_UNITS = 10;
  const DEFAULTS = {
    initialBalance: 100000,
    // 源站基础局新盘面的符号出现比例（%）。
    symbolWeights: { 2: 5.39, 3: 5.16, 4: 8.9, 5: 9.39, 6: 17.31, 7: 17.25, 8: 17.37, 9: 17.6 },
    wildChance: 0.0078,
    scatterChance: 0.0086,
    hitChance: null,
    cascadeChance: null,
    freeHitChance: null,
    freeCascadeChance: null,
    featureChance: 0,
    maxRespins: 20,
    freeSpinBase: 10,
    freeSpinPerExtraScatter: 2,
    // 采集中没有免费局重触发样本，前端路径未验证，因此免费局内最多 2 个夺宝。
    freeMaxScatters: 2,
    random: Math.random,
  };

  function hashMoney(value) {
    if (!value) return "0";
    return roundMoney(value).toFixed(6).replace(/0+$/u, "").replace(/\.$/u, ".0");
  }

  function neighbors(position) {
    const column = Math.floor(position / ROWS);
    const row = position % ROWS;
    const result = [];
    if (column > 0) result.push(position - ROWS);
    if (column < COLUMNS - 1) result.push(position + ROWS);
    if (row > 0) result.push(position - 1);
    if (row < ROWS - 1) result.push(position + 1);
    return result;
  }

  function clustersFor(board, symbol) {
    const unseen = new Set();
    board.forEach((value, position) => {
      if (value === symbol || value === WILD) unseen.add(position);
    });
    const groups = [];
    while (unseen.size) {
      const first = unseen.values().next().value;
      const queue = [first];
      const group = [];
      unseen.delete(first);
      while (queue.length) {
        const position = queue.shift();
        group.push(position);
        for (const adjacent of neighbors(position)) {
          if (!unseen.has(adjacent)) continue;
          unseen.delete(adjacent);
          queue.push(adjacent);
        }
      }
      if (group.length >= 5 && group.some((position) => board[position] === symbol)) {
        groups.push(group.sort((left, right) => left - right));
      }
    }
    return groups;
  }

  function payoutFor(symbol, size) {
    return PAYTABLE[symbol][Math.min(36, size)] || 0;
  }

  function createPgCluster6x6Engine(options = {}) {
    const settings = {
      ...DEFAULTS,
      ...options,
      symbolWeights: { ...DEFAULTS.symbolWeights, ...(options.symbolWeights || {}) },
    };
    const { chance, pick, shuffle } = createRandomTools(settings.random);
    const wallet = settings.wallet || createWallet(settings.initialBalance);
    const ids = createTransactionIds();
    const weighted = PAYING_SYMBOLS.map((symbol) => ({
      symbol,
      weight: Number(settings.symbolWeights[symbol] ?? 1),
    }));
    const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
    let pendingStage = 1;
    let round = null;
    let feature = null;
    let testOutcome = "random";
    let queuedOutcome = null;
    let forcedRespins = 0;
    let stageCounts = {};

    function parseRequest(input) {
      const params = input instanceof URLSearchParams
        ? input
        : new URLSearchParams(String(input || ""));
      const cs = Number(params.get("cs"));
      const ml = Number(params.get("ml"));
      return {
        cs: Number.isFinite(cs) && cs > 0 ? cs : 0.9,
        ml: Number.isFinite(ml) && ml > 0 ? ml : 10,
        pf: Number(params.get("pf")) || 2,
        wk: params.get("wk") || "0_C",
        previousId: params.get("id") || "0",
      };
    }

    function randomSymbol() {
      const value = settings.random();
      if (value < settings.wildChance) return WILD;
      if (value < settings.wildChance + settings.scatterChance) return SCATTER;
      let cursor = (value - settings.wildChance - settings.scatterChance)
        / (1 - settings.wildChance - settings.scatterChance) * totalWeight;
      for (const item of weighted) {
        cursor -= item.weight;
        if (cursor < 0) return item.symbol;
      }
      return weighted.at(-1).symbol;
    }

    function randomPayingSymbol() {
      let symbol;
      do symbol = randomSymbol(); while (symbol <= SCATTER);
      return symbol;
    }

    function capScatters(board, sticky) {
      const limit = round?.freeMode || feature ? settings.freeMaxScatters : Infinity;
      if (!Number.isFinite(limit)) return board;
      let count = board.filter((symbol, position) => symbol === SCATTER && sticky?.has(position)).length;
      board.forEach((symbol, position) => {
        if (symbol !== SCATTER || sticky?.has(position)) return;
        count += 1;
        if (count > limit) board[position] = randomPayingSymbol();
      });
      return board;
    }

    function evaluate(board, cs, ml) {
      const wp = {};
      const rwsp = {};
      const sw = {};
      const wsc = {};
      const clusters = [];
      const positions = new Set();
      let baseWin = 0;
      for (const symbol of PAYING_SYMBOLS) {
        const groups = clustersFor(board, symbol);
        if (!groups.length) continue;
        const payouts = groups.map((group) => payoutFor(symbol, group.length));
        const symbolWin = roundMoney(payouts.reduce((sum, payout) => sum + payout, 0) * cs * ml);
        wp[symbol] = groups;
        rwsp[symbol] = payouts;
        sw[symbol] = [symbolWin, symbolWin];
        wsc[symbol] = groups.reduce((sum, group) => sum + group.length, 0);
        for (const group of groups) {
          clusters.push({ symbol, group });
          group.forEach((position) => positions.add(position));
        }
        baseWin = roundMoney(baseWin + symbolWin);
      }
      const hasWin = clusters.length > 0;
      return {
        wp: hasWin ? wp : null,
        rwsp: hasWin ? rwsp : null,
        sw: hasWin ? sw : null,
        wsc: hasWin ? wsc : null,
        wpl: hasWin ? [...positions].sort((left, right) => left - right) : null,
        clusters,
        positions,
        baseWin,
        hasWin,
      };
    }

    function countOf(board, symbol) {
      return board.filter((value) => value === symbol).length;
    }

    function freshBoard(targetHit) {
      let board;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        board = capScatters(Array.from({ length: BOARD_SIZE }, randomSymbol), null);
        if (targetHit === null || evaluate(board, 1, 1).hasWin === targetHit) return board;
      }
      return board;
    }

    function respinBoard(sticky, previousPositions, targetGrowth) {
      let board;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        board = round.board.map((symbol, position) => (sticky.has(position) ? symbol : randomSymbol()));
        capScatters(board, sticky);
        if (targetGrowth === null) return board;
        const grew = [...evaluate(board, 1, 1).positions].some((position) => !previousPositions.has(position));
        if (grew === targetGrowth) return board;
      }
      return board;
    }

    function testBoard(outcome) {
      // 6 种符号按对角线排布，保证无相连组合。
      const filler = [2, 3, 4, 5, 6, 7];
      const board = Array.from({ length: BOARD_SIZE }, (_, position) => {
        const column = Math.floor(position / ROWS);
        const row = position % ROWS;
        return filler[(column + row * 2) % filler.length];
      });
      if (outcome === "win") [0, 1, 2, 3, 4].forEach((position) => { board[position] = 9; });
      if (outcome === "scatter") [14, 21, 28].forEach((position) => { board[position] = SCATTER; });
      return board;
    }

    function stickyPositions(board, evaluation) {
      const sticky = new Set(evaluation.positions);
      board.forEach((symbol, position) => {
        if (symbol === WILD || symbol === SCATTER) sticky.add(position);
      });
      return sticky;
    }

    function resultState(board, evaluation) {
      if (!evaluation.hasWin) return null;
      const rns = {};
      for (let column = 0; column < COLUMNS; column += 1) {
        rns[column] = board.slice(column * ROWS, column * ROWS + ROWS)
          .map((symbol, row) => (evaluation.positions.has(column * ROWS + row) ? -1 : symbol));
      }
      return {
        wcp: evaluation.clusters.map(({ group }) => group),
        swp: board.flatMap((symbol, position) => (
          symbol === WILD && !evaluation.positions.has(position) ? [position] : []
        )),
        ssp: board.flatMap((symbol, position) => (symbol === SCATTER ? [position] : [])),
        rns,
      };
    }

    function freeState() {
      if (!feature) return null;
      return {
        gml: feature.gml,
        s: feature.remaining,
        ts: feature.total,
        as: feature.lastAdded || 0,
        aw: roundMoney(feature.accumulatedWin),
      };
    }

    function hashBoard(sequence, board, evaluation, multiplier, totalBet, award) {
      const rows = Array.from({ length: ROWS }, (_, row) => (
        Array.from({ length: COLUMNS }, (__, column) => board[column * ROWS + row]).join(";")
      ));
      const parts = [`${sequence}:${rows.join("#")}`];
      const mv = hashMoney(totalBet);
      for (const { symbol, group } of evaluation.clusters) {
        const encoded = group.map((position) => `${Math.floor(position / ROWS)}${position % ROWS}`).join("");
        parts.push(`R#${symbol}#${encoded}#MV#${mv}#MT#${multiplier}`);
      }
      if (!evaluation.hasWin) parts.push(`MV#${mv}#MT#${multiplier}`);
      parts.push(`MG#${hashMoney(award)}`);
      return `${parts.join("#")}#`;
    }

    function winType(award, totalBet) {
      const ratio = totalBet > 0 ? award / totalBet : 0;
      if (ratio >= 35) return 4;
      if (ratio >= 15) return 3;
      if (ratio >= 5) return 2;
      if (ratio >= 3) return 1;
      return -1;
    }

    function freeMultiplier() {
      return feature.wildCount ? feature.wildCount * 2 : 1;
    }

    function baseMultiplier(board) {
      const wilds = countOf(board, WILD);
      return wilds ? wilds * 2 : 1;
    }

    function awardFor(scatterCount) {
      if (scatterCount < 3) return 0;
      return settings.freeSpinBase + (scatterCount - 3) * settings.freeSpinPerExtraScatter;
    }

    function response({ stage, nextStage, request, board, evaluation, beforeBalance,
      afterBet, bet, award = 0, stageWin, currentWin, final = false }) {
      if (stage !== 1) stageCounts[stage] = (stageCounts[stage] || 0) + 1;
      const sid = ids.next(request.previousId);
      if (!round.rootSid) round.rootSid = sid;
      const sequence = stage === 1 ? 0 : Object.values(stageCounts).reduce((sum, value) => sum + value, 0);
      const overallAward = feature
        ? roundMoney((feature.entryAward || 0) + (feature.accumulatedWin || 0))
        : award;
      const spin = {
        wp: evaluation.wp,
        lw: null,
        orl: board,
        sw: evaluation.sw,
        sc: countOf(board, SCATTER),
        wsc: evaluation.wsc,
        wpl: evaluation.wpl,
        cls: null,
        gml: round.multiplier,
        stw: roundMoney(stageWin),
        rs: resultState(board, evaluation),
        fs: freeState(),
        acw: roundMoney(stageWin),
        gwt: final ? winType(award, round.totalBet) : -1,
        pmt: null,
        ab: null,
        ml: request.ml,
        cs: request.cs,
        rl: board,
        ctw: roundMoney(currentWin),
        cwc: final ? 1 : 0,
        fstc: stage === 1 ? null : { ...stageCounts },
        pcwc: 0,
        rwsp: evaluation.rwsp,
        hashr: hashBoard(sequence, board, evaluation, round.multiplier, stage === 1 ? bet : 0, award),
        fb: null,
        sid,
        psid: round.rootSid,
        st: stage,
        nst: nextStage,
        pf: request.pf,
        aw: overallAward,
        wid: 0,
        wt: "C",
        wk: request.wk,
        wbn: null,
        wfg: null,
        blb: roundMoney(beforeBalance),
        blab: roundMoney(afterBet),
        bl: wallet.getBalance(),
        tb: bet,
        tbb: round.totalBet,
        tw: award,
        np: roundMoney((stage === 1 ? -bet : 0) + award),
        ocr: null,
        mr: null,
        ge: feature && nextStage !== 1 ? [2, 11] : [1, 11],
      };
      round.lastSid = sid;
      return { dt: { si: spin }, err: null };
    }

    function finishSpin(scatterCount) {
      // 一次旋转（含全部重转）结束：结算触发或免费局剩余次数。
      if (round.freeMode) {
        feature.gml = round.multiplier;
        if (feature.remaining > 0) return 21;
        return 1;
      }
      const awarded = awardFor(scatterCount);
      if (awarded) {
        feature = {
          remaining: awarded,
          total: awarded,
          accumulatedWin: 0,
          entryAward: round.award || 0,
          gml: 1,
          wildCount: 0,
          lastAdded: 0,
          totalBet: round.totalBet,
          request: round.request,
          rootSid: round.rootSid,
        };
        return 21;
      }
      return 1;
    }

    function startStage(request, freeMode) {
      const stage = freeMode ? 21 : 1;
      const beforeBalance = wallet.getBalance();
      const totalBet = freeMode ? feature.totalBet : roundMoney(BASE_BET_UNITS * request.cs * request.ml);
      if (!freeMode && (![1,2,5,10,20,50,80,100].includes(totalBet))) throw new Error("请选择1、2、5、10、20、50、80、100游戏币投注");
      const bet = freeMode ? 0 : totalBet;
      const afterBet = freeMode ? beforeBalance : wallet.debit(bet);
      if (!freeMode) {
        feature = null;
        stageCounts = {};
      } else {
        feature.remaining = Math.max(0, feature.remaining - 1);
        feature.lastAdded = 0;
      }
      const spinRequest = freeMode ? feature.request : request;
      round = {
        request: { ...spinRequest, previousId: request.previousId },
        totalBet,
        freeMode,
        rootSid: freeMode ? feature.rootSid : null,
        respins: 0,
        award: 0,
      };
      let board;
      if (testOutcome === "random") {
        const trigger = !freeMode && chance(settings.featureChance);
        const hitChance = freeMode ? settings.freeHitChance : settings.hitChance;
        board = freshBoard(Number.isFinite(hitChance) ? chance(hitChance) : null);
        if (trigger) {
          const free = shuffle(board.map((_, position) => position)
            .filter((position) => board[position] !== SCATTER && board[position] !== WILD));
          let have = countOf(board, SCATTER);
          for (const position of free) {
            if (have >= 3) break;
            board[position] = SCATTER;
            have += 1;
          }
        }
      } else if (freeMode) {
        board = testBoard(["win", "cascade"].includes(testOutcome) ? "win" : "lose");
      } else {
        board = testBoard(["scatter", "free"].includes(testOutcome)
          ? "scatter"
          : (["win", "cascade"].includes(testOutcome) ? "win" : "lose"));
      }
      forcedRespins = testOutcome === "cascade" ? 1 : 0;
      if (freeMode) feature.wildCount += countOf(board, WILD);
      round.board = board;
      round.multiplier = freeMode ? freeMultiplier() : baseMultiplier(board);
      const evaluation = evaluate(board, round.request.cs, round.request.ml);
      round.evaluation = evaluation;
      round.sticky = stickyPositions(board, evaluation);
      round.stageWin = evaluation.baseWin;
      let nextStage;
      if (evaluation.hasWin) {
        nextStage = freeMode ? 22 : 4;
      } else {
        nextStage = finishSpin(countOf(board, SCATTER));
      }
      pendingStage = nextStage;
      return response({
        stage, nextStage, request: round.request, board, evaluation, beforeBalance, afterBet, bet,
        stageWin: evaluation.baseWin, currentWin: evaluation.baseWin,
      });
    }

    function respinStage(request) {
      const stage = round.freeMode ? 22 : 4;
      const beforeBalance = wallet.getBalance();
      round.request.previousId = request.previousId;
      const previous = round.evaluation;
      const canGrow = round.respins < settings.maxRespins;
      let targetGrowth;
      if (!canGrow) targetGrowth = false;
      else if (testOutcome !== "random") targetGrowth = forcedRespins > 0;
      else {
        const growChance = round.freeMode
          ? (settings.freeCascadeChance ?? settings.cascadeChance)
          : settings.cascadeChance;
        targetGrowth = Number.isFinite(growChance) ? chance(growChance) : null;
      }
      forcedRespins = Math.max(0, forcedRespins - 1);
      let board = respinBoard(round.sticky, previous.positions, targetGrowth);
      if (testOutcome !== "random" && targetGrowth) {
        // 测试模式：把一个与现有组合相邻的格子改成同符号，保证组合增长。
        const { symbol, group } = previous.clusters[0];
        const frontier = group.flatMap(neighbors).find((position) => !round.sticky.has(position));
        if (frontier !== undefined) board[frontier] = symbol;
      }
      round.respins += 1;
      if (round.freeMode) {
        feature.wildCount += board.filter((symbol, position) => (
          symbol === WILD && !round.sticky.has(position)
        )).length;
        round.multiplier = freeMultiplier();
      } else {
        round.multiplier = baseMultiplier(board);
      }
      const evaluation = evaluate(board, round.request.cs, round.request.ml);
      const grew = [...evaluation.positions].some((position) => !previous.positions.has(position));
      round.board = board;
      round.evaluation = evaluation;
      round.sticky = stickyPositions(board, evaluation);
      const previousWin = round.stageWin;
      round.stageWin = evaluation.baseWin;
      if (grew) {
        pendingStage = stage;
        return response({
          stage, nextStage: stage, request: round.request, board, evaluation, beforeBalance,
          afterBet: beforeBalance, bet: 0,
          stageWin: evaluation.baseWin, currentWin: roundMoney(evaluation.baseWin - previousWin),
        });
      }
      const award = roundMoney(evaluation.baseWin * round.multiplier);
      wallet.credit(award);
      round.award = award;
      if (round.freeMode) feature.accumulatedWin = roundMoney(feature.accumulatedWin + award);
      const nextStage = finishSpin(countOf(board, SCATTER));
      pendingStage = nextStage;
      return response({
        stage, nextStage, request: round.request, board, evaluation, beforeBalance,
        afterBet: beforeBalance, bet: 0, award,
        stageWin: evaluation.baseWin, currentWin: roundMoney(award - evaluation.baseWin), final: true,
      });
    }

    function spin(requestBody) {
      const request = parseRequest(requestBody);
      const continuing = round && request.previousId === round.lastSid;
      if (continuing && (pendingStage === 4 || pendingStage === 22)) return respinStage(request);
      if (continuing && pendingStage === 21 && feature?.remaining > 0) return startStage(request, true);
      if (queuedOutcome !== null) {
        testOutcome = queuedOutcome;
        queuedOutcome = null;
      }
      pendingStage = 1;
      return startStage(request, false);
    }

    function setTestOutcome(outcome) {
      const allowed = new Set(["random", "lose", "win", "cascade", "scatter", "free"]);
      const selected = allowed.has(outcome) ? outcome : "random";
      if (pendingStage !== 1) queuedOutcome = selected;
      else testOutcome = selected;
      return selected;
    }

    function snapshot() {
      return {
        balance: wallet.getBalance(),
        pendingStage,
        feature: feature && pendingStage !== 1 ? { ...feature } : null,
        testOutcome,
        queuedOutcome,
      };
    }

    return { setTestOutcome, snapshot, spin };
  }

  function matches(_manifest, context) {
    const json = context?.fingerprint?.json;
    const stateKeys = new Set(json?.resultStateKeys || []);
    const spinKeys = new Set(json?.spinKeys || []);
    return context?.fingerprint?.protocols?.includes("json")
      && json?.boardLengths?.includes(36)
      && json?.nestedWinPositions
      && json?.arrayWinPayouts
      && ["wcp", "ssp", "rns"].every((key) => stateKeys.has(key))
      && ["gml", "stw", "acw"].every((key) => spinKeys.has(key));
  }

  return {
    id: "pg-cluster-6x6",
    priority: 110,
    coverage: "game-family",
    capabilities: ["paid", "win", "cascade", "scatterTrigger", "freeSpin", "balance"],
    matches,
    createOfflineGameEngine(options) {
      const engine = createPgCluster6x6Engine(options);
      return {
        setTestOutcome: engine.setTestOutcome,
        spin(request) {
          return engine.spin(request.text);
        },
        snapshot: engine.snapshot,
      };
    },
    createPgCluster6x6Engine,
  };
}));
