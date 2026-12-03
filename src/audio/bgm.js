// CC0実楽器サンプルによる適応型こもれびBGMエンジン。
// 昼・夕方・雨・雪・スタジオ・かくれんぼに応じて、同じヘ長調（F Major）のまま
// 楽器構成・拍子・テンポがやさしく切り替わる。

// すべての楽曲は1ステップ=8分音符（0.5拍）で記述し、休符と呼吸をたっぷり取る。
// コード表の各エントリ: { bass, chord: [midi...] }

// ---------- 1. ひだまりの広場（昼 · 4/4 · 94 BPM · 16小節） ----------
// A Short Hike × どうぶつの森ふうの、木琴と小さな弦のさんぽ曲。
const DAY_CHORDS = [
  // A (1-8)
  { bass: 41, chord: [57, 60, 64] }, // Fmaj7
  { bass: 50, chord: [57, 60, 64] }, // Dm9
  { bass: 43, chord: [58, 62, 65] }, // Gm7
  { bass: 48, chord: [58, 62, 65] }, // C9sus4
  { bass: 41, chord: [57, 60, 64] }, // Fmaj7
  { bass: 45, chord: [57, 60, 64] }, // Am7
  { bass: 46, chord: [57, 62, 65] }, // Bbmaj7
  { bass: 48, chord: [57, 60, 64] }, // C6/9
  // B (9-16)
  { bass: 46, chord: [57, 62, 65] }, // Bbmaj7
  { bass: 45, chord: [57, 60, 64] }, // Am7
  { bass: 43, chord: [58, 62, 65] }, // Gm7
  { bass: 41, chord: [57, 60, 64] }, // Fmaj7
  { bass: 46, chord: [57, 62, 65] }, // Bbmaj7
  { bass: 45, chord: [57, 60, 64] }, // Am7
  { bass: 43, chord: [58, 62, 65] }, // Gm7
  { bass: 48, chord: [55, 58, 62] }, // C9
];

// [bar(0-15), step(0-7), midi, durBeats, vel]
const DAY_MELODY = [
  // A1: 明るく口ずさめる散歩フレーズ
  [0, 0, 72, 1.0, 0.85], [0, 2, 77, 1.2, 0.95], [0, 5, 76, 0.8, 0.78], [0, 6, 74, 1.0, 0.82],
  [1, 0, 72, 1.6, 0.86], [1, 4, 69, 1.4, 0.76],
  [2, 0, 70, 1.0, 0.84], [2, 2, 74, 1.2, 0.92], [2, 5, 72, 0.8, 0.80], [2, 6, 69, 0.9, 0.78],
  [3, 0, 67, 2.2, 0.82],
  // A2: すこし跳ねて空を見上げる
  [4, 0, 72, 0.9, 0.86], [4, 2, 77, 1.0, 0.94], [4, 4, 81, 1.4, 0.98], [4, 7, 79, 0.7, 0.78],
  [5, 1, 76, 1.6, 0.86], [5, 5, 72, 1.2, 0.74],
  [6, 0, 74, 1.0, 0.88], [6, 2, 77, 1.2, 0.92], [6, 5, 76, 0.9, 0.82], [6, 7, 74, 0.8, 0.76],
  [7, 1, 72, 2.4, 0.84],
  // B1: のびやかなおひさまセクション
  [8, 0, 81, 1.2, 0.92], [8, 3, 79, 0.9, 0.80], [8, 5, 77, 1.2, 0.88],
  [9, 0, 76, 1.4, 0.84], [9, 4, 72, 1.5, 0.76],
  [10, 0, 74, 1.0, 0.86], [10, 2, 72, 1.0, 0.80], [10, 4, 70, 1.2, 0.84], [10, 6, 69, 0.9, 0.76],
  [11, 0, 72, 2.5, 0.82],
  // B2: やさしく帰ってくる終止
  [12, 0, 74, 1.0, 0.86], [12, 2, 77, 1.1, 0.92], [12, 4, 79, 1.2, 0.94], [12, 6, 81, 1.0, 0.88],
  [13, 0, 76, 1.6, 0.85], [13, 4, 72, 1.4, 0.76],
  [14, 0, 74, 1.0, 0.84], [14, 3, 72, 0.9, 0.78], [14, 5, 69, 1.0, 0.80],
  [15, 0, 67, 1.6, 0.78], [15, 4, 72, 1.5, 0.72],
];

