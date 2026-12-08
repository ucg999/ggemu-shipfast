(function () {
'use strict';
const WIDTH = 256;
const HEIGHT = 240;
const FRAMEBUFFER_SIZE = WIDTH * HEIGHT;
let stateKey = 'nes_save_state_super_mario_bros_world';
const STATE_DB_NAME = 'ucg999-fc-save-states';
const STATE_DB_STORE = 'states';
function openStateDb() {
return new Promise((resolve, reject) => {
if (!window.indexedDB) { reject(new Error('当前浏览器不支持本地存档')); return; }
const request = window.indexedDB.open(STATE_DB_NAME, 1);
request.onupgradeneeded = function () {
if (!request.result.objectStoreNames.contains(STATE_DB_STORE)) request.result.createObjectStore(STATE_DB_STORE);
};
request.onsuccess = function () { resolve(request.result); };
request.onerror = function () { reject(request.error || new Error('无法打开本地存档')); };
});
}
async function writeState(value) {
const db = await openStateDb();
try {
await new Promise((resolve, reject) => {
const transaction = db.transaction(STATE_DB_STORE, 'readwrite');
const store = transaction.objectStore(STATE_DB_STORE);
const currentKey = stateKey + ':current';
const backupKey = stateKey + ':backup';
const request = store.get(currentKey);
request.onsuccess = function () {
if (request.result) store.put(request.result, backupKey);
store.put(value, currentKey);
};
request.onerror = function () { transaction.abort(); };
transaction.oncomplete = resolve;
transaction.onerror = function () { reject(transaction.error || new Error('写入存档失败')); };
transaction.onabort = function () { reject(transaction.error || new Error('写入存档中断')); };
});
} finally { db.close(); }
}
async function readState() {
const db = await openStateDb();
try {
return await new Promise((resolve, reject) => {
const transaction = db.transaction(STATE_DB_STORE, 'readonly');
const store = transaction.objectStore(STATE_DB_STORE);
const current = store.get(stateKey + ':current');
current.onsuccess = function () {
if (current.result) { resolve(current.result); return; }
const legacy = store.get(stateKey);
legacy.onsuccess = function () {
if (legacy.result) { resolve(legacy.result); return; }
const backup = store.get(stateKey + ':backup');
backup.onsuccess = function () { resolve(backup.result || null); };
backup.onerror = function () { reject(backup.error || new Error('读取备份存档失败')); };
};
legacy.onerror = function () { reject(legacy.error || new Error('读取旧存档失败')); };
};
current.onerror = function () { reject(current.error || new Error('读取存档失败')); };
});
} finally { db.close(); }
}
function bytesToBase64(bytes) {
let value = '';
const chunkSize = 0x8000;
for (let offset = 0; offset < bytes.length; offset += chunkSize) {
value += String.fromCharCode.apply(null, bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
}
return window.btoa(value);
}
function base64ToBytes(value) {
const binary = window.atob(value);
const bytes = new Uint8Array(binary.length);
for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
return bytes;
}
async function checksumBytes(bytes) {
const digest = await window.crypto.subtle.digest('SHA-256', bytes);
return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
async function encodeCloudState(state) {
if (!window.CompressionStream || !window.crypto || !window.crypto.subtle) throw new Error('当前浏览器不支持云存档压缩');
const raw = new TextEncoder().encode(JSON.stringify(state));
const compressed = new Uint8Array(await new Response(
new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))
).arrayBuffer());
return { format: 'gzip-base64-v1', data: bytesToBase64(compressed), checksum: await checksumBytes(compressed), rawSize: raw.length };
}
async function decodeCloudState(payload) {
if (!payload || payload.format !== 'gzip-base64-v1' || typeof payload.data !== 'string' || typeof payload.checksum !== 'string') throw new Error('云存档格式无效');
if (!window.DecompressionStream || !window.crypto || !window.crypto.subtle) throw new Error('当前浏览器不支持云存档解压');
const compressed = base64ToBytes(payload.data);
if (await checksumBytes(compressed) !== payload.checksum) throw new Error('云存档校验失败');
const raw = await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
if (Number.isFinite(payload.rawSize) && new TextEncoder().encode(raw).length !== payload.rawSize) throw new Error('云存档长度不正确');
return JSON.parse(raw);
}
let nes = null;
let ready = false;
let paused = false;
window.GGEMU_GAME_RUNNING = function () { return ready && !paused; };
let speedMultiplier = 1;
let activeMapper = 0;
let activeGameId = 'super_mario_bros_world';
let rawCheats = [];
const offscreen = document.createElement('canvas');
offscreen.width = WIDTH;
offscreen.height = HEIGHT;
const offCtx = offscreen.getContext('2d');
const imageData = offCtx.getImageData(0, 0, WIDTH, HEIGHT);
const buf = new ArrayBuffer(imageData.data.length);
const buf8 = new Uint8ClampedArray(buf);
const buf32 = new Uint32Array(buf);
for (let i = 0; i < FRAMEBUFFER_SIZE; i++) buf32[i] = 0xff000000;
function onFrame(framebuffer24) {
for (let i = 0; i < FRAMEBUFFER_SIZE; i++) buf32[i] = 0xff000000 | framebuffer24[i];
imageData.data.set(buf8);
offCtx.putImageData(imageData, 0, 0);
}
const MOBILE_AUDIO = Boolean(
(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
|| (navigator.maxTouchPoints && navigator.maxTouchPoints > 0)
|| /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
);
const AUDIO_BUFFERING = MOBILE_AUDIO ? 2048 : 1024;
const SAMPLE_COUNT = MOBILE_AUDIO ? 16 * 1024 : 8 * 1024;
const SAMPLE_MASK = SAMPLE_COUNT - 1;
const samplesL = new Float32Array(SAMPLE_COUNT);
const samplesR = new Float32Array(SAMPLE_COUNT);
let writeCursor = 0;
let readCursor = 0;
let audioAvailable = 0;
let lastOutputL = 0;
let lastOutputR = 0;
let audioCtx = null;
let scriptProcessor = null;
let audioMuted = false;
function resetAudioBuffer() {
writeCursor = 0;
readCursor = 0;
audioAvailable = 0;
lastOutputL = 0;
lastOutputR = 0;
samplesL.fill(0);
samplesR.fill(0);
}
function initAudio() {
if (audioCtx) return;
try {
const Ctor = window.AudioContext || window.webkitAudioContext;
if (!Ctor) return;
audioCtx = new Ctor({ sampleRate: 44100, latencyHint: MOBILE_AUDIO ? 'balanced' : 'interactive' });
scriptProcessor = audioCtx.createScriptProcessor(AUDIO_BUFFERING, 0, 2);
scriptProcessor.onaudioprocess = function (e) {
const dstL = e.outputBuffer.getChannelData(0);
const dstR = e.outputBuffer.getChannelData(1);
if (audioMuted) { dstL.fill(0); dstR.fill(0); return; }
for (let i = 0; i < AUDIO_BUFFERING; i++) {
if (audioAvailable > 0) {
lastOutputL = Math.max(-0.82, Math.min(0.82, samplesL[readCursor] * 0.82));
lastOutputR = Math.max(-0.82, Math.min(0.82, samplesR[readCursor] * 0.82));
dstL[i] = lastOutputL;
dstR[i] = lastOutputR;
readCursor = (readCursor + 1) & SAMPLE_MASK;
audioAvailable--;
} else {
lastOutputL *= 0.985;
lastOutputR *= 0.985;
dstL[i] = Math.abs(lastOutputL) < 0.0001 ? 0 : lastOutputL;
dstR[i] = Math.abs(lastOutputR) < 0.0001 ? 0 : lastOutputR;
}
}
};
scriptProcessor.connect(audioCtx.destination);
} catch (e) {
console.log('Web Audio API is not supported');
}
}
function onAudioSample(left, right) {
if (audioAvailable >= SAMPLE_COUNT) {
readCursor = (readCursor + 1) & SAMPLE_MASK;
audioAvailable--;
}
samplesL[writeCursor] = left;
samplesR[writeCursor] = right;
writeCursor = (writeCursor + 1) & SAMPLE_MASK;
audioAvailable++;
}
function prepareMapper15Rom(binary) {
const bytes = new Uint8Array(binary.length);
for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i) & 0xff;
bytes[6] = (bytes[6] & 0x0f) | 0x20;
let patched = '';
const step = 8192;
for (let i = 0; i < bytes.length; i += step) {
patched += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + step, bytes.length)));
}
return patched;
}
function prepareCustomMapperRom(binary) {
const bytes = new Uint8Array(binary.length);
for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i) & 0xff;
bytes[6] &= 0x0f;
bytes[7] &= 0x0f;
let patched = '';
const step = 8192;
for (let i = 0; i < bytes.length; i += step) {
patched += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + step, bytes.length)));
}
return patched;
}
function installMapper15(initializeBanks) {
const mapper = nes.mmap;
const originalWrite = mapper.write.bind(mapper);
mapper.write = function (address, value) {
if (address < 0x8000) {
originalWrite(address, value);
return;
}
const mode = address & 0x03;
const prg16 = value & 0x3f;
const base8 = prg16 * 2;
if (mode === 0) {
// NROM-256: bit 0 comes from CPU A14, so select an aligned 32 KiB pair.
const aligned = (prg16 & 0x3e) * 2;
mapper.load8kRomBank(aligned, 0x8000);
mapper.load8kRomBank(aligned + 1, 0xa000);
mapper.load8kRomBank(aligned + 2, 0xc000);
mapper.load8kRomBank(aligned + 3, 0xe000);
} else if (mode === 1) {
// UNROM: switch the lower 16 KiB and keep the last bank of its 128 KiB block fixed.
const fixed8 = ((prg16 & 0x38) | 0x07) * 2;
mapper.load8kRomBank(base8, 0x8000);
mapper.load8kRomBank(base8 + 1, 0xa000);
mapper.load8kRomBank(fixed8, 0xc000);
mapper.load8kRomBank(fixed8 + 1, 0xe000);
} else if (mode === 2) {
// NROM-64: bit 7 supplies PRG A13; mirror one 8 KiB bank four times.
const selected = base8 + ((value >> 7) & 1);
mapper.load8kRomBank(selected, 0x8000);
mapper.load8kRomBank(selected, 0xa000);
mapper.load8kRomBank(selected, 0xc000);
mapper.load8kRomBank(selected, 0xe000);
} else {
// NROM-128: mirror the selected 16 KiB bank into both halves.
mapper.load8kRomBank(base8, 0x8000);
mapper.load8kRomBank(base8 + 1, 0xa000);
mapper.load8kRomBank(base8, 0xc000);
mapper.load8kRomBank(base8 + 1, 0xe000);
}
nes.ppu.setMirroring((value & 0x40) ? nes.rom.HORIZONTAL_MIRRORING : nes.rom.VERTICAL_MIRRORING);
};
if (!initializeBanks) return;
mapper.load8kRomBank(0, 0x8000);
mapper.load8kRomBank(1, 0xa000);
mapper.load8kRomBank(2, 0xc000);
mapper.load8kRomBank(3, 0xe000);
nes.cpu.requestIrq(nes.cpu.IRQ_RESET);
}
function installMapper85(initializeBanks, restoredState) {
const mapper = nes.mmap;
const originalWrite = mapper.write.bind(mapper);
const state = mapper.__mapper85 || {
irqLatch: 0,
irqCounter: 0,
irqEnabled: false,
irqEnableAfterAck: false,
// 1058 uses 128 KiB of banked CHR RAM instead of CHR ROM. jsnes' stock
// load1kVromBank() is a no-op when the ROM has no CHR payload, so keep the
// cartridge RAM here and explicitly map its eight visible 1 KiB windows.
chrRam: new Uint8Array(128 * 1024),
// Real VRC7 hardware resets all eight CHR registers to page 0. The game
// uploads its first character set before assigning the later windows.
chrSlots: [0, 0, 0, 0, 0, 0, 0, 0]
};
if (restoredState) {
state.irqLatch = restoredState.irqLatch & 0xff;
state.irqCounter = restoredState.irqCounter & 0xff;
state.irqEnabled = !!restoredState.irqEnabled;
state.irqEnableAfterAck = !!restoredState.irqEnableAfterAck;
if (Array.isArray(restoredState.chrRam) && restoredState.chrRam.length === 128 * 1024) state.chrRam = Uint8Array.from(restoredState.chrRam);
if (Array.isArray(restoredState.chrSlots) && restoredState.chrSlots.length === 8) state.chrSlots = restoredState.chrSlots.slice();
}
if (!(state.chrRam instanceof Uint8Array) || state.chrRam.length !== 128 * 1024) {
state.chrRam = new Uint8Array(128 * 1024);
}
if (!Array.isArray(state.chrSlots) || state.chrSlots.length !== 8) state.chrSlots = [0, 0, 0, 0, 0, 0, 0, 0];
mapper.__mapper85 = state;
function saveChrSlot(address) {
const slot = (address >> 10) & 7;
const bank = state.chrSlots[slot] & 0x7f;
state.chrRam.set(nes.ppu.vramMem.subarray(slot * 0x400, slot * 0x400 + 0x400), bank * 0x400);
}
function rebuildChrSlot(slot) {
const bank = state.chrSlots[slot] & 0x7f;
const source = bank * 0x400;
const tileBase = slot * 64;
for (let tile = 0; tile < 64; tile++) {
const tileOffset = source + tile * 16;
const decoded = nes.ppu.ptTile[tileBase + tile];
for (let row = 0; row < 8; row++) decoded.setScanline(row, state.chrRam[tileOffset + row], state.chrRam[tileOffset + row + 8]);
}
}
function rebuildChrTile(slot, tile) {
const bank = state.chrSlots[slot] & 0x7f;
const source = bank * 0x400 + tile * 16;
const decoded = nes.ppu.ptTile[slot * 64 + tile];
for (let row = 0; row < 8; row++) decoded.setScanline(row, state.chrRam[source + row], state.chrRam[source + row + 8]);
}
function load1kChrBank(bank, address, preserveCurrent) {
nes.ppu.triggerRendering();
const slot = (address >> 10) & 7;
// Writes are mirrored into chrRam immediately below. Avoid copying an older
// duplicate window back over the shared bank when the same bank is visible in
// more than one PPU slot (a pattern this hack uses for animated characters).
state.chrSlots[slot] = bank & 0x7f;
const source = state.chrSlots[slot] * 0x400;
nes.ppu.vramMem.set(state.chrRam.subarray(source, source + 0x400), slot * 0x400);
rebuildChrSlot(slot);
}
if (!nes.ppu.__mapper85ChrWrite) {
const originalWriteMem = nes.ppu.writeMem.bind(nes.ppu);
nes.ppu.writeMem = function (address, value) {
originalWriteMem(address, value);
if (address < 0x2000) {
const sourceSlot = (address >> 10) & 7;
const offset = address & 0x3ff;
const bank = state.chrSlots[sourceSlot] & 0x7f;
state.chrRam[bank * 0x400 + offset] = value & 0xff;
// Keep every simultaneously mapped view of this bank coherent. Without this,
// sprites can use stale tiles even though the background bank looks correct.
for (let slot = 0; slot < 8; slot++) {
if (slot === sourceSlot || (state.chrSlots[slot] & 0x7f) !== bank) continue;
nes.ppu.vramMem[slot * 0x400 + offset] = value & 0xff;
rebuildChrTile(slot, offset >> 4);
}
}
};
nes.ppu.__mapper85ChrWrite = true;
}
mapper.write = function (address, value) {
if (address < 0x8000) {
originalWrite(address, value);
return;
}
// NES 2.0 submapper 2 (VRC7a) decodes A4 and ignores A3/A5 for
// banking registers. Normalizing the address is important for hacks that
// write through mirrored register addresses.
const register = (address & 0xf000) | (address & 0x0010);
if (register === 0x8000) mapper.load8kRomBank(value & 0x3f, 0x8000);
else if (register === 0x8010) mapper.load8kRomBank(value & 0x3f, 0xa000);
else if (register === 0x9000) mapper.load8kRomBank(value & 0x3f, 0xc000);
else if (register === 0xa000) load1kChrBank(value, 0x0000);
else if (register === 0xa010) load1kChrBank(value, 0x0400);
else if (register === 0xb000) load1kChrBank(value, 0x0800);
else if (register === 0xb010) load1kChrBank(value, 0x0c00);
else if (register === 0xc000) load1kChrBank(value, 0x1000);
else if (register === 0xc010) load1kChrBank(value, 0x1400);
else if (register === 0xd000) load1kChrBank(value, 0x1800);
else if (register === 0xd010) load1kChrBank(value, 0x1c00);
else if (register === 0xe000) {
const modes = [nes.rom.VERTICAL_MIRRORING, nes.rom.HORIZONTAL_MIRRORING, nes.rom.SINGLESCREEN_MIRRORING, nes.rom.SINGLESCREEN_MIRRORING2];
nes.ppu.setMirroring(modes[value & 0x03]);
} else if (register === 0xe010) state.irqLatch = value & 0xff;
else if (register === 0xf000) {
state.irqEnableAfterAck = !!(value & 0x01);
state.irqEnabled = !!(value & 0x02);
if (state.irqEnabled) state.irqCounter = state.irqLatch;
} else if (register === 0xf010) state.irqEnabled = state.irqEnableAfterAck;
// The VRC7 expansion audio registers are intentionally ignored. The game
// keeps its standard NES audio while banking and gameplay remain compatible.
};
mapper.clockIrqCounter = function () {
if (!state.irqEnabled) return;
if (state.irqCounter === 0xff) {
state.irqCounter = state.irqLatch;
nes.cpu.requestIrq(nes.cpu.IRQ_NORMAL);
} else state.irqCounter = (state.irqCounter + 1) & 0xff;
};
const originalToJSON = mapper.toJSON.bind(mapper);
mapper.toJSON = function () {
const json = originalToJSON();
json.mapper85 = {
irqLatch: state.irqLatch,
irqCounter: state.irqCounter,
irqEnabled: state.irqEnabled,
irqEnableAfterAck: state.irqEnableAfterAck,
chrSlots: state.chrSlots.slice(),
chrRam: Array.from(state.chrRam)
};
return json;
};
if (restoredState) {
for (let slot = 0; slot < 8; slot++) load1kChrBank(state.chrSlots[slot], slot * 0x400, false);
}
if (!initializeBanks) return;
const lastBank = Math.max(0, nes.rom.romCount * 2 - 1);
mapper.load8kRomBank(0, 0x8000);
mapper.load8kRomBank(1, 0xa000);
mapper.load8kRomBank(2, 0xc000);
mapper.load8kRomBank(lastBank, 0xe000);
for (let slot = 0; slot < 8; slot++) load1kChrBank(0, slot * 0x400, false);
nes.cpu.requestIrq(nes.cpu.IRQ_RESET);
}
const BUTTONS = {
a: 'BUTTON_A', b: 'BUTTON_B', select: 'BUTTON_SELECT', start: 'BUTTON_START',
up: 'BUTTON_UP', down: 'BUTTON_DOWN', left: 'BUTTON_LEFT', right: 'BUTTON_RIGHT'
};
function applyRawCheats() {
if (!nes || !nes.cpu || !rawCheats.length) return;
rawCheats.forEach(cheat => nes.cpu.write(cheat.address, cheat.value));
}
window.GGEMU_CORE = {
id: 'nes',
name: 'NES',
pad: {
actions: [{ id: 'b', label: 'B' }, { id: 'a', label: 'A' }],
capsules: [{ id: 'select', label: 'SELECT' }, { id: 'start', label: 'START' }]
},
video: function () { return { w: WIDTH, h: HEIGHT }; },
source: function () { return offscreen; },
boot: function (romData, api) {
activeGameId = String(api.gameId || 'super_mario_bros_world').replace(/[^a-z0-9_-]/gi, '_');
stateKey = 'nes_save_state_' + activeGameId;
const previousNes = nes;
const previousReady = ready;
const previousMapper = activeMapper;
ready = false;
paused = false;
resetAudioBuffer();
try {
const bytes = typeof romData === 'string'
? Uint8Array.from(window.atob(romData), char => char.charCodeAt(0))
: (romData instanceof Uint8Array ? romData : new Uint8Array(romData));
if (bytes.length < 16 || bytes[0] !== 0x4e || bytes[1] !== 0x45 || bytes[2] !== 0x53 || bytes[3] !== 0x1a) throw new Error('无效的NES文件头');
const trainerSize = (bytes[6] & 0x04) ? 512 : 0;
const expectedSize = 16 + trainerSize + bytes[4] * 16384 + bytes[5] * 8192;
if (bytes.length < expectedSize) throw new Error('ROM文件不完整');
let binary = '';
const chunkSize = 0x8000;
for (let offset = 0; offset < bytes.length; offset += chunkSize) {
binary += String.fromCharCode.apply(null, bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
}
const mapper = ((binary.charCodeAt(6) >> 4) | (binary.charCodeAt(7) & 0xf0));
if (mapper !== 0 && mapper !== 4 && mapper !== 5 && mapper !== 15 && mapper !== 66 && mapper !== 85) throw new Error('暂不支持Mapper ' + mapper);
initAudio();
nes = new window.jsnes.NES({ onFrame: onFrame, onAudioSample: onAudioSample, sampleRate: audioCtx ? audioCtx.sampleRate : 48000 });
nes.loadROM(mapper === 15 ? prepareMapper15Rom(binary) : mapper === 85 ? prepareCustomMapperRom(binary) : binary);
activeMapper = mapper;
if (mapper === 15) installMapper15(true);
if (mapper === 85) installMapper85(true);
} catch (e) {
nes = previousNes;
ready = previousReady;
activeMapper = previousMapper;
api.toast('ROM 解析失败');
console.error(e);
throw e;
}
ready = true;
if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
api.onReady();
return true;
},
tick: function () {
if (!ready || paused || document.hidden) return;
for (let step = 0; step < speedMultiplier; step++) { nes.frame(); applyRawCheats(); }
},
setZapper: function (x, y, pressed) {
if (!nes || activeGameId !== 'duck-hunt') return false;
nes.zapperMove(x, y);
if (pressed) nes.zapperFireDown(); else nes.zapperFireUp();
return true;
},
isZapperGame: function () { return activeGameId === 'duck-hunt'; },
setSpeed: function (value) { speedMultiplier = value === 4 ? 4 : value === 2 ? 2 : 1; },
setPaused: function (value) {
paused = !!value;
resetAudioBuffer();
if (paused && audioCtx && audioCtx.state === 'running') audioCtx.suspend().catch(() => {});
if (!paused && audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
},
setMuted: function (value) {
audioMuted = !!value;
resetAudioBuffer();
},
setButton: function (id, pressed) {
if (!nes) return;
const name = BUTTONS[id];
if (!name) return;
const code = window.jsnes.Controller[name];
if (pressed) nes.buttonDown(1, code); else nes.buttonUp(1, code);
},
setCheatCodes: function (codes) {
if (!nes || !nes.gameGenie) return 0;
nes.gameGenie.removeAllCodes();
rawCheats = [];
let count = 0;
String(codes || '').toUpperCase().split(/[\s,;]+/).forEach(rawCode => {
const code = rawCode.trim();
if (!code) return;
let rawMatch = code.match(/^(?:0X)?([0-9A-F]{1,4})[:=\-\/](?:0X)?([0-9A-F]{1,2})$/);
if (rawMatch) {
rawCheats.push({ address: parseInt(rawMatch[1], 16), value: parseInt(rawMatch[2], 16) });
count += 1;
return;
}
const compactCode = code.replace(/[^0-9A-F]/g, '');
const gameSharkMatch = /^01([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/.exec(compactCode);
if (gameSharkMatch) {
rawCheats.push({ address: parseInt(gameSharkMatch[3] + gameSharkMatch[2], 16), value: parseInt(gameSharkMatch[1], 16) });
count += 1;
return;
}
rawMatch = /^(?:00)?([0-9A-F]{4})([0-9A-F]{2})$/.exec(compactCode);
if (rawMatch) {
rawCheats.push({ address: parseInt(rawMatch[1], 16), value: parseInt(rawMatch[2], 16) });
count += 1;
return;
}
const gameGenieCode = code.replace(/-/g, '');
try { nes.gameGenie.addCode(gameGenieCode); count += 1; } catch (error) {}
});
nes.gameGenie.setEnabled(count > rawCheats.length);
applyRawCheats();
return count;
},
clearCheats: function () {
if (!nes || !nes.gameGenie) return;
nes.gameGenie.removeAllCodes();
nes.gameGenie.setEnabled(false);
rawCheats = [];
},
readMemory: function (address) {
if (!nes || !nes.cpu) return null;
return nes.cpu.load(Number(address) & 0xffff);
},
activateAudio: function () {
initAudio();
if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
},
resumeAudio: function () {
if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
},
saveState: async function () {
if (!nes) return;
try {
const state = nes.toJSON();
await writeState(state);
let cloudSaved = false;
try {
const payload = await encodeCloudState(state);
const response = await fetch('/api/fc-save', {
method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ gameId: activeGameId, payload: payload })
});
cloudSaved = response.ok;
} catch (error) {
console.warn('Unable to save FC cloud state', error);
}
window.GGEMU_TOAST(cloudSaved ? '存档成功，已同步玩家账号！' : '本机存档成功！');
} catch (e) {
window.GGEMU_TOAST('存档失败：' + e.message);
}
},
loadState: async function (options) {
if (!nes) return;
if (!options || options.userInitiated !== true) return false;
try {
let state = null;
let cloudLoaded = false;
try {
const response = await fetch('/api/fc-save?gameId=' + encodeURIComponent(activeGameId), { credentials: 'same-origin', cache: 'no-store' });
if (response.ok) {
const data = await response.json();
if (data && data.payload) {
try {
state = await decodeCloudState(data.payload);
cloudLoaded = true;
} catch (primaryError) {
console.warn('Primary FC cloud state is invalid, trying backup', primaryError);
if (data.backup) { state = await decodeCloudState(data.backup); cloudLoaded = true; }
}
}
}
} catch (error) {
console.warn('Unable to load FC cloud state', error);
}
if (!state) state = await readState();
if (!state) {
const legacyState = localStorage.getItem(stateKey);
if (legacyState) {
state = JSON.parse(legacyState);
await writeState(state);
try { localStorage.removeItem(stateKey); } catch (error) {}
}
}
if (!state) { window.GGEMU_TOAST('没有找到存档记录！'); return; }
const mapper85State = activeMapper === 85 && state.mmap ? state.mmap.mapper85 : null;
nes.fromJSON(state);
// fromJSON rebuilds jsnes' stock mapper. Reattach Mapper 15 without
// replacing the restored PRG banks, otherwise this cartridge may crash later.
if (activeMapper === 15) installMapper15(false);
if (activeMapper === 85) installMapper85(false, mapper85State);
if (cloudLoaded) {
try { await writeState(state); } catch (error) {}
}
window.GGEMU_TOAST(cloudLoaded ? '会员云存档读取成功！' : '本机存档读取成功！');
} catch (e) {
window.GGEMU_TOAST('读档失败：' + e.message);
}
},
connectRecordingAudio: function () {
if (!audioCtx || !scriptProcessor) return null;
const dest = audioCtx.createMediaStreamDestination();
scriptProcessor.connect(dest);
const tracks = dest.stream.getAudioTracks();
return tracks.length ? tracks[0] : null;
}
};
})();
