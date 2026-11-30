import * as T from 'three';
import { createZombie, animateZombie } from './actors.js';
import { makeLoadout, poseWeapon } from './armory.js';
import { createShotEffects, fireStyles } from './shot-effects.js';
import { sounds } from './sound.js';
import { createPhoneCamera } from './phone-camera.js';
import { createMotionAim } from './phone-aim.js';
import { phoneModes, newPhoneRound, advancePhoneRound, phoneFire, phoneReload, phoneHeal, countdownSeconds } from './phone-rules.js';
import './phone.css';

const $ = id => document.getElementById(id);
const angles = [0, -0.30, 0.29, -0.59, 0.62, 0.20, -0.21, 0.77, -0.78];
const direction = new T.Vector3(), projected = new T.Vector3(), right = new T.Vector3();
const background = new T.Color(0x0a1723);

function rangeBackdrop(scene) {
  const range = new T.Group();
  const mat = new T.MeshStandardMaterial({ color: 0x283b42, roughness: 0.91 });
  const plate = new T.Mesh(new T.PlaneGeometry(110, 110), mat);
  plate.rotation.x = -Math.PI / 2;
  range.add(plate);
  const grid = new T.GridHelper(108, 90, 0x4ba099, 0x334c54);
  grid.position.y = 0.012;
  range.add(grid);
  const gate = new T.MeshBasicMaterial({ color: 0x76e6ca, transparent: true, opacity: 0.62, side: T.DoubleSide });
  for (const radius of [3, 7, 11]) {
    const circle = new T.Mesh(new T.RingGeometry(radius, radius + 0.023, 56), gate);
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.018;
    range.add(circle);
  }
  const column = new T.BoxGeometry(0.19, 2.2, 0.21);
  for (let i = 0; i < 12; i++) {
    const theta = i * Math.PI / 6;
    const mesh = new T.Mesh(column, mat);
    mesh.position.set(Math.sin(theta) * 12.4, 1.1, Math.cos(theta) * 12.4);
    const marker = new T.Mesh(new T.BoxGeometry(0.08, 0.26, 0.08), gate);
    marker.position.y = 0.98;
    mesh.add(marker);
    range.add(mesh);
  }
  scene.add(range);
  return range;
}

