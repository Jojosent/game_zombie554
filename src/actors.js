import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function wornTexture(fabric) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#d2cfca';
  c.fillRect(0, 0, 128, 128);
  let seed = fabric ? 527 : 211;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 75; i++) {
    const x = random() * 128, y = random() * 128, r = random() * 26 + 4;
    const spot = c.createRadialGradient(x, y, 0, x, y, r);
    spot.addColorStop(0, i % 3 ? '#30282427' : '#60372755');
    spot.addColorStop(1, '#35282600');
    c.fillStyle = spot;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 2200; i++) {
    c.fillStyle = i % 2 ? '#27202220' : '#efedd52c';
    c.fillRect(random() * 128, random() * 128, 1 + random() * (fabric ? 4 : 1), 1);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

const pores = wornTexture(false);
const fabric = wornTexture(true);
const mat = (color, map = null) => new T.MeshStandardMaterial({ color, map, roughness: 0.88 });
const grey = mat(0x58544e, fabric);
const denim = mat(0x4b5257, fabric);
const khaki = mat(0x6d5e45, fabric);
const boots = mat(0x26292a, fabric);
const leather = mat(0x4f3c34, fabric);
const shadow = mat(0x342620);
const abrasion = mat(0x673d36, pores);
const teeth = mat(0xa59a7d);
const eyes = new T.MeshStandardMaterial({ color: 0xbbb6a4, emissive: 0x3c3c2c, emissiveIntensity: 0.4 });
const pupil = mat(0x27282a);
const hair = mat(0x393329, fabric);
const ellipsoid = new T.SphereGeometry(1, 14, 9).toNonIndexed();
const taper = new T.CylinderGeometry(1, 0.66, 1, 11).toNonIndexed();
const tile = new T.BoxGeometry(1, 1, 1).toNonIndexed();
const skullShape = ellipsoid.clone();
const vertices = skullShape.getAttribute('position');
for (let i = 0; i < vertices.count; i++) {
  const y = vertices.getY(i);
  vertices.setX(i, vertices.getX(i) * T.MathUtils.lerp(0.72, 1.06, (y + 1) / 2));
  vertices.setZ(i, vertices.getZ(i) + (y < -0.25 ? 0.1 * (y + 0.25) : 0));
}
// The original spherical normals keep shading continuous across the deformed mesh.
const specs = {
  normal: { hp: 72, speed: 1.42, damage: 9, scale: 1, score: 100, broad: 1, build: 1, skin: 0xa2947d, cloth: 0x535a50 },
  fast: { hp: 50, speed: 2.85, damage: 9, scale: 0.92, score: 150, broad: 0.84, build: 0.79, skin: 0x9b937b, cloth: 0x6b6a58 },
  tank: { hp: 166, speed: 1.13, damage: 20, scale: 1.31, score: 250, broad: 1.39, build: 1.58, skin: 0x9b857b, cloth: 0x665a43 },
};
const templates = new Map();

function detail(parent, geometry, material, x, y, z, sx, sy, sz, rotation = 0) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.scale.set(sx, sy, sz);
  object.rotation.z = rotation;
  parent.add(object);
  return object;
}

const oval = (parent, material, ...args) => detail(parent, ellipsoid, material, ...args);
const plate = (parent, material, ...args) => detail(parent, tile, material, ...args);
const bone = (parent, material, ...args) => detail(parent, taper, material, ...args);
function joint(parent, name, x, y, z) {
  const pivot = new T.Group();
  pivot.name = name;
  pivot.position.set(x, y, z);
  parent.add(pivot);
  return pivot;
}

function batch(parent) {
  const buckets = new Map();
  for (const child of [...parent.children]) {
    if (!child.isMesh) { batch(child); continue; }
    child.updateMatrix();
    if (!buckets.has(child.material)) buckets.set(child.material, []);
    buckets.get(child.material).push(child.geometry.clone().applyMatrix4(child.matrix));
    parent.remove(child);
  }
  for (const [material, parts] of buckets) {
    const combined = mergeGeometries(parts);
    parts.forEach(p => p.dispose());
    parent.add(new T.Mesh(combined, material));
  }
}

