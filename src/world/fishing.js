// 池のつり。
// 1) 魚影をねらう：池には魚の影が泳いでいる。アクションボタンを押している間、落とす場所が手前と奥を
//    行き来する（左右の入力で向きも変えられる）。離したところに投げる。影の少し前に落とすと「ナイスキャスト」。
// 2) 浮きを読む：「つんつん」はがまん、「ずぼっ」と沈んだらあわせる。ボタンの色や文字では知らせない。
// 3) やりとり：押している間は巻いて糸が張り、離すとゆるむ（fishing-rules.js）。
// 雪の日は、凍った池の穴から糸をたらす。つれる魚は、時間帯と天気で変わる。
import { THREE } from '../three.js';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';
import { applyGlowBlending } from './snowfall.js?v=1';
import { FISH, fishWeight } from './catalog.js?v=5';
import { STYLES, startFight, stepFight, zoneOf } from './fishing-rules.js?v=1';
import { ISLET, PIER, onPier, pondLevel } from './pond.js?v=1';

const { smoothstep, clamp, lerp, euclideanModulo } = THREE.MathUtils;
const cel = (geometry) => ensureFlatNormalAttribute(geometry, true);
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const turnTo = (from, to) => euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;

// 座る場所・投げる起点・投げられる範囲。
const SEAT = { x: PIER.x - .24, z: PIER.z1 - .34 };
const TIP = new THREE.Vector3(PIER.x - .2, .03, PIER.z1 + .2);
const CAST = { min: 1.15, max: 4.3, period: 2.3, fan: .75 };
const ICE_HOLE = new THREE.Vector3(PIER.x - .2, .03, PIER.z1 + 1.15);
// 魚が泳いでいる深さ（投げる起点からの距離）。
const BANDS = { near: [.9, 1.9], mid: [1.9, 3], far: [3, 4.4] };
// 桟橋の横から見るカメラで頭に隠れないよう、つれた魚は水の上、頭の右前にぶらさげる。
const SHOW_OFFSET = new THREE.Vector3(-.28, -.12, .42);
// やりとりで魚を寄せてくる先（桟橋の先の少し手前の水面）。
const REEL_TARGET = new THREE.Vector3(PIER.x - .2, .03, PIER.z1 + .55);
const LINE_POINTS = 12;
const LINE_COLORS = { slack: '#A9D2FF', safe: '#F6F2E8', sweet: '#FFE27A', danger: '#FF8A73' };

function swimmable(x, z) {
  if (pondLevel(x, z) > .8) return false;
  if (Math.hypot(x - ISLET.x, z - ISLET.z) < ISLET.r + .6) return false;
  return !(Math.abs(x - PIER.x) < PIER.hw + .35 && z < PIER.z1 + .3);
}

const bearingFromTip = (x, z) => Math.atan2(x - TIP.x, z - TIP.z);

