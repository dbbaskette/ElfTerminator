// Pooled effects: instanced tufts and confetti, additive glow points and shockwave rings.
function createFX(T, scene) {
  'use strict';
  const MAX = 720, GLOW = 640, RINGS = 12;
  const tuft = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshStandardMaterial({roughness: 1, flatShading: true}), MAX);
  tuft.frustumCulled = false; tuft.castShadow = false; tuft.receiveShadow = false; tuft.count = 0;
  const white = new T.Color(1, 1, 1);
  for (let i = 0; i < MAX; i++) tuft.setColorAt(i, white);
  scene.add(tuft);
  // Per-particle state lives in flat arrays so a burst never allocates.
  const P = {x: new Float32Array(MAX), y: new Float32Array(MAX), z: new Float32Array(MAX), vx: new Float32Array(MAX), vy: new Float32Array(MAX), vz: new Float32Array(MAX),
    life: new Float32Array(MAX), size: new Float32Array(MAX), rot: new Float32Array(MAX), spin: new Float32Array(MAX), gravity: new Float32Array(MAX), drag: new Float32Array(MAX), flat: new Float32Array(MAX)};
  let alive = 0;
  const color = new T.Color(), stamp = new T.Object3D();
  function chunk(x, y, z, vx, vy, vz, size, life, hex, gravity = 5, drag = 0, flat = 1) {
    let i = alive;
    if (alive < MAX) alive++; else i = Math.floor(Math.random() * MAX);
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
    P.life[i] = life; P.size[i] = size; P.rot[i] = Math.random() * 6; P.spin[i] = (Math.random() - .5) * 14;
    P.gravity[i] = gravity; P.drag[i] = drag; P.flat[i] = flat;
    tuft.setColorAt(i, color.setHex(hex)); tuft.instanceColor.needsUpdate = true;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function spray(pos, count, speed, lift, make) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (.25 + Math.random() * .75);
      make(pos.x, pos.y, pos.z, Math.cos(a) * s, lift * (.3 + Math.random() * .9), Math.sin(a) * s);
    }
  }
  const creams = [0xfff4dc, 0xffe8c4, 0xfffaf0, 0xf2dfc0];
  const party = [0xe53a3a, 0x3fae5a, 0xffc93c, 0x3f8fe0, 0xffffff, 0xff7fb0];
  function stuffing(pos, count = 26, power = 1) {
    spray(pos, count, 3.4 * power, 3.6 * power, (x, y, z, vx, vy, vz) => chunk(x, y, z, vx, vy, vz, rnd(.035, .1), rnd(.9, 1.9), creams[Math.floor(Math.random() * 4)], 6, .4, rnd(.6, 1)));
  }
  function confetti(pos, count = 22, power = 1) {
    spray(pos, count, 3.2 * power, 5 * power, (x, y, z, vx, vy, vz) => chunk(x, y, z, vx, vy, vz, rnd(.035, .07), rnd(1.4, 2.6), party[Math.floor(Math.random() * party.length)], 3.2, 1.6, .12));
  }
  function snow(pos, count = 14, power = 1) {
    spray(pos, count, 2.6 * power, 2.6 * power, (x, y, z, vx, vy, vz) => chunk(x, y, z, vx, vy, vz, rnd(.03, .075), rnd(.6, 1.3), Math.random() < .5 ? 0xf2fbff : 0xcfeaf6, 6, .5, rnd(.6, 1)));
  }
  function soot(pos, count = 10) {
    spray(pos, count, 1.1, 1.6, (x, y, z, vx, vy, vz) => chunk(x, y, z, vx, vy, vz, rnd(.06, .14), rnd(.7, 1.4), Math.random() < .5 ? 0x2b2623 : 0x4a423d, -.6, 1.4, 1));
  }
  function ice(pos, count = 16) {
    spray(pos, count, 3.4, 3, (x, y, z, vx, vy, vz) => chunk(x, y, z, vx, vy, vz, rnd(.03, .09), rnd(.6, 1.2), Math.random() < .5 ? 0xa9f2ff : 0xe6fcff, 7, .2, rnd(.3, .6)));
  }
  function puff(pos, count = 4, hex = 0xd9d2c6) {
    spray(pos, count, .9, .9, (x, y, z, vx, vy, vz) => chunk(x, y, z, vx, vy, vz, rnd(.05, .1), rnd(.3, .6), hex, -.4, 2.4, 1));
  }

  // Additive glow points. Colours above 1 feed the bloom pass.
  const G = {x: new Float32Array(GLOW), y: new Float32Array(GLOW), z: new Float32Array(GLOW), vx: new Float32Array(GLOW), vy: new Float32Array(GLOW), vz: new Float32Array(GLOW),
    life: new Float32Array(GLOW), span: new Float32Array(GLOW), size: new Float32Array(GLOW), gravity: new Float32Array(GLOW), r: new Float32Array(GLOW), g: new Float32Array(GLOW), b: new Float32Array(GLOW)};
  let glowing = 0;
  const glowGeometry = new T.BufferGeometry();
  const glowPosition = new T.BufferAttribute(new Float32Array(GLOW * 3), 3), glowTint = new T.BufferAttribute(new Float32Array(GLOW * 3), 3), glowSize = new T.BufferAttribute(new Float32Array(GLOW), 1);
  glowGeometry.setAttribute('position', glowPosition); glowGeometry.setAttribute('tint', glowTint); glowGeometry.setAttribute('psize', glowSize);
  const glowMaterial = new T.ShaderMaterial({
    uniforms: {scale: {value: 400}}, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'attribute vec3 tint;attribute float psize;uniform float scale;varying vec3 vTint;void main(){vTint=tint;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=min(220.,psize*scale/max(.4,-mv.z));}',
    fragmentShader: 'varying vec3 vTint;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,0.,d);gl_FragColor=vec4(vTint*a*a,1.);}'
  });
  const glow = new T.Points(glowGeometry, glowMaterial); glow.frustumCulled = false; scene.add(glow);
  function spark(x, y, z, vx, vy, vz, size, life, hex, gravity = 0, boost = 1.25) {
    let i = glowing;
    if (glowing < GLOW) glowing++; else i = Math.floor(Math.random() * GLOW);
    color.setHex(hex);
    G.x[i] = x; G.y[i] = y; G.z[i] = z; G.vx[i] = vx; G.vy[i] = vy; G.vz[i] = vz; G.life[i] = G.span[i] = life; G.size[i] = size; G.gravity[i] = gravity;
    G.r[i] = color.r * boost; G.g[i] = color.g * boost; G.b[i] = color.b * boost;
  }
  function sparks(pos, count, hex, speed = 4, size = .09, life = .5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, up = Math.random() * 2 - .6, s = speed * (.3 + Math.random() * .7);
      spark(pos.x, pos.y, pos.z, Math.cos(a) * s, up * s * .7, Math.sin(a) * s, size * rnd(.6, 1.2), life * rnd(.6, 1.3), hex, 5);
    }
  }
  function flash(pos, size, hex, life = .12) { spark(pos.x, pos.y, pos.z, 0, 0, 0, size, life, hex, 0, 1.35); }
  function trail(pos, hex, size = .1, life = .16) { spark(pos.x, pos.y, pos.z, rnd(-.15, .15), rnd(-.1, .2), rnd(-.15, .15), size, life, hex, 0, .55); }

  // Expanding rings, either flat on the floor or facing the camera.
  const rings = [];
  const ringGeometry = new T.RingGeometry(.86, 1, 48);
  for (let i = 0; i < RINGS; i++) {
    const mesh = new T.Mesh(ringGeometry, new T.MeshBasicMaterial({transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending}));
    mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh);
    rings.push({mesh, life: 0, span: 1, from: 0, to: 1, flat: true});
  }
  let ringCursor = 0;
  function ring(pos, hex, to = 2, life = .45, flat = true, from = .1) {
    const r = rings[ringCursor++ % RINGS];
    r.life = r.span = life; r.from = from; r.to = to; r.flat = flat;
    r.mesh.position.copy(pos); r.mesh.material.color.setHex(hex).multiplyScalar(1.8); r.mesh.visible = true;
    if (flat) { r.mesh.rotation.set(-Math.PI / 2, 0, 0); r.mesh.position.y = Math.max(.06, pos.y); }
  }

  function update(dt, camera, viewportHeight) {
    for (let i = 0; i < alive; i++) {
      P.life[i] -= dt;
      if (P.life[i] <= 0) {
        // Swap the last live particle into this slot.
        alive--;
        for (const key in P) P[key][i] = P[key][alive];
        tuft.getColorAt(alive, color); tuft.setColorAt(i, color); tuft.instanceColor.needsUpdate = true;
        i--; continue;
      }
      const damp = Math.exp(-P.drag[i] * dt);
      P.vx[i] *= damp; P.vz[i] *= damp; P.vy[i] = P.vy[i] * damp - P.gravity[i] * dt;
      P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
      if (P.y[i] < .06 && P.gravity[i] > 0) { P.y[i] = .06; P.vy[i] = Math.abs(P.vy[i]) * .25; P.vx[i] *= .6; P.vz[i] *= .6; P.spin[i] *= .5; }
      P.rot[i] += P.spin[i] * dt;
      const s = P.size[i] * Math.min(1, P.life[i] * 3.2);
      stamp.position.set(P.x[i], P.y[i], P.z[i]); stamp.rotation.set(P.rot[i], P.rot[i] * .7, 0); stamp.scale.set(s, s * P.flat[i], s);
      stamp.updateMatrix(); tuft.setMatrixAt(i, stamp.matrix);
    }
    // Only the live slice of each buffer goes to the GPU, and nothing at all on a quiet frame.
    tuft.count = alive;
    if (alive) { tuft.instanceMatrix.addUpdateRange(0, alive * 16); tuft.instanceMatrix.needsUpdate = true; }
    for (let i = 0; i < glowing; i++) {
      G.life[i] -= dt;
      if (G.life[i] <= 0) { glowing--; for (const key in G) G[key][i] = G[key][glowing]; i--; continue; }
      G.vy[i] -= G.gravity[i] * dt;
      G.x[i] += G.vx[i] * dt; G.y[i] += G.vy[i] * dt; G.z[i] += G.vz[i] * dt;
      const fade = G.life[i] / G.span[i];
      glowPosition.setXYZ(i, G.x[i], G.y[i], G.z[i]); glowTint.setXYZ(i, G.r[i] * fade, G.g[i] * fade, G.b[i] * fade); glowSize.setX(i, G.size[i] * (.5 + .5 * fade));
    }
    glowGeometry.setDrawRange(0, glowing);
    if (glowing) {
      glowPosition.addUpdateRange(0, glowing * 3); glowTint.addUpdateRange(0, glowing * 3); glowSize.addUpdateRange(0, glowing);
      glowPosition.needsUpdate = glowTint.needsUpdate = glowSize.needsUpdate = true;
    }
    glowMaterial.uniforms.scale.value = viewportHeight * .5 / Math.tan(camera.fov * Math.PI / 360);
    for (const r of rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) { r.mesh.visible = false; continue; }
      const t = 1 - r.life / r.span, ease = 1 - (1 - t) * (1 - t);
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * ease); r.mesh.material.opacity = (1 - t) * .9;
      if (!r.flat) r.mesh.quaternion.copy(camera.quaternion);
    }
  }
  function clear() {
    alive = glowing = 0; tuft.count = 0; glowGeometry.setDrawRange(0, 0);
    for (const r of rings) { r.life = 0; r.mesh.visible = false; }
  }
  return {stuffing, confetti, snow, soot, ice, puff, sparks, spark, flash, trail, ring, update, clear};
}