function buildZombie(type) {
  const spec = specs[type];
  const { broad: b, build } = spec;
  const tank = type === 'tank', fast = type === 'fast';
  const puppet = new T.Group();
  const skin = mat(spec.skin, pores);
  const jacket = mat(spec.cloth, fabric);
  const pants = tank ? khaki : fast ? grey : denim;
  oval(puppet, tank ? skin : jacket, 0, 1.25, 0, 0.278 * b, 0.313, 0.154 * b);
  oval(puppet, tank ? skin : grey, 0, 1.08, 0.012, 0.177 * b, 0.185, 0.139 * b);
  oval(puppet, pants, 0, 0.938, 0, 0.227 * b, 0.102, 0.136 * b);
  plate(puppet, leather, 0, 0.962, 0.13 * b, 0.345 * b, 0.045, 0.025);
  plate(puppet, teeth, 0.04, 0.962, 0.148 * b, 0.063, 0.041, 0.018);
  oval(puppet, skin, 0, 1.49, 0.015, 0.112 * b, 0.125, 0.106 * b);
  for (const side of [-1, 1]) {
    if (tank) {
      oval(puppet, skin, side * 0.139 * b, 1.359, 0.108 * b, 0.148 * b, 0.119, 0.094 * b, side * 0.18);
      for (let i = 0; i < 3; i++) oval(puppet, skin, side * 0.057 * b, 1.18 - i * 0.058, (0.15 - i * 0.01) * b, 0.075 * b, 0.042, 0.053 * b, side * 0.18);
      oval(puppet, abrasion, side * 0.132 * b, 1.30, 0.192 * b, 0.069, 0.013, 0.006, side * 0.69);
    } else {
      oval(puppet, grey, side * 0.047, 1.32, 0.135 * b, 0.068, 0.173, 0.023, side * 0.14);
      plate(puppet, jacket, side * 0.073, 1.36, 0.150 * b, 0.033, 0.21, 0.020, side * 0.30);
      for (let i = 0; i < 3; i++) oval(puppet, abrasion, side * (0.104 + i * 0.017), 1.11 + i * 0.023, (0.153 - i * 0.007) * b, 0.008, 0.036 + i * 0.011, 0.006, -side * 0.7);
      if (!fast) plate(puppet, grey, side * 0.163, 1.27, 0.148, 0.073, 0.039, 0.032);
    }
  }
  const head = joint(puppet, 'head', 0, 1.58, fast ? 0.060 : 0.032);
  const h = tank ? 1.095 : fast ? 0.95 : 1;
  detail(head, skullShape, skin, 0, 0.119, -0.013, 0.133 * h, 0.173, 0.111 * h);
  oval(head, skin, 0, 0.024, 0.035, 0.077 * h, 0.063, 0.074);
  oval(head, shadow, 0, 0.044, 0.102, 0.047 * h, 0.034 + (fast ? 0.011 : 0), 0.015, -0.12);
  for (let i = 0; i < 6; i++) {
    const x = -0.041 + i * 0.016;
    plate(head, teeth, x, 0.063 - Math.abs(x) * 0.12, 0.116, 0.011, 0.013 + i % 3 * 0.002, 0.008, (i - 2) * 0.06);
    if (i % 4) plate(head, teeth, x, 0.020 + i % 2 * 0.003, 0.114, 0.011, 0.009, 0.009);
  }
  oval(head, shadow, 0, 0.096, 0.091, 0.025, 0.033, 0.023);
  oval(head, skin, 0, 0.122, 0.102, 0.021, 0.047, 0.039, -0.085);
  for (const side of [-1, 1]) {
    oval(head, skin, side * 0.121 * h, 0.106, -0.015, 0.016, 0.041, 0.020, side * 0.14);
    oval(head, skin, side * 0.067, 0.084, 0.048, 0.045, 0.051, 0.037, side * 0.30);
    oval(head, abrasion, side * 0.069, 0.069, 0.081, 0.025, 0.009, 0.006, side * 0.54);
    oval(head, shadow, side * 0.052, 0.147, 0.080, 0.033, 0.021, 0.025, side * 0.11);
    oval(head, eyes, side * 0.052, 0.146, 0.102, 0.014, 0.0075, 0.006);
    oval(head, pupil, side * 0.051, 0.147, 0.107, 0.005, 0.006, 0.003);
    oval(head, skin, side * 0.055, 0.159, 0.092, 0.035, 0.009, 0.015, side * 0.19);
    if (!tank) {
      oval(head, hair, side * 0.031, 0.239, -0.036, 0.086, 0.054, 0.096, side * 0.18);
      for (let i = 0; i < 8; i++) oval(head, hair, side * (0.014 + 0.012 * i), 0.258 - i * 0.007, -0.006 + Math.sin(i + side) * 0.027, 0.020, 0.020 + i * 0.0025, 0.065 + i % 3 * 0.008, side * (0.44 + i * 0.14));
    }
  }
  oval(head, abrasion, 0.057, 0.22, 0.071, 0.053, 0.008, 0.009, -0.64);
  oval(head, abrasion, -0.059, 0.108, 0.099, 0.039, 0.007, 0.01, 0.87);

  for (const side of [-1, 1]) {
    const arm = joint(puppet, `arm${side}`, side * 0.254 * b, 1.426, 0.003);
    oval(arm, tank ? skin : jacket, 0, -0.048, 0, 0.103 * build, 0.135, 0.112 * build);
    bone(arm, tank || fast ? skin : jacket, 0, -0.165, 0, 0.075 * build, 0.264, 0.077 * build);
    if (fast) oval(arm, jacket, 0, -0.095, 0, 0.088, 0.101, 0.085);
    const elbow = joint(arm, `elbow${side}`, 0, -0.281, 0);
    oval(elbow, skin, 0, -0.105, 0.009, 0.053 * build, 0.157, 0.062 * build);
    if (!fast && !tank) bone(elbow, jacket, 0, -0.070, -0.005, 0.066, 0.17, 0.069);
    oval(elbow, skin, 0, -0.248, 0.024, 0.052 * build, 0.069, 0.035 * build);
    for (let i = 0; i < 4; i++) oval(elbow, skin, (i - 1.5) * 0.022 * build, -0.305 + Math.abs(i - 1.5) * 0.006, 0.023 + i * 0.007, 0.012 * build, 0.047 - Math.abs(i - 1.5) * 0.008, 0.013 * build, (i - 1.5) * 0.11);
    oval(elbow, skin, -side * 0.053 * build, -0.239, 0.038, 0.016 * build, 0.049, 0.018 * build, -side * 0.5);
    const leg = joint(puppet, `leg${side}`, side * 0.109 * b, 0.928, 0);
    bone(leg, pants, 0, -0.186, 0.004, 0.107 * build, 0.377, 0.102 * build);
    oval(leg, abrasion, side * 0.018, -0.218, 0.090 * build, 0.016, 0.060, 0.007, side * 0.57);
    const knee = joint(leg, `knee${side}`, 0, -0.379, 0.012);
    oval(knee, pants, 0, -0.011, 0.016, 0.077 * build, 0.082, 0.080 * build);
    bone(knee, tank && side === 1 ? skin : pants, 0, -0.198, 0.001, 0.075 * build, 0.387, 0.076 * build);
    oval(knee, tank || fast ? skin : boots, 0, -0.445, 0.063, 0.077 * build, 0.055, 0.152 * build);
    if (!fast && !tank) plate(knee, boots, 0, -0.480, 0.058, 0.142, 0.027, 0.244);
  }
  batch(puppet);
  return { puppet, skin, jacket };
}

