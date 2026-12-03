// つりの「やりとり」の決まりごと（描画はしない）。テストからも呼べるよう、three.js を使わない。
// 押している間は巻いて糸が張り、離すとゆるむ。張りを「ちょうどいい帯」に保つと早く寄る。
// 魚があばれる・はねる前には、かならず 0.4 秒の予兆（泡と糸のふるえ）がある。

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 魚の動き方。reel は巻く速さ、pull は引く力、calm / run はひと休みとあばれる時間（秒）。
// hold は、落ち着いている魚を巻き続けたときに近づく張り。小さな魚は「ちょうどいい帯」の中、
// 大物ほど強く、巻き続けると危ない帯へ入る（こまめに力を抜く）。
// bite はあわせられる時間、nibbles / gap / dip は食いつく前の「つんつん」の回数・間・深さ。
// speed は水面の影の泳ぐ速さ。
export const STYLES = {
  tiny: { id: 'tiny', reel: .36, pull: .18, hold: .66, calm: [1.4, 2], run: [.5, .7], bite: .8, nibbles: [2, 4], gap: [.35, .55], dip: .035, speed: 1.1 },
  gentle: { id: 'gentle', reel: .21, pull: .36, hold: .68, calm: [1.8, 2.5], run: [.8, 1.1], bite: 1, nibbles: [1, 3], gap: [.6, .9], dip: .045, speed: .7 },
  dash: { id: 'dash', reel: .17, pull: .5, hold: .72, calm: [1.3, 2], run: [1.1, 1.5], bite: 1, nibbles: [1, 2], gap: [.6, 1], dip: .04, speed: .9, side: true },
  jump: { id: 'jump', reel: .18, pull: .48, hold: .7, calm: [1.5, 2.1], run: [.75, .75], bite: .9, nibbles: [1, 3], gap: [.5, .8], dip: .045, speed: .85, jump: true },
  heavy: { id: 'heavy', reel: .19, pull: .44, hold: .84, calm: [1.8, 2.6], run: [1.2, 1.7], bite: 1.1, nibbles: [1, 2], gap: [.9, 1.3], dip: .06, speed: .45, heavy: true },
  tricky: { id: 'tricky', reel: .17, pull: .62, hold: .9, calm: [1.3, 2], run: [.9, 1.4], bite: .75, nibbles: [2, 4], gap: [.4, 1.2], dip: .05, speed: .6, feint: true },
  deadweight: { id: 'deadweight', reel: .19, pull: .2, hold: .84, calm: [99, 99], run: [0, 0], bite: 1.4, nibbles: [0, 0], gap: [0, 0], dip: 0, speed: .05 },
};

// 糸の張りの帯。droop より下が続くと針がはずれ、1 に張りついたままだと糸が切れる。
export const ZONE = { droop: .08, slack: .15, sweet: .45, danger: .8 };
export function zoneOf(tension) {
  if (tension < ZONE.slack) return 'slack';
  if (tension < ZONE.sweet) return 'safe';
  return tension <= ZONE.danger ? 'sweet' : 'danger';
}
const ZONE_REEL = { slack: .8, safe: 1, sweet: 1.45, danger: .7 };

const between = ([a, b], random) => a + random() * (b - a);

// 魚がかかったところから始める。size / min / max は cm（大きいほど少し強く引く）。
// nice は魚影の少し前に落とせた「ナイスキャスト」、kind は失敗が続いたあとのやさしい一回、
// tutorial は、まだ一匹もつったことがないとき。noJump は氷の穴（はねられない）。
export function startFight(style, { size = 0, min = 0, max = 0, nice = false, kind = false, tutorial = false, noJump = false } = {}, random = Math.random) {
  const sizeK = max > min ? clamp((size - min) / (max - min), 0, 1) : 0;
  return {
    style,
    t: 0,
    progress: nice ? .26 : .18,
    tension: .35,
    state: 'calm',
    stateLeft: .9 + random() * .4,
    runDir: random() < .5 ? -1 : 1,
    tired: 0,
    pull: style.pull * (.9 + .2 * sizeK) * (kind ? .82 : 1),
    snapGrace: kind ? .65 : .45,
    tutorial,
    noJump,
    snap: 0,
    slack: 0,
    danger: 0,
    droop: 0,
    reelTime: 0,
    sweetTime: 0,
    result: null,
    perfect: false,
    events: [],
  };
}

