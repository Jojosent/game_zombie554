const minX = -20, minZ = -30, width = 41, depth = 43, size = width * depth;

export function createNavigation(solids) {
  const blocks = (x, z, pad) => solids.some(o =>
    Math.abs(o.x - x) < o.w / 2 + pad && Math.abs(o.z - z) < o.d / 2 + pad);
  const blocked = new Uint8Array(size);
  const distances = new Int16Array(size);
  const queue = new Int16Array(size);
  const index = (x, z) => x + z * width;
  const cell = (x, z) => index(
    Math.max(0, Math.min(width - 1, Math.round(x - minX))),
    Math.max(0, Math.min(depth - 1, Math.round(z - minZ))),
  );
  const center = (i) => [i % width + minX, Math.floor(i / width) + minZ];
  for (let i = 0; i < size; i++) {
    const [x, z] = center(i);
    blocked[i] = blocks(x, z, 0.42);
  }
  function neighbors(i) {
    const x = i % width;
    return [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width];
  }
  let previous = -1;
  function update(x, z) {
    let goal = cell(x, z);
    if (blocked[goal]) {
      let best = Infinity;
      for (let i = 0; i < size; i++) {
        if (blocked[i]) continue;
        const [cx, cz] = center(i);
        const distance = (cx - x) ** 2 + (cz - z) ** 2;
        if (distance < best) { best = distance; goal = i; }
      }
    }
    if (goal === previous) return;
    previous = goal;
    distances.fill(-1);
    distances[goal] = 0;
    queue[0] = goal;
    let count = 1;
    for (let read = 0; read < count; read++) {
      const current = queue[read];
      for (const next of neighbors(current)) {
        if (next < 0 || next >= size || blocked[next] || distances[next] !== -1) continue;
        distances[next] = distances[current] + 1;
        queue[count++] = next;
      }
    }
  }
  function clear(x, z, toX, toZ, pad = 0.38) {
    const steps = Math.ceil(Math.hypot(toX - x, toZ - z) / 0.43);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (blocks(x + (toX - x) * t, z + (toZ - z) * t, pad)) return false;
    }
    return true;
  }
  function waypoint(x, z, toX, toZ) {
    if (clear(x, z, toX, toZ)) return [toX, toZ];
    const from = cell(x, z);
    const order = [from, ...neighbors(from)].filter(i => i >= 0 && i < size && distances[i] >= 0)
      .sort((a, b) => distances[a] - distances[b]);
    for (const next of order) {
      const [nx, nz] = center(next);
      if (clear(x, z, nx, nz)) return [nx, nz];
    }
    return [x, z];
  }
  return { update, clear, waypoint, blocks };
}
