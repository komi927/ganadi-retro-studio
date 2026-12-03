import { THREE } from '../three.js';
import { S, WORLD_HALF, clamp } from '../math.js?v=3';
import { OCT_SQUIRCLE, createLowPolyLathe } from '../characters/geometry.js';
import { playSfx } from '../audio.js?v=12';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';
import { SWING, buildWoodland } from './woodland.js?v=11';
import { buildPlaza } from './plaza.js?v=10';
import { resolveGroundContact } from './physics.js?v=21';
import { createSnowfall } from './snowfall.js?v=1';
import { createSnowmen } from './snowman.js?v=1';
import { groundShadowHex, rainSkyColors, skyColors } from './atmosphere.js?v=2';
import { createCritters } from './critters.js?v=9';
import { createTreasures } from './treasures.js?v=2';
import { ISLET, POND, inPondWater, keepOutOfPond, pondLevel } from './pond.js?v=1';
import { createRain } from './rain.js?v=1';
import { createRainCritters } from './rain-critters.js?v=4';
import { createChunkParticles, createGlowParticles } from './particles.js?v=1';
import { bakeParts, bakedMaterial, partMatrix } from './bake.js?v=1';

const BALL_RADIUS = 0.34;
const SNOWBALL_MAX = 0.95;
// 雪玉は転がった距離の分だけ太る。2〜3回蹴ると雪だるまの胴になる。
const SNOWBALL_GROWTH = 0.028;
const SNOWMAN_MIN_RADIUS = 0.6;