function nextState(f, random) {
  const st = f.style;
  if (st.id === 'deadweight') {
    f.state = 'calm';
    f.stateLeft = 99;
    return;
  }
  if (f.state === 'calm') {
    f.state = 'telegraph';
    f.stateLeft = .4;
    f.events.push('telegraph');
  } else if (f.state === 'telegraph') {
    if (st.jump && !f.noJump && random() < .7) {
      f.state = 'jump';
      f.stateLeft = .75;
      f.events.push('jump');
    } else {
      f.state = 'run';
      f.stateLeft = between(st.run, random);
      f.runDir = random() < .5 ? -1 : 1;
      f.events.push('run');
    }
  } else if (f.state === 'jump') {
    // 水にもどったあと 1 秒は、つかれて寄せやすい。
    f.state = 'calm';
    f.stateLeft = between(st.calm, random);
    f.tired = 1;
    f.events.push('splashdown');
  } else {
    f.state = 'calm';
    // きまぐれな大物は、ひと休みが短いことがある（そのあとも、かならず予兆がある）。
    f.stateLeft = st.feint && random() < .3 ? .5 + random() * .3 : between(st.calm, random);
    f.events.push('rest');
  }
}

// 1 フレームすすめる。held はボタンを押しているか。結果は f.result（'land' | 'snap' | 'escape'）。
export function stepFight(f, held, dt, random = Math.random) {
  if (f.result) return f;
  const st = f.style;
  f.events.length = 0;
  f.t += dt;
  f.stateLeft -= dt;
  if (f.stateLeft <= 0) nextState(f, random);
  f.tired = Math.max(0, f.tired - dt);
  const zone = zoneOf(f.tension);
  // 重い魚は、離しても張りがゆっくりしか下がらない。
  const ease = .42 * (st.heavy ? .6 : 1);
  let dTension;
  let dProgress = 0;
  if (f.state === 'jump') {
    dTension = held ? 1.4 : -.3;
  } else if (f.state === 'run') {
    if (held) {
      dTension = .34 + f.pull * .95;
      dProgress = st.reel * .35;
    } else {
      // 重い大物があばれていても、離せば少しずつは下がる。
      dTension = Math.min(-.14, -ease + f.pull * .45);
      dProgress = -f.pull * .05;
    }
  } else if (held) {
    // 魚なりの強さへ近づく。張りすぎから巻き続けても、離すより早くは下がらない。
    const toward = (st.hold - f.tension) * 1.6;
    dTension = toward >= 0 ? toward : toward * .25;
    dProgress = st.reel * (ZONE_REEL[zone] + (f.tired > 0 ? .2 : 0));
  } else {
    dTension = -ease;
  }
  // かかった直後と、はじめての一匹は、張りがゆっくり上がる。
  if (dTension > 0 && (f.t < .4 || f.tutorial)) dTension *= f.t < .4 ? .35 : .8;
  f.tension = clamp(f.tension + dTension * dt, 0, 1);
  f.progress = clamp(f.progress + dProgress * dt, 0, 1);
  // ゆるみすぎ：魚が少し沖へ戻り、続くと針がはずれる。巻けば戻る。
  if (f.tension <= ZONE.droop) {
    f.slack += dt;
    f.droop += dt;
    f.progress = Math.max(0, f.progress - .06 * dt);
  } else if (held) {
    f.slack = Math.max(0, f.slack - 2.5 * dt);
  }
  // 張りすぎ：1 に張りついたままだと切れる。離せば戻る。
  if (f.tension >= .999) f.snap += dt;
  else f.snap = Math.max(0, f.snap - 3 * dt);
  if (f.tension > ZONE.danger) f.danger += dt;
  if (held) {
    f.reelTime += dt;
    if (zoneOf(f.tension) === 'sweet') f.sweetTime += dt;
  }
  if (f.snap >= f.snapGrace) {
    f.result = 'snap';
  } else if (f.slack >= 2.2 || f.t > 30) {
    f.result = 'escape';
  } else if (f.progress >= 1) {
    f.result = 'land';
    // きれいに つりあげた：危ない帯もゆるみもほとんどなく、巻いている間の半分以上が「ちょうどいい」。
    f.perfect = f.danger < .35 && f.droop < .5 && f.reelTime > .4 && f.sweetTime / f.reelTime >= .55;
  }
  return f;
}
