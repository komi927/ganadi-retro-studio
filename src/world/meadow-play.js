import { THREE } from '../three.js';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';
import { applyGlowBlending } from './snowfall.js?v=1';
import { FISH } from './catalog.js?v=2';
import { ISLET, PIER, POND, inPondWater, onIslet, onPier, pondLevel } from './pond.js?v=1';

const { smoothstep, euclideanModulo, clamp, lerp } = THREE.MathUtils;
const GRAVITY = 9.8;
const cel = (geometry) => ensureFlatNormalAttribute(geometry, true);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
// 桟橋の横から見るカメラで頭に隠れないよう、つれた魚は水の上、頭の右前にぶらさげる。
const SHOW_OFFSET = new THREE.Vector3(-.28, -.12, .42);
// やりとりで魚を寄せてくる先（桟橋の先の少し手前の水面）。
const REEL_TARGET = new THREE.Vector3(PIER.x - .2, .03, PIER.z1 + .55);

// 井戸のこだま。こだまは言葉のおしまいだけを返す。
const ECHO_LINES = {
  normal: ['デュ？', 'デュ…', '…デュ…'],
  happy: ['るん るん', 'るん…', '…るん…'],
  du: ['デュ…', 'デュ…', '…デュ…'],
  cry: ['デュァァァァァ', 'ァァァ…', '…ァァ…'],
  hug: ['ぎゅってして。。', '…して。。', '…して。。'],
  fierce: ['ガルルル…', 'ガルルル…！', 'ルルル…'],
};

