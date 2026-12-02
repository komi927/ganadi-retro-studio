import { THREE } from '../three.js';

// 小物の部品を、頂点カラーの一つの形にまとめる。描画の回数を減らし、
// 森の小物と同じく、光の当たり方を頂点の色に焼きこむ。
const LIGHT = new THREE.Vector3(-.45, .85, .35).normalize();
const point = new THREE.Vector3();
const normal = new THREE.Vector3();
const color = new THREE.Color();
const normalMatrix = new THREE.Matrix3();

export const bakedMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });

// parts: [{ geometry, color, matrix }]（matrix はまとめた形の中での位置・回転・大きさ）
export function bakeParts(parts) {
  const positions = [], colors = [];
  for (const part of parts) {
    const source = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    if (!source.attributes.normal) source.computeVertexNormals();
    const pos = source.attributes.position, nor = source.attributes.normal;
    normalMatrix.getNormalMatrix(part.matrix);
    color.set(part.color);
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(part.matrix);
      normal.fromBufferAttribute(nor, i).applyNormalMatrix(normalMatrix);
      const shade = .78 + .22 * Math.max(-.6, normal.dot(LIGHT));
      positions.push(point.x, point.y, point.z);
      colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

// 位置・回転・大きさから行列を作る小さな手伝い。
const euler = new THREE.Euler();
const quaternion = new THREE.Quaternion();
const scaleVector = new THREE.Vector3();
export function partMatrix(x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  euler.set(rx, ry, rz);
  quaternion.setFromEuler(euler);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), quaternion, scaleVector.set(sx, sy, sz));
}
