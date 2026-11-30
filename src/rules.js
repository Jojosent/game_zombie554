export const heroes = {
  jomart: { name: 'Jomart', hp: 75, speed: 6.2, range: 42, weapon: 'rifle', reload: 0.78 },
  madi: { name: 'Madi', hp: 100, speed: 5.1, range: 28, weapon: 'pistol', reload: 1 },
  alnur: { name: 'Alnur', hp: 150, speed: 4.1, range: 16, weapon: 'shotgun', reload: 1.08 },
};

export const weapons = {
  pistol: { name: 'Пистолет', key: '1', clip: 12, reserve: 48, damage: 36, rate: 0.29, reload: 1.15, spread: 0.009, range: 0.82 },
  shotgun: { name: 'Дробовик', key: '2', clip: 6, reserve: 30, damage: 22, rate: 0.72, reload: 1.6, spread: 0.09, pellets: 7, range: 0.67 },
  rifle: { name: 'Винтовка', key: '3', clip: 30, reserve: 120, damage: 25, rate: 0.14, reload: 1.85, spread: 0.018, range: 1, auto: true },
};

export const waves = [
  ['normal', 'normal', 'fast', 'normal', 'normal'],
  ['normal', 'fast', 'normal', 'normal', 'fast', 'normal', 'normal', 'fast'],
  ['tank', 'normal', 'fast', 'normal', 'normal', 'fast', 'normal', 'fast', 'normal', 'fast'],
  ['tank', 'normal', 'fast', 'normal', 'fast', 'normal', 'tank', 'fast', 'normal', 'normal', 'fast', 'normal', 'fast'],
];

export const targets = {
  keycard: [-15, -9],
  power: [15, -13],
  exit: [0, -27],
};

export function newRun(hero, mode) {
  return {
    hero, mode, health: hero.hp, weapon: hero.weapon, elapsed: 0, kills: 0, score: 0,
    wave: 0, intermission: null, mission: 'keycard', extraction: false,
    stock: Object.fromEntries(Object.entries(weapons).map(([id, w]) => [id, { ammo: w.clip, reserve: w.reserve }])),
    reloadUntil: null, nextShot: 0,
  };
}

export function heal(run, amount) {
  const restored = Math.min(run.hero.hp - run.health, amount);
  run.health += restored;
  return restored;
}

export function takeRound(run) {
  const rounds = run.stock[run.weapon];
  if (!rounds.ammo || run.reloadUntil !== null || run.nextShot > run.elapsed) return false;
  rounds.ammo--;
  run.nextShot = run.elapsed + weapons[run.weapon].rate;
  return true;
}

export function finishReload(run) {
  const weapon = weapons[run.weapon];
  const rounds = run.stock[run.weapon];
  const loaded = Math.min(weapon.clip - rounds.ammo, rounds.reserve);
  rounds.ammo += loaded;
  rounds.reserve -= loaded;
  run.reloadUntil = null;
}
