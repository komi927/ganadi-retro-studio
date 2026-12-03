// 夜と明け方の遊び。
// ・流れ星：晴れた夜、南東の原っぱのレジャーシートに二匹で座って星を見る。流れ星が流れている間に「おねがい」。
// ・ホタルを手のひらに：夕方〜夜の水辺で、まわりに集まったホタルをそっとすくう。
// ・フクロウ：夜、ぶらんこの大きな木の幹の「うろ」から、フクロウが顔を出す。下で声をかけると、返事をする。
// ・あさつゆ：明け方から朝のはじめまで、花畑の葉っぱに大きなしずくが光る。のぞきこむと…
import { THREE } from '../three.js';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';
import { applyGlowBlending } from './snowfall.js?v=1';

const { clamp, smoothstep, lerp, euclideanModulo } = THREE.MathUtils;
const cel = (geometry) => ensureFlatNormalAttribute(geometry, true);
const rand = (a, b) => a + Math.random() * (b - a);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const turnTo = (from, to) => euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;

// 星を見るレジャーシート。広場の外の、南東のすみの原っぱ。広場に背を向け、月の出る南東の空を見上げる。
const BLANKET = { x: 16.6, z: 17.2 };
const SKY_YAW = Math.PI / 4;
// 二匹の間。頭は横に大きいので、ほかの遊びと同じく頭の中心どうしを 1.6m 以上あける（シートの幅は 2.1m）。
const SIT_GAP = 1.8;
// 朝つゆが残っている時間（朝のはじめ、時計の秒）。
const MORNING_END = 150;
// あさつゆが光る花畑。
const DEW_SPOTS = [
  { x: 7.4, z: 5.2 }, { x: -8.6, z: -1.2 }, { x: 4.2, z: -12.4 }, { x: -4.6, z: 9.6 }, { x: -14.4, z: 15.6 },
];

function placeActor(actor, x, z, yaw) {
  actor.pos.set(x, 0, z);
  actor.vel.set(0, 0, 0);
  actor.onGround = true;
  if (yaw !== undefined) actor.yaw = yaw;
}

