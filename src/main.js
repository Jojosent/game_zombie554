import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildCampus, makeItem, stockCampus } from './campus.js';
import { createZombie, animateZombie } from './actors.js';
import { makeLoadout, poseWeapon } from './armory.js';
import { createShotEffects, fireStyles } from './shot-effects.js';
import { createPhoneMode } from './phone.js';
import { createNavigation } from './navigation.js';
import { heroes, weapons, waves, targets, newRun, heal, takeRound, finishReload } from './rules.js';
import { sounds } from './sound.js';
import './style.css';

const $ = id => document.getElementById(id);
const scene = new T.Scene();
scene.background = new T.Color(0x090f17);
scene.fog = new T.FogExp2(0x101b25, 0.022);
scene.add(new T.HemisphereLight(0xa9c6d7, 0x566872, 1.20));
const fill = new T.DirectionalLight(0x9ec9dd, 0.52);
fill.position.set(-6, 5, 8);
scene.add(fill);

const rig = new T.Group();
scene.add(rig);
const camera = new T.PerspectiveCamera(68, innerWidth / innerHeight, 0.055, 110);
rig.add(camera);
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.4));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.domElement.setAttribute('aria-label', 'Игровая 3D-сцена');
$('viewport').append(renderer.domElement);

const campus = buildCampus(scene);
const navigation = createNavigation(campus.solids);
const world = new T.Group();
scene.add(world);
const viewmodel = new T.Group();
camera.add(viewmodel);
const loadout = makeLoadout(viewmodel);
const shotEffects = createShotEffects(scene);
const muzzleLight = new T.PointLight(0xffb570, 0, 8, 1.7);
const muzzlePoint = new T.Vector3();
scene.add(muzzleLight);
const flashlight = new T.SpotLight(0xe1f3ff, 0, 32, 0.33, 0.65, 1.65);
flashlight.position.set(-0.26, -0.13, -0.49);
flashlight.target.position.set(0.06, -0.14, -12);
camera.add(flashlight, flashlight.target);
const head = new T.Vector3();
const move = new T.Vector3();
const aim = new T.Vector3();
const impactRay = new T.Raycaster();
const keys = new Set();
const shotAim = new T.Vector2();
const up = new T.Vector3(0, 1, 0);
const clock = new T.Clock();
const lampPower = 44;
const spawnPoints = [
  [-3, -4], [3.5, -8], [-13, 1], [13, -17], [-13, -18], [3, -24], [-4, -26],
  [13, 5], [-17, -14], [16, -28], [0, -21], [-17, -26], [16, -10],
];
const objectives = {
  keycard: 'Заберите пропуск в библиотеке',
  power: 'Включите питание в лаборатории',
  exit: 'Доберитесь до зоны эвакуации',
};
const itemNames = { medkit: 'Аптечка +35 HP', ammo: 'Ящик боеприпасов', keycard: 'Пропуск', power: 'Включить питание', barrel: 'Активировать бочку' };
const weaponIcons = {
  pistol: 'M11 5H16V3H68V5H77L81 10L76 14L82 26L67 30L58 16H48L44 20H34L30 14H11ZM34 14L36 17H43L46 14Z',
  shotgun: 'M2 14L23 11L33 7H92V5H96V7H99V10H66V14H47L43 18H35L31 14L25 15L21 19L2 24ZM34 13L36 16H42L45 13Z',
  rifle: 'M1 13L22 10L31 7H62L65 9H83L87 6H91V9H98V12H86L80 15H61L55 16L57 23L64 28L59 32L51 26L46 17H42L39 26L31 24L34 15H25L1 22ZM37 15L36 19H40L42 15Z',
};

let phase = 'menu', selectedMode = 'survival', selectedHero = 'jomart';
let run, items = [], zombies = [], physics, playerBody, playerCollider, controller;
let yaw = 0, pitch = 0, vertical = 0, grounded = true, triggerHeld = false;
let lightOn = true, recoil = 0, recoilSide = 0, flashTime = 0, hurtTime = 0, stepTime = 0, toastTime = 0;
let xrSession = null, xrPending = false;
let phoneMode;
const hands = [];

