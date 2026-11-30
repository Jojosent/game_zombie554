import * as T from 'three';

export const fireStyles = {
  pistol: { kick: 0.135, yaw: 0.006, flash: 0.066, tracer: 0.95, streak: 1.18, impact: 6, flare: 0.64 },
  shotgun: { kick: 0.28, yaw: 0.007, flash: 0.088, tracer: 0.68, streak: 0.85, impact: 4, flare: 1.28 },
  rifle: { kick: 0.18, yaw: 0.017, flash: 0.06, tracer: 1, streak: 1.42, impact: 8, flare: 0.91 },
};

const originColor = new T.Color(0xfff4ce);
const fadeColor = new T.Color(0xff8139);
const dustColor = new T.Color(0x7e3431);
const normalMatrix = new T.Matrix3();
const gravity = 8.8;
const max = 270;

function geometry(count) {
  const result = new T.BufferGeometry();
  for (const attr of ['position', 'color']) {
    result.setAttribute(attr, new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage));
  }
  result.setDrawRange(0, 0);
  return result;
}

export function createShotEffects(scene) {
  const streaks = geometry(max * 2);
  const heads = geometry(max);
  const dots = new T.ShaderMaterial({
    vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending,
    vertexShader: `
      varying vec3 vTint;
      uniform float pixelScale;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(pixelScale * 22. / max(1., -view.z), 1.2, 13.);
        vTint = color;
      }
    `,
    fragmentShader: `
      varying vec3 vTint;
      void main() {
        float falloff = max(0., 1. - length(gl_PointCoord - 0.5) * 2.);
        gl_FragColor = vec4(vTint, pow(falloff, 1.6));
      }
    `,
    uniforms: { pixelScale: { value: 1 } },
  });
  const lines = new T.LineSegments(streaks, new T.LineBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
  }));
  const points = new T.Points(heads, dots);
  lines.frustumCulled = points.frustumCulled = false;
  scene.add(lines, points);
  const active = [];
  const sparks = [];
  const start = new T.Vector3(), end = new T.Vector3(), reflection = new T.Vector3();
  const tail = new T.Vector3(), tip = new T.Vector3();
  const tint = new T.Color();

  function burst(round) {
    if (!round.normal) return;
    const count = round.soft ? 3 : round.style.impact;
    reflection.copy(round.direction).reflect(round.normal);
    for (let i = 0; i < count; i++) {
      const velocity = reflection.clone().multiplyScalar(1 + Math.random() * 3);
      velocity.addScaledVector(round.normal, 1.4 + Math.random() * 2.6);
      velocity.x += (Math.random() - 0.5) * 5;
      velocity.y += (Math.random() - 0.2) * 5;
      velocity.z += (Math.random() - 0.5) * 5;
      const outwardSpeed = velocity.dot(round.normal);
      if (outwardSpeed < 0.35) velocity.addScaledVector(round.normal, 0.35 - outwardSpeed);
      const duration = (round.soft ? 0.09 : 0.17) + Math.random() * 0.21;
      if (sparks.length >= max - 48) sparks.shift();
      sparks.push({
        p: round.end.clone().addScaledVector(round.normal, 0.021), velocity,
        duration, life: duration, soft: round.soft,
      });
    }
  }

  function shoot(muzzle, ray, hit, range, style, soft = false) {
    const normal = hit?.face
      ? hit.face.normal.clone().applyMatrix3(normalMatrix.getNormalMatrix(hit.object.matrixWorld)).normalize()
      : null;
    if (normal && normal.dot(ray.direction) > 0) normal.negate();
    if (hit) end.copy(hit.point);
    else ray.at(range, end);
    start.copy(muzzle);
    if (hit && hit.distance < 1.55) ray.at(Math.min(0.22, hit.distance * 0.45), start);
    const length = start.distanceTo(end);
    if (active.length > 46) active.shift();
    active.push({
      start: start.clone(), end: end.clone(), length, normal, direction: ray.direction.clone(), soft, style,
      duration: T.MathUtils.clamp(length / 104, 0.036, 0.25), age: 0, burst: false,
    });
  }

  function write(index, a, b, light, color) {
    if (index >= max) return;
    streaks.attributes.position.setXYZ(index * 2, a.x, a.y, a.z);
    streaks.attributes.position.setXYZ(index * 2 + 1, b.x, b.y, b.z);
    tint.copy(color).multiplyScalar(light * 0.27);
    streaks.attributes.color.setXYZ(index * 2, tint.r, tint.g, tint.b);
    tint.copy(color).multiplyScalar(light * 1.15);
    streaks.attributes.color.setXYZ(index * 2 + 1, tint.r, tint.g, tint.b);
    heads.attributes.position.setXYZ(index, b.x, b.y, b.z);
    heads.attributes.color.setXYZ(index, tint.r, tint.g, tint.b);
  }

  function update(dt, pixelRatio) {
    let index = 0;
    for (let i = active.length - 1; i >= 0; i--) {
      const round = active[i];
      round.age += dt;
      const progress = Math.min(1, round.age / round.duration);
      if (progress >= 1 && !round.burst) { burst(round); round.burst = true; }
      const fade = 1 - Math.max(0, (round.age - round.duration) / 0.073);
      if (fade <= 0) { active.splice(i, 1); continue; }
      const span = Math.min(0.94, round.style.streak / Math.max(0.1, round.length));
      tip.lerpVectors(round.start, round.end, progress);
      tail.lerpVectors(round.start, round.end, Math.max(0, progress - span * fade));
      write(index++, tail, tip, fade * round.style.tracer, originColor);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const particle = sparks[i];
      particle.life -= dt;
      if (particle.life <= 0) { sparks.splice(i, 1); continue; }
      particle.velocity.y -= gravity * dt;
      particle.velocity.multiplyScalar(1 - dt * 1.2);
      particle.p.addScaledVector(particle.velocity, dt);
      tail.copy(particle.p).addScaledVector(particle.velocity, -0.024);
      write(index++, tail, particle.p, particle.life / particle.duration * (particle.soft ? 0.43 : 1), particle.soft ? dustColor : fadeColor);
    }
    dots.uniforms.pixelScale.value = pixelRatio;
    streaks.setDrawRange(0, Math.min(index, max) * 2);
    heads.setDrawRange(0, Math.min(index, max));
    for (const g of [streaks, heads]) {
      g.attributes.position.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
    }
  }

  function clear() {
    active.length = sparks.length = 0;
    streaks.setDrawRange(0, 0);
    heads.setDrawRange(0, 0);
  }
  return { shoot, update, clear };
}
