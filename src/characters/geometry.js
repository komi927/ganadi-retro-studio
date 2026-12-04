import { THREE } from '../three.js';
import { S, clamp } from '../math.js';
import { ensureFlatNormalAttribute } from '../graphics/materials.js';
import {
  HEAD_LOCAL_CY, HEAD_CENTER_Y, HEAD_PIVOT_Y, HEAD_RX, HEAD_RY, HEAD_RZ, HEAD_P, FACE_WIDTH, FACE_BOTTOM, FACE_TOP,
} from './design.js';

// 8-sided chamfered squircle ring (puts a crisp FLAT face directly in front for Ganadi's face!)
export const OCT_SQUIRCLE = [
  [-0.56, -0.96], // 0: back-left
  [-0.98, -0.52], // 1: left-back
  [-0.98,  0.52], // 2: left-front
  [-0.60,  0.97], // 3: front-left
  [ 0.60,  0.97], // 4: front-right
  [ 0.98,  0.52], // 5: right-front
  [ 0.98, -0.52], // 6: right-back
  [ 0.56, -0.96], // 7: back-right
];

// 6-sided chunky rounded hexagon ring (ideal for low-poly floppy ears, arms, legs, tail!)
export const HEX_RING = [
  [-0.50, -0.88],
  [-1.00,  0.00],
  [-0.50,  0.88],
  [ 0.50,  0.88],
  [ 1.00,  0.00],
  [ 0.50, -0.88],
];

// 頬の横は立て、額とあごで丸く絞る。
export const HEAD_PROFILE = [
  [-.55, -.90], [-.81, -.75], [-.96, -.42], [-1, .07],
  [-.94, .52], [-.72, .81], [-.39, .97],
  [.39, .97], [.72, .81], [.94, .52], [1, .07],
  [.96, -.42], [.81, -.75], [.55, -.90],
];
export const HEAD_RINGS = [
  { y: -13.4, sx: .50, sz: .49, zOff: -.20 },
  { y: -12.4, sx: .76, sz: .72, zOff: -.10 },
  { y: -10.5, sx: .92, sz: .87, zOff: .10 },
  { y:  -7.1, sx: .96, sz: .98, zOff: .16 },
  { y:  -1.7, sx: .99, sz: 1.02 },
  { y:   4.2, sx: .98, sz: 1.00, zOff: -.08 },
  { y:   8.4, sx: .88, sz: .89, zOff: -.14 },
  { y:  11.8, sx: .66, sz: .67, zOff: -.28 },
  { y:  13.4, sx: .30, sz: .35, zOff: -.38 },
];
export const ROUND_RING = Array.from({ length: 8 }, (_, i) => {
  const angle = -i * Math.PI / 4;
  return [Math.cos(angle), Math.sin(angle)];
});

/**
 * Builds a hand-crafted DS / Blockbench style low-poly faceted BufferGeometry
 * from an arbitrary closed cross-section ring (e.g., OCT_SQUIRCLE or HEX_RING)
 * and explicit vertical profile rings, with clean flat caps and welded smooth+flat normals.
 */