export function createNightPlay({ world, effects }) {
  const fx = new THREE.Group();
  fx.name = 'NightPlayEffects';
  world.ambientGroup.add(fx);
  const swing = world.woodland.swing;
  // 幹の南側（原っぱの方）の、うろ。昼は空っぽで、夜になるとフクロウがいる。
  const OWL = new THREE.Vector3(swing.x, 2.02, swing.z + .4);
  const hollow = new THREE.Mesh(new THREE.CircleGeometry(.5, 12), new THREE.MeshBasicMaterial({ color: '#2B1D14' }));
  hollow.scale.set(.46, .62, 1);
  hollow.position.set(swing.x, 2.36, swing.z + .365);
  hollow.rotation.x = -.03;
  // うろのふち（少し明るい木の色）。
  const rim = new THREE.Mesh(new THREE.RingGeometry(.44, .5, 12), new THREE.MeshBasicMaterial({ color: '#7A5A40' }));
  rim.scale.copy(hollow.scale);
  rim.position.set(swing.x, 2.36, swing.z + .368);
  rim.rotation.x = -.03;
  fx.add(rim);
  fx.add(hollow);

  // ---------- レジャーシート（いつでもある） ----------
  const blanket = new THREE.Group();
  {
    const tiles = { a: [], b: [] };
    const nx = 5, nz = 4, w = 2.1, d = 1.6;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x0 = -w / 2 + (i / nx) * w, x1 = -w / 2 + ((i + 1) / nx) * w;
        const z0 = -d / 2 + (j / nz) * d, z1 = -d / 2 + ((j + 1) / nz) * d;
        (((i + j) % 2) ? tiles.b : tiles.a).push(x0, 0, z0, x0, 0, z1, x1, 0, z0, x1, 0, z0, x0, 0, z1, x1, 0, z1);
      }
    }
    for (const [key, colors] of [['a', ['#F4F0E6', '#DCD6C8', '#B9B2A2']], ['b', ['#E97B6E', '#CC5F55', '#A2453F']]]) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(tiles[key], 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(cel(geometry), createCelMaterial(...colors));
      mesh.position.y = .014;
      blanket.add(mesh);
    }
    // すみに置いた小さなランタン（夜に灯る）。
    const jar = new THREE.Mesh(cel(new THREE.CylinderGeometry(.08, .09, .2, 8)), createCelMaterial('#CFE6EE', '#A9C9D4', '#7E9EAA'));
    jar.position.set(.88, .1, -.62);
    const lid = new THREE.Mesh(cel(new THREE.CylinderGeometry(.085, .085, .04, 8)), createCelMaterial('#9B7452', '#7C5A3F', '#5A402C'));
    lid.position.set(.88, .22, -.62);
    blanket.add(jar, lid);
  }
  const jarGlow = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 6),
    applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FFD978', opacity: 0 })));
  jarGlow.position.set(.88, .12, -.62);
  blanket.add(jarGlow);
  blanket.position.set(BLANKET.x, 0, BLANKET.z);
  blanket.rotation.y = SKY_YAW;
  fx.add(blanket);
  // シートの上には、ほりほりの土やひろいものが出ないようにする。
  world.keepClear?.push({ x: BLANKET.x, z: BLANKET.z, r: 1.9 });

  // ---------- 流れ星 ----------
  const meteorPositions = new Float32Array(12);
  const meteorGeometry = new THREE.BufferGeometry();
  meteorGeometry.setAttribute('position', new THREE.BufferAttribute(meteorPositions, 3));
  meteorGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array([1, 1, 0, 0]), 1));
  meteorGeometry.setIndex([0, 2, 1, 1, 2, 3]);
  const meteorMaterial = applyGlowBlending(new THREE.ShaderMaterial({
    uniforms: { uFade: { value: 0 } },
    vertexShader: `
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uFade;
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(vec3(1.0, .96, .82), vAlpha * vAlpha * uFade);
      }
    `,
    side: THREE.DoubleSide,
  }));
  const meteorMesh = new THREE.Mesh(meteorGeometry, meteorMaterial);
  meteorMesh.frustumCulled = false;
  meteorMesh.visible = false;
  fx.add(meteorMesh);
  const meteor = { active: false, t: 0, life: 1.2, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 18 };

  function launchMeteor() {
    const cam = effects.camera;
    const forward = tmp.set(0, 0, -1).applyQuaternion(cam.quaternion);
    forward.y = 0;
    forward.normalize();
    const right = tmp2.set(-forward.z, 0, forward.x);
    // 流れる向きを先に決めて、反対側から出す（かならず画面の中を横切る）。
    const side = Math.random() < .35 ? -1 : 1;
    meteor.from.copy(cam.position)
      .addScaledVector(forward, 46)
      .addScaledVector(right, -side * rand(4, 13) * Math.min(1, cam.aspect));
    meteor.from.y += rand(20, 28);
    // ななめ下へ流れる。
    meteor.dir.copy(right).multiplyScalar(side * rand(.75, 1)).add(new THREE.Vector3(0, -rand(.3, .5), 0)).normalize();
    meteor.t = 0;
    meteor.life = rand(1.05, 1.35);
    meteor.len = rand(15, 21);
    meteor.active = true;
    meteorMesh.visible = true;
    effects.sfx('star', { volume: .55 });
  }

  function updateMeteor(dt) {
    if (!meteor.active) return;
    meteor.t += dt;
    const k = meteor.t / meteor.life;
    if (k >= 1) {
      meteor.active = false;
      meteorMesh.visible = false;
      return;
    }
    const head = tmp.copy(meteor.from).addScaledVector(meteor.dir, k * 26);
    const tailLen = meteor.len * Math.min(1, k * 3);
    const tail = tmp2.copy(head).addScaledVector(meteor.dir, -tailLen);
    const toCam = new THREE.Vector3().subVectors(effects.camera.position, head).normalize();
    const side = new THREE.Vector3().crossVectors(meteor.dir, toCam).normalize();
    const w = .22;
    const set = (i, p, s) => {
      meteorPositions[i * 3] = p.x + side.x * s;
      meteorPositions[i * 3 + 1] = p.y + side.y * s;
      meteorPositions[i * 3 + 2] = p.z + side.z * s;
    };
    set(0, head, w);
    set(1, head, -w);
    set(2, tail, w * .2);
    set(3, tail, -w * .2);
    meteorGeometry.attributes.position.needsUpdate = true;
    meteorMaterial.uniforms.uFade.value = smoothstep(k, 0, .12) * (1 - smoothstep(k, .7, 1));
  }

  // ---------- フクロウ ----------
  const owl = new THREE.Group();
  const owlHead = new THREE.Group();
  const owlEyes = [];
  {
    const ico = cel(new THREE.IcosahedronGeometry(.5, 1));
    const brown = createCelMaterial('#8C6C51', '#6E523C', '#4E392A');
    const dark = createCelMaterial('#6E523C', '#55402F', '#3B2C20');
    const face = createCelMaterial('#EBDDBF', '#D3C09C', '#A99370');
    const gold = createCelMaterial('#F6C945', '#DDAC2E', '#B0851E');
    const ink = createCelMaterial('#2A2730', '#1C1A21', '#100F14');
    const beakMaterial = createCelMaterial('#E2A63E', '#C68A2B', '#94661F');
    const add = (parent, geometry, material, [x, y, z], [sx, sy, sz], rot = [0, 0, 0]) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(...rot);
      parent.add(mesh);
      return mesh;
    };
    add(owl, ico, brown, [0, .27, 0], [.34, .4, .3]);
    add(owl, ico, face, [0, .25, .1], [.24, .3, .14]);
    add(owl, ico, dark, [-.17, .29, -.02], [.08, .28, .22]);
    add(owl, ico, dark, [.17, .29, -.02], [.08, .28, .22]);
    add(owl, ico, beakMaterial, [-.06, .02, .06], [.07, .04, .09]);
    add(owl, ico, beakMaterial, [.06, .02, .06], [.07, .04, .09]);
    owlHead.position.y = .56;
    owl.add(owlHead);
    add(owlHead, ico, brown, [0, 0, 0], [.36, .3, .3]);
    add(owlHead, ico, face, [0, -.01, .1], [.28, .22, .14]);
    const cone = cel(new THREE.ConeGeometry(.5, 1, 4));
    add(owlHead, cone, brown, [-.12, .16, -.01], [.08, .14, .08], [0, 0, .35]);
    add(owlHead, cone, brown, [.12, .16, -.01], [.08, .14, .08], [0, 0, -.35]);
    add(owlHead, cone, beakMaterial, [0, -.05, .2], [.05, .08, .05], [Math.PI * .9, 0, 0]);
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(side * .075, .01, .18);
      add(eye, ico, gold, [0, 0, 0], [.09, .09, .05]);
      add(eye, ico, ink, [0, 0, .02], [.045, .05, .03]);
      owlHead.add(eye);
      owlEyes.push(eye);
    }
  }
  owl.position.copy(OWL);
  owl.visible = false;
  fx.add(owl);
  const owlState = { blink: 2, hoot: rand(6, 10), tilt: 0, puff: 0, show: 0, look: 0 };

  function hoot(text = 'ホー…', volume = .5) {
    effects.sfx('hoot', { volume });
    effects.echo(tmp.copy(OWL).setY(OWL.y + .9), text, 1.4, .85);
  }

  function updateOwl(dt, player, night) {
    owlState.show += ((night ? 1 : 0) - owlState.show) * Math.min(1, dt * 1.5);
    owl.visible = owlState.show > .02;
    if (!owl.visible) return;
    owl.scale.setScalar(.82 * owlState.show * (1 + owlState.puff * .35));
    owlState.puff = Math.max(0, owlState.puff - dt * .5);
    // まばたき。
    owlState.blink -= dt;
    const shut = owlState.blink < .12;
    if (owlState.blink <= 0) owlState.blink = rand(2.5, 5);
    for (const eye of owlEyes) eye.scale.y = shut ? .15 : 1;
    // 下に来た子の方へ、首を回す。
    const near = Math.hypot(player.pos.x - OWL.x, player.pos.z - OWL.z) < 4.2;
    const want = near ? clamp(turnTo(owl.rotation.y, Math.atan2(player.pos.x - OWL.x, player.pos.z - OWL.z)), -1.5, 1.5) : Math.sin(performance.now() / 4000) * .6;
    owlHead.rotation.y += (want - owlHead.rotation.y) * Math.min(1, dt * 3);
    owlState.tilt += ((near ? .3 : 0) - owlState.tilt) * Math.min(1, dt * 2);
    owlHead.rotation.z = owlState.tilt * Math.sin(performance.now() / 900) + (owlState.nod || 0);
    // ときどき、ホー…と鳴く（近くにいるときだけ聞こえる）。
    owlState.hoot -= dt;
    if (owlState.hoot <= 0) {
      owlState.hoot = rand(9, 15);
      const d = Math.hypot(player.pos.x - OWL.x, player.pos.z - OWL.z);
      if (d < 11 && !current) {
        effects.sfx('hoot', { volume: clamp(.55 - d * .04, .1, .5) });
        if (d < 5) effects.echo(tmp.copy(OWL).setY(OWL.y + .9), 'ホー…', 1.3, .8);
      }
    }
  }

  // ---------- あさつゆ ----------
  // 大きな葉っぱの上に、すきとおったしずく。朝日を受けて、きらっと光る。
  const dew = new THREE.Group();
  const stem = new THREE.Mesh(cel(new THREE.CylinderGeometry(.018, .024, .26, 5)), createCelMaterial('#5E9E4F', '#47803D', '#35612F'));
  stem.position.y = .13;
  const leaf = new THREE.Mesh(cel(new THREE.SphereGeometry(.5, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2)), createCelMaterial('#4F9B45', '#3D7E37', '#2D5E2A'));
  leaf.scale.set(.5, .06, .34);
  leaf.position.y = .26;
  leaf.rotation.z = .12;
  const dewDrop = new THREE.Mesh(new THREE.SphereGeometry(.085, 14, 10),
    new THREE.MeshBasicMaterial({ color: '#BDE6FA', transparent: true, opacity: .62, depthWrite: false }));
  dewDrop.scale.set(1, .82, 1);
  dewDrop.position.set(.02, .35, 0);
  const dewCore = new THREE.Mesh(new THREE.SphereGeometry(.026, 8, 6), new THREE.MeshBasicMaterial({ color: '#FFFFFF' }));
  dewCore.position.set(-.01, .385, .045);
  const glint = new THREE.Mesh(new THREE.OctahedronGeometry(.06, 0), applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FFFFFF', opacity: .95 })));
  glint.scale.set(1, 1.8, .3);
  glint.position.set(.06, .44, .03);
  const dewHalo = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 6), applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#FFE9B8', opacity: .18 })));
  dewHalo.position.copy(dewDrop.position);
  dew.add(stem, leaf, dewDrop, dewCore, glint, dewHalo);
  dew.scale.setScalar(1.25);
  dew.visible = false;
  fx.add(dew);
  const dewState = { spot: null, day: -1, popped: false };

  function updateDew(dt, player, dawn) {
    // 明け方になるたびに、どこかの花畑に一つ（朝のはじめまで残る）。
    if (dawn && !dewState.spot && !dewState.popped) {
      const spot = DEW_SPOTS[Math.floor(Math.random() * DEW_SPOTS.length)];
      dewState.spot = { x: spot.x + .5, z: spot.z + .3 };
      dew.position.set(dewState.spot.x, 0, dewState.spot.z);
    }
    if (!dawn && current?.id !== 'dew') {
      dewState.popped = false;
      dewState.spot = null;
    }
    dew.visible = Boolean(dewState.spot) && (dawn || current?.id === 'dew');
    if (!dew.visible) return;
    const t = performance.now() / 1000;
    glint.rotation.y = t * 2;
    const s = .5 + .7 * Math.max(0, Math.sin(t * 3.1)) ** 4;
    glint.scale.set(s, s * 1.8, s * .3);
    dewHalo.material.opacity = .12 + .1 * Math.max(0, Math.sin(t * 3.1)) ** 2;
  }

  // ---------- ホタル ----------
  const flyGlow = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6),
    applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#E2FF8A', opacity: .95 })));
  const flyHalo = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 6),
    applyGlowBlending(new THREE.MeshBasicMaterial({ color: '#C8F56A', opacity: .25 })));
  flyGlow.add(flyHalo);
  flyGlow.visible = false;
  fx.add(flyGlow);

  // ---------- いまの遊び ----------
  let current = null;
  let wasHeld = false;
  let starsShown = 0;
  let fireflyReady = 0;

  function say(actor, text, duration = 1.6) {
    if (actor) effects.bubble(actor, text, duration);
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
    if (emote?.form || emote?.pose === 'sleep' || emote?.pose === 'sit' || emote?.id === 'happy') actor.setEmote('normal');
  }

  const clearSky = () => !effects.rain && !effects.snow;

  function action(player) {
    if (current) return currentAction();
    if (!player.onGround) return null;
    const pos = player.pos;
    let best = null;
    const offer = (act) => { if (!best || act.near < best.near) best = act; };
    if (effects.night && clearSky()) {
      const d = Math.hypot(pos.x - BLANKET.x, pos.z - BLANKET.z);
      if (d < 1.7) offer({ id: 'stars', label: '🌠 シートで星を見る', near: d - .4 });
    }
    // フクロウは、うろのある南側からだけ。
    if (effects.night && !effects.rain && owl.visible && pos.z > swing.z - .2) {
      const d = Math.hypot(pos.x - OWL.x, pos.z - OWL.z);
      if (d < 2.4) offer({ id: 'owl', label: '🦉 声をかける', near: d - .3 });
    }
    if (dew.visible && dewState.spot) {
      const d = Math.hypot(pos.x - dewState.spot.x, pos.z - dewState.spot.z);
      if (d < 1.35) offer({ id: 'dew', label: '💧 あさつゆをのぞく', near: d - .3 });
    }
    // ホタルは、ほかの遊び（フクロウ・ぶらんこ・テントなど）の場所では、そちらをゆずる。
    // 集まった数は4匹前後をゆらぐので、一度出したボタンは少しの間出しておく（ちらつかないように）。
    if (fireflyReady > 0 && world.critters.fireflyCount?.(player) >= 2) offer({ id: 'firefly', label: '✨ そっとすくう', near: 1.8 });
    return best;
  }

  function currentAction() {
    if (current.id === 'stars') return { id: 'wish', label: '🌠 おねがいする', hold: true };
    return null;
  }

  function use(player, companion) {
    const act = action(player);
    if (!act) return;
    if (act.id === 'stars') startStars(player, companion);
    else if (act.id === 'owl') startOwl(player, companion);
    else if (act.id === 'dew') startDew(player, companion);
    else if (act.id === 'firefly') startFirefly(player, companion);
  }

  // ---------- 流れ星 ----------
  function startStars(player, companion) {
    prepare(player);
    prepare(companion);
    const right = SKY_YAW - Math.PI / 2;
    const sideX = Math.sin(right) * SIT_GAP / 2, sideZ = Math.cos(right) * SIT_GAP / 2;
    placeActor(player, BLANKET.x - sideX, BLANKET.z - sideZ, SKY_YAW);
    player.setActivity('nightSit', { up: 0, wish: 0 });
    if (companion) {
      placeActor(companion, BLANKET.x + sideX, BLANKET.z + sideZ, SKY_YAW);
      companion.setActivity('nightSit', { up: 0, wish: 0 });
    }
    current = { id: 'stars', t: 0, next: rand(2.2, 3.2), wishing: 0, wishes: 0, armed: false, missed: 0, wishLeft: 0, view: { ...effects.view } };
    wasHeld = true;
    // 二匹の後ろ 3.4m・高さ 0.55m から、夜空を見上げる（二匹の頭が画面の下に入る）。
    // 二匹は空の下に小さく。月は少し右の空に見える。
    const ahead = new THREE.Vector3(BLANKET.x + Math.sin(SKY_YAW) * 3, 3.95, BLANKET.z + Math.cos(SKY_YAW) * 3);
    effects.focus({ point: ahead, distance: 10.5, companion: null, minPitch: -20 }, null);
    effects.turnCamera(THREE.MathUtils.radToDeg(SKY_YAW + Math.PI) + 4, -18);
    if (!starsShown++) effects.toast('流れ星が流れたら「おねがいする」');
  }

  function updateStars(dt, player, companion, down) {
    const c = current;
    c.t += dt;
    const up = smoothstep(c.t, .2, 1.4);
    for (const actor of [player, companion]) {
      if (actor?.activity?.pose !== 'nightSit') continue;
      actor.activity.up = up;
      actor.activity.wish = c.wishing > 0 ? smoothstep(c.wishing, 0, .35) * (1 - smoothstep(c.wishing, 2.1, 2.5)) : 0;
    }
    if (c.wishing > 0) {
      c.wishing += dt;
      if (c.wishing > 2.6) c.wishing = 0;
    }
    c.next -= dt;
    if (c.next <= 0 && !meteor.active && up > .8) {
      launchMeteor();
      c.next = rand(4, 7);
      c.caught = false;
      c.wishLeft = 1.65;
    }
    // 流れはじめてから 1.6 秒くらいのうちなら、おねがいが届く（星が消えたすぐあとでも）。
    c.wishLeft = Math.max(0, c.wishLeft - dt);
    const open = c.wishLeft > 0;
    if (down && c.wishing <= 0) {
      if (open && !c.caught) {
        c.caught = true;
        c.wishing = .001;
        c.wishes++;
        effects.sfx('chime', { volume: .45 });
        // 合わせた手から、光の粒が空へのぼっていく。
        for (const actor of [player, companion]) {
          if (!actor) continue;
          actor.getPawsWorldPos(tmp);
          world.glow?.burst(tmp, { count: 12, speed: [.15, .4], up: [1.1, 2.1], spread: .25, tint: '#FFF1B8', size: .05, duration: 1.8 });
        }
        setTimeout(() => {
          if (current !== c) return;
          say(player, player.isGonyani ? '…' : 'るん るん', 1.6);
          if (companion) setTimeout(() => current === c && say(companion, companion.isGonyani ? '…' : 'るん るん', 1.4), 700);
        }, 2300);
        effects.stamp('shootingStar');
        if (c.wishes === 3) effects.toast('🌠 たくさん おねがいした');
      } else if (!open) {
        // まだ流れていない。
        say(player, player.isGonyani ? '…' : 'デュ？', 1);
      }
    }
    // 見のがしたら、ガナディはしょんぼり。
    if (meteor.active === false && c.watching && !c.caught) {
      c.missed++;
      if (!player.isGonyani && c.missed % 2 === 1) say(player, 'デュ…', 1.1);
    }
    c.watching = meteor.active;
  }

  // ---------- フクロウ ----------
  function startOwl(player, companion) {
    prepare(player);
    const fierce = player.activeEmote === 'fierce';
    current = { id: 'owl', t: 0, fierce, step: 0 };
    player.vel.set(0, 0, 0);
    player.yaw = Math.atan2(OWL.x - player.pos.x, OWL.z - player.pos.z);
    setLook(player, OWL);
    if (companion) setLook(companion, OWL);
    effects.focus({
      point: new THREE.Vector3((player.pos.x + OWL.x) / 2, 1.6, (player.pos.z + OWL.z) / 2),
      companion: null, width: 3.4, height: 3.6, centerY: 1.85,
    }, null);
    // うろの見える南側の、少しななめから。
    effects.turnCamera(28, 12);
  }

  function updateOwlPlay(dt, player, companion) {
    const c = current;
    c.t += dt;
    const steps = player.isGonyani
      ? [
        [.2, () => say(player, '…', 1.4)],
        [1.4, () => { owlState.blink = .05; }],
        [1.9, () => hoot('ホッ…', .4)],
        [3.0, () => say(player, '…', 1.3)],
        [3.8, () => finishOwl(player, companion)],
      ]
      : c.fierce
        ? [
          [.2, () => say(player, 'ガルルル…', 1.2)],
          [.9, () => { owlState.puff = 1; hoot('ホー！', .7); }],
          [1.3, () => { player.setActivity('startle'); say(player, 'デュ…', 1.3); }],
          [2.5, () => { if (player.activity?.pose === 'startle') player.setActivity(null); }],
          [3.0, () => finishOwl(player, companion)],
        ]
        : [
          [.2, () => say(player, 'デュ？', 1.2)],
          [1.1, () => hoot('ホー！', .6)],
          [1.7, () => { owlState.nod = .35; player.vel.y = 3.2; player.onGround = false; }],
          [2.3, () => { owlState.nod = -.35; }],
          [2.9, () => { owlState.nod = 0; say(player, 'るん るん', 1.4); }],
          [3.8, () => finishOwl(player, companion)],
        ];
    while (c.step < steps.length && c.t >= steps[c.step][0]) steps[c.step++][1]();
    // 跳んだら着地させる。
    if (!player.onGround) {
      player.vel.y -= 16 * dt;
      player.pos.y += player.vel.y * dt;
      if (player.pos.y <= 0) {
        player.pos.y = 0;
        player.vel.y = 0;
        player.onGround = true;
      }
    }
  }

  function finishOwl(player, companion) {
    // ときどき、羽根がひらりと落ちてくる（幹から離れた、少し先の芝生に）。
    if (Math.random() < .4) {
      tmp.set(player.pos.x - OWL.x, 0, player.pos.z - OWL.z);
      const away = Math.max(.01, tmp.length());
      tmp.multiplyScalar((away + 1.1) / away).add(new THREE.Vector3(OWL.x + rand(-.3, .3), 0, OWL.z));
      effects.drop('owlFeather', tmp);
    }
    effects.stamp('owl');
    end(player, companion);
  }

  // ---------- あさつゆ ----------
  function startDew(player, companion) {
    prepare(player);
    const spot = dewState.spot;
    const a = Math.atan2(player.pos.x - spot.x, player.pos.z - spot.z);
    placeActor(player, spot.x + Math.sin(a) * .62, spot.z + Math.cos(a) * .62, a + Math.PI);
    player.setActivity('dewPeek', { lean: 0, poke: 0 });
    current = { id: 'dew', t: 0, step: 0 };
    if (companion) setLook(companion, dewDrop.getWorldPosition(new THREE.Vector3()));
    effects.focus({
      point: new THREE.Vector3(spot.x, 0, spot.z), companion: companion ? companion.pos.clone() : null,
      width: 3.4, height: 2.6, centerY: .6,
    }, null);
    // 顔としずくが見える、前のななめから（背中ごしだと、しずくが隠れる）。
    effects.turnCamera(THREE.MathUtils.radToDeg(a) + 125, 14);
  }

  function updateDewPlay(dt, player, companion) {
    const c = current;
    c.t += dt;
    const a = player.activity;
    if (a?.pose === 'dewPeek') {
      a.lean = smoothstep(c.t, 0, .5) * (1 - smoothstep(c.t, 1.9, 2.2));
      a.poke = player.isGonyani ? smoothstep(c.t, 1.0, 1.45) * (1 - smoothstep(c.t, 1.6, 1.9)) : 0;
      a.sniff = player.isGonyani ? 0 : smoothstep(c.t, .7, 1.1);
    }
    const pop = player.isGonyani ? 1.5 : 1.55;
    if (c.step === 0 && c.t >= pop) {
      c.step = 1;
      dewState.popped = true;
      // しずくがはじけて、朝日の色の粒が舞う。
      dewDrop.getWorldPosition(tmp);
      effects.sparkle(tmp.setY(tmp.y + .3));
      effects.sfx('dew', { volume: .6 });
      dewDrop.visible = dewCore.visible = glint.visible = dewHalo.visible = false;
      if (!player.isGonyani) {
        effects.sfx('sneeze', { volume: .7 });
        say(player, 'デュ…！', 1.2);
      }
    }
    if (c.step === 1 && c.t >= 2.2) {
      c.step = 2;
      // ガナディは顔をぶるぶる、ゴニャニはぬれた前足をぷるぷる。
      if (player.isGonyani) {
        player.setActivity('pawshake');
        player.pawshakeClear = .95;
        say(player, '…', 1.2);
      } else {
        player.setActivity('shake');
      }
    }
    if (c.step === 2 && c.t >= 3.4) {
      c.step = 3;
      if (player.activity?.pose === 'shake') player.setActivity(null);
      if (!player.isGonyani) say(player, 'るん るん', 1.4);
      effects.stamp('dew');
    }
    if (c.step === 3 && c.t >= 4.2) end(player, companion);
  }

  // ---------- ホタル ----------
  function startFirefly(player, companion) {
    prepare(player);
    const from = world.critters.nearestFirefly?.(player.pos, new THREE.Vector3()) || player.pos.clone().setY(1.2);
    const miss = !player.isGonyani && Math.random() < .5;
    current = { id: 'firefly', t: 0, step: 0, from: from.clone(), miss, glow: new THREE.Vector3() };
    player.yaw = Math.atan2(from.x - player.pos.x, from.z - player.pos.z);
    if (player.isGonyani) player.setActivity('nightSit', { up: 0, cup: 0, wish: 0 });
    else {
      // ぴょんと跳んで、つかまえようとする。
      player.setActivity('startle');
      player.vel.set(0, 4.4, 0);
      player.onGround = false;
    }
    flyGlow.visible = true;
    flyGlow.position.copy(from);
    if (companion) setLook(companion, flyGlow.position);
    effects.focus({
      point: player.pos.clone(), companion: null,
      width: 2.8, height: 3, centerY: .9,
    }, null);
    // 顔と手もとが見える、前のななめから。
    effects.turnCamera(THREE.MathUtils.radToDeg(player.yaw) + 32, 12);
  }

  function updateFireflyPlay(dt, player, companion) {
    const c = current;
    c.t += dt;
    // 跳んだら着地させる。
    if (!player.onGround) {
      player.vel.y -= 14 * dt;
      player.pos.y += player.vel.y * dt;
      if (player.pos.y <= 0) {
        player.pos.y = 0;
        player.vel.y = 0;
        player.onGround = true;
        if (!player.isGonyani) {
          player.setActivity('nightSit', { up: 0, cup: c.miss ? 0 : 1, wish: 0, nose: 0 });
          if (c.miss) {
            say(player, 'デュ？', 1.1);
            effects.sfx('bonk', { volume: .4 });
          }
        }
      }
    }
    const a = player.activity;
    const t = performance.now() / 1000;
    if (player.isGonyani) {
      // そっと前足ですくって、すきまからのぞく。
      if (a?.pose === 'nightSit') {
        a.cup = smoothstep(c.t, .1, .7) * (1 - smoothstep(c.t, 3.0, 3.4));
        a.up = 0;
      }
      if (c.t < .7) {
        player.getPawsWorldPos(tmp);
        flyGlow.position.lerp(tmp, Math.min(1, dt * 6));
      } else if (c.t < 3.1) {
        player.getPawsWorldPos(flyGlow.position);
        flyGlow.position.y += .05;
        if (c.step === 0) {
          c.step = 1;
          say(player, '…', 1.5);
          effects.stamp('fireflyHand');
        }
      } else {
        // 前足をひらいて、空へ放す。
        flyGlow.position.y += dt * .6;
        flyGlow.position.x += Math.sin(t * 3) * dt * .3;
      }
    } else if (c.miss) {
      // 空ぶり…のあと、ホタルが鼻先にとまる。
      if (c.t < 1.4) {
        flyGlow.position.set(c.from.x + Math.sin(t * 2) * .4, c.from.y + .5 + c.t * .3, c.from.z + Math.cos(t * 2) * .4);
      } else if (c.t < 3.6) {
        // 鼻先の、ちょっと前にとまる。
        player.getNoseWorldPos(tmp);
        tmp.x += Math.sin(player.yaw) * .1;
        tmp.z += Math.cos(player.yaw) * .1;
        flyGlow.position.lerp(tmp, Math.min(1, dt * (c.t < 2 ? 3 : 10)));
        if (a?.pose === 'nightSit') a.nose = smoothstep(c.t, 1.6, 2.1);
        if (c.step === 0 && c.t > 2.1) {
          c.step = 1;
          say(player, 'るん るん', 1.5);
          effects.stamp('fireflyHand');
        }
      } else {
        if (a?.pose === 'nightSit') a.nose = 1 - smoothstep(c.t, 3.6, 4);
        flyGlow.position.y += dt * .7;
      }
    } else {
      // つかまえた！ 着地してから、両手の中で光る。
      if (c.t < .65 || !player.onGround) flyGlow.position.lerp(c.from, .1);
      else if (c.t < 3) {
        player.getPawsWorldPos(flyGlow.position);
        flyGlow.position.y += .05;
        if (a?.pose === 'nightSit') a.cup = 1 - smoothstep(c.t, 2.6, 3);
        if (c.step === 0) {
          c.step = 1;
          say(player, 'るん るん', 1.5);
          effects.stamp('fireflyHand');
        }
      } else {
        flyGlow.position.y += dt * .7;
      }
    }
    const blink = .55 + .45 * Math.max(0, Math.sin(t * 4)) ** 2;
    flyGlow.material.opacity = .95 * blink;
    flyHalo.material.opacity = .28 * blink;
    if (c.t > (player.isGonyani ? 4 : c.miss ? 4.6 : 4)) end(player, companion);
  }

  function end(player, companion) {
    if (!current) return;
    const id = current.id;
    const view = current.view;
    current = null;
    flyGlow.visible = false;
    owlState.nod = 0;
    if (meteor.active && id === 'stars') {
      meteor.active = false;
      meteorMesh.visible = false;
    }
    for (const actor of [player, companion]) {
      if (!actor) continue;
      if (['nightSit', 'dewPeek', 'startle', 'shake', 'pawshake'].includes(actor.activity?.pose)) actor.setActivity(null);
      setLook(actor, null);
    }
    if (id === 'stars' && companion) {
      // 立ちあがって、シートの横へ。
      companion.pos.x += Math.sin(SKY_YAW + Math.PI / 2) * .2;
    }
    if (!player.onGround) {
      player.pos.y = 0;
      player.vel.set(0, 0, 0);
      player.onGround = true;
    }
    effects.focus(null, null);
    // 夜空を見上げたあとは、もとのカメラの角度にもどす（地面の下にもぐらないように）。
    if (id === 'stars') effects.turnCamera(effects.view.yawDeg, Math.max(12, view?.pitchDeg ?? 14));
  }

  return {
    action,
    use,
    update(dt, player, companion, { moving, held, pressed }) {
      const night = effects.night;
      fireflyReady = (world.critters.fireflyCount?.(player) ?? 0) >= 4 ? 2 : Math.max(0, fireflyReady - dt);
      updateOwl(dt, player, night && !effects.rain);
      const morning = effects.phase === 'dawn' || (effects.phase === 'day' && effects.clock < MORNING_END);
      updateDew(dt, player, morning && !effects.rain && !effects.snow);
      updateMeteor(dt);
      jarGlow.material.opacity = (night || effects.evening ? .55 : 0) * (.85 + .15 * Math.sin(performance.now() / 300));
      if (!dewDrop.visible && !dewState.popped) dewDrop.visible = dewCore.visible = glint.visible = dewHalo.visible = true;
      if (!current) {
        wasHeld = Boolean(held);
        return;
      }
      const down = current.armed !== false && ((Boolean(held) && !wasHeld) || Boolean(pressed));
      if (!held) current.armed = true;
      wasHeld = Boolean(held);
      // 歩き出したら、やめる（ホタル・あさつゆ・フクロウは、ひと続きの短い演出なので最後まで）。
      if (moving && current.id === 'stars') {
        end(player, companion);
        return;
      }
      // 星の夜が終わったら（明るくなった・雨がふりだした）、立ちあがる。
      if (current.id === 'stars' && (!night || !clearSky())) {
        end(player, companion);
        return;
      }
      if (current.id === 'stars') updateStars(dt, player, companion, down);
      else if (current.id === 'owl') updateOwlPlay(dt, player, companion);
      else if (current.id === 'dew') updateDewPlay(dt, player, companion);
      else if (current.id === 'firefly') updateFireflyPlay(dt, player, companion);
    },
    jump(player, companion) {
      if (current?.id === 'stars') {
        end(player, companion);
        return false;
      }
      return Boolean(current);
    },
    cancel(player, companion) {
      end(player, companion);
    },
    reset(player, companion) {
      end(player, companion);
    },
    get active() { return Boolean(current); },
    get id() { return current?.id ?? null; },
    get shaking() { return false; },
    get holdsPlayer() { return Boolean(current); },
    get holdsCompanion() { return current?.id === 'stars'; },
    // テスト用。
    get meteor() { return meteor; },
    get owl() { return owl; },
    get dew() { return dewState; },
    blanket: BLANKET,
    owlPerch: OWL,
    launchMeteor,
  };
}
