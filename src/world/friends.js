// 原作「가나디」の仲間たち（作者 짤쓸사람 の設定画と相関図をもとに）。
// ・ドドジ：モグラ型宇宙人。ガナディと仲間たちを観察している。話すことができる（この子だけは言葉を話す）。
//   ワワは「観察対象」。耳のない丸い頭に、点の目と小さな鼻、ω の口。
// ・ミテイ：ハムスター。勇敢。
// ・ワワ：チワワ。性格はイカれていて、恥ずかしがり屋。ゴニャニには「はい、調子に乗りません」、ドドジには「何？消えろ」。
// 相関図の強い言葉は、ふきだしには出さない（なかま図鑑のドドジの観察メモにだけ書く）。動きと距離で見せる。
import { THREE } from '../three.js';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';
import { resolveGroundContact } from './physics.js?v=22';

const { clamp, smoothstep, lerp, euclideanModulo } = THREE.MathUtils;
const cel = (geometry) => ensureFlatNormalAttribute(geometry, true);
const rand = (a, b) => a + Math.random() * (b - a);
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const turnTo = (from, to) => euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const wayGoal = new THREE.Vector3();

// ドドジが観察する場所（木や風車の近く）。葉に頭がかくれないよう、幹から2mほど離れた芝生。
const DODOJI_SPOTS = [
  { x: -8.6, z: -7.1 }, { x: 8.7, z: 14.1 }, { x: -20.4, z: 5.4 },
  { x: -20.3, z: -16.4 }, { x: 19.6, z: 12.2 }, { x: -2.6, z: 21.4 },
];
// ミテイの巣（広場の北の芝生。ゴンニョンイのベンチへも、勇敢に出かける）。
const MITEI_HOME = { x: 5.4, z: -10.6 };
// ワワは風車のまわり。走りまわる輪の中心と、かくれる物かげ。
const WAWA_HOME = { x: 4.6, z: 14.4 };
const WAWA_HIDES = [{ x: 4.5, z: 18.2 }, { x: -1.7, z: 21.0 }, { x: 8.2, z: 13.6 }];
// ワワがやって来て、帰っていく道（風車の裏の小道）。
const WAWA_EXIT = { x: 9.6, z: 22.4 };
// 仲間はいつもいるわけではない。ときどき広場へやって来て、しばらくすると帰る（秒）。
const VISIT = {
  dodoji: { stay: [150, 260], away: [100, 220] },
  mitei: { stay: [180, 320], away: [80, 160] },
  wawa: { stay: [120, 240], away: [120, 260] },
};
// ぶつかる大きさ（主人公・相方・ボールが、すり抜けないように）。
const BODY = { dodoji: { r: .5, h: 1.9 }, mitei: { r: .3, h: .5 }, wawa: { r: .32, h: 1.0 } };
// 6月20日（ガナディの誕生日）だけ、広場にケーキのテーブルが出る。
const PARTY = { x: -1.7, z: 2.6 };
// ゴニャニのおみやげ（獲物のかわりに、ひろいもの）。
const GIFTS = ['feather', 'acorn', 'marble', 'stone', 'clover', 'pinecone'];

