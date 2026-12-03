import { THREE } from '../three.js';
import { S, RAD, clamp } from '../math.js';
import { HEAD_LOCAL_CY, HEAD_PIVOT_Y, HEAD_RY, FLOOR_POSES } from './design.js';
import { getFaceMaterial } from './faces.js?v=9';
import { NIGHT_SHADOW, groundShadowHex } from '../world/atmosphere.js?v=3';
import { applyGlowBlending } from '../world/snowfall.js?v=1';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';

// 遊びの最中のしぐさは、4足歩きでも2足の体で見せる。
const ACTIVITY_POSES = new Set([
  'peek', 'push', 'fish', 'swing', 'bonk', 'swat', 'shake',
  'dig', 'startle', 'scratch', 'boxhead', 'logsit', 'roast', 'pawshake', 'showFish', 'nightSit', 'dewPeek',
]);
const BIPED_POSES = new Set(['sit', 'bow', 'perch', 'cheek', ...ACTIVITY_POSES]);
const BREATH_LIFE = 1.15;
// 何もしないで立っていると、それぞれの性格のしぐさをする。
const FIDGETS = {
  ganadi: [['sniff', 1.9], ['chase', 2.5], ['yawn', 1.7], ['look', 2.3]],
  gonyani: [['groom', 2.4], ['flick', 1.5], ['yawn', 1.6], ['look', 2.0]],
};
const LOOK_POSES = new Set(['idle', 'sit', 'perch', 'stare', 'wary', 'fish', 'swing', 'peek', 'fidget', 'logsit', 'roast', 'dig']);
// 段ボールをかぶっている間の耳のたたみ方（箱の壁から耳先が出ないように）。
const BOXHEAD_EAR = -.35;
// 井戸をのぞくときの、体の持ちあげ・前かがみ・頭の傾き。
const PEEK_LIFT = .58, PEEK_PITCH = .22, PEEK_HEAD = .14;
// 雨の日のゴニャニは、この姿勢の間だけかさ（はすの葉）をかざす。
const UMBRELLA_POSES = new Set(['idle', 'walk', 'run', 'jump', 'stare', 'wary', 'sit', 'fidget']);
// はすの葉を持つ前足は、ほぼ真横へ少し上に開く（手先は体の外、頬の下に来る）。
const UMBRELLA_ARM = { p: -.15, z: -1.68 };
// はすの葉は、茎が葉のまんなか（へそ）の裏につく。茎は前足から頬と耳の外をまわり、耳の上で内へ曲がって
// 葉の裏をくぐり、頭の真上のへそへとどく。右手側（side=+1）の通り道。手の位置は実際の前足から取る。
const STEM_SOLO = [[.84, 1.34, .1], [.88, 1.9, .05], [.8, 2.36, .01], [.42, 2.58, -.02], [.05, 2.65, -.03]];
// 葉をおろしている途中（木の下や屋根の下）は、すぼめた葉を肩の外へ下げる。
const STEM_LOWERED = [[.86, 1.02, .1], [.92, 1.14, .06], [.95, 1.25, .04], [.96, 1.36, .02], [.96, 1.46, .02]];
// かかげる・おろす途中は、いったん耳の外で上まで上げてから頭の上へ寄せる（すぼめた葉が頭を通らないように）。
const STEM_RAISED_SIDE = [[.84, 1.34, .1], [.9, 1.9, .05], [.94, 2.32, .02], [.94, 2.58, 0], [.92, 2.74, -.01]];
// 持ちかえで顔の前を通るときの、前へのふくらみ（手と通り道の点ごと）。
const STEM_ARC = [.28, .5, .64, .7, .62, .5];
// 茎は6角の管を8つにつないだ1つの形。毎フレーム、頂点の位置だけを動かす。
const STEM_RINGS = 13, STEM_SIDES = 6;
const LEAF = { r: 1.08, share: 1.3 };
const pawL = new THREE.Vector3();
const umbrellaHand = new THREE.Vector3();
const umbrellaHandR = new THREE.Vector3();
const stemKnots = Array.from({ length: 6 }, () => new THREE.Vector3());
const stemCurve = new THREE.CatmullRomCurve3(stemKnots, false, 'centripetal');
const stemCenters = Array.from({ length: STEM_RINGS }, () => new THREE.Vector3());
const stemTangent = new THREE.Vector3();
const stemNormal = new THREE.Vector3();
const stemBinormal = new THREE.Vector3();
const stemRing = Array.from({ length: STEM_RINGS * STEM_SIDES }, () => new THREE.Vector3());
const stemFace = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const UP = new THREE.Vector3(0, 1, 0);
let breathTexture = null;
const mouth = new THREE.Vector3();
const rodTipLocal = new THREE.Vector3();

function softPuffTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(.55, 'rgba(255,255,255,.7)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

export class StudioCharacter {
  constructor(character, assets, worldScene, charScene, isPlayer = false, initialStyle = 'lowpoly') {
    this.character = character;
    this.emotes = character.emotes;
    this.isGonyani = character.id === 'gonyani';
    this.assets = assets;
    this.isPlayer = isPlayer;
    this.styleMode = initialStyle;
    this.wireframeOn = false;
    this.swappableParts = [];
    this.wireOverlays = [];
    const { mats, lowGeos, smoothGeos } = assets;
    const geos = initialStyle === 'smooth' ? smoothGeos : lowGeos;

    // Root in foreground charScene (gets spotless cel shading + 1px outline)
    this.root = new THREE.Group();
    this.root.name = character.id;
    charScene.add(this.root);
    // 雪の日の白い息。体と一緒に動かないよう、キャラとは別の群れに置く。
    this.breathGroup = new THREE.Group();
    this.breathGroup.name = character.id + '_breath';
    charScene.add(this.breathGroup);
    this.breathTimer = .6 + Math.random() * 1.8;

    // Helper to create a named part mesh that swaps cleanly between Low-Poly & Smooth
    const makePart = (name, lowKey, smoothKey, mat) => {
      const mesh = new THREE.Mesh(
        initialStyle === 'smooth' ? smoothGeos[smoothKey] : lowGeos[lowKey],
        mat
      );
      mesh.name = name;
      this.swappableParts.push({ mesh, lowKey, smoothKey });

      if (isPlayer) {
        const wire = new THREE.Mesh(mesh.geometry, mats.wireframe);
        wire.userData.isWireframe = true;
        wire.scale.setScalar(1.008);
        wire.visible = false;
        mesh.add(wire);
        this.wireOverlays.push({ wire, parent: mesh });
      }
      return mesh;
    };

    // Soft elliptical ground shadow disc in worldScene (zero shadow acne!)
    const shGeo = new THREE.CircleGeometry(1, 20);
    shGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x5d8d66,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shGeo, this.shadowMat);
    this.shadowMesh.position.y = 0.025;
    worldScene.add(this.shadowMesh);

    // Main body container (bobs/tilts cleanly)
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    // ---- BIPEDAL BODY GROUP ----
    this.bipedGroup = new THREE.Group();
    this.bodyGroup.add(this.bipedGroup);

    this.bipedTorso = makePart('Torso', 'torsoBiped', 'torsoBiped', mats.fur);
    this.bipedTorso.position.set(0, 11.4 * S, -0.7 * S);
    this.bipedGroup.add(this.bipedTorso);

    // Articulated Arms at shoulder pivots (±7.2, 16.8, 1.5)
    this.armLPivot = new THREE.Group();
    this.armLPivot.position.set(-6.8 * S, 16.8 * S, 2.2 * S);
    const armLMesh = makePart('Arm_L', 'arm', 'arm', mats.fur);
    armLMesh.position.set(-1.1 * S, -3.5 * S, 0.3 * S);
    this.armLPivot.add(armLMesh);
    this.bipedGroup.add(this.armLPivot);

    this.armRPivot = new THREE.Group();
    this.armRPivot.position.set(6.8 * S, 16.8 * S, 2.2 * S);
    const armRMesh = makePart('Arm_R', 'arm', 'arm', mats.fur);
    armRMesh.position.set(1.1 * S, -3.5 * S, 0.3 * S);
    this.armRPivot.add(armRMesh);
    this.bipedGroup.add(this.armRPivot);

    // Articulated Feet at hip pivots (±2.9, 4.4, 1.8)
    this.footLPivot = new THREE.Group();
    this.footLPivot.position.set(-2.14 * S, 4.4 * S, 1.8 * S);
    const footLMesh = makePart('Foot_L', 'foot', 'foot', mats.fur);
    footLMesh.position.set(0, -2.1 * S, 0.3 * S);
    this.footLPivot.add(footLMesh);
    this.bipedGroup.add(this.footLPivot);

    this.footRPivot = new THREE.Group();
    this.footRPivot.position.set(2.14 * S, 4.4 * S, 1.8 * S);
    const footRMesh = makePart('Foot_R', 'foot', 'foot', mats.fur);
    footRMesh.position.set(0, -2.1 * S, 0.3 * S);
    this.footRPivot.add(footRMesh);
    this.bipedGroup.add(this.footRPivot);

    if (this.isGonyani) {
      this.armLPivot.position.x = -5.65 * S;
      this.armRPivot.position.x = 5.65 * S;
      armLMesh.position.x = -.6 * S;
      armRMesh.position.x = .6 * S;
      armLMesh.scale.set(1.0, .75, .85);
      armRMesh.scale.copy(armLMesh.scale);
      this.footLPivot.position.x = -1.8 * S;
      this.footRPivot.position.x = 1.8 * S;
      footLMesh.scale.set(.88, 1.0, .85);
      footRMesh.scale.copy(footLMesh.scale);
    }

    // ---- QUADRUPED (4-LEGGED PUPPY) BODY GROUP ----
    this.quadGroup = new THREE.Group();
    this.quadGroup.visible = false;
    this.bodyGroup.add(this.quadGroup);

    this.quadTorso = makePart('QuadTorso', 'torsoQuad', 'torsoQuad', mats.fur);
    this.quadTorso.position.set(0, 10.6 * S, -1.5 * S);
    this.quadGroup.add(this.quadTorso);

    this.qLegs = [];
    const qLegNames = ['Leg_FL', 'Leg_FR', 'Leg_BL', 'Leg_BR'];
    const qLegCoords = [
      [-4.6, 6.2,  5.6],
      [ 4.6, 6.2,  5.6],
      [-4.6, 6.2, -7.2],
      [ 4.6, 6.2, -7.2],
    ];
    qLegCoords.forEach(([lx, ly, lz], idx) => {
      const pv = new THREE.Group();
      pv.position.set(lx * S, ly * S, lz * S);
      const lm = makePart(qLegNames[idx], 'legQuad', 'legQuad', mats.fur);
      lm.position.set(0, -2.6 * S, 0.4 * S);
      pv.add(lm);
      this.quadGroup.add(pv);
      this.qLegs.push(pv);
    });

    if (!this.isGonyani) {
      this.mochiMesh = makePart('Mochi_Torso', 'torsoMochi', 'torsoMochi', mats.fur);
      this.mochiMesh.visible = false;
      this.bodyGroup.add(this.mochiMesh);
      for (const side of [-1, 1]) {
        const paw = makePart(side < 0 ? 'Mochi_Paw_L' : 'Mochi_Paw_R', 'arm', 'arm', mats.fur);
        paw.scale.set(.72, .54, .64);
        paw.position.set(side * .227, .733, .384);
        paw.rotation.z = side * .87;
        this.mochiMesh.add(paw);
      }

      this.bunGroup = new THREE.Group();
      this.bunGroup.visible = false;
      this.bodyGroup.add(this.bunGroup);
      const ink = new THREE.Mesh(geos.bunInk, mats.bunInk);
      ink.name = 'Bun_Outline';
      this.bunGroup.add(ink);
      this.swappableParts.push({ mesh: ink, lowKey: 'bunInk', smoothKey: 'bunInk' });
      this.bunGroup.add(makePart('Bun', 'bunBody', 'bunBody', mats.bun));
      this.bunFaceMesh = new THREE.Mesh(geos.bunFace, getFaceMaterial('bun', initialStyle));
      this.bunFaceMesh.name = 'Bun_Face';
      this.bunGroup.add(this.bunFaceMesh);
      this.swappableParts.push({ mesh: this.bunFaceMesh, lowKey: 'bunFace', smoothKey: 'bunFace' });
    }

    // ---- CURLED FLUFFY TAIL (1-piece low-poly vs 3-puff smooth) ----
    this.tailPivot = new THREE.Group();
    this.tailPivot.position.set(0.3 * S, 8.0 * S, -7.9 * S);

    this.tailMesh = makePart('Tail', 'tailSingle', 'tailSingle', mats.fur);
    this.tailMesh.visible = this.isGonyani || initialStyle !== 'smooth';
    this.tailPivot.add(this.tailMesh);

    this.tailSmoothGroup = new THREE.Group();
    this.tailSmoothGroup.visible = !this.isGonyani && initialStyle === 'smooth';
    const t1 = new THREE.Mesh(smoothGeos.tail1, mats.fur);
    t1.name = 'Tail_Base'; t1.position.set(0, .55 * S, -1.1 * S);
    const t2 = new THREE.Mesh(smoothGeos.tail2, mats.fur);
    t2.name = 'Tail_Mid';  t2.position.set(.45 * S, 1.95 * S, -2.35 * S);
    const t3 = new THREE.Mesh(smoothGeos.tail3, mats.fur);
    t3.name = 'Tail_Tip';  t3.position.set(.70 * S, 3.60 * S, -2.68 * S);
    this.tailSmoothGroup.add(t1, t2, t3);
    this.tailPivot.add(this.tailSmoothGroup);
    this.bodyGroup.add(this.tailPivot);

    // ---- BACK WINGS (Angel & Devil) ----
    this.angelWingsGroup = new THREE.Group();
    this.angelWingsGroup.position.set(0, 14.0 * S, -8.6 * S);
    this.angelWingsGroup.visible = false;
    [-1, 1].forEach((side) => {
      const wPv = new THREE.Group();
      wPv.position.set(side * 2.5 * S, 0, 0);
      const tag = side < 0 ? 'L' : 'R';
      const l1 = makePart(`AngelWing1_${tag}`, 'angelWingLobe1', 'angelWingLobe1', mats.angelWing);
      l1.position.set(side * 4.4 * S, 0.8 * S, -0.5 * S);
      l1.rotation.z = side * 0.25;
      const l2 = makePart(`AngelWing2_${tag}`, 'angelWingLobe2', 'angelWingLobe2', mats.angelWing);
      l2.position.set(side * 7.2 * S, 2.6 * S, -0.8 * S);
      l2.rotation.z = side * 0.45;
      wPv.add(l1, l2);
      this.angelWingsGroup.add(wPv);
    });
    this.bodyGroup.add(this.angelWingsGroup);

    this.devilWingsGroup = new THREE.Group();
    this.devilWingsGroup.position.set(0, 14.0 * S, -8.6 * S);
    this.devilWingsGroup.visible = false;
    [-1, 1].forEach((side) => {
      const wPv = new THREE.Group();
      wPv.position.set(side * 2.4 * S, 0, 0);
      const tag = side < 0 ? 'L' : 'R';
      const bm = makePart(`DevilWing1_${tag}`, 'batWingMain', 'batWingMain', mats.batWing);
      bm.position.set(side * 4.8 * S, 1.0 * S, -0.5 * S);
      bm.rotation.z = side * 0.32;
      const bt = makePart(`DevilWing2_${tag}`, 'batWingTip', 'batWingTip', mats.batWing);
      bt.position.set(side * 8.4 * S, 3.0 * S, -0.7 * S);
      bt.rotation.z = -side * 0.9;
      wPv.add(bm, bt);
      this.devilWingsGroup.add(wPv);
    });
    this.bodyGroup.add(this.devilWingsGroup);

    // ---- ARTICULATED HEAD GROUP (Neck pivot at y = 20.5) ----
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, HEAD_PIVOT_Y * S, 0);
    this.bodyGroup.add(this.headPivot);

    // イラストの顔に合わせて、あごの高さを基準に頭の縦だけを少し詰める。
    const headShape = new THREE.Group();
    const chinY = (HEAD_LOCAL_CY - HEAD_RY) * S;
    headShape.scale.y = this.isGonyani ? 1 : .958;
    headShape.position.y = chinY * (1 - headShape.scale.y);
    this.headPivot.add(headShape);

    // 頭と、表面に沿った表情。
    this.headMesh = makePart('Head', 'head', 'head', mats.fur);
    this.headMesh.position.set(0, HEAD_LOCAL_CY * S, 0);
    headShape.add(this.headMesh);

    this.currentFace = this.emotes[0].face;
    this.faceMesh = new THREE.Mesh(geos.facePatch, getFaceMaterial(this.currentFace, initialStyle));
    this.faceMesh.name = 'Face';
    this.swappableParts.push({ mesh: this.faceMesh, lowKey: 'facePatch', smoothKey: 'facePatch' });
    headShape.add(this.faceMesh);

    // Asymmetric Floppy Puppy Ears (children of Head, drooping down & folding slightly forward!)
    this.earLPivot = new THREE.Group();
    this.earLPivot.position.set(-10.25 * S, (41.5 - HEAD_PIVOT_Y) * S, 3.55 * S);
    const earLMesh = makePart('Ear_L', 'earL', 'earL', mats.fur);
    earLMesh.position.set(-1.88 * S, -2.05 * S, 1.29 * S);
    earLMesh.rotation.set(-8 * RAD, 0, -21 * RAD);
    this.earLPivot.add(earLMesh);
    headShape.add(this.earLPivot);

    this.earRPivot = new THREE.Group();
    this.earRPivot.position.set(10.25 * S, (42.02 - HEAD_PIVOT_Y) * S, 3.4 * S);
    const earRMesh = makePart('Ear_R', 'earR', 'earR', mats.fur);
    earRMesh.position.set(1.89 * S, -1.66 * S, 1.27 * S);
    earRMesh.rotation.set(-8 * RAD, -4 * RAD, 25 * RAD);
    this.earRPivot.add(earRMesh);
    headShape.add(this.earRPivot);

    if (this.isGonyani) {
      this.earLPivot.position.set(-10.7 * S, 16.8 * S, .10 * S);
      this.earRPivot.position.set(10.7 * S, 16.8 * S, .10 * S);
      earLMesh.position.set(0, 0, 0);
      earRMesh.position.set(0, 0, 0);
      earLMesh.rotation.set(.12, 0, .76);
      earRMesh.rotation.set(.12, 0, -.76);
    }

    // ---- HEAD 3D PROPS (Halo / Horns / Rose) ----
    this.haloMesh = makePart('Halo', 'halo', 'halo', mats.halo);
    this.haloMesh.rotation.x = Math.PI / 2;
    this.haloMesh.position.set(0, (49.2 - HEAD_PIVOT_Y) * S, -0.4 * S);
    this.haloMesh.visible = false;
    this.headPivot.add(this.haloMesh);

    this.devilHornsGroup = new THREE.Group();
    this.devilHornsGroup.visible = false;
    [-1, 1].forEach((side) => {
      const h = makePart(`DevilHorn_${side < 0 ? 'L' : 'R'}`, 'devilHorn', 'devilHorn', mats.devilHorn);
      h.position.set(side * 6.5 * S, (47.0 - HEAD_PIVOT_Y) * S, 1.0 * S);
      h.rotation.z = -side * 0.34;
      h.rotation.x = 0.14;
      this.devilHornsGroup.add(h);
    });
    this.headPivot.add(this.devilHornsGroup);

    this.roseGroup = new THREE.Group();
    this.roseGroup.position.set(0.6 * S, (26.6 - HEAD_PIVOT_Y) * S, 11.4 * S);
    this.roseGroup.visible = false;
    const rStem = makePart('Rose_Stem', 'roseStem', 'roseStem', mats.stemGreen);
    rStem.position.set(3.4 * S, 0.2 * S, 3.4 * S);
    rStem.rotation.set(Math.PI / 2 - 0.14, 0, -0.78);
    const rLeaf = makePart('Rose_Leaf', 'roseLeaf', 'roseLeaf', mats.stemGreen);
    rLeaf.position.set(3.2 * S, -0.5 * S, 3.6 * S);
    rLeaf.rotation.set(0.2, 0.5, -0.4);
    const rBloom = makePart('Rose_Bloom', 'roseBloom', 'roseBloom', mats.roseRed);
    rBloom.position.set(7.0 * S, 0.8 * S, 6.8 * S);
    this.roseGroup.add(rStem, rLeaf, rBloom);
    this.headPivot.add(this.roseGroup);

    // Physics & animation state
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3(0, 0, 0);
    this.yaw = 0;
    this.onGround = true;
    this.quadMode = false;
    this.quadBlend = 0;
    this.sprinting = false;
    this.activeEmote = 'normal';
    this.emoteAge = 0;
    this.petFor = 0;
    this.cheekLean = null;
    this.idleGlance = 0;
    this.snackGesture = null;
    this.sharedNap = false;
    this.waryStep = 0;
    this.photoLook = null;
    // 遊び（井戸をのぞく・つり・ぶらんこなど）の姿勢。{ pose, t, ... } を遊びの側が置く。
    this.activity = null;
    // 見つめる先（ちょうちょ、浮き、井戸の水面など）。頭だけをそちらへ向ける。
    this.lookTarget = null;
    this.lookOwner = null;
    // ちょうちょが頭にとまったときなど、見とれている間の表情。
    this.charmed = false;
    this.butterfly = null;
    this.lookAmount = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    // 広場でだけ、立ち止まったときのしぐさを許す。
    this.fidgetsEnabled = false;
    this.fidget = null;
    this.idleFor = 0;
    this.fidgetWait = 3.5 + Math.random() * 3;
    this.onFidget = null;
    this.spinOffset = 0;
    this.evening = false;
    this.night = false;
    this.snow = false;
    // 雨の日。屋根や木の下（sheltered）では、かさを閉じる。
    this.rain = false;
    this.sheltered = false;
    this.umbrellaHold = 0;
    // かさに入れてあげる相手の位置と、どれだけ傾けるか（0〜1）。
    this.umbrellaShare = null;
    this.umbrellaLean = 0;
    // かさを持つ手（-1: armL、1: armR）。入れてあげる相手の側の手に持ちかえる。
    this.umbrellaSideGoal = -1;
    this.umbrellaSideBlend = -1;
    this.frog = null;
    this.floorPose = false;
    this.renderPose = 'idle';
    this.animPhase = Math.random() * 10;

    // Autonomous AI state (for spawned crowd Ganadis)
    this.aiTimer = 0.5 + Math.random() * 2.0;
    this.aiTargetYaw = Math.random() * Math.PI * 2;
    this.aiMode = 'chaseBall';
  }

  setStyle(styleMode) {
    this.styleMode = styleMode;
    this.faceMesh.material = getFaceMaterial(this.currentFace, styleMode);
    if (this.bunFaceMesh) this.bunFaceMesh.material = getFaceMaterial('bun', styleMode);
    const isSmooth = (styleMode === 'smooth');
    const { lowGeos, smoothGeos } = this.assets;
    for (let i = 0; i < this.swappableParts.length; i++) {
      const item = this.swappableParts[i];
      item.mesh.geometry = isSmooth ? smoothGeos[item.smoothKey] : lowGeos[item.lowKey];
    }
    this.tailMesh.visible = this.isGonyani || !isSmooth;
    this.tailSmoothGroup.visible = !this.isGonyani && isSmooth;
    for (let i = 0; i < this.wireOverlays.length; i++) {
      const ov = this.wireOverlays[i];
      ov.wire.geometry = ov.parent.geometry;
    }
  }

  setWireframe(enabled) {
    this.wireframeOn = enabled;
    for (let i = 0; i < this.wireOverlays.length; i++) {
      this.wireOverlays[i].wire.visible = enabled;
    }
  }

  getTriangleCount() {
    const pose = this.renderPose;
    const body = pose === 'bun' ? this.bunGroup : pose === 'mochi' ? this.mochiMesh
      : (FLOOR_POSES.has(pose) || (this.quadMode && !BIPED_POSES.has(pose)) ? this.quadGroup : this.bipedGroup);
    let tris = 0;
    const countTree = (obj) => {
      if (obj === this.tailPivot && pose === 'mochi') return;
      if (obj !== body && (!obj.visible || obj === this.bipedGroup || obj === this.quadGroup || obj === this.mochiMesh)) return;
      if (obj.isMesh && !obj.userData.isWireframe && obj.geometry) {
        const g = obj.geometry;
        tris += g.index ? (g.index.count / 3) : (g.attributes.position.count / 3);
      }
      for (let i = 0; i < obj.children.length; i++) {
        countTree(obj.children[i]);
      }
    };
    countTree(this.root);
    return Math.round(tris);
  }

  setFace(faceId) {
    if (this.currentFace === faceId) return;
    this.currentFace = faceId;
    this.faceMesh.material = getFaceMaterial(faceId, this.styleMode);
  }

  setProp(propType) {
    this.haloMesh.visible = (propType === 'angel');
    this.angelWingsGroup.visible = (propType === 'angel');
    this.devilHornsGroup.visible = (propType === 'devil');
    this.devilWingsGroup.visible = (propType === 'devil');
    this.roseGroup.visible = (propType === 'rose');
  }

  // つりざおは右手に持たせる。使うときに初めて作る。
  setRod(visible) {
    if (!this.rodGroup) {
      if (!visible) return;
      this.rodGroup = new THREE.Group();
      this.rodGroup.position.set((this.isGonyani ? .6 : 1.1) * S, -6.6 * S, .9 * S);
      const pole = new THREE.Mesh(
        ensureFlatNormalAttribute(new THREE.CylinderGeometry(.011, .021, 1, 5).translate(0, .5, 0), true),
        createCelMaterial('#C99A62', '#A97B4B', '#7E5838'),
      );
      pole.name = 'Fishing_Rod';
      pole.scale.y = 1.4;
      // 腕を前に出したとき、さおが頭より高く斜め上を向く（後ろから見ても先が見える）。
      pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -.34, .94).normalize());
      const reel = new THREE.Mesh(
        ensureFlatNormalAttribute(new THREE.CylinderGeometry(.034, .034, .03, 7), true),
        createCelMaterial('#E9E4DC', '#C5C0BC', '#97939A'),
      );
      reel.rotation.z = Math.PI / 2;
      reel.position.set(0, .12, .02);
      pole.add(reel);
      this.rodTip = new THREE.Object3D();
      this.rodTip.position.set(0, 1, 0);
      pole.add(this.rodTip);
      this.rodGroup.add(pole);
      this.armRPivot.add(this.rodGroup);
    }
    this.rodGroup.visible = visible;
  }

  // やきいもの枝。右手に持って、先を火の上へ出す。先には遊びの側がおいもをつける。
  // 枝の先のおいもを、手に持ちかえる（食べるとき）。枝はしまう。
  holdStickFood() {
    if (this.handFood || !this.stickTip || !this.stickGroup?.visible) return;
    const food = this.stickTip.children.find((child) => child.isMesh);
    if (!food) return;
    this.stickGroup.children[0].visible = false;
    this.stickGroup.add(food);
    // 両手のあいだ、口の前に来るよう、右手から内側・前へずらす。
    food.position.set(this.isGonyani ? -.17 : -.2, -.02, .2);
    food.rotation.set(.3, 0, .6);
    food.scale.setScalar(1.15);
    this.handFood = food;
  }

  setStick(visible) {
    // しまうとき、または新しく枝を出すときは、前に手に持ったおいもを片づける。
    if (this.handFood && (!visible || !this.stickGroup?.visible)) {
      this.handFood.parent?.remove(this.handFood);
      this.handFood = null;
      if (this.stickGroup) this.stickGroup.children[0].visible = true;
    }
    if (!this.stickGroup) {
      if (!visible) return null;
      this.stickGroup = new THREE.Group();
      this.stickGroup.position.set((this.isGonyani ? .6 : 1.1) * S, -6.6 * S, .9 * S);
      const stick = new THREE.Mesh(
        ensureFlatNormalAttribute(new THREE.CylinderGeometry(.012, .018, 1, 5).translate(0, .5, 0), true),
        createCelMaterial('#A87B52', '#87603E', '#5F432B'),
      );
      stick.name = 'Roasting_Stick';
      stick.scale.y = 1.28;
      // 腕を前へ出すと、枝の先が少し下がって火の上にくる。
      stick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, -.12).normalize());
      this.stickTip = new THREE.Object3D();
      this.stickTip.position.set(0, 1, 0);
      stick.add(this.stickTip);
      this.stickGroup.add(stick);
      this.armRPivot.add(this.stickGroup);
    }
    this.stickGroup.visible = visible;
    return this.stickTip;
  }

  getRodTip(target) {
    if (!this.rodTip) return this.getHeadTopWorldPos(target);
    this.root.updateMatrixWorld(true);
    return this.rodTip.getWorldPosition(target);
  }

  // 雨の日の、はすの葉のかさ。使うときに初めて作る。
  // 茎は1本の管で、毎フレームは頂点の位置と面の向きだけを書きかえる（形を作り直さない）。
  ensureUmbrella() {
    if (this.umbrellaGroup) return;
    const cel = (geometry) => ensureFlatNormalAttribute(geometry, true);
    const group = new THREE.Group();
    group.name = 'Umbrella';
    // 茎：リングどうしを四角でつないだ管（重複頂点つき）。aFlatNormal も毎フレーム更新する。
    const faces = (STEM_RINGS - 1) * STEM_SIDES * 2;
    const stemGeometry = new THREE.BufferGeometry();
    stemGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(faces * 9), 3).setUsage(THREE.DynamicDrawUsage));
    stemGeometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(faces * 9), 3).setUsage(THREE.DynamicDrawUsage));
    stemGeometry.setAttribute('aFlatNormal', stemGeometry.attributes.normal);
    const stem = new THREE.Mesh(stemGeometry, createCelMaterial('#72BF63', '#529B4D', '#397539'));
    stem.name = 'Umbrella_Stem';
    stem.frustumCulled = false;
    group.add(stem);
    this.umbrellaStem = stem;
    // 前足の下に少し出る、茎の切り口。
    const stub = new THREE.Mesh(cel(new THREE.CylinderGeometry(.042, .042, .12, 6).translate(0, -.06, 0)), createCelMaterial('#72BF63', '#529B4D', '#397539'));
    const cap = new THREE.Mesh(cel(new THREE.CylinderGeometry(.043, .043, .01, 6).translate(0, -.12, 0)), createCelMaterial('#BEE39E', '#9CC67E', '#78A360'));
    stub.add(cap);
    group.add(stub);
    this.umbrellaStub = stub;

    // 葉：へそを中心にした浅いドーム。ふちはゆるく波打つ。葉の裏は明るめの色。
    const canopyGroup = new THREE.Group();
    const SEG = 14;
    const point = (rn, k, y) => {
      const a = k / SEG * Math.PI * 2;
      const wave = rn >= 1 ? 1 + .045 * Math.cos(5 * a) : 1;
      return [Math.cos(a) * LEAF.r * rn * wave, y + (rn >= 1 ? .025 * Math.sin(5 * a) : 0), Math.sin(a) * LEAF.r * rn * wave];
    };
    const tri = (list, a, b, c, up) => {
      const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      list.push(...((ny > 0) === up ? [a, b, c] : [a, c, b]));
    };
    const top = [], under = [], veins = [];
    for (let k = 0; k < SEG; k++) {
      for (const [list, up, dy] of [[top, true, 0], [under, false, -.02]]) {
        const d = (q) => [q[0], q[1] + dy, q[2]];
        const c0 = d([0, 0, 0]), m0 = d(point(.52, k, -.05)), m1 = d(point(.52, k + 1, -.05));
        const o0 = d(point(1, k, -.22)), o1 = d(point(1, k + 1, -.22));
        tri(list, c0, m0, m1, up);
        tri(list, m0, o0, o1, up);
        tri(list, m0, o1, m1, up);
      }
    }
    // 葉脈：へそから外へ6本。表から少し浮かせた細い三角。
    for (let i = 0; i < 6; i++) {
      const a = (i + .3) / 6 * Math.PI * 2;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const at = (rn) => -.05 * Math.min(1, rn / .52) - .17 * Math.max(0, (rn - .52) / .48) + .018;
      // 根元から先へ細くなる2段の細長い形にして、葉のドームに沿わせる。
      const r0 = .09, r1 = .45, r2 = .72;
      const p = (rn, half) => [[dx * rn * LEAF.r + px * half, at(rn), dz * rn * LEAF.r + pz * half], [dx * rn * LEAF.r - px * half, at(rn), dz * rn * LEAF.r - pz * half]];
      const [a0, b0] = p(r0, .016), [a1, b1] = p(r1, .011);
      const tip = [dx * r2 * LEAF.r, at(r2), dz * r2 * LEAF.r];
      tri(veins, a0, b0, b1, true);
      tri(veins, a0, b1, a1, true);
      tri(veins, a1, b1, tip, true);
    }
    const leafGeometry = (list) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3));
      geometry.computeVertexNormals();
      return cel(geometry);
    };
    const leafTop = new THREE.Mesh(leafGeometry(top), createCelMaterial('#68BE6A', '#4EA158', '#387D45'));
    leafTop.name = 'Umbrella_Leaf';
    const leafUnder = new THREE.Mesh(leafGeometry(under), createCelMaterial('#9CD693', '#82C07E', '#629E63'));
    leafUnder.name = 'Umbrella_LeafUnder';
    const leafVeins = new THREE.Mesh(leafGeometry(veins), createCelMaterial('#8CD182', '#6FB56B', '#4F9152'));
    const navel = new THREE.Mesh(cel(new THREE.CylinderGeometry(.105, .105, .02, 6)), createCelMaterial('#B8E39A', '#96C97D', '#70A35E'));
    navel.position.y = .01;
    // 葉は、茎の先（へその裏）を原点にして少し上に置く。かえるはへその上にとまる。
    const leaf = new THREE.Group();
    leaf.position.y = .02;
    leaf.add(leafTop, leafUnder, leafVeins, navel);
    this.umbrellaTipPoint = new THREE.Object3D();
    this.umbrellaTipPoint.position.y = .05;
    canopyGroup.add(leaf, this.umbrellaTipPoint);
    group.add(canopyGroup);
    group.visible = false;
    this.bodyGroup.add(group);
    this.umbrellaGroup = group;
    this.umbrellaCanopy = canopyGroup;
    this.umbrellaSway = 0;
  }

  // 前足から頭の上のはすの葉まで茎をのばす。相手がいれば、二匹のあいだ（少し相手寄り）へ葉を移して高くかかげる。
  updateUmbrella(dt, moving = false) {
    if (!this.umbrellaGroup) return;
    const u = this.umbrellaHold;
    this.umbrellaGroup.visible = u > .03;
    if (!this.umbrellaGroup.visible) {
      // 葉をおろしたら、いつもの手に戻しておく。
      if (!this.umbrellaShare) this.umbrellaSideGoal = this.umbrellaSideBlend = -1;
      return;
    }
    const share = this.umbrellaShare;
    let leanGoal = 0;
    if (share) {
      const dx = share.x - this.pos.x, dz = share.z - this.pos.z;
      const yaw = this.yaw + this.spinOffset;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const sideX = dx * c - dz * s, sideZ = dx * s + dz * c;
      const length = Math.hypot(sideX, sideZ) || 1;
      this.umbrellaSideX = sideX / length;
      this.umbrellaSideZ = sideZ / length;
      this.umbrellaShareDistance = length;
      if (Math.abs(this.umbrellaSideX) > .3) this.umbrellaSideGoal = Math.sign(this.umbrellaSideX);
      // 持ちかえが済んでから、葉を差し出す。
      leanGoal = Math.abs(this.umbrellaSideBlend - this.umbrellaSideGoal) < .35 ? (share.amount ?? 1) : 0;
    }
    this.umbrellaLean += (leanGoal - this.umbrellaLean) * Math.min(1, dt * 4);
    this.umbrellaSideBlend += (this.umbrellaSideGoal - this.umbrellaSideBlend) * Math.min(1, dt * 6);
    const lean = this.umbrellaLean;
    const right = (this.umbrellaSideBlend + 1) / 2;
    // 持ちかえ：右手（phi=0）と左手（phi=π）のあいだは、顔の前を弧を描いて通る。
    const phi = (1 - right) * Math.PI;
    const side = Math.cos(phi), front = Math.sin(phi);
    const lift = THREE.MathUtils.smoothstep(u, .05, .65);
    const open = THREE.MathUtils.smoothstep(u, .35, 1);
    const ux = this.umbrellaSideX || 0, uz = this.umbrellaSideZ || 0;
    // あいあいがさ：葉の中心は二匹の間より少し相手寄り（距離の55%）。茎は頭の後ろ寄りのすきまを通す。
    const reach = Math.min(THREE.MathUtils.clamp(this.umbrellaShareDistance || 1.7, 1.2, 1.9) * .55, 1);
    const cx = Math.abs(ux) * reach, cz = uz * reach - .08;
    const shared = [[.86, 1.32, -.08], [cx + .06, 1.86, -.19], [cx + .03, 2.3, -.16], [cx, 2.56, cz * .6 - .06], [cx, 2.72, cz]];
    // 天使の輪や悪魔の角をつけているときは、葉を少し高くかかげて重ならないようにする。
    const crown = this.haloMesh.visible || this.devilHornsGroup.visible ? .16 : 0;

    // 茎の通り道（体の座標）。最初の点は実際の前足の位置。
    const scale = this.bipedGroup.scale.x;
    this.armLPivot.updateMatrix();
    this.armRPivot.updateMatrix();
    umbrellaHand.set(-.6 * S, -6.6 * S, .9 * S).applyMatrix4(this.armLPivot.matrix);
    umbrellaHandR.set(.6 * S, -6.6 * S, .9 * S).applyMatrix4(this.armRPivot.matrix);
    stemKnots[0].lerpVectors(umbrellaHand, umbrellaHandR, right).multiplyScalar(scale);
    stemKnots[0].z += front * STEM_ARC[0];
    // かかげる途中：前半は肩の外から耳の外の上へ、後半で頭の上へ。
    const up1 = THREE.MathUtils.smoothstep(lift, 0, .6), up2 = THREE.MathUtils.smoothstep(lift, .45, 1);
    for (let k = 1; k < 6; k++) {
      const solo = STEM_SOLO[k - 1], low = STEM_LOWERED[k - 1], mid = STEM_RAISED_SIDE[k - 1], wide = shared[k - 1];
      const held = (i) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(low[i], mid[i], up1), solo[i], up2);
      const x = THREE.MathUtils.lerp(held(0), wide[0], lean);
      const y = THREE.MathUtils.lerp(held(1), wide[1], lean) + (k > 2 ? crown * lift : 0);
      const z = THREE.MathUtils.lerp(held(2), wide[2], lean);
      stemKnots[k].set(side * x, y, z + front * STEM_ARC[k]);
    }
    // 管の各リングの中心と向き。半径は握り 0.042 → 葉の付け根 0.028。
    for (let i = 0; i < STEM_RINGS; i++) stemCurve.getPoint(i / (STEM_RINGS - 1), stemCenters[i]);
    stemNormal.set(0, 0, 1);
    for (let i = 0; i < STEM_RINGS; i++) {
      const a = stemCenters[Math.max(0, i - 1)], b = stemCenters[Math.min(STEM_RINGS - 1, i + 1)];
      stemTangent.subVectors(b, a).normalize();
      // 前のリングの向きを引きついで、ねじれないようにする。
      stemBinormal.crossVectors(stemTangent, stemNormal);
      if (stemBinormal.lengthSq() < 1e-6) stemBinormal.crossVectors(stemTangent, UP);
      stemBinormal.normalize();
      stemNormal.crossVectors(stemBinormal, stemTangent).normalize();
      const t = i / (STEM_RINGS - 1);
      const radius = t < .5 ? THREE.MathUtils.lerp(.042, .036, t * 2) : THREE.MathUtils.lerp(.036, .028, (t - .5) * 2);
      for (let j = 0; j < STEM_SIDES; j++) {
        const a2 = j / STEM_SIDES * Math.PI * 2;
        stemRing[i * STEM_SIDES + j].copy(stemCenters[i])
          .addScaledVector(stemNormal, Math.cos(a2) * radius)
          .addScaledVector(stemBinormal, Math.sin(a2) * radius);
      }
    }
    const positions = this.umbrellaStem.geometry.attributes.position;
    const normals = this.umbrellaStem.geometry.attributes.normal;
    let v = 0;
    const put = (p0, p1, p2) => {
      stemFace[0].subVectors(p1, p0);
      stemFace[1].subVectors(p2, p0);
      stemFace[2].crossVectors(stemFace[0], stemFace[1]).normalize();
      for (const q of [p0, p1, p2]) {
        positions.setXYZ(v, q.x, q.y, q.z);
        normals.setXYZ(v, stemFace[2].x, stemFace[2].y, stemFace[2].z);
        v++;
      }
    };
    for (let i = 0; i < STEM_RINGS - 1; i++) {
      for (let j = 0; j < STEM_SIDES; j++) {
        const a0 = stemRing[i * STEM_SIDES + j], a1 = stemRing[i * STEM_SIDES + (j + 1) % STEM_SIDES];
        const b0 = stemRing[(i + 1) * STEM_SIDES + j], b1 = stemRing[(i + 1) * STEM_SIDES + (j + 1) % STEM_SIDES];
        put(a0, b0, b1);
        put(a0, b1, a1);
      }
    }
    positions.needsUpdate = true;
    normals.needsUpdate = true;
    this.umbrellaStem.geometry.computeBoundingSphere();
    // 切り口は、握りの下へ茎の向きのまま少し出す。
    stemTangent.subVectors(stemCenters[1], stemCenters[0]).normalize();
    this.umbrellaStub.position.copy(stemCenters[0]);
    this.umbrellaStub.quaternion.setFromUnitVectors(UP, stemTangent);

    // 葉：茎の先（へその裏）に置く。少しうしろへ傾け、あいあいがさでは相手側へ少しだけ傾ける。
    this.umbrellaCanopy.position.copy(stemCenters[STEM_RINGS - 1]);
    this.umbrellaSway += dt;
    const sway = Math.sin(this.umbrellaSway * 6.5 - .6) * (moving ? .04 : .012);
    this.umbrellaCanopy.rotation.set(-.07 - (moving ? .05 : 0) + sway + uz * .08 * lean, 0, -side * .03 * (1 - lean) - ux * .08 * lean);
    // 閉じた葉は細くすぼまり、開くにつれて広がる。二匹で入るときは大きく開く。
    const spread = THREE.MathUtils.lerp(.22, 1, open) * THREE.MathUtils.lerp(1, LEAF.share, lean);
    this.umbrellaCanopy.scale.set(spread, THREE.MathUtils.lerp(1.35, 1, open), spread);
  }

  getUmbrellaTip(target) {
    if (!this.umbrellaTipPoint || !this.umbrellaGroup?.visible) return this.getHeadCrownWorldPos(target);
    this.root.updateMatrixWorld(true);
    return this.umbrellaTipPoint.getWorldPosition(target);
  }

  setActivity(pose, extra = {}) {
    this.activity = pose ? { pose, t: 0, ...extra } : null;
    if (pose) this.cancelFidget();
  }

  cancelFidget() {
    if (!this.fidget) return;
    this.fidget = null;
    this.spinOffset = 0;
    this.idleFor = 0;
    this.fidgetWait = 6 + Math.random() * 6;
  }

  // 遊びのあとなどに、決まったしぐさをさせる（あくび、けづくろい）。
  playFidget(type) {
    const entry = type === 'shake' ? ['shake', 1.25] : FIDGETS[this.isGonyani ? 'gonyani' : 'ganadi'].find(([kind]) => kind === type);
    if (!entry) return;
    this.fidget = { type, duration: entry[1], t: 0 };
    this.lastFidget = type;
  }

  startFidget() {
    const base = FIDGETS[this.isGonyani ? 'gonyani' : 'ganadi'];
    // 雨にぬれたガナディは、ときどき体をぶるぶるっとふる。
    const pool = this.rain && !this.sheltered && !this.isGonyani ? [...base, ['shake', 1.25], ['shake', 1.25]] : base;
    // はすの葉をかざしている間は、葉をおろすあくびと、葉を持つ右手を使う毛づくろいはしない。
    const holding = this.umbrellaHold > .5;
    const options = pool.filter(([type]) => type !== this.lastFidget
      && !(holding && (type === 'yawn' || (type === 'groom' && this.umbrellaSideGoal > 0))));
    const [type, duration] = options[Math.floor(Math.random() * options.length)];
    this.lastFidget = type;
    this.fidget = { type, duration, t: 0 };
    this.onFidget?.(type, this);
  }

  setEmote(emoteId) {
    const em = this.emotes.find((emote) => emote.id === emoteId) || this.emotes[0];
    this.activeEmote = em.id;
    this.emoteAge = 0;
    this.setFace(em.face);
    this.setProp(em.prop);
  }

  setVisible(v) {
    this.root.visible = v;
    this.shadowMesh.visible = v;
    this.breathGroup.visible = v;
  }

  dispose(worldScene, charScene) {
    charScene.remove(this.root);
    charScene.remove(this.breathGroup);
    worldScene.remove(this.shadowMesh);
    this.shadowMesh.geometry.dispose();
    this.shadowMat.dispose();
    for (const puff of this.breathGroup.children) puff.material.dispose();
  }

  updateBreath(dt, active) {
    const puffs = this.breathGroup.children;
    for (const puff of puffs) {
      if (!puff.visible) continue;
      const { age, velocity, size } = puff.userData;
      const life = Math.min(1, age / BREATH_LIFE);
      puff.userData.age += dt;
      puff.position.addScaledVector(velocity, dt);
      puff.scale.setScalar(size * (.35 + .9 * Math.sqrt(life)));
      puff.material.opacity = .5 * (1 - life) * Math.min(1, age * 9);
      puff.visible = age < BREATH_LIFE;
    }
    if (!active) {
      this.breathTimer = Math.min(this.breathTimer, .8);
      return;
    }
    this.breathTimer -= dt;
    if (this.breathTimer > 0) return;
    const asleep = this.floorPose || this.sharedNap;
    this.breathTimer = (asleep ? 3.2 : 2.1) + Math.random() * 1.1;

    let puff = puffs.find((item) => !item.visible);
    if (!puff && puffs.length < 3) {
      breathTexture ??= softPuffTexture();
      puff = new THREE.Sprite(applyGlowBlending(new THREE.SpriteMaterial({ map: breathTexture, opacity: 0 })));
      puff.userData.velocity = new THREE.Vector3();
      this.breathGroup.add(puff);
    }
    if (!puff) return;
    const scale = this.root.scale.x;
    const forwardX = Math.sin(this.yaw), forwardZ = Math.cos(this.yaw);
    if (this.renderPose === 'bun') {
      // ガナディまんは、てっぺんから湯気が立つ。
      this.bunGroup.updateWorldMatrix(true, false);
      this.bunGroup.localToWorld(mouth.set(0, 1.12, 0));
      puff.userData.velocity.set(0, .42, 0).multiplyScalar(scale);
    } else {
      this.headPivot.updateWorldMatrix(true, false);
      this.headPivot.localToWorld(mouth.set(0, (HEAD_LOCAL_CY - 8.2) * S, 13.8 * S));
      puff.userData.velocity.set(forwardX * .34, .16, forwardZ * .34).multiplyScalar(scale);
    }
    puff.position.copy(mouth);
    puff.userData.age = 0;
    puff.userData.size = (asleep ? .2 : .3) * scale;
    puff.scale.setScalar(.01);
    puff.visible = true;
  }

  updateAnimation(dt, speed, sprinting, isStudioMode, perched = false) {
    const paired = this.cheekLean !== null;
    this.sprinting = sprinting;

    const moving = speed > 0.25;
    const rate = moving ? (sprinting ? 14.5 : 9.8) : 3.4;
    this.animPhase += dt * rate;
    const t = this.animPhase;
    const s = Math.sin(t);
    const c = Math.cos(t);

    const em = this.emotes.find((emote) => emote.id === this.activeEmote) || this.emotes[0];
    let pose = em.pose;
    if (this.activity) this.activity.t += dt;
    if (perched) pose = 'perch';
    else if (paired) pose = 'cheek';
    else if (this.activity) pose = this.activity.pose;
    else if (pose === 'bun') pose = this.snackGesture ? 'sit' : 'bun';
    else if (moving) pose = sprinting ? 'run' : 'walk';
    else if (!this.onGround) pose = 'jump';
    else if (this.snackGesture) pose = 'sit';
    else if (this.sharedNap) pose = this.isGonyani ? 'loaf' : 'sleep';
    else if (this.waryStep) pose = 'wary';
    // For a photo, reach the deepest part of the bow when the actor finishes turning.
    const bowProgress = this.photoLook === null ? this.emoteAge / .86 : this.photoLook * .5;
    const finishedBow = pose === 'bow' && bowProgress >= 1;
    if (finishedBow) pose = 'idle';
    // 立ち止まってしばらくすると、ひとりでしぐさを始める。何か起きたらすぐやめる。
    // あいあいがさの間は、あくびなどで葉をおろさないよう、しぐさを始めない。
    const restless = this.fidgetsEnabled && !isStudioMode && pose === 'idle' && this.onGround && !finishedBow
      && !this.petFor && !this.lookTarget && !this.idleGlance && this.photoLook === null && this.activeEmote === 'normal'
      && !this.umbrellaShare;
    if (restless) {
      this.idleFor += dt;
      if (!this.fidget && this.idleFor >= this.fidgetWait) this.startFidget();
    } else {
      this.idleFor = 0;
      this.cancelFidget();
    }
    if (this.fidget) {
      this.fidget.t += dt;
      if (this.fidget.t >= this.fidget.duration) this.cancelFidget();
      else pose = 'fidget';
    }
    const useBipedPose = BIPED_POSES.has(pose);
    const qTarget = Number(this.quadMode && !useBipedPose);
    const blend = useBipedPose && !paired ? 1 : Math.min(1, dt * 11);
    this.quadBlend += (qTarget - this.quadBlend) * blend;
    if (Math.abs(qTarget - this.quadBlend) < .002) this.quadBlend = qTarget;
    const qb = this.quadBlend;
    const floorPose = FLOOR_POSES.has(pose);
    const mochi = pose === 'mochi';
    const bun = pose === 'bun';
    const changedForm = floorPose !== this.floorPose || mochi !== (this.renderPose === 'mochi')
      || bun !== (this.renderPose === 'bun')
      || (floorPose && this.isGonyani && pose !== this.renderPose)
      || useBipedPose !== BIPED_POSES.has(this.renderPose);
    this.renderPose = pose;
    this.floorPose = floorPose;
    this.emoteAge += dt;
    this.petFor = Math.max(0, this.petFor - dt);

    // 歩行リグの切り替えとは独立して、休んでいる姿勢では胴体を置き直す。
    this.bipedGroup.visible = !bun && !floorPose && !mochi && qb < .96;
    this.quadGroup.visible = !bun && !mochi && (floorPose || qb > .04);
    this.bipedGroup.scale.setScalar(Math.max(.001, 1 - qb));
    this.quadGroup.scale.setScalar(floorPose ? 1 : Math.max(.001, qb));
    if (this.mochiMesh) this.mochiMesh.visible = mochi;
    if (this.bunGroup) this.bunGroup.visible = bun;
    this.headPivot.visible = !bun;

    // Automatic expression override while sprinting/jumping (respecting active emote when idle)
    if (this.sharedNap) {
      this.setFace(this.isGonyani ? 'gonyani-sleep' : 'sleep');
    } else if (this.isGonyani) {
      this.setFace(pose === 'jump' || (moving && em.pose === 'sleep') ? this.emotes[0].face : em.face);
    } else if (!this.onGround) {
      this.setFace(this.vel.y >= 0 ? 'happy' : 'normal');
    } else if (moving && sprinting) {
      this.setFace('happy');
    } else if (moving) {
      this.setFace((em.face === 'sleep' || em.face === 'geso') ? 'normal' : em.face);
    } else {
      this.setFace(em.face);
    }

    // Joint targets
    let bodyY = 0;
    let bodyPitch = 0, bodyRoll = 0;
    let headPitch = 0, headRoll = 0, headYaw = 0;
    let armLP = 0, armRP = 0, armLZ = -0.18, armRZ = 0.18;
    let footLP = 0, footRP = 0;
    let footSpread = 0, footLift = 0, footForward = 0;
    let earLFlap = 0, earRFlap = 0, earBack = 0;
    let tailWag = s * 0.26, tailPitch = 0;

    if (pose === 'idle') {
      bodyY = Math.sin(t) * 0.45 * S;
      earLFlap = Math.sin(t) * 0.05;
      earRFlap = Math.sin(t) * 0.05;
      if (finishedBow) this.setFace('normal');
      if (this.isGonyani && this.idleGlance) {
        this.setFace(this.idleGlance < 0 ? 'gonyani-glance-left' : 'gonyani-glance-right');
      } else if (!this.isGonyani) {
        headYaw += this.idleGlance;
      }
      if (this.charmed) {
        this.setFace(this.isGonyani ? 'gonyani-stare' : 'happy');
        tailWag = Math.sin(t * (this.isGonyani ? .8 : 2.6)) * (this.isGonyani ? .12 : .44);
      }
    } else if (pose === 'stare') {
      headYaw = .14;
      tailWag = Math.sin(t * .7) * .08;
    } else if (pose === 'cheek') {
      const { side, amount } = this.cheekLean;
      const lean = side * amount;
      bodyRoll = (this.isGonyani ? -.065 : -.13) * lean;
      headRoll = (this.isGonyani ? -.20 : -.10) * lean;
      headYaw = (this.isGonyani ? -.32 : .29) * lean;
      headPitch = -.045 * amount;
      tailWag = Math.sin(t * 1.15) * (this.isGonyani ? .07 : .29);
      if (this.isGonyani) this.setFace('gonyani-stare');
    } else if (pose === 'wary') {
      bodyY = -.65 * S;
      bodyPitch = .14;
      headPitch = -.09;
      earLFlap = -.57; earRFlap = -.57;
      tailPitch = -.19;
      tailWag = Math.sin(t * 2.4) * .18;
      if (this.waryStep) {
        footLP = Math.sin(t * 3.2) * .56 * this.waryStep;
        footRP = -footLP;
        this.setFace('gonyani-wary');
      }
    } else if (pose === 'walk') {
      bodyY = Math.abs(s) * 0.9 * S;
      bodyRoll = s * 0.07;
      bodyPitch = 0.06;
      headRoll = -s * 0.04;
      armLP = s * 0.65;
      armRP = -s * 0.65;
      footLP = -s * 0.62;
      footRP = s * 0.62;
      earLFlap = Math.abs(s) * 0.14;
      earRFlap = Math.abs(c) * 0.14;
      tailWag = s * 0.48;
    } else if (pose === 'run') {
      bodyY = Math.abs(s) * 1.45 * S;
      bodyPitch = 0.19;
      bodyRoll = s * 0.10;
      headPitch = -0.10;
      armLP = s * 0.98;
      armRP = -s * 0.98;
      armLZ = -0.32; armRZ = 0.32;
      footLP = -s * 0.95;
      footRP = s * 0.95;
      earBack = -0.28;
      earLFlap = 0.22 + Math.abs(s) * 0.18;
      earRFlap = 0.22 + Math.abs(c) * 0.18;
      tailWag = s * 0.56;
    } else if (pose === 'jump') {
      const rising = this.vel.y >= 0;
      bodyPitch = rising ? -0.09 : 0.10;
      armLP = -0.5; armRP = -0.5;
      armLZ = rising ? -1.45 : -0.85;
      armRZ = rising ? 1.45 : 0.85;
      footLP = rising ? 0.25 : -0.25;
      footRP = rising ? -0.25 : 0.25;
      earLFlap = rising ? -0.10 : 0.42;
      earRFlap = rising ? -0.10 : 0.42;
    } else if (pose === 'hug') {
      bodyY = Math.sin(t) * 0.35 * S;
      headPitch = -0.08;
      headRoll = Math.sin(t) * 0.07;
      armLP = -1.25; armRP = -1.25;
      armLZ = -0.55; armRZ = 0.55;
      tailWag = Math.sin(t * 2.0) * 0.42;
    } else if (pose === 'du') {
      headPitch = 0.08;
      headRoll = -0.09 + Math.sin(t * 2.6) * 0.03;
      armLP = -0.35; armRP = -0.35;
      armLZ = -0.20; armRZ = 0.20;
      earLFlap = -0.12; earRFlap = -0.10;
      tailPitch = -0.22;
    } else if (pose === 'cry') {
      bodyY = Math.abs(s) * 0.55 * S;
      headPitch = -0.06;
      headRoll = Math.sin(t * 2.6) * 0.12;
      armLP = -0.75 + Math.sin(t * 2.6) * 0.38;
      armRP = -0.75 - Math.sin(t * 2.6) * 0.38;
      armLZ = -1.15; armRZ = 1.15;
      footLP = Math.sin(t * 2.6) * 0.28;
      footRP = -Math.sin(t * 2.6) * 0.28;
    } else if (pose === 'geso') {
      bodyY = -0.5 * S;
      bodyPitch = 0.11;
      headPitch = 0.15;
      headRoll = 0.12;
      armLZ = -0.04; armRZ = 0.04;
      earLFlap = -0.20; earRFlap = -0.18;
      tailPitch = -0.30;
      tailWag = 0;
    } else if (pose === 'dance') {
      bodyY = Math.abs(Math.sin(t * 1.8)) * 1.3 * S;
      bodyRoll = Math.sin(t * 1.8) * 0.14;
      headRoll = Math.sin(t * 1.8) * 0.12;
      headYaw = Math.sin(t * 1.8) * 0.10;
      armLZ = -0.55 - Math.max(0, Math.sin(t * 1.8)) * 1.15;
      armRZ = 0.55 + Math.max(0, -Math.sin(t * 1.8)) * 1.15;
      armLP = -0.35; armRP = -0.35;
      earLFlap = 0.18 + Math.sin(t * 1.8) * 0.16;
      earRFlap = 0.18 - Math.sin(t * 1.8) * 0.16;
      tailWag = Math.sin(t * 2.6) * 0.52;
    } else if (pose === 'fierce') {
      bodyY = Math.abs(Math.sin(t * 2.2)) * 0.65 * S;
      bodyPitch = 0.14;
      headPitch = -0.08;
      headRoll = Math.sin(t * 2.4) * 0.07;
      armLP = -1.0; armRP = -1.0;
      armLZ = -1.15; armRZ = 1.15;
      earLFlap = 0.28; earRFlap = 0.28;
    } else if (pose === 'angel') {
      bodyY = (1.8 + Math.sin(t * 1.4) * 0.9) * S;
      headRoll = Math.sin(t * 1.2) * 0.06;
      armLP = -0.45; armRP = -0.45;
      armLZ = -0.65; armRZ = 0.65;
      earLFlap = 0.12 + Math.sin(t * 1.4) * 0.08;
      earRFlap = 0.12 + Math.sin(t * 1.4) * 0.08;
    } else if (pose === 'devil') {
      bodyY = Math.sin(t * 1.6) * 0.5 * S;
      bodyPitch = 0.07;
      headPitch = -0.06;
      headRoll = Math.sin(t * 1.4) * 0.08;
      armLP = -0.7; armRP = -0.7;
      armLZ = -0.65; armRZ = 0.65;
      earLFlap = 0.16; earRFlap = 0.16;
      tailWag = Math.sin(t * 2.3) * 0.45;
    } else if (pose === 'rose') {
      bodyRoll = Math.sin(t * 0.8) * 0.04;
      headRoll = 0.11;
      headPitch = -0.05;
      armLP = -0.75; armLZ = -0.58;
      armRP = -0.15; armRZ = 0.18;
    } else if (pose === 'sit' || pose === 'perch') {
      bodyY = perched ? -.17 : -.096;
      bodyPitch = perched ? 0 : -.085;
      headPitch = perched ? 0 : .075;
      headRoll = -0.05;
      armLP = armRP = perched ? -.74 : -.42;
      armLZ = perched ? .14 : -.12;
      armRZ = -armLZ;
      footLP = footRP = perched ? -1.32 : -1.08;
      if (!perched) {
        footSpread = .053;
        footForward = .19;
        footLift = .016;
        if (this.snackGesture) {
          const { side, look, reach, chew } = this.snackGesture;
          bodyPitch += .13 * reach;
          headYaw = side * (.13 + .26 * look);
          headPitch += .25 * look + .12 * reach + .045 * chew;
          if (side < 0) armLP -= .83 * reach;
          else armRP -= .83 * reach;
          this.setFace(this.emotes[0].face);
        }
      }
      tailWag = Math.sin(t * 1.6) * 0.34;
    } else if (pose === 'bow') {
      const dip = Math.sin(Math.PI * clamp(bowProgress, 0, 1));
      bodyY = -.018 * dip;
      bodyPitch = .10 * dip;
      headPitch = .31 * dip;
      armLP = armRP = -.32 * dip;
      footLift = .033 * dip;
      earLFlap = earRFlap = .13 * dip;
    } else if (mochi) {
      headRoll = -.11 + Math.sin(t * .78) * .04;
      tailWag = 0;
      this.mochiMesh.scale.set(1, 1 + Math.sin(t * .76) * .028, 1);
    } else if (bun) {
      const bounce = moving && this.onGround ? Math.abs(s) : 0;
      const breathe = Math.sin(t * .65) * .016;
      const pet = Math.sin(clamp((1.4 - this.petFor) / .52, 0, 1) * Math.PI);
      bodyY = bounce * (sprinting ? .16 : .09);
      this.bunGroup.scale.set(1 - breathe + .035 * pet, 1 + breathe + .04 * bounce - .06 * pet, 1);
    } else if (pose === 'fidget') {
      const { type, t: age, duration } = this.fidget;
      const k = clamp(age / duration, 0, 1);
      const ease = Math.sin(Math.PI * k);
      bodyY = Math.sin(t) * 0.45 * S;
      if (type === 'sniff') {
        // 地面のにおいをかいで、鼻先を左右に動かす。
        bodyPitch = .17 * ease;
        headPitch = .44 * ease + Math.sin(age * 27) * .035 * ease;
        headYaw = Math.sin(age * 2.4) * .34 * ease;
        earLFlap = earRFlap = .12 * ease;
        tailWag = Math.sin(age * 9) * .42;
      } else if (type === 'chase') {
        // しっぽを追いかけて二回まわり、少しふらつく。
        const spin = clamp(age / (duration * .72), 0, 1);
        this.spinOffset = -4 * Math.PI * spin * spin * (3 - 2 * spin);
        const spinning = spin < 1;
        const dizzy = spinning ? 0 : 1 - clamp((age - duration * .72) / (duration * .28), 0, 1);
        bodyPitch = spinning ? .14 : 0;
        bodyY = spinning ? Math.abs(Math.sin(age * 15)) * .9 * S : 0;
        headYaw = spinning ? -.52 : 0;
        headRoll = Math.sin(age * 8) * .16 * dizzy;
        bodyRoll = Math.sin(age * 8 + 1) * .05 * dizzy;
        footLP = spinning ? Math.sin(age * 15) * .6 : 0;
        footRP = -footLP;
        armLP = -footLP * .8;
        armRP = footLP * .8;
        tailWag = Math.sin(age * 20) * .6;
        this.setFace(spinning ? 'happy' : 'normal');
      } else if (type === 'yawn') {
        headPitch = -.34 * ease;
        armLP = armRP = -2.35 * ease;
        armLZ = -.18 - .3 * ease;
        armRZ = .18 + .3 * ease;
        bodyY += .018 * ease;
        footLift = .01 * ease;
        if (k > .18 && k < .82) this.setFace(this.isGonyani ? 'gonyani-sleep' : 'sleep');
      } else if (type === 'look') {
        // 首をめぐらせて、まわりを見る。
        headYaw = Math.sin(k * Math.PI * 2) * .64 * Math.min(1, ease * 2);
        headPitch = -.07 * ease;
        if (this.isGonyani) {
          this.setFace(headYaw < -.25 ? 'gonyani-glance-left' : headYaw > .25 ? 'gonyani-glance-right' : 'gonyani-normal');
        }
      } else if (type === 'groom') {
        // 前足をなめて、顔をこする。
        armRP = -2.0 * ease;
        armRZ = .18 - .42 * ease;
        headPitch = .2 * ease + Math.sin(age * 11) * .06 * ease;
        headRoll = -.13 * ease;
        headYaw = -.16 * ease;
        if (k > .15 && k < .85) this.setFace('gonyani-sleep');
      } else if (type === 'shake') {
        // 雨にぬれて、体をぶるぶるっとふる。
        const wobble = Math.sin(age * 32);
        bodyRoll = wobble * .22 * ease;
        headRoll = -wobble * .2 * ease;
        earLFlap = .3 + wobble * .4 * ease;
        earRFlap = .3 - wobble * .4 * ease;
        tailWag = wobble * .6 * ease;
        this.setFace('du');
      } else if (type === 'flick') {
        tailWag = Math.sin(age * 13) * .52 * ease;
        tailPitch = -.1 * ease;
        earLFlap = earRFlap = -Math.max(0, Math.sin(age * 19)) * .32 * ease;
        this.setFace(k > .3 && k < .75 ? 'gonyani-glance-right' : 'gonyani-normal');
      }
    } else if (pose === 'peek') {
      // 井戸のふちは頭の下より高いので、前足をかけて体を持ちあげ、ふちの上から頭を出してのぞきこむ。
      const lean = this.activity.lean ?? 1;
      bodyY = PEEK_LIFT * lean;
      bodyPitch = PEEK_PITCH * lean;
      headPitch = PEEK_HEAD * lean;
      armLP = armRP = -1.45 * lean;
      armLZ = -.32; armRZ = .32;
      footLP = footRP = .45 * lean;
      earLFlap = earRFlap = .28 * lean;
      tailWag = Math.sin(t * 1.4) * .3;
    } else if (pose === 'push') {
      // 木の幹を両手で押して、ゆさぶる。
      const shove = this.activity.shove ?? 0;
      bodyPitch = .2 + .16 * shove;
      bodyY = -.012 * shove;
      armLP = armRP = -1.55 + .15 * shove;
      armLZ = -.24; armRZ = .24;
      headPitch = -.04;
      footLP = .28; footRP = -.22;
      earLFlap = earRFlap = .1 + .2 * shove;
      tailWag = Math.sin(t * 2) * .3;
    } else if (pose === 'fish') {
      // 桟橋に座って、右手でさおを持つ。魚がかかると腕が上がる。
      // pull：糸が張るほど体をそらしてふんばる。perk：浮きが沈んだ瞬間、耳がぴんと立つ。
      // fall：糸が切れた。ガナディはしりもち、ゴニャニは耳をふせて水面をじっと見る。
      const tug = this.activity.tug ?? 0;
      const pull = this.activity.pull ?? 0;
      const perk = this.activity.perk ?? 0;
      const fall = this.activity.fall ?? 0;
      bodyY = -.096;
      bodyPitch = -.085 + .05 * tug - .1 * pull;
      headPitch = .1 - .08 * tug - .07 * perk;
      armRP = -1.22 - .5 * tug;
      armRZ = .08 + .38 * tug;
      armLP = -.95 - .3 * tug;
      armLZ = .1;
      footLP = footRP = -1.08;
      footSpread = .053;
      footForward = .19;
      footLift = .016;
      tailWag = Math.sin(t * (1.2 + tug * 3)) * (.3 + .2 * tug);
      earLFlap = earRFlap = -.3 * perk;
      if (fall > 0) {
        const k = Math.min(1, fall * 1.6);
        if (this.isGonyani) {
          earLFlap = earRFlap = .45 * k;
          headPitch += .14 * k;
          tailPitch = -.2 * k;
          this.setFace('gonyani-stare');
        } else {
          bodyPitch -= .42 * k;
          bodyY -= .03 * k;
          headPitch -= .12 * k;
          armLP += (-2.3 - armLP) * k;
          armRP += (-2.3 - armRP) * k;
          footLP = footRP = -1.08 - .5 * k;
          earLFlap = earRFlap = .3 * k;
          this.setFace('du');
        }
      }
    } else if (pose === 'swing') {
      // ぶらんこの綱を両手で持ち、こぐたびに足を伸ばす。
      const kick = this.activity.kick ?? 0;
      bodyY = -.13;
      bodyPitch = this.activity.tilt ?? 0;
      armLP = armRP = -2.55;
      armLZ = -.55; armRZ = .55;
      footLP = footRP = -1.36 + .42 * kick;
      footSpread = .03;
      footLift = .02;
      headPitch = -.04;
      earLFlap = earRFlap = .12 - .25 * kick;
      tailWag = Math.sin(t * 1.4) * .3;
    } else if (pose === 'bonk') {
      // りんごが頭に当たって、くらくらする。
      const age = this.activity.t;
      const dizzy = Math.max(0, 1 - age / 1.7);
      headRoll = Math.sin(age * 9) * .17 * dizzy;
      bodyRoll = Math.sin(age * 9 + 1) * .06 * dizzy;
      bodyY = -.035 * Math.max(0, 1 - age * 4);
      headPitch = .1;
      armLP = armRP = -.3;
      earLFlap = earRFlap = -.22;
      this.setFace(this.isGonyani ? 'gonyani-wary' : 'du');
    } else if (pose === 'swat') {
      // ゴニャニが前足でちょいっと払う。
      const up = Math.sin(Math.PI * clamp(this.activity.t / .5, 0, 1));
      armRP = -2.5 * up;
      armRZ = .18 + .3 * up;
      bodyY = .03 * up;
      bodyPitch = -.08 * up;
      headPitch = -.26 * up;
      earLFlap = earRFlap = .16 * up;
      this.setFace('gonyani-stare');
    } else if (pose === 'shake') {
      // 水に落ちたあと、ぶるぶるっと体をふる。
      const age = this.activity.t;
      const amount = Math.max(0, 1 - age / 1.15);
      const wobble = Math.sin(age * 32);
      bodyRoll = wobble * .22 * amount;
      headRoll = -wobble * .2 * amount;
      earLFlap = .3 + wobble * .4 * amount;
      earRFlap = .3 - wobble * .4 * amount;
      tailWag = wobble * .6 * amount;
      this.setFace(this.isGonyani ? 'gonyani-wary' : 'du');
    } else if (pose === 'dig') {
      // 前足で地面をほる。ガナディはいきおいよく、ゴニャニは片手でちょいちょい。
      const age = this.activity.t;
      const paw = Math.sin(age * (this.isGonyani ? 10 : 22));
      bodyPitch = this.isGonyani ? .3 : .46;
      bodyY = -.03;
      headPitch = .3;
      if (this.isGonyani) {
        armRP = -1.0 + paw * .5;
        armRZ = .1;
        armLP = -.35;
        armLZ = -.22;
      } else {
        armLP = -1.05 + paw * .7;
        armRP = -1.05 - paw * .7;
        armLZ = -.16;
        armRZ = .16;
      }
      footLP = footRP = .3;
      earLFlap = earRFlap = .24 + Math.abs(paw) * .12;
      tailWag = Math.sin(age * (this.isGonyani ? 4 : 18)) * (this.isGonyani ? .2 : .55);
      tailPitch = this.isGonyani ? -.15 : -.3;
      if (this.isGonyani) this.setFace('gonyani-stare');
    } else if (pose === 'startle') {
      // びっくりして、両手を上げて後ろへ跳ぶ。
      const k = Math.max(0, 1 - this.activity.t / 1.1);
      armLP = armRP = -.6;
      armLZ = -.2 - 1.2 * k;
      armRZ = .2 + 1.2 * k;
      bodyPitch = -.12 * k;
      headPitch = -.1;
      earLFlap = earRFlap = -.3;
      tailPitch = -.25;
      this.setFace(this.isGonyani ? 'gonyani-wary' : 'du');
    } else if (pose === 'scratch') {
      // 木の幹に前足をかけて、つめをとぐ。とぎ終わるころには目を細める。
      const age = this.activity.t;
      const stroke = Math.sin(age * 13);
      bodyPitch = .2;
      bodyY = .04;
      armLP = -2.55 + stroke * .32;
      armRP = -2.55 - stroke * .32;
      armLZ = -.12;
      armRZ = .12;
      footLP = footRP = .1;
      headPitch = -.42;
      tailPitch = -.35;
      tailWag = Math.sin(age * 3) * .15;
      earLFlap = earRFlap = -.1;
      if (this.isGonyani) this.setFace(age > .7 ? 'gonyani-sleep' : 'gonyani-stare');
    } else if (pose === 'showFish') {
      // つれたものを両手で胸の前に持って見せる。ガナディは魚ならぴょんぴょん、長ぐつならしょんぼり。
      // ゴニャニは魚をじっと見つめ、長ぐつからは顔をそむける。
      const age = this.activity.t;
      const boot = this.activity.boot;
      armLP = armRP = -1.45;
      armLZ = .5; armRZ = -.5;
      if (!this.isGonyani && !boot) {
        bodyY = Math.abs(Math.sin(age * 7.5)) * .13 * Math.max(0, 1 - age / 2);
        tailWag = Math.sin(age * 16) * .6;
        earLFlap = earRFlap = .25 * Math.abs(Math.sin(age * 7.5));
        this.setFace('happy');
      } else if (!this.isGonyani) {
        headPitch = .2;
        earLFlap = earRFlap = -.32;
        tailPitch = -.3;
        this.setFace('du');
      } else if (!boot) {
        // きれいに つりあげたときは、しっぽをふわりと大きく揺らす。
        const proud = this.activity.perfect;
        headPitch = .2;
        tailWag = Math.sin(age * (proud ? 2.6 : 5)) * (proud ? .7 : .35);
        earLFlap = earRFlap = proud ? -.16 : -.08;
        this.setFace('gonyani-stare');
      } else {
        headYaw = .55;
        headPitch = -.04;
        earLFlap = earRFlap = -.3;
        this.setFace('gonyani-wary');
      }
    } else if (pose === 'nightSit') {
      // 夜の遊び：座って空を見上げる（up）、両手を合わせておねがい（wish）、
      // すくったホタルを手の中に見る（cup）、鼻先にとまったホタルを見る（nose）。
      const a = this.activity;
      const up = a.up ?? 0, wish = a.wish ?? 0, cup = a.cup ?? 0, nose = a.nose ?? 0;
      bodyY = -.096;
      bodyPitch = -.085 - .14 * up + .16 * cup;
      headPitch = .075 - .48 * up + .32 * cup + .26 * nose + .16 * wish * up;
      armLP = armRP = -.42 + .62 * up * (1 - wish) - 1.25 * wish - .8 * cup;
      armLZ = -.12 - .16 * up * (1 - wish) + .72 * wish + .6 * cup;
      armRZ = -armLZ;
      footLP = footRP = -1.08;
      footSpread = .053;
      footForward = .19;
      footLift = .016;
      tailWag = Math.sin(t * 1.1) * .22;
      earLFlap = earRFlap = .04 * Math.sin(t) - .1 * nose;
      if (wish > .5) this.setFace(this.isGonyani ? 'gonyani-sleep' : 'sleep');
      else if (nose > .5 && !this.isGonyani) this.setFace('happy');
      else if (cup > .5 && this.isGonyani) this.setFace('gonyani-stare');
    } else if (pose === 'dewPeek') {
      // 葉っぱのしずくを、かがんでのぞきこむ。ゴニャニは前足でちょいっとつつき（poke）、
      // ガナディは鼻を近づけてくんくんする（sniff）。
      const a = this.activity;
      const lean = a.lean ?? 0, poke = a.poke ?? 0, sniff = a.sniff ?? 0;
      bodyY = -.05 * lean;
      bodyPitch = .3 * lean + .06 * sniff;
      headPitch = .42 * lean + .1 * sniff + Math.sin(t * 26) * .02 * sniff;
      armLP = armRP = -.5 * lean;
      armLZ = -.2; armRZ = .2;
      if (poke > 0) {
        armRP = -.5 * lean - .9 * poke;
        armRZ = .2 - .15 * poke;
      }
      footLP = footRP = .25 * lean;
      earLFlap = earRFlap = .18 * lean;
      tailWag = Math.sin(t * (this.isGonyani ? 3 : 9)) * (this.isGonyani ? .25 : .45);
      if (this.isGonyani && lean > .5) this.setFace('gonyani-stare');
    } else if (pose === 'boxhead') {
      // 頭にはまった段ボールを両手で持って、よたよた歩く。
      const age = this.activity.t;
      const step = Math.sin(age * 9);
      armLP = armRP = -2.45;
      armLZ = -.6;
      armRZ = .6;
      earLFlap = earRFlap = BOXHEAD_EAR;
      footLP = -step * .5;
      footRP = step * .5;
      bodyRoll = step * .08;
      bodyY = Math.abs(step) * .02;
      headRoll = Math.sin(age * 4.5) * .1;
      tailWag = Math.sin(age * 12) * .45;
      this.setFace(this.isGonyani ? 'gonyani-wary' : 'du');
    } else if (pose === 'logsit' || pose === 'roast') {
      // 丸太に腰かけて、足をぶらぶらさせる。やきいもの間は、右手で枝を火の上に出す。
      const { hold = 0, blow = 0, chew = 0 } = this.activity;
      bodyY = -.17;
      headPitch = .06 + .12 * hold + .18 * blow;
      headRoll = -.05;
      armLP = armRP = -.74;
      armLZ = .14;
      armRZ = -.14;
      footLP = -1.32 + Math.sin(t * .9) * .1;
      footRP = -1.32 - Math.sin(t * .9) * .1;
      if (pose === 'roast') {
        armRP = -.74 - .62 * hold;
        armRZ = .04;
        armLP = -.74 - .5 * blow;
      }
      if (chew) {
        headPitch += Math.sin(this.activity.t * 14) * .04;
        // 両手でおいもを口もとへ。枝の先のおいもは手に持ちかえる。
        armLP = armRP = -1.5;
        armLZ = .5; armRZ = -.5;
        this.holdStickFood();
      }
      tailWag = Math.sin(t * 1.6) * .3;
    } else if (pose === 'pawshake') {
      // ぬれた前足を持ち上げて、ぷるぷるふる。
      const age = this.activity.t;
      const k = Math.max(0, 1 - age / .9);
      armRP = -1.15 + Math.sin(age * 34) * .32 * k;
      armRZ = .32;
      headPitch = .26;
      headYaw = .22;
      earLFlap = earRFlap = -.2;
      this.setFace(this.isGonyani ? 'gonyani-wary' : 'du');
    }

    // 雨の日のゴニャニは、手があいている姿勢の間だけかさをさす。
    const holdUmbrella = this.rain && this.isGonyani && !this.sheltered && !isStudioMode && qb < .5
      && UMBRELLA_POSES.has(pose) && !(pose === 'fidget' && (this.fidget?.type === 'yawn'
        || (this.fidget?.type === 'groom' && this.umbrellaSideGoal > 0)));
    this.umbrellaHold += ((holdUmbrella ? 1 : 0) - this.umbrellaHold) * Math.min(1, dt * 6);
    if (!holdUmbrella && this.umbrellaHold < .004) this.umbrellaHold = 0;
    if (this.umbrellaHold > 0) {
      this.ensureUmbrella();
      // 持っている側の腕だけを上げる。持ちかえる間は、両方の腕が少しずつ動く。
      const right = (this.umbrellaSideBlend + 1) / 2;
      const holdL = this.umbrellaHold * (1 - right), holdR = this.umbrellaHold * right;
      armLP += (UMBRELLA_ARM.p - armLP) * holdL;
      armLZ += (UMBRELLA_ARM.z - armLZ) * holdL;
      armRP += (UMBRELLA_ARM.p - armRP) * holdR;
      armRZ += (-UMBRELLA_ARM.z - armRZ) * holdR;
    }

    // 見つめる先があれば、頭だけをそちらに向ける。
    const looking = this.lookTarget && LOOK_POSES.has(pose) && !moving;
    if (looking) {
      const dx = this.lookTarget.x - this.pos.x;
      const dz = this.lookTarget.z - this.pos.z;
      const headY = this.pos.y + (qb > .5 ? .78 : 1.12) * this.root.scale.y;
      const facing = this.yaw + this.spinOffset;
      this.lookYaw = clamp(THREE.MathUtils.euclideanModulo(Math.atan2(dx, dz) - facing + Math.PI, 2 * Math.PI) - Math.PI, -1.0, 1.0);
      this.lookPitch = clamp(-Math.atan2(this.lookTarget.y - headY, Math.max(.2, Math.hypot(dx, dz))), -.62, .5);
    }
    this.lookAmount += ((looking ? 1 : 0) - this.lookAmount) * Math.min(1, dt * 6);
    if (this.lookAmount > .002) {
      headYaw += this.lookYaw * this.lookAmount;
      headPitch += this.lookPitch * this.lookAmount;
    }

    if (!bun && this.petFor > 0 && !moving && this.onGround) {
      const twitch = Math.sin(clamp((1.4 - this.petFor) / .52, 0, 1) * Math.PI);
      headRoll += (this.isGonyani ? -.16 : .16) * twitch;
      if (!floorPose) bodyY += (this.isGonyani ? .025 : .095) * twitch;
      earLFlap += (this.isGonyani ? -.34 : .15) * twitch;
      earRFlap += (this.isGonyani ? -.34 : .32) * twitch;
      tailWag += Math.sin(t * 2.75) * .24;
      this.setFace(this.isGonyani ? 'gonyani-stare' : 'happy');
    }

    // Apply Body transforms
    this.bodyGroup.position.y = bodyY;
    this.bodyGroup.rotation.set(bodyPitch * (1 - qb * 0.6), 0, bodyRoll);

    // Apply Bipedal limbs
    this.armLPivot.rotation.set(armLP, 0, armLZ);
    this.armRPivot.rotation.set(armRP, 0, armRZ);
    this.updateUmbrella(dt, moving);
    const footX = (this.isGonyani ? 1.8 : 2.14) * S + footSpread;
    this.footLPivot.position.set(-footX, 4.4 * S + footLift, 1.8 * S + footForward);
    this.footRPivot.position.set(footX, 4.4 * S + footLift, 1.8 * S + footForward);
    this.footLPivot.rotation.set(footLP, 0, 0);
    this.footRPivot.rotation.set(footRP, 0, 0);

    // Apply Quadruped 4-leg trot animation
    const qStride = moving ? s * (sprinting ? 0.75 : 0.55) : 0;
    this.qLegs[0].rotation.x =  qStride;
    this.qLegs[1].rotation.x = -qStride;
    this.qLegs[2].rotation.x = -qStride;
    this.qLegs[3].rotation.x =  qStride;
    this.qLegs.forEach((leg, index) => {
      leg.visible = true;
      leg.position.y = 6.2 * S;
      leg.position.z = (index < 2 ? 5.6 : -7.2) * S;
      leg.rotation.z = 0;
    });
    this.quadGroup.rotation.z = 0;
    this.quadGroup.position.y = 0;
    this.quadTorso.position.y = 10.6 * S;
    this.quadTorso.rotation.x = 0;
    this.quadTorso.scale.setScalar(1);

    // Smoothly position Head, Tail, and Wings between Biped & Quadruped modes
    this.headPivot.position.set(
      0,
      THREE.MathUtils.lerp(HEAD_PIVOT_Y, 13.5, qb) * S,
      THREE.MathUtils.lerp(0.0, 9.2, qb) * S
    );
    this.headPivot.rotation.set(headPitch, headYaw, headRoll);

    this.tailPivot.position.set(
      0.3 * S,
      THREE.MathUtils.lerp(8.0, 12.6, qb) * S,
      THREE.MathUtils.lerp(this.isGonyani ? -5.6 : -7.9, -11.4, qb) * S
    );
    this.tailPivot.rotation.set(tailPitch, tailWag, 0);
    this.tailPivot.visible = !mochi && !bun;
    if (this.isGonyani) this.tailPivot.scale.setScalar(pose === 'wary' ? 1.34 : 1);
    if (floorPose) {
      this.applyFloorPose(pose, t);
    } else if (mochi) {
      this.headPivot.position.set(-.035, .727, .043);
    }
    if (this.photoLook !== null && !floorPose && pose !== 'bow') {
      this.headPivot.rotation.x -= .27 * this.photoLook;
    }

    this.angelWingsGroup.position.set(
      0,
      THREE.MathUtils.lerp(14.0, 16.5, qb) * S,
      THREE.MathUtils.lerp(-8.6, -2.5, qb) * S
    );
    this.devilWingsGroup.position.copy(this.angelWingsGroup.position);

    // Floppy Ears animation (gentle bounce & flap!)
    this.earLPivot.rotation.set(earBack, 0, -earLFlap);
    this.earRPivot.rotation.set(earBack, 0, earRFlap);

    // Wing & Halo subtle animation
    if (this.haloMesh.visible) {
      this.haloMesh.position.y = (49.2 - HEAD_PIVOT_Y + Math.sin(t * 2.0) * 0.7) * S;
      const wf = Math.sin(t * 2.6) * 0.25;
      this.angelWingsGroup.children[0].rotation.y =  wf;
      this.angelWingsGroup.children[1].rotation.y = -wf;
    }
    if (this.devilWingsGroup.visible) {
      const wf = Math.sin(t * 2.8) * 0.22;
      this.devilWingsGroup.children[0].rotation.y =  wf;
      this.devilWingsGroup.children[1].rotation.y = -wf;
    }

    // Update Root world transform
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw + this.spinOffset;

    // Update Soft Elliptical Ground Shadow Disc directly under Ganadi
    const hFactor = clamp(1.0 - this.pos.y * 0.14, 0.42, 1.0);
    const rxSh = (bun ? .81 : THREE.MathUtils.lerp(0.68, 0.74, qb)) * hFactor;
    const rzSh = (bun ? .56 : floorPose ? 1.05 : THREE.MathUtils.lerp(.60, .96, qb)) * hFactor;
    const sunset = !isStudioMode && this.evening;
    const cast = sunset ? (floorPose || bun ? .32 : .77) + this.pos.y * .42 : 0;
    this.shadowMesh.position.set(this.pos.x + .44 * cast, .026, this.pos.z + cast);
    this.shadowMesh.rotation.y = sunset ? .415 : this.yaw;
    this.shadowMesh.scale.set(rxSh, 1, rzSh + cast);
    this.shadowMat.color.setHex(isStudioMode ? 0x8ea4c2 : this.night ? NIGHT_SHADOW : groundShadowHex(sunset, this.snow));
    this.shadowMat.opacity = (isStudioMode ? 0.22 : 0.28) * hFactor;
    this.updateBreath(dt, this.snow && !isStudioMode && this.root.visible);
    return changedForm;
  }

  applyFloorPose(pose, time) {
    const sideways = pose === 'roll' || (pose === 'sleep' && !this.isGonyani);
    const tucked = pose === 'loaf' || (pose === 'sleep' && this.isGonyani);
    const breathe = Math.sin(time * .65) * .022;
    if (pose === 'stretch') {
      this.applyStretchPose(breathe);
      return;
    }
    const rolling = pose === 'roll';
    const loaf = pose === 'loaf';

    this.quadGroup.position.y = rolling ? .349 : sideways ? .20 : -.17;
    this.quadGroup.rotation.z = rolling ? 1.41 : sideways ? .96 : 0;
    this.quadTorso.position.y = sideways ? .365 : .43;
    this.quadTorso.scale.set(loaf ? 1.17 : tucked ? 1.13 : 1.05, (loaf ? .83 : .72) + breathe, 1.19);
    this.qLegs.forEach((leg, index) => {
      leg.visible = !tucked;
      leg.rotation.x = index < 2 ? (sideways ? -1.0 : -1.5) : (sideways ? .55 : 1.16);
      leg.rotation.z = sideways ? -.26 : (index % 2 ? .24 : -.24);
      if (sideways && index % 2 === 0) leg.position.y += index === 0 ? .073 : .168;
      if (!sideways && index >= 2) leg.position.y += .075;
    });

    const headRoll = this.headPivot.rotation.z;
    const headY = rolling ? .503 : sideways ? .455 : loaf ? .238 : .137;
    this.headPivot.position.set(sideways ? .05 : 0, headY + breathe, loaf ? .50 : .56);
    const floorRoll = rolling ? 1.12 : sideways ? .99 : tucked ? -.09 : .12;
    this.headPivot.rotation.set(.07 + breathe, sideways ? .30 : loaf ? .16 : .41, floorRoll + headRoll);
    this.tailPivot.position.set(sideways ? -.32 : .08, .24 + breathe, -.61);
    this.tailPivot.rotation.x -= sideways ? .30 : .18;
    if (tucked) this.tailPivot.rotation.y = 1.07 + breathe;
  }

  applyStretchPose(breathe) {
    // 胸を前足に預け、後ろ足で腰を支える。
    this.quadGroup.position.y = -.075;
    this.quadTorso.position.y = .55;
    this.quadTorso.rotation.x = .25;
    this.quadTorso.scale.set(1.04, .86 + breathe, 1.42);
    this.qLegs.forEach((leg, index) => {
      const front = index < 2;
      leg.position.y = front ? .183 : .43;
      leg.position.z = front ? .61 : -.49;
      leg.rotation.x = front ? -1.47 : .19;
      leg.rotation.z = (index % 2 ? 1 : -1) * (front ? .18 : .14);
    });
    this.headPivot.position.set(0, .185 + breathe, .76);
    this.headPivot.rotation.set(.12, .12, -.04);
    this.tailPivot.position.set(.06, .47 + breathe, -.66);
    this.tailPivot.rotation.x -= .16;
  }

  // 頭のてっぺんそのもの（ちょうちょがとまる、りんごが当たる位置）。吹き出しの位置より少し低い。
  // 両手のあいだ（持ったものを見せる位置）。
  getPawsWorldPos(target) {
    this.root.updateMatrixWorld(true);
    pawL.set(-.6 * S, -6.6 * S, .9 * S);
    this.armLPivot.localToWorld(pawL);
    target.set(.6 * S, -6.6 * S, .9 * S);
    this.armRPivot.localToWorld(target);
    return target.add(pawL).multiplyScalar(.5);
  }

  // 鼻先（顔の前）。ホタルがとまるところ。
  getNoseWorldPos(target) {
    this.headPivot.updateWorldMatrix(true, false);
    return this.headPivot.localToWorld(target.set(0, (HEAD_LOCAL_CY - 4.5) * S, 14.6 * S));
  }

  getHeadCrownWorldPos(target) {
    if (this.renderPose === 'bun' || this.floorPose || this.mochiMesh?.visible) {
      this.getHeadTopWorldPos(target);
      target.y -= .2;
      return target;
    }
    this.headPivot.updateWorldMatrix(true, false);
    // ゴニャニの頭は上が平たく低い。ガナディと同じ高さだと、とまったものが頭から浮いてしまう。
    const crown = this.isGonyani ? 9.9 : HEAD_RY * .97;
    return this.headPivot.localToWorld(target.set(0, (HEAD_LOCAL_CY + crown) * S, .5 * S));
  }

  getHeadTopWorldPos(target) {
    if (this.renderPose === 'bun') return this.bunGroup.localToWorld(target.set(0, 1.35, 0));
    if (this.floorPose || this.mochiMesh?.visible) {
      this.headMesh.getWorldPosition(target);
      target.y += .79;
      return target;
    }
    const headOffset = this.isGonyani ? 3 : 0;
    const topY = (THREE.MathUtils.lerp(50.5, 42.5, this.quadBlend) - headOffset) * S;
    target.set(this.pos.x, this.pos.y + topY, this.pos.z);
    return target;
  }
}
