// All distances are in toy-scale room units. Both characters face local +Z.
window.createWorld = function (host) {
  const T = THREE, V = (x,y,z) => new T.Vector3(x,y,z);
  const scene = new T.Scene();
  scene.background = new T.Color(0x131d28);
  scene.fog = new T.FogExp2(0x24313c, .022);
  const renderer = new T.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
  const coarse = matchMedia('(any-pointer:coarse)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,coarse?1.35:1.65));
  const post = createPostFX(T,renderer);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.09;
  const surface=createRoomSurfaces(T,window.roomAtlas,renderer.capabilities.getMaxAnisotropy());
  const bounds={x:15.5,z:11.5};
  host.appendChild(renderer.domElement);
  const camera = new T.PerspectiveCamera(58,1,.08,100);
  const cube = new T.BoxGeometry(), sphere = new T.SphereGeometry(1,16,12);
  const materials = new Map(), lampLights = [], lampShades = [];
  function material(color,metal=0,glow=0) {
    const key=[color,metal,glow].join('/');
    if(!materials.has(key)){
      const mat=new T.MeshStandardMaterial({color,metalness:metal,roughness:metal?.42:.8,emissive:glow?color:0,emissiveIntensity:glow});
      mat.userData.plain=!glow;materials.set(key,mat)
    }
    return materials.get(key);
  }
  // Welds meshes under a node into shared chunks: one draw call per finish instead of one per bolt. Plain colours and
  // room swatches move their tint (and tiling) into the vertices; anything else merges with meshes of the same material.
  // Whatever is in `stops` keeps its own transform (limbs, doors, spinning displays).
  const finishes=new Map();let scuffs=null;
  function weld(root,stops){
    root.updateWorldMatrix(true,true);
    const inverse=root.matrixWorld.clone().invert(),buckets=new Map(),relative=new T.Matrix4(),normalMatrix=new T.Matrix3(),v=new T.Vector3();
    const visit=o=>{
      if(o!==root&&stops&&stops.has(o))return;
      const m=o.material;
      if(o.isMesh&&!o.isInstancedMesh&&o.visible&&!o.children.length&&!Array.isArray(m)&&o.geometry.attributes.normal){
        const finish=m.userData.surface?'swatch:'+m.userData.surface.name:m.userData.plain?(m.metalness===0?'matte':m.metalness<=.29?'sheen':'metal'):m.uuid;
        const key=[finish,o.castShadow?1:0,o.receiveShadow?1:0].join('/');
        if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(o);return
      }
      o.children.slice().forEach(visit)
    };
    visit(root);
    for(const [key,parts] of buckets){
      if(parts.length<2)continue;
      let count=0,indexCount=0;
      for(const o of parts){const g=o.geometry;count+=g.attributes.position.count;indexCount+=g.index?g.index.count:g.attributes.position.count}
      const position=new Float32Array(count*3),normal=new Float32Array(count*3),uv=new Float32Array(count*2),color=new Float32Array(count*3);
      const index=count>65535?new Uint32Array(indexCount):new Uint16Array(indexCount);
      let at=0,ia=0;
      for(const o of parts){
        const g=o.geometry,p=g.attributes.position,n=g.attributes.normal,t=g.attributes.uv,c=o.material.color,tile=o.material.userData.surface||{u:1,v:1};
        relative.multiplyMatrices(inverse,o.matrixWorld);normalMatrix.getNormalMatrix(relative);
        const flip=relative.determinant()<0;
        for(let i=0;i<p.count;i++){
          const k=at+i;
          v.fromBufferAttribute(p,i).applyMatrix4(relative);position[k*3]=v.x;position[k*3+1]=v.y;position[k*3+2]=v.z;
          v.fromBufferAttribute(n,i).applyMatrix3(normalMatrix).normalize();normal[k*3]=v.x;normal[k*3+1]=v.y;normal[k*3+2]=v.z;
          if(t){uv[k*2]=t.getX(i)*tile.u;uv[k*2+1]=t.getY(i)*tile.v}
          if(c){color[k*3]=c.r;color[k*3+1]=c.g;color[k*3+2]=c.b}
        }
        const corners=g.index?g.index.count:p.count;
        for(let i=0;i<corners;i+=3){
          const a=g.index?g.index.getX(i):i,b=g.index?g.index.getX(i+1):i+1,d=g.index?g.index.getX(i+2):i+2;
          index[ia++]=at+a;index[ia++]=at+(flip?d:b);index[ia++]=at+(flip?b:d)
        }
        at+=p.count
      }
      const merged=new T.BufferGeometry();
      merged.setAttribute('position',new T.BufferAttribute(position,3));merged.setAttribute('normal',new T.BufferAttribute(normal,3));
      merged.setAttribute('uv',new T.BufferAttribute(uv,2));merged.setIndex(new T.BufferAttribute(index,1));
      const first=parts[0],source=first.material,finish=key.split('/')[0];
      let mat=source;
      if(source.userData.surface||source.userData.plain){
        merged.setAttribute('color',new T.BufferAttribute(color,3));
        if(!finishes.has(finish)){
          const made=source.userData.surface?surface(source.userData.surface.name,0xffffff,1,1).clone()
            :new T.MeshStandardMaterial(finish==='matte'?{roughness:.8}:finish==='sheen'?{metalness:.2,roughness:.42}:{metalness:.5,roughness:.42,roughnessMap:scuffs,bumpMap:scuffs,bumpScale:.008});
          made.vertexColors=true;made.userData={};finishes.set(finish,made)
        }
        mat=finishes.get(finish)
      }
      const chunk=new T.Mesh(merged,mat);chunk.castShadow=first.castShadow;chunk.receiveShadow=first.receiveShadow;
      for(const o of parts)o.removeFromParent();
      root.add(chunk)
    }
  }
  function group(parent,x=0,y=0,z=0) {
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
  }
  function mesh(parent,geo,mat,x,y,z,sx=1,sy=1,sz=1) {
    const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
  }
  const box=(p,x,y,z,w,h,d,c,m=0)=>mesh(p,cube,material(c,m),x,y,z,w,h,d);
  const ball=(p,x,y,z,w,h,d,c,m=0,e=0)=>mesh(p,sphere,material(c,m,e),x,y,z,w,h,d);
  const cyl=(p,x,y,z,t,b,h,c,n=16,m=0)=>mesh(p,new T.CylinderGeometry(t,b,h,n),material(c,m),x,y,z);
  function rod(p,a,b,ra,rb,c,n=12,m=0) {
    const mid=a.clone().lerp(b,.5),len=a.distanceTo(b);
    const o=cyl(p,mid.x,mid.y,mid.z,rb,ra,len,c,n,m);
    o.quaternion.setFromUnitVectors(V(0,1,0),b.clone().sub(a).normalize());return o;
  }
  const red=0xa82828, cream=0xffecca, pine=0x20523e, brass=0xc58e46, iron=0x343e42, fur=0x352721;
  let seed=63;
  function random(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
  function texture(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
  function coated(part,mat){part.material=mat;return part}
  coated(box(scene,0,-.13,0,2*bounds.x,.26,2*bounds.z,0xffffff),surface('floor',0xe4cab3,4,3));
  const rug=box(scene,0,.018,.4,14,.035,8.5,0xffffff);
  const woven = new T.Texture(window.lodgeRug);
  woven.colorSpace=T.SRGBColorSpace;
  woven.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  woven.needsUpdate=true;
  rug.material=new T.MeshStandardMaterial({map:woven,bumpMap:surface('felt',cream,90,55).map,bumpScale:.006,roughness:.98});
  // A single draw call for the uneven bundles of warp thread at both ends.
  const fringe=[];
  for(const side of [-1,1])for(let n=0;n<340;n++){
    const z=.4-4.23+n*.025, end=side*(7.07+.09*random());
    fringe.push(side*6.99,.033,z,end,.014,z+(random()-.5)*.065);
  }
  const yarn=new T.BufferGeometry();
  yarn.setAttribute('position',new T.Float32BufferAttribute(fringe,3));
  scene.add(new T.LineSegments(yarn,new T.LineBasicMaterial({color:0xbda482})));
  coated(box(scene,0,9.74,0,31,.18,23,cream),surface('felt',0xc8bba1,12,10)).castShadow=false;
  const walls=[];
  function wall(x,z,yaw,length){const g=group(scene,x,0,z);g.rotation.y=yaw;
    coated(box(g,0,4.8,-.09,length,9.6,.18,0xffffff),surface('paper',0xd2d6c5,length/3.8,2.5));
    coated(box(g,0,1.05,.08,length,2.1,.15,0xffffff),surface('wood',0x856853,length/3,1));
    for(const [y,h,d] of [[.13,.24,.26],[2.05,.15,.28],[2.18,.08,.34],[9.35,.24,.32]])
      coated(box(g,0,y,.16,length,h,d,cream),surface('wood',0xb3916c,length/3,.25));
    for(let k=-length/2+.65;k<length/2;k+=1.6){
      coated(box(g,k,1.11,.19,.09,1.72,.07,cream),surface('wood',0xa98a6c,1,1));
      box(g,k+.79,.4,.18,1.43,.055,.06,0x60452f);
      box(g,k+.79,1.82,.18,1.43,.055,.06,0x73543b);
    }
    walls.push(g);return g;
  }
  const north=wall(0,-bounds.z,0,2*bounds.x),south=wall(0,bounds.z,Math.PI,2*bounds.x),west=wall(-bounds.x,0,Math.PI/2,2*bounds.z),east=wall(bounds.x,0,-Math.PI/2,2*bounds.z);
  // Two drifting depths of snow behind the glass, shared across all five windows.
  const snowfall=new T.BufferGeometry(),flakes=[];
  for(let i=0;i<80;i++)flakes.push((i*.618034)%1,(i*.754878)%1,(i*.381966)%1);
  snowfall.setAttribute('position',new T.Float32BufferAttribute(flakes,3));
  const flurry=new T.ShaderMaterial({
    uniforms:{time:{value:0},pixelScale:{value:400}},
    transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time, pixelScale;
      varying float brightness;
      void main(){
        float depth=position.z;
        vec2 uv=fract(position.xy+vec2(time*(.018+.022*depth)+.018*sin(time+position.y*9.),-time*(.068+.09*depth)));
        vec4 view=modelViewMatrix*vec4((uv-.5)*vec2(2.52,2.62),0.,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(pixelScale*(.013+.025*depth)/max(.1,-view.z),1.,4.);
        brightness=.26+.49*depth;
      }`,
    fragmentShader:`
      varying float brightness;
      void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(.85,.93,1.,brightness*(1.-smoothstep(.2,.5,r)));}`
  });
  // Gathered velvet panels. Narrow the folds at the tiebacks and let the lower hem flare.
  function curtain(side) {
    const panel=new T.PlaneGeometry(1,1,48,24);
    const {position,uv}=panel.attributes;
    for(let i=0;i<position.count;i++){
      const u=uv.getX(i),v=uv.getY(i);
      const gather=Math.exp(-Math.pow((v-.38)/.23,2));
      const fold=Math.cos(8*Math.PI*u+.22*Math.sin(v*6));
      const width=.68-.40*gather+.24*v;
      const x=side*(1.42+.085*gather)+(u-.5)*width;
      const y=-1.75+3.52*v+.026*fold*(1-v);
      const z=.35+(.105-.061*gather)*fold+.055*Math.sin(v*5);
      position.setXYZ(i,x,y,z);
    }
    panel.computeVertexNormals();
    return panel;
  }
  const drapes=[curtain(-1),curtain(1)];
  const velvet=surface('felt',0x832638,2,6);
  // Soft panes of moonlight across the floor. The projected rectangles share one map.
  const moonPattern=texture(256,256,c=>{
    c.filter='blur(6px)';
    c.fillStyle='#ffffff';
    c.transform(1,0,-.25,1,32,0);
    for(const x of [46,132])for(const y of [21,132])c.fillRect(x,y,78,103);
  });
  const moonPool=new T.MeshBasicMaterial({map:moonPattern,color:0x749bda,transparent:true,
    opacity:.20,depthWrite:false,blending:T.AdditiveBlending});
  const poolPlane=new T.PlaneGeometry(6.1,6.7);
  function windowPane(p,x){const g=group(p,x,4.7,.24);g.scale.set(1.45,1.45,1.2);
    coated(box(g,0,0,0,2.84,2.94,.13,cream),surface('wood',0xc8aa89,1,2));
    rod(g,V(-1.96,1.79,.34),V(1.96,1.79,.34),.025,.025,brass,12,.5);
    for(const side of [-1,1]){
      mesh(g,drapes[side<0?0:1],velvet,0,0,0);
      ball(g,side*1.99,1.79,.34,.068,.068,.068,brass,.55);
      ball(g,side*1.50,-.41,.40,.221,.049,.092,brass,.35);
      const tassel=cyl(g,side*1.39,-.56,.485,.019,.054,.20,brass,12,.22);
      tassel.rotation.z=side*.15;
    }
    const pool=new T.Mesh(poolPlane,moonPool);
    pool.rotation.x=-Math.PI/2;pool.position.set(x-.72,.046,4.9);p.add(pool);
    const image=window.winterView,ox=((x+16)*.065)%1;
    const view=texture(512,512,(c,w,h)=>c.drawImage(image,ox*(image.width-image.height),0,image.height,image.height,0,0,w,h));
    const pane=mesh(g,new T.PlaneGeometry(2.55,2.66),new T.MeshBasicMaterial({map:view,color:0xcad9eb}),0,0,.08);pane.castShadow=false;
    const snow=new T.Points(snowfall,flurry);g.add(snow);snow.position.z=.097;snow.frustumCulled=false;
    for(const [xx,yy,w,h] of [[0,0,.075,2.83],[0,0,2.66,.077],[-1.37,0,.135,2.97],[1.37,0,.135,2.97],[0,1.46,2.84,.13]])
      coated(box(g,xx,yy,.17,w,h,.11,cream),surface('wood',0xc2a27f,1,.7));
    coated(box(g,0,-1.51,.19,3.09,.14,.48,cream),surface('wood',0xbc9d77,2,.5));

  }
  windowPane(north,-9);windowPane(north,9);windowPane(west,-2);windowPane(south,4);windowPane(east,2);
  const obstacles=[];
  function obstacle(x,z,w,d,height){const item={x,z,w,d,height};obstacles.push(item);return item}
  const flame=[];
  const hearth=group(north,.6,0,.55);hearth.scale.setScalar(1.36);
  const stone=surface('brick',0xe5c1a4,1.8,1);
  coated(box(hearth,0,1.36,0,4.8,2.72,1.0,cream),stone);
  coated(box(hearth,0,1.09,.515,2.85,2.09,.045,0x211813),surface('brick',0x433a32,.9,.7));
  for(const side of [-1,1]){
    coated(box(hearth,side*1.56,1.22,.55,.28,2.18,.19,cream),surface('brick',0xcfa98a,.18,.9));
    coated(box(hearth,side*1.95,2.42,.59,.26,.47,.32,cream),surface('wood',0xac8868));
  }
  coated(box(hearth,0,.14,.68,5.23,.28,1.59,cream),surface('brick',0xc8b49d,2,.28));
  for(const [y,w,h,d] of [[2.56,4.95,.12,1.34],[2.68,5.17,.17,1.48],[2.81,5.46,.22,1.95]])
    coated(box(hearth,0,y,.27,w,h,d,brass),surface('wood',0xceae89,1.7,.25));
  // Low flames over crossed, blackened logs.
  for(let i=0;i<4;i++)rod(hearth,V(-1.04,.31+i*.056,.78+i*.04),V(.95,.33+i*.056,.79-i*.05),.09,.105,0x493325);
  for(const y of [.34,.51])box(hearth,0,y,1.06,2.16,.042,.055,iron,.58);
  for(let i=-4;i<=4;i++){
    const x=i*.25;
    rod(hearth,V(x,.28,1.06),V(x,.6,1.10),.022,.016,iron,8,.55);
    if(Math.abs(i)===4)ball(hearth,x,.61,1.10,.056,.065,.056,brass,.6);
  }
  const fire=texture(128,192,(c,w,h)=>{
    c.clearRect(0,0,w,h);
    for(let i=0;i<100;i++){const x=34+random()*60,y=134+random()*28,tipX=x+(random()-.5)*44,tipY=9+random()*100;
      const gr=c.createLinearGradient(0,tipY,0,y);gr.addColorStop(0,'rgba(255,90,7,0)');gr.addColorStop(.5,'rgba(255,111,8,.06)');gr.addColorStop(1,'rgba(255,235,133,.32)');
      c.fillStyle=gr;c.beginPath();c.moveTo(x-8,y);c.bezierCurveTo(x-27,y-35,tipX+9,tipY+20,tipX,tipY);c.bezierCurveTo(tipX+14,tipY+35,x+21,y-29,x+9,y);c.fill()}
  });
  const fireMat=new T.MeshBasicMaterial({map:fire,color:new T.Color(1.75,1.15,.75),opacity:.74,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
  for(let i=0;i<9;i++){const f=mesh(hearth,new T.PlaneGeometry(.54,1),fireMat,(i-4)*.197,.78,.91+random()*.1);f.castShadow=false;flame.push(f)}
  const needles=texture(192,256,(c,w,h)=>{
    c.strokeStyle='#493c27';c.lineWidth=3;c.beginPath();c.moveTo(96,254);c.quadraticCurveTo(83,130,96,7);c.stroke();
    for(let i=0;i<85;i++){const y=18+i*2.63,cx=93-6*Math.sin(y/256*Math.PI),span=4+Math.pow(y/240,.8)*63;
      for(const side of [-1,1]){const tip=cx+side*span*(.66+random()*.34),ty=y-span*.57;
        c.strokeStyle=['#25513b','#375a3b','#4f7048','#648252'][i%4];c.lineWidth=1.8;c.beginPath();c.moveTo(cx,y);c.lineTo(tip,ty);c.stroke();
        for(let j=1;j<=8;j++){const q=j/9,x=cx+(tip-cx)*q,yy=y+(ty-y)*q;c.beginPath();c.moveTo(x,yy);c.lineTo(x+side*(3+(1-q)*8),yy-7-random()*5);c.stroke()}}}
  });
  const branchMat=new T.MeshStandardMaterial({map:needles,alphaTest:.27,side:T.DoubleSide,roughness:.94,color:0xc9d6bc});
  function greenery(p,points){
    const positions=[],uv=[],indices=[];
    for(let i=0;i<points.length;i++){
      const pt=points[i],next=points[Math.min(i+1,points.length-1)];
      const prev=points[Math.max(0,i-1)];
      const tangent=Math.atan2(next.y-prev.y,next.x-prev.x);
      for(let j=0;j<7;j++){
        const angle=tangent+(j-3)*.42+(random()-.5)*.28;
        const length=.19+random()*.17, dx=Math.cos(angle),dy=Math.sin(angle);
        const x=pt.x+(random()-.5)*.075,y=pt.y+(random()-.5)*.065,z=pt.z+random()*.07;
        const width=length*.35;
        const k=positions.length/3,tipZ=z+.04+random()*.08;
        positions.push(x-dy*width,y+dx*width,z, x+dy*width,y-dx*width,z,
          x+dx*length+dy*width,y+dy*length-dx*width,tipZ,
          x+dx*length-dy*width,y+dy*length+dx*width,tipZ);
        uv.push(0,0,1,0,1,1,0,1);indices.push(k,k+1,k+2,k,k+2,k+3);
      }
    }
    const geo=new T.BufferGeometry();geo.setIndex(indices);
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
    mesh(p,geo,branchMat,0,0,0);
  }
  function wreath(p,x,y,z,r){
    const points=[];for(let i=0;i<100;i++){const a=i*Math.PI/50;points.push(V(x+r*Math.cos(a),y+r*Math.sin(a),z+.1));if(i%12===0)ball(p,x+r*Math.cos(a),y+r*Math.sin(a),z+.25,.047,.052,.045,red,.2)}
    const core=mesh(p,new T.TorusGeometry(r,.082,8,50),material(0x2e4532),x,y,z+.12);
    greenery(p,points);
    for(const side of [-1,1]){const bow=coated(ball(p,x+side*.12,y-r,z+.24,.18,.09,.05,red),surface('felt',red,1,1));bow.rotation.z=side*.34;
      const tail=coated(box(p,x+side*.091,y-r-.128,z+.20,.092,.25,.025,red),surface('felt',red));tail.rotation.z=side*.36}
  }
  wreath(hearth,0,4.37,.03,.85);wreath(south,-2.6,3.7,.32,.95);
  const sprigs=[];for(let i=0;i<75;i++){
    const x=-2.54+i*.068,y=2.54-.10*Math.cos(x*2.44);sprigs.push(V(x,y,1.21));
    if(i%6===0)ball(hearth,x,y,1.40,.042,.043,.042,0xffc87a,0,1.4)
  }greenery(hearth,sprigs);
  for(let i=0;i<3;i++){
    const sock=group(hearth,-1.52+i*1.43,2.55,1.17);sock.rotation.z=-.14;
    const knit=surface('felt',[0xa42c29,0xd2c7a9,0xa42c29][i],3,4);
    coated(ball(sock,0,-.31,0,.155,.33,.078,red),knit);
    const toe=coated(ball(sock,.095,-.59,.01,.21,.112,.089,red),knit);toe.rotation.z=.23;
    coated(box(sock,0,-.06,.032,.345,.136,.153,cream),surface('felt',0xf0dfc0,2,1));
  }
  const mantel={x:-.55,y:2.92*1.36,z:-bounds.z+.55+1.16*1.36};
  obstacle(.6,-10.43,7.18,2.0,mantel.y);
  const tree=group(scene,-8,0,-6.2);tree.scale.setScalar(1.35);
  cyl(tree,0,.42,0,.28,.3,.84,0x63422a);
  // Layer individual needle-covered fir branches around the trunk.
  const verts=[],uvs=[],indices=[];
  for(let layer=0;layer<27;layer++){const y=.6+layer*.177,r=(5.52-y)*.35,count=Math.ceil(r*15)+5;
    for(let j=0;j<count;j++){const a=(j/count+random()*.022)*Math.PI*2+layer*1.78,dx=Math.cos(a),dz=Math.sin(a),wide=.15+r*.2;
      const start=r*.30,end=r*(.86+random()*.22),root=V(dx*start,y+.47,dz*start),tip=V(dx*end,y-.14-random()*.13,dz*end);
      const side=V(-dz*wide,0,dx*wide),k=verts.length/3;
      for(const p of [root.clone().sub(side),root.clone().add(side),tip.clone().add(side),tip.clone().sub(side)])verts.push(p.x,p.y,p.z);
      uvs.push(0,0,1,0,1,1,0,1);indices.push(k,k+1,k+2,k,k+2,k+3);
    }}
  const branches=new T.BufferGeometry();branches.setAttribute('position',new T.Float32BufferAttribute(verts,3));branches.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));branches.setIndex(indices);branches.computeVertexNormals();
  const treeNeedles=branchMat.clone();
  mesh(tree,branches,treeNeedles,0,0,0);
  for(let i=0;i<5;i++)cyl(tree,0,1+i*.92,0,.03,1.19-i*.22,1.9,0x193627,18);
  // Fairy lights are instanced so every bulb can twinkle on its own.
  const twinklers=[],bulbGeometry=new T.SphereGeometry(1,8,6),bulbTint=new T.Color();
  const bulbColors=[[1,.72,.36],[1,.16,.12],[.2,1,.32],[.22,.5,1],[1,.8,.2],[1,.35,.75]];
  function fairyLights(parent,points,size){
    const mesh=new T.InstancedMesh(bulbGeometry,new T.MeshBasicMaterial(),points.length),stamp=new T.Object3D();
    points.forEach((p,i)=>{stamp.position.copy(p);stamp.scale.setScalar(size);stamp.updateMatrix();mesh.setMatrixAt(i,stamp.matrix);mesh.setColorAt(i,bulbTint.setRGB(1,1,1))});
    mesh.frustumCulled=false;parent.add(mesh);twinklers.push({mesh,count:points.length,offset:twinklers.length*1.7});return mesh
  }
  const treeBulbs=[];
  for(let i=0;i<130;i++){const t=i/129,y=.75+t*4.35,a=t*Math.PI*13,r=(5.35-y)*.34+.07;treeBulbs.push(V(Math.cos(a)*r,y,Math.sin(a)*r))}
  const treeLights=fairyLights(tree,treeBulbs,.05);
  for(let i=0;i<60;i++){const y=.8+random()*3.7,a=random()*6.28,r=(5.37-y)*.34;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    ball(tree,x,y,z,.12,.14,.12,[red,brass,cream,0x236b70][i%4],.38);
    cyl(tree,x,y+.147,z,.035,.041,.044,brass,8,.55);
  }
  // A velvet ribbon with narrow gold hems drapes between the branches.
  const ribbon=[],hem=[];
  for(let i=0;i<=240;i++){
    const a=i*Math.PI/30,y=.95+i/60-.12*Math.sin(3*a)**2,r=(5.46-y)*.34+.036;
    ribbon.push(V(Math.cos(a)*r,y,Math.sin(a)*r));
    hem.push(V(Math.cos(a)*r,y-.055,Math.sin(a)*r));
  }
  for(const [points,width,tint] of [[ribbon,.054,red],[hem,.017,brass]]){
    mesh(tree,new T.TubeGeometry(new T.CatmullRomCurve3(points),240,width,6),material(tint,.24),0,0,0);
  }
  const star=new T.Shape();for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,r=i%2?.16:.38;const x=r*Math.cos(a),y=r*Math.sin(a);if(i)star.lineTo(x,y);else star.moveTo(x,y)}star.closePath();
  const treeStar=mesh(tree,new T.ExtrudeGeometry(star,{depth:.09,bevelEnabled:false}),new T.MeshStandardMaterial({color:0xffbf57,metalness:.2,roughness:.4,emissive:0xffb347,emissiveIntensity:1.8}),0,5.78,0);
  const treeObstacle=obstacle(tree.position.x,tree.position.z,4.3,4.3,6.4);
  const papers=new Map();
  function wrapPaper(color){
    if(!papers.has(color)){
      const map=texture(256,256,(c,w,h)=>{
        c.fillStyle='#'+color.toString(16).padStart(6,'0');c.fillRect(0,0,w,h);
        for(let j=-1;j<6;j++)for(let i=-1;i<6;i++){
          const x=i*64+(j%2)*32,y=j*64;c.strokeStyle='#efdbad75';c.lineWidth=1.2;
          for(let k=0;k<6;k++){c.save();c.translate(x,y);c.rotate(k*Math.PI/3);c.beginPath();c.moveTo(0,0);c.lineTo(0,-12);c.moveTo(-3,-7);c.lineTo(0,-9);c.lineTo(3,-7);c.stroke();c.restore()}
          c.fillStyle='#ffedc966';c.fillRect(x+20,y+23,2,2)
        }});papers.set(color,new T.MeshStandardMaterial({map,roughness:.52}))
    }return papers.get(color)
  }
  function present(p,x,z,w,h,d,c,ribbon){coated(box(p,x,h/2,z,w,h,d,c),wrapPaper(c));box(p,x,h/2+.01,z,w*.15,h+.02,d+.025,ribbon,.15);box(p,x,h+.012,z,w+.01,.035,d*.15,ribbon,.15);
    for(let s of [-1,1]){const bow=mesh(p,new T.TorusGeometry(w*.13,w*.032,6,12),material(ribbon,.15),x+s*w*.1,h+.09,z);bow.rotation.z=s*.4;bow.scale.y=.58}}
  present(tree,1.45,.72,.83,.69,.73,red,brass);present(tree,-.74,1.19,.92,.78,.77,0xd2b079,pine);present(tree,.26,1.56,.85,.53,.66,pine,red);
  const steps=[{x:2.42,z:-8.72,w:1.8,h:2.65,d:1.22},{x:3.45,z:-7.61,w:1.38,h:1.64,d:1.13},{x:4.24,z:-6.56,w:1.19,h:.75,d:1.08}];
  steps.forEach((s,i)=>{present(scene,s.x,s.z,s.w,s.h,s.d,[pine,red,0xd4b27e][i],[brass,cream,red][i]);obstacle(s.x,s.z,s.w,s.d,s.h)});
  // The eight presents the elves are after sit on their own so they can be carried off.
  const presents=[],giftPalette=[[red,brass],[pine,cream],[0x2d5fa8,cream],[0xd2b079,red],[0x7a3fa8,brass],[0xf4ead2,red],[0x1f7a78,brass],[0xc8501e,cream]];
  const haloGeometry=new T.RingGeometry(.52,.62,40);
  for(let i=0;i<8;i++){
    const a=(-40+158*i/7)*Math.PI/180,r=i%2?4.25:3.6,x=tree.position.x+r*Math.sin(a),z=tree.position.z+r*Math.cos(a);
    const g=group(scene,x,0,z),w=.52+random()*.16,h=.4+random()*.2;g.rotation.y=random()*Math.PI;
    present(g,0,0,w,h,w*(.85+random()*.25),giftPalette[i][0],giftPalette[i][1]);
    const halo=new T.Mesh(haloGeometry,new T.MeshBasicMaterial({color:new T.Color(.5,2.2,1.1),transparent:true,opacity:.85,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending}));
    halo.rotation.x=-Math.PI/2;halo.position.y=.07;halo.visible=false;g.add(halo);
    presents.push({group:g,halo,home:V(x,0,z),turn:g.rotation.y,height:h});
  }
  // A toy train circles the tree. It is scenery, but it toots when shot.
  const trainRadius=3.05,train=group(scene,tree.position.x,0,tree.position.z),trainCars=[];
  for(const r of [trainRadius-.11,trainRadius+.11]){const rail=mesh(scene,new T.TorusGeometry(r,.014,5,90),material(0x8d8f8a,.6),tree.position.x,.045,tree.position.z);rail.rotation.x=Math.PI/2;rail.castShadow=false}
  for(let i=0;i<64;i++){const a=i*Math.PI/32,tie=box(scene,tree.position.x+Math.cos(a)*trainRadius,.02,tree.position.z+Math.sin(a)*trainRadius,.34,.025,.07,0x4f3a2a);tie.rotation.y=-a;tie.castShadow=false}
  for(let i=0;i<3;i++){
    const car=group(train);trainCars.push(car);
    box(car,0,.2,0,.3,.07,.62,0x2c2c2c,.4);
    for(const sx of [-1,1])for(const sz of [-.2,.2]){const wheel=cyl(car,sx*.15,.11,sz,.085,.085,.04,brass,12,.5);wheel.rotation.z=Math.PI/2}
    if(i===0){
      const boiler=cyl(car,0,.37,.08,.14,.14,.4,pine,14,.3);boiler.rotation.x=Math.PI/2;
      box(car,0,.42,-.2,.3,.36,.2,red,.2);box(car,0,.62,-.2,.34,.03,.26,0x2c2c2c,.3);
      cyl(car,0,.56,.2,.055,.04,.16,0x2c2c2c,10,.4);cyl(car,0,.65,.2,.075,.055,.04,brass,10,.5);
      ball(car,0,.37,.3,.06,.06,.03,0xffe2a0,0,3);
    }else{
      box(car,0,.33,0,.3,.2,.56,i===1?0x2d5fa8:red,.15);
      for(let k=0;k<3;k++)box(car,(random()-.5)*.1,.47+random()*.05,-.17+k*.17,.13,.13,.13,[brass,cream,pine,0x7a3fa8][(i+k)%4],.1).rotation.y=random();
    }
  }
  // Elf doors along the skirting boards. Elves leave by the exit they came in through.
  const exits=[{id:'chimney',label:'chimney',kind:'chimney',nav:V(.6,0,-8.55),inside:V(.6,.5,-10.05),leaf:null,open:0,openUntil:0}],doorParts=[];
  function elfDoor(wallGroup,localX,id,label){
    const g=group(wallGroup,localX,0,.2);
    coated(box(g,0,.66,0,1.02,1.32,.1,cream),surface('wood',0xcfb48f,.4,.5));
    const arch=cyl(g,0,1.32,0,.51,.51,.1,cream,20);arch.rotation.x=Math.PI/2;arch.material=surface('wood',0xcfb48f,.4,.5);
    const glowMat=new T.MeshBasicMaterial({color:new T.Color(2.4,1.7,.8)});
    const light=mesh(g,new T.PlaneGeometry(.8,1.5),glowMat,0,.78,.052);light.castShadow=false;
    const leaf=group(g,-.4,0,.07),panel=box(leaf,.4,.64,0,.8,1.24,.05,red,.1);
    const top=cyl(leaf,.4,1.26,0,.4,.4,.05,red,18,.1);top.rotation.x=Math.PI/2;
    ball(leaf,.68,.6,.04,.04,.04,.03,brass,.6);
    const ring=mesh(leaf,new T.TorusGeometry(.17,.045,6,16),material(0x2c6a3d),.4,.95,.04);
    ball(leaf,.4,.79,.07,.035,.035,.03,red,.2);
    box(g,0,.012,.42,1.05,.024,.5,0x7d2a26);
    const lantern=mesh(g,bulbGeometry,new T.MeshBasicMaterial({color:new T.Color(2.6,1.9,.9)}),0,2.0,.1,.07,.09,.07);lantern.castShadow=false;
    wallGroup.updateWorldMatrix(true,true);
    const at=g.localToWorld(V(0,0,0)),out=g.localToWorld(V(0,0,1)).sub(at);
    doorParts.push(leaf,light,lantern);
    exits.push({id,label,kind:'door',nav:at.clone().addScaledVector(out,1.15),inside:at.clone().addScaledVector(out,.12),leaf,open:0,openUntil:0});
  }
  elfDoor(north,10.6,'door-ne','north door');elfDoor(south,11.4,'door-sw','south door');elfDoor(east,7.3,'door-e','east door');
  // Furniture the snowballers climb onto: where they stand, and the floor spot they jump from.
  const perches=[[13.45,1.44,-1.75,11.7,-1.75],[13.45,1.44,1.72,11.7,1.72],[-7.05,1.68,4.42,-7.05,2.95],[-9.67,1.68,5.22,-9.67,6.85],
    [3.9,1.44,9.7,3.9,8.0],[5.7,1.44,9.7,5.7,8.0],[4.24,.78,-6.56,5.35,-5.6],[-2.7,2.92*1.36,-9.42,-2.7,-8.3]]
    .map(([x,y,z,fx,fz])=>({spot:V(x,y,z),from:V(fx,0,fz),holder:null}));
  // A pair of reading lamps adds warm light between the seating areas.
  for(const [x,z] of [[11.8,-5.1],[-12.3,6.1]]){
    const g=group(scene,x,0,z);
    cyl(g,0,.12,0,.48,.62,.24,brass,24,.45);cyl(g,0,1.83,0,.065,.08,3.48,brass,16,.55);
    const shade=cyl(g,0,3.64,0,.49,.85,.96,cream,24);shade.material=new T.MeshStandardMaterial({map:surface('felt',cream).map,color:0xffdfa2,emissive:0xffba63,emissiveIntensity:.42});lampShades.push(shade.material);
    cyl(g,0,3.17,0,.85,.85,.045,brass,32,.45);ball(g,0,4.18,0,.10,.11,.1,brass,.4);
    const light=new T.PointLight(0xffca83,29,10);light.position.set(x,3.05,z);scene.add(light);lampLights.push(light);obstacle(x,z,1,1,3.9)
  }
  // Round a shared subdivided block while retaining broad upholstered faces.
  const padding = new T.BoxGeometry(1,1,1,12,12,12);
  const padPos=padding.attributes.position, padNormal=padding.attributes.normal;
  for(let i=0;i<padPos.count;i++){
    const v=V().fromBufferAttribute(padPos,i), core=v.clone().clampScalar(-.33,.33);
    const n=v.sub(core).normalize(); core.addScaledVector(n,.17);
    padPos.setXYZ(i,core.x,core.y,core.z); padNormal.setXYZ(i,n.x,n.y,n.z);
  }
  function sofa(parent,x,z,angle,w){
    const g=group(parent,x,0,z);g.rotation.y=angle;g.scale.setScalar(1.4);
    const fabric=surface('wool',0xd8a199,3,2), welting=surface('wool',0xae8371,3,1);
    function cushion(mat,x,y,z,width,height,depth){
      return mesh(g,padding,mat,x,y,z,width,height,depth);
    }
    cushion(welting,0,.49,0,w,.61,1.65);
    cushion(fabric,0,1.19,-.71,w,1.48,.43);
    for(const side of [-1,1]){
      cushion(fabric,side*(w/2-.18),.92,.02,.46,.96,1.77);
      for(const end of [-1,1])cyl(g,side*(w/2-.28),.16,end*.55,.1,.13,.32,0x533b2b);
    }
    const span=(w-.83)/3;
    for(let j=-1;j<=1;j++){
      cushion(welting,j*span,.827,.078,span,.12,1.34);
      cushion(fabric,j*span,.92,.075,span,.28,1.34);
      const back=cushion(fabric,j*span,1.43,-.45,span,1.02,.43);
      back.rotation.x=-.12;
    }
    const pillow=cushion(surface('felt',0x415c40,3,2),w*.24,1.30,-.1,.79,.72,.31);
    pillow.rotation.set(-.22,.1,-.24);
  }
  sofa(east,.1,1.6,0,5.1);obstacle(13.9,.1,2.5,7.2,2.8);
  sofa(south,-4.8,1.6,0,3.5);obstacle(4.8,9.9,5.1,2.5,2.8);
  function shelf(p,x){const g=group(p,x,0,.55);box(g,0,1.7,0,2.8,3.4,.65,0x51372c);
    for(let j=0;j<3;j++){const y=.34+j*1.01;box(g,0,y,.29,2.9,.14,.75,0x886345);let ax=-1.12;for(let i=0;i<7;i++){const h=.4+random()*.46,w=.15+random()*.12;box(g,ax,y+h/2+.08,.37,w,h,.38,[pine,red,0x376072,0xb89159][i%4]);box(g,ax,y+h*.78,.57,w*.8,.045,.015,brass);ax+=w+.06}}}
  shelf(west,3.6);shelf(east,-7.45);
  obstacle(-14.75,-3.6,1.4,3.0,3.4);obstacle(14.75,-7.45,1.4,3.0,3.4);
  const table=group(scene,-8.3,0,4.85);
  coated(box(table,0,1.57,0,4.0,.2,2.2,cream),surface('wood',0xc4a281,2,.8));
  for(const x of [-1.66,1.66])for(const z of [-.82,.82])cyl(table,x,.76,z,.14,.09,1.52,0x65442f);
  for(let i=0;i<3;i++){const book=box(table,-.82,1.74+i*.135,-.22,1.05,.13,.7,[pine,red,0xb29266][i]);book.rotation.y=i*.11}
  const cup=cyl(table,.87,1.92,0,.27,.20,.49,cream);cyl(table,.87,2.172,0,.235,.235,.015,0x453025);
  mesh(table,new T.TorusGeometry(.145,.048,8,18),material(cream),1.13,1.94,0);
  obstacle(-8.3,4.85,4.05,2.24,1.68);

  const skyLight=new T.HemisphereLight(0xb1c4d9,0x76523d,.61);scene.add(skyLight);
  const key=new T.DirectionalLight(0xffc48e,1.36);key.position.set(-7,14,4);key.castShadow=true;key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-19,right:19,top:17,bottom:-17,far:40});key.shadow.normalBias=.028;scene.add(key);
  const moon=new T.DirectionalLight(0x92bdff,1.47);moon.position.set(5,6,-5);scene.add(moon);
  const fireLight=new T.PointLight(0xff9736,24,15,2);fireLight.position.set(.6,1.5,-9.25);scene.add(fireLight);
  const robot=group(scene),elf=group(scene);
  robot.scale.setScalar(.7);elf.scale.setScalar(.47);
  const reflections=texture(512,256,(c,w,h)=>{
    const grad=c.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#3a4c58');grad.addColorStop(.46,'#6d6255');grad.addColorStop(1,'#31261c');c.fillStyle=grad;c.fillRect(0,0,w,h);
    c.fillStyle='#d6e4eb';c.fillRect(36,65,48,51);c.fillStyle='#f9c587';c.fillRect(280,95,68,42)
  });
  reflections.mapping=T.EquirectangularReflectionMapping;scene.environment=reflections;
  scuffs=texture(256,256,(c,w,h)=>{
    c.fillStyle='#999';c.fillRect(0,0,w,h);
    for(let i=0;i<1600;i++){const x=random()*w,y=random()*h;c.strokeStyle=random()<.2?'#d3d3d3':'#858585';c.lineWidth=.65;c.beginPath();c.moveTo(x,y);c.lineTo(x+random()*11,y-2*random());c.stroke()}
  });scuffs.colorSpace=T.NoColorSpace;
  for(const mat of materials.values())if(mat.metalness>.29){mat.roughnessMap=scuffs;mat.bumpMap=scuffs;mat.bumpScale=.008;}
  function blaster(parent,type){
    const g=group(parent);
    const tube=(x,y,z,r,l,color)=>{const part=cyl(g,x,y,z,r,r,l,color,18,.4);part.rotation.x=Math.PI/2;return part};
    box(g,0,-.14,.13,.17,.28,.2,0x574432,.33);
    box(g,0,0,.16,.36,.32,.6,iron,.52);
    if(type==='peppermint'){
      for(let k=0;k<7;k++)tube(0,.01,.42+k*.118,.21,.125,k%2?red:cream);
      tube(0,.01,1.25,.245,.12,brass);ball(g,0,.01,1.316,.175,.175,.025,0x373d3f)
    }else if(type==='snowburst'){
      for(const [x,y] of [[-.14,-.06],[.14,-.06],[0,.15]]){
        tube(x,y,.63,.142,.81,0x538893);tube(x,y,1.02,.151,.12,0xc0eff0);
        ball(g,x,y,1.085,.105,.105,.02,0x1f424f)
      }tube(0,0,.42,.31,.18,brass)
    }else if(type==='fireball'){
      ball(g,0,.055,.62,.28,.26,.35,0x9f3020,.42);
      for(const z of [.44,.68,.86])tube(0,.055,z,.267,.056,brass);
      tube(0,.055,1.05,.18,.42,0x4a3831);
      tube(0,.055,1.25,.24,.19,0xbd7543);
      ball(g,0,.055,1.35,.169,.169,.037,0xff852d,0,2);
      cyl(g,0,.31,.61,.07,.115,.16,brass);
    }else{
      tube(0,0,.76,.13,.98,0x21544d);
      for(let i=0;i<5;i++)tube(0,0,.48+i*.15,.18,.065,brass);
      ball(g,0,.19,.32,.18,.20,.19,0xdd9b47,.6);
      tube(0,0,1.32,.18,.18,0xbd9452);ball(g,0,0,1.42,.12,.12,.018,0x214846)
    }
    return g
  }
  function buildKrampus(){
    const body=group(robot);const legs=[];
    for(const s of [-1,1]){const leg=group(body,s*.30,.92,0);legs.push(leg);ball(leg,0,-.1,0,.25,.32,.22,iron,.5);box(leg,0,-.46,0,.38,.47,.36,pine,.42);ball(leg,0,-.71,.08,.25,.21,.36,iron,.55);ball(leg,0,-.38,.19,.16,.17,.09,brass,.55)}
    ball(body,0,1.33,0,.54,.59,.35,iron,.55);box(body,0,1.5,.19,.84,.55,.4,0x36584a,.48);box(body,0,1.13,0,.89,.13,.67,0x45352c);box(body,0,1.13,.355,.19,.16,.05,brass,.65);
    ball(body,0,1.87,0,.67,.29,.4,fur);
    for(let i=0;i<12;i++){const a=i*Math.PI/6;const f=cyl(body,.56*Math.cos(a),1.72,.33*Math.sin(a),.14,.015,.35,i%2?fur:0x513c2e,7);f.rotation.z=.22*Math.cos(a)}
    for(const s of [-1,1]){ball(body,s*.62,1.72,0,.32,.28,.32,0x486051,.5);ball(body,s*.66,1.43,.08,.19,.24,.21,iron,.6);ball(body,s*.64,1.26,.25,.22,.21,.31,pine,.45);ball(body,s*.35,1.65,.33,.115,.13,.11,brass,.65)}
    // Exposed power pack and brass fasteners remain visible from the chase camera.
    box(body,0,1.45,-.31,.74,.67,.22,0x425048,.52);
    box(body,0,1.43,-.44,.48,.43,.06,iron,.65);
    for(let j=0;j<4;j++)box(body,0,1.28+j*.09,-.48,.32,.031,.027,0xb39b71,.55);
    for(const s of [-1,1]){
      for(const y of [1.18,1.7])ball(body,s*.29,y,-.437,.044,.044,.025,brass,.6);
      box(body,s*.29,1.54,-.46,.055,.16,.025,0xf56837);
      for(let j=0;j<3;j++)ball(body,s*(.46+j*.115),1.82,-.23,.044,.04,.037,brass,.6);
      box(body,s*.30,.49,-.18,.29,.23,.095,0x56605b,.55);
      const edging=mesh(body,new T.TorusGeometry(.303,.024,6,24),material(brass,.62),s*.62,1.65,0);
      edging.rotation.x=Math.PI/2;edging.rotation.y=s*.18;
      for(let j=-1;j<=1;j++)ball(body,s*(.62+j*.117),1.75,-.318+j*j*.024,.026,.026,.022,brass,.6);
    }
    for(let j=0;j<7;j++){const s=(j-3)/3;
      const link=mesh(body,new T.TorusGeometry(.071,.021,6,10),material(brass,.64),s*.49,1.84-.16*(1-s*s),-.36-.07*(1-s*s));
      link.rotation.y=j%2?.85:0;link.rotation.z=s*.45;
    }
    // The furnace core on his back shows the loaded blaster's colour to the chase camera.
    const coreMat=new T.MeshStandardMaterial({color:0x1a1210,emissive:0xff7a2a,emissiveIntensity:2.4,roughness:.4});
    const core=mesh(body,new T.CylinderGeometry(.17,.17,.05,20),coreMat,0,1.45,-.5);core.rotation.x=Math.PI/2;
    const coreRing=mesh(body,new T.TorusGeometry(.2,.03,6,20),material(brass,.64),0,1.45,-.5);
    for(let i=-1;i<=1;i++)box(body,0,1.45+i*.076,-.537,.34-Math.abs(i)*.042,.022,.026,iron,.62);
    for(const s of [-1,1]){
      cyl(body,s*.32,2.02,-.3,.07,.085,.42,brass,10,.6);cyl(body,s*.32,2.25,-.3,.095,.07,.06,iron,10,.6);
      mesh(body,sphere,coreMat,s*.5,1.52,-.44,.045,.1,.03);
    }
    const head=group(body,0,2.16,.01);
    ball(head,0,0,0,.4,.37,.35,iron,.6);ball(head,0,-.1,.29,.26,.22,.26,0x626567,.57);
    box(head,0,-.15,.48,.29,.1,.11,0x292c2a,.4);
    for(const s of [-1,1]){
      const eye=ball(head,s*.20,.05,.29,.138,.047,.071,0xff3322,.2,3.2);eye.rotation.z=s*.28;
      const brow=box(head,s*.2,.12,.28,.26,.085,.13,0x687169,.5);brow.rotation.z=s*.31;
      const pts=[[.22,.23,0],[.37,.52,-.04],[.57,.66,-.10],[.74,.63,-.15],[.87,.45,-.19],[.83,.31,-.23]];
      for(let j=0;j<pts.length-1;j++){
        const a=pts[j],b=pts[j+1],start=V(s*a[0],a[1],a[2]),end=V(s*b[0],b[1],b[2]);
        rod(head,start,end,.145-j*.023,.125-j*.025,j%2?0x976e41:0xb49360,12,.37);
        const collar=.155-j*.024;
        rod(head,start,start.clone().lerp(end,.2),collar,collar,iron,12,.58);
      }
      const ear=ball(head,s*.42,.04,-.02,.18,.09,.09,iron,.4);ear.rotation.z=s*.35;
    }
    const mount=group(body,-.56,1.25,.35),guns={};
    for(const type of ['peppermint','snowburst','jingle','fireball']){guns[type]=blaster(mount,type);guns[type].visible=type==='peppermint'}
    const muzzle=group(mount,0,.01,1.35);
    function equip(type){for(const [id,gun] of Object.entries(guns))gun.visible=id===type;muzzle.position.z={peppermint:1.35,snowburst:1.11,jingle:1.45,fireball:1.39}[type]}
    const aimLocal=V();
    function pointGun(at){
      const local=body.worldToLocal(aimLocal.copy(at)).sub(mount.position);
      mount.rotation.order='YXZ';
      mount.rotation.y=T.MathUtils.clamp(Math.atan2(local.x,local.z),-.99,.99);
      mount.rotation.x=T.MathUtils.clamp(-Math.atan2(local.y,Math.hypot(local.x,local.z)),-.92,.8);
      mount.updateWorldMatrix(true,true);
    }
    for(const leg of legs)weld(leg);weld(head);for(const gun of Object.values(guns))weld(gun);
    weld(body,new Set([...legs,head,mount]));
    return {body,legs,muzzle,equip,pointGun,head,mount,coreMat};
  }
  const hunter=buildKrampus(),quarry=createShelfDoll(elf,{T,V,group,mesh,surface,texture});
  function station(type,label,x,z,color){
    const base=group(scene,x,0,z);
    cyl(base,0,.047,0,.56,.65,.095,0x694d39,24,.25);
    const ring=mesh(base,new T.TorusGeometry(.53,.027,8,40),material(color,.18,1.9),0,.105,0);ring.rotation.x=Math.PI/2;
    const display=group(base,0,.55,0),gun=blaster(display,type);gun.scale.setScalar(.64);gun.position.z=-.35;gun.rotation.z=-.18;
    const sign=texture(512,90,(c,w,h)=>{c.fillStyle='rgba(18,26,29,.92)';c.fillRect(4,6,504,76);c.strokeStyle='#e2bd86';c.lineWidth=3;c.strokeRect(4,6,504,76);c.font='bold 31px Arial';c.fillStyle='#fff4d9';c.textAlign='center';c.fillText(label.toUpperCase(),w/2,55)});
    const tag=new T.Sprite(new T.SpriteMaterial({map:sign,transparent:true,depthWrite:false}));tag.position.y=1.17;tag.scale.set(1.9,.335,1);base.add(tag);
    return {type,base,display,tag,x,z,respawn:0}
  }
  const pickups=[station('snowburst','Snowburst',-1.6,-5.4,0x99e4f3),station('jingle','Jingle repeater',6.4,1.2,0xffca76),station('fireball','Yule Log',-3.4,7.6,0xff7737)];
  // Batch static room geometry by material, keeping the cutaway walls independent.
  const twins=new Map();
  function batch(root,exclude){
    const buckets=new Map();root.updateWorldMatrix(true,true);
    const inverse=root.matrixWorld.clone().invert();
    const visit=o=>{if(exclude.has(o))return;if(o.isMesh){
      const id=o.geometry.uuid+o.material.uuid;if(!buckets.has(id))buckets.set(id,[]);buckets.get(id).push(o);
    }else o.children.forEach(visit)};root.children.forEach(visit);
    for(const objects of buckets.values()){if(objects.length<2)continue;
      // An instanced batch gets its own copy of the material: sharing one between instanced and plain meshes
      // makes the renderer rebuild its shader lookup every time it switches between them.
      if(!twins.has(objects[0].material))twins.set(objects[0].material,objects[0].material.clone());
      const first=objects[0],batch=new T.InstancedMesh(first.geometry,twins.get(first.material),objects.length);
      objects.forEach((o,i)=>{batch.setMatrixAt(i,new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld));o.removeFromParent()});
      batch.castShadow=batch.receiveShadow=true;root.add(batch);
    }
  }
  const moving=new Set([...walls,robot,elf,train,treeLights,treeStar,...presents.map(p=>p.group),...pickups.map(p=>p.base)]);
  for(const w of walls)weld(w,new Set([...flame,...doorParts]));weld(scene,moving);
  for(const w of walls)batch(w,new Set([...flame,...doorParts]));batch(scene,moving);
  for(const car of trainCars)weld(car);for(const p of presents)weld(p.group);for(const exit of exits)if(exit.leaf)weld(exit.leaf);
  for(const pad of pickups){weld(pad.display);weld(pad.base,new Set([pad.display]))}
  // Swags of fairy lights along the picture rail hide with their wall in the cutaway view.
  for(const w of walls){
    const length=w===north||w===south?2*bounds.x:2*bounds.z,spans=Math.round(length/3.4),points=[],wire=[];
    for(let k=0;k<spans;k++)for(let j=0;j<9;j++){
      const u=(j+.5)/9,x=-length/2+.5+(length-1)*(k+u)/spans,y=8.75-1.05*4*u*(1-u);points.push(V(x,y,.3));
      const u2=(j+1.5)/9;if(j<8)wire.push(x,y+.05,.3,-length/2+.5+(length-1)*(k+u2)/spans,8.8-1.05*4*u2*(1-u2),.3);
    }
    fairyLights(w,points,.075);
    const cord=new T.BufferGeometry();cord.setAttribute('position',new T.Float32BufferAttribute(wire,3));
    w.add(new T.LineSegments(cord,new T.LineBasicMaterial({color:0x1b2a20})));
  }
  // Slow motes drifting through the lamplight.
  const moteGeometry=new T.BufferGeometry(),motePoints=[];
  for(let i=0;i<150;i++)motePoints.push((random()-.5)*2*bounds.x,random(),(random()-.5)*2*bounds.z);
  moteGeometry.setAttribute('position',new T.Float32BufferAttribute(motePoints,3));
  const moteMaterial=new T.ShaderMaterial({uniforms:{time:{value:0},scale:{value:400}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'uniform float time,scale;varying float glint;void main(){vec3 p=position;float seed=p.x*3.1+p.z*1.7;p.y=.4+6.*fract(p.y+time*.012);p.x+=.6*sin(time*.21+seed);p.z+=.6*cos(time*.17+seed*1.3);glint=.5+.5*sin(time*1.3+seed*5.);vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(scale*.035/max(.3,-mv.z),1.,5.);}',
    fragmentShader:'varying float glint;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.86,.62)*smoothstep(.5,.1,d)*(.15+.5*glint),1.);}'});
  const motes=new T.Points(moteGeometry,moteMaterial);motes.frustumCulled=false;scene.add(motes);
  // Krampus carries a soft warm light so he reads against the dark panelling.
  const heroLight=new T.PointLight(0xffd4a8,5,7.5,1.5);scene.add(heroLight);
  const treeGlow=new T.PointLight(0x7dff9a,10,10,1.6);treeGlow.position.set(tree.position.x+2.2,2.4,tree.position.z+2.2);scene.add(treeGlow);
  const frostShell=mesh(scene,new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({
    color:0xa2f1ff,emissive:0x54b9d4,emissiveIntensity:.45,transparent:true,opacity:.37,flatShading:true,depthWrite:false
  }),0,0,0,.34,.59,.32);
  frostShell.visible=false;frostShell.castShadow=false;
  function showFrost(visible){
    frostShell.visible=visible;
    if(visible){quarry.aim.getWorldPosition(frostShell.position);frostShell.scale.set(.34,.59,.32).multiplyScalar(elf.scale.x/.47)}
  }
  const glow=texture(64,64,(c,w,h)=>{
    const g=c.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'#ffffff');g.addColorStop(.12,'#ffedba');g.addColorStop(.4,'rgba(255,187,108,.48)');g.addColorStop(1,'rgba(255,160,70,0)');c.fillStyle=g;c.fillRect(0,0,w,h)
  });
  const flash=new T.Sprite(new T.SpriteMaterial({map:glow,blending:T.AdditiveBlending,depthWrite:false,color:0xffb36a}));
  const flashTint=new T.Color(0xffae69),heroTint=new T.Color(0xffd4a8);scene.add(flash);flash.visible=false;
  let flashAt=-1000;
  function flashMuzzle(weapon){
    hunter.muzzle.getWorldPosition(flash.position);
    flash.material.color.setHex(weapon==='snowburst'?0x99e3ff:0xffba7c);flashTint.copy(flash.material.color);
    flashAt=performance.now();flash.visible=true
  }
  const shadowMap=texture(64,64,(c)=>{
    const g=c.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(13,9,11,.75)');g.addColorStop(.53,'rgba(13,9,11,.37)');g.addColorStop(1,'rgba(13,9,11,0)');c.fillStyle=g;c.fillRect(0,0,64,64)
  });
  // Ground the tree, parcels and player even when the sun shadow map is off.
  const contact=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}),
    presents.length+steps.length+2);
  contact.frustumCulled=false;scene.add(contact);
  const stamp=new T.Object3D();
  function shade(x,z,width,depth,yaw=0){
    stamp.position.set(x,.043,z);stamp.rotation.y=yaw;stamp.scale.set(width,1,depth);stamp.updateMatrix();
    contact.setMatrixAt(contact.count++,stamp.matrix);
  }
  contact.count=0;
  shade(tree.position.x,tree.position.z,6,6);
  for(const step of steps)shade(step.x,step.z,step.w*2,step.d*2);
  const staticShadows=contact.count;
  const emberCount=38,embers=new Float32Array(emberCount*3),seeds=[];
  for(let i=0;i<emberCount;i++)seeds.push([random(),random(),random()]);
  const emberGeometry=new T.BufferGeometry(),emberPositions=new T.BufferAttribute(embers,3);
  emberGeometry.setAttribute('position',emberPositions);
  const sparks=new T.Points(emberGeometry,new T.PointsMaterial({color:0xffba76,map:glow,size:.067,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
  sparks.frustumCulled=false;scene.add(sparks);
  let quality='high',resolution=1;
  function resize(){
    const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    post.setSize(renderer.domElement.width,renderer.domElement.height)
  }
  function pixels(){renderer.setPixelRatio(Math.max(.5,Math.min(window.devicePixelRatio||1,quality==='high'?(coarse?1.5:1.75):quality==='medium'?1.25:1)*resolution))}
  // Auto quality floats the render resolution inside a level before it gives up any effects.
  function setResolution(scale){if(Math.abs(scale-resolution)<.005)return;resolution=scale;pixels();resize()}
  // high: bloom + MSAA. medium: bloom at a lower pixel ratio. low: direct rendering without sun shadows.
  function setQuality(level){
    quality=level;pixels();
    post.setQuality(level!=='low',level==='high'?4:0);key.castShadow=level!=='low';
    key.shadow.mapSize.setScalar(level==='high'?2048:1024);if(key.shadow.map){key.shadow.map.dispose();key.shadow.map=null}
    resize()
  }
  const observer=new ResizeObserver(resize);observer.observe(host);
  let lastTime=0,trainAngle=0,trainBoost=0,dark=0,fireDim=1,heroBase=5;
  // Lights Out: the lamps die and the room is left to the fire, the moon and the fairy lights.
  function setDark(amount){
    if(Math.abs(amount-dark)<.002)return;dark=amount;
    skyLight.intensity=.61-.55*dark;key.intensity=1.36-1.31*dark;moon.intensity=1.47-1.05*dark;heroBase=5+6*dark;fireDim=1-.45*dark;post.uniforms.exposure.value=1.12-.2*dark;
    for(const light of lampLights)light.intensity=29*(1-.94*dark);
    for(const shade of lampShades)shade.emissiveIntensity=.42*(1-.9*dark)
  }
  const trainHead=V();
  function tootTrain(){trainBoost=3.2}
  function render(t,look={}){
    const dt=Math.min(.1,Math.max(0,t-lastTime));lastTime=t;
    treeShow.render(t,camera);
    flurry.uniforms.time.value=t;flurry.uniforms.pixelScale.value=renderer.domElement.height||400;
    moteMaterial.uniforms.time.value=t;moteMaterial.uniforms.scale.value=renderer.domElement.height||400;
    north.visible=camera.position.z>-bounds.z+.1;south.visible=camera.position.z<bounds.z-.1;west.visible=camera.position.x>-bounds.x+.1;east.visible=camera.position.x<bounds.x-.1;
    flame.forEach((f,i)=>{
      const wave=Math.sin(t*6.5+i*2.5);
      f.scale.y=1.42-.12*Math.abs(i-4)+.24*wave+.15*Math.sin(t*10+i);
      f.position.y=.41+.32*f.scale.y;f.rotation.z=.16*wave;
    });
    fireLight.intensity=(24+2.5*Math.sin(t*7)+1.6*Math.sin(t*11.6))*fireDim;
    for(const {base,display,tag} of pickups)if(base.visible){
      display.rotation.y=t*1.15;display.position.y=.49+.085*Math.sin(t*2.6);
      const distance=camera.position.distanceTo(base.position);
      // A pad behind the player should never turn into a billboard in the lens.
      tag.visible=distance>4.5&&distance<13;
      tag.material.opacity=T.MathUtils.smoothstep(distance,4.5,6)*(1-T.MathUtils.smoothstep(distance,9,13));
    }
    contact.count=staticShadows;
    shade(robot.position.x,robot.position.z,1.95,1.4,robot.rotation.y);
    for(const {group:g} of presents){
      if(g.visible&&g.parent===scene&&g.position.y<.45)shade(g.position.x,g.position.z,1.32,1.32);
    }
    contact.instanceMatrix.needsUpdate=true;
    const flashPower=Math.max(0,1-(performance.now()-flashAt)/95);
    flash.visible=flashPower>0;flash.scale.setScalar(.62*flashPower);
    // Krampus's fill light doubles as the muzzle flash: it jumps to the barrel and flares for a few frames.
    heroLight.position.set(robot.position.x-Math.sin(robot.rotation.y)*.9,2.5,robot.position.z-Math.cos(robot.rotation.y)*.9).lerp(flash.position,flashPower);
    heroLight.color.copy(heroTint).lerp(flashTint,flashPower);heroLight.intensity=heroBase+flashPower*12;
    for(let i=0;i<emberCount;i++){
      const [a,b,c]=seeds[i],age=(b+t*(.18+c*.13))%1;
      emberPositions.setXYZ(i,.6+(a-.5)*2.2+Math.sin(t*1.7+b*11)*age*.16,.7+age*(1.5+c*.8),-9.77+c*.25+age*.19)
    }emberPositions.needsUpdate=true;
    // Each string chases its own pattern; a few bulbs sparkle white.
    for(const string of twinklers){
      for(let i=0;i<string.count;i++){
        const [r,g,b]=bulbColors[(i+string.offset|0)%bulbColors.length];
        const wave=.5+.5*Math.sin(t*2.1+i*.9+string.offset),spark=Math.max(0,Math.sin(t*5.3+i*12.9898+string.offset*3))**24;
        const level=.55+1.9*wave*wave+3*spark;
        string.mesh.setColorAt(i,bulbTint.setRGB(r*level+spark,g*level+spark,b*level+spark))
      }
      string.mesh.instanceColor.needsUpdate=true
    }
    const blaze=treeShow.heat;
    if(blaze>0){treeGlow.color.setHex(0xff842d);treeGlow.intensity=10+blaze}else{treeGlow.color.setHex(0xffbb62);treeGlow.intensity=12+1.4*Math.sin(t*1.7)}
    treeStar.rotation.y=t*.8;
    trainBoost=Math.max(0,trainBoost-dt);trainAngle+=dt*(.5+trainBoost*.9);
    trainCars.forEach((car,i)=>{
      const a=trainAngle-i*.245;car.position.set(Math.cos(a)*trainRadius,0,Math.sin(a)*trainRadius);car.rotation.y=-a;
    });
    trainCars[0].getWorldPosition(trainHead);trainHead.y=.4;
    for(const exit of exits)if(exit.leaf){
      exit.open+=((t<exit.openUntil?1:0)-exit.open)*Math.min(1,dt*9);exit.leaf.rotation.y=-exit.open*1.85
    }
    const u=post.uniforms;u.time.value=t;
    u.frost.value=look.frost||0;u.aberration.value=look.aberration||0;u.vignette.value=.48+(look.vignette||0);
    if(look.flash)u.flash.value.set(look.flash[0],look.flash[1],look.flash[2],look.flash[3]);else u.flash.value.w=0;
    post.render(scene,camera)
  }
  // Draws one frame with every pooled and hidden object showing, so each shader is compiled and each texture
  // uploaded before play starts instead of stalling the frame in which something first appears.
  function warm(){
    const hidden=[],culled=[],empty=[];
    scene.traverse(o=>{
      if(!o.visible){hidden.push(o);o.visible=true}
      if(o.frustumCulled){culled.push(o);o.frustumCulled=false}
      if(o.isInstancedMesh&&o.count===0){empty.push(o);o.count=1}
    });
    post.render(scene,camera);
    for(const o of hidden)o.visible=false;for(const o of culled)o.frustumCulled=true;for(const o of empty)o.count=0
  }
  // The room itself never moves: freeze its matrices so each frame only recomputes what is alive.
  const alive=new Set([robot,elf,train,treeStar,...presents.map(p=>p.group),...pickups.map(p=>p.base),...flame,...doorParts,heroLight,flash,contact,frostShell]);
  (function settle(o){if(alive.has(o))return;o.updateMatrix();o.matrixAutoUpdate=false;o.children.forEach(settle)})(scene);
  scene.updateMatrixWorld(true);
  const dog=createFamilyDog(scene,{T,V,group,mesh,ball,box,rod,material,texture,weld});
  const firFlame=texture(96,160,c=>{
    function tongue(left,right,tipX,tipY,base,hot){
      const fill=c.createLinearGradient(0,tipY,0,152);
      fill.addColorStop(0,'rgba(255,82,17,0)');fill.addColorStop(.22,base);
      fill.addColorStop(.67,hot);fill.addColorStop(1,'rgba(255,111,13,0)');
      c.fillStyle=fill;c.beginPath();c.moveTo(left,139);
      c.bezierCurveTo(left-5,101,tipX+13,63,tipX,tipY);
      c.bezierCurveTo(tipX+28,64,right-6,78,right,113);
      c.bezierCurveTo(right+8,151,left+5,158,left,139);c.fill();
    }
    tongue(9,54,23,8,'rgba(241,68,13,.65)','rgba(255,132,18,.9)');
    tongue(38,82,69,38,'rgba(255,96,10,.72)','rgba(255,154,24,.85)');
    tongue(28,57,47,55,'rgba(255,179,40,.78)','rgba(255,226,130,.93)');
  });
  const treeShow=createTreeShow(T,scene,tree,treeObstacle,treeNeedles,firFlame,glow);
  const fireballGlow=new T.SpriteMaterial({map:glow,color:0xff6924,blending:T.AdditiveBlending,transparent:true,depthWrite:false});
  const kit={T,V,group,mesh,box,ball,cyl,rod,material,texture,surface};
  setQuality(coarse?'medium':'high');
  return {kit,post,glow,fireballGlow,treeShow,dog,scene,camera,renderer,robot,elf,hunter,quarry,obstacles,bounds,mantel,steps,pickups,presents,exits,perches,trainHead,tootTrain,setDark,render,resize,setQuality,setResolution,warm,showFrost,flashMuzzle,get quality(){return quality},hearth:V(.6,1,-10)}
};

// The tree keeps its movement obstacle. Shots use the narrower outline of its branches.
function createTreeShow(T,scene,tree,obstacle,needles,flameMap,glowMap){
  const root=new T.Group();root.position.copy(tree.position);root.scale.copy(tree.scale);scene.add(root);
  const shell=new T.MeshBasicMaterial({side:T.DoubleSide});
  const canopy=new T.Mesh(new T.ConeGeometry(1.88,5.25,24),shell);
  canopy.position.y=2.925;
  const trunk=new T.Mesh(new T.CylinderGeometry(.25,.3,.84,12),shell);trunk.position.y=.42;
  root.add(canopy,trunk);canopy.visible=trunk.visible=false;root.updateMatrixWorld(true);
  const ray=new T.Raycaster(),direction=new T.Vector3(),intersections=[];
  const shapes=[canopy,trunk];
  function contact(from,to){
    if(Math.abs(to.x-root.position.x)>3.2||Math.abs(to.z-root.position.z)>3.2)return null;
    direction.subVectors(to,from);ray.far=direction.length();if(!ray.far)return null;
    ray.set(from,direction.normalize());intersections.length=0;ray.intersectObjects(shapes,false,intersections);
    return intersections.length?intersections[0].point:null;
  }

  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const fire=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map:flameMap,transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.88
  }),38);
  const snowGeometry=new T.BufferGeometry(),positions=new T.Float32BufferAttribute(new Float32Array(96*3),3);
  snowGeometry.setAttribute('position',positions);
  const snow=new T.Points(snowGeometry,new T.PointsMaterial({map:glowMap,color:0xeaFAff,size:.095,transparent:true,depthWrite:false}));
  // The blaze borrows the tree's own glow light: every extra point light costs each pixel in the room.
  let heatLevel=0;
  root.add(fire,snow);fire.frustumCulled=snow.frustumCulled=false;
  const stamp=new T.Object3D(),impact=new T.Vector3(),normalColor=needles.color.clone(),frostColor=new T.Color(0xf3fcff);
  const tongues=Array.from({length:38},(_,i)=>{
    const h=.58+4.45*(i+.5)/38,a=i*2.39996,r=(5.52-h)*.36;
    return new T.Vector3(Math.sin(a)*r,h,Math.cos(a)*r);
  });
  let started=null;
  function reset(){
    started=null;fire.visible=snow.visible=false;heatLevel=0;
    needles.color.copy(normalColor);needles.emissive.setHex(0);
  }
  function ignite(point,time){
    if(started!==null)return false;
    started=time;root.worldToLocal(impact.copy(point));return true;
  }
  function render(time,camera){
    if(started===null)return;
    const age=time-started,heat=Math.max(0,Math.min(1,(6.6-age)/1.45));
    fire.visible=age<6.6;snow.visible=age>=5&&age<9.6;
    if(fire.visible){
      for(let i=0;i<tongues.length;i++){
        const p=tongues[i],spread=Math.min(1,Math.max(0,.28+age*1.8-impact.distanceTo(p)*.52));
        const pulse=reduced.matches?1:1+.13*Math.sin(time*6+i*2);
        stamp.position.copy(p);stamp.position.y+=.25*spread;
        stamp.quaternion.copy(camera.quaternion);
        stamp.scale.set(1.04*spread,1.94*spread*pulse,1).multiplyScalar(heat);
        stamp.updateMatrix();fire.setMatrixAt(i,stamp.matrix);
      }
      fire.instanceMatrix.needsUpdate=true;
    }
    heatLevel=heat*Math.min(1,age*2)*(reduced.matches?31:31+4*Math.sin(age*6));
    if(snow.visible){
      const t=age-5;
      for(let i=0;i<positions.count;i++){
        const life=(t-i*.019)%1.9,a=i*2.39996,r=life*(.67+(i%11)*.08);
        const height=life<0?-2:5.82+.91*life-1.91*life*life;
        positions.setXYZ(i,r*Math.cos(a),height,r*Math.sin(a));
      }
      positions.needsUpdate=true;snow.material.opacity=Math.min(1,9.6-age);
    }
    const frost=Math.max(0,Math.min(1,(age-5.45)/1.2));
    needles.color.copy(normalColor).lerp(frostColor,frost);
    needles.emissive.setRGB(.11*frost,.17*frost,.19*frost);
  }
  reset();return {obstacle,contact,ignite,render,reset,get triggered(){return started!==null},get heat(){return heatLevel}};
}
