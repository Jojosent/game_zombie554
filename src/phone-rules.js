export const phoneModes = {
  patrol: { name: 'Патруль', goal: 'Отбейте три волны', kit: 1 },
  countdown: { name: 'Последние 45 секунд', goal: 'Дождитесь эвакуации', kit: 1 },
  boss: { name: 'Охота на Альфу', goal: 'Устраните Альфу и его охрану', kit: 1 },
};

const firstWave = ['normal', 'fast', 'normal'];
const patrolWaves = [firstWave, ['fast', 'normal', 'fast', 'normal'], ['normal', 'fast', 'tank', 'fast', 'normal']];
const bossWave = ['fast', 'normal', 'tank', 'fast', 'normal'];
export const phoneMagazine = 12;
export const countdownSeconds = 45;

function queue(round, types, delay, interval) {
  types.forEach((type, i) => {
    round.pending.push({ type, at: round.elapsed + delay + i * interval, alpha: round.mode === 'boss' && type === 'tank' });
  });
}

export function newPhoneRound(mode, maxHealth = 100) {
  const round = {
    mode, maxHealth, health: maxHealth, elapsed: 0, wave: 1, kills: 0,
    ammo: phoneMagazine, shots: 0, hits: 0, kits: phoneModes[mode].kit,
    nextShot: 0, reloadAt: null, nextWaveAt: null, nextSpawn: 4.5, pending: [], result: null,
  };
  queue(round, mode === 'boss' ? bossWave : firstWave, 0.45, mode === 'boss' ? 1.3 : 0.85);
  return round;
}

export function advancePhoneRound(round, dt, enemyCount) {
  if (round.result) return [];
  round.elapsed += dt;
  if (round.health <= 0) { round.result = 'defeat'; return []; }
  if (round.reloadAt !== null && round.elapsed >= round.reloadAt) {
    round.ammo = phoneMagazine;
    round.reloadAt = null;
  }
  if (round.mode === 'countdown') {
    if (round.elapsed >= countdownSeconds) { round.result = 'victory'; return []; }
    if (round.elapsed >= round.nextSpawn && enemyCount + round.pending.length < 7) {
      const type = round.elapsed > 26 && Math.floor(round.elapsed / 2) % 3 === 0 ? 'tank' : round.elapsed > 12 ? 'fast' : 'normal';
      queue(round, [type], 0, 0);
      round.nextSpawn = round.elapsed + (round.elapsed > 25 ? 1.35 : 2.2);
    }
  } else if (!round.pending.length && enemyCount === 0) {
    if (round.mode === 'boss' || round.wave === patrolWaves.length) {
      round.result = 'victory';
      return [];
    }
    if (round.nextWaveAt === null) round.nextWaveAt = round.elapsed + 2.2;
    if (round.elapsed >= round.nextWaveAt) {
      round.nextWaveAt = null;
      round.wave++;
      queue(round, patrolWaves[round.wave - 1], 0.35, 0.65);
    }
  }
  const due = [];
  while (round.pending[0]?.at <= round.elapsed) due.push(round.pending.shift());
  return due;
}

export function phoneFire(round) {
  if (round.result || round.reloadAt !== null || !round.ammo || round.elapsed < round.nextShot) return false;
  round.ammo--;
  round.shots++;
  round.nextShot = round.elapsed + 0.29;
  return true;
}

export function phoneReload(round) {
  if (round.result || round.reloadAt !== null || round.ammo === phoneMagazine) return false;
  round.reloadAt = round.elapsed + 1.05;
  return true;
}

export function phoneHeal(round) {
  if (round.result || !round.kits || round.health >= round.maxHealth) return false;
  round.kits--;
  round.health = Math.min(round.maxHealth, round.health + 35);
  return true;
}
