// あそび帳に並べる遊び・ひろいもの・つれたもの。並び順がそのまま帳面の順になる。
export const PLAYS = [
  { id: 'butterfly', icon: '🦋', name: 'ちょうちょ', hint: '花のそばで、しばらくじっとしてみよう' },
  { id: 'sparrow', icon: '🐦', name: 'すずめ', hint: '芝生のすずめに近づいてみよう' },
  { id: 'firefly', icon: '✨', name: 'ホタル', hint: '夕方の水辺で、じっとしてみよう' },
  { id: 'fireflyHand', icon: '🫶', name: 'ホタルを手のひらに', hint: 'ホタルが寄ってきたら、そっとすくってみよう' },
  { id: 'echo', icon: '🪣', name: '井戸のこだま', hint: '青屋根の井戸をのぞいてみよう' },
  { id: 'apple', icon: '🍎', name: 'りんごがおちた', hint: '果樹園の木をゆらしてみよう' },
  { id: 'tentNap', icon: '⛺', name: 'テントでひと休み', hint: '森のテントで休むと、時間が進む' },
  { id: 'swing', icon: '🌳', name: 'ぶらんこ', hint: '大きな木のぶらんこに乗ってみよう' },
  { id: 'swingJump', icon: '💫', name: 'ぶらんこジャンプ', hint: 'ぶらんこを大きくこいで、勢いよくとびおりよう' },
  { id: 'fishing', icon: '🎣', name: 'はじめてのつり', hint: '池の桟橋で、つりをしてみよう' },
  { id: 'perfectCatch', icon: '✨', name: 'きれいに つりあげた', hint: '糸をちょうどいい張りに保って、つりあげよう' },
  { id: 'nightFishing', icon: '🌙', name: '夜づり', hint: '夜の池で、つりをしてみよう' },
  { id: 'iceFishing', icon: '❄️', name: 'ワカサギつり', hint: '雪の日に、凍った池の穴でつってみよう' },
  { id: 'stones', icon: '🪨', name: '飛び石わたり', hint: '池の飛び石をわたって、小島へ' },
  { id: 'splash', icon: '💦', name: 'ぽちゃん', hint: '…池に落ちても、ぶるぶるすれば大丈夫' },
  { id: 'skate', icon: '⛸️', name: 'こおった池', hint: '雪の日は池が凍る。上をすべってみよう' },
  { id: 'tailChase', icon: '🌀', name: 'しっぽおいかけ', hint: 'ガナディで、しばらく何もしないでいると…' },
  { id: 'groom', icon: '🐾', name: 'けづくろい', hint: 'ゴニャニで、しばらく何もしないでいると…' },
  { id: 'pet', icon: '✋', name: 'なでなで', hint: 'キャラをタップしてなでよう' },
  { id: 'cushion', icon: '🩷', name: 'クッションでぽよん', hint: 'ピンクのクッションに乗ってみよう' },
  { id: 'rice', icon: '🍚', name: '白いごはん', hint: 'ガナディで白いごはんに近づこう' },
  { id: 'snack', icon: '🍰', name: 'おやつタイム', hint: 'おやつ台でいちごをのせて、分けよう' },
  { id: 'climb', icon: '🪑', name: 'ゴンニョンイの頭の上', hint: 'ベンチで「のぼる」' },
  { id: 'cheek', icon: '☺️', name: 'ほっぺを寄せる', hint: '相方を呼んで、そばに行こう' },
  { id: 'sharedNap', icon: '💤', name: 'いっしょにおひるね', hint: '相方のそばで「おひるね」' },
  { id: 'photo', icon: '📸', name: '記念写真', hint: '「撮影」でゴンニョンイに撮ってもらおう' },
  { id: 'snowman', icon: '⛄', name: 'ゆきガナディ', hint: '雪の日に、雪玉を転がして大きくしよう' },
  { id: 'napHunt', icon: '🔎', name: 'かくれんぼ', hint: '広場の立て札で、かくれんぼをしよう' },
  // 雨の日
  { id: 'puddle', icon: '🌧️', name: 'みずたまり ぴちゃぴちゃ', hint: 'ガナディで、雨の日の水たまりをふんでみよう' },
  { id: 'puddleHop', icon: '💧', name: 'みずたまりを ぴょん', hint: 'ゴニャニで、雨の日の水たまりへ歩いていこう' },
  { id: 'shakeOff', icon: '🫧', name: 'ぶるぶるっ', hint: 'ガナディで、雨の中しばらく立っていると…' },
  { id: 'umbrella', icon: '☂️', name: 'あいあいがさ', hint: '雨の日に、二匹でならんで立ち止まろう' },
  { id: 'frog', icon: '🐸', name: 'かえるが ぴょこん', hint: '雨の日の水辺で、じっとしてみよう' },
  { id: 'snail', icon: '🐌', name: 'かたつむり', hint: '雨の日に、岩や木の根もとをさがそう' },
  { id: 'rainbow', icon: '🌈', name: '雨あがりのにじ', hint: 'しばらく雨をふらせてから、やませてみよう' },
  // それぞれのくせ
  { id: 'boxCat', icon: '📦', name: 'ぴったりの箱', hint: 'ゴニャニで、広場の段ボールに入ってみよう' },
  { id: 'boxDog', icon: '📦', name: '箱がとれない', hint: 'ガナディで、広場の段ボールに入ってみよう' },
  { id: 'dig', icon: '🕳️', name: 'ほりほり', hint: '土がもこもこ動いているところを、ほってみよう' },
  { id: 'mole', icon: '👋', name: 'ドドジに ばったり', hint: 'あちこち、ほってみると…' },
  { id: 'scratch', icon: '🪵', name: 'つめとぎ', hint: 'ゴニャニで、木の幹のそばに行ってみよう' },
  { id: 'campfire', icon: '🔥', name: 'たき火', hint: '池の東のたき火で、ひと休みしよう' },
  { id: 'yakiimo', icon: '🍠', name: 'やきいも', hint: 'ほって見つけたおいもを、たき火で焼こう' },
  // 夜と明け方
  { id: 'shootingStar', icon: '🌠', name: '流れ星におねがい', hint: '晴れた夜、果樹園の南の原っぱのシートで星を見よう' },
  { id: 'owl', icon: '🦉', name: 'フクロウとごあいさつ', hint: '夜の大きな木を見上げると、だれかいるかも' },
  // ガナディの仲間たち
  { id: 'dodoji', icon: '👽', name: 'ドドジの観察記録', hint: 'ときどき、こっちを観察しているだれかがいる。話しかけてみよう' },
  { id: 'mitei', icon: '🐹', name: '勇敢なミテイ', hint: '井戸と木いちご屋台のあいだの小さな家に、昼間はだれかいる' },
  { id: 'wawa', icon: '🐕', name: 'ワワと なかよし', hint: '恥ずかしがり屋の子には、声をかけて、じっと待つと…' },
  { id: 'wawaObey', icon: '🙇', name: 'はい、調子に乗りません', hint: 'ゴニャニで、ワワをじっと見つめてみよう' },
  { id: 'birthday', icon: '🎂', name: 'ガナディの誕生日', hint: '6月20日に、広場へ行ってみよう（特別な記録）', special: true },
  { id: 'dew', icon: '💧', name: 'あさつゆのきらきら', hint: '明け方の花畑で、光るしずくをさがそう（テントで夜に寝ると明け方に起きる）' },
];

