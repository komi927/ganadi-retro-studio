import { THREE } from '../three.js';
import { WORLD_HALF, RAD, clamp } from '../math.js?v=3';
import { playSfx } from '../audio.js?v=11';

// 低いもの（h: 上面の高さ）は、足がその高さまで上がっていれば横にぶつからない。
// noStand のもの（ふたの開いた箱など）は、上を飛びこえられるが上には立てない。
const STEP_UP = .06;
const STAND_MARGIN = .18;

// Circle against tree trunks and oriented boxes. Resolve along the closest face
// when a spawn or an existing saved position starts inside the obstacle.
// feet: 足もとの高さ。ジャンプ中や台の上では、低いものの上を通りぬける。
export function resolveGroundContact(pos, obstacles, radius = .55, limit = WORLD_HALF - .9, feet = 0) {
  pos.x = clamp(pos.x, -limit, limit);
  pos.z = clamp(pos.z, -limit, limit);
  for (const o of obstacles) {
    if (o.h !== undefined && feet >= o.h - STEP_UP) continue;
    const dx = pos.x - o.x, dz = pos.z - o.z;
    if (o.r !== undefined) {
      const distance = Math.hypot(dx, dz);
      if (distance >= radius + o.r) continue;
      pos.x = o.x + (distance ? dx/distance : 1) * (radius + o.r);
      pos.z = o.z + (distance ? dz/distance : 0) * (radius + o.r);
      continue;
    }
    const x = dx*o.c - dz*o.s, z = dx*o.s + dz*o.c;
    if (Math.abs(x) >= o.hw + radius || Math.abs(z) >= o.hd + radius) continue;
    const nx = x - clamp(x, -o.hw, o.hw), nz = z - clamp(z, -o.hd, o.hd);
    const d = Math.hypot(nx,nz);
    if (d >= radius) continue;
    let pushX = 0, pushZ = 0;
    if (d > .00001) {
      pushX = nx * (radius-d)/d;
      pushZ = nz * (radius-d)/d;
    } else if (o.hw - Math.abs(x) < o.hd - Math.abs(z)) {
      pushX = (Math.sign(x) || 1)*(o.hw + radius) - x;
    } else {
      pushZ = (Math.sign(z) || 1)*(o.hd + radius) - z;
    }
    pos.x += pushX*o.c + pushZ*o.s;
    pos.z += -pushX*o.s + pushZ*o.c;
  }
}

// 足もとより低い台のうち、真下にあるいちばん高いものの上面。なければ地面（0）。
export function supportHeight(pos, obstacles, feet) {
  let top = 0;
  for (const o of obstacles) {
    if (o.h === undefined || o.noStand || o.h > feet || o.h <= top) continue;
    const dx = pos.x - o.x, dz = pos.z - o.z;
    if (o.r !== undefined) {
      if (Math.hypot(dx, dz) > o.r + STAND_MARGIN) continue;
    } else {
      const x = dx * o.c - dz * o.s, z = dx * o.s + dz * o.c;
      if (Math.abs(x) > o.hw + STAND_MARGIN || Math.abs(z) > o.hd + STAND_MARGIN) continue;
    }
    top = o.h;
  }
  return top;
}

