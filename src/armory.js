import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function grain(style) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#bfc0c0';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 128, y = Math.random() * 128;
    const tone = Math.random() > 0.55 ? 237 : 42;
    ctx.fillStyle = `rgba(${tone},${tone},${tone},${Math.random() * 0.22})`;
    ctx.fillRect(x, y, style === 'wood' ? 18 + Math.random() * 90 : 1 + Math.random() * 12, style === 'fabric' ? 2 : 1);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

const wearMap = grain('metal');
const steel = new T.MeshStandardMaterial({ color: 0x79828a, map: wearMap, roughness: 0.39, metalness: 0.53 });
const black = new T.MeshStandardMaterial({ color: 0x3a4347, map: wearMap, roughness: 0.62, metalness: 0.28 });
const edge = new T.MeshStandardMaterial({ color: 0x929c9f, roughness: 0.44, metalness: 0.52 });
const bore = new T.MeshBasicMaterial({ color: 0x090c0e });
const wood = new T.MeshStandardMaterial({ color: 0xb87346, map: grain('wood'), roughness: 0.49, metalness: 0.04 });
const cloth = new T.MeshStandardMaterial({ color: 0x3d4943, map: grain('fabric'), roughness: 0.94 });
const glove = new T.MeshStandardMaterial({ color: 0x484b40, map: wearMap, roughness: 0.79 });
const rubber = new T.MeshStandardMaterial({ color: 0x252b2a, roughness: 0.69 });
const brass = new T.MeshStandardMaterial({ color: 0xc69446, roughness: 0.39, metalness: 0.55 });
const red = new T.MeshStandardMaterial({ color: 0xa92d25, roughness: 0.48 });
const marker = new T.MeshBasicMaterial({ color: 0xb8cfc0 });
const spark = new T.MeshBasicMaterial({ color: 0xffad58, transparent: true, opacity: 0.65, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
const sparkCore = new T.MeshBasicMaterial({ color: 0xfff5c9, transparent: true, opacity: 0.9, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
const rounded = new RoundedBoxGeometry(1, 1, 1, 2, 0.12);
const sphere = new T.SphereGeometry(1, 12, 8);
const cylinder = new T.CylinderGeometry(1, 1, 1, 18);
const flareShape = new T.OctahedronGeometry(1);

function mesh(group, geometry, mat, x, y, z, w, h, d) {
  const object = new T.Mesh(geometry, mat);
  object.position.set(x, y, z);
  object.scale.set(w, h, d);
  group.add(object);
  return object;
}

function block(g, m, x, y, z, w, h, d) {
  return mesh(g, rounded, m, x, y, z, w, h, d);
}

function tube(g, m, x, y, z, radius, length) {
  const object = mesh(g, cylinder, m, x, y, z, radius, length, radius);
  object.rotation.x = Math.PI / 2;
  return object;
}

// Profiles are drawn along the model's length, then extruded across its width.
function profile(group, mat, points, width, bevel = 0.006) {
  const shape = new T.Shape();
  points.forEach(([z, y], i) => i ? shape.lineTo(-z, y) : shape.moveTo(-z, y));
  shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1,
  });
  geometry.translate(0, 0, -width / 2);
  geometry.rotateY(Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.9 + 0.23, uv.getY(i) * 3 + 0.42);
  const object = new T.Mesh(geometry, mat);
  group.add(object);
  return object;
}

function triggerGuard(group, z) {
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(0, -0.015, z + 0.047), new T.Vector3(0, -0.086, z + 0.026),
    new T.Vector3(0, -0.089, z - 0.059), new T.Vector3(0, -0.025, z - 0.078),
  ]);
  group.add(new T.Mesh(new T.TubeGeometry(curve, 12, 0.009, 6, false), black));
  block(group, edge, 0, -0.037, z - 0.008, 0.018, 0.061, 0.012).rotation.x = -0.30;
}

function sides(group, x, y, z) {
  for (const side of [-1, 1]) {
    const screw = mesh(group, cylinder, edge, side * x, y, z, 0.0065, 0.004, 0.0065);
    screw.rotation.z = Math.PI / 2;
  }
}

function aperture(group, y, z, radius) {
  tube(group, edge, 0, y, z + 0.011, radius, 0.026);
  tube(group, bore, 0, y, z - 0.003, radius * 0.68, 0.003);
  block(group, black, 0, y + radius + 0.011, z + 0.037, 0.029, 0.019, 0.031);
  block(group, marker, 0, y + radius + 0.021, z + 0.036, 0.007, 0.004, 0.013);
}

