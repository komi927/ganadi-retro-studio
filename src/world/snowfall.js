import { THREE } from '../three.js';

const SPAN = 26;
const HEIGHT = 13;
const COUNT = 1500;

// 光だけを足し、キャラ層のアルファには触れない。輪郭線や透過PNGの切り抜きに雪片が混ざらない。
export function applyGlowBlending(material) {
  material.transparent = true;
  material.depthWrite = false;
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = THREE.SrcAlphaFactor;
  material.blendDst = THREE.OneFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
  return material;
}

// 雪片は頂点シェーダーで落とし、カメラの前の箱の中で循環させる。
// 地面は別パスで描くので、地面より下の雪片だけはここで消す。
export function createSnowfall(parent) {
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
    uMaxSize: { value: 8 },
  };
  const material = applyGlowBlending(new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uScale;
      uniform float uMaxSize;
      varying float vSeed;
      const vec3 BOX = vec3(${SPAN.toFixed(1)}, ${HEIGHT.toFixed(1)}, ${SPAN.toFixed(1)});
      void main() {
        vec3 p = position;
        p.y -= uTime * (.55 + .45 * aSeed);
        p.x += sin(uTime * (.5 + .7 * aSeed) + aSeed * 41.0) * .32;
        p.z += cos(uTime * (.4 + .6 * aSeed) + aSeed * 23.0) * .32;
        vec3 world = uCenter + mod(p - uCenter + BOX * .5, BOX) - BOX * .5;
        vec4 view = modelViewMatrix * vec4(world, 1.0);
        // 点の大きさは0にできない。描かない雪片は画面の外へ出して捨てる。
        bool hidden = world.y < .02 || -view.z < .45;
        gl_Position = hidden ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
        gl_PointSize = min(uScale * (.05 + .035 * aSeed) / max(-view.z, .01), uMaxSize);
        vSeed = aSeed;
      }
    `,
    fragmentShader: `
      varying float vSeed;
      void main() {
        float d = length(gl_PointCoord - .5);
        if (d > .5) discard;
        gl_FragColor = vec4(vec3(1.0), (.78 + .22 * vSeed) * smoothstep(.5, .32, d));
      }
    `,
  }));
  const points = new THREE.Points(geometry, material);
  points.name = 'Snowfall';
  points.frustumCulled = false;
  points.visible = false;

  const forward = new THREE.Vector3();
  const size = new THREE.Vector2();
  // 写真用のカメラでも同じ大きさに見えるよう、描画のたびに視野と解像度から粒の大きさを決める。
  points.onBeforeRender = (renderer, scene, camera) => {
    const target = renderer.getRenderTarget();
    const height = target ? target.height : renderer.getDrawingBufferSize(size).y;
    uniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    uniforms.uMaxSize.value = Math.max(3, height * .014);
    camera.getWorldDirection(forward);
    uniforms.uCenter.value.copy(camera.position).addScaledVector(forward, SPAN * .42);
    uniforms.uCenter.value.y = Math.max(HEIGHT * .42, camera.position.y * .5);
  };
  parent.add(points);

  return {
    setVisible(visible) { points.visible = visible; },
    update(timeSec) { uniforms.uTime.value = timeSec % 10000; },
    get visible() { return points.visible; },
  };
}