// ---------- 2. ゆうやけの広場（夕方 · 3/4 ワルツ · 74 BPM · 16小節） ----------
const EVENING_CHORDS = [
  { bass: 50, chord: [57, 60, 64] }, // Dm9
  { bass: 46, chord: [57, 62, 65] }, // Bbmaj7
  { bass: 41, chord: [57, 60, 64] }, // Fmaj7
  { bass: 48, chord: [55, 60, 64] }, // C
  { bass: 43, chord: [58, 62, 65] }, // Gm7
  { bass: 50, chord: [57, 60, 65] }, // Dm7
  { bass: 46, chord: [57, 62, 65] }, // Bbmaj7
  { bass: 45, chord: [55, 60, 64] }, // Am7
  { bass: 46, chord: [57, 62, 65] }, // Bbmaj7
  { bass: 48, chord: [57, 60, 64] }, // C6
  { bass: 45, chord: [57, 60, 64] }, // Am7
  { bass: 50, chord: [57, 60, 64] }, // Dm9
  { bass: 43, chord: [58, 62, 65] }, // Gm7
  { bass: 48, chord: [58, 62, 65] }, // C9sus4
  { bass: 41, chord: [57, 60, 64] }, // Fmaj7
  { bass: 41, chord: [57, 60, 64] }, // Fmaj7
];

// 3/4拍子なので1小節=6ステップ（8分音符6つ）
const EVENING_MELODY = [
  [0, 0, 76, 1.8, 0.80], [0, 4, 74, 0.9, 0.72],
  [1, 0, 72, 2.2, 0.78], [1, 4, 69, 0.9, 0.68],
  [2, 0, 72, 2.4, 0.76],
  [3, 2, 74, 1.2, 0.72], [3, 4, 72, 0.9, 0.70],
  [4, 0, 70, 1.8, 0.78], [4, 4, 69, 0.9, 0.72],
  [5, 0, 67, 1.8, 0.76], [5, 4, 65, 1.0, 0.70],
  [6, 0, 69, 2.2, 0.80],
  [7, 2, 72, 1.6, 0.72],
  [8, 0, 77, 1.8, 0.84], [8, 4, 76, 0.9, 0.76],
  [9, 0, 74, 1.8, 0.80], [9, 4, 72, 0.9, 0.74],
  [10, 0, 76, 2.0, 0.82], [10, 4, 74, 0.9, 0.72],
  [11, 0, 72, 2.4, 0.78],
  [12, 0, 74, 1.6, 0.80], [12, 4, 72, 0.9, 0.74],
  [13, 0, 69, 1.6, 0.76], [13, 4, 67, 1.0, 0.72],
  [14, 0, 65, 2.8, 0.80],
  [15, 2, 72, 2.0, 0.64],
];

// ---------- 3. あめの日の広場（雨 · 4/4 · 68 BPM · 8小節） ----------
const RAIN_CHORDS = [
  { bass: 41, chord: [57, 60, 64, 67] }, // Fmaj9
  { bass: 45, chord: [57, 60, 64, 67] }, // Am7
  { bass: 50, chord: [57, 60, 64, 69] }, // Dm9
  { bass: 46, chord: [57, 62, 65, 69] }, // Bbmaj7
  { bass: 43, chord: [58, 62, 65, 69] }, // Gm9
  { bass: 48, chord: [58, 62, 65, 69] }, // C13sus4
  { bass: 41, chord: [57, 60, 64, 67] }, // Fmaj9
  { bass: 50, chord: [57, 60, 64, 67] }, // Dm9(11)
];

const RAIN_MELODY = [
  [0, 2, 76, 1.8, 0.72], [0, 6, 74, 1.0, 0.64],
  [1, 0, 72, 2.4, 0.70],
  [2, 2, 77, 1.6, 0.74], [2, 6, 76, 1.0, 0.66],
  [3, 0, 74, 2.2, 0.72], [3, 6, 72, 0.9, 0.62],
  [4, 0, 74, 1.6, 0.74], [4, 4, 72, 1.6, 0.68],
  [5, 0, 69, 2.2, 0.70], [5, 6, 67, 1.0, 0.62],
  [6, 0, 72, 2.6, 0.74],
  [7, 4, 69, 2.0, 0.64],
];

