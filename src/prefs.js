// 見た目や音の設定をこのブラウザに残す。保存できない環境では、その回だけの設定として動く。
const STORAGE_KEY = 'ganadi.prefs.v1';

const CHOICES = {
  style: ['lowpoly', 'ps1', 'dot', 'smooth'],
  character: ['ganadi', 'gonyani'],
  pixelSize: [512, 320, 256],
  dotScale: [2, 3, 4],
};
const FLAGS = ['sound', 'bgm', 'evening', 'snow', 'rain', 'outline', 'virtualPad', 'timeFlows', 'companion'];

export function loadPrefs() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch { /* Fall back to the defaults. */ }
  const prefs = {};
  for (const [key, options] of Object.entries(CHOICES)) {
    if (options.includes(saved[key])) prefs[key] = saved[key];
  }
  for (const key of FLAGS) {
    if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
  }
  // 一日の時刻（秒）。
  if (Number.isFinite(saved.clock) && saved.clock >= 0) prefs.clock = saved.clock;
  // 最後に遊んでいた時刻（ミリ秒）。しばらくあけて戻ったら、天気を変える。
  if (Number.isFinite(saved.lastSeen) && saved.lastSeen > 0) prefs.lastSeen = saved.lastSeen;
  return prefs;
}

export function createPrefsStore() {
  const prefs = loadPrefs();
  return {
    prefs,
    remember(patch) {
      Object.assign(prefs, patch);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      } catch { /* Settings still apply until the page closes. */ }
    },
  };
}
