import * as T from 'three';
import { targets } from './rules.js';

const standard = (color, metalness = 0) => new T.MeshStandardMaterial({ color, metalness, roughness: 0.72 });
const glow = (color) => new T.MeshBasicMaterial({ color });
const unit = new T.BoxGeometry(1, 1, 1);

export function box(parent, material, x, y, z, w, h, d) {
  const mesh = new T.Mesh(unit, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}

function sign(parent, lines, x, y, z, width, height, color = '#77ffee', rotation = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round(1024 * height / width);
  const c = canvas.getContext('2d');
  c.fillStyle = '#0b171c';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.strokeStyle = color;
  c.lineWidth = 4;
  c.strokeRect(8, 8, 1008, canvas.height - 16);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  lines.forEach((line, i) => {
    c.fillStyle = i ? '#dbe9e6' : color;
    c.font = `700 ${Math.round(canvas.height * (lines.length === 1 ? 0.56 : i ? 0.19 : 0.50))}px Arial`;
    c.fillText(line, 512, canvas.height * (lines.length === 1 ? 0.52 : i ? 0.77 : 0.35), 965);
  });
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const mesh = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({ map: texture }));
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotation;
  parent.add(mesh);
}

function floorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  c.fillStyle = '#39434a';
  c.fillRect(0, 0, 256, 256);
  let seed = 133;
  for (let i = 0; i < 9000; i++) {
    seed = (seed * 16807) % 2147483647;
    const x = seed % 256;
    seed = (seed * 16807) % 2147483647;
    c.fillStyle = i % 3 ? '#53606540' : '#151b2344';
    c.fillRect(x, seed % 256, 1 + i % 4, 1);
  }
  c.strokeStyle = '#242d33';
  c.lineWidth = 3;
  c.strokeRect(0, 0, 256, 256);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(22, 23);
  texture.anisotropy = 8;
  return texture;
}

