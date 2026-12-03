// あそび帳に並べる遊び・ひろいもの・つれたもの。並び順がそのまま帳面の順になる。
export const PLAYS = [
  { id: 'butterfly', icon: '🦋', name: 'ちょうちょ', hint: '花のそばで、しばらくじっとしてみよう' },
  { id: 'sparrow', icon: '🐦', name: 'すずめ', hint: '芝生のすずめに近づいてみよう' },
  { id: 'firefly', icon: '✨', name: 'ホタル', hint: '夕方の水辺で、じっとしてみよう' },
  { id: 'echo', icon: '🪣', name: '井戸のこだま', hint: '青屋根の井戸をのぞいてみよう' },
  { id: 'apple', icon: '🍎', name: 'りんごがおちた', hint: '果樹園の木をゆらしてみよう' },
  { id: 'tentNap', icon: '⛺', name: 'テントでひと休み', hint: '森のテントで休むと、時間が進む' },
  { id: 'swing', icon: '🌳', name: 'ぶらんこ', hint: '大きな木のぶらんこに乗ってみよう' },
  { id: 'swingJump', icon: '💫', name: 'ぶらんこジャンプ', hint: 'ぶらんこを大きくこいで、勢いよくとびおりよう' },
  { id: 'fishing', icon: '🎣', name: 'はじめてのつり', hint: '池の桟橋で、つりをしてみよう' },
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
  { id: 'napHunt', icon: '🔎', name: 'かくれんぼ', hint: '広場メニューの「かくれんぼ」で見つけよう' },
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
  { id: 'mole', icon: '👋', name: 'もぐらに ばったり', hint: 'あちこち、ほってみると…' },
  { id: 'scratch', icon: '🪵', name: 'つめとぎ', hint: 'ゴニャニで、木の幹のそばに行ってみよう' },
  { id: 'campfire', icon: '🔥', name: 'たき火', hint: '池の東のたき火で、ひと休みしよう' },
  { id: 'yakiimo', icon: '🍠', name: 'やきいも', hint: 'ほって見つけたおいもを、たき火で焼こう' },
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
];

// 大きさは cm。weight が大きいほどよくつれる。
export const FISH = [
  { id: 'medaka', icon: '🐟', name: 'メダカ', min: 3, max: 4, weight: 26, color: '#C9C2A2' },
  { id: 'funa', icon: '🐟', name: 'フナ', min: 12, max: 24, weight: 24, color: '#9DA87F' },
  { id: 'goldfish', icon: '🐠', name: '金魚', min: 6, max: 12, weight: 13, color: '#F0743F' },
  { id: 'trout', icon: '🐠', name: 'ニジマス', min: 20, max: 38, weight: 12, color: '#B9B7C4' },
  { id: 'koi', icon: '🎏', name: 'コイ', min: 30, max: 62, weight: 10, color: '#F2EDE4' },
  { id: 'catfish', icon: '🐟', name: 'ナマズ', min: 35, max: 58, weight: 6, color: '#6E6A62' },
  { id: 'goldenKoi', icon: '✨', name: '金色のコイ', min: 48, max: 75, weight: 1.6, color: '#F4C64A' },
  { id: 'boot', icon: '👢', name: '長ぐつ', min: 0, max: 0, weight: 7, color: '#5E6E8C' },
];
