import { THREE } from '../three.js';
import { WORLD_HALF } from '../math.js?v=3';
import { applyGlowBlending } from './snowfall.js?v=1';
import { bakeParts, bakedMaterial, partMatrix } from './bake.js?v=1';
import { CAMPFIRE, SWING } from './woodland.js?v=11';
import { puddleAt } from './rain.js?v=1';
import { pickClearYaw } from './camera-view.js?v=1';

const { smoothstep, clamp, lerp } = THREE.MathUtils;
const GRAVITY = 22;
const ico = (r) => new THREE.IcosahedronGeometry(r, 0);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const P = partMatrix;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const yawTurn = new THREE.Quaternion();
const flipTurn = new THREE.Quaternion();
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);

// 広場の東、白いごはんの先に置いてある段ボール。となりには、つめとぎ用の丸太が立っている。
export const BOX = { x: 5.4, z: -6.6, yaw: -.45 };
export const SCRATCH_POST = { x: 7.2, z: -7.8, r: .22, h: 1.6 };
const BOX_SIZE = { w: 1.56, d: 1.3, h: .64 };
// ゴニャニが箱に入ったとき、体が箱にかくれて、目から上だけが出る高さ。
const BOX_SINK = -.12;
// 丸太に腰かけたときの高さ。
const SEAT_Y = .38;
// 丸太に並んで座る二匹の間。頭どうしが重ならないようにあける。
const SEAT_SPREAD = .88;

// ほって見つかるもの。キャラによって、見つけやすいものが少しちがう。
const DIG_FINDS = {
  ganadi: [['bone', 30], ['potato', 18], ['coin', 10], ['marble', 9], ['letter', 9], ['stone', 10]],
  gonyani: [['marble', 26], ['potato', 12], ['coin', 12], ['bone', 7], ['letter', 10], ['stone', 14]],
};
const FIND_LINES = {
  ganadi: { bone: 'るん るん', potato: 'るん るん', coin: 'デュ？', marble: 'デュ？', letter: 'デュ？', stone: 'デュ…' },
  gonyani: { marble: '…！' },
};

