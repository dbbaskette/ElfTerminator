// The animated joints use the same pivots in the seated and running poses.
function createShelfDoll(parent, {T, V, group, mesh, surface, texture}) {
  const body = group(parent), head = group(body, 0, 1.62, .01);
  const legs = [], knees = [], arms = [];
  const felt = surface('felt', 0xc0232c, 2, 3);
  const flannel = surface('felt', 0xfff0d4, 2, 2);
  const hair = new T.MeshStandardMaterial({color:0x673719, roughness:.48});
  const thread = new T.MeshStandardMaterial({color:0xde615c, roughness:1});
  const sculpt = new T.SphereGeometry(1, 32, 24);
  function oval(p, mat, x, y, z, width, height, depth) {
    return mesh(p, sculpt, mat, x, y, z, width, height, depth);
  }
  function seam(p, mat, points, radius) {
    const curve = new T.CatmullRomCurve3(points.map(([x,y,z]) => V(x,y,z)));
    return mesh(p, new T.TubeGeometry(curve, 20, radius, 5, false), mat, 0, 0, 0);
  }
  // A spun sewing pattern. Shape each ring after revolving it so folds follow the garment.
  function garment(p, mat, profile, deform) {
    const geo = new T.LatheGeometry(profile.map(([radius,y]) => new T.Vector2(radius,y)), 64);
    const pos = geo.attributes.position;
    for (let i=0; i<pos.count; i++) {
      const vertex = V().fromBufferAttribute(pos,i);
      deform(vertex, Math.atan2(vertex.x,vertex.z));
      pos.setXYZ(i,vertex.x,vertex.y,vertex.z);
    }
    geo.computeVertexNormals();
    return mesh(p,geo,mat,0,0,0);
  }
  for (const side of [-1,1]) {
    const thigh = group(body,side*.112,.91,0), shin = group(thigh,0,-.42,0);
    legs.push(thigh); knees.push(shin);
    oval(thigh,felt,0,-.20,0,.090,.255,.091);
    oval(shin,felt,0,-.20,0,.066,.249,.069);
    oval(shin,felt,0,-.419,.059,.081,.065,.143).rotation.x=-.18;
    seam(thigh,thread,[[side*.067,-.035,.028],[side*.087,-.19,.019],[side*.060,-.37,.018]],.003);
    seam(shin,thread,[[side*.046,-.025,.01],[side*.065,-.2,.012],[side*.046,-.37,.01]],.0028);
    const arm = group(body,side*.202,1.30,0);
    arms.push(arm);
    oval(arm,felt,0,-.25,0,.068,.318,.073);
    oval(arm,flannel,0,-.541,.018,.068,.044,.065);
    oval(arm,flannel,0,-.608,.022,.082,.105,.064);
    oval(arm,flannel,-side*.054,-.578,.059,.039,.064,.039).rotation.z=-side*.38;
  }
  garment(body,felt,[[.001,.824],[.123,.83],[.202,.885],[.221,.975],[.213,1.07],
    [.197,1.13],[.203,1.15],[.197,1.18],[.207,1.27],[.203,1.31],[.145,1.36],[.092,1.39]],(v,a)=>{
    const fold=1+.018*Math.cos(5*a+v.y*13);
    v.x*=fold; v.z*=.76*fold;
  });
  seam(body,thread,[[0,.846,.1],[.003,.966,.17],[0,1.14,.157],[0,1.32,.144]],.0035);
  const collar=flannel.clone();
  collar.side=T.DoubleSide;
  garment(body,collar,[[.255,1.286],[.238,1.31],[.187,1.368],[.096,1.397]],(v,a)=>{
    const edge=Math.max(0,(1.368-v.y)/.082);
    v.y-=edge*.056*Math.pow(.5+.5*Math.cos(9*a),1.5);
    v.z*=.8;
  });

  // Paint the vinyl face on its UVs. The geometry below gives its nose and cheeks actual relief.
  const portrait=texture(1024,512,(c,w,h)=>{
    c.fillStyle='#efbb93'; c.fillRect(0,0,w,h);
    function blush(x,y,r,color) {
      const g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,color); g.addColorStop(1,'rgba(211,105,87,0)');
      c.fillStyle=g; c.fillRect(x-r,y-r,r*2,r*2);
    }
    function ink(color,width,draw,fill=false) {
      c.beginPath(); draw(); c.lineCap='round'; c.lineJoin='round';
      if(fill){c.fillStyle=color;c.fill()} else {c.strokeStyle=color;c.lineWidth=width;c.stroke()}
    }
    blush(419,282,31,'rgba(214,96,85,.65)'); blush(605,282,31,'rgba(214,96,85,.65)');
    for(const s of [-1,1]) {
      c.save(); c.translate(512+s*64,229); c.scale(s,1);
      function eye(){c.moveTo(-30,6);c.bezierCurveTo(-22,-26,13,-29,33,-10);c.bezierCurveTo(20,14,-7,24,-30,6);c.closePath()}
      ink('#fff5df',1,eye,true);
      c.save(); c.clip();
      for(const [x,y,rx,ry,color] of [[-7*s,-3,17,21,'#384c47'],[-7*s,-2,14,18,'#638d86'],[-7*s,-4,9,14,'#282c29'],[-12*s,-11,4,5,'#fff9de']]){
        c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();
      }
      c.restore();
      ink('#583a2e',3,()=>{c.moveTo(-30,6);c.bezierCurveTo(-22,-25,14,-31,37,-12)});
      ink('#87543a',4.5,()=>{c.moveTo(-27,-39);c.quadraticCurveTo(-1,-56,27,-37)});
      c.restore();
    }
    ink('#a14e48',2,()=>{c.moveTo(472,305);c.bezierCurveTo(495,321,523,325,550,302);c.bezierCurveTo(535,328,499,336,472,305)},true);
    ink('#e49c84',2.5,()=>{c.moveTo(494,325);c.quadraticCurveTo(513,330,529,322)});
  });
  const vinyl = new T.MeshStandardMaterial({map:portrait,roughness:.53});
  const face = new T.SphereGeometry(1,64,48,-Math.PI/2);
  const pos=face.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    const relief=(cx,cy,wx,wy)=>Math.exp(-(((x-cx)/wx)**2 + ((y-cy)/wy)**2));
    const depth=z>0 ? .063*relief(0,-.09,.18,.16)+.017*relief(0,.09,.12,.31)
      +.018*relief(.48,-.20,.29,.22)+.018*relief(-.48,-.20,.29,.22) : 0;
    pos.setXYZ(i,.255*x*(1+.13*Math.min(0,y)),.265*y,.214*z+depth);
  }
  face.computeVertexNormals();
  mesh(head,face,vinyl,0,0,0);
  const earMat=new T.MeshStandardMaterial({color:0xefbb93,roughness:.53});
  for(const side of [-1,1]){
    oval(head,earMat,side*.242,-.006,-.016,.051,.085,.045).rotation.z=-side*.41;
    oval(head,hair,side*.216,.084,-.015,.042,.108,.09);
  }
  oval(head,hair,0,.122,-.043,.255,.17,.192);
  for(let j=0;j<8;j++){
    const x=(j-3.5)*.050, z=.164*Math.sqrt(1-(x/.26)**2);
    const lock=oval(head,hair,x,.184+.028*Math.sin(j*.70),z-.017,.047,.084,.043);
    lock.rotation.z=-.60;
  }
  garment(head,felt,[[.235,.22],[.241,.255],[.220,.302],[.186,.374],[.15,.443],
    [.111,.51],[.079,.557],[.050,.579],[.022,.584],[.001,.567]],(v,a)=>{
    const t=(v.y-.22)/.36, fold=1+.025*Math.cos(5*a+2*t);
    v.x=v.x*fold-.21*t*t; v.z=v.z*.87*fold-.075*t;
  });
  garment(head,flannel,[[.233,.202],[.245,.204],[.248,.217],[.243,.26],[.237,.277],[.23,.276]],(v,a)=>{
    v.z*=.88; v.y+=.012*Math.sin(a+.4)+.004*Math.cos(3*a);
  });
  seam(head,thread,[[.027,.269,.198],[.009,.369,.149],[-.038,.463,.083],[-.104,.531,.017],[-.205,.58,-.056]],.0035);
  return {body,legs,knees,arms,head,aim:group(body,0,1.27,0)};
}

