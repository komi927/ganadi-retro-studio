// 広場の一日。昼 → 夕方 → 夜 → 明け方 → 昼… と、ゆっくり進む（1日はおよそ16分）。
// clock は一日のはじまり（朝）からの秒数。明るさは evening（夕焼けの色）と night（夜の暗さ）の割合で表す。

export const DAY_LENGTH = 960;

// 時間帯ごとの区切り（秒）。それぞれの「その時間帯らしい」ところの始まりと終わり。
const PHASES = [
  { id: 'day', from: 0, to: 470 },
  { id: 'evening', from: 470, to: 620 },
  { id: 'night', from: 620, to: 880 },
  { id: 'dawn', from: 880, to: DAY_LENGTH },
];

// 明るさの移り変わり。[秒, evening, night]。あいだはなめらかにつなぐ。
const KEYS = [
  [0, 0, 0],
  [440, 0, 0],
  [500, 1, 0],
  [600, 1, 0],
  [660, .15, 1],
  [870, 0, 1],
  [915, .55, .25],
  [945, .2, 0],
  [DAY_LENGTH, 0, 0],
];

const smooth = (t) => t * t * (3 - 2 * t);

export function daylightAt(clock) {
  const c = ((clock % DAY_LENGTH) + DAY_LENGTH) % DAY_LENGTH;
  for (let i = 1; i < KEYS.length; i++) {
    const [t1, e1, n1] = KEYS[i];
    if (c > t1) continue;
    const [t0, e0, n0] = KEYS[i - 1];
    const k = smooth((c - t0) / Math.max(1e-6, t1 - t0));
    return { evening: e0 + (e1 - e0) * k, night: n0 + (n1 - n0) * k };
  }
  return { evening: 0, night: 0 };
}

export function phaseAt(clock) {
  const c = ((clock % DAY_LENGTH) + DAY_LENGTH) % DAY_LENGTH;
  return PHASES.find((phase) => c >= phase.from && c < phase.to) || PHASES[0];
}

// その時間帯らしい色になりきったところの時刻（テントで寝たあと・手動で決めたとき）。
// 明け方は、空が色づいてきたところで起きる（朝つゆは朝のはじめまで残る）。
export const PHASE_CLOCK = { day: 40, evening: 505, night: 665, dawn: 905 };

// テントでひと眠りしたあとの時間帯。昼→夕方→夜→明け方→朝。
export function afterNap(clock) {
  const { id } = phaseAt(clock);
  return { day: 'evening', evening: 'night', night: 'dawn', dawn: 'day' }[id] || 'day';
}