export const FINDS = [
  { id: 'acorn', icon: '🌰', name: 'どんぐり' },
  { id: 'pinecone', icon: '🌲', name: 'まつぼっくり' },
  { id: 'clover', icon: '🍀', name: '四つ葉のクローバー' },
  { id: 'stone', icon: '🪨', name: 'きれいな石' },
  { id: 'feather', icon: '🪶', name: 'すずめの羽根' },
  { id: 'apple', icon: '🍎', name: 'りんご' },
  { id: 'berry', icon: '🍓', name: '木いちご' },
  { id: 'wheat', icon: '🌾', name: '小麦の穂' },
  { id: 'mushroom', icon: '🍄', name: 'きのこ' },
  { id: 'bone', icon: '🦴', name: 'ほね' },
  { id: 'potato', icon: '🍠', name: 'さつまいも' },
  { id: 'marble', icon: '🔮', name: 'ビー玉' },
  { id: 'coin', icon: '🪙', name: 'むかしのコイン' },
  { id: 'letter', icon: '💌', name: 'びんの手紙' },
  { id: 'owlFeather', icon: '🪶', name: 'フクロウの羽根' },
];

// 土の中から出てくる「びんの手紙」。だれが書いたのかは、わからない。
export const LETTERS = [
  '池の小島には、いつも四つ葉があるんだって。',
  '雨がやんだら、空を見上げてみて。',
  '夕方の水辺では、じっとしているとホタルが来るよ。',
  'ぶらんこは、思いきりこいでから とびおりるのがコツ。',
  '井戸に向かって、いろんな顔で声をかけてみて。',
  'たき火で焼いたおいもは、はんぶんこがいちばん。',
  '雪の日の池は、つるつるすべるらしい。',
  '段ボールを見ると、入りたくなる子がいるみたい。',
  '夜のぶらんこの木には、ものしりなお客さんが来るらしい。',
  '月の明るい夜、池の奥に銀色の影を見たよ。',
  '明け方の花畑には、朝日をとじこめたしずくがあるんだって。',
];

