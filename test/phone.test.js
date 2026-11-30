import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPhoneCamera } from '../src/phone-camera.js';
import { advancePhoneRound, newPhoneRound, phoneFire, phoneHeal, phoneReload } from '../src/phone-rules.js';

test('patrol waits for queued enemies and goes through three waves', () => {
  const round = newPhoneRound('patrol');
  assert.equal(advancePhoneRound(round, 0.1, 0).length, 0);
  assert.equal(advancePhoneRound(round, 4, 0).length, 3);
  assert.equal(round.result, null);
  advancePhoneRound(round, 0.01, 0);
  advancePhoneRound(round, 2.23, 0);
  assert.equal(round.wave, 2);
  assert.equal(advancePhoneRound(round, 4, 0).length, 4);
  advancePhoneRound(round, 0.01, 0);
  advancePhoneRound(round, 2.23, 0);
  assert.equal(round.wave, 3);
  assert.equal(advancePhoneRound(round, 4, 0).length, 5);
  advancePhoneRound(round, 0, 0);
  assert.equal(round.result, 'victory');
});

test('countdown wins at zero with enemies remaining, but never after death', () => {
  const active = newPhoneRound('countdown');
  assert.equal(advancePhoneRound(active, 44, 0).length, 4);
  assert.equal(active.result, null);
  advancePhoneRound(active, 1, 6);
  assert.equal(active.result, 'victory');
  const lost = newPhoneRound('countdown');
  lost.health = 0;
  advancePhoneRound(lost, 45, 3);
  assert.equal(lost.result, 'defeat');
});

test('boss queues one Alpha and ends only when all enemies are defeated', () => {
  const round = newPhoneRound('boss');
  assert.equal(advancePhoneRound(round, 10, 0).filter(enemy => enemy.alpha).length, 1);
  advancePhoneRound(round, 0.03, 1);
  assert.equal(round.result, null);
  advancePhoneRound(round, 0.03, 0);
  assert.equal(round.result, 'victory');
});

test('phone weapon cooldown, reload and one medkit follow round state', () => {
  const round = newPhoneRound('patrol', 75);
  assert.equal(phoneFire(round), true);
  assert.equal(phoneFire(round), false);
  assert.equal(phoneReload(round), true);
  advancePhoneRound(round, 1.06, 0);
  assert.equal(round.ammo, 12);
  assert.equal(phoneHeal(round), false);
  round.health = 60;
  assert.equal(phoneHeal(round), true);
  assert.equal(round.health, 75);
  assert.equal(round.kits, 0);
});

function fakeCamera() {
  let stopped = 0;
  let requestOptions;
  const track = new EventTarget();
  track.stop = () => { stopped++; };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const video = { srcObject: null, hidden: true, play: async () => {}, pause: () => {} };
  const devices = { getUserMedia: async options => { requestOptions = options; return stream; } };
  return { video, devices, track, stream, stopped: () => stopped, options: () => requestOptions };
}

test('camera requests rear-facing video without audio and stops when leaving', async () => {
  const fake = fakeCamera();
  const camera = createPhoneCamera(fake.video, () => {}, { secure: true, devices: fake.devices });
  await camera.start();
  assert.equal(fake.options().audio, false);
  assert.equal(fake.options().video.facingMode.ideal, 'environment');
  assert.equal(camera.state.active, true);
  fake.track.dispatchEvent(new Event('ended'));
  assert.equal(camera.state.active, false);
  assert.equal(fake.video.srcObject, null);
  assert.equal(fake.stopped(), 1);
});

test('permission denial and insecure context leave the camera off', async () => {
  const fake = fakeCamera();
  const camera = createPhoneCamera(fake.video, () => {}, {
    secure: true,
    devices: { getUserMedia: async () => { throw new DOMException('Denied', 'NotAllowedError'); } },
  });
  await camera.start();
  assert.equal(camera.state.active, false);
  assert.equal(camera.state.pending, false);
  assert.match(camera.state.message, /Полигон/i);
  const insecure = createPhoneCamera(fake.video, () => {}, { secure: false, devices: fake.devices });
  await insecure.start();
  assert.equal(fake.options(), undefined);
  assert.match(insecure.state.message, /HTTPS/);
});

test('an outstanding permission request releases any stream granted after cancellation', async () => {
  const fake = fakeCamera();
  let resolve;
  const devices = { getUserMedia: () => new Promise(result => { resolve = result; }) };
  const camera = createPhoneCamera(fake.video, () => {}, { secure: true, devices });
  const pending = camera.start();
  camera.stop();
  resolve(fake.stream);
  await pending;
  assert.equal(fake.video.srcObject, null);
  assert.equal(fake.stopped(), 1);
  assert.equal(camera.state.pending, false);
});
