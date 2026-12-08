(async function () {
'use strict';
const core = window.GGEMU_CORE;
const CONFIG = window.GGEMU_CONFIG || {};
const mainCanvas = document.getElementById('main-canvas');
const mainCtx = mainCanvas.getContext('2d');
let soundEnabled = true;
let showAbButton = false;
let rapidFireLevel = 0;
let hapticsEnabled = true;
let buttonSoundEnabled = true;
const RAPID_FIRE_INTERVALS = [0, 120, 85, 55];
let videoFilterEnabled = true;
let memberFeatureUnlocked = false;
function currentShareUnlockKey() { return 'ucg999-fc-feature-share:' + currentGameId; }
function hasSharedCurrentGame() {
try { return localStorage.getItem(currentShareUnlockKey()) === '1'; } catch (error) { return false; }
}
function isTrialGame() { return currentGameId === 'super-mario-bros-world'; }
function canUseSaveFeatures() { return isTrialGame() || memberFeatureUnlocked || hasSharedCurrentGame(); }
function requireSaveFeatureAccess() {
if (canUseSaveFeatures()) return true;
showToast('登录账号或分享当前游戏后可使用存读档');
try { window.parent.postMessage({ type: 'fc-member-login-request' }, window.location.origin); } catch (error) {}
return false;
}
function requireMemberFeatureAccess() {
if (isTrialGame() || memberFeatureUnlocked) return true;
showToast('请先登录玩家账号后使用');
try { window.parent.postMessage({ type: 'fc-member-login-request' }, window.location.origin); } catch (error) {}
return false;
}
function markCurrentGameShared() {
try { localStorage.setItem(currentShareUnlockKey(), '1'); } catch (error) {}
showToast('分享完成，当前游戏存读档已解锁');
}
window.addEventListener('message', function (event) {
if (event.origin !== window.location.origin || event.data?.type !== 'fc-member-status') return;
memberFeatureUnlocked = Boolean(event.data.loggedIn);
});
try { window.parent.postMessage({ type: 'fc-member-status-request' }, window.location.origin); } catch (error) {}
const FC_VIDEO_FILTER = 'ggemu-crt';
mainCanvas.dataset.videoFilter = FC_VIDEO_FILTER;
const drawGgemuCrt = window.createGgemuCrt(mainCtx);
let rumbleTimer = 0;
let rumblePhase = false;
function vibrate(duration) {
try {
if (navigator.vibrate) navigator.vibrate(duration);
} catch (error) {}
}
window.GGEMU_RUMBLE = function (active) {
if (rumbleTimer) {
clearInterval(rumbleTimer);
rumbleTimer = 0;
}
if (!active) {
mainCanvas.style.transform = '';
vibrate(0);
return;
}
rumblePhase = false;
vibrate(28);
rumbleTimer = setInterval(function () {
rumblePhase = !rumblePhase;
mainCanvas.style.transform = rumblePhase ? 'translate(2px, -1px)' : 'translate(-1px, 1px)';
vibrate(28);
}, 80);
};
document.addEventListener('visibilitychange', function () {
if (document.hidden) window.GGEMU_RUMBLE(false);
});
if (!core) {
alert('内核适配器未加载 (window.GGEMU_CORE)');
return;
}
const ACTIONS = core.pad.actions || [];
const CAPSULES = core.pad.capsules || [];
const DIRECTIONS = ['up', 'down', 'left', 'right'];
const ACTION_IDS = ACTIONS.map(b => b.id);
const uiState = {};
DIRECTIONS.concat(ACTION_IDS, ['ab'], CAPSULES.map(b => b.id)).forEach(k => { uiState[k] = false; });
const hitboxes = {};
let layoutKey = '';
let animationFrameId = 0;
let animationRunning = false;
const FC_FRAME_INTERVAL = 1000 / 60.0988;
const MAX_FRAME_CATCH_UP = 3;
let lastAnimationTime = 0;
let frameAccumulator = 0;
const SLOGAN = CONFIG.slogan || '玩怀旧游戏上 ggemu.com';
function videoSize() {
const v = core.video ? core.video() : null;
return { w: (v && v.w) || 256, h: (v && v.h) || 240 };
}
function resize() {
if (document.body.classList.contains('cheat-open')) return;
const viewportWidth = Math.round(document.documentElement.clientWidth || window.innerWidth);
const viewportHeight = Math.round(document.documentElement.clientHeight || window.innerHeight);
document.documentElement.style.setProperty('--app-width', viewportWidth + 'px');
document.documentElement.style.setProperty('--app-height', viewportHeight + 'px');
mainCanvas.width = viewportWidth;
mainCanvas.height = viewportHeight;
mainCanvas.style.width = viewportWidth + 'px';
mainCanvas.style.height = viewportHeight + 'px';
layoutKey = '';
renderUI();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', function () { window.setTimeout(resize, 180); });
function calculateLayout() {
const w = mainCanvas.width;
const h = mainCanvas.height;
const vs = videoSize();
const gameY = 8;
const reservedControlsH = Math.max(210, Math.min(280, h * 0.38));
const maxGameH = Math.max(160, h - gameY - reservedControlsH);
const scale = Math.min(w / vs.w, maxGameH / vs.h);
const gameW = vs.w * scale;
const gameH = vs.h * scale;
const gameX = (w - gameW) / 2;
hitboxes.game = { x: gameX, y: gameY, w: gameW, h: gameH };
const controlsY = gameY + gameH;
const controlsH = h - controlsY;
hitboxes.controls = { y: controlsY, h: controlsH };
const cy = controlsY + controlsH * 0.5 - 40;
const dpadSize = Math.min(w * 0.35, 150, Math.max(78, controlsH - 150));
const dpadX = w * 0.25;
const btnSize = dpadSize / 3;
hitboxes.up = { x: dpadX - btnSize / 2, y: cy - dpadSize / 2, w: btnSize, h: btnSize };
hitboxes.down = { x: dpadX - btnSize / 2, y: cy + dpadSize / 2 - btnSize, w: btnSize, h: btnSize };
hitboxes.left = { x: dpadX - dpadSize / 2, y: cy - btnSize / 2, w: btnSize, h: btnSize };
hitboxes.right = { x: dpadX + dpadSize / 2 - btnSize, y: cy - btnSize / 2, w: btnSize, h: btnSize };
hitboxes.dpadCenter = { x: dpadX, y: cy, size: btnSize };
hitboxes.dpadZone = { x: dpadX, y: cy, r: dpadSize / 2 + 30 };
const n = ACTIONS.length;
const padZoneRight = dpadX + dpadSize / 2 + 30;
const clusterLeft = padZoneRight + 14;
const clusterRight = w - 12;
const clusterWidth = Math.max(clusterRight - clusterLeft, 60);
const widthFactor = (n - 1) * 1.64 + 2;
const r = Math.max(Math.min(btnSize * 0.72, clusterWidth / widthFactor), 14);
const sx = r * 1.64;
const sy = r * 1.21;
const clusterCx = (clusterLeft + clusterRight) / 2;
const hr = r + 12;
ACTIONS.forEach((btn, i) => {
const t = i - (n - 1) / 2;
hitboxes[btn.id] = { type: 'circle', x: clusterCx + t * sx + (btn.id === 'a' ? r * 0.45 : 0), y: cy - t * sy, r: r, hr: hr };
});
const aButton = hitboxes.a;
if (aButton) {
const abWidth = 66;
const abHeight = 34;
const abX = aButton.x - abWidth / 2;
const abY = controlsY + 18;
hitboxes.ab = {
type: 'rect', x: abX, y: abY, w: abWidth, h: abHeight,
hx: abX - 8, hy: abY - 7, hw: abWidth + 16, hh: abHeight + 14
};
}
const actionBottom = ACTIONS.reduce((bottom, btn) => {
const box = hitboxes[btn.id];
return Math.max(bottom, box ? box.y + box.r + 22 : 0);
}, 0);
const dpadBottom = cy + dpadSize / 2;
const toolbarTop = Math.min(h - 70, Math.max(actionBottom, dpadBottom) + 20);
document.documentElement.style.setProperty('--toolbar-top', Math.round(toolbarTop) + 'px');
const topActionY = cy - ((n - 1) / 2) * sy;
const m = CAPSULES.length;
const cbtnW = 50;
const cbtnH = 15;
const capsulePad = 8;
const capsuleGap = 20;
const rowTotal = m * cbtnW + (m - 1) * capsuleGap;
const capsuleRow = Math.min(
Math.max(cy - 120, controlsY + 34),
topActionY - hr - (cbtnH + capsulePad)
);
const cbtnY = Math.max(capsuleRow, controlsY + 30);
CAPSULES.forEach((btn, i) => {
const x = w / 2 - rowTotal / 2 + i * (cbtnW + capsuleGap);
hitboxes[btn.id] = {
type: 'rect', x: x, y: cbtnY, w: cbtnW, h: cbtnH,
hx: x - 10, hy: cbtnY - capsulePad, hw: cbtnW + 20, hh: cbtnH + capsulePad * 2
};
});
hitboxes.capsuleRowY = cbtnY;
}
window.__ggemuLayout = function () {
return { core: core.id, video: videoSize(), canvas: { w: mainCanvas.width, h: mainCanvas.height }, hitboxes: hitboxes };
};
function drawRoundRect(ctx, x, y, w, h, r) {
ctx.beginPath();
ctx.moveTo(x + r, y);
ctx.lineTo(x + w - r, y);
ctx.quadraticCurveTo(x + w, y, x + w, y + r);
ctx.lineTo(x + w, y + h - r);
ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
ctx.lineTo(x + r, y + h);
ctx.quadraticCurveTo(x, y + h, x, y + h - r);
ctx.lineTo(x, y + r);
ctx.quadraticCurveTo(x, y, x + r, y);
ctx.closePath();
}
function renderUI() {
const vs = videoSize();
const key = vs.w + 'x' + vs.h + '@' + mainCanvas.width + 'x' + mainCanvas.height + '#' + ACTIONS.length;
if (key !== layoutKey) {
layoutKey = key;
calculateLayout();
}
const bg = mainCtx.createLinearGradient(0, 0, 0, mainCanvas.height);
bg.addColorStop(0, '#d9d9dc');
bg.addColorStop(1, '#b9b9be');
mainCtx.fillStyle = bg;
mainCtx.fillRect(0, 0, mainCanvas.width, mainCanvas.height);
const caseX = 8;
const caseY = 24;
const caseW = mainCanvas.width - 16;
const caseH = mainCanvas.height - 32;
const shell = mainCtx.createLinearGradient(caseX, caseY, caseX + caseW, caseY + caseH);
shell.addColorStop(0, 'rgba(242, 242, 244, 0.86)');
shell.addColorStop(0.5, 'rgba(211, 211, 215, 0.82)');
shell.addColorStop(1, 'rgba(171, 171, 178, 0.88)');
mainCtx.fillStyle = shell;
drawRoundRect(mainCtx, caseX, caseY, caseW, caseH, 28);
mainCtx.fill();
mainCtx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
mainCtx.lineWidth = 2;
mainCtx.stroke();
mainCtx.fillStyle = 'rgba(255, 255, 255, 0.1)';
drawRoundRect(mainCtx, caseX + 8, caseY + 8, caseW - 16, 8, 4);
mainCtx.fill();
const src = core.source ? core.source() : null;
if (hitboxes.game && src) {
mainCtx.fillStyle = 'rgba(8, 38, 41, 0.95)';
drawRoundRect(mainCtx, hitboxes.game.x - 11, hitboxes.game.y - 11, hitboxes.game.w + 22, hitboxes.game.h + 22, 13);
mainCtx.fill();
mainCtx.strokeStyle = 'rgba(215, 215, 220, 0.72)';
mainCtx.lineWidth = 2;
mainCtx.stroke();
mainCtx.imageSmoothingEnabled = false;
mainCtx.filter = 'contrast(1.04) saturate(1.06) brightness(1.01)';
mainCtx.drawImage(src, hitboxes.game.x, hitboxes.game.y, hitboxes.game.w, hitboxes.game.h);
mainCtx.filter = 'none';
mainCtx.imageSmoothingEnabled = true;
if (videoFilterEnabled) drawGgemuCrt(hitboxes.game.x, hitboxes.game.y, hitboxes.game.w, hitboxes.game.h);
}
mainCtx.fillStyle = 'rgba(95, 95, 102, 0.12)';
if (hitboxes.controls) {
mainCtx.fillRect(0, hitboxes.controls.y, mainCanvas.width, hitboxes.controls.h);
} else {
mainCtx.fillRect(0, mainCanvas.height * 0.5, mainCanvas.width, mainCanvas.height * 0.5);
}
const drawDRect = (hb, active) => {
if (!hb) return;
mainCtx.save();
if (active) { mainCtx.shadowColor = 'rgba(255,255,255,.4)'; mainCtx.shadowBlur = 9; mainCtx.translate(0, 2); }
mainCtx.fillStyle = active ? 'rgba(55, 55, 60, 0.98)' : 'rgba(18, 18, 21, 0.94)';
drawRoundRect(mainCtx, hb.x, hb.y, hb.w, hb.h, 5);
mainCtx.fill();
mainCtx.strokeStyle = 'rgba(118, 118, 124, 0.72)';
mainCtx.lineWidth = 1;
mainCtx.stroke();
mainCtx.restore();
};
const drawDpadArrow = (hb, direction, active) => {
if (!hb) return;
const cx = hb.x + hb.w / 2;
const cy = hb.y + hb.h / 2;
const s = Math.min(hb.w, hb.h) * 0.23;
mainCtx.beginPath();
if (direction === 'up') {
mainCtx.moveTo(cx, cy - s);
mainCtx.lineTo(cx - s, cy + s * 0.7);
mainCtx.lineTo(cx + s, cy + s * 0.7);
} else if (direction === 'down') {
mainCtx.moveTo(cx, cy + s);
mainCtx.lineTo(cx - s, cy - s * 0.7);
mainCtx.lineTo(cx + s, cy - s * 0.7);
} else if (direction === 'left') {
mainCtx.moveTo(cx - s, cy);
mainCtx.lineTo(cx + s * 0.7, cy - s);
mainCtx.lineTo(cx + s * 0.7, cy + s);
} else {
mainCtx.moveTo(cx + s, cy);
mainCtx.lineTo(cx - s * 0.7, cy - s);
mainCtx.lineTo(cx - s * 0.7, cy + s);
}
mainCtx.closePath();
mainCtx.fillStyle = active ? 'rgba(255, 230, 236, 0.18)' : 'rgba(255, 255, 255, 0)';
mainCtx.fill();
mainCtx.strokeStyle = active ? 'rgba(255, 255, 255, 0.96)' : 'rgba(190, 190, 195, 0.78)';
mainCtx.lineWidth = 1.5;
mainCtx.stroke();
};
drawDRect(hitboxes.up, uiState.up);
drawDRect(hitboxes.down, uiState.down);
drawDRect(hitboxes.left, uiState.left);
drawDRect(hitboxes.right, uiState.right);
if (hitboxes.dpadCenter) {
const c = hitboxes.dpadCenter;
mainCtx.fillStyle = 'rgba(15, 15, 18, 0.96)';
mainCtx.fillRect(c.x - c.size / 2, c.y - c.size / 2, c.size, c.size);
}
drawDpadArrow(hitboxes.up, 'up', uiState.up);
drawDpadArrow(hitboxes.down, 'down', uiState.down);
drawDpadArrow(hitboxes.left, 'left', uiState.left);
drawDpadArrow(hitboxes.right, 'right', uiState.right);
const drawCircle = (hb, active, text) => {
if (!hb) return;
mainCtx.save();
if (active) { mainCtx.shadowColor = 'rgba(255,75,55,.58)'; mainCtx.shadowBlur = 12; }
if (!active) {
mainCtx.fillStyle = 'rgba(112, 0, 0, 0.96)';
mainCtx.beginPath(); mainCtx.arc(hb.x, hb.y + 4, hb.r, 0, Math.PI * 2); mainCtx.fill();
}
mainCtx.fillStyle = active ? 'rgba(255, 52, 40, 0.99)' : 'rgba(218, 18, 18, 0.98)';
mainCtx.beginPath(); mainCtx.arc(hb.x, hb.y + (active ? 4 : 0), hb.r, 0, Math.PI * 2); mainCtx.fill();
mainCtx.strokeStyle = 'rgba(255, 128, 92, 0.9)';
mainCtx.lineWidth = 2;
mainCtx.stroke();
mainCtx.restore();
mainCtx.fillStyle = '#111114';
mainCtx.font = '14px sans-serif';
mainCtx.textAlign = 'center';
mainCtx.textBaseline = 'middle';
mainCtx.fillText(text, hb.x, hb.y + hb.r + 20);
};
ACTIONS.forEach(btn => drawCircle(hitboxes[btn.id], uiState[btn.id], btn.label));
const drawCapsule = (hb, active, text) => {
if (!hb) return;
mainCtx.save();
if (active) { mainCtx.shadowColor = 'rgba(255,255,255,.45)'; mainCtx.shadowBlur = 8; mainCtx.translate(0, 2); }
mainCtx.fillStyle = active ? 'rgba(96, 96, 103, 0.52)' : 'rgba(118, 118, 124, 0.28)';
drawRoundRect(mainCtx, hb.x, hb.y, hb.w, hb.h, hb.h / 2);
mainCtx.fill();
mainCtx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
mainCtx.lineWidth = 1;
mainCtx.stroke();
mainCtx.restore();
mainCtx.fillStyle = '#333338';
mainCtx.font = '12px sans-serif';
mainCtx.textAlign = 'center';
mainCtx.textBaseline = 'middle';
mainCtx.fillText(text, hb.x + hb.w / 2, hb.y + hb.h + 15);
};
CAPSULES.forEach(btn => drawCapsule(hitboxes[btn.id], uiState[btn.id], btn.label));
if (showAbButton && hitboxes.ab) {
const combo = hitboxes.ab;
mainCtx.fillStyle = uiState.ab ? 'rgba(96, 96, 103, 0.58)' : 'rgba(178, 178, 184, 0.72)';
drawRoundRect(mainCtx, combo.x, combo.y, combo.w, combo.h, combo.h / 2);
mainCtx.fill();
mainCtx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
mainCtx.lineWidth = 1.5;
mainCtx.stroke();
mainCtx.fillStyle = '#4b4b52';
mainCtx.font = '400 14px sans-serif';
mainCtx.textAlign = 'center';
mainCtx.textBaseline = 'middle';
mainCtx.fillText('AB', combo.x + combo.w / 2, combo.y + combo.h / 2);
}
if (hitboxes.capsuleRowY !== undefined) {
mainCtx.fillStyle = 'rgba(17, 17, 20, 0.92)';
mainCtx.font = '12px sans-serif';
mainCtx.textAlign = 'center';
mainCtx.fillText(SLOGAN, mainCanvas.width / 2, hitboxes.capsuleRowY - 15);
}
}
function pointInRect(x, y, hb) {
if (!hb) return false;
const bx = hb.hx !== undefined ? hb.hx : hb.x;
const by = hb.hy !== undefined ? hb.hy : hb.y;
const bw = hb.hw !== undefined ? hb.hw : hb.w;
const bh = hb.hh !== undefined ? hb.hh : hb.h;
return x >= bx && x <= bx + bw && y >= by && y <= by + bh;
}
function pointInExpandedRect(x, y, hb, padding) {
if (!hb) return false;
const bx = hb.hx !== undefined ? hb.hx : hb.x;
const by = hb.hy !== undefined ? hb.hy : hb.y;
const bw = hb.hw !== undefined ? hb.hw : hb.w;
const bh = hb.hh !== undefined ? hb.hh : hb.h;
return x >= bx - padding && x <= bx + bw + padding && y >= by - padding && y <= by + bh + padding;
}
function hitTest(x, y) {
const hits = [];
if (hitboxes.dpadZone) {
const z = hitboxes.dpadZone;
const dx = x - z.x;
const dy = y - z.y;
const distance = Math.sqrt(dx * dx + dy * dy);
if (distance <= z.r * 1.1 && distance >= z.r * 0.14) {
const ax = Math.abs(dx);
const ay = Math.abs(dy);
const diagonalRatio = 1.38;
if (ax > ay * diagonalRatio) hits.push(dx > 0 ? 'right' : 'left');
else if (ay > ax * diagonalRatio) hits.push(dy > 0 ? 'down' : 'up');
else {
hits.push(dx > 0 ? 'right' : 'left');
hits.push(dy > 0 ? 'down' : 'up');
}
}
}
let nearest = null;
let nearestDist = Infinity;
for (let i = 0; i < ACTION_IDS.length; i++) {
const hb = hitboxes[ACTION_IDS[i]];
if (!hb) continue;
const dx = x - hb.x;
const dy = y - hb.y;
const d = dx * dx + dy * dy;
const expandedRadius = hb.hr * 1.16;
if (d <= expandedRadius * expandedRadius && d < nearestDist) {
nearestDist = d;
nearest = ACTION_IDS[i];
}
}
if (nearest) hits.push(nearest);
CAPSULES.forEach(btn => {
if (pointInExpandedRect(x, y, hitboxes[btn.id], 9)) hits.push(btn.id);
});
if (showAbButton && pointInExpandedRect(x, y, hitboxes.ab, 9)) hits.push('ab');
return hits;
}
function activateAudio() {
if (core.activateAudio) {
try { core.activateAudio(); } catch (e) { console.error(e); }
}
}
function bindControls() {
const zapperPointers = new Set();
function zapperPoint(event) {
if (!hitboxes.game) return null;
const rect = mainCanvas.getBoundingClientRect();
const game = hitboxes.game;
const x = ((event.clientX - rect.left) * mainCanvas.width / rect.width - game.x) / game.w;
const y = ((event.clientY - rect.top) * mainCanvas.height / rect.height - game.y) / game.h;
if (x < 0 || x > 1 || y < 0 || y > 1) return null;
return { x: Math.min(255, Math.floor(x * 256)), y: Math.min(239, Math.floor(y * 240)) };
}
function aimZapper(event) {
if (!core.isZapperGame || !core.isZapperGame() || !core.setZapper) return;
const point = zapperPoint(event);
const active = zapperPointers.has(event.pointerId);
if (event.type === 'pointerdown') {
if (!point) return;
zapperPointers.add(event.pointerId);
try { mainCanvas.setPointerCapture(event.pointerId); } catch (error) {}
core.setZapper(point.x, point.y, true);
} else if (event.type === 'pointermove' && active) {
core.setZapper(point ? point.x : -1, point ? point.y : -1, true);
} else if ((event.type === 'pointerup' || event.type === 'pointercancel' || event.type === 'lostpointercapture') && active) {
zapperPointers.delete(event.pointerId);
core.setZapper(point ? point.x : -1, point ? point.y : -1, false);
}
if (!point && !active) return;
event.preventDefault();
event.stopImmediatePropagation();
}
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) mainCanvas.addEventListener(type, aimZapper, { capture: true, passive: false });
window.GGEMU_CONTROLLER = window.UCG_CONTROLLER_INPUT.bind({
canvas: mainCanvas,
hitTest: hitTest,
uiState: uiState,
setButton: (button, pressed) => core.setButton(button, pressed),
render: renderUI,
activateAudio: activateAudio,
haptics: window.UCG_CONTROLLER_HAPTICS,
sound: window.UCG_CONTROLLER_SOUND,
getHapticsEnabled: () => hapticsEnabled,
getSoundEnabled: () => buttonSoundEnabled,
getRapidFireInterval: () => RAPID_FIRE_INTERVALS[rapidFireLevel]
});
document.addEventListener('touchstart', activateAudio, { passive: true, capture: true });
document.addEventListener('click', activateAudio);
document.addEventListener('keydown', activateAudio, { capture: true });
window.addEventListener('pageshow', activateAudio);
window.addEventListener('focus', activateAudio);
document.addEventListener('visibilitychange', () => {
if (document.visibilityState !== 'visible') {
stopRenderLoop();
return;
}
if (core.resumeAudio) { try { core.resumeAudio(); } catch (e) {} }
renderUI();
startRenderLoop();
});
}
function renderFrame(timestamp) {
if (document.hidden) {
animationRunning = false;
lastAnimationTime = 0;
frameAccumulator = 0;
return;
}
if (!lastAnimationTime) lastAnimationTime = timestamp;
const elapsed = Math.min(100, Math.max(0, timestamp - lastAnimationTime));
lastAnimationTime = timestamp;
frameAccumulator += elapsed;
let framesRun = 0;
while (frameAccumulator >= FC_FRAME_INTERVAL && framesRun < MAX_FRAME_CATCH_UP) {
frameAccumulator -= FC_FRAME_INTERVAL;
framesRun += 1;
if (!core.tick) continue;
try {
core.tick();
runtimeErrorCount = 0;
} catch (e) {
runtimeErrorCount += 1;
console.error(e);
if (runtimeErrorCount >= 3) {
stopRenderLoop();
showToast('游戏运行异常，请重新插入卡带');
return;
}
}
}
if (framesRun >= MAX_FRAME_CATCH_UP) frameAccumulator = Math.min(frameAccumulator, FC_FRAME_INTERVAL);
renderUI();
animationFrameId = requestAnimationFrame(renderFrame);
}
let runtimeErrorCount = 0;
function startRenderLoop() {
if (animationRunning) return;
animationRunning = true;
lastAnimationTime = 0;
frameAccumulator = 0;
animationFrameId = requestAnimationFrame(renderFrame);
}
function stopRenderLoop() {
if (!animationRunning) return;
animationRunning = false;
cancelAnimationFrame(animationFrameId);
lastAnimationTime = 0;
frameAccumulator = 0;
}
let toastTimeout;
function showToast(msg) {
const el = document.getElementById('toast');
if (!el) return;
el.textContent = msg;
el.classList.add('show');
clearTimeout(toastTimeout);
toastTimeout = setTimeout(() => { el.classList.remove('show'); }, 2000);
}
window.GGEMU_TOAST = showToast;
async function sharePage() {
let shareUrl = window.location.href;
try {
if (window.parent && window.parent !== window && window.parent.location.origin === window.location.origin) {
shareUrl = window.parent.location.origin + '/fc';
}
} catch (error) {}
const shareData = {
title: CONFIG.shareTitle || CONFIG.title || 'FC游戏机',
text: CONFIG.shareContent || '手机打开即可玩的 FC 小工具',
url: shareUrl
};
if (navigator.share) {
try {
await navigator.share(shareData);
markCurrentGameShared();
return;
} catch (error) {
if (error && error.name === 'AbortError') return;
}
}
try {
await navigator.clipboard.writeText(shareUrl);
markCurrentGameShared();
} catch (error) {
showToast('请复制浏览器地址分享');
}
}
document.getElementById('btn-save').addEventListener('click', async () => {
if (!requireSaveFeatureAccess()) return;
if (!window.confirm('确认保存当前进度吗？这将覆盖当前游戏的原有存档。')) return;
try { await core.saveState(); } catch (e) { showToast('存档失败'); console.error(e); }
});
document.getElementById('btn-load').addEventListener('click', async () => {
try { await core.loadState({ userInitiated: true }); } catch (e) { showToast('读档失败'); console.error(e); }
});
const utilityMenu = document.createElement('section');
utilityMenu.id = 'utility-menu';
utilityMenu.setAttribute('aria-hidden', 'true');
utilityMenu.style.cssText = 'position:fixed;inset:0;z-index:120;display:none;place-items:center;background:rgba(20,20,24,.48);padding:20px';
utilityMenu.innerHTML = '<div style="width:min(82vw,280px);padding:18px;border:1px solid rgba(255,255,255,.7);border-radius:20px;background:#e8e8ea;box-shadow:0 20px 60px rgba(0,0,0,.38)"><strong style="display:block;margin-bottom:14px;text-align:center;color:#35353a;font-size:18px">游戏菜单</strong><button id="menu-load" type="button" style="width:100%;padding:12px;border:0;border-radius:12px;background:#fff;color:#35353a;font-size:15px;font-weight:700">读档</button><button id="menu-sound" type="button" style="width:100%;margin-top:9px;padding:12px;border:0;border-radius:12px;background:#fff;color:#35353a;font-size:15px;font-weight:700">游戏声音（开）</button><button id="menu-click-sound" type="button" style="width:100%;margin-top:9px;padding:12px;border:0;border-radius:12px;background:#fff;color:#35353a;font-size:15px;font-weight:700">按键音效（关）</button><button id="menu-ab" type="button" style="width:100%;margin-top:9px;padding:12px;border:0;border-radius:12px;background:#fff;color:#35353a;font-size:15px;font-weight:700">AB按键（关）</button><button id="menu-rapid" type="button" style="width:100%;margin-top:9px;padding:12px;border:0;border-radius:12px;background:#fff;color:#35353a;font-size:15px;font-weight:700">连发强度（关）</button><button id="menu-haptic" type="button" style="width:100%;margin-top:9px;padding:12px;border:0;border-radius:12px;background:#fff;color:#35353a;font-size:15px;font-weight:700">触觉震动（开）</button><button id="menu-share" type="button" style="width:100%;margin-top:9px;padding:12px;border:0;border-radius:12px;background:#fff;color:#35353a;font-size:15px;font-weight:700">分享</button><button id="menu-close" type="button" style="width:100%;margin-top:12px;padding:9px;border:0;background:transparent;color:#696970;font-size:13px">关闭菜单</button></div>';
document.body.appendChild(utilityMenu);
utilityMenu.querySelector('#menu-click-sound').textContent = '按键音效（开）';
const filterMenuButton = document.createElement('button');
filterMenuButton.id = 'menu-filter';
filterMenuButton.type = 'button';
filterMenuButton.textContent = '滤镜（开）';
filterMenuButton.style.cssText = 'width:100%;margin-top:9px;padding:12px;border:0;border-radius:12px;background:#fff;color:#35353a;font-size:15px;font-weight:700';
utilityMenu.querySelector('#menu-share').before(filterMenuButton);
function setUtilityMenu(open) { utilityMenu.style.display = open ? 'grid' : 'none'; utilityMenu.setAttribute('aria-hidden', open ? 'false' : 'true'); core.setPaused(open); }
document.getElementById('btn-share').addEventListener('click', () => setUtilityMenu(true));
utilityMenu.querySelector('#menu-close').addEventListener('click', () => setUtilityMenu(false));
utilityMenu.querySelector('#menu-load').addEventListener('click', async () => { if (!requireSaveFeatureAccess()) return; try { await core.loadState({ userInitiated: true }); setUtilityMenu(false); } catch (e) { showToast('读档失败'); console.error(e); } });
utilityMenu.querySelector('#menu-sound').addEventListener('click', event => { if (!requireMemberFeatureAccess()) return; soundEnabled = !soundEnabled; if (core.setMuted) core.setMuted(!soundEnabled); event.currentTarget.textContent = `声音（${soundEnabled ? '开' : '关'}）`; });
utilityMenu.querySelector('#menu-click-sound').addEventListener('click', event => { buttonSoundEnabled = !buttonSoundEnabled; if (buttonSoundEnabled && window.UCG_CONTROLLER_SOUND) { window.UCG_CONTROLLER_SOUND.unlock(); window.UCG_CONTROLLER_SOUND.click(); } event.currentTarget.textContent = `按键音效（${buttonSoundEnabled ? '开' : '关'}）`; });
utilityMenu.querySelector('#menu-ab').addEventListener('click', event => { if (!requireMemberFeatureAccess()) return; showAbButton = !showAbButton; event.currentTarget.textContent = `AB按键（${showAbButton ? '开' : '关'}）`; renderUI(); });
utilityMenu.querySelector('#menu-rapid').addEventListener('click', event => { if (!requireMemberFeatureAccess()) return; rapidFireLevel = (rapidFireLevel + 1) % 4; if (window.GGEMU_CONTROLLER) window.GGEMU_CONTROLLER.refreshRapidFire(); event.currentTarget.textContent = `连发强度（${['关', '低', '中', '高'][rapidFireLevel]}）`; });
utilityMenu.querySelector('#menu-haptic').addEventListener('click', event => { hapticsEnabled = !hapticsEnabled; if (!hapticsEnabled && window.UCG_CONTROLLER_HAPTICS) window.UCG_CONTROLLER_HAPTICS.cancel(); event.currentTarget.textContent = `触觉震动（${hapticsEnabled ? '开' : '关'}）`; });
filterMenuButton.addEventListener('click', () => { if (!requireMemberFeatureAccess()) return; videoFilterEnabled = !videoFilterEnabled; filterMenuButton.textContent = `滤镜（${videoFilterEnabled ? '开' : '关'}）`; renderUI(); });
utilityMenu.querySelector('#menu-share').addEventListener('click', async () => { await sharePage(); setUtilityMenu(false); });
let currentGameId = 'super-mario-bros-world';
const isLocalDevelopment = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const cheatButton = document.createElement('button');
cheatButton.id = 'btn-cheats';
cheatButton.type = 'button';
cheatButton.textContent = '金手指';
const toolbar = document.getElementById('toolbar');
toolbar.insertBefore(cheatButton, document.getElementById('btn-shot'));
const cheatPanel = document.createElement('section');
cheatPanel.id = 'cheat-panel';
cheatPanel.setAttribute('aria-hidden', 'true');
cheatPanel.innerHTML = '<div class="cheat-dialog"><header><div><small>CHEATS</small><h2>金手指</h2></div><button id="btn-close-cheats" type="button" aria-label="关闭">×</button></header><div class="built-in-cheat" id="speed-cheat"><div><strong>加速 X2</strong><small><img alt="游戏币" src="/images/coin-rewards/floating-gold-coin.webp">1</small></div><button type="button" aria-pressed="false">开启</button></div><div id="mario-built-in-cheats" hidden><div class="built-in-cheat" data-cheat-id="invincible"><div><strong>无敌金身</strong><small><img alt="游戏币" src="/images/coin-rewards/floating-gold-coin.webp">1</small></div><button type="button" aria-pressed="false">开启</button></div><div class="built-in-cheat" data-cheat-id="grow"><div><strong>变大</strong><small><img alt="游戏币" src="/images/coin-rewards/floating-gold-coin.webp">1</small></div><button type="button" aria-pressed="false">开启</button></div><div class="built-in-cheat" data-cheat-id="lives"><div><strong>生命无限</strong><small><img alt="游戏币" src="/images/coin-rewards/floating-gold-coin.webp">1</small></div><button type="button" aria-pressed="false">开启</button></div></div><p id="cheat-pending" hidden>待添加</p><div id="custom-cheat-editor" hidden><p>支持 Game Genie、GameShark，以及地址:数值、地址-数值、地址=数值等格式，每行一个。</p><textarea id="cheat-codes" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="例如 SXIOPO、079F:40 或 079F-40"></textarea><div class="cheat-actions"><button id="btn-clear-cheats" type="button">清除</button><button id="btn-apply-cheats" type="button">启用</button></div></div></div>';
document.body.appendChild(cheatPanel);
const cheatInput = document.getElementById('cheat-codes');
const customCheatEditor = document.getElementById('custom-cheat-editor');
const cheatPending = document.getElementById('cheat-pending');
let canEnterCustomCheats = false;
const marioBuiltInCheats = document.getElementById('mario-built-in-cheats');
const builtInCheats = {
invincible: { name: '无敌金身', codes: ['079F:40'], enabled: false },
grow: { name: '变大', codes: ['0754:00', '0756:01'], enabled: false },
lives: { name: '生命无限', codes: ['075A:09'], enabled: false }
};
let speedMode = 1;
let selectedSpeed = 2;
let speedChangePending = false;
function cheatStorageKey() { return 'ucg999-fc-cheats:' + currentGameId; }
function getCombinedCheatCodes(codes) {
const customCodes = String(codes || '').trim();
const enabledCodes = currentGameId === 'super-mario-bros-world'
? Object.values(builtInCheats).filter(cheat => cheat.enabled).flatMap(cheat => cheat.codes)
: [];
return [customCodes, ...enabledCodes].filter(Boolean).join('\n');
}
function applyCurrentCheats(codes) {
return core.setCheatCodes ? core.setCheatCodes(getCombinedCheatCodes(codes)) : 0;
}
function renderBuiltInCheat() {
const visible = currentGameId === 'super-mario-bros-world';
marioBuiltInCheats.hidden = !visible;
cheatButton.hidden = false;
customCheatEditor.hidden = !canEnterCustomCheats;
cheatPending.hidden = visible || canEnterCustomCheats;
if (!visible) Object.values(builtInCheats).forEach(cheat => { cheat.enabled = false; });
marioBuiltInCheats.querySelectorAll('[data-cheat-id]').forEach(row => {
const cheat = builtInCheats[row.dataset.cheatId];
const button = row.querySelector('button');
button.classList.toggle('is-active', cheat.enabled);
button.setAttribute('aria-pressed', cheat.enabled ? 'true' : 'false');
button.textContent = cheat.enabled ? '关闭' : '开启';
});
}
function spendCoins(amount) {
if (window.parent !== window) {
return new Promise(resolve => {
const requestId = 'fc-spend-' + Date.now() + '-' + Math.random().toString(36).slice(2);
let settled = false;
const finish = success => { if (settled) return; settled = true; window.removeEventListener('message', onMessage); resolve(Boolean(success)); };
const onMessage = event => {
if (event.origin !== window.location.origin || event.data?.type !== 'fc-spend-coins-result' || event.data.requestId !== requestId) return;
finish(event.data.success);
};
window.addEventListener('message', onMessage);
window.parent.postMessage({ type: 'fc-spend-coins-request', requestId, amount }, window.location.origin);
window.setTimeout(() => finish(false), 2500);
});
}
try {
const key = 'game-adventure-coin-balance';
const balance = Math.max(0, Math.floor(Number(localStorage.getItem(key)) || 0));
if (balance < amount) return Promise.resolve(false);
localStorage.setItem(key, String(balance - amount));
window.dispatchEvent(new CustomEvent('game-adventure-coin-balance-change', { detail: balance - amount }));
return Promise.resolve(true);
} catch (error) { return Promise.resolve(false); }
}
const speedCheat = document.getElementById('speed-cheat');
speedCheat.style.cursor = 'pointer';
speedCheat.setAttribute('role', 'button');
speedCheat.setAttribute('tabindex', '0');
function renderSpeedCheat() {
const price = selectedSpeed === 4 ? 2 : 1;
speedCheat.querySelector('strong').textContent = '加速 X' + selectedSpeed;
speedCheat.querySelector('small').innerHTML = '<img alt="游戏币" src="/images/coin-rewards/floating-gold-coin.webp">' + price;
speedCheat.setAttribute('aria-pressed', speedMode > 1 ? 'true' : 'false');
speedCheat.querySelector('button').textContent = speedMode === selectedSpeed ? '关闭' : '开启';
}
function selectSpeedCheat() { selectedSpeed = selectedSpeed === 2 ? 4 : 2; renderSpeedCheat(); }
async function applySpeedCheat() {
if (speedChangePending) return;
speedChangePending = true;
if (speedMode === selectedSpeed) {
speedMode = 1;
} else {
const price = selectedSpeed === 4 ? 2 : 1;
if (!(await spendCoins(price))) { speedChangePending = false; showToast('游戏币不足，无法开启加速'); return; }
speedMode = selectedSpeed;
}
if (core.setSpeed) core.setSpeed(speedMode);
renderSpeedCheat();
showToast(speedMode === 1 ? '已恢复正常速度' : '已开启 X' + speedMode + ' 加速');
speedChangePending = false;
}
speedCheat.addEventListener('click', event => { if (!event.target.closest('button')) selectSpeedCheat(); });
speedCheat.querySelector('button').addEventListener('click', event => { event.stopPropagation(); void applySpeedCheat(); });
speedCheat.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && event.target === speedCheat) { event.preventDefault(); selectSpeedCheat(); } });
renderSpeedCheat();
function applyStoredCheats(gameId) {
currentGameId = gameId;
if (gameId !== 'super-mario-bros-world') Object.values(builtInCheats).forEach(cheat => { cheat.enabled = false; });
let stored = '';
if (canEnterCustomCheats) {
try { stored = localStorage.getItem(cheatStorageKey()) || ''; } catch (error) {}
}
applyCurrentCheats(stored);
renderBuiltInCheat();
return stored;
}
function setCheatPanel(open) {
cheatPanel.classList.toggle('is-open', open);
cheatPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
document.body.classList.toggle('cheat-open', open);
if (open) { cheatInput.value = applyStoredCheats(currentGameId); core.setPaused(true); if (canEnterCustomCheats) window.setTimeout(() => cheatInput.focus({ preventScroll: true }), 50); }
else { cheatInput.blur(); core.setPaused(false); window.setTimeout(resize, 320); }
}
cheatButton.addEventListener('click', () => { if (requireMemberFeatureAccess()) setCheatPanel(true); });
document.getElementById('btn-close-cheats').addEventListener('click', () => setCheatPanel(false));
marioBuiltInCheats.addEventListener('click', async event => {
const row = event.target.closest('[data-cheat-id]');
const button = event.target.closest('button');
if (!row || !button || currentGameId !== 'super-mario-bros-world') return;
const cheat = builtInCheats[row.dataset.cheatId];
if (!cheat) return;
if (cheat.enabled) {
cheat.enabled = false;
applyCurrentCheats(cheatInput.value);
renderBuiltInCheat();
showToast(cheat.name + '已关闭');
return;
}
button.disabled = true;
const paid = await spendCoins(1);
button.disabled = false;
if (!paid) { showToast('游戏币不足，无法开启' + cheat.name); return; }
cheat.enabled = true;
applyCurrentCheats(cheatInput.value);
renderBuiltInCheat();
showToast('已花费 1 个游戏币，' + cheat.name + '已开启');
});
document.getElementById('btn-clear-cheats').addEventListener('click', () => {
if (!canEnterCustomCheats) return;
cheatInput.value = '';
Object.values(builtInCheats).forEach(cheat => { cheat.enabled = false; });
try { localStorage.removeItem(cheatStorageKey()); } catch (error) {}
if (core.clearCheats) core.clearCheats();
renderBuiltInCheat();
showToast('已关闭金手指');
});
document.getElementById('btn-apply-cheats').addEventListener('click', () => {
if (!canEnterCustomCheats) return;
const codes = cheatInput.value.trim();
const count = applyCurrentCheats(codes);
try { if (codes) localStorage.setItem(cheatStorageKey(), codes); else localStorage.removeItem(cheatStorageKey()); } catch (error) {}
showToast(count ? '已启用 ' + count + ' 条金手指' : '没有识别到有效代码');
if (count) setCheatPanel(false);
});
fetch('/api/member', { credentials: 'same-origin', cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(data => {
canEnterCustomCheats = Boolean(data && data.member && Number(data.member.playerNumber) === 1);
applyStoredCheats(currentGameId);
renderBuiltInCheat();
}).catch(() => renderBuiltInCheat());
const cartridgeButton = document.getElementById('btn-shot');
const cartridgeScreen = document.getElementById('cartridge-screen');
const closeCartridgeButton = document.getElementById('btn-close-cartridges');
const cartridgeList = document.getElementById('cartridge-list');
const allCartridgeCards = Array.from(document.querySelectorAll('.cartridge-card'));
const ownedCartridgesKey = 'ucg999-fc-owned-cartridges';
const ownedCartridgesMigrationKey = 'ucg999-fc-owned-cartridges-migrated';
const lastCartridgeKey = 'ucg999-fc-last-cartridge';
const guestCollectorKey = 'ucg999-library-guest-collector';
function getGuestCollectorId() {
try {
const current = String(localStorage.getItem(guestCollectorKey) || '').trim();
if (/^[a-z0-9-]{16,80}$/i.test(current)) return current;
const created = typeof crypto.randomUUID === 'function'
? crypto.randomUUID()
: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
localStorage.setItem(guestCollectorKey, created);
return created;
} catch (error) {
return '';
}
}
const guestCollectorId = getGuestCollectorId();
const cartridgeCollectionUrl = '/api/fc-cartridges' + (guestCollectorId ? '?guestId=' + encodeURIComponent(guestCollectorId) : '');
let ownedCartridgeIds = [];
let cartridgeMemberAuthenticated = false;
let cartridgeMemberId = '';
let legacyOwnedCartridgeIds = [];
try {
const parsedOwnedCartridges = JSON.parse(localStorage.getItem(ownedCartridgesKey) || '[]');
legacyOwnedCartridgeIds = Array.isArray(parsedOwnedCartridges) ? parsedOwnedCartridges.filter(value => typeof value === 'string') : [];
} catch (error) {}
try {
const collectionResponse = await fetch(cartridgeCollectionUrl, { credentials: 'same-origin', cache: 'no-store' });
if (collectionResponse.ok) {
let collection = await collectionResponse.json();
if (Array.isArray(collection.owned)) {
cartridgeMemberAuthenticated = collection.authenticated === true;
cartridgeMemberId = typeof collection.memberId === 'string' ? collection.memberId : '';
const accountKey = ownedCartridgesKey + ':' + (collection.memberId || ('guest:' + guestCollectorId));
const migrationKey = ownedCartridgesMigrationKey + ':' + collection.memberId;
if (collection.authenticated === true && legacyOwnedCartridgeIds.length && localStorage.getItem(migrationKey) !== 'yes') {
const migrationResponse = await fetch('/api/fc-cartridges', {
method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ cartridgeIds: legacyOwnedCartridgeIds })
});
if (migrationResponse.ok) {
collection = await migrationResponse.json();
localStorage.setItem(migrationKey, 'yes');
}
}
ownedCartridgeIds = collection.owned.filter(value => typeof value === 'string');
try { localStorage.setItem(accountKey, JSON.stringify(ownedCartridgeIds)); } catch (error) {}
} else {
ownedCartridgeIds = [];
}
}
} catch (error) {
console.warn('Unable to synchronize FC cartridges', error);
ownedCartridgeIds = [];
}
if (isLocalDevelopment) ownedCartridgeIds = allCartridgeCards.map(card => card.dataset.gameId).filter(Boolean);
allCartridgeCards.forEach(card => {
const slide = card.closest('.cartridge-slide');
if (slide) slide.hidden = !ownedCartridgeIds.includes(card.dataset.gameId);
});
const cartridgeCards = allCartridgeCards
.filter(card => ownedCartridgeIds.includes(card.dataset.gameId))
.sort((left, right) => Number.parseInt(left.querySelector('.cartridge-number')?.textContent || '0', 10) - Number.parseInt(right.querySelector('.cartridge-number')?.textContent || '0', 10));
cartridgeCards.forEach(card => cartridgeList.appendChild(card.closest('.cartridge-slide')));
const cartridgeDots = document.getElementById('cartridge-dots');
const cartridgeCount = document.getElementById('cartridge-count');
const cartridgeSearchButton = document.getElementById('btn-search-cartridges');
const cartridgeSearchInput = document.getElementById('cartridge-search');
const previousCartridgeButton = document.getElementById('cartridge-prev');
const nextCartridgeButton = document.getElementById('cartridge-next');
const cartridgeEmpty = document.getElementById('cartridge-empty');
let cartridgeIndex = 0;
let cartridgeTouchStartX = 0;
let cartridgeLoading = false;
const dedicatedCoreCartridgeIds = new Set(['green-beret-captain-america', 'sangokushi-ii-haou-no-tairiku', 'fengshenbang']);
const usingDedicatedCore = window.location.pathname.startsWith('/fc-1058/');
function switchCartridgeCoreIfNeeded(gameId) {
const needsDedicatedCore = dedicatedCoreCartridgeIds.has(gameId);
if (needsDedicatedCore === usingDedicatedCore) return false;
const target = needsDedicatedCore
? '/fc-1058/index.html?v=20261025-1&cartridge=' + encodeURIComponent(gameId)
: '/fc-player/index.html?v=20261025-1&cartridge=' + encodeURIComponent(gameId);
window.location.replace(target);
return true;
}
let visibleCartridgeCards = cartridgeCards.slice();
cartridgeCount.textContent = '（已收集' + cartridgeCards.length + '款）';
cartridgeEmpty.hidden = cartridgeCards.length > 0;
function syncCartridgeScreenBounds() {
const game = hitboxes.game;
if (!game) return;
const canvasRect = mainCanvas.getBoundingClientRect();
const scaleX = canvasRect.width / mainCanvas.width;
const scaleY = canvasRect.height / mainCanvas.height;
cartridgeScreen.style.left = Math.round(canvasRect.left + game.x * scaleX) + 'px';
cartridgeScreen.style.top = Math.round(canvasRect.top + game.y * scaleY) + 'px';
cartridgeScreen.style.width = Math.round(game.w * scaleX) + 'px';
cartridgeScreen.style.height = Math.round(game.h * scaleY) + 'px';
}
function renderCartridgeSelection() {
cartridgeList.style.transform = 'translateX(' + (-cartridgeIndex * 100) + '%)';
previousCartridgeButton.disabled = visibleCartridgeCards.length < 2;
previousCartridgeButton.disabled = visibleCartridgeCards.length < 2;
nextCartridgeButton.disabled = visibleCartridgeCards.length < 2;
Array.from(cartridgeDots.children).forEach((dot, index) => dot.classList.toggle('is-active', index === cartridgeIndex));
}
function rebuildCartridgeDots() {
cartridgeDots.replaceChildren();
visibleCartridgeCards.forEach((card, index) => {
const dot = document.createElement('button');
dot.type = 'button';
dot.setAttribute('aria-label', '查看第' + (index + 1) + '张卡带');
dot.addEventListener('click', () => { cartridgeIndex = index; renderCartridgeSelection(); });
cartridgeDots.appendChild(dot);
});
}
function filterCollectedCartridges(value) {
const keyword = String(value || '').trim().toLocaleLowerCase();
visibleCartridgeCards = cartridgeCards.filter(card => {
const number = card.querySelector('.cartridge-number')?.textContent || '';
const matches = !keyword || card.dataset.gameName.toLocaleLowerCase().includes(keyword) || number.toLocaleLowerCase().includes(keyword);
const slide = card.closest('.cartridge-slide');
if (slide) slide.hidden = !matches;
return matches;
});
cartridgeIndex = 0;
cartridgeEmpty.hidden = visibleCartridgeCards.length > 0;
cartridgeEmpty.textContent = keyword ? '没有找到已收藏的卡带' : '还没有收藏卡带';
rebuildCartridgeDots();
renderCartridgeSelection();
}
cartridgeCards.forEach(card => {
card.addEventListener('click', async () => {
if (cartridgeLoading) return;
cartridgeLoading = true;
card.classList.add('is-inserting');
showToast('正在插入《' + card.dataset.gameName + '》');
await new Promise(resolve => setTimeout(resolve, 620));
setCartridgeScreen(false);
if (switchCartridgeCoreIfNeeded(card.dataset.gameId)) {
card.classList.remove('is-inserting');
cartridgeLoading = false;
return;
}
try {
await loadRom(card.dataset.rom, card.dataset.gameId, card.dataset.gameName);
showToast('《' + card.dataset.gameName + '》已启动');
} catch (error) {
// loadRom already reports the failure without interrupting the current page.
} finally {
card.classList.remove('is-inserting');
cartridgeLoading = false;
}
});
});
previousCartridgeButton.addEventListener('click', () => {
if (visibleCartridgeCards.length < 2) return;
cartridgeIndex = (cartridgeIndex - 1 + visibleCartridgeCards.length) % visibleCartridgeCards.length;
renderCartridgeSelection();
});
nextCartridgeButton.addEventListener('click', () => {
if (visibleCartridgeCards.length < 2) return;
cartridgeIndex = (cartridgeIndex + 1) % visibleCartridgeCards.length;
renderCartridgeSelection();
});
cartridgeList.addEventListener('touchstart', event => {
cartridgeTouchStartX = event.touches[0].clientX;
}, { passive: true });
cartridgeList.addEventListener('touchend', event => {
const distance = event.changedTouches[0].clientX - cartridgeTouchStartX;
if (Math.abs(distance) < 36) return;
if (visibleCartridgeCards.length < 2) return;
cartridgeIndex = (cartridgeIndex + (distance < 0 ? 1 : -1) + visibleCartridgeCards.length) % visibleCartridgeCards.length;
renderCartridgeSelection();
}, { passive: true });
cartridgeSearchButton.addEventListener('click', () => {
const open = !cartridgeSearchInput.classList.contains('is-open');
cartridgeSearchInput.classList.toggle('is-open', open);
cartridgeSearchButton.setAttribute('aria-expanded', String(open));
if (open) cartridgeSearchInput.focus();
else {
cartridgeSearchInput.value = '';
filterCollectedCartridges('');
}
});
cartridgeSearchInput.addEventListener('input', () => filterCollectedCartridges(cartridgeSearchInput.value));
rebuildCartridgeDots();
renderCartridgeSelection();
function setCartridgeScreen(open) {
if (open) syncCartridgeScreenBounds();
cartridgeScreen.classList.toggle('is-open', open);
cartridgeScreen.setAttribute('aria-hidden', String(!open));
core.setPaused(open);
}
window.addEventListener('resize', () => {
if (cartridgeScreen.classList.contains('is-open')) syncCartridgeScreenBounds();
});
async function canOpenCartridgeScreen() {
return true;
}
cartridgeButton.addEventListener('click', async () => {
if (await canOpenCartridgeScreen()) setCartridgeScreen(true);
});
closeCartridgeButton.addEventListener('click', () => setCartridgeScreen(false));
cartridgeScreen.addEventListener('click', event => {
if (event.target === cartridgeScreen) setCartridgeScreen(false);
});
resize();
bindControls();
async function loadRom(url, gameId, gameName) {
runtimeErrorCount = 0;
const assetBase = String((window.GGEMU_CONFIG && window.GGEMU_CONFIG.assetBase) || '').replace(/\/$/, '');
const remoteUrl = assetBase ? assetBase + '/fc/roms/' + url.split('/').pop() : url;
return fetchRomWithRetry(remoteUrl).catch(function (error) {
if (remoteUrl === url) throw error;
console.warn('R2 ROM unavailable, using bundled fallback', error);
return fetchRomWithRetry(url);
})
.then(function (response) {
return response.arrayBuffer();
})
.then(function (buffer) {
if (buffer.byteLength < 16) throw new Error('ROM response is incomplete');
core.boot(new Uint8Array(buffer), {
gameId: gameId,
toast: showToast,
onReady: function () {
document.title = 'FC游戏机｜' + gameName;
if (ownedCartridgeIds.includes(gameId)) {
try { localStorage.setItem(lastCartridgeKey + (cartridgeMemberId ? ':' + cartridgeMemberId : ''), gameId); } catch (error) {}
}
renderUI();
startRenderLoop();
}
});
applyStoredCheats(gameId);
})
.catch(function (error) {
showToast('游戏加载失败，请重试');
console.error(error);
throw error;
});
}
async function fetchRomWithRetry(url) {
let firstError = null;
for (let attempt = 0; attempt < 2; attempt += 1) {
const controller = new AbortController();
const timeout = window.setTimeout(() => controller.abort(), 12000);
try {
const response = await fetch(url, { cache: attempt === 0 ? 'default' : 'reload', signal: controller.signal });
if (!response.ok) throw new Error('ROM request failed: ' + response.status);
return response;
} catch (error) {
firstError = firstError || error;
} finally {
window.clearTimeout(timeout);
}
}
throw firstError || new Error('ROM request failed');
}
const requestedCartridge = new URLSearchParams(window.location.search).get('cartridge');
const requestedCard = cartridgeCards.find(card => card.dataset.gameId === requestedCartridge && card.dataset.rom);
const defaultOwnedCard = requestedCard || null;
if (defaultOwnedCard) {
if (switchCartridgeCoreIfNeeded(defaultOwnedCard.dataset.gameId)) return;
loadRom(defaultOwnedCard.dataset.rom, defaultOwnedCard.dataset.gameId, defaultOwnedCard.dataset.gameName).catch(() => {});
} else {
loadRom('./assets/super-mario-bros-world.nes', 'super-mario-bros-world', '超级马里奥兄弟').catch(() => {});
}
})();

document.addEventListener('contextmenu', event => {
if (event.target instanceof Element && event.target.closest('img,video,audio,canvas,svg')) event.preventDefault();
}, true);
document.addEventListener('dragstart', event => {
if (event.target instanceof Element && event.target.closest('img,video,audio,canvas,svg')) event.preventDefault();
}, true);
window.addEventListener('keydown', event => {
if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') event.preventDefault();
}, true);