export function createPhoneMode(renderer, onClose) {
  const ui = $('phone');
  const setup = $('phone-setup'), play = $('phone-play'), options = $('phone-options');
  const hitArea = $('phone-touch'), aimUI = $('phone-aim');
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(63, 1, 0.055, 75);
  camera.position.set(0, 1.57, 0);
  scene.add(camera, new T.HemisphereLight(0xcde6f4, 0x76614a, 2.05));
  const key = new T.DirectionalLight(0xe5fafa, 2.35);
  key.position.set(-4, 7, 4);
  scene.add(key);
  const fb = rangeBackdrop(scene);
  const fog = new T.FogExp2(0x0a1723, 0.049);
  const actors = new T.Group();
  scene.add(actors);
  const fx = createShotEffects(scene);
  const viewmodel = new T.Group();
  camera.add(viewmodel);
  const loadout = makeLoadout(viewmodel);
  for (const id of ['shotgun', 'rifle']) loadout[id].model.visible = false;
  const pistol = loadout.pistol;
  viewmodel.scale.setScalar(0.66);
  const aim = new T.Vector2(), motionCursor = new T.Vector2(), ray = new T.Raycaster();
  const muzzle = new T.Vector3();
  const floorShadow = new T.CircleGeometry(0.52, 24);
  const shadowMaterial = new T.MeshBasicMaterial({ color: 0x101316, transparent: true, opacity: 0.23, depthWrite: false });
  const viewEuler = new T.Euler(0, 0, 0, 'YXZ');
  const motionAim = createMotionAim(), motionView = new T.Quaternion();
  let mode = 'patrol', phase = 'closed', round, heroHP = 100, zombies = [];
  let yaw = 0, pitch = 0, hitsFlash = 0, kick = 0, hurt = 0, noticeTime = 0, spawnIndex = 0;
  let drag = null, holding = false, gyro = false, gyroRequested = 0, sensorTimeout;
  let cameraRequest = 0, preparingCamera = false;

  function resize() {
    const ar = innerWidth / Math.max(1, innerHeight);
    camera.aspect = ar;
    // Keep an adequate horizontal field of view in portrait.
    camera.fov = Math.min(98, Math.max(54, 2 * T.MathUtils.radToDeg(Math.atan(0.48 / ar))));
    camera.updateProjectionMatrix();
  }

  function setPhase(next) {
    phase = next;
    const active = phase !== 'closed';
    ui.hidden = !active;
    setup.hidden = phase !== 'setup';
    play.hidden = !['play', 'pause'].includes(phase);
    options.hidden = !['pause', 'result'].includes(phase);
    holding = false;
    drag = null;
    if (phase === 'play') play.focus({ preventScroll: true });
  }

  function cameraState(state) {
    $('phone-view-status').textContent = state.active ? 'Камера · 3D' : state.pending ? 'Подключение…' : 'Полигон';
    $('phone-camera-toggle').textContent = state.active || state.pending ? 'Выключить камеру' : 'Включить камеру';
    if (phase === 'pause') $('phone-options-status').textContent = state.message;
    if (phase === 'play' && state.message) showNotice(state.message, state.pending ? Infinity : 5);
    if (!state.pending && noticeTime === Infinity) clearNotice();
  }
  const video = createPhoneCamera($('phone-video'), cameraState);
  const arButton = $('phone-start-ar'), placeButton = $('phone-place-ar');
  const phoneBottom = play.querySelector('.phone-bottom');
  const floorPoint = new T.Vector3(), spawnCenter = new T.Vector3();
  const floorMarker = new T.Mesh(new T.RingGeometry(0.15, 0.18, 40), new T.MeshBasicMaterial({ color: 0x76e6ca, side: T.DoubleSide }));
  floorMarker.rotation.x = -Math.PI / 2;
  floorMarker.visible = false;
  scene.add(floorMarker);
  let arSession = null, hitSource = null, arBusy = false, arReady = false;
  let placed = false, tracking = false, spawnYaw = 0, endMessage = '';

  function lockSetup(locked) {
    arBusy = locked;
    for (const button of setup.querySelectorAll('button')) button.disabled = locked;
    $('phone-continue').disabled = locked && phase === 'result';
  }

  function resetAR() {
    hitSource?.cancel();
    hitSource = arSession = null;
    arReady = placed = tracking = false;
    floorMarker.visible = false;
    actors.visible = true;
    actors.position.y = 0;
    camera.position.set(0, 1.57, 0);
    resize();
    placeButton.hidden = true;
    phoneBottom.hidden = false;
    aimUI.hidden = false;
    renderer.xr.setReferenceSpaceType('local-floor');
    lockSetup(false);
  }

  function stopAR() {
    if (!arSession) return;
    arReady = false;
    lockSetup(true);
    void arSession.end().catch(() => {});
  }

  async function startAR() {
    if (arBusy || arSession) return;
    const status = $('phone-ar-status');
    lockSetup(true);
    status.textContent = 'Подключаем AR…';
    endMessage = 'AR завершён.';
    try {
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test', 'dom-overlay'],
        domOverlay: { root: ui },
      });
      arSession = session;
      renderer.xr.setReferenceSpaceType('local');
      const attaching = renderer.xr.setSession(session);
      session.addEventListener('end', () => {
        resetAR();
        if (phase === 'play' || phase === 'pause') choose();
        status.textContent = endMessage;
      }, { once: true });
      await attaching;
      if (arSession !== session) return;
      const space = await session.requestReferenceSpace('viewer');
      const source = await session.requestHitTestSource({ space });
      if (arSession !== session) return;
      hitSource = source;
      renderer.xr.getReferenceSpace().addEventListener('reset', () => {
        endMessage = 'Положение комнаты изменилось. Запустите AR и снова выберите пол.';
        stopAR();
      });
      begin();
      arReady = true;
      lockSetup(false);
      $('phone-view-status').textContent = 'AR · поиск пола';
      $('phone-aim-status').textContent = 'Наведение телефоном';
      phoneBottom.hidden = true;
      aimUI.hidden = true;
      placeButton.hidden = false;
      placeButton.disabled = true;
      showNotice('Медленно наведите телефон на свободный участок пола.', Infinity);
    } catch {
      endMessage = 'AR недоступен. Откройте игру по HTTPS в Chrome на Pixel и проверьте сервисы Google Play для AR.';
      status.textContent = endMessage;
      if (arSession) stopAR();
      else lockSetup(false);
    }
  }

  function updateAR(frame) {
    const space = renderer.xr.getReferenceSpace();
    const pose = frame?.getViewerPose(space);
    tracking = Boolean(pose && !pose.emulatedPosition);
    actors.visible = tracking;
    floorMarker.visible = false;
    if (!tracking) {
      placeButton.disabled = true;
      showNotice('Отслеживание потеряно. Медленно наведите телефон на пол.', Infinity);
      return;
    }
    const view = pose.views[0];
    camera.position.copy(view.transform.position);
    camera.quaternion.copy(view.transform.orientation);
    camera.projectionMatrix.fromArray(view.projectionMatrix);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
    if (placed) {
      if (noticeTime === Infinity) clearNotice();
      return;
    }
    for (const hit of frame.getHitTestResults(hitSource)) {
      const surface = hit.getPose(space)?.transform.matrix;
      // The surface's local +Y is its normal. Reject tables near the camera and vertical surfaces.
      if (!surface || surface[5] < 0.95 || camera.position.y - surface[13] < 0.55) continue;
      floorPoint.set(surface[12], surface[13], surface[14]);
      floorMarker.position.copy(floorPoint).y += 0.01;
      floorMarker.visible = true;
      break;
    }
    placeButton.disabled = !floorMarker.visible;
    showNotice(floorMarker.visible ? 'Пол найден. Поставьте арену на метку.' : 'Медленно наведите телефон на свободный участок пола.', Infinity);
  }

  placeButton.onclick = () => {
    if (phase !== 'play' || !arReady || placed || !floorMarker.visible) return;
    const dx = floorPoint.x - camera.position.x, dz = floorPoint.z - camera.position.z;
    spawnYaw = Math.atan2(dx, -dz);
    spawnCenter.copy(floorPoint);
    actors.position.y = floorPoint.y;
    placed = true;
    floorMarker.visible = false;
    placeButton.hidden = true;
    phoneBottom.hidden = false;
    aimUI.hidden = false;
    $('phone-view-status').textContent = 'AR · пол закреплён';
    showNotice('Направляйте телефон на зомби. Держите свободное пространство вокруг.', 4);
  };

  function showNotice(text, seconds = 2) {
    const notice = $('phone-notice');
    if (notice.textContent !== text) notice.textContent = text;
    notice.hidden = false;
    noticeTime = seconds;
  }
  function clearNotice() {
    noticeTime = 0;
    $('phone-notice').hidden = true;
  }

  function screenAngle() {
    return window.screen.orientation?.angle ?? (typeof window.orientation === 'number' ? window.orientation : 0);
  }

  function sensor(event) {
    const firstSample = !motionAim.ready;
    if (!gyro || !motionAim.sample(event, screenAngle())) return;
    clearTimeout(sensorTimeout);
    if (firstSample) {
      drag = null;
      setMotionStatus('Движение активно', 'Поворачивайте и наклоняйте телефон, чтобы навести прицел.');
    }
  }

  function setMotionStatus(label, details = '') {
    $('phone-aim-status').textContent = label;
    $('phone-options-status').textContent = details;
  }

  function stopGyro() {
    gyroRequested++;
    clearTimeout(sensorTimeout);
    removeEventListener('deviceorientation', sensor);
    gyro = false;
    motionAim.reset();
    $('phone-gyro').setAttribute('aria-pressed', 'false');
    setMotionStatus('Прицел пальцем');
  }

  async function enableGyro() {
    if (gyro) return;
    const api = window.DeviceOrientationEvent;
    const request = ++gyroRequested;
    setMotionStatus('Доступ к датчикам…');
    try {
      if (!api || (typeof api.requestPermission === 'function' && await api.requestPermission() !== 'granted')) throw new Error();
      if (request !== gyroRequested || !['play', 'pause'].includes(phase)) return;
      gyro = true;
      motionAim.reset();
      $('phone-gyro').setAttribute('aria-pressed', 'true');
      setMotionStatus('Калибровка…', 'Подержите телефон прямо для калибровки.');
      addEventListener('deviceorientation', sensor);
      sensorTimeout = setTimeout(() => {
        if (!motionAim.ready) {
          stopGyro();
          setMotionStatus('Прицел пальцем', 'Датчики не передают данные. Наводитесь пальцем.');
        }
      }, 4500);
    } catch {
      if (request === gyroRequested) setMotionStatus('Прицел пальцем', 'Датчики недоступны. Проверьте разрешение в браузере.');
    }
  }

  async function startCameraAndMotion() {
    const request = ++cameraRequest;
    preparingCamera = true;
    $('phone-camera-toggle').textContent = 'Отменить подключение';
    if (phase === 'play' && !gyro) showNotice('Разрешите доступ к датчикам движения', Infinity);
    await enableGyro();
    if (request !== cameraRequest) return;
    preparingCamera = false;
    await video.start();
    if (request !== cameraRequest) return;
    if (video.state.active && document.hidden) { stopCamera(); return; }
    if (video.state.active && gyro) resetAim();
  }

  function stopCamera() {
    cameraRequest++;
    if (preparingCamera && !gyro) stopGyro();
    preparingCamera = false;
    video.stop();
  }

  function resetAim() {
    yaw = pitch = 0;
    motionAim.recenter();
    poseCamera();
  }

  function poseCamera() {
    camera.quaternion.setFromEuler(viewEuler.set(pitch, yaw, 0, 'YXZ'));
    motionCursor.set(0, 0);
    if (gyro && motionAim.ready) {
      motionAim.map(camera, motionView, motionCursor);
      camera.quaternion.multiply(motionView);
    }
    aimUI.style.left = `${50 + motionCursor.x * 50}%`;
    aimUI.style.top = `${50 - motionCursor.y * 50}%`;
    camera.updateMatrixWorld(true);
  }

  function removeZombie(zombie) {
    actors.remove(zombie.group, zombie.shadow);
    zombie.skin.dispose();
    zombie.jacket.dispose();
  }

  function clearRound() {
    zombies.forEach(removeZombie);
    zombies = [];
    fx.clear();
    round = null;
  }

  function choose() {
    setPhase('setup');
    stopAR();
    stopCamera();
    stopGyro();
    clearRound();
  }

  function close() {
    if (arBusy || arSession) return;
    setPhase('closed');
    stopCamera();
    stopGyro();
    clearRound();
    onClose();
  }

  function begin(withCamera = false) {
    clearRound();
    resetAim();
    clearNotice();
    spawnIndex = 0;
    hurt = hitsFlash = kick = 0;
    round = newPhoneRound(mode, heroHP);
    $('phone-hurt').style.opacity = '0';
    $('phone-threat').hidden = true;
    aimUI.classList.remove('hit');
    setPhase('play');
    setBackdrop();
    drawHUD(0);
    if (withCamera) void startCameraAndMotion();
    else showNotice('Коснитесь зомби или нажмите «Огонь»', 3);
  }

  function spawn({ type, alpha }) {
    const step = spawnIndex++;
    const angle = angles[step % angles.length] * (step < 3 ? 0.85 : 1.15);
    const distance = arReady ? (alpha ? 2.1 : 0.7) + (step % 3) * 0.42 : (alpha ? 10.3 : 7.1) + (step % 3) * 1.18;
    const heading = angle + (arReady ? spawnYaw : 0);
    const x = (arReady ? spawnCenter.x : 0) + Math.sin(heading) * distance;
    const z = (arReady ? spawnCenter.z : 0) - Math.cos(heading) * distance;
    const zombie = createZombie(actors, type, x, z);
    zombie.group.rotation.y = arReady ? Math.atan2(camera.position.x - x, camera.position.z - z) : -angle;
    zombie.hp = alpha ? 8 : type === 'tank' ? 5 : type === 'fast' ? 1 : 2;
    zombie.maxHP = zombie.hp;
    zombie.alpha = alpha;
    if (alpha) zombie.group.scale.multiplyScalar(1.10);
    const shadow = new T.Mesh(floorShadow, shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(x, 0.021, z);
    shadow.scale.setScalar(alpha ? 1.5 : 1);
    actors.add(shadow);
    zombie.shadow = shadow;
    zombies.push(zombie);
  }

  function shoot(x = 0, y = 0) {
    if (phase !== 'play' || video.state.pending || preparingCamera) return;
    if (arSession && (!arReady || !placed || !tracking)) return;
    if (!phoneFire(round)) {
      if (!round.ammo) reload();
      return;
    }
    kick = 0.13;
    sounds.pistol.play();
    if (!arSession) poseCamera();
    ray.far = 25;
    ray.setFromCamera(gyro && motionAim.ready ? motionCursor : aim.set(x, y), camera);
    actors.updateMatrixWorld(true);
    const hit = ray.intersectObjects(zombies.filter(z => !z.dead).map(z => z.group), true)[0];
    pistol.muzzle.getWorldPosition(muzzle);
    fx.shoot(muzzle, ray.ray, hit, 22, fireStyles.pistol, Boolean(hit));
    if (hit) {
      let mesh = hit.object;
      while (!mesh.userData.zombie && mesh.parent) mesh = mesh.parent;
      const z = mesh.userData.zombie;
      if (!z || z.dead) return;
      round.hits++;
      z.hit = 0.16;
      hitsFlash = 0.24;
      if (--z.hp <= 0) {
        z.dead = 0.001;
        round.kills++;
        if (z.alpha) showNotice('Альфа повержен');
      }
    }
  }

  function reload() {
    if (phase === 'play' && phoneReload(round)) sounds.reload.play();
  }

  function moveZombies(dt) {
    const playerX = arReady ? camera.position.x : 0;
    const playerZ = arReady ? camera.position.z : 0;
    for (const z of zombies) {
      const p = z.group.position;
      if (z.dead) {
        animateZombie(z, dt, 0);
        z.shadow.visible = false;
        continue;
      }
      const dx = playerX - p.x, dz = playerZ - p.z;
      const distance = Math.hypot(dx, dz);
      const speed = z.alpha ? 0.93 : z.type === 'fast' ? 1.65 : z.type === 'tank' ? 0.96 : 1.1;
      let pace = 0;
      if (distance > 0.001) z.group.rotation.y = Math.atan2(dx, dz);
      z.attack = Math.max(0, z.attack - dt);
      if (z.windup > 0) {
        z.windup = Math.max(0, z.windup - dt);
        if (!z.windup && (!arReady || distance <= 1.72)) {
          hurt = 0.46;
          round.health = Math.max(0, round.health - (z.alpha ? 22 : z.type === 'tank' ? 16 : 9));
          if (!sounds.damage.playing()) sounds.damage.play();
        }
      } else if (distance > 1.57) {
        const travel = Math.min(distance - 1.56, speed * dt);
        p.x += dx * travel / distance;
        p.z += dz * travel / distance;
        pace = travel / dt;
      } else if (!z.attack) {
        z.attack = z.alpha ? 1.55 : 1.25;
        z.windup = z.type === 'fast' ? 0.26 : 0.43;
        if (!sounds.zombie.playing()) sounds.zombie.play();
      }
      z.shadow.position.set(p.x, 0.021, p.z);
      animateZombie(z, dt, pace);
    }
    zombies = zombies.filter(z => {
      if (z.dead <= 1.41) return true;
      removeZombie(z);
      return false;
    });
  }

  function drawHUD(enemyCount) {
    const time = Math.max(0, Math.ceil(countdownSeconds - round.elapsed));
    $('phone-statusline').textContent = phoneModes[round.mode].name;
    const alpha = zombies.find(z => z.alpha && !z.dead);
    $('phone-objective').textContent = round.mode === 'countdown' ? `До эвакуации 00:${String(time).padStart(2, '0')}`
      : round.mode === 'boss' ? (alpha ? `Альфа · ${alpha.hp} / ${alpha.maxHP}` : phoneModes.boss.goal)
        : `Волна ${round.wave}/3 · ${enemyCount + round.pending.length} осталось`;
    $('phone-hp').textContent = `${round.health}/${round.maxHealth}`;
    $('phone-hp-fill').style.width = `${100 * round.health / round.maxHealth}%`;
    $('phone-kits').textContent = round.kits;
    $('phone-heal').disabled = !round.kits || round.health >= round.maxHealth;
    $('phone-ammo').textContent = round.reloadAt === null ? round.ammo : '…';
    $('phone-reload').disabled = round.reloadAt !== null;
    $('phone-kills').textContent = `${round.kills} поражено`;
    aimUI.classList.toggle('hit', hitsFlash > 0);
    $('phone-hurt').style.opacity = String(hurt * 1.4);

    let nearest = null, nearestDistance = Infinity;
    for (const z of zombies) {
      const p = z.group.position;
      const distance = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
      if (!z.dead && distance < nearestDistance) { nearest = z; nearestDistance = distance; }
    }
    $('phone-threat').hidden = true;
    if (nearest) {
      projected.copy(nearest.group.position).y = actors.position.y + 1.25;
      direction.subVectors(projected, camera.position).normalize();
      camera.getWorldDirection(right);
      const front = direction.dot(right) > 0;
      projected.project(camera);
      if (!front || Math.abs(projected.x) > 0.97 || Math.abs(projected.y) > 0.97) {
        right.set(1, 0, 0).applyQuaternion(camera.quaternion);
        $('phone-threat').textContent = !front
          ? (direction.dot(right) < 0 ? '← Угроза позади' : 'Угроза позади →')
          : (projected.x < -0.97 ? '← Угроза слева' : projected.x > 0.97 ? 'Угроза справа →' : projected.y < 0 ? '↓ Угроза ниже' : '↑ Угроза выше');
        $('phone-threat').hidden = false;
      }
    }
  }

  function openPause() {
    if (phase !== 'play') return;
    setPhase('pause');
    $('phone-options-title').textContent = 'Пауза';
    $('phone-options-copy').textContent = arSession ? 'Продолжите на выбранном участке пола или выберите другую операцию.' : 'Прицеливайтесь пальцем или включите датчики телефона.';
    $('phone-continue').textContent = 'Продолжить';
    $('phone-camera-toggle').hidden = $('phone-gyro').hidden = $('phone-recenter').hidden = Boolean(arSession);
    $('phone-options-status').textContent = video.state.message;
  }

  function finish() {
    const success = round.result === 'victory';
    const accuracy = round.shots ? Math.round(round.hits * 100 / round.shots) : 0;
    setPhase('result');
    stopAR();
    stopCamera();
    stopGyro();
    $('phone-options-title').textContent = success ? 'Операция завершена' : 'Позиция потеряна';
    $('phone-options-copy').textContent = `${round.kills} поражено · ${accuracy}% точность · ${Math.floor(round.elapsed)} сек`;
    $('phone-continue').textContent = 'Повторить на полигоне';
    $('phone-camera-toggle').hidden = $('phone-gyro').hidden = $('phone-recenter').hidden = true;
    $('phone-options-status').textContent = '';
  }

  function setBackdrop() {
    const cameraOn = video.state.active || Boolean(arSession);
    fb.visible = !cameraOn;
    scene.background = cameraOn ? null : background;
    scene.fog = cameraOn ? null : fog;
  }

  function render(dt, xrFrame) {
    if (arReady) updateAR(xrFrame);
    setBackdrop();
    viewmodel.visible = !arSession || (arReady && placed && tracking);
    if (phase === 'play' && !video.state.pending && !preparingCamera && (!arSession || (arReady && placed && tracking))) {
      if (!arSession) poseCamera();
      moveZombies(dt);
      const enemies = zombies.filter(z => !z.dead).length;
      const due = advancePhoneRound(round, dt, enemies);
      for (const next of due) spawn(next);
      if (round.result) finish();
      else {
        if (holding) shoot();
        if (noticeTime !== Infinity && noticeTime > 0 && (noticeTime -= dt) <= 0) clearNotice();
        hitsFlash = Math.max(0, hitsFlash - dt);
        hurt = Math.max(0, hurt - dt);
        kick *= Math.exp(-dt * 15);
        const progress = round.reloadAt === null ? 0 : 1 - (round.reloadAt - round.elapsed) / 1.05;
        const reloadShift = Math.sin(progress * Math.PI);
        viewmodel.position.set(0.15 - reloadShift * 0.07, -0.35 + reloadShift * 0.067, -0.59 + kick * 0.24);
        viewmodel.rotation.set(kick - reloadShift * 0.25, -0.15 + reloadShift * 0.56, reloadShift * -0.37);
        pistol.flare.visible = kick > 0.067;
        poseWeapon(pistol, progress, kick);
        fx.update(dt, renderer.getPixelRatio());
        drawHUD(enemies + due.length);
      }
    }
    if (['closed', 'setup', 'result'].includes(phase) && !arSession) return false;
    renderer.render(scene, camera);
    return true;
  }

  const modes = [...document.querySelectorAll('[data-phone-mode]')];
  modes.forEach(button => button.onclick = () => {
    mode = button.dataset.phoneMode;
    for (const other of modes) other.setAttribute('aria-pressed', String(other === button));
  });
  document.querySelectorAll('[data-phone-close]').forEach(button => { button.onclick = close; });
  arButton.onclick = () => void startAR();
  $('phone-start-camera').onclick = () => begin(true);
  $('phone-start-range').onclick = () => begin();
  $('phone-pause').onclick = openPause;
  $('phone-continue').onclick = () => {
    if (phase === 'result') begin();
    else setPhase('play');
  };
  $('phone-camera-toggle').onclick = () => {
    if (preparingCamera || video.state.pending || video.state.active) stopCamera();
    else void startCameraAndMotion();
  };
  $('phone-gyro').onclick = () => { if (gyro) stopGyro(); else void enableGyro(); };
  $('phone-recenter').onclick = () => { resetAim(); $('phone-options-status').textContent = 'Прицел сброшен.'; };
  $('phone-select').onclick = choose;
  $('phone-reload').onclick = reload;
  $('phone-heal').onclick = () => {
    if (phoneHeal(round)) { sounds.pickup.play(); showNotice('Здоровье восстановлено'); }
  };
  const fireButton = $('phone-fire');
  fireButton.onpointerdown = e => {
    if (e.button !== 0) return;
    holding = true;
    fireButton.setPointerCapture(e.pointerId);
    shoot();
  };
  fireButton.onlostpointercapture = fireButton.onpointercancel = fireButton.onpointerup = () => { holding = false; };
  fireButton.onclick = e => { if (e.detail === 0) shoot(); };

  hitArea.onpointerdown = e => {
    if (phase !== 'play' || arSession || drag || e.button !== 0 || (gyro && motionAim.ready)) return;
    hitArea.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, fromX: e.clientX, fromY: e.clientY, x: e.clientX, y: e.clientY, moved: false };
  };
  hitArea.onpointermove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.fromX, e.clientY - drag.fromY) < 7) return;
    drag.moved = true;
    const scale = Math.min(Math.max(280, innerWidth), 680);
    yaw -= (e.clientX - drag.x) * 2.25 / scale;
    pitch = T.MathUtils.clamp(pitch + (e.clientY - drag.y) * 1.8 / scale, -1.28, 1.28);
    drag.x = e.clientX;
    drag.y = e.clientY;
  };
  hitArea.onpointerup = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      const bounds = hitArea.getBoundingClientRect();
      shoot((e.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (e.clientY - bounds.top) / bounds.height * 2);
    }
    drag = null;
  };
  hitArea.onpointercancel = hitArea.onlostpointercapture = e => {
    if (drag?.id === e.pointerId) drag = null;
  };
  addEventListener('keydown', e => {
    if (phase !== 'play' || e.target instanceof HTMLButtonElement) return;
    if (e.code === 'Escape') openPause();
    if (e.code === 'Space') { e.preventDefault(); shoot(); }
    if (e.code === 'KeyR') reload();
  });
  function onHide() {
    if (phase === 'closed') return;
    const cancelOnHide = video.state.active;
    openPause();
    if (cancelOnHide) video.stop('Камера выключена при уходе со страницы.');
    holding = false;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) onHide(); });
  addEventListener('pagehide', () => { onHide(); stopCamera(); stopGyro(); });
  return {
    open(maxHealth) { heroHP = maxHealth; resize(); choose(); },
    resize, render,
  };
}
