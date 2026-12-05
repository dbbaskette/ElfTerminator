// One incoming snowball at a time. The ring locks to the floor before release.
function createSnowballDuel(scene) {
  const T=THREE, radius=1.18, windup=.62, flight=.85, duration=windup+flight;
  const warning=new T.Group();
  const ringMaterial=new T.MeshBasicMaterial({color:0xff9151,transparent:true,opacity:.85,depthWrite:false,side:T.DoubleSide});
  function floorRing(inner,outer,material){
    const mesh=new T.Mesh(new T.RingGeometry(inner,outer,48),material);
    mesh.rotation.x=-Math.PI/2;
    warning.add(mesh);
    return mesh;
  }
  floorRing(radius-.047,radius,ringMaterial);
  const countdown=floorRing(radius-.07,radius,new T.MeshBasicMaterial({color:0xffdf91,side:T.DoubleSide}));
  floorRing(0,radius,new T.MeshBasicMaterial({color:0xff7740,transparent:true,opacity:.11,depthWrite:false,side:T.DoubleSide}));
  const ball=new T.Mesh(new T.IcosahedronGeometry(.19,1),new T.MeshStandardMaterial({color:0xedfaff,emissive:0x549fb0,emissiveIntensity:.4,roughness:.8}));
  const seam=new T.Mesh(new T.TorusGeometry(.18,.024,6,18),new T.MeshStandardMaterial({color:0xb64238}));
  seam.rotation.x=.82;ball.add(seam);
  scene.add(warning,ball);
  const origin=new T.Vector3(),landing=new T.Vector3();
  let nextThrow=0,age=-1,dodgeCandidate=false;

  function reset(){
    nextThrow=3;age=-1;dodgeCandidate=false;warning.visible=ball.visible=false;
  }
  function onDash(player){
    if(age>=duration-.56 && age<duration && Math.hypot(player.x-landing.x,player.z-landing.z)<=radius+.20)dodgeCandidate=true;
  }
  function step(dt,elf,player,frozen,hits){
    if(age<0){
      if(frozen)return;
      nextThrow-=dt;
      if(nextThrow>0||elf.distanceToSquared(player)>14*14)return;
      age=0;dodgeCandidate=false;
      landing.set(player.x,.07,player.z);
      warning.position.copy(landing);
      warning.visible=ball.visible=true;
      countdown.scale.setScalar(1);
      origin.copy(elf).add(new T.Vector3(0,.13,0));ball.position.copy(origin);
      return 'warning';
    }
    if(frozen && age<windup){
      reset();nextThrow=2.8;return 'cancelled';
    }
    age+=dt;
    if(age<=windup){
      origin.copy(elf);origin.y+=.13;ball.position.copy(origin);
    }else{
      const t=Math.min(1,(age-windup)/flight);
      ball.position.lerpVectors(origin,landing,t);ball.position.y+=Math.sin(t*Math.PI)*2.15;
      ball.rotation.z+=dt*9;
    }
    countdown.scale.setScalar(Math.max(.025,1-age/duration));
    ringMaterial.opacity=.72+.24*Math.cos(age*14);
    if(age<duration)return;
    const inside=Math.hypot(player.x-landing.x,player.z-landing.z)<radius;
    age=-1;warning.visible=ball.visible=false;nextThrow=3.3-hits*.19;
    if(inside)return 'snowed';
    return dodgeCandidate?'perfect':'miss';
  }
  reset();
  return {step,onDash,reset,landing,get windingUp(){return age>=0&&age<windup}};
}
