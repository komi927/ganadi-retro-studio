import { BGM_TRACKS } from './sampler.js?v=4';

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
  let requestId = 0;
  let unlocked = false;
  let hidden = typeof document !== 'undefined' ? document.hidden : false;

  function fadeOutAndStop(entry, fadeSec = 1.4) {
    if (!entry) return;
    const ctx = engine.ctx;
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const g = entry.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.linearRampToValueAtTime(0.0001, now + fadeSec);
      entry.src.stop(now + fadeSec + 0.08);
    } catch { /* ignore */ }
  }

  function stopAll(fadeSec = 0.7) {
    requestId += 1;
    if (active) {
      fadeOutAndStop(active, fadeSec);
      active = null;
    }
  }

  function startMood(mood, fadeSec = 1.4) {
    if (!enabled || hidden || !unlocked) return;
    const relPath = BGM_TRACKS[mood];
    if (!relPath) return;
    if (active && active.mood === mood) {
      const ctx = engine.ctx;
      if (ctx) {
        const g = active.gain.gain;
        const now = ctx.currentTime;
        g.cancelScheduledValues(now);
        g.setValueAtTime(Math.max(0.0001, g.value), now);
        g.linearRampToValueAtTime(MOOD_GAIN[mood] ?? 0.9, now + 0.6);
      }
      return;
    }

    const ctx = engine.ensureContext();
    if (!ctx || !engine.buses) return;
    const myReq = ++requestId;

    // 1.0秒クロスフェードのシームレスループとして必要な曲だけ読み込む。
    engine.loadFile(relPath, { loop: true, xfadeSec: 0.35 }).then((buf) => {
      if (myReq !== requestId || !enabled || hidden || !buf || !engine.ctx || !engine.buses) return;
      const prev = active;
      if (prev) fadeOutAndStop(prev, fadeSec);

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
    });
  }

  function setMood(nextMood) {
    if (!BGM_TRACKS[nextMood]) return;
    desiredMood = nextMood;
    if (enabled && !hidden && unlocked) {
      startMood(desiredMood, 1.5);
    }
  }

  function setEnabled(on) {
    enabled = Boolean(on);
    if (enabled) {
      if (unlocked && !hidden) startMood(desiredMood, 1.1);
    } else {
      stopAll(0.6);
    }
    return enabled;
  }

  function onUserGesture() {
    unlocked = true;
    if (enabled && !hidden) {
      startMood(desiredMood, 1.4);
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
        g.linearRampToValueAtTime(MOOD_GAIN[active.mood] ?? 0.9, now + 0.9);
      }
    });
  }

  return {
    setMood,
    setEnabled,
    onUserGesture,
    get enabled() { return enabled; },
  };
}