export function createFishing({ fx, effects, ripple, splashAt, say, setLook, prepare, placeActor }) {
  // ---------- 道具 ----------
  const bobber = new THREE.Group();
  const half = (from) => cel(new THREE.SphereGeometry(.09, 8, 4, 0, Math.PI * 2, from, Math.PI / 2));
  bobber.add(new THREE.Mesh(half(0), createCelMaterial('#F05B4E', '#D2433C', '#9E3030')));
  bobber.add(new THREE.Mesh(half(Math.PI / 2), createCelMaterial('#FFFFFF', '#E1E3EA', '#B3B6C2')));
  // 夕方と夜は、浮きの先が光る（電気うき）。
  const bobberLight = new THREE.Mesh(new THREE.IcosahedronGeometry(.045, 0),
    applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FFE27A', opacity: .95 })));
  bobberLight.position.y = .11;
  bobber.add(bobberLight);
  bobber.visible = false;
  fx.add(bobber);

  const linePositions = new Float32Array(LINE_POINTS * 3);
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMaterial = new THREE.LineBasicMaterial({ color: LINE_COLORS.safe });
  const fishingLine = new THREE.Line(lineGeometry, lineMaterial);
  fishingLine.frustumCulled = false;
  fishingLine.visible = false;
  fx.add(fishingLine);

  // 投げる先の目じるし（輪と、点々）。
  const marker = new THREE.Group();
  const markerRing = new THREE.Mesh(new THREE.RingGeometry(.15, .21, 20).rotateX(-Math.PI / 2),
    applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FFF4C2', opacity: .85 })));
  marker.add(markerRing);
  const dotGeometry = new THREE.CircleGeometry(.035, 8).rotateX(-Math.PI / 2);
  const dotMaterial = applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FFF4C2', opacity: .6 }));
  const markerDots = [];
  for (let i = 0; i < 5; i++) {
    const dot = new THREE.Mesh(dotGeometry, dotMaterial);
    fx.add(dot);
    markerDots.push(dot);
    dot.visible = false;
  }
  marker.visible = false;
  fx.add(marker);

  // 氷の穴（雪の日）。
  const iceHole = new THREE.Group();
  const holeWater = new THREE.Mesh(new THREE.CircleGeometry(.36, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#2F5D78' }));
  holeWater.position.y = .012;
  const holeRim = new THREE.Mesh(new THREE.RingGeometry(.34, .5, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#F4F8FC' }));
  holeRim.position.y = .016;
  iceHole.add(holeWater, holeRim);
  iceHole.position.set(ICE_HOLE.x, 0, ICE_HOLE.z);
  iceHole.visible = false;
  fx.add(iceHole);

  // あばれる前の泡。
  const bubbleGeometry = new THREE.IcosahedronGeometry(.055, 0);
  const bubbleMaterial = applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#E6F7FF', opacity: .9 }));
  const bubbles = [];
  function bubbleUp(x, z, count = 4) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(bubbleGeometry, bubbleMaterial);
      mesh.position.set(x + rand(-.14, .14), .02, z + rand(-.14, .14));
      mesh.scale.setScalar(rand(.6, 1.3));
      mesh.visible = false;
      fx.add(mesh);
      bubbles.push({ mesh, age: -i * .07, rise: rand(.25, .45) });
    }
  }

  // ---------- つれた魚 ----------
  const catchGroup = new THREE.Group();
  catchGroup.visible = false;
  fx.add(catchGroup);
  const fishBody = cel(new THREE.IcosahedronGeometry(.5, 0));
  const fishTail = cel(new THREE.ConeGeometry(.32, .45, 4).rotateX(-Math.PI / 2));
  const bootGeometry = cel(new THREE.BoxGeometry(.22, .34, .16));
  const toeGeometry = cel(new THREE.BoxGeometry(.22, .14, .2));
  const ball = cel(new THREE.IcosahedronGeometry(.5, 0));
  const shellGeometry = cel(new THREE.SphereGeometry(.5, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2));
  const eyeGeometry = cel(new THREE.IcosahedronGeometry(.07, 0));
  const materials = new Map();
  function material(color) {
    if (!materials.has(color)) {
      const c = new THREE.Color(color);
      materials.set(color, createCelMaterial(c, c.clone().multiplyScalar(.8), c.clone().multiplyScalar(.58)));
    }
    return materials.get(color);
  }
  function part(geometry, color, [x, y, z], [sx, sy, sz] = [1, 1, 1]) {
    const mesh = new THREE.Mesh(geometry, material(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    return mesh;
  }
  function eyes(group, x, y, z) {
    for (const side of [-1, 1]) group.add(part(eyeGeometry, '#2A2730', [side * x, y, z]));
  }
  // 魚は頭が +z。ぶらさげるときは頭を上にする。
  function fishModel(fish, size) {
    const group = new THREE.Group();
    const c = fish.color;
    if (fish.id === 'boot') {
      group.add(part(bootGeometry, c, [0, .17, 0]), part(toeGeometry, c, [0, .07, .12]));
      group.userData.length = 1;
      return group;
    }
    if (fish.id === 'crayfish') {
      group.add(part(ball, c, [0, 0, 0], [.34, .26, .62]), part(fishTail, c, [0, 0, -.42], [.5, .4, .7]));
      for (const side of [-1, 1]) {
        group.add(part(ball, c, [side * .32, 0, .42], [.18, .12, .26]));
        group.add(part(ball, c, [side * .22, 0, .26], [.06, .06, .2]));
      }
      eyes(group, .1, .1, .3);
    } else if (fish.id === 'turtle') {
      group.add(part(shellGeometry, c, [0, 0, 0], [.62, .5, .74]), part(ball, '#D9CC8C', [0, -.02, 0], [.58, .1, .7]));
      group.add(part(ball, '#9CBF7C', [0, .02, .46], [.2, .18, .22]));
      for (const [x, z] of [[-.3, .26], [.3, .26], [-.3, -.26], [.3, -.26]]) group.add(part(ball, '#9CBF7C', [x, -.02, z], [.13, .08, .16]));
      eyes(group, .07, .08, .55);
    } else {
      const long = fish.id === 'eel';
      group.add(part(fishBody, c, [0, 0, 0], long ? [.22, .3, 1.7] : [.42, .62, 1]));
      group.add(part(fishTail, c, [0, 0, long ? -.92 : -.62], long ? [.18, .7, .6] : [.25, 1, 1]));
      if (fish.id === 'catfish') {
        for (const side of [-1, 1]) group.add(part(ball, c, [side * .2, -.08, .48], [.03, .03, .36]));
      }
      eyes(group, long ? .1 : .19, .08, long ? .7 : .3);
    }
    // 小さな魚も見えるように、少し大きめに見せる。
    group.userData.length = fish.id === 'turtle' || fish.id === 'crayfish'
      ? clamp(.2 + size / 70, .26, .5) : clamp(.17 + size / 110, .22, fish.id === 'eel' ? .58 : .74);
    return group;
  }
  function buildCatch(fish, size, count = 1) {
    catchGroup.clear();
    for (let i = 0; i < count; i++) {
      const model = fishModel(fish, size);
      const length = model.userData.length;
      model.scale.setScalar(length);
      // ワカサギが二ひきのときは、ならべて下げる。
      if (count > 1) model.position.x = (i - .5) * .16;
      catchGroup.add(model);
    }
  }
  function hangCatch(fish, wiggle) {
    if (fish.id === 'boot') catchGroup.rotation.set(0, 0, wiggle * .4);
    else catchGroup.rotation.set(-Math.PI / 2, wiggle, 0);
  }

  // ---------- 水面の魚影 ----------
  const circle = new THREE.CircleGeometry(.5, 14).rotateX(-Math.PI / 2);
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, .5, 0, -1, -.5, 0, -1]), 3));
  const shadows = [];
  let respawn = 0;
  let filled = false;
  let lastScene = '';
  let dryCasts = 0;

  function shadowShape(fish, L, mat) {
    const group = new THREE.Group();
    const add = (geometry, x, z, sx, sz, m = mat) => {
      const mesh = new THREE.Mesh(geometry, m);
      mesh.position.set(x, 0, z);
      mesh.scale.set(sx, 1, sz);
      group.add(mesh);
      return mesh;
    };
    const parts = { tail: null, segs: [] };
    switch (fish.shape) {
      case 'long':
        for (let i = 0; i < 7; i++) {
          const r = L * (.15 - i * .014);
          parts.segs.push(add(circle, 0, L * (.42 - i * .14), r * 2, r * 2.6));
        }
        break;
      case 'round':
        add(circle, 0, 0, L * .78, L * .86);
        add(circle, 0, L * .5, L * .24, L * .24);
        for (const [x, z] of [[-.4, .28], [.4, .28], [-.4, -.28], [.4, -.28]]) add(circle, x * L, z * L, L * .16, L * .16);
        break;
      case 'claw':
        add(circle, 0, 0, L * .36, L * .72);
        add(circle, -L * .22, L * .48, L * .2, L * .26);
        add(circle, L * .22, L * .48, L * .2, L * .26);
        parts.tail = add(tri, 0, -L * .3, L * .36, L * .26);
        break;
      case 'still':
        add(circle, 0, 0, .3, .62);
        add(circle, .08, .24, .3, .3);
        break;
      case 'whisker':
        add(circle, 0, 0, L * .46, L);
        add(circle, 0, L * .3, L * .5, L * .34);
        add(circle, -L * .2, L * .55, L * .04, L * .36);
        add(circle, L * .2, L * .55, L * .04, L * .36);
        parts.tail = add(tri, 0, -L * .45, L * .34, L * .36);
        break;
      default:
        add(circle, 0, 0, L * .42, L);
        parts.tail = add(tri, 0, -L * .45, L * .32, L * .36);
        break;
    }
    return { group, parts };
  }

  function makeShadow(fish, size, band) {
    const L = fish.shape === 'still' ? .7 : fish.shape === 'long' ? clamp(.5 + size / 60, .7, 1.7) : clamp(.24 + size / 52, .28, 1.5);
    const mat = new THREE.MeshBasicMaterial({
      color: fish.shadow || '#13323F', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const { group, parts } = shadowShape(fish, L, mat);
    let glow = null;
    if (fish.glow) {
      glow = new THREE.Mesh(circle, applyGlowBlending(new THREE.MeshBasicMaterial({ color: fish.glow, opacity: 0 })));
      glow.scale.set(L * .75, 1, L * 1.25);
      glow.position.y = -.002;
      group.add(glow);
    }
    group.position.y = .016;
    fx.add(group);
    const start = pickGoal(band);
    const shadow = {
      fish, size, band, L, style: STYLES[fish.style], group, mat, glow, parts,
      pos: new THREE.Vector3(start.x, 0, start.z), heading: Math.random() * Math.PI * 2,
      speed: 0, goal: pickGoal(band), goalTimer: rand(3, 6), state: 'swim', alpha: 0,
      life: rand(32, 62), t: Math.random() * 10, rippleIn: rand(1, 4), flee: 0, fleeFrom: new THREE.Vector3(),
    };
    shadows.push(shadow);
    return shadow;
  }

  function pickGoal(band) {
    const [r0, r1] = BANDS[band] || BANDS.mid;
    for (let i = 0; i < 14; i++) {
      const inFan = Math.random() < .72;
      const a = inFan ? rand(-CAST.fan, CAST.fan) : rand(-1.5, 1.5);
      const r = rand(r0, r1);
      const x = TIP.x + Math.sin(a) * r, z = TIP.z + Math.cos(a) * r;
      if (swimmable(x, z)) return new THREE.Vector3(x, 0, z);
    }
    return new THREE.Vector3(TIP.x, 0, TIP.z + 2.4);
  }

  function removeShadow(shadow) {
    const i = shadows.indexOf(shadow);
    if (i >= 0) shadows.splice(i, 1);
    fx.remove(shadow.group);
    shadow.mat.dispose();
    shadow.glow?.material.dispose();
  }

  function conditions() {
    return { phase: effects.phase, rain: effects.rain, rainbow: effects.rainbow, ice: false };
  }

  // 魚影を一つ出す。手前・まん中・奥に、それぞれ影がいるようにする。
  function spawnShadow() {
    const counts = { near: 0, mid: 0, far: 0 };
    for (const s of shadows) if (s.state !== 'fade') counts[s.band]++;
    const want = { near: 2, mid: 1, far: 1 };
    let band = Object.keys(want).find((b) => counts[b] < want[b]);
    if (!band) band = ['near', 'mid', 'far'][Math.floor(Math.random() * 3)];
    const cond = conditions();
    const tutorial = effects.fishTotal() === 0;
    let options = FISH.filter((f) => f.band === band).map((f) => [f, fishWeight(f, cond)]).filter(([, w]) => w > 0);
    // まだ一匹もつっていないうちは、手前にメダカ、まん中にフナがいて、つりやすい。
    if (tutorial && band !== 'far') options = options.filter(([f]) => f.id === (band === 'near' ? 'medaka' : 'funa'));
    // まだつれていない魚がいるのに、しばらく出会えないときは、少しずつ出やすくする。
    const boost = 1 + .35 * Math.max(0, dryCasts - 5);
    options = options.map(([f, w]) => [f, w * (effects.fishCount(f.id) ? 1 : boost)]);
    const total = options.reduce((sum, [, w]) => sum + w, 0);
    if (!total) return null;
    let roll = Math.random() * total;
    const fish = (options.find(([, w]) => (roll -= w) <= 0) || options[0])[0];
    return makeShadow(fish, sizeOf(fish), band);
  }

  function sizeOf(fish) {
    if (!fish.max) return 0;
    const raw = fish.min + (fish.max - fish.min) * Math.pow(Math.random(), 1.35);
    return fish.max < 10 ? Math.round(raw * 10) / 10 : Math.round(raw);
  }

  function shadowTail(shadow, out) {
    return out.set(shadow.pos.x - Math.sin(shadow.heading) * shadow.L * .5, 0, shadow.pos.z - Math.cos(shadow.heading) * shadow.L * .5);
  }

  function updateShadows(dt) {
    const frozen = effects.snow;
    const night = effects.night;
    // 時間帯や天気が変わったら、いまの魚は少しずつ入れかわる（夜の魚が出てくる）。
    const scene = `${effects.phase}/${effects.rain ? 'rain' : effects.rainbow ? 'bow' : 'sun'}`;
    if (scene !== lastScene) {
      if (lastScene) for (const s of shadows) if (s.state === 'swim') s.life = Math.min(s.life, rand(1, 9));
      lastScene = scene;
    }
    const wanted = frozen ? 0 : (night || effects.rain ? 5 : 4);
    let alive = shadows.filter((s) => s.state !== 'fade').length;
    respawn -= dt;
    // はじめは、池にもう魚がいる。そのあとは、いなくなった分だけ ゆっくり出てくる。
    if (!filled && wanted) {
      filled = true;
      while (alive < wanted && spawnShadow()) {
        shadows[shadows.length - 1].alpha = .8;
        alive++;
      }
    } else if (alive < wanted && respawn <= 0) {
      spawnShadow();
      respawn = rand(1.5, 4);
    }
    for (const s of [...shadows]) {
      s.t += dt;
      if (s.state !== 'hooked' && s.state !== 'approach' && s.state !== 'nibble') s.life -= dt;
      if (frozen || (s.life <= 0 && s.state === 'swim')) s.state = 'fade';
      const goalAlpha = s.state === 'fade' ? 0 : 1;
      s.alpha += (goalAlpha - s.alpha) * Math.min(1, dt * (s.state === 'fade' ? 1.4 : .9));
      if (s.state === 'fade' && s.alpha < .02) {
        removeShadow(s);
        continue;
      }
      const style = s.style;
      let target = null, speed = .32 * style.speed + .12;
      if (s.state === 'swim') {
        s.goalTimer -= dt;
        if (s.goalTimer <= 0 || s.pos.distanceTo(s.goal) < .3) {
          s.goal = pickGoal(s.band);
          s.goalTimer = rand(3.5, 7);
        }
        target = s.goal;
        // 目的地が近いと、ゆっくりになる。
        speed *= clamp(s.pos.distanceTo(s.goal) / .8, .25, 1);
      } else if (s.state === 'flee') {
        s.flee -= dt;
        tmp.subVectors(s.pos, s.fleeFrom).setY(0).normalize().multiplyScalar(2).add(s.pos);
        target = tmp;
        speed = 1.6;
        if (s.flee <= 0) {
          s.state = 'swim';
          s.goal = pickGoal(s.band);
        }
      } else if (s.state === 'approach') {
        target = s.approach;
        // 遠くからは急いで、近づいたらそっと。
        const far = s.pos.distanceTo(s.approach);
        speed = (.35 * style.speed + .15) * (far > 1.5 ? 2.2 : 1) * clamp(far / .5, .3, 1);
        if (s.pos.distanceTo(s.approach) < .06) s.state = 'nibble';
      }
      if (target && s.state !== 'nibble' && s.state !== 'hooked') {
        const want = Math.atan2(target.x - s.pos.x, target.z - s.pos.z);
        s.heading += clamp(turnTo(s.heading, want), -2.4 * dt, 2.4 * dt);
        s.speed += (speed - s.speed) * Math.min(1, dt * 3);
        const nx = s.pos.x + Math.sin(s.heading) * s.speed * dt;
        const nz = s.pos.z + Math.cos(s.heading) * s.speed * dt;
        if (swimmable(nx, nz) || s.state === 'approach') {
          s.pos.x = nx;
          s.pos.z = nz;
        } else {
          s.goal = pickGoal(s.band);
          s.heading += Math.PI * .6;
        }
      } else if (s.state === 'nibble' && style.id !== 'deadweight') {
        // 浮きの方を向いて、つつくたびに少し前へ。
        const want = Math.atan2(bobber.position.x - s.pos.x, bobber.position.z - s.pos.z);
        s.heading += clamp(turnTo(s.heading, want), -4 * dt, 4 * dt);
      }
      // しっぽをふる。小さい魚ほどせわしない。
      const wag = Math.sin(s.t * (s.L < .5 ? 11 : 6) * (s.state === 'flee' ? 1.8 : 1));
      if (s.parts.tail) s.parts.tail.rotation.y = wag * .42;
      for (const [i, seg] of s.parts.segs.entries()) seg.position.x = Math.sin(s.t * 5 - i * .9) * s.L * .07 * (i / 6);
      const lunge = s.state === 'nibble' ? (s.lunge || 0) : 0;
      s.group.position.set(s.pos.x + Math.sin(s.heading) * lunge, .016, s.pos.z + Math.cos(s.heading) * lunge);
      s.group.rotation.y = s.heading;
      s.mat.opacity = (night ? .44 : .34) * s.alpha;
      if (s.glow) s.glow.material.opacity = (.2 + .1 * Math.sin(s.t * 2.4)) * s.alpha * (s.fish.glowAmp ?? 1);
      // 夜は暗い水でも見えるように、しっぽのあとに うすい輪が立つ。
      s.rippleIn -= dt;
      if (s.rippleIn <= 0 && s.alpha > .5 && s.state !== 'hooked') {
        s.rippleIn = night ? rand(1.1, 1.9) : rand(3, 5.5);
        shadowTail(s, tmp2);
        ripple(tmp2.x, tmp2.z, clamp(s.L * .5, .18, .5));
      }
    }
  }

  function startle(shadow, from) {
    if (!shadow) return;
    shadow.state = 'flee';
    shadow.flee = 1.3;
    shadow.fleeFrom.copy(from);
  }

  // ---------- いまのつり ----------
  let current = null;
  let wasHeld = false;
  let failures = 0;
  const guide = { hooks: 0, fights: 0, startle: 0, early: 0, miss: 0, snap: 0, slack: 0, charges: 0, nice: 0 };
  const anchor = new THREE.Vector3();

  function tip(player, out = tmp) {
    player.getRodTip(out);
    return out;
  }

  function offer(player) {
    const pos = player.pos;
    if (!onPier(pos.x, pos.z, 0) || pos.z <= PIER.z1 - 1.5) return null;
    return { id: 'fish', label: effects.snow ? '🎣 氷の穴でつる' : '🎣 つりをする', near: 0 };
  }

  function start(player, companion) {
    prepare(player);
    prepare(companion);
    placeActor(player, SEAT.x, SEAT.z, 0);
    player.setActivity('fish', { tug: 0 });
    player.setRod(true);
    if (companion) {
      // 桟橋はせまいので、相方は一歩うしろに座って見ている。
      placeActor(companion, PIER.x + .18, PIER.z1 - 1.92, -.12);
      companion.setEmote('sit');
    }
    const ice = effects.snow;
    current = { phase: 'ready', t: 0, ice, armed: false, quit: 0, landing: new THREE.Vector3(), aim: 0, dist: CAST.min };
    iceHole.visible = ice;
    frame('aim');
    wasHeld = true;
  }

  // カメラ：ねらう間は池が広く見えるように、かかったら横から寄る。
  function frame(kind) {
    if (!current) return;
    current.view = kind;
    if (kind === 'aim' && !current.ice) {
      effects.focus({ point: new THREE.Vector3(TIP.x - .3, 0, TIP.z + 1.2), companion: null, width: 7.4, height: 4.6, centerY: .5 }, null);
      effects.turnCamera(214, 24);
    } else {
      effects.focus({ point: new THREE.Vector3(PIER.x - .2, 0, PIER.z1 + .9), companion: null, width: 5.2, height: 3.5, centerY: .85 }, null);
      effects.turnCamera(232, 17);
    }
  }

  // label はふつうの決定ボタン用の文。short と how は、つりの丸いボタン用（how が小さく上、short が大きく下）。
  function action() {
    const c = current;
    if (!c) return null;
    switch (c.phase) {
      case 'ready':
        return c.ice
          ? { id: 'cast', label: '🎣 おして 糸をたらす', how: 'おして', short: 'たらす', hold: true }
          : { id: 'cast', label: '🎣 ながおしで なげる', how: 'ながおしで', short: 'なげる', hold: true };
      case 'charge': return { id: 'cast', label: '🎣 はなして なげる', how: 'はなすと', short: 'なげる', hold: true };
      case 'wait':
      case 'bite':
        // 沈んでも文字は変えない（浮きを見てあわせる）。
        return { id: 'strike', label: c.waitLabel, how: c.waitHow, short: 'あわせる', hold: true };
      case 'fight': {
        const f = c.fight;
        const rough = f.state === 'run' || f.state === 'jump' || f.state === 'telegraph';
        return c.teach && rough
          ? { id: 'reel', label: '🌊 いまは はなして', how: 'いまは', short: 'はなす', wave: true, hold: true }
          : { id: 'reel', label: '🎣 ながおしで まく', how: 'ながおしで', short: 'まく', hold: true };
      }
      default: return { id: 'wait', label: '🎣 …', how: '', short: '…', hold: true };
    }
  }

  function setPhase(phase) {
    current.phase = phase;
    current.t = 0;
  }

  function toReady(delay = 0) {
    const c = current;
    setPhase('after');
    c.afterLeft = delay;
    bobber.visible = false;
    fishingLine.visible = false;
    marker.visible = false;
    for (const dot of markerDots) dot.visible = false;
    effects.fishGauge(null);
  }

  // ---------- 投げる ----------
  function beginCharge(player) {
    const c = current;
    setPhase('charge');
    c.chargeT = Math.random() * .3;
    // いちばん正面に近い影へ、ゆるく向ける。
    let best = null, bestA = CAST.fan + .1;
    for (const s of shadows) {
      if (s.state !== 'swim' || s.alpha < .5) continue;
      const a = Math.abs(bearingFromTip(s.pos.x, s.pos.z));
      if (a < bestA) { best = s; bestA = a; }
    }
    c.aim = best ? clamp(bearingFromTip(best.pos.x, best.pos.z), -CAST.fan, CAST.fan) : 0;
    c.steered = false;
    marker.visible = true;
    player.activity.tug = .2;
    if (guide.charges++ < 2) effects.toast('輪が金色になる「魚影の少し前」で はなそう（左右で向きを変えられる）');
  }

  function updateCharge(dt, player, state) {
    const c = current;
    c.chargeT += dt;
    const k = .5 - .5 * Math.cos((c.chargeT / CAST.period) * Math.PI * 2);
    c.dist = CAST.min + (CAST.max - CAST.min) * k;
    // 左右の入力で向きを変える（画面の右へ倒すと、画面の右へ）。
    const steer = state.steer || 0;
    if (Math.abs(steer) > .15) {
      const yaw = THREE.MathUtils.degToRad(effects.view.yawDeg);
      const right = Math.cos(yaw) * Math.cos(c.aim) + Math.sin(yaw) * Math.sin(c.aim);
      c.aim = clamp(c.aim + steer * Math.sign(right || 1) * 1.1 * dt, -CAST.fan, CAST.fan);
      c.steered = true;
    }
    // 向きの近くに影がいれば、すこし吸いよせる。
    let pull = null, pullD = c.steered ? .14 : .4;
    for (const s of shadows) {
      if (s.state !== 'swim' || s.alpha < .5) continue;
      const d = Math.abs(turnTo(c.aim, bearingFromTip(s.pos.x, s.pos.z)));
      if (d < pullD) { pull = s; pullD = d; }
    }
    // 自分で向きを変えている間は、吸いよせない。
    if (pull && Math.abs(steer) <= .15) c.aim += clamp(turnTo(c.aim, bearingFromTip(pull.pos.x, pull.pos.z)), -.8 * dt, .8 * dt);
    c.aim = clamp(c.aim, -CAST.fan, CAST.fan);
    let x = TIP.x + Math.sin(c.aim) * c.dist, z = TIP.z + Math.cos(c.aim) * c.dist;
    // 岸より向こうへは落とせない。
    for (let i = 0; i < 12 && pondLevel(x, z) > .86; i++) {
      c.dist -= .12;
      x = TIP.x + Math.sin(c.aim) * c.dist;
      z = TIP.z + Math.cos(c.aim) * c.dist;
    }
    marker.position.set(x, .04, z);
    markerRing.rotation.y += dt * 1.5;
    // ねらいの手がかり：影の少し前なら金色、影の真上（驚かせてしまう）なら赤っぽく。
    const hint = castHint(x, z);
    markerRing.material.color.set(hint === 'nice' ? '#FFD45C' : hint === 'startle' ? '#FF9A8A' : '#FFF4C2');
    markerRing.scale.setScalar((hint === 'nice' ? 1.18 : 1) + .08 * Math.sin(c.chargeT * 9));
    for (const [i, dot] of markerDots.entries()) {
      const f = (i + 1) / (markerDots.length + 1);
      dot.visible = true;
      dot.position.set(lerp(TIP.x, x, f), .035, lerp(TIP.z, z, f));
    }
    player.yaw += (c.aim * .55 - player.yaw) * Math.min(1, dt * 6);
    player.activity.tug = .2 + .25 * k;
  }

  // いまの目じるしの場所が、いちばん近い影から見てどうか（judgeCast と同じ決まり）。
  function castHint(x, z) {
    let best = null, bestD = Infinity;
    for (const s of shadows) {
      if (s.state !== 'swim' || s.alpha < .4) continue;
      const d = Math.hypot(s.pos.x - x, s.pos.z - z);
      if (s.style.id === 'deadweight' && d > 1.2) continue;
      if (d < bestD) { best = s; bestD = d; }
    }
    if (!best || best.style.id === 'deadweight') return null;
    if (bestD < .28 + best.L * .22) return 'startle';
    const ahead = (x - best.pos.x) * Math.sin(best.heading) + (z - best.pos.z) * Math.cos(best.heading);
    return bestD < 1.5 && ahead > .3 ? 'nice' : null;
  }

  function release(player) {
    const c = current;
    c.landing.set(marker.position.x, .03, marker.position.z);
    judgeCast();
    dryCasts++;
    marker.visible = false;
    for (const dot of markerDots) dot.visible = false;
    setPhase('cast');
    bobber.visible = true;
    fishingLine.visible = true;
    catchGroup.visible = false;
    effects.sfx('swing', { volume: .6, pitch: 1.4 });
    setLook(player, c.landing);
  }

  // 氷の穴へ糸をたらす。
  function drop(player) {
    const c = current;
    c.landing.copy(ICE_HOLE);
    c.judge = null;
    setPhase('cast');
    bobber.visible = true;
    fishingLine.visible = true;
    catchGroup.visible = false;
    effects.sfx('swing', { volume: .4, pitch: 1.7 });
    setLook(player, c.landing);
  }

  function pickIceFish() {
    const options = FISH.map((f) => [f, fishWeight(f, { ice: true })]).filter(([, w]) => w > 0);
    let roll = Math.random() * options.reduce((sum, [, w]) => sum + w, 0);
    return (options.find(([, w]) => (roll -= w) <= 0) || options[0])[0];
  }

  // 離した瞬間に、ねらった影との位置で決める（飛んでいる間に魚が動いても、ねらいどおりになる）。
  function judgeCast() {
    const c = current;
    c.judge = null;
    let best = null, bestD = Infinity;
    for (const s of shadows) {
      if (s.state !== 'swim' || s.alpha < .4) continue;
      const d = Math.hypot(s.pos.x - c.landing.x, s.pos.z - c.landing.z);
      // 長ぐつは泳がない。浮きがすぐ近くに落ちたときだけ、糸にひっかかる。
      if (s.style.id === 'deadweight' && d > 1.2) continue;
      if (d < bestD) { best = s; bestD = d; }
    }
    if (!best) return;
    const ahead = (c.landing.x - best.pos.x) * Math.sin(best.heading) + (c.landing.z - best.pos.z) * Math.cos(best.heading);
    const boot = best.style.id === 'deadweight';
    c.judge = { shadow: best, d: bestD, ahead, startle: !boot && bestD < .28 + best.L * .22 };
    // 投げた先の魚は、落ちてくるのを待っている（泳ぎを止める。寄ってくる間に消えない）。
    if (!c.judge.startle && bestD < 4.6) {
      best.speed *= .3;
      best.life = Math.max(best.life, 12);
    }
  }

  // 落ちたところを見て、魚の動きを決める。
  function landed(player, companion) {
    const c = current;
    ripple(c.landing.x, c.landing.z, .7);
    effects.sfx('plop', { volume: .7 });
    c.nice = false;
    c.target = null;
    // 魚が浮きのところまで来てから、つんつんが始まる（氷の穴は、すぐ下にいる）。
    c.arrived = true;
    c.since = c.ice ? -rand(.4, 1.2) : 0;
    if (c.ice) {
      const fish = pickIceFish();
      c.fish = fish;
      c.size = sizeOf(fish);
    } else {
      const judge = c.judge;
      const best = judge && judge.shadow.state === 'swim' && shadows.includes(judge.shadow) ? judge.shadow : null;
      const bestD = best ? judge.d : Infinity;
      if (best && judge.startle) {
        // 真上に落とすと、びっくりして逃げる。
        startle(best, c.landing);
        say(player, player.isGonyani ? '…' : 'デュ…', 1.2);
        if (guide.startle++ < 3) effects.toast('びくっ！ 魚影の少し前に落としてみよう');
        effects.sfx('miss', { volume: .5 });
        c.lastFail = 'startle';
        toReady(.5);
        return;
      }
      if (!best || bestD > 4.6) {
        // 近くに影がいない。しばらく待っても、何も来ない。
        c.fish = null;
        c.empty = true;
      } else {
        const boot = best.style.id === 'deadweight';
        c.nice = !boot && bestD < 1.5 && judge.ahead > .3;
        c.target = best;
        c.fish = best.fish;
        c.size = best.size;
        if (boot) {
          // 長ぐつは動かない。浮きのそばで、そのまま。
          best.state = 'nibble';
        } else {
          best.state = 'approach';
          c.arrived = false;
          c.approachLeft = 9;
        }
        // 浮きの手前（影の側）で止まって、つつく。
        tmp.subVectors(best.pos, c.landing).setY(0).normalize().multiplyScalar(.3 + best.L * .35);
        best.approach = c.landing.clone().add(tmp);
        if (c.nice) {
          ripple(c.landing.x, c.landing.z, .35);
          effects.sparkle?.(tmp2.set(c.landing.x, .8, c.landing.z));
          effects.sfx('pop', { volume: .4, pitch: 1.5 });
          if (!guide.nice++) effects.toast('✨ ナイスキャスト！ 魚影の少し前は、すぐに食いつく');
        }
      }
    }
    setPhase('wait');
    c.empty = !c.fish;
    c.waitLabel = guide.hooks < 3 ? '🎣 しずんだら あわせる' : '🎣 あわせる';
    c.waitHow = guide.hooks < 3 ? 'しずんだら' : '';
    if (!c.fish) {
      c.biteAt = Infinity;
      c.giveUp = 6;
      c.nibbles = [];
      return;
    }
    const style = STYLES[c.fish.style];
    // 夕方・明け方・雨の日は、魚がよく食う。
    const lively = effects.phase === 'evening' || effects.phase === 'dawn' || effects.rain;
    const pace = (lively ? .75 : 1) * (c.nice ? .7 : 1);
    let at = rand(.2, .5) * pace;
    c.nibbles = [];
    for (let i = 0, n = randInt(style.nibbles); i < n; i++) {
      at += rand(...style.gap) * pace;
      c.nibbles.push(at);
    }
    c.biteAt = at + rand(.35, .7) * pace;
    if (companion) setLook(companion, bobber.position);
  }

  // ---------- 食いつき ----------
  function strikeEarly(player) {
    const c = current;
    startle(c.target, c.landing);
    ripple(c.landing.x, c.landing.z, .5);
    say(player, player.isGonyani ? '…' : 'デュ…', 1.3);
    if (guide.early++ < 3) effects.toast('つんつんは がまん… ずぼっと沈んでから');
    effects.sfx('miss');
    c.lastFail = 'early';
    failures++;
    toReady(.4);
  }

  function hook(player) {
    const c = current;
    const style = STYLES[c.fish.style];
    guide.hooks++;
    const kind = failures >= 2;
    c.fight = startFight(style, {
      size: c.size, min: c.fish.min, max: c.fish.max, nice: c.nice, kind,
      tutorial: effects.fishTotal() === 0, noJump: c.ice,
    });
    c.from = c.landing.clone();
    c.lateral = 0;
    c.tick = 0;
    c.teach = guide.fights++ < 3;
    if (c.target) c.target.state = 'hooked';
    setPhase('fight');
    frame('fight');
    effects.sfx('kick');
    say(player, player.isGonyani ? '…！' : '！', .9);
    if (c.teach && guide.fights === 1) effects.toast('ながおしで巻く。あばれたら はなして、ちょうどいい張りを保とう');
  }

  function lost(player, companion, why) {
    const c = current;
    const big = c.fish && c.fish.max >= 30;
    effects.fishGauge(null);
    fishingLine.visible = false;
    bobber.visible = false;
    if (c.target) {
      c.target.state = 'swim';
      startle(c.target, c.from || c.landing);
      c.target.pos.copy(bobber.position).setY(0);
    }
    splashAt(bobber.position.x, bobber.position.z, why === 'snap' ? 8 : 4, .5);
    if (why === 'snap') {
      effects.sfx('snap');
      // ガナディはしりもち、ゴニャニは耳をふせて水面をじっと見る。
      player.activity.fall = 1;
      say(player, player.isGonyani ? '…' : (big ? 'デュァァァァァ' : 'デュ…'), 1.6);
      effects.toast(guide.snap++ < 3 ? 'ぷつん！ あばれている間は はなしてみよう' : (big ? 'ぷつん！ 大きな影だったのに…' : 'ぷつん！'));
    } else {
      effects.sfx('miss');
      say(player, player.isGonyani ? '…' : 'デュ…', 1.4);
      effects.toast(why === 'slack' ? (guide.slack++ < 3 ? 'するり… ときどき押して、糸をはろう' : 'するり…') : 'にげられた…');
    }
    if (companion) setLook(companion, null);
    c.lastFail = why;
    failures++;
    toReady(why === 'snap' ? 1.3 : .6);
  }

  // ---------- やりとり ----------
  function updateFight(dt, player, companion, held) {
    const c = current;
    const f = c.fight;
    stepFight(f, held, dt);
    for (const ev of f.events) {
      if (ev === 'telegraph') {
        // あばれる前の合図：泡がぶくぶく、小さな音。
        bubbleUp(bobber.position.x, bobber.position.z, 6);
        effects.sfx('plop', { volume: .3, pitch: 1.6 });
        setTimeout(() => current === c && c.phase === 'fight' && effects.sfx('plop', { volume: .24, pitch: 1.8 }), 140);
      }
      else if (ev === 'run') {
        splashAt(bobber.position.x, bobber.position.z, 5, .4);
        effects.sfx('plop', { volume: .5 });
      } else if (ev === 'jump') {
        splashAt(bobber.position.x, bobber.position.z, 9, .6);
        effects.sfx('splash', { volume: .5 });
        buildCatch(c.fish, c.size);
        c.jumpFrom = bobber.position.clone();
      } else if (ev === 'splashdown') {
        splashAt(bobber.position.x, bobber.position.z, 10, .65);
        effects.sfx('splash', { volume: .6 });
        catchGroup.visible = false;
      }
    }
    // 巻いた分だけ桟橋へ寄る。横に走る魚は、浮きが水面を横へすべる。
    const runSide = f.state === 'run' ? (f.style.side ? 1.1 : .28) * f.runDir : 0;
    c.lateral += (runSide - c.lateral) * Math.min(1, dt * (f.state === 'run' ? 1.6 : 1));
    const to = c.ice ? c.from : REEL_TARGET;
    tmp.lerpVectors(c.from, to, f.progress);
    if (!c.ice) {
      tmp.x += c.lateral;
      if (f.state === 'run' && !f.style.side) tmp.x += Math.sin(f.t * 6.5) * .25;
      // 岸や小島に入りこまないように。
      for (let i = 0; i < 6 && pondLevel(tmp.x, tmp.z) > .86; i++) tmp.x += (TIP.x - tmp.x) * .3;
      const toIslet = Math.hypot(tmp.x - ISLET.x, tmp.z - ISLET.z);
      if (toIslet < ISLET.r + .35) {
        const k = (ISLET.r + .35) / Math.max(.01, toIslet);
        tmp.x = ISLET.x + (tmp.x - ISLET.x) * k;
        tmp.z = ISLET.z + (tmp.z - ISLET.z) * k;
      }
    }
    const pulling = f.state === 'run';
    bobber.position.set(tmp.x, .03 - (pulling ? .12 : f.state === 'telegraph' ? .07 : .05)
      + Math.sin(f.t * (pulling ? 28 : f.state === 'telegraph' ? 40 : 5)) * (pulling ? .02 : f.state === 'telegraph' ? .012 : .006), tmp.z);
    if (pulling && Math.random() < dt * 5) ripple(bobber.position.x, bobber.position.z, .32);
    // はねている間は、魚が水から跳び上がる。
    if (f.state === 'jump' && c.jumpFrom) {
      const k = clamp(1 - f.stateLeft / .75, 0, 1);
      bobber.visible = false;
      catchGroup.visible = true;
      catchGroup.position.set(bobber.position.x, .1 + Math.sin(k * Math.PI) * 1.05, bobber.position.z);
      catchGroup.rotation.set(-Math.PI / 2 + (k - .5) * 2.2, f.t * 2, Math.sin(f.t * 22) * .4);
    } else {
      bobber.visible = true;
    }
    // 魚の影も、浮きの下についてくる。
    if (c.target) {
      c.target.pos.set(bobber.position.x, 0, bobber.position.z);
      const want = f.state === 'run' ? (c.lateral > 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(TIP.x - c.target.pos.x, TIP.z - c.target.pos.z) + Math.PI;
      c.target.heading += clamp(turnTo(c.target.heading, want), -3 * dt, 3 * dt);
      c.target.alpha = f.state === 'jump' ? 0 : 1;
    }
    // さおのしなり・ふんばり。
    const zone = zoneOf(f.tension);
    player.activity.tug = clamp(.2 + f.tension * .8 + (pulling ? .08 * Math.sin(f.t * 24) : 0), 0, 1);
    player.activity.pull = f.tension;
    // 巻く音。ちょうどいい張りで巻いていると、だんだん高くなる。
    if (held && f.state !== 'jump') {
      c.tick -= dt;
      if (c.tick <= 0) {
        c.tick = zone === 'sweet' ? .13 : .17;
        effects.sfx('reel', { volume: .5, pitch: .85 + f.progress * .6 + (zone === 'sweet' ? .12 : 0) });
      }
    }
    // 張りのメーター（キャラと浮きの間）。
    tip(player, anchor).lerp(bobber.position, .45);
    anchor.y += .55;
    effects.fishGauge({
      tension: f.tension, progress: f.progress, zone, warn: f.snap > 0 || f.slack > 1.1,
      rough: f.state === 'telegraph' || f.state === 'run' || f.state === 'jump',
    }, anchor);
    if (f.result === 'land') land(player, companion);
    else if (f.result === 'snap') lost(player, companion, 'snap');
    else if (f.result === 'escape') lost(player, companion, f.slack >= 2.2 ? 'slack' : 'escape');
  }

  function land(player) {
    const c = current;
    const f = c.fight;
    failures = 0;
    effects.fishGauge(null);
    c.perfect = f.perfect;
    // きれいに つりあげると、少し大きく育っていた。
    if (c.perfect && c.fish.max) {
      const grown = c.size * rand(1.08, 1.15);
      c.size = c.fish.max < 10 ? Math.round(grown * 10) / 10 : Math.round(grown);
    }
    c.count = c.ice && c.fish.id === 'wakasagi' && Math.random() < .25 ? 2 : 1;
    if (c.target) {
      removeShadow(c.target);
      c.target = null;
    }
    buildCatch(c.fish, c.size, c.count);
    c.landing.copy(bobber.position);
    setPhase('reel');
    effects.sfx('splash', { volume: .6 });
    // 新しい種類がつれたら、出会えなかった回数を数えなおす。
    if (!effects.fishCount(c.fish.id)) dryCasts = 0;
  }

  // ---------- 毎フレーム ----------
  function update(dt, player, companion, state) {
    const c = current;
    if (!c) return null;
    const held = Boolean(state.held);
    if (!held) c.armed = true;
    // 押した瞬間（短いタップは pressed で届く）。つりを始めたときのボタンは、一度離すまで数えない。
    const down = c.armed && ((held && !wasHeld) || Boolean(state.pressed));
    const up = !held && wasHeld;
    wasHeld = held;
    c.t += dt;
    // 雪がふりだした・やんだら、つりはおしまい（池が凍る・とける）。
    if (c.ice !== Boolean(effects.snow)) return 'end';
    // 投げる前と、待っている間だけ、歩き出すとやめる。やりとりの最中は、うっかり触れてもやめない。
    const calm = c.phase === 'ready' || c.phase === 'wait' || c.phase === 'after';
    if (calm && (state.push || 0) >= .5) {
      c.quit += dt;
      if (c.quit >= .25) return 'end';
    } else {
      c.quit = 0;
    }
    if (player.activity?.pose === 'fish') {
      const a = player.activity;
      a.fall = Math.max(0, (a.fall || 0) - dt * .8);
      a.perk = Math.max(0, (a.perk || 0) - dt * 1.5);
      if (c.phase !== 'fight') a.pull = Math.max(0, (a.pull || 0) - dt * 2);
    }
    switch (c.phase) {
      case 'ready':
        player.activity.tug = 0;
        player.yaw += (0 - player.yaw) * Math.min(1, dt * 4);
        if (down) {
          if (c.ice) drop(player);
          else beginCharge(player);
        }
        break;
      case 'charge':
        updateCharge(dt, player, state);
        if (up || !held) release(player);
        break;
      case 'cast': {
        tip(player);
        const k = clamp(c.t / (c.ice ? .45 : .7), 0, 1);
        bobber.position.lerpVectors(tmp, c.landing, k);
        bobber.position.y = lerp(tmp.y, c.landing.y, k) + (c.ice ? 0 : Math.sin(k * Math.PI) * 1.1);
        if (k >= 1) {
          if (!c.ice) frame('wait');
          landed(player, companion);
        }
        break;
      }
      case 'wait':
        updateWait(dt, player, companion, down);
        break;
      case 'bite':
        updateBite(dt, player, companion, down);
        break;
      case 'fight':
        updateFight(dt, player, companion, held);
        break;
      case 'reel':
        updateReel(dt, player, companion);
        break;
      case 'show':
        updateShow(dt, player, companion);
        break;
      case 'after':
        player.activity.tug = 0;
        c.afterLeft -= dt;
        if (c.afterLeft <= 0) {
          setPhase('ready');
          frame('aim');
        }
        break;
      default:
        break;
    }
    // 浮きの先の灯り（夕方と夜）。
    bobberLight.visible = effects.evening || effects.night;
    if (fishingLine.visible) drawLine(player);
    return null;
  }

  function updateWait(dt, player, companion, down) {
    const c = current;
    if (down) {
      if (c.empty) {
        // 何も来ていないときは、上げて投げなおす。
        toReady(0);
      } else {
        strikeEarly(player);
      }
      return;
    }
    if (c.empty) {
      c.giveUp -= dt;
      bobber.position.copy(c.landing);
      bobber.position.y = c.landing.y + Math.sin(c.t * 2.2) * .008;
      if (c.giveUp <= 0) {
        if (guide.miss++ < 3) effects.toast('近くに魚影がいないみたい。影をねらって投げよう');
        toReady(0);
      }
      return;
    }
    const style = STYLES[c.fish.style];
    if (!c.arrived) {
      // まだ泳いできている途中。
      c.approachLeft -= dt;
      bobber.position.copy(c.landing);
      bobber.position.y = c.landing.y + Math.sin(c.t * 2.2) * .008;
      if (c.target?.state === 'nibble') c.arrived = true;
      else if (c.approachLeft <= 0 || !c.target || c.target.state !== 'approach') {
        // 途中で気が変わって、行ってしまった。
        if (c.target?.state === 'approach') startle(c.target, c.landing);
        c.target = null;
        c.fish = null;
        c.empty = true;
        c.giveUp = 2;
      }
      return;
    }
    c.since += dt;
    let dip = 0;
    for (const at of c.nibbles) {
      const d = c.since - at;
      if (d > 0 && d < .3) {
        dip = Math.max(dip, Math.sin(d / .3 * Math.PI) * style.dip);
        if (d < dt) {
          ripple(c.landing.x, c.landing.z, .3);
          effects.sfx('plop', { volume: .22, pitch: 1.35 });
        }
      }
    }
    if (c.target) c.target.lunge = dip * 2.2;
    bobber.position.copy(c.landing);
    bobber.position.y = c.landing.y - dip + Math.sin(c.t * 2.2) * .008;
    player.activity.tug = dip * 2;
    if (c.since >= c.biteAt) {
      setPhase('bite');
      c.window = style.bite * (failures >= 2 ? 1.2 : 1);
      c.slide = style.side ? (Math.random() < .5 ? -1 : 1) : 0;
      // 「ずぼっ」：浮きが沈み、しぶきと二重の輪、耳がぴんと立って「！」。
      ripple(c.landing.x, c.landing.z, 1);
      setTimeout(() => current === c && c.phase === 'bite' && ripple(c.landing.x, c.landing.z, .7), 140);
      if (c.fish.style !== 'deadweight') splashAt(c.landing.x, c.landing.z, 6, .45);
      effects.sfx('bite');
      say(player, '！', .9);
      player.activity.perk = 1;
    }
  }

  function updateBite(dt, player, companion, down) {
    const c = current;
    const sinkK = clamp(c.t / (c.fish.style === 'deadweight' ? .5 : .12), 0, 1);
    bobber.position.copy(c.landing);
    // 横に走る魚は、浮きを横へ引っぱっていく。
    if (c.slide) bobber.position.x += c.slide * clamp(c.t / c.window, 0, 1) * .5;
    bobber.position.y = c.landing.y - (c.slide ? .08 : .14) * sinkK + Math.sin(c.t * 30) * .012;
    player.activity.tug = .35 + .15 * Math.sin(c.t * 24);
    if (c.target) c.target.lunge = .06;
    if (down) {
      c.landing.copy(bobber.position).setY(.03);
      hook(player);
      return;
    }
    if (c.t > c.window) {
      // あわせそこねて、逃げられた。
      startle(c.target, c.landing);
      say(player, player.isGonyani ? '…' : 'デュ…', 1.4);
      effects.toast(guide.miss++ < 3 ? 'にげられた… ずぼっと沈んだら、すぐあわせよう' : 'にげられた…');
      effects.sfx('miss');
      c.lastFail = 'miss';
      failures++;
      toReady(.4);
    }
  }

  function updateReel(dt, player, companion) {
    const c = current;
    const k = clamp(c.t / .85, 0, 1);
    player.activity.tug = 1 - k * .4;
    bobber.visible = false;
    catchGroup.visible = true;
    // 魚が水から跳ね上がって、さおの先にぶらさがる（カメラ側の頭の横で見せる）。
    tip(player).add(SHOW_OFFSET);
    catchGroup.position.lerpVectors(c.landing, tmp, smoothstep(k, 0, 1));
    catchGroup.position.y += Math.sin(k * Math.PI) * .9;
    hangCatch(c.fish, Math.sin(c.t * 20) * .5);
    if (c.t < dt * 1.5) splashAt(c.landing.x, c.landing.z, 12, .7);
    if (k < 1) return;
    setPhase('show');
    const boot = c.fish.id === 'boot';
    effects.caught(c.fish, c.size, { perfect: c.perfect, count: c.count });
    // さおを置いて立ちあがり、カメラの方を向いて両手で見せる。
    player.setRod(false);
    fishingLine.visible = false;
    player.setActivity('showFish', { boot, perfect: c.perfect });
    const cam = effects.camera.position;
    c.sitYaw = player.yaw;
    c.showYaw = Math.atan2(cam.x - player.pos.x, cam.z - player.pos.z);
    effects.sfx(boot ? 'miss' : 'catch');
    if (c.perfect && !boot) setTimeout(() => current === c && c.phase === 'show' && effects.sfx('chime', { volume: .5 }), 260);
    if (c.fish.glow || c.perfect) effects.sparkle(catchGroup.position);
    // ふり向いて見せてから、ひとこと（つれた知らせと重ならないよう、少しあとで）。
    setTimeout(() => current === c && c.phase === 'show'
      && say(player, boot ? (player.isGonyani ? '…' : 'デュ…') : (player.isGonyani ? '…！' : 'るん るん'), 1.6), 420);
    if (companion) {
      // 相方は、つれた魚から目を離さない。
      setLook(companion, catchGroup.position);
      if (!boot) setTimeout(() => current === c && c.phase === 'show' && say(companion, companion.isGonyani ? '…' : 'るん るん', 1.4), 900);
    }
    if (!boot) effects.stamp('fishing');
    if (c.ice && c.fish.id === 'wakasagi') effects.stamp('iceFishing');
    if (c.perfect && !boot) effects.stamp('perfectCatch');
  }

  function updateShow(dt, player, companion) {
    const c = current;
    // 向きをカメラの方へ回して、両手で胸の前に持つ。魚は横向きで、しっぽを少しふる。
    const turn = smoothstep(c.t, 0, .35) * (1 - smoothstep(c.t, 2.4, 2.75));
    // きれいに つりあげたガナディは、くるっと一回転してから見せる。
    const turnDir = Math.sign(turnTo(c.sitYaw, c.showYaw)) || 1;
    const spin = c.perfect && !player.isGonyani ? turnDir * Math.PI * 2 * smoothstep(c.t, .15, .65) : 0;
    player.yaw = c.sitYaw + turnTo(c.sitYaw, c.showYaw) * turn + spin;
    player.getPawsWorldPos(tmp);
    tmp.x += Math.sin(player.yaw) * .2;
    tmp.z += Math.cos(player.yaw) * .2;
    tmp.y += c.fish.id === 'boot' ? -.05 : .06;
    catchGroup.position.copy(tmp);
    if (c.fish.id === 'boot') catchGroup.rotation.set(0, player.yaw + Math.PI / 2, Math.sin(c.t * 3) * .08);
    else catchGroup.rotation.set(0, player.yaw + Math.PI / 2, Math.sin(c.t * 14) * .18 * Math.max(0, 1 - c.t / 1.6));
    if (c.t > 2.75) {
      // また座って、さおを持つ。
      catchGroup.visible = false;
      player.yaw = c.sitYaw;
      player.setActivity('fish', { tug: 0 });
      player.setRod(true);
      setLook(companion, null);
      setPhase('ready');
      frame('aim');
    }
  }

  // 糸。ゆるんでいるとたるみ、張りの帯で色が変わる。
  function drawLine(player) {
    const c = current;
    tip(player, tmp);
    const end = c.phase === 'reel' || c.phase === 'show' ? catchGroup.position : bobber.position;
    const f = c.phase === 'fight' ? c.fight : null;
    const tension = f ? f.tension : c.phase === 'bite' ? .7 : .25;
    const sag = (1 - smoothstep(tension, .1, .55)) * .38;
    const shiver = f && (f.state === 'telegraph' || f.snap > 0) ? .025 : 0;
    for (let i = 0; i < LINE_POINTS; i++) {
      const k = i / (LINE_POINTS - 1);
      const droop = Math.sin(k * Math.PI) * sag;
      linePositions[i * 3] = lerp(tmp.x, end.x, k) + (shiver ? Math.sin(c.t * 70 + i) * shiver * Math.sin(k * Math.PI) : 0);
      linePositions[i * 3 + 1] = lerp(tmp.y, end.y + .06, k) - droop;
      linePositions[i * 3 + 2] = lerp(tmp.z, end.z, k);
    }
    lineGeometry.attributes.position.needsUpdate = true;
    lineMaterial.color.set(f ? LINE_COLORS[zoneOf(f.tension)] : LINE_COLORS.safe);
  }

  function updateBubbles(dt) {
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.age += dt;
      if (b.age < 0) continue;
      b.mesh.visible = true;
      b.mesh.position.y = .02 + b.age * b.rise;
      b.mesh.material.opacity = .9;
      if (b.age > .55) {
        fx.remove(b.mesh);
        bubbles.splice(i, 1);
      }
    }
  }

  function stop(player, companion) {
    if (!current) return;
    if (current.target && (current.target.state === 'approach' || current.target.state === 'nibble' || current.target.state === 'hooked')) {
      current.target.state = 'swim';
      startle(current.target, current.landing);
    }
    current = null;
    bobber.visible = false;
    fishingLine.visible = false;
    catchGroup.visible = false;
    marker.visible = false;
    for (const dot of markerDots) dot.visible = false;
    iceHole.visible = false;
    effects.fishGauge(null);
    player.setRod(false);
    if (player.activity?.pose === 'fish' || player.activity?.pose === 'showFish') player.setActivity(null);
    if (companion?.activeEmote === 'sit') companion.setEmote('normal');
    setLook(player, null);
    setLook(companion, null);
  }

  return {
    offer,
    start,
    action,
    update,
    stop,
    // 毎フレーム（つりをしていなくても）。魚影は池をのんびり泳いでいる。
    ambient(dt) {
      updateShadows(dt);
      updateBubbles(dt);
    },
    // ジャンプ：投げる前と待っている間だけ、つりをやめる。やりとり中は何もしない。
    canQuit() {
      return !current || ['ready', 'wait', 'after'].includes(current.phase);
    },
    // 「やめる」ボタンを出しておける間。やりとり・つりあげの最中だけ出さない。
    // あたりの瞬間にボタンが消えると合図になってしまうので、待つ間とあたりは同じにする。
    canStop() {
      return Boolean(current) && !['fight', 'reel', 'show'].includes(current.phase);
    },
    get phase() { return current?.phase ?? null; },
    get shadows() { return shadows; },
    get state() { return current; },
  };
}