function pistol(model) {
  const upper = new T.Group();
  model.add(upper);
  profile(upper, steel, [[0.092, 0.04], [0.07, 0.122], [-0.41, 0.122], [-0.45, 0.092], [-0.45, 0.038], [-0.15, 0.038]], 0.087);
  profile(model, black, [[0.12, 0.033], [-0.37, 0.038], [-0.37, -0.003], [-0.17, -0.022], [-0.067, -0.035], [0.106, -0.016]], 0.078);
  profile(model, black, [[0.101, 0.027], [-0.045, -0.018], [0.013, -0.216], [0.143, -0.183]], 0.071);
  for (const side of [-1, 1]) {
    const grip = block(model, rubber, side * 0.037, -0.106, 0.053, 0.011, 0.143, 0.103);
    grip.rotation.x = 0.27;
    for (let i = 0; i < 9; i++) block(upper, black, side * 0.048, 0.082, 0.061 - i * 0.012, 0.004, 0.060, 0.005);
    block(upper, bore, side * 0.045, 0.082, -0.105, 0.006, 0.034, 0.095);
  }
  sides(model, 0.043, -0.075, 0.061);
  sides(model, 0.043, -0.157, 0.086);
  triggerGuard(model, -0.122);
  aperture(upper, 0.077, -0.451, 0.022);
  block(upper, black, 0, 0.130, 0.045, 0.071, 0.014, 0.027);
  const magazine = new T.Group();
  magazine.position.set(0, -0.190, 0.075);
  profile(magazine, steel, [[0.056, -0.024], [-0.058, -0.024], [-0.088, 0.103], [0.016, 0.129]], 0.053);
  block(magazine, black, 0, -0.025, 0, 0.072, 0.02, 0.133);
  model.add(magazine);
  return { action: upper, magazine, support: [-0.052, -0.082, -0.03], muzzle: [0, 0.077, -0.464] };
}

function shotgun(model) {
  profile(model, black, [[0.43, 0.049], [0.29, 0.096], [0.058, 0.067], [-0.055, 0.023], [-0.04, -0.103], [0.051, -0.114], [0.148, -0.061], [0.433, -0.126]], 0.089, 0.012);
  block(model, rubber, 0, -0.034, 0.441, 0.109, 0.181, 0.028);
  profile(model, steel, [[0.06, 0.056], [-0.042, 0.133], [-0.351, 0.138], [-0.405, 0.109], [-0.405, -0.008], [-0.034, -0.013]], 0.097);
  tube(model, steel, 0, 0.093, -0.701, 0.031, 0.619);
  tube(model, black, 0, 0.025, -0.52, 0.026, 0.35);
  aperture(model, 0.093, -1.014, 0.031);
  triggerGuard(model, -0.096);
  for (const side of [-1, 1]) {
    block(model, bore, side * 0.052, 0.089, -0.234, 0.008, 0.039, 0.137);
    block(model, edge, side * 0.056, 0.091, -0.211, 0.011, 0.014, 0.058);
  }
  sides(model, 0.052, 0.038, -0.082);
  const action = new T.Group();
  model.add(action);
  tube(action, black, 0, 0.023, -0.563, 0.068, 0.262);
  for (let i = 0; i < 15; i++) tube(action, rubber, 0, 0.023, -0.45 - i * 0.0155, 0.071, 0.006);
  const shell = new T.Group();
  tube(shell, red, 0, 0, -0.043, 0.013, 0.077);
  tube(shell, brass, 0, 0, -0.007, 0.0134, 0.016);
  shell.visible = false;
  model.add(shell);
  return { action, shell, support: [-0.035, -0.034, -0.55], muzzle: [0, 0.093, -1.032] };
}