export function createWorldInteractions(world, setBubble, onEvent = () => {}) {
  const { obstacles, ballState, cushionState, riceState, spawnRiceSparkles } = world;

  function interactWithWorld(ch, dt, isPlayer) {
    // 台の上から歩いて出たら、そこから落ちる。
    const standing = supportHeight(ch.pos, obstacles, ch.pos.y + .05);
    if (!ch.onGround || ch.vel.y !== 0 || ch.pos.y > standing + .001) {
      const before = ch.pos.y;
      ch.vel.y -= 22.0 * dt;
      ch.pos.y += ch.vel.y * dt;
      // 落ちていく途中で、足の下を通った台の上に着地する。
      const floor = ch.vel.y <= 0 ? supportHeight(ch.pos, obstacles, before + .05) : 0;
      if (ch.pos.y <= floor) {
        ch.pos.y = floor;
        ch.vel.y = 0;
        ch.onGround = true;
      } else {
        ch.onGround = false;
      }
    }

    resolveGroundContact(ch.pos, obstacles, .55, WORLD_HALF - .9, ch.pos.y);

    // Bouncy Pink Cushion Trampoline
    const dCush = Math.hypot(ch.pos.x - cushionState.pos.x, ch.pos.z - cushionState.pos.z);
    if (dCush < cushionState.radius + 0.25 && ch.pos.y < 0.55 && ch.vel.y <= 0) {
      ch.vel.y = 11.4;
      ch.onGround = false;
      cushionState.squash = 1.0;
      if (isPlayer) {
        playSfx('boing');
        onEvent('cushion', ch);
      }
    }

    // Kick Red Beach Ball
    const bdx = ballState.pos.x - ch.pos.x;
    const bdz = ballState.pos.z - ch.pos.z;
    const bd = Math.hypot(bdx, bdz);
    const kickR = ballState.radius + 0.56;
    if (bd < kickR && Math.abs(ballState.pos.y - ch.pos.y) < 1.2 && bd > 0.001) {
      const nx = bdx / bd, nz = bdz / bd;
      ballState.pos.x = ch.pos.x + nx * kickR;
      ballState.pos.z = ch.pos.z + nz * kickR;
      const pSpd = Math.hypot(ch.vel.x, ch.vel.z);
      // Big snowballs are heavy: they roll a shorter way and barely hop.
      const heft = Math.sqrt(ballState.weight || 1);
      const pwr = Math.max(4.8, pSpd * 1.45 + 2.4) / heft;
      ballState.vel.x = nx * pwr + ch.vel.x * 0.35 / heft;
      ballState.vel.z = nz * pwr + ch.vel.z * 0.35 / heft;
      ballState.vel.y = Math.max(ballState.vel.y, (4.3 + pSpd * 0.35) / (ballState.weight || 1));
      if (isPlayer) playSfx('kick');
    }

    // Steaming White Rice Bowl (白いごはん / 쌀밥!)
    const dRice = Math.hypot(ch.pos.x - riceState.pos.x, ch.pos.z - riceState.pos.z);
    if (dRice < riceState.radius + 0.72) {
      if (isPlayer && riceState.cooldown <= 0) {
        riceState.cooldown = 2.6;
        if (ch.isGonyani) {
          setBubble('…', 1.6);
        } else {
          riceState.hop = 0.44;
          ch.vel.y = Math.max(ch.vel.y, 6.4);
          ch.onGround = false;
          spawnRiceSparkles(riceState.pos);
          setBubble('もぐ もぐ', 2.2);
          playSfx('eat');
          onEvent('rice', ch);
        }
      } else if (!isPlayer && ch.onGround && Math.random() < dt * 2.5) {
        ch.vel.y = 5.5;
        ch.onGround = false;
      }
    }
  }
  return interactWithWorld;
}

export function movePlayer(player, appState, dt) {
  // Combine Keyboard (WASD/Arrows) + Analog Left-Thumb Joystick (Camera-Relative 360°)
  let inX = 0, inZ = 0, moveMag = 0;
  const k = appState.keys;
  if (k['KeyW'] || k['ArrowUp'])    inZ -= 1;
  if (k['KeyS'] || k['ArrowDown'])  inZ += 1;
  if (k['KeyA'] || k['ArrowLeft'])  inX -= 1;
  if (k['KeyD'] || k['ArrowRight']) inX += 1;

  if (inX !== 0 || inZ !== 0) {
    const len = Math.hypot(inX, inZ);
    inX /= len;
    inZ /= len;
    moveMag = 1.0;
  } else if (appState.joy.mag > 0.12) {
    const jLen = Math.hypot(appState.joy.x, appState.joy.y) || 1;
    inX = appState.joy.x / jLen;
    inZ = appState.joy.y / jLen;
    moveMag = clamp((appState.joy.mag - 0.12) / (0.78 - 0.12), 0.30, 1.0);
  }

  const moving = moveMag > 0;
  const sprinting = moving && !!(k['ShiftLeft'] || k['ShiftRight'] || appState.dashLock || appState.joy.autoDash);

  if (moving) {
    const yawRad = appState.yawDeg * RAD;
    const sinY = Math.sin(yawRad), cosY = Math.cos(yawRad);
    const wx = inX * cosY + inZ * sinY;
    const wz = -inX * sinY + inZ * cosY;

    const baseSpd = player.quadMode ? 5.1 : 4.2;
    const spd = sprinting ? baseSpd * 1.68 : baseSpd * moveMag;
    if (player.onIce) {
      // 凍った池の上では、ゆっくり加速してつるつるすべる。
      const grip = Math.min(1, dt * 2.2);
      player.vel.x += (wx * spd - player.vel.x) * grip;
      player.vel.z += (wz * spd - player.vel.z) * grip;
    } else {
      player.vel.x = wx * spd;
      player.vel.z = wz * spd;
    }

    const targetYaw = Math.atan2(wx, wz);
    let dy = targetYaw - player.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    player.yaw += dy * Math.min(1, dt * 14);
  } else {
    // 地面ではすぐ止まる。空中（ぶらんこから飛んだときなど）と氷の上では勢いが残る。
    const damp = Math.pow(player.onIce ? .45 : (player.onGround ? 0.001 : .55), dt);
    player.vel.x *= damp;
    player.vel.z *= damp;
  }

  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;
  return { moving, sprinting };
}

// 二匹は頭が大きいので、足もとの距離ではなく頭の位置で間をあける。歩くと頭が前に出るため。
// HEAD_GAP は耳まで入れて頭どうしが重ならない距離、FEET_GAP は体どうしの距離。
export const HEAD_GAP = 1.6;
const FEET_GAP = 1.15;
const headAt = new THREE.Vector3();

