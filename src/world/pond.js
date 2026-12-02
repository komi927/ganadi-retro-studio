// 森のテントの南にある「ひだまり池」。桟橋・飛び石・小島の位置と、水に入ったかどうかの判定。
export const POND = { x: -18.5, z: 19.8, rx: 4.8, rz: 3.5 };
export const PIER = { x: -17.3, z0: 15.9, z1: 18.75, hw: .55 };
export const ISLET = { x: -21.2, z: 21.2, r: .95 };

// 北西の岸から小島まで。ていねいに歩けば渡れる間隔に置く。
const shore = { x: -23.05, z: 17.85 };
export const STONES = [.24, .46, .68].map((k) => ({
  x: shore.x + (ISLET.x - shore.x) * k,
  z: shore.z + (ISLET.z - shore.z) * k,
  r: .44,
}));
export const STONE_SHORE = shore;

export function pondLevel(x, z) {
  const dx = (x - POND.x) / POND.rx;
  const dz = (z - POND.z) / POND.rz;
  return dx * dx + dz * dz;
}

export function onPier(x, z, slack = .1) {
  return Math.abs(x - PIER.x) <= PIER.hw + slack && z >= PIER.z0 - .3 && z <= PIER.z1 + slack;
}

export function onIslet(x, z, slack = .12) {
  return Math.hypot(x - ISLET.x, z - ISLET.z) <= ISLET.r + slack;
}

export function onFooting(x, z, slack = .14) {
  return onPier(x, z, slack) || onIslet(x, z, slack) || STONES.some((s) => Math.hypot(x - s.x, z - s.z) <= s.r + slack);
}

// 縁のぎりぎりは岸として扱い、足元に何もない水面だけを「落ちた」とみなす。
export function inPondWater(x, z) {
  return pondLevel(x, z) < .88 && !onFooting(x, z);
}

// 相方や広場の子たちは池に入らない。楕円の外まで押し戻す。
export function keepOutOfPond(pos, radius = .45) {
  const u = (pos.x - POND.x) / (POND.rx + radius);
  const v = (pos.z - POND.z) / (POND.rz + radius);
  const d = Math.hypot(u, v);
  if (d >= 1) return false;
  const k = d > 1e-4 ? 1 / d : 1;
  pos.x = POND.x + (d > 1e-4 ? u : 1) * k * (POND.rx + radius);
  pos.z = POND.z + (d > 1e-4 ? v : 0) * k * (POND.rz + radius);
  return true;
}