// なかま図鑑。原作（作者 짤쓸사람）の設定画と相関図、公式プロフィールから。ドドジの観察メモとして見せる。
// relations は「この子 → 相手」の気持ち。hint は、まだ会っていない子の手がかり。
export const FRIENDS = [
  { id: 'ganadi', icon: '🐶', name: 'ガナディ', kind: '犬',
    traits: ['やさしいけど、気分の浮き沈みが激しい', '食べること・友だち・スキンシップ・いたずら・ダンスが大好き', '好物はごはん。誕生日は6月20日'],
    relations: [['ゴニャニ', '友達', 'ganadiGonyani'], ['ゴンニョンイ', '友達', 'residentGanadi', 'ガナディでベンチへ行くと…']] },
  { id: 'gonyani', icon: '🐱', name: 'ゴニャニ', kind: 'リーダー',
    traits: ['自分以外は、みんな部下', '強い'],
    relations: [['ガナディ', '私の部下、私の手下', 'ganadiGonyani'], ['ワワ', '調子に乗るな', 'wawaGonyani', 'ゴニャニでワワを見つめると…'], ['ゴンニョンイ', 'ダサいやつ…', 'residentGonyani', 'ゴニャニでベンチへ行くと…']] },
  { id: 'dodoji', icon: '👽', name: 'ドドジ', kind: 'モグラ型宇宙人',
    traits: ['ガナディと仲間たちを観察中', '話すことができる'],
    relations: [['ワワ', '観察対象', 'wawaDodoji', 'ワワとドドジが近くにいると…']],
    hint: '広場のどこかで、だれかがこっちを観察している…' },
  { id: 'resident', icon: '🦖', name: 'ゴンニョンイ', kind: '忙しい現代人',
    traits: ['人間の友達がいない', '最近、テンプルステイに興味がある', '気が弱いけど、気配りができる'],
    relations: [['ガナディ', '最高の友達！', 'residentGanadi', 'ガナディでベンチへ行くと…'], ['ゴニャニ', '不良…', 'residentGonyani', 'ゴニャニでベンチへ行くと…']],
    hint: '広場のベンチに、大きなだれかがすわっている' },
  { id: 'mitei', icon: '🐹', name: 'ミテイ', kind: 'ハムスター',
    traits: ['勇敢'], relations: [],
    hint: '井戸と木いちご屋台のあいだの芝生に、小さな家がある' },
  { id: 'wawa', icon: '🐕', name: 'ワワ', kind: 'チワワ',
    traits: ['性格イカれてる', '恥ずかしがり屋'],
    relations: [['ドドジ', '何？消えろ', 'wawaDodoji', 'ワワとドドジが近くにいると…'], ['ゴニャニ', 'はい、調子に乗りません', 'wawaGonyani', 'ゴニャニでワワを見つめると…']],
    hint: '昼間、風車のあたりを、ときどきだれかが走りまわっている' },
];

