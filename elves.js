// The presents under the tree and the elves who want them.
function createPresents(T, world, nav) {
  'use strict';
  const scene = world.scene;
  const list = world.presents.map((p, index) => ({index, group: p.group, halo: p.halo, home: p.home, turn: p.turn, height: p.height,
    state: 'home', carrier: null, claim: null, t: 0, from: new T.Vector3(), x: p.home.x, z: p.home.z}));
  function place(p, x, y, z) {
    scene.add(p.group); p.group.position.set(x, y, z); p.group.scale.setScalar(1); p.group.rotation.set(0, p.turn, 0);
    p.group.visible = true; p.x = x; p.z = z;
  }
  function reset() {
    for (const p of list) { p.state = 'home'; p.carrier = p.claim = null; p.halo.visible = false; place(p, p.home.x, 0, p.home.z); }
  }
  function available(elf) {
    return list.filter(p => (p.state === 'home' || p.state === 'dropped') && (!p.claim || p.claim === elf || !p.claim.alive));
  }
  function take(p, elf) {
    p.state = 'carried'; p.carrier = elf; p.claim = elf; p.halo.visible = false;
    elf.model.carry.add(p.group); p.group.position.set(0, 0, 0); p.group.rotation.set(0, .4, 0);
    p.group.scale.setScalar(.8 / elf.model.root.scale.x);
  }
  function drop(p, x, z) {
    const spot = nav.nearestFree(x, z);
    p.state = 'dropped'; p.carrier = p.claim = null; p.t = 0; p.halo.visible = true;
    place(p, spot.x, 0, spot.z);
  }
  function steal(p) {
    p.state = 'stolen'; p.carrier = p.claim = null; p.halo.visible = false;
    scene.add(p.group); p.group.visible = false;
  }
  function sendHome(p) {
    p.state = 'returning'; p.t = 0; p.carrier = p.claim = null; p.halo.visible = false; p.from.copy(p.group.position);
  }
  // Brings one stolen present back from above the tree. Returns it, or null when nothing was lost.
  function restore() {
    const p = list.find(item => item.state === 'stolen');
    if (!p) return null;
    place(p, p.home.x, 7.5, p.home.z); p.state = 'returning'; p.t = 0; p.from.copy(p.group.position);
    return p;
  }
  function step(dt, time) {
    for (const p of list) {
      if (p.state === 'returning') {
        p.t = Math.min(1, p.t + dt / .7);
        const ease = p.t * p.t * (3 - 2 * p.t);
        p.group.position.lerpVectors(p.from, p.home, ease); p.group.position.y += Math.sin(Math.PI * p.t) * 2.2;
        p.group.rotation.y = p.turn + (1 - ease) * 7;
        if (p.t === 1) { p.state = 'home'; place(p, p.home.x, 0, p.home.z); }
      } else if (p.state === 'dropped') {
        p.t += dt;
        p.group.position.y = Math.abs(Math.sin(Math.min(p.t, .6) / .6 * Math.PI * 2)) * .35 * Math.max(0, 1 - p.t / .6) + .06 + .05 * Math.sin(time * 4);
        p.group.rotation.y += dt * 1.4;
        p.halo.scale.setScalar((1 + .16 * Math.sin(time * 6)) / 1); p.halo.material.opacity = .65 + .3 * Math.sin(time * 6);
      }
    }
  }
  reset();
  return {list, reset, available, take, drop, steal, sendHome, restore, step,
    get remaining() { return list.reduce((n, p) => n + (p.state !== 'stolen' ? 1 : 0), 0); },
    get stolen() { return list.reduce((n, p) => n + (p.state === 'stolen' ? 1 : 0), 0); },
    get carried() { return list.reduce((n, p) => n + (p.state === 'carried' ? 1 : 0), 0); }};
}

