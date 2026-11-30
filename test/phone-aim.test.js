import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import { createMotionAim } from '../src/phone-aim.js';

const straight = { alpha: 0, beta: 90, gamma: 0 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} differs from ${b}`);

test('turning the phone moves the cursor and fires along the indicated direction', () => {
  const motion = createMotionAim(), view = new Quaternion(), cursor = new Vector2();
  const camera = new PerspectiveCamera(95, 0.47, 0.05, 75);
  assert.equal(motion.sample(straight), true);
  motion.map(camera, view, cursor);
  near(cursor.length(), 0);
  motion.sample({ ...straight, alpha: 20 });
  motion.map(camera, view, cursor);
  assert.ok(cursor.x < -0.10);
  camera.quaternion.copy(view);
  camera.updateMatrixWorld();
  const ray = new Raycaster();
  ray.setFromCamera(cursor, camera);
  const expected = new Vector3(0, 0, -1).applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 9);
  near(ray.ray.direction.distanceTo(expected), 0);
  motion.sample({ ...straight, alpha: 340 });
  motion.map(camera, view, cursor);
  assert.ok(cursor.x > 0.10);
});

test('tilt shifts the cursor vertically and recenter works without a new sample', () => {
  const motion = createMotionAim(), view = new Quaternion(), cursor = new Vector2();
  const camera = new PerspectiveCamera(90, 0.5, 0.05, 75);
  motion.sample(straight);
  motion.sample({ ...straight, alpha: null, beta: 104 });
  motion.map(camera, view, cursor);
  assert.ok(cursor.y > 0.04);
  assert.equal(motion.ready, true);
  motion.recenter();
  motion.map(camera, view, cursor);
  near(cursor.length(), 0);
  near(view.angleTo(new Quaternion()), 0);
});

test('screen rotation recalibrates and missing device samples do not enable motion aim', () => {
  const motion = createMotionAim(), view = new Quaternion(), cursor = new Vector2();
  const camera = new PerspectiveCamera(54, 1.7, 0.05, 75);
  assert.equal(motion.sample({ alpha: null, beta: null, gamma: null }), false);
  assert.equal(motion.ready, false);
  motion.sample(straight);
  const landscape = { alpha: 32, beta: 0, gamma: -90 };
  motion.sample(landscape, 90);
  motion.map(camera, view, cursor);
  near(cursor.length(), 0);
  motion.sample({ ...landscape, alpha: 52 }, 90);
  motion.map(camera, view, cursor);
  assert.ok(Math.abs(cursor.x) > 0.10);
  motion.reset();
  assert.equal(motion.ready, false);
});