export function createLowPolyLathe(ringSpecs, profileXY, rx, rz, flat = true) {
  const sides = profileXY.length;
  const numRings = ringSpecs.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  // Ring vertices (cols = sides + 1 for clean seam)
  const cols = sides + 1;
  for (let r = 0; r < numRings; r++) {
    const rs = ringSpecs[r];
    const vFrac = r / Math.max(1, numRings - 1);
    const zOff = rs.zOff || 0;
    const xOff = rs.xOff || 0;
    for (let i = 0; i <= sides; i++) {
      const pt = profileXY[i % sides];
      const px = (pt[0] * rx * rs.sx + xOff) * S;
      const py = rs.y * S;
      const pz = (pt[1] * rz * rs.sz + zOff) * S;
      positions.push(px, py, pz);
      uvs.push(i / sides, vFrac);
    }
  }

  // Side band quads
  for (let r = 0; r < numRings - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r * cols + i;
      const b = r * cols + (i + 1);
      const c = (r + 1) * cols + (i + 1);
      const d = (r + 1) * cols + i;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Bottom cap fan (outward normal = -Y)
  const botSpec = ringSpecs[0];
  const botCenterIdx = positions.length / 3;
  positions.push((botSpec.xOff || 0) * S, botSpec.y * S, (botSpec.zOff || 0) * S);
  uvs.push(0.5, 0.0);
  for (let i = 0; i < sides; i++) {
    const v0 = i;
    const v1 = (i + 1) % sides;
    indices.push(botCenterIdx, v1, v0);
  }

  // Top cap fan (outward normal = +Y)
  const topSpec = ringSpecs[numRings - 1];
  const topCenterIdx = positions.length / 3;
  positions.push((topSpec.xOff || 0) * S, topSpec.y * S, (topSpec.zOff || 0) * S);
  uvs.push(0.5, 1.0);
  const topBase = (numRings - 1) * cols;
  for (let i = 0; i < sides; i++) {
    const v0 = topBase + i;
    const v1 = topBase + ((i + 1) % sides);
    indices.push(topCenterIdx, v0, v1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld seam normals before converting to non-indexed with flat normals
  const nAttr = geo.attributes.normal;
  for (let r = 0; r < numRings; r++) {
    const i0 = r * cols;
    const i1 = r * cols + sides;
    let nx = nAttr.getX(i0) + nAttr.getX(i1);
    let ny = nAttr.getY(i0) + nAttr.getY(i1);
    let nz = nAttr.getZ(i0) + nAttr.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    nAttr.setXYZ(i0, nx, ny, nz);
    nAttr.setXYZ(i1, nx, ny, nz);
  }
  nAttr.needsUpdate = true;

  return ensureFlatNormalAttribute(geo, flat);
}

/**
 * ガナディのしっぽ（公式ぬいぐるみの形）。おしりの少し上に、上へ立つ長めのふくらみと、
 * その下で横へ出る小さなふくらみがあり、あいだに食いこみがある（ミトンのような形）。
 * 体に沿うように少し後ろへそりながら立つ。flat=true でローポリ、false でなめらか版。
 */
export const DOG_TAIL_SCALE = 1.1;
export const DOG_TAIL_UPPER = [
  [0.00, 0.30, 0.90, 1.22], [0.15, 1.10, -0.60, 1.28], [0.42, 2.30, -1.35, 1.42],
  [0.72, 3.40, -1.85, 1.38], [0.95, 4.25, -2.15, 1.14],
];
export const DOG_TAIL_LOWER = [
  [0.00, -0.35, 0.60, 1.20], [0.78, -0.60, -1.05, 1.40], [1.30, -0.55, -1.62, 1.16],
];
export function createShortDogTail(flat = true) {
  const sides = flat ? 6 : 14;
  const capRings = flat ? 2 : 4;
  const positions = [];
  const indices = [];
  const up = new THREE.Vector3(0, 1, 0);

  // 中心線と太さの列から、先が丸い管を足す。ky は縦（ねじれの法線方向）のつぶれ具合。
  const addTube = (raw, ky = .86) => {
    const first = positions.length / 3;
    const spec = raw.map((p) => p.map((v) => v * DOG_TAIL_SCALE));
    const pts = spec.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const radii = spec.map((p) => p[3]);
    // 先の丸み：最後の輪の先に、だんだん小さくなる輪を足す。
    const last = pts[pts.length - 1];
    const dirEnd = new THREE.Vector3().subVectors(last, pts[pts.length - 2]).normalize();
    for (let k = 1; k <= capRings; k++) {
      const a = (k / (capRings + 1)) * Math.PI / 2;
      pts.push(last.clone().addScaledVector(dirEnd, Math.sin(a) * radii[radii.length - 1 - (k - 1)] * .9));
      radii.push(Math.cos(a) * spec[spec.length - 1][3]);
    }
    const tip = last.clone().addScaledVector(dirEnd, spec[spec.length - 1][3] * .9);
    const t = new THREE.Vector3();
    const side = new THREE.Vector3();
    const normal = new THREE.Vector3();
    pts.forEach((p, s) => {
      const prev = pts[Math.max(0, s - 1)];
      const next = s === pts.length - 1 ? tip : pts[s + 1];
      t.subVectors(next, prev).normalize();
      side.crossVectors(t, up);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      normal.crossVectors(side, t).normalize();
      for (let i = 0; i < sides; i++) {
        const ang = (i / sides) * Math.PI * 2;
        const c = Math.cos(ang) * radii[s];
        const k = Math.sin(ang) * radii[s] * ky;
        positions.push(
          (p.x + side.x * c + normal.x * k) * S,
          (p.y + side.y * c + normal.y * k) * S,
          (p.z + side.z * c + normal.z * k) * S,
        );
      }
    });
    const tris = [];
    for (let s = 0; s < pts.length - 1; s++) {
      for (let i = 0; i < sides; i++) {
        const a = first + s * sides + i;
        const b = first + s * sides + (i + 1) % sides;
        const c = first + (s + 1) * sides + (i + 1) % sides;
        const d = first + (s + 1) * sides + i;
        tris.push(a, b, c, a, c, d);
      }
    }
    const baseIdx = positions.length / 3;
    positions.push(pts[0].x * S, pts[0].y * S, pts[0].z * S);
    for (let i = 0; i < sides; i++) tris.push(baseIdx, first + (i + 1) % sides, first + i);
    const tipIdx = positions.length / 3;
    positions.push(tip.x * S, tip.y * S, tip.z * S);
    const lastRing = first + (pts.length - 1) * sides;
    for (let i = 0; i < sides; i++) tris.push(tipIdx, lastRing + i, lastRing + (i + 1) % sides);
    // 面が内向きなら、この管だけひっくり返す（側面の最初の三角形で判定）。
    const v = (k) => new THREE.Vector3(positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]);
    const faceN = new THREE.Vector3().subVectors(v(tris[1]), v(tris[0]))
      .cross(new THREE.Vector3().subVectors(v(tris[2]), v(tris[0])));
    const outward = v(tris[0]).sub(pts[0].clone().multiplyScalar(S));
    if (faceN.dot(outward) < 0) {
      for (let k = 0; k < tris.length; k += 3) [tris[k + 1], tris[k + 2]] = [tris[k + 2], tris[k + 1]];
    }
    indices.push(...tris);
  };

  // 上へ立つ長いふくらみと、その下で横へ出る小さなふくらみ。重なったところが食いこみになる。
  addTube(DOG_TAIL_UPPER);
  addTube(DOG_TAIL_LOWER);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(positions.length / 3 * 2).fill(.5), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return ensureFlatNormalAttribute(geo, flat);
}

// 頭の前面の三角形に、正面から投影した表情を重ねる。
export function createLowPolyFacePatchGeometry(head, {
  width = FACE_WIDTH, bottom = FACE_BOTTOM, top = FACE_TOP,
  centerY = HEAD_CENTER_Y, pivotY = HEAD_PIVOT_Y,
} = {}) {
  const triangles = head.index ? head.toNonIndexed() : head;
  const position = triangles.attributes.position;
  const positions = [];
  const uvs = [];
  const normal = new THREE.Triangle();
  const direction = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    normal.a.fromBufferAttribute(position, i);
    normal.b.fromBufferAttribute(position, i + 1);
    normal.c.fromBufferAttribute(position, i + 2);
    if (normal.getNormal(direction).z <= 0.15) continue;
    for (let j = i; j < i + 3; j++) {
      const x = position.getX(j);
      const y = position.getY(j);
      const z = position.getZ(j);
      positions.push(x, y + (centerY - pivotY) * S, z + .10 * S);
      uvs.push(
        .5 + x / (width * S),
        (y / S + centerY - bottom) / (top - bottom)
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  if (triangles !== head) triangles.dispose();
  return geometry;
}

function spow(v, e) {
  return Math.sign(v) * Math.pow(Math.abs(v), e);
}

/**
 * Builds a smooth parametric 3D Superellipsoid BufferGeometry (28x20 segments)
 * with seamless welded seam normals and optional gentle cheek bulge / ear fold.
 */
export function createSuperellipsoidGeometry(rx, ry, rz, p = 2.3, options = {}) {
  const lonSegs = options.lonSegs || 28;
  const latSegs = options.latSegs || 20;
  const cheekBulge = !!options.cheekBulge;
  const foldZ = options.foldZ || 0;
  const e = 2.0 / p;

  const cols = lonSegs + 1;
  const rows = latSegs + 1;
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);

  let ptr = 0;
  let uvPtr = 0;

  for (let j = 0; j <= latSegs; j++) {
    const vFrac = j / latSegs; // 0 = bottom pole, 1 = top pole
    // Slight pole inset prevents zero-length tangents during computeVertexNormals
    const phi = (-0.5 + vFrac) * Math.PI * 0.996;
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    const yNorm = spow(sinP, e); // -1 .. +1
    const y = ry * yNorm;

    // Gentle lower-cheek fullness for faithful Ganadi head silhouette
    let bulge = 1.0;
    if (cheekBulge) {
      const t = (yNorm + 1.0) * 0.5;
      bulge = 1.0 + 0.045 * Math.sin(Math.PI * clamp((0.78 - t) / 0.78, 0.0, 1.0));
    }
    // Optional subtle forward tip fold for floppy puppy ears
    const zFold = foldZ * clamp(-yNorm, -1.0, 1.0);

    for (let i = 0; i <= lonSegs; i++) {
      const uFrac = i / lonSegs;
      // Seam placed cleanly at the back (-Z: theta = -PI .. +PI)
      const theta = -Math.PI + uFrac * Math.PI * 2.0;
      const x = rx * bulge * spow(cosP, e) * spow(Math.sin(theta), e);
      const z = rz * bulge * spow(cosP, e) * spow(Math.cos(theta), e) + zFold;

      positions[ptr++] = x * S;
      positions[ptr++] = y * S;
      positions[ptr++] = z * S;

      uvs[uvPtr++] = uFrac;
      uvs[uvPtr++] = vFrac;
    }
  }

  const indices = [];
  for (let j = 0; j < latSegs; j++) {
    for (let i = 0; i < lonSegs; i++) {
      const a = j * cols + i;
      const b = j * cols + (i + 1);
      const c = (j + 1) * cols + (i + 1);
      const d = (j + 1) * cols + i;
      // Right-handed outward CCW winding
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Smooth-weld seam normals (i=0 & i=lonSegs) and exact pole normals (j=0 & j=latSegs)
  const nAttr = geo.attributes.normal;
  for (let j = 0; j <= latSegs; j++) {
    if (j === 0 || j === latSegs) {
      const py = j === 0 ? -1 : 1;
      for (let i = 0; i <= lonSegs; i++) {
        nAttr.setXYZ(j * cols + i, 0, py, 0);
      }
    } else {
      const idx0 = j * cols;
      const idx1 = j * cols + lonSegs;
      let nx = nAttr.getX(idx0) + nAttr.getX(idx1);
      let ny = nAttr.getY(idx0) + nAttr.getY(idx1);
      let nz = nAttr.getZ(idx0) + nAttr.getZ(idx1);
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      nAttr.setXYZ(idx0, nx, ny, nz);
      nAttr.setXYZ(idx1, nx, ny, nz);
    }
  }
  nAttr.needsUpdate = true;
  return ensureFlatNormalAttribute(geo, false);
}

/**
 * Builds a curved front-surface patch geometry lying on the EXACT front surface
 * of the Ganadi Head superellipsoid, pushed +0.26 units outward along the normal
 * so it conforms tightly to the cheeks & forehead with zero z-fighting!
 */
export function createConformalFacePatchGeometry() {
  const segX = 24;
  const segY = 24;
  const cols = segX + 1;
  const rows = segY + 1;
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);

  const xMin = -FACE_WIDTH / 2, xMax = FACE_WIDTH / 2;
  const yMin = FACE_BOTTOM, yMax = FACE_TOP;

  let ptr = 0;
  let uvPtr = 0;

  for (let j = 0; j <= segY; j++) {
    const v = j / segY; // 0 = bottom (yMin), 1 = top (yMax)
    const yChar = yMin + v * (yMax - yMin);
    const dy = yChar - HEAD_CENTER_Y;
    const yNorm = clamp(dy / HEAD_RY, -0.98, 0.98);
    const t = (yNorm + 1.0) * 0.5;
    const bulge = 1.0 + 0.045 * Math.sin(Math.PI * clamp((0.78 - t) / 0.78, 0.0, 1.0));
    const rxEff = HEAD_RX * bulge;
    const rzEff = HEAD_RZ * bulge;

    for (let i = 0; i <= segX; i++) {
      const u = i / segX; // 0 = left (-10.5), 1 = right (+10.5)
      let x = xMin + u * (xMax - xMin);
      let dyClamped = dy;

      // Keep outer corner vertices hugged inside the front silhouette
      const termX = Math.pow(Math.abs(x) / rxEff, HEAD_P);
      const termY = Math.pow(Math.abs(dyClamped) / HEAD_RY, HEAD_P);
      const sumXY = termX + termY;
      let z = 0;
      if (sumXY < 0.985) {
        z = rzEff * Math.pow(1.0 - sumXY, 1.0 / HEAD_P);
      } else {
        const shrink = Math.pow(0.985 / sumXY, 1.0 / HEAD_P);
        x *= shrink;
        dyClamped *= shrink;
        z = rzEff * Math.pow(0.015, 1.0 / HEAD_P);
      }

      // Approximate outward surface normal & push +0.26 design units outward
      let nx = x / (rxEff * rxEff);
      let ny = dyClamped / (HEAD_RY * HEAD_RY);
      let nz = z / (rzEff * rzEff);
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;

      const push = 0.26;
      const px = x + nx * push;
      const py = (HEAD_LOCAL_CY + dyClamped) + ny * push;
      const pz = z + nz * push;

      positions[ptr++] = px * S;
      positions[ptr++] = py * S;
      positions[ptr++] = pz * S;

      uvs[uvPtr++] = u;
      uvs[uvPtr++] = v;
    }
  }

  const indices = [];
  for (let j = 0; j < segY; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * cols + i;
      const b = j * cols + (i + 1);
      const c = (j + 1) * cols + (i + 1);
      const d = (j + 1) * cols + i;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
