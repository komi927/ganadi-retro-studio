import { THREE } from '../three.js';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';
import { applyGlowBlending } from './snowfall.js?v=1';
import { createFishing } from './fishing.js?v=4';
import { ISLET, PIER, POND, inPondWater, onIslet, onPier, pondLevel } from './pond.js?v=1';

const { smoothstep, euclideanModulo, clamp, lerp } = THREE.MathUtils;
const GRAVITY = 9.8;
const cel = (geometry) => ensureFlatNormalAttribute(geometry, true);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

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

  // ---------- つり（fishing.js） ----------
  const fishing = createFishing({ fx, effects, ripple, splashAt, say, setLook, prepare, placeActor });

  // ---------- 落ちるりんごと葉っぱ ----------
  const leafGeometry = cel(new THREE.OctahedronGeometry(.07, 0));
  const leafMaterial = createCelMaterial('#9BCB76', '#76AA59', '#557F3F');
  const fallers = [];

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
    const fish = fishing.offer(player);
    if (fish) return fish;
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
    // つりは、押している間の状態で動かす（fishing.js）。
    if (current.id === 'fish') return fishing.action();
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
        effects.toast({
          evening: '🌆 ひと眠りしたら、夕方になっていた', night: '🌙 ひと眠りしたら、夜になっていた',
          dawn: '🌅 ひと眠りしたら、明け方になっていた。花畑に朝つゆが光っているかも',
        }[c.after] || '☀️ ひと眠りしたら、朝になっていた');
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
    else if (act.id === 'fish') {
      fishing.start(player, companion);
      current = { id: 'fish' };
    } else if (act.id === 'jump') jumpOffSwing(player, companion);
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
      fishing.stop(player, companion);
    }
    current = null;
    effects.focus(null, null);
  }

  return {
    action,
    use,
    // 毎フレーム呼ぶ。moving は移動操作が入っているかどうか。
    update(dt, player, companion, state) {
      const { moving, staged } = state;
      fishing.ambient(dt);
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
      // つりは、投げる前と待っている間だけ、歩き出すとやめる（fishing.js が決める）。
      if (current.id === 'fish') {
        if (fishing.update(dt, player, companion, state) === 'end') end(player, companion);
        return;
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
    },
    jump(player, companion) {
      if (current?.id === 'swing') {
        jumpOffSwing(player, companion);
        return true;
      }
      // つりのやりとりの最中は、ジャンプしてもやめない。
      if (current?.id === 'fish' && !fishing.canQuit()) return true;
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
    get fishing() { return fishing; },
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
