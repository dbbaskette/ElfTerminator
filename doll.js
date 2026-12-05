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
