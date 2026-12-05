// Incoming snowballs. Each one paints a landing ring on the floor before it is thrown.
function createSnowballs(T, scene, capacity) {
  'use strict';
  capacity = capacity || 7;
  const radius = 1.18, pool = [];
  const ringGeometry = new T.RingGeometry(radius - .06, radius, 48), fillGeometry = new T.CircleGeometry(radius, 40), timerGeometry = new T.RingGeometry(radius - .1, radius, 48);
  const ballGeometry = new T.IcosahedronGeometry(.19, 1);
  const ballMaterial = new T.MeshStandardMaterial({color: 0xedfaff, emissive: 0x7fc4d8, emissiveIntensity: .9, roughness: .8});
  for (let i = 0; i < capacity; i++) {
    const warning = new T.Group();
    const ringMaterial = new T.MeshBasicMaterial({color: new T.Color(2.2, .9, .4), transparent: true, opacity: .9, depthWrite: false, side: T.DoubleSide});
    const flat = (geometry, material) => { const m = new T.Mesh(geometry, material); m.rotation.x = -Math.PI / 2; warning.add(m); return m; };
    flat(ringGeometry, ringMaterial);
    const countdown = flat(timerGeometry, new T.MeshBasicMaterial({color: new T.Color(2.4, 2, 1.1), side: T.DoubleSide}));
    flat(fillGeometry, new T.MeshBasicMaterial({color: 0xff7740, transparent: true, opacity: .13, depthWrite: false, side: T.DoubleSide}));
    const ball = new T.Mesh(ballGeometry, ballMaterial);
    warning.visible = ball.visible = false; scene.add(warning, ball);
    pool.push({warning, ball, countdown, ringMaterial, age: -1, lead: 0, flight: 0, origin: new T.Vector3(), landing: new T.Vector3(), source: null, dodge: false});
  }
  function reset() { for (const s of pool) { s.age = -1; s.warning.visible = s.ball.visible = false; s.source = null; } }
  // `source` returns the thrower's hand position while it winds up, or null if the thrower was tagged.
  function launch(source, x, z, lead = .55, flight = .9) {
    const s = pool.find(item => item.age < 0);
    if (!s) return false;
    s.age = 0; s.lead = lead; s.flight = flight; s.source = source; s.dodge = false;
    s.landing.set(x, .07, z); s.warning.position.copy(s.landing); s.warning.visible = true; s.countdown.scale.setScalar(1);
    const hand = source();
    if (hand) s.origin.copy(hand);
    s.ball.position.copy(s.origin); s.ball.visible = true;
    return true;
  }
  function onDash(player) {
    for (const s of pool) {
      const total = s.lead + s.flight;
      if (s.age >= total - .6 && s.age < total && Math.hypot(player.x - s.landing.x, player.z - s.landing.z) <= radius + .2) s.dodge = true;
    }
  }
  // Returns what happened this step: {type:'snowed'|'perfect'|'miss'|'cancelled', at}.
  function step(dt, player, events) {
    for (const s of pool) {
      if (s.age < 0) continue;
      const total = s.lead + s.flight;
      if (s.age < s.lead) {
        const hand = s.source();
        if (!hand) { s.age = -1; s.warning.visible = s.ball.visible = false; events.push({type: 'cancelled', at: s.landing}); continue; }
        s.origin.copy(hand); s.ball.position.copy(hand);
      }
      s.age += dt;
      if (s.age > s.lead) {
        const t = Math.min(1, (s.age - s.lead) / s.flight);
        s.ball.position.lerpVectors(s.origin, s.landing, t);
        s.ball.position.y += Math.sin(t * Math.PI) * (2 + s.origin.distanceTo(s.landing) * .05);
        s.ball.rotation.z += dt * 9;
      }
      s.countdown.scale.setScalar(Math.max(.03, 1 - s.age / total));
      s.ringMaterial.opacity = .7 + .25 * Math.cos(s.age * 14);
      if (s.age < total) continue;
      const inside = Math.hypot(player.x - s.landing.x, player.z - s.landing.z) < radius;
      s.age = -1; s.warning.visible = s.ball.visible = false;
      events.push({type: inside ? 'snowed' : s.dodge ? 'perfect' : 'miss', at: s.landing.clone()});
    }
    return events;
  }
  function threatens(player, margin = .3) {
    for (const s of pool) if (s.age >= 0 && Math.hypot(player.x - s.landing.x, player.z - s.landing.z) < radius + margin) return s;
    return null;
  }
  reset();
  return {launch, step, onDash, reset, threatens, radius, get active() { return pool.filter(s => s.age >= 0).length; }};
}
