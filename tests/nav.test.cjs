const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'nav.js'), 'utf8') + '\nthis.createNavGrid = createNavGrid;', context);
const bounds = {x: 10, z: 8};
// A long sofa across the middle of the room with a gap at each end.
const sofa = {x: 0, z: 0, w: 12, d: 2, height: 1};
const grid = () => context.createNavGrid(bounds, [sofa], {cell: .5, radius: .3});

function walk(nav, path, from) {
  // Walks the path in small steps, the way an elf does, and reports any step onto a blocked tile.
  let x = from.x, z = from.z, bumps = 0;
  for (const point of path) {
    for (let guard = 0; guard < 2000; guard++) {
      const dx = point.x - x, dz = point.z - z, d = Math.hypot(dx, dz);
      if (d < .05) break;
      const step = Math.min(.05, d);
      x += dx / d * step; z += dz / d * step;
      if (nav.isBlocked(x, z)) bumps++;
    }
  }
  return {x, z, bumps};
}

test('walls and padded furniture are blocked, open floor is not', () => {
  const nav = grid();
  assert.equal(nav.isBlocked(0, 0), true);
  assert.equal(nav.isBlocked(0, 1.2), true);
  assert.equal(nav.isBlocked(0, 4), false);
  assert.equal(nav.isBlocked(9.9, 0), true);
  assert.equal(nav.isBlocked(50, 0), true);
});

test('a clear line of sight gives a single straight leg', () => {
  const nav = grid();
  const route = nav.findPath(-5, 5, 5, 5);
  assert.equal(route.length, 1);
  assert.deepEqual({x: route[0].x, z: route[0].z}, {x: 5, z: 5});
});

test('a route around the sofa never crosses a blocked tile', () => {
  const nav = grid();
  for (const from of [{x: 0, z: -5}, {x: -2.24, z: -1.76}, {x: 3.26, z: -1.74}, {x: -5.9, z: -1.6}]) {
    const to = {x: 1, z: 5}, route = nav.findPath(from.x, from.z, to.x, to.z);
    assert.ok(route.length >= 2, 'needs a detour');
    const end = walk(nav, route, from);
    assert.equal(end.bumps, 0);
    assert.ok(Math.hypot(end.x - to.x, end.z - to.z) < .1);
  }
});

test('goals and starts inside furniture snap to the nearest open floor', () => {
  const nav = grid();
  const free = nav.nearestFree(0, .4);
  assert.equal(nav.isBlocked(free.x, free.z), false);
  const route = nav.findPath(0, -5, 0, .4);
  const last = route[route.length - 1];
  assert.equal(nav.isBlocked(last.x, last.z), false);
  assert.ok(nav.findPath(0, 0, 4, 5).length >= 1);
});

test('random floor spots are always walkable', () => {
  const nav = grid();
  let seed = 1;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 100; i++) { const spot = nav.randomFree(rand); assert.equal(nav.isBlocked(spot.x, spot.z), false); }
});
