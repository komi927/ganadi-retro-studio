import { THREE } from '../three.js';
import { WORLD_HALF as HALF } from '../math.js?v=3';

// Local +Z faces the plaza. One hiding place uses the landmark itself, the other a nearby prop.
const landmarks = [
  { id: 'bench', label: 'ベンチ', name: '木こりの休憩所', x: -16, z: -10, clue: '木を切る音が聞こえたよ。',
    landmarkHide: [.42, -1.13], cover: { kind: 'logs', x: -3.6, z: .45 } },
  { id: 'well', label: '井戸', name: '青屋根の井戸', x: 0, z: -19, clue: 'ぽちゃん、って音がしたよ。',
    landmarkHide: [.32, -1.73], cover: { kind: 'stone', x: 3.5, z: .65 } },
  { id: 'snack', label: 'おやつ台', name: '木いちご屋台', x: 16, z: -10, clue: '甘酸っぱいにおいがするよ。',
    landmarkHide: [.65, -1.47], cover: { kind: 'crates', x: -3.3, z: -.35 } },
  { id: 'orchard', label: '果樹園', name: 'りんごの果樹園', x: 17, z: 9, clue: '赤い実がひとつ落ちたよ。',
    landmarkHide: [-1.53, -1.45], cover: { kind: 'appleBin', x: 3.45, z: .25 } },
  { id: 'mill', label: '風車', name: '小麦の風車', x: 0, z: 19, clue: '大きな羽根の影が見えるよ。',
    landmarkHide: [.45, -2.05], cover: { kind: 'hay', x: -3.35, z: .35 } },
  { id: 'cushion', label: 'クッション', name: '森のテント', x: -16, z: 10, clue: '布の屋根が風でぱたぱたしてる。',
    landmarkHide: [.32, -2.05], cover: { kind: 'stone', x: 3.6, z: .50 } },
].map(p => ({ ...p, yaw: Math.atan2(-p.x, -p.z) }));

export function placePoint(place, x, z) {
  const c = Math.cos(place.yaw), s = Math.sin(place.yaw);
  return new THREE.Vector3(place.x + c*x + s*z, 0, place.z - s*x + c*z);
}

// Snow keeps the original checker so the plaza still reads as the same lawn.
const MEADOW = {
  grass: { light: '#bdf0b5', dark: '#a8e4a0', edge: '#cdbf91', path: '#eddbb2', worn: '125, 139, 87' },
  snow: { light: '#eaf0f7', dark: '#dce5f0', edge: '#bdb6ab', path: '#d6d0c6', worn: '112, 130, 160' },
};

