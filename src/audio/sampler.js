// 実楽器サンプル・ミニチュア環境音・ステレオBGMを自然なバランスで鳴らすWeb Audioエンジン。

const BASE_URL = new URL('../../assets/audio/', import.meta.url);

// 実測したコンサートピッチ（A4=440Hz, C4=60）に合わせた効果音用楽器ゾーン表。
export const INSTRUMENTS = {
  marimba: [
    { midi: 65, file: 'inst/marimba-65.mp3' },
    { midi: 72, file: 'inst/marimba-72.mp3' },
    { midi: 79, file: 'inst/marimba-79.mp3' },
    { midi: 89, file: 'inst/marimba-89.mp3' },
  ],
  kalimba: [
    { midi: 66.44, file: 'inst/kalimba-66.mp3' },
    { midi: 68.86, file: 'inst/kalimba-69.mp3' },
    { midi: 72.97, file: 'inst/kalimba-73.mp3' },
    { midi: 78.47, file: 'inst/kalimba-78.mp3' },
  ],
  harp: [
    { midi: 60, file: 'inst/harp-60.mp3' },
    { midi: 66, file: 'inst/harp-66.mp3' },
    { midi: 72, file: 'inst/harp-72.mp3' },
    { midi: 78, file: 'inst/harp-78.mp3' },
  ],
  glock: [
    { midi: 79, file: 'inst/glock-79.mp3' },
    { midi: 84, file: 'inst/glock-84.mp3' },
    { midi: 91, file: 'inst/glock-91.mp3' },
  ],
};

export const ONE_SHOTS = {
  wood1: 'inst/wood1.mp3',
  wood2: 'inst/wood2.mp3',
  cajon: 'inst/cajon.mp3',
  sleigh: 'inst/sleigh.mp3',
  handbell: 'inst/handbell.mp3',
  puddle: 'sfx/puddle.mp3',
  splash: 'sfx/splash.mp3',
  dig: 'sfx/dig.mp3',
  rustle: 'sfx/rustle.mp3',
  box: 'sfx/box.mp3',
  cork: 'sfx/cork.mp3',
  scratch: 'sfx/scratch.mp3',
  swing: 'sfx/swing.mp3',
  page: 'sfx/page.mp3',
  stepGrass: 'sfx/step-grass.mp3?v=2',
  stepSnow: 'sfx/step-snow.mp3?v=2',
  shutter: 'sfx/shutter.mp3',
  sparrow: 'sfx/sparrow.mp3',
  fireWhoosh: 'sfx/fire-whoosh.mp3',
  appleDrop: 'sfx/apple-drop.mp3',
};

export const LOOPS = {
  rain: 'sfx/rain-loop.mp3?v=3',
  campfire: 'sfx/campfire-loop.mp3',
};

export const BGM_TRACKS = {
  day: 'bgm/day.mp3?v=4',
  evening: 'bgm/evening.mp3?v=4',
  rain: 'bgm/rain.mp3?v=4',
  snow: 'bgm/snow.mp3?v=4',
  studio: 'bgm/studio.mp3?v=4',
  napHunt: 'bgm/nap.mp3?v=4',
};

// MP3先頭のエンコーダ無音を削り、アタックの遅れをなくす。
function trimLeadingSilence(ctx, buffer) {
  const sr = buffer.sampleRate;
  const chCount = buffer.numberOfChannels;
  const src0 = buffer.getChannelData(0);
  const maxScan = Math.min(src0.length, Math.floor(sr * 0.08));
  let start = 0;
  for (let i = 0; i < maxScan; i++) {
    if (Math.abs(src0[i]) > 0.002) {
      start = Math.max(0, i - Math.floor(sr * 0.0015));
      break;
    }
  }
  const len = buffer.length - start;
  if (start === 0 || len < 64) return buffer;
  const out = ctx.createBuffer(chCount, len, sr);
  const ramp = Math.min(len, Math.floor(sr * 0.0015));
  for (let ch = 0; ch < chCount; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src.subarray(start));
    for (let i = 0; i < ramp; i++) dst[i] *= i / ramp;
  }
  return out;
}

