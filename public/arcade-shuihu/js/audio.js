'use strict';

// Original Water Margin m4a cues are bundled in assets/audio.
const AudioContextClass = window.AudioContext || window.webkitAudioContext;
const useBus = location.protocol !== 'file:' && !!AudioContextClass;
const audioContext = useBus ? new AudioContextClass() : null;
const audioBus = audioContext?.createGain();
audioBus?.connect(audioContext.destination);
const buffers = new Map();

function cueName(name) {
  if (name === 'refund') return 'shangfen';
  if (name === 'dice_cup') return 'fx_dice_bgm';
  return name;
}

function loadSound(name) {
  name = cueName(name);
  if (!buffers.has(name)) {
    const task = fetch(audioFile(name))
      .then(response => {
        if (!response.ok) throw Error('缺少音频 ' + name);
        return response.arrayBuffer();
      })
      .then(data => new Promise((resolve, reject) => audioContext.decodeAudioData(data, resolve, reject)));
    task.catch(error => {
      buffers.delete(name);
      console.error(error);
    });
    buffers.set(name, task);
  }
  return buffers.get(name);
}

function unlockAudio() {
  if (audioContext?.state !== 'running') audioContext?.resume().catch(() => {});
}

for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, unlockAudio, true);

function busVoice(name, loop, volume) {
  name = cueName(name);
  let node = null, offset = 0, startedAt = 0;
  const voice = { paused: true, play, pause };

  async function play() {
    const asked = performance.now();
    voice.paused = false;
    const [buffer] = await Promise.all([loadSound(name), audioContext.resume()]);
    if (voice.paused || node || !sounds.has(voice)) return;
    if (!loop && performance.now() - asked > 1500) {
      sounds.delete(voice);
      return;
    }
    const gain = audioContext.createGain();
    gain.gain.value = volume;
    gain.connect(audioBus);
    node = audioContext.createBufferSource();
    node.buffer = buffer;
    node.loop = loop;
    node.connect(gain);
    node.onended = () => {
      gain.disconnect();
      if (!voice.paused) sounds.delete(voice);
    };
    offset %= buffer.duration;
    startedAt = audioContext.currentTime;
    node.start(0, offset);
  }

  function pause() {
    voice.paused = true;
    if (!node) return;
    offset += audioContext.currentTime - startedAt;
    node.stop();
    node = null;
  }

  return voice;
}

function elementVoice(name, loop, volume) {
  const audio = new Audio(audioFile(cueName(name)));
  audio.loop = loop;
  audio.volume = volume;
  audio.onended = () => sounds.delete(audio);
  return audio;
}

function sound(name, loop = false, volume = .65) {
  if (mute) return;
  const mapped = cueName(name);
  const voice = (useBus ? busVoice : elementVoice)(mapped, loop || name === 'dice_cup' && mapped === 'fx_dice_bgm', volume);
  sounds.add(voice);
  voice.play().catch(() => sounds.delete(voice));
  return voice;
}

function silence(voice) {
  if (!voice) return;
  voice.pause();
  sounds.delete(voice);
}

function hush() {
  [...sounds].forEach(silence);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) hush();
});
