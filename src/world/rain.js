import { THREE } from '../three.js';
import { applyGlowBlending } from './snowfall.js?v=1';
import { pointScale } from './particles.js?v=1';

const SPAN = 22;
const HEIGHT = 11;
const COUNT = 1100;
const RINGS = 96;

// 雨の日に道や広場のふちにできる水たまり。地面の絵と、ふんだかどうかの判定に使う。
export const PUDDLES = [
  { x: .95, z: 4.05, rx: .62, rz: .42, yaw: .3 },
  { x: -7.45, z: -3.95, rx: .7, rz: .45, yaw: -.5 },
  { x: 8.6, z: -3.5, rx: .66, rz: .44, yaw: .25 },
  { x: -7.0, z: 12.7, rx: .75, rz: .48, yaw: .6 },
  { x: 5.3, z: 13.5, rx: .6, rz: .42, yaw: -.4 },
  { x: -7.0, z: -12.7, rx: .72, rz: .5, yaw: -.6 },
  { x: 7.0, z: -12.7, rx: .62, rz: .42, yaw: .6 },
  { x: 14.5, z: -.4, rx: .7, rz: .46, yaw: 1.4 },
  { x: -14.0, z: .2, rx: .66, rz: .44, yaw: 1.5 },
  { x: -15.25, z: 12.5, rx: .52, rz: .36, yaw: .9 },
  { x: .6, z: -15.3, rx: .62, rz: .4, yaw: 0 },
];

// canvas の ellipse と同じ向きで回した楕円の内側か。
export function puddleAt(x, z, slack = 0) {
  for (const p of PUDDLES) {
    const dx = x - p.x, dz = z - p.z;
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const u = dx * c + dz * s, v = -dx * s + dz * c;
    if ((u / (p.rx + slack)) ** 2 + (v / (p.rz + slack)) ** 2 <= 1) return p;
  }
  return null;
}

