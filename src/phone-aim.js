import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

const { clamp, degToRad } = MathUtils;
const viewShare = 0.66;

export function createMotionAim() {
  const euler = new Euler(0, 0, 0, 'YXZ');
  const pose = new Quaternion(), reference = new Quaternion(), delta = new Quaternion();
  const roll = new Quaternion(), inverseView = new Quaternion();
  const cameraFix = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  const screenAxis = new Vector3(0, 0, 1);
  const forward = new Vector3();
  let lastScreen = null, lastAlpha = 0;

  function sample({ alpha, beta, gamma }, screenAngle = 0) {
    if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return false;
    if (Number.isFinite(alpha)) lastAlpha = alpha;
    euler.set(degToRad(beta), degToRad(lastAlpha), -degToRad(gamma), 'YXZ');
    pose.setFromEuler(euler).multiply(cameraFix)
      .multiply(roll.setFromAxisAngle(screenAxis, -degToRad(screenAngle)));
    if (lastScreen !== screenAngle) {
      lastScreen = screenAngle;
      recenter();
    } else {
      delta.copy(reference).multiply(pose).normalize();
    }
    return true;
  }

  function recenter() {
    if (lastScreen !== null) reference.copy(pose).invert();
    delta.identity();
  }

  function reset() {
    lastScreen = null;
    lastAlpha = 0;
    delta.identity();
  }

  function map(camera, view, cursor) {
    view.identity().slerp(delta, viewShare);
    // Project the remaining turn in the rendered camera, so the reticle and ray share a point.
    inverseView.copy(view).invert();
    forward.set(0, 0, -1).applyQuaternion(delta).applyQuaternion(inverseView);
    forward.applyMatrix4(camera.projectionMatrix);
    cursor.set(clamp(forward.x, -0.76, 0.76), clamp(forward.y, -0.60, 0.60));
  }

  return { sample, recenter, reset, map, get ready() { return lastScreen !== null; } };
}
