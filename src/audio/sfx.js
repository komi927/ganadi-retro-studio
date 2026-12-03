// どうぶつの森 / A Short Hike 風の、木・マリンバ・カリンバとミニチュア環境音を組み合わせた効果音。
// 音階はすべてBGMと同じヘ長調（F Major）に揃え、世界全体がひとつの音でなじむようにしている。

const jitter = (amt) => (Math.random() * 2 - 1) * amt;
const semiFromPitch = (pitch) => (pitch && pitch !== 1 ? 12 * Math.log2(pitch) : 0);

// 水滴や弾みなどの丸いピッチ変化を作る、やわらかい補助トーン。
function playBubbleTone(engine, when, {
  fromHz,
  toHz,
  midHz = null,
  dur = 0.14,
  gain = 0.12,
  type = 'sine',
  filterHz = 1800,
  reverb = 0.16,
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

// 柔らかいピンクノイズの補助（雨で火が消える「しゅわ…」やフォールバック用）。
function playSoftNoise(engine, when, {
  dur = 0.35,
  filter = 'bandpass',
  fromHz = 1200,
  toHz = 600,
  q = 0.9,
  gain = 0.12,
  reverb = 0.16,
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
  function play(type, { delay = 0, volume = 1, pitch = 1 } = {}) {
    const ctx = engine.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + Math.max(0, delay);
    const v = Math.max(0, Math.min(1.5, volume));
    if (v <= 0.001) return;
    const p = Math.max(0.45, Math.min(2.2, pitch));
    const semi = semiFromPitch(p);
    const pan = jitter(0.09);

    switch (type) {
      case 'pickup': {
        // ひろいもの：あたたかいカリンバ＋マリンバの軽やかな上昇5度（F5→C6）。
        const det = jitter(12);
        engine.playNote('kalimba', 77 + semi, { when: now, gain: 0.34 * v, detuneCents: det, pan, reverb: 0.22 });
        engine.playNote('marimba', 84 + semi, { when: now + 0.068, gain: 0.38 * v, detuneCents: det, pan: -pan, reverb: 0.24 });
        engine.playSample('wood1', { when: now, gain: 0.08 * v, rate: 1.35 * p, filterHz: 4200, reverb: 0.08 });
        break;
      }

      case 'stamp': {
        // あそび帳の新記録：木のスタンプ音＋Fmaj9のやさしいマリンバ＆鉄琴。
        engine.duckBgm(0.58, 0.45, 0.65);
        engine.playSample('cajon', { when: now, gain: 0.26 * v, rate: 1.35, filterHz: 1800, reverb: 0.14 });
        const notes = [77, 81, 84, 91];
        notes.forEach((m, i) => {
          const at = now + 0.04 + i * 0.075;
          engine.playNote('marimba', m + semi, { when: at, gain: (0.28 + i * 0.03) * v, pan: (i - 1.5) * 0.1, reverb: 0.28 });
          if (i >= 2) {
            engine.playNote('glock', m + semi, { when: at + 0.01, gain: 0.16 * v, pan: (i - 1.5) * 0.14, reverb: 0.34 });
          }
        });
        break;
      }

      case 'catch': {
        // つり成功：小さな水しぶき＋うれしい木琴＆グロッケンのファンファーレ。
        engine.duckBgm(0.62, 0.38, 0.55);
        engine.playSample('puddle', { when: now, gain: 0.22 * v, rate: 1.15 * p, reverb: 0.18 });
        const arp = [72, 77, 81, 84];
        arp.forEach((m, i) => {
          const at = now + 0.05 + i * 0.072;
          engine.playNote('marimba', m + semi, { when: at, gain: 0.34 * v, pan: (i - 1.5) * 0.1, reverb: 0.26 });
          if (i === 3) engine.playNote('glock', m + 12 + semi, { when: at + 0.012, gain: 0.17 * v, reverb: 0.34 });
        });
        break;
      }

      case 'miss': {
        // つり逃し・こげたおいも：くすっと笑える木魚ふうコツン＋下がるマリンバ。
        engine.playSample('wood2', { when: now, gain: 0.22 * v, rate: 0.88 * p, filterHz: 3200 });
        engine.playNote('marimba', 69 + semi, { when: now + 0.02, gain: 0.30 * v, dur: 0.2, reverb: 0.18 });
        engine.playNote('marimba', 65 + semi, { when: now + 0.14, gain: 0.26 * v, dur: 0.32, reverb: 0.22 });
        break;
      }

      case 'snowman': {
        // 雪だるま完成：スレイベルのきらめき＋オルゴールみたいな鉄琴＆ハープ。
        engine.duckBgm(0.65, 0.4, 0.6);
        engine.playSample('sleigh', { when: now, gain: 0.20 * v, rate: 1.05 + jitter(0.04), reverb: 0.34 });
        engine.playNote('harp', 72 + semi, { when: now + 0.02, gain: 0.28 * v, pan: -0.14, reverb: 0.32 });
        engine.playNote('glock', 84 + semi, { when: now + 0.04, gain: 0.20 * v, pan: 0.1, reverb: 0.36 });
        engine.playNote('glock', 89 + semi, { when: now + 0.16, gain: 0.24 * v, pan: 0.18, reverb: 0.40 });
        break;
      }

      case 'chime': {
        // にじ出現：フォークハープと鉄琴のFリディアン上昇アルペジオ。
        engine.duckBgm(0.62, 0.7, 0.8);
        const notes = [65, 69, 72, 76, 79, 81, 84];
        notes.forEach((m, i) => {
          const at = now + i * 0.085;
          engine.playNote('harp', m + semi, { when: at, gain: 0.26 * v, pan: (i - 3) * 0.08, reverb: 0.38 });
          if (i >= 3) {
            engine.playNote('glock', m + 12 + semi, { when: at + 0.015, gain: 0.13 * v, pan: (i - 3) * 0.1, reverb: 0.44 });
          }
        });
        break;
      }

      case 'bell': {
        // かくれんぼの鈴：実録音チリンと透き通る小さな鈴。
        const ok = engine.playSample('handbell', {
          when: now,
          gain: 0.34 * v,
          rate: (1.04 + jitter(0.03)) * p,
          reverb: 0.36,
          pan,
        });
        if (!ok) {
          engine.playNote('glock', 84 + semi, { when: now, gain: 0.26 * v, reverb: 0.36 });
          engine.playNote('glock', 91 + semi, { when: now + 0.09, gain: 0.22 * v, reverb: 0.38 });
        }
        break;
      }

      case 'jump': {
        // ジャンプ：軽やかなカホンのぽんっ＋まるい上昇ピョコン（矩形波は使わない）。
        const r = (1 + jitter(0.05)) * p;
        engine.playSample('cajon', { when: now, gain: 0.24 * v, rate: 1.45 * r, rateEnd: 2.0 * r, rampSec: 0.09, filterHz: 2400, reverb: 0.1 });
        playBubbleTone(engine, now, { fromHz: 260 * r, toHz: 520 * r, dur: 0.105, gain: 0.10 * v, type: 'triangle', filterHz: 1500, reverb: 0.1 });
        break;
      }

      case 'boing': {
        // 弾む音：おどけた木製＋丸いバネのはね上がり。
        const r = (1 + jitter(0.04)) * p;
        engine.playSample('cajon', { when: now, gain: 0.30 * v, rate: 1.1 * r, rateEnd: 1.85 * r, rampSec: 0.14, filterHz: 2800 });
        engine.playNote('marimba', 65 + semi, { when: now + 0.01, gain: 0.26 * v, dur: 0.16, reverb: 0.16 });
        engine.playNote('marimba', 77 + semi, { when: now + 0.06, gain: 0.24 * v, dur: 0.2, reverb: 0.18 });
        playBubbleTone(engine, now, { fromHz: 195 * r, midHz: 560 * r, toHz: 460 * r, dur: 0.18, gain: 0.11 * v, type: 'sine', filterHz: 1600 });
        break;
      }

      case 'kick': {
        // ボールをける：やわらかい空洞のカホン＋木のコツン。
        const r = (1 + jitter(0.07)) * p;
        const ok = engine.playSample('cajon', { when: now, gain: 0.34 * v, rate: 1.15 * r, filterHz: 1900, reverb: 0.1 });
        engine.playSample('wood1', { when: now, gain: 0.12 * v, rate: 0.85 * r, filterHz: 2200, reverb: 0.08 });
        if (!ok) playBubbleTone(engine, now, { fromHz: 180 * r, toHz: 75 * r, dur: 0.09, gain: 0.16 * v });
        break;
      }

      case 'bonk': {
        // りんごが頭に当たる：コミカルなウッドブロックの「ぽこん！」＋小さな落下音。
        const r = (1 + jitter(0.06)) * p;
        engine.playSample('wood1', { when: now, gain: 0.34 * v, rate: 0.96 * r, filterHz: 3400, reverb: 0.14 });
        engine.playSample('wood2', { when: now + 0.032, gain: 0.24 * v, rate: 0.78 * r, filterHz: 2600, reverb: 0.14 });
        engine.playSample('appleDrop', { when: now, gain: 0.16 * v, rate: 1.15 * r, reverb: 0.1 });
        break;
      }

      case 'eat': {
        // もぐもぐ：ちいさなサクッと音＋ごきげんなカリンバの3音。
        const det = jitter(15);
        engine.playSample('stepSnow', { when: now, gain: 0.16 * v, rate: 1.35 * p, dur: 0.12, filterHz: 3800 });
        engine.playNote('kalimba', 72 + semi, { when: now + 0.01, gain: 0.24 * v, dur: 0.14, detuneCents: det, reverb: 0.16 });
        engine.playNote('kalimba', 74 + semi, { when: now + 0.07, gain: 0.25 * v, dur: 0.14, detuneCents: det, reverb: 0.16 });
        engine.playNote('kalimba', 77 + semi, { when: now + 0.13, gain: 0.28 * v, dur: 0.22, detuneCents: det, reverb: 0.2 });
        break;
      }

      case 'spawn': {
        // 仲間がふえる：ぽんぽんとハープ＋マリンバの明るい和音。
        engine.playSample('cork', { when: now, gain: 0.24 * v, rate: 1.12 * p, filterHz: 4600, reverb: 0.16 });
        [69, 72, 77].forEach((m, i) => {
          engine.playNote('marimba', m + semi, { when: now + 0.02 + i * 0.055, gain: 0.26 * v, pan: (i - 1) * 0.12, reverb: 0.24 });
        });
        break;
      }

      case 'emote': {
        // 表情・なでる・井戸のこだま：やさしいカリンバ＋ほわっとした木音（pitch/volume反映）。
        const det = jitter(18);
        engine.playNote('kalimba', 77 + semi, { when: now, gain: 0.28 * v, dur: 0.22, detuneCents: det, pan, reverb: 0.22 });
        engine.playSample('wood1', { when: now, gain: 0.07 * v, rate: 1.25 * p, filterHz: 3200, reverb: 0.1 });
        break;
      }

      case 'croak': {
        // かえるの「ケロッ ケロ」：かわいい木製ギロ風の二重鳴き（矩形波なし）。
        const r = (1 + jitter(0.06)) * p;
        for (let i = 0; i < 2; i++) {
          const at = now + i * 0.125;
          engine.playSample('wood2', { when: at, gain: (0.20 - i * 0.03) * v, rate: (0.64 + i * 0.06) * r, filterHz: 1800, reverb: 0.18 });
          playBubbleTone(engine, at, {
            fromHz: (250 + i * 25) * r,
            midHz: (340 + i * 30) * r,
            toHz: (185 + i * 15) * r,
            dur: 0.085,
            gain: (0.095 - i * 0.015) * v,
            type: 'triangle',
            filterHz: 950,
            reverb: 0.2,
          });
        }
        break;
      }

      case 'chirp': {
        // すずめ：実録音ミニチュア化したすずめの鳴き声。
        const ok = engine.playSample('sparrow', {
          when: now,
          gain: 0.28 * v,
          rate: (0.96 + jitter(0.08)) * p,
          pan: jitter(0.25),
          reverb: 0.26,
        });
        if (!ok) {
          playBubbleTone(engine, now, { fromHz: 2200 * p, toHz: 3100 * p, dur: 0.05, gain: 0.04 * v, filterHz: 4200 });
          playBubbleTone(engine, now + 0.09, { fromHz: 2400 * p, toHz: 3300 * p, dur: 0.055, gain: 0.035 * v, filterHz: 4200 });
        }
        break;
      }

      case 'plop': {
        // 浮きが沈む「ぽちゃん」：どうぶつの森ふうの丸い水滴バブル。
        const r = (1 + jitter(0.06)) * p;
        engine.playSample('cork', { when: now, gain: 0.18 * v, rate: 0.92 * r, filterHz: 2400, dur: 0.15, reverb: 0.22 });
        playBubbleTone(engine, now, { fromHz: 480 * r, midHz: 230 * r, toHz: 660 * r, dur: 0.125, gain: 0.14 * v, type: 'sine', filterHz: 1800, reverb: 0.24 });
        break;
      }

      case 'puddle': {
        // 水たまり「ぴちゃっ」：ミニチュア化した水たまりフォーリー＋ちいさな水滴。
        const r = (1 + jitter(0.08)) * p;
        const ok = engine.playSample('puddle', { when: now, gain: 0.34 * v, rate: r, pan, reverb: 0.18 });
        playBubbleTone(engine, now, { fromHz: 620 * r, toHz: 340 * r, dur: 0.075, gain: 0.055 * v, reverb: 0.16 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.22, filter: 'lowpass', fromHz: 2200, toHz: 480, gain: 0.12 * v });
        break;
      }

      case 'splash': {
        // 池にぽちゃん：ミニチュア水しぶき＋丸い低めの水音。
        const r = (1 + jitter(0.05)) * p;
        const ok = engine.playSample('splash', { when: now, gain: 0.44 * v, rate: r, pan, reverb: 0.26 });
        playBubbleTone(engine, now, { fromHz: 320 * r, midHz: 155 * r, toHz: 410 * r, dur: 0.17, gain: 0.11 * v, reverb: 0.24 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.42, filter: 'lowpass', fromHz: 1700, toHz: 320, gain: 0.18 * v });
        break;
      }

      case 'dig': {
        // 土をほりほり：やわらかい土をかくフォーリー＋小さなぽふっ。
        const r = (1 + jitter(0.09)) * p;
        const ok = engine.playSample('dig', { when: now, gain: 0.34 * v, rate: r, pan, reverb: 0.12 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.32, filter: 'bandpass', fromHz: 850, toHz: 420, gain: 0.12 * v });
        break;
      }

      case 'rustle': {
        // りんごの木をゆらす：葉っぱのさやさやフォーリー。
        const r = (1 + jitter(0.06)) * p;
        const ok = engine.playSample('rustle', { when: now, gain: 0.36 * v, rate: r, pan, reverb: 0.2 });
        engine.playSample('rustle', { when: now + 0.17, gain: 0.22 * v, rate: r * 1.12, pan: -pan, reverb: 0.2 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.45, filter: 'bandpass', fromHz: 2400, toHz: 1400, gain: 0.09 * v });
        break;
      }

      case 'pop': {
        // 段ボール・もぐら「ぽすっ／ぽんっ」：コルク＆段ボールの心地よい手触り。
        const r = (1 + jitter(0.07)) * p;
        const ok = p >= 1.15
          ? engine.playSample('cork', { when: now, gain: 0.34 * v, rate: 0.92 * r, reverb: 0.14 })
          : engine.playSample('box', { when: now, gain: 0.36 * v, rate: r, reverb: 0.12 });
        playBubbleTone(engine, now, { fromHz: 190 * r, toHz: 95 * r, dur: 0.085, gain: 0.075 * v, reverb: 0.1 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.16, filter: 'lowpass', fromHz: 900, toHz: 240, gain: 0.12 * v });
        break;
      }

      case 'scratch': {
        // ゴニャニのつめとぎ：木肌をガリガリかくフォーリー。
        const r = (1 + jitter(0.08)) * p;
        const ok = engine.playSample('scratch', { when: now, gain: 0.30 * v, rate: r, pan, reverb: 0.12 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.38, filter: 'bandpass', fromHz: 2400, toHz: 1500, gain: 0.08 * v });
        break;
      }

      case 'swing': {
        // ぶらんこ：そよ風を切るやわらかい音。
        const r = (1 + jitter(0.06)) * p;
        const ok = engine.playSample('swing', { when: now, gain: 0.22 * v, rate: r, pan, reverb: 0.22 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.36, filter: 'bandpass', fromHz: 460, toHz: 860, gain: 0.06 * v });
        break;
      }

      case 'whoosh': {
        // たき火に火がつく：あたたかい炎のぼわっ。
        const r = (1 + jitter(0.05)) * p;
        const ok = engine.playSample('fireWhoosh', { when: now, gain: 0.36 * v, rate: r, reverb: 0.22 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.6, filter: 'lowpass', fromHz: 320, toHz: 1400, gain: 0.13 * v });
        break;
      }

      case 'fizzle': {
        // 雨でたき火が消える：やわらかい湯気の「しゅわ…」。
        playSoftNoise(engine, now, { dur: 0.85, filter: 'bandpass', fromHz: 2400, toHz: 3800, q: 0.7, gain: 0.085 * v, reverb: 0.22 });
        break;
      }

      case 'crackle': {
        // たき火のパチッ：ごく小さな木のはぜる粒。
        const r = (1.35 + jitter(0.28)) * p;
        const ok = engine.playSample('wood2', { when: now, gain: 0.11 * v, rate: r, highpassHz: 1200, filterHz: 5600, dur: 0.07, pan: jitter(0.22), reverb: 0.16 });
        if (!ok) playSoftNoise(engine, now, { dur: 0.05, filter: 'bandpass', fromHz: 3000, toHz: 2100, q: 1.6, gain: 0.04 * v });
        break;
      }

      case 'step_grass': {
        // 芝生のちいさな肉球あしおと（控えめで心地よい音量）。
        engine.playSample('stepGrass', {
          when: now,
          gain: 0.13 * v,
          rate: (0.95 + jitter(0.1)) * p,
          pan: jitter(0.14),
          reverb: 0.08,
        });
        break;
      }

      case 'step_snow': {
        // 雪のサクッというちいさな足音。
        engine.playSample('stepSnow', {
          when: now,
          gain: 0.16 * v,
          rate: (0.96 + jitter(0.09)) * p,
          pan: jitter(0.14),
          reverb: 0.12,
        });
        break;
      }

      case 'page': {
        // あそび帳をひらく紙めくり。
        engine.playSample('page', { when: now, gain: 0.30 * v, rate: 0.98 + jitter(0.05), reverb: 0.14 });
        break;
      }

      case 'shutter': {
        // 撮影のカメラシャッター。
        engine.playSample('shutter', { when: now, gain: 0.34 * v, rate: 1.0 + jitter(0.02), reverb: 0.14 });
        break;
      }

      case 'ui': {
        // 画面設定のさりげない木製クリック。
        engine.playSample('wood1', { when: now, gain: 0.13 * v, rate: (1.28 + jitter(0.05)) * p, filterHz: 3600, reverb: 0.08 });
        break;
      }

      default: {
        engine.playNote('kalimba', 77 + semi, { when: now, gain: 0.25 * v, dur: 0.2, pan, reverb: 0.2 });
        break;
      }
    }
  }

  return { play };
}
