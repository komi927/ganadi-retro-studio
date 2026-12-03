// どうぶつの森 / A Short Hike 風の、落ち着いた音量設計の効果音。
// 水・自然音はクリアに保ちつつ、足音や連続操作音は耳が疲れない控えめなバランスに整えている。

const jitter = (amt) => (Math.random() * 2 - 1) * amt;
const semiFromPitch = (pitch) => (pitch && pitch !== 1 ? 12 * Math.log2(pitch) : 0);

function playBubbleTone(engine, when, {
  fromHz,
  toHz,
  midHz = null,
  dur = 0.14,
  gain = 0.10,
  type = 'sine',
  filterHz = 1600,
  reverb = 0.12,
} = {}) {
  const ctx = engine.ctx;
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const filt = ctx.createBiquadFilter();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(fromHz, when);
  if (midHz) {
    osc.frequency.exponentialRampToValueAtTime(midHz, when + dur * 0.42);
    osc.frequency.exponentialRampToValueAtTime(toHz, when + dur);
  } else {
    osc.frequency.exponentialRampToValueAtTime(toHz, when + dur);
  }
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(filterHz, when);
  env.gain.setValueAtTime(0.0001, when);
  env.gain.linearRampToValueAtTime(gain, when + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.02);
  osc.connect(filt);
  filt.connect(env);
  engine.connectOutput(env, { bus: 'sfx', pan: jitter(0.06), reverb });
  osc.start(when);
  osc.stop(when + dur + 0.04);
}

