let soundEnabled = true;
let audioCtx = null;

function ensureAudioCtx() {
  if (!soundEnabled) return null;
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch (_) {
    return null;
  }
}

let noiseBuffer = null;

// 水しぶきや葉っぱの音に使う、短いホワイトノイズ。
function playNoise(ctx, out, now, { duration, filter, from, to, q = 1, volume, bursts = 1 }) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .8), ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const band = ctx.createBiquadFilter();
  band.type = filter;
  band.Q.value = q;
  band.frequency.setValueAtTime(from, now);
  band.frequency.exponentialRampToValueAtTime(to, now + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(.0001, now);
  for (let i = 0; i < bursts; i++) {
    const at = now + i * duration / bursts;
    gain.gain.exponentialRampToValueAtTime(volume, at + .02);
    gain.gain.exponentialRampToValueAtTime(.0005, at + duration / bursts);
  }
  src.connect(band);
  band.connect(gain);
  gain.connect(out);
  src.start(now);
  src.stop(now + duration + .02);
}

const NOISES = {
  splash: { duration: .5, filter: 'lowpass', from: 1700, to: 260, volume: .2 },
  rustle: { duration: .55, filter: 'bandpass', from: 3200, to: 1800, q: .8, volume: .07, bursts: 3 },
  swing: { duration: .42, filter: 'bandpass', from: 420, to: 900, q: 1.4, volume: .045 },
  // 水たまりをふむ「ぴちゃ」。
  puddle: { duration: .26, filter: 'lowpass', from: 2600, to: 420, volume: .1 },
  // 土をほる・つめをとぐ。
  dig: { duration: .42, filter: 'bandpass', from: 900, to: 420, q: .9, volume: .1, bursts: 3 },
  scratch: { duration: .5, filter: 'bandpass', from: 3000, to: 1700, q: 1.3, volume: .05, bursts: 4 },
  // 段ボールの「ぽすっ」。
  pop: { duration: .16, filter: 'lowpass', from: 900, to: 200, volume: .12 },
  // たき火がつく・雨で消える・ぱちぱち。
  whoosh: { duration: .7, filter: 'lowpass', from: 300, to: 1600, q: .7, volume: .13 },
  fizzle: { duration: .9, filter: 'highpass', from: 2400, to: 5200, q: .6, volume: .05 },
  crackle: { duration: .05, filter: 'bandpass', from: 3600, to: 2400, q: 2, volume: .05 },
};
// 雑音に短い音を重ねるもの。
const NOISE_WITH_TONE = new Set(['splash', 'puddle', 'pop']);

