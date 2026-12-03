import { THREE } from '../three.js';
import { RAD, clamp } from '../math.js?v=3';
import { playSfx } from '../audio.js?v=11';
import { movePlayer, resolveGroundContact } from './physics.js?v=12';
import { keepOutOfPond } from './pond.js?v=1';
import { createNapAlbum } from '../ui/nap-album.js?v=2';
import { createWoodlandMap } from '../ui/woodland-map.js?v=1';

export function createNapHunt({ world, graphics, canvas, appState, footprints, releaseHeldControls, plazaActors, createActor, hooks = {} }) {
  const { camera } = graphics, { places } = world.woodland;
  const ui = document.getElementById('napHunt'), heading = document.getElementById('napHeading');
  const message = document.getElementById('napMessage'), choices = document.getElementById('napChoices');
  const exit = document.getElementById('napExit'), mapButton = document.getElementById('napMapOpen');
  const stick = document.getElementById('joyZone'), pad = stick.parentNode;
  const map = createWoodlandMap(world.woodland), album = createNapAlbum(places, beginRound);
  const focus = new THREE.Vector3(), goal = new THREE.Vector3(), desired = new THREE.Vector3();
  const eye = new THREE.Vector3(), ear = new THREE.Vector3(), direction = new THREE.Vector3();
  const resting = new THREE.Vector3(), catRest = new THREE.Vector3(), catStart = new THREE.Vector3();
  const ray = new THREE.Raycaster(), scenery = [], closeMeshes = [];
  const sample = new THREE.Vector3(), projected = new THREE.Vector3();
  let walkingObstacles;
  const movement = new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);
  const touch = navigator.maxTouchPoints > 0;
  const instruction = touch ? '左の肉球で歩く ・ 画面をなぞって見回す' : 'WASD・矢印で歩く ・ ドラッグで見回す';
  let phase = 'idle', target, hiding, bun, cat, savedOrbit, savedLens, hiddenActors;
  let age = 0, bell = 0, area, canFind, photoTaken, photoYaw, photoDistance;

  function actions(items) {
    const within = choices.contains(document.activeElement);
    choices.replaceChildren();
    for (const [label, click, primary] of items) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = label; button.onclick = click;
      if (primary) button.className = 'primary';
      choices.append(button);
    }
    if (within) choices.firstElementChild?.focus({ preventScroll: true });
  }

  function tell(title, text) {
    heading.textContent = title;
    message.textContent = text;
  }

  function setLens(fov, near) {
    camera.fov = fov; camera.near = near; camera.updateProjectionMatrix();
  }

  function photoFit() {
    return Math.max(7.25, 4.3 / (2 * Math.tan(camera.fov * RAD / 2) * camera.aspect));
  }

  function resize() {
    if (phase !== 'join' && phase !== 'photo') return;
    const next = photoFit();
    appState.distance *= next / photoDistance;
    photoDistance = next;
  }

  function searchActions(visible) {
    canFind = visible;
    actions(visible ? [['見つけた！', found, true], ['鈴を鳴らす', ring]] : [['鈴を鳴らす', ring]]);
  }

  function ring() {
    if (phase !== 'search') return;
    playSfx('bell');
    bell = 4.5;
    const d = cat.pos.distanceTo(hiding);
    const reply = d < 4 ? 'すぐそばで、葉っぱがかさっと動いた。'
      : d < 10 ? '近くで小さな返事。物陰をぐるっと回ってみよう。'
      : '遠くから声がする。「' + target.clue + '」';
    tell(area, reply);
  }

  function currentArea() {
    let name = '中央広場', nearest = 8.5;
    for (const p of places) {
      const d = Math.hypot(cat.pos.x-p.x, cat.pos.z-p.z);
      if (d < nearest) { nearest = d; name = p.name; }
    }
    return name;
  }

  function beginRound() {
    releaseHeldControls();
    const others = places.filter(p => p !== target);
    target = others[Math.floor(Math.random()*others.length)];
    hiding = target.hides[Math.floor(Math.random()*target.hides.length)];
    phase = 'search'; age = bell = 0; photoTaken = false; closeMeshes.length = 0;
    ui.classList.add('exploring'); mapButton.hidden = false;
    ui.append(stick);
    cat.setVisible(true); cat.setEmote('normal'); cat.root.scale.setScalar(.85);
    cat.pos.set(1.8,0,3.7); cat.vel.set(0,0,0);
    // The stall's striped awning marks the first fork from the plaza.
    appState.yawDeg = -48;
    cat.yaw = Math.PI + appState.yawDeg * RAD;
    cat.updateAnimation(0,0,false,false);
    bun.setEmote('bun'); bun.pos.copy(hiding); bun.root.scale.setScalar(.52);
    bun.yaw = target.yaw + Math.PI; bun.setVisible(false);
    setLens(49,.18);
    appState.pitchDeg = 18; appState.distance = 7.3;
    focus.copy(cat.pos); focus.y = 1.02;
    area = currentArea();
    tell('ガナディまん、どこいった？', instruction + '。迷ったら鈴をどうぞ。');
    searchActions(false);
  }

  function obstruction(start, end) {
    direction.subVectors(end,start);
    const length = direction.length();
    if (length < .01) return length;
    ray.set(start,direction.multiplyScalar(1/length));
    ray.near = .02; ray.far = length;
    return ray.intersectObjects(scenery,false)[0]?.distance ?? length;
  }

  function clearLine(start,end) {
    return obstruction(start,end) >= start.distanceTo(end) - .02;
  }

  function hitsBun(pointer) {
    const hit = pointer.intersectObjects(closeMeshes, false)[0];
    return hit?.object.parent === bun.bunGroup;
  }

  function inView(yaw) {
    // Check the middle and both ears. The seeker can itself be in front of the bun.
    closeMeshes.length = 0;
    closeMeshes.push(...scenery);
    for (const actor of [cat, bun]) {
      actor.root.updateMatrixWorld(true);
      actor.root.traverseVisible(node => { if (node.isMesh) closeMeshes.push(node); });
    }
    for (const offset of [0, -.3, .3]) {
      sample.copy(bun.pos);
      sample.x += offset * Math.cos(yaw);
      sample.z -= offset * Math.sin(yaw);
      sample.y += .46;
      projected.copy(sample).project(camera);
      if (Math.abs(projected.x) > .93 || Math.abs(projected.y) > .85 || Math.abs(projected.z) > 1) continue;
      ray.setFromCamera(projected, camera);
      ray.far = camera.position.distanceTo(sample) + .8;
      if (hitsBun(ray)) return true;
    }
    return false;
  }

  function search(dt) {
    const { moving, sprinting } = movePlayer(cat,appState,dt);
    resolveGroundContact(cat.pos,walkingObstacles,.46);
    if (!appState.snow) keepOutOfPond(cat.pos, .46);
    cat.updateAnimation(dt,Math.hypot(cat.vel.x,cat.vel.z),sprinting,false);
    // The seeker leaves fresh paw prints, as on the plaza.
    if (footprints.step(cat, moving)) {
      playSfx(appState.snow ? 'step_snow' : 'step_grass', { volume: .65 });
    }
    cat.shadowMesh.scale.multiplyScalar(cat.root.scale.x);
    appState.pitchDeg = clamp(appState.pitchDeg,9,34);
    appState.distance = clamp(appState.distance,4.7,8.8);
    const yaw = appState.yawDeg*RAD, pitch = appState.pitchDeg*RAD;
    goal.copy(cat.pos); goal.y = 1.06;
    // Look slightly ahead, keeping both the seeker and the path in the frame.
    goal.x += .5 * Math.cos(yaw) - .6 * Math.sin(yaw);
    goal.z -= .5 * Math.sin(yaw) + .6 * Math.cos(yaw);
    focus.lerp(goal,1-Math.exp(-dt*16));
    desired.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
      .multiplyScalar(appState.distance).add(focus);
    const free = obstruction(focus,desired);
    camera.position.copy(focus).lerp(desired,clamp((free-.22)/appState.distance,.08,1));
    camera.lookAt(focus); camera.updateMatrixWorld();

    const oldArea = area;
    area = currentArea();
    const previousBell = bell;
    bell = Math.max(0,bell-dt);
    const distance = cat.pos.distanceTo(hiding);
    eye.copy(cat.pos); eye.y += 1.0;
    ear.copy(hiding); ear.y += .53;
    const visible = distance < 8 && clearLine(eye,ear);
    bun.setVisible(visible);
    bun.pos.copy(hiding);
    if (visible) {
      if (bell > 3.4) bun.pos.y += .11*Math.abs(Math.sin((4.5-bell)*8));
      bun.updateAnimation(dt,0,false,false);
      bun.shadowMesh.scale.multiplyScalar(bun.root.scale.x);
    }
    const nearby = visible && distance < 2.9;
    const reachable = nearby && inView(yaw);
    if (!nearby) closeMeshes.length = 0;
    if (reachable !== canFind) searchActions(reachable);
    if (reachable && !bell) {
      if (heading.textContent !== 'あっ、白い耳！') tell('あっ、白い耳！','耳をタップするか、「見つけた！」で声をかけよう。');
    } else if (!bell && (oldArea !== area || previousBell > 0 || heading.textContent === 'あっ、白い耳！')) {
      tell(area,instruction);
    }
  }

  function found() {
    if (phase !== 'search') return;
    phase = 'join'; age = bell = 0;
    hooks.found?.();
    releaseHeldControls(); pad.prepend(stick);
    ui.classList.remove('exploring'); mapButton.hidden = true;
    playSfx('spawn');
    // Sit down together on the side where the player actually found the bun.
    catStart.copy(cat.pos);
    const backX = -Math.sin(target.yaw), backZ = -Math.cos(target.yaw);
    photoYaw = target.yaw + Math.PI;
    goal.copy(hiding); goal.x += backX * 1.65; goal.z += backZ * 1.65;
    const side = direction.set(Math.cos(photoYaw),0,-Math.sin(photoYaw));
    resting.copy(goal).addScaledVector(side,-.8); catRest.copy(goal).addScaledVector(side,.8);
    resolveGroundContact(resting, world.obstacles,.48); resolveGroundContact(catRest, world.obstacles,.48);
    goal.lerpVectors(resting,catRest,.5); goal.y = .64;
    setLens(32,.18); photoDistance = photoFit();
    appState.distance = photoDistance; appState.pitchDeg = 15; appState.yawDeg = photoYaw/RAD;
    tell('みつけた！','ガナディまんがゴニャニの隣まで跳んできた。');
    actions([]);
  }

  function pose() {
    phase = 'photo'; cat.setEmote('sleep');
    tell('二匹そろって、うとうと','好きな角度から、おひるね前の一枚をどうぞ。');
    actions([['↶ 左へ',()=>{appState.yawDeg-=18;}],['写真を撮る',capture,true],['右へ ↷',()=>{appState.yawDeg+=18;}]]);
  }

  function capture() {
    if (phase !== 'photo' || album.isOpen) return;
    try {
      if (graphics.isContextLost()) throw new Error('WebGL context lost');
      graphics.render(); album.capture(canvas,target.id);
      photoTaken = true; releaseHeldControls(); playSfx('emote');
    } catch { tell('写真を撮れませんでした','二匹が映ったら、もう一度シャッターを押してください。'); }
  }

  function start() {
    if (phase !== 'idle' || appState.mode !== 'world') return;
    hooks.start?.();
    savedOrbit = { yawDeg:appState.yawDeg, pitchDeg:appState.pitchDeg, distance:appState.distance,
      autoRotate:appState.autoRotate, targetYawDeg:appState.targetYawDeg, targetPitchDeg:appState.targetPitchDeg };
    savedLens = [camera.fov,camera.near];
    hiddenActors = plazaActors(); hiddenActors.forEach(a => a.setVisible(false));
    bun = createActor('ganadi'); cat = createActor('gonyani');
    bun.evening = cat.evening = appState.evening;
    bun.snow = cat.snow = appState.snow;
    bun.rain = cat.rain = Boolean(appState.rain);
    footprints.clear();
    // The central toys are stationary while the plaza simulation is paused.
    walkingObstacles = world.obstacles.concat([world.cushionState, world.ballState, world.riceState]
      .map(({ pos, radius }) => ({ x: pos.x, z: pos.z, r: radius })));
    scenery.length = 0;
    for (const group of [world.worldPropsGroup,world.treeOccluders]) {
      group.traverseVisible(n => { if (n.isMesh) scenery.push(n); });
    }
    document.body.classList.add('nap-playing'); ui.hidden = false;
    graphics.resize(); beginRound(); exit.focus({preventScroll:true});
  }

  function stop() {
    if (phase === 'idle') return;
    releaseHeldControls(); phase = 'idle'; pad.prepend(stick);
    for (const actor of [bun,cat]) actor.dispose(graphics.worldScene,graphics.charScene);
    bun = cat = null;
    hiddenActors.forEach(a => a.setVisible(true));
    Object.assign(appState,savedOrbit); setLens(...savedLens);
    document.body.classList.remove('nap-playing'); ui.hidden = true;
    graphics.resize(); document.getElementById('btnPlazaMenu').focus({preventScroll:true});
    hooks.stop?.();
  }

  function update(dt) {
    if (album.isOpen || map.isOpen) return;
    footprints.update(dt);
    age += dt;
    if (phase === 'search') { search(dt); return; }
    if (phase === 'join') {
      const t = clamp(age/1.45,0,1), mix = THREE.MathUtils.smoothstep(t,0,1);
      bun.pos.lerpVectors(hiding,resting,mix); bun.pos.y += .3*Math.abs(Math.sin(t*Math.PI*3));
      bun.root.scale.setScalar(.52+.29*t); cat.pos.lerpVectors(catStart,catRest,mix);
      bun.yaw = photoYaw + .12; cat.yaw = photoYaw - .22;
      if (t===1) pose();
    }
    bun.updateAnimation(dt,0,false,false); cat.updateAnimation(dt,phase==='join'?1.5:0,false,false);
    for(const actor of [bun,cat]) actor.shadowMesh.scale.multiplyScalar(actor.root.scale.x);
    focus.lerp(goal,1-Math.exp(-dt*8));
    const yaw=appState.yawDeg*RAD, pitch=appState.pitchDeg*RAD;
    desired.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
      .multiplyScalar(appState.distance).add(focus);
    camera.position.copy(focus).lerp(desired,clamp((obstruction(focus,desired)-.15)/appState.distance,.1,1));
    camera.lookAt(focus); camera.updateMatrixWorld();
  }

  function tap(pointer) {
    if (phase === 'search' && closeMeshes.length && hitsBun(pointer)) found();
  }

  function openMap() {
    if (phase !== 'search' || map.isOpen) return;
    releaseHeldControls(); map.open(cat.pos,area,appState.yawDeg*RAD);
  }
  mapButton.onclick = openMap;
  exit.onclick = stop;
  document.getElementById('napAlbumOpen').onclick = () => { releaseHeldControls(); album.open(photoTaken); };
  function handleKey(e) {
    if (map.isOpen || album.isOpen) return true;
    if (phase==='search' && movement.has(e.code)) {
      e.preventDefault(); appState.keys[e.code] = true;
    } else if (!e.repeat) {
      if (e.key==='Escape') stop();
      if (e.code==='KeyP') capture();
      if (e.code==='KeyM') openMap();
      if (e.code==='KeyE' && phase==='search') canFind ? found() : ring();
      if (e.code==='KeyQ') appState.yawDeg -= 20;
      if (e.code==='KeyR') appState.yawDeg += 20;
    }
    return true;
  }
  return {start,update,resize,tap,handleKey,get active(){return phase!=='idle';}};
}