export function createWorld(worldScene, charScene, mats) {
  // ---- SKY GRADIENT DOME (World Scene) ----
  const skyUniforms = {
    uTop:    { value: new THREE.Color('#9cd7ff') },
    uBottom: { value: new THREE.Color('#e8f7ff') },
    uEvening: { value: 0 },
    uMeadow: { value: 0 },
    uSnow: { value: 0 },
    uRain: { value: 0 },
    uRainbow: { value: 0 },
    uBowDir: { value: new THREE.Vector3(0, -.2, -1).normalize() },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(95, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vWorldPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uBottom;
        uniform float uEvening;
        uniform float uMeadow;
        uniform float uSnow;
        uniform float uRain;
        uniform float uRainbow;
        uniform vec3 uBowDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 direction = normalize(vWorldPos);
          float h = clamp(direction.y * 1.35 + 0.18, 0.0, 1.0);
          float light = dot(direction, normalize(vec3(-0.44, 0.10, -1.0)));
          vec3 sky = mix(uBottom, uTop, h);
          // 雨あがりのにじ。カメラの視野に収まるよう、本物より小さな弧にしてある。
          if (uRainbow > .001) {
            float ang = acos(clamp(dot(direction, uBowDir), -1.0, 1.0));
            float band = (ang - .27) / .056;
            if (band > 0.0 && band < 1.0) {
              float hue = .76 * (1.0 - band);
              vec3 bow = clamp(abs(mod(hue * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
              float edge = smoothstep(0.0, .22, band) * smoothstep(1.0, .78, band);
              sky = mix(sky, mix(bow, vec3(1.0), .3), .46 * edge * uRainbow);
            }
            sky += vec3(.03) * uRainbow * (1.0 - smoothstep(.2, .27, ang));
          }
          if (uMeadow > .5) {
            float bearing = atan(direction.z, direction.x);
            float ridge = .012 + .035 * sin(2.0 * bearing + .6) + .02 * sin(3.0 * bearing - 1.2);
            float belowRidge = 1.0 - smoothstep(ridge - .004, ridge + .004, direction.y);
            vec3 hills = mix(vec3(.69, .81, .77), vec3(.77, .69, .72), uEvening);
            hills = mix(hills, mix(vec3(.88, .91, .96), vec3(.86, .80, .84), uEvening), .85 * uSnow);
            hills = mix(hills, mix(vec3(.6, .67, .68), vec3(.6, .56, .62), uEvening), .45 * uRain);
            sky = mix(sky, hills, .7 * belowRidge);
          }
          sky = mix(sky, vec3(1.0, .91, .67), uEvening * smoothstep(.9981, .999, light));
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    })
  );
  worldScene.add(skyDome);

  // ---- WORLD MEADOW GROUP (Hidden in Turntable Mode) ----
  const worldMeadowGroup = new THREE.Group();
  worldScene.add(worldMeadowGroup);

  const worldPropsGroup = new THREE.Group();
  charScene.add(worldPropsGroup);
  const woodland = buildWoodland(worldPropsGroup);
  // 生きもの・ひろいもの・遊びの演出。かくれんぼの見通し判定には入れない。
  const ambientGroup = new THREE.Group();
  ambientGroup.name = 'Ambient';
  charScene.add(ambientGroup);

  // Meadow and paths share a texture with the walking map.
  const meadowTexture = (canvas) => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    return texture;
  };
  const floorTex = meadowTexture(woodland.meadows.grass);
  const snowFloorTex = meadowTexture(woodland.meadows.snow);
  const groundTextures = { grass: floorTex, snow: snowFloorTex, rain: meadowTexture(woodland.meadows.rain) };
  let groundKind = 'grass';

  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_HALF * 2, 0.7, WORLD_HALF * 2),
    new THREE.MeshBasicMaterial({ map: floorTex })
  );
  floorMesh.position.y = -0.35;
  worldMeadowGroup.add(floorMesh);

  const soilMesh = new THREE.Mesh(
    ensureFlatNormalAttribute(new THREE.BoxGeometry(WORLD_HALF * 2 + 0.02, 0.9, WORLD_HALF * 2 + 0.02), true),
    createCelMaterial('#d6ae85', '#be9369', '#9d744d')
  );
  soilMesh.position.y = -1.14;
  worldMeadowGroup.add(soilMesh);

  // Cozy center cream plaza disc
  const plazaMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(2.5, 2.55, 0.04, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff8e6 })
  );
  plazaMesh.position.y = 0.005;
  worldMeadowGroup.add(plazaMesh);

  // Shade trees beside the bench and the southern approach.
  const treeTrunkGeo = ensureFlatNormalAttribute(new THREE.CylinderGeometry(0.22, 0.30, 1.3, 6), true);
  const treeCanopy1 = ensureFlatNormalAttribute(new THREE.IcosahedronGeometry(0.84, 0), true);
  const treeCanopy2 = ensureFlatNormalAttribute(new THREE.IcosahedronGeometry(0.56, 0), true);
  // キャラ描画にも木の奥行きを渡す。PS1風の頂点スナップは背景の木と揃える。
  const treeOccluders = new THREE.Group();
  const treeDepthMat = createCelMaterial('#000000', '#000000', '#000000');
  treeDepthMat.colorWrite = false;
  charScene.add(treeOccluders);
  const treeCoords = [
    [-6.9, -5.65, 1.05],
    [7.1, 12.4, .85],
  ];
  const trees = [];
  const treeShadows = [];
  // 雪の日は、光の当たる上側の面だけを白くする。
  const snowLeafA = createCelMaterial('#F4F8FC', '#7FB487', '#4F8A5D');
  const snowLeafB = createCelMaterial('#F7FAFD', '#97C996', '#619E69');
  const canopies = [];
  treeCoords.forEach(([tx, tz, ts]) => {
    const tg = new THREE.Group();
    const tr = new THREE.Mesh(treeTrunkGeo, mats.trunk);
    tr.position.y = 0.65;
    const c1 = new THREE.Mesh(treeCanopy1, mats.leafA);
    c1.position.y = 1.65;
    const c2 = new THREE.Mesh(treeCanopy2, mats.leafB);
    c2.position.set(0.28, 2.15, 0.2);
    canopies.push([c1, mats.leafA, snowLeafA], [c2, mats.leafB, snowLeafB]);
    const sh = new THREE.Mesh(
      new THREE.CircleGeometry(1.1, 18).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x5c8e66, transparent: true, opacity: 0.22, depthWrite: false })
    );
    sh.position.y = 0.02;
    treeShadows.push(sh);
    tg.add(tr, c1, c2, sh);
    tg.position.set(tx, 0, tz);
    tg.scale.setScalar(ts);
    worldMeadowGroup.add(tg);
    const occluder = tg.clone(false);
    for (const part of [tr, c1, c2]) {
      const depthMesh = part.clone(false);
      depthMesh.material = treeDepthMat;
      depthMesh.renderOrder = -1;
      occluder.add(depthMesh);
    }
    treeOccluders.add(occluder);
    trees.push({ x: tx, z: tz, r: 0.72 * ts });
  });

  // Scattered Cute Low-Poly Pastel Flowers (in worldScene)
  const flStemGeo = ensureFlatNormalAttribute(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 5), true);
  const flPetalGeo = ensureFlatNormalAttribute(new THREE.OctahedronGeometry(0.09, 0), true);
  const flCenterGeo = ensureFlatNormalAttribute(new THREE.OctahedronGeometry(0.07, 0), true);
  const petalMats = [mats.flPink, mats.flSky, mats.flYellow];
  const blooms = [[-12.9, 8.2], [-12.56, 8.26], [-12.72, 8.54], [14.05, 7.25], [14.4, 7.38]];
  // ちょうちょの集まる花畑。並びは毎回同じになるよう、決まった乱数で散らす。
  const flowerPatches = [
    { x: -12.7, z: 8.35 }, { x: 14.2, z: 7.3 }, { x: 7.4, z: 5.2 }, { x: -8.6, z: -1.2 },
    { x: -14.4, z: 15.6 }, { x: 4.2, z: -12.4 }, { x: -4.6, z: 9.6 },
  ];
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (const patch of flowerPatches.slice(2)) {
    for (let i = 0; i < 6; i++) {
      const a = random() * Math.PI * 2, r = .25 + random() * .95;
      blooms.push([patch.x + Math.cos(a) * r, patch.z + Math.sin(a) * r]);
    }
  }
  // 花はまとめて一つの形に焼きこむ（花畑を増やしても描画の回数が増えない）。
  const tone = (material) => {
    const { uColorLight: light, uColorMid: mid } = material.uniforms;
    return new THREE.Color().setRGB((light.value.x + mid.value.x) / 2, (light.value.y + mid.value.y) / 2, (light.value.z + mid.value.z) / 2);
  };
  const flowerParts = [];
  for (const [i, [fx, fz]] of blooms.entries()) {
    const petal = tone(petalMats[i % petalMats.length]);
    flowerParts.push({ geometry: flStemGeo, color: tone(mats.stemGreen), matrix: partMatrix(fx, .13, fz) });
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      flowerParts.push({ geometry: flPetalGeo, color: petal, matrix: partMatrix(fx + Math.cos(ang) * .1, .27, fz + Math.sin(ang) * .1) });
    }
    flowerParts.push({ geometry: flCenterGeo, color: tone(mats.flYellow), matrix: partMatrix(fx, .29, fz) });
  }
  const flowerMesh = new THREE.Mesh(bakeParts(flowerParts), bakedMaterial);
  flowerMesh.name = 'Flowers';
  worldMeadowGroup.add(flowerMesh);
  const flowers = [flowerMesh];

  // ---- STUDIO PEDESTAL (Shown only in Turntable Mode, in worldScene) ----
  const studioPedestalGroup = new THREE.Group();
  studioPedestalGroup.visible = false;
  worldScene.add(studioPedestalGroup);
  const pedestalTop = new THREE.Mesh(
    ensureFlatNormalAttribute(new THREE.CylinderGeometry(2.05, 2.2, 0.22, 12), true),
    createCelMaterial('#dce8f4', '#c4d5e7', '#a7bdd5')
  );
  pedestalTop.position.y = -0.11;
  studioPedestalGroup.add(pedestalTop);

  // ---- INTERACTIVE FOREGROUND PROPS ----

  // 1. Low-Poly Bouncy Red-and-White Beach Ball
  const ballGroup = new THREE.Group();
  const ballRadius = BALL_RADIUS;
  const ballMain = new THREE.Mesh(ensureFlatNormalAttribute(new THREE.IcosahedronGeometry(ballRadius, 1), true), mats.ballRed);
  const ballBand1 = new THREE.Mesh(ensureFlatNormalAttribute(new THREE.TorusGeometry(ballRadius * 0.96, 0.055, 6, 12), true), mats.ballWhite);
  const ballBand2 = new THREE.Mesh(ensureFlatNormalAttribute(new THREE.TorusGeometry(ballRadius * 0.96, 0.055, 6, 12), true), mats.ballWhite);
  ballBand2.rotation.y = Math.PI / 2;
  const beachBall = new THREE.Group();
  beachBall.add(ballMain, ballBand1, ballBand2);
  // 雪の日はビーチボールの代わりに、転がすほど大きくなる雪玉を置く。
  const snowball = new THREE.Mesh(
    ensureFlatNormalAttribute(new THREE.IcosahedronGeometry(1, 1), true),
    createCelMaterial('#FFFFFF', '#E6EDF7', '#C3D0E1')
  );
  snowball.visible = false;
  ballGroup.add(beachBall, snowball);
  worldPropsGroup.add(ballGroup);

  const ballShadowMat = new THREE.MeshBasicMaterial({
    color: 0x5c8e66, transparent: true, opacity: 0.26, depthWrite: false,
  });
  const ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(ballRadius * 1.05, 18).rotateX(-Math.PI / 2),
    ballShadowMat
  );
  ballShadow.position.y = 0.025;
  worldMeadowGroup.add(ballShadow);

  const ballState = {
    pos: new THREE.Vector3(2.8, ballRadius, 2.0),
    vel: new THREE.Vector3(0, 0, 0),
    radius: ballRadius,
    weight: 1,
  };
  ballGroup.position.copy(ballState.pos);

  // 2. Low-Poly Bouncy Pink Cushion Trampoline
  const cushionGroup = new THREE.Group();
  const cushBase = new THREE.Mesh(
    createLowPolyLathe([
      { y: -4.0, sx: 0.78, sz: 0.78 },
      { y:  0.0, sx: 1.00, sz: 1.00 },
      { y:  3.6, sx: 0.88, sz: 0.88 },
    ], OCT_SQUIRCLE, 15.5, 15.5),
    mats.cushSide
  );
  cushBase.position.y = 3.2 * S;
  const cushTop = new THREE.Mesh(
    createLowPolyLathe([
      { y: -1.6, sx: 0.96, sz: 0.96 },
      { y:  1.8, sx: 0.82, sz: 0.82 },
    ], OCT_SQUIRCLE, 13.5, 13.5),
    mats.cushTop
  );
  cushTop.position.y = 5.4 * S;
  cushionGroup.add(cushBase, cushTop);
  cushionGroup.position.set(-3.8, 0, -2.4);
  worldPropsGroup.add(cushionGroup);

  const cushShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.92, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x5c8e66, transparent: true, opacity: 0.25, depthWrite: false })
  );
  cushShadow.position.set(-3.8, 0.024, -2.4);
  worldMeadowGroup.add(cushShadow);

  const cushionState = {
    pos: cushionGroup.position.clone(),
    radius: 0.82,
    squash: 0,
  };

  // 3. Low-Poly Steaming 3D Bowl of White Rice (白いごはん / 쌀밥!)
  const riceGroup = new THREE.Group();
  const bowlFoot = new THREE.Mesh(ensureFlatNormalAttribute(new THREE.CylinderGeometry(0.26, 0.24, 0.12, 8), true), mats.bowlBlue);
  bowlFoot.position.y = 0.06;
  const bowlBody = new THREE.Mesh(ensureFlatNormalAttribute(new THREE.CylinderGeometry(0.46, 0.27, 0.34, 8), true), mats.riceWhite);
  bowlBody.position.y = 0.28;
  const bowlRim = new THREE.Mesh(ensureFlatNormalAttribute(new THREE.TorusGeometry(0.45, 0.045, 5, 8), true), mats.bowlBlue);
  bowlRim.rotation.x = Math.PI / 2;
  bowlRim.position.y = 0.42;
  const riceMound = new THREE.Mesh(
    createLowPolyLathe([
      { y: -4.2, sx: 0.95, sz: 0.95 },
      { y:  1.2, sx: 0.88, sz: 0.88 },
      { y:  5.2, sx: 0.46, sz: 0.46 },
    ], OCT_SQUIRCLE, 8.2, 8.2),
    mats.riceWhite
  );
  riceMound.position.y = 0.50;
  riceGroup.add(bowlFoot, bowlBody, bowlRim, riceMound);
  riceGroup.position.set(3.8, 0, -2.8);
  worldPropsGroup.add(riceGroup);

  const riceShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 18).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x5c8e66, transparent: true, opacity: 0.25, depthWrite: false })
  );
  riceShadow.position.set(3.8, 0.024, -2.8);
  worldMeadowGroup.add(riceShadow);

  const riceState = {
    pos: riceGroup.position.clone(),
    radius: 0.54,
    cooldown: 0,
    hop: 0,
  };
  const plaza = buildPlaza(worldPropsGroup, mats);

  // Rising steam puffs above white rice bowl
  const steamPuffs = [];
  const steamGeo = new THREE.SphereGeometry(0.085, 8, 8);
  for (let i = 0; i < 4; i++) {
    const sm = new THREE.Mesh(steamGeo, mats.steam);
    worldMeadowGroup.add(sm);
    steamPuffs.push({ mesh: sm, phase: i * 0.25 });
  }

  // Sparkle star particles (burst when Ganadi approaches white rice!)
  const sparkles = [];
  const sparkleGeo = new THREE.OctahedronGeometry(0.11, 0);
  function spawnRiceSparkles(origin) {
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(sparkleGeo, mats.sparkle);
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 1.4 + Math.random() * 2.0;
      m.position.set(origin.x, origin.y + 0.85, origin.z);
      worldPropsGroup.add(m);
      sparkles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 2.8 + Math.random() * 2.4,
        vz: Math.sin(ang) * spd,
        life: 0.75 + Math.random() * 0.35,
        maxLife: 1.0,
      });
    }
  }

  const { x: benchX, z: benchZ } = plaza.bench.position;
  const obstacles = [...trees, ...woodland.obstacles,
    ...[-1.32, 0, 1.32].map((offset) => ({ x: benchX + offset, z: benchZ, r: .75 })),
    { x: benchX, z: benchZ + 1.2, r: 1.1 },
    { x: plaza.snackTable.position.x, z: plaza.snackTable.position.z, r: .59 },
  ];
  const snowmen = createSnowmen({ parent: worldPropsGroup, shadowParent: worldMeadowGroup, obstacles });
  const snowfall = createSnowfall(worldPropsGroup);
  const rain = createRain(worldPropsGroup, { inPond: (x, z) => inPondWater(x, z) });
  // 水しぶき・火の粉（光る粒）と、土や木くず（色のついた粒）。遊びの演出で使う。
  const glow = createGlowParticles(ambientGroup);
  const chunks = createChunkParticles(ambientGroup);
  const weather = { isWorld: true, evening: false, snow: false, rain: false, rainAmount: 0 };
  const rainbow = { amount: 0, timer: 0 };

  const freeCheck = new THREE.Vector3();
  function isFree(x, z) {
    if (Math.abs(x) > WORLD_HALF - 1.2 || Math.abs(z) > WORLD_HALF - 1.2 || pondLevel(x, z) < 1.2) return false;
    freeCheck.set(x, 0, z);
    resolveGroundContact(freeCheck, obstacles, .45);
    return Math.hypot(freeCheck.x - x, freeCheck.z - z) < .01;
  }
  const critters = createCritters({
    parent: ambientGroup,
    flowerPatches,
    birdSpots: [
      { x: -9.5, z: 4.5 }, { x: 6.5, z: -9.5 }, { x: 11.5, z: 8.5 }, { x: -6.5, z: -12.5 },
      { x: -3.5, z: 14.5 }, { x: 20.5, z: .5 }, { x: -20, z: -4 }, { x: 5, z: 16 },
    ],
    fireflyZones: [
      { x: POND.x, z: POND.z, r: 5.2 }, { x: -15, z: 12.4, r: 3 }, { x: -14.4, z: 15.6, r: 2.4 },
      { x: -23, z: 4, r: 3 }, { x: -12.7, z: 8.35, r: 2 }, { x: SWING.x - 1, z: SWING.z + 1, r: 2.4 },
    ],
    isFree,
    onEvent: (...args) => world.onCritterEvent?.(...args),
    onDrop: (kind, position) => treasures.drop(kind, position),
  });
  const treasures = createTreasures({
    parent: ambientGroup,
    isFree,
    anchors: [
      { kind: 'acorn', x: -6.9, z: -5.65, r: 2.3 }, { kind: 'acorn', x: 7.1, z: 12.4, r: 2.3 },
      { kind: 'acorn', x: SWING.x + .6, z: SWING.z + 1.2, r: 2.2 },
      { kind: 'pinecone', x: -23.2, z: -18, r: 3 }, { kind: 'pinecone', x: -23, z: 4, r: 2.6 },
      { kind: 'clover', x: -8.6, z: 2.5, r: 3.5, weight: .7 }, { kind: 'clover', x: 4.5, z: 8.5, r: 3.5, weight: .7 },
      { kind: 'clover', x: -3, z: -13, r: 3.5, weight: .7 },
      { kind: 'stone', x: 0, z: -19, r: 3.6 }, { kind: 'stone', x: POND.x + 3.4, z: POND.z - 3.7, r: 1.4 },
      { kind: 'berry', x: 16, z: -10, r: 3.4 },
      { kind: 'wheat', x: 0, z: 19, r: 3.8 },
      { kind: 'apple', x: 17, z: 9, r: 3.2, weight: .6 },
    ],
  });
  // 飛び石を渡った先の小島には、いつも四つ葉が一つある。
  const isletClover = treasures.fixedSpot('clover', ISLET.x + .12, ISLET.z + .1, 70);
  const lilyPads = [[-19.9, 18.7, .62], [-16.0, 19.6, .5], [-18.4, 22.0, .7], [-20.6, 22.8, .45], [-15.8, 21.3, .55]]
    .map(([x, z, size]) => ({ x, z, r: size / 2 + .05 }));
  const rainCritters = createRainCritters({
    parent: ambientGroup,
    lilyPads,
    frogHomes: [
      { x: -16.0, z: 19.6, y: .06, pond: true }, { x: -19.9, z: 18.7, y: .06, pond: true }, { x: -12.9, z: 20.6, pond: true },
      { x: 1.7, z: 4.6 }, { x: -6.3, z: 12.2 }, { x: 7.8, z: -12.2 },
    ],
    snailHomes: [
      { x: -13.6, z: 18.15, r: .2 }, { x: -8.25, z: -1.65, r: .2 }, { x: 10.2, z: 2.95, r: .18 }, { x: 1.3, z: -17.5, r: .2 },
    ],
    onEvent: (...args) => world.onCritterEvent?.(...args),
    onCroak: (volume) => playSfx('croak', { volume, pitch: .9 + Math.random() * .2 }),
    ring: (x, y, z, size) => rain.ring(x, y, z, size),
  });

  function setMode(mode) {
    const isWorld = mode === 'world';
    weather.isWorld = isWorld;
    worldMeadowGroup.visible = isWorld;
    worldPropsGroup.visible = isWorld;
    ambientGroup.visible = isWorld;
    treeOccluders.visible = isWorld;
    studioPedestalGroup.visible = !isWorld;
    rain.setVisible(isWorld);
    // スタジオの空には、にじを出さない（広場に戻れば、残り時間だけまた見える）。
    if (!isWorld) {
      rainbow.amount = 0;
      skyUniforms.uRainbow.value = 0;
    }
    applyAtmosphere();
  }

  function setWeather({ evening = weather.evening, snow = weather.snow, rain: raining = weather.rain }) {
    weather.evening = evening;
    if (raining !== weather.rain) {
      weather.rain = raining;
      rainCritters.setRain(raining);
      // 雨がふりだしたら、にじは消える。
      if (raining) rainbow.timer = 0;
    }
    if (snow !== weather.snow) {
      weather.snow = snow;
      woodland.setSnow(snow);
      groundKind = null;
      for (const [canopy, grass, white] of canopies) canopy.material = snow ? white : grass;
      for (const flower of flowers) flower.visible = !snow;
      beachBall.visible = !snow;
      snowball.visible = snow;
      if (!snow) snowmen.meltAll();
      setBallRadius(BALL_RADIUS);
    }
    applyAtmosphere();
  }

  const rainTop = new THREE.Color(), rainBottom = new THREE.Color();
  // 空の色と地面の絵は、雨の強さに合わせて少しずつ変える。
  function applySky() {
    const { isWorld, snow } = weather;
    const sunset = isWorld && weather.evening;
    const [top, bottom] = skyColors(isWorld, sunset, snow);
    const wet = isWorld ? weather.rainAmount : 0;
    skyUniforms.uTop.value.set(top);
    skyUniforms.uBottom.value.set(bottom);
    if (wet > 0) {
      const [wetTop, wetBottom] = rainSkyColors(sunset);
      skyUniforms.uTop.value.lerp(rainTop.set(wetTop), wet);
      skyUniforms.uBottom.value.lerp(rainBottom.set(wetBottom), wet);
    }
    skyUniforms.uRain.value = wet;
    const kind = snow ? 'snow' : (wet > .5 ? 'rain' : 'grass');
    if (kind !== groundKind) {
      groundKind = kind;
      floorMesh.material.map = groundTextures[kind];
      woodland.setGround(kind);
    }
  }

  function applyAtmosphere() {
    const { isWorld, snow } = weather;
    const sunset = isWorld && weather.evening;
    skyUniforms.uEvening.value = Number(sunset);
    skyUniforms.uMeadow.value = Number(isWorld);
    skyUniforms.uSnow.value = Number(isWorld && snow);
    applySky();
    floorMesh.material.color.set(sunset ? (snow ? 0xe3cdc4 : 0xdac7ae) : 0xffffff);
    // 雪の日も広場の円だけは掃いてあり、白いガナディが地面に埋もれない。
    plazaMesh.material.color.set(sunset ? (snow ? 0xeed5c5 : 0xffdfc2) : (snow ? 0xece7de : 0xfff8e6));
    const shadowHex = groundShadowHex(sunset, snow);
    for (const shadow of treeShadows) {
      shadow.position.x = sunset ? .53 : 0;
      shadow.position.z = sunset ? 1.21 : 0;
      shadow.rotation.y = sunset ? .415 : 0;
      shadow.scale.z = sunset ? 2.1 : 1;
      shadow.material.color.setHex(shadowHex);
    }
    for (const shadow of [ballShadow, cushShadow, riceShadow]) shadow.material.color.setHex(shadowHex);
    snowmen.setShadowColor(shadowHex);
    snowfall.setVisible(isWorld && snow);
    critters.setWeather({ evening: sunset, snow, rain: weather.rain });
  }

  function setBallRadius(radius) {
    ballState.pos.y += radius - ballState.radius;
    ballState.radius = radius;
    // 大きな雪玉ほど重く、蹴っても転がりにくい。
    ballState.weight = (radius / BALL_RADIUS) ** 2;
    snowball.scale.setScalar(radius);
  }

  function snowballReady(position) {
    if (!weather.snow || ballState.radius < SNOWMAN_MIN_RADIUS) return false;
    if (ballState.pos.y > ballState.radius + .05 || Math.hypot(ballState.vel.x, ballState.vel.z) > 2.4) return false;
    return Math.hypot(position.x - ballState.pos.x, position.z - ballState.pos.z) <= ballState.radius + 1.3;
  }

  function buildSnowman(yaw) {
    const { x, z } = ballState.pos;
    const snowman = snowmen.build(x, z, ballState.radius, yaw);
    spawnRiceSparkles(ballState.pos);
    // 次の雪玉は、できた雪だるまの横から小さく転がり出る。広場の内側に向かう方を選ぶ。
    const gap = snowman.R + 1.1;
    const side = Math.sign(x * Math.cos(yaw) - z * Math.sin(yaw)) || 1;
    setBallRadius(BALL_RADIUS);
    ballState.pos.set(x - Math.cos(yaw) * side * gap, BALL_RADIUS, z + Math.sin(yaw) * side * gap);
    resolveGroundContact(ballState.pos, obstacles, BALL_RADIUS);
    ballState.vel.set(0, 3.2, 0);
    return snowman;
  }

  const ballCheck = new THREE.Vector3();
  function bounceBallOffObstacles() {
    ballCheck.copy(ballState.pos);
    resolveGroundContact(ballCheck, obstacles, ballState.radius, Infinity);
    const nx = ballCheck.x - ballState.pos.x;
    const nz = ballCheck.z - ballState.pos.z;
    const push = Math.hypot(nx, nz);
    if (push < 1e-5 || ballState.pos.y > ballState.radius + 1.6) return;
    ballState.pos.x = ballCheck.x;
    ballState.pos.z = ballCheck.z;
    const into = (ballState.vel.x * nx + ballState.vel.z * nz) / push;
    if (into >= 0) return;
    ballState.vel.x -= 1.55 * into * nx / push;
    ballState.vel.z -= 1.55 * into * nz / push;
    if (into < -1.4) playSfx('kick');
  }

  // focus: 雨の輪をはねさせる中心（主人公のいるところ）。
  function updateAmbient(dt, timeSec, focus) {
    woodland.millRotor.rotation.z -= dt * .55;
    const wetGoal = weather.rain && weather.isWorld ? 1 : 0;
    if (weather.rainAmount !== wetGoal) {
      const step = dt / (wetGoal ? 2.2 : 3.2);
      weather.rainAmount = wetGoal ? Math.min(1, weather.rainAmount + step) : Math.max(0, weather.rainAmount - step);
      applySky();
    }
    rain.update(dt, timeSec, focus, weather.rainAmount, weather.snow);
    if (rainbow.timer > 0) rainbow.timer -= dt;
    const bowGoal = rainbow.timer > 0 && weather.isWorld && !weather.rain ? 1 : 0;
    if (rainbow.amount !== bowGoal) {
      rainbow.amount = bowGoal ? Math.min(1, rainbow.amount + dt / 2.5) : Math.max(0, rainbow.amount - dt / 5);
      skyUniforms.uRainbow.value = rainbow.amount;
    }
    glow.update(dt);
    chunks.update(dt);
    for (let i = 0; i < steamPuffs.length; i++) {
      const sp = steamPuffs[i];
      const p = (timeSec * 0.65 + sp.phase) % 1.0;
      sp.mesh.position.set(
        riceState.pos.x + Math.sin(timeSec * 2.4 + i * 2.0) * 0.15,
        0.82 + p * 0.85,
        riceState.pos.z + Math.cos(timeSec * 2.0 + i * 2.0) * 0.15
      );
      sp.mesh.scale.setScalar((1.0 - p) * 0.9 + 0.12);
    }
    snowmen.update(dt);
    snowfall.update(timeSec);
  }

  function updateProps(dt) {
    // Beach Ball Physics
    const rolled = Math.hypot(ballState.vel.x, ballState.vel.z) * dt;
    ballState.pos.x += ballState.vel.x * dt;
    ballState.pos.z += ballState.vel.z * dt;
    if (weather.snow && ballState.pos.y <= ballState.radius + .02 && ballState.radius < SNOWBALL_MAX) {
      setBallRadius(Math.min(SNOWBALL_MAX, ballState.radius + rolled * SNOWBALL_GROWTH));
    }
    if (ballState.pos.y > ballState.radius || ballState.vel.y !== 0) {
      ballState.vel.y -= 20.0 * dt;
      ballState.pos.y += ballState.vel.y * dt;
      if (ballState.pos.y <= ballState.radius) {
        ballState.pos.y = ballState.radius;
        if (Math.abs(ballState.vel.y) > 1.2) {
          ballState.vel.y = -ballState.vel.y * 0.62;
          playSfx('kick');
        } else {
          ballState.vel.y = 0;
        }
      }
    }
    const bDrag = ballState.pos.y <= ballState.radius + 0.05 ? Math.pow(0.24, dt) : Math.pow(0.84, dt);
    ballState.vel.x *= bDrag;
    ballState.vel.z *= bDrag;
    const bLim = WORLD_HALF - ballState.radius - 0.3;
    if (ballState.pos.x < -bLim) { ballState.pos.x = -bLim; ballState.vel.x = Math.abs(ballState.vel.x) * 0.78; }
    if (ballState.pos.x >  bLim) { ballState.pos.x =  bLim; ballState.vel.x = -Math.abs(ballState.vel.x) * 0.78; }
    if (ballState.pos.z < -bLim) { ballState.pos.z = -bLim; ballState.vel.z = Math.abs(ballState.vel.z) * 0.78; }
    if (ballState.pos.z >  bLim) { ballState.pos.z =  bLim; ballState.vel.z = -Math.abs(ballState.vel.z) * 0.78; }
    bounceBallOffObstacles();
    // ボールは池に入らず、岸ではね返る。凍っているときはそのまま転がる。
    if (!weather.snow) {
      const bx = ballState.pos.x, bz = ballState.pos.z;
      if (keepOutOfPond(ballState.pos, ballState.radius)) {
        const nx = (ballState.pos.x - POND.x) / POND.rx ** 2, nz = (ballState.pos.z - POND.z) / POND.rz ** 2;
        const len = Math.hypot(nx, nz) || 1;
        const into = (ballState.vel.x * nx + ballState.vel.z * nz) / len;
        if (into < 0) {
          ballState.vel.x -= 1.6 * into * nx / len;
          ballState.vel.z -= 1.6 * into * nz / len;
        }
        if (Math.hypot(ballState.pos.x - bx, ballState.pos.z - bz) > .05) playSfx('splash', { volume: .4 });
      }
    }

    ballGroup.position.copy(ballState.pos);
    const spin = 2.2 * BALL_RADIUS / ballState.radius;
    ballGroup.rotation.z -= ballState.vel.x * dt * spin;
    ballGroup.rotation.x += ballState.vel.z * dt * spin;
    const bH = clamp(1.0 - (ballState.pos.y - ballState.radius) * 0.16, 0.45, 1.0);
    ballShadow.position.set(ballState.pos.x, 0.025, ballState.pos.z);
    ballShadow.scale.setScalar(bH * ballState.radius / BALL_RADIUS);
    ballShadowMat.opacity = 0.26 * bH;

    // Cushion squash & Rice hop + steam + sparkle particles
    cushionState.squash *= Math.pow(0.004, dt);
    const sq = cushionState.squash;
    cushionGroup.scale.set(1 + sq * 0.22, 1 - sq * 0.44, 1 + sq * 0.22);

    if (riceState.cooldown > 0) riceState.cooldown -= dt;
    riceState.hop *= Math.pow(0.004, dt);
    riceGroup.position.y = riceState.hop;

    for (let i = sparkles.length - 1; i >= 0; i--) {
      const sk = sparkles[i];
      sk.life -= dt;
      if (sk.life <= 0) {
        worldPropsGroup.remove(sk.mesh);
        sparkles.splice(i, 1);
        continue;
      }
      sk.vy -= 9.5 * dt;
      sk.mesh.position.x += sk.vx * dt;
      sk.mesh.position.y += sk.vy * dt;
      sk.mesh.position.z += sk.vz * dt;
      sk.mesh.rotation.y += dt * 7;
      sk.mesh.rotation.x += dt * 5;
      sk.mesh.scale.setScalar(clamp(sk.life / sk.maxLife, 0.05, 1.0));
    }
  }

  const bowView = new THREE.Vector3(), bowPoint = new THREE.Vector3();
  const world = {
    worldPropsGroup, treeOccluders, plaza, cushionGroup, woodland, obstacles, ambientGroup, critters, treasures,
    rain, glow, chunks, rainCritters, trees, isFree,
    // actors: 広場にいる主人公と相方。拾ったものの一覧を返す。
    updateLife(dt, timeSec, actors, player) {
      critters.update(dt, timeSec, actors, player.pos);
      rainCritters.update(dt, timeSec, actors, player.pos);
      isletClover(dt);
      return treasures.update(dt, player);
    },
    setLifeVisible(visible) {
      critters.setVisible(visible);
      rainCritters.setVisible(visible);
      treasures.setVisible(visible);
    },
    get rainAmount() { return weather.isWorld ? weather.rainAmount : 0; },
    get rainbowShowing() { return rainbow.timer > 0 || rainbow.amount > 0; },
    // カメラの正面、地平線の少し下を中心に、にじをかける。空の丸天井の上の点の向きで渡す。
    startRainbow(camera, duration = 48) {
      camera.getWorldDirection(bowView).setY(0);
      if (bowView.lengthSq() < 1e-6) bowView.set(0, 0, -1);
      bowView.normalize().setY(-.2).normalize();
      const p = camera.position;
      const b = p.dot(bowView), c = p.lengthSq() - 95 * 95;
      bowPoint.copy(p).addScaledVector(bowView, -b + Math.sqrt(Math.max(0, b * b - c)));
      skyUniforms.uBowDir.value.copy(bowPoint).normalize();
      rainbow.timer = duration;
    },
    // にじのてっぺんあたりの、空の一点（キャラが見上げる先）。
    rainbowLookPoint(from, target) {
      const dir = skyUniforms.uBowDir.value;
      return target.set(from.x + dir.x * 30, from.y + 9, from.z + dir.z * 30);
    },
    ballState, cushionState, riceState, spawnRiceSparkles, setMode, setWeather, updateProps, updateAmbient,
    snowballReady, buildSnowman, resetBall() {
      setBallRadius(BALL_RADIUS);
      ballState.pos.set(2.8, BALL_RADIUS, 2.0);
      ballState.vel.set(0, 0, 0);
    },
    get snowmanCount() { return snowmen.count; },
  };
  return world;
}