function rifle(model) {
  profile(model, wood, [[0.41, 0.069], [0.274, 0.098], [0.056, 0.067], [-0.046, 0.082], [-0.058, -0.011], [0.077, -0.025], [0.414, -0.104]], 0.080, 0.010);
  block(model, black, 0, -0.013, 0.419, 0.096, 0.185, 0.027);
  profile(model, black, [[0.067, 0.10], [-0.385, 0.104], [-0.40, -0.027], [-0.299, -0.043], [-0.116, -0.034], [0.065, -0.022]], 0.104);
  profile(model, steel, [[0.057, 0.10], [0.022, 0.152], [-0.33, 0.158], [-0.396, 0.106], [-0.38, 0.081], [0.052, 0.083]], 0.088);
  profile(model, wood, [[0.042, -0.04], [-0.062, -0.046], [0.005, -0.211], [0.085, -0.179]], 0.069);
  profile(model, wood, [[-0.37, 0.065], [-0.612, 0.076], [-0.64, 0.045], [-0.621, 0.0], [-0.41, -0.004], [-0.37, 0.017]], 0.097, 0.009);
  tube(model, wood, 0, 0.103, -0.493, 0.054, 0.217);
  tube(model, steel, 0, 0.068, -0.726, 0.022, 0.338);
  tube(model, black, 0, 0.117, -0.66, 0.021, 0.133);
  block(model, steel, 0, 0.124, -0.818, 0.039, 0.090, 0.041);
  aperture(model, 0.068, -0.904, 0.025);
  block(model, bore, 0.054, 0.086, -0.268, 0.008, 0.048, 0.171);
  const action = new T.Group();
  block(action, edge, 0.065, 0.089, -0.25, 0.029, 0.025, 0.067);
  model.add(action);
  for (const z of [0.02, -0.12, -0.32]) sides(model, 0.061, 0.032, z);
  triggerGuard(model, -0.114);
  const magazine = new T.Group();
  magazine.position.set(0, -0.035, -0.24);
  profile(magazine, black, [[0.054, 0.033], [-0.065, 0.03], [-0.075, -0.095], [-0.12, -0.195], [-0.18, -0.242], [-0.115, -0.312], [-0.035, -0.25], [0.016, -0.168], [0.048, -0.068]], 0.069);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const line = new T.CatmullRomCurve3([[0.022, -0.04], [0.015, -0.12], [-0.015, -0.19], [-0.07, -0.251]].map(([z, y]) => new T.Vector3(side * 0.041, y, z - i * 0.025)));
    magazine.add(new T.Mesh(new T.TubeGeometry(line, 8, 0.004, 5, false), steel));
  }
  model.add(magazine);
  return { action, magazine, support: [-0.039, -0.045, -0.483], muzzle: [0, 0.068, -0.924] };
}

function hand(group, mirrored) {
  const grip = new T.Group();
  grip.scale.x = mirrored ? -1 : 1;
  group.add(grip);
  const palm = mesh(grip, sphere, glove, 0, 0, 0, 0.049, 0.038, 0.071);
  block(grip, rubber, 0.006, -0.028, -0.006, 0.08, 0.021, 0.082);
  for (let i = 0; i < 4; i++) {
    const finger = mesh(grip, sphere, glove, -0.027 + i * 0.019, 0.005 + i * 0.004, -0.057 + i * 0.004, 0.011, 0.019, 0.035 - i * 0.002);
    finger.rotation.x = -0.52 - i * 0.11;
    block(grip, rubber, -0.027 + i * 0.019, -0.01 + i * 0.004, -0.062 + i * 0.003, 0.018, 0.012, 0.02);
  }
  mesh(grip, sphere, glove, -0.042, 0.018, 0.013, 0.022, 0.018, 0.047).rotation.y = -0.64;
  palm.rotation.y = 0.06;
  return grip;
}

const armUp = new T.Vector3(0, 0, 1);
const armVector = new T.Vector3();
const wrist = new T.Vector3();
const rightElbow = new T.Vector3(0.22, -0.28, 0.30);
const leftElbow = new T.Vector3(-0.38, -0.25, 0.23);
const startPosition = new T.Vector3();
const actionGrip = new T.Vector3();
const reloadStep = (from, to, time) => T.MathUtils.smoothstep(time, from, to);

function forearm(group) {
  return {
    sleeve: mesh(group, sphere, cloth, 0, 0, 0, 0.062, 0.059, 0.23),
    cuff: block(group, rubber, 0, 0, 0, 0.092, 0.081, 0.052),
  };
}

function poseArm(arm, grip, elbow) {
  wrist.set(0, -0.006, 0.049).applyEuler(grip.rotation).add(grip.position);
  armVector.subVectors(elbow, wrist);
  arm.sleeve.position.copy(wrist).addScaledVector(armVector, 0.47);
  arm.sleeve.scale.z = armVector.length() * 0.61;
  arm.sleeve.quaternion.setFromUnitVectors(armUp, armVector.normalize());
  arm.cuff.position.copy(wrist).addScaledVector(armVector, 0.013);
  arm.cuff.quaternion.copy(arm.sleeve.quaternion);
}