export function createFriends({ world, effects }) {
  const fx = new THREE.Group();
  fx.name = 'Friends';
  world.ambientGroup.add(fx);
  const round = cel(new THREE.SphereGeometry(1, 12, 8));
  const cone = cel(new THREE.ConeGeometry(1, 1, 6));
  const box = cel(new THREE.BoxGeometry(1, 1, 1));
  const arc = new THREE.TorusGeometry(1, .26, 4, 10, Math.PI);
  const ink = createCelMaterial('#3A3740', '#2A2830', '#1A1820');
  const shine = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const add = (parent, geometry, material, [x, y, z], [sx, sy, sz] = [1, 1, 1], rot = null) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    if (rot) mesh.rotation.set(...rot);
    parent.add(mesh);
    return mesh;
  };
  // 「ω」の口：小さな半円を二つならべる。
  const omega = (parent, x, y, z, s) => {
    const group = new THREE.Group();
    for (const side of [-1, 1]) add(group, arc, ink, [x + side * s * .95, y, z], [s, s, s], [0, 0, Math.PI]);
    parent.add(group);
    return group;
  };

  // ---------- ドドジ：耳のない、つるんとした丸い頭。点の目、小さな鼻、ωの口。 ----------
  const dodoji = (() => {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const skin = createCelMaterial('#F0EDE6', '#D1CCC4', '#A59F97');
    const paper = createCelMaterial('#FFFDF3', '#EDE6D2', '#C9C0A8');
    const cover = createCelMaterial('#8C6B52', '#6F533F', '#4F3B2D');
    add(body, round, skin, [0, .62, 0], [.42, .5, .38]);
    for (const side of [-1, 1]) add(body, round, skin, [side * .13, .07, .08], [.13, .08, .16]);
    const arms = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * .32, .86, .04);
      body.add(pivot);
      add(pivot, round, skin, [side * .02, -.17, .02], [.1, .22, .1]);
      return pivot;
    });
    const head = new THREE.Group();
    head.position.y = 1.55;
    body.add(head);
    add(head, round, skin, [0, 0, 0], [.62, .6, .6]);
    for (const side of [-1, 1]) add(head, round, ink, [side * .21, .07, .56], [.052, .062, .03]);
    omega(head, 0, -.13, .585, .045);
    // 公式絵の、ωの上にちょこんとのった小さな鼻。
    add(head, round, ink, [0, -.093, .594], [.034, .024, .022]);
    // 観察ノート（右手）。
    const notebook = new THREE.Group();
    notebook.position.set(.16, .78, .32);
    notebook.rotation.set(-.5, -.25, 0);
    add(notebook, box, cover, [0, 0, 0], [.2, .26, .025]);
    add(notebook, box, paper, [0, 0, .015], [.17, .23, .01]);
    body.add(notebook);
    // もぐるときの土の山。
    const mound = add(root, round, createCelMaterial('#A8835F', '#8B6A4B', '#674D36'), [0, 0, 0], [.55, .16, .55]);
    mound.visible = false;
    fx.add(root);
    return {
      id: 'dodoji', root, body, head, arms, notebook, mound,
      state: 'observe', t: 0, spot: 0, next: rand(30, 50), care: 0, pos: root.position, yaw: 0,
    };
  })();

  // ---------- ミテイ：頭と体がひとつの、おもちのような丸い形。小さな丸い耳、点の目、横棒の口。 ----------
  const mitei = (() => {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const fur = createCelMaterial('#FFF6E3', '#E9D9BA', '#C8B38F');
    const belly = createCelMaterial('#FFFFFF', '#F2EADC', '#D6C9B2');
    // 底は平らめ、上に向かって丸くすぼまる。
    add(body, round, fur, [0, .2, 0], [.34, .2, .3]);
    add(body, round, fur, [0, .38, 0], [.29, .27, .26]);
    add(body, round, belly, [0, .26, .16], [.21, .15, .16]);
    const head = new THREE.Group();
    head.position.y = .5;
    body.add(head);
    for (const side of [-1, 1]) {
      add(head, round, fur, [side * .16, .13, -.02], [.075, .07, .045]);
      add(head, round, ink, [side * .095, .02, .23], [.028, .034, .02]);
    }
    add(head, box, ink, [0, -.06, .25], [.065, .011, .011]);
    // ミテイの巣：小さな木箱と、わら、ひまわりの種。
    const nest = new THREE.Group();
    const wood = createCelMaterial('#D7AE82', '#B88C62', '#946A49');
    const straw = createCelMaterial('#EED38A', '#D5B66B', '#AC8F4E');
    add(nest, box, wood, [0, .17, -.12], [.56, .34, .06]);
    add(nest, box, wood, [-.25, .17, .06], [.06, .34, .38]);
    add(nest, box, wood, [.25, .17, .06], [.06, .34, .38]);
    add(nest, round, straw, [0, .08, .04], [.24, .08, .18]);
    for (let i = 0; i < 4; i++) add(nest, round, createCelMaterial('#4C4A48', '#383634', '#262422'), [-.3 + i * .18, .02, .42], [.03, .015, .05]);
    nest.position.set(MITEI_HOME.x - .7, 0, MITEI_HOME.z - .5);
    nest.rotation.y = .5;
    fx.add(nest);
    world.obstacles.push({ x: nest.position.x, z: nest.position.z, r: .35, h: .4 });
    fx.add(root);
    return { id: 'mitei', root, body, head, nest, state: 'wander', t: 0, goal: new THREE.Vector3(MITEI_HOME.x, 0, MITEI_HOME.z), pos: root.position, yaw: 0, trip: rand(25, 45) };
  })();

  // ---------- ワワ：大きく斜め上にピンと立った耳、ほおの毛束、光のある丸い目、胸の前でたたんだU字の前足。 ----------
  const wawa = (() => {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const fur = createCelMaterial('#F8ECDB', '#DEC9AE', '#B79B7D');
    const chest = createCelMaterial('#FFFFFF', '#F1E8DA', '#D2C4AE');
    const inner = createCelMaterial('#F6D8CA', '#E2BBA9', '#BC9280');
    add(body, round, fur, [0, .7, -.02], [.27, .46, .25]);
    add(body, round, chest, [0, .76, .14], [.17, .3, .13]);
    for (const side of [-1, 1]) {
      add(body, round, fur, [side * .14, .17, .05], [.1, .18, .14]);
      add(body, round, fur, [side * .13, .03, .14], [.08, .05, .12]);
    }
    const paws = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * .1, 1.0, .19);
      body.add(pivot);
      add(pivot, round, fur, [0, -.07, .03], [.06, .13, .065]);
      return pivot;
    });
    const tail = add(body, cone, fur, [0, .48, -.28], [.055, .3, .055], [-.9, 0, 0]);
    const head = new THREE.Group();
    head.position.y = 1.45;
    body.add(head);
    add(head, round, fur, [0, 0, 0], [.45, .4, .41]);
    add(head, round, fur, [0, -.15, .2], [.28, .19, .24]);
    // ほおの毛束（チワワの輪郭）。
    for (const side of [-1, 1]) add(head, cone, fur, [side * .43, -.08, .02], [.07, .16, .06], [0, 0, side * 1.9]);
    const ears = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * .25, .28, -.02);
      pivot.rotation.z = -side * .45;
      head.add(pivot);
      add(pivot, cone, fur, [0, .27, 0], [.17, .54, .07]);
      add(pivot, cone, inner, [0, .24, .03], [.1, .38, .04]);
      return pivot;
    });
    for (const side of [-1, 1]) {
      add(head, round, ink, [side * .165, .05, .385], [.075, .085, .04]);
      add(head, round, shine, [side * .165 - .025, .08, .42], [.022, .022, .01]);
    }
    add(head, round, ink, [0, -.12, .43], [.05, .035, .03]);
    add(head, box, ink, [0, -.18, .435], [.012, .05, .012]);
    omega(head, 0, -.22, .42, .026);
    fx.add(root);
    return {
      id: 'wawa', root, body, head, ears, paws, tail, state: 'zoom', t: 0, angle: 0, pos: root.position, yaw: 0,
      hide: null, calm: 0, friendly: false, away: 0, spin: 0,
    };
  })();

  // ---------- ガナディの誕生日（6月20日）のケーキ。となりに白いごはん（好物）。 ----------
  const party = (() => {
    if (!effects.isBirthday) return null;
    const group = new THREE.Group();
    const wood = createCelMaterial('#D2A77C', '#AF805E', '#8E644D');
    const cream = createCelMaterial('#FFFAEF', '#F1E2CC', '#D2BC9C');
    const sponge = createCelMaterial('#F4D29A', '#DDB173', '#B88A52');
    const berry = createCelMaterial('#EE5A5F', '#CF4048', '#9E2F36');
    const wax = createCelMaterial('#9FD3F0', '#7DB4D6', '#5B8DAD');
    const bowl = createCelMaterial('#7FA8D6', '#628AB8', '#4A6C94');
    const rice = createCelMaterial('#FFFFFF', '#EEF0F2', '#CBD0D6');
    const cyl = (r, h, r2 = r) => cel(new THREE.CylinderGeometry(r, r2, h, 14));
    add(group, cyl(.8, .08), wood, [0, .7, 0]);
    add(group, cyl(.08, .7), wood, [0, .35, 0]);
    add(group, cyl(.42, .22), sponge, [-.12, .85, 0]);
    add(group, cyl(.44, .06), cream, [-.12, .99, 0]);
    add(group, cyl(.3, .18), sponge, [-.12, 1.1, 0]);
    add(group, cyl(.32, .05), cream, [-.12, 1.21, 0]);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      add(group, round, berry, [-.12 + Math.sin(a) * .35, 1.04, Math.cos(a) * .35], [.05, .055, .05]);
    }
    const flames = [];
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      add(group, cyl(.018, .16), wax, [-.12 + Math.sin(a) * .17, 1.31, Math.cos(a) * .17]);
      flames.push(add(group, round, new THREE.MeshBasicMaterial({ color: '#FFC94A' }), [-.12 + Math.sin(a) * .17, 1.43, Math.cos(a) * .17], [.03, .05, .03]));
    }
    add(group, cyl(.17, .14, .11), bowl, [.52, .81, .12]);
    add(group, round, rice, [.52, .9, .12], [.15, .09, .15]);
    group.position.set(PARTY.x, 0, PARTY.z);
    fx.add(group);
    world.obstacles.push({ x: PARTY.x, z: PARTY.z, r: .85, h: 1 });
    return { group, flames, lit: true };
  })();

  const all = [dodoji, mitei, wawa];
  // 仲間の体も、ぶつかるものにする。いないとき・もぐっているとき・頭に乗っているときは遠くへよけておく。
  const FAR = 1e6;
  for (const f of all) {
    f.radius = BODY[f.id].r;
    f.ob = { x: FAR, z: FAR, r: BODY[f.id].r, h: BODY[f.id].h, noStand: true, friend: f.id };
    world.obstacles.push(f.ob);
  }
  let lastPlayer = null;
  let lastCompanion = null;
  // いる・いない。誕生日（とテスト）は、みんなずっといる。最初の組み合わせは、はじめの1フレームで決める
  // （作るときには、まだ時間帯が決まっていない）。
  let stayAll = Boolean(effects.isBirthday);
  let presenceReady = false;
  for (const f of all) { f.present = true; f.visit = 0; }
  // ワワのかくれ場所は、実際に立てる地面に寄せておく。
  for (const spot of WAWA_HIDES) {
    if (world.isFree(spot.x, spot.z)) continue;
    for (let r = .4; r < 2.2; r += .3) {
      const free = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: spot.x + Math.sin(i * Math.PI / 4) * r, z: spot.z + Math.cos(i * Math.PI / 4) * r }))
        .find((p) => world.isFree(p.x, p.z));
      if (free) { spot.x = free.x; spot.z = free.z; break; }
    }
  }
  dodoji.pos.set(DODOJI_SPOTS[0].x, 0, DODOJI_SPOTS[0].z);
  mitei.pos.set(MITEI_HOME.x, 0, MITEI_HOME.z);
  wawa.pos.set(WAWA_HOME.x + 1.6, 0, WAWA_HOME.z);

  // ---------- 動きの小道具 ----------
  function face(f, yaw, dt, rate = 6) {
    f.yaw += turnTo(f.yaw, yaw) * Math.min(1, dt * rate);
    f.root.rotation.y = f.yaw;
  }
  const faceActor = (f, actor, dt, rate) => face(f, Math.atan2(actor.pos.x - f.pos.x, actor.pos.z - f.pos.z), dt, rate);
  function walkTo(f, goal, speed, dt) {
    tmp.set(goal.x - f.pos.x, 0, goal.z - f.pos.z);
    const d = tmp.length();
    if (d < .05) return true;
    const step = Math.min(d, speed * dt);
    face(f, Math.atan2(tmp.x, tmp.z), dt, 8);
    f.pos.x += tmp.x / d * step;
    f.pos.z += tmp.z / d * step;
    tmp2.copy(f.pos);
    // 自分の体は、よける相手に入れない。
    const ownX = f.ob.x;
    f.ob.x = FAR;
    resolveGroundContact(tmp2, world.obstacles, f.radius);
    f.ob.x = ownX;
    // 主人公と相方の体も、すり抜けずに よける。
    for (const actor of [lastPlayer, lastCompanion]) {
      if (!actor || actor.pos.y > BODY[f.id].h) continue;
      const ax = tmp2.x - actor.pos.x, az = tmp2.z - actor.pos.z;
      const ad = Math.hypot(ax, az), min = f.radius + .45;
      if (ad >= min) continue;
      tmp2.x = actor.pos.x + (ad > .001 ? ax / ad : 1) * min;
      tmp2.z = actor.pos.z + (ad > .001 ? az / ad : 0) * min;
    }
    // ボールは、ころんと けとばす。
    const ball = world.ballState;
    if (ball && ball.pos.y < 1.2) {
      const bx = ball.pos.x - tmp2.x, bz = ball.pos.z - tmp2.z;
      const bd = Math.hypot(bx, bz), kr = ball.radius + f.radius;
      if (bd < kr && bd > .001) {
        ball.pos.x = tmp2.x + bx / bd * kr;
        ball.pos.z = tmp2.z + bz / bd * kr;
        const pwr = (2.2 + speed * .7) / Math.sqrt(ball.weight || 1);
        ball.vel.x = bx / bd * pwr;
        ball.vel.z = bz / bd * pwr;
        ball.vel.y = Math.max(ball.vel.y, 2.2 / (ball.weight || 1));
      }
    }
    f.pos.x = tmp2.x;
    f.pos.z = tmp2.z;
    // 物にじゃまされて進めないときは、そこで止まったことにする（足ぶみし続けない）。
    const left = Math.hypot(goal.x - f.pos.x, goal.z - f.pos.z);
    f.stuck = left > d - step * .3 ? (f.stuck || 0) + dt : 0;
    if (f.stuck > .4) { f.stuck = 0; return true; }
    return left < .05;
  }
  const distTo = (f, actor) => Math.hypot(actor.pos.x - f.pos.x, actor.pos.z - f.pos.z);
  function headPoint(f, out) {
    f.head.getWorldPosition(out);
    out.y += f === mitei ? .4 : f === dodoji ? .95 : .8;
    return out;
  }
  function talk(f, text, duration = 2.4) {
    effects.talk(headPoint(f, new THREE.Vector3()), text, duration);
  }
  function freeNear(pos, distance) {
    for (let i = 0; i < 12; i++) {
      const a = rand(0, Math.PI * 2);
      const x = pos.x + Math.sin(a) * distance, z = pos.z + Math.cos(a) * distance;
      if (world.isFree(x, z)) return { x, z };
    }
    return null;
  }

  // ---------- ドドジのことば：淡々とした観察者。 ----------
  const memory = { catch: null, catchAt: -99, cry: -99 };
  function dodojiLine(player, now) {
    const lines = [];
    const g = !player.isGonyani;
    if (g) {
      lines.push('観察記録。ガナディ、本日も元気。', 'ガナディの好物は、白いごはん。記録ずみ。',
        'ガナディの誕生日は、6月20日。本人は忘れている。', 'ガナディ、さっきから しっぽが動きっぱなし。');
    } else {
      lines.push('観察記録。ゴニャニ、本日もえらそう。', 'みんなを部下にするつもりらしい。ぼくは観察者だが。',
        'ゴニャニは強い。ワワが一瞬でおとなしくなる。');
    }
    const phase = effects.phase;
    if (phase === 'day') lines.push('日なたで動かなくなった。たぶん、おひるねだ。');
    if (phase === 'evening') lines.push('空が赤い。そろそろ、ごはんの時間だな。');
    if (effects.night) lines.push('夜の観察。まだ起きているのか。夜ふかしだ。', '夜は、フクロウも観察者らしい。目が合った。');
    if (phase === 'dawn') lines.push('明け方の観察。花畑が、きらきらしている。');
    if (effects.rain) lines.push(g ? '雨でも水たまりに入る。……記録。' : '濡れたくないのに、葉っぱを傾けている。記録しておこう。');
    if (effects.rainbow) lines.push('にじが出た。……みんな、口を開けて見上げている。');
    if (effects.snow) lines.push('雪だ。白い犬が地面にまぎれて、見失いそうだ。');
    if (memory.catch && now - memory.catchAt < 60) lines.push(memory.catch === 'boot' ? '長ぐつが釣れたのか。……いや、よかったな。' : '魚が釣れたな。……ゴニャニが狙っているぞ。');
    if (now - memory.cry < 30) lines.push('理由不明の号泣。……またか。記録。');
    if (riding) lines.push('頭に小さいのが乗っている。……とても勇敢だ。');
    if (wawa.present && wawa.pos.distanceTo(dodoji.pos) < 9) lines.push('ワワに「消えろ」と言われた。元気でなによりだ。');
    if (effects.isBirthday) lines.push('観察記録。今日は6月20日。ガナディ、おめでとう。');
    return pickOne(lines);
  }

  // ---------- いまの遊び ----------
  let current = null;
  let riding = null;
  let lastEmote = null;
  let still = 0;
  let giftCooldown = 70;

  function action(player) {
    if (current || !player.onGround) return null;
    let best = null;
    const offer = (act) => { if (!best || act.near < best.near) best = act; };
    const dd = distTo(dodoji, player);
    if (dodoji.present && dodoji.state === 'observe' && dd < 2.3) offer({ id: 'dodoji', label: '👽 ドドジと話す', near: dd - .4 });
    const dm = distTo(mitei, player);
    if (mitei.present && !riding && ['wander', 'stand', 'brave'].includes(mitei.state) && dm < 1.7) offer({ id: 'mitei', label: '🐹 ミテイにあいさつ', near: dm - .3 });
    const dw = distTo(wawa, player);
    if (wawa.present) {
      if (wawa.state === 'near' && dw < 1.9) {
        offer({ id: 'wawa', label: '🐕 ワワをなでる', near: dw - .3 });
      } else if (!player.isGonyani && (wawa.state === 'freeze' || (wawa.state === 'hide' && wawa.hiding)) && dw < 6) {
        // かくれているワワには、遠くから声をかける（じっと待てば、そばまで来る）。
        offer({ id: 'wawaCall', label: '🐕 ワワに声をかける', near: dw - .2 });
      } else if (player.isGonyani && wawa.state === 'attention' && !wawa.bowed && dw < 3.4) {
        offer({ id: 'wawaStare', label: '👀 ワワを見つめる', near: dw - .2 });
      }
    }
    if (party?.lit) {
      const dp = Math.hypot(player.pos.x - PARTY.x, player.pos.z - PARTY.z);
      if (dp < 1.9) offer({ id: 'birthday', label: '🎂 ろうそくを ふーっ', near: dp - .8 });
    }
    return best;
  }

  function use(player, companion) {
    const act = action(player);
    if (!act) return;
    if (act.id === 'dodoji') startDodoji(player, companion);
    else if (act.id === 'mitei') startMitei(player);
    else if (act.id === 'wawa') startWawa(player, companion);
    else if (act.id === 'wawaCall') startWawaCall(player);
    else if (act.id === 'wawaStare') startWawaStare(player);
    else if (act.id === 'birthday') startBirthday(player, companion);
  }

  function lookAt(actor, point) {
    if (!actor) return;
    actor.lookTarget = point;
    actor.lookOwner = point ? 'friend' : null;
  }

  // ドドジと話す：ノートをおろして、観察記録を話す。
  function startDodoji(player, companion) {
    current = { id: 'dodoji', t: 0, step: 0 };
    dodoji.state = 'talk';
    dodoji.t = 0;
    player.yaw = Math.atan2(dodoji.pos.x - player.pos.x, dodoji.pos.z - player.pos.z);
    lookAt(player, headPoint(dodoji, new THREE.Vector3()).setY(1.6));
    if (companion) lookAt(companion, headPoint(dodoji, new THREE.Vector3()).setY(1.6));
  }

  function updateDodojiTalk(dt, player, companion, now) {
    const c = current;
    c.t += dt;
    faceActor(dodoji, player, dt);
    if (c.step === 0) {
      c.step = 1;
      talk(dodoji, dodojiLine(player, now), 3);
      effects.sfx('pop', { volume: .35, pitch: 1.6 });
    }
    if (c.step === 1 && c.t > 1.5) {
      c.step = 2;
      effects.bubble(player, player.isGonyani ? '…' : 'るん るん', 1.4);
    }
    if (c.step === 2 && c.t > 3) {
      c.step = 3;
      const first = effects.metFriend('dodoji');
      effects.stamp('dodoji');
      if (first) setTimeout(() => effects.toast('💌 びんの手紙は、ドドジの観察ノートの切れはしだったらしい'), 1600);
    }
    if (c.t > 3.3) endPlay(player, companion);
  }

  // ミテイにあいさつ：ぴょん、ぴょんと二段で、主人公の頭までよじのぼる。ジャンプでおりる。
  function startMitei(player) {
    current = { id: 'mitei', t: 0 };
    mitei.state = 'climb';
    mitei.t = 0;
    mitei.from = mitei.pos.clone();
    effects.sfx('pop', { volume: .4, pitch: 1.9 });
  }

  function updateMiteiClimb(dt, player) {
    const c = current;
    c.t += dt;
    player.getHeadCrownWorldPos(tmp);
    // 一段目は肩のあたり、二段目で頭のてっぺん。
    const mid = tmp2.lerpVectors(mitei.from, tmp, .55);
    mid.y = tmp.y * .55;
    if (c.t < .5) {
      const k = smoothstep(c.t, 0, .5);
      mitei.pos.lerpVectors(mitei.from, mid, k);
      mitei.pos.y = lerp(0, mid.y, k) + Math.sin(k * Math.PI) * .45;
    } else {
      const k = smoothstep(c.t, .5, 1);
      mitei.pos.lerpVectors(mid, tmp, k);
      mitei.pos.y = lerp(mid.y, tmp.y, k) + Math.sin(k * Math.PI) * .4;
    }
    face(mitei, player.yaw, dt, 10);
    if (c.t > 1.05) {
      riding = { t: 0 };
      mitei.state = 'ride';
      current = null;
      effects.bubble(player, player.isGonyani ? '…' : 'るん るん', 1.5);
      effects.metFriend('mitei');
      effects.stamp('mitei');
    }
  }

  function updateRiding(dt, player) {
    if (!riding) return;
    riding.t += dt;
    player.getHeadCrownWorldPos(tmp);
    mitei.pos.copy(tmp);
    mitei.pos.y -= .04;
    mitei.yaw = player.yaw;
    mitei.root.rotation.y = mitei.yaw;
    // 進む方向を堂々と見すえて、ゆれにたえる。
    mitei.body.rotation.z = Math.sin(riding.t * 9) * .04 * Math.min(1, Math.hypot(player.vel.x, player.vel.z) / 3);
    mitei.head.rotation.y = Math.sin(riding.t * 1.1) * .25;
    if (riding.t > 40 || (!player.onGround && player.vel.y > 2) || player.activeEmote === 'sleep') {
      // ぽよんと飛びおりる。
      riding = null;
      mitei.state = 'hop';
      mitei.t = 0;
      mitei.body.rotation.z = 0;
      mitei.from = mitei.pos.clone();
      const spot = freeNear(player.pos, 1.2) ?? { x: player.pos.x + 1, z: player.pos.z };
      mitei.goal.set(spot.x, 0, spot.z);
    }
  }

  // ワワをなでる：ぷるぷる…のあと、はずかしさの限界で、くるっと回って物かげへダッシュ。
  function startWawa(player) {
    current = { id: 'wawa', t: 0, step: 0 };
    wawa.state = 'pet';
    wawa.t = 0;
    player.yaw = Math.atan2(wawa.pos.x - player.pos.x, wawa.pos.z - player.pos.z);
    lookAt(player, headPoint(wawa, new THREE.Vector3()));
  }

  function updateWawaPet(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (c.step === 0 && c.t > 1.1) {
      c.step = 1;
      effects.sfx('chirp', { volume: .5, pitch: 1.5 });
      talk(wawa, 'ッ！', .8);
    }
    if (c.step === 1 && c.t > 2) {
      c.step = 2;
      effects.bubble(player, player.isGonyani ? '…' : 'るん るん', 1.4);
      effects.metFriend('wawa');
      effects.stamp('wawa');
    }
    if (c.t > 2.4) {
      wawa.friendly = true;
      endPlay(player, companion);
    }
  }

  // ワワに声をかける：かくれているワワが、おそるおそる出てくる。動かずに待っていれば、なでられるところまで来る。
  function startWawaCall(player) {
    current = { id: 'wawaCall', t: 0, step: 0 };
    player.yaw = Math.atan2(wawa.pos.x - player.pos.x, wawa.pos.z - player.pos.z);
    lookAt(player, headPoint(wawa, new THREE.Vector3()));
    effects.bubble(player, 'るん るん', 1.4);
  }

  function updateWawaCall(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (c.step === 0 && c.t > .7) {
      c.step = 1;
      talk(wawa, '…ッ', .9);
      effects.sfx('chirp', { volume: .4, pitch: 1.7 });
      wawa.state = 'approach';
      wawa.t = 0;
      wawa.calm = 0;
      wawa.called = true;
    }
    if (c.t > 1.4) endPlay(player, companion);
  }

  // ゴニャニで、直立不動のワワを見つめる（表情「…」と同じ）。ワワは、ぺこっとおじぎする。
  function startWawaStare(player) {
    current = { id: 'wawaStare', t: 0 };
    player.yaw = Math.atan2(wawa.pos.x - player.pos.x, wawa.pos.z - player.pos.z);
    lookAt(player, headPoint(wawa, new THREE.Vector3()));
    effects.bubble(player, '…', 1.6);
    wawa.stared = 2.6;
  }

  // ガナディの誕生日：ろうそくを吹き消すと、仲間たちがお祝いに集まってくる。
  function startBirthday(player) {
    current = { id: 'birthday', t: 0, step: 0 };
    player.yaw = Math.atan2(PARTY.x - player.pos.x, PARTY.z - player.pos.z);
    lookAt(player, new THREE.Vector3(PARTY.x, 1.3, PARTY.z));
  }

  function updateBirthday(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (c.step === 0 && c.t > .5) {
      c.step = 1;
      party.lit = false;
      for (const flame of party.flames) flame.visible = false;
      effects.sfx('whoosh', { volume: .4 });
      tmp.set(PARTY.x, 1.6, PARTY.z);
      world.glow?.burst(tmp, { count: 40, speed: [1.2, 2.6], up: [1.5, 3], spread: .6, tint: '#FFD6E8', size: .06, duration: 1.6 });
      effects.sparkle(tmp);
      effects.sfx('chime', { volume: .5 });
      const around = [[-1.7, .4], [1.7, .5], [0, -1.8]];
      for (const [i, f] of all.entries()) {
        if (f === mitei && riding) continue;
        f.party = new THREE.Vector3(PARTY.x + around[i][0], 0, PARTY.z + around[i][1]);
        f.partyTime = 0;
      }
    }
    if (c.step === 1 && c.t > 1.2) {
      c.step = 2;
      talk(dodoji, 'ガナディ、お誕生日おめでとう。…記録。', 3);
      effects.bubble(player, player.isGonyani ? '…' : 'るん るん', 2);
      if (companion) setTimeout(() => current === c && effects.bubble(companion, companion.isGonyani ? '…' : 'るん るん', 1.6), 700);
    }
    if (c.step === 2 && c.t > 3.6) {
      c.step = 3;
      effects.stamp('birthday');
    }
    if (c.t > 4) endPlay(player, companion);
  }

  function endPlay(player, companion) {
    if (!current) return;
    const id = current.id;
    current = null;
    lookAt(player, null);
    lookAt(companion, null);
    if (id === 'dodoji') { dodoji.state = 'observe'; dodoji.t = 0; }
    if (id === 'wawa') {
      // はずかしくなって、物かげへダッシュ（でも、次はすぐ寄ってくる）。
      wawa.state = 'hide';
      wawa.t = 0;
      wawa.hide = hideSpot(player.pos);
      wawa.spin = .5;
    }
    if (id === 'mitei' && mitei.state === 'climb') { mitei.state = 'wander'; mitei.pos.y = 0; }
  }

  // ---------- まわりのできごとへの反応 ----------
  // ガナディの名場面の表情に、それぞれの性格で反応する。
  function reactToEmote(player, emote, now) {
    if (player.isGonyani) return;
    const near = (f, r) => f.present && distTo(f, player) < r;
    if (emote === 'hug') {
      // ドドジはそばへ来て観察。ミテイは勇敢にかけよる。ワワはびくっとして物かげへ。
      if (near(dodoji, 9) && dodoji.state === 'observe') careFor(player, 'side');
      if (near(mitei, 8) && ['wander', 'stand'].includes(mitei.state)) { mitei.state = 'rush'; mitei.t = 0; }
      if (near(wawa, 7) && !wawa.friendly) scareWawa();
    } else if (emote === 'cry') {
      memory.cry = now;
      if (!dodoji.present || (near(dodoji, 10) && dodoji.state === 'observe')) careFor(player, 'cry');
      if (near(wawa, 7)) scareWawa();
    } else if (emote === 'happy') {
      // るんるんのダンスには、ミテイも小さな体をゆらして、いっしょに。
      if (near(mitei, 6)) mitei.dance = 3;
    }
  }

  function scareWawa() {
    if (['pet', 'attention'].includes(wawa.state)) return;
    wawa.state = 'freeze';
    wawa.t = 0;
    talk(wawa, '💦', .8);
  }

  // ドドジが、ガナディのそばへ来て観察する（号泣・ドジ・ぎゅってして）。
  function careFor(player, why) {
    if (dodoji.care > 0) return;
    dodoji.care = 20;
    const spot = freeNear(player.pos, why === 'side' ? 1.6 : 2.4) ?? { x: player.pos.x + 2, z: player.pos.z + 1 };
    // 広場にいなくても、号泣やドジには、地面からひょっこり来る（観察者なので）。
    if (!dodoji.present) { summonDodoji(spot, why); return; }
    if (Math.hypot(spot.x - dodoji.pos.x, spot.z - dodoji.pos.z) < 6) {
      dodoji.state = 'walkCare';
      dodoji.t = 0;
      dodoji.target = spot;
      dodoji.reason = why;
    } else {
      burrowTo(dodoji, spot, why);
    }
  }

  function careLine(why) {
    if (why === 'cry') return '理由不明の号泣。……またか。記録。';
    if (why === 'letter') return 'そのびん、ぼくのメモだ。……埋めたのはだれだ。';
    if (why === 'pop') return '……観察中。埋めておいてくれ。';
    if (why === 'side') return '「ぎゅってして」を観察。……記録。';
    return 'また、ドジをした。……記録。';
  }

  // ---------- 毎フレーム：それぞれの暮らし ----------
  function goParty(f, dt, t) {
    if (!f.party) return false;
    const arrived = walkTo(f, f.party, 2.2, dt);
    f.body.position.y = arrived ? Math.abs(Math.sin(t * 6)) * .05 : Math.abs(Math.sin(t * 14)) * .04;
    if (arrived) face(f, Math.atan2(PARTY.x - f.pos.x, PARTY.z - f.pos.z), dt);
    f.partyTime = (f.partyTime || 0) + dt;
    if (f.partyTime > 25) { f.party = null; f.partyTime = 0; }
    return true;
  }

  function updateDodoji(dt, t, player) {
    const f = dodoji;
    if (!f.present) return;
    f.t += dt;
    f.next -= dt;
    f.care = Math.max(0, f.care - dt);
    if (f.state === 'observe' && goParty(f, dt, t)) return;
    const d = distTo(f, player);
    const speed = Math.hypot(player.vel.x, player.vel.z);
    // ガナディがドジをしたら（池に落ちた・りんごが頭に）、そばへ来て世話をやく。
    const mishap = !player.isGonyani && (player.activity?.pose === 'shake' || player.activity?.pose === 'bonk');
    if (mishap && f.state === 'observe' && !current) careFor(player, 'mishap');
    if (f.state === 'observe') {
      // こちらをじっと見て、ときどき小さくうなずいて、ノートに書く。
      const watchWawa = wawa.pos.distanceTo(f.pos) < 4.5;
      faceActor(f, watchWawa ? wawa : player, dt, 3);
      f.arms[1].rotation.x = -.8 + Math.sin(t * 9) * .1;
      f.arms[0].rotation.x = -.3;
      f.notebook.position.y = .78;
      f.head.rotation.x = Math.max(0, Math.sin(t * .9)) ** 12 * .22;
      f.body.position.y = 0;
      // 走ってこられると、もぐって、少し先の別の場所から顔を出す（観察場所を移すだけ）。
      if (!current && d < 2.8 && speed > 5.5) burrowTo(f, freeNear(f.pos, rand(5, 8)) ?? nextSpot(player.pos), 'move');
      else if (f.next <= 0 && d > 6) burrowTo(f, nextSpot(player.pos), 'move');
    } else if (f.state === 'walkCare') {
      const arrived = walkTo(f, f.target, 2.4, dt);
      f.body.position.y = Math.abs(Math.sin(t * 12)) * .03;
      if (arrived) {
        f.state = 'observe';
        f.t = 0;
        f.next = rand(35, 60);
        faceActor(f, player, 1, 1);
        talk(f, careLine(f.reason), 2.8);
      }
    } else if (f.state === 'down') {
      // 真顔のまま、すっと地面へ。
      const k = clamp(f.t / .55, 0, 1);
      f.body.position.y = -2.1 * k * k;
      f.mound.visible = true;
      if (k >= 1) {
        // 帰るときは、そのまま地面の下へ（しばらく広場に来ない）。
        if (f.reason === 'leave') { vanish(f); return; }
        f.pos.set(f.target.x, 0, f.target.z);
        f.state = 'up';
        f.t = 0;
        effects.sfx('dig', { volume: .3 });
      }
    } else if (f.state === 'up') {
      // 目から上だけ先に出して、こちらを見てから、肩までせり上がる。
      const k = clamp(f.t / 1.1, 0, 1);
      const peek = smoothstep(k, 0, .3) * .45 + smoothstep(k, .55, 1) * .55;
      f.body.position.y = -2.1 * (1 - peek);
      f.mound.visible = k < .95;
      faceActor(f, player, dt, 10);
      if (k >= 1) {
        f.state = 'observe';
        f.t = 0;
        f.next = rand(35, 60);
        if (['mishap', 'cry', 'side', 'letter', 'pop'].includes(f.reason)) {
          talk(f, careLine(f.reason), 2.8);
        } else if (d < 9 && Math.random() < .5) {
          talk(f, '…観察中。', 1.6);
        }
      }
    } else if (f.state === 'talk') {
      f.arms[1].rotation.x = -.35;
      f.notebook.position.y = .7;
    }
  }

  function burrowTo(f, target, reason, instant = false) {
    f.target = target;
    f.reason = reason;
    f.t = 0;
    if (instant) {
      f.pos.set(target.x, 0, target.z);
      f.state = 'up';
      f.body.position.y = -2.1;
      return;
    }
    f.state = 'down';
    effects.sfx('dig', { volume: .3 });
  }

  function nextSpot(from) {
    const options = DODOJI_SPOTS.map((s, i) => ({ s, i, d: Math.hypot(s.x - from.x, s.z - from.z) }))
      .filter((o) => o.i !== dodoji.spot && o.d > 6 && o.d < 22);
    const pick = options.length ? pickOne(options) : { s: DODOJI_SPOTS[(dodoji.spot + 1) % DODOJI_SPOTS.length], i: (dodoji.spot + 1) % DODOJI_SPOTS.length };
    dodoji.spot = pick.i;
    return pick.s;
  }

  function updateMitei(dt, t, player) {
    const f = mitei;
    if (!f.present) {
      // 夜は巣の中でねている。そばへ行くと、ときどき寝息が聞こえる。
      const dn = Math.hypot(player.pos.x - f.nest.position.x, player.pos.z - f.nest.position.z);
      if (effects.night && dn < 2.6 && t - (f.zzz || -99) > 6) {
        f.zzz = t;
        effects.talk(tmp.set(f.nest.position.x, .75, f.nest.position.z).clone(), '💤', 1.8);
      }
      return;
    }
    f.t += dt;
    if (f.state === 'ride' || f.state === 'climb') return;
    if (f.state === 'home') {
      // 巣へ帰って、箱の中へもぐりこむ。
      const arrived = walkTo(f, f.goal, 1.3, dt);
      f.body.rotation.z = arrived ? 0 : Math.sin(t * 16) * .12;
      f.body.position.y = arrived ? 0 : Math.abs(Math.sin(t * 16)) * .02;
      if (arrived || f.t > 15) vanish(f);
      return;
    }
    if (f.state === 'hop') {
      const k = clamp(f.t / .6, 0, 1);
      f.pos.lerpVectors(f.from, f.goal, k);
      f.pos.y = lerp(f.from.y, 0, k) + Math.sin(k * Math.PI) * .5;
      if (k >= 1) { f.pos.y = 0; f.state = 'wander'; f.t = 0; }
      return;
    }
    if (goParty(f, dt, t)) return;
    f.dance = Math.max(0, (f.dance || 0) - dt);
    const d = distTo(f, player);
    // ころころ、左右にゆれて進む（足は見えない）。
    const waddle = (moving) => {
      f.body.rotation.z = moving ? Math.sin(t * 16) * .12 : f.dance > 0 ? Math.sin(t * 8) * .2 : 0;
      f.body.position.y = moving ? Math.abs(Math.sin(t * 16)) * .02 : 0;
    };
    if (f.state === 'rush') {
      // 「ぎゅってして。。」に、勇敢にかけよる。
      wayGoal.set(player.pos.x - f.pos.x, 0, player.pos.z - f.pos.z).setLength(Math.max(0, d - 1)).add(f.pos);
      const arrived = walkTo(f, wayGoal, 2.6, dt);
      waddle(!arrived);
      if (arrived || f.t > 5) { f.state = 'stand'; f.t = 0; }
      return;
    }
    if (d < 3.2 && f.state !== 'brave') {
      // 勇敢：逃げずに、体をそらして見上げる。
      f.state = 'stand';
      faceActor(f, player, dt, 5);
      f.body.rotation.x = -.18;
      waddle(false);
      return;
    }
    f.body.rotation.x = 0;
    if (f.state === 'stand') { f.state = 'wander'; f.t = 0; }
    // ときどき、みんながこわがるゴンニョンイの足もとへ、平気で出かける。
    f.trip -= dt;
    if (f.state === 'wander' && f.trip <= 0) {
      f.trip = rand(40, 70);
      f.state = 'brave';
      f.t = 0;
      f.goal.set(-3.5 + rand(-.6, .6), 0, -6.45 + 1.6);
    }
    if (f.state === 'brave') {
      const arrived = walkTo(f, f.goal, 1.2, dt);
      waddle(!arrived);
      if (arrived) {
        // 巨大な足もとで、ぐっと体をそらして見上げる。
        face(f, Math.PI, dt, 4);
        f.body.rotation.x = -.3;
        if (f.t > 14) { f.state = 'wander'; f.t = 0; f.goal.set(MITEI_HOME.x, 0, MITEI_HOME.z); }
      }
      return;
    }
    // 巣のまわりを、ちょこちょこ。
    if (f.pos.distanceTo(f.goal) < .1 || f.t > 6) {
      f.t = 0;
      for (let i = 0; i < 6; i++) {
        const a = rand(0, Math.PI * 2), r = rand(.6, 2.4);
        const x = MITEI_HOME.x + Math.sin(a) * r, z = MITEI_HOME.z + Math.cos(a) * r;
        if (world.isFree(x, z)) { f.goal.set(x, 0, z); break; }
      }
    }
    const arrived = walkTo(f, f.goal, 1, dt);
    waddle(!arrived);
    f.head.rotation.x = arrived ? Math.sin(t * 7) * .1 : 0;
  }

  function updateWawa(dt, t, player, companion) {
    const f = wawa;
    if (!f.present) return;
    f.t += dt;
    f.stared = Math.max(0, (f.stared || 0) - dt);
    f.hiding = false;
    if (f.state === 'leave') {
      // 帰るときは、風車の裏の小道へ全力で走っていく。
      const arrived = walkTo(f, WAWA_EXIT, 4.4, dt);
      f.body.position.y = Math.abs(Math.sin(t * 18)) * .08;
      if (arrived || f.t > 12) vanish(f);
      return;
    }
    if (f.state === 'pet') {
      // なでられて、ぷるぷる。
      f.body.position.x = Math.sin(t * 60) * .015;
      faceActor(f, player, dt);
      return;
    }
    if (goParty(f, dt, t)) return;
    const d = distTo(f, player);
    // ゴニャニの前では、背すじをのばして直立不動。主人公がゴニャニなら近づいただけで、
    // 相方のゴニャニは、ワワが走りまわっているところへ来たときだけ（ガナディが仲良くなるじゃまはしない）。
    const bossPlayer = player.isGonyani && d < 5.5;
    const bossCompanion = !bossPlayer && companion?.isGonyani && distTo(f, companion) < 4 && d >= 4.8
      && (f.state === 'zoom' || f.state === 'attention');
    const boss = bossPlayer ? player : bossCompanion ? companion : null;
    const playerSpeed = Math.hypot(player.vel.x, player.vel.z);
    const nearDodoji = dodoji.state === 'observe' && f.pos.distanceTo(dodoji.pos) < 4.5;
    f.body.position.x = 0;
    f.body.scale.set(1, 1, 1);
    f.paws[0].rotation.x = f.paws[1].rotation.x = 0;
    f.ears[0].rotation.x = f.ears[1].rotation.x = 0;
    f.head.rotation.x = 0;
    if (f.spin > 0) {
      f.spin -= dt;
      f.yaw += dt * 14;
      f.root.rotation.y = f.yaw;
    }
    if (boss) {
      // ゴニャニに見られている間だけ。背を向けられると、3秒でまた暴れだす（だるまさんがころんだ）。
      const watching = Math.abs(turnTo(boss.yaw, Math.atan2(f.pos.x - boss.pos.x, f.pos.z - boss.pos.z))) < 1.1;
      f.away = watching ? 0 : f.away + dt;
      if (f.away < 3) {
        if (f.state !== 'attention') {
          f.state = 'attention';
          f.t = 0;
          talk(f, '💦', .8);
        }
        faceActor(f, boss, dt, 8);
        f.body.scale.set(1, 1.07, 1);
        f.paws[0].rotation.x = f.paws[1].rotation.x = .9;
        f.ears[0].rotation.x = f.ears[1].rotation.x = -.7;
        f.body.position.x = Math.sin(t * 40) * .006;
        // じっと見つめられる（表情「…」）と、ぺこっ。
        if (boss === player && (player.activeEmote === 'stare' || f.stared > 0) && distTo(f, player) < 3.4) {
          f.head.rotation.x = .45;
          if (!f.bowed) {
            f.bowed = true;
            effects.stamp('wawaObey');
            effects.metFriend('wawa');
            effects.witness('wawaGonyani');
          }
        }
        return;
      }
    }
    if (f.state === 'attention') { f.state = 'zoom'; f.t = 0; f.bowed = false; }
    if (nearDodoji && (f.state === 'zoom' || f.state === 'near')) {
      // ドドジには、腰を落としてぶるぶるうなる（でも近づかない）。
      faceActor(f, dodoji, dt, 8);
      f.body.position.x = Math.sin(t * 50) * .012;
      f.body.scale.set(1, .94, 1);
      f.ears[0].rotation.x = f.ears[1].rotation.x = .3;
      if (!f.growled || f.growled < t - 6) {
        f.growled = t;
        talk(f, 'ヴヴ…💢', 1.4);
        if (distTo(f, player) < 12) effects.witness('wawaDodoji');
      }
      return;
    }
    if (f.state === 'zoom') {
      // ひとりのときは、8の字に爆走して、急に止まってくるくる回る（イカれてる）。
      if (d < 4.8 && !f.friendly) { scareWawa(); return; }
      if (f.friendly && d < 4.8) { f.state = 'near'; f.t = 0; return; }
      f.angle += dt * 2.4;
      const s = Math.sin(f.angle), c = Math.cos(f.angle);
      wayGoal.set(WAWA_HOME.x + s * 2.2, 0, WAWA_HOME.z + s * c * 1.6);
      walkTo(f, wayGoal, 4.4, dt);
      f.body.position.y = Math.abs(Math.sin(t * 18)) * .08;
      f.ears[0].rotation.x = f.ears[1].rotation.x = Math.sin(t * 18) * .25;
      if (Math.random() < dt * .25) { f.spin = .45; talk(f, 'キャンキャン！', .9); }
    } else if (f.state === 'freeze') {
      // 見られた瞬間に、ぴたっと固まって、ぷるぷる。
      f.body.position.x = Math.sin(t * 55) * .02;
      faceActor(f, player, dt, 10);
      if (f.t > .8) {
        f.state = 'hide';
        f.t = 0;
        f.hide = hideSpot(player.pos);
      }
    } else if (f.state === 'hide') {
      // 物かげへ走って、大きな耳と顔半分だけのぞかせて、ぷるぷる。
      const arrived = walkTo(f, f.hide, 3.8, dt);
      if (arrived) {
        f.hiding = true;
        faceActor(f, player, dt, 4);
        f.body.position.x = Math.sin(t * 50) * .01;
        f.ears[0].rotation.x = f.ears[1].rotation.x = Math.sin(t * 6) * .15;
        // 近くでじっとしていると（すわっていると早い）、おそるおそる寄ってくる。
        const calmPlayer = playerSpeed < .2 && d < 9;
        const seated = ['sit', 'prone'].includes(player.activeEmote);
        f.calm = calmPlayer ? f.calm + dt * (seated ? 2 : 1) * (f.friendly ? 2 : 1) : 0;
        if (f.calm > 3) { f.state = 'approach'; f.t = 0; f.calm = 0; }
        if (d > 10) { f.state = 'zoom'; f.t = 0; }
      }
    } else if (f.state === 'approach') {
      wayGoal.set(player.pos.x - f.pos.x, 0, player.pos.z - f.pos.z).setLength(Math.max(0, d - 1.25)).add(f.pos);
      // 声をかけられたときは、少しだけ早足で。
      const arrived = walkTo(f, wayGoal, f.called ? 1.5 : .7, dt);
      f.body.position.x = Math.sin(t * 45) * .008;
      if (playerSpeed > .25) {
        f.called = false;
        f.state = 'hide';
        f.t = 0;
        f.hide = hideSpot(player.pos);
      } else if (arrived) {
        f.state = 'near';
        f.t = 0;
        f.called = false;
      }
    } else if (f.state === 'near') {
      // そばで見上げている（なでられる）。
      faceActor(f, player, dt, 6);
      f.body.position.x = f.friendly ? 0 : Math.sin(t * 40) * .006;
      f.tail.rotation.z = Math.sin(t * (f.friendly ? 14 : 4)) * .4;
      if (d > 4.8 || (!f.friendly && playerSpeed > .25 && d < 2.2)) {
        f.state = f.friendly && d > 4.8 ? 'zoom' : 'hide';
        f.t = 0;
        f.hide = hideSpot(player.pos);
      }
    }
  }

  // かくれる物かげ：主人公から3m以上はなれたうちで、ワワにいちばん近いところ（遠くへ逃げすぎない）。
  function hideSpot(from) {
    let best = null, bestD = Infinity;
    for (const spot of WAWA_HIDES) {
      if (Math.hypot(spot.x - from.x, spot.z - from.z) < 3) continue;
      const d = Math.hypot(spot.x - wawa.pos.x, spot.z - wawa.pos.z);
      if (d < bestD) { best = spot; bestD = d; }
    }
    best ??= WAWA_HIDES.reduce((a, b) => (Math.hypot(b.x - from.x, b.z - from.z) > Math.hypot(a.x - from.x, a.z - from.z) ? b : a));
    return new THREE.Vector3(best.x, 0, best.z);
  }

  // ---------- いる・いない：ときどき広場へやって来て、しばらくすると帰る ----------
  function vanish(f) {
    f.present = false;
    f.root.visible = false;
    f.visit = rand(...VISIT[f.id].away);
    f.t = 0;
    f.party = null;
    f.body.position.set(0, 0, 0);
    f.body.rotation.set(0, 0, 0);
    if (f === dodoji) { f.state = 'observe'; f.mound.visible = false; }
    if (f === mitei) { f.state = 'wander'; f.pos.set(MITEI_HOME.x, 0, MITEI_HOME.z); }
    if (f === wawa) { f.state = 'zoom'; f.friendly = false; f.called = false; f.pos.set(WAWA_EXIT.x, 0, WAWA_EXIT.z); }
  }

  function show(f) {
    f.present = true;
    f.root.visible = true;
    f.visit = rand(...VISIT[f.id].stay);
    f.t = 0;
  }

  // ドドジを、地面の下から呼び出す（号泣・ほりほり・びんの手紙・広場へ来るとき）。
  function summonDodoji(spot, why) {
    if (!dodoji.present) show(dodoji);
    burrowTo(dodoji, spot, why, true);
  }

  function arrive(f, player) {
    if (f === dodoji) {
      summonDodoji(nextSpot(player.pos), 'move');
    } else if (f === mitei) {
      // 巣の箱から、ぴょこっと出てくる。
      show(f);
      f.from = new THREE.Vector3(f.nest.position.x, .25, f.nest.position.z);
      f.pos.copy(f.from);
      const spot = freeNear(MITEI_HOME, 1.2) ?? MITEI_HOME;
      f.goal.set(spot.x, 0, spot.z);
      f.state = 'hop';
    } else {
      // 風車の裏の小道から、走ってくる。
      show(f);
      f.pos.set(WAWA_EXIT.x, 0, WAWA_EXIT.z);
      f.state = 'zoom';
    }
  }

  // 帰ってもいいとき：遊んでいる最中や、そばで仲良くしているときは帰らない。
  function canLeave(f, player) {
    if (current || f.party) return false;
    if (f === dodoji) return f.state === 'observe' && f.care <= 0;
    if (f === mitei) return !riding && ['wander', 'brave'].includes(f.state) && distTo(f, player) > 3.5;
    return ['zoom', 'hide'].includes(f.state) && distTo(f, player) > 5;
  }

  function leave(f) {
    f.t = 0;
    if (f === dodoji) {
      burrowTo(dodoji, { x: dodoji.pos.x, z: dodoji.pos.z }, 'leave');
    } else if (f === mitei) {
      f.state = 'home';
      f.goal.set(f.nest.position.x + Math.sin(f.nest.rotation.y) * .5, 0, f.nest.position.z + Math.cos(f.nest.rotation.y) * .5);
    } else {
      f.state = 'leave';
    }
  }

  function updatePresence(dt, player) {
    if (!presenceReady) {
      presenceReady = true;
      for (const f of all) {
        const nightOff = f !== dodoji && effects.night;
        const here = stayAll || (!nightOff && Math.random() < (f === mitei ? .75 : f === dodoji ? .6 : .55));
        if (here) f.visit = rand(...VISIT[f.id].stay);
        else { vanish(f); f.visit = rand(30, 90); }
      }
    }
    for (const f of all) {
      if (stayAll) {
        if (!f.present) arrive(f, player);
        continue;
      }
      // ミテイとワワは、夜は来ない（ミテイは巣でねている）。
      const nightOff = f !== dodoji && effects.night;
      f.visit -= dt;
      const leaving = (f === dodoji && f.state === 'down' && f.reason === 'leave') || (f === mitei && f.state === 'home') || (f === wawa && f.state === 'leave');
      if (f.present) {
        if (!leaving && (f.visit <= 0 || nightOff) && canLeave(f, player)) leave(f);
      } else if (f.visit <= 0 && !nightOff) {
        arrive(f, player);
      }
    }
  }

  // 仲間の体の当たり判定を、いまの場所へ。いない・もぐっている・頭の上のときは、遠くへよけておく。
  function syncBodies() {
    for (const f of all) {
      let solid = fx.visible && f.present && f.root.visible && f.pos.y < .3;
      if (f === dodoji) solid = solid && ['observe', 'walkCare', 'talk'].includes(f.state);
      if (f === mitei) solid = solid && !riding && !['climb', 'ride', 'hop'].includes(f.state);
      f.ob.x = solid ? f.pos.x : FAR;
      f.ob.z = solid ? f.pos.z : FAR;
    }
  }

  // ゴニャニの相方は、ときどき「おみやげ」を足もとに置いて、ぷいっとそっぽを向く。
  function updateGift(dt, player, companion) {
    giftCooldown -= dt;
    const quiet = Math.hypot(player.vel.x, player.vel.z) < .2 && !current;
    still = quiet ? still + dt : 0;
    if (!companion?.isGonyani || player.isGonyani || giftCooldown > 0 || still < 8) return;
    if (companion.activity || distTo({ pos: companion.pos }, player) > 3.2) return;
    giftCooldown = rand(110, 160);
    tmp.set(player.pos.x + Math.sin(player.yaw) * .9, 0, player.pos.z + Math.cos(player.yaw) * .9);
    if (!world.isFree(tmp.x, tmp.z)) return;
    world.treasures.drop(pickOne(GIFTS), tmp);
    effects.bubble(companion, '…', 1.4);
    companion.yaw += Math.PI * .7;
    effects.sfx('pickup', { volume: .4, pitch: .9 });
  }

  return {
    action,
    use,
    update(dt, player, companion) {
      const t = performance.now() / 1000;
      lastPlayer = player;
      lastCompanion = companion;
      updatePresence(dt, player);
      if (player.activeEmote !== lastEmote) {
        lastEmote = player.activeEmote;
        reactToEmote(player, lastEmote, t);
      }
      updateRiding(dt, player);
      updateDodoji(dt, t, player);
      updateMitei(dt, t, player);
      updateWawa(dt, t, player, companion);
      updateGift(dt, player, companion);
      if (current) {
        if (current.id === 'dodoji') updateDodojiTalk(dt, player, companion, t);
        else if (current.id === 'mitei') updateMiteiClimb(dt, player);
        else if (current.id === 'wawa') updateWawaPet(dt, player, companion);
        else if (current.id === 'wawaCall') updateWawaCall(dt, player, companion);
        else if (current.id === 'wawaStare') { current.t += dt; if (current.t > 1.8) endPlay(player, companion); }
        else if (current.id === 'birthday') updateBirthday(dt, player, companion);
      }
      syncBodies();
    },
    // ほりほりで、もぐらのかわりにドドジが顔を出す。
    popAt(at, player) {
      const spot = freeNear(at, 1) ?? { x: at.x + .9, z: at.z };
      dodoji.care = Math.max(dodoji.care, 8);
      summonDodoji(spot, 'pop');
      dodoji.yaw = Math.atan2(player.pos.x - spot.x, player.pos.z - spot.z);
      dodoji.root.rotation.y = dodoji.yaw;
      effects.metFriend('dodoji');
    },
    // ひろったもの。びんの手紙をほり出すと、ドドジが顔を出す。
    onFind(kind, player) {
      if (kind !== 'letter' || (dodoji.present && dodoji.state !== 'observe') || dodoji.care > 0) return;
      dodoji.care = 30;
      const spot = freeNear(player.pos, 2.4) ?? { x: player.pos.x + 2, z: player.pos.z };
      if (dodoji.present) burrowTo(dodoji, spot, 'letter');
      else summonDodoji(spot, 'letter');
    },
    onCatch(fish) {
      memory.catch = fish.id === 'boot' ? 'boot' : 'fish';
      memory.catchAt = performance.now() / 1000;
    },
    jump() {
      return Boolean(current);
    },
    cancel(player, companion) {
      endPlay(player, companion);
      if (riding) {
        riding = null;
        mitei.state = 'wander';
        mitei.body.rotation.z = 0;
        mitei.pos.set(MITEI_HOME.x, 0, MITEI_HOME.z);
      }
    },
    reset(player, companion) {
      this.cancel(player, companion);
    },
    setVisible(visible) {
      fx.visible = visible;
      syncBodies();
    },
    // テスト用：みんなを広場にずっといさせる（false で、ふだんの出入りにもどす）。
    stay(on = true) {
      stayAll = on;
    },
    get active() { return Boolean(current); },
    get id() { return current?.id ?? null; },
    get shaking() { return false; },
    get holdsPlayer() { return Boolean(current) && current.id !== 'mitei'; },
    get holdsCompanion() { return false; },
    // テスト用。
    get dodoji() { return dodoji; },
    get mitei() { return mitei; },
    get wawa() { return wawa; },
    get riding() { return Boolean(riding); },
    get present() { return { dodoji: dodoji.present, mitei: mitei.present, wawa: wawa.present }; },
    get party() { return party; },
    spots: { dodoji: DODOJI_SPOTS, mitei: MITEI_HOME, wawa: WAWA_HOME, party: PARTY },
  };
}