export function playSfx(type, { delay = 0, volume = 1, pitch = 1 } = {}) {
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delay;
    // こだまは同じ音を小さく、少し低くして遅らせる。
    const out = ctx.createGain();
    out.gain.value = volume;
    out.connect(ctx.destination);
    if (NOISES[type]) {
      playNoise(ctx, out, now, NOISES[type]);
      if (!NOISE_WITH_TONE.has(type)) return;
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (pitch !== 1) osc.detune.value = 1200 * Math.log2(pitch);
    osc.connect(gain);
    gain.connect(out);

    if (type === 'splash') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(330, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + .18);
      gain.gain.setValueAtTime(.07, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .2);
      osc.start(now);
      osc.stop(now + .21);
    } else if (type === 'puddle') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + .08);
      gain.gain.setValueAtTime(.045, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .1);
      osc.start(now);
      osc.stop(now + .11);
    } else if (type === 'pop') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + .12);
      gain.gain.setValueAtTime(.1, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .14);
      osc.start(now);
      osc.stop(now + .15);
    } else if (type === 'croak') {
      // かえるの「ケロッ ケロ」。
      osc.type = 'square';
      osc.frequency.setValueAtTime(235, now);
      osc.frequency.exponentialRampToValueAtTime(150, now + .08);
      osc.frequency.setValueAtTime(245, now + .12);
      osc.frequency.exponentialRampToValueAtTime(160, now + .2);
      gain.gain.setValueAtTime(.04, now);
      gain.gain.setValueAtTime(.001, now + .085);
      gain.gain.setValueAtTime(.035, now + .12);
      gain.gain.exponentialRampToValueAtTime(.001, now + .21);
      osc.start(now);
      osc.stop(now + .22);
    } else if (type === 'chime') {
      // にじが出たときの、のぼっていく四つの音。
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1046.5, now);
      osc.frequency.setValueAtTime(1318.5, now + .13);
      osc.frequency.setValueAtTime(1568, now + .26);
      osc.frequency.setValueAtTime(2093, now + .39);
      gain.gain.setValueAtTime(.05, now);
      gain.gain.setValueAtTime(.05, now + .45);
      gain.gain.exponentialRampToValueAtTime(.001, now + 1.2);
      osc.start(now);
      osc.stop(now + 1.21);
    } else if (type === 'plop') {
      // 浮きが沈む「ぽちゃん」。
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(170, now + .1);
      gain.gain.setValueAtTime(.09, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .13);
      osc.start(now);
      osc.stop(now + .14);
    } else if (type === 'pickup') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1318.5, now + .07);
      gain.gain.setValueAtTime(.06, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .2);
      osc.start(now);
      osc.stop(now + .21);
    } else if (type === 'bonk') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + .07);
      gain.gain.setValueAtTime(.07, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .1);
      osc.start(now);
      osc.stop(now + .11);
    } else if (type === 'chirp') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2500, now);
      osc.frequency.exponentialRampToValueAtTime(3400, now + .04);
      osc.frequency.setValueAtTime(2700, now + .09);
      osc.frequency.exponentialRampToValueAtTime(3600, now + .13);
      gain.gain.setValueAtTime(.025, now);
      gain.gain.setValueAtTime(.001, now + .055);
      gain.gain.setValueAtTime(.022, now + .09);
      gain.gain.exponentialRampToValueAtTime(.001, now + .15);
      osc.start(now);
      osc.stop(now + .16);
    } else if (type === 'catch') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.setValueAtTime(783.99, now + .08);
      osc.frequency.setValueAtTime(1046.5, now + .16);
      gain.gain.setValueAtTime(.075, now);
      gain.gain.setValueAtTime(.075, now + .2);
      gain.gain.exponentialRampToValueAtTime(.001, now + .42);
      osc.start(now);
      osc.stop(now + .43);
    } else if (type === 'miss') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + .28);
      gain.gain.setValueAtTime(.05, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .3);
      osc.start(now);
      osc.stop(now + .31);
    } else if (type === 'stamp') {
      // あそび帳に新しいページが増えたとき。
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1046.5, now);
      osc.frequency.setValueAtTime(1318.5, now + .09);
      osc.frequency.setValueAtTime(1568, now + .18);
      gain.gain.setValueAtTime(.055, now);
      gain.gain.setValueAtTime(.055, now + .22);
      gain.gain.exponentialRampToValueAtTime(.001, now + .55);
      osc.start(now);
      osc.stop(now + .56);
    } else if (type === 'snowman') {
      // Two soft music-box notes for a finished snowman.
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(783.99, now);
      osc.frequency.setValueAtTime(1046.5, now + .12);
      gain.gain.setValueAtTime(.07, now);
      gain.gain.setValueAtTime(.07, now + .12);
      gain.gain.exponentialRampToValueAtTime(.001, now + .5);
      osc.start(now);
      osc.stop(now + .51);
    } else if (type === 'bell') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1050, now);
      osc.frequency.setValueAtTime(1570, now + .11);
      gain.gain.setValueAtTime(.05, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .46);
      osc.start(now);
      osc.stop(now + .47);
    } else if (type === 'jump') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.11);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (type === 'boing') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.16);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (type === 'kick') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.10);
    } else if (type === 'eat') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.06);
      osc.frequency.setValueAtTime(783.99, now + 0.12);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (type === 'spawn') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(554.37, now + 0.05);
      osc.frequency.setValueAtTime(880, now + 0.10);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
      osc.start(now);
      osc.stop(now + 0.21);
    } else {
      // 'emote' cute blip
      osc.type = 'sine';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.07);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.10);
    }
  } catch (_) {}
}

// 雨の音。広場で雨がふっている間だけ、やわらかい雑音を流し続ける。
let rainLoop = null;
let rainWanted = false;
function syncRainSound() {
  const want = rainWanted && soundEnabled;
  if (want && !rainLoop) {
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      const length = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let low = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        low = (low + .02 * white) / 1.02;
        data[i] = low * 3.2 + white * .22;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 240;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 1900;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(.05, ctx.currentTime + 1.6);
      src.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      rainLoop = { src, gain };
    } catch (_) {
      rainLoop = null;
    }
  } else if (!want && rainLoop) {
    const { src, gain } = rainLoop;
    rainLoop = null;
    try {
      const now = audioCtx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(.0001, now + .9);
      src.stop(now + .95);
    } catch (_) {}
  }
}

export function setRainSound(on) {
  rainWanted = Boolean(on);
  syncRainSound();
}

// ブラウザは最初の操作があるまで音を止めている。最初のタップやキーで、雨の音も鳴りはじめる。
if (typeof window !== 'undefined') {
  const wake = () => {
    if (audioCtx?.state === 'suspended' && soundEnabled) audioCtx.resume().catch(() => {});
  };
  window.addEventListener('pointerdown', wake, { passive: true });
  window.addEventListener('keydown', wake);
}

export function toggleAudio() {
  soundEnabled = !soundEnabled;
  syncRainSound();
  return soundEnabled;
}

export function setAudioEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  syncRainSound();
  return soundEnabled;
}
