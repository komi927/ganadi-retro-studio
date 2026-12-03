import { THREE } from '../three.js';
import { bakeParts, bakedMaterial, partMatrix } from './bake.js?v=1';
import { inPondWater } from './pond.js?v=1';

const ico = (r) => new THREE.IcosahedronGeometry(r, 0);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const tmp = new THREE.Vector3();
const head = new THREE.Vector3();

// 雨の日だけ出てくる、かえるとかたつむり。
// かえるは池や水たまりのそばで鳴き、近づくと跳んで逃げる。じっとしていると頭に乗ってくる。
export function createRainCritters({ parent, lilyPads, frogHomes, snailHomes, onEvent, onCroak, ring }) {
  const group = new THREE.Group();
  group.name = 'RainCritters';
  group.visible = false;
  parent.add(group);
  const state = { rain: false };
  let enabled = true;
  const stillness = new Map();
  const speeds = new Map();
  const lastPositions = new Map();

  // ---------- かえる ----------
  const P = partMatrix;
  const frogGeometry = bakeParts([
    { geometry: ico(.12), color: '#79B957', matrix: P(0, .085, 0, 1.15, .72, 1.25) },
    { geometry: ico(.1), color: '#D7E7A3', matrix: P(0, .06, .05, 1, .52, .95) },
    ...[-1, 1].flatMap((side) => [
      { geometry: ico(.048), color: '#79B957', matrix: P(side * .062, .165, .075) },
      { geometry: ico(.026), color: '#FFFFFF', matrix: P(side * .07, .175, .108) },
      { geometry: ico(.016), color: '#26232B', matrix: P(side * .072, .178, .124) },
      { geometry: box(.055, .045, .15), color: '#69A84B', matrix: P(side * .115, .035, -.07, 1, 1, 1, 0, side * .35, 0) },
      { geometry: box(.04, .07, .04), color: '#69A84B', matrix: P(side * .085, .035, .1) },
    ]),
  ]);
  const frogs = frogHomes.map((home, index) => {
    const mesh = new THREE.Mesh(frogGeometry, bakedMaterial);
    mesh.scale.setScalar(1.55);
    mesh.visible = false;
    group.add(mesh);
    return {
      mesh, home, index, pos: new THREE.Vector3(home.x, home.y || 0, home.z), yaw: Math.random() * 6.3,
      mode: 'sit', timer: 1 + Math.random() * 4, croak: 2 + Math.random() * 5, squash: 0,
      from: new THREE.Vector3(), to: new THREE.Vector3(), hop: 0, hopTime: .45, height: .35, actor: null, then: 'sit',
    };
  });

  function groundAt(x, z) {
    for (const pad of lilyPads) if (Math.hypot(x - pad.x, z - pad.z) < pad.r) return .06;
    return 0;
  }

  function hopTo(frog, x, z, { height = .35, time = .45, then = 'sit' } = {}) {
    frog.mode = 'hop';
    frog.from.copy(frog.pos);
    frog.to.set(x, groundAt(x, z), z);
    frog.hop = 0;
    frog.hopTime = time;
    frog.height = height;
    frog.then = then;
    frog.yaw = Math.atan2(x - frog.pos.x, z - frog.pos.z);
  }

  // 近くの決まった場所の中から、水の中ではないところを選んで跳ぶ。逃げたあとは、少しずつ元の場所へ戻る。
  function wander(frog, awayFrom = null) {
    const homeward = !awayFrom && Math.hypot(frog.pos.x - frog.home.x, frog.pos.z - frog.home.z) > 1.2;
    for (let attempt = 0; attempt < 10; attempt++) {
      const a = awayFrom
        ? Math.atan2(frog.pos.x - awayFrom.x, frog.pos.z - awayFrom.z) + (Math.random() - .5) * 1.2
        : homeward
          ? Math.atan2(frog.home.x - frog.pos.x, frog.home.z - frog.pos.z) + (Math.random() - .5) * .8
          : Math.random() * Math.PI * 2;
      const r = awayFrom ? 1.2 + Math.random() * .7 : .4 + Math.random() * .6;
      const x = frog.pos.x + Math.sin(a) * r, z = frog.pos.z + Math.cos(a) * r;
      if (!homeward && Math.hypot(x - frog.home.x, z - frog.home.z) > (awayFrom ? 3.4 : 1.4)) continue;
      if (inPondWater(x, z) && groundAt(x, z) === 0) {
        // 池のかえるは、こわいと水に飛びこむ。
        if (awayFrom && frog.home.pond) {
          hopTo(frog, x, z, { height: .5, time: .5, then: 'dive' });
          return;
        }
        continue;
      }
      hopTo(frog, x, z, awayFrom ? { height: .5, time: .5 } : {});
      return;
    }
    frog.timer = .8;
  }

  function releaseLook(actor) {
    if (actor && actor.lookOwner === 'frog') {
      actor.lookTarget = null;
      actor.lookOwner = null;
      actor.charmed = false;
    }
  }

  function leaveHead(frog) {
    const actor = frog.actor;
    if (actor) {
      releaseLook(actor);
      if (actor.frog === frog) actor.frog = null;
    }
    frog.actor = null;
    const a = (actor ? actor.yaw : 0) + (Math.random() - .5) * 1.4;
    const x = frog.pos.x + Math.sin(a) * 1.1, z = frog.pos.z + Math.cos(a) * 1.1;
    hopTo(frog, x, z, { height: .4, time: .5 });
  }

  // 主人公の頭（ゴニャニがはすの葉をかざしていれば、葉のまんなか）の上。
  function perchPoint(actor, target) {
    if (actor.umbrellaHold > .6 && actor.getUmbrellaTip) return actor.getUmbrellaTip(target);
    actor.getHeadCrownWorldPos(target);
    target.y += .02;
    return target;
  }

  function updateFrogs(dt, time, actors, listener) {
    for (const frog of frogs) {
      const visible = state.rain && frog.mode !== 'gone';
      frog.mesh.visible = visible;
      if (!state.rain) {
        if (frog.actor) leaveHead(frog);
        frog.mode = 'sit';
        frog.pos.set(frog.home.x, groundAt(frog.home.x, frog.home.z), frog.home.z);
        continue;
      }
      frog.timer -= dt;
      frog.squash = Math.max(0, frog.squash - dt * 3);
      if (frog.mode === 'gone') {
        if (frog.timer <= 0) {
          // しばらくすると、はすの葉の上にまた顔を出す。
          const pad = lilyPads[Math.floor(Math.random() * lilyPads.length)];
          frog.pos.set(pad.x, .06, pad.z);
          frog.mode = 'sit';
          frog.timer = 2 + Math.random() * 3;
          ring?.(pad.x, .05, pad.z, .45);
        }
        continue;
      }
      if (frog.mode === 'sit') {
        // 近づいてきたら跳んで逃げる。走っているともっと遠くから気づく。
        let scared = null;
        for (const actor of actors) {
          if (!actor.root.visible || actor.frog) continue;
          const d = Math.hypot(actor.pos.x - frog.pos.x, actor.pos.z - frog.pos.z);
          const speed = speeds.get(actor) || 0;
          if (d < (speed > 3.6 ? 2.6 : speed > .4 ? 1.5 : .85)) { scared = actor; break; }
        }
        if (scared) {
          wander(frog, scared.pos);
        } else {
          // じっとしているキャラがいれば、頭の上にぴょこんと乗る。
          for (const actor of actors) {
            const still = stillness.get(actor) || 0;
            if (still < 2.8 || actor.frog || actor.butterfly || actor.activity || !actor.onGround || !actor.root.visible) continue;
            if (actor.lookTarget && actor.lookOwner !== 'frog') continue;
            const d = Math.hypot(actor.pos.x - frog.pos.x, actor.pos.z - frog.pos.z);
            if (d > 3.4 || Math.random() > dt * .45) continue;
            frog.actor = actor;
            actor.frog = frog;
            frog.mode = 'climb';
            frog.from.copy(frog.pos);
            frog.hop = 0;
            frog.hopTime = .6;
            break;
          }
        }
        if (frog.mode === 'sit') {
          if (frog.timer <= 0) {
            frog.timer = 3 + Math.random() * 5;
            if (Math.random() < .55) wander(frog);
          }
          frog.croak -= dt;
          if (frog.croak <= 0) {
            frog.croak = 3.5 + Math.random() * 6;
            frog.squash = 1;
            const d = listener ? Math.hypot(listener.x - frog.pos.x, listener.z - frog.pos.z) : 99;
            if (d < 10) onCroak?.(Math.max(.15, 1 - d / 10));
          }
        }
      } else if (frog.mode === 'hop') {
        frog.hop += dt / frog.hopTime;
        const k = Math.min(1, frog.hop);
        frog.pos.lerpVectors(frog.from, frog.to, k);
        frog.pos.y += Math.sin(k * Math.PI) * frog.height;
        if (k >= 1) {
          if (frog.then === 'dive') {
            ring?.(frog.pos.x, .05, frog.pos.z, .6);
            frog.mode = 'gone';
            frog.timer = 6 + Math.random() * 5;
          } else {
            frog.mode = 'sit';
            frog.timer = 2 + Math.random() * 4;
            frog.squash = .6;
          }
        }
      } else if (frog.mode === 'climb' || frog.mode === 'perch') {
        const actor = frog.actor;
        const moved = (speeds.get(actor) || 0) > .45 || !actor.onGround || !actor.root.visible || actor.activity;
        if (moved || (frog.mode === 'perch' && frog.timer <= 0)) {
          leaveHead(frog);
        } else {
          perchPoint(actor, head);
          if (frog.mode === 'climb') {
            frog.hop += dt / frog.hopTime;
            const k = Math.min(1, frog.hop);
            frog.pos.lerpVectors(frog.from, head, k);
            frog.pos.y += Math.sin(k * Math.PI) * .9;
            frog.yaw = actor.yaw;
            if (k >= 1) {
              frog.mode = 'perch';
              frog.timer = 6 + Math.random() * 3;
              frog.squash = 1;
              frog.croak = 1.2;
              if (!actor.lookTarget) {
                actor.lookTarget = frog.pos;
                actor.lookOwner = 'frog';
                actor.charmed = true;
              }
              onEvent?.('frog', actor);
            }
          } else {
            frog.pos.copy(head);
            frog.yaw = actor.yaw;
            frog.croak -= dt;
            if (frog.croak <= 0) {
              frog.croak = 2.2 + Math.random() * 2;
              frog.squash = 1;
              onCroak?.(1);
            }
          }
        }
      }
      const squash = Math.sin(frog.squash * Math.PI);
      frog.mesh.position.copy(frog.pos);
      frog.mesh.rotation.y = frog.yaw;
      frog.mesh.scale.set(1.55 * (1 + squash * .08), 1.55 * (1 - squash * .12 + (frog.mode === 'hop' ? .1 : 0)), 1.55);
    }
  }

  // ---------- かたつむり ----------
  // 体と殻で一つ、二本の目で一つの形にまとめる（目は引っこめるので別）。
  const snailBody = bakeParts([
    { geometry: ico(.055), color: '#D9CDB1', matrix: P(0, .035, .02, .9, .6, 2.4) },
    { geometry: ico(.032), color: '#D9CDB1', matrix: P(0, .07, .12, 1, 1.1, 1) },
    { geometry: ico(.085), color: '#C88B55', matrix: P(0, .12, -.03, .85, 1, 1) },
    { geometry: ico(.055), color: '#E8B67F', matrix: P(.035, .13, -.03, .8, .85, .85) },
    { geometry: ico(.03), color: '#9C6638', matrix: P(.06, .135, -.03, .7, .7, .7) },
  ]);
  const stalkGeometry = bakeParts([-1, 1].flatMap((side) => [
    { geometry: box(.012, .085, .012).translate(0, .042, 0), color: '#D9CDB1', matrix: P(side * .018, 0, 0, 1, 1, 1, 0, 0, side * .3) },
    { geometry: ico(.016), color: '#3A3530', matrix: P(side * (.018 + .09 * Math.sin(.3)), .09 * Math.cos(.3), 0) },
  ]));
  const snails = snailHomes.map((home, index) => {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(snailBody, bakedMaterial));
    const stalk = new THREE.Mesh(stalkGeometry, bakedMaterial);
    stalk.position.set(0, .085, .14);
    stalk.rotation.x = .35;
    root.add(stalk);
    const stalks = [stalk];
    root.scale.setScalar(1.7);
    root.visible = false;
    group.add(root);
    return { root, stalks, home, index, angle: Math.random() * 6.3, position: new THREE.Vector3(home.x, 0, home.z), shy: 0, eyes: 1 };
  });

  function updateSnails(dt, time) {
    for (const snail of snails) {
      snail.root.visible = state.rain;
      if (!state.rain) continue;
      snail.shy = Math.max(0, snail.shy - dt);
      // こわがっている間は止まって、目を引っこめる。
      if (snail.shy <= 0) snail.angle += dt * .1;
      snail.eyes += ((snail.shy > 0 ? .15 : 1) - snail.eyes) * Math.min(1, dt * (snail.shy > 0 ? 12 : 2.5));
      const r = snail.home.r ?? .26;
      snail.position.set(snail.home.x + Math.cos(snail.angle) * r, snail.home.y || 0, snail.home.z + Math.sin(snail.angle) * r);
      snail.root.position.copy(snail.position);
      snail.root.rotation.y = Math.atan2(-Math.sin(snail.angle), Math.cos(snail.angle));
      for (const stalk of snail.stalks) {
        stalk.scale.set(1, Math.max(.12, snail.eyes), 1);
        stalk.rotation.x = .35 + Math.sin(time * 1.3 + snail.index) * .12 * snail.eyes;
      }
    }
  }

  function trackStillness(dt, actors) {
    for (const actor of actors) {
      const last = lastPositions.get(actor);
      const speed = last && dt > 0 ? Math.hypot(actor.pos.x - last.x, actor.pos.z - last.z) / dt : 0;
      if (last) last.copy(actor.pos);
      else lastPositions.set(actor, actor.pos.clone());
      speeds.set(actor, speed);
      const still = actor.onGround && speed < .15 && actor.root.visible && !actor.activity;
      stillness.set(actor, still ? (stillness.get(actor) || 0) + dt : 0);
    }
  }

  return {
    group,
    update(dt, time, actors, listener) {
      if (!state.rain && !frogs.some((frog) => frog.actor)) {
        group.visible = false;
        return;
      }
      group.visible = enabled;
      trackStillness(dt, actors);
      updateFrogs(dt, time, actors, listener);
      updateSnails(dt, time);
    },
    setRain(rain) {
      state.rain = rain;
      if (!rain) for (const frog of frogs) if (frog.actor) leaveHead(frog);
    },
    // 遊びの演出やかくれんぼの間は、頭の上のかえるを下ろして視線を返す。
    release(actor) {
      if (!actor) return;
      if (actor.frog) leaveHead(actor.frog);
      releaseLook(actor);
      stillness.set(actor, 0);
    },
    nearestSnail(position, reach) {
      if (!state.rain) return null;
      let best = null, bestDistance = reach;
      for (const snail of snails) {
        const d = Math.hypot(position.x - snail.position.x, position.z - snail.position.z);
        if (d < bestDistance) { best = snail; bestDistance = d; }
      }
      return best;
    },
    startle(snail, duration = 1.4) { snail.shy = Math.max(snail.shy, duration); },
    setVisible(visible) {
      enabled = visible;
      if (!visible) group.visible = false;
    },
    get frogs() { return frogs; },
    get snails() { return snails; },
  };
}
