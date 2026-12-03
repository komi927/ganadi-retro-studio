import { THREE } from '../three.js';
import { puddleAt } from './rain.js?v=1';
import { CAMPFIRE, SWING } from './woodland.js?v=11';
import { pickClearYaw } from './camera-view.js?v=1';

const { smoothstep } = THREE.MathUtils;
const tmp = new THREE.Vector3();
const WATER = '#d4efff';

function angleTo(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

// 雨の日のできごと。水たまり・かさ・あいあいがさ・かたつむり、雨あがりのにじときのこ。
// かたつむりを見るのは決定ボタン（E）の遊び。ほかは歩いているだけで起きる。
export function createRainPlay({ world, effects }) {
  const { woodland, rainCritters } = world;
  const snack = woodland.places.find((p) => p.id === 'snack');
  // 雨のかからない場所。屋根の下と、葉のしげった木の下。
  const shelters = [
    { x: SWING.x - .7, z: SWING.z, r: 2.9 },
    ...world.trees.map((tree) => ({ x: tree.x, z: tree.z, r: tree.r * 1.6 })),
    ...woodland.fruitTrees.map((tree) => ({ x: tree.x, z: tree.z, r: 1.5 * tree.scale })),
    { place: snack, hw: 1.95, z0: -1.4, z1: 1.7 },
  ];
  function sheltered(pos) {
    for (const s of shelters) {
      if (s.place) {
        const dx = pos.x - s.place.x, dz = pos.z - s.place.z;
        const c = Math.cos(s.place.yaw), si = Math.sin(s.place.yaw);
        const x = dx * c - dz * si, z = dx * si + dz * c;
        if (Math.abs(x) < s.hw && z > s.z0 && z < s.z1) return true;
      } else if (Math.hypot(pos.x - s.x, pos.z - s.z) < s.r) {
        return true;
      }
    }
    return false;
  }

  let raining = false;
  let rainTime = 0;
  let current = null;
  let bow = null;
  let bowWait = 0;
  let mushroomTimer = 30;
  const share = { time: 0, said: false, dog: null, cat: null, look: new THREE.Vector3() };
  const walkers = new Map();

  function say(actor, text, duration = 1.6) {
    effects.bubble(actor, text, duration);
  }

  function setLook(actor, point, owner = 'rain') {
    if (!actor) return;
    if (point) {
      actor.lookTarget = point;
      actor.lookOwner = owner;
    } else if (actor.lookOwner === owner) {
      actor.lookTarget = null;
      actor.lookOwner = null;
      actor.charmed = false;
    }
  }

  function splash(position, power = 1) {
    world.glow.burst(tmp.set(position.x, .06, position.z), {
      count: Math.round(10 * power), speed: [.6 * power, 1.7 * power], up: [1.6, 3.2 * power], tint: WATER, size: .06, duration: .7,
    });
    world.rain.ring(position.x, .03, position.z, .45 * power);
    effects.sfx('puddle', { volume: .55 + .3 * power, pitch: .9 + Math.random() * .25 });
  }

  // ---------- 水たまり ----------
  function walkerState(actor) {
    if (!walkers.has(actor)) walkers.set(actor, { inside: null, step: 0, stomps: [], last: actor.pos.clone(), speed: 0, still: 0, cheered: 0 });
    return walkers.get(actor);
  }

  function updatePuddles(dt, actor, isPlayer, staged) {
    const st = walkerState(actor);
    st.speed = dt > 0 ? Math.hypot(actor.pos.x - st.last.x, actor.pos.z - st.last.z) / dt : 0;
    st.last.copy(actor.pos);
    st.cheered = Math.max(0, st.cheered - dt);
    const grounded = actor.onGround && actor.pos.y < .05 && actor.root.visible;
    const puddle = raining && grounded && !staged && !actor.activity ? puddleAt(actor.pos.x, actor.pos.z, .04) : null;
    const entered = puddle && st.inside !== puddle;
    st.inside = puddle;
    if (!puddle) {
      st.still = 0;
      return;
    }
    if (actor.isGonyani) {
      // ゴニャニは足がぬれるのがきらい。歩いてきたら、ぴょんと跳びこえる。
      if (entered && st.speed > .6) {
        actor.vel.y = 4.4;
        actor.onGround = false;
        if (isPlayer) {
          const boost = 1.25;
          actor.vel.x *= boost;
          actor.vel.z *= boost;
          effects.stamp('puddleHop');
        }
        effects.sfx('jump', { volume: .45, pitch: 1.2 });
        return;
      }
      // 水たまりの中で立ち止まってしまったら、前足をぷるぷるふる。
      st.still = st.speed < .2 ? st.still + dt : 0;
      if (isPlayer && st.still > .5 && !actor.activity) {
        st.still = -2.5;
        actor.setActivity('pawshake');
        actor.pawshakeClear = .95;
        say(actor, '…', 1.3);
        splash(actor.pos, .5);
      }
      return;
    }
    // ガナディは、ぴちゃぴちゃするのが大好き。
    st.step -= dt;
    if (entered || (st.speed > .5 && st.step <= 0)) {
      st.step = st.speed > 4 ? .2 : .3;
      splash(actor.pos, st.speed > 4 ? 1.25 : .85);
      if (isPlayer) {
        const now = performance.now() / 1000;
        st.stomps = st.stomps.filter((at) => now - at < 4);
        st.stomps.push(now);
        if (st.stomps.length >= 5 && st.cheered <= 0) {
          st.cheered = 6;
          say(actor, 'るん るん', 1.4);
          effects.stamp('puddle');
        }
      }
    }
  }

  // ---------- あいあいがさ ----------
  function endShare() {
    if (share.cat) share.cat.umbrellaShare = null;
    if (share.dog) {
      setLook(share.dog, null);
      share.dog.sheltered = false;
    }
    share.time = 0;
    share.said = false;
    share.dog = share.cat = null;
  }

  function updateShare(dt, player, companion, staged) {
    if (!raining || !companion || staged || current || bow) {
      endShare();
      return;
    }
    const cat = player.isGonyani ? player : companion;
    const dog = player.isGonyani ? companion : player;
    const calm = (actor) => actor.onGround && !actor.activity && walkerState(actor).speed < .25 && actor.root.visible;
    const close = cat.pos.distanceTo(dog.pos) < 1.95;
    if (!close || !calm(cat) || !calm(dog) || cat.umbrellaHold < .8 || dog.sharedNap || cat.sharedNap) {
      endShare();
      return;
    }
    share.cat = cat;
    share.dog = dog;
    share.time += dt;
    if (share.time > 1.4) {
      cat.umbrellaShare = { x: dog.pos.x, z: dog.pos.z, amount: 1 };
      dog.sheltered = true;
      cat.getUmbrellaTip(share.look);
      share.look.y -= .2;
      if (!dog.lookTarget || dog.lookOwner === 'rain') setLook(dog, share.look);
      dog.charmed = share.time > 2.2;
    }
    if (!share.said && share.time > 2.4) {
      share.said = true;
      say(dog, dog.isGonyani ? '…' : 'るん るん', 1.5);
      setTimeout(() => { if (share.cat === cat) say(cat, '…', 1.3); }, 900);
      effects.stamp('umbrella');
    }
  }

  // ---------- かたつむりを見る ----------
  function action(player) {
    if (current) return null;
    if (!raining || !player.onGround) return null;
    const snail = rainCritters.nearestSnail(player.pos, 1.3);
    if (!snail) return null;
    return { id: 'snail', label: '🐌 かたつむりを見る', near: Math.hypot(player.pos.x - snail.position.x, player.pos.z - snail.position.z) - .5 };
  }

  function prepare(actor) {
    if (!actor) return;
    effects.release(actor);
    actor.cancelFidget();
    const emote = actor.emotes.find((em) => em.id === actor.activeEmote);
    if (emote?.form || emote?.pose === 'sleep' || emote?.pose === 'sit') actor.setEmote('normal');
  }

  function startSnail(player, companion) {
    const snail = rainCritters.nearestSnail(player.pos, 1.3);
    if (!snail) return;
    prepare(player);
    endShare();
    const angle = angleTo(snail.position, player.pos);
    const reach = .78;
    player.pos.set(snail.position.x + Math.sin(angle) * reach, 0, snail.position.z + Math.cos(angle) * reach);
    player.vel.set(0, 0, 0);
    player.onGround = true;
    player.yaw = angle + Math.PI;
    const look = new THREE.Vector3(snail.position.x, .12, snail.position.z);
    current = { id: 'snail', t: 0, step: 0, snail, look };
    player.setActivity('peek', { lean: 0 });
    setLook(player, look, 'play');
    if (companion) setLook(companion, look, 'play');
    // しゃがんだ横顔と、かたつむりが一度に見える向きから。相方はカメラから見て奥に立つ。
    const center = new THREE.Vector3((snail.position.x + player.pos.x) / 2, 0, (snail.position.z + player.pos.z) / 2);
    const camYaw = pickClearYaw(world.obstacles, center, [1.75, -1.75, 2.3, -2.3, 1.3, -1.3].map((turn) => angle + turn));
    const watch = camYaw + Math.PI + (Math.sin(camYaw - angle) > 0 ? -.8 : .8);
    effects.focus({
      point: center,
      companion: new THREE.Vector3(snail.position.x + Math.sin(watch) * 1.7, 0, snail.position.z + Math.cos(watch) * 1.7),
      width: 3.4, height: 3.1, centerY: .95,
    });
    effects.turnCamera(THREE.MathUtils.radToDeg(camYaw), 14);
  }

  function updateSnail(dt, player, companion) {
    const c = current;
    c.t += dt;
    if (player.activity?.pose === 'peek') player.activity.lean = .85 * smoothstep(c.t, 0, .45) * (1 - smoothstep(c.t, 3.3, 3.7));
    const beats = player.isGonyani ? [
      [.55, () => rainCritters.startle(c.snail, 1.5)],
      [1.0, () => say(player, '…', 1.2)],
      [2.25, () => {
        // ゴニャニは、そっと前足でつついてみる。
        player.setActivity('swat');
        player.swatClear = .5;
        rainCritters.startle(c.snail, 1.2);
      }],
      [2.75, () => {
        if (player.activity?.pose !== 'peek') player.setActivity('peek', { lean: .85 });
        say(player, '…', 1.2);
      }],
      [3.3, () => effects.stamp('snail')],
    ] : [
      [.55, () => rainCritters.startle(c.snail, 1.5)],
      [.9, () => say(player, 'デュ？', 1.2)],
      [2.3, () => say(player, 'るん るん', 1.3)],
      [3.3, () => effects.stamp('snail')],
    ];
    while (c.step < beats.length && c.t >= beats[c.step][0]) beats[c.step++][1]();
    if (companion && c.t > 1.6 && c.t - dt <= 1.6) say(companion, companion.isGonyani ? '…' : 'デュ？', 1.1);
    if (c.t >= 3.8) end(player, companion);
  }

  function end(player, companion) {
    if (!current) return;
    if (['peek', 'swat'].includes(player.activity?.pose)) player.setActivity(null);
    setLook(player, null, 'play');
    setLook(companion, null, 'play');
    current = null;
    effects.focus(null);
  }

  // ---------- 雨あがりのにじ ----------
  function startBow(player, companion) {
    world.startRainbow(effects.camera);
    effects.sfx('chime');
    effects.toast('🌈 雨があがって、にじが出た');
    effects.stamp('rainbow');
    if (!player || effects.busy) return;
    const look = world.rainbowLookPoint(player.pos, new THREE.Vector3());
    bow = { t: 0, step: 0, look, pitch: effects.view.pitchDeg };
    for (const actor of [player, companion]) {
      if (!actor) continue;
      effects.release(actor);
      actor.cancelFidget();
      // にじの方を向いて、見上げる。
      actor.yaw = Math.atan2(look.x - actor.pos.x, look.z - actor.pos.z);
      setLook(actor, look, 'play');
    }
    bow.focus = {
      point: new THREE.Vector3(player.pos.x, 0, player.pos.z),
      companion: companion ? companion.pos.clone() : null,
      width: 6.5, height: 5.2, centerY: 2.7,
    };
    effects.focus(bow.focus);
    effects.turnCamera(effects.view.yawDeg, 3);
  }

  function endBow(player, companion) {
    if (!bow) return;
    // 途中でほかの遊びが始まっていたら、そちらのカメラはそのままにする。
    const mine = effects.currentFocus === bow.focus || !effects.currentFocus;
    if (mine) effects.turnCamera(effects.view.yawDeg, bow.pitch);
    setLook(player, null, 'play');
    setLook(companion, null, 'play');
    if (effects.currentFocus === bow.focus) effects.focus(null);
    bow = null;
  }

  function updateBow(dt, player, companion, moving) {
    bow.t += dt;
    if (moving) {
      endBow(player, companion);
      return;
    }
    const beats = [
      [1.1, () => say(player, player.isGonyani ? '…' : 'るん るん', 1.6)],
      [1.9, () => companion && say(companion, companion.isGonyani ? '…' : 'るん るん', 1.4)],
    ];
    while (bow.step < beats.length && bow.t >= beats[bow.step][0]) beats[bow.step++][1]();
    if (bow.t > 4.8) endBow(player, companion);
  }

  // 雨あがりには、木の根もとにきのこが生える。
  function sproutMushrooms(count) {
    const roots = [
      ...world.trees, ...woodland.fruitTrees.map((t) => ({ x: t.x, z: t.z, r: .8 })),
      { x: SWING.x, z: SWING.z, r: .7 }, { x: -24, z: -16, r: .8 }, { x: -24, z: 5, r: .8 }, { x: CAMPFIRE.x - 2.15, z: CAMPFIRE.z - .95, r: .6 },
    ];
    let placed = 0;
    for (let attempt = 0; attempt < 40 && placed < count; attempt++) {
      const root = roots[Math.floor(Math.random() * roots.length)];
      const a = Math.random() * Math.PI * 2, r = (root.r || .7) + .55 + Math.random() * .6;
      const x = root.x + Math.cos(a) * r, z = root.z + Math.sin(a) * r;
      if (!world.isFree(x, z)) continue;
      if (world.treasures.items.some((item) => Math.hypot(item.root.position.x - x, item.root.position.z - z) < 1.6)) continue;
      effects.drop('mushroom', tmp.set(x, 0, z));
      placed++;
    }
  }

  return {
    action,
    use(player, companion) {
      if (action(player)?.id === 'snail') startSnail(player, companion);
    },
    // 雨がふりだした・やんだときに呼ぶ。
    // quiet: 雪に変わるときなど、にじもきのこも出さない。
    setRain(rain, { quiet = false } = {}) {
      if (rain === raining) return;
      raining = rain;
      if (rain) {
        rainTime = 0;
        bowWait = 0;
        mushroomTimer = 30;
        return;
      }
      // しばらく雨をふらせてからやむと、にじが出る。
      if (rainTime >= 10 && !quiet) {
        bowWait = 2.4;
        sproutMushrooms(3);
      }
    },
    update(dt, player, companion, { moving, staged, playing }) {
      if (raining) {
        rainTime += dt;
        mushroomTimer -= dt;
        if (mushroomTimer <= 0) {
          mushroomTimer = 35 + Math.random() * 20;
          sproutMushrooms(1);
        }
      }
      for (const actor of [player, companion]) {
        if (!actor) continue;
        actor.rain = raining;
        if (actor !== share.dog) actor.sheltered = raining && sheltered(actor.pos);
      }
      if (player.pawshakeClear > 0) {
        player.pawshakeClear -= dt;
        if (player.pawshakeClear <= 0 && player.activity?.pose === 'pawshake') player.setActivity(null);
      }
      updatePuddles(dt, player, true, staged || Boolean(current));
      // 演出でカメラが決まっている間は、相方は跳ばない（着地の処理が止まっているため）。
      if (companion) updatePuddles(dt, companion, false, staged || Boolean(effects.currentFocus));
      updateShare(dt, player, companion, staged);
      if (bowWait > 0) {
        bowWait -= dt;
        if (bowWait <= 0) startBow(staged || current || playing ? null : player, companion);
      }
      if (bow) updateBow(dt, player, companion, moving);
      if (!current) return;
      if (moving || !raining) {
        end(player, companion);
        return;
      }
      updateSnail(dt, player, companion);
    },
    cancel(player, companion) {
      end(player, companion);
      endBow(player, companion);
      endShare();
      if (player?.activity?.pose === 'pawshake') player.setActivity(null);
    },
    jump(player, companion) {
      end(player, companion);
      return false;
    },
    reset(player, companion) {
      this.cancel(player, companion);
    },
    sheltered,
    get sharing() { return share.time > 1.4; },
    get active() { return Boolean(current); },
    get id() { return current?.id ?? null; },
    get holdsPlayer() { return Boolean(current); },
    // にじを見上げている間は、相方もにじの方を向いたまま。
    get holdsCompanion() { return Boolean(bow); },
    get shaking() { return false; },
    get beat() { return Boolean(bow); },
  };
}