function createElfSquad(T, world, nav, presents, snowballs, fx, audio, hooks) {
  'use strict';
  const R = KrampusRules, V = (x, y, z) => new T.Vector3(x, y, z);
  const kit = createElfMinionKit(T, world.kit.surface('felt', 0xffffff, 2, 2).map);
  const POOL = {thief: 9, scout: 7, frost: 5, brute: 4, gold: 3}, CAP = 30;
  const rand = Math.random, turn = (a, b, alpha) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, alpha);
  const pool = [], active = [];
  for (const type in POOL) kit.crowd(type, POOL[type], world.scene);
  for (const type in POOL) for (let i = 0; i < POOL[type]; i++) {
    const model = kit.build(type), def = R.ELF_TYPES[type];
    // Skeletons are posed and updated by hand in step(), so the renderer's own pass can skip the whole pool.
    model.root.visible = false; model.root.matrixWorldAutoUpdate = false; model.root.scale.setScalar(def.scale); world.scene.add(model.root);
    pool.push({type, def, model, root: model.root, alive: false, state: 'idle', center: V(0, 0, 0), pop: V(0, 0, 0), scale: def.scale,
      radius: .76 * def.scale, half: .3 * def.scale / .47, isBoss: false});
  }
  const blobMap = world.kit.texture(64, 64, c => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(10,8,10,.7)'); g.addColorStop(.55, 'rgba(10,8,10,.32)'); g.addColorStop(1, 'rgba(10,8,10,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  });
  const blobGeometry = new T.PlaneGeometry(1, 1); blobGeometry.rotateX(-Math.PI / 2);
  const blobs = new T.InstancedMesh(blobGeometry, new T.MeshBasicMaterial({map: blobMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1}), CAP);
  const shells = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({color: 0xa2f1ff, emissive: 0x54b9d4, emissiveIntensity: .8, transparent: true, opacity: .42, flatShading: true, depthWrite: false}), CAP);
  blobs.frustumCulled = shells.frustumCulled = false; blobs.count = shells.count = 0; world.scene.add(blobs, shells);
  const stamp = new T.Object3D(), bossBefore = V(0, 0, 0);

  // ----- Jingles, the boss, reuses the sculpted shelf doll and its mantel-to-floor escape route. -----
  let routeFlip = Math.random() < .5;
  function escapeRoute() {
    const m = world.mantel, shelf = V(m.x, m.y, m.z), edge = shelf.clone(); edge.x = 2.27;
    const steps = world.steps.map(s => V(s.x, s.h + .03, s.z)), entry = V(5.05, 0, -5.3);
    const sofa = [[10.9, 0, -2.5], [13.45, 1.44, -1.75], [13.45, 1.44, 1.72], [11.45, 0, 3.45], [7.5, 0, 5.7]];
    const table = [[-5.55, 0, 2.8], [-7.05, 1.68, 4.42], [-9.67, 1.68, 5.22], [-11.2, 0, 4.2], [-10.7, 0, .7]];
    const circuit = [...sofa, [1.5, 0, 6.9], ...table, [-5.35, 0, -2.4], [-1.5, 0, -3.8]];
    if (routeFlip) circuit.reverse();
    routeFlip = !routeFlip;
    const floor = [entry, ...circuit.map(([x, y, z]) => {
      const point = V(x, y, z);
      if (y > 0 && z === 1.72) point.refuge = 'sofa';
      if (y > 0 && z === 5.22) point.refuge = 'coffee table';
      return point;
    }), entry.clone()];
    return [shelf, edge, ...steps, ...floor, ...steps.slice().reverse(), edge];
  }
  const boss = {type: 'boss', def: R.ELF_TYPES.boss, model: world.quarry, root: world.elf, alive: false, state: 'idle', isBoss: true,
    center: V(0, 0, 0), pop: V(0, 0, 0), scale: R.ELF_TYPES.boss.scale, radius: .68, half: .62, vx: 0, vz: 0};
  world.elf.visible = false; world.elf.matrixWorldAutoUpdate = false;

  function reset() {
    for (const e of pool) { e.alive = false; e.root.visible = false; e.state = 'idle'; e.carrying = e.present = e.perch = null; }
    boss.alive = false; boss.root.visible = false; boss.state = 'idle'; world.showFrost(false);
    active.length = 0; blobs.count = shells.count = 0; kit.begin(); kit.end();
    for (const perch of world.perches) perch.holder = null;
  }
  function pathTo(e, x, z) { e.path = nav.findPath(e.x, e.z, x, z); e.pi = 0; e.stuck = 0; e.goalX = x; e.goalZ = z; }
  function spawn(type, exit, speed) {
    const e = pool.find(item => item.type === type && !item.alive);
    if (!e) return null;
    Object.assign(e, {alive: true, state: 'enter', t: 0, exit, hp: e.def.hp, speed: e.def.speed * speed, x: exit.inside.x, z: exit.inside.z, y: 0, ground: 0,
      yaw: Math.atan2(exit.nav.x - exit.inside.x, exit.nav.z - exit.inside.z), vx: 0, vz: 0, present: null, carrying: null, perch: null, path: [], pi: 0,
      frozen: 0, stun: 0, seed: rand() * 9, air: false, hop: 0, hopCool: 1 + rand() * 2, cool: 1.2 + rand() * 1.5, windup: 0, throws: 0, flinch: 0, startle: 0, stuck: 0, wedged: 0, grow: 0, roam: 0, life: 0, sparkle: 0});
    e.root.visible = true; e.root.rotation.set(0, e.yaw, 0); e.model.body.rotation.set(0, 0, 0);
    active.push(e);
    exit.openUntil = hooks.time() + 1.3;
    if (exit.kind === 'chimney') { fx.soot(exit.inside, 12); audio.cue('chimney', exit.inside); } else audio.cue('door', exit.inside);
    if (type === 'gold') audio.cue('gold', exit.inside); else if (rand() < .6) audio.cue('giggle', exit.inside);
    return e;
  }
  function spawnBoss(hp, speed) {
    Object.assign(boss, {alive: true, state: 'boss', t: 0, hp, maxHp: hp, speed: boss.def.speed * speed, route: escapeRoute(), waypoint: 0, legTime: 0, perchWait: 3.6, seat: 1,
      vault: null, refugePause: 0, lastRefuge: null, frozen: 0, stun: 0, flash: 0, cool: 1.4, air: false, carrying: null, present: null, vaultsLeft: 3, y: 0, ground: 0, yaw: .2});
    boss.root.visible = true; boss.root.scale.setScalar(boss.scale); boss.root.position.copy(boss.route[0]); boss.root.rotation.set(0, .2, 0);
    boss.x = boss.route[0].x; boss.z = boss.route[0].z;
    boss.model.body.rotation.set(0, 0, 0); boss.model.head.rotation.set(0, 0, 0);
    active.push(boss);
    fx.confetti(V(boss.x, boss.route[0].y + 1, boss.z), 30); audio.cue('bosslaugh', boss.root.position);
    return boss;
  }
  function release(e) {
    e.alive = false; e.root.visible = false; e.state = 'idle';
    if (e.perch) { e.perch.holder = null; e.perch = null; }
    if (e.present && e.present.claim === e) e.present.claim = null;
    e.present = null;
    const at = active.indexOf(e);
    if (at >= 0) active.splice(at, 1);
    if (e.isBoss) world.showFrost(false);
  }

  function decide(e, ctx) {
    if (e.type === 'gold') {
      // A lap of honour: run to a far corner a few times, then leave by the farthest door.
      if (e.life > 8.5) {
        let far = world.exits[0], distance = -1;
        for (const exit of world.exits) { const d = Math.hypot(exit.nav.x - ctx.player.x, exit.nav.z - ctx.player.z); if (d > distance) { distance = d; far = exit; } }
        e.exit = far; e.state = 'escape'; pathTo(e, far.nav.x, far.nav.z);
        return;
      }
      let spot = nav.randomFree(rand);
      for (let tries = 0; tries < 8 && (Math.hypot(spot.x - e.x, spot.z - e.z) < 8 || Math.hypot(spot.x - ctx.player.x, spot.z - ctx.player.z) < 5); tries++) spot = nav.randomFree(rand);
      e.state = 'roam'; e.roam = 6; pathTo(e, spot.x, spot.z);
      return;
    }
    if (e.type === 'frost') {
      const free = world.perches.filter(p => !p.holder && !(boss.alive && p.spot.y > 3));
      if (free.length) {
        // Prefer a perch with a view of Krampus that is not right on top of him.
        free.sort((a, b) => Math.abs(Math.hypot(a.spot.x - ctx.player.x, a.spot.z - ctx.player.z) - 8) - Math.abs(Math.hypot(b.spot.x - ctx.player.x, b.spot.z - ctx.player.z) - 8));
        const perch = free[Math.floor(rand() * Math.min(3, free.length))];
        perch.holder = e; e.perch = perch; e.state = 'toPerch'; pathTo(e, perch.from.x, perch.from.z);
        return;
      }
    } else {
      const options = presents.available(e);
      if (options.length) {
        let best = null, bestScore = Infinity;
        for (const p of options) {
          const score = Math.hypot(p.x - e.x, p.z - e.z) + .35 * Math.hypot(p.x - e.exit.nav.x, p.z - e.exit.nav.z) + rand() * 3;
          if (score < bestScore) { bestScore = score; best = p; }
        }
        e.present = best; best.claim = e; e.state = 'seek'; pathTo(e, best.x, best.z);
        return;
      }
    }
    const spot = nav.randomFree(rand);
    e.state = 'roam'; e.roam = 1.5 + rand() * 2; pathTo(e, spot.x, spot.z);
  }
  function advance(e, dt, speed) {
    if (e.pi >= e.path.length) return true;
    const wp = e.path[e.pi];
    let dx = wp.x - e.x, dz = wp.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d < .24) { e.pi++; return e.pi >= e.path.length; }
    dx /= d; dz /= d;
    let mx = dx * speed, mz = dz * speed;
    if (e.def.zig && d > 1.1) { const s = Math.cos(e.t * 5.2 + e.seed) * e.def.zig * speed; mx -= dz * s; mz += dx * s; }
    const nx = e.x + mx * dt, nz = e.z + mz * dt, fromX = e.x, fromZ = e.z;
    // An elf that somehow stands on a blocked tile may always walk out of it.
    const inside = nav.isBlocked(e.x, e.z);
    if (inside || !nav.isBlocked(nx, nz)) { e.x = nx; e.z = nz; e.stuck = Math.max(0, e.stuck - dt); }
    else if (!nav.isBlocked(e.x + dx * speed * dt, e.z + dz * speed * dt)) { e.x += dx * speed * dt; e.z += dz * speed * dt; }
    else {
      // Slide along whichever axis is open, and re-plan if that keeps happening.
      if (!nav.isBlocked(nx, e.z)) e.x = nx; else if (!nav.isBlocked(e.x, nz)) e.z = nz;
      e.stuck += dt;
    }
    // Velocity is what really happened, so shots lead a wedged elf correctly.
    const k = Math.min(1, dt * 6), inv = 1 / Math.max(dt, 1e-4);
    e.vx += ((e.x - fromX) * inv - e.vx) * k; e.vz += ((e.z - fromZ) * inv - e.vz) * k;
    e.yaw = turn(e.yaw, Math.atan2(mx, mz), dt * 11);
    if (e.stuck > .5) {
      e.wedged++;
      // Last resort: hop to the nearest open tile centre and plan from there.
      if (e.wedged > 2) { const spot = nav.nearestFree(e.x + (rand() - .5) * 1.2, e.z + (rand() - .5) * 1.2); e.x = spot.x; e.z = spot.z; e.wedged = 0; }
      pathTo(e, e.goalX, e.goalZ);
    }
    return false;
  }
  function hand(e) {
    return () => (e.alive && e.state !== 'pop' && e.frozen <= 0 && e.stun <= 0 ? V(e.center.x, e.center.y + .45 * e.scale / .47, e.center.z) : null);
  }
  function lob(e, ctx, offsetX = 0, offsetZ = 0) {
    const lead = .4 + rand() * .25;
    const x = Math.max(-world.bounds.x + 1, Math.min(world.bounds.x - 1, ctx.player.x + ctx.player.vx * lead + offsetX));
    const z = Math.max(-world.bounds.z + 1, Math.min(world.bounds.z - 1, ctx.player.z + ctx.player.vz * lead + offsetZ));
    if (snowballs.launch(hand(e), x, z, .6, .9)) { e.windup = .6; hooks.onThrow(e); return true; }
    return false;
  }

  function stepMinion(e, dt, ctx) {
    e.t += dt; e.grow = Math.min(1, e.grow + dt * 4);
    e.flinch = Math.max(0, e.flinch - dt); e.windup = Math.max(0, e.windup - dt); e.startle = Math.max(0, e.startle - dt);
    if (e.state === 'pop') {
      e.pop.y -= dt * 13; e.x += e.pop.x * dt; e.z += e.pop.z * dt; e.y = Math.max(0, e.y + e.pop.y * dt);
      e.vx = e.vz = 0;
      if (e.t > .75) release(e);
      return;
    }
    if (e.frozen > 0) { e.frozen -= dt; e.vx = e.vz = 0; if (e.frozen <= 0) fx.ice(e.center, 8); return; }
    if (e.stun > 0) { e.stun -= dt; e.vx = e.vz = 0; return; }
    const toPlayer = Math.hypot(ctx.player.x - e.x, ctx.player.z - e.z);
    const panic = toPlayer < 3.6 || e.startle > 0 ? 1.22 : 1;
    let speed = e.speed * panic * (e.flinch > 0 ? .3 : 1);
    e.air = false; e.life += dt;
    if (e.type === 'gold' && (e.sparkle -= dt) <= 0) { e.sparkle = .05; fx.trail(e.center, 0xffd94a, .16, .5); }
    // Scouts bound along; a hop makes them an air-shot target.
    if ((e.def.hops || ctx.bouncy) && (e.state === 'seek' || e.state === 'flee' || e.state === 'roam' || e.state === 'escape')) {
      e.hopCool -= dt;
      if (e.hop <= 0 && e.hopCool <= 0) { e.hop = .5; e.hopCool = ctx.bouncy ? .35 + rand() * .5 : 1.3 + rand() * 1.4; }
    }
    if (e.hop > 0) { e.hop = Math.max(0, e.hop - dt); e.y = e.ground + Math.sin(Math.PI * (1 - e.hop / .5)) * .85; e.air = e.hop > .06; } else if (e.state !== 'enter' && e.state !== 'leave' && e.state !== 'vault') e.y = e.ground;
    switch (e.state) {
      case 'enter': {
        const k = Math.min(1, e.t / .7), inside = e.exit.inside, out = e.exit.nav;
        if (e.exit.kind === 'chimney') {
          const drop = Math.min(1, e.t / .3), hop = Math.max(0, (e.t - .3) / .4);
          e.x = inside.x + (out.x - inside.x) * hop; e.z = inside.z + (out.z - inside.z) * hop;
          e.y = (1 - drop) * 2.2 + inside.y * (1 - hop) + Math.sin(Math.PI * Math.min(1, hop)) * .7;
        } else { e.x = inside.x + (out.x - inside.x) * k; e.z = inside.z + (out.z - inside.z) * k; e.y = Math.sin(Math.PI * k) * .35; }
        e.air = true;
        if (k === 1) { e.y = 0; e.x = out.x; e.z = out.z; decide(e, ctx); hooks.onSpawn(e); }
        break;
      }
      case 'seek': {
        const p = e.present;
        if (!p || (p.state !== 'home' && p.state !== 'dropped') || (p.claim && p.claim !== e)) { e.present = null; decide(e, ctx); break; }
        if (Math.hypot(p.x - e.goalX, p.z - e.goalZ) > .5) pathTo(e, p.x, p.z);
        const arrived = advance(e, dt, speed);
        if (Math.hypot(p.x - e.x, p.z - e.z) < .7 || arrived) { e.state = 'grab'; e.t = 0; }
        break;
      }
      case 'grab': {
        const p = e.present;
        e.vx = e.vz = 0;
        if (!p || (p.state !== 'home' && p.state !== 'dropped')) { e.present = null; decide(e, ctx); break; }
        e.yaw = turn(e.yaw, Math.atan2(p.x - e.x, p.z - e.z), dt * 10);
        if (e.t >= e.def.grab * ctx.grab) {
          presents.take(p, e); e.carrying = p; e.present = null;
          if (ctx.smartExits) {
            let best = e.exit, bestDistance = Infinity;
            for (const exit of world.exits) { const d = Math.hypot(exit.nav.x - e.x, exit.nav.z - e.z) + rand() * 6; if (d < bestDistance) { bestDistance = d; best = exit; } }
            e.exit = best;
          }
          e.state = 'flee'; pathTo(e, e.exit.nav.x, e.exit.nav.z); hooks.onGrab(e, p);
        }
        break;
      }
      case 'flee': {
        if (!e.carrying) { decide(e, ctx); break; }
        if (advance(e, dt, speed * e.def.carry * ctx.carry)) { e.state = 'leave'; e.t = 0; e.exit.openUntil = hooks.time() + 1; }
        break;
      }
      case 'escape': {
        if (advance(e, dt, speed)) { e.state = 'leave'; e.t = 0; e.exit.openUntil = hooks.time() + 1; hooks.onGoldEscaped(e); }
        break;
      }
      case 'leave': {
        const k = Math.min(1, e.t / .6), inside = e.exit.inside, out = e.exit.nav;
        e.x = out.x + (inside.x - out.x) * k; e.z = out.z + (inside.z - out.z) * k;
        e.y = Math.sin(Math.PI * k) * .5 + (e.exit.kind === 'chimney' ? inside.y * k + Math.max(0, k - .7) * 6 : 0);
        e.yaw = turn(e.yaw, Math.atan2(inside.x - out.x, inside.z - out.z), dt * 12); e.air = true; e.vx = e.vz = 0;
        if (k === 1) {
          const p = e.carrying; e.carrying = null;
          if (p) { presents.steal(p); hooks.onStolen(e, p); }
          if (e.exit.kind === 'chimney') fx.soot(e.exit.inside, 10);
          release(e);
        }
        break;
      }
      case 'roam': {
        e.roam -= dt;
        const done = advance(e, dt, speed * .85);
        if (e.type === 'frost') {
          e.cool -= dt;
          if (e.cool <= 0 && toPlayer < 13) { e.cool = lob(e, ctx) ? ctx.throwEvery * (.8 + rand() * .5) : .6; }
        }
        if (done || e.roam <= 0) decide(e, ctx);
        break;
      }
      case 'toPerch': {
        if (!e.perch || e.perch.holder !== e) { e.perch = null; decide(e, ctx); break; }
        if (advance(e, dt, speed)) { e.state = 'vault'; e.t = 0; e.fromX = e.x; e.fromZ = e.z; e.fromY = e.ground; audio.cue('vault', e.center); }
        break;
      }
      case 'vault': {
        const k = Math.min(1, e.t / .62), ease = k * k * (3 - 2 * k), to = e.vaultTo || e.perch.spot;
        e.x = e.fromX + (to.x - e.fromX) * ease; e.z = e.fromZ + (to.z - e.fromZ) * ease;
        e.y = e.fromY + (to.y - e.fromY) * ease + Math.sin(Math.PI * k) * (1.1 + Math.abs(to.y - e.fromY) * .35);
        e.yaw = turn(e.yaw, Math.atan2(to.x - e.fromX, to.z - e.fromZ), dt * 12); e.air = true; e.vx = e.vz = 0;
        if (k === 1) {
          e.y = e.ground = to.y;
          if (e.vaultTo) { e.vaultTo = null; decide(e, ctx); } else { e.state = 'perch'; e.throws = 0; e.cool = .5 + rand() * .8; }
        }
        break;
      }
      case 'perch': {
        e.vx = e.vz = 0; e.cool -= dt;
        e.yaw = turn(e.yaw, Math.atan2(ctx.player.x - e.x, ctx.player.z - e.z), dt * 7);
        if (e.cool <= 0) {
          if (toPlayer < 17 && lob(e, ctx)) { e.throws++; e.cool = ctx.throwEvery * (.85 + rand() * .4); } else e.cool = .5;
        }
        // After a few throws, or when Krampus gets close, jump down and pick a new spot.
        if (e.throws >= 4 || (toPlayer < 2.3 && e.windup <= 0)) {
          const perch = e.perch; perch.holder = null; e.perch = null;
          e.state = 'vault'; e.t = 0; e.fromX = e.x; e.fromZ = e.z; e.fromY = e.y; e.vaultTo = V(perch.from.x, 0, perch.from.z);
        }
        break;
      }
    }
  }

  function bossVault(e, ctx) {
    const refuges = e.route.filter(p => p.refuge && p.refuge !== e.lastRefuge);
    refuges.sort((a, b) => Math.hypot(a.x - ctx.player.x, a.z - ctx.player.z) - Math.hypot(b.x - ctx.player.x, b.z - ctx.player.z));
    const to = refuges[0];
    e.vault = {from: e.root.position.clone(), to, index: e.route.indexOf(to), progress: 0};
    e.lastRefuge = to.refuge; e.perchWait = 0; e.refugePause = 0; e.vaultsLeft--;
    audio.cue('vault', e.center); hooks.onBossVault(to.refuge);
  }
  function stepBoss(e, dt, ctx) {
    const p = e.root.position;
    e.t += dt; e.flash = Math.max(0, e.flash - dt); e.cool -= dt;
    if (e.state === 'pop') {
      e.vx = e.vz = 0; p.y += dt * 1.6; e.root.rotation.y += dt * 16; e.root.scale.setScalar(Math.max(.01, e.scale * (1 - e.t / 1.3)));
      e.root.updateMatrixWorld(true);
      if (e.t > 1.3) release(e);
      return;
    }
    const before = bossBefore.copy(p);
    if (e.frozen > 0) { e.frozen -= dt; if (e.frozen <= 0) fx.ice(e.center, 14); }
    else if (e.stun > 0) e.stun -= dt;
    else if (e.vault) {
      const v = e.vault; v.progress = Math.min(1, v.progress + dt / 1.05);
      const t = v.progress, ease = t * t * (3 - 2 * t);
      p.lerpVectors(v.from, v.to, ease); p.y += 4.1 * Math.sin(Math.PI * t);
      e.yaw = turn(e.yaw, Math.atan2(v.to.x - v.from.x, v.to.z - v.from.z), dt * 9);
      if (t === 1) { e.waypoint = v.index; e.legTime = 0; e.refugePause = 2.2; e.cool = .35; e.vault = null; fx.snow(p, 14); audio.cue('thud', p); }
    } else if (e.refugePause > 0 || e.perchWait > 0) {
      if (e.refugePause > 0) e.refugePause = Math.max(0, e.refugePause - dt); else e.perchWait = Math.max(0, e.perchWait - dt);
      e.yaw = turn(e.yaw, Math.atan2(ctx.player.x - p.x, ctx.player.z - p.z), dt * 8);
      if (e.cool <= 0) {
        // A fan of three: stand still and one of them lands on you.
        lob(e, ctx); lob(e, ctx, 2.4 * Math.cos(e.yaw), -2.4 * Math.sin(e.yaw)); lob(e, ctx, -2.4 * Math.cos(e.yaw), 2.4 * Math.sin(e.yaw));
        e.cool = 2.1; audio.cue('bosslaugh', p);
      }
    } else {
      const from = e.route[e.waypoint], next = (e.waypoint + 1) % e.route.length, to = e.route[next];
      const jump = Math.abs(to.y - from.y) > .15, distance = from.distanceTo(to);
      const pace = (Math.hypot(ctx.player.x - p.x, ctx.player.z - p.z) < 3.5 ? 1.3 : 1) * e.speed;
      e.legTime = Math.min(1, e.legTime + dt / (jump ? .6 : distance / pace));
      p.lerpVectors(from, to, e.legTime);
      if (jump) p.y += Math.sin(Math.PI * e.legTime) * .5;
      e.yaw = turn(e.yaw, Math.atan2(to.x - from.x, to.z - from.z), dt * 9);
      if (e.legTime >= 1) { e.legTime = 0; e.waypoint = next; if (next === 0) { e.perchWait = 4.2; e.cool = 1; } }
      if (e.cool <= 0 && Math.hypot(ctx.player.x - p.x, ctx.player.z - p.z) < 14) { lob(e, ctx); e.cool = 2.4; }
    }
    e.x = p.x; e.z = p.z; e.y = p.y;
    e.vx = (p.x - before.x) / dt; e.vz = (p.z - before.z) / dt;
    e.air = !!e.vault || (p.y > .2 && Math.abs(p.y - before.y) / dt > .3);
    e.root.rotation.y = e.yaw;
    // The sculpted doll keeps its seated-to-running blend from the original chase.
    const q = e.model, seated = e.perchWait > 0 && e.frozen <= 0 ? 1 : 0;
    e.seat += (seated - e.seat) * Math.min(1, dt * 9);
    const still = e.frozen > 0 || e.stun > 0 || e.refugePause > 0;
    const stride = still ? 0 : Math.sin(e.t * 12) * (1 - e.seat);
    q.body.position.y = -e.seat * .86 + Math.abs(stride) * .074 + Math.sin(e.flash / .4 * Math.PI) * .19;
    q.body.rotation.z = .32 * e.flash + (e.vault ? e.vault.progress : 0) * Math.PI * 2 + (e.stun > 0 ? Math.sin(e.t * 9) * .2 : 0);
    q.head.rotation.y = Math.sin(e.t * (seated ? 2 : 3.3)) * (seated ? .35 : .48);
    q.legs.forEach((l, i) => { const swing = (i ? -1 : 1) * stride; l.rotation.x = -Math.PI * .48 * e.seat + swing * .57; q.knees[i].rotation.x = 1.43 * e.seat + Math.max(0, -swing) * .35; });
    q.arms.forEach((arm, i) => { arm.rotation.x = -e.seat * .7 + (i ? 1 : -1) * stride * .65; arm.rotation.z = (i ? 1 : -1) * (.14 - .4 * e.seat); });
    if (e.windup > 0 || e.refugePause > 0) q.arms[1].rotation.x = -2.2;
    e.windup = Math.max(0, e.windup - dt);
    e.root.updateMatrixWorld(true);
    q.aim.getWorldPosition(e.center);
    world.showFrost(e.frozen > 0);
  }

  function poseMinion(e, dt, time) {
    const m = e.model, root = e.root;
    root.position.set(e.x, e.y, e.z);
    const s = e.scale * (.25 + .75 * e.grow);
    if (e.state === 'pop') {
      root.rotation.x += dt * 15; root.rotation.z += dt * 9;
      root.scale.setScalar(Math.max(.01, s * (1 - Math.max(0, e.t - .35) / .4)));
    } else {
      const squash = e.flinch > 0 ? 1 - .25 * Math.sin(e.flinch / .25 * Math.PI) : 1;
      root.rotation.set(0, e.yaw, 0); root.scale.set(s / Math.sqrt(squash), s * squash, s / Math.sqrt(squash));
    }
    const moving = (e.state === 'seek' || e.state === 'flee' || e.state === 'roam' || e.state === 'toPerch' || e.state === 'escape') && e.frozen <= 0 && e.stun <= 0;
    if (e.frozen > 0) return;
    const stride = moving ? Math.sin(e.t * (9 + e.speed * 1.6) + e.seed) : 0, carrying = !!e.carrying;
    m.legs[0].rotation.x = stride * .95; m.legs[1].rotation.x = -stride * .95;
    m.body.position.y = Math.abs(stride) * .08 - (e.state === 'grab' ? .22 * Math.sin(Math.min(1, e.t / e.def.grab) * Math.PI) : 0);
    m.body.rotation.x = moving ? (carrying ? -.08 : .2) : 0;
    m.body.rotation.z = e.stun > 0 ? Math.sin(time * 9 + e.seed) * .22 : 0;
    m.head.rotation.y = e.stun > 0 ? time * 7 : Math.sin(e.t * 3.1 + e.seed) * .4;
    m.head.rotation.z = e.stun > 0 ? .3 : 0;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, arm = m.arms[i];
      if (carrying) { arm.rotation.x = -2.95 + stride * .08; arm.rotation.z = -side * .32; }
      else if (e.state === 'grab') { arm.rotation.x = -1.3; arm.rotation.z = -side * .2; }
      else if (e.air && e.hop > 0) { arm.rotation.x = -2.6; arm.rotation.z = side * .6; }
      else { arm.rotation.x = -side * stride * .8; arm.rotation.z = side * .16; }
    }
    if (e.windup > 0) { m.arms[1].rotation.x = -2.7 + (1 - e.windup / .6) * 1.6; m.arms[1].rotation.z = .2; }
    if (e.state === 'perch' && e.windup <= 0) { m.arms[0].rotation.x = -2.4 + Math.sin(e.t * 8) * .25; m.arms[0].rotation.z = -.5; }
    if (carrying) e.carrying.group.rotation.z = Math.sin(e.t * 11) * .08;
  }

  function step(dt, ctx, time) {
    for (let i = active.length - 1; i >= 0; i--) {
      const e = active[i];
      if (e.isBoss) stepBoss(e, dt, ctx); else stepMinion(e, dt, ctx);
    }
    // Keep runners from stacking on the same floor tile.
    for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
      const a = active[i], b = active[j];
      if (a.isBoss || b.isBoss || a.y > .1 || b.y > .1 || a.state === 'pop' || b.state === 'pop' || a.state === 'grab' || b.state === 'grab') continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d > .62 || d < .001) continue;
      const push = (.62 - d) * .5, px = dx / d * push, pz = dz / d * push;
      if (!nav.isBlocked(a.x - px, a.z - pz)) { a.x -= px; a.z -= pz; }
      if (!nav.isBlocked(b.x + px, b.z + pz)) { b.x += px; b.z += pz; }
    }
    let blobCount = 0, shellCount = 0;
    kit.begin();
    for (const e of active) {
      if (!e.isBoss) {
        poseMinion(e, dt, time);
        e.center.set(e.x, e.y + 1.27 * e.scale, e.z);
        e.root.updateMatrixWorld(true); kit.place(e.model);
      }
      if (e.state !== 'pop' && blobCount < CAP) {
        const lift = Math.max(0, e.y - (e.ground || 0)), size = (e.isBoss ? 1.5 : 1.9 * e.scale) * Math.max(.45, 1 - lift * .25);
        const floor = e.isBoss ? (e.y > .3 && !e.air ? e.y : 0) : (e.ground || 0);
        stamp.position.set(e.x, floor + .045, e.z); stamp.rotation.set(0, 0, 0); stamp.scale.set(size, 1, size); stamp.updateMatrix();
        blobs.setMatrixAt(blobCount++, stamp.matrix);
      }
      if (e.frozen > 0 && !e.isBoss && shellCount < CAP) {
        stamp.position.copy(e.center); stamp.position.y -= .12 * e.scale; stamp.rotation.set(0, e.seed, 0);
        stamp.scale.set(.72 * e.scale, 1.3 * e.scale, .72 * e.scale); stamp.updateMatrix();
        shells.setMatrixAt(shellCount++, stamp.matrix);
      }
    }
    kit.end();
    blobs.count = blobCount; shells.count = shellCount;
    blobs.instanceMatrix.needsUpdate = shells.instanceMatrix.needsUpdate = true;
  }

  // Applies one point of damage. Returns what the hit achieved so the game can score it.
  function damage(e, dirX, dirZ, amount = 1) {
    if (!e.alive || e.state === 'pop') return null;
    const result = {elf: e, killed: false, carried: null, midair: !!e.air, frozen: e.frozen > 0, type: e.type, at: e.center.clone()};
    if (e.isBoss) {
      // Jingles shrugs off hits mid-vault, and each quarter of his health is its own round of the chase.
      if (e.vault) return null;
      const quarter = Math.ceil(e.maxHp * (e.vaultsLeft / 4));
      e.hp = e.vaultsLeft > 0 ? Math.max(quarter, e.hp - amount) : e.hp - amount;
    } else e.hp -= amount;
    if (e.hp > 0) {
      if (e.isBoss) {
        e.flash = .4;
        if (e.perchWait > 0) e.perchWait = 0;
        const quarter = Math.ceil(e.maxHp * (e.vaultsLeft / 4));
        if (e.vaultsLeft > 0 && e.hp <= quarter) bossVault(e, hooks.context());
      } else e.flinch = .25;
      return result;
    }
    result.killed = true;
    if (e.carrying) { result.carried = e.carrying; presents.drop(e.carrying, e.x, e.z); e.carrying = null; }
    if (e.present && e.present.claim === e) e.present.claim = null;
    e.present = null;
    if (e.perch) { e.perch.holder = null; e.perch = null; }
    e.state = 'pop'; e.t = 0; e.frozen = e.stun = 0; e.vaultTo = null;
    e.pop.set(dirX * 3.6, 5.4, dirZ * 3.6);
    if (e.isBoss) world.showFrost(false);
    return result;
  }
  function freeze(e, seconds) {
    if (!e.alive || e.state === 'pop') return;
    e.frozen = Math.max(e.frozen, e.isBoss ? seconds * .5 : seconds);
  }
  // The bell blast: everyone sees stars and drops what they carry.
  function stunAll(seconds) {
    const dropped = [];
    for (const e of active) {
      if (e.state === 'pop') continue;
      e.stun = Math.max(e.stun, e.isBoss ? seconds * .5 : seconds);
      if (e.carrying && (e.state === 'flee' || e.state === 'leave')) {
        const p = e.carrying; e.carrying = null; presents.drop(p, e.x, e.z); dropped.push(p);
        if (e.state === 'leave') { e.state = 'flee'; e.y = 0; }
      }
    }
    return dropped;
  }
  // A near miss makes an elf yelp and bolt.
  function startle(e) {
    if (e.isBoss || e.startle > 0 || e.state === 'pop') return;
    e.startle = 1.4;
    if (e.hop <= 0 && (e.state === 'seek' || e.state === 'flee' || e.state === 'roam' || e.state === 'escape')) { e.hop = .5; e.hopCool = 1.5; }
    if (Math.random() < .5) audio.cue('giggle', e.center);
  }
  // Where an elf's middle will be after `flight` seconds, including the rest of a hop in progress.
  function aimPoint(e, flight, out) {
    out.set(e.center.x + e.vx * flight, e.center.y, e.center.z + e.vz * flight);
    if (!e.isBoss && e.hop > 0 && e.frozen <= 0 && e.stun <= 0) {
      const later = Math.max(0, e.hop - flight);
      out.y = e.ground + (later > 0 ? Math.sin(Math.PI * (1 - later / .5)) * .85 : 0) + 1.27 * e.scale;
    }
    return out;
  }
  return {active, boss, spawn, spawnBoss, step, damage, freeze, stunAll, startle, reset, release, glow: kit.glow, aimPoint,
    targetable: e => e.alive && e.state !== 'pop',
    get count() { return active.length; }};
}
