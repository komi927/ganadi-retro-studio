import { THREE } from '../three.js';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';
import { playSfx } from '../audio.js?v=13';
import { applyGlowBlending } from './snowfall.js?v=1';
import { bakeParts, bakedMaterial, partMatrix } from './bake.js?v=1';

const WING_COLORS = ['#FFFFFF', '#FFE48A', '#BFE2FF', '#FFC6DC', '#FFD7A6'];
const FIREFLIES = 64;
const tmp = new THREE.Vector3();
const head = new THREE.Vector3();

function cel(geometry) {
  return ensureFlatNormalAttribute(geometry, true);
}

// 広場の小さな生きもの。昼はちょうちょとすずめ、夕方は水辺にホタル。
// キャラの動きを見て寄ってきたり、逃げたりする。
export function createCritters({ parent, flowerPatches, birdSpots, fireflyZones, isFree, onEvent, onDrop }) {
  const group = new THREE.Group();
  group.name = 'Critters';
  parent.add(group);
  const state = { day: true, snow: false, evening: false, birds: true };
  // キャラごとに、どれだけ立ち止まっているか・どれだけの速さで動いているかを覚える。
  // 相方は位置を直接動かすので、速さは位置の差から求める。
  const stillness = new Map();
  const speeds = new Map();
  const lastPositions = new Map();
  const speedOf = (actor) => speeds.get(actor) || 0;

  // ---------- ちょうちょ ----------
  const wingGeometry = new THREE.BufferGeometry();
  wingGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, .17, 0, -.1, .2, 0, .05,
    0, 0, 0, .2, 0, .05, .1, 0, .13,
  ], 3));
  const bodyGeometry = cel(new THREE.BoxGeometry(.028, .028, .13));
  const bodyMaterial = createCelMaterial('#5B5560', '#433E4A', '#2C2933');
  const butterflies = [];
  for (let i = 0; i < 9; i++) {
    const patch = flowerPatches[i % flowerPatches.length];
    const color = WING_COLORS[i % WING_COLORS.length];
    const wingMaterial = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const root = new THREE.Group();
    root.add(new THREE.Mesh(bodyGeometry, bodyMaterial));
    const left = new THREE.Mesh(wingGeometry, wingMaterial);
    const right = new THREE.Mesh(wingGeometry, wingMaterial);
    right.scale.x = -1;
    root.add(left, right);
    root.scale.setScalar(.95);
    group.add(root);
    const pos = new THREE.Vector3(patch.x + (Math.random() - .5) * 2, .7 + Math.random() * .6, patch.z + (Math.random() - .5) * 2);
    butterflies.push({
      root, left, right, home: patch, pos, vel: new THREE.Vector3(), target: pos.clone(),
      mode: 'wander', timer: Math.random() * 2, phase: Math.random() * 10, actor: null, swatted: false,
    });
  }

  function releaseLook(actor) {
    if (actor && actor.lookOwner === 'critter') {
      actor.lookTarget = null;
      actor.lookOwner = null;
      actor.charmed = false;
    }
  }

  function holdLook(actor, point) {
    if (actor.lookTarget && actor.lookOwner !== 'critter') return false;
    actor.lookTarget = point;
    actor.lookOwner = 'critter';
    actor.charmed = true;
    return true;
  }

  function flee(fly, from) {
    if (fly.actor) {
      if (fly.mode === 'perch') releaseLook(fly.actor);
      if (fly.actor.butterfly === fly) fly.actor.butterfly = null;
    }
    fly.mode = 'flee';
    fly.timer = 1.1 + Math.random() * .5;
    tmp.subVectors(fly.pos, from).setY(0);
    if (tmp.lengthSq() < 1e-4) tmp.set(Math.random() - .5, 0, Math.random() - .5);
    tmp.normalize();
    fly.vel.set(tmp.x * 2.6, 1.9, tmp.z * 2.6);
    fly.actor = null;
  }

  function updateButterflies(dt, time, actors) {
    const visible = state.day;
    for (const fly of butterflies) {
      fly.root.visible = visible;
      if (!visible) {
        if (fly.actor) {
          if (fly.mode === 'perch') releaseLook(fly.actor);
          if (fly.actor.butterfly === fly) fly.actor.butterfly = null;
        }
        fly.mode = 'wander';
        fly.actor = null;
        continue;
      }
      fly.timer -= dt;
      const flap = fly.mode === 'perch' ? .55 + .5 * Math.sin(time * 2.2 + fly.phase) : .9 * Math.sin(time * 19 + fly.phase);
      fly.left.rotation.z = flap;
      fly.right.rotation.z = -flap;

      // 走ってくるキャラからは、さっと逃げる。
      for (const actor of actors) {
        if (fly.mode !== 'flee' && fly.actor !== actor && speedOf(actor) > 3.6 && actor.pos.distanceTo(fly.pos) < 1.7) flee(fly, actor.pos);
      }

      if (fly.mode === 'wander') {
        if (fly.timer <= 0) {
          fly.timer = 1 + Math.random() * 1.6;
          fly.target.set(fly.home.x + (Math.random() - .5) * 4.4, .45 + Math.random() * 1.1, fly.home.z + (Math.random() - .5) * 4.4);
        }
        // 立ち止まったキャラの頭に、ときどき寄っていく。
        for (const actor of actors) {
          const still = stillness.get(actor) || 0;
          if (still < 2.2 || actor.butterfly || !actor.root.visible || actor.activity?.pose === 'swing') continue;
          if (actor.pos.distanceTo(fly.pos) > 6.5 || Math.random() > dt * .32) continue;
          fly.mode = 'approach';
          fly.actor = actor;
          actor.butterfly = fly;
          break;
        }
        tmp.subVectors(fly.target, fly.pos);
        fly.vel.addScaledVector(tmp, dt * 2.2).multiplyScalar(Math.pow(.35, dt));
        fly.pos.addScaledVector(fly.vel, dt);
        fly.pos.y += Math.sin(time * 5.3 + fly.phase) * .18 * dt;
      } else if (fly.mode === 'approach' || fly.mode === 'perch') {
        const actor = fly.actor;
        const moved = speedOf(actor) > .5 || !actor.onGround || !actor.root.visible;
        if (moved || (fly.mode === 'perch' && fly.timer <= 0)) {
          flee(fly, actor.pos);
          continue;
        }
        actor.getHeadCrownWorldPos(head);
        head.y += .03;
        if (fly.mode === 'approach') {
          tmp.subVectors(head, fly.pos);
          const distance = tmp.length();
          if (distance < .1) {
            fly.mode = 'perch';
            fly.timer = 6 + Math.random() * 4;
            fly.swatted = false;
            fly.swatAt = 1.5 + Math.random() * .8;
            holdLook(actor, fly.pos);
            onEvent?.('butterfly', actor);
          } else {
            fly.pos.addScaledVector(tmp, Math.min(1, dt * 1.9 / Math.max(distance, .2)));
            fly.pos.y += Math.sin(time * 6 + fly.phase) * .1 * dt;
          }
        } else {
          fly.pos.copy(head);
          // ゴニャニは少し見つめてから、前足でちょいっと払う。
          if (actor.isGonyani && !fly.swatted && !actor.activity) {
            fly.swatAt -= dt;
            if (fly.swatAt <= 0) {
              fly.swatted = true;
              flee(fly, actor.pos);
              actor.setActivity('swat');
              actor.swatClear = .55;
              onEvent?.('swat', actor);
              continue;
            }
          }
        }
      } else if (fly.mode === 'flee') {
        fly.vel.y -= dt * .8;
        fly.pos.addScaledVector(fly.vel, dt);
        if (fly.timer <= 0) {
          fly.mode = 'wander';
          fly.timer = 0;
        }
      }
      // 地面にもぐらない。
      fly.pos.y = Math.max(.25, Math.min(3.2, fly.pos.y));
      fly.root.position.copy(fly.pos);
      if (fly.vel.lengthSq() > .02 && fly.mode !== 'perch') fly.root.rotation.y = Math.atan2(fly.vel.x, fly.vel.z);
      else if (fly.mode === 'perch') fly.root.rotation.y = fly.actor.yaw;
    }
  }

  // ---------- すずめ ----------
  // 体・頭・左右の羽の4つにまとめて焼きこむ（すずめが増えても描画の回数が少ない）。
  const ico = (r) => new THREE.IcosahedronGeometry(r, 0);
  const birdBody = bakeParts([
    { geometry: ico(.11), color: '#B48761', matrix: partMatrix(0, .11, 0, 1, .85, 1.3) },
    { geometry: ico(.085), color: '#EFE0C4', matrix: partMatrix(0, .085, .03, .9, .7, 1.05) },
    { geometry: new THREE.BoxGeometry(.065, .02, .13), color: '#86603F', matrix: partMatrix(0, .13, -.17, 1, 1, 1, -.45) },
  ]);
  const birdHead = bakeParts([
    { geometry: ico(.072), color: '#A87650', matrix: partMatrix(0, 0, 0) },
    { geometry: new THREE.ConeGeometry(.024, .065, 4).rotateX(Math.PI / 2), color: '#EDA944', matrix: partMatrix(0, -.005, .085) },
    { geometry: new THREE.BoxGeometry(.02, .02, .01), color: '#26232B', matrix: partMatrix(-.045, .012, .055) },
    { geometry: new THREE.BoxGeometry(.02, .02, .01), color: '#26232B', matrix: partMatrix(.045, .012, .055) },
  ]);
  const birdWing = bakeParts([{ geometry: new THREE.BoxGeometry(.13, .016, .15).translate(.065, 0, 0), color: '#946C4A', matrix: partMatrix(0, 0, 0) }]);
  function makeBird() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    body.add(new THREE.Mesh(birdBody, bakedMaterial));
    const headGroup = new THREE.Group();
    headGroup.position.set(0, .19, .1);
    body.add(headGroup);
    headGroup.add(new THREE.Mesh(birdHead, bakedMaterial));
    const wings = [-1, 1].map((side) => {
      const wing = new THREE.Mesh(birdWing, bakedMaterial);
      wing.position.set(side * .06, .15, -.01);
      wing.scale.x = side;
      body.add(wing);
      return wing;
    });
    root.scale.setScalar(1.35);
    group.add(root);
    return { root, body, headGroup, wings };
  }
  const flocks = birdSpots.slice(0, 2).map((spot, index) => {
    const birds = [0, 1, 2].map((k) => ({
      ...makeBird(),
      offset: new THREE.Vector2(Math.cos(k * 2.1 + index) * .55, Math.sin(k * 2.1 + index) * .55),
      pos: new THREE.Vector3(), yaw: Math.random() * 6.3, hop: 0, hopTimer: Math.random() * 2, peck: 0, from: new THREE.Vector3(), to: new THREE.Vector3(),
    }));
    const flock = { birds, spot: { ...spot }, mode: 'ground', flight: 0, duration: 2.6, chirp: 1 + Math.random() * 3 };
    for (const bird of birds) bird.pos.set(spot.x + bird.offset.x, 0, spot.z + bird.offset.y);
    return flock;
  });

  function takeOff(flock, scarer) {
    const choices = birdSpots.filter((spot) => Math.hypot(spot.x - flock.spot.x, spot.z - flock.spot.z) > 8
      && !flocks.some((other) => other !== flock && Math.hypot(other.spot.x - spot.x, other.spot.z - spot.z) < 4));
    const next = choices[Math.floor(Math.random() * choices.length)] || birdSpots[0];
    if (Math.random() < .3) onDrop?.('feather', new THREE.Vector3(flock.spot.x, 0, flock.spot.z));
    flock.mode = 'fly';
    flock.flight = 0;
    flock.duration = 2.3 + Math.random() * .8;
    for (const bird of flock.birds) {
      bird.from.copy(bird.pos);
      bird.to.set(next.x + bird.offset.x, 0, next.z + bird.offset.y);
    }
    flock.spot = { ...next };
    playSfx('chirp', { volume: .9 });
    onEvent?.('sparrow', scarer);
  }

  function updateBirds(dt, time, actors, listener) {
    for (const flock of flocks) {
      const visible = state.birds;
      for (const bird of flock.birds) bird.root.visible = visible;
      if (!visible) continue;
      if (flock.mode === 'ground') {
        for (const actor of actors) {
          const running = speedOf(actor) > 3.6;
          const near = Math.hypot(actor.pos.x - flock.spot.x, actor.pos.z - flock.spot.z);
          if (actor.root.visible && near < (running ? 4.2 : 2.6)) {
            takeOff(flock, actor);
            break;
          }
        }
      }
      if (flock.mode === 'ground') {
        flock.chirp -= dt;
        if (flock.chirp <= 0) {
          flock.chirp = 2.5 + Math.random() * 4;
          const d = listener ? Math.hypot(listener.x - flock.spot.x, listener.z - flock.spot.z) : 99;
          if (d < 11) playSfx('chirp', { volume: Math.max(.15, 1 - d / 11), pitch: .9 + Math.random() * .25 });
        }
        for (const bird of flock.birds) {
          bird.hopTimer -= dt;
          if (bird.hopTimer <= 0 && bird.hop <= 0) {
            bird.hopTimer = .7 + Math.random() * 1.8;
            if (Math.random() < .55) {
              bird.hop = .26;
              bird.yaw += (Math.random() - .5) * 1.6;
            } else {
              bird.peck = .45;
            }
          }
          if (bird.hop > 0) {
            bird.hop = Math.max(0, bird.hop - dt);
            const step = dt * .9;
            bird.pos.x += Math.sin(bird.yaw) * step;
            bird.pos.z += Math.cos(bird.yaw) * step;
            // 群れの中心から離れすぎない。
            const ox = bird.pos.x - flock.spot.x, oz = bird.pos.z - flock.spot.z;
            if (Math.hypot(ox, oz) > 1.3) bird.yaw = Math.atan2(-ox, -oz);
          }
          bird.peck = Math.max(0, bird.peck - dt);
          const lift = bird.hop > 0 ? Math.sin((1 - bird.hop / .26) * Math.PI) * .09 : 0;
          bird.root.position.set(bird.pos.x, lift, bird.pos.z);
          bird.root.rotation.y = bird.yaw;
          bird.headGroup.rotation.x = bird.peck > 0 ? Math.sin((1 - bird.peck / .45) * Math.PI) * .9 : 0;
          bird.body.rotation.x = bird.peck > 0 ? Math.sin((1 - bird.peck / .45) * Math.PI) * .25 : 0;
          for (const wing of bird.wings) wing.rotation.z = 0;
        }
      } else {
        flock.flight += dt;
        const k = Math.min(1, flock.flight / flock.duration);
        for (const [index, bird] of flock.birds.entries()) {
          const kk = Math.min(1, Math.max(0, k * 1.08 - index * .04));
          bird.pos.lerpVectors(bird.from, bird.to, kk * kk * (3 - 2 * kk));
          const height = Math.sin(kk * Math.PI) * 3.6;
          bird.root.position.set(bird.pos.x, height, bird.pos.z);
          bird.yaw = Math.atan2(bird.to.x - bird.from.x, bird.to.z - bird.from.z);
          bird.root.rotation.y = bird.yaw;
          bird.body.rotation.x = kk < .5 ? -.3 : .15;
          const beat = Math.sin(time * 34 + index) * .9;
          bird.wings[0].rotation.z = beat;
          bird.wings[1].rotation.z = -beat;
        }
        if (k >= 1) {
          flock.mode = 'ground';
          flock.chirp = .4;
        }
      }
    }
    // 近くのすずめを、ゴニャニはじっと目で追う。
    for (const actor of actors) {
      if (!actor.isGonyani) continue;
      const still = stillness.get(actor) || 0;
      let nearest = null, best = 7;
      for (const flock of flocks) {
        if (flock.mode !== 'ground' || !state.birds) continue;
        const d = Math.hypot(actor.pos.x - flock.spot.x, actor.pos.z - flock.spot.z);
        if (d < best) { best = d; nearest = flock.birds[0]; }
      }
      if (nearest && still > .4 && !actor.butterfly) {
        if (!actor.birdWatch) actor.birdWatch = new THREE.Vector3();
        actor.birdWatch.copy(nearest.root.position).setY(.15);
        holdLook(actor, actor.birdWatch);
      } else if (actor.lookTarget && actor.lookTarget === actor.birdWatch) {
        releaseLook(actor);
      }
    }
  }

  // ---------- ホタル ----------
  const flyPositions = new Float32Array(FIREFLIES * 3);
  const flyGlow = new Float32Array(FIREFLIES);
  const fireflies = [];
  for (let i = 0; i < FIREFLIES; i++) {
    const zone = fireflyZones[i % fireflyZones.length];
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * zone.r;
    const home = new THREE.Vector3(zone.x + Math.cos(a) * r, .35 + Math.random() * 1.3, zone.z + Math.sin(a) * r);
    fireflies.push({ home, pos: home.clone(), phase: Math.random() * 20, speed: .5 + Math.random() * .7 });
  }
  const flyGeometry = new THREE.BufferGeometry();
  flyGeometry.setAttribute('position', new THREE.BufferAttribute(flyPositions, 3));
  flyGeometry.setAttribute('aGlow', new THREE.BufferAttribute(flyGlow, 1));
  const flyUniforms = { uScale: { value: 300 }, uMaxSize: { value: 8 } };
  const flyMaterial = applyGlowBlending(new THREE.ShaderMaterial({
    uniforms: flyUniforms,
    vertexShader: `
      attribute float aGlow;
      uniform float uScale;
      uniform float uMaxSize;
      varying float vGlow;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = -view.z < .3 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
        gl_PointSize = min(uScale * .11 / max(-view.z, .01), uMaxSize);
        vGlow = aGlow;
      }
    `,
    fragmentShader: `
      varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - .5);
        if (d > .5) discard;
        float core = smoothstep(.5, .0, d);
        gl_FragColor = vec4(vec3(.86, 1.0, .52), vGlow * core * core);
      }
    `,
  }));
  const flyPoints = new THREE.Points(flyGeometry, flyMaterial);
  flyPoints.frustumCulled = false;
  const flySize = new THREE.Vector2();
  flyPoints.onBeforeRender = (renderer, scene, camera) => {
    const target = renderer.getRenderTarget();
    const height = target ? target.height : renderer.getDrawingBufferSize(flySize).y;
    flyUniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    flyUniforms.uMaxSize.value = Math.max(3, height * .012);
  };
  group.add(flyPoints);

  // まわりに集まっているホタルの数（キャラごと）。夜の遊び（そっとすくう）で使う。
  let lastGathered = new Map();
  function updateFireflies(dt, time, actors) {
    flyPoints.visible = state.evening;
    if (!state.evening) {
      lastGathered = new Map();
      return;
    }
    // じっとしているキャラのまわりに、近くのホタルが集まってくる。
    const calm = actors.filter((actor) => (stillness.get(actor) || 0) > 1.4 && actor.root.visible);
    const gathered = new Map();
    for (const [i, fly] of fireflies.entries()) {
      let goal = fly.home;
      for (const actor of calm) {
        if (actor.pos.distanceTo(fly.home) > 6.5) continue;
        const a = fly.phase * 1.7 + time * .35 * fly.speed;
        tmp.set(actor.pos.x + Math.cos(a) * (.75 + (i % 3) * .3), .5 + (i % 5) * .25, actor.pos.z + Math.sin(a) * (.75 + (i % 3) * .3));
        goal = tmp;
        gathered.set(actor, (gathered.get(actor) || 0) + (fly.pos.distanceTo(goal) < 1.2 ? 1 : 0));
        break;
      }
      const wobbleX = Math.sin(time * .7 * fly.speed + fly.phase) * .55;
      const wobbleY = Math.sin(time * 1.1 * fly.speed + fly.phase * 2) * .25;
      const wobbleZ = Math.cos(time * .6 * fly.speed + fly.phase * 3) * .55;
      const follow = Math.min(1, dt * (goal === fly.home ? .6 : 1.2));
      fly.pos.x += (goal.x + wobbleX - fly.pos.x) * follow;
      fly.pos.y += (goal.y + wobbleY - fly.pos.y) * follow;
      fly.pos.z += (goal.z + wobbleZ - fly.pos.z) * follow;
      flyPositions[i * 3] = fly.pos.x;
      flyPositions[i * 3 + 1] = Math.max(.15, fly.pos.y);
      flyPositions[i * 3 + 2] = fly.pos.z;
      const blink = Math.max(0, Math.sin(time * 1.6 * fly.speed + fly.phase));
      flyGlow[i] = .18 + .82 * blink * blink * blink;
    }
    flyGeometry.attributes.position.needsUpdate = true;
    flyGeometry.attributes.aGlow.needsUpdate = true;
    for (const [actor, count] of gathered) {
      if (count >= 5) onEvent?.('firefly', actor);
    }
    lastGathered = gathered;
  }

  function trackStillness(dt, actors) {
    for (const actor of actors) {
      const last = lastPositions.get(actor);
      const speed = last && dt > 0 ? Math.hypot(actor.pos.x - last.x, actor.pos.z - last.z) / dt : 0;
      if (last) last.copy(actor.pos);
      else lastPositions.set(actor, actor.pos.clone());
      speeds.set(actor, speed);
      // つりの最中も「じっとしている」うちに入る。ちょうちょやホタルが寄ってくる。
      const calmPose = !actor.activity || actor.activity.pose === 'fish';
      const still = actor.onGround && speed < .15 && actor.root.visible && calmPose;
      stillness.set(actor, still ? (stillness.get(actor) || 0) + dt : 0);
      if (actor.swatClear > 0) {
        actor.swatClear -= dt;
        if (actor.swatClear <= 0 && actor.activity?.pose === 'swat') actor.setActivity(null);
      }
    }
  }

  return {
    group,
    // actors: 広場にいるキャラ（主人公と相方）。listener は音の聞こえる位置。
    update(dt, time, actors, listener) {
      trackStillness(dt, actors);
      updateButterflies(dt, time, actors);
      updateBirds(dt, time, actors, listener);
      updateFireflies(dt, time, actors);
    },
    // 雨の日は、ちょうちょもすずめもホタルも雨宿りをしている。
    setWeather({ evening, snow, rain = false }) {
      state.evening = evening && !snow && !rain;
      state.day = !evening && !snow && !rain;
      state.birds = !rain;
      state.snow = snow;
    },
    // かくれんぼや遊びの演出の間は、キャラの視線を返す。
    release(actor) {
      if (!actor) return;
      if (actor.butterfly) {
        flee(actor.butterfly, actor.pos);
        actor.butterfly = null;
      }
      releaseLook(actor);
      stillness.set(actor, 0);
    },
    setVisible(visible) {
      group.visible = visible;
    },
    get butterflies() { return butterflies; },
    fireflyCount(actor) { return lastGathered.get(actor) || 0; },
    // いちばん近いホタルの位置（3m より遠ければ null）。
    nearestFirefly(pos, out) {
      let best = null, bestD = 3;
      for (const fly of fireflies) {
        const d = fly.pos.distanceTo(pos);
        if (d < bestD) { best = fly; bestD = d; }
      }
      return best ? out.copy(best.pos) : null;
    },
    get flocks() { return flocks; },
    isFree,
  };
}