function playSoftNoise(engine, when, {
  dur = 0.35,
  filter = 'bandpass',
  fromHz = 1200,
  toHz = 600,
  q = 0.9,
  gain = 0.10,
  reverb = 0.14,
} = {}) {
  const ctx = engine.ctx;
  const buf = engine.getNoiseBuffer();
  if (!ctx || !buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(fromHz, when);
  f.frequency.exponentialRampToValueAtTime(Math.max(80, toHz), when + dur);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.linearRampToValueAtTime(gain, when + Math.min(0.04, dur * 0.25));
  env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  src.connect(f);
  f.connect(env);
  engine.connectOutput(env, { bus: 'sfx', pan: jitter(0.08), reverb });
  src.start(when, Math.random() * 0.25);
  src.stop(when + dur + 0.03);
}

export function createSfxPlayer(engine) {
  let lastStepAt = -1;

  function play(type, { delay = 0, volume = 1, pitch = 1 } = {}) {
    const ctx = engine.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + Math.max(0, delay);
    const v = Math.max(0, Math.min(1.4, volume));
    if (v <= 0.001) return;
    const p = Math.max(0.45, Math.min(2.2, pitch));
    const semi = semiFromPitch(p);
    const pan = jitter(0.08);

    switch (type) {
      case 'pickup': {
        const det = jitter(10);
        engine.playNote('kalimba', 77 + semi, { when: now, gain: 0.26 * v, detuneCents: det, pan, reverb: 0.18 });
        engine.playNote('marimba', 84 + semi, { when: now + 0.068, gain: 0.30 * v, detuneCents: det, pan: -pan, reverb: 0.20 });
        break;
      }

      case 'stamp': {
        engine.duckBgm(0.72, 0.45, 0.70);
        engine.playSample('cajon', { when: now, gain: 0.20 * v, rate: 1.35, filterHz: 1600, reverb: 0.10 });
        const notes = [77, 81, 84, 91];
        notes.forEach((m, i) => {
          const at = now + 0.04 + i * 0.075;
          engine.playNote('marimba', m + semi, { when: at, gain: (0.24 + i * 0.025) * v, pan: (i - 1.5) * 0.09, reverb: 0.22 });
          if (i >= 2) {
            engine.playNote('glock', m + semi, { when: at + 0.01, gain: 0.12 * v, pan: (i - 1.5) * 0.12, reverb: 0.28 });
          }
        });
        break;
      }

      case 'catch': {
        engine.duckBgm(0.74, 0.38, 0.60);
        engine.playSample('puddle', { when: now, gain: 0.24 * v, rate: 1.15 * p, reverb: 0.16 });
        const arp = [72, 77, 81, 84];
        arp.forEach((m, i) => {
          const at = now + 0.05 + i * 0.072;
          engine.playNote('marimba', m + semi, { when: at, gain: 0.28 * v, pan: (i - 1.5) * 0.09, reverb: 0.22 });
          if (i === 3) engine.playNote('glock', m + 12 + semi, { when: at + 0.012, gain: 0.13 * v, reverb: 0.28 });
        });
        break;
      }

      case 'miss': {
        engine.playSample('wood2', { when: now, gain: 0.16 * v, rate: 0.88 * p, filterHz: 2800 });
        engine.playNote('marimba', 69 + semi, { when: now + 0.02, gain: 0.24 * v, dur: 0.19, reverb: 0.14 });
        engine.playNote('marimba', 65 + semi, { when: now + 0.14, gain: 0.21 * v, dur: 0.30, reverb: 0.18 });
        break;
      }

      case 'snowman': {
        engine.duckBgm(0.76, 0.40, 0.65);
        engine.playSample('sleigh', { when: now, gain: 0.15 * v, rate: 1.05 + jitter(0.04), reverb: 0.28 });
        engine.playNote('harp', 72 + semi, { when: now + 0.02, gain: 0.24 * v, pan: -0.12, reverb: 0.26 });
        engine.playNote('glock', 84 + semi, { when: now + 0.04, gain: 0.16 * v, pan: 0.08, reverb: 0.30 });
        engine.playNote('glock', 89 + semi, { when: now + 0.16, gain: 0.19 * v, pan: 0.16, reverb: 0.34 });
        break;
      }

      case 'chime': {
        engine.duckBgm(0.72, 0.65, 0.85);
        const notes = [65, 69, 72, 76, 79, 81, 84];
        notes.forEach((m, i) => {
          const at = now + i * 0.085;
          engine.playNote('harp', m + semi, { when: at, gain: 0.22 * v, pan: (i - 3) * 0.07, reverb: 0.32 });
          if (i >= 3) {
            engine.playNote('glock', m + 12 + semi, { when: at + 0.015, gain: 0.10 * v, pan: (i - 3) * 0.09, reverb: 0.36 });
          }
        });
        break;
      }

      case 'bell': {
        const ok = engine.playSample('handbell', {
          when: now,
          gain: 0.26 * v,
          rate: (1.04 + jitter(0.03)) * p,
          reverb: 0.28,
          pan,
        });
        if (!ok) {
          engine.playNote('glock', 84 + semi, { when: now, gain: 0.20 * v, reverb: 0.28 });
          engine.playNote('glock', 91 + semi, { when: now + 0.09, gain: 0.17 * v, reverb: 0.30 });
        }
        break;
      }

      case 'jump': {
        const r = (1 + jitter(0.05)) * p;
        engine.playSample('cajon', { when: now, gain: 0.18 * v, rate: 1.45 * r, rateEnd: 1.95 * r, rampSec: 0.085, filterHz: 1900, reverb: 0.08 });
        playBubbleTone(engine, now, { fromHz: 250 * r, toHz: 480 * r, dur: 0.095, gain: 0.068 * v, type: 'triangle', filterHz: 1300, reverb: 0.08 });
        break;
      }

      case 'boing': {
        const r = (1 + jitter(0.04)) * p;
        engine.playSample('cajon', { when: now, gain: 0.24 * v, rate: 1.1 * r, rateEnd: 1.8 * r, rampSec: 0.14, filterHz: 2200 });
        engine.playNote('marimba', 65 + semi, { when: now + 0.01, gain: 0.22 * v, dur: 0.16, reverb: 0.14 });
        engine.playNote('marimba', 77 + semi, { when: now + 0.06, gain: 0.20 * v, dur: 0.20, reverb: 0.16 });
        playBubbleTone(engine, now, { fromHz: 195 * r, midHz: 520 * r, toHz: 430 * r, dur: 0.17, gain: 0.085 * v, type: 'sine', filterHz: 1400 });
        break;
      }

      case 'kick': {
        const r = (1 + jitter(0.07)) * p;
        const ok = engine.playSample('cajon', { when: now, gain: 0.26 * v, rate: 1.15 * r, filterHz: 1650, reverb: 0.08 });
        engine.playSample('wood1', { when: now, gain: 0.08 * v, rate: 0.85 * r, filterHz: 1900, reverb: 0.06 });
        if (!ok) playBubbleTone(engine, now, { fromHz: 175 * r, toHz: 75 * r, dur: 0.085, gain: 0.13 * v });
        break;
      }

      case 'bonk': {
        const r = (1 + jitter(0.06)) * p;
        engine.playSample('wood1', { when: now, gain: 0.26 * v, rate: 0.96 * r, filterHz: 2800, reverb: 0.12 });
        engine.playSample('wood2', { when: now + 0.032, gain: 0.18 * v, rate: 0.78 * r, filterHz: 2200, reverb: 0.12 });
        engine.playSample('appleDrop', { when: now, gain: 0.14 * v, rate: 1.15 * r, reverb: 0.08 });
        break;
      }

      case 'eat': {
        const det = jitter(12);
        engine.playSample('dig', { when: now, gain: 0.09 * v, rate: 1.45 * p, dur: 0.10, filterHz: 2800 });
        engine.playNote('kalimba', 72 + semi, { when: now + 0.01, gain: 0.19 * v, dur: 0.14, detuneCents: det, reverb: 0.12 });
        engine.playNote('kalimba', 74 + semi, { when: now + 0.07, gain: 0.20 * v, dur: 0.14, detuneCents: det, reverb: 0.12 });
        engine.playNote('kalimba', 77 + semi, { when: now + 0.13, gain: 0.22 * v, dur: 0.20, detuneCents: det, reverb: 0.16 });
        break;
      }

      case 'spawn': {
        engine.playSample('cork', { when: now, gain: 0.18 * v, rate: 1.12 * p, filterHz: 4000, reverb: 0.14 });
        [69, 72, 77].forEach((m, i) => {
          engine.playNote('marimba', m + semi, { when: now + 0.02 + i * 0.055, gain: 0.21 * v, pan: (i - 1) * 0.10, reverb: 0.18 });
        });
        break;
      }

      case 'emote': {
        const det = jitter(14);
        engine.playNote('kalimba', 77 + semi, { when: now, gain: 0.21 * v, dur: 0.20, detuneCents: det, pan, reverb: 0.18 });
        engine.playSample('wood1', { when: now, gain: 0.045 * v, rate: 1.25 * p, filterHz: 2600, reverb: 0.08 });
        break;
      }

      case 'croak': {
        const r = (1 + jitter(0.06)) * p;
        for (let i = 0; i < 2; i++) {
          const at = now + i * 0.125;
          engine.playSample('wood2', { when: at, gain: (0.15 - i * 0.025) * v, rate: (0.64 + i * 0.06) * r, filterHz: 1500, reverb: 0.16 });
          playBubbleTone(engine, at, {
            fromHz: (245 + i * 22) * r,
            midHz: (330 + i * 26) * r,
            toHz: (180 + i * 14) * r,
            dur: 0.085,
            gain: (0.078 - i * 0.012) * v,
            type: 'triangle',
            filterHz: 850,
            reverb: 0.16,
          });
        }
        break;
      }

      case 'chirp': {
        const ok = engine.playSample('sparrow', {
          when: now,
          gain: 0.22 * v,
          rate: (0.96 + jitter(0.08)) * p,
          pan: jitter(0.24),
          reverb: 0.22,
        });
        if (!ok) {
          playBubbleTone(engine, now, { fromHz: 2200 * p, toHz: 3000 * p, dur: 0.05, gain: 0.03 * v, filterHz: 3800 });
          playBubbleTone(engine, now + 0.09, { fromHz: 2400 * p, toHz: 3200 * p, dur: 0.055, gain: 0.028 * v, filterHz: 3800 });
        }
        break;
      }

      case 'plop': {
        const r = (1 + jitter(0.06)) * p;
        engine.playSample('cork', { when: now, gain: 0.34 * v, rate: 0.92 * r, filterHz: 2600, dur: 0.16, reverb: 0.22 });
        playBubbleTone(engine, now, { fromHz: 480 * r, midHz: 230 * r, toHz: 650 * r, dur: 0.135, gain: 0.19 * v, type: 'sine', filterHz: 1850, reverb: 0.22 });
        break;
      }

      case 'puddle': {
        const r = (1 + jitter(0.08)) * p;
        const ok = engine.playSample('puddle', { when: now, gain: 0.72 * v, rate: r, pan, reverb: 0.18 });
        playBubbleTone(engine, now, { fromHz: 610 * r, toHz: 320 * r, dur: 0.085, gain: 0.105 * v, reverb: 0.16 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.22, filter: 'lowpass', fromHz: 2100, toHz: 460, gain: 0.14 * v });
        break;
      }

      case 'splash': {
        const r = (1 + jitter(0.05)) * p;
        const ok = engine.playSample('splash', { when: now, gain: 0.88 * v, rate: r, pan, reverb: 0.24 });
        playBubbleTone(engine, now, { fromHz: 320 * r, midHz: 150 * r, toHz: 410 * r, dur: 0.175, gain: 0.15 * v, reverb: 0.22 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.40, filter: 'lowpass', fromHz: 1650, toHz: 300, gain: 0.18 * v });
        break;
      }

      case 'dig': {
        const r = (1 + jitter(0.09)) * p;
        const ok = engine.playSample('dig', { when: now, gain: 0.26 * v, rate: r, pan, reverb: 0.10 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.30, filter: 'bandpass', fromHz: 820, toHz: 400, gain: 0.09 * v });
        break;
      }

      case 'rustle': {
        const r = (1 + jitter(0.06)) * p;
        const ok = engine.playSample('rustle', { when: now, gain: 0.28 * v, rate: r, pan, reverb: 0.18 });
        engine.playSample('rustle', { when: now + 0.17, gain: 0.17 * v, rate: r * 1.12, pan: -pan, reverb: 0.18 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.42, filter: 'bandpass', fromHz: 2200, toHz: 1300, gain: 0.07 * v });
        break;
      }

      case 'pop': {
        const r = (1 + jitter(0.07)) * p;
        const ok = p >= 1.15
          ? engine.playSample('cork', { when: now, gain: 0.26 * v, rate: 0.92 * r, reverb: 0.12 })
          : engine.playSample('box', { when: now, gain: 0.28 * v, rate: r, reverb: 0.10 });
        playBubbleTone(engine, now, { fromHz: 185 * r, toHz: 95 * r, dur: 0.08, gain: 0.06 * v, reverb: 0.08 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.15, filter: 'lowpass', fromHz: 850, toHz: 220, gain: 0.09 * v });
        break;
      }

      case 'scratch': {
        const r = (1 + jitter(0.08)) * p;
        const ok = engine.playSample('scratch', { when: now, gain: 0.22 * v, rate: r, pan, reverb: 0.10 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.36, filter: 'bandpass', fromHz: 2200, toHz: 1400, gain: 0.065 * v });
        break;
      }

      case 'swing': {
        const r = (1 + jitter(0.06)) * p;
        const ok = engine.playSample('swing', { when: now, gain: 0.18 * v, rate: r, pan, reverb: 0.18 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.34, filter: 'bandpass', fromHz: 460, toHz: 820, gain: 0.05 * v });
        break;
      }

      case 'whoosh': {
        const r = (1 + jitter(0.05)) * p;
        const ok = engine.playSample('fireWhoosh', { when: now, gain: 0.28 * v, rate: r, reverb: 0.18 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.56, filter: 'lowpass', fromHz: 300, toHz: 1300, gain: 0.10 * v });
        break;
      }

      case 'fizzle': {
        playSoftNoise(engine, now, { dur: 0.80, filter: 'bandpass', fromHz: 2200, toHz: 3400, q: 0.7, gain: 0.065 * v, reverb: 0.18 });
        break;
      }

      case 'crackle': {
        const r = (1.35 + jitter(0.24)) * p;
        const ok = engine.playSample('wood2', { when: now, gain: 0.075 * v, rate: r, highpassHz: 1200, filterHz: 4800, dur: 0.06, pan: jitter(0.20), reverb: 0.14 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.045, filter: 'bandpass', fromHz: 2800, toHz: 1900, q: 1.6, gain: 0.03 * v });
        break;
      }

      case 'step_grass': {
        // さりげない肉球の「ぽふっ」：連打防止＋控えめな音量でBGMの邪魔をしない。
        if (now - lastStepAt < 0.24) return;
        lastStepAt = now;
        engine.playSample('stepGrass', {
          when: now,
          gain: 0.20 * v,
          rate: (0.94 + jitter(0.09)) * p,
          pan: jitter(0.08),
          reverb: 0.04,
        });
        break;
      }

      case 'step_snow': {
        if (now - lastStepAt < 0.24) return;
        lastStepAt = now;
        engine.playSample('stepSnow', {
          when: now,
          gain: 0.22 * v,
          rate: (0.95 + jitter(0.08)) * p,
          pan: jitter(0.08),
          reverb: 0.06,
        });
        break;
      }

      case 'page': {
        engine.playSample('page', { when: now, gain: 0.22 * v, rate: 0.98 + jitter(0.04), reverb: 0.10 });
        break;
      }

      case 'shutter': {
        engine.playSample('shutter', { when: now, gain: 0.26 * v, rate: 1.0 + jitter(0.02), reverb: 0.10 });
        break;
      }

      case 'ui': {
        engine.playSample('wood1', { when: now, gain: 0.10 * v, rate: (1.28 + jitter(0.04)) * p, filterHz: 3200, reverb: 0.06 });
        break;
      }

      // つり：巻くたびの小さな音（pitch で高さが上がる）。
      case 'reel': {
        engine.playSample('wood1', { when: now, gain: 0.07 * v, rate: 1.7 * p, filterHz: 3400, reverb: 0.04 });
        playBubbleTone(engine, now, { fromHz: 520 * p, toHz: 610 * p, dur: 0.05, gain: 0.035 * v, type: 'triangle', filterHz: 2400, reverb: 0.06 });
        break;
      }

      // つり：浮きが「ずぼっ」と沈む。
      case 'bite': {
        const r = (1 + jitter(0.04)) * p;
        engine.playSample('cork', { when: now, gain: 0.4 * v, rate: 0.7 * r, filterHz: 2200, dur: 0.2, reverb: 0.2 });
        playBubbleTone(engine, now, { fromHz: 420 * r, midHz: 150 * r, toHz: 260 * r, dur: 0.2, gain: 0.22 * v, type: 'sine', filterHz: 1500, reverb: 0.2 });
        engine.playSample('puddle', { when: now + 0.03, gain: 0.3 * v, rate: 0.85 * r, reverb: 0.18 });
        break;
      }

      // つり：糸が「ぷつん」と切れる。
      case 'snap': {
        engine.playSample('wood2', { when: now, gain: 0.2 * v, rate: 1.9 * p, filterHz: 4200, dur: 0.06, reverb: 0.08 });
        playBubbleTone(engine, now, { fromHz: 1400 * p, toHz: 420 * p, dur: 0.09, gain: 0.07 * v, type: 'triangle', filterHz: 3200, reverb: 0.12 });
        engine.playNote('marimba', 62 + semi, { when: now + 0.1, gain: 0.18 * v, dur: 0.28, reverb: 0.16 });
        break;
      }

      // 夜：流れ星が「きららん…」と流れる。
      case 'star': {
        [96, 91, 88, 84].forEach((m, i) => {
          engine.playNote('glock', m + semi, { when: now + i * 0.07, gain: (0.13 - i * 0.02) * v, pan: 0.3 - i * 0.2, reverb: 0.42 });
        });
        engine.playNote('harp', 76 + semi, { when: now + 0.05, gain: 0.1 * v, reverb: 0.4 });
        break;
      }

      // 夜：フクロウの「ホー…」。
      case 'hoot': {
        playBubbleTone(engine, now, { fromHz: 420 * p, midHz: 440 * p, toHz: 370 * p, dur: 0.34, gain: 0.1 * v, type: 'sine', filterHz: 900, reverb: 0.36 });
        playBubbleTone(engine, now + 0.46, { fromHz: 390 * p, midHz: 405 * p, toHz: 330 * p, dur: 0.42, gain: 0.085 * v, type: 'sine', filterHz: 850, reverb: 0.4 });
        break;
      }

      // 明け方：しずくが鼻にあたって「くしゅん」。
      case 'sneeze': {
        playSoftNoise(engine, now, { dur: 0.2, filter: 'bandpass', fromHz: 2600, toHz: 1300, q: 1.1, gain: 0.12 * v, reverb: 0.1 });
        playBubbleTone(engine, now, { fromHz: 760 * p, toHz: 320 * p, dur: 0.12, gain: 0.06 * v, type: 'triangle', filterHz: 2000, reverb: 0.1 });
        break;
      }

      // 明け方：しずくがはじける。
      case 'dew': {
        engine.playNote('kalimba', 84 + semi, { when: now, gain: 0.18 * v, reverb: 0.3 });
        engine.playNote('glock', 91 + semi, { when: now + 0.06, gain: 0.12 * v, reverb: 0.36 });
        engine.playNote('glock', 96 + semi, { when: now + 0.13, gain: 0.08 * v, reverb: 0.4 });
        break;
      }

      default: {
        engine.playNote('kalimba', 77 + semi, { when: now, gain: 0.20 * v, dur: 0.18, pan, reverb: 0.16 });
        break;
      }
    }
  }

  return { play };
}