async function preparePhysics() {
  await RAPIER.init();
  physics = new RAPIER.World({ x: 0, y: -15, z: 0 });
  for (const { x, y, z, w, h, d } of campus.solids) {
    physics.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z));
  }
  physics.createCollider(RAPIER.ColliderDesc.cuboid(22, 0.2, 23).setTranslation(0, -0.2, -9));
  playerBody = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.92, 9));
  playerCollider = physics.createCollider(RAPIER.ColliderDesc.capsule(0.54, 0.34), playerBody);
  controller = physics.createCharacterController(0.027);
  physics.step();
}

function configureChoices(attribute, select) {
  const buttons = [...document.querySelectorAll(`[data-${attribute}]`)];
  buttons.forEach(button => button.addEventListener('click', () => {
    buttons.forEach(other => other.setAttribute('aria-pressed', String(button === other)));
    select(button.dataset[attribute]);
  }));
}
configureChoices('mode', mode => { selectedMode = mode; });
configureChoices('hero', hero => { selectedHero = hero; });

function setPhase(next) {
  phase = next;
  for (const id of ['menu', 'pause', 'result']) $(id).hidden = phase !== id;
  $('hud').hidden = phase !== 'play';
  viewmodel.visible = phase === 'play' && !xrSession;
  flashlight.intensity = phase === 'play' && lightOn ? lampPower : 0;
  document.body.dataset.phase = phase;
  keys.clear();
  triggerHeld = false;
}

function resetView() {
  rig.position.set(0, 0, 9);
  camera.position.set(0, xrSession ? 0 : 1.67, 0);
  camera.rotation.set(0, 0, 0, 'YXZ');
  yaw = pitch = vertical = 0;
  grounded = true;
  playerBody.setTranslation({ x: 0, y: 0.92, z: 9 }, true);
  playerBody.setNextKinematicTranslation({ x: 0, y: 0.92, z: 9 });
  physics.step();
}

function requestMouse() {
  try {
    renderer.domElement.requestPointerLock?.()?.catch(() => {});
  } catch { /* Keyboard aiming stays available. */ }
}

function start(lock = true) {
  clearActors();
  shotEffects.clear();
  muzzleLight.intensity = 0;
  world.clear();
  run = newRun(heroes[selectedHero], selectedMode);
  items = stockCampus(world, run.mode);
  zombies = [];
  lightOn = true;
  recoil = recoilSide = flashTime = hurtTime = stepTime = toastTime = 0;
  $('toast').classList.remove('show');
  resetView();
  setPhase('play');
  const encounter = run.mode === 'mission' ? ['fast', 'normal', 'normal', 'fast'] : waves[0];
  spawn(encounter);
  equip(run.weapon);
  updateHUD();
  if (lock) requestMouse();
  notify(run.mode === 'mission' ? 'Найдите пропуск в библиотеке' : 'Волна 1 началась');
}

function spawn(types, points = spawnPoints) {
  const survivors = points.filter(([x, z]) => Math.hypot(x - rig.position.x, z - rig.position.z) > 6);
  const places = survivors.length >= types.length ? survivors : points;
  types.forEach((type, i) => {
    const [x, z] = places[i % places.length];
    zombies.push(createZombie(world, type, x, z));
  });
}

function equip(id) {
  run.weapon = id;
  run.reloadUntil = null;
  for (const group of [loadout, ...hands.map(hand => hand.models)]) {
    for (const [key, entry] of Object.entries(group)) {
      entry.model.visible = id === key;
      entry.flare.visible = false;
      poseWeapon(entry, 0, 0);
    }
  }
  flashTime = 0;
  recoil = recoilSide = 0;
  muzzleLight.intensity = 0;
  for (const button of document.querySelectorAll('[data-weapon]')) {
    button.classList.toggle('current', button.dataset.weapon === id);
  }
  $('weapon-icon').querySelector('path').setAttribute('d', weaponIcons[id]);
}

function notify(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  toastTime = 2.4;
}

function reload() {
  const w = weapons[run.weapon];
  const stock = run.stock[run.weapon];
  if (run.reloadUntil !== null || stock.ammo === w.clip || !stock.reserve) return;
  run.reloadRounds = Math.min(w.clip - stock.ammo, stock.reserve);
  const perShellDelay = run.weapon === 'shotgun' ? (run.reloadRounds - 1) * 0.24 : 0;
  run.reloadDuration = (w.reload + perShellDelay) * run.hero.reload;
  run.reloadUntil = run.elapsed + run.reloadDuration;
  sounds.reload.play();
}

function ancestor(object, key) {
  for (let o = object; o; o = o.parent) {
    if (o.userData[key]) return o.userData[key];
  }
  return null;
}