export function makeLoadout(parent, inVR = false) {
  return Object.fromEntries(Object.entries({ pistol, shotgun, rifle }).map(([id, build]) => {
    const model = new T.Group();
    parent.add(model);
    const parts = build(model);
    const muzzle = new T.Object3D();
    muzzle.position.set(...parts.muzzle);
    model.add(muzzle);
    const flare = new T.Group();
    muzzle.add(flare);
    mesh(flare, flareShape, spark, 0, 0, -0.11, 0.075, 0.074, 0.29);
    mesh(flare, flareShape, sparkCore, 0, 0, -0.05, 0.038, 0.042, 0.18);
    flare.visible = false;
    const entry = { id, model, ...parts, flare, muzzle, magazineHome: parts.magazine?.position.clone() };
    if (!inVR) {
      entry.right = hand(model, false);
      entry.left = hand(model, true);
      entry.rightArm = forearm(model);
      entry.leftArm = forearm(model);
      poseWeapon(entry, 0, 0);
    }
    return [id, entry];
  }));
}

export function poseWeapon(entry, reloadProgress, kick, reloadRounds = 1) {
  const { id, action, magazine, magazineHome, shell, support, left, right } = entry;
  const p = reloadProgress;
  const cycle = Math.sin(Math.PI * reloadStep(0.73, 0.95, p));
  const shotCycle = kick > 0.09 ? Math.min(1, kick * 6) : 0;
  action.position.z = id === 'shotgun' ? cycle * 0.15 + Math.sin(Math.PI * shotCycle * 0.84) * 0.11 : cycle * 0.077 + shotCycle * 0.045;
  const reach = reloadStep(0.04, 0.27, p) * (1 - reloadStep(0.80, 1, p));
  if (magazine) {
    const withdrawn = reloadStep(0.17, 0.40, p) * (1 - reloadStep(0.48, 0.68, p));
    magazine.position.copy(magazineHome);
    magazine.position.x -= withdrawn * 0.08;
    magazine.position.y -= withdrawn * 0.39;
    magazine.position.z += withdrawn * 0.052;
    magazine.rotation.x = withdrawn * -0.20;
    magazine.rotation.z = withdrawn * 0.14;
  }
  if (shell) {
    const sequence = T.MathUtils.clamp((p - 0.16) / 0.52, 0, 1) * reloadRounds;
    const turn = sequence % 1;
    const insert = reloadStep(0.20, 0.81, turn);
    const reachShell = reloadStep(0, 0.25, turn) * (1 - reloadStep(0.79, 1, turn));
    const handTravel = insert * (1 - reloadStep(0.81, 1, turn));
    shell.visible = p > 0.16 && p < 0.68 && turn > 0.06 && turn < 0.82;
    shell.position.set(-0.055 + handTravel * 0.055, -0.31 + handTravel * 0.296 + reachShell * 0.065, -0.225 - handTravel * 0.045);
    shell.rotation.x = -0.36 + handTravel * 0.36;
  }
  if (!left) return;
  right.position.set(0.036, -0.101, id === 'pistol' ? 0.060 : id === 'rifle' ? 0.044 : -0.003);
  right.rotation.set(-0.32, -0.21, -0.53);
  startPosition.set(...support);
  if (id === 'shotgun') startPosition.z += action.position.z;
  left.position.copy(startPosition);
  if (reach) {
    if (magazine) {
      left.position.set(magazine.position.x - 0.056, magazine.position.y - 0.047, magazine.position.z + 0.021);
    } else {
      left.position.set(shell.position.x - 0.035, shell.position.y - 0.041, shell.position.z + 0.052);
    }
    actionGrip.set(-0.048, id === 'shotgun' ? -0.028 : 0.103, (id === 'shotgun' ? -0.49 : -0.19) + action.position.z);
    left.position.lerp(actionGrip, reloadStep(shell ? 0.68 : 0.63, 0.76, p));
    left.position.lerp(startPosition, 1 - reach);
  }
  left.rotation.set(-0.19 - reach * 0.27, 0.14 + reach * 0.57, 0.51 + reach * 0.77);
  poseArm(entry.leftArm, left, leftElbow);
  poseArm(entry.rightArm, right, rightElbow);
}