// ループ音声の端を全チャンネル等電力クロスフェードし、ステレオBGMや環境音の繋ぎ目を滑らかにする。
function makeSeamlessLoop(ctx, buffer, xfadeSec = 0.24) {
  const sr = buffer.sampleRate;
  const chCount = buffer.numberOfChannels;
  const trimHead = Math.min(Math.floor(sr * 0.05), Math.floor(buffer.length * 0.02));
  const trimTail = Math.min(Math.floor(sr * 0.05), Math.floor(buffer.length * 0.02));
  const usableLen = buffer.length - trimHead - trimTail;
  const xfade = Math.min(Math.floor(sr * xfadeSec), Math.floor(usableLen * 0.12));
  const len = usableLen - xfade;
  if (len < sr) return buffer;
  const out = ctx.createBuffer(chCount, len, sr);
  for (let ch = 0; ch < chCount; ch++) {
    const usable = buffer.getChannelData(ch).subarray(trimHead, buffer.length - trimTail);
    const dst = out.getChannelData(ch);
    dst.set(usable.subarray(0, len));
    for (let i = 0; i < xfade; i++) {
      const t = i / xfade;
      const fadeIn = Math.sin(t * Math.PI * 0.5);
      const fadeOut = Math.cos(t * Math.PI * 0.5);
      dst[i] = usable[i] * fadeIn + usable[len + i] * fadeOut;
    }
  }
  return out;
}

// ごく自然で圧迫感のない、短い木漏れ日ルームリバーブIR。
function buildCozyImpulse(ctx) {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * 0.78);
  const ir = ctx.createBuffer(2, length, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let lp = 0;
    const damp = 0.20;
    let seed = ch === 0 ? 1337 : 7331;
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = (seed / 1073741823.5) - 1;
      lp += damp * (white - lp);
      const t = i / length;
      const env = Math.pow(1 - t, 3.4) * (i < sr * 0.012 ? i / (sr * 0.012) : 1);
      data[i] = lp * env * 0.34;
    }
  }
  return ir;
}