// Lightweight horde elves, built from vertex-coloured, merged parts and drawn as instanced crowds.
function createElfMinionKit(T, feltMap) {
  'use strict';
  const tint = new T.Color(), matrix = new T.Matrix4(), euler = new T.Euler(), quat = new T.Quaternion();
  function part(geometry, hex, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geo.applyMatrix4(matrix.compose(new T.Vector3(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), new T.Vector3(sx, sy, sz)));
    const count = geo.attributes.position.count, colors = new Float32Array(count * 3);
    const paint = typeof hex === 'function' ? hex : () => hex, p = geo.attributes.position;
    for (let i = 0; i < count; i += 3) {
      // Colour whole triangles so stripes stay crisp.
      tint.setHex(paint((p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3));
      for (let k = 0; k < 3; k++) colors.set([tint.r, tint.g, tint.b], (i + k) * 3);
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    return geo;
  }
  function merge(parts) {
    let total = 0;
    for (const g of parts) total += g.attributes.position.count;
    const out = new T.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
      const data = new Float32Array(total * size);
      let offset = 0;
      for (const g of parts) { data.set(g.attributes[name].array, offset); offset += g.attributes[name].count * size; }
      out.setAttribute(name, new T.BufferAttribute(data, size));
    }
    for (const g of parts) g.dispose();
    return out;
  }
  const ball = new T.SphereGeometry(1, 12, 9), gold = 0xf0b94a, dark = 0x2a2320, skin = 0xf0bd96;
  const palettes = {
    thief: {suit: 0xd02a30, trim: 0xfff0d4, stripe: 0xffffff, shoe: 0x2f6a3c, eye: '#3d6b4e', hair: 0x6a3a1c},
    frost: {suit: 0x3a8fe0, trim: 0xf2fbff, stripe: 0xdff3ff, shoe: 0x27508c, eye: '#2f79c2', hair: 0xe9eef2},
    scout: {suit: 0x35a84d, trim: 0xffd76a, stripe: 0xfff3c2, shoe: 0x7a4a22, eye: '#6b4a2a', hair: 0xc2571f},
    brute: {suit: 0x8a45c4, trim: 0xf0b94a, stripe: 0x2d1f3d, shoe: 0x2a2320, eye: '#8a2f2f', hair: 0x2d2018},
    gold: {suit: 0xf5b921, trim: 0xfff6d0, stripe: 0xfff1a8, shoe: 0x9a6a12, eye: '#9a6218', hair: 0xfff0b0}
  };
  function face(palette, brute) {
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
    const c = canvas.getContext('2d');
    c.fillStyle = '#f0bd96'; c.fillRect(0, 0, 512, 256);
    for (const s of [-1, 1]) {
      const blush = c.createRadialGradient(256 + s * 52, 150, 0, 256 + s * 52, 150, 20);
      blush.addColorStop(0, 'rgba(222,96,84,.7)'); blush.addColorStop(1, 'rgba(222,96,84,0)');
      c.fillStyle = blush; c.fillRect(256 + s * 52 - 20, 130, 40, 40);
      c.fillStyle = '#fff8e8'; c.beginPath(); c.ellipse(256 + s * 31, 116, 14, 17, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = palette.eye; c.beginPath(); c.ellipse(256 + s * 29, 119, 9, 11, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#1c1a18'; c.beginPath(); c.ellipse(256 + s * 29, 120, 5, 6.5, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fffbe6'; c.beginPath(); c.arc(256 + s * 29 - 3, 115, 2.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#4a2f22'; c.lineWidth = 2; c.beginPath(); c.ellipse(256 + s * 31, 116, 14, 17, 0, 0, Math.PI * 2); c.stroke();
      // Slanted brows give every minion a guilty smirk.
      c.strokeStyle = '#5a3520'; c.lineWidth = brute ? 8 : 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(256 + s * 48, brute ? 88 : 90); c.lineTo(256 + s * 16, brute ? 102 : 99); c.stroke();
    }
    c.fillStyle = '#7a2a2a'; c.beginPath(); c.moveTo(228, 150); c.quadraticCurveTo(258, 184, 288, 146); c.quadraticCurveTo(258, 162, 228, 150); c.fill();
    c.fillStyle = '#fffaf0'; c.beginPath(); c.moveTo(236, 153); c.quadraticCurveTo(258, 163, 280, 151); c.lineTo(277, 157); c.quadraticCurveTo(258, 168, 240, 159); c.fill();
    const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 4;
    return texture;
  }
  // The head keeps the sculpted nose and cheeks of the shelf doll at a fraction of the vertices.
  const headGeometry = new T.SphereGeometry(1, 24, 16, -Math.PI / 2), hp = headGeometry.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    const relief = (cx, cy, wx, wy) => Math.exp(-(((x - cx) / wx) ** 2 + ((y - cy) / wy) ** 2));
    const depth = z > 0 ? .07 * relief(0, -.09, .18, .16) + .02 * relief(.48, -.2, .29, .22) + .02 * relief(-.48, -.2, .29, .22) : 0;
    hp.setXYZ(i, .265 * x * (1 + .13 * Math.min(0, y)), .27 * y, .225 * z + depth);
  }
  headGeometry.computeVertexNormals();
  const felt = new T.MeshStandardMaterial({map: feltMap, vertexColors: true, roughness: .86});
  // Suits glow faintly in their own colour so elves read against the dark lodge.
  const glow = {value: .3};
  felt.onBeforeCompile = shader => {
    shader.uniforms.suitGlow = glow;
    shader.fragmentShader = 'uniform float suitGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * suitGlow;');
  };
  const sets = {};
  function geometries(type) {
    if (sets[type]) return sets[type];
    const p = palettes[type];
    const lathe = pts => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), 18);
    const torso = merge([
      part(lathe([[.001, .82], [.125, .83], [.205, .885], [.224, .975], [.214, 1.07], [.2, 1.15], [.208, 1.27], [.2, 1.31], [.145, 1.36], [.09, 1.39]]), p.suit, 0, 0, 0, 1, 1, .8),
      part(new T.CylinderGeometry(.222, .222, .075, 16), dark, 0, 1.0, 0, 1, 1, .8),
      part(new T.BoxGeometry(.1, .1, .04), gold, 0, 1.0, .175),
      part(new T.ConeGeometry(.285, .13, 10), p.trim, 0, 1.345, 0, 1, 1, .82),
      part(ball, gold, 0, 1.2, .168, .03, .03, .02), part(ball, gold, 0, 1.11, .176, .03, .03, .02)
    ]);
    const cone = lathe([[.238, .2], [.243, .255], [.22, .302], [.186, .374], [.15, .443], [.111, .51], [.079, .557], [.05, .579], [.022, .584], [.001, .567]]);
    const cp = cone.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const t = (cp.getY(i) - .2) / .38;
      cp.setX(i, cp.getX(i) - .21 * t * t); cp.setZ(i, cp.getZ(i) * .9 - .075 * t);
    }
    cone.computeVertexNormals();
    const hatParts = [
      part(cone, p.suit), part(new T.TorusGeometry(.245, .04, 6, 16), p.trim, 0, .212, 0, 1, 1, 1, Math.PI / 2),
      part(ball, p.trim, -.21, .585, -.075, .068, .068, .068), part(ball, p.hair, 0, .165, .15, .2, .06, .08)
    ];
    for (const side of [-1, 1]) hatParts.push(part(new T.ConeGeometry(.055, .24, 6), skin, side * .285, .03, -.02, 1, 1, .6, 0, 0, -side * 1.05));
    const hat = merge(hatParts);
    const arm = merge([part(ball, p.suit, 0, -.25, 0, .07, .3, .074), part(ball, p.trim, 0, -.5, 0, .078, .045, .078), part(ball, p.trim, 0, -.6, .01, .075, .095, .068)]);
    const leg = merge([
      part(new T.CylinderGeometry(.075, .056, .78, 10, 6), y => Math.floor((y + 2) / .13) % 2 ? p.stripe : p.suit, 0, -.42, 0),
      part(ball, p.shoe, 0, -.83, .06, .088, .068, .155), part(ball, p.shoe, 0, -.775, .2, .042, .042, .042), part(ball, gold, 0, -.73, .235, .03, .03, .03)
    ]);
    const skinMaterial = new T.MeshStandardMaterial({map: face(p, type === 'brute'), roughness: .55, emissive: 0x2a1a12});
    return sets[type] = {torso, hat, arm, leg, skinMaterial};
  }
  // A minion is only a skeleton of empty groups. Its parts are drawn by per-type instanced meshes,
  // so a room full of elves costs five draw calls per elf type rather than seven per elf.
  function build(type) {
    const root = new T.Group(), body = new T.Group();
    root.add(body);
    const head = new T.Group(); head.position.set(0, 1.62, .01); body.add(head);
    const arms = [], legs = [];
    for (const side of [-1, 1]) {
      const arm = new T.Group(); arm.position.set(side * .21, 1.3, 0); body.add(arm); arms.push(arm);
      const leg = new T.Group(); leg.position.set(side * .112, .91, 0); body.add(leg); legs.push(leg);
    }
    const aim = new T.Group(); aim.position.set(0, 1.27, 0); body.add(aim);
    const carry = new T.Group(); carry.position.set(0, 2.42, .05); body.add(carry);
    return {root, body, head, arms, legs, aim, carry, type};
  }
  const crowds = {}, drawn = [];
  function crowd(type, capacity, parent) {
    const g = geometries(type);
    const make = (geometry, material, count) => {
      const mesh = new T.InstancedMesh(geometry, material, count);
      mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; parent.add(mesh); drawn.push(mesh);
      return mesh;
    };
    crowds[type] = {torso: make(g.torso, felt, capacity), head: make(headGeometry, g.skinMaterial, capacity), hat: make(g.hat, felt, capacity),
      arm: make(g.arm, felt, capacity * 2), leg: make(g.leg, felt, capacity * 2)};
  }
  function begin() { for (const mesh of drawn) mesh.count = 0; }
  // Copies one posed skeleton into its crowd. The skeleton's world matrices must be current.
  function place(model) {
    const c = crowds[model.type];
    c.torso.setMatrixAt(c.torso.count++, model.body.matrixWorld);
    c.head.setMatrixAt(c.head.count++, model.head.matrixWorld); c.hat.setMatrixAt(c.hat.count++, model.head.matrixWorld);
    for (let i = 0; i < 2; i++) { c.arm.setMatrixAt(c.arm.count++, model.arms[i].matrixWorld); c.leg.setMatrixAt(c.leg.count++, model.legs[i].matrixWorld); }
  }
  function end() { for (const mesh of drawn) { mesh.visible = mesh.count > 0; if (mesh.count) mesh.instanceMatrix.needsUpdate = true; } }
  return {build, crowd, begin, place, end, palettes, glow};
}
