import { THREE } from '../three.js';
import { WORLD_HALF as HALF } from '../math.js?v=3';

// Local +Z is the entrance from the plaza. Each landmark has two different pockets of cover.
const landmarks = [
  { id: 'bench', label: 'ベンチ', name: '木こりの休憩所', x: -16, z: -10, clue: '木を切る音が聞こえたよ。', pockets: [[-3.6, .5], [2, -3.5]] },
  { id: 'well', label: '井戸', name: '青屋根の井戸', x: 0, z: -19, clue: 'ぽちゃん、って音がしたよ。', pockets: [[3.5, 1], [-2.1, -3.6]] },
  { id: 'snack', label: 'おやつ台', name: '木いちご屋台', x: 16, z: -10, clue: '甘酸っぱいにおいがするよ。', pockets: [[-3.6, .8], [2.4, -3.6]] },
  { id: 'orchard', label: '果樹園', name: 'りんごの果樹園', x: 17, z: 9, clue: '赤い実がひとつ落ちたよ。', pockets: [[3.7, 1], [-2.3, -3.6]] },
  { id: 'mill', label: '風車', name: '小麦の風車', x: 0, z: 19, clue: '大きな羽根の影が見えるよ。', pockets: [[-3.6, 1.4], [2.5, -3.6]] },
  { id: 'cushion', label: 'クッション', name: '森のテント', x: -16, z: 10, clue: '布の屋根が風でぱたぱたしてる。', pockets: [[3.8, .6], [-2.2, -3.6]] },
].map(p => ({ ...p, yaw: Math.atan2(-p.x, -p.z) }));

export function placePoint(place, x, z) {
  const c = Math.cos(place.yaw), s = Math.sin(place.yaw);
  return new THREE.Vector3(place.x + c*x + s*z, 0, place.z - s*x + c*z);
}

function paintMeadow(places) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d'), unit = canvas.width / (2 * HALF);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(unit, unit);
  ctx.fillStyle = '#b7d894';
  ctx.fillRect(-HALF, -HALF, 2 * HALF, 2 * HALF);
  for (let x = -HALF; x < HALF; x += 2) for (let z = -HALF; z < HALF; z += 2) {
    if ((x + z - 2 * HALF) % 4 === 0) {
      ctx.fillStyle = '#b2d38e';
      ctx.fillRect(x, z, 2, 2);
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
  for (const [width, color] of [[2.45,'#9fba7c'],[2.2,'#dec995'],[1.8,'#ead7a7']]) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(path);
  }
  let seed = 139;
  function random() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
  for (let i = 0; i < 3500; i++) {
    const x = (random()*2-1)*HALF, z = (random()*2-1)*HALF;
    ctx.fillStyle = i % 3 ? 'rgba(65,92,52,.09)' : 'rgba(255,248,201,.4)';
    ctx.fillRect(x, z, .05 + random()*.13, .055);
  }
  return canvas;
}

