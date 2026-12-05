(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const arena=$('arena'), host=$('gamehost'), dialog=$('dialog');
  const T=window.THREE;
  const DURATION=75, GOAL=5;
  const blasters={
    peppermint:{name:'Peppermint blaster',capacity:6,range:12,speed:28,delay:.29,spread:[0],color:0xeaf7ff,tone:510},
    snowburst:{name:'Snowburst',capacity:4,range:9,speed:23,delay:.52,spread:[-.081,0,.081],color:0xa9eaf8,tone:345},
    jingle:{name:'Jingle repeater',capacity:12,range:18,speed:35,delay:.15,spread:[0],color:0xffcc6c,tone:860}
  };
  let weapon='peppermint',magazines={peppermint:6},route=[],legTime=0,perchWait=0,seatPose=1;
  const keys=new Set(), particles=[], snowballs=[];
  const audio=createArcadeAudio($('score-music'));
  let world=null, mode='menu', sound=true, hits=0, remaining=DURATION;
  let reloadTime=0,cooldown=0,feedbackTime=0,hitFlash=0;
  let elapsed=0,lastFrame=0,waypoint=0,runFrame=0,dialogExit=null,stickId=null;
  let touchX=0,touchY=0,aimYaw=0,hitGrace=0,heldPointer=null;
  let duel,routeVariant=Math.floor(Math.random()*2),dashTime=0,dashCooldown=0,dashHeading;
  let frozen=0,frostReady=false,dodges=0,penalties=0,shots=0,landedShots=0,clockSeconds=0,calloutTime=0;
  let vault=null,lastRefuge=null,refugePause=0,captureStart=0;
  let noticeTime=0,snowOverlay=0,dashPuffTime=0;
  const sight=new T.Vector2(0,0),sightRay=new T.Raycaster();
  let driveSpeed=0,steerSpeed=0,footDistance=0,kick=0,points=0,chain=0,chainEnds=0;
  const taggedWith=new Set();
  const bounties=['Hit with two different blasters','Land a hit from six units away','Tag the elf during a jump','Hit the elf with a frost shot'];
  let bountyIndex=-1,bountyDone=false,lookPitch=0,sightHold=0;
  function nextBounty(){
    if(bountyIndex<0){
      try{const stored=localStorage.getItem('krampus-last-bounty');bountyIndex=stored===null?-1:Number(stored)}catch{}
    }
    bountyIndex=(Number.isInteger(bountyIndex)?bountyIndex+1:0)%bounties.length;
    try{localStorage.setItem('krampus-last-bounty',String(bountyIndex))}catch{}
    bountyDone=false;$('bounty').textContent='Bounty +350 · '+bounties[bountyIndex];
    $('bounty').classList.remove('complete');
  }
  const elfVelocity=new T.Vector3(),previousElf=new T.Vector3(),reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  function escapeRoute(w){
    const m=w.mantel, shelf=new T.Vector3(m.x,m.y,m.z);
    const edge=shelf.clone();edge.x=2.27;
    const steps=w.steps.map(s=>new T.Vector3(s.x,s.h+.03,s.z));
    const entry=new T.Vector3(5.05,0,-5.3);
    const sofa=[ [10.9,0,-2.5],[13.45,1.44,-1.75],[13.45,1.44,1.72],[11.45,0,3.45],[7.5,0,5.7] ];
    const table=[ [-5.55,0,2.8],[-7.05,1.68,4.42],[-9.67,1.68,5.22],[-11.2,0,4.2],[-10.7,0,.7] ];
    const circuit=[...sofa,[1.5,0,6.9],...table,[-5.35,0,-2.4],[-1.5,0,-3.8]];
    if(routeVariant===1)circuit.reverse();
    routeVariant=1-routeVariant;
    const floor=[entry,...circuit.map(([x,y,z])=>{
      const point=new T.Vector3(x,y,z);
      if(y>0 && z===1.72)point.refuge='sofa';
      if(y>0 && z===5.22)point.refuge='coffee table';
      return point
    }),entry.clone()];
    return [shelf,edge,...steps,...floor,...steps.slice().reverse(),edge]
  }
  const pair=n=>String(n).padStart(2,'0');
  function setSound(value){
    sound=value;audio.setEnabled(value);$('sound-label').textContent=value?'Sound on':'Sound off';
    $('sound-icon').setAttribute('href',value?'#volume':'#muted');$('sound').setAttribute('aria-pressed',String(value));
    try{localStorage.setItem('krampus-sound',String(value))}catch{}
  }
  try{setSound(localStorage.getItem('krampus-sound')!=='false')}catch{}
  $('sound').onclick=()=>{setSound(!sound);audio.unlock();audio.cue('latch')};
  const fullButton=$('fullscreen');
  fullButton.onclick=async()=>{try{
    if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();
  }catch{showDialog('Fullscreen unavailable','<p>Use your browser’s fullscreen command to expand the arena.</p>',[['Back',closeDialog]],closeDialog)}};
  document.addEventListener('fullscreenchange',()=>fullButton.setAttribute('aria-pressed',String(!!document.fullscreenElement)));
  function resetInput(){heldPointer=null;keys.clear();touchX=touchY=0;stickId=null;$('stick').firstElementChild.style.transform=''}
  function closeDialog(){dialogExit=null;if(dialog.open)dialog.close()}
  function showDialog(title,body,actions,onEscape){
    closeDialog();$('dialog-title').textContent=title;$('dialog-body').innerHTML=body;
    const buttons=dialog.querySelector('.dialog-actions');buttons.replaceChildren();
    actions.forEach(([label,action],i)=>{const btn=document.createElement('button');btn.className=i?'secondary':'primary';btn.textContent=label;btn.onclick=action;buttons.append(btn)});
    dialogExit=onEscape||actions[0][1];dialog.showModal()
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();dialogExit?.()});
  function controls(){
    const back=mode==='paused'?pauseMenu:closeDialog;
    showDialog('Controls','<p>Tag the elf five times in 75 seconds. Aim ahead of a running target. Air shots, quick follow-ups and hits with different blasters earn extra points.</p><dl><div><dt>Drive / reverse</dt><dd><kbd>W</kbd> <kbd>S</kbd></dd></div><div><dt>Turn left / right</dt><dd><kbd>A</kbd> <kbd>D</kbd></dd></div><div><dt>Place sight and fire</dt><dd><kbd>Mouse + click</kbd> / tap</dd></div><div><dt>Aim left, right, up, down</dt><dd><kbd>← ↑ ↓ →</kbd></dd></div><div><dt>Center sight</dt><dd><kbd>C</kbd></dd></div><div><dt>Fire through sight</dt><dd><kbd>Space</kbd></dd></div><div><dt>Dash / reload / switch</dt><dd><kbd>Shift</kbd> <kbd>R</kbd> <kbd>Q</kbd></dd></div><div><dt>Pause</dt><dd><kbd>Esc</kbd></dd></div></dl><p>Walk over a blaster to equip it. Dash clear of a closing snowball ring to charge a frost shot.</p>'+(touchDevice.matches?'<p>Push the pad to drive. Roll it left or right to steer. Tap where you want the snowball to go.</p>':''),[['Got it',back]],back)
  }
  $('controls').onclick=controls;
  const touchDevice=matchMedia('(pointer:coarse)');
  function display(id,value){
    const el=$(id);if(el.textContent!==value)el.textContent=value;
  }
  function hud(){
    const sec=Math.max(0,Math.ceil(remaining));
    display('timer',pair(Math.floor(sec/60))+':'+pair(sec%60));
    display('ammo',reloadTime>0?'Reloading':magazines[weapon]+' / '+blasters[weapon].capacity);
    display('score',hits+' / '+GOAL);display('points',String(points));
    $('dash').disabled=dashCooldown>0;
    display('dash-state',dashCooldown>0?dashCooldown.toFixed(1)+'s':(touchDevice.matches?'Ready':'Shift'));
    $('weapon-switch').classList.toggle('charged',frostReady);
    display('weapon-name',frostReady?'Frost shot':blasters[weapon].name);

  }
  function note(message,duration=1.25,priority=false){if(noticeTime>0&&!priority)return;if(priority)noticeTime=duration;$('feedback').textContent=message;feedbackTime=duration}
  function clearEffects(){for(const p of [...particles,...snowballs])world.scene.remove(p.mesh);particles.length=0;snowballs.length=0}
  function equip(type){
    weapon=type;reloadTime=0;world.hunter.equip(type);
    $('weapon-name').textContent=blasters[type].name;$('intel-weapon').textContent=blasters[type].name;
    $('weapon-switch').disabled=Object.keys(magazines).length<2;hud()
  }
  function cycle(){
    if(mode!=='active')return;
    const owned=Object.keys(magazines);if(owned.length<2)return;
    equip(owned[(owned.indexOf(weapon)+1)%owned.length]);note(blasters[weapon].name)
  }
  $('weapon-switch').onclick=cycle;
  function collect(){
    const {robot,pickups}=world;
    for(const p of pickups){
      if(!p.base.visible||robot.position.distanceToSquared(p.base.position)>.85*.85)continue;
      p.base.visible=false;magazines[p.type]=blasters[p.type].capacity;equip(p.type);
      note(blasters[p.type].name+' collected · Q to switch',2);audio.cue('equip')
    }
  }
  async function start(){
    if(mode==='loading')return;audio.transport(true,true);mode='loading';$('start').disabled=true;
    try{await Promise.all([window.roomAtlas.decode(),window.winterView.decode(),window.lodgeRug.decode()])}catch{audio.transport(false);mode='menu';$('start').disabled=false;showDialog('Room textures unavailable','<p>Reopen the game with its assets folder beside the HTML file.</p>',[['Back',closeDialog]]);return}
    $('start').disabled=false;

    closeDialog();resetInput();arena.classList.add('playing');
    try{if(!world){world=createWorld(host);duel=createSnowballDuel(world.scene);host.querySelector('canvas').setAttribute('aria-label','3D chase arena. W and S drive and reverse. A and D steer. Aim with the arrow keys and fire with Space, or point and click.');host.onpointerdown=e=>{if(mode==='active'&&e.button===0){setSight(e.clientX,e.clientY);heldPointer={id:e.pointerId,x:e.clientX,y:e.clientY};shoot(e.clientX,e.clientY)}}}}
    catch(err){audio.transport(false);mode='menu';arena.classList.remove('playing');host.replaceChildren();showDialog('3D graphics unavailable','<p>Enable hardware acceleration in your browser, then launch the mission again.</p>',[['Back',closeDialog]]);console.error(err);return}
    clearEffects();world.resize();route=escapeRoute(world);world.elf.position.copy(route[0]);world.robot.position.set(-1.1,0,-3.15);
    duel.reset();world.showFrost(false);world.quarry.head.rotation.z=0;dashTime=dashCooldown=frozen=dodges=penalties=shots=landedShots=clockSeconds=calloutTime=noticeTime=snowOverlay=dashPuffTime=0;
    vault=null;lastRefuge=null;refugePause=0;frostReady=false;elfVelocity.set(0,0,0);$('hit-callout').textContent='';$('hud').classList.remove('danger','snowed');
    lookPitch=sightHold=0;nextBounty();driveSpeed=steerSpeed=footDistance=kick=points=chain=chainEnds=0;taggedWith.clear();sight.set(0,0);
    remaining=DURATION;hits=0;magazines={peppermint:blasters.peppermint.capacity};equip('peppermint');
    world.pickups.forEach(p=>p.base.visible=true);reloadTime=cooldown=hitFlash=hitGrace=elapsed=legTime=0;
    waypoint=0;perchWait=4.2;seatPose=1;poseElf(0);
    aimYaw=Math.PI;
    world.robot.rotation.y=aimYaw;world.elf.rotation.y=.20;cameraStep(1,true);
    mode='active';$('hud').hidden=false;$('system-status').textContent='Mission active';hud();note(touchDevice.matches?'Push to drive · Drag sideways to turn · Tap to fire':'W/S drive · A/D turn · Arrows aim · Space fires',4.5);audio.cue('start');
    lastFrame=performance.now();cancelAnimationFrame(runFrame);runFrame=requestAnimationFrame(frame);
    if(matchMedia('(max-width:600px)').matches)arena.scrollIntoView({block:'start'});
  }
  $('start').onclick=start;
  function pauseMenu(){showDialog('Mission paused','<p>The clock is paused. Your target is right where you left it.</p>',[['Resume',resume],['Controls',controls],['Exit',menu]],resume)}
  function pause(){if(mode!=='active')return;mode='paused';audio.transport(false);cancelAnimationFrame(runFrame);resetInput();$('system-status').textContent='Mission paused';pauseMenu()}
  function resume(){closeDialog();mode='active';audio.transport(true);lastFrame=performance.now();$('system-status').textContent='Mission active';runFrame=requestAnimationFrame(frame)}
  function menu(){closeDialog();mode='menu';audio.transport(false);$('intel-weapon').textContent=blasters.peppermint.name;cancelAnimationFrame(runFrame);resetInput();$('hud').hidden=true;arena.classList.remove('playing');host.style.display='none';$('system-status').textContent='System ready';$('start').focus()}
  $('start').addEventListener('click',()=>{host.style.display=''},true);
  function replay(){host.style.display='';start()}
  function setSight(x,y){
    const rect=host.getBoundingClientRect();
    sight.set(T.MathUtils.clamp(2*(x-rect.left)/rect.width-1,-.98,.98),T.MathUtils.clamp(1-2*(y-rect.top)/rect.height,-.98,.98));
    paintSight()
  }
  function moveSight(horizontal,vertical,amount){
    sight.x=T.MathUtils.clamp(sight.x+horizontal*amount/world.camera.aspect,-.96,.96);
    sight.y=T.MathUtils.clamp(sight.y+vertical*amount,-.85,.85);
    // Raising or lowering the sight beyond the screen also tilts the view.
    if(Math.abs(sight.y)>=.85 && vertical*sight.y>0)lookPitch=T.MathUtils.clamp(lookPitch+vertical*amount*.5,-.50,.85);
    paintSight()
  }
  function paintSight(){
    const el=$('sight');el.style.left=(sight.x+1)*50+'%';el.style.top=(1-sight.y)*50+'%';
    el.classList.toggle('firing',kick>.1);
  }
  host.onpointermove=e=>{if(mode==='active'&&e.pointerType!=='touch')setSight(e.clientX,e.clientY)};
  function releasePointer(e){if(heldPointer?.id===e.pointerId)heldPointer=null}
  window.addEventListener('pointerup',releasePointer);window.addEventListener('pointercancel',releasePointer);
  $('pause').onclick=pause;document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});window.addEventListener('blur',pause);
  function finish(won){
    mode='ended';audio.transport(false);audio.cue(won?'win':'loss');resetInput();$('system-status').textContent=won?'Mission complete':'Mission ended';
    let stats=hits+' of '+GOAL+' hits landed.';if(won){
      const seconds=clockSeconds.toFixed(1);let record=Number(seconds);
      try{const previous=Number(localStorage.getItem('krampus-drive-time'));if(previous>0)record=Math.min(record,previous);localStorage.setItem('krampus-drive-time',String(record))}catch{}
      stats='Five hits in <b>'+seconds+'s</b>. Personal best <b>'+record.toFixed(1)+'s</b>.';
      points+=Math.ceil(remaining)*10;
    }
    const accuracy=shots?Math.round(100*landedShots/shots):0;
    let best=points;
    try{best=Math.max(points,Number(localStorage.getItem('krampus-drive-points'))||0);localStorage.setItem('krampus-drive-points',String(best))}catch{}
    hud();stats+=' Score <b>'+points+'</b> · Best <b>'+best+'</b>.';stats+='<br>'+ (bountyDone?'Bounty paid (+350)':'Bounty missed')+' · '+bounties[bountyIndex]+'.';
    const details='<dl class="round-stats"><div><dt>Accuracy</dt><dd>'+accuracy+'%</dd></div><div><dt>Perfect dodges</dt><dd>'+dodges+'</dd></div><div><dt>Snowball penalty</dt><dd>'+penalties+'s</dd></div></dl>';
    showDialog(won?'Elf captured':'The elf escaped','<p>'+stats+'</p>'+details,[['Play again',replay],['Main menu',menu]],menu)
  }
  function reload(){
    if(mode!=='active'||magazines[weapon]===blasters[weapon].capacity||reloadTime>0)return;
    reloadTime=1.05;note('Reloading blaster',1.05);audio.cue('reload');hud()
  }
  $('touch-reload').onclick=reload;
  window.addEventListener('keydown',e=>{
    if(dialog.open)return;
    if(mode==='active'){
      if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
      keys.add(e.code);if(e.repeat)return;
      if(e.code==='KeyC'){sight.set(0,0);lookPitch=0;sightHold=0;paintSight()}
      const nudge={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.code];
      if(nudge)moveSight(nudge[0],nudge[1],.010);
      if(e.code==='ShiftLeft'||e.code==='ShiftRight')dash();if(e.code==='Escape'||e.code==='KeyP')pause();if(e.code==='Space')shoot();if(e.code==='KeyR')reload();if(e.code==='KeyQ')cycle();
    }
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  function stickMove(e){const pad=$('stick'),r=pad.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/30,y=(e.clientY-r.top-r.height/2)/30;
    const len=Math.max(1,Math.hypot(x,y));touchX=x/len;touchY=y/len;pad.firstElementChild.style.transform='translate('+touchX*24+'px,'+touchY*24+'px)'}
  $('stick').onpointerdown=e=>{stickId=e.pointerId;e.currentTarget.setPointerCapture(stickId);stickMove(e)};
  $('stick').onpointermove=e=>{if(e.pointerId===stickId)stickMove(e)};
  $('stick').onlostpointercapture=()=>{stickId=null;touchX=touchY=0;$('stick').firstElementChild.style.transform=''};
  function blocked(x,z,r=.48){
    if(Math.abs(x)>world.bounds.x-.35-r||Math.abs(z)>world.bounds.z-.35-r)return true;
    return world.obstacles.some(o=>Math.abs(o.x-x)<o.w/2+r&&Math.abs(o.z-z)<o.d/2+r)
  }
  function move(actor,dx,dz,r){
    const p=actor.position;if(!blocked(p.x+dx,p.z,r))p.x+=dx;if(!blocked(p.x,p.z+dz,r))p.z+=dz;
  }
  function movement(){
    const forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS'))-touchY;
    const turnInput=Number(keys.has('KeyA'))-Number(keys.has('KeyD'))-touchX;
    return {drive:T.MathUtils.clamp(forward,-1,1),turn:T.MathUtils.clamp(turnInput,-1,1)}
  }
  function dash(){
    if(mode!=='active'||dashCooldown>0)return;
    const sign=movement().drive<-.1?-1:1;
    dashHeading=new T.Vector3(Math.sin(aimYaw)*sign,0,Math.cos(aimYaw)*sign);
    dashTime=.24;dashCooldown=2.1;dashPuffTime=0;
    duel.onDash(world.robot.position);audio.cue('dash');hud()
  }
  $('dash').onclick=dash;
  function snowballDuel(dt){
    const event=duel.step(dt,world.quarry.aim.getWorldPosition(new T.Vector3()),world.robot.position,frozen>0,hits);
    if(event==='warning'){
      $('hud').classList.add('danger');note('Incoming snowball · Dash as the ring closes',1.48,true);audio.cue('warning');
    }else if(event){
      $('hud').classList.remove('danger');
      if(event==='cancelled')return;
      burst(duel.landing,17,true);
      if(event==='snowed'){
        remaining=Math.max(0,remaining-2);penalties+=2;snowOverlay=.55;$('hud').classList.add('snowed');
        note('Snowed!  −2 seconds',1.1,true);audio.cue('snowed');
      }else if(event==='perfect'){
        frostReady=true;dodges++;points+=150;note('Perfect dodge · Frost shot ready',1.7,true);
        audio.cue('frost');
      }else note('Snowball missed',.65,true);
    }
  }
  function turn(a,b,alpha){return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*Math.min(1,alpha)}
  function cameraStep(dt,snap=false){
    const {robot,camera}=world,p=robot.position;
    const f=new T.Vector3(Math.sin(aimYaw),0,Math.cos(aimYaw)),right=new T.Vector3(-f.z,0,f.x);
    const narrow=camera.aspect<.9;
    const back=narrow?4.45:3.82;
    const pos=p.clone().addScaledVector(f,-back).addScaledVector(right,narrow?.42:.76);
    pos.y=2.04+(reducedMotion.matches?0:kick*.065);
    const target=p.clone().addScaledVector(f,6.9).addScaledVector(right,.12);
    target.y=1.27+Math.tan(lookPitch)*(back+6.9);
    camera.position.copy(pos);camera.lookAt(target);camera.updateMatrixWorld();
    if(!reducedMotion.matches){
      const fov=snap?54:T.MathUtils.damp(camera.fov,dashTime>0?60:54,11,dt);
      if(Math.abs(camera.fov-fov)>.002){camera.fov=fov;camera.updateProjectionMatrix()}
    }
  }
  let snowGeo,fluffGeo,fluffMat;const ballMaterials=new Map();
  function effectMesh(fluff){
    snowGeo??=new T.IcosahedronGeometry(.085,1);fluffGeo??=new T.IcosahedronGeometry(1,0);
    if(!ballMaterials.has(weapon))ballMaterials.set(weapon,new T.MeshStandardMaterial({color:blasters[weapon].color,emissive:blasters[weapon].color,emissiveIntensity:.34}));
    fluffMat??=new T.MeshStandardMaterial({color:0xfff1d7,roughness:1});
    const m=new T.Mesh(fluff?fluffGeo:snowGeo,fluff?fluffMat:ballMaterials.get(weapon));world.scene.add(m);return m
  }
  let iceMaterial;
  function shoot(x,y){
    if(mode!=='active'||cooldown>0||reloadTime>0)return;if(!magazines[weapon]){reload();return}
    if(x!==undefined)setSight(x,y);
    sightRay.setFromCamera(sight,world.camera);
    world.hunter.pointGun(sightRay.ray.at(11,new T.Vector3()));
    const origin=world.hunter.muzzle.getWorldPosition(new T.Vector3());
    const direction=sightRay.ray.direction;
    const depth=Math.max(.1,origin.clone().sub(sightRay.ray.origin).dot(direction));
    const launch=sightRay.ray.at(depth,new T.Vector3());
    const muzzleOffset=origin.clone().sub(launch);
    const spec=blasters[weapon],icy=frostReady,volley={hit:false};shots++;frostReady=false;kick=1;
    world.flashMuzzle(weapon);
    for(const angle of spec.spread){
      const dir=direction.clone().applyAxisAngle(new T.Vector3(0,1,0),angle),m=effectMesh(false);m.position.copy(origin);
      if(icy){
        iceMaterial??=new T.MeshStandardMaterial({color:0x9cf9ff,emissive:0x39d2ed,emissiveIntensity:1.2});
        m.material=iceMaterial;m.scale.setScalar(1.7)
      }
      snowballs.push({mesh:m,dir,launch,muzzleOffset,icy,volley,weapon,distance:0,speed:spec.speed,range:spec.range})
    }
    magazines[weapon]--;cooldown=spec.delay;hud();audio.cue(weapon);
    if(magazines[weapon]===0)note('Magazine empty · Reload',1.2);
  }
  function burst(pos,count=38,snow=false){
    for(let i=0;i<count;i++){
      const m=effectMesh(true);m.position.copy(pos);const s=.025+Math.random()*.058;m.scale.set(s,s*(.7+Math.random()),s*.8);m.rotation.set(Math.random()*3,Math.random()*3,0);
      if(snow)m.material=ballMaterials.get('peppermint')||fluffMat;
      particles.push({mesh:m,vel:new T.Vector3((Math.random()-.5)*4,1+Math.random()*3,(Math.random()-.5)*4),life:1.1+Math.random()*.85})
    }
  }
  function projectiles(dt){
    for(let i=snowballs.length-1;i>=0;i--){const b=snowballs[i],p=b.mesh.position,step=Math.min(dt*b.speed,b.range-b.distance);
      const before=p.clone();b.distance+=step;
      p.copy(b.launch).addScaledVector(b.dir,b.distance).addScaledVector(b.muzzleOffset,Math.max(0,1-b.distance/1.05));
      const center=world.quarry.aim.getWorldPosition(new T.Vector3());
      const segment=new T.Line3(before,p),close=segment.closestPointToPoint(center,true,new T.Vector3());
      const obstruction=world.obstacles.some(o=>Math.abs(p.x-o.x)<o.w/2&&Math.abs(p.z-o.z)<o.d/2&&p.y<o.height-.045);
      // Cover the doll's head and legs as well as its torso, including the snowball radius.
      const axis=new T.Vector3(center.x,T.MathUtils.clamp(close.y,center.y-.27,center.y+.28),center.z);
      const hit=!obstruction&&close.distanceTo(axis)<.32&&hitGrace<=0;
      if(hit){
        if(!b.volley.hit){b.volley.hit=true;landedShots++}
        hits++;perchWait=0;hitGrace=.32;hitFlash=.4;burst(close);
        const midair=world.elf.position.y>.2&&Math.abs(elfVelocity.y)>.25;
        chain=elapsed<=chainEnds?Math.min(chain+1,3):1;chainEnds=elapsed+3.25;
        const variety=taggedWith.size>0&&!taggedWith.has(b.weapon)?100:0;
        const earned=100*chain+(midair?125:0)+variety+(b.icy?100:0);
        taggedWith.add(b.weapon);points+=earned;
        const completed=[taggedWith.size>=2,b.distance>=6,midair,b.icy];
        if(!bountyDone&&completed[bountyIndex]){
          bountyDone=true;points+=350;$('bounty').classList.add('complete');
          $('bounty').textContent='Bounty paid +350 · '+bounties[bountyIndex];audio.cue('equip')
        }
        if(b.icy)frozen=1.65;
        if(hits===2||hits===4)planVault();
        $('hit-callout').textContent=b.icy?'FROZEN!':vault?'SHELF HOP!':midair?'AIR SHOT!':'+'+earned;calloutTime=b.icy?1.65:.64;
        audio.cue(b.icy?'frost':'hit');hud()
      }
      if(!hit&&(obstruction||p.y<.05)&&!b.volley.impact){b.volley.impact=true;audio.cue('impact');burst(p,7,true)}
      if(hit||obstruction||b.distance>=b.range-.001||p.y<.05){world.scene.remove(b.mesh);snowballs.splice(i,1);if(!hit&&b.distance>=b.range-.001&&world.robot.position.distanceTo(world.elf.position)>b.range)note('Close the distance',.85)}
    }
    updateParticles(dt);
  }
  function updateParticles(dt){
    for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.vel.y-=dt*4.9;p.mesh.position.addScaledVector(p.vel,dt);p.mesh.rotation.x+=dt*3;
      if(p.mesh.position.y<.085){p.mesh.position.y=.085;p.vel.multiplyScalar(.73);p.vel.y=Math.abs(p.vel.y)*.22}
      if(p.life<.34)p.mesh.scale.multiplyScalar(Math.exp(-dt*5));
      if(p.life<=0){world.scene.remove(p.mesh);particles.splice(i,1)}
    }
  }
  function planVault(){
    const refuges=route.filter(p=>p.refuge && p.refuge!==lastRefuge);
    refuges.sort((a,b)=>b.distanceToSquared(world.robot.position)-a.distanceToSquared(world.robot.position));
    const to=refuges[0];
    vault={from:world.elf.position.clone(),to,index:route.indexOf(to),progress:0};
    lastRefuge=to.refuge;perchWait=0;refugePause=0;
    note('Shelf hop! Watch the '+to.refuge,1.5,true);
    audio.cue('vault');
  }
  function advanceElf(dt){
    const {elf,robot}=world;
    if(frozen>0)return;
    if(vault){
      vault.progress=Math.min(1,vault.progress+dt/1.12);
      const t=vault.progress,ease=t*t*(3-2*t);
      elf.position.lerpVectors(vault.from,vault.to,ease);
      elf.position.y+=4.1*Math.sin(Math.PI*t);
      elf.rotation.y=turn(elf.rotation.y,Math.atan2(vault.to.x-vault.from.x,vault.to.z-vault.from.z),dt*9);
      if(t===1){
        waypoint=vault.index;legTime=0;refugePause=1.65;vault=null;
        burst(elf.position,14,true);audio.cue('impact');
      }
      return
    }
    if(refugePause>0){
      refugePause=Math.max(0,refugePause-dt);
      elf.rotation.y=turn(elf.rotation.y,Math.atan2(robot.position.x-elf.position.x,robot.position.z-elf.position.z),dt*8);
      return
    }
    if(perchWait>0){perchWait=Math.max(0,perchWait-dt);return}
    const from=route[waypoint],next=(waypoint+1)%route.length,to=route[next];
    const jump=Math.abs(to.y-from.y)>.15,dist=from.distanceTo(to);
    const pace=(robot.position.distanceTo(elf.position)<3?2.65:2.05)*(1+hits*.045);
    legTime=Math.min(1,legTime+dt/(jump?.68:dist/pace));
    elf.position.lerpVectors(from,to,legTime);
    if(jump)elf.position.y+=Math.sin(Math.PI*legTime)*.42;
    elf.rotation.y=turn(elf.rotation.y,Math.atan2(to.x-from.x,to.z-from.z),dt*9);
    if(legTime>=1){legTime=0;waypoint=next;if(waypoint===0){perchWait=3.3;elf.rotation.y=.2}}
  }
  function poseElf(dt){
    const q=world.quarry;seatPose+=((perchWait>0?1:0)-seatPose)*Math.min(1,dt*9);
    const stride=frozen>0?0:Math.sin(elapsed*12)*(1-seatPose);
    q.body.position.y=-seatPose*.86+Math.abs(stride)*.074+Math.sin(hitFlash/.4*Math.PI)*.19;
    q.body.rotation.z=.32*hitFlash+(vault?.progress??0)*Math.PI*2;
    q.head.rotation.y=Math.sin(elapsed*(perchWait?2:3.3))*(perchWait?.35:.48);
    q.legs.forEach((l,i)=>{const swing=(i?-1:1)*stride;l.rotation.x=-Math.PI*.48*seatPose+swing*.57;q.knees[i].rotation.x=1.43*seatPose+Math.max(0,-swing)*.35});
    q.arms.forEach((arm,i)=>{arm.rotation.x=-seatPose*.70+(i?1:-1)*stride*.65;arm.rotation.z=(i?1:-1)*(.14-.40*seatPose)});
    if(duel.windingUp||refugePause>0)q.arms[1].rotation.x=-2.2;
    world.elf.updateMatrixWorld(true)
  }
  function simulate(dt){
    const {robot,elf,hunter,quarry}=world;
    remaining=Math.max(0,remaining-dt);elapsed+=dt;hitGrace-=dt;cooldown-=dt;hitFlash=Math.max(0,hitFlash-dt);
    if(reloadTime>0){reloadTime-=dt;if(reloadTime<=0){reloadTime=0;magazines[weapon]=blasters[weapon].capacity;audio.cue('latch');note('Blaster ready',.65)}}
    if(feedbackTime>0){feedbackTime-=dt;if(feedbackTime<=0)$('feedback').textContent=''}
    dashCooldown=Math.max(0,dashCooldown-dt);noticeTime=Math.max(0,noticeTime-dt);
    frozen=Math.max(0,frozen-dt);snowOverlay=Math.max(0,snowOverlay-dt);if(!snowOverlay)$('hud').classList.remove('snowed');
    calloutTime=Math.max(0,calloutTime-dt);if(!calloutTime)$('hit-callout').textContent='';
    const input=movement(),dashing=dashTime>0;
    steerSpeed=T.MathUtils.damp(steerSpeed,input.turn*2.72,14,dt);
    aimYaw+=steerSpeed*dt;robot.rotation.y=aimYaw;
    driveSpeed=T.MathUtils.damp(driveSpeed,input.drive*(input.drive<0?3.1:4.85),input.drive?10:17,dt);
    const distance=dashing?12*dt:driveSpeed*dt;
    const dx=dashing?dashHeading.x:Math.sin(aimYaw),dz=dashing?dashHeading.z:Math.cos(aimYaw);
    const oldX=robot.position.x,oldZ=robot.position.z;
    move(robot,dx*distance,dz*distance,.31);collect();
    footDistance+=Math.hypot(robot.position.x-oldX,robot.position.z-oldZ);
    if(footDistance>.98){footDistance%=.98;audio.cue('step')}
    kick=Math.max(0,kick-dt*5.5);
    const horizontal=Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'));
    const vertical=Number(keys.has('ArrowUp')||keys.has('KeyI'))-Number(keys.has('ArrowDown')||keys.has('KeyK'));
    if(horizontal||vertical){
      sightHold=Math.min(.35,sightHold+dt);
      const amount=(.52+3.35*sightHold)*dt/Math.hypot(horizontal,vertical);
      moveSight(horizontal,vertical,amount)
    }else sightHold=0;
    if(dashing){
      dashTime=Math.max(0,dashTime-dt);dashPuffTime-=dt;
      if(dashPuffTime<=0&&!reducedMotion.matches){burst(robot.position,2,true);dashPuffTime=.053}
    }

    const stride=(dashing?1:Math.abs(driveSpeed)/4.85)*Math.sin(elapsed*(dashing?20:10));
    hunter.legs.forEach((l,i)=>l.rotation.x=(i?-1:1)*stride*.48);
    hunter.body.position.y=Math.abs(stride)*.065;hunter.body.rotation.x=dashing?.18:cooldown>.16?-.05:0;
    previousElf.copy(elf.position);advanceElf(dt);poseElf(dt);
    elfVelocity.copy(elf.position).sub(previousElf).divideScalar(dt);
    cameraStep(dt);world.robot.updateMatrixWorld(true);
    sightRay.setFromCamera(sight,world.camera);hunter.pointGun(sightRay.ray.at(11,new T.Vector3()));
    if(weapon==='jingle'){
      if(heldPointer)shoot();
      else if(keys.has('Space'))shoot();
    }
    projectiles(dt);if(hits<GOAL)snowballDuel(dt);
  }
  function frame(now){
    if(mode==='captured'){
      const progress=Math.min(1,(now-captureStart)/700);
      const dt=Math.min(.05,Math.max(0,(now-lastFrame)/1000));lastFrame=now;
      const pose=world.quarry;
      pose.arms[0].rotation.x=pose.arms[1].rotation.x=-2.5*progress;
      pose.head.rotation.z=.22*Math.sin(progress*Math.PI);
      updateParticles(dt*.65);world.render(elapsed+progress*.4);
      if(progress===1)finish(true);else runFrame=requestAnimationFrame(frame);
      return
    }
    if(mode!=='active')return;
    const delta=Math.max(0,(now-lastFrame)/1000);lastFrame=now;
    // Debit wall-clock time at low frame rates, while bounding every physics step.
    clockSeconds+=Math.min(delta,remaining);
    const simulated=Math.min(delta,.20);remaining=Math.max(0,remaining-(delta-simulated));
    let left=simulated;while(left>.000001&&remaining>0&&hits<GOAL){const step=Math.min(left,1/60);simulate(step);left-=step}
    const marker=$('elf-marker'),point=world.quarry.aim.getWorldPosition(new T.Vector3());
    point.y+=.60;point.project(world.camera);marker.hidden=point.z< -1||point.z>1||Math.abs(point.x)>1||Math.abs(point.y)>1;
    marker.style.left=(point.x+1)*50+'%';marker.style.top=(1-point.y)*50+'%';
    const bearing=$('bearing');bearing.hidden=!marker.hidden;
    if(marker.hidden){
      const offset=world.elf.position.clone().sub(world.robot.position);
      const angle=Math.atan2(offset.x,offset.z)-aimYaw;
      const left=Math.sin(angle)>0;
      const degrees=Math.round(Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))*180/Math.PI);
      bearing.textContent=degrees<12?(point.y>0?'ELF ABOVE · AIM ↑':'ELF BELOW · AIM ↓'):(left?'◀  ELF  ':'ELF  ▶  ')+degrees+'°';bearing.style.left=left?'12px':'auto';bearing.style.right=left?'auto':'12px';
    }
    paintSight();world.showFrost(frozen>0);hud();world.render(elapsed);
    if(hits>=GOAL){
      mode='captured';captureStart=now;resetInput();duel.reset();
      world.showFrost(false);$('hud').classList.remove('danger','snowed');
      for(const b of snowballs)world.scene.remove(b.mesh);snowballs.length=0;
      $('hit-callout').textContent='CAUGHT!';note('Elf captured',1,true);
      runFrame=requestAnimationFrame(frame);return
    }
    if(remaining<=0){finish(false);return}
    runFrame=requestAnimationFrame(frame)
  }
})();
