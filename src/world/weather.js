// 天気の変わりやすさ。
// - 歩いている間：ときどき、にわか雨がふる（雪の日はふらない）。
// - テントで寝て起きたとき：雪がふりだす・やむのは、このときだけ（雪だるまが目の前でとけないように）。
// - しばらくあけて戻ったとき：前の天気は、たいてい変わっている。
// 遊んでいる時間のうち雨はおよそ1割（30分に1回ほど、3分くらいのにわか雨）、
// 寝て起きたときの雪は1割弱になるようにしてある。
export const WEATHER = {
  firstCheck: [150, 270], // 開いてから、はじめて雨を考えるまで（秒）
  dryCheck: [240, 400], // 晴れている間、次に雨を考えるまで
  rainChance: .22, // そのとき、雨がふりだす確率
  shower: [150, 250], // にわか雨の長さ
  afterRain: [300, 480], // 雨がやんでから、次に雨を考えるまで（すぐにはふりなおさない）
  nap: {
    snowStartMorning: .08, // 朝に起きたとき、雪がふりだしている確率
    snowStart: .05, // ほかの時間帯に起きたとき
    snowStop: .7, // 雪の日に寝て起きると、やんでいる確率
    rainStart: .1,
    rainStop: .6,
  },
  away: { minutes: 30, keep: .3 }, // これより長くあけたら、前の天気が続いているのはこの割合だけ
};

export const between = ([a, b], random = Math.random) => a + random() * (b - a);

// 歩いている間、雨のタイマーが切れたとき。雨をどうするかと、次のタイマー（秒）を返す。
export function nextShower({ rain, snow }, random = Math.random) {
  if (rain) return { rain: false, wait: between(WEATHER.afterRain, random) };
  const start = !snow && random() < WEATHER.rainChance;
  return { rain: start, wait: between(start ? WEATHER.shower : WEATHER.dryCheck, random) };
}

// テントで寝て起きたときの天気（wake は起きた時間帯）と、次の雨のタイマー（秒）。
export function weatherAfterNap({ rain, snow }, wake, random = Math.random) {
  const odds = WEATHER.nap;
  let next;
  if (snow) next = { snow: random() >= odds.snowStop, rain: false };
  else if (random() < (wake === 'day' ? odds.snowStartMorning : odds.snowStart)) next = { snow: true, rain: false };
  else next = { snow: false, rain: rain ? random() >= odds.rainStop : random() < odds.rainStart };
  next.wait = between(next.rain ? WEATHER.shower : WEATHER.dryCheck, random);
  return next;
}

// 前回の天気（雪・雨）が、開きなおしたときにも続いているか。lastSeen は最後に遊んでいた時刻（ミリ秒）。
export function weatherLasts(lastSeen, now = Date.now(), random = Math.random) {
  if (!Number.isFinite(lastSeen)) return true;
  return now - lastSeen < WEATHER.away.minutes * 60e3 || random() < WEATHER.away.keep;
}
