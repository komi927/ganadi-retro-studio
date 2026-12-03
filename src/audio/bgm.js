import { BGM_TRACKS } from './sampler.js?v=5';

// デフォルメされた可愛さのあるCC0ステレオBGMをシーンごとにオンデマンド読込・クロスフェード再生する。
const MOOD_GAIN = {
  day: 0.94,
  evening: 0.92,
  rain: 0.82,
  snow: 0.84,
  studio: 0.82,
  napHunt: 0.88,
};

export function createBgmPlayer(engine) {
  let enabled = true;
  let desiredMood = 'day';
  let active = null; // { mood, src, gain }
  let loadingMood = null;
  let requestId = 0;
  let unlocked = false;
  let hidden = typeof document !== 'undefined' ? document.hidden : false;
  const liveEntries = new Set();

  function fadeOutAndStop(entry, fadeSec = 1.2) {
    if (!entry) return;
    liveEntries.delete(entry);
    const ctx = engine.ctx;
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const g = entry.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.linearRampToValueAtTime(0.0001, now + fadeSec);
      entry.src.stop(now + fadeSec + 0.08);
      entry.src.onended = () => {
        try { entry.gain.disconnect(); } catch { /* ignore */ }
      };
    } catch { /* ignore */ }
  }

  function stopAll(fadeSec = 0.6) {
    requestId += 1;
    loadingMood = null;
    active = null;
    for (const entry of [...liveEntries]) {
      fadeOutAndStop(entry, fadeSec);
    }
  }

  function startMood(mood, fadeSec = 1.3) {
    if (!enabled || hidden || !unlocked) return;
    const relPath = BGM_TRACKS[mood];
    if (!relPath) return;
    if ((active && active.mood === mood) || loadingMood === mood) return;

    const ctx = engine.ensureContext();
    if (!ctx || !engine.buses) return;
    const myReq = ++requestId;
    loadingMood = mood;

    engine.loadFile(relPath, { loop: true, xfadeSec: 0.35 }).then((buf) => {
      if (myReq !== requestId) return;
      loadingMood = null;
      if (!enabled || hidden || !buf || !engine.ctx || !engine.buses) return;

      for (const entry of [...liveEntries]) {
        fadeOutAndStop(entry, fadeSec);
      }

      const c = engine.ctx;
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const gain = c.createGain();
      const target = MOOD_GAIN[mood] ?? 0.9;
      const now = c.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(target, now + fadeSec);

      src.connect(gain);
      gain.connect(engine.buses.bgmDuck);
      src.start(now);

      active = { mood, src, gain };
      liveEntries.add(active);
    });
  }

  function setMood(nextMood) {
    if (!BGM_TRACKS[nextMood]) return;
    desiredMood = nextMood;
    if (enabled && !hidden && unlocked) {
      startMood(desiredMood, 1.4);
    }
  }

  function setEnabled(on) {
    enabled = Boolean(on);
    if (enabled) {
      if (unlocked && !hidden) startMood(desiredMood, 1.0);
    } else {
      stopAll(0.5);
    }
    return enabled;
  }

  function onUserGesture() {
    if (unlocked) return;
    unlocked = true;
    if (enabled && !hidden) {
      startMood(desiredMood, 1.3);
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      hidden = document.hidden;
      if (!active || !engine.ctx) return;
      const now = engine.ctx.currentTime;
      const g = active.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      if (hidden) {
        g.linearRampToValueAtTime(0.0001, now + 0.35);
      } else if (enabled) {
        g.linearRampToValueAtTime(MOOD_GAIN[active.mood] ?? 0.9, now + 0.85);
      }
    });
  }

  return {
    setMood,
    setEnabled,
    onUserGesture,
    stopAll,
    get enabled() { return enabled; },
  };
}
