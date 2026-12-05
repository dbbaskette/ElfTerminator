// Grid pathfinding for the elves. Obstacles are the same axis-aligned boxes the player collides with.
function createNavGrid(bounds, obstacles, options) {
  'use strict';
  const cell = (options && options.cell) || .5, pad = (options && options.radius) || .3, margin = .35;
  const cols = Math.ceil(2 * bounds.x / cell), rows = Math.ceil(2 * bounds.z / cell), size = cols * rows;
  const blocked = new Uint8Array(size);
  const centerX = i => -bounds.x + (i + .5) * cell, centerZ = j => -bounds.z + (j + .5) * cell;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = centerX(i), z = centerZ(j);
    const wall = Math.abs(x) > bounds.x - margin - pad || Math.abs(z) > bounds.z - margin - pad;
    blocked[j * cols + i] = wall || obstacles.some(o => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad) ? 1 : 0;
  }
  const col = x => Math.max(0, Math.min(cols - 1, Math.floor((x + bounds.x) / cell)));
  const row = z => Math.max(0, Math.min(rows - 1, Math.floor((z + bounds.z) / cell)));
  function isBlocked(x, z) {
    if (Math.abs(x) >= bounds.x || Math.abs(z) >= bounds.z) return true;
    return blocked[row(z) * cols + col(x)] === 1;
  }
  function nearestFreeCell(x, z) {
    const ci = col(x), cj = row(z);
    if (!blocked[cj * cols + ci]) return cj * cols + ci;
    let best = -1, bestDistance = Infinity;
    for (let ring = 1; ring < 16 && best < 0; ring++) {
      for (let j = cj - ring; j <= cj + ring; j++) for (let i = ci - ring; i <= ci + ring; i++) {
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring || blocked[j * cols + i]) continue;
        const d = (centerX(i) - x) ** 2 + (centerZ(j) - z) ** 2;
        if (d < bestDistance) { bestDistance = d; best = j * cols + i; }
      }
    }
    return best;
  }
  function nearestFree(x, z) {
    if (!isBlocked(x, z)) return {x, z};
    const id = nearestFreeCell(x, z);
    return id < 0 ? {x: 0, z: 0} : {x: centerX(id % cols), z: centerZ(Math.floor(id / cols))};
  }
  function lineClear(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (cell * .45)));
    for (let k = 0; k <= steps; k++) if (isBlocked(ax + dx * k / steps, az + dz * k / steps)) return false;
    return true;
  }

  // A* with reusable buffers. `stamp` marks which entries belong to the current search.
  const cost = new Float32Array(size), parent = new Int32Array(size), seen = new Uint32Array(size), closed = new Uint32Array(size);
  const heapId = new Int32Array(size * 4), heapScore = new Float32Array(size * 4);
  let stamp = 0;
  const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  function findPath(ax, az, bx, bz) {
    const start = nearestFreeCell(ax, az), goal = nearestFreeCell(bx, bz);
    const end = isBlocked(bx, bz) ? {x: centerX(goal % cols), z: centerZ(Math.floor(goal / cols))} : {x: bx, z: bz};
    if (start < 0 || goal < 0) return [end];
    const sx = centerX(start % cols), sz = centerZ(Math.floor(start / cols));
    if (start === goal || lineClear(isBlocked(ax, az) ? sx : ax, isBlocked(ax, az) ? sz : az, end.x, end.z)) return [end];
    stamp++;
    const gi = goal % cols, gj = Math.floor(goal / cols);
    let count = 0;
    function push(id, score) {
      let k = count++;
      while (k > 0) {
        const up = (k - 1) >> 1;
        if (heapScore[up] <= score) break;
        heapId[k] = heapId[up]; heapScore[k] = heapScore[up]; k = up;
      }
      heapId[k] = id; heapScore[k] = score;
    }
    function pop() {
      const top = heapId[0], id = heapId[--count], score = heapScore[count];
      let k = 0;
      for (;;) {
        let child = 2 * k + 1;
        if (child >= count) break;
        if (child + 1 < count && heapScore[child + 1] < heapScore[child]) child++;
        if (heapScore[child] >= score) break;
        heapId[k] = heapId[child]; heapScore[k] = heapScore[child]; k = child;
      }
      heapId[k] = id; heapScore[k] = score;
      return top;
    }
    const estimate = (i, j) => {
      const dx = Math.abs(i - gi), dz = Math.abs(j - gj);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    cost[start] = 0; parent[start] = -1; seen[start] = stamp;
    push(start, estimate(start % cols, Math.floor(start / cols)));
    let found = false;
    while (count) {
      const id = pop();
      if (closed[id] === stamp) continue;
      closed[id] = stamp;
      if (id === goal) { found = true; break; }
      const i = id % cols, j = Math.floor(id / cols);
      for (const [di, dj, weight] of steps) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
        const next = nj * cols + ni;
        if (blocked[next] || closed[next] === stamp) continue;
        // Never cut the corner of a blocked cell.
        if (di && dj && (blocked[j * cols + ni] || blocked[nj * cols + i])) continue;
        const total = cost[id] + weight;
        if (seen[next] === stamp && total >= cost[next]) continue;
        cost[next] = total; parent[next] = id; seen[next] = stamp;
        if (count < heapId.length - 1) push(next, total + estimate(ni, nj));
      }
    }
    if (!found) return [end];
    const cells = [];
    for (let id = goal; id !== -1; id = parent[id]) cells.push(id);
    cells.reverse();
    const points = cells.map(id => ({x: centerX(id % cols), z: centerZ(Math.floor(id / cols))}));
    points[points.length - 1] = end;
    // String-pull the cell path into a few straight legs.
    // The first leg starts where the walker really stands, not at its cell centre, so it cannot clip a corner.
    const path = [];
    let anchor = isBlocked(ax, az) ? points[0] : {x: ax, z: az}, index = 1;
    while (index < points.length) {
      let reach = index;
      for (let k = points.length - 1; k > index; k--) {
        if (lineClear(anchor.x, anchor.z, points[k].x, points[k].z)) { reach = k; break; }
      }
      path.push(points[reach]); anchor = points[reach]; index = reach + 1;
    }
    return path;
  }
  function randomFree(rand) {
    for (let tries = 0; tries < 60; tries++) {
      const id = Math.floor(rand() * size);
      if (!blocked[id]) return {x: centerX(id % cols), z: centerZ(Math.floor(id / cols))};
    }
    return {x: 0, z: 0};
  }
  return {cell, cols, rows, isBlocked, nearestFree, lineClear, findPath, randomFree};
}
if (typeof window !== 'undefined') window.createNavGrid = createNavGrid;