function angleTo(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

function placeActor(actor, x, z, yaw, y = 0) {
  actor.pos.set(x, y, z);
  actor.vel.set(0, 0, 0);
  actor.onGround = true;
  if (yaw !== undefined) actor.yaw = yaw;
}

// それぞれのくせの遊び。段ボール・ほりほり・つめとぎ・たき火。
// 決定ボタン（E）で始まり、歩けばいつでもやめられる。
export function createHabitPlay({ world, effects }) {
  const { woodland } = world;
  const fx = new THREE.Group();
  fx.name = 'HabitPlayEffects';
  world.ambientGroup.add(fx);
  let current = null;

  function say(actor, text, duration = 1.6) {
    effects.bubble(actor, text, duration);
  }

  function setLook(actor, point) {
    if (!actor) return;
    if (point) {
      actor.lookTarget = point;
      actor.lookOwner = 'play';
    } else if (actor.lookOwner === 'play') {
      actor.lookTarget = null;
      actor.lookOwner = null;
      actor.charmed = false;
    }
  }

  function prepare(actor) {
    if (!actor) return;
    effects.release(actor);
    actor.cancelFidget();
    const emote = actor.emotes.find((em) => em.id === actor.activeEmote);
    if (emote?.form || emote?.pose === 'sleep' || emote?.pose === 'sit' || emote?.id === 'cry') actor.setEmote('normal');
  }

  // ======================= 段ボール =======================
  const boxGroup = new THREE.Group();
  boxGroup.name = 'CardboardBox';
  {
    // 段ボールは、ふたや送り状までまとめて一つの形に焼きこむ。
    const { w, d, h } = BOX_SIZE;
    const t = .045;
    const outside = '#D6AB72', inside = '#B48A56';
    const parts = [];
    const put = (geometry, color, matrix) => parts.push({ geometry, color, matrix });
    put(box(w, t, d), inside, P(0, t / 2, 0));
    for (const side of [-1, 1]) {
      put(box(w, h, t), outside, P(0, h / 2, side * (d / 2 - t / 2)));
      put(box(t, h, d - t * 2), outside, P(side * (w / 2 - t / 2), h / 2, 0));
    }
    // ふたは外へ開いたまま。前と後ろ、左と右で少しずつ角度がちがう。
    const hinged = (hx, hz, rx, rz, geometry, ox, oz) => put(geometry, outside, new THREE.Matrix4().makeTranslation(hx, h, hz)
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)))
      .multiply(new THREE.Matrix4().makeTranslation(ox, 0, oz)));
    for (const [side, angle] of [[1, 2.1], [-1, 1.95]]) hinged(0, side * d / 2, side * angle, 0, box(w * .98, t * .8, d * .46), 0, -side * d * .23);
    for (const [side, angle] of [[1, -2.0], [-1, -2.2]]) hinged(side * w / 2, 0, 0, side * angle, box(w * .44, t * .8, d * .96), -side * w * .22, 0);
    // 送り状のような白い紙と、ふたをとめていたテープの切れはし。
    put(box(.34, .2, .008), '#FFFDF6', P(.3, h * .55, d / 2 + .004));
    put(box(.2, .1, .006), '#E9D9B0', P(-.42, h - .06, d / 2 + .004));
    boxGroup.add(new THREE.Mesh(bakeParts(parts), bakedMaterial));
  }
  boxGroup.position.set(BOX.x, 0, BOX.z);
  boxGroup.rotation.y = BOX.yaw;
  world.worldPropsGroup.add(boxGroup);
  // 箱はジャンプで飛びこえられる。ふたが開いているので上には立てない。
  world.obstacles.push({ x: BOX.x, z: BOX.z, hw: BOX_SIZE.w / 2 + .02, hd: BOX_SIZE.d / 2 + .02, c: Math.cos(BOX.yaw), s: Math.sin(BOX.yaw), h: BOX_SIZE.h, noStand: true });
  const boxHome = new THREE.Vector3(BOX.x, 0, BOX.z);
  const boxState = { mode: 'home', squash: 0, flight: null };

  function settleBox() {
    boxState.mode = 'home';
    boxState.flight = null;
    boxGroup.position.copy(boxHome);
    boxGroup.quaternion.setFromAxisAngle(Y_AXIS, BOX.yaw);
    boxGroup.scale.set(1, 1, 1);
  }

  // 箱を、いまの場所から目的地へ放物線で飛ばす。flip は上下のひっくり返り（ラジアン）。
  function flyBox(to, { time = .5, height = 1, flipFrom = 0, flipTo = 0, yawFrom = BOX.yaw, yawTo = BOX.yaw, then = 'home' }) {
    boxState.mode = 'fly';
    boxState.flight = { from: boxGroup.position.clone(), to, t: 0, time, height, flipFrom, flipTo, yawFrom, yawTo, then };
  }

  function updateBox(dt, player) {
    boxState.squash = Math.max(0, boxState.squash - dt * 3.2);
    if (boxState.mode === 'fly') {
      const f = boxState.flight;
      f.t += dt / f.time;
      const k = Math.min(1, f.t);
      const to = typeof f.to === 'function' ? f.to(tmp2) : f.to;
      boxGroup.position.lerpVectors(f.from, to, smoothstep(k, 0, 1));
      boxGroup.position.y += Math.sin(k * Math.PI) * f.height;
      yawTurn.setFromAxisAngle(Y_AXIS, lerp(f.yawFrom, f.yawTo, k));
      flipTurn.setFromAxisAngle(X_AXIS, lerp(f.flipFrom, f.flipTo, k));
      boxGroup.quaternion.copy(yawTurn).multiply(flipTurn);
      if (k >= 1) {
        if (f.then === 'head') {
          boxState.mode = 'head';
        } else {
          settleBox();
          boxState.squash = 1;
          effects.sfx('pop');
        }
      }
    } else if (boxState.mode === 'head') {
      // ガナディの頭にはまった箱。さかさまのまま、頭といっしょに動く。
      player.getHeadCrownWorldPos(boxGroup.position);
      boxGroup.position.y += .12;
      yawTurn.setFromAxisAngle(Y_AXIS, player.yaw + player.spinOffset);
      flipTurn.setFromAxisAngle(X_AXIS, Math.PI);
      boxGroup.quaternion.copy(yawTurn).multiply(flipTurn);
      const wobble = Math.sin(performance.now() / 1000 * 9) * .05;
      boxGroup.rotateZ(wobble);
    }
    if (boxState.mode === 'home') {
      const squash = Math.sin(boxState.squash * Math.PI) * boxState.squash;
      boxGroup.scale.set(1 + squash * .12, 1 - squash * .2, 1 + squash * .12);
    }
  }

  function nearBox(pos) {
    return boxState.mode === 'home' && Math.hypot(pos.x - BOX.x, pos.z - BOX.z) < 1.7;
  }

  function startBox(player, companion) {
    prepare(player);
    const camYaw = BOX.yaw + THREE.MathUtils.degToRad(18);
    current = { id: 'box', t: 0, step: 0, cat: player.isGonyani, from: player.pos.clone(), camYaw, sniff: null };
    player.setActivity(null);
    // 相方は、カメラから見て箱のななめ奥で見ている。
    current.side = companion && Math.sin(angleTo(boxHome, companion.pos) - camYaw) < 0 ? -1 : 1;
    effects.focus({
      point: new THREE.Vector3(BOX.x, 0, BOX.z),
      companion: companion ? aroundBox(camYaw + current.side * 2.1, 2.2) : null,
      width: 4.6, height: 3.4, centerY: .95,
    });
    effects.turnCamera(THREE.MathUtils.radToDeg(camYaw), player.isGonyani ? 24 : 15);
    effects.sfx('jump', { volume: .7 });
  }

  // 箱のまわりの、向き angle・距離 distance の地点。
  function aroundBox(angle, distance) {
    return new THREE.Vector3(BOX.x + Math.sin(angle) * distance, 0, BOX.z + Math.cos(angle) * distance);
  }

  function updateBoxPlay(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (c.t < .5) {
      // 箱をめがけて、ぴょんと跳びこむ。
      const k = c.t / .5;
      player.pos.lerpVectors(c.from, boxHome, smoothstep(k, 0, 1));
      player.pos.y = Math.sin(k * Math.PI) * 1.0 + (c.cat ? BOX_SINK * k : 0);
      player.yaw = angleTo(c.from, boxHome);
      player.onGround = false;
      return;
    }
    if (c.cat) updateCatBox(dt, player, companion);
    else updateDogBox(dt, player, companion);
  }

  function updateCatBox(dt, player, companion) {
    const c = current;
    const beats = [
      [.5, () => {
        // すっぽり。頭だけを出して、こちらを見る。
        placeActor(player, BOX.x, BOX.z, c.camYaw, BOX_SINK);
        player.setEmote('loaf');
        boxState.squash = 1;
        effects.sfx('pop');
      }],
      [1.05, () => {
        say(player, '…', 1.4);
        effects.stamp('boxCat');
      }],
      [1.7, () => {
        if (!companion || companion.isGonyani) return;
        // ガナディの相方が、箱のにおいをかぎにくる。
        c.sniff = aroundBox(c.camYaw + c.side * 1.35, 1.45);
        if (effects.currentFocus) effects.currentFocus.companion = c.sniff;
      }],
      [2.9, () => {
        if (!c.sniff) return;
        companion.playFidget('sniff');
        setLook(companion, new THREE.Vector3(BOX.x, .6, BOX.z));
      }],
      [3.7, () => {
        if (!c.sniff) return;
        // ねこパンチ。ゴニャニは立ちあがって、前足でちょいっ。
        player.setEmote('normal');
        player.pos.y = -.02;
        player.yaw = angleTo(player.pos, companion.pos);
        player.setActivity('swat');
        player.swatClear = .55;
        effects.sfx('pop', { volume: .6, pitch: 1.4 });
      }],
      [3.95, () => {
        if (!c.sniff) return;
        companion.cancelFidget();
        companion.setActivity('startle');
        say(companion, 'デュ…', 1.3);
        setLook(companion, null);
        if (effects.currentFocus) effects.currentFocus.companion = aroundBox(c.camYaw + c.side * 1.75, 2.4);
      }],
      [4.6, () => {
        if (!c.sniff) return;
        companion.setActivity(null);
        player.setActivity(null);
        player.pos.y = BOX_SINK;
        player.yaw = c.camYaw;
        player.setEmote('loaf');
        say(player, '…', 1.2);
      }],
    ];
    while (c.step < beats.length && c.t >= beats[c.step][0]) beats[c.step++][1]();
    if (player.activeEmote === 'loaf') player.pos.y = BOX_SINK;
  }

  function updateDogBox(dt, player, companion) {
    const c = current;
    const beats = [
      [.5, () => {
        // 入ろうとしたら、箱が頭にすっぽり。
        placeActor(player, BOX.x, BOX.z, c.camYaw);
        player.setActivity('boxhead');
        flyBox((out) => player.getHeadCrownWorldPos(out).setY(out.y + .12), {
          time: .28, height: .5, flipFrom: 0, flipTo: Math.PI, yawFrom: BOX.yaw, yawTo: player.yaw, then: 'head',
        });
        effects.sfx('pop');
      }],
      [1.2, () => say(player, 'デュ？', 1.2)],
      [1.9, () => companion && say(companion, companion.isGonyani ? '…' : 'デュ？', 1.2)],
      [2.4, () => effects.sfx('kick', { volume: .6 })],
      [3.1, () => {
        // 頭をぶんぶんふると、箱がぽーんととれる。
        player.setActivity('shake');
        flyBox(boxHome, { time: .62, height: 1.3, flipFrom: Math.PI, flipTo: Math.PI * 2, yawFrom: player.yaw, yawTo: BOX.yaw + Math.PI * 2 });
        effects.sfx('jump', { volume: .6, pitch: .8 });
      }],
      [3.85, () => {
        player.setActivity(null);
        say(player, 'デュ…', 1.4);
        effects.stamp('boxDog');
      }],
    ];
    while (c.step < beats.length && c.t >= beats[c.step][0]) beats[c.step++][1]();
    if (player.activity?.pose === 'boxhead') {
      // 前が見えないので、箱のまわりをよたよた歩く。
      const age = c.t - .5;
      const x = Math.sin(age * 1.3) * .75, z = Math.sin(age * 2.1 + .6) * .45;
      const nx = BOX.x + x * Math.cos(BOX.yaw) + z * Math.sin(BOX.yaw);
      const nz = BOX.z - x * Math.sin(BOX.yaw) + z * Math.cos(BOX.yaw);
      const heading = Math.atan2(nx - player.pos.x, nz - player.pos.z);
      if (Math.hypot(nx - player.pos.x, nz - player.pos.z) > 1e-4) player.yaw = heading + Math.sin(age * 5) * .3;
      player.pos.set(nx, 0, nz);
      if (companion) setLook(companion, boxGroup.position);
    }
    if (c.t > 4.4) end(player, companion);
  }

  function leaveBox(player, companion, hop) {
    const c = current;
    if (c.cat) {
      if (player.activeEmote === 'loaf') player.setEmote('normal');
      if (player.activity?.pose === 'swat') player.setActivity(null);
      // 箱のふちを越えて、手前へ出る。
      const out = c.camYaw;
      placeActor(player, BOX.x + Math.sin(out) * 1.05, BOX.z + Math.cos(out) * 1.05, out);
      if (hop) {
        player.vel.y = 4.2;
        player.onGround = false;
      }
      if (companion) {
        companion.cancelFidget();
        if (companion.activity?.pose === 'startle') companion.setActivity(null);
        setLook(companion, null);
      }
    } else {
      if (player.activity && ['boxhead', 'shake'].includes(player.activity.pose)) player.setActivity(null);
      if (boxState.mode !== 'home') {
        settleBox();
        boxState.squash = 1;
      }
      if (Math.hypot(player.pos.x - BOX.x, player.pos.z - BOX.z) < 1.0) {
        const out = c.camYaw;
        placeActor(player, BOX.x + Math.sin(out) * 1.05, BOX.z + Math.cos(out) * 1.05, out);
      }
      setLook(companion, null);
    }
  }

  // ======================= ほりほり =======================
  const lawnCanvas = woodland.meadows.grass;
  let lawnPixels = null;
  function onLawn(x, z) {
    if (!lawnPixels) lawnPixels = lawnCanvas.getContext('2d').getImageData(0, 0, lawnCanvas.width, lawnCanvas.height).data;
    const px = Math.floor((x / (2 * WORLD_HALF) + .5) * lawnCanvas.width);
    const py = Math.floor((z / (2 * WORLD_HALF) + .5) * lawnCanvas.height);
    if (px < 0 || py < 0 || px >= lawnCanvas.width || py >= lawnCanvas.height) return false;
    const i = (py * lawnCanvas.width + px) * 4;
    return lawnPixels[i + 1] > lawnPixels[i] + 25;
  }
  const moundParts = (dirt, crumb, sprout) => bakeParts([
    { geometry: ico(.3), color: dirt, matrix: P(0, .02, 0, 1, .34, 1) },
    { geometry: ico(.05), color: crumb, matrix: P(.3, .02, .08) },
    { geometry: ico(.04), color: crumb, matrix: P(-.24, .02, .2) },
    { geometry: ico(.045), color: crumb, matrix: P(-.1, .02, -.29) },
    { geometry: box(.02, .12, .02), color: sprout, matrix: P(.02, .15, 0, 1, 1, 1, 0, 0, .25) },
    { geometry: ico(.045), color: sprout, matrix: P(-.03, .21, 0, 1.4, .45, 1) },
    { geometry: ico(.045), color: sprout, matrix: P(.07, .2, 0, 1.4, .45, 1) },
  ]);
  const moundGeometry = { grass: moundParts('#A57B55', '#8B6646', '#6FB25A'), snow: moundParts('#EEF3F8', '#D3DCE8', '#6FB25A') };
  const holeGeometry = bakeParts([
    { geometry: new THREE.CylinderGeometry(.27, .27, .012, 10), color: '#5A4331', matrix: P(0, .014, 0) },
    ...Array.from({ length: 7 }, (_, i) => {
      const a = i * Math.PI * 2 / 7;
      return { geometry: ico(.06), color: '#97704E', matrix: P(Math.cos(a) * .3, .02, Math.sin(a) * .3, 1, .55, 1) };
    }),
    { geometry: ico(.2), color: '#A57B55', matrix: P(.5, .02, .12, 1, .42, 1) },
  ]);
  const spots = [];
  const holes = [];
  let spotTimer = 4;

  function addSpot(x, z) {
    const mesh = new THREE.Mesh(moundGeometry[effects.snow ? 'snow' : 'grass'], bakedMaterial);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    world.ambientGroup.add(mesh);
    const spot = { x, z, mesh, wiggle: 1 + Math.random() * 3, squash: 0, snowy: effects.snow };
    spots.push(spot);
    return spot;
  }

  function spawnSpot() {
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = (Math.random() * 2 - 1) * 23, z = (Math.random() * 2 - 1) * 23;
      if (Math.hypot(x, z) < 4.8 || !onLawn(x, z) || !world.isFree(x, z)) continue;
      if (Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 3.2 || Math.hypot(x - BOX.x, z - BOX.z) < 2.6) continue;
      if (puddleAt(x, z, .7)) continue;
      if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 7)) continue;
      if (holes.some((hole) => Math.hypot(hole.mesh.position.x - x, hole.mesh.position.z - z) < 2)) continue;
      if (world.treasures.items.some((item) => Math.hypot(item.root.position.x - x, item.root.position.z - z) < 1.6)) continue;
      return addSpot(x, z);
    }
    return null;
  }

  function removeSpot(spot) {
    world.ambientGroup.remove(spot.mesh);
    spots.splice(spots.indexOf(spot), 1);
  }

  function nearSpot(pos) {
    let best = null, bestDistance = 1.2;
    for (const spot of spots) {
      if (spot.busy) continue;
      const d = Math.hypot(pos.x - spot.x, pos.z - spot.z);
      if (d < bestDistance) { best = spot; bestDistance = d; }
    }
    return best;
  }

  function updateSpots(dt) {
    if (spots.length < 3) {
      spotTimer -= dt;
      if (spotTimer <= 0) {
        spotTimer = spots.length ? 20 + Math.random() * 16 : 3;
        spawnSpot();
      }
    }
    for (const spot of spots) {
      if (spot.snowy !== effects.snow) {
        spot.snowy = effects.snow;
        spot.mesh.geometry = moundGeometry[spot.snowy ? 'snow' : 'grass'];
      }
      if (spot.busy) continue;
      // ときどき、土がもこもこっと動く（下に何かいるみたい）。
      spot.wiggle -= dt;
      if (spot.wiggle <= 0) {
        spot.wiggle = 2.4 + Math.random() * 2.6;
        spot.squash = 1;
        for (let k = 0; k < 2; k++) {
          const a = Math.random() * Math.PI * 2;
          world.chunks.emit(spot.x + Math.cos(a) * .2, .12, spot.z + Math.sin(a) * .2, Math.cos(a) * .7, 2 + Math.random(), Math.sin(a) * .7,
            { tint: spot.snowy ? '#EEF3F8' : '#9C7350', size: .7, duration: .9 });
        }
      }
      spot.squash = Math.max(0, spot.squash - dt * 2.8);
      const s = Math.sin((1 - spot.squash) * Math.PI * 2) * spot.squash;
      spot.mesh.scale.set(1 - s * .08, 1 + s * .35, 1 - s * .08);
    }
    for (let i = holes.length - 1; i >= 0; i--) {
      const hole = holes[i];
      hole.life -= dt;
      if (hole.life < 2) hole.mesh.scale.setScalar(Math.max(.01, hole.life / 2));
      if (hole.life <= 0) {
        world.ambientGroup.remove(hole.mesh);
        holes.splice(i, 1);
      }
    }
  }

  const moleGeometry = bakeParts([
    { geometry: ico(.17), color: '#6B5446', matrix: P(0, 0, 0, 1, 1, 1.05) },
    { geometry: ico(.065), color: '#F0A7A0', matrix: P(0, -.01, .17) },
    { geometry: ico(.025), color: '#D9786F', matrix: P(0, 0, .23) },
    { geometry: ico(.018), color: '#26232B', matrix: P(-.06, .06, .13) },
    { geometry: ico(.018), color: '#26232B', matrix: P(.06, .06, .13) },
    { geometry: box(.09, .03, .07), color: '#F0A7A0', matrix: P(-.13, -.11, .1, 1, 1, 1, 0, .3, 0) },
    { geometry: box(.09, .03, .07), color: '#F0A7A0', matrix: P(.13, -.11, .1, 1, 1, 1, 0, -.3, 0) },
  ]);
  const mole = new THREE.Mesh(moleGeometry, bakedMaterial);
  mole.visible = false;
  mole.scale.setScalar(1.2);
  fx.add(mole);

  function pickFind(actor) {
    const table = DIG_FINDS[actor.isGonyani ? 'gonyani' : 'ganadi'];
    let pick = Math.random() * table.reduce((sum, [, weight]) => sum + weight, 0);
    return (table.find(([, weight]) => (pick -= weight) <= 0) || table[0])[0];
  }

  function startDig(player, companion) {
    const spot = nearSpot(player.pos);
    if (!spot) return;
    prepare(player);
    spot.busy = true;
    const angle = angleTo(spot, player.pos);
    placeActor(player, spot.x + Math.sin(angle) * .62, spot.z + Math.cos(angle) * .62, angle + Math.PI);
    player.setActivity('dig');
    current = {
      id: 'dig', phase: 'dig', t: 0, step: 0, spot, angle, emit: 0, sound: 0,
      duration: player.isGonyani ? 1.3 : 1.75, look: new THREE.Vector3(spot.x, .1, spot.z),
    };
    if (companion) setLook(companion, current.look);
    // ほっている顔が見えるよう、穴の向こう側のななめから。相方はカメラから見て奥に立つ。
    const center = new THREE.Vector3((spot.x + player.pos.x) / 2, 0, (spot.z + player.pos.z) / 2);
    const camYaw = pickClearYaw(world.obstacles, center, [2.6, -2.6, 2.1, -2.1, Math.PI].map((turn) => angle + turn));
    const watch = camYaw + Math.PI + (Math.sin(camYaw - angle) > 0 ? -1.05 : 1.05);
    effects.focus({
      point: center,
      companion: new THREE.Vector3(spot.x + Math.sin(watch) * 1.6, 0, spot.z + Math.cos(watch) * 1.6),
      width: 3.9, height: 2.9, centerY: .9,
    });
    effects.turnCamera(THREE.MathUtils.radToDeg(camYaw), 16);
  }

  function updateDig(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (c.phase === 'dig') {
      // 前足のあたりから、うしろへ土を飛ばす。
      const fx0 = Math.sin(player.yaw), fz0 = Math.cos(player.yaw);
      c.emit -= dt;
      while (c.emit <= 0) {
        c.emit += player.isGonyani ? .14 : .055;
        const side = (Math.random() - .5) * 1.4;
        const speed = player.isGonyani ? 1.0 + Math.random() * .8 : 1.6 + Math.random() * 1.4;
        world.chunks.emit(
          player.pos.x + fx0 * .42, .14, player.pos.z + fz0 * .42,
          -fx0 * speed + fz0 * side, 2.4 + Math.random() * 2.2, -fz0 * speed - fx0 * side,
          { tint: effects.snow ? '#EEF3F8' : '#9C7350', size: player.isGonyani ? .75 : 1, duration: 1.3 },
        );
      }
      c.sound -= dt;
      if (c.sound <= 0) {
        c.sound = player.isGonyani ? .6 : .4;
        effects.sfx('dig', { volume: player.isGonyani ? .6 : 1 });
      }
      const k = clamp(c.t / c.duration, 0, 1);
      c.spot.mesh.scale.set(1 + .1 * k, Math.max(.15, 1 - .85 * k), 1 + .1 * k);
      if (companion && c.t > .9 && c.t - dt <= .9) say(companion, companion.isGonyani ? '…' : 'デュ？', 1.1);
      if (c.t >= c.duration) reveal(player, companion);
      return;
    }
    if (c.phase === 'find') {
      const k = clamp(c.t / .5, 0, 1);
      // 頭のてっぺんの少し上（見上げる頭の動きに引っぱられないよう、体の位置から決める）。
      player.getHeadTopWorldPos(tmp);
      tmp.y += .12;
      // ほり出したものが、頭の上まで飛びあがってくるくる回る。
      c.model.position.lerpVectors(c.from, tmp, smoothstep(k, 0, 1));
      c.model.position.y += Math.sin(k * Math.PI) * .5;
      c.model.rotation.y += dt * 6;
      // 見せている間は、ひろいものより大きく見せる。
      c.model.scale.setScalar(1.3 + .9 * smoothstep(k, .2, 1) * (1 - smoothstep(c.t, 1.45, 1.7)));
      c.look.copy(c.model.position);
      if (!c.collected && k >= 1) {
        c.collected = true;
        effects.sparkle(c.model.position);
        effects.collect(c.kind);
        const lines = FIND_LINES[player.isGonyani ? 'gonyani' : 'ganadi'];
        say(player, lines[c.kind] || (player.isGonyani ? '…' : 'るん るん'), 1.5);
        player.charmed = true;
      }
      if (c.t > 1.7) end(player, companion);
      return;
    }
    if (c.phase === 'mole') {
      const t = c.t;
      const rise = smoothstep(t, 0, .35), dive = smoothstep(t, c.diveAt, c.diveAt + .3);
      // 原作の「モグラ型宇宙人」ドドジが、穴のとなりから顔を出す（いないときは、ふつうのもぐら）。
      if (effects.friendPop) {
        mole.visible = false;
        c.look.set(c.spot.x, .4 + 1.2 * rise, c.spot.z);
      } else {
        mole.position.set(c.spot.x, -.3 + .44 * rise - .5 * dive, c.spot.z);
        mole.rotation.y = c.moleYaw + Math.sin(Math.max(0, t - .4) * 3.2) * .6 * (1 - dive);
        mole.visible = dive < 1;
        c.look.set(c.spot.x, Math.max(.1, mole.position.y + .1), c.spot.z);
      }
      const beats = player.isGonyani ? [
        [.45, () => say(player, '…', 1.1)],
        [.6, () => effects.stamp('mole')],
        [1.05, () => {
          // ゴニャニは、つい前足が出る。もぐらはあわてて引っこむ。
          player.setActivity('swat');
          player.swatClear = .5;
          c.diveAt = Math.min(c.diveAt, 1.15);
        }],
        [1.9, () => say(player, '…', 1.0)],
      ] : [
        [.3, () => {
          // ガナディは、びっくりして後ろへ跳ぶ。
          player.setActivity('startle');
          const back = c.angle;
          player.vel.set(Math.sin(back) * 2.4, 4.8, Math.cos(back) * 2.4);
          player.onGround = false;
          say(player, '！？', 1.0);
          effects.sfx('jump');
        }],
        [.6, () => effects.stamp('mole')],
        [1.5, () => {
          if (player.activity?.pose === 'startle') player.setActivity(null);
          say(player, 'デュ…', 1.4);
        }],
      ];
      while (c.step < beats.length && t >= beats[c.step][0]) beats[c.step++][1]();
      if (companion && t > .8 && t - dt <= .8) say(companion, companion.isGonyani ? '…' : 'デュ？', 1.1);
      if (t > c.diveAt + 1.0) end(player, companion);
    }
  }

  function reveal(player, companion) {
    const c = current;
    const { spot } = c;
    removeSpot(spot);
    const hole = new THREE.Mesh(holeGeometry, bakedMaterial);
    hole.position.set(spot.x, 0, spot.z);
    hole.rotation.y = c.angle + Math.PI / 2;
    world.ambientGroup.add(hole);
    holes.push({ mesh: hole, life: 28 });
    spotTimer = Math.min(spotTimer, 18 + Math.random() * 14);
    effects.stamp('dig');
    player.setActivity(null);
    c.t = 0;
    c.step = 0;
    setLook(player, c.look);
    if (!effects.snow && Math.random() < .15) {
      c.phase = 'mole';
      c.diveAt = 1.75;
      c.moleYaw = angleTo(spot, player.pos);
      mole.position.set(spot.x, -.3, spot.z);
      if (effects.friendPop) effects.friendPop(spot, player);
      else mole.visible = true;
      effects.sfx('emote', { pitch: .7 });
      return;
    }
    c.phase = 'find';
    // 頭の上に出てくるものが見えるよう、少し上まで写す。
    const view = effects.currentFocus;
    if (view) {
      view.centerY = 1.35;
      view.height = 3.6;
      effects.focus(view);
    }
    c.kind = pickFind(player);
    c.model = world.treasures.makeModel(c.kind);
    c.from = new THREE.Vector3(spot.x, .05, spot.z);
    c.model.position.copy(c.from);
    fx.add(c.model);
    effects.sfx('pop', { pitch: 1.3 });
  }

  // ======================= つめとぎ =======================
  // つめをとげるのは、ぶらんこの木の太い幹と、箱のとなりの丸太（どちらも頭が葉にかからない高さがある）。
  const { r: postR, h: postH } = SCRATCH_POST;
  const postGroup = new THREE.Mesh(bakeParts([
    { geometry: new THREE.CylinderGeometry(postR * .92, postR, postH, 8), color: '#9A6A47', matrix: P(0, postH / 2, 0) },
    { geometry: new THREE.CylinderGeometry(postR * .86, postR * .86, .03, 8), color: '#E4BD84', matrix: P(0, postH + .01, 0) },
    // 前からとがれていた、うっすらとしたつめのあと。
    { geometry: box(.13, .2, .03), color: '#B8875E', matrix: P(0, .95, postR - .005) },
  ]), bakedMaterial);
  postGroup.name = 'ScratchPost';
  postGroup.position.set(SCRATCH_POST.x, 0, SCRATCH_POST.z);
  postGroup.rotation.y = .6;
  world.worldPropsGroup.add(postGroup);
  world.obstacles.push({ x: SCRATCH_POST.x, z: SCRATCH_POST.z, r: SCRATCH_POST.r + .05 });
  const posts = [
    { x: SWING.x, z: SWING.z, r: .42 },
    { x: SCRATCH_POST.x, z: SCRATCH_POST.z, r: SCRATCH_POST.r },
  ];
  const markGeometry = bakeParts([0, 1, 2].map((i) => ({
    geometry: box(.022, .3, .02), color: '#E6C9A0', matrix: P((i - 1) * .055, (i % 2) * .03, 0, 1, 1, 1, 0, 0, (i - 1) * .06),
  })));

  function nearPost(pos) {
    let best = null, bestDistance = Infinity;
    for (const post of posts) {
      const d = Math.hypot(pos.x - post.x, pos.z - post.z) - post.r;
      if (d < 1.05 && d < bestDistance) { best = post; bestDistance = d; }
    }
    return best;
  }

  function startScratch(player, companion) {
    const post = nearPost(player.pos);
    if (!post) return;
    prepare(player);
    const angle = angleTo(post, player.pos);
    // つめとぎでは顔を上げて丸太を見上げるので、前足がとどく距離まで寄っても頭は丸太に入らない。
    const reach = post.r + .74;
    placeActor(player, post.x + Math.sin(angle) * reach, post.z + Math.cos(angle) * reach, angle + Math.PI);
    player.setActivity('scratch');
    current = { id: 'scratch', t: 0, step: 0, post, angle, sound: 0, crumbs: 0, reach };
    const center = new THREE.Vector3((post.x + player.pos.x) / 2, 0, (post.z + player.pos.z) / 2);
    const camYaw = pickClearYaw(world.obstacles, center, [1.95, -1.95, 2.45, -2.45, 1.5, -1.5].map((turn) => angle + turn));
    const watch = camYaw + Math.PI + (Math.sin(camYaw - angle) > 0 ? -.9 : .9);
    effects.focus({
      point: center,
      companion: companion ? new THREE.Vector3(post.x + Math.sin(watch) * 2.3, 0, post.z + Math.cos(watch) * 2.3) : null,
      width: 4.2, height: 3.9, centerY: 1.35,
    });
    effects.turnCamera(THREE.MathUtils.radToDeg(camYaw), 13);
  }

  function updateScratch(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (c.t < 2.3) {
      c.sound -= dt;
      if (c.sound <= 0) {
        c.sound = .5;
        effects.sfx('scratch');
      }
      c.crumbs -= dt;
      if (c.crumbs <= 0) {
        c.crumbs = .16;
        const a = c.angle + (Math.random() - .5) * .8;
        world.chunks.emit(c.post.x + Math.sin(a) * (c.post.r + .05), 1.05 + Math.random() * .3, c.post.z + Math.cos(a) * (c.post.r + .05),
          Math.sin(a) * .5, .5, Math.cos(a) * .5, { tint: '#B98B5E', size: .5, duration: 1 });
      }
    }
    // とぎ終わったら一歩さがってから、のびー。前へのびても頭が柱に入らない。
    if (c.t > 2.3 && c.t < 2.7) {
      const back = c.reach + .75 * smoothstep(c.t, 2.3, 2.62);
      player.pos.x = c.post.x + Math.sin(c.angle) * back;
      player.pos.z = c.post.z + Math.cos(c.angle) * back;
    }
    const beats = [
      [2.25, () => {
        // 幹に、つめのあとが三本残る。
        if (c.post.marks) world.ambientGroup.remove(c.post.marks);
        const marks = new THREE.Mesh(markGeometry, bakedMaterial);
        marks.position.set(c.post.x + Math.sin(c.angle) * (c.post.r - .004), 1.22, c.post.z + Math.cos(c.angle) * (c.post.r - .004));
        marks.rotation.y = c.angle;
        world.ambientGroup.add(marks);
        c.post.marks = marks;
        c.post.markLife = 90;
      }],
      [2.68, () => {
        // とぎ終わったら、のびー。
        player.setActivity(null);
        player.setEmote('stretch');
        effects.stamp('scratch');
      }],
      [3.15, () => say(player, '…', 1.3)],
      [4.35, () => player.setEmote('normal')],
    ];
    while (c.step < beats.length && c.t >= beats[c.step][0]) beats[c.step++][1]();
    if (companion && c.t > 1.2 && c.t - dt <= 1.2) say(companion, companion.isGonyani ? '…' : 'デュ？', 1.1);
    if (c.t > 4.55) end(player, companion);
  }

  function updateMarks(dt) {
    for (const post of posts) {
      if (!post.marks) continue;
      post.markLife -= dt;
      if (post.markLife <= 0) {
        world.ambientGroup.remove(post.marks);
        post.marks = null;
      }
    }
  }

  // ======================= たき火 =======================
  const fire = CAMPFIRE;
  const fireGroup = new THREE.Group();
  fireGroup.name = 'Campfire';
  fireGroup.position.set(fire.x, .1, fire.z);
  fireGroup.visible = false;
  fx.add(fireGroup);
  // 炎は、ゆらゆらゆれる細い円すいをいくつか重ねる。
  const flameGeometry = new THREE.ConeGeometry(1, 1, 6, 1, true).translate(0, .5, 0);
  const flameMaterials = {
    outer: applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FF6A24', opacity: .62, side: THREE.DoubleSide })),
    middle: applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FFA43A', opacity: .7, side: THREE.DoubleSide })),
    core: applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FFE27A', opacity: .78, side: THREE.DoubleSide })),
  };
  const flames = [
    ['outer', 0, 0, .27, .72], ['outer', .13, .06, .15, .5], ['outer', -.12, .08, .14, .46], ['outer', .02, -.13, .15, .52],
    ['middle', 0, 0, .18, .55], ['middle', .07, -.05, .1, .38], ['core', 0, 0, .1, .34], ['core', -.05, .04, .06, .24],
  ].map(([tone, x, z, r, h], index) => {
    const mesh = new THREE.Mesh(flameGeometry, flameMaterials[tone]);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = index * .9;
    fireGroup.add(mesh);
    return { mesh, x, z, r, h, phase: index * 1.37 };
  });
  // 地面に落ちる火あかりは、まん中ほど明るい丸。
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 64;
  {
    const ctx = glowCanvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(.45, 'rgba(255,255,255,.45)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  }
  const emberMaterial = applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FF9A4A', opacity: .2, map: new THREE.CanvasTexture(glowCanvas) }));
  const embers = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), emberMaterial);
  embers.position.y = -.07;
  fireGroup.add(embers);
  const fireState = { amount: 0, lit: false, offTimer: 0, spark: 0, crackle: .5 };

  function seatPoint(side) {
    return new THREE.Vector3(fire.x + side * SEAT_SPREAD, SEAT_Y, fire.seatZ);
  }

  function nearFire(pos) {
    const dSeat = Math.abs(pos.z - fire.seatZ) < 1.35 && Math.abs(pos.x - fire.x) < fire.seatHalf + .9;
    return dSeat || Math.hypot(pos.x - fire.x, pos.z - fire.z) < 1.9;
  }

  // 丸太に腰かけて、火の方へ少し体を向ける。
  function sitOnLog(actor, side) {
    const seat = seatPoint(side);
    placeActor(actor, seat.x, seat.z, Math.atan2(fire.x - seat.x, fire.z - seat.z) * .8, seat.y);
    actor.setActivity('logsit');
  }

  function startCampfire(player, companion) {
    prepare(player);
    prepare(companion);
    current = { id: 'campfire', t: 0, step: 0, phase: effects.rain ? 'fizzle' : 'sit', roast: null };
    sitOnLog(player, -1);
    if (companion) sitOnLog(companion, 1);
    effects.focus({
      point: new THREE.Vector3(fire.x, 0, (fire.z + fire.seatZ) / 2 - .15),
      companion: companion ? seatPoint(1) : null,
      width: 4.9, height: 3.2, centerY: 1.0,
    });
    effects.turnCamera(14, 15);
    if (current.phase === 'fizzle') {
      // 雨の日は、火をつけてもすぐ消えてしまう。
      effects.sfx('fizzle');
      world.glow.burst(tmp.set(fire.x, .3, fire.z), { count: 10, speed: [.1, .4], up: [.4, .9], tint: '#C8CDD2', size: .2, duration: 1.4, fall: -.4 });
      return;
    }
    fireState.lit = true;
    effects.sfx('whoosh');
  }

  function updateCampfire(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (c.phase === 'fizzle') {
      if (c.t > .7 && c.t - dt <= .7) {
        say(player, player.isGonyani ? '…' : 'デュ…', 1.4);
        effects.toast('☔ 雨で、たき火に火がつかない…');
      }
      if (c.t > 2.6) end(player, companion);
      return;
    }
    if (effects.rain) {
      // ふりだした雨で、火が消える。
      fireState.lit = false;
      effects.sfx('fizzle');
      effects.toast('☔ 雨で、たき火が消えてしまった');
      end(player, companion);
      return;
    }
    if (c.phase === 'sit') {
      const beats = [
        [1.3, () => say(player, player.isGonyani ? '…' : 'るん るん', 1.5)],
        [2.0, () => {
          if (companion) say(companion, companion.isGonyani ? '…' : 'るん るん', 1.4);
          effects.stamp('campfire');
        }],
      ];
      while (c.step < beats.length && c.t >= beats[c.step][0]) beats[c.step++][1]();
      return;
    }
    if (c.phase === 'roast') updateRoast(dt, player, companion);
  }

  // ---- やきいも ----
  function potatoOn(actor) {
    const tip = actor.setStick(true);
    const model = world.treasures.makeModel('potato');
    model.material = bakedMaterial.clone();
    model.scale.setScalar(.95);
    model.rotation.set(Math.PI / 2, 0, 0);
    model.position.set(0, -.02, 0);
    tip.add(model);
    return model;
  }

  function startRoast(player, companion) {
    const c = current;
    const dog = !player.isGonyani ? player : companion;
    const cat = player.isGonyani ? player : companion;
    const pair = Boolean(dog && cat);
    c.phase = 'roast';
    c.t = 0;
    c.step = 0;
    c.roast = { pair, dog, cat, burn: pair || (dog && Math.random() < .5), potatoes: new Map(), half: null };
    for (const actor of [player, companion]) {
      if (!actor) continue;
      actor.setActivity('roast', { hold: 0, blow: 0, chew: 0 });
      c.roast.potatoes.set(actor, potatoOn(actor));
    }
    effects.sfx('emote');
  }

  function roastColor(model, k, burnt) {
    const color = model.material.color;
    if (burnt) color.setRGB(lerp(.82, .3, k), lerp(.62, .26, k), lerp(.5, .26, k));
    else color.setRGB(lerp(1, .86, k), lerp(1, .68, k), lerp(1, .56, k));
  }

  function updateRoast(dt, player, companion) {
    const c = current;
    const r = c.roast;
    const t = c.t;
    for (const actor of [player, companion]) {
      if (actor?.activity?.pose === 'roast') actor.activity.hold = smoothstep(t, 0, .5) * (1 - smoothstep(t, r.endAt ?? 99, (r.endAt ?? 99) + .4));
    }
    // 焼けていくおいもから、ときどき火の粉。
    for (const [actor, model] of r.potatoes) {
      if (!model.parent) continue;
      const burnt = r.burn && actor === r.dog && t > 2.9;
      roastColor(model, burnt ? smoothstep(t, 2.9, 3.3) : smoothstep(t, .4, 2.8), burnt);
      if (t > .6 && t < 3 && Math.random() < dt * 3) {
        model.getWorldPosition(tmp);
        world.glow.emit(tmp.x, tmp.y, tmp.z, (Math.random() - .5) * .3, .6, (Math.random() - .5) * .3,
          { tint: '#FFB25A', size: .045, duration: .8, fall: -1, slow: .03 });
      }
    }
    let beats;
    if (r.pair) {
      beats = [
        [2.9, () => {
          // ガナディのおいもだけ、こげてしまう。
          const model = r.potatoes.get(r.dog);
          model.getWorldPosition(tmp);
          world.glow.burst(tmp, { count: 8, speed: [.05, .3], up: [.5, 1], tint: '#B9BDC4', size: .16, duration: 1.4, fall: -.3 });
          r.dog.setEmote('cry');
          say(r.dog, 'デュァァァァァ', 1.6);
          effects.sfx('miss');
        }],
        [3.9, () => {
          r.cat.activity.blow = 1;
          say(r.cat, '…', 1.2);
        }],
        [4.6, () => {
          // ゴニャニが、自分のおいもを半分わけてくれる。
          r.cat.activity.blow = 0;
          const own = r.potatoes.get(r.cat);
          own.scale.setScalar(.62);
          const burnt = r.potatoes.get(r.dog);
          burnt.getWorldPosition(tmp);
          burnt.parent.remove(burnt);
          fx.add(burnt);
          burnt.position.copy(tmp);
          r.falling = { mesh: burnt, vel: new THREE.Vector3(0, .5, .6) };
          const half = world.treasures.makeModel('potato');
          half.material = own.material.clone();
          half.scale.setScalar(.62);
          own.getWorldPosition(tmp);
          half.position.copy(tmp);
          fx.add(half);
          r.half = { mesh: half, from: tmp.clone(), t: 0 };
          effects.sfx('pop', { pitch: 1.3 });
        }],
        [5.3, () => {
          r.dog.setEmote('normal');
          say(r.dog, 'るん るん', 1.4);
        }],
        [5.9, () => {
          for (const actor of [r.dog, r.cat]) {
            actor.activity.chew = 1;
            actor.activity.hold = 0;
          }
          r.endAt = 5.9;
          say(r.dog, 'もぐ もぐ', 1.5);
          setTimeout(() => current?.roast === r && say(r.cat, '…', 1.2), 500);
          effects.sfx('eat');
        }],
        [7.0, () => finishRoast(player, companion, '🍠 やきいもを、はんぶんこした')],
      ];
    } else if (r.dog) {
      beats = r.burn ? [
        [2.9, () => {
          const model = r.potatoes.get(r.dog);
          model.getWorldPosition(tmp);
          world.glow.burst(tmp, { count: 8, speed: [.05, .3], up: [.5, 1], tint: '#B9BDC4', size: .16, duration: 1.4, fall: -.3 });
          r.dog.setEmote('cry');
          say(r.dog, 'デュァァァァァ', 1.6);
          effects.sfx('miss');
        }],
        [4.3, () => {
          r.dog.setEmote('normal');
          say(r.dog, 'デュ…', 1.2);
        }],
        [5.0, () => {
          r.dog.activity.chew = 1;
          r.endAt = 5.0;
          say(r.dog, 'もぐ もぐ', 1.4);
          effects.sfx('eat');
        }],
        [6.2, () => finishRoast(player, companion, '🍠 ちょっとこげた やきいも')],
      ] : [
        [3.1, () => say(r.dog, 'るん るん', 1.3)],
        [3.8, () => {
          r.dog.activity.chew = 1;
          r.endAt = 3.8;
          say(r.dog, 'もぐ もぐ', 1.4);
          effects.sfx('eat');
        }],
        [5.1, () => finishRoast(player, companion, '🍠 ほくほくの やきいも')],
      ];
    } else {
      beats = [
        [2.9, () => {
          r.cat.activity.blow = 1;
          say(r.cat, '…', 1.2);
        }],
        [3.8, () => {
          r.cat.activity.blow = 0;
          r.cat.activity.chew = 1;
          r.endAt = 3.8;
          effects.sfx('eat');
        }],
        [5.0, () => finishRoast(player, companion, '🍠 ほくほくの やきいも')],
      ];
    }
    while (c.step < beats.length && t >= beats[c.step][0]) beats[c.step++][1]();
    // 食べ終わって片づけたあとは、もう動かさない。
    if (current?.roast !== r) return;
    if (r.half && !r.half.done) {
      // 半分にしたおいもを、となりの枝の先へ。着いたら枝にのせて、もう動かさない。
      r.half.t = Math.min(1, r.half.t + dt / .5);
      const tip = r.dog.setStick(true);
      tip.getWorldPosition(tmp);
      r.half.mesh.position.lerpVectors(r.half.from, tmp, smoothstep(r.half.t, 0, 1));
      r.half.mesh.position.y += Math.sin(r.half.t * Math.PI) * .35;
      if (r.half.t >= 1 && r.half.mesh.parent === fx) {
        fx.remove(r.half.mesh);
        r.half.mesh.position.set(0, -.02, 0);
        r.half.mesh.rotation.set(Math.PI / 2, 0, 0);
        tip.add(r.half.mesh);
        r.potatoes.set(r.dog, r.half.mesh);
        r.half.done = true;
      }
    }
    if (r.falling) {
      r.falling.vel.y -= 9.8 * dt;
      r.falling.mesh.position.addScaledVector(r.falling.vel, dt);
      if (r.falling.mesh.position.y < .2) {
        world.glow.burst(r.falling.mesh.position, { count: 10, speed: [.2, .8], up: [1, 2.2], tint: '#FFB25A', size: .05, duration: .9, fall: 2 });
        fx.remove(r.falling.mesh);
        r.falling = null;
      }
    }
  }

  function clearRoast(player, companion) {
    const r = current?.roast;
    if (!r) return;
    for (const actor of [player, companion]) {
      if (!actor) continue;
      const tip = actor.setStick(false);
      tip?.clear();
      if (actor.activeEmote === 'cry') actor.setEmote('normal');
    }
    if (r.half?.mesh.parent) r.half.mesh.parent.remove(r.half.mesh);
    if (r.falling) fx.remove(r.falling.mesh);
    current.roast = null;
  }

  function finishRoast(player, companion, message) {
    clearRoast(player, companion);
    for (const actor of [player, companion]) if (actor) actor.setActivity('logsit');
    effects.toast(message);
    effects.stamp('yakiimo');
    current.phase = 'sit';
    current.step = 99;
  }

  function updateFire(dt, player) {
    if (current?.id !== 'campfire' && fireState.lit) {
      fireState.offTimer -= dt;
      if (fireState.offTimer <= 0 || effects.rain) fireState.lit = false;
    }
    const goal = fireState.lit ? 1 : 0;
    fireState.amount += (goal - fireState.amount) * Math.min(1, dt * (goal ? 2.2 : 1.2));
    if (!fireState.lit && fireState.amount < .01) fireState.amount = 0;
    fireGroup.visible = fireState.amount > .01;
    if (!fireGroup.visible) {
      effects.campfire?.(0);
      return;
    }
    const time = performance.now() / 1000;
    for (const flame of flames) {
      const flicker = 1 + Math.sin(time * 13 + flame.phase) * .16 + Math.sin(time * 23 + flame.phase * 2) * .09;
      const sway = Math.sin(time * 5.3 + flame.phase) * .09;
      flame.mesh.scale.set(flame.r * (1 + Math.sin(time * 9 + flame.phase) * .08) * fireState.amount,
        flame.h * flicker * fireState.amount, flame.r * fireState.amount);
      flame.mesh.rotation.set(sway, flame.mesh.rotation.y + dt * (1.2 + flame.phase * .2), -sway * .7);
    }
    emberMaterial.opacity = (effects.evening ? .42 : .22) * fireState.amount;
    fireState.spark -= dt;
    if (fireState.spark <= 0) {
      fireState.spark = .12 + Math.random() * .2;
      world.glow.emit(fire.x + (Math.random() - .5) * .3, .5, fire.z + (Math.random() - .5) * .3,
        (Math.random() - .5) * .4, 1.2 + Math.random() * .8, (Math.random() - .5) * .4,
        { tint: Math.random() < .5 ? '#FFB25A' : '#FFD27A', size: .045, duration: 1.1 + Math.random() * .5, fall: -.6, slow: .02 });
    }
    const near = Math.hypot(player.pos.x - fire.x, player.pos.z - fire.z);
    effects.campfire?.(fireState.amount > .05 && near < 10 ? Math.max(0, 1 - near / 10) * fireState.amount : 0);
    fireState.crackle -= dt;
    if (fireState.crackle <= 0 && near < 9 && fireState.amount > .5) {
      fireState.crackle = .35 + Math.random() * .95;
      effects.sfx('crackle', { volume: Math.max(.2, 1 - near / 9), pitch: .8 + Math.random() * .6 });
    }
  }

  // ======================= 相方のくせ =======================
  // 主人公がしばらく立ち止まっていると、相方が自分から遊びにいく。
  // ゴニャニの相方は段ボールに入り、ガナディの相方は近くの土をほって何か見つけてくる。
  let idleTime = 0;
  let pal = null;
  let palCooldown = 8;

  function palAbort(companion) {
    if (!pal) return;
    if (pal.kind === 'dig') {
      if (pal.spot && spots.includes(pal.spot)) pal.spot.busy = false;
      if (pal.model?.parent) pal.model.parent.remove(pal.model);
      if (companion?.activity?.pose === 'dig') companion.setActivity(null);
      setLook(companion, null);
    } else if (pal.kind === 'box' && companion && pal.phase !== 'walk') {
      // 箱から手前へ、ぴょんと出る。
      if (companion.activeEmote === 'loaf') companion.setEmote('normal');
      if (companion.activity?.pose === 'swat') companion.setActivity(null);
      const out = pal.outYaw ?? BOX.yaw;
      placeActor(companion, BOX.x + Math.sin(out) * 1.15, BOX.z + Math.cos(out) * 1.15, out);
    }
    pal = null;
    palCooldown = 20 + Math.random() * 15;
  }

  function palPick(player, companion) {
    if (companion.isGonyani) {
      if (boxState.mode !== 'home') return null;
      if (Math.hypot(player.pos.x - BOX.x, player.pos.z - BOX.z) > 7) return null;
      const a = angleTo(boxHome, companion.pos);
      return { kind: 'box', phase: 'walk', t: 0, goal: aroundBox(a, 1.45), outYaw: a };
    }
    let best = null, bestDistance = 6.5;
    for (const spot of spots) {
      const d = Math.hypot(player.pos.x - spot.x, player.pos.z - spot.z);
      if (!spot.busy && d < bestDistance) { best = spot; bestDistance = d; }
    }
    if (!best) return null;
    best.busy = true;
    const a = angleTo(best, companion.pos);
    return { kind: 'dig', phase: 'walk', t: 0, spot: best, angle: a, goal: new THREE.Vector3(best.x + Math.sin(a) * .62, 0, best.z + Math.cos(a) * .62) };
  }

  function updatePal(dt, player, companion, { moving, staged, playing, sharing }) {
    // あいあいがさで並んでいる間は「ひまで立ち止まっている」とは見なさない（相方がかさから出ていかないように）。
    const calm = !moving && !staged && !playing && !sharing && !current && !effects.currentFocus && player.onGround;
    idleTime = calm ? idleTime + dt : 0;
    if (!companion) {
      pal = null;
      return;
    }
    if (!pal) {
      palCooldown -= dt;
      if (palCooldown > 0 || idleTime < 4 || companion.activity || companion.sharedNap || companion.waryStep
        || companion.activeEmote !== 'normal' || !companion.onGround) return;
      pal = palPick(player, companion);
      if (!pal) palCooldown = 4;
      return;
    }
    // 主人公がほかの遊びを始めたら、相方もやめてついていく。
    if (staged || playing || current || effects.currentFocus) {
      palAbort(companion);
      return;
    }
    pal.t += dt;
    const farFromPlayer = (x, z, limit) => Math.hypot(player.pos.x - x, player.pos.z - z) > limit;
    if (pal.phase === 'walk') {
      if (moving || pal.t > 7) {
        palAbort(companion);
        return;
      }
      if (Math.hypot(companion.pos.x - pal.goal.x, companion.pos.z - pal.goal.z) < .3) {
        pal.phase = pal.kind === 'box' ? 'hop' : 'dig';
        pal.t = 0;
        pal.from = companion.pos.clone();
        if (pal.kind === 'dig') {
          placeActor(companion, pal.goal.x, pal.goal.z, pal.angle + Math.PI);
          companion.setActivity('dig');
          pal.emit = 0;
          pal.sound = 0;
        }
      }
      return;
    }
    if (pal.kind === 'box') {
      if (pal.phase === 'hop') {
        const k = Math.min(1, pal.t / .5);
        companion.pos.lerpVectors(pal.from, boxHome, smoothstep(k, 0, 1));
        companion.pos.y = Math.sin(k * Math.PI) * .9 + BOX_SINK * k;
        companion.yaw = angleTo(pal.from, boxHome);
        if (k >= 1) {
          pal.phase = 'sit';
          pal.t = 0;
          placeActor(companion, BOX.x, BOX.z, angleTo(boxHome, player.pos), BOX_SINK);
          companion.setEmote('loaf');
          boxState.squash = 1;
          effects.sfx('pop', { volume: .7 });
          effects.bubble(companion, '…', 1.3);
        }
        return;
      }
      if (pal.phase === 'sit') {
        companion.pos.y = BOX_SINK;
        // 主人公の方へ、ゆっくり向き直る。
        const turn = THREE.MathUtils.euclideanModulo(angleTo(boxHome, player.pos) - companion.yaw + Math.PI, Math.PI * 2) - Math.PI;
        companion.yaw += turn * Math.min(1, dt * 1.5);
        if (farFromPlayer(BOX.x, BOX.z, 6)) {
          pal.outYaw = angleTo(boxHome, player.pos);
          palAbort(companion);
        }
      }
      return;
    }
    // ガナディの相方の、ほりほり。
    if (pal.phase === 'dig') {
      if (farFromPlayer(pal.spot.x, pal.spot.z, 14)) {
        palAbort(companion);
        return;
      }
      const fx0 = Math.sin(companion.yaw), fz0 = Math.cos(companion.yaw);
      pal.emit -= dt;
      while (pal.emit <= 0) {
        pal.emit += .07;
        const side = (Math.random() - .5) * 1.4;
        const speed = 1.5 + Math.random() * 1.3;
        world.chunks.emit(companion.pos.x + fx0 * .42, .14, companion.pos.z + fz0 * .42,
          -fx0 * speed + fz0 * side, 2.4 + Math.random() * 2, -fz0 * speed - fx0 * side,
          { tint: effects.snow ? '#EEF3F8' : '#9C7350', size: .9, duration: 1.2 });
      }
      pal.sound -= dt;
      if (pal.sound <= 0) {
        pal.sound = .45;
        const d = Math.hypot(player.pos.x - companion.pos.x, player.pos.z - companion.pos.z);
        effects.sfx('dig', { volume: Math.max(.2, 1 - d / 12) });
      }
      pal.spot.mesh.scale.set(1, Math.max(.15, 1 - .85 * Math.min(1, pal.t / 1.8)), 1);
      if (pal.t >= 1.8) {
        removeSpot(pal.spot);
        const hole = new THREE.Mesh(holeGeometry, bakedMaterial);
        hole.position.set(pal.spot.x, 0, pal.spot.z);
        hole.rotation.y = pal.angle + Math.PI / 2;
        world.ambientGroup.add(hole);
        holes.push({ mesh: hole, life: 28 });
        spotTimer = Math.min(spotTimer, 18 + Math.random() * 14);
        companion.setActivity(null);
        pal.phase = 'show';
        pal.t = 0;
        pal.kind2 = pickFind(companion);
        pal.model = world.treasures.makeModel(pal.kind2);
        pal.from = new THREE.Vector3(pal.spot.x, .05, pal.spot.z);
        pal.model.position.copy(pal.from);
        pal.look = new THREE.Vector3();
        fx.add(pal.model);
        setLook(companion, pal.look);
        effects.sfx('pop', { pitch: 1.3 });
      }
      return;
    }
    if (pal.phase === 'show') {
      const k = Math.min(1, pal.t / .5);
      companion.getHeadTopWorldPos(tmp);
      tmp.y += .12;
      pal.model.position.lerpVectors(pal.from, tmp, smoothstep(k, 0, 1));
      pal.model.position.y += Math.sin(k * Math.PI) * .5;
      pal.model.rotation.y += dt * 6;
      pal.model.scale.setScalar(1.3 + .9 * smoothstep(k, .2, 1));
      pal.look.copy(pal.model.position);
      if (!pal.told && k >= 1) {
        pal.told = true;
        companion.charmed = true;
        effects.bubble(companion, 'るん るん', 1.5);
        effects.sparkle(pal.model.position);
        effects.palFound(pal.kind2);
      }
      if (pal.t > 1.6) {
        pal.model.parent?.remove(pal.model);
        setLook(companion, null);
        pal = null;
        palCooldown = 25 + Math.random() * 15;
      }
    }
  }

  // 相方が箱に入っているときに、主人公がのぞきこむ。
  function startBoxPeek(player, companion) {
    prepare(player);
    const angle = angleTo(boxHome, player.pos);
    placeActor(player, BOX.x + Math.sin(angle) * 1.25, BOX.z + Math.cos(angle) * 1.25, angle + Math.PI);
    current = { id: 'boxPeek', t: 0, step: 0, angle };
    player.setActivity('peek', { lean: 0 });
    setLook(player, new THREE.Vector3(BOX.x, .7, BOX.z));
    const camYaw = pickClearYaw(world.obstacles, boxHome, [1.6, -1.6, 2.2, -2.2].map((turn) => angle + turn));
    effects.focus({ point: new THREE.Vector3(BOX.x + Math.sin(angle) * .6, 0, BOX.z + Math.cos(angle) * .6), companion: null, width: 4.2, height: 3.2, centerY: .95 });
    effects.turnCamera(THREE.MathUtils.radToDeg(camYaw), 18);
  }

  function updateBoxPeek(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (player.activity?.pose === 'peek') player.activity.lean = .7 * smoothstep(c.t, 0, .4);
    const cat = companion && pal?.kind === 'box' && pal.phase === 'sit' ? companion : null;
    const beats = [
      [.6, () => say(player, player.isGonyani ? '…' : 'デュ？', 1.1)],
      [1.3, () => {
        if (!cat) return;
        // 箱の中から、ねこパンチ。
        cat.setEmote('normal');
        cat.pos.y = -.02;
        cat.yaw = angleTo(cat.pos, player.pos);
        cat.setActivity('swat');
        cat.swatClear = .55;
        effects.sfx('pop', { volume: .6, pitch: 1.4 });
      }],
      [1.55, () => {
        if (!cat) return;
        player.setActivity('startle');
        player.vel.set(Math.sin(c.angle) * 1.8, 3.6, Math.cos(c.angle) * 1.8);
        player.onGround = false;
        say(player, player.isGonyani ? '…' : 'デュ…', 1.3);
      }],
      [2.2, () => {
        if (!cat) return;
        cat.setActivity(null);
        cat.setEmote('loaf');
        cat.pos.y = BOX_SINK;
        effects.bubble(cat, '…', 1.2);
      }],
    ];
    while (c.step < beats.length && c.t >= beats[c.step][0]) beats[c.step++][1]();
    if (c.t > 2.9) end(player, companion);
  }

  // ======================= はじまりとおわり =======================
  function action(player, companion) {
    if (current) {
      if (current.id === 'campfire' && current.phase === 'sit' && current.t > 1.0 && effects.has('potato')) {
        return { id: 'roast', label: '🍠 やきいもをする' };
      }
      if (current.id === 'box' && current.cat && current.t > .6) return { id: 'boxOut', label: '📦 箱から出る' };
      return null;
    }
    if (!player.onGround || player.pos.y > .05) return null;
    const pos = player.pos;
    const flat = (x, z) => Math.hypot(pos.x - x, pos.z - z);
    const catInBox = pal?.kind === 'box' && pal.phase !== 'walk';
    if (catInBox && Math.hypot(pos.x - BOX.x, pos.z - BOX.z) < 1.8) return { id: 'boxPeek', label: '📦 箱をのぞく', near: flat(BOX.x, BOX.z) - .6 };
    if (!catInBox && nearBox(pos)) return { id: 'box', label: '📦 箱に入る', near: flat(BOX.x, BOX.z) - .6 };
    const spot = nearSpot(pos);
    if (spot && spot !== pal?.spot) return { id: 'dig', label: '🐾 ほってみる', near: flat(spot.x, spot.z) - .3 };
    if (nearFire(pos)) return { id: 'campfire', label: effects.rain ? '🔥 たき火をつける' : '🔥 たき火にあたる', near: .4 };
    const post = player.isGonyani ? nearPost(pos) : null;
    // つめとぎは、ぶらんこなどと重なったときは一歩ゆずる。
    if (post) return { id: 'scratch', label: '🐾 つめをとぐ', near: flat(post.x, post.z) - post.r + .35 };
    return null;
  }

  function use(player, companion) {
    const act = action(player, companion);
    if (!act) return;
    if (act.id === 'box') startBox(player, companion);
    else if (act.id === 'dig') startDig(player, companion);
    else if (act.id === 'campfire') startCampfire(player, companion);
    else if (act.id === 'scratch') startScratch(player, companion);
    else if (act.id === 'roast') startRoast(player, companion);
    else if (act.id === 'boxOut') end(player, companion, true);
    else if (act.id === 'boxPeek') startBoxPeek(player, companion);
  }

  function end(player, companion, hop = false) {
    if (!current) return;
    const id = current.id;
    if (id === 'box') {
      leaveBox(player, companion, hop);
    } else if (id === 'dig') {
      if (player.activity && ['dig', 'startle', 'swat'].includes(player.activity.pose)) player.setActivity(null);
      if (current.phase === 'dig') {
        current.spot.busy = false;
        current.spot.mesh.scale.set(1, 1, 1);
      }
      if (current.model?.parent) current.model.parent.remove(current.model);
      mole.visible = false;
      setLook(player, null);
      setLook(companion, null);
    } else if (id === 'boxPeek') {
      if (player.activity && ['peek', 'startle'].includes(player.activity.pose)) player.setActivity(null);
      setLook(player, null);
      if (companion && pal?.kind === 'box' && pal.phase === 'sit') {
        if (companion.activity?.pose === 'swat') companion.setActivity(null);
        companion.setEmote('loaf');
        companion.pos.y = BOX_SINK;
      }
    } else if (id === 'scratch') {
      if (player.activity?.pose === 'scratch') player.setActivity(null);
      if (player.activeEmote === 'stretch') player.setEmote('normal');
    } else if (id === 'campfire') {
      clearRoast(player, companion);
      // 丸太から立ちあがって、うしろへおりる。
      for (const [actor, side] of [[player, -1], [companion, 1]]) {
        if (!actor) continue;
        if (actor.activity && ['logsit', 'roast'].includes(actor.activity.pose)) actor.setActivity(null);
        if (actor.pos.y > .1 || Math.abs(actor.pos.z - fire.seatZ) < .5) placeActor(actor, fire.x + side * SEAT_SPREAD, fire.seatZ - .95, Math.PI);
      }
      fireState.offTimer = 50;
    }
    current = null;
    effects.focus(null);
  }

  return {
    action,
    use,
    update(dt, player, companion, state) {
      const { moving } = state;
      updateBox(dt, player);
      updateSpots(dt);
      updateMarks(dt);
      updateFire(dt, player);
      // 箱をのぞいている間は、箱の中の相方はそのまま。
      if (current?.id !== 'boxPeek') updatePal(dt, player, companion, state);
      if (!current) return;
      // 遊びの最中に跳んだとき（もぐらにびっくり）は、ここで着地させる。
      if (!player.onGround && !(current.id === 'box' && current.t < .5)) {
        player.vel.y -= GRAVITY * dt;
        player.pos.addScaledVector(player.vel, dt);
        if (player.pos.y <= 0) {
          player.pos.y = 0;
          player.vel.set(0, 0, 0);
          player.onGround = true;
        }
      }
      if (moving) {
        end(player, companion, current.id === 'box');
        return;
      }
      if (current.id === 'box') updateBoxPlay(dt, player, companion);
      else if (current.id === 'dig') updateDig(dt, player, companion);
      else if (current.id === 'scratch') updateScratch(dt, player, companion);
      else if (current.id === 'campfire') updateCampfire(dt, player, companion);
      else if (current.id === 'boxPeek') updateBoxPeek(dt, player, companion);
    },
    jump(player, companion) {
      if (!current) return false;
      end(player, companion, current.id === 'box');
      return true;
    },
    cancel(player, companion) {
      end(player, companion);
      palAbort(companion);
    },
    reset(player, companion) {
      end(player, companion);
      palAbort(companion);
      settleBox();
    },
    // 相方が自分から遊びにいくときの行き先（歩いている間だけ）。
    get companionGoal() { return pal?.phase === 'walk' ? pal.goal : null; },
    get pal() { return pal ? { kind: pal.kind, phase: pal.phase } : null; },
    get active() { return Boolean(current); },
    get id() { return current?.id ?? null; },
    get holdsPlayer() { return Boolean(current); },
    get holdsCompanion() { return current?.id === 'campfire' || Boolean(pal && pal.phase !== 'walk'); },
    get shaking() { return false; },
    get fireLit() { return fireState.lit; },
    get spots() { return spots; },
    get box() { return boxGroup; },
    spawnSpotAt: (x, z) => addSpot(x, z),
  };
}