// pinned: 遊びの途中などで、その場から動かしてはいけないキャラ。
export function updateCrowd(player, companion, crowd, ballState, interactWithWorld, dt, { pinned = [], obstacles = null } = {}) {
  // Autonomous AI Crowd Ganadis
  const allChars = companion ? [player, companion, ...crowd] : [player, ...crowd];
  for (let i = 0; i < crowd.length; i++) {
    const npc = crowd[i];
    npc.aiTimer -= dt;
    if (npc.aiTimer <= 0) {
      npc.aiTimer = 1.2 + Math.random() * 2.4;
      const r = Math.random();
      if (r < 0.52) npc.aiMode = 'chaseBall';
      else if (r < 0.86) {
        npc.aiMode = 'wander';
        npc.aiTargetYaw = Math.random() * Math.PI * 2;
      } else {
        npc.aiMode = 'idle';
      }
      if (npc.onGround && Math.random() < 0.30) {
        npc.vel.y = 6.2;
        npc.onGround = false;
      }
    }

    let wantX = 0, wantZ = 0;
    if (npc.aiMode === 'chaseBall') {
      const dx = ballState.pos.x - npc.pos.x;
      const dz = ballState.pos.z - npc.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.7) { wantX = dx / d; wantZ = dz / d; }
    } else if (npc.aiMode === 'wander') {
      wantX = Math.sin(npc.aiTargetYaw);
      wantZ = Math.cos(npc.aiTargetYaw);
    }

    const npcSpd = npc.quadMode ? 3.5 : 2.8;
    npc.vel.x += (wantX * npcSpd - npc.vel.x) * Math.min(1, dt * 5);
    npc.vel.z += (wantZ * npcSpd - npc.vel.z) * Math.min(1, dt * 5);
    npc.pos.x += npc.vel.x * dt;
    npc.pos.z += npc.vel.z * dt;

    const curSpd = Math.hypot(npc.vel.x, npc.vel.z);
    if (curSpd > 0.3) {
      const ty = Math.atan2(npc.vel.x, npc.vel.z);
      let dy = ty - npc.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      npc.yaw += dy * Math.min(1, dt * 10);
    }

    interactWithWorld(npc, dt, false);
    npc.updateAnimation(dt, curSpd, curSpd > 3.2, false);
  }

  // キャラどうしがすり抜けないように押しあう。主人公は押されず、相手がよける。
  // 遊びで動けない相手には、主人公の方が止められる。どちらも動けないときは遊びの配置にまかせる。
  const heads = allChars.map((ch) => {
    if (!ch.headMesh || !ch.root.visible) return { x: 0, z: 0, y: ch.pos.y + 1.5 };
    ch.root.updateMatrixWorld(true);
    ch.headMesh.getWorldPosition(headAt);
    return { x: headAt.x - ch.pos.x, z: headAt.z - ch.pos.z, y: headAt.y };
  });
  for (let i = 0; i < allChars.length; i++) {
    for (let j = i + 1; j < allChars.length; j++) {
      const a = allChars[i], b = allChars[j];
      // 高さが大きくちがう（ジャンプで飛びこえる、台の上にいる）ときは押さない。
      if (Math.abs(a.pos.y - b.pos.y) > 1.3) continue;
      const fx = b.pos.x - a.pos.x, fz = b.pos.z - a.pos.z;
      const feet = Math.hypot(fx, fz);
      const ha = heads[i], hb = heads[j];
      const hx = fx + hb.x - ha.x, hz = fz + hb.z - ha.z;
      const head = Math.abs(ha.y - hb.y) < .9 ? Math.hypot(hx, hz) : Infinity;
      const headPush = HEAD_GAP - head, feetPush = FEET_GAP - feet;
      if (headPush <= 0 && feetPush <= 0) continue;
      const aPinned = pinned.includes(a), bPinned = pinned.includes(b);
      if (aPinned && bPinned) continue;
      let shareA = .5;
      if (aPinned || (a === player && !bPinned)) shareA = 0;
      else if (bPinned || b === player) shareA = 1;
      const byHead = headPush >= feetPush;
      const length = byHead ? head : feet;
      const nx = length > .001 ? (byHead ? hx : fx) / length : 1, nz = length > .001 ? (byHead ? hz : fz) / length : 0;
      const push = byHead ? headPush : feetPush;
      a.pos.x -= nx * push * shareA; a.pos.z -= nz * push * shareA;
      b.pos.x += nx * push * (1 - shareA); b.pos.z += nz * push * (1 - shareA);
      if (obstacles) {
        if (shareA > 0) resolveGroundContact(a.pos, obstacles, .55, WORLD_HALF - .9, a.pos.y);
        if (shareA < 1) resolveGroundContact(b.pos, obstacles, .55, WORLD_HALF - .9, b.pos.y);
      }
    }
  }
}
