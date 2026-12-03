import { createAudioEngine, LOOPS } from './audio/sampler.js?v=5';
import { createSfxPlayer } from './audio/sfx.js?v=3';
import { createBgmPlayer } from './audio/bgm.js?v=6';

const engine = createAudioEngine();
const sfx = createSfxPlayer(engine);
const bgm = createBgmPlayer(engine);

// 万が一キャッシュ経由で別バージョンのaudio.jsが併存してもBGMが二重再生されないようにする。
if (typeof window !== 'undefined') {
  try { window.__ganadiStopAudio?.(); } catch { /* ignore */ }
  window.__ganadiStopAudio = () => bgm.stopAll(0.1);
}

let soundEnabled = true;
let bgmEnabled = true;
let unlocked = false;

// 雨・たき火のやわらかい環境音ループ（BGMを邪魔しない控えめな音量）。
function createAmbientLoop(key, targetGain) {
  let node = null;
  let wanted = 0;
  let starting = false;

  function sync() {
    const level = soundEnabled ? wanted : 0;
    if (level > 0.005) {
      const ctx = engine.ensureContext();
      if (!ctx || !engine.buses) return;
      if (node) {
        const now = ctx.currentTime;
        node.gain.gain.cancelScheduledValues(now);
        node.gain.gain.setTargetAtTime(targetGain * level, now, 0.4);
        return;
      }
      if (starting) return;
      starting = true;
      engine.loadFile(LOOPS[key], { loop: true, xfadeSec: 0.35 }).then((buf) => {
        starting = false;
        const activeLevel = soundEnabled ? wanted : 0;
        if (!buf || activeLevel <= 0.005 || node || !engine.ctx || !engine.buses) return;
        const c = engine.ctx;
        const src = c.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const gain = c.createGain();
        gain.gain.setValueAtTime(0.0001, c.currentTime);
        gain.gain.linearRampToValueAtTime(targetGain * activeLevel, c.currentTime + 1.4);
        src.connect(gain);
        gain.connect(engine.buses.ambienceBus);
        src.start();
        node = { src, gain };
      });
    } else if (node) {
      const active = node;
      node = null;
      try {
        const c = engine.ctx;
        if (c) {
          const now = c.currentTime;
          active.gain.gain.cancelScheduledValues(now);
          active.gain.gain.setValueAtTime(Math.max(0.0001, active.gain.gain.value), now);
          active.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
          active.src.stop(now + 0.85);
        }
      } catch { /* ignore */ }
    }
  }

  return {
    setLevel(level) {
      const clamped = Math.max(0, Math.min(1, Number(level) || 0));
      if (Math.abs(clamped - wanted) < 0.015 && (clamped > 0) === (wanted > 0)) return;
      wanted = clamped;
      sync();
    },
    sync,
  };
}

const rainAmbience = createAmbientLoop('rain', 0.56);
const campfireAmbience = createAmbientLoop('campfire', 0.36);

function unlockAudio() {
  if (!soundEnabled && !bgmEnabled) return;
  const ctx = engine.ensureContext();
  if (!ctx) return;
  if (!unlocked) {
    unlocked = true;
    engine.preloadSfx([
      'sfx/step-grass.mp3?v=2',
      'sfx/puddle.mp3',
      'sfx/splash.mp3',
      'inst/kalimba-73.mp3',
      'inst/marimba-72.mp3',
      'inst/cajon.mp3',
      'inst/wood1.mp3',
    ]);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  rainAmbience.sync();
  campfireAmbience.sync();
  if (bgmEnabled) bgm.onUserGesture();
}

if (typeof window !== 'undefined') {
  const onGesture = () => unlockAudio();
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture);
}

export function playSfx(type, options = {}) {
  if (!soundEnabled) return;
  try {
    if (!unlocked) unlockAudio();
    sfx.play(type, options);
  } catch { /* ignore */ }
}

export function setRainSound(on) {
  rainAmbience.setLevel(on ? 1 : 0);
}

export function setCampfireSound(level) {
  campfireAmbience.setLevel(level);
}

export function setAudioScene({ mode = 'world', evening = false, snow = false, rain = false, napHunt = false, styleMode = 'ps1' } = {}) {
  engine.setRetroWarmth(styleMode === 'ps1' || styleMode === 'dot');
  let mood = 'day';
  if (napHunt) mood = 'napHunt';
  else if (mode === 'studio') mood = 'studio';
  else if (rain) mood = 'rain';
  else if (snow) mood = 'snow';
  else if (evening) mood = 'evening';
  bgm.setMood(mood);
  if (mode !== 'world' || napHunt) campfireAmbience.setLevel(0);
}

export function toggleAudio() {
  soundEnabled = !soundEnabled;
  rainAmbience.sync();
  campfireAmbience.sync();
  return soundEnabled;
}

export function setAudioEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  rainAmbience.sync();
  campfireAmbience.sync();
  return soundEnabled;
}

export function toggleBgm() {
  bgmEnabled = !bgmEnabled;
  if (bgmEnabled) unlockAudio();
  bgm.setEnabled(bgmEnabled);
  return bgmEnabled;
}

export function setBgmEnabled(enabled) {
  bgmEnabled = Boolean(enabled);
  bgm.setEnabled(bgmEnabled);
  if (bgmEnabled && unlocked) bgm.onUserGesture();
  return bgmEnabled;
}

export function isBgmEnabled() {
  return bgmEnabled;
}
