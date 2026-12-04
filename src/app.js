import { THREE } from './three.js';
import { MAX_CAMERA_DISTANCE, RAD, WORLD_HALF, clamp } from './math.js?v=3';
// カメラが下がってよい高さ（これより下は地面の中）。
const CAMERA_MIN_Y = .35;
// 6月20日はガナディの誕生日（原作の設定）。?today=MMDD で、ほかの日にためせる。
const isBirthday = (() => {
  const forced = new URLSearchParams(location.search).get('today');
  if (forced && /^\d{4}$/.test(forced)) return forced === '0620';
  const now = new Date();
  return now.getMonth() === 5 && now.getDate() === 20;
})();
import {
  playSfx, setAudioEnabled, setAudioScene, setBgmEnabled, setCampfireSound, setRainSound, toggleAudio, toggleBgm,
} from './audio.js?v=13';
import { CHARACTERS, FLOOR_POSES } from './characters/design.js?v=2';
import { buildSharedAssets, buildGonyaniAssets } from './characters/assets.js?v=7';
import { StudioCharacter } from './characters/character.js?v=31';
import { globalRenderUniforms } from './graphics/materials.js';
import { createRenderPipeline } from './graphics/renderer.js?v=14';
import { createWorld } from './world/scene.js?v=43';
import { BENCH_REACH, createBenchClimb } from './world/bench-climb.js?v=2';
import { createCheekNuzzle } from './world/cheek-nuzzle.js?v=4';
import { createIdleExchange, createSnackTime } from './world/plaza-moments.js?v=8';
import { createBenchPhoto, createSharedNap, createWaryStep } from './world/plaza-play.js?v=16';
import { createNapHunt } from './world/nap-hunt.js?v=22';
import { createMeadowPlay } from './world/meadow-play.js?v=16';
import { createRainPlay } from './world/rain-play.js?v=6';
import { DAY_LENGTH, PHASE_CLOCK, afterNap, daylightAt, phaseAt } from './world/daytime.js?v=2';
import { WEATHER, between, nextShower, weatherAfterNap, weatherLasts } from './world/weather.js?v=1';
import { createHabitPlay } from './world/habit-play.js?v=10';
import { createNightPlay } from './world/night-play.js?v=2';
import { createFriends } from './world/friends.js?v=2';
import { combinePlays } from './world/plays.js?v=1';
import { keepOutOfPond } from './world/pond.js?v=1';
import { createNotebook } from './ui/notebook.js?v=5';
import { createFootprints } from './world/footprints.js?v=12';
import { createWorldInteractions, movePlayer, resolveGroundContact, updateCrowd } from './world/physics.js?v=22';
import { createTransparentPng } from './export/png.js';
import { buildCharacterGlb } from './export/glb.js';
import { downloadFile } from './export/download.js';
import { canShareImages, shareImage } from './export/share.js?v=1';
import { createPrefsStore } from './prefs.js?v=6';
import { bindControls } from './input/controls.js?v=4';
import { createMenus, isCompactViewport } from './ui/menus.js?v=5';