// 大きさは cm。weight が大きいほどよくつれる（時間帯と天気で fishWeight が変える）。
// band は泳いでいる深さ（near＝手前の浅いところ、mid＝まん中、far＝奥の深いところ）。
// style はやりとりの動き方（fishing.js の STYLES）。shape は水面に見える影の形。
// hint は、まだつれていない魚のあそび帳の手がかり。
export const FISH = [
  { id: 'medaka', icon: '🐟', name: 'メダカ', min: 3, max: 4, weight: 24, color: '#C9C2A2',
    band: 'near', style: 'tiny', shape: 'tiny', hint: '浅いところで、ちいさな影をねらってみよう' },
  { id: 'funa', icon: '🐟', name: 'フナ', min: 12, max: 24, weight: 22, ice: 16, color: '#9DA87F',
    band: 'mid', style: 'gentle', shape: 'fish', hint: '池のまん中あたりを、のんびり泳いでいるよ' },
  { id: 'goldfish', icon: '🐠', name: '金魚', min: 6, max: 12, weight: 14, color: '#F59A3C', shadow: '#5E2A24',
    band: 'near', style: 'gentle', shape: 'fish', hint: '明るい時間の浅いところに、赤い影が見えるかも' },
  { id: 'tanago', icon: '🐟', name: 'タナゴ', min: 5, max: 9, weight: 14, color: '#D7B9C9', glow: '#F2E6FF', glowAmp: .55,
    band: 'near', style: 'tiny', shape: 'tiny', hint: '明け方の池で、小さくきらめく影をさがそう' },
  { id: 'crayfish', icon: '🦞', name: 'ザリガニ', min: 8, max: 14, weight: 16, color: '#D9533F',
    band: 'near', style: 'heavy', shape: 'claw', hint: '雨の日の岸ぎわに、ひそんでいるかも' },
  { id: 'turtle', icon: '🐢', name: 'ちいさなカメ', min: 10, max: 18, weight: 5, color: '#6F9C5C',
    band: 'near', style: 'heavy', shape: 'round', hint: 'よく晴れた昼、浅いところをのぞいてみよう' },
  { id: 'trout', icon: '🐠', name: 'ニジマス', min: 20, max: 38, weight: 11, ice: 14, color: '#B9B7C4',
    band: 'mid', style: 'jump', shape: 'fish', hint: '雨あがりに、にじが出たら池へ行ってみよう' },
  { id: 'koi', icon: '🎏', name: 'コイ', min: 30, max: 62, weight: 10, color: '#E46A4E',
    band: 'far', style: 'tricky', shape: 'fish', hint: '池の深いところに、大きな影が泳いでいるよ' },
  { id: 'catfish', icon: '🐟', name: 'ナマズ', min: 35, max: 58, weight: 8, color: '#6E6A62',
    band: 'far', style: 'heavy', shape: 'whisker', hint: '夕方から夜、それか雨の日の深いところにいるよ' },
  { id: 'eel', icon: '🐟', name: 'ウナギ', min: 40, max: 72, weight: 10, color: '#545A63',
    band: 'mid', style: 'dash', shape: 'long', hint: '夜の池に、細長い影が出るみたい' },
  { id: 'wakasagi', icon: '🐟', name: 'ワカサギ', min: 7, max: 13, weight: 0, ice: 60, color: '#CBD8DE',
    band: 'ice', style: 'tiny', shape: 'tiny', hint: '雪の日に、凍った池の穴から糸をたらしてみよう' },
  { id: 'goldenKoi', icon: '✨', name: '金色のコイ', min: 48, max: 75, weight: 1.8, color: '#F4C64A',
    band: 'far', style: 'tricky', shape: 'fish', glow: '#FFD45C', hint: '夕焼けの池の深いところで、まぶしい影が光るらしい' },
  { id: 'silverKoi', icon: '🌙', name: '銀色のコイ', min: 48, max: 76, weight: 2, color: '#E8EDF4',
    band: 'far', style: 'tricky', shape: 'fish', glow: '#DCE8FF', hint: '月が出た静かな夜、深いところに銀の影が泳ぐんだって' },
  { id: 'boot', icon: '👢', name: '長ぐつ', min: 0, max: 0, weight: 6, ice: 8, color: '#5E6E8C',
    band: 'near', style: 'deadweight', shape: 'still', hint: '…ときどき、魚じゃないものもかかるみたい' },
];

// いまの時間帯と天気での、つれやすさ。
// phase: 'day' | 'evening' | 'night' | 'dawn'。ice は雪の日の、凍った池の穴づり。
export function fishWeight(fish, { phase = 'day', rain = false, rainbow = false, ice = false } = {}) {
  if (ice) return fish.ice || 0;
  let w = fish.weight;
  const sunny = !rain;
  const bright = phase === 'day' || phase === 'evening';
  switch (fish.id) {
    case 'goldfish': w *= bright ? (sunny ? 1.3 : .7) : 0; break;
    case 'tanago': w *= (phase === 'dawn' ? 1 : .2) * (rainbow ? 1.5 : 1); break;
    case 'crayfish': w *= rain ? 1 : .15; break;
    case 'turtle': w *= sunny && bright ? 1 : 0; break;
    case 'trout': w *= (phase === 'day' || phase === 'dawn' ? 1 : phase === 'evening' ? .5 : 0) * (rainbow ? 3 : 1); break;
    case 'catfish': w *= rain || phase === 'night' ? 2.5 : phase === 'evening' ? 1.5 : .15; break;
    case 'eel': w *= phase === 'night' ? (rain ? 1.8 : 1) : 0; break;
    case 'goldenKoi': w *= sunny && bright ? (phase === 'evening' ? 2.5 : 1) : 0; break;
    case 'silverKoi': w *= sunny && phase === 'night' ? 1 : 0; break;
    default: break;
  }
  return w;
}
