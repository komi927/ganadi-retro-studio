import { THREE } from '../three.js';
import { createCelMaterial, ensureFlatNormalAttribute } from '../graphics/materials.js';

const MAX_SNOWMEN = 3;
const BUILD_TIME = .62;
const MELT_TIME = 1.3;
const { smoothstep } = THREE.MathUtils;

// 雪玉を胴にして、垂れ耳の頭をのせた「ゆきガナディ」を作る。
export function createSnowmen({ parent, shadowParent, obstacles }) {
  const ball = ensureFlatNormalAttribute(new THREE.IcosahedronGeometry(1, 1), true);
  const bead = ensureFlatNormalAttribute(new THREE.IcosahedronGeometry(1, 0), true);
  const ring = ensureFlatNormalAttribute(new THREE.TorusGeometry(1, .22, 5, 12), true);
  const box = ensureFlatNormalAttribute(new THREE.BoxGeometry(1, 1, 1), true);
  const shadowGeometry = new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2);
  const snow = createCelMaterial('#FFFFFF', '#E4ECF6', '#BCCADD');
  const ink = createCelMaterial('#3B3943', '#26252D', '#141419');
  const scarf = createCelMaterial('#FF9DBA', '#F26A93', '#C84A72');
  const snowmen = [];
  let shadowColor = 0x8796b8;

  function piece(group, geometry, material, [x, y, z], [sx, sy, sz], [rx, ry, rz] = [0, 0, 0]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set(rx, ry, rz);
    group.add(mesh);
    return mesh;
  }

  function build(x, z, radius, yaw) {
    while (snowmen.filter((snowman) => !snowman.melting).length >= MAX_SNOWMEN) {
      melt(snowmen.find((snowman) => !snowman.melting));
    }
    const R = radius;
    const root = new THREE.Group();
    root.name = 'Snowman';
    root.position.set(x, 0, z);
    root.rotation.y = yaw;
    const body = new THREE.Group();
    root.add(body);
    piece(body, ball, snow, [0, .88 * R, 0], [R, .92 * R, R]);
    for (const side of [-1, 1]) {
      piece(body, ball, snow, [side * .86 * R, 1.16 * R, .22 * R], [.2 * R, .34 * R, .2 * R], [0, 0, side * .55]);
    }
    piece(body, ring, scarf, [0, 1.72 * R, 0], [.6 * R, .6 * R, .6 * R], [Math.PI / 2, 0, 0]);
    piece(body, box, scarf, [.3 * R, 1.48 * R, .5 * R], [.2 * R, .42 * R, .09 * R], [-.25, 0, .22]);

    const h = .64 * R;
    const restY = 1.8 * R + .74 * h;
    const head = new THREE.Group();
    head.position.y = restY;
    root.add(head);
    piece(head, ball, snow, [0, 0, 0], [1.07 * h, .97 * h, h]);
    // ガナディの垂れ耳。上を頭に寄せ、下を外へ開く。
    for (const side of [-1, 1]) {
      piece(head, ball, snow, [side * .93 * h, .02 * h, .06 * h], [.3 * h, .56 * h, .22 * h], [0, 0, side * .36]);
      piece(head, bead, ink, [side * .35 * h, .14 * h, .93 * h], [.085 * h, .095 * h, .05 * h]);
    }
    piece(head, bead, ink, [0, -.1 * h, .99 * h], [.11 * h, .075 * h, .06 * h]);

    const shadow = new THREE.Mesh(shadowGeometry, new THREE.MeshBasicMaterial({
      color: shadowColor, transparent: true, opacity: .26, depthWrite: false,
    }));
    shadow.position.set(x, .023, z);
    shadow.scale.setScalar(1.08 * R);
    shadowParent.add(shadow);

    const obstacle = { x, z, r: .92 * R };
    obstacles.push(obstacle);
    parent.add(root);
    const snowman = { root, body, head, restY, R, shadow, obstacle, age: 0, melting: false, meltAge: 0 };
    snowmen.push(snowman);
    return snowman;
  }

  function melt(snowman) {
    if (!snowman || snowman.melting) return;
    snowman.melting = true;
    snowman.meltAge = 0;
    const index = obstacles.indexOf(snowman.obstacle);
    if (index >= 0) obstacles.splice(index, 1);
  }

  function remove(snowman) {
    parent.remove(snowman.root);
    shadowParent.remove(snowman.shadow);
    snowman.shadow.material.dispose();
    snowmen.splice(snowmen.indexOf(snowman), 1);
  }

  function update(dt) {
    for (let i = snowmen.length - 1; i >= 0; i--) {
      const snowman = snowmen[i];
      const { root, body, head, restY, R } = snowman;
      snowman.age += dt;
      // 頭が上から落ちてきて、胴が一度だけ受け止める。
      const drop = smoothstep(snowman.age, 0, BUILD_TIME * .72);
      const land = Math.sin(Math.PI * smoothstep(snowman.age, BUILD_TIME * .6, BUILD_TIME));
      head.position.y = restY + (1 - drop) * 1.6 * R;
      head.scale.setScalar(.35 + .65 * drop);
      body.scale.set(1 + .06 * land, 1 - .09 * land, 1 + .06 * land);
      if (!snowman.melting) continue;
      snowman.meltAge += dt;
      const sink = smoothstep(snowman.meltAge, 0, MELT_TIME);
      root.scale.set(1 + .28 * sink, Math.max(.01, 1 - sink), 1 + .28 * sink);
      snowman.shadow.material.opacity = .26 * (1 - sink);
      if (snowman.meltAge >= MELT_TIME) remove(snowman);
    }
  }

  return {
    build,
    update,
    meltAll() { snowmen.forEach(melt); },
    setShadowColor(hex) {
      shadowColor = hex;
      for (const snowman of snowmen) snowman.shadow.material.color.setHex(hex);
    },
    get count() { return snowmen.filter((snowman) => !snowman.melting).length; },
  };
}