function paintMeadow(places, palette) {
  // The original 21-unit lawn repeated a two-square tile seven times.
  const squareSize = 1.5;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.round((2 * HALF / squareSize) * 32);
  const ctx = canvas.getContext('2d'), unit = canvas.width / (2 * HALF);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(unit, unit);
  ctx.fillStyle = palette.light;
  ctx.fillRect(-HALF, -HALF, 2 * HALF, 2 * HALF);
  ctx.fillStyle = palette.dark;
  const reach = Math.ceil(HALF / squareSize);
  for (let row = -reach; row < reach; row++) {
    for (let col = -reach; col < reach; col++) {
      if ((row + col) % 2 === 0) ctx.fillRect(col * squareSize, row * squareSize, squareSize, squareSize);
    }
  }
  const path = new Path2D();
  const ring = places.map(p => placePoint(p, 0, 3.1));
  path.moveTo(ring[0].x, ring[0].z);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    path.quadraticCurveTo((a.x+b.x)*.55, (a.z+b.z)*.55, b.x, b.z);
    path.moveTo(a.x, a.z);
    path.lineTo(places[i].x, places[i].z);
    path.moveTo(b.x, b.z);
  }
  for (const i of [0, 2, 4]) {
    path.moveTo(0, 0);
    path.quadraticCurveTo(ring[i].x*.65 + 1.8, ring[i].z*.34, ring[i].x, ring[i].z);
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [width, color] of [[2.3, palette.edge], [2.1, palette.path]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(path);
  }
  // A soft patch of worn grass grounds each landmark without mottling the whole meadow.
  for (const place of places) {
    ctx.save();
    ctx.translate(place.x, place.z);
    ctx.rotate(-place.yaw);
    ctx.scale(4.8, 2.8);
    const shade = ctx.createRadialGradient(0, 0, .15, 0, 0, 1);
    shade.addColorStop(0, `rgba(${palette.worn}, .26)`);
    shade.addColorStop(1, `rgba(${palette.worn}, 0)`);
    ctx.fillStyle = shade;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  return canvas;
}

export function buildWoodland(parent) {
  const places = landmarks.map(place => ({ ...place }));
  // Bake the static props into a handful of meshes. They share the character depth buffer.
  const tentEnd = new THREE.Shape();
  tentEnd.moveTo(-.5, 0);
  tentEnd.lineTo(.5, 0);
  tentEnd.lineTo(0, 1);
  tentEnd.closePath();
  const geos = {
    tentEnd: new THREE.ShapeGeometry(tentEnd),
    box: new THREE.BoxGeometry(1,1,1), barrel: new THREE.CylinderGeometry(.5,.5,1,10),
    hip: new THREE.CylinderGeometry(.38,.50,1,8), cone: new THREE.ConeGeometry(.5,1,7),
    rock: new THREE.IcosahedronGeometry(.5,0), crown: new THREE.IcosahedronGeometry(.5,1),
  };
  for (const key of Object.keys(geos)) if (geos[key].index) geos[key] = geos[key].toNonIndexed();
  const meshMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const matrix = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3(), rot = new THREE.Quaternion();
  const point = new THREE.Vector3(), norm = new THREE.Vector3(), color = new THREE.Color();
  const light = new THREE.Vector3(-.45,.85,.35).normalize();
  const snowWhite = new THREE.Color('#f4f7fb'), snowy = new THREE.Color();
  const tiles = new Map(), obstacles = [], meshes = [];
  let origin = { x:0, z:0, yaw:0 };
  // Upward faces gather snow. Roofs keep some of their colour, and nothing settles under them.
  let snowiness = 1, bucket = null;
  const rotor = { positions:[], colors:[], snowColors:[] };
  let millHub = new THREE.Vector3(), millYaw = 0;
  function solid(x,z,w,d,angle=0) {
    const loc = placePoint(origin,x,z), yaw = origin.yaw + angle;
    obstacles.push({ x:loc.x, z:loc.z, hw:w/2, hd:d/2, c:Math.cos(yaw), s:Math.sin(yaw) });
  }
  function part(type, paint, x,y,z, w,h,d, rx=0,ry=0,rz=0) {
    const loc = placePoint(origin,x,z); loc.y = y;
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0), origin.yaw);
    rot.setFromEuler(new THREE.Euler(rx,ry,rz)).premultiply(yaw);
    matrix.compose(loc,rot,point.set(w,h,d));
    normalMatrix.getNormalMatrix(matrix);
    const key = Math.floor(loc.x/9)+','+Math.floor(loc.z/9);
    if (!bucket && !tiles.has(key)) tiles.set(key,{ positions:[], colors:[], snowColors:[] });
    const data = bucket || tiles.get(key), g = geos[type].attributes;
    color.set(paint);
    for (let i=0; i<g.position.count; i++) {
      point.fromBufferAttribute(g.position,i).applyMatrix4(matrix);
      norm.fromBufferAttribute(g.normal,i).applyNormalMatrix(normalMatrix);
      const shade = .78 + .22*Math.max(-.6, norm.dot(light));
      data.positions.push(point.x,point.y,point.z);
      data.colors.push(color.r*shade,color.g*shade,color.b*shade);
      const cover = snowiness * THREE.MathUtils.smoothstep(norm.y, .18, .6);
      snowy.copy(color).lerp(snowWhite, cover).multiplyScalar(shade + (1 - shade) * cover * .55);
      data.snowColors.push(snowy.r,snowy.g,snowy.b);
    }
  }
  function sheltered(amount, build) {
    snowiness = amount;
    build();
    snowiness = 1;
  }
  const wood='#9b6543', honey='#d9a569', bark='#825739', leaf='#59945f', cream='#fff0c6';
  function tree(x,z,scale=1,fruit=false) {
    part('hip',bark,x,1.05*scale,z,.62*scale,2.1*scale,.64*scale);
    solid(x,z,.7*scale,.7*scale);
    if (fruit) {
      part('crown','#84ad60',x,2.65*scale,z,3.35*scale,2.65*scale,2.85*scale);
      for (const [dx,dy,dz] of [[-.8,2.5,.96],[.61,2.73,1.16],[.96,2.29,-.3],[-.4,3.35,-.7]]) {
        part('rock','#c9523b',x+dx*scale,dy*scale,z+dz*scale,.36,.4,.36);
      }
    } else {
      part('cone',leaf,x,2.34*scale,z,2.7*scale,2.9*scale,2.7*scale);
      part('cone','#81b47b',x,3.32*scale,z,2.05*scale,2.65*scale,2.05*scale,.02,.32);
    }
  }
  function crate(x,y,z,w=1.15) {
    part('box',honey,x,y+.51,z,w,1.02,1);
    for (const dz of [-.51,.51]) {
      for (const dy of [.12,.9]) part('box',wood,x,y+dy,z+dz,w+.04,.13,.07);
      part('box',wood,x,y+.51,z+dz,.13,1.21,.06,0,0,-.75);
    }
  }
  function log(x,y,z,length=2.8) {
    part('barrel',bark,x,y,z,.54,length,.54,0,0,Math.PI/2);
    for (const side of [-1,1]) part('barrel','#e4bd84',x+side*length*.5,y,z,.43,.027,.43,0,0,Math.PI/2);
  }
  function buildCover({ kind, x, z }) {
    solid(x, z, 2.6, 1.28);
    switch (kind) {
      case 'logs':
        for (const [y, dz] of [[.3,-.35], [.3,.3], [.78,-.25], [.78,.25], [1.23,0]]) {
          log(x, y, z + dz);
        }
        break;
      case 'stone':
        part('crown', '#99a593', x, .68, z, 2.9, 1.7, 1.55);
        break;
      case 'crates':
        crate(x - .61, 0, z);
        crate(x + .61, 0, z);
        crate(x - .27, 1.03, z);
        break;
      case 'hay':
        part('box', '#d5b16c', x, .57, z, 2.6, 1.14, 1.28);
        for (const dx of [-.77, .77]) part('box', '#ae8b52', x + dx, .57, z, .09, 1.16, 1.30);
        break;
      case 'appleBin':
        part('box', honey, x, .48, z, 2.6, .96, 1.28);
        for (const dz of [-.62, .62]) part('box', wood, x, .98, z + dz, 2.68, .13, .1);
        for (const [dx, dz] of [[-.8, .2], [-.36, -.15], [.1, .14], [.53, -.12], [.89, .16]]) {
          part('rock', '#ba5142', x + dx, 1.03, z + dz, .38, .39, .38);
        }
        break;
    }
  }
  function roof(paint,w,h,d) {
    for(const side of [-1,1]) part('box',paint,side*w*.25,h,0,w*.55,.18,d,0,0,-side*.38);
  }
  for (const p of places) {
    origin = p;
    switch(p.id) {
      case 'bench':
        for(const x of [-1.25,1.25]) part('box',wood,x,.43,0,.32,.86,.9);
        part('box',wood,0,.45,0,2.9,.76,.85);
        part('box',honey,0,.89,0,3.4,.22,1.08);
        for (const x of [-1.3,1.3]) part('box',wood,x,1.26,-.4,.17,1.25,.18);
        part('box',honey,0,1.61,-.4,3.4,.44,.14);
        solid(0,0,3.45,1.1);
        part('hip',wood,2.6,.47,1.5,1.2,.94,1.2); solid(2.6,1.5,1.1,1.1);
        break;
      case 'well':
        // Stone ring with an open, dark-water center.
        sheltered(0, () => {
          part('barrel','#537c83',0,.45,0,1.95,.08,1.95);
          for (let i=0;i<10;i++) {
            const a=i*Math.PI/5;
            part('box',i%2?'#abae9d':'#c1c4aa',Math.sin(a)*1.03,.62,Math.cos(a)*1.03,.71,1.24,.32,0,a);
          }
          part('barrel',wood,0,2.45,0,.24,2.8,.24,0,0,Math.PI/2);
          part('box',bark,.16,1.9,0,.045,1,.045);
          part('hip',honey,.16,1.35,0,.48,.48,.48);
        });
        for(const x of [-1.22,1.22]) part('box',wood,x,1.67,0,.24,3.34,.24);
        sheltered(.6, () => roof('#7999ac',3.4,3.32,2.8));
        solid(0,0,2.6,2.55); break;
      case 'snack':
        sheltered(0, () => {
          part('box',wood,0,.68,0,3.35,1.36,1.68);
          part('box',cream,0,1.4,0,3.62,.13,1.88);
          for (const x of [-1,-.45,.12,.77]) {
            part('barrel','#ae4f56',x,1.68,.14,.4,.42,.4);
            part('barrel',cream,x,1.92,.14,.45,.1,.45);
          }
        });
        for(const x of [-1.51,1.51]) part('box',wood,x,1.64,-.46,.14,3.28,.14);
        // A light dusting keeps the striped awning recognisable from the plaza.
        sheltered(.45, () => {
          for(let i=0;i<7;i++) {
            const x=(i-3)*.55, paint=i%2?cream:'#cf695b';
            part('box',paint,x,2.93,0,.56,.13,2.65,.17);
            part('box',paint,x,2.53,1.26,.56,.4,.11);
          }
        });
        solid(0,0,3.55,1.85); break;
      case 'orchard':
        tree(-1.5, -.5, 1.18, true);
        tree(1.7, -1.2, .88, true);
        for(const x of [-1.98,-1.37]) part('box',wood,x,1.25,.87,.09,2.6,.09,-.33);
        for(let i=0;i<6;i++) part('box',honey,-1.675,.27+i*.36,1.2-i*.12,.69,.085,.09);
        solid(-1.65,.93,.75,.45); break;
      case 'mill':
        part('hip','#dbbc88',0,1.98,0,3.05,3.96,3.05);
        part('cone','#966b55',0,4.38,0,3.47,1.4,3.47);
        part('box',wood,0,.79,1.40,.79,1.58,.22);
        millHub = placePoint(p, 0, 1.5); millHub.y = 3.43;
        millYaw = p.yaw;
        // The sails turn, so they are built around the hub in their own mesh.
        origin = { x:0, z:0, yaw:0 }; bucket = rotor;
        for(let i=0;i<4;i++) {
          const a=.45+i*Math.PI/2;
          part('box',wood,Math.sin(a)*.88,Math.cos(a)*.88,-.01,.13,1.86,.13,0,0,-a);
          part('box',cream,Math.sin(a)*1.35,Math.cos(a)*1.35,0,.43,1.13,.09,0,0,-a);
        }
        part('barrel',honey,0,0,.13,.37,.29,.37,Math.PI/2);
        origin = p; bucket = null;
        solid(0,0,2.87,2.87); break;
      case 'cushion':
        sheltered(.65, () => {
          for(const side of [-1,1]) part('box',side<0?'#d89c54':'#e9b86c',side*.84,1.09,0,2.82,.15,3,0,0,-side*.91);
        });
        // The open doorway faces the trail. Both sides of the back canvas can be seen on foot.
        for (const side of [0, Math.PI]) part('tentEnd', '#ce9758', 0, .12, -1.43, 3.36, 2.08, 1, 0, side);
        sheltered(0, () => {
          part('box','#936044',0,.08,0,3.55,.12,3.1);
          part('crown','#e29a9d',0,.29,.88,1.43,.53,1.29);
        });
        for(const x of [-1.8,1.8]) part('box',wood,x,.28,1.7,.12,.56,.12);
        solid(0,0,3.5,3.05); break;
    }
    buildCover(p.cover);
    p.hides = [
      placePoint(p, p.cover.x - .38, p.cover.z - 1.13),
      placePoint(p, ...p.landmarkHide),
    ];
  }

  // Two small stands on the wooded west side leave the approach to the market and mill open.
  origin = { x: 0, z: 0, yaw: 0 };
  for (const [x, z, scale] of [
    [-24, -16, 1.05], [-22, -19, .81], [-25, -20, .68],
    [-24, 5, 1.06], [-22, 3, .77],
  ]) {
    tree(x, z, scale);
  }
  const palettes = [];
  for(const {positions,colors,snowColors} of tiles.values()){
    const g=new THREE.BufferGeometry();
    const grass = new THREE.Float32BufferAttribute(colors,3), snow = new THREE.Float32BufferAttribute(snowColors,3);
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('color',grass);
    g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,meshMaterial);
    parent.add(mesh); meshes.push(mesh); palettes.push({ geometry: g, grass, snow });
  }
  const sails = new THREE.BufferGeometry();
  sails.setAttribute('position',new THREE.Float32BufferAttribute(rotor.positions,3));
  sails.setAttribute('color',new THREE.Float32BufferAttribute(rotor.colors,3));
  sails.computeBoundingSphere();
  const millRotor = new THREE.Mesh(sails, meshMaterial);
  const millPivot = new THREE.Group();
  millPivot.position.copy(millHub);
  millPivot.rotation.y = millYaw;
  millPivot.add(millRotor);
  parent.add(millPivot); meshes.push(millRotor);
  for(const g of Object.values(geos)) g.dispose();

  const meadows = { grass: paintMeadow(places, MEADOW.grass), snow: paintMeadow(places, MEADOW.snow) };
  const woodland = {
    places, obstacles, meshes, meadows, meadow: meadows.grass, millRotor,
    setSnow(on) {
      woodland.meadow = on ? meadows.snow : meadows.grass;
      for (const { geometry, grass, snow } of palettes) geometry.setAttribute('color', on ? snow : grass);
    },
  };
  return woodland;
}