function angleTo(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

function placeActor(actor, x, z, yaw) {
  actor.pos.set(x, 0, z);
  actor.vel.set(0, 0, 0);
  actor.onGround = true;
  if (yaw !== undefined) actor.yaw = yaw;
}

// 広場のあちこちにある、ちいさな遊び。決定ボタン（E）ひとつで始まり、歩けばいつでもやめられる。
export function createMeadowPlay({ world, effects }) {
  const { woodland } = world;
  const well = woodland.places.find((p) => p.id === 'well');
  const tent = woodland.places.find((p) => p.id === 'cushion');
  const swing = woodland.swing;
  const fx = new THREE.Group();
  fx.name = 'MeadowPlayEffects';
  world.ambientGroup.add(fx);

  let current = null;
  let lastSafe = new THREE.Vector3(0, 0, .6);
  let shake = null;
  let skateTime = 0;
  let isletVisit = false;

  // ---------- 水の輪としぶき ----------
  const ringGeometry = new THREE.RingGeometry(.82, 1, 22).rotateX(-Math.PI / 2);
  const ripples = [];
  function ripple(x, z, size = 1) {
    const material = applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#d9f3fb', opacity: .75 }));
    const ring = new THREE.Mesh(ringGeometry, material);
    ring.position.set(x, .045, z);
    fx.add(ring);
    ripples.push({ ring, age: 0, size });
  }
  const dropGeometry = new THREE.IcosahedronGeometry(.05, 0);
  const dropMaterial = applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#cdeefa', opacity: .95 }));
  const drops = [];
  function splashAt(x, z, count = 14, power = 1) {
    for (let i = 0; i < count; i++) {
      const drop = new THREE.Mesh(dropGeometry, dropMaterial);
      const a = Math.random() * Math.PI * 2, s = (.8 + Math.random() * 1.6) * power;
      drop.position.set(x, .1, z);
      fx.add(drop);
      drops.push({ drop, vel: new THREE.Vector3(Math.cos(a) * s, (2.6 + Math.random() * 2.4) * power, Math.sin(a) * s), age: 0 });
    }
    ripple(x, z, 1.4 * power);
    setTimeout(() => ripple(x, z, .9 * power), 180);
  }

  // ---------- 落ちるりんごと葉っぱ ----------
  const leafGeometry = cel(new THREE.OctahedronGeometry(.07, 0));
  const leafMaterial = createCelMaterial('#9BCB76', '#76AA59', '#557F3F');
  const fallers = [];

  // ---------- つり道具 ----------
  const bobber = new THREE.Group();
  const half = (from) => cel(new THREE.SphereGeometry(.09, 8, 4, 0, Math.PI * 2, from, Math.PI / 2));
  bobber.add(new THREE.Mesh(half(0), createCelMaterial('#F05B4E', '#D2433C', '#9E3030')));
  bobber.add(new THREE.Mesh(half(Math.PI / 2), createCelMaterial('#FFFFFF', '#E1E3EA', '#B3B6C2')));
  bobber.visible = false;
  fx.add(bobber);
  const lineGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const fishingLine = new THREE.Line(lineGeometry, new THREE.LineBasicMaterial({ color: '#F6F2E8' }));
  fishingLine.frustumCulled = false;
  fishingLine.visible = false;
  fx.add(fishingLine);
  const catchGroup = new THREE.Group();
  catchGroup.visible = false;
  fx.add(catchGroup);
  const fishBody = cel(new THREE.IcosahedronGeometry(.5, 0));
  const fishTail = cel(new THREE.ConeGeometry(.32, .45, 4).rotateX(-Math.PI / 2));
  const bootGeometry = cel(new THREE.BoxGeometry(.22, .34, .16));
  const toeGeometry = cel(new THREE.BoxGeometry(.22, .14, .2));
  const fishMaterials = new Map();
  const eyeGeometry = cel(new THREE.IcosahedronGeometry(.07, 0));
  const eyeMaterial = createCelMaterial('#2A2730', '#1C1A21', '#100F14');
  function fishMaterial(color) {
    if (!fishMaterials.has(color)) {
      const c = new THREE.Color(color);
      fishMaterials.set(color, createCelMaterial(c, c.clone().multiplyScalar(.8), c.clone().multiplyScalar(.58)));
    }
    return fishMaterials.get(color);
  }
  // 魚は頭を上にしてぶらさがる。長ぐつはそのまま。
  function hangCatch(fish, wiggle) {
    if (fish.id === 'boot') catchGroup.rotation.set(0, 0, wiggle * .4);
    else catchGroup.rotation.set(-Math.PI / 2, wiggle, 0);
  }

  function buildCatch(fish, size) {
    catchGroup.clear();
    const material = fishMaterial(fish.color);
    if (fish.id === 'boot') {
      const leg = new THREE.Mesh(bootGeometry, material);
      leg.position.y = .17;
      const toe = new THREE.Mesh(toeGeometry, material);
      toe.position.set(0, .07, .12);
      catchGroup.add(leg, toe);
      catchGroup.scale.setScalar(1);
      return;
    }
    // 小さな魚も見えるように、少し大きめに見せる。
    const length = clamp(.17 + size / 110, .22, .74);
    const body = new THREE.Mesh(fishBody, material);
    body.scale.set(.42, .62, 1);
    const tail = new THREE.Mesh(fishTail, material);
    tail.position.z = -.62;
    tail.scale.set(.25, 1, 1);
    catchGroup.add(body, tail);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeometry, eyeMaterial);
      eye.position.set(side * .19, .08, .3);
      catchGroup.add(eye);
    }
    catchGroup.scale.setScalar(length);
  }

  // ---------- 遊びの場所 ----------
  const wellCenter = new THREE.Vector3(well.x, 0, well.z);
  const tentDoor = placeDoor();
  function placeDoor() {
    const c = Math.cos(tent.yaw), s = Math.sin(tent.yaw);
    const at = (x, z) => new THREE.Vector3(tent.x + c * x + s * z, 0, tent.z - s * x + c * z);
    // テントは二匹が並んで横になれる大きさ。寝床も出てくる場所も、頭がぶつからないだけあける。
    return { front: at(0, 2.95), bedA: at(-.85, .25), bedB: at(.85, .35), outA: at(-.92, 3.05), outB: at(.94, 3.3), at };
  }
  const seatWorld = (seat, out = new THREE.Vector3()) => {
    out.set(swing.x + seat.hinge.position.x, seat.hinge.position.y, swing.z);
    out.y -= seat.rope * Math.cos(seat.angle);
    out.z -= seat.rope * Math.sin(seat.angle);
    return out;
  };

  function freeSeat(pos) {
    let best = null, bestDistance = 1.75;
    for (const seat of swing.seats) {
      if (seat.rider) continue;
      const d = Math.hypot(pos.x - seat.rest.x, pos.z - seat.rest.z);
      if (d < bestDistance) { best = seat; bestDistance = d; }
    }
    if (best) best.near = bestDistance;
    return best;
  }

  function nearTree(pos) {
    let best = null, bestDistance = 2.05;
    for (const tree of woodland.fruitTrees) {
      const d = Math.hypot(pos.x - tree.x, pos.z - tree.z);
      if (d < bestDistance + .35 * tree.scale) { best = tree; bestDistance = d; }
    }
    return best;
  }

  // 今その場で選べる遊び。near はその場所までの近さ（ほかの遊びと重なったら近い方を出す）。
  function action(player, companion) {
    if (current) return currentAction();
    if (!player.onGround || shake) return null;
    const pos = player.pos;
    if (!effects.snow && onPier(pos.x, pos.z, 0) && pos.z > PIER.z1 - 1.5) return { id: 'fish', label: '🎣 つりをする', near: 0 };
    const seat = freeSeat(pos);
    if (seat) return { id: 'swing', label: '🌳 ぶらんこに乗る', near: seat.near };
    const toWell = Math.hypot(pos.x - wellCenter.x, pos.z - wellCenter.z);
    if (toWell < 2.55) return { id: 'well', label: '🪣 井戸をのぞく', near: toWell - 1.4 };
    const tree = nearTree(pos);
    if (tree) return { id: 'tree', label: '🍎 木をゆらす', near: Math.hypot(pos.x - tree.x, pos.z - tree.z) - .9 };
    const toTent = pos.distanceTo(tentDoor.front);
    if (toTent < 1.9) return { id: 'tent', label: '⛺ テントでひと休み', near: toTent };
    return null;
  }

  function currentAction() {
    if (!current) return null;
    if (current.id === 'swing') return { id: 'jump', label: '💫 とびおりる' };
    if (current.id === 'fish') {
      const { phase } = current;
      if (phase === 'bite') return { id: 'strike', label: '❗ あわせる！', urgent: true };
      if (phase === 'wait') return { id: 'strike', label: '🎣 あわせる' };
      // やりとり：魚が止まったら巻く。あばれている間に巻くと糸が張って、切れてしまう。
      if (phase === 'fight') return current.pull
        ? { id: 'reel', label: '💦 ひいてる… まって' }
        : { id: 'reel', label: '🎣 まく！', urgent: true };
      if (phase === 'idle') return { id: 'recast', label: '🎣 もう一回なげる' };
      return null;
    }
    return null;
  }

  function say(actor, text, duration = 1.8) {
    effects.bubble(actor, text, duration);
  }

  function setLook(actor, point) {
    if (!actor) return;
    actor.lookTarget = point;
    actor.lookOwner = point ? 'play' : null;
    if (!point) actor.charmed = false;
  }

  function prepare(actor) {
    if (!actor) return;
    effects.release(actor);
    actor.cancelFidget();
    const emote = actor.emotes.find((em) => em.id === actor.activeEmote);
    // かたち（まん・もちもち・ねそべり）のままだと遊べないので、ふつうの姿に戻す。
    if (emote?.form || emote?.pose === 'sleep' || emote?.pose === 'sit') actor.setEmote('normal');
  }

  // ---------- 井戸をのぞく ----------
  function startWell(player, companion) {
    prepare(player);
    prepare(companion);
    const angle = angleTo(wellCenter, player.pos);
    // 体を石のふちに寄せて立つ。のぞくときは前足を石のふちの上にかけて、体を持ちあげる。
    const stand = 1.64;
    placeActor(player, wellCenter.x + Math.sin(angle) * stand, wellCenter.z + Math.cos(angle) * stand, angle + Math.PI);
    const lines = player.isGonyani ? ['…', '…', '…'] : (ECHO_LINES[player.activeEmote] || ECHO_LINES.normal);
    // 相方は、カメラ（のぞく側から38°回った位置）とは反対の横に立つ。のぞく子の前をふさがない。
    const side = angle - Math.PI / 2;
    const focus = {
      point: new THREE.Vector3(wellCenter.x + Math.sin(angle) * .7, 0, wellCenter.z + Math.cos(angle) * .7),
      companion: new THREE.Vector3(wellCenter.x + Math.sin(angle) * 2.6 + Math.sin(side) * 1.25, 0,
        wellCenter.z + Math.cos(angle) * 2.6 + Math.cos(side) * 1.25),
      width: 4.6, height: 3.5, centerY: 1.15,
    };
    current = { id: 'well', t: 0, lines, step: 0, echoPoint: new THREE.Vector3(wellCenter.x, 1.25, wellCenter.z), water: new THREE.Vector3(wellCenter.x, .95, wellCenter.z) };
    player.setActivity('peek', { lean: 0 });
    setLook(player, current.water);
    if (companion) setLook(companion, current.echoPoint);
    effects.focus(focus, companion ? focus.companion : null);
    effects.turnCamera(THREE.MathUtils.radToDeg(angle) + 38, 14);
  }

  function updateWell(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (player.activity?.pose === 'peek') player.activity.lean = smoothstep(c.t, 0, .4) * (1 - smoothstep(c.t, 3.7, 4.1));
    const fierce = !player.isGonyani && player.activeEmote === 'fierce';
    const beats = [
      [.55, () => { say(player, c.lines[0], 1.2); effects.sfx('emote'); }],
      [1.3, () => { effects.echo(c.echoPoint, c.lines[1], .9, 1); effects.sfx('emote', { volume: .45, pitch: .82 }); }],
      [2.05, () => { effects.echo(c.echoPoint, c.lines[2], .8, .72); effects.sfx('emote', { volume: .22, pitch: .74 }); }],
      [2.9, () => {
        if (player.isGonyani) {
          // ゴニャニは、こだまにも黙ってこちらを見るだけ。
          player.setActivity(null);
          setLook(player, null);
          player.idleGlance = 1;
          say(player, '…', 1.3);
        } else if (fierce) {
          // 自分のうなり声にびっくりして、ひっくり返りそうになる。
          player.setActivity(null);
          player.setEmote('du');
          player.vel.y = 5.2;
          player.onGround = false;
          tmp.subVectors(player.pos, wellCenter).setY(0).normalize();
          player.vel.x = tmp.x * 2.2;
          player.vel.z = tmp.z * 2.2;
          say(player, 'デュ…', 1.6);
          effects.sfx('jump');
        } else {
          say(player, 'るん るん', 1.4);
          effects.sfx('emote', { pitch: 1.2 });
        }
        if (companion) say(companion, companion.isGonyani ? '…' : 'デュ？', 1.2);
        effects.stamp('echo');
      }],
    ];
    while (c.step < beats.length && c.t >= beats[c.step][0]) beats[c.step++][1]();
    if (c.t >= 4.15) finish(player, companion);
  }

  // ---------- 木をゆらす ----------
  function startTree(player, companion) {
    prepare(player);
    const tree = nearTree(player.pos);
    const angle = angleTo(tree, player.pos);
    const reach = .95 + .35 * tree.scale;
    placeActor(player, tree.x + Math.sin(angle) * reach, tree.z + Math.cos(angle) * reach, angle + Math.PI);
    player.setActivity('push', { shove: 0 });
    const ripe = tree.apples.filter((apple) => apple.grown >= 1);
    const count = ripe.length ? Math.min(ripe.length, Math.random() < .4 ? 2 : 1) : 0;
    // 最初の一つは、たいてい頭の上に落ちてくる。
    const drops = [];
    const pool = ripe.slice().sort(() => Math.random() - .5);
    for (let i = 0; i < count; i++) drops.push({ apple: pool[i], at: .5 + i * .32, bonk: i === 0 && Math.random() < .62 });
    // りんごが当たったら、くらくらしながらカメラの方へ振り向く。
    current = { id: 'tree', t: 0, tree, drops, bonked: false, step: 0, faceYaw: angle + THREE.MathUtils.degToRad(58) };
    effects.sfx('rustle');
    // 押している横顔と、落ちてくるりんごが見える向きから。
    effects.turnCamera(THREE.MathUtils.radToDeg(angle) + 58, 12);
    effects.focus({
      point: new THREE.Vector3((tree.x + player.pos.x) / 2, 0, (tree.z + player.pos.z) / 2),
      // 相方はカメラと反対側で見守る。
      companion: new THREE.Vector3(tree.x + Math.sin(angle) * 2.9 - Math.cos(angle) * 1.4, 0, tree.z + Math.cos(angle) * 2.9 + Math.sin(angle) * 1.4),
      width: 4.4, height: 5.2, centerY: 2.0,
    }, null);
    if (!count) effects.toast('りんごが実るまで、少し待とう');
  }

  function dropApple(drop, player) {
    const { apple } = drop;
    const { tree } = current;
    apple.mesh.getWorldPosition(tmp);
    tree.pivot.remove(apple.mesh);
    fx.add(apple.mesh);
    apple.mesh.position.copy(tmp);
    apple.grown = 0;
    const target = drop.bonk ? player.getHeadCrownWorldPos(new THREE.Vector3()) : null;
    fallers.push({ mesh: apple.mesh, apple, tree, vel: new THREE.Vector3(), target, player, bonk: drop.bonk, bounced: false });
  }

  function updateTree(dt, player, companion) {
    const c = current;
    c.t += dt;
    const shove = Math.max(0, Math.sin(clamp(c.t / .34, 0, 1) * Math.PI), Math.sin(clamp((c.t - .42) / .34, 0, 1) * Math.PI));
    if (player.activity?.pose === 'push') player.activity.shove = shove;
    const sway = Math.sin(c.t * 21) * .07 * Math.exp(-c.t * 2.1) * smoothstep(c.t, .05, .25);
    c.tree.pivot.rotation.z = sway;
    c.tree.pivot.rotation.x = sway * .6;
    if (c.t > .08 && c.t < .9 && Math.random() < dt * 9) {
      const leaf = new THREE.Mesh(leafGeometry, leafMaterial);
      leaf.position.set(c.tree.x + (Math.random() - .5) * 2.6 * c.tree.scale, 2.4 * c.tree.scale, c.tree.z + (Math.random() - .5) * 2.4 * c.tree.scale);
      fx.add(leaf);
      fallers.push({ mesh: leaf, leaf: true, vel: new THREE.Vector3((Math.random() - .5) * .4, -.6, (Math.random() - .5) * .4), age: 0, spin: Math.random() * 4 });
    }
    while (c.step < c.drops.length && c.t >= c.drops[c.step].at) dropApple(c.drops[c.step++], player);
    if (c.t > 1.0 && player.activity?.pose === 'push') player.setActivity(null);
    const busy = fallers.some((f) => !f.leaf && f.tree === c.tree) || player.activity?.pose === 'bonk';
    if (c.t > 1.3 && !busy) finish(player, companion);
  }

  function landApple(f) {
    f.mesh.parent?.remove(f.mesh);
    effects.drop('apple', f.mesh.position);
    f.apple.regrow = 24 + Math.random() * 16;
    effects.stamp('apple');
  }

  function updateFallers(dt, currentPlayer) {
    for (let i = fallers.length - 1; i >= 0; i--) {
      const f = fallers[i];
      if (f.leaf) {
        f.age += dt;
        f.mesh.position.addScaledVector(f.vel, dt);
        f.mesh.position.x += Math.sin(f.age * 4 + f.spin) * .4 * dt;
        f.mesh.rotation.y += dt * f.spin;
        f.mesh.rotation.x += dt * 2;
        if (f.mesh.position.y < .05 || f.age > 4) {
          fx.remove(f.mesh);
          fallers.splice(i, 1);
        }
        continue;
      }
      f.vel.y -= GRAVITY * dt;
      if (f.target && !f.bounced) {
        // 頭の上をめがけて落ちる。
        tmp.copy(f.target).sub(f.mesh.position).setY(0);
        f.mesh.position.addScaledVector(tmp, Math.min(1, dt * 5));
      }
      f.mesh.position.addScaledVector(f.vel, dt);
      f.mesh.rotation.x += dt * 5;
      // 当てるのは、今操作しているキャラだけ（途中でキャラを替えたら当てない）。
      const player = f.player === currentPlayer ? f.player : null;
      if (f.bonk && !f.bounced && player) {
        player.getHeadCrownWorldPos(tmp2);
        if (f.mesh.position.y <= tmp2.y + .05) {
          f.bounced = true;
          effects.sfx('bonk');
          effects.sparkle(tmp2);
          f.vel.set((Math.random() - .5) * 2.2, 2.6, (Math.random() - .5) * 2.2);
          if (player.isGonyani) {
            // ゴニャニはひょいとよける。
            f.mesh.position.y = tmp2.y + .1;
            player.vel.y = 4.2;
            player.onGround = false;
            say(player, '…', 1.3);
          } else {
            player.setActivity('bonk');
            player.bonkClear = 1.75;
            if (current?.faceYaw !== undefined) player.yaw = current.faceYaw;
            say(player, 'デュ…', 1.6);
          }
        }
      }
      if (f.mesh.position.y <= .13 && f.vel.y < 0) {
        fallers.splice(i, 1);
        landApple(f);
      }
    }
  }

  function regrowApples(dt) {
    for (const tree of woodland.fruitTrees) {
      for (const apple of tree.apples) {
        if (apple.grown >= 1) continue;
        if (apple.regrow > 0) {
          apple.regrow -= dt;
          if (apple.regrow <= 0) {
            apple.mesh.parent?.remove(apple.mesh);
            tree.pivot.add(apple.mesh);
            apple.mesh.position.copy(apple.spot);
            apple.mesh.rotation.set(0, 0, 0);
            apple.mesh.scale.setScalar(.01);
            apple.grown = .01;
          }
        } else if (apple.grown > 0) {
          apple.grown = Math.min(1, apple.grown + dt / 1.6);
          apple.mesh.scale.set(apple.grown, apple.grown * 1.08, apple.grown);
        }
      }
    }
  }

  // ---------- テントでひと休み ----------
  function startTent(player, companion) {
    prepare(player);
    prepare(companion);
    current = { id: 'tent', t: 0, step: 0, after: null };
    effects.focus({
      point: tentDoor.at(0, 1.1),
      companion: tentDoor.outB.clone(),
      width: 6.2, height: 4.0, centerY: 1.3,
    }, null);
    effects.turnCamera(THREE.MathUtils.radToDeg(tent.yaw) + 18, 13);
  }

  function updateTent(dt, player, companion) {
    const c = current;
    c.t += dt;
    const beats = [
      [.45, () => {
        // 暗くなっている間にテントへ入って、横になる。ガナディは頭が奥の高いほうへ来る右の寝床。
        const bed = (actor) => actor.isGonyani ? [tentDoor.bedA, .3] : [tentDoor.bedB, .4];
        for (const actor of [player, companion]) {
          if (!actor) continue;
          const [spot, turn] = bed(actor);
          placeActor(actor, spot.x, spot.z, tent.yaw + turn);
          actor.setEmote('sleep');
        }
      }],
      [1.5, () => say(player, player.isGonyani ? '…' : 'デュ…', 1.4)],
      [3.25, () => { c.after = effects.advanceTime(); }],
      [3.65, () => {
        placeActor(player, tentDoor.outA.x, tentDoor.outA.z, tent.yaw);
        player.setEmote('normal');
        if (companion) {
          placeActor(companion, tentDoor.outB.x, tentDoor.outB.z, tent.yaw);
          companion.setEmote('normal');
        }
      }],
      [4.5, () => {
        player.playFidget('yawn');
        companion?.playFidget(companion.isGonyani ? 'groom' : 'yawn');
        effects.toast({ evening: '🌆 ひと眠りしたら、夕方になっていた', night: '🌙 ひと眠りしたら、夜になっていた' }[c.after] || '☀️ ひと眠りしたら、朝になっていた');
        effects.stamp('tentNap');
      }],
    ];
    while (c.step < beats.length && c.t >= beats[c.step][0]) beats[c.step++][1]();
    const fade = c.t < 1.1 ? smoothstep(c.t, 0, .42) * (1 - smoothstep(c.t, .55, 1.05))
      : smoothstep(c.t, 2.6, 3.2) * (1 - smoothstep(c.t, 3.7, 4.4));
    effects.setFade(fade);
    if (c.t >= 4.6) finish(player, companion);
  }

  // ---------- ぶらんこ ----------
  function mountSwing(actor, seat, delay) {
    seat.rider = actor;
    seat.amplitude = Math.max(seat.amplitude || 0, .08);
    seat.phase = seat.phase ?? 0;
    seat.delay = delay;
    actor.setActivity('swing', { tilt: 0, kick: 0 });
    seatWorld(seat, tmp);
    placeActor(actor, tmp.x, tmp.z, 0);
  }

  function startSwing(player, companion) {
    prepare(player);
    prepare(companion);
    const seat = freeSeat(player.pos);
    mountSwing(player, seat, 0);
    const other = swing.seats.find((s) => s !== seat && !s.rider);
    if (companion && other) mountSwing(companion, other, .55);
    current = { id: 'swing', t: 0, said: false, seat, other: companion && other ? other : null };
    effects.focus({
      point: new THREE.Vector3(swing.x - 2.48, 0, swing.z),
      companion: other ? other.rest.clone() : null,
      width: 6.4, height: 4.4, centerY: 1.7,
    }, null);
    // 二匹が横に並んで見えるよう、ほぼ正面から。こぐ向きが分かるように少しだけ斜めにする。
    effects.turnCamera(344, 11);
    effects.sfx('swing');
    effects.stamp('swing');
  }

  const NATURAL = Math.sqrt(GRAVITY / 2.42);
  function updateSeats(dt) {
    for (const seat of swing.seats) {
      const riding = Boolean(seat.rider);
      seat.phase = (seat.phase || 0) + dt * NATURAL;
      if (riding) {
        if (seat.delay > 0) seat.delay -= dt;
        else seat.amplitude = Math.min(.74, (seat.amplitude || 0) + dt * .16);
      } else {
        seat.amplitude = Math.max(0, (seat.amplitude || 0) - dt * .07);
      }
      const previous = seat.angle;
      seat.angle = (seat.amplitude || 0) * Math.sin(seat.phase);
      seat.speed = dt > 0 ? (seat.angle - previous) / dt : 0;
      seat.hinge.rotation.x = seat.angle;
      if (riding) {
        const actor = seat.rider;
        seatWorld(seat, tmp);
        actor.pos.set(tmp.x, tmp.y + .02, tmp.z);
        actor.vel.set(0, 0, 0);
        actor.onGround = true;
        actor.yaw = 0;
        if (actor.activity?.pose === 'swing') {
          actor.activity.tilt = seat.angle * .6;
          actor.activity.kick = clamp(Math.cos(seat.phase) * 1.2, 0, 1);
        }
        if (Math.abs(seat.speed) > .7 && Math.abs(seat.angle) < .1 && Math.random() < dt * 2) effects.sfx('swing', { volume: .7 });
      }
    }
  }

  function leaveSeat(actor, launch) {
    const seat = swing.seats.find((s) => s.rider === actor);
    if (!seat) return;
    seat.rider = null;
    actor.setActivity(null);
    seatWorld(seat, tmp);
    if (launch) {
      // こいでいる勢いのまま前へ飛び出す。
      const swingSpeed = -seat.speed * seat.rope;
      const forward = swingSpeed * Math.cos(seat.angle);
      actor.pos.set(tmp.x, Math.max(.3, tmp.y - .2), tmp.z);
      actor.vel.set(0, 4.2 + Math.max(0, swingSpeed * Math.sin(seat.angle)) * .8, clamp(forward * .85, -5.5, 5.5));
      actor.onGround = false;
      actor.yaw = forward >= 0 ? 0 : Math.PI;
      return Math.abs(forward);
    }
    placeActor(actor, tmp.x, seat.rest.z + .95, 0);
    return 0;
  }

  function updateSwing(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (!c.said && c.t > 3.4) {
      c.said = true;
      say(player, player.isGonyani ? '…' : 'るん るん', 1.6);
      if (c.other && companion) setTimeout(() => current?.id === 'swing' && say(companion, companion.isGonyani ? '…' : 'るん るん', 1.4), 700);
    }
  }

  function jumpOffSwing(player, companion) {
    const speed = leaveSeat(player, true);
    effects.sfx('jump');
    if (speed > 1.8) {
      effects.stamp('swingJump');
      if (!player.isGonyani) say(player, 'るん るん', 1.2);
    }
    if (companion) leaveSeat(companion, false);
    end(player, companion);
  }

  // ---------- つり ----------
  function startFish(player, companion) {
    prepare(player);
    prepare(companion);
    placeActor(player, PIER.x - .24, PIER.z1 - .34, 0);
    player.setActivity('fish', { tug: 0 });
    player.setRod(true);
    if (companion) {
      // 桟橋はせまいので、相方は一歩うしろに座って見ている。
      placeActor(companion, PIER.x + .18, PIER.z1 - 1.92, -.12);
      companion.setEmote('sit');
    }
    current = { id: 'fish', phase: 'cast', t: 0, landing: new THREE.Vector3(), nibbles: [], biteAt: 0, fish: null, size: 0 };
    effects.focus({
      point: new THREE.Vector3(PIER.x - .2, 0, PIER.z1 + .9),
      companion: companion ? companion.pos.clone() : null,
      width: 5.2, height: 3.5, centerY: .85,
    }, null);
    // 桟橋の横から。座った背中と、さお・浮きが一度に見える。
    effects.turnCamera(236, 16);
    cast(player);
  }

  function cast(player) {
    const c = current;
    c.phase = 'cast';
    c.t = 0;
    c.landing.set(PIER.x - .15 + (Math.random() - .5) * .8, .03, PIER.z1 + 1.75 + Math.random() * .7);
    // 雨の日は魚がよく動いて、早くかかる。
    c.biteAt = effects.rain ? 1.5 + Math.random() * 2.8 : 2.4 + Math.random() * 4.2;
    c.nibbles = [];
    for (let k = 0; k < 3; k++) if (Math.random() < .65) c.nibbles.push(.8 + Math.random() * (c.biteAt - 1.2));
    c.fish = null;
    player.activity.tug = 0;
    setLook(player, c.landing);
    catchGroup.visible = false;
    bobber.visible = true;
    fishingLine.visible = true;
    effects.sfx('swing', { volume: .6, pitch: 1.4 });
  }

  function pickFish() {
    const evening = effects.evening;
    const rain = effects.rain;
    // 夕方はナマズと金色のコイ、雨の日はナマズとコイがよくつれる。
    const weights = FISH.map((fish) => fish.weight
      * (evening && (fish.id === 'catfish' || fish.id === 'goldenKoi') ? 2 : 1)
      * (rain ? ({ catfish: 2.5, koi: 1.4, boot: .6 })[fish.id] ?? 1 : 1));
    let pick = Math.random() * weights.reduce((a, b) => a + b, 0);
    const fish = FISH.find((_, i) => (pick -= weights[i]) <= 0) || FISH[0];
    const size = fish.max ? Math.round((fish.min + (fish.max - fish.min) * Math.pow(Math.random(), 1.35)) * (fish.max < 10 ? 10 : 1)) / (fish.max < 10 ? 10 : 1) : 0;
    return { fish, size };
  }

  // ---------- やりとり ----------
  // 魚は「あばれる」と「ひと休み」をくり返す。ひと休みの間に巻くと寄ってきて、
  // あばれている間に巻くと糸が張る。張りすぎると切れる。大きい魚ほど何度も巻く。
  let fightsSeen = 0;
  function startFight(player) {
    const c = current;
    const boot = c.fish.id === 'boot';
    const big = c.fish.max ? clamp((c.size - 3) / 70, 0, 1) : 0;
    c.phase = 'fight';
    c.t = 0;
    c.need = boot ? 2 : Math.round(2 + big * 4);
    c.reels = 0;
    c.tension = 0;
    c.strength = boot ? 0 : .45 + big * .75;
    c.pull = !boot;
    c.stateLeft = boot ? 99 : .5 + Math.random() * .35;
    c.idle = 0;
    c.from = c.landing.clone();
    c.fishPos = c.landing.clone();
    bobber.visible = true;
    say(player, player.isGonyani ? '…！' : '！', .9);
    // はじめの数回は、やり方を教える。
    if (fightsSeen++ < 2 && !boot) effects.toast('魚があばれている間はまって、止まったら「まく！」');
  }

  function reelPress(player, companion) {
    const c = current;
    if (c.phase !== 'fight') return;
    if (c.pull) {
      c.tension += .42;
      player.activity.tug = 1;
      effects.sfx('kick', { volume: .45, pitch: .65 });
      if (c.tension >= 1) snapLine(player);
      return;
    }
    c.reels++;
    c.idle = 0;
    c.tension = Math.min(.9, c.tension + .1);
    player.activity.tug = .95;
    effects.sfx('pop', { volume: .55, pitch: 1 + c.reels * .06 });
    ripple(c.fishPos.x, c.fishPos.z, .4);
    if (c.reels >= c.need) landFish(player, companion);
  }

  function snapLine(player) {
    const c = current;
    c.phase = 'idle';
    c.t = 0;
    bobber.visible = false;
    fishingLine.visible = false;
    player.activity.tug = 0;
    splashAt(c.fishPos.x, c.fishPos.z, 8, .5);
    ripple(c.fishPos.x, c.fishPos.z, .8);
    say(player, player.isGonyani ? '…' : 'デュァ…', 1.4);
    effects.toast('糸が切れた… あばれている間は、まってから巻こう');
    effects.sfx('miss');
  }

  function escapeFish(player) {
    const c = current;
    c.phase = 'idle';
    c.t = 0;
    bobber.visible = false;
    fishingLine.visible = false;
    player.activity.tug = 0;
    ripple(c.fishPos.x, c.fishPos.z, .8);
    say(player, player.isGonyani ? '…' : 'デュ…', 1.4);
    effects.toast('にげられた…');
    effects.sfx('miss');
  }

  function landFish(player, companion) {
    const c = current;
    // 魚が水から跳ね上がって、さおの先へ。
    c.phase = 'reel';
    c.t = 0;
    c.landing.copy(c.fishPos);
    effects.sfx('splash', { volume: .6 });
  }

  function updateFight(dt, player) {
    const c = current;
    c.stateLeft -= dt;
    c.tension = Math.max(0, c.tension - dt * .45);
    if (c.stateLeft <= 0) {
      c.pull = !c.pull && c.fish.id !== 'boot';
      // 大きい魚ほど長くあばれ、ひと休みは短い。
      c.stateLeft = c.pull
        ? (.55 + Math.random() * .55) * (1 + c.strength * .5)
        : (.7 + Math.random() * .5) * (1 - c.strength * .2);
      if (c.pull) {
        splashAt(c.fishPos.x, c.fishPos.z, 5, .4);
        effects.sfx('plop', { volume: .5 });
      }
    }
    if (!c.pull) c.idle += dt;
    // 巻いた分だけ桟橋へ寄ってくる。あばれている間は左右に走る。
    c.fishPos.lerpVectors(c.from, REEL_TARGET, c.reels / c.need * .85);
    if (c.pull) c.fishPos.x += Math.sin(c.t * 6.5) * .3 * c.strength;
    bobber.position.copy(c.fishPos);
    bobber.position.y = c.fishPos.y - (c.pull ? .12 : .05) + Math.sin(c.t * (c.pull ? 28 : 5)) * (c.pull ? .02 : .006);
    if (c.pull && Math.random() < dt * 5) ripple(c.fishPos.x, c.fishPos.z, .32);
    player.activity.tug = c.pull ? .55 + .18 * Math.sin(c.t * 24) : Math.max(.35, player.activity.tug - dt * 2.5);
    // 長いあいだ巻かないと、魚はにげていく。
    if (c.idle > 4.5 || c.t > 16) escapeFish(player);
  }

  function strike(player, companion) {
    const c = current;
    if (c.phase === 'bite') {
      const { fish, size } = pickFish();
      c.fish = fish;
      c.size = size;
      buildCatch(fish, size);
      startFight(player);
      effects.sfx('kick');
    } else if (c.phase === 'wait') {
      // 早すぎると、魚は逃げてしまう。
      c.phase = 'idle';
      c.t = 0;
      bobber.visible = false;
      fishingLine.visible = false;
      ripple(c.landing.x, c.landing.z, .5);
      say(player, player.isGonyani ? '…' : 'デュ…', 1.3);
      effects.toast('あわせるのが早すぎた…');
      effects.sfx('miss');
    }
  }

  function updateFish(dt, player, companion) {
    const c = current;
    c.t += dt;
    player.getRodTip(tmp);
    if (c.phase === 'cast') {
      const k = clamp(c.t / .7, 0, 1);
      bobber.position.lerpVectors(tmp, c.landing, k);
      bobber.position.y = lerp(tmp.y, c.landing.y, k) + Math.sin(k * Math.PI) * 1.1;
      if (k >= 1) {
        c.phase = 'wait';
        c.t = 0;
        ripple(c.landing.x, c.landing.z, .7);
        effects.sfx('plop', { volume: .7 });
      }
    } else if (c.phase === 'wait') {
      let dip = 0;
      for (const at of c.nibbles) {
        const d = c.t - at;
        if (d > 0 && d < .3) {
          dip = Math.max(dip, Math.sin(d / .3 * Math.PI) * .045);
          if (d < dt) { ripple(c.landing.x, c.landing.z, .35); effects.sfx('plop', { volume: .25, pitch: 1.3 }); }
        }
      }
      bobber.position.copy(c.landing);
      bobber.position.y = c.landing.y - dip + Math.sin(c.t * 2.2) * .008;
      if (c.t >= c.biteAt) {
        c.phase = 'bite';
        c.t = 0;
        ripple(c.landing.x, c.landing.z, 1);
        splashAt(c.landing.x, c.landing.z, 6, .45);
        effects.sfx('plop');
        say(player, '！', .9);
      }
    } else if (c.phase === 'bite') {
      bobber.position.copy(c.landing);
      bobber.position.y = c.landing.y - .11 + Math.sin(c.t * 30) * .015;
      player.activity.tug = .35 + .15 * Math.sin(c.t * 24);
      if (c.t > .95) {
        // あわせそこねて、逃げられた。
        c.phase = 'idle';
        c.t = 0;
        bobber.visible = false;
        fishingLine.visible = false;
        player.activity.tug = 0;
        ripple(c.landing.x, c.landing.z, .8);
        say(player, player.isGonyani ? '…' : 'デュ…', 1.4);
        effects.toast('にげられた…');
        effects.sfx('miss');
      }
    } else if (c.phase === 'fight') {
      updateFight(dt, player);
    } else if (c.phase === 'reel') {
      const k = clamp(c.t / .85, 0, 1);
      player.activity.tug = 1 - k * .4;
      bobber.visible = false;
      catchGroup.visible = true;
      // 魚が水から跳ね上がって、さおの先にぶらさがる（カメラ側の頭の横で見せる）。
      tmp.add(SHOW_OFFSET);
      catchGroup.position.lerpVectors(c.landing, tmp, smoothstep(k, 0, 1));
      catchGroup.position.y += Math.sin(k * Math.PI) * .9;
      hangCatch(c.fish, Math.sin(c.t * 20) * .5);
      if (c.t < dt * 1.5) splashAt(c.landing.x, c.landing.z, 12, .7);
      if (k >= 1) {
        c.phase = 'show';
        c.t = 0;
        const result = effects.caught(c.fish, c.size);
        const boot = c.fish.id === 'boot';
        // さおを置いて立ちあがり、カメラの方を向いて両手で見せる。
        player.setRod(false);
        fishingLine.visible = false;
        player.setActivity('showFish', { boot });
        const cam = effects.camera.position;
        c.sitYaw = player.yaw;
        c.showYaw = Math.atan2(cam.x - player.pos.x, cam.z - player.pos.z);
        effects.sfx(boot ? 'miss' : 'catch');
        if (c.fish.id === 'goldenKoi') effects.sparkle(catchGroup.position);
        say(player, boot ? (player.isGonyani ? '…' : 'デュ…') : (player.isGonyani ? '…！' : 'るん るん'), 1.8);
        if (companion) {
          // ゴニャニの相方は、つれた魚から目を離さない。
          setLook(companion, catchGroup.position);
          if (!boot) setTimeout(() => current?.id === 'fish' && say(companion, companion.isGonyani ? '…' : 'るん るん', 1.5), 500);
        }
        if (!boot) effects.stamp('fishing');
        if (result?.best) effects.toast(`${c.fish.name}、いちばん大きい記録！`);
      }
    } else if (c.phase === 'show') {
      // 向きをカメラの方へ回して、両手で胸の前に持つ。魚は横向きで、しっぽを少しふる。
      const turn = smoothstep(c.t, 0, .35) * (1 - smoothstep(c.t, 2.4, 2.75));
      player.yaw = c.sitYaw + (THREE.MathUtils.euclideanModulo(c.showYaw - c.sitYaw + Math.PI, Math.PI * 2) - Math.PI) * turn;
      player.getPawsWorldPos(tmp);
      tmp.x += Math.sin(player.yaw) * .2;
      tmp.z += Math.cos(player.yaw) * .2;
      tmp.y += c.fish.id === 'boot' ? -.05 : .06;
      catchGroup.position.copy(tmp);
      if (c.fish.id === 'boot') catchGroup.rotation.set(0, player.yaw + Math.PI / 2, Math.sin(c.t * 3) * .08);
      else catchGroup.rotation.set(0, player.yaw + Math.PI / 2, Math.sin(c.t * 14) * .18 * Math.max(0, 1 - c.t / 1.6));
      if (c.t > 2.75) {
        // また座って、さおを持つ。
        c.phase = 'idle';
        c.t = 0;
        catchGroup.visible = false;
        player.yaw = c.sitYaw;
        player.setActivity('fish', { tug: 0 });
        player.setRod(true);
        setLook(companion, null);
      }
    } else if (c.phase === 'idle') {
      player.activity.tug = 0;
    }
    if (fishingLine.visible) {
      player.getRodTip(tmp);
      const end = c.phase === 'reel' || c.phase === 'show' ? catchGroup.position : bobber.position;
      const positions = lineGeometry.attributes.position;
      positions.setXYZ(0, tmp.x, tmp.y, tmp.z);
      positions.setXYZ(1, end.x, end.y + .06, end.z);
      positions.needsUpdate = true;
    }
  }

  function stopFishing(player, companion) {
    bobber.visible = false;
    fishingLine.visible = false;
    catchGroup.visible = false;
    player.setRod(false);
    if (companion?.activeEmote === 'sit') companion.setEmote('normal');
    setLook(companion, null);
  }

  // ---------- 池に落ちる・飛び石・氷 ----------
  function updatePond(dt, player, staged, moving) {
    if (shake) {
      shake.t += dt;
      if (shake.t > 1.2) {
        player.setActivity(null);
        shake = null;
      }
      return;
    }
    const pos = player.pos;
    const level = pondLevel(pos.x, pos.z);
    if (effects.snow) {
      // 凍った池の上では、つるつるすべる。
      const onIce = level < 1 && player.onGround;
      player.onIce = onIce;
      // 走っていても、手を離してすべっていても「すべった」に数える。
      if (onIce && (moving || Math.hypot(player.vel.x, player.vel.z) > 1.2)) {
        skateTime += dt;
        if (skateTime > 1.2) effects.stamp('skate');
      } else if (!onIce) {
        skateTime = 0;
      }
      return;
    }
    player.onIce = false;
    if (staged || !player.onGround || pos.y > .02) return;
    if (inPondWater(pos.x, pos.z)) {
      splashAt(pos.x, pos.z, 18, 1);
      effects.sfx('splash');
      placeActor(player, lastSafe.x, lastSafe.z);
      player.setActivity('shake');
      shake = { t: 0 };
      say(player, player.isGonyani ? '…' : 'デュ…', 1.5);
      effects.stamp('splash');
      return;
    }
    if (level >= 1.02 || onPier(pos.x, pos.z, 0) || onIslet(pos.x, pos.z, 0)) lastSafe.copy(pos);
    if (onIslet(pos.x, pos.z, 0)) {
      if (!isletVisit) {
        isletVisit = true;
        if (effects.stamp('stones')) say(player, player.isGonyani ? '…' : 'るん るん', 1.4);
      }
    } else if (level >= 1.02) {
      isletVisit = false;
    }
  }

  // ---------- はじまりとおわり ----------
  function use(player, companion) {
    const act = action(player, companion);
    if (!act) return;
    if (act.id === 'well') startWell(player, companion);
    else if (act.id === 'tree') startTree(player, companion);
    else if (act.id === 'tent') startTent(player, companion);
    else if (act.id === 'swing') startSwing(player, companion);
    else if (act.id === 'fish') startFish(player, companion);
    else if (act.id === 'jump') jumpOffSwing(player, companion);
    else if (act.id === 'strike') strike(player, companion);
    else if (act.id === 'recast') cast(player);
    else if (act.id === 'reel') reelPress(player, companion);
  }

  function finish(player, companion) {
    end(player, companion);
  }

  function end(player, companion) {
    if (!current) return;
    const id = current.id;
    if (id === 'well') {
      if (player.activity?.pose === 'peek') player.setActivity(null);
      setLook(player, null);
      setLook(companion, null);
      setTimeout(() => { player.idleGlance = 0; }, 900);
    } else if (id === 'tree') {
      if (player.activity?.pose === 'push') player.setActivity(null);
      current.tree.pivot.rotation.set(0, 0, 0);
    } else if (id === 'tent') {
      effects.setFade(0);
      if (player.activeEmote === 'sleep') {
        placeActor(player, tentDoor.outA.x, tentDoor.outA.z, tent.yaw);
        player.setEmote('normal');
      }
      if (companion?.activeEmote === 'sleep') {
        placeActor(companion, tentDoor.outB.x, tentDoor.outB.z, tent.yaw);
        companion.setEmote('normal');
      }
    } else if (id === 'swing') {
      leaveSeat(player, false);
      if (companion) leaveSeat(companion, false);
    } else if (id === 'fish') {
      if (player.activity?.pose === 'fish') player.setActivity(null);
      stopFishing(player, companion);
    }
    current = null;
    effects.focus(null, null);
  }

  return {
    action,
    use,
    // 毎フレーム呼ぶ。moving は移動操作が入っているかどうか。
    update(dt, player, companion, { moving, staged }) {
      regrowApples(dt);
      updateSeats(dt);
      updateFallers(dt, player);
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.age += dt;
        const k = r.age / .95;
        r.ring.scale.setScalar(.12 + k * 1.2 * r.size);
        r.ring.material.opacity = .75 * (1 - k);
        if (k >= 1) {
          fx.remove(r.ring);
          r.ring.material.dispose();
          ripples.splice(i, 1);
        }
      }
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.age += dt;
        d.vel.y -= GRAVITY * dt;
        d.drop.position.addScaledVector(d.vel, dt);
        if (d.drop.position.y < 0 || d.age > 1.2) {
          fx.remove(d.drop);
          drops.splice(i, 1);
        }
      }
      if (player.bonkClear > 0) {
        player.bonkClear -= dt;
        if (player.bonkClear <= 0 && player.activity?.pose === 'bonk') {
          player.setActivity(null);
          if (!player.isGonyani) say(player, 'るん るん', 1.3);
        }
      }
      updatePond(dt, player, staged || Boolean(current), moving);
      if (!current) return;
      // 遊びの最中に跳んだとき（うなり声にびっくり、りんごをよける）は、ここで着地させる。
      if (!player.onGround && current.id !== 'swing') {
        player.vel.y -= 22 * dt;
        player.pos.addScaledVector(player.vel, dt);
        if (player.pos.y <= 0) {
          player.pos.y = 0;
          player.vel.set(0, 0, 0);
          player.onGround = true;
        }
      }
      // 歩き出したら、遊びをやめる（ぶらんこは降りる）。
      if (moving && current.id !== 'tent') {
        end(player, companion);
        return;
      }
      if (current.id === 'well') updateWell(dt, player, companion);
      else if (current.id === 'tree') updateTree(dt, player, companion);
      else if (current.id === 'tent') updateTent(dt, player, companion);
      else if (current.id === 'swing') updateSwing(dt, player, companion);
      else if (current.id === 'fish') updateFish(dt, player, companion);
    },
    jump(player, companion) {
      if (current?.id === 'swing') {
        jumpOffSwing(player, companion);
        return true;
      }
      if (current && current.id !== 'tent') {
        end(player, companion);
        return false;
      }
      return Boolean(current);
    },
    cancel(player, companion) {
      end(player, companion);
      if (shake) {
        player.setActivity(null);
        shake = null;
      }
    },
    get active() { return Boolean(current); },
    get id() { return current?.id ?? null; },
    get holdsPlayer() { return Boolean(current) || Boolean(shake); },
    // 井戸と木は相方が自分で歩いて寄る。テント・ぶらんこ・つりは遊びの側で座らせる。
    get holdsCompanion() { return Boolean(current) && ['tent', 'swing', 'fish'].includes(current.id); },
    get shaking() { return Boolean(shake); },
    // かくれんぼ中などに、ぶらんこや池の状態を片づける。
    reset(player, companion) {
      this.cancel(player, companion);
      lastSafe.copy(player.pos);
    },
  };
}
