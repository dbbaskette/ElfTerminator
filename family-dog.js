// Pip crosses the rug carrying a present. His route stays clear of the furniture.
function createFamilyDog(scene, {T,V,group,mesh,ball,box,rod,material,texture,weld}) {
  const dog=group(scene), body=group(dog,0,0,0), head=group(body,0,1.27,.79);
  const tan=0xb66c39, ivory=0xf3e2c1, dark=0x332b29;
  const coat=texture(384,256,(c,w,h)=>{
    c.fillStyle='#ba7745';c.fillRect(0,0,w,h);
    c.fillStyle='#473b33';c.beginPath();c.moveTo(0,0);c.lineTo(w,0);c.lineTo(w,95);
    for(let x=w;x>=0;x-=4)c.lineTo(x,93+15*Math.cos(x/w*Math.PI*4)+3*Math.sin(x*1.7));
    c.fill();
    for(let y=0;y<h;y+=3)for(let x=(y%7);x<w;x+=7){
      c.fillStyle=(x+y)%3?'#fff0d90e':'#372b201b';c.fillRect(x,y,1,3);
    }
  });
  const torso=ball(body,0,1,0,.38,.45,.83,tan);
  torso.material=new T.MeshStandardMaterial({map:coat,roughness:.96});
  ball(body,0,1.07,.53,.36,.48,.36,ivory);
  ball(head,0,.09,0,.33,.37,.34,tan);
  ball(head,0,.13,.28,.088,.22,.07,ivory);
  ball(head,0,-.035,.32,.216,.15,.245,ivory);
  ball(head,0,.025,.51,.12,.071,.074,dark,.12);
  const ears=[],legs=[];
  for(const side of [-1,1]){
    const ear=group(head,side*.267,.23,0);ears.push(ear);
    ball(ear,side*.035,-.18,-.038,.111,.244,.15,0x75442f);
    ball(head,side*.17,.153,.267,.054,.056,.04,0x231c18,.12);
    ball(head,side*.17-.012,.17,.299,.014,.014,.01,ivory);
    for(const end of [-1,1]){
      const leg=group(body,side*.22,.91,end*.52);legs.push(leg);
      ball(leg,0,-.21,-.03,.132,.29,.15,tan);
      ball(leg,0,-.55,0,.094,.24,.104,ivory);
      ball(leg,0,-.75,.06,.122,.086,.166,ivory);
    }
  }
  const tail=group(body,0,1.15,-.69);
  rod(tail,V(0,0,0),V(.02,.35,-.35),.12,.079,tan);
  rod(tail,V(.02,.35,-.35),V(.03,.53,-.43),.08,.035,ivory);
  ball(body,0,1.34,.605,.31,.092,.26,0x34634b);
  ball(body,0,1.22,.839,.076,.083,.023,0xd7b66c,.5);
  const parcel=group(scene);
  box(parcel,0,0,0,.48,.40,.45,0x29765d);
  box(parcel,0,0,0,.082,.411,.46,0xf8cb71,.25);
  box(parcel,0,0,0,.49,.412,.074,0xf8cb71,.25);
  for(const side of [-1,1]){
    const loop=mesh(parcel,new T.TorusGeometry(.074,.015,6,14),material(0xffce70,.3),side*.054,.247,0);
    loop.scale.y=.57;loop.rotation.z=side*.48;
  }
  // Each moving part becomes a single draw call.
  for(const part of [...legs,...ears,tail,parcel])weld(part);
  weld(head,new Set(ears));weld(body,new Set([head,tail,...legs]));
  const halo=mesh(scene,new T.RingGeometry(.41,.47,48),new T.MeshBasicMaterial({color:0x94ffc4,transparent:true,opacity:.70,depthWrite:false,side:T.DoubleSide}),0,.065,0);
  halo.rotation.x=-Math.PI/2;
  const path=new T.CatmullRomCurve3([[-11,-6],[-10,-3.55],[-6.5,-3.46],[-2.8,-5.3],[.2,-5.56],[5,-4.65],[9,-2.4],[11.25,.4],[11.7,4.6],[13.8,5.4]].map(([x,z])=>V(x,0,z)));
  const pawMap=texture(64,64,c=>{
    c.fillStyle='#d4e0d9';
    for(const [x,y,rx,ry] of [[32,40,14,10],[13,28,5,7],[25,17,5,7],[39,17,5,7],[50,28,5,7]]){
      c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();
    }
  });
  const prints=new T.InstancedMesh(new T.PlaneGeometry(.29,.32),
    new T.MeshBasicMaterial({map:pawMap,transparent:true,opacity:.49,depthWrite:false}),24);
  prints.frustumCulled=false;scene.add(prints);
  const stamps=Array.from({length:24},()=>({x:0,z:0,yaw:0,life:0}));
  const stamp=new T.Object3D();let strideTime=0,foot=0;
  function footprints(dt){
    if(!dog.visible&&!prints.count)return;
    if(dog.visible&&(strideTime-=dt)<=0){
      const s=stamps[foot%stamps.length],side=(foot++%2?1:-1)*.19;
      s.yaw=dog.rotation.y;s.x=dog.position.x+side*Math.cos(s.yaw);s.z=dog.position.z-side*Math.sin(s.yaw);s.life=3.2;strideTime=.18;
    }
    prints.count=0;
    for(const s of stamps){
      s.life=Math.max(0,s.life-dt);if(!s.life)continue;
      stamp.position.set(s.x,.043,s.z);stamp.rotation.set(-Math.PI/2,0,-s.yaw+Math.PI);
      stamp.scale.setScalar(Math.min(1,s.life));stamp.updateMatrix();
      prints.setMatrixAt(prints.count++,stamp.matrix);
    }
    prints.instanceMatrix.needsUpdate=true;
  }
  const point=V(),direction=V(),dropAt=V();
  let timer=0,age=-1,giftAge=-1,backward=false,carrying=false;
  function reset(){
    age=giftAge=-1;timer=7+Math.random()*3;backward=Math.random()<.5;
    carrying=false;dog.visible=parcel.visible=halo.visible=false;
    scene.add(parcel);
    for(const s of stamps)s.life=0;prints.count=foot=strideTime=0;
  }
  function step(dt,player,rate=1){
    let event;
    if(age<0){
      timer-=dt*rate;
      if(timer<=0){age=0;carrying=true;dog.visible=parcel.visible=true;head.add(parcel);
        parcel.position.set(0,-.25,.46);parcel.rotation.set(-.15,.18,.08);event='arrives'}
    }
    if(age>=0){
      age+=dt;const t=Math.min(1,age/6.4),u=backward?1-t:t;
      path.getPointAt(u,point);path.getTangentAt(u,direction);
      dog.position.copy(point);dog.rotation.y=Math.atan2(direction.x,direction.z)+(backward?Math.PI:0);
      const stride=age*11;
      body.position.y=.12*Math.abs(Math.sin(stride));body.rotation.x=.075*Math.sin(stride);
      head.rotation.x=-.09*Math.cos(stride);tail.rotation.z=.58*Math.sin(age*14);
      ears.forEach(ear=>ear.rotation.x=.27*Math.cos(stride));
      legs.forEach((leg,i)=>leg.rotation.x=.6*Math.sin(stride+(i===0||i===3?0:Math.PI)));
      if(carrying&&((backward&&u<=.48)||(!backward&&u>=.39))){
        parcel.getWorldPosition(dropAt);scene.add(parcel);parcel.position.copy(dropAt);
        carrying=false;giftAge=0;event='drops'
      }
      if(t===1){dog.visible=false;age=-1;timer=19+Math.random()*7;backward=!backward}
    }
    if(giftAge>=0){
      giftAge+=dt;const t=Math.min(1,giftAge/.47);
      parcel.position.y=T.MathUtils.lerp(dropAt.y,.39,t)+Math.sin(t*Math.PI)*.27+.045*Math.sin(giftAge*4)*t;
      parcel.rotation.set(0,giftAge*1.7,0);
      halo.position.set(dropAt.x,.066,dropAt.z);halo.visible=true;halo.scale.setScalar(1+.18*Math.sin(giftAge*5));
      if(t===1&&Math.hypot(player.x-dropAt.x,player.z-dropAt.z)<1.02){
        giftAge=-1;parcel.visible=halo.visible=false;event='found';
      }else if(giftAge>15){giftAge=-1;parcel.visible=halo.visible=false}
    }
    footprints(dt);return event
  }
  reset();return {reset,step,parcel,get available(){return giftAge>=0}};
}
