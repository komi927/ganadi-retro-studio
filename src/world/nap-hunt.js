import { THREE } from '../three.js';
import { RAD, clamp } from '../math.js';
import { playSfx } from '../audio.js?v=2';
import { createNapAlbum } from '../ui/nap-album.js?v=1';

export function createNapHunt({ world, graphics, canvas, appState, releaseHeldControls, plazaActors, createActor }) {
  const { camera } = graphics;
  const spots = [
    { id: 'bench', label: 'ベンチ', prop: world.plaza.bench, hide: [.84, 0, .30], photoYaw: 24,
      clue: '「頭の上で、だれかが腰かける音がするよ」', empty: '木の脚の間を風が通った。ここにはいないみたい。' },
    { id: 'cushion', label: 'クッション', prop: world.cushionGroup, hide: [.27, 0, -.75], photoYaw: 55,
      clue: '「ここで跳ねたら、きっと空までぽよーん」', empty: 'ふかふかの向こうは、草がゆれているだけ。' },
    { id: 'snack', label: 'おやつ台', prop: world.plaza.snackTable, hide: [-.37, 0, -.16], photoYaw: -16,
      clue: '「すぐ上から、いちごのいいにおいがするよ」', empty: 'お皿にはカップケーキ。台の下はからっぽだ。' },
  ];
  const ui = document.getElementById('napHunt');
  const heading = document.getElementById('napHeading');
  const message = document.getElementById('napMessage');
  const choices = document.getElementById('napChoices');
  const exit = document.getElementById('napExit');
  const overview = new THREE.Vector3(-1.8, 1.35, -4.45);
  const focus = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const hiding = new THREE.Vector3();
  const resting = new THREE.Vector3();
  const album = createNapAlbum(spots, beginRound);
  let phase = 'idle';
  let target, inspected, bun, cat, savedOrbit, hiddenActors;
  let age = 0, bell = 0;
  let hasPhoto = false;
  let frameWidth, frameDepth, fittedDistance;

  function actions(items) {
    const within = choices.contains(document.activeElement);
    choices.replaceChildren();
    for (const [label, click, primary] of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      if (primary) button.className = 'primary';
      button.onclick = click;
      choices.append(button);
    }
    if (within) (choices.firstElementChild || exit).focus({ preventScroll: true });
  }

  function tell(title, text) {
    heading.textContent = title;
    message.textContent = text;
  }

  function frame(point, width, distance, yaw, pitch) {
    goal.copy(point);
    frameWidth = width;
    frameDepth = distance;
    fittedDistance = fitDistance();
    appState.distance = fittedDistance;
    appState.yawDeg = yaw;
    appState.pitchDeg = pitch;
  }

  function fitDistance() {
    return Math.max(frameDepth, frameWidth / (2 * Math.tan(camera.fov * RAD / 2) * camera.aspect));
  }

  function resize() {
    if (phase === 'idle') return;
    const next = fitDistance();
    appState.distance *= next / fittedDistance;
    fittedDistance = next;
  }

  function survey() {
    phase = 'search';
    inspected = null;
    frame(overview, 8.2, 16.8, 12, 26);
    tell('ガナディまん、どこいった？', target.clue + '　気になる場所をのぞいてみよう。');
    actions(spots.map(spot => [spot.label, () => inspect(spot)]));
  }

  function inspect(spot) {
    inspected = spot;
    phase = 'inspect';
    const point = spot.prop.position.clone();
    point.y = spot.id === 'bench' ? .63 : .46;
    frame(point, spot.id === 'bench' ? 4.4 : 3.5, 6.2, 8, 13);
    tell(spot.label + 'をのぞく', 'ドラッグで裏側も見られるよ。白い耳を見つけたらタップ。');
    actions([['鈴を鳴らす', ring, true], ['ほかの場所へ', survey]]);
  }

  function ring() {
    playSfx('bell');
    if (inspected === target) {
      bell = 1.3;
      tell('……ぴょこっ！', '白い耳が動いた。そっと呼んでみよう。');
      actions([['出ておいで', found, true], ['ほかの場所へ', survey]]);
    } else {
      tell(inspected.label + 'からは返事がない', inspected.empty);
      actions([['ほかの場所へ', survey, true]]);
    }
  }

  function beginRound() {
    const others = spots.filter(spot => spot !== target);
    target = others[Math.floor(Math.random() * others.length)];
    hiding.fromArray(target.hide).add(target.prop.position);
    const yaw = target.photoYaw * RAD;
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    resting.copy(target.prop.position);
    resting.z += 2.15;
    if (target.id === 'bench') resting.x -= 2.8;
    resting.addScaledVector(side, -.765);
    cat.pos.copy(resting).addScaledVector(side, 1.53);
    cat.yaw = yaw - .22;
    cat.setEmote('loaf');
    cat.setVisible(false);
    bun.setEmote('bun');
    bun.yaw = Math.PI * .86;
    bun.pos.copy(hiding);
    bun.root.scale.setScalar(.43);
    age = bell = 0;
    hasPhoto = false;
    survey();
    focus.copy(goal);
  }

  function found() {
    if (phase !== 'inspect' || inspected !== target) return;
    phase = 'join';
    age = bell = 0;
    playSfx('spawn');
    cat.setVisible(true);
    cat.root.scale.setScalar(.86);
    const center = resting.clone().lerp(cat.pos, .5);
    center.y = .65;
    frame(center, 4.3, 6.9, target.photoYaw, 14);
    tell('みつけた！', 'ガナディまんが、日なたのゴニャニのところへ……');
    actions([]);
  }

  function pose() {
    phase = 'photo';
    cat.setEmote('sleep');
    tell('二匹そろって、うとうと', 'ドラッグで好きな角度に合わせて、シャッターをどうぞ。');
    actions([['↶ 左へ', () => { appState.yawDeg -= 18; }], ['写真を撮る', capture, true],
      ['右へ ↷', () => { appState.yawDeg += 18; }]]);
  }

  function capture() {
    if (phase !== 'photo' || album.isOpen) return;
    try {
      if (graphics.isContextLost()) throw new Error('WebGL context lost');
      graphics.render();
      album.capture(canvas, target.id);
      hasPhoto = true;
      releaseHeldControls();
      playSfx('emote');
    } catch {
      tell('写真を撮れませんでした', '二匹が画面に映ったら、もう一度シャッターを押してください。');
    }
  }

  function start() {
    if (phase !== 'idle' || appState.mode !== 'world') return;
    releaseHeldControls();
    savedOrbit = { yawDeg: appState.yawDeg, pitchDeg: appState.pitchDeg, distance: appState.distance,
      autoRotate: appState.autoRotate, targetYawDeg: appState.targetYawDeg, targetPitchDeg: appState.targetPitchDeg };
    hiddenActors = plazaActors();
    for (const actor of hiddenActors) actor.setVisible(false);
    bun = createActor('ganadi');
    cat = createActor('gonyani');
    bun.evening = cat.evening = appState.evening;
    document.body.classList.add('nap-playing');
    ui.hidden = false;
    graphics.resize();
    beginRound();
    exit.focus({ preventScroll: true });
  }

  function stop() {
    if (phase === 'idle') return;
    releaseHeldControls();
    phase = 'idle';
    for (const actor of [bun, cat]) actor.dispose(graphics.worldScene, graphics.charScene);
    bun = cat = null;
    for (const actor of hiddenActors) actor.setVisible(true);
    Object.assign(appState, savedOrbit);
    document.body.classList.remove('nap-playing');
    ui.hidden = true;
    graphics.resize();
    document.getElementById('btnPlazaMenu').focus({ preventScroll: true });
  }

  function update(dt) {
    age += dt;
    bell = Math.max(0, bell - dt);
    if (phase === 'search' || phase === 'inspect') {
      bun.pos.copy(hiding);
      bun.yaw = Math.PI * .86 + .18 * Math.sin(age * 3.2);
      if (bell > 0) bun.pos.y += .18 * Math.abs(Math.sin(bell * Math.PI * 2));
    } else if (phase === 'join') {
      const t = clamp(age / 2.1, 0, 1);
      bun.pos.lerpVectors(hiding, resting, THREE.MathUtils.smoothstep(t, 0, 1));
      bun.pos.y += .32 * Math.abs(Math.sin(t * Math.PI * 3));
      bun.root.scale.setScalar(.43 + .38 * t);
      bun.yaw = THREE.MathUtils.lerp(Math.PI * .86, target.photoYaw * RAD + .12, t);
      if (t === 1) pose();
    }
    bun.updateAnimation(dt, 0, false, false);
    bun.shadowMesh.scale.multiplyScalar(bun.root.scale.x);
    if (cat.root.visible) {
      cat.updateAnimation(dt, 0, false, false);
      cat.shadowMesh.scale.multiplyScalar(cat.root.scale.x);
    }
    focus.lerp(goal, 1 - Math.exp(-dt * 6));
    const yaw = appState.yawDeg * RAD, pitch = appState.pitchDeg * RAD;
    const horizontal = appState.distance * Math.cos(pitch);
    camera.position.set(focus.x + Math.sin(yaw) * horizontal, focus.y + appState.distance * Math.sin(pitch),
      focus.z + Math.cos(yaw) * horizontal);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
  }

  function tap(ray) {
    if (phase !== 'search' && phase !== 'inspect') return;
    // Resolve the nearest visible surface so tapping a bench cannot find a bun through it.
    const meshes = [];
    for (const group of [world.worldPropsGroup, world.treeOccluders, bun.root]) {
      group.traverseVisible(node => { if (node.isMesh) meshes.push(node); });
    }
    const [hit] = ray.intersectObjects(meshes, false);
    for (let node = hit?.object; node; node = node.parent) {
      if (node === bun.root) {
        if (phase === 'search') inspect(target);
        if (inspected === target) found();
        return;
      }
      const spot = spots.find(place => place.prop === node);
      if (spot && phase === 'search') { inspect(spot); return; }
    }
  }

  exit.onclick = stop;
  document.getElementById('napAlbumOpen').onclick = () => album.open(hasPhoto);
  function handleKey(event) {
    if (album.isOpen) return true;
    if (event.key === 'Escape') stop();
    if (event.code === 'KeyP' && !event.repeat) capture();
    return true;
  }
  return { start, update, resize, tap, handleKey, get active() { return phase !== 'idle'; } };
}