// ---------- 4. ゆきの日の広場（雪 · 3/4 オルゴールワルツ · 78 BPM · 8小節） ----------
const SNOW_CHORDS = [
  { bass: 41, chord: [60, 64, 69] }, // Fmaj7
  { bass: 48, chord: [60, 64, 67] }, // C
  { bass: 50, chord: [60, 65, 69] }, // Dm7
  { bass: 46, chord: [62, 65, 69] }, // Bbmaj7
  { bass: 43, chord: [62, 65, 70] }, // Gm7
  { bass: 45, chord: [60, 65, 69] }, // F/A
  { bass: 46, chord: [62, 65, 69] }, // Bbmaj7
  { bass: 48, chord: [62, 65, 67] }, // C9sus4
];

const SNOW_MELODY = [
  [0, 0, 81, 1.5, 0.76], [0, 3, 84, 1.2, 0.80],
  [1, 0, 79, 2.0, 0.74], [1, 4, 76, 0.9, 0.66],
  [2, 0, 77, 1.6, 0.76], [2, 4, 74, 0.9, 0.68],
  [3, 0, 72, 2.4, 0.74],
  [4, 0, 74, 1.5, 0.76], [4, 3, 77, 1.2, 0.78],
  [5, 0, 81, 1.8, 0.80], [5, 4, 79, 0.9, 0.70],
  [6, 0, 77, 1.6, 0.76], [6, 4, 74, 0.9, 0.68],
  [7, 0, 72, 2.5, 0.72],
];

// ---------- 5. スタジオ（4/4 · 72 BPM · 8小節 · しずかで近い） ----------
const STUDIO_CHORDS = [
  { bass: 41, chord: [57, 60, 64] },
  { bass: 46, chord: [57, 62, 65] },
  { bass: 45, chord: [57, 60, 64] },
  { bass: 50, chord: [57, 60, 65] },
  { bass: 43, chord: [58, 62, 65] },
  { bass: 48, chord: [58, 62, 65] },
  { bass: 41, chord: [57, 60, 64] },
  { bass: 41, chord: [57, 60, 64] },
];

const STUDIO_MELODY = [
  [0, 2, 72, 1.4, 0.66], [0, 5, 76, 1.2, 0.62],
  [1, 2, 74, 1.8, 0.66],
  [2, 2, 72, 1.4, 0.64], [2, 6, 69, 1.2, 0.60],
  [3, 0, 72, 2.0, 0.62],
  [4, 2, 74, 1.4, 0.66], [4, 5, 72, 1.2, 0.62],
  [5, 2, 69, 1.8, 0.62],
  [6, 0, 72, 2.2, 0.64],
  [7, 4, 77, 1.6, 0.56],
];

// ---------- 6. かくれんぼ（4/4 · 104 BPM · 8小節 · しのび足わくわく） ----------
const NAP_CHORDS = [
  { bass: 50, chord: [57, 62, 65] }, // Dm
  { bass: 43, chord: [58, 62, 65] }, // Gm7
  { bass: 48, chord: [58, 62, 64] }, // C9
  { bass: 41, chord: [57, 60, 65] }, // F
  { bass: 46, chord: [57, 62, 65] }, // Bbmaj7
  { bass: 45, chord: [57, 60, 64] }, // Am7
  { bass: 43, chord: [58, 62, 65] }, // Gm7
  { bass: 48, chord: [55, 60, 64] }, // C
];

const NAP_MELODY = [
  [0, 0, 74, 0.5, 0.78], [0, 2, 77, 0.5, 0.82], [0, 5, 76, 0.5, 0.74], [0, 6, 74, 0.6, 0.76],
  [1, 0, 70, 0.6, 0.78], [1, 3, 74, 0.5, 0.76], [1, 6, 72, 0.6, 0.72],
  [2, 0, 76, 0.5, 0.80], [2, 2, 79, 0.6, 0.84], [2, 5, 76, 0.5, 0.74],
  [3, 0, 77, 1.0, 0.82], [3, 4, 72, 0.6, 0.70],
  [4, 0, 74, 0.5, 0.80], [4, 2, 77, 0.5, 0.82], [4, 4, 81, 0.7, 0.86],
  [5, 0, 79, 0.6, 0.80], [5, 3, 76, 0.5, 0.74], [5, 6, 72, 0.6, 0.70],
  [6, 0, 74, 0.5, 0.78], [6, 2, 72, 0.5, 0.74], [6, 4, 70, 0.6, 0.76], [6, 6, 69, 0.5, 0.72],
  [7, 0, 72, 0.9, 0.78], [7, 4, 76, 0.6, 0.72],
];

