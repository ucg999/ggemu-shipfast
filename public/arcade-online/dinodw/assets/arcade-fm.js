/* YM2151 / YM modules: iapx86/JavaScript; local evaluation, see FM-PROVENANCE.txt. */
var CPSFM = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // tmp/arcade-v31-ffight/fm-core-entry.js
  var fm_core_entry_exports = {};
  __export(fm_core_entry_exports, {
    default: () => YM2151
  });

  // tmp/arcade-v31-ffight/fm-ym-optimized.js
  var LFOENTS = 256;
  var CLENTS = 8192;
  var OPSINBITS = 10;
  var OPSINENTS = 1 << OPSINBITS;
  var PGBITS = 9;
  var RATIOBITS = 7;
  var EG_BOTTOM = 955;
  var OpType = { typeN: 0, typeM: 1 };
  var YM = { RATIOBITS, OpType };
  var Channel4 = class {
    constructor() {
      __publicField(this, "op", [new Operator(), new Operator(), new Operator(), new Operator()]);
      __publicField(this, "fb", 0);
      __publicField(this, "buf", new Int32Array(4));
      __publicField(this, "in0");
      __publicField(this, "in1");
      __publicField(this, "out0");
      __publicField(this, "out1");
      __publicField(this, "out2");
      __publicField(this, "algo_", 0);
      __publicField(this, "chip_", null);
      __publicField(this, "pms", pmtable[0][0]);
      this.SetAlgorithm(0);
    }
    SetChip(t) {
      this.chip_ = t, this.op.forEach((op) => op.SetChip(t));
    }
    Reset() {
      this.op.forEach((op) => op.Reset());
    }
    Prepare() {
      this.op[0].Prepare();
      this.op[1].Prepare();
      this.op[2].Prepare();
      this.op[3].Prepare();
      this.pms = pmtable[this.op[0].type_][7 & this.op[0].ms_];
      let i = this.op[0].IsOn() | this.op[1].IsOn() | this.op[2].IsOn() | this.op[3].IsOn() ? 1 : 0;
      let s = this.op[0].ms_ & (this.op[0].amon_ | this.op[1].amon_ | this.op[2].amon_ | this.op[3].amon_ ? 55 : 7) ? 2 : 0;
      return i | s;
    }
    SetKCKF(t, i) {
      let h = 19 - (t >> 4 & 7), a = kctable[15 & t] + 2 & -4, o = a * kftable[63 & i] >> 19 << 19 - h, n = t >> 2 & 31;
      this.op.forEach((op) => op.SetDPBN(o, n));
    }
    KeyControl(t) {
      1 & t ? this.op[0].KeyOn() : this.op[0].KeyOff(), 2 & t ? this.op[1].KeyOn() : this.op[1].KeyOff();
      4 & t ? this.op[2].KeyOn() : this.op[2].KeyOff(), 8 & t ? this.op[3].KeyOn() : this.op[3].KeyOff();
    }
    SetAlgorithm(t) {
      [this.in0, this.out0, this.in1, this.out1, , this.out2] = table1[t], this.op[0].ResetFB(), this.algo_ = t;
    }
    Calc() {
      let t = 0;
      switch (this.algo_) {
        case 0:
          return this.op[2].Calc(this.op[1].Out()), this.op[1].Calc(this.op[0].Out()), t = this.op[3].Calc(this.op[2].Out()), this.op[0].CalcFB(this.fb), t;
        case 1:
          return this.op[2].Calc(this.op[0].Out() + this.op[1].Out()), this.op[1].Calc(0), t = this.op[3].Calc(this.op[2].Out()), this.op[0].CalcFB(this.fb), t;
        case 2:
          return this.op[2].Calc(this.op[1].Out()), this.op[1].Calc(0), t = this.op[3].Calc(this.op[0].Out() + this.op[2].Out()), this.op[0].CalcFB(this.fb), t;
        case 3:
          return this.op[2].Calc(0), this.op[1].Calc(this.op[0].Out()), t = this.op[3].Calc(this.op[1].Out() + this.op[2].Out()), this.op[0].CalcFB(this.fb), t;
        case 4:
          return this.op[2].Calc(0), t = this.op[1].Calc(this.op[0].Out()), t += this.op[3].Calc(this.op[2].Out()), this.op[0].CalcFB(this.fb), t;
        case 5:
          return t = this.op[2].Calc(this.op[0].Out()), t += this.op[1].Calc(this.op[0].Out()), t += this.op[3].Calc(this.op[0].Out()), this.op[0].CalcFB(this.fb), t;
        case 6:
          return t = this.op[2].Calc(0), t += this.op[1].Calc(this.op[0].Out()), t += this.op[3].Calc(0), this.op[0].CalcFB(this.fb), t;
        case 7:
          return t = this.op[2].Calc(0), t += this.op[1].Calc(0), t += this.op[3].Calc(0), t += this.op[0].CalcFB(this.fb), t;
      }
      return t;
    }
    CalcL() {
      this.chip_.SetPMV(this.pms[this.chip_.GetPML()]);
      let t = 0;
      switch (this.algo_) {
        case 0:
          return this.op[2].CalcL(this.op[1].Out()), this.op[1].CalcL(this.op[0].Out()), t = this.op[3].CalcL(this.op[2].Out()), this.op[0].CalcFBL(this.fb), t;
        case 1:
          return this.op[2].CalcL(this.op[0].Out() + this.op[1].Out()), this.op[1].CalcL(0), t = this.op[3].CalcL(this.op[2].Out()), this.op[0].CalcFBL(this.fb), t;
        case 2:
          return this.op[2].CalcL(this.op[1].Out()), this.op[1].CalcL(0), t = this.op[3].CalcL(this.op[0].Out() + this.op[2].Out()), this.op[0].CalcFBL(this.fb), t;
        case 3:
          return this.op[2].CalcL(0), this.op[1].CalcL(this.op[0].Out()), t = this.op[3].CalcL(this.op[1].Out() + this.op[2].Out()), this.op[0].CalcFBL(this.fb), t;
        case 4:
          return this.op[2].CalcL(0), t = this.op[1].CalcL(this.op[0].Out()), t += this.op[3].CalcL(this.op[2].Out()), this.op[0].CalcFBL(this.fb), t;
        case 5:
          return t = this.op[2].CalcL(this.op[0].Out()), t += this.op[1].CalcL(this.op[0].Out()), t += this.op[3].CalcL(this.op[0].Out()), this.op[0].CalcFBL(this.fb), t;
        case 6:
          return t = this.op[2].CalcL(0), t += this.op[1].CalcL(this.op[0].Out()), t += this.op[3].CalcL(0), this.op[0].CalcFBL(this.fb), t;
        case 7:
          return t = this.op[2].CalcL(0), t += this.op[1].CalcL(0), t += this.op[3].CalcL(0), t += this.op[0].CalcFBL(this.fb), t;
      }
      return t;
    }
    CalcN(t) {
      this.buf[1] = this.buf[2] = this.buf[3] = 0, this.buf[0] = this.op[0].out_, this.op[0].CalcFB(this.fb);
      this.buf[this.out0] += this.op[1].Calc(this.buf[this.in0]), this.buf[this.out1] += this.op[2].Calc(this.buf[this.in1]);
      let e = this.op[3].out_;
      this.op[3].CalcN(t);
      return this.buf[this.out2] + e;
    }
    CalcLN(t) {
      this.chip_.SetPMV(this.pms[this.chip_.GetPML()]);
      this.buf[1] = this.buf[2] = this.buf[3] = 0, this.buf[0] = this.op[0].out_, this.op[0].CalcFBL(this.fb);
      this.buf[this.out0] += this.op[1].CalcL(this.buf[this.in0]), this.buf[this.out1] += this.op[2].CalcL(this.buf[this.in1]);
      let e = this.op[3].out_;
      this.op[3].CalcN(t);
      return this.buf[this.out2] + e;
    }
    SetType(t) {
      this.op.forEach((op) => op.type_ = t);
    }
    SetFB(t) {
      this.fb = fbtable[t];
    }
    SetMS(t) {
      this.op.forEach((op) => op.SetMS(t));
    }
    Mute(t) {
      this.op.forEach((op) => op.Mute(t));
    }
    SetFNum(t) {
      this.op.forEach((op) => op.SetFNum(t));
    }
    Refresh() {
      this.op.forEach((op) => op.param_changed_ = true);
    }
  };
  var kctable = Int32Array.of(5197, 5506, 5833, 6180, 6180, 6547, 6937, 7349, 7349, 7786, 8249, 8740, 8740, 9259, 9810, 10394);
  var table1 = [
    [0, 1, 1, 2, 2, 3],
    [1, 0, 0, 1, 1, 2],
    [1, 1, 1, 0, 0, 2],
    [0, 1, 2, 1, 1, 2],
    [0, 1, 2, 2, 2, 1],
    [0, 1, 0, 1, 0, 1],
    [0, 1, 2, 1, 2, 1],
    [1, 0, 1, 0, 1, 0]
  ];
  var fbtable = Int8Array.of(31, 7, 6, 5, 4, 3, 2, 1);
  var kftable = new Int32Array(64);
  void (function() {
    for (let t = 0; 64 > t; t++)
      kftable[t] = 65536 * Math.pow(2, t / 768);
  })();
  var Chip = class {
    constructor() {
      __publicField(this, "aml_", 0);
      __publicField(this, "pml_", 0);
      __publicField(this, "pmv_", 0);
    }
    SetAML(e) {
      this.aml_ = e & LFOENTS - 1;
    }
    SetPML(e) {
      this.pml_ = e & LFOENTS - 1;
    }
    SetPMV(t) {
      this.pmv_ = t;
    }
    GetAML() {
      return this.aml_;
    }
    GetPML() {
      return this.pml_;
    }
    GetPMV() {
      return this.pmv_;
    }
  };
  var Operator = class {
    constructor() {
      __publicField(this, "chip_", null);
      __publicField(this, "type_", 0);
      __publicField(this, "out_", 0);
      __publicField(this, "out2_", 0);
      __publicField(this, "dp_", 0);
      __publicField(this, "detune_", 0);
      __publicField(this, "detune2_", 0);
      __publicField(this, "multiple_", 0);
      __publicField(this, "pg_count_", 0);
      __publicField(this, "pg_diff_", 0);
      __publicField(this, "pg_diff_lfo_", 0);
      __publicField(this, "bn_", 0);
      __publicField(this, "eg_level_", 0);
      __publicField(this, "eg_level_on_next_phase_", 0);
      __publicField(this, "eg_count_", 0);
      __publicField(this, "eg_count_diff_", 0);
      __publicField(this, "eg_out_", 0);
      __publicField(this, "tl_out_", 0);
      __publicField(this, "eg_rate_", 0);
      __publicField(this, "eg_curve_count_", 0);
      __publicField(this, "ssg_offset_", 0);
      __publicField(this, "ssg_vector_", 0);
      __publicField(this, "ssg_phase_", 0);
      __publicField(this, "key_scale_rate_", 0);
      __publicField(this, "eg_phase_", "next");
      __publicField(this, "ms_", 0);
      __publicField(this, "tl_", 0);
      __publicField(this, "tl_latch_", 0);
      __publicField(this, "ar_", 0);
      __publicField(this, "dr_", 0);
      __publicField(this, "sr_", 0);
      __publicField(this, "sl_", 0);
      __publicField(this, "rr_", 0);
      __publicField(this, "ks_", 0);
      __publicField(this, "ssg_type_", 0);
      __publicField(this, "keyon_", false);
      __publicField(this, "amon_", false);
      __publicField(this, "param_changed_", false);
      __publicField(this, "mute_", false);
      __publicField(this, "ams_", amtable[0][0]);
    }
    SetChip(t) {
      this.chip_ = t;
    }
    Reset() {
      this.tl_ = this.tl_latch_ = 127, this.ShiftPhase("off"), this.eg_count_ = this.eg_curve_count_ = this.ssg_phase_ = 0;
      this.pg_count_ = this.out_ = this.out2_ = 0, this.param_changed_ = true;
    }
    SetDPBN(t, e) {
      this.dp_ = t, this.bn_ = e, this.param_changed_ = true;
    }
    Prepare() {
      if (this.param_changed_) {
        this.param_changed_ = false, this.pg_diff_ = (this.dp_ + dttable[this.detune_ + this.bn_]) * multable[this.detune2_][this.multiple_];
        this.pg_diff_lfo_ = this.pg_diff_ >> 11, this.key_scale_rate_ = this.bn_ >> 3 - this.ks_, this.tl_out_ = this.mute_ ? 1023 : 8 * this.tl_;
        switch (this.eg_phase_) {
          case "attack":
            this.SetEGRate(this.ar_ ? Math.min(63, this.ar_ + this.key_scale_rate_) : 0);
            break;
          case "decay":
            this.SetEGRate(this.dr_ ? Math.min(63, this.dr_ + this.key_scale_rate_) : 0), this.eg_level_on_next_phase_ = 8 * this.sl_;
            break;
          case "sustain":
            this.SetEGRate(this.sr_ ? Math.min(63, this.sr_ + this.key_scale_rate_) : 0);
            break;
          case "release":
            this.SetEGRate(Math.min(63, this.rr_ + this.key_scale_rate_));
            break;
        }
        if (this.ssg_type_ && "release" !== this.eg_phase_) {
          let t = this.ar_ >= (this.ssg_type_ === 8 || this.ssg_type_ === 12 ? 56 : 60), e = ssgenvtable[this.ssg_type_ & 7][t][this.ssg_phase_];
          this.ssg_offset_ = 512 * e[0], this.ssg_vector_ = e[1];
        }
        this.ams_ = amtable[this.type_][this.amon_ ? this.ms_ >> 4 & 3 : 0], this.EGUpdate();
      }
    }
    ShiftPhase(i) {
      switch (i) {
        case "attack":
          this.tl_ = this.tl_latch_;
          if (this.ssg_type_) {
            this.ssg_phase_ += 1;
            if (this.ssg_phase_ > 2)
              this.ssg_phase_ = 1;
            let s = this.ar_ >= (this.ssg_type_ === 8 || this.ssg_type_ === 12 ? 56 : 60), h = ssgenvtable[7 & this.ssg_type_][s][this.ssg_phase_];
            this.ssg_offset_ = h[0] * 512, this.ssg_vector_ = h[1];
          }
          if (62 > this.ar_ + this.key_scale_rate_) {
            this.SetEGRate(this.ar_ ? Math.min(63, this.ar_ + this.key_scale_rate_) : 0), this.eg_phase_ = "attack";
            break;
          }
        // fallthrough
        case "decay":
          if (this.sl_) {
            this.eg_level_ = 0, this.eg_level_on_next_phase_ = this.ssg_type_ ? Math.min(8 * this.sl_, 512) : 8 * this.sl_;
            this.SetEGRate(this.dr_ ? Math.min(63, this.dr_ + this.key_scale_rate_) : 0), this.eg_phase_ = "decay";
            break;
          }
        // fallthrough
        case "sustain":
          this.eg_level_ = 8 * this.sl_, this.eg_level_on_next_phase_ = this.ssg_type_ ? 512 : 1024;
          this.SetEGRate(this.sr_ ? Math.min(63, this.sr_ + this.key_scale_rate_) : 0), this.eg_phase_ = "sustain";
          break;
        case "release":
          if (this.ssg_type_)
            this.eg_level_ = this.eg_level_ * this.ssg_vector_ + this.ssg_offset_, this.ssg_vector_ = 1, this.ssg_offset_ = 0;
          if ("attack" === this.eg_phase_ || EG_BOTTOM > this.eg_level_) {
            this.eg_level_on_next_phase_ = 1024, this.SetEGRate(Math.min(63, this.rr_ + this.key_scale_rate_)), this.eg_phase_ = "release";
            break;
          }
        // fallthrough
        default:
          this.eg_level_ = this.eg_level_on_next_phase_ = EG_BOTTOM, this.EGUpdate(), this.SetEGRate(0), this.eg_phase_ = "off";
          break;
      }
    }
    LogToLin(i) {
      return CLENTS > i ? cltable[i] : 0;
    }
    EGUpdate() {
      if (!this.ssg_type_)
        this.eg_out_ = Math.min(this.tl_out_ + this.eg_level_, 1023) << 3;
      else
        this.eg_out_ = Math.min(this.tl_out_ + this.eg_level_ * this.ssg_vector_ + this.ssg_offset_, 1023) << 3;
    }
    SetEGRate(t) {
      this.eg_rate_ = t, this.eg_count_diff_ = decaytable2[t >> 2] << RATIOBITS;
    }
    EGCalc() {
      this.eg_count_ = 6141 << RATIOBITS;
      if ("attack" === this.eg_phase_) {
        let i = attacktable[this.eg_rate_][7 & this.eg_curve_count_];
        if (i >= 0)
          this.eg_level_ -= 1 + (this.eg_level_ >> i), this.eg_level_ <= 0 && this.ShiftPhase("decay");
        this.EGUpdate();
      } else {
        if (!this.ssg_type_) {
          this.eg_level_ += decaytable1[this.eg_rate_][7 & this.eg_curve_count_];
          if (this.eg_level_ >= this.eg_level_on_next_phase_)
            switch (this.eg_phase_) {
              case "decay":
                this.ShiftPhase("sustain");
                break;
              case "sustain":
                this.ShiftPhase("release");
                break;
              case "release":
                this.ShiftPhase("off");
                break;
            }
          this.EGUpdate();
        } else {
          this.eg_level_ += 4 * decaytable1[this.eg_rate_][this.eg_curve_count_ & 7];
          if (this.eg_level_ >= this.eg_level_on_next_phase_) {
            this.EGUpdate();
            switch (this.eg_phase_) {
              case "decay":
                this.ShiftPhase("sustain");
                break;
              case "sustain":
                this.ShiftPhase("attack");
                break;
              case "release":
                this.ShiftPhase("off");
                break;
            }
          }
        }
      }
      this.eg_curve_count_++;
    }
    EGStep() {
      this.eg_count_ -= this.eg_count_diff_, this.eg_count_ <= 0 && this.EGCalc();
    }
    PGCalc() {
      let t = this.pg_count_;
      return this.pg_count_ += this.pg_diff_, t;
    }
    PGCalcL() {
      let t = this.pg_count_;
      return this.pg_count_ += this.pg_diff_ + (this.pg_diff_lfo_ * this.chip_.GetPMV() >> 5), t;
    }
    Calc(i) {
      this.EGStep(), this.out2_ = this.out_;
      let s = (this.PGCalc() >> 20 + PGBITS - OPSINBITS) + (i >> 11 - OPSINBITS);
      return this.out_ = this.LogToLin(this.eg_out_ + sinetable[s & OPSINENTS - 1]);
    }
    CalcL(i) {
      this.EGStep();
      let s = (this.PGCalcL() >> 20 + PGBITS - OPSINBITS) + (i >> 11 - OPSINBITS);
      return this.out_ = this.LogToLin(this.eg_out_ + sinetable[s & OPSINENTS - 1] + this.ams_[this.chip_.GetAML()]);
    }
    CalcN(t) {
      this.EGStep();
      let e = Math.max(0, 1023 - (this.tl_out_ + this.eg_level_)) << 1;
      return t = (t & 1) - 1, this.out_ = e + t ^ t;
    }
    CalcFB(i) {
      this.EGStep();
      let s = this.out_ + this.out2_;
      this.out2_ = this.out_;
      let h = this.PGCalc() >> 20 + PGBITS - OPSINBITS;
      31 > i && (h += s << 8 + PGBITS >> i >> 20 + PGBITS - OPSINBITS), this.out_ = this.LogToLin(this.eg_out_ + sinetable[h & OPSINENTS - 1]);
      return this.out2_;
    }
    CalcFBL(i) {
      this.EGStep();
      let s = this.out_ + this.out2_;
      this.out2_ = this.out_;
      let h = this.PGCalcL() >> 20 + PGBITS - OPSINBITS;
      31 > i && (h += s << 8 + PGBITS >> i >> 20 + PGBITS - OPSINBITS);
      return this.out_ = this.LogToLin(this.eg_out_ + sinetable[h & OPSINENTS - 1] + this.ams_[this.chip_.GetAML()]);
    }
    ResetFB() {
      this.out_ = this.out2_ = 0;
    }
    KeyOn() {
      if (!this.keyon_) {
        this.keyon_ = true;
        if (this.eg_phase_ === "off" || this.eg_phase_ === "release")
          this.ssg_phase_ = -1, this.ShiftPhase("attack"), this.EGUpdate(), this.out_ = this.out2_ = this.pg_count_ = 0;
      }
    }
    KeyOff() {
      if (this.keyon_)
        this.keyon_ = false, this.ShiftPhase("release");
    }
    IsOn() {
      return this.eg_phase_ !== "off";
    }
    SetDT(t) {
      this.detune_ = 32 * t, this.param_changed_ = true;
    }
    SetDT2(t) {
      this.detune2_ = 3 & t, this.param_changed_ = true;
    }
    SetMULTI(t) {
      this.multiple_ = t, this.param_changed_ = true;
    }
    SetTL(t, e) {
      !e && (this.tl_ = t, this.param_changed_ = true), this.tl_latch_ = t;
    }
    SetAR(t) {
      this.ar_ = t, this.param_changed_ = true;
    }
    SetDR(t) {
      this.dr_ = t, this.param_changed_ = true;
    }
    SetSR(t) {
      this.sr_ = t, this.param_changed_ = true;
    }
    SetSL(t) {
      this.sl_ = t, this.param_changed_ = true;
    }
    SetRR(t) {
      this.rr_ = t, this.param_changed_ = true;
    }
    SetKS(t) {
      this.ks_ = t, this.param_changed_ = true;
    }
    SetAMON(t) {
      this.amon_ = t, this.param_changed_ = true;
    }
    Mute(t) {
      this.mute_ = t, this.param_changed_ = true;
    }
    SetMS(t) {
      this.ms_ = t, this.param_changed_ = true;
    }
    Out() {
      return this.out_;
    }
    SetSSGEC(t) {
      this.ssg_type_ = t & 8 ? t : 0;
    }
    SetFNum(t) {
      this.dp_ = (t & 2047) << (t >> 11 & 7), this.bn_ = notetable[t >> 7 & 127], this.param_changed_ = true;
    }
  };
  var notetable = Int8Array.of(
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    2,
    3,
    3,
    3,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    4,
    4,
    4,
    5,
    6,
    7,
    7,
    7,
    7,
    7,
    7,
    7,
    8,
    8,
    8,
    8,
    8,
    8,
    8,
    9,
    10,
    11,
    11,
    11,
    11,
    11,
    11,
    11,
    12,
    12,
    12,
    12,
    12,
    12,
    12,
    13,
    14,
    15,
    15,
    15,
    15,
    15,
    15,
    15,
    16,
    16,
    16,
    16,
    16,
    16,
    16,
    17,
    18,
    19,
    19,
    19,
    19,
    19,
    19,
    19,
    20,
    20,
    20,
    20,
    20,
    20,
    20,
    21,
    22,
    23,
    23,
    23,
    23,
    23,
    23,
    23,
    24,
    24,
    24,
    24,
    24,
    24,
    24,
    25,
    26,
    27,
    27,
    27,
    27,
    27,
    27,
    27,
    28,
    28,
    28,
    28,
    28,
    28,
    28,
    29,
    30,
    31,
    31,
    31,
    31,
    31,
    31,
    31
  );
  var dttable = Int8Array.of(
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    4,
    4,
    4,
    4,
    4,
    6,
    6,
    6,
    8,
    8,
    8,
    10,
    10,
    12,
    12,
    14,
    16,
    16,
    16,
    16,
    2,
    2,
    2,
    2,
    4,
    4,
    4,
    4,
    4,
    6,
    6,
    6,
    8,
    8,
    8,
    10,
    10,
    12,
    12,
    14,
    16,
    16,
    18,
    20,
    22,
    24,
    26,
    28,
    32,
    32,
    32,
    32,
    4,
    4,
    4,
    4,
    4,
    6,
    6,
    6,
    8,
    8,
    8,
    10,
    10,
    12,
    12,
    14,
    16,
    16,
    18,
    20,
    22,
    24,
    26,
    28,
    32,
    34,
    38,
    40,
    44,
    44,
    44,
    44,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    -2,
    -2,
    -2,
    -2,
    -2,
    -2,
    -2,
    -2,
    -4,
    -4,
    -4,
    -4,
    -4,
    -6,
    -6,
    -6,
    -8,
    -8,
    -8,
    -10,
    -10,
    -12,
    -12,
    -14,
    -16,
    -16,
    -16,
    -16,
    -2,
    -2,
    -2,
    -2,
    -4,
    -4,
    -4,
    -4,
    -4,
    -6,
    -6,
    -6,
    -8,
    -8,
    -8,
    -10,
    -10,
    -12,
    -12,
    -14,
    -16,
    -16,
    -18,
    -20,
    -22,
    -24,
    -26,
    -28,
    -32,
    -32,
    -32,
    -32,
    -4,
    -4,
    -4,
    -4,
    -4,
    -6,
    -6,
    -6,
    -8,
    -8,
    -8,
    -10,
    -10,
    -12,
    -12,
    -14,
    -16,
    -16,
    -18,
    -20,
    -22,
    -24,
    -26,
    -28,
    -32,
    -34,
    -38,
    -40,
    -44,
    -44,
    -44,
    -44
  );
  var decaytable1 = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 1],
    [2, 1, 1, 1, 2, 1, 1, 1],
    [2, 1, 2, 1, 2, 1, 2, 1],
    [2, 2, 2, 1, 2, 2, 2, 1],
    [2, 2, 2, 2, 2, 2, 2, 2],
    [4, 2, 2, 2, 4, 2, 2, 2],
    [4, 2, 4, 2, 4, 2, 4, 2],
    [4, 4, 4, 2, 4, 4, 4, 2],
    [4, 4, 4, 4, 4, 4, 4, 4],
    [8, 4, 4, 4, 8, 4, 4, 4],
    [8, 4, 8, 4, 8, 4, 8, 4],
    [8, 8, 8, 4, 8, 8, 8, 4],
    [16, 16, 16, 16, 16, 16, 16, 16],
    [16, 16, 16, 16, 16, 16, 16, 16],
    [16, 16, 16, 16, 16, 16, 16, 16],
    [16, 16, 16, 16, 16, 16, 16, 16]
  ];
  var decaytable2 = Int32Array.of(1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2047, 2047, 2047, 2047, 2047);
  var attacktable = [
    [-1, -1, -1, -1, -1, -1, -1, -1],
    [-1, -1, -1, -1, -1, -1, -1, -1],
    [4, 4, 4, 4, 4, 4, 4, 4],
    [4, 4, 4, 4, 4, 4, 4, 4],
    [4, 4, 4, 4, 4, 4, 4, 4],
    [4, 4, 4, 4, 4, 4, 4, 4],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, -1, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, -1, 4, -1],
    [4, 4, 4, -1, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, -1],
    [4, 4, 4, 4, 4, 4, 4, 4],
    [3, 4, 4, 4, 3, 4, 4, 4],
    [3, 4, 3, 4, 3, 4, 3, 4],
    [3, 3, 3, 4, 3, 3, 3, 4],
    [3, 3, 3, 3, 3, 3, 3, 3],
    [2, 3, 3, 3, 2, 3, 3, 3],
    [2, 3, 2, 3, 2, 3, 2, 3],
    [2, 2, 2, 3, 2, 2, 2, 3],
    [2, 2, 2, 2, 2, 2, 2, 2],
    [1, 2, 2, 2, 1, 2, 2, 2],
    [1, 2, 1, 2, 1, 2, 1, 2],
    [1, 1, 1, 2, 1, 1, 1, 2],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0]
  ];
  var ssgenvtable = [
    [[[1, 1], [1, 1], [1, 1]], [[0, 1], [1, 1], [1, 1]]],
    [[[0, 1], [2, 0], [2, 0]], [[0, 1], [2, 0], [2, 0]]],
    [[[1, -1], [0, 1], [1, -1]], [[0, 1], [1, -1], [0, 1]]],
    [[[1, -1], [0, 0], [0, 0]], [[0, 1], [0, 0], [0, 0]]],
    [[[2, -1], [2, -1], [2, -1]], [[1, -1], [2, -1], [2, -1]]],
    [[[1, -1], [0, 0], [0, 0]], [[1, -1], [0, 0], [0, 0]]],
    [[[0, 1], [1, -1], [0, 1]], [[1, -1], [0, 1], [1, -1]]],
    [[[0, 1], [2, 0], [2, 0]], [[1, -1], [2, 0], [2, 0]]]
  ];
  var sinetable = new Int32Array(OPSINENTS);
  var cltable = new Int32Array(CLENTS);
  var multable = [new Int32Array(16), new Int32Array(16), new Int32Array(16), new Int32Array(16)];
  void (function() {
    let s = 0;
    for (let i = 0; 256 > i; i++) {
      let h = Math.floor(Math.pow(2, 13 - i / 256));
      h = h + 2 & -4, cltable[s++] = h, cltable[s++] = -h;
    }
    for (; s < CLENTS; )
      cltable[s] = cltable[s - 512] / 2, s++;
    for (let i = 0; i < OPSINENTS / 2; i++) {
      let a = (2 * i + 1) * Math.PI / OPSINENTS, o = -256 * Math.log2(Math.sin(a));
      let n = Math.floor(o + 0.5) + 1;
      sinetable[i] = 2 * n, sinetable[OPSINENTS / 2 + i] = 2 * n + 1;
    }
    for (let e = 0; 4 > e; e++)
      for (let i = 0; 16 > i; i++)
        multable[e][i] = [1, 1.414, 1.581, 1.732][e] * (1 << RATIOBITS) / (1 << 2 + RATIOBITS - PGBITS) * (i ? 2 * i : 1);
  })();
  var pmtable = new Array(2);
  var amtable = new Array(2);
  void (function() {
    let e, i;
    const s = [[0, 1 / 360, 2 / 360, 3 / 360, 4 / 360, 6 / 360, 12 / 360, 24 / 360], [0, 1 / 480, 2 / 480, 4 / 480, 10 / 480, 20 / 480, 80 / 480, 140 / 480]];
    const h = [[31, 6, 4, 3], [31, 2, 1, 0]];
    for (let a = 0; 2 > a; a++) {
      for (pmtable[a] = new Array(8), e = 0; 8 > e; e++) {
        let o = s[a][e];
        for (pmtable[a][e] = new Int32Array(LFOENTS), i = 0; i < LFOENTS; i++) {
          let n = 0.6 * o * Math.sin(2 * i * Math.PI / LFOENTS) + 1;
          pmtable[a][e][i] = 65536 * (n - 1);
        }
      }
      for (amtable[a] = new Array(4), e = 0; 4 > e; e++)
        for (amtable[a][e] = new Int32Array(LFOENTS), i = 0; i < LFOENTS; i++)
          amtable[a][e][i] = 4 * i >> h[a][e] << 3;
    }
  })();

  // tmp/arcade-v31-ffight/fm-core-entry.js
  var YM2151 = class {
    constructor({ clock, gain = 1 }) {
      __publicField(this, "clock");
      __publicField(this, "gain");
      __publicField(this, "output", 0);
      __publicField(this, "addr", 0);
      __publicField(this, "reg", new Uint8Array(256));
      __publicField(this, "kon", new Uint8Array(8));
      __publicField(this, "status", 0);
      __publicField(this, "irq", false);
      __publicField(this, "timera", { frac: 0, count: 0 });
      __publicField(this, "timerb", { frac: 0, count: 0 });
      __publicField(this, "opm", new OPM());
      __publicField(this, "output0", new Int32Array(2));
      this.clock = clock;
      this.gain = gain;
      this.opm.Init();
    }
    write(data) {
      switch (this.addr) {
        case 8:
          this.kon[data & 7] = Number((data & 120) !== 0);
          break;
        case 20:
          this.status &= ~(data >> 4 & 3), this.irq = (this.status & data >> 2 & 3) !== 0;
          data & ~this.reg[20] & 1 && (this.timera.count = this.reg[16] << 2 | this.reg[17] & 3);
          data & ~this.reg[20] & 2 && (this.timerb.count = this.reg[18]);
          break;
      }
      this.reg[this.addr] = data, this.status |= 128;
      this.opm.SetReg(this.addr, data);
    }
    execute(rate) {
      for (this.timera.frac += this.clock; this.timera.frac >= rate * 64; this.timera.frac -= rate * 64) {
        this.output0.fill(0), this.opm.Mix(this.output0, 1), this.status &= ~128;
        this.reg[20] & 1 && ++this.timera.count >= 1024 && (this.status |= 1, this.timera.count = this.reg[16] << 2 | this.reg[17] & 3);
      }
      for (this.timerb.frac += this.clock; this.timerb.frac >= rate * 1024; this.timerb.frac -= rate * 1024)
        this.reg[20] & 2 && ++this.timerb.count >= 256 && (this.status |= 2, this.timerb.count = this.reg[18]);
      return this.irq = (this.status & this.reg[20] >> 2 & 3) !== 0;
    }
    update() {
      this.output = (this.output0[0] + this.output0[1]) / 131072 * this.gain;
    }
  };
  var OPM = class {
    constructor() {
      __publicField(this, "mixScratch", new Int32Array(8));
      __publicField(this, "pmd", 0);
      __publicField(this, "amd", 0);
      __publicField(this, "lfo_count_", 0);
      __publicField(this, "lfo_count_diff_", 0);
      __publicField(this, "lfo_step_", 0);
      __publicField(this, "lfo_count_prev_", -1);
      __publicField(this, "lfowaveform", 0);
      __publicField(this, "noise", 0);
      __publicField(this, "noisecount", 0);
      __publicField(this, "noisedelta", 0);
      __publicField(this, "lfofreq", 0);
      __publicField(this, "status", 0);
      __publicField(this, "reg01", 0);
      __publicField(this, "kc", new Int32Array(8));
      __publicField(this, "kf", new Int32Array(8));
      __publicField(this, "pan", new Int32Array(8));
      __publicField(this, "ch", [new Channel4(), new Channel4(), new Channel4(), new Channel4(), new Channel4(), new Channel4(), new Channel4(), new Channel4()]);
      __publicField(this, "chip", new Chip());
      this.ch.forEach((ch) => {
        ch.SetChip(this.chip), ch.SetType(YM.OpType.typeM);
      });
    }
    Init() {
      return this.Reset(), this.SetChannelMask(0), true;
    }
    SetChannelMask(t) {
      this.ch.forEach((ch, e) => ch.Mute(!!(t & 1 << e)));
    }
    Reset() {
      for (let t = 0; 256 > t; t++)
        this.SetReg(t, 0);
      this.SetReg(25, 128), this.status = 0, this.noise = 12345, this.noisecount = 0, this.ch.forEach((ch) => ch.Reset());
    }
    ResetStatus(t) {
      this.status & t && (this.status &= ~t);
    }
    SetReg(e, i) {
      if (e >= 256)
        return;
      let s = 7 & e;
      switch (255 & e) {
        case 1:
          return 2 & i && (this.lfo_count_ = 0, this.lfo_count_prev_ = -1), void (this.reg01 = i);
        case 8:
          return this.ch[7 & i].KeyControl(i >> 3);
        case 24:
          return this.lfofreq = i, void (this.lfo_count_diff_ = (16 + (15 & this.lfofreq) << 12) / (1 << 15 - (this.lfofreq >> 4)) | 0);
        case 25:
          return void (128 & i ? this.pmd = 127 & i : this.amd = 127 & i);
        case 27:
          return void (this.lfowaveform = 3 & i);
        case 32:
        case 33:
        case 34:
        case 35:
        case 36:
        case 37:
        case 38:
        case 39:
          return this.ch[s].SetFB(i >> 3 & 7), this.ch[s].SetAlgorithm(7 & i), void (this.pan[s] = i >> 6 & 3);
        case 40:
        case 41:
        case 42:
        case 43:
        case 44:
        case 45:
        case 46:
        case 47:
          return this.kc[s] = i, this.ch[s].SetKCKF(this.kc[s], this.kf[s]);
        case 48:
        case 49:
        case 50:
        case 51:
        case 52:
        case 53:
        case 54:
        case 55:
          return this.kf[s] = i >> 2, this.ch[s].SetKCKF(this.kc[s], this.kf[s]);
        case 56:
        case 57:
        case 58:
        case 59:
        case 60:
        case 61:
        case 62:
        case 63:
          return this.ch[s].SetMS(i << 4 | i >> 4);
        case 15:
          return this.noisedelta = i, void (this.noisecount = 0);
        default:
          return void (e >= 64 && this.SetParameter(e, i));
      }
    }
    SetParameter(t, e) {
      let i = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 124], s = [0, 2, 1, 3], h = s[t >> 3 & 3], a = this.ch[7 & t].op[h];
      switch (t >> 5 & 7) {
        case 2:
          return a.SetDT(e >> 4 & 7), a.SetMULTI(15 & e);
        case 3:
          return a.SetTL(127 & e, 0);
        case 4:
          return a.SetKS(e >> 6 & 3), a.SetAR(2 * (31 & e));
        case 5:
          return a.SetDR(2 * (31 & e)), a.SetAMON(0 !== (128 & e));
        case 6:
          return a.SetSR(2 * (31 & e)), a.SetDT2(e >> 6 & 3);
        case 7:
          return a.SetSL(i[e >> 4 & 15]), a.SetRR(4 * (15 & e) + 2);
      }
    }
    LFO() {
      if (3 !== this.lfowaveform) {
        let t = this.lfo_count_ >> 15 & 510;
        this.chip.SetPML((pmtable2[this.lfowaveform][t] * this.pmd / 128 | 0) + 128), this.chip.SetAML(amtable2[this.lfowaveform][t] * this.amd / 128 | 0);
      } else if (-131072 & (this.lfo_count_ ^ this.lfo_count_prev_)) {
        let t = 255 & (32768 * Math.random() | 0) / 17;
        this.chip.SetPML(((t - 128) * this.pmd / 128 | 0) + 128), this.chip.SetAML(t * this.amd / 128 | 0);
      }
      this.lfo_count_prev_ = this.lfo_count_, this.lfo_step_++, 0 === (7 & this.lfo_step_) && (this.lfo_count_ += this.lfo_count_diff_);
    }
    Noise() {
      this.noisecount += 2 << YM.RATIOBITS;
      if (this.noisecount >= 32 << YM.RATIOBITS) {
        let e = 32 - (31 & this.noisedelta);
        1 === e && (e = 2), this.noisecount -= e << YM.RATIOBITS, 31 === (31 & this.noisedelta) && (this.noisecount -= YM.RATIOBITS);
        this.noise = this.noise >> 1 ^ (1 & this.noise ? 33800 : 0);
      }
      return this.noise;
    }
    MixSub(t, e) {
      16384 & t && (e[this.pan[0]] = this.ch[0].Calc()), 4096 & t && (e[this.pan[1]] += this.ch[1].Calc()), 1024 & t && (e[this.pan[2]] += this.ch[2].Calc());
      256 & t && (e[this.pan[3]] += this.ch[3].Calc()), 64 & t && (e[this.pan[4]] += this.ch[4].Calc()), 16 & t && (e[this.pan[5]] += this.ch[5].Calc());
      4 & t && (e[this.pan[6]] += this.ch[6].Calc()), 1 & t && (128 & this.noisedelta ? e[this.pan[7]] += this.ch[7].CalcN(this.Noise()) : e[this.pan[7]] += this.ch[7].Calc());
    }
    MixSubL(t, e) {
      16384 & t && (e[this.pan[0]] = this.ch[0].CalcL()), 4096 & t && (e[this.pan[1]] += this.ch[1].CalcL()), 1024 & t && (e[this.pan[2]] += this.ch[2].CalcL());
      256 & t && (e[this.pan[3]] += this.ch[3].CalcL()), 64 & t && (e[this.pan[4]] += this.ch[4].CalcL()), 16 & t && (e[this.pan[5]] += this.ch[5].CalcL());
      4 & t && (e[this.pan[6]] += this.ch[6].CalcL()), 1 & t && (128 & this.noisedelta ? e[this.pan[7]] += this.ch[7].CalcLN(this.Noise()) : e[this.pan[7]] += this.ch[7].CalcL());
    }
    Mix(t, e) {
      let h = 0, a = 2 * e;
      for (let o = 0; 8 > o; o++)
        h = h << 2 | this.ch[o].Prepare();
      if (h & 21845) {
        2 & this.reg01 && (h &= 21845);
        let n = this.mixScratch || (this.mixScratch = new Int32Array(8));
        for (let o = 0; a > o; o += 2) {
          n[1] = n[2] = n[3] = 0, this.LFO(), 43690 & h ? this.MixSubL(h, n) : this.MixSub(h, n);
          t[o] += Math.min(65535, Math.max(-65536, n[1] + n[3])), t[o + 1] += Math.min(65535, Math.max(-65536, n[2] + n[3]));
        }
      }
    }
  };
  __publicField(OPM, "LFOENTS", 512);
  var amtable2 = new Array(4);
  var pmtable2 = new Array(4);
  void (function() {
    for (let t = 0; 4 > t; t++) {
      let e = 0;
      amtable2[t] = new Int32Array(OPM.LFOENTS), pmtable2[t] = new Int32Array(OPM.LFOENTS);
      for (let i = 0; i < OPM.LFOENTS; i++) {
        let s, h;
        switch (t) {
          case 0:
            h = ((i + 256 & 511) / 2 | 0) - 128, s = 255 - (i / 2 | 0);
            break;
          case 1:
            s = 256 > i ? 255 : 0, h = 256 > i ? 127 : -128;
            break;
          case 2:
            h = i + 128 & 511, h = 256 > h ? h - 128 : 383 - h, s = 256 > i ? 255 - i : i - 256;
            break;
          case 3:
            3 & i || (e = 255 & (32768 * Math.random() | 0) / 17), s = e, h = e - 128;
            break;
        }
        amtable2[t][i] = s, pmtable2[t][i] = -h - 1;
      }
    }
  })();
  return __toCommonJS(fm_core_entry_exports);
})();