export function buildCampus(scene) {
  const root = new T.Group();
  scene.add(root);
  const solids = [];
  const concrete = standard(0x54636b);
  const dark = standard(0x25353d);
  const steel = standard(0x3a525c, 0.38);
  const wood = standard(0x775542);
  const seat = standard(0x29514f);
  const leaf = standard(0x345a4b);
  const soil = standard(0x3b302a);
  const cyan = glow(0x73e7d8);
  const warm = glow(0xffab60);
  const pale = glow(0xb6d6df);
  const block = (m, x, y, z, w, h, d) => {
    const mesh = box(root, m, x, y, z, w, h, d);
    solids.push({ x, z, w, d, y, h, mesh });
    return mesh;
  };
  const floor = new T.Mesh(new T.PlaneGeometry(44, 46), new T.MeshStandardMaterial({ map: floorTexture(), roughness: 0.43, metalness: 0.24 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -9;
  root.add(floor);
  const ceiling = box(root, dark, 0, 4.9, -9, 44, 0.25, 46);
  for (const x of [-21, 21]) block(concrete, x, 2.45, -9, 0.55, 4.9, 44);
  for (const z of [13, -31]) block(concrete, 0, 2.45, z, 42, 4.9, 0.6);
  for (const x of [-7.8, 7.8]) {
    for (const [z, depth] of [[8, 10], [-8, 14], [-25, 12]]) {
      block(concrete, x, 2.45, z, 0.48, 4.9, depth);
      box(root, steel, x, 0.32, z, 0.57, 0.24, depth);
      box(root, x < 0 ? warm : cyan, x, 2.82, z, 0.50, 0.028, depth);
    }
    for (const z of [1.5, -17]) {
      box(root, steel, x, 4, z, 0.63, 0.7, 3.8);
      box(root, cyan, x, 3.71, z, 0.65, 0.045, 3.75);
    }
  }
  for (const z of [8, 1, -6, -13, -20, -27]) {
    box(root, steel, 0, 4.62, z, 15.3, 0.18, 0.32);
    for (const x of [-4.45, 4.45]) {
      box(root, pale, x, 4.49, z, 3.1, 0.055, 0.16);
      box(root, cyan, x, 0.014, z - 1.3, 0.04, 0.022, 3.8);
    }
  }
  for (const z of [6, -8, -23]) {
    for (const x of [-6.25, 6.25]) {
      block(dark, x, 1.4, z, 0.7, 2.8, 0.75);
      box(root, z === -8 ? warm : cyan, x, 1.88, z + 0.39, 0.18, 1.05, 0.02);
    }
  }
  // Suspended directory leaves the main passage open underneath.
  box(root, dark, 0, 3.57, -5, 8.5, 1.72, 0.22);
  sign(root, ['ГЛАВНЫЙ ХОЛЛ', 'БИБЛИОТЕКА  ·  ЛАБОРАТОРИЯ'], 0, 3.57, -4.87, 8.25, 1.57);
  sign(root, ['ГЛАВНЫЙ ХОЛЛ', 'БИБЛИОТЕКА  ·  ЛАБОРАТОРИЯ'], 0, 3.57, -5.13, 8.25, 1.57, '#77ffee', Math.PI);
  sign(root, ['БИБЛИОТЕКА'], -7.54, 3.23, -1.8, 3.9, 0.48, '#ffb96d', Math.PI / 2);
  sign(root, ['ЛАБОРАТОРИЯ'], 7.54, 3.23, -1.8, 3.9, 0.48, '#77ffee', -Math.PI / 2);
  sign(root, ['ЭВАКУАЦИЯ'], 0, 3.30, -30.62, 6.8, 0.78);
  sign(root, ['АКТОВЫЙ ЗАЛ'], 15.5, 3.55, -30.62, 7.5, 0.8, '#ffb96d');
  sign(root, ['АУДИТОРИЯ 01'], -15.4, 3.55, -30.62, 8.0, 0.8, '#ffb96d');

  // Lobby seating and planters double as visual landmarks.
  for (const [x, z] of [[-6.2, 4.4], [6.2, 4.4], [-6.2, -20.8], [6.2, -20.8]]) {
    block(dark, x, 0.30, z, 1.03, 0.6, 0.9);
    box(root, soil, x, 0.61, z, 0.93, 0.025, 0.79);
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.3999;
      const foliage = box(root, leaf, x + Math.cos(angle) * 0.19, 0.97 + (i % 3) * 0.12, z + Math.sin(angle) * 0.18, 0.16, 0.68, 0.040);
      foliage.rotation.set(Math.cos(angle) * 0.49, angle, Math.sin(angle) * 0.51);
    }
  }
  for (const side of [-1, 1]) {
    const x = side * 6.7;
    block(steel, x, 0.42, -11.5, 0.88, 0.84, 2.4);
    box(root, seat, x, 0.60, -11.5, 0.90, 0.20, 2.28);
    box(root, seat, x + 0.36 * side, 0.91, -11.5, 0.20, 0.48, 2.31);
    for (const z of [-10.45, -12.55]) box(root, steel, x, 0.76, z, 0.92, 0.11, 0.075);
    sign(root, [side < 0 ? 'КРЫЛО A' : 'КРЫЛО B'], side * 7.72, 3.92, 0.65, 2.47, 0.53, side < 0 ? '#ffb96d' : '#77ffee', -side * Math.PI / 2);
  }

  for (const x of [-18, -12]) {
    for (const z of [-24, -20, 6]) {
      block(wood, x, 0.78, z, 2.6, 0.17, 1.05);
      for (const offset of [-1.03, 1.03]) box(root, steel, x + offset, 0.37, z, 0.10, 0.74, 0.68);
      box(root, seat, x, 0.46, z + 0.82, 0.64, 0.1, 0.55);
      box(root, seat, x, 0.76, z + 1.08, 0.64, 0.55, 0.08);
    }
  }
  for (const x of [-18.7, -11.3]) {
    block(dark, x, 1.17, -10.6, 1, 2.34, 5.4);
    for (const y of [0.35, 0.91, 1.47, 2.03]) {
      box(root, wood, x, y, -10.6, 1.12, 0.09, 5.4);
      for (let i = 0; i < 7; i++) {
        const book = i % 3 === 0 ? wood : i % 2 ? seat : steel;
        box(root, book, x, y + 0.19, -12.7 + i * 0.68, 0.87, 0.3, 0.35);
      }
    }
  }
  for (const x of [11.4, 18.5]) {
    for (const z of [6, -6, -21, -25]) {
      block(steel, x, 0.53, z, 2.35, 1.06, 0.95);
      box(root, dark, x, 1.38, z - 0.12, 1.05, 0.55, 0.12);
      box(root, cyan, x, 1.39, z - 0.049, 0.88, 0.36, 0.025);
    }
  }
  const portal = box(root, new T.MeshBasicMaterial({ color: 0x41cdb2, transparent: true, opacity: 0.19, depthWrite: false }), 0, 0.018, -27, 5, 0.026, 3.7);
  const exitLight = glow(0xffa760);
  for (const x of [-2.5, 2.5]) box(root, exitLight, x, 1.5, -29.7, 0.1, 3, 0.18);
  for (const z of [-24.8, -29]) box(root, cyan, 0, 0.032, z, 5, 0.027, 0.07);
  for (const [x, z, color, intensity] of [[0, 6, 0xe0ab7b, 64], [0, -3.8, 0x93e3f0, 78], [0, -12, 0x53718d, 40], [0, -26, 0x65f2cb, 75], [-15, -11, 0xe6975c, 45], [15, -11, 0x67b9d5, 52], [-15, -24, 0xce926a, 34], [15, 3, 0x679dbe, 45]]) {
    const light = new T.PointLight(color, intensity, 17, 1.85);
    light.position.set(x, 3.75, z);
    root.add(light);
  }
  return { solids, occluders: [floor, ceiling, ...solids.map(o => o.mesh)], portal, exitLight };
}

const itemMaterials = {
  medkit: standard(0xc84036), ammo: standard(0x685b32), keycard: standard(0x3e8b91), power: standard(0x52636c), barrel: standard(0x973d2d),
};
const marking = glow(0xe4efdb);
const ready = glow(0x7dffcd);
const drumGeometry = new T.CylinderGeometry(0.39, 0.39, 0.98, 14);

export function makeItem(root, type, x, z) {
  const mesh = new T.Group();
  mesh.position.set(x, 0, z);
  root.add(mesh);
  const mat = itemMaterials[type];
  if (type === 'barrel') {
    const drum = new T.Mesh(drumGeometry, mat);
    drum.position.y = 0.49;
    mesh.add(drum);
    box(mesh, marking, 0, 0.57, 0.378, 0.32, 0.12, 0.044);
  } else if (type === 'power') {
    box(mesh, mat, 0, 0.57, 0, 0.9, 1.15, 0.62);
    box(mesh, ready, 0, 0.84, 0.32, 0.5, 0.14, 0.06);
  } else {
    box(mesh, mat, 0, 0.28, 0, 0.68, 0.40, 0.52);
    box(mesh, type === 'medkit' ? marking : ready, 0, 0.49, 0, 0.35, 0.028, 0.095);
    if (type === 'medkit') {
      box(mesh, marking, 0, 0.49, 0, 0.095, 0.028, 0.35);
      box(mesh, marking, 0, 0.29, 0.27, 0.30, 0.085, 0.03);
      box(mesh, marking, 0, 0.29, 0.27, 0.085, 0.26, 0.03);
    }
  }
  mesh.userData.item = { type, mesh, used: false };
  return mesh.userData.item;
}

export function stockCampus(root, mode) {
  const items = [
    ['medkit', -2.4, 7], ['medkit', 4.1, -10], ['medkit', -14, -17], ['medkit', 15, -25],
    ['ammo', 2.8, 7], ['ammo', -4, -10], ['ammo', 13, -15], ['ammo', -14, -23],
    ['barrel', -4.1, -2], ['barrel', 4, -19],
  ];
  if (mode === 'mission') items.push(['keycard', ...targets.keycard], ['power', ...targets.power]);
  return items.map(([type, x, z]) => makeItem(root, type, x, z));
}