export function buildWoodland(parent) {
  const places = landmarks.map(place => ({ ...place }));
  // Bake the static props into a handful of meshes. They share the character depth buffer.
  const geos = {
    box: new THREE.BoxGeometry(1,1,1), barrel: new THREE.CylinderGeometry(.5,.5,1,10),
    hip: new THREE.CylinderGeometry(.38,.50,1,8), cone: new THREE.ConeGeometry(.5,1,7),
    rock: new THREE.IcosahedronGeometry(.5,0), crown: new THREE.IcosahedronGeometry(.5,1),
  };
  for (const key of Object.keys(geos)) if (geos[key].index) geos[key] = geos[key].toNonIndexed();
  const meshMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const matrix = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3(), rot = new THREE.Quaternion();
  const point = new THREE.Vector3(), norm = new THREE.Vector3(), color = new THREE.Color();
  const light = new THREE.Vector3(-.45,.85,.35).normalize();
  const tiles = new Map(), obstacles = [], meshes = [];
  let origin = { x:0, z:0, yaw:0 };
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
    if (!tiles.has(key)) tiles.set(key,{ positions:[], colors:[] });
    const data = tiles.get(key), g = geos[type].attributes;
    color.set(paint);
    for (let i=0; i<g.position.count; i++) {
      point.fromBufferAttribute(g.position,i).applyMatrix4(matrix);
      norm.fromBufferAttribute(g.normal,i).applyNormalMatrix(normalMatrix);
      const shade = .78 + .22*Math.max(-.6, norm.dot(light));
      data.positions.push(point.x,point.y,point.z);
      data.colors.push(color.r*shade,color.g*shade,color.b*shade);
    }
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
  function hedge(x,z,w,angle=0) {
    solid(x,z,w,1.22,angle);
    const count=Math.ceil(w/1.2);
    for (let i=0;i<count;i++) {
      const offset = w*((i+.5)/count-.5);
      part('crown',i%2?'#779e59':'#86ae64',x+offset*Math.cos(angle),.86,z-offset*Math.sin(angle),1.9,1.88+(i%2)*.18,1.65,0,angle);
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
  function cover(kind,x,z) {
    if (kind==='hedge') { hedge(x,z,2.65); return; }
    solid(x,z,2.6,1.28);
    if (kind==='logs') {
      for (const [y,dz] of [[.3,-.35],[.3,.3],[.78,-.25],[.78,.25],[1.23,0]]) log(x,y,z+dz);
    } else if (kind==='stone') {
      part('crown','#99a593',x,.68,z,2.9,1.7,1.55);
      part('rock','#bbbaa2',x-.6,1.21,z,1.65,1.22,1.5);
    } else {
      crate(x-.61,0,z); crate(x+.61,0,z); crate(x-.27,1.03,z);
    }
  }
  function posts(x,z,width,angle=0) {
    solid(x,z,width,.26,angle);
    for(const t of [-.5,0,.5]) part('box',wood,x+t*width*Math.cos(angle),.68,z-t*width*Math.sin(angle),.22,1.36,.22,0,angle);
    for(const y of [.42,.98]) part('box',honey,x,y,z,width,.16,.13,0,angle);
  }
  function roof(paint,w,h,d) {
    for(const side of [-1,1]) part('box',paint,side*w*.25,h,0,w*.55,.18,d,0,0,-side*.38);
  }
  for (const p of places) {
    origin = p;
    switch(p.id) {
      case 'bench':
        for(const x of [-1.25,1.25]) part('box',wood,x,.43,0,.32,.86,.9);
        part('box',honey,0,.89,0,3.4,.22,1.08);
        for (const x of [-1.3,1.3]) part('box',wood,x,1.26,-.4,.17,1.25,.18);
        part('box',honey,0,1.61,-.4,3.4,.44,.14);
        solid(0,0,3.45,1.1);
        part('hip',wood,2.6,.47,1.5,1.2,.94,1.2); solid(2.6,1.5,1.1,1.1);
        break;
      case 'well':
        // Stone ring with an open, dark-water center.
        part('barrel','#537c83',0,.45,0,1.95,.08,1.95);
        for (let i=0;i<10;i++) {
          const a=i*Math.PI/5;
          part('box',i%2?'#abae9d':'#c1c4aa',Math.sin(a)*1.03,.62,Math.cos(a)*1.03,.71,1.24,.32,0,a);
        }
        for(const x of [-1.22,1.22]) part('box',wood,x,1.67,0,.24,3.34,.24);
        roof('#7999ac',3.4,3.32,2.8);
        part('barrel',wood,0,2.45,0,.24,2.8,.24,0,0,Math.PI/2);
        part('box',bark,.16,1.9,0,.045,1,.045);
        part('hip',honey,.16,1.35,0,.48,.48,.48);
        solid(0,0,2.6,2.55); break;
      case 'snack':
        part('box',wood,0,.68,0,3.35,1.36,1.68);
        part('box',cream,0,1.4,0,3.62,.13,1.88);
        for(const x of [-1.51,1.51]) part('box',wood,x,1.64,-.46,.14,3.28,.14);
        for(let i=0;i<7;i++) {
          const x=(i-3)*.55, paint=i%2?cream:'#cf695b';
          part('box',paint,x,2.93,0,.56,.13,2.65,.17);
          part('box',paint,x,2.53,1.26,.56,.4,.11);
        }
        for (const x of [-1,-.45,.12,.77]) {
          part('barrel','#ae4f56',x,1.68,.14,.4,.42,.4);
          part('barrel',cream,x,1.92,.14,.45,.1,.45);
        }
        solid(0,0,3.55,1.85); break;
      case 'orchard':
        tree(-1.5,-.5,1.18,true); tree(1.7,.55,1,true); tree(-.1,-2.3,.82,true);
        for(const x of [-1.98,-1.37]) part('box',wood,x,1.25,.87,.09,2.6,.09,-.33);
        for(let i=0;i<6;i++) part('box',honey,-1.675,.27+i*.36,1.2-i*.12,.69,.085,.09);
        solid(-1.65,.93,.75,.45); break;
      case 'mill':
        part('hip','#dbbc88',0,1.98,0,3.05,3.96,3.05);
        part('cone','#966b55',0,4.38,0,3.47,1.4,3.47);
        part('box',wood,0,.79,1.40,.79,1.58,.22);
        for(let i=0;i<4;i++) {
          const a=.45+i*Math.PI/2;
          part('box',wood,Math.sin(a)*.88,3.43+Math.cos(a)*.88,1.49,.13,1.86,.13,0,0,-a);
          part('box',cream,Math.sin(a)*1.35,3.43+Math.cos(a)*1.35,1.5,.43,1.13,.09,0,0,-a);
        }
        part('barrel',honey,0,3.43,1.63,.37,.29,.37,Math.PI/2);
        solid(0,0,2.87,2.87); break;
      case 'cushion':
        for(const side of [-1,1]) part('box',side<0?'#d89c54':'#e9b86c',side*.84,1.09,0,2.82,.15,3,0,0,-side*.91);
        part('box','#936044',0,.08,0,3.55,.12,3.1);
        part('crown','#e29a9d',0,.29,.88,1.43,.53,1.29);
        for(const x of [-1.8,1.8]) part('box',wood,x,.28,1.7,.12,.56,.12);
        solid(0,0,3.5,3.05); break;
    }
    const coverTypes = {bench:['logs','hedge'],well:['stone','hedge'],snack:['crates','hedge'],orchard:['hedge','crates'],mill:['crates','stone'],cushion:['logs','stone']}[p.id];
    p.hides = p.pockets.map(([x,z],i) => {
      cover(coverTypes[i], x, z);
      return placePoint(p,x + (i === 0 ? -.45 : .45), z - 1.13);
    });
  }
  origin={x:0,z:0,yaw:0};
  for(const [x,z,w,a] of [[-9,-12,5,.22],[10,-12,4,-.24],[-11,3,4,1.4],[9,4,4.5,1.38],[-6,11,4,.28],[6,13,3.7,-.36]]) hedge(x,z,w,a);
  for(const [x,z,w,a] of [[-8,-16,5,.42],[8,-18,4,-.42],[21,0,4,1.6],[-21,-1,4,1.48],[7,20,4,-.38],[-8,18,4,.35]]) posts(x,z,w,a);
  // Keep enough ground clear behind each hiding place to approach it and take a photo.
  const clearings = places.flatMap(p => p.hides.map(hide => ({
    x: hide.x - Math.sin(p.yaw) * 2, z: hide.z - Math.cos(p.yaw) * 2,
  })));
  // Outer groves frame the walking loop and leave the landmark entrances open.
  for(let i=0;i<52;i++) {
    const a=i*2*Math.PI/52, r=24+(i%3)*.72;
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (clearings.every(spot => Math.hypot(spot.x - x, spot.z - z) > 3.4)) {
      tree(x, z, .79 + (i % 5) * .12);
    }
  }
  for(const [x,z,s] of [[-10,-10,1.1],[10,-6,.9],[9,11,1],[-9,14,1.2],[-7,-15,.93],[9,-17,1.2],[-22,2,.85],[20,-1,1]]) tree(x,z,s);
  for(const {positions,colors} of tiles.values()){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,meshMaterial);
    parent.add(mesh); meshes.push(mesh);
  }
  for(const g of Object.values(geos)) g.dispose();
  return { places, obstacles, meshes, meadow: paintMeadow(places) };
}