function setRay(source, spread = 0) {
  if (source) {
    source.updateWorldMatrix(true, false);
    source.getWorldPosition(impactRay.ray.origin);
    aim.set((Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread * 2, -1);
    impactRay.ray.direction.copy(aim).transformDirection(source.matrixWorld);
  } else {
    camera.updateWorldMatrix(true, false);
    shotAim.set((Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread * 2);
    impactRay.setFromCamera(shotAim, camera);
  }
}

function hitZombie(zombie, damage) {
  if (zombie.dead) return;
  zombie.hp -= damage;
  zombie.hit = 0.16;
  $('crosshair').classList.add('hit');
  if (zombie.hp > 0) return;
  zombie.dead = 0.001;
  run.kills++;
  run.score += zombie.config.score;
}

function takeDamage(amount) {
  run.health = Math.max(0, run.health - amount);
  hurtTime = 0.48;
  sounds.damage.play();
}

function useUp(item) {
  item.used = true;
  world.remove(item.mesh);
}

function explode(item) {
  const point = item.mesh.position;
  useUp(item);
  sounds.blast.play();
  const burst = new T.PointLight(0xff721e, 155, 14, 1.8);
  burst.position.copy(point).y = 0.9;
  world.add(burst);
  burst.userData.burst = 0.32;
  for (const z of zombies) {
    const p = z.group.position;
    if (p.distanceTo(point) < 5.4 && navigation.clear(point.x, point.z, p.x, p.z, 0.10)) hitZombie(z, 112);
  }
  if (rig.position.distanceTo(point) < 2) takeDamage(16);
}

function shoot(source) {
  if (phase !== 'play') return;
  const w = weapons[run.weapon];
  if (!takeRound(run)) {
    if (!run.stock[run.weapon].ammo) reload();
    return;
  }
  const style = fireStyles[run.weapon];
  recoil = Math.min(0.34, recoil * 0.44 + style.kick);
  recoilSide = T.MathUtils.clamp(recoilSide + (Math.random() - 0.46) * style.yaw, -0.03, 0.03);
  flashTime = style.flash;
  const entry = source ? hands.find(hand => hand.hand === source)?.models[run.weapon] : loadout[run.weapon];
  if (entry) {
    entry.muzzle.getWorldPosition(muzzlePoint);
    entry.flare.rotation.z = Math.random() * Math.PI;
    entry.flare.scale.setScalar(style.flare * (0.87 + Math.random() * 0.26));
  } else {
    source.getWorldPosition(muzzlePoint);
  }
  muzzleLight.position.copy(muzzlePoint);
  sounds[run.weapon].play();
  world.updateMatrixWorld();
  const shootables = [...campus.occluders, ...zombies.filter(z => !z.dead).map(z => z.group), ...items.filter(item => !item.used && item.type === 'barrel').map(item => item.mesh)];
  impactRay.far = w.range * run.hero.range;
  for (let i = 0; i < (w.pellets ?? 1); i++) {
    setRay(source, w.spread);
    const hit = impactRay.intersectObjects(shootables, true).find(result => {
      const z = ancestor(result.object, 'zombie');
      const item = ancestor(result.object, 'item');
      return !z?.dead && !item?.used;
    });
    const zombie = hit && ancestor(hit.object, 'zombie');
    shotEffects.shoot(muzzlePoint, impactRay.ray, hit, impactRay.far, style, Boolean(zombie));
    if (!hit) continue;
    const item = ancestor(hit.object, 'item');
    if (item) explode(item);
    if (zombie) hitZombie(zombie, w.damage);
  }
}

function closestItem(source) {
  impactRay.far = 3.35;
  setRay(source);
  const candidates = items.filter(item => !item.used && (item.type !== 'power' || run.mission === 'power'));
  const hit = impactRay.intersectObjects([...campus.occluders, ...candidates.map(i => i.mesh)], true)[0];
  const pointed = hit && ancestor(hit.object, 'item');
  if (pointed || source) return pointed;
  const p = rig.position;
  return candidates.filter(item => item.type !== 'barrel' && navigation.clear(p.x, p.z, item.mesh.position.x, item.mesh.position.z, 0.12))
    .find(item => Math.hypot(item.mesh.position.x - p.x, item.mesh.position.z - p.z) < 1.65);
}

function interact(source) {
  if (phase !== 'play') return;
  const item = closestItem(source);
  if (!item) return;
  if (item.type === 'medkit') {
    const restored = heal(run, 35);
    if (!restored) { notify('Здоровье уже полное'); return; }
    notify(`Аптечка: +${restored} HP`);
  } else if (item.type === 'ammo') {
    for (const id of Object.keys(weapons)) run.stock[id].reserve += Math.ceil(weapons[id].clip * 1.5);
    notify('Боеприпасы пополнены');
  } else if (item.type === 'keycard') {
    run.mission = 'power';
    run.score += 250;
    spawn(['fast', 'normal', 'fast'], [[12, -17], [4, -11], [-5, 1], [0, -23]]);
    notify('Пропуск получен');
  } else if (item.type === 'power') {
    run.mission = 'exit';
    run.extraction = true;
    run.score += 250;
    spawn(['tank', 'fast', 'normal'], [[3, -25], [-3, -22], [1, -12], [13, 0]]);
    notify('Эвакуация открыта');
  } else if (item.type === 'barrel') {
    explode(item);
    return;
  }
  sounds.pickup.play();
  useUp(item);
}

function locomotion(dt) {
  const turn = Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'));
  const tilt = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'));
  yaw += turn * dt * 1.85;
  pitch = T.MathUtils.clamp(pitch + tilt * dt * 1.55, -1.3, 1.3);
  if (!xrSession) camera.rotation.set(pitch, yaw, 0, 'YXZ');
  const axes = hands.find(hand => hand.source?.handedness === 'left')?.source?.gamepad?.axes;
  const analog = value => Math.abs(value ?? 0) > 0.19 ? value : 0;
  move.set(
    Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + analog(axes?.at(-2)),
    0, Number(keys.has('KeyS')) - Number(keys.has('KeyW')) + analog(axes?.at(-1)),
  );
  if (move.lengthSq() > 1) move.normalize();
  const moving = move.lengthSq() > 0.01;
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = run.hero.speed * (sprint ? 1.37 : 1);
  if (xrSession) {
    renderer.xr.getCamera().getWorldDirection(aim);
  }
  const angle = xrSession ? Math.atan2(-aim.x, -aim.z) : yaw;
  move.applyAxisAngle(up, angle).multiplyScalar(speed * dt);
  vertical -= 15 * dt;
  controller.computeColliderMovement(playerCollider, { x: move.x, y: vertical * dt, z: move.z });
  const delta = controller.computedMovement();
  const p = playerBody.translation();
  grounded = controller.computedGrounded();
  if (grounded) vertical = 0;
  if (vertical > 0 && delta.y < vertical * dt * 0.5) vertical = 0;
  playerBody.setNextKinematicTranslation({ x: p.x + delta.x, y: p.y + delta.y, z: p.z + delta.z });
  physics.timestep = dt;
  physics.step();
  const next = playerBody.translation();
  rig.position.set(next.x, Math.max(0, next.y - 0.91), next.z);
  if (!xrSession) camera.position.y = 1.67 + (moving && grounded ? Math.sin(run.elapsed * speed * 2.55) * 0.033 : 0);
  stepTime -= dt;
  if (moving && grounded && Math.hypot(delta.x, delta.z) > 0.002 && stepTime <= 0) {
    stepTime = sprint ? 0.28 : 0.39;
    sounds.step.play();
  }
  return moving;
}

function updateZombies(dt) {
  if (xrSession) renderer.xr.getCamera().getWorldPosition(head);
  else head.copy(rig.position);
  navigation.update(head.x, head.z);
  for (const z of zombies) {
    if (z.dead) {
      animateZombie(z, dt, 0);
      if (z.dead > 1.45) removeZombie(z);
      continue;
    }
    const p = z.group.position;
    const distance = Math.hypot(head.x - p.x, head.z - p.z);
    const canAttack = distance < 1.5 && navigation.clear(p.x, p.z, head.x, head.z, 0.12);
    z.attack = Math.max(0, z.attack - dt);
    let pace = 0;
    if (z.windup > 0) {
      z.windup = Math.max(0, z.windup - dt);
      if (!z.windup && canAttack && rig.position.y < 0.75) takeDamage(z.config.damage);
    } else if (canAttack) {
      z.group.rotation.y = Math.atan2(head.x - p.x, head.z - p.z);
      if (!z.attack) {
        z.windup = z.type === 'fast' ? 0.26 : 0.43;
        z.attack = z.type === 'fast' ? 0.92 : 1.32;
        if (!sounds.zombie.playing()) sounds.zombie.play();
      }
    } else {
      const [nextX, nextZ] = navigation.waypoint(p.x, p.z, head.x, head.z);
      let dx = nextX - p.x, dz = nextZ - p.z;
      const length = Math.hypot(dx, dz);
      if (length > 0.01) {
        dx /= length;
        dz /= length;
        for (const other of zombies) {
          if (other === z || other.dead) continue;
          const nearX = p.x - other.group.position.x, nearZ = p.z - other.group.position.z;
          const near = Math.hypot(nearX, nearZ);
          if (near > 0.01 && near < 0.76) {
            dx += nearX * (0.76 - near) / near;
            dz += nearZ * (0.76 - near) / near;
          }
        }
        const distanceStep = Math.min(length, z.config.speed * dt);
        const nx = p.x + dx * distanceStep, nz = p.z + dz * distanceStep;
        if (!navigation.blocks(nx, nz, 0.36)) {
          p.set(nx, p.y, nz);
          z.group.rotation.y = Math.atan2(dx, dz);
          pace = z.config.speed;
        }
      }
    }
    animateZombie(z, dt, pace);
  }
  zombies = zombies.filter(z => z.dead <= 1.45);
}

function progression(dt) {
  if (run.health <= 0) { finish(false); return; }
  if (run.mode === 'survival' && !run.extraction && !zombies.some(z => !z.dead)) {
    if (run.wave === waves.length - 1) {
      run.extraction = true;
      notify('Все волны отбиты. Идите к эвакуации');
    } else {
      if (run.intermission === null) { run.intermission = 4; notify('Волна отбита. Пополните запасы'); }
      run.intermission -= dt;
      if (run.intermission <= 0) {
        run.intermission = null;
        run.wave++;
        for (const [type, x] of [['ammo', 2.8], ['medkit', -2.4]]) {
          if (!items.some(item => item.type === type && !item.used && item.mesh.position.x === x && item.mesh.position.z === 7)) {
            items.push(makeItem(world, type, x, 7));
          }
        }
        spawn(waves[run.wave]);
        notify(`Волна ${run.wave + 1} началась`);
      }
    }
  }
  if (run.extraction && Math.abs(rig.position.x) < 2.55 && Math.abs(rig.position.z + 27) < 1.9) finish(true);
}

function updateHUD() {
  const supply = run.stock[run.weapon];
  $('hero-value').textContent = run.hero.name;
  $('health-value').textContent = `${run.health} / ${run.hero.hp}`;
  $('health-fill').style.width = `${100 * run.health / run.hero.hp}%`;
  $('health-fill').classList.toggle('low', run.health < run.hero.hp * 0.3);
  $('weapon-value').textContent = weapons[run.weapon].name;
  $('ammo-value').textContent = run.reloadUntil !== null ? '…' : supply.ammo;
  $('reserve-value').textContent = supply.reserve;
  $('kills-value').textContent = run.kills;
  $('time-value').textContent = formatTime(run.elapsed);
  $('flashlight-indicator').textContent = lightOn ? 'F · ФОНАРЬ ВКЛ' : 'F · ФОНАРЬ ВЫКЛ';
  $('flashlight-indicator').classList.toggle('off', !lightOn);
  $('mode-value').textContent = run.mode === 'mission' ? 'МИССИЯ · НОЧНАЯ СМЕНА' : `ВЫЖИВАНИЕ · ВОЛНА ${run.wave + 1}/${waves.length}`;
  const target = run.extraction ? 'exit' : run.mode === 'mission' ? run.mission : null;
  $('objective-value').textContent = target ? objectives[target] : run.intermission !== null
    ? `Следующая волна через ${Math.ceil(run.intermission)} с`
    : `Противников осталось: ${zombies.filter(z => !z.dead).length}`;
  $('waypoint').hidden = !target;
  if (target) {
    const [x, z] = targets[target];
    const angle = -Math.atan2(x - rig.position.x, -(z - rig.position.z)) - yaw;
    $('waypoint-arrow').style.transform = `rotate(${-angle}rad)`;
    $('waypoint-distance').textContent = `${Math.round(Math.hypot(x - rig.position.x, z - rig.position.z))} м`;
  }
}

function formatTime(seconds) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map(n => String(n).padStart(2, '0')).join(':');
}

function pause() {
  if (phase !== 'play' || xrSession) return;
  setPhase('pause');
  if (document.pointerLockElement) document.exitPointerLock();
}

function finish(success) {
  if (success) run.score += 500;
  setPhase('result');
  if (document.pointerLockElement) document.exitPointerLock();
  $('result-heading').textContent = success ? 'Эвакуация успешна' : 'Связь потеряна';
  $('result-copy').textContent = `${run.hero.name} · ${run.kills} противников · ${run.score} очков · ${formatTime(run.elapsed)}`;
  xrSession?.end().catch(() => {});
}

function menu() {
  setPhase('menu');
  shotEffects.clear();
  muzzleLight.intensity = 0;
  clearActors();
  world.clear();
  run = null;
  if (physics) resetView();
}

function removeZombie(zombie) {
  world.remove(zombie.group);
  zombie.skin.dispose();
  zombie.jacket.dispose();
}

function clearActors() {
  zombies.forEach(removeZombie);
  zombies = [];
}

function toggleFlashlight(source) {
  if (phase !== 'play') return;
  lightOn = !lightOn;
  if (source) source.add(flashlight, flashlight.target);
  flashlight.intensity = lightOn ? lampPower : 0;
}

for (let i = 0; i < 2; i++) {
  const hand = renderer.xr.getController(i);
  const models = makeLoadout(hand, true);
  for (const { model } of Object.values(models)) model.visible = false;
  const info = { hand, models, source: null, fire: false };
  hand.addEventListener('connected', event => {
    info.source = event.data;
    if (run) equip(run.weapon);
  });
  hand.addEventListener('disconnected', () => { info.source = null; info.fire = false; });
  hand.addEventListener('selectstart', () => {
    if (info.source?.handedness === 'left') toggleFlashlight(hand);
    else { info.fire = true; shoot(hand); }
  });
  hand.addEventListener('selectend', () => { info.fire = false; });
  hand.addEventListener('squeezestart', () => {
    if (phase !== 'play') return;
    if (info.source?.handedness === 'right') reload();
    else interact(hand);
  });
  rig.add(hand);
  hands.push(info);
}

async function enterVR() {
  if (xrPending || !physics) return;
  xrPending = true;
  $('menu-status').textContent = 'Подключение гарнитуры…';
  try {
    xrSession = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
    xrSession.addEventListener('end', () => {
      xrSession = null;
      for (const hand of hands) hand.fire = false;
      camera.add(flashlight, flashlight.target);
      camera.position.set(0, 1.67, 0);
      if (phase === 'play') pause();
    }, { once: true });
    await renderer.xr.setSession(xrSession);
    start(false);
    $('menu-status').textContent = '';
  } catch {
    xrSession?.end().catch(() => {});
    xrSession = null;
    $('menu-status').textContent = 'VR не удалось запустить. Проверьте гарнитуру или выберите Desktop.';
  } finally {
    xrPending = false;
  }
}

$('start-button').onclick = () => { if (physics && !xrPending) start(); };
$('phone-button').onclick = () => {
  if (xrPending || xrSession) return;
  phoneMode ??= createPhoneMode(renderer, () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.4));
    setPhase('menu');
    $('phone-button').focus();
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.15));
  setPhase('phone');
  phoneMode.open(heroes[selectedHero].hp);
};
$('vr-button').onclick = enterVR;
$('resume-button').onclick = () => { setPhase('play'); requestMouse(); };
$('restart-button').onclick = () => start();
for (const button of document.querySelectorAll('[data-menu]')) button.onclick = menu;
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && phase === 'play' && document.hasFocus()) pause();
});
addEventListener('blur', () => { if (phase === 'play' && !xrSession) pause(); });
addEventListener('keydown', e => {
  if (phase !== 'play' || xrSession) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Escape') pause();
  if (e.code === 'Space' && grounded) vertical = 5.45;
  if (e.code === 'KeyR') reload();
  if (e.code === 'KeyF') toggleFlashlight();
  if (e.code === 'KeyE') interact();
  if (e.code === 'Enter') shoot();
  const id = Object.keys(weapons).find(id => e.code === 'Digit' + weapons[id].key);
  if (id && id !== run.weapon) equip(id);
});
addEventListener('keyup', e => keys.delete(e.code));
renderer.domElement.addEventListener('pointerdown', e => {
  if (phase !== 'play' || xrSession || e.button !== 0) return;
  triggerHeld = true;
  shoot();
});
addEventListener('pointerup', () => { triggerHeld = false; });
addEventListener('mousemove', e => {
  if (phase !== 'play' || xrSession || document.pointerLockElement !== renderer.domElement) return;
  yaw -= e.movementX * 0.0022;
  pitch = T.MathUtils.clamp(pitch - e.movementY * 0.0022, -1.3, 1.3);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  phoneMode?.resize();
});

