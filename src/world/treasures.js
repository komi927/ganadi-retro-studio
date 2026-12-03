import { THREE } from '../three.js';
import { bakeParts, bakedMaterial, partMatrix } from './bake.js?v=1';

const PICK_RADIUS = .72;

// 広場のあちこちに落ちている、ちいさな「ひろいもの」。
// 拾うと少ししてから、どこか別の場所にまた落ちる。
export function createTreasures({ parent, anchors, isFree, maxActive = 7 }) {
  const group = new THREE.Group();
  group.name = 'Treasures';
  parent.add(group);
  const ico = (r) => new THREE.IcosahedronGeometry(r, 0);
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const P = partMatrix;
  // 種類ごとに、部品を一つの形に焼きこんでおく（拾いものが増えても描画の回数が少ない）。
  const recipes = {
    acorn: [
      [ico(.085), '#B9824A', P(0, .09, 0, 1, 1.2, 1)],
      [new THREE.CylinderGeometry(.088, .07, .06, 7), '#7C5537', P(0, .16, 0)],
      [box(.016, .05, .016), '#7C5537', P(0, .21, 0)],
    ],
    pinecone: [
      [new THREE.ConeGeometry(.08, .2, 7), '#9E6B42', P(0, .1, 0, 1, 1, 1, Math.PI)],
      [new THREE.ConeGeometry(.08, .2, 7), '#76502F', P(0, .16, 0, .7, .5, .7, Math.PI)],
    ],
    clover: [
      ...[0, 1, 2, 3].map((i) => {
        const a = i * Math.PI / 2 + .3;
        return [ico(.055), '#5DBA5A', P(Math.cos(a) * .06, .12, Math.sin(a) * .06, 1, .35, 1)];
      }),
      [box(.016, .1, .016), '#4C9A4A', P(0, .05, 0)],
    ],
    stoneBlue: [[ico(.1), '#A7CFEA', P(0, .07, 0, 1.25, .7, 1)]],
    stonePink: [[ico(.1), '#EDB8CB', P(0, .07, 0, 1.25, .7, 1)]],
    feather: [
      [box(.06, .014, .27), '#E2D1B3', P(0, .03, 0, 1, 1, 1, .12, .5, .08)],
      [box(.064, .016, .07), '#8E6B4C', P(.05, .032, .1, 1, 1, 1, .12, .5, .08)],
    ],
    // フクロウの羽根。大きくて、しまもよう。
    owlFeather: [
      [box(.09, .014, .36), '#B89A78', P(0, .03, 0, 1, 1, 1, .1, .7, .06)],
      [box(.094, .016, .05), '#6E523C', P(.03, .032, .06, 1, 1, 1, .1, .7, .06)],
      [box(.094, .016, .05), '#6E523C', P(-.02, .032, -.06, 1, 1, 1, .1, .7, .06)],
    ],
    apple: [
      [ico(.13), '#E5584A', P(0, .13, 0, 1, 1.05, 1)],
      [box(.016, .05, .016), '#7C5537', P(0, .26, 0)],
      [ico(.055), '#5DBA5A', P(.05, .27, 0, .9, .3, .5)],
    ],
    berry: [
      ...[[-.04, 0], [.04, .02], [0, -.045]].map(([x, z]) => [ico(.05), '#D43E57', P(x, .05, z)]),
      [ico(.05), '#D43E57', P(0, .11, 0)],
      [ico(.055), '#5DBA5A', P(0, .155, 0, 1, .3, 1)],
    ],
    wheat: [
      [box(.016, .34, .016), '#E1BC5E', P(0, .17, 0, 1, 1, 1, 0, 0, .25)],
      ...[0, 1, 2, 3].map((i) => [ico(.04), '#E8C766', P(-.04 - i * .02, .25 + i * .06, 0, 1, 1.6, 1)]),
    ],
    // ここから下は、地面をほると出てくるものと、雨あがりのきのこ。
    bone: [
      [box(.05, .05, .24), '#F2ECDD', P(0, .05, 0)],
      ...[-1, 1].flatMap((side) => [
        [ico(.042), '#F2ECDD', P(-.03, .05, side * .13)],
        [ico(.042), '#F2ECDD', P(.03, .05, side * .13)],
      ]),
    ],
    potato: [
      [ico(.1), '#A9465F', P(0, .07, 0, .75, .68, 1.45)],
      [ico(.03), '#D9A86C', P(0, .07, .15)],
      [ico(.03), '#D9A86C', P(0, .07, -.15)],
    ],
    marble: [
      [ico(.075), '#8FD3E8', P(0, .075, 0)],
      [ico(.04), '#F6A5B8', P(.015, .085, .02, 1, .5, 1)],
      [ico(.02), '#FFFFFF', P(-.03, .12, .03)],
    ],
    coin: [
      [new THREE.CylinderGeometry(.09, .09, .022, 10), '#E8C25A', P(0, .09, 0, 1, 1, 1, Math.PI / 2)],
      [new THREE.CylinderGeometry(.055, .055, .026, 10), '#C99E3A', P(0, .09, 0, 1, 1, 1, Math.PI / 2)],
    ],
    letter: [
      [new THREE.CylinderGeometry(.055, .055, .2, 7), '#BFE3D9', P(0, .055, 0, 1, 1, 1, Math.PI / 2)],
      [new THREE.CylinderGeometry(.025, .03, .07, 6), '#BFE3D9', P(0, .055, .13, 1, 1, 1, Math.PI / 2)],
      [new THREE.CylinderGeometry(.026, .026, .04, 6), '#B88A5A', P(0, .055, .18, 1, 1, 1, Math.PI / 2)],
      [box(.05, .05, .12), '#FFF4D6', P(0, .055, -.01)],
    ],
    mushroom: [
      [new THREE.CylinderGeometry(.035, .045, .12, 6), '#F3E9D2', P(0, .06, 0)],
      [new THREE.SphereGeometry(.1, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2), '#D8584A', P(0, .11, 0, 1, .8, 1)],
      ...[[.05, .17, .03], [-.04, .16, -.04], [0, .19, -.01], [-.05, .15, .05]].map(([x, y, z]) => [ico(.018), '#FFF6E8', P(x, y, z)]),
    ],
  };
  const baked = Object.fromEntries(Object.entries(recipes).map(([kind, parts]) => [
    kind, bakeParts(parts.map(([geometry, color, matrix]) => ({ geometry, color, matrix }))),
  ]));
  const starGeometry = new THREE.OctahedronGeometry(.08, 0);
  const starMaterial = new THREE.MeshBasicMaterial({ color: '#FFF6B8' });

  const items = [];
  let spawnTimer = 0;

  // 見せるだけの形（ほり出したところ、たき火のおいもなど）。
  function makeModel(kind) {
    const look = kind === 'stone' ? (Math.random() < .5 ? 'stoneBlue' : 'stonePink') : kind;
    const model = new THREE.Mesh(baked[look] || baked.stoneBlue, bakedMaterial);
    model.scale.setScalar(1.3);
    return model;
  }

  function place(kind, x, z, { dropped = false, fixed = null } = {}) {
    const root = new THREE.Group();
    const look = kind === 'stone' ? (Math.random() < .5 ? 'stoneBlue' : 'stonePink') : kind;
    const model = new THREE.Mesh(baked[look], bakedMaterial);
    model.rotation.y = Math.random() * Math.PI * 2;
    model.scale.setScalar(1.3);
    root.add(model);
    const star = new THREE.Mesh(starGeometry, starMaterial);
    star.position.y = .62;
    root.add(star);
    root.position.set(x, 0, z);
    group.add(root);
    const item = { kind, root, model, star, age: Math.random() * 3, dropped, fixed };
    items.push(item);
    return item;
  }

  function spawnRandom() {
    const total = anchors.reduce((sum, a) => sum + (a.weight ?? 1), 0);
    for (let attempt = 0; attempt < 14; attempt++) {
      let pick = Math.random() * total;
      const anchor = anchors.find((a) => (pick -= (a.weight ?? 1)) <= 0) || anchors[0];
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * anchor.r;
      const x = anchor.x + Math.cos(a) * r, z = anchor.z + Math.sin(a) * r;
      if (!isFree(x, z) || items.some((item) => Math.hypot(item.root.position.x - x, item.root.position.z - z) < 2.2)) continue;
      return place(anchor.kind, x, z);
    }
    return null;
  }

  function remove(item) {
    group.remove(item.root);
    items.splice(items.indexOf(item), 1);
  }

  for (let i = 0; i < maxActive; i++) spawnRandom();

  return {
    group,
    // 拾ったものを返す。player だけが拾う。
    update(dt, picker) {
      const found = [];
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        item.age += dt;
        item.star.rotation.y += dt * 2.4;
        item.star.position.y = .6 + Math.sin(item.age * 3) * .06;
        const pulse = .75 + .35 * Math.max(0, Math.sin(item.age * 2.2));
        item.star.scale.setScalar(pulse);
        item.model.position.y = Math.max(0, Math.sin(item.age * 2) * .02);
        if (item.dropped && item.age > 75) {
          remove(item);
          continue;
        }
        if (picker && picker.root.visible && picker.pos.y < .6
          && Math.hypot(picker.pos.x - item.root.position.x, picker.pos.z - item.root.position.z) < PICK_RADIUS) {
          found.push({ kind: item.kind, position: item.root.position.clone() });
          if (item.fixed) item.fixed.wait = item.fixed.respawn;
          remove(item);
        }
      }
      const spawned = items.filter((item) => !item.dropped && !item.fixed).length;
      if (spawned < maxActive) {
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnTimer = 14 + Math.random() * 16;
          spawnRandom();
        }
      }
      return found;
    },
    // 決まった場所で、拾われたら時間をおいてまた落ちるもの（小島の四つ葉など）。
    fixedSpot(kind, x, z, respawn) {
      const spot = { kind, x, z, respawn, wait: 0 };
      const tick = (dt) => {
        if (items.some((item) => item.fixed === spot)) return;
        spot.wait -= dt;
        if (spot.wait <= 0) place(kind, x, z, { fixed: spot });
      };
      return tick;
    },
    drop(kind, position) {
      return place(kind, position.x, position.z, { dropped: true });
    },
    makeModel,
    get items() { return items; },
    setVisible(visible) { group.visible = visible; },
  };
}