const MOODS = {
  day: {
    bpm: 94,
    stepsPerBar: 8,
    bars: DAY_CHORDS.length,
    chords: DAY_CHORDS,
    melody: DAY_MELODY,
    swing: 0.06,
    level: 0.94,
  },
  evening: {
    bpm: 74,
    stepsPerBar: 6,
    bars: EVENING_CHORDS.length,
    chords: EVENING_CHORDS,
    melody: EVENING_MELODY,
    swing: 0.02,
    level: 0.86,
  },
  rain: {
    bpm: 68,
    stepsPerBar: 8,
    bars: RAIN_CHORDS.length,
    chords: RAIN_CHORDS,
    melody: RAIN_MELODY,
    swing: 0.04,
    level: 0.78,
  },
  snow: {
    bpm: 78,
    stepsPerBar: 6,
    bars: SNOW_CHORDS.length,
    chords: SNOW_CHORDS,
    melody: SNOW_MELODY,
    swing: 0.01,
    level: 0.82,
  },
  studio: {
    bpm: 72,
    stepsPerBar: 8,
    bars: STUDIO_CHORDS.length,
    chords: STUDIO_CHORDS,
    melody: STUDIO_MELODY,
    swing: 0.03,
    level: 0.68,
  },
  napHunt: {
    bpm: 104,
    stepsPerBar: 8,
    bars: NAP_CHORDS.length,
    chords: NAP_CHORDS,
    melody: NAP_MELODY,
    swing: 0.08,
    level: 0.82,
  },
};