let menuTime = 0;
function frame(_time, xrFrame) {
  const dt = Math.max(0.001, Math.min(clock.getDelta(), 0.04));
  if (phase === 'phone' && phoneMode?.render(dt, xrFrame)) return;
  if (phase === 'menu') {
    menuTime += dt;
    rig.position.set(0, 0, 7.8);
    camera.position.set(Math.sin(menuTime * 0.28) * 0.55 + 0.5, 2.15, 0);
    camera.lookAt(-5.9, 2.77, -8);
  }
  if (phase === 'play') {
    run.elapsed += dt;
    const moving = locomotion(dt);
    if (run.reloadUntil !== null && run.elapsed >= run.reloadUntil) { finishReload(run); sounds.reload.play(); }
    if (weapons[run.weapon].auto && (triggerHeld || keys.has('Enter'))) shoot();
    for (const { source, models, hand, fire } of hands) {
      models[run.weapon].model.visible = Boolean(xrSession && source && source.handedness !== 'left');
      if (xrSession && fire && weapons[run.weapon].auto) shoot(hand);
    }
    if (run.elapsed >= 1.5) updateZombies(dt);
    progression(dt);
    if (phase === 'play') {
      recoil *= Math.exp(-dt * 12);
      recoilSide *= Math.exp(-dt * 9);
      flashTime = Math.max(0, flashTime - dt);
      hurtTime = Math.max(0, hurtTime - dt);
      const progress = run.reloadUntil === null ? 0 : 1 - (run.reloadUntil - run.elapsed) / run.reloadDuration;
      const reloadShift = Math.sin(Math.PI * progress);
      const bob = moving ? Math.sin(run.elapsed * 11) * 0.016 : 0;
      viewmodel.position.set(0.27 + bob - reloadShift * 0.135, -0.285 + reloadShift * 0.075, -0.56 + recoil * 0.33);
      viewmodel.rotation.set(recoil * 0.88 - reloadShift * 0.27, -0.20 + reloadShift * 0.62 + recoilSide * 1.6, reloadShift * -0.44 - recoilSide * 0.51);
      if (!xrSession) camera.rotation.set(pitch + recoil * 0.11, yaw + recoilSide * 0.77, 0, 'YXZ');
      for (const models of [loadout, ...hands.map(hand => hand.models)]) {
        poseWeapon(models[run.weapon], progress, recoil, run.reloadRounds);
        models[run.weapon].flare.visible = flashTime > 0;
      }
      muzzleLight.intensity = flashTime * fireStyles[run.weapon].flare * 445;
      $('damage').style.opacity = String(hurtTime * 1.45);
      if (!flashTime) $('crosshair').classList.remove('hit');
      if (toastTime > 0 && (toastTime -= dt) <= 0) $('toast').classList.remove('show');
      world.updateMatrixWorld();
      const item = !xrSession && closestItem();
      $('interaction-prompt').hidden = !item;
      if (item) $('interaction-label').textContent = itemNames[item.type];
      updateHUD();
    }
    for (const light of world.children.filter(o => o.userData.burst)) {
      light.userData.burst -= dt;
      light.intensity *= 0.84;
      if (light.userData.burst <= 0) world.remove(light);
    }
  }
  if (phase === 'play' || phase === 'result') shotEffects.update(dt, renderer.getPixelRatio());
  if (phase !== 'play') muzzleLight.intensity = 0;
  campus.portal.material.opacity = run?.extraction ? 0.29 + Math.sin(menuTime * 2 + run.elapsed * 4) * 0.08 : 0.06;
  campus.exitLight.color.setHex(run?.extraction ? 0x63efd0 : 0xffa760);
  renderer.render(scene, camera);
}

setPhase('menu');
renderer.setAnimationLoop(frame);
preparePhysics().then(() => {
  $('start-button').disabled = false;
  $('menu-status').textContent = '';
  navigator.xr?.isSessionSupported('immersive-vr').then(supported => { $('vr-button').disabled = !supported; }).catch(() => {});
}).catch(error => {
  console.error(error);
  $('menu-status').textContent = 'Не удалось загрузить физику. Обновите страницу.';
});