export function createZombie(root, type, x, z) {
  if (!templates.has(type)) templates.set(type, buildZombie(type));
  const template = templates.get(type);
  const puppet = template.puppet.clone(true);
  const skin = template.skin.clone();
  const jacket = template.jacket.clone();
  puppet.traverse(child => {
    if (child.material === template.skin) child.material = skin;
    if (child.material === template.jacket) child.material = jacket;
  });
  const group = new T.Group();
  const config = specs[type];
  root.add(group);
  group.add(puppet);
  group.position.set(x, 0, z);
  group.scale.setScalar(config.scale);
  const joints = names => [-1, 1].map(side => puppet.getObjectByName(names + side));
  const zombie = {
    group, puppet, skin, jacket, type, config, head: puppet.getObjectByName('head'),
    arms: joints('arm'), elbows: joints('elbow'), legs: joints('leg'), knees: joints('knee'),
    hp: config.hp, step: Math.random() * 6, attack: 0, windup: 0, hit: 0, dead: 0,
  };
  group.userData.zombie = zombie;
  return zombie;
}

export function animateZombie(zombie, dt, pace) {
  const { puppet, legs, knees, arms, elbows, head, skin, jacket, type } = zombie;
  zombie.hit = Math.max(0, zombie.hit - dt);
  const hurt = zombie.hit / 0.16;
  skin.emissive.setRGB(hurt * 0.12, hurt * 0.017, hurt * 0.013);
  jacket.emissive.setRGB(hurt * 0.055, hurt * 0.012, hurt * 0.008);
  if (zombie.dead) {
    zombie.dead += dt;
    const fall = T.MathUtils.smoothstep(zombie.dead, 0.04, 0.76);
    puppet.rotation.set(-fall * 1.43, 0, fall * 0.37);
    puppet.position.y = -Math.max(0, zombie.dead - 0.61) * 1.4;
    arms[0].rotation.x = -1.2 - fall * 0.6;
    knees[1].rotation.x = -fall * 1.06;
    return;
  }
  const moving = pace > 0;
  const fast = type === 'fast', heavy = type === 'tank';
  zombie.step += dt * (moving ? (fast ? 11.6 : heavy ? 4.5 : 6.8) : 2);
  const sway = Math.sin(zombie.step);
  const attack = zombie.windup > 0 ? 1 - zombie.windup / (fast ? 0.26 : 0.43) : 0;
  const lunge = Math.sin(attack * Math.PI * 0.55);
  puppet.position.y = moving ? Math.abs(sway) * (fast ? 0.071 : 0.036) : Math.sin(zombie.step) * 0.012;
  puppet.rotation.set((fast ? 0.21 : heavy ? 0.11 : 0.07) + lunge * 0.33 - hurt * 0.18, sway * 0.052, sway * (heavy ? 0.071 : 0.048) + hurt * 0.13);
  head.rotation.set(-puppet.rotation.x * 0.82, -sway * 0.067, fast ? -0.13 : 0.06 + sway * 0.061);
  for (let i = 0; i < 2; i++) {
    const swing = sway * (i ? 1 : -1);
    legs[i].rotation.x = moving ? -swing * (fast ? 0.86 : heavy ? 0.43 : 0.56) : 0;
    knees[i].rotation.x = moving ? Math.max(0, -swing) * (fast ? 0.96 : 0.55) : 0.08;
    const relaxed = fast ? -0.28 : heavy ? -0.18 : i ? -0.38 : -0.65;
    arms[i].rotation.set(relaxed + (moving ? swing * (fast ? 0.67 : 0.29) : 0) - lunge * (heavy ? 1.46 : 1.93), 0, (i ? 1 : -1) * (0.12 + lunge * 0.27 + (heavy ? 0.18 : 0)));
    elbows[i].rotation.x = -0.17 - Math.abs(swing) * (fast ? 0.58 : 0.21) + lunge * 0.18;
  }
}
