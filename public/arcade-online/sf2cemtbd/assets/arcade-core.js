"use strict";
var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
const $ = (s) => document.querySelector(s === "#status" ? "#arcade-core-status" : s), hex = (v, n = 6) => (v >>> 0).toString(16).toUpperCase().padStart(n, "0");
let pkg = [], regions = { main: null, gfx: null, z80: null, oki: null }, spec = null, gfxPage = 0, disasmPC = 0;
let currentZipName = "", romFolderFiles = [], romFolderCRC = /* @__PURE__ */ new Map(), romFolderName = /* @__PURE__ */ new Map(), romFolderZip = /* @__PURE__ */ new Map(), romEntryCache = /* @__PURE__ */ new Map();
let machine = null, running = false, raf = 0, lastTick = 0, emuAcc = 0, screenImage = null, screen32 = null, screenPalette32 = null, screenPaletteWords = null, tileCache = /* @__PURE__ */ new Map(), runtimeSpeed = 1;
let runtimeMonitor = false, renderModulo = 2, audioEngine = null, audioWanted = true;
const CPS_CPU_HZ = 1e7, CPS_CPU_HZ_DASH = 12e6, CPS_Z80_HZ = 3579545, CPS_QSOUND_Z80_HZ = 8e6;
const CPS_PIXEL_HZ = 8e6, CPS_HTOTAL = 512, CPS_LINES = 262, CPS_FPS = CPS_PIXEL_HZ / CPS_HTOTAL / CPS_LINES, CPS_VISIBLE_Y = 16, CPS_VISIBLE_H = 224;
function sgn(v, b) {
  if (b === 32) return v | 0;
  const m = 1 << b - 1;
  return v & m ? v - (1 << b) : v;
}
function s8x(v) {
  return v << 24 >> 24;
}
function s16x(v) {
  return v << 16 >> 16;
}
function maskSize(sz) {
  return sz === 1 ? 255 : sz === 2 ? 65535 : 4294967295;
}
function signSize(sz) {
  return sz === 1 ? 128 : sz === 2 ? 32768 : 2147483648;
}
class EARef {
  constructor(cpu) {
    this.cpu = cpu;
    this.bus = cpu.bus;
    this.mode = 0;
    this.reg = 0;
    this.sz = 0;
    this.kind = "mem";
    this.addr = 0;
    this.imm = 0;
    this.post = 0;
    this.finished = false;
  }
  set(mode, reg, sz, kind, addr, imm, post) {
    this.mode = mode;
    this.reg = reg;
    this.sz = sz;
    this.kind = kind;
    this.addr = addr;
    this.imm = imm;
    this.post = post;
    this.finished = false;
    return this;
  }
  read() {
    const c = this.cpu, b = this.bus;
    if (this.kind === "D") return c.regGet("D", this.reg, this.sz);
    if (this.kind === "A") return c.regGet("A", this.reg, this.sz);
    if (this.kind === "imm") return this.imm >>> 0;
    return this.sz === 1 ? b.read8(this.addr) : this.sz === 2 ? b.read16(this.addr) : b.read32(this.addr);
  }
  write(v) {
    const c = this.cpu, b = this.bus;
    if (this.kind === "D") c.regSet("D", this.reg, this.sz, v);
    else if (this.kind === "A") c.regSet("A", this.reg, this.sz, v);
    else if (this.kind === "imm") throw new Error("Write immediate");
    else if (this.sz === 1) b.write8(this.addr, v);
    else if (this.sz === 2) b.write16(this.addr, v);
    else b.write32(this.addr, v);
  }
  finish() {
    if (!this.finished && this.post) {
      this.cpu.A[this.reg] = this.cpu.A[this.reg] + this.post >>> 0;
      this.finished = true;
    }
  }
  address() {
    if (this.kind !== "mem") throw new Error("EA not address");
    return this.addr >>> 0;
  }
}
class M68K {
  constructor(bus) {
    this.bus = bus;
    this.D = new Uint32Array(8);
    this.A = new Uint32Array(8);
    this.tracePC = new Uint32Array(128);
    this.traceOP = new Uint16Array(128);
    this.tracePos = 0;
    this.traceCount = 0;
    this.traceDivider = 0;
    this._ea = new EARef(this);
    this.reset();
  }
  reset() {
    this.D.fill(0);
    this.A.fill(0);
    this.SR = 9984;
    this.USP = 0;
    this.SSP = 0;
    this.cycles = 0;
    this.halted = false;
    this.stopped = false;
    this.reason = "";
    this.A[7] = this.bus.read32(0) >>> 0;
    this.SSP = this.A[7] >>> 0;
    this.PC = this.bus.read32(4) & 16777215;
    this.tracePos = 0;
    this.traceCount = 0;
    this.traceDivider = 0;
  }
  // 68000 has distinct user and supervisor stack pointers. A7 always names the
  // currently active one; USP/SSP retain the inactive/current physical stacks.
  // CPS-1 games use RTE to enter user mode during startup, so collapsing both
  // stacks (as the early Neo Geo-derived core did) corrupts return addresses.
  supervisor() {
    return !!(this.SR & 8192);
  }
  swapStackForSR(newSR) {
    const oldS = !!(this.SR & 8192), newS = !!(newSR & 8192);
    if (oldS === newS) return;
    if (oldS) {
      this.SSP = this.A[7] >>> 0;
      this.A[7] = this.USP >>> 0;
    } else {
      this.USP = this.A[7] >>> 0;
      this.A[7] = this.SSP >>> 0;
    }
  }
  setSRFull(v) {
    v &= 65535;
    this.swapStackForSR(v);
    this.SR = v;
  }
  enterSupervisor() {
    if (!(this.SR & 8192)) {
      this.USP = this.A[7] >>> 0;
      this.A[7] = this.SSP >>> 0;
      this.SR |= 8192;
    }
  }
  flag(bit) {
    return !!(this.SR & 1 << bit);
  }
  setFlag(bit, on) {
    if (on) this.SR |= 1 << bit;
    else this.SR &= ~(1 << bit);
  }
  ccClear() {
    this.SR &= ~15;
  }
  setNZ(v, sz) {
    const m = maskSize(sz), s = signSize(sz), x = v & m;
    this.setFlag(3, (x & s) !== 0);
    this.setFlag(2, x === 0);
  }
  logicFlags(v, sz) {
    const x = v & maskSize(sz);
    this.SR = this.SR & ~15 | (x === 0 ? 4 : 0) | (x & signSize(sz) ? 8 : 0);
  }
  addFlags(a, b, r, sz, withX = true) {
    const m = maskSize(sz), sb = signSize(sz), aa = (a & m) >>> 0, bb = (b & m) >>> 0, rr = r & m, sum = aa + bb;
    const c = sum > m, v = (~(aa ^ bb) & (rr ^ aa) & sb) >>> 0 !== 0;
    this.setNZ(rr, sz);
    this.setFlag(1, v);
    this.setFlag(0, c);
    if (withX) this.setFlag(4, c);
  }
  subFlags(a, b, r, sz, withX = true) {
    const m = maskSize(sz), sb = signSize(sz), aa = (a & m) >>> 0, bb = (b & m) >>> 0, rr = r & m;
    const c = aa < bb, v = ((aa ^ bb) & (rr ^ aa) & sb) >>> 0 !== 0;
    this.setNZ(rr, sz);
    this.setFlag(1, v);
    this.setFlag(0, c);
    if (withX) this.setFlag(4, c);
  }
  bcdAdd8(a, b, x) {
    let lo = (a & 15) + (b & 15) + x, adj = lo > 9 ? 6 : 0, sum = (a & 255) + (b & 255) + x + adj, carry = sum > 153;
    if (carry) sum += 96;
    return [sum & 255, carry];
  }
  bcdSub8(a, b, x) {
    let lo = (a & 15) - (b & 15) - x, r = (a & 255) - (b & 255) - x;
    if (lo < 0) r -= 6;
    const borrow = r < 0;
    if (borrow) r -= 96;
    return [r & 255, borrow];
  }
  bcdFlags(r, c) {
    if (r !== 0) this.setFlag(2, false);
    this.setFlag(0, c);
    this.setFlag(4, c);
  }
  fetch16() {
    const v = this.bus.read16(this.PC);
    this.PC = this.PC + 2 & 16777215;
    return v;
  }
  fetch32() {
    const v = this.bus.read32(this.PC);
    this.PC = this.PC + 4 & 16777215;
    return v;
  }
  push16(v) {
    this.A[7] = this.A[7] - 2 >>> 0;
    this.bus.write16(this.A[7], v);
  }
  push32(v) {
    this.A[7] = this.A[7] - 4 >>> 0;
    this.bus.write32(this.A[7], v);
  }
  pop16() {
    const v = this.bus.read16(this.A[7]);
    this.A[7] = this.A[7] + 2 >>> 0;
    return v;
  }
  pop32() {
    const v = this.bus.read32(this.A[7]);
    this.A[7] = this.A[7] + 4 >>> 0;
    return v;
  }
  cond(c) {
    const s = this.SR;
    switch (c & 15) {
      case 0:
        return true;
      case 1:
        return false;
      case 2:
        return !(s & 5);
      case 3:
        return !!(s & 5);
      case 4:
        return !(s & 1);
      case 5:
        return !!(s & 1);
      case 6:
        return !(s & 4);
      case 7:
        return !!(s & 4);
      case 8:
        return !(s & 2);
      case 9:
        return !!(s & 2);
      case 10:
        return !(s & 8);
      case 11:
        return !!(s & 8);
    }
    const equal = !!(s & 8) === !!(s & 2);
    switch (c & 15) {
      case 12:
        return equal;
      case 13:
        return !equal;
      case 14:
        return !(s & 4) && equal;
      default:
        return !!(s & 4) || !equal;
    }
  }
  regGet(kind, r, sz) {
    const v = kind === "D" ? this.D[r] : this.A[r];
    return sz === 1 ? v & 255 : sz === 2 ? v & 65535 : v >>> 0;
  }
  regSet(kind, r, sz, v) {
    if (kind === "A") {
      this.A[r] = v >>> 0;
      return;
    }
    if (sz === 1) this.D[r] = (this.D[r] & 4294967040 | v & 255) >>> 0;
    else if (sz === 2) this.D[r] = (this.D[r] & 4294901760 | v & 65535) >>> 0;
    else this.D[r] = v >>> 0;
  }
  indexValue(ext) {
    const isA = !!(ext & 32768), r = ext >>> 12 & 7, long = !!(ext & 2048);
    let v = isA ? this.A[r] : this.D[r];
    if (!long) v = sgn(v & 65535, 16);
    return v | 0;
  }
  ea(mode, reg, sz, allowImm = true) {
    let kind = "mem", addr = 0, imm = 0, post = 0;
    if (mode === 0) kind = "D";
    else if (mode === 1) kind = "A";
    else if (mode === 2) addr = this.A[reg] & 16777215;
    else if (mode === 3) {
      addr = this.A[reg] & 16777215;
      post = sz === 1 && reg === 7 ? 2 : sz;
    } else if (mode === 4) {
      const n = sz === 1 && reg === 7 ? 2 : sz;
      this.A[reg] = this.A[reg] - n >>> 0;
      addr = this.A[reg] & 16777215;
    } else if (mode === 5) {
      addr = this.A[reg] + sgn(this.fetch16(), 16) & 16777215;
    } else if (mode === 6) {
      const e = this.fetch16();
      addr = this.A[reg] + sgn(e & 255, 8) + this.indexValue(e) & 16777215;
    } else if (mode === 7) {
      if (reg === 0) addr = sgn(this.fetch16(), 16) & 16777215;
      else if (reg === 1) addr = this.fetch32() & 16777215;
      else if (reg === 2) {
        const d = sgn(this.fetch16(), 16);
        addr = this.PC - 2 + d & 16777215;
      } else if (reg === 3) {
        const e = this.fetch16();
        addr = this.PC - 2 + sgn(e & 255, 8) + this.indexValue(e) & 16777215;
      } else if (reg === 4 && allowImm) {
        kind = "imm";
        imm = sz === 1 ? this.fetch16() & 255 : sz === 2 ? this.fetch16() : this.fetch32();
      } else throw new Error("Invalid EA " + mode + "," + reg);
    } else throw new Error("Invalid EA " + mode + "," + reg);
    return this._ea.set(mode, reg, sz, kind, addr, imm, post);
  }
  eaCycles(mode, reg, sz) {
    const L = sz === 4;
    if (mode === 0 || mode === 1) return 0;
    if (mode === 2 || mode === 3) return L ? 8 : 4;
    if (mode === 4) return L ? 10 : 6;
    if (mode === 5) return L ? 12 : 8;
    if (mode === 6) return L ? 14 : 10;
    if (mode === 7) {
      if (reg === 0 || reg === 2) return L ? 12 : 8;
      if (reg === 1) return L ? 16 : 12;
      if (reg === 3) return L ? 14 : 10;
      if (reg === 4) return L ? 8 : 4;
    }
    return 0;
  }
  moveDstCycles(mode, reg, sz) {
    const L = sz === 4;
    if (mode === 0 || mode === 1) return 0;
    if (mode === 2 || mode === 3 || mode === 4) return L ? 8 : 4;
    if (mode === 5) return L ? 12 : 8;
    if (mode === 6) return L ? 14 : 10;
    if (mode === 7) {
      if (reg === 0) return L ? 12 : 8;
      if (reg === 1) return L ? 16 : 12;
    }
    return 0;
  }
  moveCycles(sm, sr, dm, dr, sz) {
    return 4 + this.eaCycles(sm, sr, sz) + this.moveDstCycles(dm, dr, sz);
  }
  aluToDnCycles(mode, reg, sz) {
    let base = sz === 4 ? 6 : 4;
    if (sz === 4 && (mode === 0 || mode === 7 && reg === 4)) base = 8;
    return base + this.eaCycles(mode, reg, sz);
  }
  aluToMemCycles(mode, reg, sz) {
    return (sz === 4 ? 12 : 8) + this.eaCycles(mode, reg, sz);
  }
  addaCycles(mode, reg, sz) {
    let base = sz === 4 ? 6 : 8;
    if (sz === 4 && (mode === 0 || mode === 7 && reg === 4)) base = 8;
    return base + this.eaCycles(mode, reg, sz);
  }
  cmpCycles(mode, reg, sz) {
    return (sz === 4 ? 6 : 4) + this.eaCycles(mode, reg, sz);
  }
  eorCycles(mode, reg, sz) {
    return mode === 0 ? sz === 4 ? 8 : 4 : (sz === 4 ? 12 : 8) + this.eaCycles(mode, reg, sz);
  }
  quickCycles(mode, reg, sz) {
    if (mode === 0) return sz === 4 ? 8 : 4;
    if (mode === 1) return 8;
    return (sz === 4 ? 12 : 8) + this.eaCycles(mode, reg, sz);
  }
  controlCycles(kind, mode, reg) {
    if (kind === "jmp") {
      if (mode === 2) return 8;
      if (mode === 5) return 10;
      if (mode === 6) return 14;
      if (mode === 7) return [10, 12, 10, 14][reg] || 10;
    }
    if (kind === "jsr") {
      if (mode === 2) return 16;
      if (mode === 5) return 18;
      if (mode === 6) return 22;
      if (mode === 7) return [18, 20, 18, 22][reg] || 18;
    }
    if (kind === "lea") {
      if (mode === 2) return 4;
      if (mode === 5) return 8;
      if (mode === 6) return 12;
      if (mode === 7) return [8, 12, 8, 12][reg] || 8;
    }
    if (kind === "pea") {
      if (mode === 2) return 12;
      if (mode === 5) return 16;
      if (mode === 6) return 20;
      if (mode === 7) return [16, 20, 16, 20][reg] || 16;
    }
    return 4;
  }
  calcEAAddress(mode, reg, sz = 2) {
    if (mode === 2 || mode === 3) return this.A[reg] >>> 0;
    if (mode === 4) {
      this.A[reg] = this.A[reg] - sz >>> 0;
      return this.A[reg];
    }
    if (mode === 5) return this.A[reg] + sgn(this.fetch16(), 16) >>> 0;
    if (mode === 6) {
      const e = this.fetch16();
      return this.A[reg] + sgn(e & 255, 8) + this.indexValue(e) >>> 0;
    }
    if (mode === 7 && reg === 0) return sgn(this.fetch16(), 16) >>> 0;
    if (mode === 7 && reg === 1) return this.fetch32() >>> 0;
    if (mode === 7 && reg === 2) {
      const d = sgn(this.fetch16(), 16);
      return this.PC - 2 + d >>> 0;
    }
    if (mode === 7 && reg === 3) {
      const e = this.fetch16();
      return this.PC - 2 + sgn(e & 255, 8) + this.indexValue(e) >>> 0;
    }
    throw new Error("Invalid address EA " + mode + "," + reg);
  }
  exception(vec, pcOverride = null) {
    const oldSR = this.SR & 65535, pc = pcOverride === null ? this.PC : pcOverride;
    this.enterSupervisor();
    this.SR &= ~32768;
    this.push32(pc);
    this.push16(oldSR);
    this.SSP = this.A[7] >>> 0;
    this.PC = this.bus.read32(vec * 4 & 255) & 16777215;
    this.stopped = false;
    return 34;
  }
  interrupt(level) {
    var _a, _b;
    if (level <= (this.SR >>> 8 & 7)) return false;
    const oldSR = this.SR & 65535;
    this.enterSupervisor();
    this.SR = this.SR & ~1792 | (level & 7) << 8;
    this.SR &= ~32768;
    this.push32(this.PC);
    this.push16(oldSR);
    this.SSP = this.A[7] >>> 0;
    this.PC = this.bus.read32((24 + level) * 4) & 16777215;
    this.stopped = false;
    const ic = 44;
    this.cycles += ic;
    (_b = (_a = this.bus).advance) == null ? void 0 : _b.call(_a, ic);
    return true;
  }
  stopUnsupported(op, pc) {
    this.halted = true;
    this.reason = "Unsupported opcode $".concat(hex(op, 4), " at $").concat(hex(pc, 6));
    return 4;
  }
  doMovem(op) {
    const dir = !!(op & 1024), sz = op & 64 ? 4 : 2, mode = op >>> 3 & 7, areg = op & 7, mask = this.fetch16();
    let addr, step = sz;
    const getReg = (i) => i < 8 ? this.D[i] : this.A[i - 8];
    const setReg = (i, v) => {
      if (i < 8) this.D[i] = v >>> 0;
      else this.A[i - 8] = v >>> 0;
    };
    if (!dir) {
      if (mode === 4) {
        addr = this.A[areg] >>> 0;
        for (let bit = 0; bit < 16; bit++) if (mask & 1 << bit) {
          const ri = 15 - bit;
          addr = addr - step >>> 0;
          let v = getReg(ri);
          if (sz === 2) this.bus.write16(addr, v);
          else this.bus.write32(addr, v);
        }
        this.A[areg] = addr >>> 0;
      } else {
        addr = this.calcEAAddress(mode, areg, sz);
        for (let i = 0; i < 16; i++) if (mask & 1 << i) {
          const v = getReg(i);
          if (sz === 2) this.bus.write16(addr, v);
          else this.bus.write32(addr, v);
          addr = addr + step >>> 0;
        }
      }
    } else {
      addr = this.calcEAAddress(mode, areg, sz);
      for (let i = 0; i < 16; i++) if (mask & 1 << i) {
        let v = sz === 2 ? this.bus.read16(addr) : this.bus.read32(addr);
        if (sz === 2) v = s16x(v);
        setReg(i, v);
        addr = addr + step >>> 0;
      }
      if (mode === 3) this.A[areg] = addr >>> 0;
    }
    let n = 0, q = mask & 65535;
    while (q) {
      q &= q - 1;
      n++;
    }
    const per = sz === 4 ? 8 : 4;
    let base;
    if (dir) {
      if (mode === 2 || mode === 3) base = 12;
      else if (mode === 5) base = 16;
      else if (mode === 6) base = 18;
      else if (mode === 7) base = [16, 20, 16, 18][areg] || 16;
      else base = 12;
    } else {
      if (mode === 2 || mode === 4) base = 8;
      else if (mode === 5) base = 12;
      else if (mode === 6) base = 14;
      else if (mode === 7) base = [12, 16, 12, 14][areg] || 12;
      else base = 8;
    }
    return base + n * per;
  }
  doShift(op) {
    const sizeCode = op >>> 6 & 3;
    if (sizeCode !== 3) {
      const sz = [1, 2, 4][sizeCode], dir2 = !!(op & 256), reg2 = op & 7, type2 = op >>> 3 & 3, fromReg = !!(op & 32);
      let count = fromReg ? this.D[op >>> 9 & 7] & 63 : op >>> 9 & 7 || 8;
      let v2 = this.regGet("D", reg2, sz), m = maskSize(sz), sign2 = signSize(sz), last2 = 0, ov = false;
      const old = v2;
      for (let i = 0; i < count; i++) {
        if (type2 === 0) {
          if (dir2) {
            last2 = v2 & sign2 ? 1 : 0;
            const nv = v2 << 1 & m;
            if (((v2 ^ nv) & sign2) !== 0) ov = true;
            v2 = nv;
          } else {
            last2 = v2 & 1;
            v2 = (v2 >>> 1 | v2 & sign2) & m;
          }
        } else if (type2 === 1) {
          if (dir2) {
            last2 = v2 & sign2 ? 1 : 0;
            v2 = v2 << 1 & m;
          } else {
            last2 = v2 & 1;
            v2 = v2 >>> 1 & m;
          }
        } else if (type2 === 2) {
          const x = this.flag(4) ? 1 : 0;
          if (dir2) {
            last2 = v2 & sign2 ? 1 : 0;
            v2 = (v2 << 1 | x) & m;
          } else {
            last2 = v2 & 1;
            v2 = (v2 >>> 1 | (x ? sign2 : 0)) & m;
          }
          this.setFlag(4, !!last2);
        } else {
          if (dir2) {
            last2 = v2 & sign2 ? 1 : 0;
            v2 = (v2 << 1 | last2) & m;
          } else {
            last2 = v2 & 1;
            v2 = (v2 >>> 1 | (last2 ? sign2 : 0)) & m;
          }
        }
      }
      this.regSet("D", reg2, sz, v2);
      this.setNZ(v2, sz);
      this.setFlag(0, count ? !!last2 : false);
      this.setFlag(1, type2 === 0 ? ov : false);
      if (type2 < 2 && count) this.setFlag(4, !!last2);
      return (sz === 4 ? 8 : 6) + count * 2;
    }
    const dir = !!(op & 256), type = op >>> 9 & 3, mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 2, false);
    let v = e.read(), last = 0, sign = 32768;
    if (type === 0) {
      if (dir) {
        last = v & sign ? 1 : 0;
        const nv = v << 1 & 65535;
        this.setFlag(1, ((v ^ nv) & sign) !== 0);
        v = nv;
      } else {
        last = v & 1;
        v = (v >>> 1 | v & sign) & 65535;
        this.setFlag(1, false);
      }
    } else if (type === 1) {
      if (dir) {
        last = v & sign ? 1 : 0;
        v = v << 1 & 65535;
      } else {
        last = v & 1;
        v >>>= 1;
      }
      this.setFlag(1, false);
    } else if (type === 2) {
      const x = this.flag(4);
      if (dir) {
        last = v & sign ? 1 : 0;
        v = (v << 1 | (x ? 1 : 0)) & 65535;
      } else {
        last = v & 1;
        v = (v >>> 1 | (x ? sign : 0)) & 65535;
      }
      this.setFlag(4, !!last);
      this.setFlag(1, false);
    } else {
      if (dir) {
        last = v & sign ? 1 : 0;
        v = (v << 1 | last) & 65535;
      } else {
        last = v & 1;
        v = (v >>> 1 | (last ? sign : 0)) & 65535;
      }
      this.setFlag(1, false);
    }
    e.write(v);
    e.finish();
    this.setNZ(v, 2);
    this.setFlag(0, !!last);
    if (type < 2) this.setFlag(4, !!last);
    return 8 + this.eaCycles(mode, reg, 2);
  }
  step() {
    if (this.halted) return 0;
    if (this.stopped) {
      this.cycles += 4;
      this.bus.advance(4);
      const irq2 = this.bus.takeIRQ() || 0;
      if (irq2 && this.interrupt(irq2)) this.bus.ackIRQ(irq2);
      return 4;
    }
    const pc0 = this.PC, op = this.fetch16(), top = op >>> 12;
    let cyc = 8;
    try {
      if (top === 1 || top === 2 || top === 3) {
        const sz = top === 1 ? 1 : top === 2 ? 4 : 2, sm = op >>> 3 & 7, sr = op & 7, dm = op >>> 6 & 7, dr = op >>> 9 & 7;
        const src = this.ea(sm, sr, sz, true), v = src.read();
        src.finish();
        if (dm === 1) {
          if (sz === 1) return this.stopUnsupported(op, pc0);
          this.A[dr] = (sz === 2 ? s16x(v) : v) >>> 0;
        } else {
          const dst = this.ea(dm, dr, sz, false);
          dst.write(v);
          dst.finish();
          this.logicFlags(v, sz);
        }
        cyc = this.moveCycles(sm, sr, dm, dr, sz);
      } else if (top === 0) {
        if (op === 60) {
          this.SR = this.SR & 65280 | (this.SR | this.fetch16()) & 255;
          cyc = 20;
        } else if (op === 124) {
          this.setSRFull(this.SR | this.fetch16());
          cyc = 20;
        } else if (op === 572) {
          this.SR = this.SR & 65280 | this.SR & this.fetch16() & 255;
          cyc = 20;
        } else if (op === 636) {
          this.setSRFull(this.SR & this.fetch16());
          cyc = 20;
        } else if (op === 2620) {
          this.SR = this.SR & 65280 | (this.SR ^ this.fetch16()) & 255;
          cyc = 20;
        } else if (op === 2684) {
          this.setSRFull(this.SR ^ this.fetch16());
          cyc = 20;
        } else if ((op & 61752) === 264) {
          const dn = op >>> 9 & 7, an = op & 7, kind = op >>> 6 & 3, disp = sgn(this.fetch16(), 16), a = this.A[an] + disp & 16777215;
          if (kind === 0) {
            this.D[dn] = this.D[dn] & 4294901760 | this.bus.read8(a) << 8 | this.bus.read8(a + 2);
          } else if (kind === 1) {
            this.D[dn] = this.bus.read8(a) << 24 >>> 0 | this.bus.read8(a + 2) << 16 | this.bus.read8(a + 4) << 8 | this.bus.read8(a + 6);
          } else if (kind === 2) {
            const v = this.D[dn];
            this.bus.write8(a, v >>> 8 & 255);
            this.bus.write8(a + 2, v & 255);
          } else {
            const v = this.D[dn];
            this.bus.write8(a, v >>> 24 & 255);
            this.bus.write8(a + 2, v >>> 16 & 255);
            this.bus.write8(a + 4, v >>> 8 & 255);
            this.bus.write8(a + 6, v & 255);
          }
          cyc = 16;
        } else if ((op & 61696) === 256) {
          const dn = op >>> 9 & 7, kind = op >>> 6 & 3, mode = op >>> 3 & 7, reg = op & 7, sz = mode === 0 ? 4 : 1, e = this.ea(mode, reg, sz, false);
          let v = e.read(), bit = this.D[dn] & (mode === 0 ? 31 : 7), was = v >>> bit & 1;
          this.setFlag(2, !was);
          if (kind === 1) v ^= 1 << bit;
          else if (kind === 2) v &= ~(1 << bit);
          else if (kind === 3) v |= 1 << bit;
          if (kind) e.write(v);
          e.finish();
          cyc = mode === 0 ? [6, 8, 10, 8][kind] : (kind === 0 ? 4 : 8) + this.eaCycles(mode, reg, 1);
        } else if ((op & 65280) === 2048) {
          const bitNo = this.fetch16(), kind = op >>> 6 & 3, mode = op >>> 3 & 7, reg = op & 7, sz = mode === 0 ? 4 : 1, e = this.ea(mode, reg, sz, false);
          let v = e.read(), bit = bitNo & (mode === 0 ? 31 : 7), was = v >>> bit & 1;
          this.setFlag(2, !was);
          if (kind === 1) v ^= 1 << bit;
          else if (kind === 2) v &= ~(1 << bit);
          else if (kind === 3) v |= 1 << bit;
          if (kind) e.write(v);
          e.finish();
          cyc = mode === 0 ? [10, 12, 14, 12][kind] : (kind === 0 ? 8 : 12) + this.eaCycles(mode, reg, 1);
        } else {
          const base = op & 65280, scode = op >>> 6 & 3;
          if ([0, 512, 1024, 1536, 2560, 3072].includes(base) && scode < 3) {
            const sz = [1, 2, 4][scode], imm = sz === 1 ? this.fetch16() & 255 : sz === 2 ? this.fetch16() : this.fetch32(), mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, sz, false), a = e.read();
            let r;
            if (base === 0) {
              r = (a | imm) >>> 0;
              e.write(r);
              this.logicFlags(r, sz);
            } else if (base === 512) {
              r = (a & imm) >>> 0;
              e.write(r);
              this.logicFlags(r, sz);
            } else if (base === 1024) {
              r = a - imm >>> 0;
              e.write(r);
              this.subFlags(a, imm, r, sz);
            } else if (base === 1536) {
              r = a + imm >>> 0;
              e.write(r);
              this.addFlags(a, imm, r, sz);
            } else if (base === 2560) {
              r = (a ^ imm) >>> 0;
              e.write(r);
              this.logicFlags(r, sz);
            } else {
              r = a - imm >>> 0;
              this.subFlags(a, imm, r, sz, false);
            }
            e.finish();
            if (base === 3072) cyc = mode === 0 ? sz === 4 ? 14 : 8 : (sz === 4 ? 12 : 8) + this.eaCycles(mode, reg, sz);
            else cyc = mode === 0 ? sz === 4 ? 16 : 8 : (sz === 4 ? 20 : 12) + this.eaCycles(mode, reg, sz);
          } else cyc = this.stopUnsupported(op, pc0);
        }
      } else if (top === 4) {
        if (op === 20081) cyc = 4;
        else if (op === 20080) cyc = 132;
        else if (op === 20082) {
          this.setSRFull(this.fetch16());
          this.stopped = true;
          cyc = 4;
        } else if (op === 20083) {
          const ns = this.pop16(), npc = this.pop32() & 16777215;
          this.SSP = this.A[7] >>> 0;
          this.setSRFull(ns);
          this.PC = npc;
          cyc = 20;
        } else if (op === 20085) {
          this.PC = this.pop32() & 16777215;
          cyc = 16;
        } else if (op === 20086) {
          if (this.flag(1)) cyc = this.exception(7);
          else cyc = 4;
        } else if (op === 20087) {
          this.SR = this.SR & 65280 | this.pop16() & 255;
          this.PC = this.pop32() & 16777215;
          cyc = 20;
        } else if ((op & 65520) === 20032) {
          cyc = this.exception(32 + (op & 15));
        } else if ((op & 65528) === 20048) {
          const r = op & 7, disp = sgn(this.fetch16(), 16);
          this.push32(this.A[r]);
          this.A[r] = this.A[7];
          this.A[7] = this.A[7] + disp >>> 0;
          cyc = 16;
        } else if ((op & 65528) === 20056) {
          const r = op & 7;
          this.A[7] = this.A[r];
          this.A[r] = this.pop32();
          cyc = 12;
        } else if ((op & 65520) === 20064) {
          const r = op & 7;
          if (op & 8) {
            this.A[r] = this.USP;
          } else this.USP = this.A[r];
          cyc = 4;
        } else if ((op & 65472) === 20096) {
          const mode = op >>> 3 & 7, reg = op & 7, a = this.calcEAAddress(mode, reg, 4);
          this.push32(this.PC);
          this.PC = a & 16777215;
          cyc = this.controlCycles("jsr", mode, reg);
        } else if ((op & 65472) === 20160) {
          const mode = op >>> 3 & 7, reg = op & 7;
          this.PC = this.calcEAAddress(mode, reg, 4) & 16777215;
          cyc = this.controlCycles("jmp", mode, reg);
        } else if ((op & 61888) === 16832) {
          const mode = op >>> 3 & 7, reg = op & 7, a = this.calcEAAddress(mode, reg, 4);
          this.A[op >>> 9 & 7] = a;
          cyc = this.controlCycles("lea", mode, reg);
        } else if ((op & 65472) === 18432) {
          const mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 1, false), a = e.read(), q = this.bcdSub8(0, a, this.flag(4) ? 1 : 0);
          e.write(q[0]);
          e.finish();
          this.bcdFlags(q[0], q[1]);
          cyc = mode === 0 ? 6 : 8 + this.eaCycles(mode, reg, 1);
        } else if ((op & 65472) === 18496 && (op >>> 3 & 7) !== 0) {
          const mode = op >>> 3 & 7, reg = op & 7, a = this.calcEAAddress(mode, reg, 4);
          this.push32(a);
          cyc = this.controlCycles("pea", mode, reg);
        } else if ((op & 65528) === 18496) {
          const r = op & 7, v = this.D[r];
          this.D[r] = (v << 16 | v >>> 16) >>> 0;
          this.logicFlags(this.D[r], 4);
          cyc = 4;
        } else if ((op & 65528) === 18560) {
          const r = op & 7, v = sgn(this.D[r] & 255, 8) & 65535;
          this.D[r] = (this.D[r] & 4294901760 | v) >>> 0;
          this.logicFlags(v, 2);
          cyc = 4;
        } else if ((op & 65528) === 18624) {
          const r = op & 7, v = s16x(this.D[r]);
          this.D[r] = v;
          this.logicFlags(v, 4);
          cyc = 4;
        } else if ((op & 64384) === 18560) {
          cyc = this.doMovem(op);
        } else if ((op & 65472) === 16576) {
          const mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 2, false);
          e.write(this.SR);
          e.finish();
          cyc = mode === 0 ? 6 : 8 + this.eaCycles(mode, reg, 2);
        } else if ((op & 65472) === 17088) {
          const mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 2, false);
          e.write(this.SR & 255);
          e.finish();
          cyc = mode === 0 ? 6 : 8 + this.eaCycles(mode, reg, 2);
        } else if ((op & 65472) === 17600) {
          const mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 2, true);
          this.SR = this.SR & 65280 | e.read() & 255;
          e.finish();
          cyc = 12 + this.eaCycles(mode, reg, 2);
        } else if ((op & 65472) === 18112) {
          const mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 2, true), ns = e.read() & 65535;
          e.finish();
          this.setSRFull(ns);
          cyc = 12 + this.eaCycles(mode, reg, 2);
        } else if ((op & 65472) === 19136) {
          const mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 1, false), v = e.read();
          this.logicFlags(v, 1);
          e.write(v | 128);
          e.finish();
          cyc = mode === 0 ? 4 : 10 + this.eaCycles(mode, reg, 1);
        } else if ((op & 61888) === 16768) {
          const dn = op >>> 9 & 7, e = this.ea(op >>> 3 & 7, op & 7, 2, true), bound = sgn(e.read(), 16), v = this.D[dn] | 0;
          e.finish();
          this.setFlag(3, v < 0);
          this.setFlag(2, false);
          if (v < 0 || v > bound) cyc = this.exception(6);
          else cyc = 10;
        } else {
          const base = op & 65280, scode = op >>> 6 & 3;
          if ([16384, 16896, 17408, 17920, 18944].includes(base) && scode < 3) {
            const sz = [1, 2, 4][scode], e = this.ea(op >>> 3 & 7, op & 7, sz, false), a = e.read();
            let r = a;
            if (base === 16384) {
              const x = this.flag(4) ? 1 : 0;
              r = 0 - a - x >>> 0;
              e.write(r);
              this.subFlags(0, a + x, r, sz);
            } else if (base === 16896) {
              r = 0;
              e.write(0);
              this.logicFlags(0, sz);
            } else if (base === 17408) {
              r = 0 - a >>> 0;
              e.write(r);
              this.subFlags(0, a, r, sz);
            } else if (base === 17920) {
              r = ~a >>> 0;
              e.write(r);
              this.logicFlags(r, sz);
            } else this.logicFlags(a, sz);
            e.finish();
            const mode = op >>> 3 & 7, reg = op & 7;
            if (base === 18944) cyc = mode === 0 ? 4 : 4 + this.eaCycles(mode, reg, sz);
            else cyc = mode === 0 ? sz === 4 ? 6 : 4 : (sz === 4 ? 12 : 8) + this.eaCycles(mode, reg, sz);
          } else cyc = this.stopUnsupported(op, pc0);
        }
      } else if (top === 5) {
        if ((op & 61688) === 20680) {
          const c = op >>> 8 & 15, r = op & 7, d = sgn(this.fetch16(), 16);
          if (this.cond(c)) cyc = 12;
          else {
            let w = this.D[r] - 1 & 65535;
            this.D[r] = (this.D[r] & 4294901760 | w) >>> 0;
            if (w !== 65535) {
              this.PC = this.PC - 2 + d & 16777215;
              cyc = 10;
            } else cyc = 14;
          }
        } else if ((op & 61632) === 20672) {
          const c = op >>> 8 & 15, mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 1, false), on = this.cond(c);
          e.write(on ? 255 : 0);
          e.finish();
          cyc = mode === 0 ? on ? 6 : 4 : 8 + this.eaCycles(mode, reg, 1);
        } else {
          const data = op >>> 9 & 7 || 8, sub = !!(op & 256), scode = op >>> 6 & 3;
          if (scode === 3) cyc = this.stopUnsupported(op, pc0);
          else {
            const sz = [1, 2, 4][scode], mode = op >>> 3 & 7, r = op & 7;
            if (mode === 1) {
              this.A[r] = (sub ? this.A[r] - data : this.A[r] + data) >>> 0;
              cyc = 8;
            } else {
              const e = this.ea(mode, r, sz, false), a = e.read(), res = (sub ? a - data : a + data) >>> 0;
              e.write(res);
              e.finish();
              if (sub) this.subFlags(a, data, res, sz);
              else this.addFlags(a, data, res, sz);
              cyc = this.quickCycles(mode, r, sz);
            }
          }
        }
      } else if (top === 6) {
        const c = op >>> 8 & 15, wordDisp = (op & 255) === 0;
        let d = sgn(op & 255, 8), base = this.PC;
        if (wordDisp) {
          d = sgn(this.fetch16(), 16);
          base = this.PC - 2 & 16777215;
        }
        if (c === 1) {
          this.push32(this.PC);
          this.PC = base + d & 16777215;
          cyc = 18;
        } else if (c === 0) {
          this.PC = base + d & 16777215;
          cyc = 10;
        } else if (this.cond(c)) {
          this.PC = base + d & 16777215;
          cyc = 10;
        } else cyc = wordDisp ? 12 : 8;
      } else if (top === 7) {
        const r = op >>> 9 & 7, v = s8x(op & 255);
        this.D[r] = v >>> 0;
        this.logicFlags(v, 4);
        cyc = 4;
      } else if (top === 8) {
        if ((op & 61936) === 33024) {
          const rx = op >>> 9 & 7, ry = op & 7, mem = !!(op & 8), x = this.flag(4) ? 1 : 0;
          let a, b, wr;
          if (mem) {
            const dy = ry === 7 ? 2 : 1, dx = rx === 7 ? 2 : 1;
            this.A[ry] = this.A[ry] - dy >>> 0;
            b = this.bus.read8(this.A[ry]);
            this.A[rx] = this.A[rx] - dx >>> 0;
            a = this.bus.read8(this.A[rx]);
            wr = (v) => this.bus.write8(this.A[rx], v);
            cyc = 18;
          } else {
            a = this.D[rx] & 255;
            b = this.D[ry] & 255;
            wr = (v) => this.regSet("D", rx, 1, v);
            cyc = 6;
          }
          const q = this.bcdSub8(a, b, x);
          wr(q[0]);
          this.bcdFlags(q[0], q[1]);
        } else if ((op & 61632) === 32960) {
          const signed2 = !!(op & 256), dn = op >>> 9 & 7, e = this.ea(op >>> 3 & 7, op & 7, 2, true), div = e.read();
          e.finish();
          if (div === 0) cyc = this.exception(5);
          else {
            if (!signed2) {
              const q = Math.floor((this.D[dn] >>> 0) / (div & 65535)), rem = (this.D[dn] >>> 0) % (div & 65535);
              if (q > 65535) {
                this.setFlag(1, true);
                this.setFlag(0, false);
              } else {
                this.D[dn] = (rem << 16 | q & 65535) >>> 0;
                this.logicFlags(q, 2);
              }
            } else {
              const ds = sgn(div, 16), num = this.D[dn] | 0, q = num / ds | 0, rem = num % ds;
              if (q < -32768 || q > 32767) {
                this.setFlag(1, true);
                this.setFlag(0, false);
              } else {
                this.D[dn] = ((rem & 65535) << 16 | q & 65535) >>> 0;
                this.logicFlags(q, 2);
              }
            }
            const mode = op >>> 3 & 7, reg = op & 7;
            cyc = 140 + this.eaCycles(mode, reg, 2);
          }
        } else {
          const dn = op >>> 9 & 7, dir = !!(op & 256), scode = op >>> 6 & 3;
          if (scode === 3) cyc = this.stopUnsupported(op, pc0);
          else {
            const sz = [1, 2, 4][scode], mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, sz, false);
            if (!dir) {
              const a = this.regGet("D", dn, sz), b = e.read(), r = (a | b) >>> 0;
              this.regSet("D", dn, sz, r);
              e.finish();
              this.logicFlags(r, sz);
              cyc = this.aluToDnCycles(mode, reg, sz);
            } else {
              const a = e.read(), b = this.regGet("D", dn, sz), r = (a | b) >>> 0;
              e.write(r);
              e.finish();
              this.logicFlags(r, sz);
              cyc = this.aluToMemCycles(mode, reg, sz);
            }
          }
        }
      } else if (top === 9 || top === 13) {
        const isAdd = top === 13;
        if ((op & 61744) === (isAdd ? 53504 : 37120) && (op >>> 6 & 3) !== 3) {
          const scode = op >>> 6 & 3;
          {
            const sz = [1, 2, 4][scode], rx = op >>> 9 & 7, ry = op & 7, mem = !!(op & 8);
            const m = maskSize(sz), sign = signSize(sz), xin = this.flag(4) ? 1 : 0;
            let a, b, writeResult;
            if (!mem) {
              a = this.regGet("D", rx, sz);
              b = this.regGet("D", ry, sz);
              writeResult = (v) => this.regSet("D", rx, sz, v);
              cyc = sz === 4 ? 8 : 4;
            } else {
              const decY = sz === 1 && ry === 7 ? 2 : sz;
              const decX = sz === 1 && rx === 7 ? 2 : sz;
              this.A[ry] = this.A[ry] - decY >>> 0;
              const sy = this.A[ry] & 16777215;
              b = sz === 1 ? this.bus.read8(sy) : sz === 2 ? this.bus.read16(sy) : this.bus.read32(sy);
              this.A[rx] = this.A[rx] - decX >>> 0;
              const dx = this.A[rx] & 16777215;
              a = sz === 1 ? this.bus.read8(dx) : sz === 2 ? this.bus.read16(dx) : this.bus.read32(dx);
              writeResult = (v) => {
                if (sz === 1) this.bus.write8(dx, v);
                else if (sz === 2) this.bus.write16(dx, v);
                else this.bus.write32(dx, v);
              };
              cyc = sz === 4 ? 30 : 18;
            }
            let r, carry, overflow;
            if (isAdd) {
              const aa = (a & m) >>> 0, bb = (b & m) >>> 0, sum = aa + bb + xin;
              r = sum & m;
              carry = sum > m;
              overflow = (~(aa ^ bb) & (r ^ aa) & sign) >>> 0 !== 0;
            } else {
              const aa = (a & m) >>> 0, bb = (b & m) >>> 0, sub = bb + xin;
              r = aa - sub & m;
              carry = aa < sub;
              overflow = ((aa ^ bb) & (r ^ aa) & sign) >>> 0 !== 0;
            }
            writeResult(r);
            this.setFlag(3, (r & sign) !== 0);
            if ((r & m) !== 0) this.setFlag(2, false);
            this.setFlag(1, overflow);
            this.setFlag(0, carry);
            this.setFlag(4, carry);
          }
        } else {
          const dn = op >>> 9 & 7, dir = !!(op & 256), scode = op >>> 6 & 3;
          if (scode === 3) {
            const sz = dir ? 4 : 2, mode = op >>> 3 & 7, r = op & 7, e = this.ea(mode, r, sz, true), v = e.read();
            e.finish();
            const x = sz === 2 ? s16x(v) : v;
            this.A[dn] = (isAdd ? this.A[dn] + x : this.A[dn] - x) >>> 0;
            cyc = this.addaCycles(mode, r, sz);
          } else {
            const sz = [1, 2, 4][scode], mode = op >>> 3 & 7, r = op & 7;
            if (!dir) {
              const e = this.ea(mode, r, sz, true), b = e.read(), a = this.regGet("D", dn, sz), res = (isAdd ? a + b : a - b) >>> 0;
              e.finish();
              this.regSet("D", dn, sz, res);
              if (isAdd) this.addFlags(a, b, res, sz);
              else this.subFlags(a, b, res, sz);
              cyc = this.aluToDnCycles(mode, r, sz);
            } else {
              const e = this.ea(mode, r, sz, false), a = e.read(), b = this.regGet("D", dn, sz), res = (isAdd ? a + b : a - b) >>> 0;
              e.write(res);
              e.finish();
              if (isAdd) this.addFlags(a, b, res, sz);
              else this.subFlags(a, b, res, sz);
              cyc = this.aluToMemCycles(mode, r, sz);
            }
          }
        }
      } else if (top === 10 || top === 15) {
        cyc = this.exception(top === 10 ? 10 : 11, pc0);
      } else if (top === 11) {
        if ((op & 61752) === 45320 && (op >>> 6 & 3) !== 3) {
          const scode = op >>> 6 & 3;
          {
            const sz = [1, 2, 4][scode], dst = op >>> 9 & 7, src = op & 7;
            const srcAddr = this.A[src] & 16777215, dstAddr = this.A[dst] & 16777215;
            const read = (a2) => sz === 1 ? this.bus.read8(a2) : sz === 2 ? this.bus.read16(a2) : this.bus.read32(a2);
            const a = read(dstAddr), b = read(srcAddr), inc = sz === 1 ? 1 : sz;
            this.A[src] = this.A[src] + (sz === 1 && src === 7 ? 2 : inc) >>> 0;
            this.A[dst] = this.A[dst] + (sz === 1 && dst === 7 ? 2 : inc) >>> 0;
            this.subFlags(a, b, a - b >>> 0, sz, false);
            cyc = sz === 4 ? 20 : 12;
          }
        } else {
          const dn = op >>> 9 & 7, dir = !!(op & 256), scode = op >>> 6 & 3;
          if (scode === 3) {
            const sz = dir ? 4 : 2, mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, sz, true), v = e.read();
            e.finish();
            const b = sz === 2 ? s16x(v) : v, a = this.A[dn], r = a - b >>> 0;
            this.subFlags(a, b, r, 4, false);
            cyc = this.addaCycles(mode, reg, sz);
          } else {
            const sz = [1, 2, 4][scode], mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, sz, dir ? false : true);
            if (dir) {
              const a = e.read(), b = this.regGet("D", dn, sz), r = (a ^ b) >>> 0;
              e.write(r);
              e.finish();
              this.logicFlags(r, sz);
              cyc = this.eorCycles(mode, reg, sz);
            } else {
              const b = e.read(), a = this.regGet("D", dn, sz), r = a - b >>> 0;
              e.finish();
              this.subFlags(a, b, r, sz, false);
              cyc = this.cmpCycles(mode, reg, sz);
            }
          }
        }
      } else if (top === 12) {
        if ((op & 61936) === 49408) {
          const rx = op >>> 9 & 7, ry = op & 7, mem = !!(op & 8), x = this.flag(4) ? 1 : 0;
          let a, b, wr;
          if (mem) {
            const dy = ry === 7 ? 2 : 1, dx = rx === 7 ? 2 : 1;
            this.A[ry] = this.A[ry] - dy >>> 0;
            b = this.bus.read8(this.A[ry]);
            this.A[rx] = this.A[rx] - dx >>> 0;
            a = this.bus.read8(this.A[rx]);
            wr = (v) => this.bus.write8(this.A[rx], v);
            cyc = 18;
          } else {
            a = this.D[rx] & 255;
            b = this.D[ry] & 255;
            wr = (v) => this.regSet("D", rx, 1, v);
            cyc = 6;
          }
          const q = this.bcdAdd8(a, b, x);
          wr(q[0]);
          this.bcdFlags(q[0], q[1]);
        } else if ((op & 61632) === 49344) {
          const signed2 = !!(op & 256), dn = op >>> 9 & 7, mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, 2, true), v = e.read();
          e.finish();
          const a = this.D[dn] & 65535, b = v & 65535, r = signed2 ? sgn(a, 16) * sgn(b, 16) | 0 : Math.imul(a, b) >>> 0;
          this.D[dn] = r >>> 0;
          this.logicFlags(r, 4);
          cyc = 70 + this.eaCycles(mode, reg, 2);
        } else if ((op & 61944) === 49472) {
          const x = op >>> 9 & 7, y = op & 7, t = this.D[x];
          this.D[x] = this.D[y];
          this.D[y] = t;
          cyc = 6;
        } else if ((op & 61944) === 49480) {
          const x = op >>> 9 & 7, y = op & 7, t = this.A[x];
          this.A[x] = this.A[y];
          this.A[y] = t;
          cyc = 6;
        } else if ((op & 61944) === 49544) {
          const x = op >>> 9 & 7, y = op & 7, t = this.D[x];
          this.D[x] = this.A[y];
          this.A[y] = t;
          cyc = 6;
        } else {
          const dn = op >>> 9 & 7, dir = !!(op & 256), scode = op >>> 6 & 3;
          if (scode === 3) cyc = this.stopUnsupported(op, pc0);
          else {
            const sz = [1, 2, 4][scode], mode = op >>> 3 & 7, reg = op & 7, e = this.ea(mode, reg, sz, !dir);
            if (!dir) {
              const a = this.regGet("D", dn, sz), b = e.read(), r = (a & b) >>> 0;
              this.regSet("D", dn, sz, r);
              e.finish();
              this.logicFlags(r, sz);
              cyc = this.aluToDnCycles(mode, reg, sz);
            } else {
              const a = e.read(), b = this.regGet("D", dn, sz), r = (a & b) >>> 0;
              e.write(r);
              e.finish();
              this.logicFlags(r, sz);
              cyc = this.aluToMemCycles(mode, reg, sz);
            }
          }
        }
      } else if (top === 14) cyc = this.doShift(op);
      else cyc = this.stopUnsupported(op, pc0);
    } catch (err) {
      this.halted = true;
      this.reason = (err && err.message ? err.message : String(err)) + " at PC $".concat(hex(pc0, 6), " opcode $").concat(hex(op, 4));
      cyc = 4;
    }
    this.cycles += cyc;
    this.bus.advance(cyc);
    const irq = this.bus.takeIRQ() || 0;
    if (irq && this.interrupt(irq)) this.bus.ackIRQ(irq);
    const record = runtimeMonitor && (this.traceDivider++ & 31) === 0;
    if (record) {
      this.tracePC[this.tracePos] = pc0 >>> 0;
      this.traceOP[this.tracePos] = op & 65535;
      this.tracePos = this.tracePos + 1 & 127;
      if (this.traceCount < 128) this.traceCount++;
    }
    return cyc;
  }
}
function log(s) {
  $("#log").textContent += s + "\n";
  $("#log").scrollTop = 1e9;
}
function fmt(n) {
  if (!n) return "\u2014";
  return n >= 1048576 ? (n / 1048576).toFixed(2) + " MB" : n >= 1024 ? (n / 1024).toFixed(0) + " KB" : n + " B";
}
function rd16(a) {
  let m = regions.main;
  if (!m || a < 0 || a + 1 >= m.length) return 0;
  return m[a] << 8 | m[a + 1];
}
function rd32(a) {
  return rd16(a) << 16 >>> 0 | rd16(a + 2);
}
function crc32(buf) {
  let c = 4294967295;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 3988292384 : 0);
  }
  return (c ^ 4294967295) >>> 0;
}
const F = { S: 128, Z: 64, Y: 32, H: 16, X: 8, P: 4, N: 2, C: 1 };
const parity = (v) => {
  v &= 255;
  v ^= v >> 4;
  v &= 15;
  return (27030 >> v & 1) === 0;
};
const signed = (v) => v & 128 ? v - 256 : v;
class Z80 {
  constructor(read, write, input, output, opRead = null) {
    this.read = read;
    this.write = write;
    this.input = input;
    this.output = output;
    this.opRead = opRead || read;
    this.reset();
  }
  reset() {
    this.a = this.f = this.b = this.c = this.d = this.e = this.h = this.l = 0;
    this.a2 = this.f2 = this.b2 = this.c2 = this.d2 = this.e2 = this.h2 = this.l2 = 0;
    this.ix = this.iy = 0;
    this.sp = 65535;
    this.pc = 0;
    this.i = this.r = 0;
    this.iff1 = this.iff2 = 0;
    this.im = 0;
    this.halted = false;
    this.eiDelay = 0;
    this.cycles = 0;
    this.lastPC = 0;
    this.lastOp = 0;
  }
  get af() {
    return this.a << 8 | this.f;
  }
  set af(v) {
    this.a = v >> 8 & 255;
    this.f = v & 255;
  }
  get bc() {
    return this.b << 8 | this.c;
  }
  set bc(v) {
    this.b = v >> 8 & 255;
    this.c = v & 255;
  }
  get de() {
    return this.d << 8 | this.e;
  }
  set de(v) {
    this.d = v >> 8 & 255;
    this.e = v & 255;
  }
  get hl() {
    return this.h << 8 | this.l;
  }
  set hl(v) {
    this.h = v >> 8 & 255;
    this.l = v & 255;
  }
  rb(a) {
    return this.read(a & 65535) & 255;
  }
  wb(a, v) {
    this.write(a & 65535, v & 255);
  }
  rw(a) {
    return this.rb(a) | this.rb(a + 1) << 8;
  }
  ww(a, v) {
    this.wb(a, v);
    this.wb(a + 1, v >> 8);
  }
  fetch() {
    const v = this.opRead(this.pc & 65535) & 255;
    this.pc = this.pc + 1 & 65535;
    this.r = this.r & 128 | this.r + 1 & 127;
    return v;
  }
  imm() {
    const v = this.rb(this.pc);
    this.pc = this.pc + 1 & 65535;
    return v;
  }
  imm16() {
    const l = this.imm(), h = this.imm();
    return l | h << 8;
  }
  push(v) {
    this.sp = this.sp - 1 & 65535;
    this.wb(this.sp, v >> 8);
    this.sp = this.sp - 1 & 65535;
    this.wb(this.sp, v);
  }
  pop() {
    const l = this.rb(this.sp);
    this.sp = this.sp + 1 & 65535;
    const h = this.rb(this.sp);
    this.sp = this.sp + 1 & 65535;
    return l | h << 8;
  }
  cond(y) {
    switch (y & 7) {
      case 0:
        return !(this.f & F.Z);
      case 1:
        return !!(this.f & F.Z);
      case 2:
        return !(this.f & F.C);
      case 3:
        return !!(this.f & F.C);
      case 4:
        return !(this.f & F.P);
      case 5:
        return !!(this.f & F.P);
      case 6:
        return !(this.f & F.S);
      default:
        return !!(this.f & F.S);
    }
  }
  getRP(p, pfx) {
    if (p === 0) return this.bc;
    if (p === 1) return this.de;
    if (p === 2) return pfx === "ix" ? this.ix : pfx === "iy" ? this.iy : this.hl;
    return this.sp;
  }
  setRP(p, v, pfx) {
    v &= 65535;
    if (p === 0) this.bc = v;
    else if (p === 1) this.de = v;
    else if (p === 2) {
      if (pfx === "ix") this.ix = v;
      else if (pfx === "iy") this.iy = v;
      else this.hl = v;
    } else this.sp = v;
  }
  getRP2(p, pfx) {
    return p === 3 ? this.af : this.getRP(p, pfx);
  }
  setRP2(p, v, pfx) {
    if (p === 3) this.af = v;
    else this.setRP(p, v, pfx);
  }
  getH(pfx) {
    return pfx === "ix" ? this.ix : pfx === "iy" ? this.iy : this.hl;
  }
  setH(v, pfx) {
    v &= 65535;
    if (pfx === "ix") this.ix = v;
    else if (pfx === "iy") this.iy = v;
    else this.hl = v;
  }
  getR(n, pfx, addr) {
    switch (n) {
      case 0:
        return this.b;
      case 1:
        return this.c;
      case 2:
        return this.d;
      case 3:
        return this.e;
      case 4:
        return pfx ? this.getH(pfx) >> 8 : this.h;
      case 5:
        return pfx ? this.getH(pfx) & 255 : this.l;
      case 6:
        return this.rb(addr === void 0 ? this.hl : addr);
      default:
        return this.a;
    }
  }
  setR(n, v, pfx, addr) {
    v &= 255;
    switch (n) {
      case 0:
        this.b = v;
        break;
      case 1:
        this.c = v;
        break;
      case 2:
        this.d = v;
        break;
      case 3:
        this.e = v;
        break;
      case 4:
        if (pfx) this.setH(this.getH(pfx) & 255 | v << 8, pfx);
        else this.h = v;
        break;
      case 5:
        if (pfx) this.setH(this.getH(pfx) & 65280 | v, pfx);
        else this.l = v;
        break;
      case 6:
        this.wb(addr === void 0 ? this.hl : addr, v);
        break;
      default:
        this.a = v;
    }
  }
  flagsSZ(v) {
    v &= 255;
    return v & 168 | (v === 0 ? F.Z : 0) | (parity(v) ? F.P : 0);
  }
  add8(v, carry = 0) {
    const a = this.a, c = carry && this.f & F.C ? 1 : 0, r = a + v + c, x = r & 255;
    this.f = x & 168 | (x === 0 ? F.Z : 0) | ((a ^ v ^ x) & 16 ? F.H : 0) | (~(a ^ v) & (a ^ x) & 128 ? F.P : 0) | (r > 255 ? F.C : 0);
    this.a = x;
  }
  sub8(v, carry = 0, compare = false) {
    const a = this.a, c = carry && this.f & F.C ? 1 : 0, r = a - v - c, x = r & 255;
    this.f = F.N | x & 128 | (x === 0 ? F.Z : 0) | ((a ^ v ^ x) & 16 ? F.H : 0) | ((a ^ v) & (a ^ x) & 128 ? F.P : 0) | (r < 0 ? F.C : 0) | (compare ? v & 40 : x & 40);
    if (!compare) this.a = x;
  }
  logic(v, op) {
    if (op === 4) {
      this.a &= v;
      this.f = F.H;
    } else if (op === 5) {
      this.a ^= v;
      this.f = 0;
    } else {
      this.a |= v;
      this.f = 0;
    }
    this.a &= 255;
    this.f |= this.flagsSZ(this.a);
  }
  alu(y, v) {
    switch (y) {
      case 0:
        this.add8(v);
        break;
      case 1:
        this.add8(v, 1);
        break;
      case 2:
        this.sub8(v);
        break;
      case 3:
        this.sub8(v, 1);
        break;
      case 4:
      case 5:
      case 6:
        this.logic(v, y);
        break;
      case 7:
        this.sub8(v, 0, true);
    }
  }
  inc8(v) {
    const r = v + 1 & 255;
    this.f = this.f & F.C | r & 168 | (r === 0 ? F.Z : 0) | ((v & 15) === 15 ? F.H : 0) | (v === 127 ? F.P : 0);
    return r;
  }
  dec8(v) {
    const r = v - 1 & 255;
    this.f = this.f & F.C | F.N | r & 168 | (r === 0 ? F.Z : 0) | ((v & 15) === 0 ? F.H : 0) | (v === 128 ? F.P : 0);
    return r;
  }
  add16(a, b) {
    const r = a + b, x = r & 65535;
    this.f = this.f & (F.S | F.Z | F.P) | x >> 8 & 40 | ((a ^ b ^ x) & 4096 ? F.H : 0) | (r > 65535 ? F.C : 0);
    return x;
  }
  adc16(a, b, sub = false) {
    const c = this.f & F.C ? 1 : 0, r = sub ? a - b - c : a + b + c, x = r & 65535;
    this.f = x >> 8 & 168;
    if (x === 0) this.f |= F.Z;
    if (((a ^ b ^ x) & 4096) !== 0) this.f |= F.H;
    if (sub) {
      this.f |= F.N;
      if (((a ^ b) & (a ^ x) & 32768) !== 0) this.f |= F.P;
      if (r < 0) this.f |= F.C;
    } else {
      if ((~(a ^ b) & (a ^ x) & 32768) !== 0) this.f |= F.P;
      if (r > 65535) this.f |= F.C;
    }
    return x;
  }
  daa() {
    let a = this.a, adj = 0, c = this.f & F.C;
    if (this.f & F.H || (a & 15) > 9) adj |= 6;
    if (c || a > 153) {
      adj |= 96;
      c = F.C;
    }
    const old = a;
    a = this.f & F.N ? a - adj : a + adj;
    a &= 255;
    this.a = a;
    this.f = this.f & F.N | c | a & 168 | (a === 0 ? F.Z : 0) | (parity(a) ? F.P : 0) | ((old ^ a) & 16 ? F.H : 0);
  }
  rotA(kind) {
    let a = this.a, c;
    switch (kind) {
      case 0:
        c = a >> 7;
        a = (a << 1 | c) & 255;
        break;
      case 1:
        c = a & 1;
        a = a >> 1 | c << 7;
        break;
      case 2: {
        const oc = this.f & F.C ? 1 : 0;
        c = a >> 7;
        a = (a << 1 | oc) & 255;
        break;
      }
      default: {
        const oc = this.f & F.C ? 1 : 0;
        c = a & 1;
        a = a >> 1 | oc << 7;
      }
    }
    this.a = a;
    this.f = this.f & (F.S | F.Z | F.P) | a & 40 | (c ? F.C : 0);
  }
  rotate(v, y) {
    let c = 0, r = v;
    switch (y) {
      case 0:
        c = v >> 7;
        r = v << 1 | c;
        break;
      case 1:
        c = v & 1;
        r = v >> 1 | c << 7;
        break;
      case 2: {
        const q = this.f & F.C ? 1 : 0;
        c = v >> 7;
        r = v << 1 | q;
        break;
      }
      case 3: {
        const q = this.f & F.C ? 1 : 0;
        c = v & 1;
        r = v >> 1 | q << 7;
        break;
      }
      case 4:
        c = v >> 7;
        r = v << 1;
        break;
      case 5:
        c = v & 1;
        r = v >> 1 | v & 128;
        break;
      case 6:
        c = v >> 7;
        r = v << 1 | 1;
        break;
      case 7:
        c = v & 1;
        r = v >> 1;
    }
    r &= 255;
    this.f = this.flagsSZ(r) | (c ? F.C : 0);
    return r;
  }
  bit(v, b) {
    const mask = 1 << b;
    this.f = this.f & F.C | F.H | v & 40 | (v & mask ? 0 : F.Z | F.P) | (b === 7 && v & 128 ? F.S : 0);
  }
  nmi() {
    if (this.halted) this.halted = false;
    this.iff2 = this.iff1;
    this.iff1 = 0;
    this.push(this.pc);
    this.pc = 102;
    this.cycles += 11;
    return 11;
  }
  irq(vector = 255) {
    if (!this.iff1 || this.eiDelay) return 0;
    if (this.halted) this.halted = false;
    this.iff1 = this.iff2 = 0;
    this.push(this.pc);
    if (this.im === 2) this.pc = this.rw(this.i << 8 | vector);
    else this.pc = 56;
    const c = this.im === 2 ? 19 : 13;
    this.cycles += c;
    return c;
  }
  step() {
    if (this.halted) {
      this.cycles += 4;
      return 4;
    }
    this.lastPC = this.pc;
    let op = this.fetch();
    this.lastOp = op;
    let c, prefixCycles = 0;
    if (op === 221 || op === 253) {
      let p = op === 221 ? "ix" : "iy", n = this.fetch();
      while (n === 221 || n === 253) {
        prefixCycles += 4;
        p = n === 221 ? "ix" : "iy";
        n = this.fetch();
      }
      if (n === 203) {
        const d = signed(this.imm()), q = this.fetch();
        c = prefixCycles + this.execCB(q, p, this.getH(p) + d & 65535, true);
      } else if (n === 237) c = prefixCycles + 4 + this.execED(this.fetch());
      else c = prefixCycles + 4 + this.execBase(n, p);
    } else if (op === 203) c = this.execCB(this.fetch());
    else if (op === 237) c = this.execED(this.fetch());
    else c = this.execBase(op);
    if (this.eiDelay > 0) this.eiDelay--;
    this.cycles += c;
    return c;
  }
  execBase(op, pfx) {
    const x = op >> 6, y = op >> 3 & 7, z = op & 7, p = y >> 1, q = y & 1;
    let a, v, n, disp, addr, extra = 0;
    const idxAddr = () => {
      if (!pfx) return this.hl;
      if (addr === void 0) {
        disp = signed(this.imm());
        addr = this.getH(pfx) + disp & 65535;
        extra = 8;
      }
      return addr;
    };
    if (x === 0) {
      switch (z) {
        case 0:
          if (y === 0) return 4;
          if (y === 1) {
            [this.a, this.a2] = [this.a2, this.a];
            [this.f, this.f2] = [this.f2, this.f];
            return 4;
          }
          if (y === 2) {
            n = signed(this.imm());
            this.b = this.b - 1 & 255;
            if (this.b) {
              this.pc = this.pc + n & 65535;
              return 13;
            }
            return 8;
          }
          if (y === 3) {
            n = signed(this.imm());
            this.pc = this.pc + n & 65535;
            return 12;
          }
          n = signed(this.imm());
          if (this.cond(y - 4)) {
            this.pc = this.pc + n & 65535;
            return 12;
          }
          return 7;
        case 1:
          if (!q) {
            this.setRP(p, this.imm16(), pfx);
            return 10;
          }
          this.setH(this.add16(this.getH(pfx), this.getRP(p, pfx)), pfx);
          return pfx ? 11 : 11;
        case 2:
          if (!q) {
            if (p === 0) this.wb(this.bc, this.a);
            else if (p === 1) this.wb(this.de, this.a);
            else if (p === 2) {
              a = this.imm16();
              this.ww(a, this.getH(pfx));
            } else {
              a = this.imm16();
              this.wb(a, this.a);
            }
          } else {
            if (p === 0) this.a = this.rb(this.bc);
            else if (p === 1) this.a = this.rb(this.de);
            else if (p === 2) {
              a = this.imm16();
              this.setH(this.rw(a), pfx);
            } else {
              a = this.imm16();
              this.a = this.rb(a);
            }
          }
          return p < 2 ? 7 : p === 2 ? 16 : 13;
        case 3:
          this.setRP(p, this.getRP(p, pfx) + (q ? -1 : 1) & 65535, pfx);
          return 6;
        case 4:
          addr = y === 6 ? idxAddr() : void 0;
          v = this.getR(y, pfx, addr);
          this.setR(y, this.inc8(v), pfx, addr);
          return (y === 6 ? 11 : 4) + extra;
        case 5:
          addr = y === 6 ? idxAddr() : void 0;
          v = this.getR(y, pfx, addr);
          this.setR(y, this.dec8(v), pfx, addr);
          return (y === 6 ? 11 : 4) + extra;
        case 6:
          if (y === 6 && pfx) {
            addr = idxAddr();
            n = this.imm();
            this.setR(y, n, pfx, addr);
            return 15;
          } else {
            n = this.imm();
            this.setR(y, n, pfx);
            return y === 6 ? 10 : 7;
          }
        case 7:
          switch (y) {
            case 0:
            case 1:
            case 2:
            case 3:
              this.rotA(y);
              break;
            case 4:
              this.daa();
              break;
            case 5:
              this.a ^= 255;
              this.f = this.f & (F.S | F.Z | F.P | F.C) | F.H | F.N | this.a & 40;
              break;
            case 6:
              this.f = this.f & (F.S | F.Z | F.P) | this.a & 40 | F.C;
              break;
            case 7: {
              const c = this.f & F.C;
              this.f = this.f & (F.S | F.Z | F.P) | this.a & 40 | (c ? F.H : 0) | (c ? 0 : F.C);
            }
          }
          return 4;
      }
    } else if (x === 1) {
      if (op === 118) {
        this.halted = true;
        return 4;
      }
      if (pfx && (y === 6 || z === 6)) addr = idxAddr();
      const rpfx = pfx && y !== 6 && z !== 6 ? pfx : null;
      v = this.getR(z, rpfx, addr);
      this.setR(y, v, rpfx, addr);
      return (y === 6 || z === 6 ? 7 : 4) + extra;
    } else if (x === 2) {
      if (pfx && z === 6) addr = idxAddr();
      this.alu(y, this.getR(z, pfx, addr));
      return (z === 6 ? 7 : 4) + extra;
    } else switch (z) {
      case 0:
        if (this.cond(y)) {
          this.pc = this.pop();
          return 11;
        }
        return 5;
      case 1:
        if (!q) {
          this.setRP2(p, this.pop(), pfx);
          return 10;
        }
        switch (y) {
          case 1:
            this.pc = this.pop();
            return 10;
          case 3:
            [this.b, this.b2] = [this.b2, this.b];
            [this.c, this.c2] = [this.c2, this.c];
            [this.d, this.d2] = [this.d2, this.d];
            [this.e, this.e2] = [this.e2, this.e];
            [this.h, this.h2] = [this.h2, this.h];
            [this.l, this.l2] = [this.l2, this.l];
            return 4;
          case 5:
            this.pc = this.getH(pfx);
            return 4;
          case 7:
            this.sp = this.getH(pfx);
            return 6;
        }
        return 4;
      case 2:
        a = this.imm16();
        if (this.cond(y)) this.pc = a;
        return 10;
      case 3:
        switch (y) {
          case 0:
            this.pc = this.imm16();
            return 10;
          case 2:
            n = this.imm();
            this.output(this.a << 8 | n, this.a);
            return 11;
          case 3:
            n = this.imm();
            this.a = this.input(this.a << 8 | n) & 255;
            return 11;
          case 4:
            a = this.rw(this.sp);
            this.ww(this.sp, this.getH(pfx));
            this.setH(a, pfx);
            return 19;
          case 5:
            [this.de, this.hl] = [this.hl, this.de];
            return 4;
          case 6:
            this.iff1 = this.iff2 = 0;
            return 4;
          case 7:
            this.iff1 = this.iff2 = 1;
            this.eiDelay = 2;
            return 4;
        }
        return 4;
      case 4:
        a = this.imm16();
        if (this.cond(y)) {
          this.push(this.pc);
          this.pc = a;
          return 17;
        }
        return 10;
      case 5:
        if (!q) {
          this.push(this.getRP2(p, pfx));
          return 11;
        }
        if (y === 1) {
          a = this.imm16();
          this.push(this.pc);
          this.pc = a;
          return 17;
        }
        return 4;
      case 6:
        this.alu(y, this.imm());
        return 7;
      case 7:
        this.push(this.pc);
        this.pc = y * 8;
        return 11;
    }
    return 4;
  }
  execCB(op, pfx, addr, indexed = false) {
    const x = op >> 6, y = op >> 3 & 7, z = op & 7;
    let a, v, r;
    if (indexed) {
      a = addr;
      v = this.rb(a);
    } else {
      a = z === 6 ? this.hl : void 0;
      v = this.getR(z, null, a);
    }
    if (x === 0) {
      r = this.rotate(v, y);
      if (indexed) {
        this.wb(a, r);
        if (z !== 6) this.setR(z, r);
      } else this.setR(z, r, null, a);
    } else if (x === 1) {
      this.bit(v, y);
      if (indexed) this.f = this.f & ~40 | a >> 8 & 40;
    } else {
      r = x === 2 ? v & ~(1 << y) : v | 1 << y;
      if (indexed) {
        this.wb(a, r);
        if (z !== 6) this.setR(z, r);
      } else this.setR(z, r, null, a);
    }
    if (indexed) return x === 1 ? 20 : 23;
    return z === 6 ? x === 1 ? 12 : 15 : 8;
  }
  execED(op) {
    const x = op >> 6, y = op >> 3 & 7, z = op & 7, p = y >> 1, q = y & 1;
    let a, v, r;
    if (x === 1) {
      switch (z) {
        case 0:
          v = this.input(this.bc) & 255;
          if (y !== 6) this.setR(y, v);
          this.f = this.f & F.C | this.flagsSZ(v);
          return 12;
        case 1:
          this.output(this.bc, y === 6 ? 0 : this.getR(y));
          return 12;
        case 2:
          this.hl = this.adc16(this.hl, this.getRP(p), !q);
          return 15;
        case 3:
          a = this.imm16();
          if (!q) this.ww(a, this.getRP(p));
          else this.setRP(p, this.rw(a));
          return 20;
        case 4:
          v = this.a;
          this.a = 0;
          this.sub8(v);
          return 8;
        case 5:
          this.pc = this.pop();
          this.iff1 = this.iff2;
          return 14;
        case 6:
          this.im = [0, 0, 1, 2, 0, 0, 1, 2][y];
          return 8;
        case 7:
          switch (y) {
            case 0:
              this.i = this.a;
              return 9;
            case 1:
              this.r = this.a;
              return 9;
            case 2:
              this.a = this.i;
              this.f = this.f & F.C | this.flagsSZ(this.a) & ~F.P | (this.iff2 ? F.P : 0);
              return 9;
            case 3:
              this.a = this.r;
              this.f = this.f & F.C | this.flagsSZ(this.a) & ~F.P | (this.iff2 ? F.P : 0);
              return 9;
            case 4: {
              a = this.hl;
              v = this.rb(a);
              r = (this.a & 15) << 4 | v >> 4;
              this.a = this.a & 240 | v & 15;
              this.wb(a, r);
              this.f = this.f & F.C | this.flagsSZ(this.a);
              return 18;
            }
            case 5: {
              a = this.hl;
              v = this.rb(a);
              r = (v << 4 | this.a & 15) & 255;
              this.a = this.a & 240 | v >> 4;
              this.wb(a, r);
              this.f = this.f & F.C | this.flagsSZ(this.a);
              return 18;
            }
          }
          return 8;
      }
    }
    if (x === 2 && y >= 4) {
      const dec = y & 1, rep = y >= 6;
      switch (z) {
        case 0:
          return this.blockLD(dec, rep);
        case 1:
          return this.blockCP(dec, rep);
        case 2:
          return this.blockIN(dec, rep);
        case 3:
          return this.blockOUT(dec, rep);
      }
    }
    return 8;
  }
  blockLD(dec, rep) {
    const v = this.rb(this.hl);
    this.wb(this.de, v);
    this.hl = this.hl + (dec ? -1 : 1) & 65535;
    this.de = this.de + (dec ? -1 : 1) & 65535;
    this.bc = this.bc - 1 & 65535;
    const q = this.a + v & 255;
    this.f = this.f & (F.S | F.Z | F.C) | (this.bc ? F.P : 0) | q & F.X | q << 4 & F.Y;
    if (rep && this.bc) {
      this.pc = this.pc - 2 & 65535;
      return 21;
    }
    return 16;
  }
  blockCP(dec, rep) {
    const v = this.rb(this.hl), a = this.a, r = a - v & 255, c = this.f & F.C, h = (a ^ v ^ r) & 16 ? F.H : 0, n = r - (h ? 1 : 0) & 255;
    this.hl = this.hl + (dec ? -1 : 1) & 65535;
    this.bc = this.bc - 1 & 65535;
    this.f = c | F.N | r & F.S | (r === 0 ? F.Z : 0) | h | (this.bc ? F.P : 0) | n & F.X | (n & 2) << 4;
    if (rep && this.bc && r) {
      this.pc = this.pc - 2 & 65535;
      return 21;
    }
    return 16;
  }
  blockIN(dec, rep) {
    const port = this.bc, v = this.input(port) & 255;
    this.wb(this.hl, v);
    this.hl = this.hl + (dec ? -1 : 1) & 65535;
    this.b = this.b - 1 & 255;
    const sum = v + (this.c + (dec ? -1 : 1) & 255), pv = (sum & 7 ^ this.b) & 255;
    this.f = this.b & 168 | (this.b === 0 ? F.Z : 0) | (v & 128 ? F.N : 0) | (sum > 255 ? F.H | F.C : 0) | (parity(pv) ? F.P : 0);
    if (rep && this.b) {
      this.pc = this.pc - 2 & 65535;
      return 21;
    }
    return 16;
  }
  blockOUT(dec, rep) {
    const v = this.rb(this.hl);
    this.output(this.bc, v);
    this.hl = this.hl + (dec ? -1 : 1) & 65535;
    this.b = this.b - 1 & 255;
    const sum = v + (this.hl & 255), pv = (sum & 7 ^ this.b) & 255;
    this.f = this.b & 168 | (this.b === 0 ? F.Z : 0) | (v & 128 ? F.N : 0) | (sum > 255 ? F.H | F.C : 0) | (parity(pv) ? F.P : 0);
    if (rep && this.b) {
      this.pc = this.pc - 2 & 65535;
      return 21;
    }
    return 16;
  }
  state() {
    return { a: this.a, f: this.f, b: this.b, c: this.c, d: this.d, e: this.e, h: this.h, l: this.l, a2: this.a2, f2: this.f2, b2: this.b2, c2: this.c2, d2: this.d2, e2: this.e2, h2: this.h2, l2: this.l2, ix: this.ix, iy: this.iy, sp: this.sp, pc: this.pc, i: this.i, r: this.r, iff1: this.iff1, iff2: this.iff2, im: this.im, halted: this.halted, eiDelay: this.eiDelay, cycles: this.cycles };
  }
  loadState(s) {
    for (const k of Object.keys(this.state())) if (k in s) this[k] = s[k];
  }
}
const EXACT_SPECS = [
{"id":"sf2ce","romset":"sf2ce","title":"SF2 CE modified","test":null,"main":[["wordswap","s92e_23b.8f",0],["wordswap","s92_22b.7f",524288],["wordswap","s92_21a.6f",1048576]],"gfxMode":"sf2ce","z80":"s92_09.11a","oki":["s92_18.11c","s92_19.12c"],"crcs":[1291493221,596033961,4233692474]},
  // CRC-only recipes: generated from user-provided ZIP metadata only.
  // No ROM bytes are embedded in this HTML.
  {
    id: "1941",
    romset: "1941",
    title: "1941: Counter Attack (World / legacy names)",
    crcs: [2649431669, 3594076851, 3743420690, 2171240847, 1318471882],
    main: [
      ["interleave", "#9deb1e75", "#d63942b3", 0],
      ["interleave", "#df201112", "#816a818f", 262144],
      ["wordswap", "#4e9648ca", 524288]
    ],
    gfxMode: "1941crc",
    z80: "#0f9d8527",
    oki: ["#d1f15aeb", "#15aec3a6"]
  },
  {
    id: "area88",
    romset: "area88",
    title: "Area 88 (Japan)",
    crcs: [1694696338, 3296817374, 870934859, 2093546398, 4142400390, 3191259461, 2262405107, 1971885011],
    main: [
      ["interleave", "#65030392", "#c48170de", 0],
      ["interleave", "#33e9694b", "#7cc8fb9e", 262144],
      ["interleave", "#f6e80386", "#be36c145", 524288],
      ["interleave", "#86d98ff3", "#758893d3", 786432]
    ],
    gfxMode: "area88crc",
    z80: "#f3dd1367",
    oki: ["#584b43a9"]
  },
  {
    id: "sf2",
    romset: "sf2",
    title: "Street Fighter II: The World Warrior (World 910522 / legacy names)",
    crcs: [4265209395, 4220702068, 1772135169, 1579342704, 2348413413, 1651439924, 3142251285, 3223983083],
    main: [
      ["interleave", "#fe39ee33", "#fb92cd74", 0],
      ["interleave", "#69a0a301", "#5e22db70", 262144],
      ["interleave", "#8bf9f1e5", "#626ef934", 524288],
      ["interleave", "#bb4af315", "#c02a13eb", 786432]
    ],
    gfxMode: "sf2crc",
    z80: "#a4823a1b",
    oki: ["#7f162009", "#beade53f"]
  },
  {
    id: "sf2ce",
    romset: "sf2ce",
    title: "Street Fighter II': Champion Edition (World / legacy names)",
    crcs: [1065642868, 2582760612, 2455402615],
    main: [
      ["wordswap", "#3f846b74", 0],
      ["wordswap", "#99f1cca4", 524288],
      ["wordswap", "#925a7877", 1048576]
    ],
    gfxMode: "sf2cecrc",
    z80: "#08f6b60e",
    oki: ["#7f162009", "#beade53f"]
  },
  {
    id: "captcomm",
    romset: "captcommb",
    title: "Captain Commando (bootleg)",
    crcs: [3413241210, 1204498055, 2037990009, 2953869242, 4167239452, 1258537736, 864283286, 3101816015],
    main: [
      ["interleave", "#cb71ed7a", "#47cb2e87", 0],
      ["interleave", "#79794279", "#b01077ba", 1048576]
    ],
    gfxMode: "captcommbcrc",
    z80: "#698e8b58",
    oki: ["#096115fb"],
    bootlegVariant: "captcommb"
  },
  {
    id: "1941",
    title: "1941: Counter Attack",
    test: (n) => n.includes("41em_30.11f") && n.includes("41-32m.8h"),
    main: [["interleave", "41em_30.11f", "41em_35.11h", 0], ["interleave", "41em_31.12f", "41em_36.12h", 262144], ["wordswap", "41-32m.8h", 524288]],
    gfxMode: "1941",
    z80: "41_9.12b",
    oki: ["41_18.11c", "41_19.12c"]
  },
  {
    id: "ghouls",
    title: "Ghouls'n Ghosts",
    test: (n) => n.includes("dme_29.10h") && n.includes("dm-17.7j"),
    main: [["interleave", "dme_29.10h", "dme_30.10j", 0], ["interleave", "dme_27.9h", "dme_28.9j", 262144], ["linear16", "dm-17.7j", 524288]],
    gfxMode: "ghouls",
    z80: "26.10a",
    oki: []
  },
  {
    id: "area88",
    title: "Area 88",
    test: (n) => n.includes("ar_36.12f") && n.includes("ar22b.1a"),
    main: [
      ["interleave", "ar_36.12f", "ar_42.12h", 0],
      ["interleave", "ar_37.13f", "ar_43.13h", 262144],
      ["interleave", "ar_34.10f", "ar_40.10h", 524288],
      ["interleave", "ar_35.11f", "ar_41.11h", 786432]
    ],
    gfxMode: "area88",
    z80: "ar_23.13c",
    oki: ["ar_30.12e"]
  },
  {
    id: "3wonders",
    title: "Three Wonders",
    test: (n) => n.includes("rte_30a.11f") && n.includes("rt-5m.7a"),
    main: [
      ["interleave", "rte_30a.11f", "rte_35a.11h", 0],
      ["interleave", "rte_31a.12f", "rte_36a.12h", 262144],
      ["interleave", "rt_28a.9f", "rt_33a.9h", 524288],
      ["interleave", "rte_29a.10f", "rte_34a.10h", 786432]
    ],
    gfxMode: "3wonders",
    z80: "rt_9.12b",
    oki: ["rt_18.11c", "rt_19.12c"]
  },
  // Exact MAME parent recipes used as reference targets for the broader registry.
  {
    id: "sf2",
    romset: "sf2",
    title: "Street Fighter II: The World Warrior",
    test: (n) => n.includes("sf2e_30g.11e") && n.includes("sf2e_37g.11f") && n.includes("sf2_9.12a"),
    main: [
      ["interleave", "sf2e_30g.11e", "sf2e_37g.11f", 0],
      ["interleave", "sf2e_31g.12e", "sf2e_38g.12f", 262144],
      ["interleave", "sf2e_28g.9e", "sf2e_35g.9f", 524288],
      ["interleave", "sf2_29b.10e", "sf2_36b.10f", 786432]
    ],
    gfxMode: "sf2",
    z80: "sf2_9.12a",
    oki: ["sf2_18.11c", "sf2_19.12c"]
  },
  {
    id: "sf2ce",
    romset: "sf2ce",
    title: "Street Fighter II': Champion Edition",
    test: (n) => n.includes("s92e_23b.8f") && n.includes("s92_22b.7f") && n.includes("s92_09.11a"),
    main: [
      ["wordswap", "s92e_23b.8f", 0],
      ["wordswap", "s92_22b.7f", 524288],
      ["wordswap", "s92_21a.6f", 1048576]
    ],
    gfxMode: "sf2ce",
    z80: "s92_09.11a",
    oki: ["s92_18.11c", "s92_19.12c"]
  },
  {
    id: "kod",
    romset: "kodr1",
    title: "The King of Dragons (World 910711, rev 1 / legacy names)",
    crcs: [3342946260, 2780774610, 536856509, 2313517698, 2473049305, 1285989514, 1779148920, 3037311901],
    main: [
      ["interleave", "#c7414fd4", "#a5bf40d2", 0],
      ["interleave", "#1fffc7bd", "#89e57a82", 262144],
      ["interleave", "#9367bcd9", "#4ca6a48a", 524288],
      ["interleave", "#6a0ba878", "#b509b39d", 786432]
    ],
    gfxMode: "kodr1crc",
    z80: "#f5514510",
    oki: ["#69ecb2c8", "#02d851c1"]
  },
  {
    id: "kod",
    romset: "kod",
    title: "The King of Dragons",
    test: (n) => n.includes("kde_30a.11e") && n.includes("kde_37a.11f") && n.includes("kd_9.12a"),
    main: [
      ["interleave", "kde_30a.11e", "kde_37a.11f", 0],
      ["interleave", "kde_31a.12e", "kde_38a.12f", 262144],
      ["interleave", "kd_28.9e", "kd_35.9f", 524288],
      ["interleave", "kd_29.10e", "kd_36a.10f", 786432]
    ],
    gfxMode: "kod",
    z80: "kd_9.12a",
    oki: ["kd_18.11c", "kd_19.12c"]
  },
  {
    id: "captcomm",
    romset: "captcomm",
    title: "Captain Commando",
    test: (n) => n.includes("cce_23f.8f") && n.includes("cc_22f.7f") && n.includes("cc_09.11a"),
    main: [
      ["wordswap", "cce_23f.8f", 0],
      ["wordswap", "cc_22f.7f", 524288],
      ["interleave", "cc_24f.9e", "cc_28f.9f", 1048576]
    ],
    gfxMode: "captcomm",
    z80: "cc_09.11a",
    oki: ["cc_18.11c", "cc_19.12c"]
  },
  {
    id: "dino",
    romset: "dino",
    title: "Cadillacs and Dinosaurs",
    test: (n) => n.includes("cde_23a.8f") && n.includes("cde_22a.7f") && n.includes("cd_q.5k"),
    main: [
      ["wordswap", "cde_23a.8f", 0],
      ["wordswap", "cde_22a.7f", 524288],
      ["wordswap", "cde_21a.6f", 1048576]
    ],
    gfxMode: "dino",
    z80: "cd_q.5k",
    qsound: true,
    kabuki: "dino",
    qsoundSamples: ["cd-q1.1k", "cd-q2.2k", "cd-q3.3k", "cd-q4.4k"]
  },
  {
    id: "pang3",
    romset: "pang3",
    title: "Pang! 3 (Europe 950601)",
    test: (n) => n.includes("pa3e_17a.11l") && n.includes("pa3e_16a.10l") && n.includes("pa3_11.11f"),
    main: [
      ["wordswap", "pa3e_17a.11l", 0],
      ["wordswap", "pa3e_16a.10l", 524288]
    ],
    gfxMode: "pang3",
    z80: "pa3_11.11f",
    oki: ["pa3_05.10d", "pa3_06.11d"],
    mach215: true,
    soundNoBank: true
  },
  {
    id: "knights",
    romset: "knights",
    title: "Knights of the Round",
    test: (n) => n.includes("kr_23e.8f") && n.includes("kr_22.7f") && n.includes("kr_09.11a"),
    main: [
      ["wordswap", "kr_23e.8f", 0],
      ["wordswap", "kr_22.7f", 524288]
    ],
    gfxMode: "knights",
    z80: "kr_09.11a",
    oki: ["kr_18.11c", "kr_19.12c"]
  }
];
const MAME_CPS1_FAMILIES = [
  { id: "forgottn", re: /^(forgottn|lostwrld)/, title: "Forgotten Worlds / Lost Worlds", cpsb: "B01", mainMode: "hybrid" },
  { id: "ghouls", re: /^(ghouls|daimakai)/, title: "Ghouls'n Ghosts / Daimakaimura", cpsb: "B01" },
  { id: "strider", re: /^strider/, title: "Strider", cpsb: "B01", mainMode: "hybrid" },
  { id: "dynwar", re: /^dynwar/, title: "Dynasty Wars / Tenchi wo Kurau", cpsb: "B02", mainMode: "hybrid" },
  { id: "willow", re: /^willow/, title: "Willow", cpsb: "B03", mainMode: "hybrid" },
  { id: "unsquad", re: /^(unsquad|area88)/, title: "U.N. Squadron / Area 88", cpsb: "B11", mainMode: "pairs4" },
  { id: "ffight", re: /^(ffight|fcrash)/, title: "Final Fight", cpsb: "B04", mainMode: "hybrid" },
  { id: "1941", re: /^1941/, title: "1941: Counter Attack", cpsb: "B05" },
  { id: "mercs", re: /^mercs/, title: "Mercs / Senjou no Ookami II", cpsb: "B12", mainMode: "hybrid" },
  { id: "mtwins", re: /^(mtwins|chikij|mtwinsb)/, title: "Mega Twins / Chiki Chiki Boys", cpsb: "B14", mainMode: "hybrid" },
  { id: "msword", re: /^msword/, title: "Magic Sword", cpsb: "B13", mainMode: "hybrid" },
  { id: "cawing", re: /^cawing/, title: "Carrier Air Wing / U.S. Navy", cpsb: "B16", mainMode: "hybrid" },
  { id: "nemo", re: /^nemo/, title: "Nemo", cpsb: "B15", mainMode: "hybrid" },
  { id: "sf2", re: /^sf2/, title: "Street Fighter II", cpsb: "B11", mainMode: "pairs4" },
  { id: "3wonders", re: /^(3wonders|wonder3)/, title: "Three Wonders / Wonder 3", cpsb: "BT1" },
  { id: "kod", re: /^kod/, title: "The King of Dragons", cpsb: "BT2", mainMode: "pairs4" },
  { id: "captcomm", re: /^captcomm/, title: "Captain Commando", cpsb: "BT3", mainMode: "wordsPair" },
  { id: "knights", re: /^knights/, title: "Knights of the Round", cpsb: "BT4", mainMode: "words" },
  { id: "cworld2j", re: /^cworld2j/, title: "Adventure Quiz Capcom World 2", cpsb: "BT6" },
  { id: "varth", re: /^varth/, title: "Varth", cpsb: "B04", mainMode: "pairs4" },
  { id: "qad", re: /^qad/, title: "Quiz & Dragons", cpsb: "BT7", mainMode: "pairs2" },
  { id: "wof", re: /^(wof|wofpic|wofr1bl)/, title: "Warriors of Fate / Tenchi wo Kurau II", cpsb: "QS1", qsound: true, mainMode: "words" },
  { id: "dino", re: /^(dino|dinopic)/, title: "Cadillacs and Dinosaurs", cpsb: "QS2", qsound: true, mainMode: "words" },
  { id: "punisher", re: /^(punisher|punipic)/, title: "The Punisher", cpsb: "QS3", qsound: true, mainMode: "words" },
  { id: "slammast", re: /^(slammast|slampic|mbomber|mbombrd)/, title: "Saturday Night Slam Masters / Muscle Bomber", cpsb: "QS4", qsound: true, mainMode: "words" },
  { id: "gulunpa", re: /^gulunpa/, title: "Gulun.Pa!", cpsb: "B21" },
  { id: "pnickj", re: /^pnickj/, title: "Pnickies", cpsb: "B21" },
  { id: "qtono2j", re: /^qtono2j/, title: "Quiz Tonosama no Yabou 2", cpsb: "B21" },
  { id: "megaman", re: /^(megaman|rockmanj)/, title: "Mega Man / Rockman: The Power Battle", cpsb: "B21", mainMode: "words" },
  { id: "ganbare", re: /^(pmonster|ganbare|pokonyan|mpumpkin)/, title: "Late CPS-1 / redemption", cpsb: "B21" },
  { id: "pang3", re: /^pang3/, title: "Pang! 3", cpsb: "B21", mainMode: "words" },
  { id: "cps1mult", re: /^cps1mult/, title: "CPS1 Multi Game", cpsb: "B21", special: true },
  { id: "changer", re: /^(wofch|sfzch|sfach|sfzbch)/, title: "CPS Changer", cpsb: "B21", special: true },
  { id: "kenseim", re: /^kenseim/, title: "Ken Sei Mogura: Street Fighter II", cpsb: "B21", special: true }
];
const CPS1_SPLIT_BOOTLEGS = /* @__PURE__ */ new Set([
  "captcommb2",
  "knightsb3",
  "sf2mdt",
  "sf2mdta",
  "sf2mdtb",
  "sf2ceb",
  "sf2ceb2",
  "sf2ceb3",
  "sf2ceb4",
  "sf2ceb5",
  "cawingbl",
  "kodb",
  "varthb",
  "wofpic",
  "wofpic2",
  "wofr1bl",
  "dinopic",
  "dinopic2",
  "punipic",
  "punipic2",
  "punipic3",
  "slampic",
  "slampic2",
  "mtwinsb",
  "fcrash"
]);
function file(n) {
  if (typeof n === "number") return pkg.find((x) => x.calc >>> 0 === n >>> 0);
  const q = String(n);
  if (q[0] === "#") {
    const c = parseInt(q.slice(1), 16) >>> 0;
    return pkg.find((x) => x.calc >>> 0 === c);
  }
  if (q.includes("|")) {
    for (const z of q.split("|")) {
      const f = file(z);
      if (f) return f;
    }
    return null;
  }
  return pkg.find((x) => x.name.toLowerCase() === q.toLowerCase());
}
function romsetName(name) {
  return String(name || "").split(/[\\/]/).pop().replace(/\.zip$/i, "").replace(/\s*\(\d+\)$/, "").trim().toLowerCase();
}
function familyForSet(id) {
  return MAME_CPS1_FAMILIES.find((f) => f.re.test(id)) || null;
}
function setSpecificCpsb(id, fam) {
  if (fam === "ghouls" && id === "daimakair") return "B21";
  if (fam === "strider") {
    if (id === "strideruc") return "B17";
    if (id === "striderjr") return "B21";
  }
  if (fam === "dynwar" && id === "dynwarjr") return "B21";
  if (fam === "unsquad" && id === "area88r") return "B21";
  if (fam === "ffight") {
    if (id === "ffightub" || id === "ffightj3") return "B03";
    if (id === "ffightuc" || id === "ffightj4") return "B05";
    if (id === "ffightj1") return "B01";
    if (id === "ffightj2") return "B02";
    if (id === "ffightae") return "B21";
    return "B04";
  }
  if (fam === "cawing") {
    if (id === "cawingu") return "B05";
    if (id === "cawingjr") return "B21";
    return "B16";
  }
  if (fam === "captcomm" && id === "captcommb2") return "BT4";
  if (fam === "sf2") {
    const wwCpsb = {
      sf2: "B11",
      sf2ea: "B17",
      sf2eb: "B17",
      sf2ed: "B05",
      sf2ee: "B18",
      sf2ef: "B15",
      sf2em: "B17",
      sf2en: "B17",
      sf2ua: "B17",
      sf2ub: "B17",
      sf2uc: "B12",
      sf2ud: "B05",
      sf2ue: "B18",
      sf2uf: "B15",
      sf2ug: "B11",
      sf2uh: "B13",
      sf2ui: "B14",
      sf2uk: "B17",
      sf2um: "B17",
      sf2j: "B13",
      sf2j17: "B17",
      sf2ja: "B17",
      sf2jc: "B12",
      sf2jf: "B15",
      sf2jh: "B13",
      sf2jl: "B17",
      sf2qp1: "B17",
      sf2qp2: "B14",
      sf2thndr: "B17",
      sf2thndr2: "B17"
    };
    if (wwCpsb[id]) return wwCpsb[id];
    if (/^sf2ce/.test(id) || /^sf2(hf|hfu|hfj)/.test(id) || /^sf2(rb|red|v004|acc|amf|dkot|level|m\d|yyc|koryu|dongb|re|mkot)/.test(id)) return "B21";
    return "B17";
  }
  if (fam === "varth") {
    if (id === "varthj") return "BT5";
    if (id === "varthjr") return "B21";
    return "B04";
  }
  if (fam === "qad" && id === "qadjr") return "B21";
  if (fam === "slammast" && /^mbombrd/.test(id)) return "QS5";
  if (fam === "changer" && id === "wofch") return "QS1";
  if (fam === "pang3" && id === "pang3b3") return "B17";
  return null;
}
function detect(zipName = "") {
  const names = pkg.map((x) => x.name.toLowerCase()), crcs = new Set(pkg.map((x) => x.calc >>> 0));
  const exact = EXACT_SPECS.find((s) => s.test && s.test(names) || s.crcs && s.crcs.every((c) => crcs.has(c >>> 0)));
  if (exact) return __spreadProps(__spreadValues({}, exact), { sourceZip: romsetName(zipName), romset: exact.romset || romsetName(zipName) || exact.id, generic: false, layoutSafe: true, layoutNote: "MAME wiring verificato" });
  const id = romsetName(zipName), fam = familyForSet(id);
  if (!fam) return null;
  const split = CPS1_SPLIT_BOOTLEGS.has(id);
  return {
    id,
    romset: id,
    family: fam.id,
    title: "".concat(fam.title, " [").concat(id, "]"),
    generic: true,
    cpsb: setSpecificCpsb(id, fam.id) || fam.cpsb,
    qsound: !!fam.qsound,
    kabuki: fam.qsound && ["wof", "dino", "punisher", "slammast"].includes(fam.id) ? fam.id : null,
    special: !!fam.special || split,
    mainMode: fam.mainMode || "adaptive",
    splitBootleg: split,
    layoutSafe: false,
    layoutNote: "family loader pending"
  };
}
function be32a(a, o) {
  return ((a[o] || 0) << 24 | (a[o + 1] || 0) << 16 | (a[o + 2] || 0) << 8 | (a[o + 3] || 0)) >>> 0;
}
function mainImageScore(a) {
  if (!a || a.length < 8) return -999;
  const sp = be32a(a, 0), pc = be32a(a, 4);
  let s = 0;
  if ((sp & 16711680) === 16711680) s += 14;
  else if (sp >= 9437184 && sp <= 16777215) s += 4;
  else s -= 8;
  if (!(pc & 1) && pc < a.length) s += 14;
  else s -= 12;
  if (pc + 1 < a.length) {
    const op = a[pc] << 8 | a[pc + 1];
    if (op !== 0 && op !== 65535) s += 4;
  }
  for (let v = 2; v < 8; v++) {
    const q = be32a(a, v * 4);
    if (q === 0 || q === 4294967295) s += 0;
    else if (!(q & 1) && (q < a.length || (q & 16711680) === 16711680)) s++;
  }
  return s;
}
function socketInfo(name) {
  const m = name.toLowerCase().match(/\.(\d+)([a-z])$/);
  return m ? { row: +m[1], col: m[2] } : null;
}
function mainFileScore(f) {
  const n = f.name.toLowerCase(), z = f.data.length, si = socketInfo(n);
  let s = 0;
  if (f.sourceZip && romsetName(f.sourceZip) === romsetName(currentZipName)) s += 80;
  if (z !== 131072 && z !== 262144 && z !== 524288) return -1e3;
  if (maskSlot(n)) return -1e3;
  if (/\.(?:12b|13c|10a|5k|14a|14c)$/.test(n)) s -= 100;
  if (si) {
    if (si.row >= 11) s += 28;
    else if (si.row >= 9) s += 12;
    else if (si.row >= 6) s += 5;
    if (/[efghjl]/.test(si.col)) s += 14;
    else if (/[abcd]/.test(si.col)) s -= 12;
  }
  if (/(?:^|[_-])(?:2[1-9]|3\d|4[0-3])(?:[a-z])?\./.test(n)) s += 12;
  if (/(?:32m|23[a-z]?|22[a-z]?|21[a-z]?)[.-]/.test(n)) s += 10;
  if (z === 524288) s += 4;
  return s;
}
function interleavePair(out, a, b, off) {
  const n = Math.min(a.data.length, b.data.length);
  for (let i = 0; i < n; i++) {
    out[off + i * 2] = a.data[i];
    out[off + i * 2 + 1] = b.data[i];
  }
  return n * 2;
}
function wordSwapInto(out, a, off) {
  for (let i = 0; i + 1 < a.data.length; i += 2) {
    out[off + i] = a.data[i + 1];
    out[off + i + 1] = a.data[i];
  }
  return a.data.length;
}
function trimMain(m) {
  let end = m.length;
  while (end > 1048576 && m[end - 1] === 255) end--;
  return m.slice(0, Math.max(1048576, end + 1 & ~1));
}
function bestPairForRow(row) {
  const q = pkg.filter((f) => {
    var _a;
    return f.data.length === 131072 && ((_a = socketInfo(f.name)) == null ? void 0 : _a.row) === row;
  }).map((f) => ({ f, sc: mainFileScore(f), si: socketInfo(f.name) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc || a.si.col.localeCompare(b.si.col));
  if (q.length < 2) return null;
  let pair = [q[0], q.find((x) => x.si.col !== q[0].si.col)].filter(Boolean);
  if (pair.length < 2) return null;
  pair.sort((x, y) => x.si.col.localeCompare(y.si.col));
  return { row, even: pair[0].f, odd: pair[1].f, score: pair[0].sc + pair[1].sc };
}
function programWords() {
  return pkg.filter((f) => f.data.length === 524288 && mainFileScore(f) > 0).filter((f) => {
    const si = socketInfo(f.name);
    return !si || /[efghjl]/.test(si.col);
  }).sort((a, b) => {
    const A = socketInfo(a.name), B = socketInfo(b.name);
    if (A && B && A.row !== B.row) return B.row - A.row;
    return mainFileScore(b) - mainFileScore(a) || a.name.localeCompare(b.name);
  });
}
function candidateRows() {
  const rows = [...new Set(pkg.filter((f) => f.data.length === 131072 && mainFileScore(f) > 0).map((f) => {
    var _a;
    return (_a = socketInfo(f.name)) == null ? void 0 : _a.row;
  }).filter(Number.isFinite))];
  return rows;
}
function rowOrderForMode(mode, rows) {
  const has = (r) => rows.includes(r);
  if (mode === "pairs4") {
    if (has(13) && has(12)) return [12, 13, 10, 11].filter(has);
    return [11, 12, 9, 10].filter(has);
  }
  if (mode === "pairs2") {
    if (has(12) && has(13)) return [12, 13];
    if (has(11) && has(12)) return [11, 12];
  }
  if (mode === "hybrid") {
    if (has(12) && has(13) && !has(11)) return [12, 13];
    if (has(11) && has(12)) return [11, 12];
    return rows.slice().sort((a, b) => b - a).slice(0, 2).sort((a, b) => a - b);
  }
  return rows.slice().sort((a, b) => a - b);
}
function buildFamilyMain(s, mode) {
  const out = new Uint8Array(4194304);
  out.fill(255);
  let used = [], off = 0;
  const rows = candidateRows(), order = rowOrderForMode(mode, rows), words = programWords();
  if (mode === "hybrid") {
    for (const r of order.slice(0, 2)) {
      const p = bestPairForRow(r);
      if (p) {
        interleavePair(out, p.even, p.odd, off);
        used.push(p.even.name, p.odd.name);
        off += 262144;
      }
    }
    if (words[0]) {
      wordSwapInto(out, words[0], 524288);
      used.push(words[0].name);
    }
  } else if (mode === "pairs4" || mode === "pairs2") {
    for (const r of order.slice(0, mode === "pairs4" ? 4 : 2)) {
      const p = bestPairForRow(r);
      if (p) {
        interleavePair(out, p.even, p.odd, off);
        used.push(p.even.name, p.odd.name);
        off += 262144;
      }
    }
  } else if (mode === "words") {
    off = 0;
    for (const w of words.slice(0, 4)) {
      wordSwapInto(out, w, off);
      used.push(w.name);
      off += w.data.length;
    }
  } else if (mode === "wordsPair") {
    off = 0;
    for (const w of words.slice(0, 2)) {
      wordSwapInto(out, w, off);
      used.push(w.name);
      off += w.data.length;
    }
    const pairRows = rows.slice().sort((a, b) => a - b);
    for (const r of pairRows) {
      const p = bestPairForRow(r);
      if (p) {
        interleavePair(out, p.even, p.odd, off);
        used.push(p.even.name, p.odd.name);
        break;
      }
    }
  } else return null;
  const im = trimMain(out), sc = mainImageScore(im);
  return { image: im, score: sc, used };
}
function buildMainGeneric(s) {
  const modes = [s.mainMode, "hybrid", "pairs4", "pairs2", "words", "wordsPair"].filter((x, i, a) => x && a.indexOf(x) === i);
  let best = null;
  for (const mode of modes) {
    const q = buildFamilyMain(s, mode);
    if (!q) continue;
    q.rank = q.score + (mode === s.mainMode && q.score >= 12 ? 20 : 0);
    if (!best || q.rank > best.rank) best = __spreadProps(__spreadValues({}, q), { mode });
  }
  if (!best) {
    s._mainNames = /* @__PURE__ */ new Set();
    s.layoutScore = -999;
    s.layoutSafe = false;
    s.layoutNote = "nessun layout 68000 candidato";
    return new Uint8Array(1048576);
  }
  s._mainNames = new Set(best.used.map((x) => x.toLowerCase()));
  s.layoutScore = best.score;
  s.layoutSafe = best.score >= 12;
  s.layoutNote = "".concat(best.mode, " \xB7 reset score ").concat(best.score, " \xB7 ").concat(best.used.join(", "));
  return best.image;
}
function pang3Mach215Decrypt(m) {
  const end = Math.min(1048576, m.length);
  for (let a = 524288; a + 1 < end; a += 2) {
    const src = (m[a] << 8 | m[a + 1]) & 65535;
    let dst = src & 65280;
    if (src & 1) dst ^= 4;
    if (src & 2) dst ^= 33;
    if (src & 4) dst ^= 1;
    if (~src & 8) dst ^= 80;
    if (src & 16) dst ^= 64;
    if (src & 32) dst ^= 6;
    if (src & 64) dst ^= 8;
    if (~src & 128) dst ^= 136;
    m[a] = dst >>> 8 & 255;
    m[a + 1] = dst & 255;
  }
  return m;
}
function buildMain(s) {
  if ((s.family || s.id) === "ffight") {
    const chips = ["#f9a5ce83", "#65f11215", "#e1033784", "#995e968a", "#c747696e"].map(file);
    if (chips.some((f) => !f)) throw Error("\u5FEB\u6253\u65CB\u98CE\u4E3B\u7A0B\u5E8F\u8D44\u6E90\u4E0D\u5B8C\u6574");
    const m2 = new Uint8Array(1048576);
    interleavePair(m2, chips[0], chips[1], 0);
    interleavePair(m2, chips[2], chips[3], 262144);
    wordSwapInto(m2, chips[4], 524288);
    s._mainNames = new Set(chips.map((f) => f.name.toLowerCase()));
    s.layoutSafe = true;
    s.layoutNote = "CRC-verified Final Fight World program";
    s.layoutScore = mainImageScore(m2);
    return m2;
  }
  if (s.generic) return buildMainGeneric(s);
  const m = new Uint8Array(2097152);
  m.fill(255);
  for (const x of s.main) {
    if (x[0] === "interleave") {
      let a = file(x[1]), b = file(x[2]);
      if (!a || !b) continue;
      for (let i = 0; i < Math.min(a.data.length, b.data.length); i++) {
        m[x[3] + i * 2] = a.data[i];
        m[x[3] + i * 2 + 1] = b.data[i];
      }
    } else if (x[0] === "wordswap") {
      let a = file(x[1]);
      if (!a) continue;
      for (let i = 0; i + 1 < a.data.length; i += 2) {
        m[x[2] + i] = a.data[i + 1];
        m[x[2] + i + 1] = a.data[i];
      }
    } else if (x[0] === "linear16") {
      let a = file(x[1]);
      if (!a) continue;
      m.set(a.data, x[2]);
    }
  }
  if (s.mach215) pang3Mach215Decrypt(m);
  let end = m.length;
  while (end > 0 && m[end - 1] === 255) end--;
  return m.slice(0, Math.max(end, 1048576));
}
function groupWordSkip6(out, data, base) {
  let pos = base;
  for (let i = 0; i + 1 < data.length; i += 2, pos += 8) {
    out[pos] = data[i];
    out[pos + 1] = data[i + 1];
  }
}
function load64Byte(out, data, base) {
  for (let i = 0; i < data.length; i++) out[base + i * 8] = data[i];
}
function maskSlot(n) {
  const m = n.toLowerCase().match(/(?:^|[-_])([1-8])m\./);
  return m ? +m[1] : 0;
}
function gfxCandidate(f, s) {
  var _a;
  const n = f.name.toLowerCase(), z = f.data.length;
  if (z < 65536 || z > 2097152) return false;
  if ((_a = s._mainNames) == null ? void 0 : _a.has(n)) return false;
  if (/\.(?:12b|13c|10a|5k)$/.test(n)) return false;
  if (/\.(?:11c|12c|11e|12e)$/.test(n) && /(?:^|[_-])(?:18|19|30)(?:[^0-9]|$)/.test(n)) return false;
  if (maskSlot(n)) return true;
  const m = n.match(/\.(\d+)([a-h])$/);
  if (m && +m[1] <= 10) return true;
  return z >= 524288;
}
function buildGfxGeneric(s) {
  let files = pkg.filter((f) => gfxCandidate(f, s));
  const masks = files.filter((f) => maskSlot(f.name));
  if (masks.length >= 4) {
    const bySlot = /* @__PURE__ */ new Map();
    for (const f of masks) bySlot.set(maskSlot(f.name), f);
    const maxLen = Math.max(...masks.map((f) => f.data.length)), banks = [2, 4, 6, 8].some((k) => bySlot.has(k)) ? 2 : 1;
    const out = new Uint8Array(maxLen * 4 * banks);
    const layout = [[5, 0], [7, 2], [1, 4], [3, 6], [6, maxLen * 4 + 0], [8, maxLen * 4 + 2], [2, maxLen * 4 + 4], [4, maxLen * 4 + 6]];
    for (const [slot, base] of layout) {
      const f = bySlot.get(slot);
      if (f) groupWordSkip6(out, f.data, base);
    }
    s._gfxNames = new Set(masks.map((f) => f.name.toLowerCase()));
    s.gfxHeuristic = "mask ROM 64-bit word";
    return out;
  }
  const groups = /* @__PURE__ */ new Map();
  for (const f of files) {
    const z = f.data.length;
    if (!groups.has(z)) groups.set(z, []);
    groups.get(z).push(f);
  }
  let chosen = [...groups.values()].sort((a, b) => b.length * b[0].data.length - a.length * a[0].data.length)[0] || [];
  chosen = chosen.sort((a, b) => a.name.localeCompare(b.name, void 0, { numeric: true }));
  if (chosen.length >= 8) {
    const usable = Math.floor(chosen.length / 8) * 8, sz = chosen[0].data.length, out = new Uint8Array(usable / 8 * sz * 8);
    for (let g = 0; g < usable / 8; g++) for (let lane = 0; lane < 8; lane++) load64Byte(out, chosen[g * 8 + lane].data, g * sz * 8 + lane);
    s._gfxNames = new Set(chosen.slice(0, usable).map((f) => f.name.toLowerCase()));
    s.gfxHeuristic = "EPROM 64-bit byte lanes (heuristic)";
    return out;
  }
  if (chosen.length >= 4) {
    const usable = Math.floor(chosen.length / 4) * 4, sz = chosen[0].data.length, out = new Uint8Array(usable / 4 * sz * 4);
    for (let g = 0; g < usable / 4; g++) for (let lane = 0; lane < 4; lane++) groupWordSkip6(out, chosen[g * 4 + lane].data, g * sz * 4 + lane * 2);
    s._gfxNames = new Set(chosen.slice(0, usable).map((f) => f.name.toLowerCase()));
    s.gfxHeuristic = "EPROM 64-bit word lanes (heuristic)";
    return out;
  }
  s._gfxNames = /* @__PURE__ */ new Set();
  s.gfxHeuristic = "GFX layout unresolved";
  return new Uint8Array(0);
}
function buildGfx(s) {
  if (s.gfxMode === "1941crc") {
    const out = new Uint8Array(2097152);
    for (const [n, b] of [["#01d1cb11", 0], ["#aeaa3509", 2], ["#ff77985a", 4], ["#983be58f", 6]]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.gfxMode === "area88crc") {
    const out = new Uint8Array(2097152);
    const a = [
      ["#db9376f8", 0],
      ["#392151b4", 1],
      ["#81436481", 2],
      ["#e246ed9f", 3],
      ["#9cd6e2a3", 4],
      ["#0b8e0df4", 5],
      ["#8b9e75b9", 6],
      ["#db6acdcf", 7],
      ["#4219b622", 1048576],
      ["#bac5dec5", 1048577],
      ["#e6bae179", 1048578],
      ["#c8f04223", 1048579],
      ["#15ccf981", 1048580],
      ["#9336db6a", 1048581],
      ["#9b8e1363", 1048582],
      ["#3968f4b5", 1048583]
    ];
    for (const [n, b] of a) {
      const f = file(n);
      if (f) load64Byte(out, f.data, b);
    }
    return out;
  }
  if (s.gfxMode === "sf2crc") {
    const out = new Uint8Array(6291456);
    for (const [n, b] of [
      ["#22c9cc8e", 0],
      ["#57213be8", 2],
      ["#ba529b4f", 4],
      ["#4b1b33a8", 6],
      ["#2c7e2229", 2097152],
      ["#b5548f17", 2097154],
      ["#14b84312", 2097156],
      ["#5e9cd89a", 2097158],
      ["#994bfa58", 4194304],
      ["#3e66ad9d", 4194306],
      ["#c1befaa8", 4194308],
      ["#0627c831", 4194310]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.gfxMode === "sf2cecrc") {
    const out = new Uint8Array(6291456);
    for (const [n, b] of [
      ["#03b0d852", 0],
      ["#cdb5f027", 2],
      ["#840289ec", 4],
      ["#e2799472", 6],
      ["#ba8a2761", 2097152],
      ["#21e3f87d", 2097154],
      ["#e584bfb5", 2097156],
      ["#befc47df", 2097158],
      ["#960687d5", 4194304],
      ["#d6ec9a0a", 4194306],
      ["#978ecd18", 4194308],
      ["#ed2c67f6", 4194310]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.gfxMode === "captcommbcrc") {
    const out = new Uint8Array(4194304);
    for (const [n, b] of [
      ["#f863071c", 0],
      ["#4b03c308", 2],
      ["#3383ea96", 4],
      ["#b8e1f4cf", 6]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.gfxMode === "pang3") {
    const out = new Uint8Array(4194304), a = file("pa3-01m.2c"), b = file("pa3-07m.2f");
    if (a) {
      const h = Math.min(1048576, a.data.length);
      groupWordSkip6(out, a.data.subarray(0, h), 0);
      if (a.data.length > 1048576) groupWordSkip6(out, a.data.subarray(1048576, Math.min(2097152, a.data.length)), 4);
    }
    if (b) {
      const h = Math.min(1048576, b.data.length);
      groupWordSkip6(out, b.data.subarray(0, h), 2);
      if (b.data.length > 1048576) groupWordSkip6(out, b.data.subarray(1048576, Math.min(2097152, b.data.length)), 6);
    }
    return out;
  }
  if (s.generic) return buildGfxGeneric(s);
  if (s.id === "1941") {
    const out = new Uint8Array(2097152);
    for (const [n, b] of [["41-5m.7a", 0], ["41-7m.9a", 2], ["41-1m.3a", 4], ["41-3m.5a", 6]]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.id === "ghouls") {
    const out = new Uint8Array(3145728);
    for (const [n, b] of [["dm-05.3a", 0], ["dm-07.3f", 2], ["dm-06.3c", 4], ["dm-08.3g", 6]]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    const bank0 = ["09.4a", "18.7a", "13.4e", "22.7e", "11.4c", "20.7c", "15.4g", "24.7g"];
    const bank1 = ["10.4b", "19.7b", "14.4f", "23.7f", "12.4d", "21.7d", "16.4h", "25.7h"];
    for (let lane = 0; lane < 8; lane++) {
      let f = file(bank0[lane]);
      if (f) load64Byte(out, f.data, 2097152 + lane);
      f = file(bank1[lane]);
      if (f) load64Byte(out, f.data, 2621440 + lane);
    }
    return out;
  }
  if (s.id === "area88") {
    const out = new Uint8Array(2097152);
    const a = [
      ["ar_09.4b", 0],
      ["ar_01.4a", 1],
      ["ar_13.9b", 2],
      ["ar_05.9a", 3],
      ["ar_24.5e", 4],
      ["ar_17.5c", 5],
      ["ar_38.8h", 6],
      ["ar_32.8f", 7],
      ["ar_10.5b", 1048576],
      ["ar_02.5a", 1048577],
      ["ar_14.10b", 1048578],
      ["ar_06.10a", 1048579],
      ["ar_25.7e", 1048580],
      ["ar_18.7c", 1048581],
      ["ar_39.9h", 1048582],
      ["ar_33.9f", 1048583]
    ];
    for (const [n, b] of a) {
      const f = file(n);
      if (f) load64Byte(out, f.data, b);
    }
    return out;
  }
  if (s.id === "3wonders") {
    const out = new Uint8Array(4194304);
    for (const [n, b] of [
      ["rt-5m.7a", 0],
      ["rt-7m.9a", 2],
      ["rt-1m.3a", 4],
      ["rt-3m.5a", 6],
      ["rt-6m.8a", 2097152],
      ["rt-8m.10a", 2097154],
      ["rt-2m.4a", 2097156],
      ["rt-4m.6a", 2097158]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.id === "sf2") {
    const out = new Uint8Array(6291456);
    for (const [n, b] of [
      ["sf2-5m.4a", 0],
      ["sf2-7m.6a", 2],
      ["sf2-1m.3a", 4],
      ["sf2-3m.5a", 6],
      ["sf2-6m.4c", 2097152],
      ["sf2-8m.6c", 2097154],
      ["sf2-2m.3c", 2097156],
      ["sf2-4m.5c", 2097158],
      ["sf2-13m.4d", 4194304],
      ["sf2-15m.6d", 4194306],
      ["sf2-9m.3d", 4194308],
      ["sf2-11m.5d", 4194310]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.id === "sf2ce") {
    const out = new Uint8Array(6291456);
    for (const [n, b] of [
      ["s92-1m.3a", 0],
      ["s92-3m.5a", 2],
      ["s92-2m.4a", 4],
      ["s92-4m.6a", 6],
      ["s92-5m.7a", 2097152],
      ["s92-7m.9a", 2097154],
      ["s92-6m.8a", 2097156],
      ["s92-8m.10a", 2097158],
      ["s92-10m.3c", 4194304],
      ["s92-12m.5c", 4194306],
      ["s92-11m.4c", 4194308],
      ["s92-13m.6c", 4194310]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.gfxMode === "kodr1crc") {
    const out = new Uint8Array(4194304);
    for (const [n, b] of [
      ["#e45b8701", 0],
      ["#a7750322", 2],
      ["#5f74bf78", 4],
      ["#5e5303bf", 6],
      ["#113358f3", 2097152],
      ["#38853c44", 2097154],
      ["#9ef36604", 2097156],
      ["#402b9b4f", 2097158]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.id === "kod") {
    const out = new Uint8Array(4194304);
    for (const [n, b] of [
      ["kd-5m.4a", 0],
      ["kd-7m.6a", 2],
      ["kd-1m.3a", 4],
      ["kd-3m.5a", 6],
      ["kd-6m.4c", 2097152],
      ["kd-8m.6c", 2097154],
      ["kd-2m.3c", 2097156],
      ["kd-4m.5c", 2097158]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.id === "dino") {
    const out = new Uint8Array(4194304);
    for (const [n, b] of [
      ["cd-1m.3a", 0],
      ["cd-3m.5a", 2],
      ["cd-2m.4a", 4],
      ["cd-4m.6a", 6],
      ["cd-5m.7a", 2097152],
      ["cd-7m.9a", 2097154],
      ["cd-6m.8a", 2097156],
      ["cd-8m.10a", 2097158]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.id === "captcomm") {
    const out = new Uint8Array(4194304);
    for (const [n, b] of [
      ["cc-5m.3a", 0],
      ["cc-7m.5a", 2],
      ["cc-1m.4a", 4],
      ["cc-3m.6a", 6],
      ["cc-6m.7a", 2097152],
      ["cc-8m.9a", 2097154],
      ["cc-2m.8a", 2097156],
      ["cc-4m.10a", 2097158]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  if (s.id === "knights") {
    const out = new Uint8Array(4194304);
    for (const [n, b] of [
      ["kr-5m.3a", 0],
      ["kr-7m.5a", 2],
      ["kr-1m.4a", 4],
      ["kr-3m.6a", 6],
      ["kr-6m.7a", 2097152],
      ["kr-8m.9a", 2097154],
      ["kr-2m.8a", 2097156],
      ["kr-4m.10a", 2097158]
    ]) {
      const f = file(n);
      if (f) groupWordSkip6(out, f.data, b);
    }
    return out;
  }
  return new Uint8Array(0);
}
function soundCpuScore(f, s) {
  var _a, _b;
  const n = f.name.toLowerCase();
  if (((_a = s._mainNames) == null ? void 0 : _a.has(n)) || ((_b = s._gfxNames) == null ? void 0 : _b.has(n))) return -999;
  let q = 0, z = f.data.length;
  if (z < 32768 || z > 262144) return -999;
  if (/\.(?:12b|13c|10a|5k)$/.test(n)) q += 50;
  if (/(?:^|[_-])(?:9|23|26)(?:[^0-9]|$)/.test(n)) q += 10;
  if (z === 65536) q += 12;
  if (z === 131072) q += 6;
  return q;
}
function buildQSoundRegionFromFile(z) {
  if (!z) return null;
  const zr = new Uint8Array(163840);
  zr.fill(255);
  zr.set(z.data.subarray(0, Math.min(32768, z.data.length)), 0);
  if (z.data.length > 32768) zr.set(z.data.subarray(32768, Math.min(131072, z.data.length)), 65536);
  return zr;
}
function buildSoundGeneric(s) {
  var _a;
  if (s.qsound) {
    const cand = pkg.filter((f) => /\.5k$/i.test(f.name) || f.data.length === 131072).sort((a, b) => soundCpuScore(b, s) - soundCpuScore(a, s));
    const z2 = cand[0] || null, zr2 = buildQSoundRegionFromFile(z2);
    const used2 = /* @__PURE__ */ new Set([...s._mainNames || [], ...s._gfxNames || []]);
    if (z2) used2.add(z2.name.toLowerCase());
    const samples2 = pkg.filter((f) => !used2.has(f.name.toLowerCase()) && f.data.length >= 262144 && f.data.length <= 1048576 && /(?:-q[1-8]\.|_q[1-8]\.|\.[1-8]k$)/i.test(f.name));
    const olen2 = samples2.reduce((a, b) => a + b.data.length, 0), qs = new Uint8Array(olen2);
    let p2 = 0;
    for (const f of samples2) {
      qs.set(f.data, p2);
      p2 += f.data.length;
    }
    s.soundHeuristic = z2 ? "QSound Z80 ".concat(z2.name, " \xB7 Kabuki ").concat(s.kabuki || "?") : "QSound Z80 non identificato";
    return { z80: zr2, oki: qs };
  }
  const zs = pkg.map((f) => ({ f, score: soundCpuScore(f, s) })).sort((a, b) => b.score - a.score), z = ((_a = zs[0]) == null ? void 0 : _a.score) > 0 ? zs[0].f : null;
  let zr = null;
  if (z) {
    zr = new Uint8Array(98304);
    zr.set(z.data.slice(0, 32768), 0);
    zr.set(z.data.slice(32768, 65536), 65536);
  }
  const used = /* @__PURE__ */ new Set([...s._mainNames || [], ...s._gfxNames || []]);
  if (z) used.add(z.name.toLowerCase());
  const samples = pkg.filter((f) => !used.has(f.name.toLowerCase()) && f.data.length >= 131072 && f.data.length <= 1048576 && /\.(?:11c|12c|11e|12e|7c|8c)$/.test(f.name.toLowerCase()));
  const olen = samples.reduce((a, b) => a + b.data.length, 0), oki = new Uint8Array(olen);
  let p = 0;
  for (const f of samples) {
    oki.set(f.data, p);
    p += f.data.length;
  }
  s.soundHeuristic = z ? "Z80 ".concat(z.name) : "Z80 non identificato";
  return { z80: zr, oki };
}
function buildSound(s) {
  if ((s.family || s.id) === "ffight") {
    const z2 = file("#b8367eb5"), a = file("#375c66e7"), b = file("#1ef137f9");
    if (!z2 || !a || !b) throw Error("\u5FEB\u6253\u65CB\u98CE\u58F0\u97F3\u8D44\u6E90\u4E0D\u5B8C\u6574");
    const zr2 = new Uint8Array(98304);
    zr2.set(z2.data.subarray(0, 32768));
    zr2.set(z2.data.subarray(32768, 65536), 65536);
    const oki2 = new Uint8Array(262144);
    oki2.set(a.data, 0);
    oki2.set(b.data, 131072);
    s.soundHeuristic = "CRC-verified Z80 + both OKI ROMs";
    return { z80: zr2, oki: oki2 };
  }
  if (s.generic) return buildSoundGeneric(s);
  let z = file(s.z80), zr = null;
  if (s.qsound) zr = buildQSoundRegionFromFile(z);
  else if (z) {
    zr = new Uint8Array(98304);
    zr.set(z.data.slice(0, 32768), 0);
    if (!s.soundNoBank) zr.set(z.data.slice(32768, 65536), 65536);
  }
  let os = [];
  for (const n of (s.qsound ? s.qsoundSamples : s.oki) || []) {
    let f = file(n);
    if (f) os.push(f.data);
  }
  let olen = os.reduce((a, b) => a + b.length, 0), oki = new Uint8Array(olen), p = 0;
  for (const a of os) {
    oki.set(a, p);
    p += a.length;
  }
  return { z80: zr, oki };
}
const CPS_PROFILES = {
  "1941": {
    name: "YI24B \xB7 CPS-B-05",
    idReg: 32,
    idValue: 5,
    layerCtrl: 40,
    paletteCtrl: 50,
    buttons: 2,
    enables: [2, 8, 32],
    priorities: [42, 44, 46, 48],
    bankSizes: [32768, 0, 0, 0],
    ranges: [
      { type: 1, start: 0, end: 8191, bank: 0 },
      { type: 8, start: 8192, end: 16383, bank: 0 },
      { type: 2, start: 16384, end: 18431, bank: 0 },
      { type: 4, start: 18432, end: 32767, bank: 0 }
    ]
  },
  "ghouls": {
    name: "DM620 \xB7 CPS-B-01",
    idReg: -1,
    idValue: 0,
    layerCtrl: 38,
    paletteCtrl: 48,
    buttons: 2,
    enables: [2, 4, 8],
    priorities: [40, 42, 44, 46],
    bankSizes: [32768, 8192, 8192, 0],
    ranges: [
      { type: 8, start: 32768, end: 49151, bank: 1 },
      { type: 1, start: 8192, end: 16383, bank: 2 },
      { type: 1 | 2 | 4 | 8 | 16, start: 0, end: 131071, bank: 0 }
    ]
  },
  "area88": {
    name: "AR22B \xB7 CPS-B-11",
    idReg: 50,
    idValue: 1025,
    layerCtrl: 38,
    paletteCtrl: 48,
    buttons: 2,
    enables: [8, 16, 32],
    priorities: [40, 42, 44, 46],
    bankSizes: [16384, 16384, 0, 0],
    ranges: [
      { type: 1, start: 0, end: 12287, bank: 0 },
      { type: 2, start: 12288, end: 16383, bank: 0 },
      { type: 4, start: 16384, end: 24575, bank: 1 },
      { type: 8, start: 24576, end: 32767, bank: 1 }
    ]
  },
  "3wonders": {
    name: "RT24B \xB7 CPS-B-21 BT1",
    idReg: 50,
    idValue: 2048,
    layerCtrl: 40,
    paletteCtrl: 48,
    buttons: 2,
    enables: [32, 4, 8],
    priorities: [38, 36, 34, 32],
    mult: { factor1: 14, factor2: 12, resultLo: 10, resultHi: 8 },
    bankSizes: [32768, 32768, 0, 0],
    ranges: [
      { type: 1, start: 0, end: 21503, bank: 0 },
      { type: 2, start: 21504, end: 28671, bank: 0 },
      { type: 8, start: 28672, end: 32767, bank: 0 },
      { type: 8, start: 0, end: 16383, bank: 1 },
      { type: 4, start: 10240, end: 32767, bank: 1 },
      { type: 1, start: 21504, end: 32767, bank: 1 }
    ]
  },
  "sf2": {
    name: "STF29 \xB7 CPS-B-11",
    idReg: 50,
    idValue: 1025,
    layerCtrl: 38,
    paletteCtrl: 48,
    buttons: 3,
    enables: [8, 16, 32],
    priorities: [40, 42, 44, 46],
    in2Addr: 54,
    bankSizes: [32768, 32768, 32768, 0],
    ranges: [
      { type: 1, start: 0, end: 32767, bank: 0 },
      { type: 1, start: 32768, end: 65535, bank: 1 },
      { type: 1, start: 65536, end: 73727, bank: 2 },
      { type: 8, start: 8192, end: 16383, bank: 2 },
      { type: 2, start: 16384, end: 20479, bank: 2 },
      { type: 4, start: 20480, end: 32767, bank: 2 }
    ]
  },
  "sf2ce": {
    name: "S9263B \xB7 CPS-B-21 DEF",
    idReg: -1,
    idValue: 0,
    layerCtrl: 38,
    paletteCtrl: 48,
    buttons: 3,
    enables: [2, 4, 8],
    priorities: [40, 42, 44, 46],
    in2Addr: 54,
    mult: { factor1: 0, factor2: 2, resultLo: 4, resultHi: 6 },
    bankSizes: [32768, 32768, 32768, 0],
    ranges: [
      { type: 1, start: 0, end: 32767, bank: 0 },
      { type: 1, start: 32768, end: 65535, bank: 1 },
      { type: 1, start: 65536, end: 73727, bank: 2 },
      { type: 8, start: 8192, end: 16383, bank: 2 },
      { type: 2, start: 16384, end: 20479, bank: 2 },
      { type: 4, start: 20480, end: 32767, bank: 2 }
    ]
  },
  "kod": {
    name: "KD29B \xB7 CPS-B-21 BT2",
    idReg: -1,
    idValue: 0,
    layerCtrl: 32,
    paletteCtrl: 48,
    buttons: 2,
    enables: [48, 8, 48],
    priorities: [46, 44, 42, 40],
    in2Addr: 54,
    out2Addr: 52,
    mult: { factor1: 30, factor2: 28, resultLo: 26, resultHi: 24 },
    bankSizes: [32768, 32768, 0, 0],
    ranges: [
      { type: 1, start: 0, end: 32767, bank: 0 },
      { type: 1, start: 32768, end: 36863, bank: 1 },
      { type: 4, start: 36864, end: 49151, bank: 1 },
      { type: 2, start: 49152, end: 55295, bank: 1 },
      { type: 8, start: 55296, end: 65535, bank: 1 }
    ]
  },
  "captcomm": {
    name: "CC63B \xB7 CPS-B-21 BT3",
    idReg: -1,
    idValue: 0,
    layerCtrl: 32,
    paletteCtrl: 48,
    buttons: 2,
    enables: [32, 18, 18],
    priorities: [46, 44, 42, 40],
    in2Addr: 54,
    in3Addr: 56,
    out2Addr: 52,
    mult: { factor1: 6, factor2: 4, resultLo: 2, resultHi: 0 },
    bankSizes: [32768, 32768, 0, 0],
    ranges: [
      { type: 1 | 4, start: 0, end: 32767, bank: 0 },
      { type: 1 | 2 | 4 | 8, start: 32768, end: 65535, bank: 1 }
    ]
  },
  "dino": {
    name: "CD63B \xB7 CPS-B-21 QS2",
    idReg: -1,
    idValue: 0,
    layerCtrl: 10,
    paletteCtrl: 4,
    buttons: 3,
    enables: [22, 22, 22],
    priorities: [12, 14, 0, 2],
    in2Addr: 54,
    in3Addr: 56,
    out2Addr: 52,
    ignoreLayerEnable: true,
    bankSizes: [32768, 32768, 0, 0],
    ranges: [
      { type: 1 | 2 | 4 | 8, start: 0, end: 32767, bank: 0 },
      { type: 1 | 2 | 4 | 8, start: 32768, end: 65535, bank: 1 }
    ]
  },
  "pang3": {
    name: "CP1B1F \xB7 CPS-B-21 DEF \xB7 Mach215",
    idReg: 50,
    idValue: 65535,
    layerCtrl: 38,
    paletteCtrl: 48,
    buttons: 1,
    pang3: true,
    enables: [2, 4, 8],
    priorities: [40, 42, 44, 46],
    mult: { factor1: 0, factor2: 2, resultLo: 4, resultHi: 6 },
    bankSizes: [65536, 0, 0, 0],
    ranges: [
      { type: 1 | 2 | 4 | 8, start: 0, end: 65535, bank: 0 }
    ]
  },
  "knights": {
    name: "KR63B \xB7 CPS-B-21 BT4",
    idReg: -1,
    idValue: 0,
    layerCtrl: 40,
    paletteCtrl: 48,
    buttons: 2,
    enables: [32, 16, 2],
    priorities: [38, 36, 34, 32],
    in2Addr: 54,
    out2Addr: 52,
    mult: { factor1: 6, factor2: 4, resultLo: 2, resultHi: 0 },
    bankSizes: [32768, 32768, 0, 0],
    ranges: [
      { type: 1 | 4, start: 0, end: 32767, bank: 0 },
      { type: 2, start: 32768, end: 40959, bank: 1 },
      { type: 1 | 4, start: 32768, end: 53247, bank: 1 },
      { type: 8, start: 53248, end: 65535, bank: 1 }
    ]
  }
};
const CPSB_BASE = {
  B01: { idReg: -1, idValue: 0, layerCtrl: 38, priorities: [40, 42, 44, 46], paletteCtrl: 48, enables: [2, 4, 8] },
  B02: { idReg: 32, idValue: 2, layerCtrl: 44, priorities: [42, 40, 38, 36], paletteCtrl: 34, enables: [2, 4, 8] },
  B03: { idReg: 36, idValue: 3, layerCtrl: 48, priorities: [46, 44, 42, 40], paletteCtrl: 38, enables: [32, 16, 8] },
  B04: { idReg: 32, idValue: 4, layerCtrl: 46, priorities: [38, 48, 40, 50], paletteCtrl: 42, enables: [2, 4, 8] },
  B05: { idReg: 32, idValue: 5, layerCtrl: 40, priorities: [42, 44, 46, 48], paletteCtrl: 50, enables: [2, 8, 32] },
  B11: { idReg: 50, idValue: 1025, layerCtrl: 38, priorities: [40, 42, 44, 46], paletteCtrl: 48, enables: [8, 16, 32] },
  B12: { idReg: 32, idValue: 1026, layerCtrl: 44, priorities: [42, 40, 38, 36], paletteCtrl: 34, enables: [2, 4, 8] },
  B13: { idReg: 46, idValue: 1027, layerCtrl: 34, priorities: [36, 38, 40, 42], paletteCtrl: 44, enables: [32, 2, 4] },
  B14: { idReg: 30, idValue: 1028, layerCtrl: 18, priorities: [20, 22, 24, 26], paletteCtrl: 28, enables: [8, 32, 16] },
  B15: { idReg: 14, idValue: 1029, layerCtrl: 2, priorities: [4, 6, 8, 10], paletteCtrl: 12, enables: [4, 2, 32] },
  B16: { idReg: 0, idValue: 1030, layerCtrl: 12, priorities: [10, 8, 6, 4], paletteCtrl: 2, enables: [16, 10, 10] },
  B17: { idReg: 8, idValue: 1031, layerCtrl: 20, priorities: [18, 16, 14, 12], paletteCtrl: 10, enables: [8, 20, 2] },
  B18: { idReg: 16, idValue: 1032, layerCtrl: 28, priorities: [26, 24, 22, 20], paletteCtrl: 18, enables: [16, 8, 2] },
  B21: { idReg: -1, idValue: 0, layerCtrl: 38, priorities: [40, 42, 44, 46], paletteCtrl: 48, enables: [2, 4, 8] },
  BT1: { idReg: 50, idValue: 2048, layerCtrl: 40, priorities: [38, 36, 34, 32], paletteCtrl: 48, enables: [32, 4, 8], mult: { factor1: 14, factor2: 12, resultLo: 10, resultHi: 8 } },
  BT2: { idReg: -1, idValue: 0, layerCtrl: 32, priorities: [46, 44, 42, 40], paletteCtrl: 48, enables: [48, 8, 48], mult: { factor1: 30, factor2: 28, resultLo: 26, resultHi: 24 } },
  BT3: { idReg: -1, idValue: 0, layerCtrl: 32, priorities: [46, 44, 42, 40], paletteCtrl: 48, enables: [32, 18, 18], mult: { factor1: 6, factor2: 4, resultLo: 2, resultHi: 0 } },
  BT4: { idReg: -1, idValue: 0, layerCtrl: 40, priorities: [38, 36, 34, 32], paletteCtrl: 48, enables: [32, 16, 2], mult: { factor1: 6, factor2: 4, resultLo: 2, resultHi: 0 } },
  BT5: { idReg: -1, idValue: 0, layerCtrl: 32, priorities: [46, 44, 42, 40], paletteCtrl: 48, enables: [32, 4, 2], mult: { factor1: 14, factor2: 12, resultLo: 10, resultHi: 8 } },
  BT6: { idReg: -1, idValue: 0, layerCtrl: 32, priorities: [46, 44, 42, 40], paletteCtrl: 48, enables: [32, 20, 20] },
  BT7: { idReg: -1, idValue: 0, layerCtrl: 44, priorities: [-1, -1, -1, -1], paletteCtrl: 18, enables: [20, 2, 20] },
  QS1: { idReg: -1, idValue: 0, layerCtrl: 34, priorities: [36, 38, 40, 42], paletteCtrl: 44, enables: [16, 8, 4] },
  QS2: { idReg: -1, idValue: 0, layerCtrl: 10, priorities: [12, 14, 0, 2], paletteCtrl: 4, enables: [22, 22, 22] },
  QS3: { idReg: 14, idValue: 3072, layerCtrl: 18, priorities: [20, 22, 8, 10], paletteCtrl: 12, enables: [4, 2, 32] },
  QS4: { idReg: 46, idValue: 3073, layerCtrl: 22, priorities: [0, 2, 40, 42], paletteCtrl: 44, enables: [4, 8, 16] },
  QS5: { idReg: 30, idValue: 3074, layerCtrl: 42, priorities: [44, 46, 48, 50], paletteCtrl: 28, enables: [4, 8, 16] }
};
function cpsTimingForSpec(s) {
  const id = String((s == null ? void 0 : s.romset) || (s == null ? void 0 : s.sourceZip) || (s == null ? void 0 : s.id) || "").toLowerCase(), fam = String((s == null ? void 0 : s.family) || (s == null ? void 0 : s.id) || "").toLowerCase();
  let mainHz = CPS_CPU_HZ, z80Hz = CPS_Z80_HZ, label = "10 MHz";
  const twelveFamilies = /* @__PURE__ */ new Set(["cworld2j", "varth", "qad", "pnickj", "qtono2j", "megaman", "pang3", "cps1mult"]);
  if (twelveFamilies.has(fam) || twelveFamilies.has(id)) mainHz = CPS_CPU_HZ_DASH;
  if (["striderjr", "dynwarjr", "area88r", "cawingjr", "ffightae"].includes(id)) mainHz = CPS_CPU_HZ_DASH;
  if (fam === "sf2" || id.startsWith("sf2")) {
    const forced10 = /* @__PURE__ */ new Set(["sf2amf3", "sf2ceblp", "sf2mkot", "sf2cems6a", "sf2cems6b", "sf2cems6c", "sf2ceds6"]);
    if (!forced10.has(id) && (/^(sf2ce|sf2hf|sf2rb|sf2red|sf2v004|sf2acc|sf2amf|sf2dkot|sf2level|sf2m\d|sf2yyc|sf2koryu|sf2dongb|sf2re)/.test(id) || (s == null ? void 0 : s.id) === "sf2ce")) mainHz = CPS_CPU_HZ_DASH;
  }
  if (fam === "changer" && id !== "wofch") mainHz = CPS_CPU_HZ_DASH;
  if ((s == null ? void 0 : s.qsound) || ["wof", "dino", "punisher", "slammast"].includes(fam) || id === "wofch") {
    mainHz = CPS_CPU_HZ_DASH;
    z80Hz = CPS_QSOUND_Z80_HZ;
  }
  if (mainHz === CPS_CPU_HZ_DASH) label = "12 MHz";
  return { mainHz, z80Hz, label, qsound: z80Hz === CPS_QSOUND_Z80_HZ };
}
const SF2_STF29_SETS = /* @__PURE__ */ new Set([
  "sf2",
  "sf2ea",
  "sf2eb",
  "sf2ed",
  "sf2ee",
  "sf2ef",
  "sf2em",
  "sf2en",
  "sf2ua",
  "sf2ub",
  "sf2uc",
  "sf2ud",
  "sf2ue",
  "sf2uf",
  "sf2ug",
  "sf2uh",
  "sf2ui",
  "sf2uk",
  "sf2um",
  "sf2j",
  "sf2j17",
  "sf2ja",
  "sf2jc",
  "sf2jf",
  "sf2jh",
  "sf2jl",
  "sf2qp1",
  "sf2qp2",
  "sf2thndr",
  "sf2thndr2"
]);
function resolveProfile(s) {
  if (!s) return null;
  if (CPS_PROFILES[s.id]) return CPS_PROFILES[s.id];
  const b = CPSB_BASE[s.cpsb] || CPSB_BASE.B21;
  const id = String(s.romset || s.id || "").toLowerCase();
  if (id === "ffight") return __spreadProps(__spreadValues({}, b), {
    name: "S224B \xB7 CPS-B-04",
    buttons: 2,
    in2Addr: -1,
    in3Addr: -1,
    out2Addr: -1,
    bankSizes: [32768, 0, 0, 0],
    ranges: [
      { type: 1, start: 0, end: 17407, bank: 0 },
      { type: 2, start: 17408, end: 19455, bank: 0 },
      { type: 8, start: 19456, end: 24575, bank: 0 },
      { type: 4, start: 24576, end: 32767, bank: 0 }
    ]
  });
  if (SF2_STF29_SETS.has(id)) {
    const stf = CPS_PROFILES.sf2;
    return __spreadProps(__spreadValues(__spreadValues({}, stf), b), {
      name: "STF29 \xB7 ".concat(s.cpsb || "B17"),
      buttons: 3,
      in2Addr: id === "sf2ee" || id === "sf2ue" ? 60 : 54,
      bankSizes: stf.bankSizes,
      ranges: stf.ranges
    });
  }
  if ((s.family || s.id) === "captcomm") {
    const cc = CPS_PROFILES.captcomm;
    return __spreadProps(__spreadValues(__spreadValues({}, cc), b), { name: "CC63B \xB7 ".concat(s.cpsb || "BT3"), bankSizes: cc.bankSizes, ranges: cc.ranges, in2Addr: 54, in3Addr: 56, out2Addr: 52 });
  }
  if ((s.family || s.id) === "dino") {
    const cd = CPS_PROFILES.dino;
    return __spreadProps(__spreadValues(__spreadValues({}, cd), b), { name: "CD63B \xB7 ".concat(s.cpsb || "QS2"), bankSizes: cd.bankSizes, ranges: cd.ranges, ignoreLayerEnable: true, in2Addr: 54, in3Addr: 56, out2Addr: 52 });
  }
  return __spreadProps(__spreadValues({}, b), {
    name: "".concat(s.cpsb || "B21", " \xB7 generic PAL mapper"),
    buttons: /^sf2/.test(s.id) ? 3 : 2,
    in2Addr: -1,
    in3Addr: -1,
    out2Addr: -1,
    bankSizes: [131072, 0, 0, 0],
    ranges: [{ type: 1 | 2 | 4 | 8 | 16, start: 0, end: 131071, bank: 0 }]
  });
}
class EEPROM93C46x16 {
  constructor() {
    this.mem = new Uint16Array(64);
    this.mem.fill(65535);
    this.writeEnabled = false;
    this.resetLines();
  }
  resetLines() {
    this.cs = false;
    this.clk = false;
    this.di = 0;
    this.doBit = 1;
    this.bits = [];
    this.mode = "cmd";
    this.addr = 0;
    this.dataBits = [];
    this.out = [];
    this.outPos = 0;
  }
  begin() {
    this.bits = [];
    this.mode = "cmd";
    this.dataBits = [];
    this.out = [];
    this.outPos = 0;
    this.doBit = 1;
  }
  end() {
    this.bits = [];
    this.mode = "cmd";
    this.dataBits = [];
    this.out = [];
    this.outPos = 0;
    this.doBit = 1;
  }
  queueRead(word) {
    this.out = [0];
    for (let i = 15; i >= 0; i--) this.out.push(word >>> i & 1);
    this.outPos = 0;
    this.doBit = this.out[0];
    this.mode = "read";
  }
  clockRise() {
    if (this.mode === "read") {
      if (this.outPos + 1 < this.out.length) {
        this.outPos++;
        this.doBit = this.out[this.outPos];
      } else {
        this.addr = this.addr + 1 & 63;
        this.queueRead(this.mem[this.addr]);
        this.outPos = 1;
        this.doBit = this.out[1];
      }
      return;
    }
    if (this.mode === "writeData" || this.mode === "writeAll") {
      this.dataBits.push(this.di & 1);
      if (this.dataBits.length === 16) {
        let w = 0;
        for (const b of this.dataBits) w = (w << 1 | b) & 65535;
        if (this.writeEnabled) {
          if (this.mode === "writeData") this.mem[this.addr & 63] = w;
          else this.mem.fill(w);
        }
        this.mode = "done";
        this.doBit = 1;
      }
      return;
    }
    if (this.mode === "done") return;
    if (!this.bits.length && !(this.di & 1)) return;
    this.bits.push(this.di & 1);
    if (this.bits.length < 9) return;
    const opcode = this.bits[1] << 1 | this.bits[2];
    let addr = 0;
    for (let i = 3; i < 9; i++) addr = addr << 1 | this.bits[i];
    this.addr = addr & 63;
    if (opcode === 2) {
      this.queueRead(this.mem[this.addr]);
      return;
    }
    if (opcode === 1) {
      this.mode = "writeData";
      this.dataBits = [];
      return;
    }
    if (opcode === 3) {
      if (this.writeEnabled) this.mem[this.addr] = 65535;
      this.mode = "done";
      this.doBit = 1;
      return;
    }
    const sub = addr >>> 4 & 3;
    if (sub === 0) {
      this.writeEnabled = false;
      this.mode = "done";
    } else if (sub === 3) {
      this.writeEnabled = true;
      this.mode = "done";
    } else if (sub === 2) {
      if (this.writeEnabled) this.mem.fill(65535);
      this.mode = "done";
    } else {
      this.mode = "writeAll";
      this.dataBits = [];
    }
  }
  writePort(v) {
    v &= 255;
    const ncs = !!(v & 128), nclk = !!(v & 64);
    this.di = v & 1;
    if (!this.cs && ncs) this.begin();
    if (this.cs && !ncs) this.end();
    if (ncs && !this.clk && nclk) this.clockRise();
    this.cs = ncs;
    this.clk = nclk;
  }
  readPort() {
    return this.doBit & 1;
  }
}
class EEPROM93C46x8 {
  constructor() {
    this.mem = new Uint8Array(128);
    this.mem.fill(255);
    this.writeEnabled = false;
    this.resetLines();
  }
  resetLines() {
    this.cs = false;
    this.clk = false;
    this.di = 0;
    this.doBit = 1;
    this.bits = [];
    this.mode = "cmd";
    this.addr = 0;
    this.dataBits = [];
    this.out = [];
    this.outPos = 0;
  }
  begin() {
    this.bits = [];
    this.mode = "cmd";
    this.dataBits = [];
    this.out = [];
    this.outPos = 0;
    this.doBit = 1;
  }
  end() {
    this.bits = [];
    this.mode = "cmd";
    this.dataBits = [];
    this.out = [];
    this.outPos = 0;
    this.doBit = 1;
  }
  queueRead(word) {
    this.out = [0];
    for (let i = 7; i >= 0; i--) this.out.push(word >>> i & 1);
    this.outPos = 0;
    this.doBit = this.out[0];
    this.mode = "read";
  }
  clockRise() {
    if (this.mode === "read") {
      if (this.outPos + 1 < this.out.length) {
        this.outPos++;
        this.doBit = this.out[this.outPos];
      } else {
        this.addr = this.addr + 1 & 127;
        this.queueRead(this.mem[this.addr]);
        this.outPos = 1;
        this.doBit = this.out[1];
      }
      return;
    }
    if (this.mode === "writeData" || this.mode === "writeAll") {
      this.dataBits.push(this.di & 1);
      if (this.dataBits.length === 8) {
        let w = 0;
        for (const b of this.dataBits) w = (w << 1 | b) & 255;
        if (this.writeEnabled) {
          if (this.mode === "writeData") this.mem[this.addr & 127] = w;
          else this.mem.fill(w);
        }
        this.mode = "done";
        this.doBit = 1;
      }
      return;
    }
    if (this.mode === "done") return;
    if (!this.bits.length && !(this.di & 1)) return;
    this.bits.push(this.di & 1);
    if (this.bits.length < 10) return;
    const opcode = this.bits[1] << 1 | this.bits[2];
    let addr = 0;
    for (let i = 3; i < 10; i++) addr = addr << 1 | this.bits[i];
    this.addr = addr & 127;
    if (opcode === 2) {
      this.queueRead(this.mem[this.addr]);
      return;
    }
    if (opcode === 1) {
      this.mode = "writeData";
      this.dataBits = [];
      return;
    }
    if (opcode === 3) {
      if (this.writeEnabled) this.mem[this.addr] = 255;
      this.mode = "done";
      this.doBit = 1;
      return;
    }
    const sub = addr >>> 5 & 3;
    if (sub === 0) {
      this.writeEnabled = false;
      this.mode = "done";
    } else if (sub === 3) {
      this.writeEnabled = true;
      this.mode = "done";
    } else if (sub === 2) {
      if (this.writeEnabled) this.mem.fill(255);
      this.mode = "done";
    } else {
      this.mode = "writeAll";
      this.dataBits = [];
    }
  }
  writePort(v) {
    v &= 255;
    const ncs = !!(v & 128), nclk = !!(v & 64);
    this.di = v & 1;
    if (!this.cs && ncs) this.begin();
    if (this.cs && !ncs) this.end();
    if (ncs && !this.clk && nclk) this.clockRise();
    this.cs = ncs;
    this.clk = nclk;
  }
  readPort() {
    return this.doBit & 1;
  }
}
class CPS1Bus {
  constructor(rom, profile, timing) {
    this.rom = rom;
    this.profile = profile;
    this.work = new Uint8Array(65536);
    this.gfx = new Uint8Array(196608);
    this.qsound = !!(timing == null ? void 0 : timing.qsound);
    this.pang3 = !!(profile == null ? void 0 : profile.pang3);
    this.eeprom = this.qsound ? new EEPROM93C46x8() : this.pang3 ? new EEPROM93C46x16() : null;
    this.qram0 = new Uint8Array(4096);
    this.qram1 = new Uint8Array(4096);
    this.a = new Uint16Array(32);
    this.b = new Uint16Array(32);
    this.palette = new Uint16Array(3072);
    this.objBuffer = new Uint8Array(2048);
    this.objDisplayBase = -1;
    this.objPendingBase = -1;
    this.spriteCount = 0;
    this.spriteLast = -1;
    this.objLatches = 0;
    this.spriteDropEvents = 0;
    this.prevSpriteCount = 0;
    this.videoA = new Uint16Array(32);
    this.videoB = new Uint16Array(32);
    this.videoPalette = new Uint16Array(3072);
    this.videoGfx = new Uint8Array(196608);
    this.videoObj = new Uint8Array(2048);
    this.videoValid = false;
    this.videoFrame = -1;
    this.videoObjBase = -1;
    this.paletteCtrlUsed = 0;
    this.palettePageSrc = [-1, -1, -1, -1, -1, -1];
    this.in1 = 65535;
    this.system8 = 255;
    this.in2 = 255;
    this.in3 = 255;
    this.dips8 = ((spec == null ? void 0 : spec.family) || (spec == null ? void 0 : spec.id)) === "captcomm" ? [255, 52, 159] : ((spec == null ? void 0 : spec.family) || (spec == null ? void 0 : spec.id)) === "ffight" ? [255, 244, 159] : ((spec == null ? void 0 : spec.family) || (spec == null ? void 0 : spec.id)) === "knights" ? [255, 252, 159] : [255, 255, 255];
    this.sound = 0;
    this.fade = 0;
    this.frame = 0;
    this.scan = 0;
    this.raster = 0;
    this.irq = 0;
    this.paletteCopies = 0;
    this.soundWrites = 0;
    this.lastIORead = { addr: 0, value: 0 };
    this.lastIOWrite = { addr: 0, value: 0 };
    this.ioReadHits = /* @__PURE__ */ Object.create(null);
    this.ioWriteHits = /* @__PURE__ */ Object.create(null);
    this.a[0] = 37376;
    this.a[1] = 36864;
    this.a[2] = 36928;
    this.a[3] = 36992;
    this.a[4] = 37120;
    this.cpuHz = (timing == null ? void 0 : timing.mainHz) || CPS_CPU_HZ;
    this.cpl = Math.round(this.cpuHz / CPS_FPS / CPS_LINES);
  }
  resetTiming() {
    this.frame = 0;
    this.scan = 0;
    this.raster = 0;
    this.irq = 0;
    this.objBuffer.fill(0);
    this.videoObj.fill(0);
    this.videoGfx.fill(0);
    this.videoA.fill(0);
    this.videoB.fill(0);
    this.videoPalette.fill(0);
    this.videoValid = false;
    this.videoFrame = -1;
    this.videoObjBase = -1;
    if (this.qsound) {
      this.qram0.fill(0);
      this.qram1.fill(0);
    }
    if (this.eeprom) this.eeprom.resetLines();
    this.objDisplayBase = -1;
    this.objPendingBase = -1;
    this.spriteCount = 0;
    this.spriteLast = -1;
    this.objLatches = 0;
    this.spriteDropEvents = 0;
    this.prevSpriteCount = 0;
  }
  markRead(addr, value) {
    if (!runtimeMonitor) return value;
    this.lastIORead.addr = addr & 16777215;
    this.lastIORead.value = value & 65535;
    const k = hex(addr & 16777215, 6);
    this.ioReadHits[k] = (this.ioReadHits[k] || 0) + 1;
    return value;
  }
  markWrite(addr, value) {
    if (!runtimeMonitor) return;
    this.lastIOWrite.addr = addr & 16777215;
    this.lastIOWrite.value = value & 65535;
    const k = hex(addr & 16777215, 6);
    this.ioWriteHits[k] = (this.ioWriteHits[k] || 0) + 1;
  }
  io16(addr) {
    addr &= 16777214;
    let v = 65535;
    if (addr === 8388608 || addr === 8388624) v = this.in1;
    else if (addr === 8388632) v = (this.system8 & 255) << 8 | 255;
    else if (addr === 8388634) v = (this.dips8[0] & 255) << 8 | 255;
    else if (addr === 8388636) v = (this.dips8[1] & 255) << 8 | 255;
    else if (addr === 8388638) v = (this.dips8[2] & 255) << 8 | 255;
    else if (addr >= 8388864 && addr <= 8388926) v = this.a[addr - 8388864 >> 1];
    else if (this.pang3 && addr === 8388986) v = this.eeprom.readPort();
    else if (addr >= 8388928 && addr <= 8388990) {
      const o = addr - 8388928 & 62, m = this.profile.mult;
      if (this.profile.idReg >= 0 && o === this.profile.idReg) v = this.profile.idValue & 65535;
      else if (m && o === m.resultLo) {
        const q = this.b[m.factor1 >> 1] * this.b[m.factor2 >> 1] >>> 0;
        v = q & 65535;
      } else if (m && o === m.resultHi) {
        const q = this.b[m.factor1 >> 1] * this.b[m.factor2 >> 1] >>> 0;
        v = q >>> 16 & 65535;
      } else if (this.profile.in2Addr >= 0 && o === this.profile.in2Addr) v = 65280 | this.in2;
      else if (this.profile.in3Addr >= 0 && o === this.profile.in3Addr) v = 65280 | this.in3;
      else v = 65535;
    }
    return this.markRead(addr, v);
  }
  read8(addr) {
    var _a;
    addr &= 16777215;
    if (addr < this.rom.length) return this.rom[addr];
    if (this.qsound) {
      if (addr >= 15826944 && addr <= 15835135) return addr & 1 ? this.qram0[addr - 15826944 >> 1] : 255;
      if (addr >= 15851520 && addr <= 15859711) return addr & 1 ? this.qram1[addr - 15851520 >> 1] : 255;
      if (addr === 15843329) return this.in2;
      if (addr === 15843331) return this.in3;
      if (addr === 15843335) return this.eeprom.readPort();
      if (addr >= 15843328 && addr <= 15843335) return 255;
      if (addr >= 15728640 && addr <= 15794175) {
        const q = regions.z80, o = addr - 15728640;
        return (_a = q == null ? void 0 : q[o]) != null ? _a : 255;
      }
    }
    if (addr >= 8388608 && addr < 8389120) {
      const w = this.io16(addr & ~1);
      return addr & 1 ? w & 255 : w >>> 8;
    }
    if (addr >= 9437184 && addr <= 9633791) return this.gfx[addr - 9437184];
    if (addr >= 16711680) return this.work[addr & 65535];
    return 255;
  }
  read16(addr) {
    addr &= 16777215;
    if (addr & 1) throw Error("Address error read16 $" + hex(addr));
    if (addr >= 8388608 && addr < 8389120) return this.io16(addr);
    return (this.read8(addr) << 8 | this.read8(addr + 1)) >>> 0;
  }
  read32(addr) {
    return this.read16(addr) * 65536 + this.read16(addr + 2 & 16777215) >>> 0;
  }
  setReg(arr, base, addr, v, sz) {
    const i = (addr & ~1) - base >> 1;
    let w = arr[i] || 0;
    if (sz === 2) w = v & 65535;
    else if (addr & 1) w = w & 65280 | v & 255;
    else w = (v & 255) << 8 | w & 255;
    arr[i] = w;
    return i;
  }
  write8(addr, v) {
    addr &= 16777215;
    v &= 255;
    if (this.qsound) {
      if (addr >= 15826944 && addr <= 15835135) {
        if (addr & 1) this.qram0[addr - 15826944 >> 1] = v;
        return;
      }
      if (addr >= 15851520 && addr <= 15859711) {
        if (addr & 1) this.qram1[addr - 15851520 >> 1] = v;
        return;
      }
      if (addr >= 15843332 && addr <= 15843335) {
        if (addr === 15843335) this.eeprom.writePort(v);
        this.markWrite(addr, v);
        return;
      }
    }
    if (addr >= 8388864 && addr <= 8388927) {
      const i = this.setReg(this.a, 8388864, addr, v, 1);
      this.markWrite(addr, v);
      if (i === 5) this.copyPalette();
      return;
    }
    if (this.pang3 && (addr & 16777214) === 8388986) {
      if (addr & 1) this.eeprom.writePort(v);
      this.markWrite(addr, v);
      return;
    }
    if (addr >= 8388928 && addr <= 8388991) {
      this.setReg(this.b, 8388928, addr, v, 1);
      this.markWrite(addr, v);
      return;
    }
    if (addr >= 8388992 && addr <= 8388999) {
      this.sound = v;
      this.soundWrites++;
      this.markWrite(addr, v);
      return;
    }
    if (addr >= 8389e3 && addr <= 8389007) {
      this.fade = v;
      this.markWrite(addr, v);
      return;
    }
    if (addr >= 9437184 && addr <= 9633791) {
      this.gfx[addr - 9437184] = v;
      return;
    }
    if (addr >= 16711680) {
      this.work[addr & 65535] = v;
      return;
    }
  }
  write16(addr, v) {
    addr &= 16777215;
    v &= 65535;
    if (addr & 1) throw Error("Address error write16 $" + hex(addr));
    if (addr >= 8388864 && addr <= 8388927) {
      const i = this.setReg(this.a, 8388864, addr, v, 2);
      this.markWrite(addr, v);
      if (i === 5) this.copyPalette();
      return;
    }
    if (this.pang3 && addr === 8388986) {
      this.eeprom.writePort(v & 255);
      this.markWrite(addr, v);
      return;
    }
    if (addr >= 8388928 && addr <= 8388991) {
      this.setReg(this.b, 8388928, addr, v, 2);
      this.markWrite(addr, v);
      return;
    }
    if (addr >= 8388992 && addr <= 8388998) {
      this.sound = v & 255;
      this.soundWrites++;
      this.markWrite(addr, v);
      return;
    }
    if (addr >= 8389e3 && addr <= 8389006) {
      this.fade = v & 255;
      this.markWrite(addr, v);
      return;
    }
    this.write8(addr, v >>> 8);
    this.write8(addr + 1, v);
  }
  write32(addr, v) {
    this.write16(addr, v >>> 16);
    this.write16(addr + 2, v);
  }
  gfxWord(off) {
    off &= 262143;
    if (off < 0 || off + 1 >= this.gfx.length) return 0;
    return this.gfx[off] << 8 | this.gfx[off + 1];
  }
  base(reg, boundary) {
    let x = (this.a[reg] & 65535) << 8 & 262143;
    return x & ~(boundary - 1);
  }
  getPaletteControl() {
    return this.b[this.profile.paletteCtrl >> 1] & 63;
  }
  copyPalette() {
    const base = this.base(5, 1024), ctrl = this.getPaletteControl();
    let srcWord = 0, started = false;
    this.paletteCtrlUsed = ctrl;
    this.palettePageSrc.fill(-1);
    for (let page = 0; page < 6; page++) {
      if (ctrl & 1 << page) {
        this.palettePageSrc[page] = srcWord >>> 9;
        const dst = page * 512;
        for (let off = 0; off < 512; off++)
          this.palette[dst + off] = this.gfxWord(base + (srcWord + off) * 2);
        srcWord += 512;
        started = true;
      } else if (started) {
        srcWord += 512;
      }
    }
    this.paletteCopies++;
  }
  captureVideoFrame() {
    this.videoA.set(this.a);
    this.videoB.set(this.b);
    this.videoPalette.set(this.palette);
    this.videoGfx.set(this.gfx);
    this.videoObj.set(this.objBuffer);
    this.videoObjBase = this.objDisplayBase;
    this.videoFrame = this.frame;
    this.videoValid = true;
  }
  latchObjects() {
    this.objLatches = this.objLatches + 1 >>> 0;
    const base = this.base(0, 2048);
    this.objPendingBase = base;
    for (let i = 0; i < 2048; i++) this.objBuffer[i] = this.gfx[base + i & 262143] || 0;
    this.objDisplayBase = base;
  }
  advance(c) {
    this.raster += c;
    while (this.raster >= this.cpl) {
      this.raster -= this.cpl;
      this.scan++;
      if (this.scan === 240) {
        this.captureVideoFrame();
        this.latchObjects();
        this.irq = 2;
      }
      if (this.scan >= CPS_LINES) {
        this.scan = 0;
        this.frame++;
      }
    }
  }
  takeIRQ() {
    return this.irq | 0;
  }
  ackIRQ(level) {
    if ((this.irq | 0) === (level | 0)) this.irq = 0;
  }
  setP1(bit, down) {
    const m = 1 << (bit & 7);
    if (down) this.in1 &= ~m;
    else this.in1 |= m;
    this.in1 &= 65535;
  }
  setP2(bit, down) {
    const m = 1 << (bit & 7) + 8;
    if (down) this.in1 &= ~m;
    else this.in1 |= m;
    this.in1 &= 65535;
  }
  setExtra(player, bit, down) {
    const key = player === 3 ? "in2" : "in3", mask = 1 << (bit & 7);
    if (down) this[key] &= ~mask;
    else this[key] |= mask;
    this[key] &= 255;
  }
  setSystem(bit, down) {
    const m = 1 << (bit & 7);
    if (down) this.system8 &= ~m;
    else this.system8 |= m;
    this.system8 &= 255;
  }
  setDip(bank, bit, on) {
    const m = 1 << (bit & 7);
    if (on) this.dips8[bank] &= ~m;
    else this.dips8[bank] |= m;
    this.dips8[bank] &= 255;
  }
}
const OKI_STEP_TABLE = [16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552];
const OKI_INDEX_SHIFT = [-1, -1, -1, -1, 2, 4, 6, 8];
const YM_NOTE_MAP = [0, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 11];
const KABUKI_KEYS = {
  wof: [19088743, 1410740338, 20817, 81],
  dino: [1985229328, 610276183, 17219, 67],
  punisher: [1732583683, 1966170148, 8738, 34],
  slammast: [1412567158, 1698898183, 12593, 25]
};
function kabukiBitswap1(src, key, sel) {
  if (sel & 1 << (key >>> 0 & 7)) src = src & 252 | (src & 1) << 1 | (src & 2) >> 1;
  if (sel & 1 << (key >>> 4 & 7)) src = src & 243 | (src & 4) << 1 | (src & 8) >> 1;
  if (sel & 1 << (key >>> 8 & 7)) src = src & 207 | (src & 16) << 1 | (src & 32) >> 1;
  if (sel & 1 << (key >>> 12 & 7)) src = src & 63 | (src & 64) << 1 | (src & 128) >> 1;
  return src & 255;
}
function kabukiBitswap2(src, key, sel) {
  if (sel & 1 << (key >>> 12 & 7)) src = src & 252 | (src & 1) << 1 | (src & 2) >> 1;
  if (sel & 1 << (key >>> 8 & 7)) src = src & 243 | (src & 4) << 1 | (src & 8) >> 1;
  if (sel & 1 << (key >>> 4 & 7)) src = src & 207 | (src & 16) << 1 | (src & 32) >> 1;
  if (sel & 1 << (key >>> 0 & 7)) src = src & 63 | (src & 64) << 1 | (src & 128) >> 1;
  return src & 255;
}
function kabukiByte(src, k1, k2, xor, sel) {
  src = kabukiBitswap1(src, k1 & 65535, sel & 255);
  src = (src & 127) << 1 | (src & 128) >> 7;
  src = kabukiBitswap2(src, k1 >>> 16, sel & 255);
  src ^= xor;
  src = (src & 127) << 1 | (src & 128) >> 7;
  src = kabukiBitswap2(src, k2 & 65535, sel >>> 8);
  src = (src & 127) << 1 | (src & 128) >> 7;
  return kabukiBitswap1(src, k2 >>> 16, sel >>> 8);
}
function kabukiCps1Decode(rom, keyName) {
  const keys = KABUKI_KEYS[keyName], op = new Uint8Array(32768);
  if (!keys || !rom) return op;
  const [k1, k2, ak, xk] = keys, raw = rom.slice(0, 32768);
  for (let a = 0; a < 32768 && a < raw.length; a++) {
    op[a] = kabukiByte(raw[a], k1, k2, xk, a + ak & 65535);
    rom[a] = kabukiByte(raw[a], k1, k2, xk, (a ^ 8128) + ak + 1 & 65535);
  }
  return op;
}
class CPSQSoundBus {
  constructor(rom, samples, main, spec2) {
    this.rom = rom ? rom.slice(0) : new Uint8Array(0);
    this.samples = samples || new Uint8Array(0);
    this.main = main;
    this.spec = spec2;
    this.oprom = kabukiCps1Decode(this.rom, (spec2 == null ? void 0 : spec2.kabuki) || (spec2 == null ? void 0 : spec2.family) || (spec2 == null ? void 0 : spec2.id));
    Object.defineProperty(this, "pcm", { value: { data: new Float32Array(32768), scratch: new Float32Array(4096), read: 0, write: 0, primed: false, underflows: 0, overflows: 0 }, enumerable: false });
    this.reset();
  }
  reset() {
    var _a;
    this.bank = 0;
    this.qaddr = 0;
    this.qdata = 0;
    this.status = 128;
    this.irqAcc = 0;
    this.qwrites = 0;
    this.qregs = new Uint16Array(256);
    this.voices = Array.from({ length: 16 }, () => ({ bank: 0, pos: 0, pitch: 0, loop: 0, end: 0, volume: 0, frac: 0 }));
    this.pcmRate = ((_a = audioEngine == null ? void 0 : audioEngine.ctx) == null ? void 0 : _a.sampleRate) || 48e3;
    this.pcmCycle = 0;
    this.pcmFraction = 0;
    this.clearPcm();
  }
  read(a) {
    var _a, _b;
    a &= 65535;
    if (a < 32768) return (_a = this.rom[a]) != null ? _a : 255;
    if (a >= 32768 && a <= 49151) {
      const o = 65536 + (this.bank & 15) * 16384 + (a - 32768);
      return (_b = this.rom[o]) != null ? _b : 255;
    }
    if (a >= 49152 && a <= 53247) return this.main.qram0[a - 49152];
    if (a === 53255) return this.status;
    if (a >= 61440) return this.main.qram1[a - 61440];
    return 255;
  }
  opRead(a) {
    var _a, _b;
    a &= 65535;
    if (a < 32768) return (_b = (_a = this.oprom[a]) != null ? _a : this.rom[a]) != null ? _b : 255;
    return this.read(a);
  }
  write(a, v) {
    a &= 65535;
    v &= 255;
    if (a >= 49152 && a <= 53247) {
      this.main.qram0[a - 49152] = v;
      return;
    }
    if (a === 53248) {
      this.qaddr = this.qaddr & 255 | v << 8;
      return;
    }
    if (a === 53249) {
      this.qaddr = this.qaddr & 65280 | v;
      return;
    }
    if (a === 53250) {
      if ((machine == null ? void 0 : machine.soundBus) === this) this.syncAudio(machine.z80.cycles);
      this.qdata = v;
      this.qwrites++;
      this.qregs[v] = this.qaddr;
      this.command(v, this.qaddr);
      this.status = 128;
      return;
    }
    if (a === 53251) {
      this.bank = v & 15;
      return;
    }
    if (a >= 61440) {
      this.main.qram1[a - 61440] = v;
      return;
    }
  }
  tickYm(dt, z80) {
    this.irqAcc += dt;
    const p = 1 / 250;
    while (this.irqAcc >= p) {
      this.irqAcc -= p;
      if (z80) z80.irq(255);
    }
  }
  command(reg, data) {
    if (reg >= 128) return;
    var ch = reg >>> 3, n = reg & 7, v = this.voices[ch];
    if (n === 0) this.voices[ch + 1 & 15].bank = data & 127;
    else if (n === 1) {
      v.pos = data;
      v.frac = 0;
    } else if (n === 2) v.pitch = data;
    else if (n === 4) v.loop = data;
    else if (n === 5) v.end = data || 65536;
    else if (n === 6) v.volume = data;
  }
  renderSamples(out, rate, count) {
    out.fill(0);
    const scale = 6e7 / 2 / 1248 / (4096 * rate);
    for (let c = 0; c < 16; c++) {
      const v = this.voices[c];
      if (!v.volume || !v.pitch || !v.end) continue;
      let pos = v.pos, frac = v.frac, volume = Math.min(v.volume, 32767) / 32768, step = v.pitch * scale;
      for (let i = 0; i < count; i++) {
        if (pos >= v.end) {
          if (v.loop > 0) {
            pos -= v.loop;
            if (pos >= v.end) pos = v.end - v.loop;
          } else {
            v.volume = 0;
            break;
          }
        }
        const offset = v.bank << 16 | pos & 65535, sample = this.samples[offset] || 0;
        out[i] += (sample & 128 ? sample - 256 : sample) / 128 * volume;
        frac += step;
        const n = Math.floor(frac);
        pos += n;
        frac -= n;
      }
      v.pos = pos;
      v.frac = frac;
    }
    for (let i = 0; i < count; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  }
  clearPcm() {
    const p = this.pcm;
    p.read = p.write = 0;
    p.primed = false;
  }
  syncAudio(cycles) {
    const elapsed = cycles - this.pcmCycle;
    if (elapsed <= 0) return;
    this.pcmCycle = cycles;
    this.pcmFraction += Math.min(elapsed, 8e6 / 4) * this.pcmRate / 8e6;
    let count = Math.floor(this.pcmFraction);
    this.pcmFraction -= count;
    const p = this.pcm, size = p.data.length;
    while (count > 0) {
      const n = Math.min(count, p.scratch.length);
      this.renderSamples(p.scratch, this.pcmRate, n);
      for (let i = 0; i < n; i++) {
        if (p.write - Math.floor(p.read) >= size - 1) {
          p.read = p.write - 2048;
          p.overflows++;
        }
        p.data[p.write++ & size - 1] = p.scratch[i];
      }
      count -= n;
    }
  }
  mix(out, rate) {
    const p = this.pcm, size = p.data.length;
    out.fill(0);
    if (!p.primed) {
      if (p.write - Math.floor(p.read) < 2048) return;
      p.primed = true;
    }
    const step = this.pcmRate / rate;
    for (let i = 0; i < out.length; i++) {
      const at = Math.floor(p.read);
      if (p.write - at < 2) {
        p.primed = false;
        p.underflows++;
        break;
      }
      const f = p.read - at;
      out[i] = p.data[at & size - 1] * (1 - f) + p.data[at + 1 & size - 1] * f;
      p.read += step;
    }
  }
}
class CPS1SoundBus {
  constructor(rom, okiRom, mainBus) {
    this.rom = rom || new Uint8Array(0);
    this.okiRom = okiRom || new Uint8Array(0);
    this.main = mainBus;
    this.ram = new Uint8Array(2048);
    this.ymRegs = new Uint8Array(256);
    this.ymFreq = new Float64Array(8);
    this.ymGain = new Float64Array(8);
    this.ymPhase = new Float64Array(8);
    this.ymKey = new Uint8Array(8);
    this.fm = new CPSFM.default({ clock: 3579545, gain: 1 });
    Object.defineProperty(this, "pcm", { value: { data: new Float32Array(32768), scratch: new Float32Array(4096), read: 0, write: 0, primed: false, underflows: 0, overflows: 0 }, enumerable: false });
    this.okiVoices = Array.from({ length: 4 }, () => ({ active: false, pos: 0, end: 0, signal: -2, step: 0, volume: 0, last: 0, frac: 0 }));
    this.reset();
  }
  reset() {
    var _a;
    this.ram.fill(0);
    this.bank = 0;
    this.ymAddr = 0;
    this.ymRegs.fill(0);
    this.ymWrites = 0;
    this.okiWrites = 0;
    this.okiLast = 0;
    this.okiPin7 = 1;
    this.latchReads = 0;
    this.lastRead = 0;
    this.lastWrite = 0;
    this.ymStatus = 0;
    this.ymCtrl = 0;
    this.ymAccA = 0;
    this.ymAccB = 0;
    this.ymFreq.fill(0);
    this.ymGain.fill(0);
    this.ymPhase.fill(0);
    this.ymKey.fill(0);
    this.okiPending = -1;
    this.fm.opm.Reset();
    this.fm.reg.fill(0);
    this.fm.kon.fill(0);
    this.fm.status = 0;
    this.fm.irq = false;
    this.fm.timera.frac = this.fm.timera.count = this.fm.timerb.frac = this.fm.timerb.count = 0;
    this.fm.output0.fill(0);
    this.pcmCycle = 0;
    this.pcmFraction = 0;
    this.pcmRate = ((_a = audioEngine == null ? void 0 : audioEngine.ctx) == null ? void 0 : _a.sampleRate) || 48e3;
    this.clearPcm();
    for (const v of this.okiVoices) {
      v.active = false;
      v.pos = v.end = 0;
      v.signal = -2;
      v.step = 0;
      v.volume = 0;
      v.last = 0;
      v.frac = 0;
    }
  }
  read(a) {
    var _a, _b;
    a &= 65535;
    this.lastRead = a;
    if (a === 61442 && (machine == null ? void 0 : machine.soundBus) === this) this.syncAudio(machine.z80.cycles);
    if (a < 32768) return (_a = this.rom[a]) != null ? _a : 255;
    if (a >= 32768 && a <= 49151) {
      const o = 65536 + (this.bank & 1) * 16384 + (a - 32768);
      return (_b = this.rom[o]) != null ? _b : 255;
    }
    if (a >= 53248 && a <= 55295) return this.ram[a - 53248];
    if (a === 61441) return this.ymStatus & 3;
    if (a === 61442) {
      let q = 0;
      for (let i = 0; i < 4; i++) if (this.okiVoices[i].active) q |= 1 << i;
      return q;
    }
    if (a === 61448) {
      this.latchReads++;
      return this.main.sound & 255;
    }
    if (a === 61450) return this.main.fade & 255;
    return 255;
  }
  write(a, v) {
    a &= 65535;
    v &= 255;
    this.lastWrite = a;
    if ((a === 61441 || a === 61442 || a === 61446) && (machine == null ? void 0 : machine.soundBus) === this) this.syncAudio(machine.z80.cycles);
    if (a >= 53248 && a <= 55295) {
      this.ram[a - 53248] = v;
      return;
    }
    if (a === 61440) {
      this.ymAddr = v;
      return;
    }
    if (a === 61441) {
      this.writeYm(this.ymAddr, v);
      this.ymWrites++;
      return;
    }
    if (a === 61442) {
      this.okiLast = v;
      this.okiWrites++;
      this.writeOki(v);
      return;
    }
    if (a === 61444) {
      this.bank = v & 1;
      return;
    }
    if (a === 61446) {
      this.okiPin7 = v & 1;
      return;
    }
  }
  writeYm(r, v) {
    r &= 255;
    this.ymRegs[r] = v;
    this.fm.addr = r;
    this.fm.write(v);
    if (r === 8) {
      const ch = v & 7;
      this.ymKey[ch] = v & 120 ? 1 : 0;
      this.updateYmChannel(ch);
    } else if (r >= 32 && r <= 39 || r >= 40 && r <= 47 || r >= 48 && r <= 55 || r >= 96 && r <= 127) this.updateYmChannel(r & 7);
    else if (r === 20) {
      if (v & 16) this.ymStatus &= ~1;
      if (v & 32) this.ymStatus &= ~2;
      this.ymCtrl = v;
      if (!(v & 1)) this.ymAccA = 0;
      if (!(v & 2)) this.ymAccB = 0;
    }
  }
  updateYmChannel(ch) {
    const kc = this.ymRegs[40 + ch] & 127, oct = kc >>> 4 & 7, semi = YM_NOTE_MAP[kc & 15] + (this.ymRegs[48 + ch] >>> 2 & 63) / 64;
    const midi = 12 * (oct + 1) + semi;
    this.ymFreq[ch] = 440 * Math.pow(2, (midi - 69) / 12);
    let tl = 127;
    for (let slot = 0; slot < 4; slot++) tl = Math.min(tl, this.ymRegs[96 + slot * 8 + ch] & 127);
    this.ymGain[ch] = 0.075 * Math.pow(10, -tl * 0.75 / 20);
  }
  tickYm(dt, z80) {
    const clock = 3579545, ctrl = this.ymCtrl;
    if (ctrl & 1) {
      const idx = (this.ymRegs[16] << 2 | this.ymRegs[17] & 3) & 1023, p = 64 * Math.max(1, 1024 - idx) / clock;
      this.ymAccA += dt;
      if (this.ymAccA >= p) {
        this.ymAccA %= p;
        if (ctrl & 4) this.ymStatus |= 1;
      }
    }
    if (ctrl & 2) {
      const idx = this.ymRegs[18], p = 1024 * Math.max(1, 256 - idx) / clock;
      this.ymAccB += dt;
      if (this.ymAccB >= p) {
        this.ymAccB %= p;
        if (ctrl & 8) this.ymStatus |= 2;
      }
    }
    if (z80 && (this.ymStatus & 1 && ctrl & 4 || this.ymStatus & 2 && ctrl & 8)) z80.irq(255);
  }
  writeOki(v) {
    if (this.okiPending >= 0) {
      const sample = this.okiPending, voiceMask = v >>> 4 & 15, vol = v & 15;
      this.okiPending = -1;
      for (let i = 0; i < 4; i++) if (voiceMask & 1 << i) this.startOkiVoice(i, sample, vol);
      return;
    }
    if (v & 128) {
      this.okiPending = v & 127;
      return;
    }
    const stop = v >>> 3 & 15;
    for (let i = 0; i < 4; i++) if (stop & 1 << i) this.okiVoices[i].active = false;
  }
  startOkiVoice(ch, sample, vol) {
    const t = sample * 8, r = this.okiRom;
    if (t + 5 >= r.length) return;
    const start = r[t] << 16 | r[t + 1] << 8 | r[t + 2], end = r[t + 3] << 16 | r[t + 4] << 8 | r[t + 5];
    if (start >= r.length || end < start) return;
    const q = this.okiVoices[ch];
    q.active = true;
    q.pos = start * 2;
    q.end = Math.min((end + 1) * 2, r.length * 2);
    q.signal = -2;
    q.step = 0;
    q.volume = Math.pow(10, -3 * (vol & 15) / 20);
    q.last = 0;
    q.frac = 0;
  }
  decodeOki(q) {
    if (!q.active || q.pos >= q.end) {
      q.active = false;
      q.last = 0;
      return 0;
    }
    const by = this.okiRom[q.pos >>> 1] || 0, n = q.pos & 1 ? by & 15 : by >>> 4;
    q.pos++;
    const st = OKI_STEP_TABLE[q.step], diff = (st >>> 3) + (n & 1 ? st >>> 2 : 0) + (n & 2 ? st >>> 1 : 0) + (n & 4 ? st : 0);
    q.signal += n & 8 ? -diff : diff;
    if (q.signal > 2047) q.signal = 2047;
    else if (q.signal < -2048) q.signal = -2048;
    q.step += OKI_INDEX_SHIFT[n & 7];
    if (q.step < 0) q.step = 0;
    else if (q.step > 48) q.step = 48;
    q.last = q.signal / 2048 * q.volume;
    if (q.pos >= q.end) q.active = false;
    return q.last;
  }
  renderSamples(out, sampleRate, length = out.length) {
    const okiRate = 1e6 / (this.okiPin7 ? 132 : 165), twopi = Math.PI * 2;
    for (let i = 0; i < length; i++) {
      let sm = 0;
      this.fm.execute(sampleRate);
      this.fm.update();
      sm = this.fm.output;
      let os = 0;
      for (const q of this.okiVoices) {
        q.frac += okiRate / sampleRate;
        while (q.active && q.frac >= 1) {
          this.decodeOki(q);
          q.frac -= 1;
        }
        os += q.last;
      }
      sm += os * 0.42;
      out[i] = Math.max(-1, Math.min(1, sm * 0.8));
    }
  }
  clearPcm() {
    const p = this.pcm;
    p.read = p.write = 0;
    p.primed = false;
  }
  syncAudio(cycles) {
    const elapsed = cycles - this.pcmCycle;
    if (elapsed <= 0) return;
    this.pcmCycle = cycles;
    this.pcmFraction += Math.min(elapsed, 3579545 / 4) * this.pcmRate / 3579545;
    let count = Math.floor(this.pcmFraction);
    this.pcmFraction -= count;
    const p = this.pcm, size = p.data.length;
    while (count > 0) {
      const n = Math.min(count, p.scratch.length);
      this.renderSamples(p.scratch, this.pcmRate, n);
      for (let i = 0; i < n; i++) {
        if (p.write - Math.floor(p.read) >= size - 1) {
          p.read = p.write - 2048;
          p.overflows++;
        }
        p.data[p.write++ & size - 1] = p.scratch[i];
      }
      count -= n;
    }
  }
  mix(out, sampleRate) {
    const p = this.pcm, size = p.data.length;
    out.fill(0);
    if (!p.primed) {
      if (p.write - Math.floor(p.read) < 2048) return;
      p.primed = true;
    }
    const available = p.write - Math.floor(p.read), drift = Math.max(-0.035, Math.min(0.035, (available - 2048) * 15e-6));
    const step = this.pcmRate / sampleRate * (1 + drift);
    for (let i = 0; i < out.length; i++) {
      const at = Math.floor(p.read);
      if (p.write - at < 2) {
        p.underflows++;
        p.primed = false;
        break;
      }
      const fraction = p.read - at, a = p.data[at & size - 1], b = p.data[at + 1 & size - 1];
      out[i] = a + (b - a) * fraction;
      p.read += step;
    }
  }
}
class CPSAudioEngine {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw Error("WebAudio non disponibile");
    this.ctx = new AC({ latencyHint: "interactive" });
    this.sound = null;
    this.enabled = true;
    this.node = this.ctx.createScriptProcessor(1024, 0, 1);
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0.75;
    this.node.onaudioprocess = (e) => {
      const out = e.outputBuffer.getChannelData(0);
      out.fill(0);
      if (this.sound) this.sound.mix(out, e.outputBuffer.sampleRate);
      if (!this.enabled) out.fill(0);
    };
    this.node.connect(this.gain);
    this.gain.connect(this.ctx.destination);
  }
  bind(sound) {
    this.sound = sound || null;
  }
  async resume() {
    this.enabled = true;
    if (this.ctx.state !== "running") await this.ctx.resume();
  }
  async suspend() {
    this.enabled = false;
    if (this.ctx.state === "running") await this.ctx.suspend();
  }
}
async function ensureAudio() {
  if (!audioWanted) return;
  try {
    if (!audioEngine) audioEngine = new CPSAudioEngine();
    audioEngine.bind((machine == null ? void 0 : machine.soundBus) || null);
    await audioEngine.resume();
    const b = $("#audioBtn");
    if (b) b.textContent = "\u{1F50A} Audio ON";
  } catch (e) {
    log("AUDIO: " + e.message);
  }
}
async function toggleAudio() {
  audioWanted = !audioWanted;
  const b = $("#audioBtn");
  if (audioWanted) {
    await ensureAudio();
  } else {
    if (audioEngine) await audioEngine.suspend();
    if (b) b.textContent = "\u{1F507} Audio OFF";
  }
}
function gfxMap(type, code) {
  var _a;
  const p = (_a = machine == null ? void 0 : machine.bus) == null ? void 0 : _a.profile;
  if (!p) return -1;
  const shift = type === 1 ? 1 : type === 2 ? 0 : type === 4 ? 1 : type === 8 ? 3 : 0;
  let c = code << shift >>> 0;
  for (const r of p.ranges) {
    if (!(r.type & type) || c < r.start || c > r.end) continue;
    let base = 0;
    for (let i = 0; i < r.bank; i++) base += p.bankSizes[i] || 0;
    const bs = p.bankSizes[r.bank] || 0;
    if (!bs) return -1;
    return base + (c & bs - 1) >>> shift >>> 0;
  }
  return -1;
}
function palette32(w) {
  const br = 15 + ((w >>> 12 & 15) << 1);
  const r = (w >>> 8 & 15) * 17 * br / 45 | 0, g = (w >>> 4 & 15) * 17 * br / 45 | 0, b = (w & 15) * 17 * br / 45 | 0;
  return (4278190080 | b << 16 | g << 8 | r) >>> 0;
}
function tileCacheKey(size, code, set8 = 0) {
  return code * 4 + (size === 8 ? set8 ? 1 : 0 : size === 16 ? 2 : 3);
}
function tileData(size, code, set8 = 0) {
  if (code < 0 || !regions.gfx) return null;
  const key = tileCacheKey(size, code, set8);
  let t = tileCache.get(key);
  if (t) return t;
  t = new Uint8Array(size * size);
  const L = gfxLayout(size, set8), g = regions.gfx, base = code * L.inc;
  for (let y = 0; y < size; y++) {
    const row = base + L.y[y];
    for (let x = 0; x < size; x++) {
      const bit = row + L.x[x], byte = bit >>> 3, mask = 128 >>> (bit & 7);
      t[y * size + x] = (g[byte + 3] & mask ? 8 : 0) | (g[byte + 2] & mask ? 4 : 0) | (g[byte + 1] & mask ? 2 : 0) | (g[byte] & mask ? 1 : 0);
    }
  }
  if (tileCache.size > 8192) tileCache.clear();
  tileCache.set(key, t);
  return t;
}
function tileIndex(size, col, row) {
  if (size === 8) return (row & 31) + ((col & 63) << 5) + ((row & 32) << 6);
  if (size === 16) return (row & 15) + ((col & 63) << 4) + ((row & 48) << 6);
  return (row & 7) + ((col & 63) << 3) + ((row & 56) << 6);
}
function currentVideoView() {
  const b = machine.bus;
  if (b.videoValid) return { bus: b, a: b.videoA, b: b.videoB, palette: b.videoPalette, gfx: b.videoGfx, obj: b.videoObj, objBase: b.videoObjBase, frame: b.videoFrame };
  return { bus: b, a: b.a, b: b.b, palette: b.palette, gfx: b.gfx, obj: b.objBuffer, objBase: b.objDisplayBase, frame: b.frame };
}
function videoBase(v, reg, boundary) {
  let x = (v.a[reg] & 65535) << 8 & 262143;
  return x & ~(boundary - 1);
}
function videoGfxWord(v, off) {
  off &= 262143;
  const g = v.gfx;
  if (off < 0 || off + 1 >= g.length) return 0;
  return g[off] << 8 | g[off + 1];
}
function layerEnabled(v, type, enableMask) {
  const p = v.bus.profile, lc = v.b[p.layerCtrl >> 1] & 65535, vc = v.a[17] & 65535;
  if (!p.ignoreLayerEnable && !(lc & enableMask)) return false;
  if (type === 4 && !(vc & 4)) return false;
  if (type === 8 && !(vc & 8)) return false;
  return true;
}
function layerParams(layer) {
  const p = machine.bus.profile;
  if (layer === 1) return { size: 8, areg: 1, type: 2, palGroup: 32, enable: p.enables[0] };
  if (layer === 2) return { size: 16, areg: 2, type: 4, palGroup: 64, enable: p.enables[1] };
  if (layer === 3) return { size: 32, areg: 3, type: 8, palGroup: 96, enable: p.enables[2] };
  return null;
}
function rasterLayer(buf, pal, maskBuf, size, areg, type, palGroup, enableMask, highOnly = false, v = currentVideoView()) {
  const bus = v.bus, vc = v.a[17] & 65535;
  if (!layerEnabled(v, type, enableMask)) return;
  const base = videoBase(v, areg, 16384), sx = s16x(v.a[6 + (areg - 1) * 2] || 0), sy = s16x(v.a[7 + (areg - 1) * 2] || 0);
  const mw = size * 64, coordMask = mw - 1, shift = size === 8 ? 3 : size === 16 ? 4 : 5, tileMask = size - 1, colShift = size === 8 ? 5 : size === 16 ? 4 : 3;
  const rowscroll = type === 4 && !!(vc & 1), otherBase = rowscroll ? videoBase(v, 4, 2048) : 0, otherOff = v.a[16] & 1023;
  const priorities = bus.profile.priorities || [];
  for (let y = 0; y < CPS_VISIBLE_H; y++) {
    const screenY = y + CPS_VISIBLE_Y, wy = screenY + sy & coordMask, row = wy >> shift, py = wy & tileMask;
    const rowBase = size === 8 ? (row & 31) + ((row & 32) << 6) : size === 16 ? (row & 15) + ((row & 48) << 6) : (row & 7) + ((row & 56) << 6);
    let sxLine = sx;
    if (rowscroll) {
      const rv = videoGfxWord(v, otherBase + ((screenY + otherOff & 1023) << 1));
      sxLine += s16x(rv);
    }
    for (let x = 0; x < 384; ) {
      const wx = x + 64 + sxLine & coordMask, col = wx >> shift, px = wx & tileMask, run = Math.min(size - px, 384 - x), idx = rowBase + ((col & 63) << colShift);
      const off = base + idx * 4, raw = videoGfxWord(v, off), at = videoGfxWord(v, off + 2);
      let priority = 0;
      if (highOnly) {
        const pa = priorities[(at & 384) >>> 7];
        if (pa !== void 0 && pa >= 0) priority = v.b[pa >> 1] & 65535;
        if (!priority) {
          x += run;
          continue;
        }
      }
      const mapped = gfxMap(type, size === 32 ? raw & 16383 : raw), td = mapped < 0 ? null : tileData(size, mapped, size === 8 ? idx >> 5 & 1 : 0);
      if (td) {
        const flipx = !!(at & 32), flipy = !!(at & 64), step = flipx ? -1 : 1, palBase = ((at & 31) + palGroup) * 16;
        let ti = (flipy ? tileMask - py : py) * size + (flipx ? tileMask - px : px), pos = screenY * 384 + x;
        for (let dx = 0; dx < run; dx++, ti += step, pos++) {
          const pen = td[ti];
          if (pen === 15) continue;
          if (highOnly) {
            if (priority & 1 << pen) maskBuf[pos] |= 1;
          } else buf[pos] = pal[palBase + pen];
        }
      }
      x += run;
    }
  }
}
function drawLayer(buf, pal, size, areg, type, palGroup, enableMask, v) {
  rasterLayer(buf, pal, null, size, areg, type, palGroup, enableMask, false, v);
}
function markHighLayer(maskBuf, layer, v) {
  const q = layerParams(layer);
  if (!q) return;
  rasterLayer(null, null, maskBuf, q.size, q.areg, q.type, q.palGroup, q.enable, true, v);
}
function objWord(buf, o) {
  o &= 2047;
  return (buf[o] << 8 | buf[o + 1 & 2047]) & 65535;
}
function drawSpriteTile(buf, pal, prio, mappedCode, attr, sx, sy, fx, fy) {
  const td = tileData(16, mappedCode);
  if (!td) return;
  for (let y = 0; y < 16; y++) {
    const dy = sy + y & 511;
    if (dy < CPS_VISIBLE_Y || dy >= CPS_VISIBLE_Y + CPS_VISIBLE_H) continue;
    const py = fy ? 15 - y : y;
    for (let x = 0; x < 16; x++) {
      const actualX = sx + x & 511;
      if (actualX < 64 || actualX >= 448) continue;
      const dx = actualX - 64, px = fx ? 15 - x : x, pen = td[py * 16 + px];
      if (pen === 15) continue;
      const at = dy * 384 + dx;
      if (prio && prio[at]) continue;
      buf[at] = pal[(attr & 31) * 16 + pen];
      if (prio) prio[at] |= 2;
    }
  }
}
function drawSprites(buf, pal, prio, v = currentVideoView()) {
  const b = v.bus, ob = v.obj;
  let last = -4;
  const captBoot = (spec == null ? void 0 : spec.bootlegVariant) === "captcommb";
  for (let o = 0; o < 2048; o += 8) {
    const y = objWord(ob, o + 2), at = objWord(ob, o + 6);
    if (captBoot && y >= 32768 || !captBoot && (at & 65280) === 65280) {
      last = o - 8;
      break;
    }
    last = o;
  }
  b.spriteLast = last;
  b.spriteCount = last < 0 ? 0 : (last >> 3) + 1;
  if (b.prevSpriteCount > 0 && b.spriteCount === 0) b.spriteDropEvents++;
  b.prevSpriteCount = b.spriteCount;
  if (last < 0) return;
  for (let o = 0; o <= last; o += 8) {
    const x = objWord(ob, o) & 511, y = objWord(ob, o + 2) & 511, raw = objWord(ob, o + 4), at = objWord(ob, o + 6);
    const code = gfxMap(1, raw);
    if (code < 0) continue;
    const fx = !!(at & 32), fy = !!(at & 64), nx = (at >>> 8 & 15) + 1, ny = (at >>> 12 & 15) + 1;
    for (let by = 0; by < ny; by++) for (let bx = 0; bx < nx; bx++) {
      const cx = fx ? nx - 1 - bx : bx, cy = fy ? ny - 1 - by : by;
      const c = (code & ~15) + (code + cx & 15) + 16 * cy >>> 0;
      const sx = x + bx * 16 & 511, sy = y + by * 16 & 511;
      drawSpriteTile(buf, pal, prio, c, at, sx, sy, fx, fy);
    }
  }
}
let cpsPriorityMask = null;
function applyCPSFlip(buf, v = currentVideoView()) {
  if (!(v.a[34 >> 1] & 32768)) return;
  for (let y = CPS_VISIBLE_Y; y < CPS_VISIBLE_Y + (CPS_VISIBLE_H >> 1); y++) {
    const yy = CPS_VISIBLE_Y + CPS_VISIBLE_H - 1 - y;
    for (let x = 0; x < 384; x++) {
      const xx = 383 - x, a = y * 384 + x, b = yy * 384 + xx, t = buf[a];
      buf[a] = buf[b];
      buf[b] = t;
    }
  }
}
function renderCPS() {
  if (!machine) {
    drawMainPlaceholder();
    return;
  }
  if (!screenImage) {
    screenImage = new ImageData(384, 256);
    screen32 = new Uint32Array(screenImage.data.buffer);
    cpsPriorityMask = new Uint8Array(384 * 256);
  }
  const v = currentVideoView(), bus = v.bus;
  if (!screenPalette32) {
    screenPalette32 = new Uint32Array(3072);
    screenPaletteWords = new Uint16Array(3072);
  }
  const pal = screenPalette32;
  for (let i = 0; i < pal.length; i++) {
    const w = v.palette[i];
    if (!pal[i] || screenPaletteWords[i] !== w) {
      screenPaletteWords[i] = w;
      pal[i] = palette32(w);
    }
  }
  screen32.fill(pal[3071] || 4278716424);
  cpsPriorityMask.fill(0);
  const lc = v.b[bus.profile.layerCtrl >> 1] & 65535;
  const order = [lc >>> 6 & 3, lc >>> 8 & 3, lc >>> 10 & 3, lc >>> 12 & 3];
  for (let i = 0; i < 4; i++) {
    const layer = order[i];
    if (layer === 0) {
      if (i > 0 && order[i - 1] !== 0) markHighLayer(cpsPriorityMask, order[i - 1], v);
      drawSprites(screen32, pal, cpsPriorityMask, v);
    } else {
      const q = layerParams(layer);
      if (q) drawLayer(screen32, pal, q.size, q.areg, q.type, q.palGroup, q.enable, v);
    }
  }
  applyCPSFlip(screen32, v);
  if (window.presentArcadePixels) window.presentArcadePixels(screenImage);
}
function drawMainPlaceholder() { if(window.paintWholeConsole)window.paintWholeConsole(true); }
function buildRuntime() {
  var _a;
  if (!spec || !regions.main) return;
  running = false;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  const profile = resolveProfile(spec), timing = cpsTimingForSpec(spec), bus = new CPS1Bus(regions.main, profile, timing), cpu = new M68K(bus);
  let soundBus = null, z80 = null;
  if ((_a = regions.z80) == null ? void 0 : _a.length) {
    soundBus = timing.qsound ? new CPSQSoundBus(regions.z80, regions.oki, bus, spec) : new CPS1SoundBus(regions.z80, regions.oki, bus);
    z80 = new Z80((a) => soundBus.read(a), (a, v) => soundBus.write(a, v), () => 255, () => {
    }, timing.qsound ? (a) => soundBus.opRead(a) : null);
  }
  machine = {
    bus,
    cpu,
    z80,
    soundBus,
    z80Target: 0,
    timing,
    z80Hz: timing.z80Hz,
    perfPct: 100,
    perfStamp: 0,
    perfFrame: 0,
    lastRender: 0,
    diag: { ring: new Uint32Array(256), pos: 0, count: 0, lastSig: "", loopFrames: 0, loopText: "nessun loop stabile", reported: false }
  };
  if (window.ARCADE_COMPANION) Object.defineProperty(machine, "companionState", { value: window.ARCADE_COMPANION.makeState(), writable: true, enumerable: false });
  if (audioEngine) audioEngine.bind(soundBus);
  tileCache.clear();
  screenImage = null;
  screen32 = null;
  screenPalette32 = null;
  cpsPriorityMask = null;
  lastTick = 0;
  emuAcc = 0;
  applyGameMode();
  $("#coreState").className = "status good";
  $("#coreState").textContent = "68000 ".concat(timing.mainHz / 1e6, " MHz \xB7 Z80 ").concat(timing.z80Hz / 1e6, " MHz \xB7 ").concat(profile.name, " \xB7 monitor OFF \xB7 runtime in pausa");
  log("POWER ".concat(spec.id, " \xB7 SSP $").concat(hex(cpu.A[7], 8), " \xB7 PC $").concat(hex(cpu.PC, 6), " \xB7 ").concat(profile.name, " \xB7 68K ").concat(timing.mainHz / 1e6, " MHz \xB7 Z80 ").concat(z80 ? timing.z80Hz / 1e6 + " MHz" : "OFF", " \xB7 ").concat(CPS_FPS.toFixed(6), " Hz"));
  updateRuntimeUI(true);
  renderCPS();
}
function diagSample(pc) {
  if (!runtimeMonitor) return;
  const d = machine == null ? void 0 : machine.diag;
  if (!d) return;
  d.ring[d.pos] = pc & 16777215;
  d.pos = d.pos + 1 & 255;
  if (d.count < 256) d.count++;
}
function analyzeLoop() {
  if (!runtimeMonitor) return;
  const d = machine == null ? void 0 : machine.diag;
  if (!d || d.count < 96) return;
  const vals = [];
  for (let i = 0; i < 128; i++) vals.push(d.ring[d.pos - 1 - i & 255]);
  const uniq = [...new Set(vals)].sort((a, b) => a - b);
  if (uniq.length <= 12) {
    const sig = uniq.map((x) => hex(x, 6)).join(",");
    if (sig === d.lastSig) d.loopFrames++;
    else {
      d.lastSig = sig;
      d.loopFrames = 1;
      d.reported = false;
    }
    d.loopText = "".concat(uniq.length, " PC ricorrenti \xB7 ").concat(d.loopFrames, " frame \xB7 ").concat(uniq.slice(0, 8).map((x) => "$" + hex(x, 6)).join(" "));
    if (d.loopFrames >= 30 && !d.reported) {
      d.reported = true;
      const b = machine.bus;
      log("LOOP stabile \xB7 ".concat(d.loopText, " \xB7 IO R $").concat(hex(b.lastIORead.addr, 6), "=$").concat(hex(b.lastIORead.value, 4), " \xB7 W $").concat(hex(b.lastIOWrite.addr, 6), "=$").concat(hex(b.lastIOWrite.value, 4)));
    }
  } else {
    d.loopFrames = 0;
    d.lastSig = "";
    d.reported = false;
    d.loopText = "esecuzione varia \xB7 ".concat(uniq.length, " PC nel campione");
  }
}
function runSoundFrame() {
  if (!(machine == null ? void 0 : machine.z80)) return;
  const z = machine.z80, sb = machine.soundBus, hz = machine.z80Hz;
  machine.z80Target += hz / CPS_FPS;
  let guard = 0, limit = hz > 4e6 ? 6e4 : 35e3, tickBase = z.cycles;
  while (z.cycles < machine.z80Target && guard++ < limit) {
    if (z.halted) {
      const remain = machine.z80Target - z.cycles;
      sb == null ? void 0 : sb.tickYm(remain / hz, z);
      if (z.halted) {
        z.cycles = machine.z80Target;
        tickBase = z.cycles;
        break;
      }
      tickBase = z.cycles;
    }
    z.step();
    if ((guard & 63) === 0) {
      sb == null ? void 0 : sb.tickYm(Math.max(0, z.cycles - tickBase) / hz, z);
      tickBase = z.cycles;
    }
  }
  if (z.cycles > tickBase) sb == null ? void 0 : sb.tickYm((z.cycles - tickBase) / hz, z);
  if (sb == null ? void 0 : sb.syncAudio) sb.syncAudio(z.cycles);
  if (guard >= limit) log("Z80 guard @ $" + hex(z.pc, 4));
}
function runOneFrame() {
  if (!machine) return false;
  const b = machine.bus, c = machine.cpu, target = b.frame + 1;
  let guard = 0;
  if (window.ARCADE_COMPANION) window.ARCADE_COMPANION.tick(machine);
  while (b.frame < target && !c.halted && guard++ < 12e4) {
    if (runtimeMonitor && (guard & 31) === 0) diagSample(c.PC);
    c.step();
  }
  runSoundFrame();
  if (runtimeMonitor) analyzeLoop();
  if (guard >= 12e4) log("Frame guard raggiunto @ PC $" + hex(c.PC, 6));
  return !c.halted;
}
function topHits(o, n = 5) {
  return Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([a, c]) => "$".concat(a, "\xD7").concat(c)).join(" \xB7 ") || "\u2014";
}
function updateRuntimeUI(force = false) {
  if (!runtimeMonitor && !force) return;
  const c = machine == null ? void 0 : machine.cpu, b = machine == null ? void 0 : machine.bus, z = machine == null ? void 0 : machine.z80, sb = machine == null ? void 0 : machine.soundBus, d = machine == null ? void 0 : machine.diag;
  $("#rtPC").textContent = c ? hex(c.PC, 6) : "------";
  $("#rtSR").textContent = c ? hex(c.SR, 4) : "----";
  $("#rtFrame").textContent = b ? b.frame : "0";
  $("#rtCycles").textContent = c ? c.cycles.toLocaleString() : "0";
  $("#rtZ80").textContent = z ? hex(z.pc, 4) : "----";
  $("#rtSound").textContent = b ? hex(b.sound, 2) : "--";
  if (!c || !b) {
    $("#runtimeRegs").textContent = "Runtime non avviato.";
    return;
  }
  $("#runtimeRegs").textContent = "D0 ".concat(hex(c.D[0], 8), "  D1 ").concat(hex(c.D[1], 8), "  D2 ").concat(hex(c.D[2], 8), "  D3 ").concat(hex(c.D[3], 8), "\nA0 ").concat(hex(c.A[0], 8), "  A1 ").concat(hex(c.A[1], 8), "  A6 ").concat(hex(c.A[6], 8), "  A7 ").concat(hex(c.A[7], 8), "\nUSP ").concat(hex(c.USP, 8), " \xB7 SSP ").concat(hex(c.SSP, 8), " \xB7 ").concat(c.supervisor() ? "SUPERVISOR" : "USER", "\nscan ").concat(b.scan, " \xB7 IRQ ").concat(b.irq, " \xB7 IN1 $").concat(hex(b.in1, 4), " \xB7 SYSTEM $").concat(hex(b.system8, 2), " \xB7 palette ").concat(b.paletteCopies);
  const a = b.a, p = b.profile;
  $("#videoRegs").innerHTML = "OBJ ".concat(hex(a[0], 4), " \xB7 S1 ").concat(hex(a[1], 4), " \xB7 S2 ").concat(hex(a[2], 4), " \xB7 S3 ").concat(hex(a[3], 4), " \xB7 PAL ").concat(hex(a[5], 4), "<br>") + "S1 ".concat(s16x(a[6]), ",").concat(s16x(a[7]), " \xB7 S2 ").concat(s16x(a[8]), ",").concat(s16x(a[9]), " \xB7 S3 ").concat(s16x(a[10]), ",").concat(s16x(a[11]), "<br>") + "CPS-B layer $".concat(hex(b.b[p.layerCtrl >> 1], 4), " \xB7 palctrl cfg $").concat(hex(b.b[p.paletteCtrl >> 1], 4), " \xB7 used $").concat(hex(b.paletteCtrlUsed, 4), "<br>") + "PAL src pages \u2192 ".concat(b.palettePageSrc.map((q, i) => q < 0 ? "".concat(i, ":\u2014") : "".concat(i, ":").concat(q)).join("  "), "<br>") + "OBJ frame ".concat(b.videoObjBase < 0 ? "\u2014" : "$" + hex(b.videoObjBase, 5), " \xB7 latched ").concat(b.objDisplayBase < 0 ? "\u2014" : "$" + hex(b.objDisplayBase, 5), " \xB7 videoF ").concat(b.videoFrame < 0 ? "\u2014" : b.videoFrame, " \xB7 sprites ").concat(b.spriteCount, " \xB7 last ").concat(b.spriteLast < 0 ? "\u2014" : "$" + hex(b.spriteLast, 3), " \xB7 drop\u21920 ").concat(b.spriteDropEvents);
  $("#diagState").innerHTML = "<b>Loop:</b> ".concat((d == null ? void 0 : d.loopText) || "\u2014", "<br><b>Ultima lettura I/O:</b> $").concat(hex(b.lastIORead.addr, 6), " \u2192 $").concat(hex(b.lastIORead.value, 4), "<br>") + "<b>Ultima scrittura I/O:</b> $".concat(hex(b.lastIOWrite.addr, 6), " \u2190 $").concat(hex(b.lastIOWrite.value, 4), "<br>") + "<b>I/O letti:</b> ".concat(topHits(b.ioReadHits), "<br><b>I/O scritti:</b> ").concat(topHits(b.ioWriteHits));
  if (!z) $("#audioState").innerHTML = "Z80 non disponibile nel set.";
  else if (machine.timing.qsound) $("#audioState").innerHTML = "QSound Z80 PC $".concat(hex(z.pc, 4), " \xB7 SP $").concat(hex(z.sp, 4), " \xB7 AF $").concat(hex(z.af, 4), " \xB7 ").concat(z.halted ? "HALT" : "RUN", "<br>") + "bank ".concat(sb.bank, " \xB7 status $").concat(hex(sb.status, 2), " \xB7 QSound write ").concat(sb.qwrites, " \xB7 Kabuki ").concat((spec == null ? void 0 : spec.kabuki) || (spec == null ? void 0 : spec.family) || "?", "<br>") + "shared0 ".concat(b.qram0[0].toString(16).padStart(2, "0"), " ").concat(b.qram0[1].toString(16).padStart(2, "0"), " \xB7 shared1 ").concat(b.qram1[0].toString(16).padStart(2, "0"), " ").concat(b.qram1[1].toString(16).padStart(2, "0"), " \xB7 IRQ 250 Hz");
  else $("#audioState").innerHTML = "Z80 PC $".concat(hex(z.pc, 4), " \xB7 SP $").concat(hex(z.sp, 4), " \xB7 AF $").concat(hex(z.af, 4), " \xB7 ").concat(z.halted ? "HALT" : "RUN", "<br>") + "bank ".concat(sb.bank, " \xB7 latch $").concat(hex(b.sound, 2), " (").concat(sb.latchReads, " letture) \xB7 fade $").concat(hex(b.fade, 2), "<br>") + "YM2151: ".concat(sb.ymWrites, " write \xB7 status $").concat(hex(sb.ymStatus, 2), " \xB7 reg $").concat(hex(sb.ymAddr, 2), "=$").concat(hex(sb.ymRegs[sb.ymAddr], 2), " \xB7 OKI: ").concat(sb.okiWrites, " write / ").concat(sb.okiVoices.filter((v) => v.active).length, " voci");
  if (c.halted) {
    $("#coreState").className = "status bad";
    $("#coreState").textContent = c.reason;
  } else {
    $("#coreState").className = "status good";
    const t = machine.timing;
    $("#coreState").textContent = (running ? "RUN" : "PAUSE") + " \xB7 ".concat(t.mainHz / 1e6, "MHz 68K \xB7 ").concat(machine.perfPct.toFixed(0), "% realtime \xB7 ").concat(p.name, " \xB7 frame ").concat(b.frame, " \xB7 PC $").concat(hex(c.PC, 6));
  }
  $("#runBtn").textContent = running ? "\u275A\u275A Pausa" : "\u25B6 Esegui";
  $("#runState").textContent = running ? "RUN" : "PAUSA";
  $("#runLed").className = "led " + (running ? "on" : "");
}
function runtimeTick(ts) {
  if (!running || !machine) return;
  if (!lastTick) {
    lastTick = ts;
    machine.perfStamp = ts;
    machine.perfFrame = machine.bus.frame;
  }
  let dt = Math.min(100, ts - lastTick);
  lastTick = ts;
  emuAcc = Math.min(12, emuAcc + dt * CPS_FPS * runtimeSpeed / 1e3);
  let frames = 0, maxFrames = runtimeSpeed > 1 ? 10 : 6;
  while (emuAcc >= 1 && frames < maxFrames && running) {
    if (!runOneFrame()) {
      running = false;
      break;
    }
    emuAcc -= 1;
    frames++;
  }
  if (frames) {
    if (machine.bus.frame % renderModulo === 0 || ts - machine.lastRender > 100) {
      renderCPS();
      machine.lastRender = ts;
    }
    if (ts - machine.perfStamp >= 500) {
      const wall = ts - machine.perfStamp, df = machine.bus.frame - machine.perfFrame;
      machine.perfPct = wall > 0 ? Math.min(999, df * 1e3 / CPS_FPS / wall * 100) : 100;
      machine.perfStamp = ts;
      machine.perfFrame = machine.bus.frame;
      if (!runtimeMonitor && !machine.cpu.halted) {
        const t = machine.timing;
        $("#coreState").textContent = "RUN \xB7 ".concat(t.mainHz / 1e6, "MHz 68K \xB7 ").concat(machine.perfPct.toFixed(0), "% realtime \xB7 ").concat(machine.bus.profile.name);
      }
    }
    if (runtimeMonitor && machine.bus.frame % 30 === 0) updateRuntimeUI();
  }
  if (running) raf = requestAnimationFrame(runtimeTick);
}
function toggleRun() {
  if (!machine) buildRuntime();
  if (!machine) return;
  running = !running;
  lastTick = 0;
  emuAcc = 1;
  updateRuntimeUI(true);
  if (running) {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(runtimeTick);
  } else if (raf) {
    cancelAnimationFrame(raf);
    raf = 0;
    renderCPS();
  }
}
async function turboBoot() {
  if (!machine) buildRuntime();
  if (!machine) return;
  running = false;
  if (raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  const start = machine.bus.frame, target = start + 180;
  $("#coreState").className = "status warn";
  $("#coreState").textContent = "BOOT RAPIDO\u2026";
  while (machine.bus.frame < target && !machine.cpu.halted) {
    for (let i = 0; i < 8 && machine.bus.frame < target && !machine.cpu.halted; i++) runOneFrame();
    if (runtimeMonitor) updateRuntimeUI();
    await new Promise((r) => setTimeout(r, 0));
  }
  renderCPS();
  updateRuntimeUI(true);
  log("TURBO \xB7 ".concat(machine.bus.frame - start, " frame eseguiti"));
}
function pulseSystem(bit, ms = 110) {
  if (!machine) return;
  machine.bus.setSystem(bit, true);
  setTimeout(() => {
    if (machine) machine.bus.setSystem(bit, false);
  }, ms);
}
function applyGameMode() {
  var _a;
  if (!machine) return;
  const test = ((_a = $("#gameMode")) == null ? void 0 : _a.value) === "test";
  machine.bus.setDip(2, 7, test);
}
function setInputToken(token, down) {
  if (!machine) return;
  const [kind, n] = token.split(":");
  const bit = +n;
  if (kind === "p1") machine.bus.setP1(bit, down);
  else if (kind === "p2") machine.bus.setP2(bit, down);
  else if (kind === "sys") machine.bus.setSystem(bit, down);
}
function pulseToken(token) {
  const [kind, n] = token.split(":");
  if (kind === "sys") pulseSystem(+n, 120);
  else {
    setInputToken(token, true);
    setTimeout(() => setInputToken(token, false), 120);
  }
}
function updateUI() {
  var _a, _b, _c, _d;
  $("#mainSize").textContent = fmt((_a = regions.main) == null ? void 0 : _a.length);
  $("#gfxSize").textContent = fmt((_b = regions.gfx) == null ? void 0 : _b.length);
  $("#z80Size").textContent = fmt((_c = regions.z80) == null ? void 0 : _c.length);
  $("#okiSize").textContent = fmt((_d = regions.oki) == null ? void 0 : _d.length);
  if (spec) {
    let sp = rd32(0), pc = rd32(4), pr = resolveProfile(spec);
    $("#machine").innerHTML = "<b>".concat(spec.title, "</b><br>MAME set <b>").concat(spec.romset || spec.id, "</b> \xB7 family ").concat(spec.family || spec.id, "<br>CPS-1 \xB7 MC68000 + Z80 \xB7 MAME-exact bit decode \xB7 ").concat((pr == null ? void 0 : pr.name) || "", "<br>").concat(spec.generic ? spec.layoutSafe ? "FAMILY ROM loader" : "RECOGNIZED / layout unresolved" : "EXACT CRC recipe").concat(spec.qsound ? " \xB7 QSound" : "").concat(spec.bootlegVariant ? " \xB7 " + spec.bootlegVariant : "").concat(spec.splitBootleg ? " \xB7 split bootleg driver" : "", "<br>").concat(romFolderFiles.length ? "Folder pool " + romFolderFiles.length + " ZIP \xB7 " : "", "Reset SSP $").concat(hex(sp, 8), " \xB7 PC $").concat(hex(pc, 8));
    $("#gameTitle").textContent = spec.title;
    $("#vectors").textContent = "SSP $".concat(hex(sp, 8), "   RESET PC $").concat(hex(pc, 8));
    disasmPC = pc & 16777215;
  }
  let rows = "<table><tr><th>file</th><th>size</th><th>CRC</th></tr>" + pkg.map((f) => "<tr><td>".concat(f.name, "</td><td>").concat(fmt(f.data.length), '</td><td class="').concat(f.crc === f.calc ? "good" : "bad", '">').concat(hex(f.calc, 8), "</td></tr>")).join("") + "</table>";
  $("#romTable").innerHTML = rows;
  drawGfx();
  drawMain();
  showDisasm();
}
const cpsGfxLayouts = [];
function gfxLayout(size, set8 = 0) {
  const key = size === 8 ? set8 ? 1 : 0 : size === 16 ? 2 : 3;
  if (cpsGfxLayouts[key]) return cpsGfxLayouts[key];
  const planes = [24, 16, 8, 0];
  let layout;
  if (size === 8) layout = { inc: 64 * 8, planes, x: Array.from({ length: 8 }, (_, i) => i + (set8 ? 32 : 0)), y: Array.from({ length: 8 }, (_, i) => i * 64) };
  else if (size === 16) layout = { inc: 4 * 16 * 16, planes, x: Array.from({ length: 16 }, (_, i) => i < 8 ? i : 32 + i - 8), y: Array.from({ length: 16 }, (_, i) => i * 64) };
  else layout = { inc: 4 * 32 * 32, planes, x: Array.from({ length: 32 }, (_, i) => (i >> 3) * 32 + (i & 7)), y: Array.from({ length: 32 }, (_, i) => i * 128) };
  cpsGfxLayouts[key] = layout;
  return layout;
}
function cpsPixel(g, tile, x, y, size, set8 = 0) {
  const L = gfxLayout(size, set8), bitBase = tile * L.inc + L.y[y] + L.x[x];
  let v = 0;
  for (let p = 0; p < 4; p++) {
    const bit = bitBase + L.planes[p], bi = bit >>> 3;
    if (bi >= g.length) continue;
    if (g[bi] & 128 >>> (bit & 7)) v |= 1 << 3 - p;
  }
  return v;
}
function maxTilesFor(size, g) {
  return Math.floor(g.length * 8 / gfxLayout(size).inc);
}
function drawGfx() {
  let c = $("#gfx"), cx = c.getContext("2d"), g = regions.gfx;
  if (!g) {
    cx.fillStyle = "#050505";
    cx.fillRect(0, 0, c.width, c.height);
    cx.fillStyle = "#777";
    cx.font = "14px ui-monospace,monospace";
    cx.fillText("Carica un ROM set CPS-1 per vedere tiles/sprites", 18, 28);
    return;
  }
  let ts = +$("select#tileSize").value, cols = Math.floor(c.width / ts), rows = Math.floor(c.height / ts), per = cols * rows, first = gfxPage * per, total = maxTilesFor(ts, g);
  if (first >= total) {
    gfxPage = 0;
    first = 0;
  }
  let im = cx.createImageData(c.width, c.height);
  const pal = [[5, 5, 5], [34, 52, 94], [48, 97, 157], [68, 144, 194], [62, 145, 82], [94, 183, 107], [169, 176, 65], [204, 139, 55], [153, 64, 58], [197, 81, 75], [124, 65, 151], [174, 93, 181], [73, 82, 92], [116, 126, 137], [164, 176, 184], [218, 224, 228]];
  for (let t = 0; t < per; t++) {
    const tile = first + t;
    if (tile >= total) break;
    const tx = t % cols * ts, ty = (t / cols | 0) * ts;
    for (let y = 0; y < ts; y++) for (let x = 0; x < ts; x++) {
      const v = cpsPixel(g, tile, x, y, ts), r = pal[v], q = ((ty + y) * c.width + tx + x) * 4;
      im.data[q] = r[0];
      im.data[q + 1] = r[1];
      im.data[q + 2] = r[2];
      im.data[q + 3] = 255;
    }
  }
  cx.putImageData(im, 0, 0);
  $("#gfxInfo").textContent = "".concat(ts, "\xD7").concat(ts, " \xB7 pagina ").concat(gfxPage, " \xB7 tile ").concat(first, "\u2026").concat(Math.min(total - 1, first + per - 1), " / ").concat(total);
}
function drawMain() {
  if (machine) renderCPS();
  else drawMainPlaceholder();
}
function disOne(pc) {
  let op = rd16(pc), n = 2, s = "DC.W $" + hex(op, 4);
  if (op === 20085) s = "RTS";
  else if (op === 20081) s = "NOP";
  else if (op === 20080) s = "RESET";
  else if (op === 20083) s = "RTE";
  else if ((op & 65280) === 24576) {
    let cc = op >> 8 & 15, d = op & 255;
    if (d === 0) {
      d = rd16(pc + 2) << 16 >> 16;
      n = 4;
    } else d = d << 24 >> 24;
    let nm = ["BRA", "BSR", "BHI", "BLS", "BCC", "BCS", "BNE", "BEQ", "BVC", "BVS", "BPL", "BMI", "BGE", "BLT", "BGT", "BLE"][cc];
    s = nm + " $" + hex(pc + n + d & 16777215, 6);
  } else if ((op & 61696) === 28672) s = "MOVEQ #" + ((op & 255) << 24 >> 24) + ",D" + (op >> 9 & 7);
  else if ((op & 65472) === 20160) s = "JMP <ea>";
  else if ((op & 65472) === 20096) s = "JSR <ea>";
  else if ((op & 61888) === 16832) s = "LEA <ea>,A" + (op >> 9 & 7);
  return { n, s, op };
}
function showDisasm() {
  if (!regions.main) return;
  let pc = disasmPC & 16777215, a = [];
  for (let i = 0; i < 90 && pc < regions.main.length; i++) {
    let d = disOne(pc);
    a.push(hex(pc, 6) + "  " + hex(d.op, 4) + "  " + d.s);
    pc += d.n;
  }
  $("#disasm").textContent = a.join("\n");
}
async function loadSet(f) {
  var _a, _b;
  try {
    currentZipName = f.name;
    $("#status").textContent = "Lettura ZIP\u2026";
    pkg = window.WONDERS_ROMS.map(function(entry) {
      var text = atob(entry[1]), data = new Uint8Array(text.length);
      for (var i = 0; i < text.length; i++) data[i] = text.charCodeAt(i);
      var crc = crc32(data);
      return { name: entry[0], data, crc, calc: crc, usize: data.length, sourceZip: f.name };
    });
    window.WONDERS_ROMS = null;
    log("ZIP ".concat(f.name, ": ").concat(pkg.length, " file"));
    spec = detect(f.name);
    if (!spec) throw Error("Archivio non riconosciuto come romset MAME CPS-1. Mantieni il nome MAME del file .zip.");
    if (spec.generic) await mergeFamilyParent(spec);
    else await hydrateSpecFromFolder(spec);
    regions.main = buildMain(spec);
    regions.gfx = buildGfx(spec);
    let s = buildSound(spec);
    regions.z80 = s.z80;
    regions.oki = s.oki;
    const prof = resolveProfile(spec), mode = spec.generic ? spec.layoutSafe ? "FAMILY BOOT" : "RECOGNIZED" : "EXACT";
    $("#status").innerHTML = '<span class="good">MAME CPS-1</span> \xB7 '.concat(spec.title, " \xB7 ").concat(pkg.length, " ROM \xB7 ").concat(mode, " \xB7 reset PC $").concat(hex(rd32(4), 8));
    log("MAME registry: ".concat(spec.romset || spec.id, " \xB7 family=").concat(spec.family || spec.id, " \xB7 ").concat(mode));
    log("main=".concat(fmt(regions.main.length), " gfx=").concat(fmt(regions.gfx.length), " z80=").concat(fmt((_a = regions.z80) == null ? void 0 : _a.length), " oki=").concat(fmt((_b = regions.oki) == null ? void 0 : _b.length), " \xB7 ").concat((prof == null ? void 0 : prof.name) || "profile ?"));
    if (spec.generic) log("Family layout: ".concat(spec.layoutNote || "\u2014", " \xB7 GFX ").concat(spec.gfxHeuristic || "\u2014", " \xB7 sound ").concat(spec.soundHeuristic || "\u2014").concat(spec.special ? " \xB7 HARDWARE SPECIALE" : ""));
    log("GFX decoder: MAME MSB-first \xB7 planes 8/4/2/1");
    log("VIDEO 2.8: frame-coherent VBlank snapshot \xB7 1-frame OBJ delay \xB7 CPS-B pen priority masks");
    if (spec.qsound) log("CPS1.5 QSound: shared RAM F18000/F1E000 \xB7 Z80 8MHz \xB7 Kabuki opcode/data decode \xB7 IRQ 250Hz");
    if (spec.crcs) log("CRC recipe: identificazione indipendente dai nomi interni del ZIP");
    log("CPS-B read semantics: MAME 0xFFFF default \xB7 C-board extra inputs idle-high");
    if (spec.romset === "kodr1") log("KOD rev1: CRC recipe attivo (nomi legacy/moderni indipendenti)");
    if (spec.id === "ghouls") log("GFX Ghouls: DM620 lane order v2 \xB7 RAW CPS-1 decoder");
    gfxPage = 0;
    document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
    document.querySelectorAll(".page").forEach((x) => x.classList.remove("active"));
    document.querySelector('[data-page="runtime"]').classList.add("active");
    $("#page-runtime").classList.add("active");
    updateUI();
    if (spec.generic && !spec.layoutSafe) {
      $("#coreState").className = "status warn";
      $("#coreState").textContent = "Romset ".concat(spec.romset, " riconosciuto, ma reset vector 68000 non valido (").concat(spec.layoutNote, ").");
      drawMainPlaceholder();
    } else buildRuntime();
  } catch (e) {
    $("#status").innerHTML = '<span class="bad">' + e.message + "</span>";
    log("ERRORE: " + e.stack);
  }
}