function buildMelodyMap(list) {
  const map = new Map();
  for (const note of list) {
    const key = `${note[0]}:${note[1]}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(note);
  }
  return map;
}

const MELODY_MAPS = Object.fromEntries(
  Object.entries(MOODS).map(([k, v]) => [k, buildMelodyMap(v.melody)]),
);

export function createBgmPlayer(engine) {
  let enabled = true;
  let playing = false;
  let currentMood = 'day';
  let pendingMood = null;
  let timer = null;
  let nextStepTime = 0;
  let stepIndex = 0;
  let cycle = 0;
  let fadeGain = null;
  let hidden = typeof document !== 'undefined' ? document.hidden : false;

  const humanize = () => (Math.random() - 0.5) * 0.014;
  const velJitter = () => 0.93 + Math.random() * 0.14;

  function ensureFadeGain() {
    if (fadeGain || !engine.buses || !engine.ctx) return fadeGain;
    // bgmBusのゲインをなめらかに制御する。
    fadeGain = engine.buses.bgmBus.gain;
    return fadeGain;
  }

  function applyBusLevel(target = 0.42, rampSec = 0.9) {
    const g = ensureFadeGain();
    const ctx = engine.ctx;
    if (!g || !ctx) return;
    const now = ctx.currentTime;
    const val = enabled && !hidden ? target : 0.0001;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.linearRampToValueAtTime(val, now + rampSec);
  }

  function scheduleStep(moodKey, bar, step, when, stepDur) {
    const mood = MOODS[moodKey];
    const harmony = mood.chords[bar % mood.chords.length];
    const lvl = mood.level;
    const isAltCycle = cycle % 2 === 1;
    const swingOff = step % 2 === 1 ? stepDur * mood.swing : 0;
    const t = when + swingOff + humanize();
    const beatDur = stepDur * 2;
    const melNotes = MELODY_MAPS[moodKey].get(`${bar}:${step}`) || [];

    if (moodKey === 'day') {
      // ベース（ピアノ低音＋あたたかいマリンバ）
      if (step === 0) {
        engine.playNote('piano', harmony.bass, { when: t, gain: 0.24 * lvl, dur: beatDur * 1.8, bus: 'bgm', pan: -0.18, reverb: 0.24, allowFallback: false });
      } else if (step === 4) {
        engine.playNote('piano', harmony.bass + 7, { when: t, gain: 0.16 * lvl, dur: beatDur * 1.4, bus: 'bgm', pan: -0.15, reverb: 0.24, allowFallback: false });
      }
      // ストラムスティックの心地よいボッサ・ピクニック刻み
      if (step === 0 || step === 3 || step === 6) {
        const chord = harmony.chord;
        chord.forEach((m, idx) => {
          engine.playNote('pluck', m + (step === 6 ? 12 : 0), {
            when: t + idx * 0.022,
            gain: (step === 0 ? 0.13 : 0.10) * lvl * velJitter(),
            dur: beatDur * 0.9,
            bus: 'bgm',
            pan: 0.24 + idx * 0.04,
            reverb: 0.26,
            allowFallback: false,
          });
        });
      }
      // やさしいピアノ和音（小節頭）
      if (step === 0 && bar % 2 === 0) {
        harmony.chord.forEach((m, idx) => {
          engine.playNote('piano', m, {
            when: t + idx * 0.018,
            gain: 0.11 * lvl * velJitter(),
            dur: beatDur * 2.4,
            bus: 'bgm',
            pan: -0.22 + idx * 0.05,
            reverb: 0.30,
            allowFallback: false,
          });
        });
      }
      // さりげないシェイカー＆カホンのゆらぎ
      if (step === 2 || step === 6) {
        engine.playSample('shaker', { when: t, gain: 0.055 * lvl * velJitter(), rate: 0.96 + Math.random() * 0.08, bus: 'bgm', pan: 0.3, reverb: 0.14 });
      }
      if (step === 0) {
        engine.playSample('cajon', { when: t, gain: 0.085 * lvl, rate: 0.95, filterHz: 900, bus: 'bgm', pan: -0.05, reverb: 0.12 });
      }
      // 主旋律：1周目はマリンバ、2周目はカリンバ＋ときどきハープで飽きない
      for (const [, , midi, durB, vel] of melNotes) {
        const leadInst = isAltCycle ? 'kalimba' : 'marimba';
        engine.playNote(leadInst, midi, {
          when: t,
          gain: (isAltCycle ? 0.24 : 0.28) * vel * lvl * velJitter(),
          dur: durB * beatDur,
          bus: 'bgm',
          pan: isAltCycle ? 0.12 : -0.06,
          reverb: 0.30,
          allowFallback: false,
        });
        if (isAltCycle && step === 0) {
          engine.playNote('harp', midi - 12, { when: t + 0.02, gain: 0.12 * lvl, dur: beatDur * 1.5, bus: 'bgm', pan: -0.22, reverb: 0.36, allowFallback: false });
        }
      }
    } else if (moodKey === 'evening') {
      // 3/4 ワルツ：アップライトピアノ＋ビブラフォン＋フォークハープ
      if (step === 0) {
        engine.playNote('piano', harmony.bass, { when: t, gain: 0.22 * lvl, dur: beatDur * 2.4, bus: 'bgm', pan: -0.22, reverb: 0.34, allowFallback: false });
        harmony.chord.forEach((m, idx) => {
          engine.playNote('vibe', m, {
            when: t + idx * 0.032,
            gain: 0.11 * lvl * velJitter(),
            dur: beatDur * 2.6,
            bus: 'bgm',
            pan: 0.18 + idx * 0.05,
            reverb: 0.42,
            allowFallback: false,
          });
        });
      } else if (step === 2 || step === 4) {
        const note = harmony.chord[(step / 2 - 1) % harmony.chord.length];
        engine.playNote('harp', note + 12, {
          when: t,
          gain: 0.13 * lvl * velJitter(),
          dur: beatDur * 1.4,
          bus: 'bgm',
          pan: step === 2 ? -0.15 : 0.22,
          reverb: 0.38,
          allowFallback: false,
        });
      }
      for (const [, , midi, durB, vel] of melNotes) {
        const leadInst = isAltCycle ? 'harp' : 'piano';
        engine.playNote(leadInst, midi, {
          when: t,
          gain: 0.24 * vel * lvl * velJitter(),
          dur: durB * beatDur,
          bus: 'bgm',
          pan: 0.06,
          reverb: 0.38,
          allowFallback: false,
        });
      }
    } else if (moodKey === 'rain') {
      // 雨の日：ビブラフォンのやわらかいコード＋雨粒みたいなピアノ高音
      if (step === 0) {
        engine.playNote('piano', harmony.bass, { when: t, gain: 0.18 * lvl, dur: beatDur * 3.2, bus: 'bgm', pan: -0.2, reverb: 0.36, allowFallback: false });
        harmony.chord.forEach((m, idx) => {
          engine.playNote('vibe', m, {
            when: t + idx * 0.04,
            gain: 0.12 * lvl * velJitter(),
            dur: beatDur * 3.0,
            bus: 'bgm',
            pan: -0.15 + idx * 0.1,
            reverb: 0.44,
            allowFallback: false,
          });
        });
      }
      if (step === 4 && (bar + cycle) % 2 === 0) {
        const drop = harmony.chord[harmony.chord.length - 1] + 12;
        engine.playNote('harp', drop, { when: t, gain: 0.11 * lvl, dur: beatDur * 1.8, bus: 'bgm', pan: 0.26, reverb: 0.44, allowFallback: false });
      }
      for (const [, , midi, durB, vel] of melNotes) {
        engine.playNote('piano', midi, {
          when: t,
          gain: 0.22 * vel * lvl * velJitter(),
          dur: durB * beatDur,
          bus: 'bgm',
          pan: 0.08,
          reverb: 0.40,
          allowFallback: false,
        });
      }
    } else if (moodKey === 'snow') {
      // 雪の日：フォークハープの3/4アルペジオ＋鉄琴・カリンバ＋そっとスレイベル
      if (step === 0) {
        engine.playNote('harp', harmony.bass + 12, { when: t, gain: 0.18 * lvl, dur: beatDur * 2.2, bus: 'bgm', pan: -0.22, reverb: 0.38, allowFallback: false });
        if (bar % 4 === 0) {
          engine.playSample('sleigh', { when: t, gain: 0.055 * lvl, rate: 1.04, bus: 'bgm', pan: 0.28, reverb: 0.42 });
        }
      } else if (step === 2 || step === 4) {
        const note = harmony.chord[(step / 2 - 1) % harmony.chord.length];
        engine.playNote('harp', note, { when: t, gain: 0.15 * lvl * velJitter(), dur: beatDur * 1.5, bus: 'bgm', pan: step === 2 ? -0.1 : 0.2, reverb: 0.40, allowFallback: false });
      }
      for (const [, , midi, durB, vel] of melNotes) {
        const leadInst = isAltCycle ? 'kalimba' : 'glock';
        engine.playNote(leadInst, isAltCycle ? midi - 12 : midi, {
          when: t,
          gain: (isAltCycle ? 0.22 : 0.15) * vel * lvl * velJitter(),
          dur: durB * beatDur,
          bus: 'bgm',
          pan: 0.1,
          reverb: 0.44,
          allowFallback: false,
        });
      }
    } else if (moodKey === 'studio') {
      // スタジオ：しずかで近いカリンバ＋アップライトピアノ
      if (step === 0) {
        engine.playNote('piano', harmony.bass, { when: t, gain: 0.16 * lvl, dur: beatDur * 3.0, bus: 'bgm', pan: -0.18, reverb: 0.32, allowFallback: false });
        harmony.chord.forEach((m, idx) => {
          engine.playNote('piano', m, { when: t + idx * 0.035, gain: 0.095 * lvl, dur: beatDur * 2.6, bus: 'bgm', pan: -0.1 + idx * 0.1, reverb: 0.34, allowFallback: false });
        });
      }
      for (const [, , midi, durB, vel] of melNotes) {
        engine.playNote('kalimba', midi, {
          when: t,
          gain: 0.21 * vel * lvl * velJitter(),
          dur: durB * beatDur,
          bus: 'bgm',
          pan: 0.12,
          reverb: 0.32,
          allowFallback: false,
        });
      }
    } else if (moodKey === 'napHunt') {
      // かくれんぼ：しのび足のウッドブロック＋ぽんぽんマリンバ＆カリンバ
      if (step === 0 || step === 4) {
        engine.playNote('marimba', step === 0 ? harmony.bass : harmony.bass + 7, {
          when: t,
          gain: 0.22 * lvl,
          dur: stepDur * 1.3,
          bus: 'bgm',
          pan: -0.18,
          reverb: 0.18,
          allowFallback: false,
        });
      }
      if (step === 2 || step === 6) {
        engine.playSample(step === 2 ? 'wood1' : 'wood2', {
          when: t,
          gain: 0.09 * lvl * velJitter(),
          rate: step === 2 ? 1.08 : 0.94,
          bus: 'bgm',
          pan: step === 2 ? -0.22 : 0.22,
          reverb: 0.14,
        });
      }
      if (step === 0) {
        harmony.chord.forEach((m, idx) => {
          engine.playNote('pluck', m, { when: t + idx * 0.016, gain: 0.09 * lvl, dur: stepDur * 2, bus: 'bgm', pan: 0.2, reverb: 0.2, allowFallback: false });
        });
      }
      for (const [, , midi, durB, vel] of melNotes) {
        engine.playNote(isAltCycle ? 'marimba' : 'kalimba', midi, {
          when: t,
          gain: 0.24 * vel * lvl * velJitter(),
          dur: durB * beatDur,
          bus: 'bgm',
          pan: 0.04,
          reverb: 0.22,
          allowFallback: false,
        });
      }
    }
  }

  function tick() {
    const ctx = engine.ctx;
    if (!playing || !enabled || hidden || !ctx || ctx.state !== 'running') return;
    if (nextStepTime < ctx.currentTime - 0.25) {
      nextStepTime = ctx.currentTime + 0.06;
    }
    const lookahead = 0.15;
    while (nextStepTime < ctx.currentTime + lookahead) {
      const mood = MOODS[currentMood];
      const stepDur = 60 / mood.bpm / 2;
      const bar = Math.floor(stepIndex / mood.stepsPerBar) % mood.bars;
      const step = stepIndex % mood.stepsPerBar;

      // 小節の切れ目でムードを自然に移し替える。
      if (pendingMood && step === 0) {
        currentMood = pendingMood;
        pendingMood = null;
        stepIndex = 0;
        cycle = 0;
        applyBusLevel(0.42, 0.75);
        continue;
      }

      scheduleStep(currentMood, bar, step, nextStepTime, stepDur);
      nextStepTime += stepDur;
      stepIndex += 1;
      if (stepIndex >= mood.bars * mood.stepsPerBar) {
        stepIndex = 0;
        cycle += 1;
      }
    }
  }

  function start() {
    if (!enabled || hidden) return;
    const ctx = engine.ensureContext();
    if (!ctx) return;
    if (playing) {
      applyBusLevel(0.42, 0.65);
      return;
    }
    playing = true;
    nextStepTime = ctx.currentTime + 0.12;
    applyBusLevel(0.42, 1.1);
    if (!timer) timer = setInterval(tick, 30);
  }

  function stop() {
    playing = false;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    applyBusLevel(0.0001, 0.55);
  }

  function setMood(nextMood) {
    if (!MOODS[nextMood]) return;
    if (nextMood === currentMood && !pendingMood) return;
    if (!playing) {
      currentMood = nextMood;
      pendingMood = null;
      stepIndex = 0;
      cycle = 0;
      return;
    }
    pendingMood = nextMood;
    // 次の小節頭に向けて一瞬だけ柔らかく引く。
    applyBusLevel(0.18, 0.35);
  }

  function setEnabled(on) {
    enabled = Boolean(on);
    if (enabled) start();
    else stop();
    return enabled;
  }

  function onUserGesture() {
    if (enabled && !hidden) start();
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      hidden = document.hidden;
      if (hidden) {
        applyBusLevel(0.0001, 0.35);
      } else if (enabled && playing && engine.ctx) {
        nextStepTime = engine.ctx.currentTime + 0.14;
        applyBusLevel(0.42, 0.85);
      }
    });
  }

  return {
    start,
    stop,
    setMood,
    setEnabled,
    onUserGesture,
    get enabled() { return enabled; },
  };
}