function initApp() {
  const viewportWrap = document.getElementById('viewportWrap');
  const canvas = document.getElementById('webglCanvas');

  const graphics = createRenderPipeline(viewportWrap, canvas);
  const { camera, worldScene, charScene, resize: rebuildRenderTargets, render: renderPipeline } = graphics;
  const assets = buildSharedAssets();
  const world = createWorld(worldScene, charScene, assets.mats);
  const { worldPropsGroup, treeOccluders, plaza, ballState, spawnRiceSparkles } = world;
  const benchClimb = createBenchClimb(plaza);
  const cheekNuzzle = createCheekNuzzle();
  const idleExchange = createIdleExchange();
  const snackTime = createSnackTime(plaza);
  const benchPhoto = createBenchPhoto(plaza);
  const sharedNap = createSharedNap();
  const waryStep = createWaryStep();
  const footprints = createFootprints(worldScene);
  // 広場のちいさな遊び。画面や帳面への反映はここから渡す。
  const playEffects = {
    bubble(actor, text, duration) {
      if (actor === player) setBubble(text, duration);
      else if (actor && actor === companion) setPlazaReply('companion', text, duration);
    },
    echo(point, text, duration, scale) { setPlazaReply({ point }, text, duration, scale); },
    // ほりほりで、もぐらのかわりにドドジが顔を出す。
    friendPop: (at, actor) => friendsPlay.popAt(at, actor),
    // 仲間がその場所で話す（仲間用のふきだし。ゴンニョンイや相方のふきだしとはぶつからない）。
    talk(point, text, duration = 2.4) {
      friendTalk = { point: point.clone(), remaining: duration };
      friendBubbleEl.textContent = text;
      friendBubbleEl.classList.remove('hidden');
    },
    // なかま図鑑に会った子を記録する。はじめてなら知らせて true。
    metFriend(id) {
      const friend = notebook.meetFriend(id);
      if (!friend) return false;
      showToast(`📒 なかま図鑑に「${friend.icon} ${friend.name}」`);
      playSfx('stamp');
      return true;
    },
    // なかま図鑑：仲間どうしの関係の場面を見た（相関図のメモが増える）。
    witness(key) {
      if (!notebook.witness(key)) return false;
      showToast('📒 なかま図鑑に、相関メモが書きたされた');
      return true;
    },
    // 6月20日はガナディの誕生日（?today=0620 で試せる）。
    get isBirthday() { return isBirthday; },
    toast: (text) => showToast(text),
    stamp: (id) => stamp(id),
    sfx: (type, options) => playSfx(type, options),
    campfire: (level) => setCampfireSound(level),
    focus(focus) {
      plazaState.focus = focus;
      if (!focus) {
        appState.minPitchDeg = undefined;
        return;
      }
      appState.autoRotate = false;
      document.getElementById('chkAutoRot').checked = false;
      framePlazaFocus();
    },
    turnCamera(yawDeg, pitchDeg) {
      appState.targetYawDeg = ((yawDeg % 360) + 360) % 360;
      appState.targetPitchDeg = pitchDeg;
    },
    setEvening: (evening) => setEvening(evening),
    get evening() { return appState.evening; },
    get night() { return appState.night; },
    // いまの時間帯（'day' | 'evening' | 'night' | 'dawn'）。つれる魚や夜の遊びが変わる。
    get phase() { return phaseAt(clock).id; },
    get clock() { return clock; },
    get rainbow() { return world.rainbowShowing; },
    // テントでひと眠り。次の時間帯へ進めて、その名前を返す。
    advanceTime: () => advanceTime(),
    get snow() { return appState.snow; },
    setFade(amount) {
      const fade = document.getElementById('sceneFade');
      if (!fade) return;
      fade.style.opacity = String(amount);
      fade.classList.toggle('hidden', amount <= .001);
    },
    sparkle(point) { spawnRiceSparkles({ x: point.x, y: point.y - .7, z: point.z }); },
    drop: (kind, position) => world.treasures.drop(kind, position),
    // つれた魚をあそび帳へ。perfect は「きれいに つりあげた」、count はいっぺんにつれた数（ワカサギ）。
    caught(fish, size, { perfect = false, count = 1 } = {}) {
      const result = notebook.addFish(fish.id, size, count);
      let text = `${fish.icon} ${fish.name}（${size}cm）がつれた！`;
      if (fish.id === 'boot') text = '👢 長ぐつがつれた…';
      else if (count > 1) text = `${fish.icon} ${fish.name}が${count}ひき いっぺんに！`;
      else if (perfect) text = `✨ ${fish.name}（${size}cm）を きれいに つりあげた！`;
      // はじめての魚は「はじめて！」と、金色のお知らせで出す。
      const first = Boolean(result?.first);
      if (first) {
        if (fish.id === 'boot') text = '🆕 はじめての 長ぐつ…';
        else if (count > 1) text = `🆕 はじめて つれた！ ${fish.icon} ${fish.name}が${count}ひき`;
        else text = `🆕 はじめて つれた！ ${fish.icon} ${fish.name}（${size}cm）`;
        playSfx('stamp');
      }
      showToast(text, first ? 'first' : '');
      if (result?.best) showToast(`${fish.name}、いちばん大きい記録！`);
      if (fish.id !== 'boot' && appState.night) stamp('nightFishing');
      friendsPlay.onCatch(fish);
      return result;
    },
    fishCount: (id) => notebook.fishCount(id),
    fishTotal: () => notebook.fishTotal,
    // つりの糸の張り（null で消す）。右下のつりの操作の上に出す（2つめの引数は古い呼び方の名残で、使わない）。
    fishGauge(data) {
      fishGauge.data = data;
    },
    release(actor) {
      world.critters.release(actor);
      world.rainCritters.release(actor);
    },
    get rain() { return appState.rain; },
    collect: (kind) => collectFind(kind),
    // 相方がほり出してきたもの。あそび帳には、主人公がひろったものとして数える。
    palFound(kind) {
      const result = notebook.addFind(kind);
      if (!result) return;
      playSfx('pickup');
      const name = companion?.isGonyani ? 'ゴニャニ' : 'ガナディ';
      if (kind === 'letter') showToast(`💌 ${name}が手紙をほり出した「${notebook.letter(result.count)}」`);
      else showToast(`${result.icon} ${name}が「${result.name}」をほり出してきた`);
    },
    has: (kind) => notebook.count(kind) > 0,
    get currentFocus() { return plazaState.focus; },
    get camera() { return camera; },
    get view() { return { yawDeg: appState.yawDeg, pitchDeg: appState.pitchDeg }; },
    // にじを見上げる演出をしてよいか（ほかの演出や画面の最中ではないか）。
    get busy() {
      return appState.mode !== 'world' || napHunt.active || benchClimb.active || cheekNuzzle.active
        || benchPhoto.active || snackTime.active || notebook.isOpen;
    },
  };
  // 井戸・果樹園・テント・ぶらんこ・池（meadow）、雨の日（rain）、それぞれのくせ（habit）。
  const meadowPlay = createMeadowPlay({ world, effects: playEffects });
  const rainPlay = createRainPlay({ world, effects: playEffects });
  const habitPlay = createHabitPlay({ world, effects: playEffects });
  // 夜と明け方の遊び（流れ星・ホタル・フクロウ・あさつゆ）。
  const nightPlay = createNightPlay({ world, effects: playEffects });
  // 原作の仲間たち（ドドジ・ミテイ・ワワ）。
  const friendsPlay = createFriends({ world, effects: playEffects });
  const plays = combinePlays([rainPlay, habitPlay, meadowPlay, nightPlay, friendsPlay]);

  // ---- PLAYABLE CHARACTERS & AUTONOMOUS CROWD ----
  const characterAssets = { ganadi: assets, gonyani: buildGonyaniAssets(assets) };
  const players = Object.fromEntries(Object.values(CHARACTERS).map((character) => [
    character.id, new StudioCharacter(character, characterAssets[character.id], worldScene, charScene, true),
  ]));
  let player = players.ganadi;
  players.gonyani.setVisible(false);
  // 雨にぬれたガナディが体をふると、しずくが飛ぶ。
  function shakeOffDrops(actor) {
    actor.getHeadTopWorldPos(_shakeAt);
    _shakeAt.y -= 1.0;
    world.glow.burst(_shakeAt, { count: 16, speed: [1.4, 2.6], up: [.6, 2], spread: .5, tint: '#d4efff', size: .055, duration: .75 });
  }
  const _shakeAt = new THREE.Vector3();
  for (const actor of Object.values(players)) {
    actor.onFidget = (type) => {
      if (type === 'shake') {
        shakeOffDrops(actor);
        setTimeout(() => actor.fidget?.type === 'shake' && shakeOffDrops(actor), 380);
      }
      if (actor !== player) return;
      if (type === 'chase') stamp('tailChase');
      if (type === 'groom') stamp('groom');
      if (type === 'shake') stamp('shakeOff');
    };
  }
  player.pos.set(0, 0, 0.6);
  const crowd = [];
  let companion = null;
  let companionBeat = null;
  let plazaReply = null;
  let friendTalk = null;
  const friendBubbleEl = document.getElementById('friendBubble');
  const plazaState = { snack: 0, attention: 0, focus: null };
  const snackActions = ['🍓 いちごをのせる', '🍰 おやつを分ける', '↺ もう一度つくる'];
  const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  world.onCritterEvent = (type, actor) => {
    if (actor === player && ['butterfly', 'sparrow', 'firefly', 'frog'].includes(type)) stamp(type);
    if (type === 'frog' && actor) {
      // 頭にかえるが乗ると、ガナディはうれしそう。ゴニャニはじっと見る。
      if (actor === player) setBubble(actor.isGonyani ? '…' : 'るん るん', 1.4);
      else if (actor === companion) setPlazaReply('companion', actor.isGonyani ? '…' : 'るん るん', 1.4);
    }
  };

  const { prefs, remember } = createPrefsStore();
  const appState = {
    mode: 'world', // 'world' | 'studio'
    evening: false,
    night: false,
    snow: false,
    rain: false,
    styleMode: 'lowpoly', // 'lowpoly' | 'ps1' | 'smooth'
    flatShading: true,
    wireframeOn: false,
    yawDeg: 35,
    targetYawDeg: null,
    pitchDeg: 22,
    targetPitchDeg: null,
    distance: window.innerWidth < 640 ? 11.2 : 10.0,
    studioFormZoom: null,
    autoRotate: false,
    outlineOn: false,
    showVirtualPad: null, // null uses the automatic device/layout setting
    dashLock: false,
    bubbleTimer: 0,
    keys: Object.create(null),
    // Analog joystick state (left thumb)
    joy: { x: 0, y: 0, mag: 0, autoDash: false, pointerId: null },
    // Multi-touch canvas pointers (1-finger orbit + 2-finger pinch zoom)
    canvasPointers: new Map(),
    pinchStartDist: 0,
    pinchStartZoom: 10.0,
    lastSliderZoom: '',
    lastSliderPitch: '',
  };

  const speechBubbleEl = document.getElementById('speechBubble');
  const plazaBubbleEl = document.getElementById('plazaBubble');
  const companionButton = document.getElementById('btnCompanion');
  const eveningButton = document.getElementById('btnEvening');
  const snowButton = document.getElementById('btnSnow');
  const rainButton = document.getElementById('btnRain');
  const scenePhotoButton = document.getElementById('btnScenePhoto');
  const photoPreview = document.getElementById('benchPhotoPreview');
  const photoImage = document.getElementById('benchPhotoImage');
  const canPreviewPhoto = Boolean(photoPreview?.showModal && photoImage);
  const sharePhotoButton = document.getElementById('btnShareBenchPhoto');
  if (sharePhotoButton) sharePhotoButton.hidden = !canShareImages();
  // 旧版の HTML がキャッシュに残っている間も起動できるようにする。
  const plazaActionButton = document.getElementById('btnPlazaAction') || document.getElementById('btnSnackAction');
  const formsButton = document.getElementById('btnForms');
  const formMenuEl = document.getElementById('formMenu');
  const menus = createMenus(viewportWrap, {
    releaseInputs: () => releaseHeldControls(),
    onLayoutChange: () => {
      rebuildRenderTargets();
      if (appState.studioFormZoom !== null) fitStudioFormZoom();
      syncVirtualPadVisibility();
    },
  });
  const { setFormMenu } = menus;

  const virtualPadEl = document.getElementById('virtualPad');
  const mobileEmoteBarEl = document.getElementById('mobileEmoteBar');
  const sliderZoomEl = document.getElementById('sliderZoom');
  sliderZoomEl.max = String(MAX_CAMERA_DISTANCE);
  const sliderPitchEl = document.getElementById('sliderPitch');
  const zoomValLabelEl = document.getElementById('zoomValLabel');
  const pitchValLabelEl = document.getElementById('pitchValLabel');
  const chkVirtualPadEl = document.getElementById('chkVirtualPad');

  // 続けて出たお知らせは、前のものを少し読めてから順に出す。
  const toastQueue = [];
  let toastBusyUntil = 0;
  // kind: 'first' は、はじめての魚（金色で、少し長く出す）。
  function renderToast(msg, kind = '') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = 'toast-anim glass-panel pixel-card rounded-2xl px-4 py-2 text-xs sm:text-sm font-extrabold text-[#222532]';
    if (kind) el.classList.add(`toast-${kind}`);
    el.textContent = msg;
    container.innerHTML = '';
    container.appendChild(el);
    toastBusyUntil = performance.now() + (kind === 'first' ? 2600 : 1300);
  }
  function showToast(msg, kind = '') {
    const wait = toastBusyUntil - performance.now();
    if (wait <= 0 && !toastQueue.length) {
      renderToast(msg, kind);
      return;
    }
    if (toastQueue.some((entry) => entry.msg === msg)) return;
    toastQueue.push({ msg, kind });
    if (toastQueue.length > 4) toastQueue.shift();
    if (toastQueue.length === 1) setTimeout(flushToast, Math.max(0, wait));
  }
  function flushToast() {
    const entry = toastQueue.shift();
    if (!entry) return;
    renderToast(entry.msg, entry.kind);
    if (toastQueue.length) setTimeout(flushToast, entry.kind === 'first' ? 2600 : 1300);
  }

  const notebook = createNotebook();
  // はじめての遊びを、あそび帳に書きとめる。
  function stamp(id) {
    const play = notebook.stamp(id);
    if (play) {
      showToast(`📒 あそび帳に「${play.icon} ${play.name}」`);
      playSfx('stamp');
    }
    return play;
  }

  // つりの操作（つりの間だけ、右下に出す）。丸いボタンで投げる・あわせる・巻く。上の縦のメーターは糸の張り、
  // ボタンのまわりの輪は魚が寄ってきた分。
  const fishControlEl = document.getElementById('fishControl');
  const fishButton = document.getElementById('btnFish');
  const fishQuitButton = document.getElementById('btnFishQuit');
  const fishGaugeEl = document.getElementById('fishGauge');
  const fishGauge = {
    data: null,
    needle: fishGaugeEl?.querySelector('.fg-needle'),
    ringFill: fishButton?.querySelector('.ring-fill'),
    icon: fishButton?.querySelector('.fc-icon'),
    how: fishButton?.querySelector('.fc-how'),
    verb: fishButton?.querySelector('.fc-verb'),
  };
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  // act はつりの遊びが出す操作（null ならつりをしていない）。毎フレーム、決定ボタンと同じときに呼ぶ。
  function syncFishControl(act) {
    if (!fishControlEl || !fishButton) return;
    viewportWrap.classList.toggle('fishing', Boolean(act));
    fishControlEl.classList.toggle('hidden', !act);
    if (!act) return;
    setText(fishGauge.icon, act.wave ? '🌊' : '🎣');
    setText(fishGauge.how, act.how || '');
    setText(fishGauge.verb, act.short || '…');
    fishButton.classList.toggle('wave', Boolean(act.wave));
    fishButton.classList.toggle('idle', act.id === 'wait');
    fishButton.classList.toggle('holding', actionHeld());
    const title = `${act.label}（Eキーでも操作）`;
    if (fishButton.title !== title) fishButton.title = title;
    fishQuitButton?.classList.toggle('gone', !meadowPlay.fishing.canStop());
  }
  function renderFishGauge() {
    if (!fishGaugeEl || !fishButton) return;
    const { data } = fishGauge;
    const show = Boolean(data) && appState.mode === 'world' && !fishControlEl.classList.contains('hidden');
    fishGaugeEl.classList.toggle('hidden', !show);
    fishButton.classList.toggle('fighting', show);
    fishButton.classList.toggle('rough', show && Boolean(data.rough));
    if (!show) return;
    fishGauge.needle.style.bottom = `${(data.tension * 100).toFixed(1)}%`;
    const p = Math.min(1, Math.max(0, data.progress));
    fishButton.style.setProperty('--p', p.toFixed(3));
    if (fishGauge.ringFill) fishGauge.ringFill.style.strokeDasharray = `${(p * 100).toFixed(1)} 100`;
    if (fishGaugeEl.dataset.zone !== data.zone) fishGaugeEl.dataset.zone = data.zone;
    fishGaugeEl.classList.toggle('warn', Boolean(data.warn));
    fishGaugeEl.classList.toggle('rough', Boolean(data.rough));
  }

  const pickupEl = document.getElementById('pickupLabel');
  let pickupTimer = 0;
  function showPickup(text) {
    if (!pickupEl) return;
    pickupEl.textContent = text;
    pickupEl.classList.remove('hidden');
    pickupTimer = 1.3;
  }

  function setBubble(text, duration = 3.6) {
    appState.bubbleTimer = text ? duration : 0;
    speechBubbleEl.textContent = text || '';
    speechBubbleEl.classList.toggle('hidden', !text);
  }

  // speaker は 'resident'・'companion'、または { point }（井戸のこだまなど、その場所から聞こえる声）。
  function setPlazaReply(speaker, text, duration = 2.6, scale = 1) {
    plazaReply = speaker ? { speaker, remaining: duration } : null;
    plazaBubbleEl.textContent = text || '';
    plazaBubbleEl.classList.toggle('hidden', !speaker);
    const echo = typeof speaker === 'object' && speaker !== null && !speaker.talk;
    plazaBubbleEl.classList.toggle('echo', echo);
    plazaBubbleEl.style.setProperty('--echo-scale', String(echo ? scale : 1));
  }

  function syncCameraSliders(force = false) {
    const zStr = appState.distance.toFixed(1);
    if (force || zStr !== appState.lastSliderZoom) {
      appState.lastSliderZoom = zStr;
      sliderZoomEl.value = zStr;
      zoomValLabelEl.textContent = zStr;
    }
    const pStr = `${Math.round(appState.pitchDeg)}°`;
    if (force || pStr !== appState.lastSliderPitch) {
      appState.lastSliderPitch = pStr;
      sliderPitchEl.value = String(Math.round(appState.pitchDeg));
      pitchValLabelEl.textContent = pStr;
    }
  }

  function syncVirtualPadVisibility() {
    const padEnabled = appState.showVirtualPad ?? (isTouchDevice || isCompactViewport());
    const shouldShow = appState.mode === 'world' && padEnabled && !menus.clean;
    virtualPadEl.classList.toggle('hidden', !shouldShow);
    viewportWrap.classList.toggle('with-pad', shouldShow);
    chkVirtualPadEl.checked = padEnabled;
    if (!shouldShow) resetJoystick();
  }

  function updateStatus() {
    const count = 1 + crowd.length + Number(Boolean(companion));
    const tris = player.getTriangleCount();
    document.getElementById('polyCountBadge').textContent = `${tris.toLocaleString()} tris`;
    document.getElementById('crowdCountBadge').textContent = `${count}体`;
  }

  function setModelStyle(styleMode, notify = true) {
    appState.styleMode = styleMode;
    const isSmooth = (styleMode === 'smooth');
    const isPS1 = (styleMode === 'ps1');
    const isDot = (styleMode === 'dot');
    graphics.setRetro(isPS1);
    graphics.setDot(isDot);
    document.getElementById('retroResolution').hidden = !(isPS1 || isDot);
    document.getElementById('retroPxRow').hidden = !isPS1;
    document.getElementById('dotScaleRow').hidden = !isDot;
    canvas.classList.toggle('dot-canvas', isDot);
    // Resolution UI follows the active mode (PS1: short-side px, dot: pixel scale).
    const resLabel = document.getElementById('retroResLabel');
    const sizeLabel = document.getElementById('pixelSizeLabel');
    if (isDot) {
      resLabel.textContent = '🧱 ドット解像度 (Pixel Scale)';
      const sc = graphics.getDotScale();
      sizeLabel.textContent = sc + 'x';
      document.querySelectorAll('.scale-btn').forEach((b) => {
        const act = Number(b.dataset.scale) === sc;
        b.classList.toggle('active', act);
        b.classList.toggle('bg-white', !act);
      });
    } else {
      resLabel.textContent = 'PS1風の描画解像度（短辺）';
      const px = graphics.getPixelSize();
      sizeLabel.textContent = px + ' px';
      document.querySelectorAll('.px-btn').forEach((b) => {
        const act = Number(b.dataset.px) === px;
        b.classList.toggle('active', act);
        b.classList.toggle('bg-white', !act);
      });
    }

    // Update geometry across player & all crowd Ganadis
    player.setStyle(styleMode);
    companion?.setStyle(styleMode);
    crowd.forEach((npc) => npc.setStyle(styleMode));

    appState.flatShading = !isSmooth;
    globalRenderUniforms.uFlatMix.value = isSmooth ? 0.0 : 1.0;
    document.getElementById('chkFlatShade').checked = appState.flatShading;

    document.querySelectorAll('.style-btn').forEach((btn) => {
      const act = btn.dataset.style === styleMode;
      btn.classList.toggle('active', act);
      btn.classList.toggle('bg-white', !act);
    });
    syncAudioScene();

    updateStatus();
    if (notify) {
      const label = styleMode === 'lowpoly'
        ? `ローポリ (${player.getTriangleCount()} tris)`
        : (styleMode === 'ps1'
          ? `🎮 PS1レトロ＋頂点スナップ (${player.getTriangleCount()} tris)`
          : (styleMode === 'dot'
            ? `👾 ドット絵 (${player.getTriangleCount()} tris)`
            : `🫧 なめらか3D (${player.getTriangleCount().toLocaleString()} tris)`));
      showToast(label);
    }
  }

  function triggerEmote(emoteId) {
    const em = player.emotes.find((emote) => emote.id === emoteId);
    if (!em) return;
    cancelPlazaInteraction();
    player.setEmote(em.id);
    refreshPlayerPose();
    frameStudioForm(em.pose);
    setBubble(em.bubble, 4.2);
    if (appState.mode === 'world' && companion) queueCompanionReply(em.id);
    playSfx('emote');
    updateEmoteUI();
    updateStatus();
  }

  function fitStudioFormZoom(pose = player.renderPose) {
    const horizontalSpan = 2 * Math.tan(camera.fov * RAD / 2) * camera.aspect;
    const bun = pose === 'bun';
    const width = bun ? 2.1 : 3.18;
    const distance = bun ? Math.min(appState.studioFormZoom, 4.6) : appState.studioFormZoom;
    appState.distance = clamp(Math.max(distance, width / horizontalSpan + .35), 4, MAX_CAMERA_DISTANCE);
  }

  function frameStudioForm(pose) {
    if (appState.mode !== 'studio') return;
    const wide = FLOOR_POSES.has(pose);
    const bun = pose === 'bun';
    if (wide || bun) {
      appState.studioFormZoom ??= appState.distance;
      fitStudioFormZoom(pose);
    } else if (appState.studioFormZoom !== null) {
      appState.distance = appState.studioFormZoom;
      appState.studioFormZoom = null;
    }
    if (wide || bun || pose === 'mochi') {
      appState.autoRotate = false;
      document.getElementById('chkAutoRot').checked = false;
      appState.targetYawDeg = bun ? 0 : wide ? 62 : 26;
      appState.targetPitchDeg = bun ? 6 : wide ? 19 : 13;
    }
  }

  function petActor(actor) {
    cancelCheekNuzzle();
    cancelSnackTime();
    cancelBenchPhoto();
    sharedNap.reset();
    idleExchange.reset();
    actor.petFor = 1.4;
    stamp('pet');
    const reaction = actor.isGonyani ? '…' : '♪';
    if (actor === player) {
      setBubble(reaction, 1.4);
      refreshPlayerPose();
    } else {
      setPlazaReply('companion', reaction, 1.4);
    }
    playSfx('emote');
  }

  function photoFilename(prefix) {
    return prefix + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.png';
  }

  function savePhoto(prefix, data) {
    downloadFile(photoFilename(prefix), data);
    showToast('📷 写真を保存しました');
  }

  async function shareResidentPhoto() {
    if (!photoPreview?.open || !photoImage.src) return;
    const result = await shareImage(photoImage.src, photoFilename('ganadi-bench-photo_'), 'ゴンニョンイが撮った写真');
    if (result === 'failed') showToast('共有できませんでした。PNGで保存できます');
  }

  function takeScenePhoto() {
    if (graphics.isContextLost()) {
      showToast('写真を保存できませんでした');
      return;
    }
    playSfx('shutter');
    renderPipeline();
    savePhoto('ganadi-photo_', canvas.toDataURL('image/png'));
  }

  function saveResidentPhoto() {
    if (!photoPreview?.open) return;
    savePhoto('ganadi-bench-photo_', photoImage.src);
    photoPreview.close();
  }

  function captureBenchPhoto() {
    if (graphics.isContextLost()) {
      showToast('写真を表示できませんでした');
      return;
    }
    playSfx('shutter');
    const wasVisible = plaza.resident.visible;
    plaza.resident.visible = false;
    try {
      renderPipeline(benchPhoto.view(camera.aspect));
      photoImage.src = canvas.toDataURL('image/png');
    } finally {
      plaza.resident.visible = wasVisible;
    }
    releaseHeldControls();
    photoPreview.showModal();
    stamp('photo');
  }

  function setQuadMode(enabled, notify = true) {
    player.quadMode = enabled;
    document.getElementById('btnStyleBiped').classList.toggle('active', !enabled);
    document.getElementById('btnStyleBiped').classList.toggle('bg-white', enabled);
    document.getElementById('btnStyleQuad').classList.toggle('active', enabled);
    document.getElementById('btnStyleQuad').classList.toggle('bg-white', !enabled);

    const padQuadBtn = document.getElementById('btnPadQuad');
    padQuadBtn.classList.toggle('active-quad', enabled);
    document.getElementById('padQuadIcon').textContent = enabled ? '🐾' : '🚶';
    document.getElementById('padQuadText').textContent = enabled ? '4足' : '2足';

    updateStatus();
    if (notify) {
      playSfx('emote');
      showToast(enabled ? '🐾 4足歩き' : '🚶 2足立ち');
    }
  }

  function selectCharacter(id) {
    const next = players[id];
    if (!next || next === player) return;
    cancelPlazaInteraction();
    next.pos.copy(player.pos);
    next.vel.copy(player.vel);
    next.yaw = player.yaw;
    next.onGround = player.onGround;
    playEffects.release(player);
    player.setActivity(null);
    player.umbrellaShare = null;
    player.setVisible(false);
    player = next;
    player.setActivity(null);
    player.fidgetsEnabled = appState.mode === 'world';
    player.setStyle(appState.styleMode);
    player.setWireframe(appState.wireframeOn);
    player.updateAnimation(0, Math.hypot(player.vel.x, player.vel.z), false, appState.mode === 'studio');
    frameStudioForm(player.renderPose);
    player.setVisible(true);
    setBubble(null);
    if (companion) createCompanion(companion.pos.clone());
    characterButtons.forEach((btn) => {
      const active = btn.dataset.character === id;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    setQuadMode(player.quadMode, false);
    buildEmoteControls();
    syncPlazaAction();
    remember({ character: id });
  }

  function triggerJump() {
    if (appState.mode !== 'world') return;
    if (benchClimb.active) {
      benchClimb.dismount();
      return;
    }
    // ぶらんこでは飛びおりる。箱からはぴょんと出る。ほかの遊びはやめる。
    if (plays.active || plays.shaking) {
      plays.jump(player, companion);
      return;
    }
    cancelCheekNuzzle();
    cancelSnackTime();
    cancelBenchPhoto();
    sharedNap.reset();
    idleExchange.reset();
    if (player.onGround) {
      player.vel.y = 7.8;
      player.onGround = false;
      playSfx('jump');
    }
  }

  function createCompanion(position) {
    dismissCompanion();
    const character = player.isGonyani ? CHARACTERS.ganadi : CHARACTERS.gonyani;
    companion = new StudioCharacter(character, characterAssets[character.id], worldScene, charScene, false, appState.styleMode);
    companion.evening = appState.evening && !appState.night;
    companion.night = appState.night;
    companion.snow = appState.snow;
    companion.rain = appState.rain;
    companion.pos.copy(position);
    companion.yaw = appState.yawDeg * RAD;
    companion.fidgetsEnabled = appState.mode === 'world';
    companion.setVisible(appState.mode === 'world');
    companion.updateAnimation(0, 0, false, false);
    companionButton.setAttribute('aria-pressed', 'true');
    updateStatus();
  }

  function dismissCompanion() {
    if (!companion) return;
    cancelCheekNuzzle();
    cancelSnackTime();
    cancelBenchPhoto();
    sharedNap.reset();
    waryStep.reset();
    idleExchange.reset();
    if (benchClimb.hasRider(companion)) cancelBenchClimb();
    plays.cancel(player, companion);
    playEffects.release(companion);
    companion.dispose(worldScene, charScene);
    companion = null;
    companionBeat = null;
    if (plazaReply?.speaker === 'companion') setPlazaReply(null);
    companionButton.setAttribute('aria-pressed', 'false');
    updateStatus();
  }

  function queueCompanionReply(emoteId) {
    if (companionBeat) companion.setEmote('normal');
    companionBeat = null;
    if (plazaReply?.speaker === 'companion') setPlazaReply(null);
    const reply = player.isGonyani
      ? ({ stare: 'du', wary: 'hug' })[emoteId]
      : ({ happy: 'stare', hug: 'stare' })[emoteId];
    if (reply) companionBeat = { emote: reply, wait: .65, remaining: 2.8 };
  }

  // いっしょにおひるねする場所。横になると体が横に広がるので、少し間をあける。
  function napSpot() {
    if (!companion.napSpot) {
      const away = companion.pos.clone().sub(player.pos).setY(0);
      const apart = away.length();
      if (apart < 1e-2) away.set(1, 0, 0);
      companion.napSpot = player.pos.clone().addScaledVector(away.normalize(), Math.max(NAP_GAP, Math.min(apart, 2.6)));
      resolveGroundContact(companion.napSpot, world.obstacles);
    }
    return companion.napSpot;
  }

  function companionSpot(target) {
    if (plazaState.focus?.companion) return target.copy(plazaState.focus.companion);
    if (companion?.napPending) return target.copy(napSpot());
    // 相方が自分から箱やほりほりへ向かうときは、そこへ歩いていく。
    const goal = habitPlay.companionGoal;
    if (goal) return target.copy(goal);
    const angle = appState.yawDeg * RAD;
    const edge = WORLD_HALF - 1.25;
    // 頭どうしがぶつからない間（HEAD_GAP）より少し外に立つ。
    const dx = -Math.cos(angle) * 1.82;
    const dz = Math.sin(angle) * 1.82;
    const side = Math.abs(player.pos.x + dx) > edge || Math.abs(player.pos.z + dz) > edge ? -1 : 1;
    return target.set(
      clamp(player.pos.x + dx * side, -edge, edge),
      0,
      clamp(player.pos.z + dz * side, -edge, edge)
    );
  }

  function fitCompanionView() {
    if (plazaState.focus || camera.aspect >= 1) return;
    const horizontalSpan = 2 * Math.tan(camera.fov * RAD / 2) * camera.aspect;
    appState.distance = clamp(Math.max(appState.distance, 3.85 / horizontalSpan), 4, MAX_CAMERA_DISTANCE);
  }

  function visitPlazaSpot(spot) {
    if (appState.mode !== 'world') return;
    cancelPlazaInteraction();
    releaseHeldControls();
    const bench = spot === 'bench';
    const place = bench ? plaza.bench.position : plaza.snackTable.position;
    const benchPosition = plaza.bench.position;
    const playerSide = player.isGonyani ? 1 : -1;
    player.pos.set(place.x + (bench ? playerSide * 1.7 : 1.42), 0, place.z + (bench ? 2.52 : .88));
    player.vel.set(0, 0, 0);
    player.onGround = true;
    player.yaw = bench ? -.18 : .28;
    appState.yawDeg = bench ? 10 : 0;
    appState.pitchDeg = bench ? 12 : 16;
    appState.targetYawDeg = appState.targetPitchDeg = null;
    appState.autoRotate = false;
    document.getElementById('chkAutoRot').checked = false;
    plazaState.focus = bench ? {
      point: new THREE.Vector3(place.x + playerSide * .25, 0, place.z + 1.4),
      companion: new THREE.Vector3(place.x - playerSide * 1.72, 0, place.z + 2.25),
      width: 5.9, height: 5.4, centerY: 2.95,
    } : {
      point: new THREE.Vector3((benchPosition.x + place.x) / 2 + .43, 0, (benchPosition.z + place.z) / 2 + .65),
      companion: new THREE.Vector3(place.x - 1.21, 0, place.z + .80),
      width: 8.5, height: 5.5, centerY: 2.85,
    };
    framePlazaFocus();
    if (companion) {
      companionSpot(companion.pos);
      companion.vel.set(0, 0, 0);
      companion.onGround = true;
    }
    syncPlazaAction();
  }

  function startBenchClimb() {
    cancelSnackTime();
    idleExchange.reset();
    releaseHeldControls();
    setBubble(null);
    setPlazaReply(null);
    if (companion) {
      if (companionBeat) companion.setEmote('normal');
      companionBeat = null;
    }
    benchClimb.start(player, companion);
    stamp('climb');
    const { x, z } = plaza.bench.position;
    plazaState.focus = {
      point: new THREE.Vector3(x + .10, 0, z + .5),
      companion: new THREE.Vector3(x + 1.94, 0, z + 2.5),
      width: 3.9, height: 6.04, centerY: 5.22,
    };
    appState.yawDeg = 12;
    appState.pitchDeg = 10;
    framePlazaFocus();
    appState.targetYawDeg = appState.targetPitchDeg = null;
    appState.autoRotate = false;
    document.getElementById('chkAutoRot').checked = false;
    updateEmoteUI();
    playSfx('jump');
  }

  function framePlazaFocus() {
    const focus = plazaState.focus;
    appState.minPitchDeg = focus.minPitch;
    // distance を決めた見せ方（夜空を見上げるなど）は、その距離のまま。
    if (focus.distance) {
      appState.distance = focus.distance;
      return;
    }
    // Leave room above and below the framed area for the plaza controls.
    const height = graphics.height;
    const top = Math.min(108, height * .25);
    const bottom = Math.min(viewportWrap.classList.contains('with-pad') ? 231 : 105, height * .42);
    const visibleHeight = height - top - bottom;
    const viewHeight = Math.max(focus.height * height / visibleHeight, focus.width / camera.aspect);
    const verticalSpan = 2 * Math.tan(camera.fov * RAD / 2);
    appState.distance = clamp(viewHeight / verticalSpan, 4, MAX_CAMERA_DISTANCE);
    focus.point.y = focus.centerY + (top - bottom) / (2 * height) * appState.distance * verticalSpan;
  }

  function cancelBenchClimb() {
    if (!benchClimb.active) return;
    benchClimb.cancel();
    plazaState.focus = null;
    updateEmoteUI();
  }

  function startCheekNuzzle() {
    cancelSnackTime();
    idleExchange.reset();
    releaseHeldControls();
    setBubble(null);
    setPlazaReply(null);
    if (companionBeat) companion.setEmote('normal');
    companionBeat = null;
    const { yaw, center } = cheekNuzzle.start(player, companion, appState.yawDeg * RAD);
    stamp('cheek');
    plazaState.focus = {
      point: center, companion: companion.pos.clone(), width: 4.05, height: 2.75, centerY: 1.14,
    };
    framePlazaFocus();
    appState.targetYawDeg = (yaw / RAD + 360) % 360;
    appState.targetPitchDeg = 12;
    appState.autoRotate = false;
    document.getElementById('chkAutoRot').checked = false;
    updateEmoteUI();
    playSfx('emote');
  }

  function finishCheekNuzzle() {
    plazaState.focus = null;
    if (player.isGonyani) setBubble(null);
    else if (plazaReply?.speaker === 'companion') setPlazaReply(null);
    updateEmoteUI();
  }

  function cancelCheekNuzzle() {
    if (!cheekNuzzle.active) return;
    cheekNuzzle.cancel();
    finishCheekNuzzle();
  }

  function startBenchPhoto() {
    visitPlazaSpot('bench');
    if (!companion) createCompanion(plazaState.focus.companion);
    if (companionBeat) companion.setEmote('normal');
    companionBeat = null;
    setBubble(null);
    setPlazaReply(null);
    benchPhoto.start(player, companion);
    plazaState.focus.point.z = plaza.bench.position.z + 2.55;
    plazaState.focus.centerY = 2.75;
    plazaState.focus.companion.copy(companion.pos);
    framePlazaFocus();
    syncPlazaAction();
  }

  function cancelBenchPhoto() {
    if (!benchPhoto.active) return;
    benchPhoto.stop();
    plazaState.focus = null;
  }

  function cancelPlazaInteraction() {
    plays.cancel(player, companion);
    cancelBenchClimb();
    cancelCheekNuzzle();
    cancelSnackTime();
    cancelBenchPhoto();
    sharedNap.reset();
    waryStep.reset();
    idleExchange.reset();
  }

  function setSnackStage(stage) {
    plazaState.snack = stage;
    const served = stage === 2;
    plaza.center.dish.visible = !served;
    plaza.center.topping.visible = stage >= 1;
    plaza.left.visible = plaza.right.visible = plaza.residentSnack.visible = served;
    if (stage === 0) {
      for (const food of Object.values(plaza.snackFood)) food.visible = true;
    }
    syncPlazaAction();
  }

  function getPlazaAction() {
    if (appState.mode !== 'world' || cheekNuzzle.active || benchPhoto.active) return null;
    if (plays.active || plays.shaking) return plays.action(player, companion) ? 'meadow' : null;
    if (benchClimb.active) return benchClimb.seated ? 'dismount' : null;
    const table = plaza.snackTable.position;
    const snackDistance = Math.hypot(player.pos.x - table.x, player.pos.z - table.z);
    const benchDistance = benchClimb.distanceToResident(player);
    const canClimb = companion
      ? companion.onGround && benchClimb.distanceToResident(companion) <= BENCH_REACH + 2
      : !player.isGonyani;
    if (canClimb && player.onGround && benchDistance <= BENCH_REACH
      && (snackDistance > 1.95 || benchDistance < snackDistance)) return 'climb';
    // 雪玉とおやつ台が並んだときは、手前にある方を選べるようにする。
    const { pos: ballPos, radius: ballRadius } = world.ballState;
    const snowball = player.onGround && world.snowballReady(player.pos)
      ? Math.hypot(player.pos.x - ballPos.x, player.pos.z - ballPos.z) - ballRadius : Infinity;
    if (snackDistance <= 1.95 && snackDistance - .9 <= snowball) return 'snack';
    // 広場の前の看板を調べると、かくれんぼが始まる。
    const sign = world.signboard;
    if (player.onGround && Math.hypot(player.pos.x - sign.x, player.pos.z - sign.z) < 1.7) return 'napHunt';
    if (snowball < Infinity) return 'snowman';
    // 井戸・果樹園・テント・ぶらんこ・桟橋・箱・たき火などでは、その場所の遊びを先に出す。
    if (plays.action(player, companion)) return 'meadow';
    return !companion?.sharedNap && !companion?.waryStep && !plays.holdsCompanion
      && cheekNuzzle.canStart(player, companion) ? 'cheek' : null;
  }

  function syncPlazaAction() {
    viewportWrap.classList.toggle('bench-perch', benchClimb.active);
    const action = getPlazaAction();
    const labels = {
      climb: 'のぼる', dismount: 'おりる',
      snack: snackActions[plazaState.snack], cheek: 'ほっぺを寄せる', snowman: '⛄ 雪だるまにする',
      napHunt: '🔎 かくれんぼをする',
    };
    const meadow = action === 'meadow' ? plays.action(player, companion) : null;
    const label = meadow ? meadow.label : (labels[action] || '');
    // つりの間は、ふつうの決定ボタンの代わりに、右下のつりの丸いボタンを使う（文字は決定ボタンにも入れておく）。
    const fishing = meadow && meadowPlay.id === 'fish' ? meadow : null;
    syncFishControl(fishing);
    plazaActionButton.classList.toggle('hidden', !action || Boolean(fishing));
    plazaActionButton.classList.toggle('urgent', Boolean(meadow?.urgent));
    plazaActionButton.classList.toggle('holding', Boolean(meadow?.hold) && actionHeld());
    // 長押しで遊んでいる間（つり・流れ星）は、スマホの表情バーを閉じてボタンを見せる。
    if (meadow?.hold && !mobileEmoteBarEl.hidden) menus.closePopovers();
    if (plazaActionButton.textContent !== label) plazaActionButton.textContent = label;
  }

  // アクションボタン（またはEキー）を押しているか。長押しで遊ぶ操作に使う。
  let actionPointer = null;
  let actionClickSuppressed = false;
  // 押した瞬間を、次のフレームまで覚えておく（ごく短いタップでも取りこぼさない）。
  let actionPressed = false;
  const takeActionPress = () => {
    const pressed = actionPressed;
    actionPressed = false;
    return pressed;
  };
  const actionHeld = () => actionPointer !== null || Boolean(appState.keys.KeyE);
  // 左右の入力（つりで投げる向きを変える）と、移動の強さ（つりをやめる）。
  function steerInput() {
    const k = appState.keys;
    const x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    const keyPush = x || k.KeyW || k.KeyS || k.ArrowUp || k.ArrowDown ? 1 : 0;
    const joy = appState.joy.mag > .12 ? appState.joy : null;
    return {
      steer: x || (joy ? clamp(joy.x / (Math.hypot(joy.x, joy.y) || 1), -1, 1) * Math.min(1, joy.mag / .6) : 0),
      push: keyPush || (joy ? joy.mag : 0),
    };
  }
  function holdActionShown() {
    return getPlazaAction() === 'meadow' && Boolean(plays.action(player, companion)?.hold);
  }

  function usePlazaAction() {
    if (holdActionShown()) {
      actionPressed = true;
      return;
    }
    const action = getPlazaAction();
    if (action === 'climb') startBenchClimb();
    else if (action === 'dismount') benchClimb.dismount();
    else if (action === 'snack') serveSnack();
    else if (action === 'cheek') startCheekNuzzle();
    else if (action === 'snowman') buildSnowman();
    else if (action === 'napHunt') napHunt.start();
    else if (action === 'meadow') plays.use(player, companion);
    syncPlazaAction();
  }

  function buildSnowman() {
    cancelPlazaInteraction();
    world.buildSnowman(appState.yawDeg * RAD);
    stamp('snowman');
    playSfx('snowman');
    showToast('⛄ ゆきガナディができた');
    setBubble(player.isGonyani ? '…' : 'るん るん', 2.2);
    if (companion) {
      if (companionBeat) companion.setEmote('normal');
      if (plazaReply?.speaker === 'companion') setPlazaReply(null);
      companionBeat = { emote: companion.isGonyani ? 'stare' : 'happy', wait: .7, remaining: 2.6 };
    }
  }

  function serveSnack() {
    const stage = (plazaState.snack + 1) % 3;
    if (stage === 0) {
      cancelSnackTime();
      if (plazaReply?.speaker === 'resident') setPlazaReply(null);
    }
    setSnackStage(stage);
    if (stage === 0) return;
    const table = plaza.snackTable.position;
    spawnRiceSparkles(table);
    if (stage === 1) {
      playSfx('eat');
      return;
    }

    visitPlazaSpot('snack');
    if (!companion) createCompanion(plazaState.focus.companion);
    if (companionBeat) companion.setEmote('normal');
    companionBeat = null;
    stamp('snack');
    player.yaw = -.36;
    companion.yaw = .36;
    setBubble(null);
    setPlazaReply(null);
    snackTime.start(player, companion);
  }

  function handleSnackBite(role, actor) {
    playSfx('eat');
    if (role === 'ganadi') {
      if (actor === player) setBubble('もぐ もぐ', 1.25);
      else setPlazaReply('companion', 'もぐ もぐ', 1.25);
    } else if (role === 'resident') {
      setPlazaReply('resident', '…ありがとう', 1.9);
    }
  }

  function cancelSnackTime() {
    if (!snackTime.active) return;
    snackTime.stop();
    setBubble(null);
    setPlazaReply(null);
  }

  function spawnCrowd(num = 5) {
    const { character } = player;
    const funEmotes = player.isGonyani
      ? ['normal', 'stare', 'wary']
      : ['normal', 'happy', 'hug', 'du', 'fierce', 'angel', 'devil', 'rose'];
    for (let i = 0; i < num; i++) {
      const npc = new StudioCharacter(character, characterAssets[character.id], worldScene, charScene, false, appState.styleMode);
      npc.evening = appState.evening && !appState.night;
      npc.night = appState.night;
      npc.snow = appState.snow;
      npc.rain = appState.rain;
      const ang = Math.random() * Math.PI * 2;
      const dist = 2.0 + Math.random() * 5.2;
      npc.pos.set(
        clamp(player.pos.x + Math.cos(ang) * dist, -WORLD_HALF + 1.5, WORLD_HALF - 1.5),
        0.5 + Math.random() * 0.9,
        clamp(player.pos.z + Math.sin(ang) * dist, -WORLD_HALF + 1.5, WORLD_HALF - 1.5)
      );
      npc.onGround = false;
      npc.yaw = Math.random() * Math.PI * 2;
      npc.quadMode = Math.random() < 0.35;
      npc.quadBlend = npc.quadMode ? 1 : 0;
      npc.setEmote(funEmotes[Math.floor(Math.random() * funEmotes.length)]);
      npc.aiMode = Math.random() < 0.58 ? 'chaseBall' : 'wander';
      npc.setVisible(appState.mode === 'world');
      crowd.push(npc);
    }
    playSfx('spawn');
    updateStatus();
    showToast(`✨ ${character.label}が ${num}体 追加されました`);
  }

  function clearCrowd() {
    if (crowd.length === 0) return;
    crowd.forEach((npc) => npc.dispose(worldScene, charScene));
    crowd.length = 0;
    updateStatus();
    showToast('🧹 追加したキャラクターをクリアしました');
  }

  // Build BOTH Desktop/Drawer Emote Grid & Mobile Horizontal Emote Pill Strip
  const emoteGrid = document.getElementById('emoteGrid');
  const mobileEmoteStrip = document.getElementById('mobileEmoteStrip');
  const characterButtons = document.querySelectorAll('#characterPicker [data-character]');
  characterButtons.forEach((btn) => btn.addEventListener('click', () => selectCharacter(btn.dataset.character)));

  function buildEmoteControls() {
    emoteGrid.replaceChildren();
    mobileEmoteStrip.replaceChildren();
    formMenuEl.replaceChildren();
    setFormMenu(false);
    mobileEmoteBarEl.scrollLeft = 0;
    document.getElementById('emoteKeyHint').textContent = player.isGonyani ? '1–5' : '1–0';
    player.emotes.forEach((em) => {
      if (em.form || em.id === 'normal' || em.id === 'sleep') {
        const option = document.createElement('button');
        option.type = 'button';
        option.dataset.emote = em.id;
        option.className = 'form-option character-btn rounded-xl px-2.5 py-1 text-xs font-extrabold';
        option.textContent = `${em.icon} ${em.label}`;
        option.addEventListener('click', () => {
          triggerEmote(em.id);
          setFormMenu(false);
          formsButton.focus({ preventScroll: true });
        });
        formMenuEl.appendChild(option);
      }
      if (em.form) return;
      const btn = document.createElement('button');
      btn.dataset.emote = em.id;
      btn.className = 'emote-btn pixel-btn bg-white hover:bg-pink-50 rounded-xl px-2 py-1.5 text-[11px] font-extrabold flex items-center justify-between gap-1 text-left';
      const keyHtml = em.key ? `<span class="mono text-[9px] opacity-55">[${em.key}]</span>` : '';
      btn.innerHTML = `<span class="truncate flex items-center gap-1"><span>${em.icon}</span><span class="truncate">${em.label}</span></span>${keyHtml}`;
      btn.addEventListener('click', () => triggerEmote(em.id));
      emoteGrid.appendChild(btn);

      const pill = document.createElement('button');
      pill.dataset.emote = em.id;
      pill.className = 'emote-pill';
      pill.innerHTML = `<span>${em.icon}</span><span>${em.label}</span>`;
      pill.addEventListener('click', () => {
        triggerEmote(em.id);
      });
      mobileEmoteStrip.appendChild(pill);
    });
    updateEmoteUI();
  }

  function updateEmoteUI() {
    document.querySelectorAll('.emote-btn').forEach((btn) => {
      const act = btn.dataset.emote === player.activeEmote;
      btn.classList.toggle('active', act);
      btn.classList.toggle('bg-white', !act);
    });
    document.querySelectorAll('.emote-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.emote === player.activeEmote);
    });
    formMenuEl.querySelectorAll('button').forEach((option) => {
      const active = option.dataset.emote === player.activeEmote;
      option.classList.toggle('active', active);
      option.setAttribute('aria-pressed', String(active));
    });
  }

  buildEmoteControls();

  function switchMode(mode) {
    cancelPlazaInteraction();
    appState.mode = mode;
    appState.targetYawDeg = null;
    appState.targetPitchDeg = null;
    appState.studioFormZoom = null;
    releaseHeldControls();
    plazaState.focus = null;
    plazaState.attention = 0;
    companionBeat = null;
    companion?.setEmote('normal');
    setBubble(null);
    setPlazaReply(null);
    setFormMenu(false);
    const isWorld = mode === 'world';
    for (const actor of [player, companion]) if (actor) actor.fidgetsEnabled = isWorld;
    const residentTakesPhoto = isWorld && canPreviewPhoto;
    scenePhotoButton.textContent = residentTakesPhoto ? '📸 撮影' : '📷 写真';
    scenePhotoButton.title = residentTakesPhoto ? 'ゴンニョンイに撮ってもらう' : '今の画面を背景ごとPNGで保存';
    viewportWrap.classList.toggle('world-mode', isWorld);
    world.setMode(mode);
    applyDaylight(true);
    setRainSound(isWorld && appState.rain);
    syncAudioScene();
    footprints.setVisible(isWorld);
    crowd.forEach((npc) => npc.setVisible(isWorld));
    companion?.setVisible(isWorld);

    const isPortrait = graphics.width < graphics.height;
    if (!isWorld) {
      player.pos.set(0, 0, 0);
      player.vel.set(0, 0, 0);
      player.yaw = 0;
      player.onGround = true;
      appState.distance = isPortrait ? 7.6 : 6.2;
      appState.pitchDeg = 12;
      appState.yawDeg = 28;
      refreshPlayerPose();
      frameStudioForm(player.renderPose);
    } else {
      appState.distance = isPortrait ? 11.2 : 10.0;
      appState.pitchDeg = 22;
      if (companion) fitCompanionView();
    }

    document.getElementById('crowdPanel').classList.toggle('hidden', !isWorld);
    menus.setWorld(isWorld);
    syncPlazaAction();
    document.getElementById('worldKeyHints').classList.toggle('hidden', !isWorld);
    document.getElementById('studioHintText').classList.toggle('hidden', isWorld);

    const bW = document.getElementById('btnModeWorld');
    const bS = document.getElementById('btnModeStudio');
    bW.className = `px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors ${isWorld ? 'bg-[#222532] text-white' : 'text-[#222532] hover:bg-slate-200/70'}`;
    bS.className = `px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors ${!isWorld ? 'bg-[#222532] text-white' : 'text-[#222532] hover:bg-slate-200/70'}`;

    syncVirtualPadVisibility();
    syncCameraSliders(true);
    updateStatus();
  }

  // Top HUD & Drawer Wiring
  document.getElementById('btnModeWorld').addEventListener('click', () => switchMode('world'));
  document.getElementById('btnModeStudio').addEventListener('click', () => switchMode('studio'));

  document.querySelectorAll('.style-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      playSfx('ui');
      setModelStyle(btn.dataset.style, true);
      remember({ style: btn.dataset.style });
    });
  });
  document.getElementById('chkFlatShade').addEventListener('change', (e) => {
    appState.flatShading = e.target.checked;
    globalRenderUniforms.uFlatMix.value = appState.flatShading ? 1.0 : 0.0;
  });
  document.getElementById('chkWireframe').addEventListener('change', (e) => {
    appState.wireframeOn = e.target.checked;
    player.setWireframe(appState.wireframeOn);
  });

  document.getElementById('btnSpawn5').addEventListener('click', () => spawnCrowd(5));
  document.getElementById('btnClearCrowd').addEventListener('click', clearCrowd);
  companionButton.addEventListener('click', () => {
    if (appState.mode !== 'world') return;
    if (companion) {
      dismissCompanion();
    } else {
      createCompanion(companionSpot(new THREE.Vector3()));
      fitCompanionView();
    }
    remember({ companion: Boolean(companion) });
    syncPlazaAction();
  });
  // 時間と天気を手動で決める（設定の中）。決めたら自然に変わるのは止める。
  document.getElementById('chkTimeFlows')?.addEventListener('change', (e) => setTimeFlows(e.target.checked));
  for (const button of document.querySelectorAll('[data-time]')) {
    button.addEventListener('click', () => {
      setTimeFlows(false);
      setTimeOfDay(button.dataset.time);
    });
  }
  document.getElementById('btnNotebook')?.addEventListener('click', () => {
    releaseHeldControls();
    playSfx('page');
    notebook.open();
  });
  function allActors() {
    return [...Object.values(players), companion, ...crowd].filter(Boolean);
  }

  let napHuntPlaying = false;
  function syncAudioScene() {
    setAudioScene({
      mode: appState.mode,
      evening: appState.evening,
      night: appState.night,
      snow: appState.snow,
      rain: appState.rain,
      napHunt: napHuntPlaying,
      styleMode: appState.styleMode,
    });
  }

  // ---- 一日の時間の流れ ----
  // 昼→夕方→夜→明け方→昼…と、広場にいる間ゆっくり進む。テントで寝ると次の時間帯へ。
  let clock = PHASE_CLOCK.day;
  let timeFlows = true;
  let lastDaylight = null;
  let lastPhaseId = null;
  let clockSaved = 0;
  let weatherTimer = between(WEATHER.firstCheck);
  function applyDaylight(force = false) {
    const light = daylightAt(clock);
    if (!force && lastDaylight && Math.abs(light.evening - lastDaylight.evening) < .003 && Math.abs(light.night - lastDaylight.night) < .003) return;
    lastDaylight = light;
    const isWorld = appState.mode === 'world';
    world.setDaylight(light.evening, light.night);
    graphics.setDaylight(isWorld ? light.evening : 0, isWorld ? light.night : 0);
    const late = light.evening > .5 || light.night > .4;
    const dark = light.night > .5;
    // 時間帯（昼・夕方・夜・明け方）が変わったら、設定のボタンもそろえる。
    const phaseId = phaseAt(clock).id;
    if (phaseId !== lastPhaseId) {
      lastPhaseId = phaseId;
      syncTimeButtons();
    }
    if (force || late !== appState.evening || dark !== appState.night) {
      appState.evening = late;
      appState.night = dark;
      eveningButton?.setAttribute('aria-pressed', String(late && !dark));
      for (const actor of allActors()) {
        actor.evening = late && !dark;
        actor.night = dark;
      }
      syncTimeButtons();
      syncAudioScene();
    }
  }
  function setClock(value) {
    clock = ((value % DAY_LENGTH) + DAY_LENGTH) % DAY_LENGTH;
    applyDaylight(true);
    remember({ clock: Math.round(clock) });
  }
  // 手動で決めるとき（設定・テスト用）。
  function setEvening(evening) {
    setClock(evening ? PHASE_CLOCK.evening : PHASE_CLOCK.day);
  }
  function setTimeOfDay(id) {
    setClock(PHASE_CLOCK[id] ?? PHASE_CLOCK.day);
  }
  // テントでひと眠り：次の時間帯へ。起きたら天気が変わっていることもある（雪は寝ているあいだにだけ変わる）。
  // 変わりやすさは weather.js にまとめてある。
  function advanceTime() {
    const next = afterNap(clock);
    setClock(PHASE_CLOCK[next]);
    if (timeFlows) {
      const weather = weatherAfterNap(appState, next);
      if (weather.snow !== appState.snow) setSnow(weather.snow);
      if (weather.rain !== appState.rain) setRain(weather.rain);
      weatherTimer = weather.wait;
    }
    return next;
  }
  // 広場にいる間、時間を進める。雨はときどき（にわか雨が）降りだして、しばらくするとやむ。
  function updateDaytime(dt) {
    if (appState.mode !== 'world' || napHunt.active) return;
    if (timeFlows) {
      clock = (clock + dt) % DAY_LENGTH;
      clockSaved += dt;
      if (clockSaved > 15) {
        clockSaved = 0;
        // 最後に遊んでいた時刻も残す（しばらくあけて戻ったとき、天気を変えるため）。
        remember({ clock: Math.round(clock), lastSeen: Date.now() });
      }
      weatherTimer -= dt;
      if (weatherTimer <= 0) {
        const shower = nextShower(appState);
        weatherTimer = shower.wait;
        if (shower.rain !== appState.rain) setRain(shower.rain, true);
      }
    }
    applyDaylight();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && timeFlows) remember({ lastSeen: Date.now() }); });
  function setTimeFlows(on) {
    timeFlows = on;
    const box = document.getElementById('chkTimeFlows');
    if (box) box.checked = on;
    remember({ timeFlows: on });
  }
  function syncTimeButtons() {
    const id = phaseAt(clock).id;
    for (const button of document.querySelectorAll('[data-time]')) button.setAttribute('aria-pressed', String(button.dataset.time === id));
  }

  function setSnow(snow, notify = false) {
    // 雪と雨はいっしょにはふらない（雪に変わるときは、にじも出ない）。
    if (snow && appState.rain) setRain(false, false, true);
    appState.snow = snow;
    snowButton?.setAttribute('aria-pressed', String(snow));
    // 池が凍るので、つりはやめる。
    if (meadowPlay.id === 'fish') meadowPlay.cancel(player, companion);
    world.setWeather({ snow });
    footprints.setSnow(snow);
    for (const actor of allActors()) actor.snow = snow;
    remember({ snow });
    syncAudioScene();
    syncPlazaAction();
    if (notify) showToast(snow ? '❄️ 雪がふってきた。雪玉を転がそう' : '☀️ 雪がやんだ');
  }

  function setRain(rain, notify = false, toSnow = false) {
    if (rain && appState.snow) setSnow(false);
    appState.rain = rain;
    rainButton?.setAttribute('aria-pressed', String(rain));
    world.setWeather({ rain });
    rainPlay.setRain(rain, { quiet: toSnow });
    for (const actor of allActors()) actor.rain = rain;
    setRainSound(rain && appState.mode === 'world');
    remember({ rain });
    syncAudioScene();
    syncPlazaAction();
    if (notify) showToast(rain ? '☔ 雨がふってきた。水たまりができるよ' : '🌤 雨がやんだ');
  }

  eveningButton?.addEventListener('click', () => setEvening(!appState.evening));
  snowButton?.addEventListener('click', () => { setTimeFlows(false); setSnow(!appState.snow, true); });
  rainButton?.addEventListener('click', () => { setTimeFlows(false); setRain(!appState.rain, true); });
  // 決定ボタンと、つりの丸いボタン。どちらも、押している間（長押し）とタップを同じように扱う。
  function bindActionButton(button) {
    button.addEventListener('click', () => {
      // 長押しの遊び（つりで投げる・巻く）は、押している間の状態で動かす。離したときのクリックは使わない。
      if (actionClickSuppressed) {
        actionClickSuppressed = false;
        return;
      }
      usePlazaAction();
    });
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      // 長押しの遊びの間は、スマホの長押しメニューや文字選択を出さない。
      if (holdActionShown()) e.preventDefault();
      actionPointer = e.pointerId;
      actionClickSuppressed = holdActionShown();
      if (actionClickSuppressed) actionPressed = true;
      try { button.setPointerCapture(e.pointerId); } catch (_) { /* 押している間だけ見る */ }
    });
    const releaseActionPointer = (e) => { if (e.pointerId === actionPointer) actionPointer = null; };
    button.addEventListener('pointerup', releaseActionPointer);
    button.addEventListener('pointercancel', releaseActionPointer);
    button.addEventListener('lostpointercapture', releaseActionPointer);
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindActionButton(plazaActionButton);
  if (fishButton) bindActionButton(fishButton);
  // つりをやめる（歩き出したときと同じ）。やりとりの最中は、ボタンを出さない。
  fishQuitButton?.addEventListener('click', () => {
    if (meadowPlay.id !== 'fish' || !meadowPlay.fishing.canStop()) return;
    actionPointer = null;
    meadowPlay.cancel(player, companion);
    syncPlazaAction();
  });
  const forgetActionPress = () => {
    actionPointer = null;
    actionPressed = false;
    actionClickSuppressed = false;
  };
  window.addEventListener('blur', forgetActionPress);
  document.addEventListener('visibilitychange', () => { if (document.hidden) forgetActionPress(); });
  document.getElementById('btnPet').addEventListener('click', () => petActor(player));
  scenePhotoButton.addEventListener('click', () => {
    if (appState.mode === 'world' && canPreviewPhoto) startBenchPhoto();
    else takeScenePhoto();
  });
  document.getElementById('btnSaveBenchPhoto')?.addEventListener('click', saveResidentPhoto);
  sharePhotoButton?.addEventListener('click', shareResidentPhoto);
  photoPreview?.addEventListener('close', () => {
    if (!photoPreview.open) photoImage?.removeAttribute('src');
  });
  document.getElementById('btnStyleBiped').addEventListener('click', () => setQuadMode(false));
  document.getElementById('btnStyleQuad').addEventListener('click', () => setQuadMode(true));

  function showSoundState(soundEnabled) {
    const btn = document.getElementById('btnSoundDrawer');
    if (!btn) return;
    btn.textContent = soundEnabled ? '🔊' : '🔇';
    btn.setAttribute('aria-pressed', String(soundEnabled));
  }

  function toggleSound() {
    const soundEnabled = toggleAudio();
    showSoundState(soundEnabled);
    remember({ sound: soundEnabled });
    showToast(soundEnabled ? '🔊 効果音 ON' : '🔇 効果音 OFF');
  }
  document.getElementById('btnSoundDrawer').addEventListener('click', toggleSound);

  function showBgmState(bgmEnabled) {
    for (const id of ['btnBgmQuick', 'btnBgmDrawer']) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      btn.textContent = bgmEnabled ? '🎵' : '🔕';
      btn.setAttribute('aria-pressed', String(bgmEnabled));
      btn.classList.toggle('opacity-60', !bgmEnabled);
    }
  }

  function toggleBgmSetting() {
    const bgmEnabled = toggleBgm();
    showBgmState(bgmEnabled);
    remember({ bgm: bgmEnabled });
    showToast(bgmEnabled ? '🎵 BGM ON' : '🔕 BGM OFF');
  }
  document.getElementById('btnBgmQuick')?.addEventListener('click', toggleBgmSetting);
  document.getElementById('btnBgmDrawer')?.addEventListener('click', toggleBgmSetting);

  document.getElementById('btnReset').addEventListener('click', () => {
    cancelPlazaInteraction();
    const isPortrait = graphics.width < graphics.height;
    appState.yawDeg = 35;
    appState.pitchDeg = appState.mode === 'world' ? 22 : 16;
    appState.distance = appState.mode === 'world' ? (isPortrait ? 11.2 : 10.0) : (isPortrait ? 7.6 : 6.2);
    appState.studioFormZoom = null;
    appState.targetYawDeg = null;
    appState.targetPitchDeg = null;
    plazaState.focus = null;
    player.pos.set(0, 0, appState.mode === 'world' ? 0.6 : 0);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.onGround = true;
    if (appState.mode === 'studio') {
      refreshPlayerPose();
      frameStudioForm(player.renderPose);
    }
    world.resetBall();
    syncCameraSliders(true);
    showToast('↺ カメラと配置をリセットしました');
  });

  // Camera Sliders
  sliderZoomEl.addEventListener('input', (e) => {
    appState.distance = clamp(parseFloat(e.target.value), 4, MAX_CAMERA_DISTANCE);
    syncCameraSliders(true);
  });
  sliderPitchEl.addEventListener('input', (e) => {
    appState.targetPitchDeg = null;
    appState.pitchDeg = clamp(parseFloat(e.target.value), 6, 68);
    syncCameraSliders(true);
  });

  // 画面の縦横比を保ちながら、短辺の描画解像度を選ぶ。
  document.querySelectorAll('.px-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pixelSize = Number(btn.dataset.px);
      graphics.setPixelSize(pixelSize);
      remember({ pixelSize });
      document.getElementById('pixelSizeLabel').textContent = pixelSize + ' px';
      document.querySelectorAll('.px-btn').forEach((b) => {
        const act = b === btn;
        b.classList.toggle('active', act);
        b.classList.toggle('bg-white', !act);
      });
      updateStatus();
    });
  });

  // ドット解像度 (Pixel Scale): 元のドット版と同じ 2x / 3x / 4x 切り替え。
  document.querySelectorAll('.scale-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const scale = Number(btn.dataset.scale);
      graphics.setDotScale(scale);
      remember({ dotScale: scale });
      document.getElementById('pixelSizeLabel').textContent = scale + 'x';
      document.querySelectorAll('.scale-btn').forEach((b) => {
        const act = b === btn;
        b.classList.toggle('active', act);
        b.classList.toggle('bg-white', !act);
      });
      updateStatus();
    });
  });

  document.getElementById('chkOutline').addEventListener('change', (e) => {
    appState.outlineOn = e.target.checked;
    graphics.setOutline(appState.outlineOn);
    remember({ outline: appState.outlineOn });
  });
  document.getElementById('chkAutoRot').addEventListener('change', (e) => {
    appState.autoRotate = e.target.checked;
  });
  chkVirtualPadEl.addEventListener('change', (e) => {
    appState.showVirtualPad = e.target.checked;
    syncVirtualPadVisibility();
    remember({ virtualPad: appState.showVirtualPad });
  });

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.autoRotate = false;
      document.getElementById('chkAutoRot').checked = false;
      appState.targetYawDeg = parseFloat(btn.dataset.yaw);
      appState.targetPitchDeg = parseFloat(btn.dataset.pitch);
    });
  });

  function refreshPlayerPose() {
    const studio = appState.mode === 'studio';
    const speed = studio ? 0 : Math.hypot(player.vel.x, player.vel.z);
    player.updateAnimation(0, speed, player.sprinting, studio, benchClimb.isSeated(player));
  }

  function finishPlayerWalkTransition() {
    player.quadBlend = Number(player.quadMode && !benchClimb.isSeated(player) && !cheekNuzzle.active);
    refreshPlayerPose();
  }

  document.getElementById('btnExportPng').addEventListener('click', () => {
    finishPlayerWalkTransition();
    const excluded = [worldPropsGroup, treeOccluders, world.ambientGroup, companion?.root, ...crowd.map((c) => c.root),
      ...allActors().map((actor) => actor.breathGroup)];
    let image;
    try {
      const { raw, width, height } = graphics.readCharacterPixels(excluded);
      image = createTransparentPng(raw, width, height, appState.outlineOn);
    } catch {
      showToast('⚠️ 透過PNGを保存できませんでした');
      return;
    }
    if (!image) {
      showToast('⚠️ キャラクターが画面内に見つかりませんでした');
      return;
    }
    const yaw = Math.round(appState.yawDeg);
    const filename = player.character.id + '_' + player.activeEmote + '_' + yaw + 'deg_transparent.png';
    downloadFile(filename, image);
    showToast('📷 透過PNGを保存しました');
  });

  document.getElementById('btnExportGlb').addEventListener('click', () => {
    finishPlayerWalkTransition();
    const model = buildCharacterGlb(player, appState.flatShading);
    if (!model) {
      showToast('⚠️ 書き出し対象のメッシュが見つかりませんでした');
      return;
    }
    const filename = player.character.id + '_' + appState.styleMode + '_' + player.activeEmote + '.glb';
    downloadFile(filename, model);
    showToast('📦 GLBを書き出しました');
  });

  const tapRaycaster = new THREE.Raycaster();
  const tapNdc = new THREE.Vector2();
  function petAtPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width;
    const y = (clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    tapNdc.set(x * 2 - 1, 1 - y * 2);
    tapRaycaster.setFromCamera(tapNdc, camera);

    if (napHunt.active) {
      napHunt.tap(tapRaycaster);
      return;
    }
    const actors = companion?.root.visible ? [player, companion] : [player];
    const owners = new Map();
    actors.forEach((actor) => {
      actor.root.traverseVisible((node) => {
        if (node.isMesh && !node.userData.isWireframe) owners.set(node, actor);
      });
    });
    const [hit] = tapRaycaster.intersectObjects([...owners.keys()]);
    if (!hit) return;
    if (appState.mode === 'world') {
      const scenery = [];
      [treeOccluders, worldPropsGroup].forEach((group) => group.traverseVisible((node) => {
        if (node.isMesh) scenery.push(node);
      }));
      const [obstruction] = tapRaycaster.intersectObjects(scenery);
      if (obstruction && obstruction.distance < hit.distance - .02) return;
    }
    petActor(owners.get(hit.object));
  }

  const { resetJoystick, releaseHeldControls } = bindControls(canvas, appState, {
    jump: triggerJump,
    toggleQuad: () => setQuadMode(!player.quadMode),
    notifyDash: (enabled) => {
      playSfx('emote');
      showToast(enabled ? '💨 ダッシュON' : '🚶 通常スピード');
    },
    stopAutoRotate: () => { if (!napHunt.active) document.getElementById('chkAutoRot').checked = false; },
    tap: petAtPoint,
    handleGlobalKey: (event) => {
      if (napHunt.active) return napHunt.handleKey(event);
      if (notebook.isOpen) return true;
      if (!photoPreview?.open) return menus.handleKey(event);
      if (event.code === 'KeyP' && !event.repeat) saveResidentPhoto();
      return true;
    },
    handleShortcut: (event) => {
      if (event.code === 'KeyF') { petActor(player); return; }
      if (event.code === 'KeyP') { takeScenePhoto(); return; }
      if (event.code === 'KeyE' && appState.mode === 'world') { usePlazaAction(); return; }
      if (event.code === 'KeyQ') { setQuadMode(!player.quadMode); return; }
      const emote = player.emotes.find((option) => option.key && option.key === event.key);
      if (emote) triggerEmote(emote.id);
    },
  });

  const napHunt = createNapHunt({
    world, graphics, canvas, appState, footprints, releaseHeldControls,
    hooks: {
      start() {
        napHuntPlaying = true;
        cancelPlazaInteraction();
        for (const actor of [player, companion]) playEffects.release(actor);
        world.setLifeVisible(false);
        friendsPlay.setVisible(false);
        syncAudioScene();
      },
      stop() {
        napHuntPlaying = false;
        world.setLifeVisible(true);
        friendsPlay.setVisible(true);
        plays.reset(player, companion);
        syncAudioScene();
      },
      found: () => stamp('napHunt'),
    },
    plazaActors: () => [player, companion, ...crowd].filter(actor => actor?.root.visible),
    createActor: id => new StudioCharacter(CHARACTERS[id], characterAssets[id], worldScene, charScene, false, appState.styleMode),
  });


  // Orientation & mobile browser dynamic toolbar resize handling
  let orientTimer = null;
  function handleViewportChange() {
    rebuildRenderTargets();
    if (orientTimer) clearTimeout(orientTimer);
    orientTimer = setTimeout(() => {
      rebuildRenderTargets();
      napHunt.resize();
      if (appState.studioFormZoom !== null) fitStudioFormZoom();
      menus.syncLayout();
      syncVirtualPadVisibility();
      if (plazaState.focus && !napHunt.active) framePlazaFocus();
    }, 140);
  }
  window.addEventListener('orientationchange', handleViewportChange);
  window.addEventListener('resize', handleViewportChange);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleViewportChange);
  }

  const camTarget = new THREE.Vector3(0, 1.1, 0);
  const _projVec = new THREE.Vector3();
  const companionGoal = new THREE.Vector3();
  // いっしょにおひるねするときの、二匹の間。横になると体が横に広がる。
  const NAP_GAP = 2.5;

  const interactWithWorld = createWorldInteractions(world, setBubble, (type, actor) => {
    if (actor === player) stamp(type);
  });

  function collectFind(kind) {
    const result = notebook.addFind(kind);
    if (!result) return;
    playSfx('pickup');
    showPickup(`${result.icon} ${result.name} +1`);
    // びんの手紙は、中の手紙を読む。あそび帳にも残る。
    if (kind === 'letter') showToast(`💌「${notebook.letter(result.count)}」`);
    else if (result.first) showToast(`${result.icon} はじめての「${result.name}」をひろった`);
    // びんの手紙をほり出すと、ドドジが「そのびん、ぼくのメモだ」と顔を出す。
    if (kind === 'letter' && notebook.hasMet('dodoji')) friendsPlay.onFind(kind, player);
  }

  // ゴンニョンイの気持ち（相関図）：ガナディは「最高の友達！」、ゴニャニは「不良…」でこわい。
  // だれも来ないと、ため息（実は友達がいない）。
  const residentMood = { joy: 0, wave: 0, fear: 0, fluster: 0, alone: 0, emote: null };
  function updatePlaza(dt, timeSec) {
    const bench = plaza.bench.position;
    const dx = player.pos.x - bench.x - plaza.resident.position.x;
    const dz = player.pos.z - bench.z;
    const oldAttention = plazaState.attention;
    const near = Math.hypot(dx, dz) < BENCH_REACH + (oldAttention > 0 ? .3 : 0);
    plazaState.attention = near ? oldAttention + dt : 0;
    const busyBench = benchClimb.active || snackTime.active || benchPhoto.active || cheekNuzzle.active;
    const farAway = Math.hypot(dx, dz);
    // ガナディの名場面の表情に、ゴンニョンイも反応する（ぎゅってして→手をふる、号泣→おろおろ）。
    if (player.activeEmote !== residentMood.emote) {
      residentMood.emote = player.activeEmote;
      if (!player.isGonyani && farAway < 7 && !busyBench) {
        if (player.activeEmote === 'hug' || player.activeEmote === 'happy') residentMood.joy = 2.4;
        if (player.activeEmote === 'cry') residentMood.fluster = 2.2;
      }
    }
    const scared = near && player.isGonyani && !busyBench;
    residentMood.fear = clamp(residentMood.fear + (scared ? dt * 2.2 : -dt * 1.4), 0, 1);
    residentMood.joy = Math.max(0, residentMood.joy - dt);
    residentMood.fluster = Math.max(0, residentMood.fluster - dt);
    residentMood.wave += ((residentMood.joy > 0 && !busyBench ? 1 : 0) - residentMood.wave) * Math.min(1, dt * 6);
    if (!busyBench && (residentMood.wave > .001 || residentMood.joy > 0)) plaza.poseResidentWave(residentMood.wave, timeSec);
    plaza.sweat.visible = residentMood.fear > .35;
    if (plaza.sweat.visible) plaza.sweat.position.y = .3 - ((timeSec * .6) % 1) * .18;
    // だれも来ないと、ため息（見えるところにいるときだけ）。
    residentMood.alone = !near && farAway < 16 && !busyBench ? residentMood.alone + dt : 0;
    if (residentMood.alone > 28 && !plazaReply) {
      residentMood.alone = 0;
      setPlazaReply('resident', '…', 2.2);
    }
    // 夜は日記をひらき、昼はときどき出前の紙袋が置いてある。
    plaza.diary.visible = appState.night || appState.evening;
    plaza.deliveryBag.visible = !appState.night && Math.floor(clock / 160) % 3 === 1;
    const lookingUp = benchClimb.active || plazaState.attention > .24 || snackTime.active || benchPhoto.active;
    // ゴニャニからは目をそらして、うつむく。
    const turn = lookingUp && !benchClimb.active ? clamp(Math.atan2(dx, dz), -.58, .58) * (1 - 1.8 * residentMood.fear) : 0;
    const nod = snackTime.active ? .035 * Math.sin(timeSec * 7)
      : residentMood.joy > 0 ? .07 * Math.sin(timeSec * 9) * Math.min(1, residentMood.joy) : 0;
    const follow = Math.min(1, dt * 6);
    const reaction = benchClimb.reaction;
    const fluster = residentMood.fluster > 0 ? Math.sin(timeSec * 11) * .32 * Math.min(1, residentMood.fluster) : 0;
    plaza.head.rotation.y += (turn + fluster - plaza.head.rotation.y) * follow;
    plaza.head.rotation.x += ((lookingUp ? -.045 + nod - .12 * reaction + .16 * residentMood.fear : .22) - plaza.head.rotation.x) * follow;
    plaza.head.rotation.z += (-.07 * reaction - plaza.head.rotation.z) * follow;
    const heldPhonePitch = lookingUp ? -1.36 - .15 * reaction : -1.1;
    const phonePitch = THREE.MathUtils.lerp(heldPhonePitch, -Math.PI / 2, snackTime.phoneDown);
    if (!benchPhoto.active) plaza.phone.rotation.x += (phonePitch - plaza.phone.rotation.x) * follow;
    if (!benchClimb.active && !cheekNuzzle.active && !snackTime.active && !benchPhoto.active
      && oldAttention < .65 && plazaState.attention >= .65) {
      playEffects.metFriend('resident');
      const free = !plazaReply || plazaReply.speaker === 'resident';
      if (player.isGonyani) {
        // 「不良…」：小さな声で「…」と、目をそらす。
        if (free) setPlazaReply('resident', '…', 1.7);
        playEffects.witness('residentGonyani');
      } else {
        // 「最高の友達！」：スマホを置いて、両手をパタパタ。
        if (free) setPlazaReply('resident', '♡', 1.9);
        residentMood.joy = 2.6;
        playEffects.witness('residentGanadi');
      }
    }
    syncPlazaAction();
  }

  function updateCompanion(dt) {
    if (!companion) return;
    if (benchClimb.hasRider(companion)) {
      companion.updateAnimation(dt, 0, false, false, benchClimb.isSeated(companion));
      return;
    }
    if (companion.sharedNap && !cheekNuzzle.active && !snackTime.active && !benchPhoto.active && !plays.holdsCompanion) {
      // 横になると体が横に広がるので、となりで寝る前に少しだけ間をあける。
      const spot = napSpot();
      companion.pos.x += (spot.x - companion.pos.x) * Math.min(1, dt * 9);
      companion.pos.z += (spot.z - companion.pos.z) * Math.min(1, dt * 9);
      companion.updateAnimation(dt, 0, false, false);
      return;
    }
    if (!companion.napPending) companion.napSpot = null;
    if (cheekNuzzle.active || snackTime.active || benchPhoto.active || companion.sharedNap || plays.holdsCompanion) {
      companion.updateAnimation(dt, 0, false, false);
      return;
    }
    if (companion.waryStep) {
      interactWithWorld(companion, dt, false);
      companion.updateAnimation(dt, 0, false, false);
      return;
    }
    const dx = player.pos.x - companion.pos.x;
    const dz = player.pos.z - companion.pos.z;
    const near = Math.hypot(dx, dz) < 2.65;
    const beat = companionBeat;
    if (beat) {
      if (beat.wait > 0) {
        beat.wait -= dt;
        if (beat.wait <= 0) {
          companion.setEmote(beat.emote);
          setPlazaReply('companion', companion.emotes.find((emote) => emote.id === beat.emote).bubble);
        }
      } else {
        beat.remaining -= dt;
        if (beat.remaining <= 0) {
          companion.setEmote('normal');
          companionBeat = null;
        }
      }
    }

    let speed = 0;
    const viewYaw = appState.yawDeg * RAD;
    let aim = viewYaw;
    if (companionBeat && near) {
      const sideLook = THREE.MathUtils.euclideanModulo(Math.atan2(dx, dz) - viewYaw + Math.PI, 2 * Math.PI) - Math.PI;
      aim += clamp(sideLook, -.68, .68);
    } else {
      companionSpot(companionGoal);
      const sx = companionGoal.x - companion.pos.x;
      const sz = companionGoal.z - companion.pos.z;
      const distance = Math.hypot(sx, sz);
      if (distance > .14) {
        speed = Math.min(6, (distance - .14) * 3.6);
        const step = Math.min(distance, dt * speed) / distance;
        companion.pos.x += sx * step;
        companion.pos.z += sz * step;
        aim = Math.atan2(sx, sz);
      }
    }
    const turn = THREE.MathUtils.euclideanModulo(aim - companion.yaw + Math.PI, 2 * Math.PI) - Math.PI;
    companion.yaw += turn * Math.min(1, dt * 9);
    if (!plazaState.focus) interactWithWorld(companion, dt, false);
    companion.updateAnimation(dt, speed, speed > 3.8, false);
  }

  // 頭の上のふきだし・ひろったものの札・つりのメーターが、画面上の説明（トースト）やおたがいに
  // 重ならないよう、上か下へずらす。先に並べたものほど動かさない（主人公のふきだし→相方→仲間→札）。
  // ずらす量はなめらかに変える（カメラが動いても、がたがたしない）。
  const overlayGap = 6;
  function overlayRect(el) {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  }
  // 画面のボタン類（上のバー・下の操作・仮想パッド）。ふきだしは、これらの上にはかぶせない。
  const hudBlockers = ['#topHudBar > div', '#characterPicker', '#plazaTools', '#btnToggleHud', '#sceneActions button',
    '#mobileEmoteBar', '#formMenu', '#joyZone', '#actionCluster', '#fishControl button', '#fishGauge', '#fishGauge .fg-tag'];
  function layoutOverlays(dt) {
    const movers = [speechBubbleEl, plazaBubbleEl, friendBubbleEl, pickupEl];
    const isShown = (el) => el && !el.classList.contains('hidden') && el.style.visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
    const active = movers.filter((el) => {
      if (isShown(el)) return true;
      if (el) el.dodge = 0;
      return false;
    });
    if (!active.length) return;
    const wrap = viewportWrap.getBoundingClientRect();
    const toRel = (r) => ({ left: r.left - wrap.left, right: r.right - wrap.left, top: r.top - wrap.top, bottom: r.bottom - wrap.top });
    const placed = [];
    const toast = document.querySelector('#toastContainer > div');
    if (toast && +getComputedStyle(toast).opacity > .1) placed.push(toRel(overlayRect(toast)));
    let bottomLimit = graphics.height - 120;
    for (const el of document.querySelectorAll(hudBlockers.join(','))) {
      if (el.hidden || el.classList.contains('hidden')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const rel = toRel(r);
      placed.push(rel);
      // 下の操作ボタンより下へは、ふきだしをずらさない。
      if (el.matches('#sceneActions button') && rel.top > graphics.height * .45) bottomLimit = Math.min(bottomLimit, rel.top - 4);
    }
    const topLimit = 8;
    for (const el of active) {
      const baseTop = parseFloat(el.style.top);
      if (!Number.isFinite(baseTop)) continue;
      // このフレームで頭の上に置きなおした、もとの位置（ふきだしのしっぽの分だけ下に余白）。
      const own = toRel(overlayRect(el));
      const tail = el === pickupEl ? 2 : 9;
      const base = { left: own.left - overlayGap, right: own.right + overlayGap, top: own.top - overlayGap, bottom: own.bottom + tail };
      // 動かさない位置と、横に重なる相手それぞれの「すぐ上」「すぐ下」を候補にして、
      // だれにも重ならず画面に収まるうちで、いちばん動きの小さい位置を選ぶ。
      const overlapArea = (dy) => placed.reduce((sum, o) => {
        const w = Math.min(base.right, o.right) - Math.max(base.left, o.left);
        const h = Math.min(base.bottom + dy, o.bottom) - Math.max(base.top + dy, o.top);
        return w > 0 && h > 0 ? sum + w * h : sum;
      }, 0);
      const candidates = [0];
      for (const o of placed) {
        if (base.right <= o.left || base.left >= o.right) continue;
        candidates.push(o.top - base.bottom, o.bottom - base.top);
      }
      let dy = 0, best = Infinity;
      for (const c of candidates) {
        const inside = base.top + c >= topLimit && base.bottom + c <= bottomLimit;
        const score = overlapArea(c) * 1000 + (inside ? 0 : 1e5) + Math.abs(c);
        if (score < best) { best = score; dy = c; }
      }
      // 重なっているときは、すぐによける。重なりがとけて戻るときだけ、なめらかに。
      const current = el.dodge || 0;
      el.dodge = overlapArea(current) > 0 ? dy : current + (dy - current) * Math.min(1, dt * 12);
      if (Math.abs(el.dodge - dy) < .5) el.dodge = dy;
      el.style.top = `${Math.round(baseTop + el.dodge)}px`;
      placed.push({ ...base, top: base.top + el.dodge, bottom: base.bottom + el.dodge });
    }
  }

  function projectBubble(element, worldPos, hideOutside = false) {
    worldPos.project(camera);
    const rawX = (worldPos.x * .5 + .5) * graphics.width;
    const rawY = (-worldPos.y * .5 + .5) * graphics.height - 14;
    const halfW = (element.offsetWidth || 110) * .5 + 12;
    const topClearance = 103;
    const minY = topClearance + (element.offsetHeight || 34);
    const outside = rawX < 0 || rawX > graphics.width || rawY < 0 || rawY > graphics.height || Math.abs(worldPos.z) > 1;
    element.style.visibility = hideOutside && outside ? 'hidden' : '';
    element.style.left = `${Math.round(clamp(rawX, halfW, Math.max(halfW, graphics.width - halfW)))}px`;
    element.style.top = `${Math.round(clamp(rawY, minY, Math.max(minY, graphics.height - 165)))}px`;
  }

  function updateSimulation(dt, timeSec) {
    updateDaytime(dt);
    if (napHunt.active) {
      napHunt.update(dt);
      return;
    }
    const isDraggingCanvas = appState.canvasPointers.size > 0;
    if (appState.autoRotate && !isDraggingCanvas) {
      appState.yawDeg = (appState.yawDeg + dt * 36) % 360;
    } else {
      if (appState.targetYawDeg !== null) {
        let diff = appState.targetYawDeg - appState.yawDeg;
        while (diff > 180) diff -= 360;
        while (diff < -180) diff += 360;
        if (Math.abs(diff) < 0.4) {
          appState.yawDeg = appState.targetYawDeg;
          appState.targetYawDeg = null;
        } else {
          appState.yawDeg = (appState.yawDeg + diff * Math.min(1, dt * 9) + 360) % 360;
        }
      }
      if (appState.targetPitchDeg !== null) {
        const diff = appState.targetPitchDeg - appState.pitchDeg;
        if (Math.abs(diff) < 0.4) {
          appState.pitchDeg = appState.targetPitchDeg;
          appState.targetPitchDeg = null;
        } else {
          appState.pitchDeg += diff * Math.min(1, dt * 9);
        }
      }
    }

    syncCameraSliders(false);

    const isStudio = appState.mode === 'studio';

    if (!isStudio) {
      const climbing = benchClimb.active;
      const nuzzling = cheekNuzzle.active;
      const photographing = benchPhoto.active;
      const playing = plays.holdsPlayer;
      const staged = climbing || nuzzling || photographing || playing;
      const { moving, sprinting } = movePlayer(player, appState, staged ? 0 : dt);
      let shutter = false;
      if (climbing) {
        if (moving) benchClimb.dismount();
        benchClimb.update(dt);
        if (!benchClimb.active) {
          plazaState.focus = null;
          updateEmoteUI();
        }
      } else if (nuzzling && !moving) {
        if (cheekNuzzle.update(dt)) {
          if (player.isGonyani) setBubble('…', 1.25);
          else setPlazaReply('companion', '…', 1.25);
        }
        if (!cheekNuzzle.active) finishCheekNuzzle();
      } else if (photographing && !moving) {
        shutter = benchPhoto.update(dt);
        if (!benchPhoto.active) {
          // Keep the two-shot framing until the player moves again.
          plazaState.focus.companion.copy(companion.pos);
        }
      } else if (playing) {
        // 遊びの最中は、遊びの側がキャラを動かす。歩き出したら meadowPlay.update がやめさせる。
      } else {
        if (nuzzling) cancelCheekNuzzle();
        if (photographing) cancelBenchPhoto();
        if (moving) {
          cancelSnackTime();
          plazaState.focus = null;
        }
        interactWithWorld(player, dt, true);
      }
      plays.update(dt, player, companion, {
        moving, staged: climbing || nuzzling || photographing || snackTime.active, playing: plays.holdsPlayer,
        sharing: rainPlay.sharing, held: actionHeld(), pressed: takeActionPress(), ...steerInput(),
      });
      // 遊びが終わったあとに姿勢が残っていたら、歩き出した時点で戻す。
      if (moving && player.activity && !plays.holdsPlayer) player.setActivity(null);
      const speed = Math.hypot(player.vel.x, player.vel.z);
      const freePlay = !staged && !snackTime.active && !companionBeat;
      const quiet = !moving && speed < .16;
      sharedNap.update(player, companion, dt, freePlay && quiet);
      waryStep.update(player, companion, dt, moving, freePlay && !plazaState.focus
        && !companion?.sharedNap && player.activeEmote === 'normal' && companion?.activeEmote === 'normal');
      const settled = freePlay && quiet && !isDraggingCanvas && !plazaState.focus && !rainPlay.sharing
        && !companion?.waryStep && !companion?.sharedNap
        && companion && companion.pos.distanceToSquared(companionSpot(companionGoal)) <= .35 ** 2;
      idleExchange.update(player, companion, dt, settled);
      if (snackTime.active) {
        snackTime.update(dt, handleSnackBite);
      }
      if (player.updateAnimation(dt, speed, !climbing && sprinting, false, benchClimb.isSeated(player))) updateStatus();
      updatePlaza(dt, timeSec);
      updateCompanion(dt);
      if (shutter) captureBenchPhoto();

      // 遊び・おやつ・写真などで並べた位置は動かさない。
      // あいあいがさの間も、二匹を押しあわない（押されると「立ち止まっている」と見なされず、かさから出てしまう）。
      const scripted = cheekNuzzle.active || snackTime.active || benchPhoto.active || rainPlay.sharing;
      const pinned = [];
      if (scripted || climbing || plays.holdsPlayer || companion?.sharedNap) pinned.push(player);
      if (companion && (scripted || plays.holdsCompanion || companion.sharedNap || benchClimb.hasRider(companion))) pinned.push(companion);
      updateCrowd(player, companion, crowd, ballState, interactWithWorld, dt, { pinned, obstacles: world.obstacles });
      // 相方や広場の子たちは池に入らない（凍っている日は別）。
      if (!appState.snow) {
        if (companion && !plays.holdsCompanion) keepOutOfPond(companion.pos);
        for (const npc of crowd) keepOutOfPond(npc.pos);
      }
      const found = world.updateLife(dt, timeSec, companion ? [player, companion] : [player], player);
      for (const { kind } of found) collectFind(kind);
      if (companion?.sharedNap) stamp('sharedNap');
      if (footprints.step(player, moving && !staged && player.renderPose !== 'bun')) {
        playSfx(appState.snow ? 'step_snow' : 'step_grass', { volume: sprinting ? 0.95 : 0.72 });
      }
      footprints.step(companion, !staged && (companion?.renderPose === 'walk' || companion?.renderPose === 'run'));
      for (const npc of crowd) footprints.step(npc, npc.renderPose === 'walk' || npc.renderPose === 'run');
      world.updateProps(dt, timeSec);
    } else {
      player.updateAnimation(dt, 0, false, true);
    }
    footprints.update(dt);

    // Orbit Camera Update
    const bun = player.renderPose === 'bun';
    const studioHeight = bun ? .68 : player.floorPose ? .72 : (player.renderPose === 'mochi' ? .99 : 1.15);
    let focus = isStudio
      ? _projVec.set(0, studioHeight, 0)
      : (plazaState.focus?.point || _projVec.set(player.pos.x, player.pos.y + (bun && !companion ? .68 : 1.15), player.pos.z));
    if (benchClimb.active && graphics.width <= 360 && menus.plazaOpen) {
      focus = _projVec.copy(focus);
      focus.x += 1.12;
    }
    if (!isStudio && !plazaState.focus && companion && companion.pos.distanceTo(player.pos) < 2.7) {
      focus.x += (companion.pos.x - player.pos.x) * .5;
      focus.z += (companion.pos.z - player.pos.z) * .5;
    }
    camTarget.lerp(focus, Math.min(1, dt * 8));
    // 遊びの外では、カメラが下からあおったまま（地面の下）にならないようにもどす。
    if (!plazaState.focus && appState.targetPitchDeg === null && appState.pitchDeg < 6) appState.targetPitchDeg = 12;

    const yawRad = appState.yawDeg * RAD;
    const pitchRad = appState.pitchDeg * RAD;
    const horiz = appState.distance * Math.cos(pitchRad);
    camera.position.set(
      camTarget.x + Math.sin(yawRad) * horiz,
      camTarget.y + Math.sin(pitchRad) * appState.distance,
      camTarget.z + Math.cos(yawRad) * horiz
    );
    // どんな角度・距離でも、カメラは地面の下に入らない（夜空を見上げてズームアウトしたときなど）。
    if (camera.position.y < CAMERA_MIN_Y) camera.position.y = CAMERA_MIN_Y;
    camera.lookAt(camTarget);
    camera.updateMatrixWorld();

    // Project & Clamp Floating Speech Bubble inside Screen Edges (Never Overflows on Narrow Phones!)
    if (appState.bubbleTimer > 0) {
      appState.bubbleTimer -= dt;
      if (appState.bubbleTimer <= 0) {
        setBubble(null, 0);
      } else {
        projectBubble(speechBubbleEl, player.getHeadTopWorldPos(_projVec));
      }
    }
    renderFishGauge();
    if (pickupTimer > 0) {
      pickupTimer -= dt;
      if (pickupTimer <= 0) {
        pickupEl.classList.add('hidden');
      } else {
        player.getHeadTopWorldPos(_projVec);
        _projVec.y += .3 + (1.3 - pickupTimer) * .35;
        projectBubble(pickupEl, _projVec);
        pickupEl.style.opacity = String(Math.min(1, pickupTimer * 2.5));
      }
    }
    if (friendTalk) {
      friendTalk.remaining -= dt;
      if (friendTalk.remaining <= 0) {
        friendTalk = null;
        friendBubbleEl.classList.add('hidden');
      } else {
        projectBubble(friendBubbleEl, _projVec.copy(friendTalk.point), true);
      }
    }
    if (plazaReply) {
      plazaReply.remaining -= dt;
      if (plazaReply.remaining <= 0) {
        setPlazaReply(null);
      } else {
        if (plazaReply.speaker === 'resident') {
          plaza.head.getWorldPosition(_projVec);
          _projVec.y += .82 * plaza.resident.scale.y;
        } else if (plazaReply.speaker === 'companion') {
          companion.getHeadTopWorldPos(_projVec);
        } else {
          _projVec.copy(plazaReply.speaker.point);
        }
        projectBubble(plazaBubbleEl, _projVec, true);
      }
    }
    layoutOverlays(dt);
  }

  let lastNow = 0;
  const _rainFocus = new THREE.Vector3();
  function animate(now) {
    if (!lastNow) lastNow = now;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    updateSimulation(dt, now * 0.001);
    // 雨の輪は、カメラの前の地面（かくれんぼ中も、いま見ているあたり）ではねさせる。
    camera.getWorldDirection(_rainFocus);
    _rainFocus.multiplyScalar(Math.min(9, appState.distance)).add(camera.position).setY(0);
    if (appState.mode === 'world') world.updateAmbient(dt, now * 0.001, _rainFocus);
    graphics.setRain(world.rainAmount);
    renderPipeline();
    requestAnimationFrame(animate);
  }

  // 前回の設定を戻してから最初の画面を組み立てる。
  if (prefs.pixelSize) graphics.setPixelSize(prefs.pixelSize);
  if (prefs.dotScale) graphics.setDotScale(prefs.dotScale);
  setModelStyle(prefs.style ?? 'ps1', false);
  if (prefs.sound === false) showSoundState(setAudioEnabled(false));
  if (prefs.bgm === false) showBgmState(setBgmEnabled(false));
  if (prefs.outline) {
    appState.outlineOn = true;
    document.getElementById('chkOutline').checked = true;
    graphics.setOutline(true);
  }
  if (typeof prefs.virtualPad === 'boolean') appState.showVirtualPad = prefs.virtualPad;
  if (prefs.character) selectCharacter(prefs.character);
  if (typeof prefs.timeFlows === 'boolean') setTimeFlows(prefs.timeFlows);
  if (typeof prefs.clock === 'number') clock = prefs.clock;
  else if (prefs.evening) clock = PHASE_CLOCK.evening;
  applyDaylight(true);
  // しばらく（30分より長く）あけて戻ったら、前の天気はたいてい変わっている。時間を止めて自分で決めた天気は、そのまま。
  const weatherKept = !timeFlows || weatherLasts(prefs.lastSeen);
  if (weatherKept && prefs.snow) setSnow(true);
  else if (weatherKept && prefs.rain) setRain(true);
  else if (prefs.snow || prefs.rain) remember({ snow: false, rain: false });
  if (timeFlows) remember({ lastSeen: Date.now() });
  // 相方は最初からいっしょに歩いている（設定でひとりにもできる）。
  if (prefs.companion !== false && !companion) createCompanion(companionSpot(new THREE.Vector3()));
  menus.syncLayout();
  switchMode(appState.mode);
  setSnackStage(0);
  if (new URLSearchParams(location.search).get('play') === 'nap') napHunt.start();
  // はじめて来た人に、遊びの探し方をひとことだけ伝える。
  else if (notebook.empty) setTimeout(() => { if (!napHunt.active) showToast('📒 広場のあちこちに、ちいさな遊びがあるよ（記録は「あそび帳」）'); }, 2600);
  requestAnimationFrame(animate);
}

try {
  initApp();
} catch (error) {
  const banner = document.getElementById('errorBanner');
  const text = document.getElementById('errorText');
  text.textContent = error instanceof Error ? error.message : String(error);
  banner.classList.remove('hidden');
}
