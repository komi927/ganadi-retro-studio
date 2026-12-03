import { WORLD_HALF } from '../math.js?v=3';

function inside(o, x, z, pad) {
  const dx = x - o.x, dz = z - o.z;
  if (o.r !== undefined) return Math.hypot(dx, dz) < o.r + pad;
  const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
  return Math.abs(lx) < o.hw + pad && Math.abs(lz) < o.hd + pad;
}

// 遊びの演出のカメラ向き（ラジアン）を、候補の中から選ぶ。主役とカメラの間に
// ベンチや木・建物が入らない向きを先に選び、どれもふさがっていれば、いちばん空いている向きにする。
export function pickClearYaw(obstacles, target, yaws, distance = 6.5) {
  let best = yaws[0], bestHits = Infinity;
  for (const yaw of yaws) {
    let hits = 0;
    for (let d = 1.1; d <= distance; d += .5) {
      const x = target.x + Math.sin(yaw) * d, z = target.z + Math.cos(yaw) * d;
      if (Math.abs(x) > WORLD_HALF - .5 || Math.abs(z) > WORLD_HALF - .5) break;
      if (obstacles.some((o) => inside(o, x, z, .3))) hits += d < 3 ? 2 : 1;
    }
    if (hits < bestHits) {
      best = yaw;
      bestHits = hits;
      if (!hits) break;
    }
  }
  return best;
}
