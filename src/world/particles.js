import { THREE } from '../three.js';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';
import { applyGlowBlending } from './snowfall.js?v=1';

const drawSize = new THREE.Vector2();

// 写真用のカメラでも同じ大きさに見えるよう、描画のたびに視野と解像度から粒の大きさを決める。
export function pointScale(renderer, camera) {
  const target = renderer.getRenderTarget();
  const height = target ? target.height : renderer.getDrawingBufferSize(drawSize).y;
  return height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}

// 水しぶき・火の粉・湯気など、光る小さな粒。ひとつの描画でまとめて動かす。
// 光を足すだけなので、キャラ層のアルファ（輪郭線と透過PNG）には混ざらない。
export function createGlowParticles(parent, max = 192) {
  const positions = new Float32Array(max * 3);
  const colors = new Float32Array(max * 3);
  const sizes = new Float32Array(max);
  const alphas = new Float32Array(max);
  const velocities = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const span = new Float32Array(max).fill(1);
  const gravity = new Float32Array(max);
  const drag = new Float32Array(max);
  const geometry = new THREE.BufferGeometry();
  const attribute = (array, size) => new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute(positions, 3));
  geometry.setAttribute('aColor', attribute(colors, 3));
  geometry.setAttribute('aSize', attribute(sizes, 1));
  geometry.setAttribute('aAlpha', attribute(alphas, 1));
  const uniforms = { uScale: { value: 300 } };
  const material = applyGlowBlending(new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      uniform float uScale;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        // 点の大きさは0にできない。描かない粒は画面の外へ出して捨てる。
        bool hidden = aAlpha <= .002 || -view.z < .3;
        gl_Position = hidden ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
        gl_PointSize = max(1.5, uScale * aSize / max(-view.z, .01));
        vColor = aColor;
        vAlpha = aAlpha;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - .5);
        if (d > .5) discard;
        gl_FragColor = vec4(vColor, vAlpha * smoothstep(.5, .22, d));
      }
    `,
  }));
  const points = new THREE.Points(geometry, material);
  points.name = 'GlowParticles';
  points.frustumCulled = false;
  points.onBeforeRender = (renderer, scene, camera) => { uniforms.uScale.value = pointScale(renderer, camera); };
  parent.add(points);

  const color = new THREE.Color();
  let next = 0;
  let awake = false;

  function emit(x, y, z, vx, vy, vz, { tint = '#cdeefa', size = .07, duration = .9, fall = 9.8, slow = 0 } = {}) {
    const i = next;
    next = (next + 1) % max;
    positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
    velocities[i * 3] = vx; velocities[i * 3 + 1] = vy; velocities[i * 3 + 2] = vz;
    color.set(tint);
    colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
    sizes[i] = size;
    life[i] = span[i] = duration;
    gravity[i] = fall;
    drag[i] = slow;
    alphas[i] = 1;
    awake = true;
  }

  // 一点から放射状に飛ばす。up は上向きの速さ、speed は横向きの速さ。
  function burst(at, { count = 12, speed = [.8, 2.2], up = [2.4, 4.6], spread = .12, ...look } = {}) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed[0] + Math.random() * (speed[1] - speed[0]);
      emit(
        at.x + (Math.random() - .5) * spread, at.y, at.z + (Math.random() - .5) * spread,
        Math.cos(a) * s, up[0] + Math.random() * (up[1] - up[0]), Math.sin(a) * s,
        look,
      );
    }
  }

  function update(dt) {
    if (!awake) return;
    let alive = false;
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) {
        alphas[i] = 0;
        continue;
      }
      life[i] -= dt;
      const keep = drag[i] ? Math.pow(1 - drag[i], dt * 60) : 1;
      velocities[i * 3] *= keep;
      velocities[i * 3 + 2] *= keep;
      velocities[i * 3 + 1] = velocities[i * 3 + 1] * (drag[i] && gravity[i] <= 0 ? keep : 1) - gravity[i] * dt;
      positions[i * 3] += velocities[i * 3] * dt;
      positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
      positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;
      // 地面に落ちた水の粒は消える。
      if (gravity[i] > 0 && positions[i * 3 + 1] < .02) life[i] = 0;
      alphas[i] = life[i] > 0 ? Math.min(1, life[i] / span[i] * 2.2) : 0;
      alive = true;
    }
    for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) geometry.attributes[name].needsUpdate = true;
    awake = alive;
  }

  return { emit, burst, update, setVisible(visible) { points.visible = visible; } };
}

// 土やかけらなど、色のついた小さな粒。キャラや小物と同じ描き方で、前後の重なりも正しく出る。
export function createChunkParticles(parent, max = 40) {
  const geometry = ensureFlatNormalAttribute(new THREE.OctahedronGeometry(.055, 0), true);
  const materials = new Map();
  const pool = [];
  let next = 0;
  function materialFor(hex) {
    if (!materials.has(hex)) {
      const c = new THREE.Color(hex);
      materials.set(hex, createCelMaterial(c, c.clone().multiplyScalar(.82), c.clone().multiplyScalar(.6)));
    }
    return materials.get(hex);
  }

  function emit(x, y, z, vx, vy, vz, { tint = '#9C7350', size = 1, duration = 1.4 } = {}) {
    let chunk = pool.length < max ? null : pool[next];
    if (!chunk) {
      chunk = { mesh: new THREE.Mesh(geometry, materialFor(tint)), vel: new THREE.Vector3(), life: 0, span: 1, size: 1, resting: false };
      parent.add(chunk.mesh);
      pool.push(chunk);
    }
    next = (pool.indexOf(chunk) + 1) % max;
    chunk.mesh.material = materialFor(tint);
    chunk.mesh.position.set(x, y, z);
    chunk.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    chunk.mesh.visible = true;
    chunk.vel.set(vx, vy, vz);
    chunk.life = chunk.span = duration;
    chunk.size = size * (.7 + Math.random() * .6);
    chunk.mesh.scale.setScalar(chunk.size);
    chunk.resting = false;
  }

  function update(dt) {
    for (const chunk of pool) {
      if (chunk.life <= 0) continue;
      chunk.life -= dt;
      const { mesh } = chunk;
      if (chunk.life <= 0) {
        mesh.visible = false;
        continue;
      }
      if (!chunk.resting) {
        chunk.vel.y -= 14 * dt;
        mesh.position.addScaledVector(chunk.vel, dt);
        mesh.rotation.x += dt * 9;
        mesh.rotation.z += dt * 6;
        if (mesh.position.y <= .03) {
          mesh.position.y = .03;
          chunk.resting = true;
        }
      }
      // 地面に落ちたら、少しのあいだ残ってから小さくなって消える。
      mesh.scale.setScalar(chunk.size * Math.min(1, chunk.life / (chunk.span * .35)));
    }
  }

  return { emit, update };
}
