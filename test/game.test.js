import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Mesh, Raycaster, Scene, Vector3 } from 'three';
import { heroes, weapons, heal, newRun, takeRound, finishReload } from '../src/rules.js';
import { createNavigation } from '../src/navigation.js';
import { createShotEffects, fireStyles } from '../src/shot-effects.js';

test('hero choice determines starting equipment and role', () => {
  assert.deepEqual(Object.values(heroes).map(hero => {
    const run = newRun(hero, 'survival');
    return [run.health, run.weapon];
  }), [[75, 'rifle'], [100, 'pistol'], [150, 'shotgun']]);
  assert.ok(heroes.jomart.speed > heroes.madi.speed && heroes.madi.speed > heroes.alnur.speed);
  assert.ok(heroes.jomart.range > heroes.madi.range && heroes.madi.range > heroes.alnur.range);
});

test('medkit restores at most the missing health', () => {
  const run = newRun(heroes.alnur, 'mission');
  assert.equal(heal(run, 35), 0);
  run.health = 123;
  assert.equal(heal(run, 35), 27);
  assert.equal(run.health, 150);
  run.health = 50;
  assert.equal(heal(run, 35), 35);
  assert.equal(run.health, 85);
});

test('switching preserves magazines and reload transfers rounds from reserve', () => {
  const run = newRun(heroes.madi, 'survival');
  assert.ok(takeRound(run));
  assert.equal(takeRound(run), false);
  run.weapon = 'shotgun';
  assert.equal(run.stock.shotgun.ammo, 6);
  run.weapon = 'pistol';
  assert.equal(run.stock.pistol.ammo, 11);
  run.reloadUntil = 1;
  assert.equal(takeRound(run), false);
  finishReload(run);
  assert.deepEqual(run.stock.pistol, { ammo: weapons.pistol.clip, reserve: 47 });
});

test('zombie route reaches a target on the other side of a wall', () => {
  const map = createNavigation([{ x: 0, z: 0, w: 0.5, d: 6 }]);
  const goal = [2, 0];
  let [x, z] = [-2, 0];
  map.update(...goal);
  assert.equal(map.clear(x, z, ...goal), false);
  for (let step = 0; step < 40 && Math.hypot(x - goal[0], z - goal[1]) > 0.01; step++) {
    [x, z] = map.waypoint(x, z, ...goal);
    assert.equal(map.blocks(x, z, 0.36), false);
  }
  assert.deepEqual([x, z], goal);
});

test('pistol tracer stops at a wall and expires with its impact sparks', () => {
  const scene = new Scene();
  const effects = createShotEffects(scene);
  const [trails, dots] = scene.children;
  const wall = new Mesh(new BoxGeometry(5, 4, 0.2));
  wall.position.z = -10;
  wall.updateMatrixWorld();
  const from = new Vector3();
  const ray = new Raycaster(from, new Vector3(0, 0, -1));
  const [impact] = ray.intersectObject(wall);
  effects.shoot(from, ray.ray, impact, 40, fireStyles.pistol);
  effects.update(0.03, 1);
  assert.equal(trails.geometry.drawRange.count, 2);
  assert.equal(dots.geometry.drawRange.count, 1);
  assert.ok(dots.geometry.attributes.position.getZ(0) > impact.point.z);
  effects.update(0.07, 1);
  assert.equal(dots.geometry.drawRange.count, 1 + fireStyles.pistol.impact);
  assert.ok(dots.geometry.attributes.position.getZ(0) >= impact.point.z - 0.00001);
  effects.update(0.42, 1);
  assert.equal(dots.geometry.drawRange.count, 0);
});

test('shotgun pellet rays keep their separate directions', () => {
  const scene = new Scene();
  const effects = createShotEffects(scene);
  const [, dots] = scene.children;
  const origin = new Vector3();
  for (let i = 0; i < weapons.shotgun.pellets; i++) {
    const ray = new Raycaster(origin, new Vector3((i - 3) * 0.03, 0, -1).normalize()).ray;
    effects.shoot(origin, ray, null, 15, fireStyles.shotgun);
  }
  effects.update(0.06, 1);
  assert.equal(dots.geometry.drawRange.count, weapons.shotgun.pellets);
  const positions = dots.geometry.attributes.position;
  assert.equal(new Set(Array.from({ length: weapons.shotgun.pellets }, (_, i) => positions.getX(i))).size, weapons.shotgun.pellets);
  effects.clear();
  assert.equal(dots.geometry.drawRange.count, 0);
});