export function createAudioEngine() {
  let ctx = null;
  let buses = null;
  let warmCutoff = 13500;
  let noiseBuf = null;
  const buffers = new Map();
  const inflight = new Map();
  const rawBytes = new Map();
  const rawInflight = new Map();
  const stateListeners = new Set();
  let preloadStarted = false;

  function fetchRaw(relPath) {
    if (rawBytes.has(relPath)) return Promise.resolve(rawBytes.get(relPath));
    if (rawInflight.has(relPath)) return rawInflight.get(relPath);
    const url = new URL(relPath, BASE_URL).href;
    const p = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => {
        if (arr) rawBytes.set(relPath, arr);
        return arr;
      })
      .catch(() => null)
      .finally(() => rawInflight.delete(relPath));
    rawInflight.set(relPath, p);
    return p;
  }

  function onRunning(fn) {
    stateListeners.add(fn);
    return () => stateListeners.delete(fn);
  }

  function notifyIfRunning() {
    if (ctx && ctx.state === 'running') {
      for (const fn of stateListeners) {
        try { fn(); } catch { /* ignore */ }
      }
    }
  }

  function isRunning() {
    return Boolean(ctx && ctx.state === 'running');
  }

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().then(notifyIfRunning).catch(() => {});
      }
      return ctx;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      ctx.addEventListener?.('statechange', notifyIfRunning);

      const master = ctx.createGain();
      master.gain.value = 0.90;

      const warmFilter = ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.value = warmCutoff;
      warmFilter.Q.value = 0.4;

      // 普段のダイナミクスを潰さず、ピークだけ守る透明なセーフティリミッター。
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;

      master.connect(warmFilter);
      warmFilter.connect(limiter);
      limiter.connect(ctx.destination);

      const reverb = ctx.createConvolver();
      reverb.buffer = buildCozyImpulse(ctx);
      const reverbGain = ctx.createGain();
      reverbGain.gain.value = 0.18;
      reverb.connect(reverbGain);
      reverbGain.connect(master);

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.86;
      sfxBus.connect(master);

      // BGMは-19 LUFSに整えたステレオ音源。水音や効果音が映える控えめな音量にする。
      const bgmBus = ctx.createGain();
      bgmBus.gain.value = 0.27;
      bgmBus.connect(master);

      const bgmDuck = ctx.createGain();
      bgmDuck.gain.value = 1;
      bgmDuck.connect(bgmBus);

      const ambienceBus = ctx.createGain();
      ambienceBus.gain.value = 0.68;
      ambienceBus.connect(master);

      buses = { master, warmFilter, reverb, sfxBus, bgmBus, bgmDuck, ambienceBus };
      if (ctx.state === 'suspended') {
        ctx.resume().then(notifyIfRunning).catch(() => {});
      } else {
        notifyIfRunning();
      }
      return ctx;
    } catch {
      return null;
    }
  }

  function getNoiseBuffer() {
    const c = ensureContext();
    if (!c) return null;
    if (!noiseBuf) {
      const len = Math.floor(c.sampleRate * 1.0);
      noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        d[i] = (b0 + b1 + b2 + w * 0.14) * 0.9;
      }
    }
    return noiseBuf;
  }

  function loadFile(relPath, { loop = false, xfadeSec = 0.24 } = {}) {
    if (buffers.has(relPath)) return Promise.resolve(buffers.get(relPath));
    if (inflight.has(relPath)) return inflight.get(relPath);
    const c = ensureContext();
    if (!c) return Promise.resolve(null);
    const p = fetchRaw(relPath)
      .then((arr) => {
        if (!arr) return null;
        // decodeAudioDataはArrayBufferをdetachするため複製して渡す。
        return c.decodeAudioData(arr.slice(0));
      })
      .then((decoded) => {
        if (!decoded) return null;
        const processed = loop ? makeSeamlessLoop(c, decoded, xfadeSec) : trimLeadingSilence(c, decoded);
        buffers.set(relPath, processed);
        rawBytes.delete(relPath);
        return processed;
      })
      .catch(() => null)
      .finally(() => inflight.delete(relPath));
    inflight.set(relPath, p);
    return p;
  }

  function preloadSfx(priorityFiles = []) {
    if (!ensureContext()) return;
    for (const f of priorityFiles) loadFile(f);
    if (preloadStarted) return;
    preloadStarted = true;
    const allInst = Object.values(INSTRUMENTS).flat().map((z) => z.file);
    const allShots = Object.values(ONE_SHOTS);
    const queue = [...new Set([...priorityFiles, ...allInst, ...allShots])];
    let idx = 0;
    const step = () => {
      const batch = queue.slice(idx, idx + 4);
      idx += 4;
      if (!batch.length) return;
      Promise.all(batch.map((f) => loadFile(f))).then(() => {
        if (idx < queue.length) setTimeout(step, 35);
      });
    };
    step();
  }

  function setRetroWarmth(retro) {
    warmCutoff = retro ? 9600 : 13800;
    if (buses && ctx) {
      buses.warmFilter.frequency.setTargetAtTime(warmCutoff, ctx.currentTime, 0.25);
    }
  }

  function duckBgm(depth = 0.72, holdSec = 0.35, releaseSec = 0.65) {
    if (!buses || !ctx) return;
    const g = buses.bgmDuck.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.25, g.value), now);
    g.linearRampToValueAtTime(depth, now + 0.06);
    g.setValueAtTime(depth, now + 0.06 + holdSec);
    g.linearRampToValueAtTime(1, now + 0.06 + holdSec + releaseSec);
  }

  function connectOutput(node, { bus = 'sfx', pan = 0, reverb = 0.14 } = {}) {
    const c = ctx;
    if (!c || !buses) return;
    const dest = bus === 'bgm' ? buses.bgmDuck : bus === 'ambience' ? buses.ambienceBus : buses.sfxBus;
    let tail = node;
    if (pan && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      tail.connect(p);
      tail = p;
    }
    tail.connect(dest);
    if (reverb > 0.005) {
      const send = c.createGain();
      send.gain.value = reverb;
      tail.connect(send);
      send.connect(buses.reverb);
    }
  }

  function playWarmFallback(midi, { when, gain = 0.22, dur = 0.24, bus = 'sfx', pan = 0, reverb = 0.12 } = {}) {
    const c = ctx;
    if (!c || !buses) return;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const osc = c.createOscillator();
    const filt = c.createBiquadFilter();
    const env = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(Math.min(2400, freq * 3.0), when);
    filt.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 1.15), when + dur);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(gain * 0.45, when + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.04);
    osc.connect(filt);
    filt.connect(env);
    connectOutput(env, { bus, pan, reverb });
    osc.start(when);
    osc.stop(when + dur + 0.06);
  }

  function pickZone(instName, midi) {
    const zones = INSTRUMENTS[instName];
    if (!zones) return null;
    let best = zones[0];
    let bestDist = Math.abs(midi - best.midi);
    for (let i = 1; i < zones.length; i++) {
      const d = Math.abs(midi - zones[i].midi);
      if (d < bestDist) {
        best = zones[i];
        bestDist = d;
      }
    }
    return best;
  }

  function playNote(instName, midi, {
    when = null,
    gain = 0.35,
    dur = null,
    bus = 'sfx',
    pan = 0,
    detuneCents = 0,
    reverb = 0.16,
    filterHz = null,
    allowFallback = true,
  } = {}) {
    const c = ensureContext();
    if (!c || !buses) return false;
    const t = when ?? c.currentTime;
    const zone = pickZone(instName, midi);
    if (!zone) return false;
    const buf = buffers.get(zone.file);
    if (!buf) {
      loadFile(zone.file);
      if (allowFallback) playWarmFallback(midi, { when: t, gain, dur: dur ?? 0.26, bus, pan, reverb });
      return false;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const semi = midi - zone.midi + detuneCents / 100;
    const rate = Math.pow(2, semi / 12);
    src.playbackRate.setValueAtTime(rate, t);

    let chain = src;
    if (filterHz) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterHz, t);
      chain.connect(f);
      chain = f;
    }

    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + 0.005);

    const naturalDur = buf.duration / Math.max(0.25, rate);
    const stopAt = dur ? Math.min(naturalDur, dur + 0.24) : naturalDur;
    if (dur && dur < naturalDur - 0.06) {
      env.gain.setValueAtTime(Math.max(0.0002, gain), t + dur);
      env.gain.exponentialRampToValueAtTime(0.0001, t + stopAt);
    }

    chain.connect(env);
    connectOutput(env, { bus, pan, reverb });
    src.start(t);
    src.stop(t + stopAt + 0.03);
    return true;
  }

  function playSample(name, {
    when = null,
    gain = 0.4,
    rate = 1,
    rateEnd = null,
    rampSec = 0.12,
    bus = 'sfx',
    pan = 0,
    reverb = 0.10,
    filterHz = null,
    highpassHz = null,
    dur = null,
  } = {}) {
    const c = ensureContext();
    if (!c || !buses) return false;
    const rel = ONE_SHOTS[name];
    if (!rel) return false;
    const buf = buffers.get(rel);
    if (!buf) {
      loadFile(rel);
      return false;
    }
    const t = when ?? c.currentTime;
    const src = c.createBufferSource();
    src.buffer = buf;
    const r0 = Math.max(0.25, Math.min(3.5, rate));
    src.playbackRate.setValueAtTime(r0, t);
    if (rateEnd && rateEnd > 0.2) {
      src.playbackRate.exponentialRampToValueAtTime(Math.max(0.25, Math.min(3.5, rateEnd)), t + rampSec);
    }

    let chain = src;
    if (highpassHz) {
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(highpassHz, t);
      chain.connect(hp);
      chain = hp;
    }
    if (filterHz) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(filterHz, t);
      chain.connect(lp);
      chain = lp;
    }

    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + 0.005);
    const maxLen = buf.duration / r0;
    const playLen = dur ? Math.min(maxLen, dur) : maxLen;
    if (dur && dur < maxLen - 0.03) {
      const relStart = Math.max(0.01, playLen - 0.05);
      env.gain.setValueAtTime(Math.max(0.0002, gain), t + relStart);
      env.gain.exponentialRampToValueAtTime(0.0001, t + playLen);
    }

    chain.connect(env);
    connectOutput(env, { bus, pan, reverb });
    src.start(t);
    src.stop(t + playLen + 0.03);
    return true;
  }

  return {
    ensureContext,
    isRunning,
    onRunning,
    fetchRaw,
    get ctx() { return ctx; },
    get buses() { return buses; },
    getNoiseBuffer,
    loadFile,
    preloadSfx,
    setRetroWarmth,
    duckBgm,
    connectOutput,
    playNote,
    playSample,
  };
}