// 雨すじ・地面ではねる輪・水たまりの波紋。雪と同じく頂点シェーダーで落とし、
// カメラの前の箱の中で循環させる。amount（0〜1）で雨の強さが変わる。
export function createRain(parent, { inPond }) {
  const base = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    base[i * 3] = Math.random() * SPAN;
    base[i * 3 + 1] = Math.random() * HEIGHT;
    base[i * 3 + 2] = Math.random() * SPAN;
    seed[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(base, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const uniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uScale: { value: 300 },
    uMaxSize: { value: 40 },
    uAmount: { value: 0 },
  };
  const material = applyGlowBlending(new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uScale;
      uniform float uMaxSize;
      uniform float uAmount;
      varying float vSeed;
      const vec3 BOX = vec3(${SPAN.toFixed(1)}, ${HEIGHT.toFixed(1)}, ${SPAN.toFixed(1)});
      void main() {
        vec3 p = position;
        float fall = uTime * (10.5 + 4.0 * aSeed);
        p.y -= fall;
        p.x += fall * .1;
        vec3 world = uCenter + mod(p - uCenter + BOX * .5, BOX) - BOX * .5;
        vec4 view = modelViewMatrix * vec4(world, 1.0);
        // 小雨のときは粒を減らす。描かない粒は画面の外へ出して捨てる。
        bool hidden = aSeed > uAmount || world.y < .03 || -view.z < .7;
        gl_Position = hidden ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
        gl_PointSize = min(uScale * (.34 + .14 * aSeed) / max(-view.z, .01), uMaxSize);
        vSeed = aSeed;
      }
    `,
    fragmentShader: `
      varying float vSeed;
      void main() {
        vec2 q = gl_PointCoord - .5;
        float x = abs(q.x + q.y * .1);
        const float W = .03;
        if (x > W) discard;
        float along = 1.0 - abs(q.y) * 2.0;
        float a = smoothstep(0.0, .55, along) * (1.0 - x / W);
        gl_FragColor = vec4(.82, .9, 1.0, a * (.34 + .18 * vSeed));
      }
    `,
  }));
  const streaks = new THREE.Points(geometry, material);
  streaks.name = 'Rainfall';
  streaks.frustumCulled = false;
  streaks.visible = false;
  const forward = new THREE.Vector3();
  streaks.onBeforeRender = (renderer, scene, camera) => {
    uniforms.uScale.value = pointScale(renderer, camera);
    const target = renderer.getRenderTarget();
    uniforms.uMaxSize.value = Math.max(6, (target ? target.height : 600) * .07);
    camera.getWorldDirection(forward);
    uniforms.uCenter.value.copy(camera.position).addScaledVector(forward, SPAN * .4);
    uniforms.uCenter.value.y = Math.max(HEIGHT * .42, camera.position.y * .5);
  };
  parent.add(streaks);

  // ---- 地面ではねる輪と、水たまりの波紋 ----
  const ringPositions = new Float32Array(RINGS * 3);
  const ringAges = new Float32Array(RINGS).fill(1);
  const ringSizes = new Float32Array(RINGS);
  const ringGeometry = new THREE.BufferGeometry();
  ringGeometry.setAttribute('position', new THREE.BufferAttribute(ringPositions, 3).setUsage(THREE.DynamicDrawUsage));
  ringGeometry.setAttribute('aAge', new THREE.BufferAttribute(ringAges, 1).setUsage(THREE.DynamicDrawUsage));
  ringGeometry.setAttribute('aSize', new THREE.BufferAttribute(ringSizes, 1).setUsage(THREE.DynamicDrawUsage));
  const ringUniforms = { uScale: { value: 300 } };
  const ringMaterial = applyGlowBlending(new THREE.ShaderMaterial({
    uniforms: ringUniforms,
    vertexShader: `
      attribute float aAge;
      attribute float aSize;
      uniform float uScale;
      varying float vAge;
      varying float vSquash;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        bool hidden = aAge >= 1.0 || -view.z < .5;
        gl_Position = hidden ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
        gl_PointSize = max(2.0, uScale * aSize * (.4 + .6 * aAge) / max(-view.z, .01));
        // 地面に寝た輪なので、カメラが低いほど上下につぶれて見える。
        vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vSquash = clamp(abs(up.z), .18, 1.0);
        vAge = aAge;
      }
    `,
    fragmentShader: `
      varying float vAge;
      varying float vSquash;
      void main() {
        vec2 q = gl_PointCoord - .5;
        q.y /= vSquash;
        float r = length(q) * 2.0;
        if (r > 1.0) discard;
        float ring = 1.0 - smoothstep(0.0, .2, abs(r - (.4 + .55 * vAge)));
        gl_FragColor = vec4(.86, .94, 1.0, ring * (1.0 - vAge) * .62);
      }
    `,
  }));
  const rings = new THREE.Points(ringGeometry, ringMaterial);
  rings.name = 'RainRings';
  rings.frustumCulled = false;
  rings.visible = false;
  rings.onBeforeRender = (renderer, scene, camera) => { ringUniforms.uScale.value = pointScale(renderer, camera); };
  parent.add(rings);
  let ringNext = 0;
  let ringAwake = false;
  function ring(x, y, z, size = .26) {
    const i = ringNext;
    ringNext = (ringNext + 1) % RINGS;
    ringPositions[i * 3] = x;
    ringPositions[i * 3 + 1] = y;
    ringPositions[i * 3 + 2] = z;
    ringAges[i] = 0;
    ringSizes[i] = size;
    ringAwake = true;
    rings.visible = true;
  }

  let groundTimer = 0;
  let pondTimer = 0;
  const puddleTimers = PUDDLES.map(() => Math.random());
  let enabled = true;

  return {
    ring,
    setVisible(visible) {
      enabled = visible;
      if (!visible) {
        streaks.visible = false;
        rings.visible = false;
      }
    },
    // focus: 雨の輪をはねさせる中心（主人公の位置）。frozen: 池が凍っているか。
    update(dt, timeSec, focus, amount, frozen) {
      uniforms.uTime.value = timeSec % 10000;
      uniforms.uAmount.value = amount;
      streaks.visible = enabled && amount > .01;
      if (enabled && amount > .01 && focus) {
        groundTimer += dt * 30 * amount;
        while (groundTimer >= 1) {
          groundTimer -= 1;
          const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 9.5;
          ring(focus.x + Math.cos(a) * r, .035, focus.z + Math.sin(a) * r, .2 + Math.random() * .08);
        }
        PUDDLES.forEach((p, i) => {
          if (Math.hypot(p.x - focus.x, p.z - focus.z) > 15) return;
          puddleTimers[i] += dt * 3.4 * amount;
          while (puddleTimers[i] >= 1) {
            puddleTimers[i] -= 1;
            const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * .7;
            const u = Math.cos(a) * r * p.rx, v = Math.sin(a) * r * p.rz;
            const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
            ring(p.x + u * c - v * s, .03, p.z + u * s + v * c, .3 + Math.random() * .1);
          }
        });
        if (!frozen) {
          pondTimer += dt * 14 * amount;
          while (pondTimer >= 1) {
            pondTimer -= 1;
            const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 11;
            const x = focus.x + Math.cos(a) * r, z = focus.z + Math.sin(a) * r;
            if (inPond(x, z)) ring(x, .045, z, .34 + Math.random() * .12);
          }
        }
      }
      if (!ringAwake) return;
      let alive = false;
      for (let i = 0; i < RINGS; i++) {
        if (ringAges[i] >= 1) continue;
        ringAges[i] = Math.min(1, ringAges[i] + dt / .46);
        alive = true;
      }
      ringGeometry.attributes.position.needsUpdate = true;
      ringGeometry.attributes.aAge.needsUpdate = true;
      ringGeometry.attributes.aSize.needsUpdate = true;
      ringAwake = alive;
      rings.visible = enabled && alive;
    },
  };
}
