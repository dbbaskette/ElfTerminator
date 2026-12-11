// Each thumb owns one pointer until release or cancellation.
// Left thumb: a floating stick that appears wherever it lands in the lower-left of the screen and follows a thumb that overshoots.
// Right thumb: drag to aim (fast flicks turn further), tap an elf to shoot it, or hold FIRE and drag.
function createTouchControls({host,pad,trigger,active,look,fire,tap}) {
  let stick=null, owner=null, gesture=null, drive=0, strafe=0, home=null, origin=null;
  const clamp=v=>Math.max(-1,Math.min(1,v));
  const knob=pad.firstElementChild;
  // The stick claims touches in the lower-left of the screen; everything else aims.
  function inStickZone(e){
    const r=host.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    return x<.42&&y>.3;
  }
  function placePad(){
    pad.style.translate=(origin.x-home.x).toFixed(1)+'px '+(origin.y-home.y).toFixed(1)+'px';
  }
  function startStick(e,target){
    stick=e.pointerId;owner=target;target.setPointerCapture(stick);e.preventDefault();
    pad.style.translate='';
    const rect=pad.getBoundingClientRect(),box=host.getBoundingClientRect(),half=rect.width/2;
    home={x:rect.left+half,y:rect.top+half,travel:rect.width*.34};
    // Centre the stick under the thumb, kept fully on screen.
    origin={x:Math.max(box.left+half,Math.min(box.right-half,e.clientX)),y:Math.max(box.top+half,Math.min(box.bottom-half,e.clientY))};
    placePad();pad.classList.add('held');readStick(e);
  }
  function readStick(e){
    const travel=home.travel;
    let dx=e.clientX-origin.x,dy=e.clientY-origin.y,d=Math.hypot(dx,dy);
    // A thumb that runs past the rim drags the stick with it, so reversing is instant.
    const rim=travel*1.3;
    if(d>rim){const pull=(d-rim)/d;origin.x+=dx*pull;origin.y+=dy*pull;dx-=dx*pull;dy-=dy*pull;d=rim;placePad()}
    let x=dx/travel,y=dy/travel;
    const length=Math.max(1,Math.hypot(x,y));x/=length;y/=length;
    const axis=(v,dead)=>Math.sign(v)*Math.max(0,(Math.abs(v)-dead)/(1-dead));
    drive=-axis(y,.12);strafe=axis(x,.12);
    knob.style.transform='translate('+x*travel*.72+'px,'+y*travel*.72+'px)';
  }
  function stopStick(){
    stick=null;drive=strafe=0;knob.style.transform='';pad.style.translate='';pad.classList.remove('held');
  }
  pad.onpointerdown=e=>{if(active()&&stick===null)startStick(e,pad)};
  pad.onpointermove=e=>{if(stick===e.pointerId)readStick(e)};
  pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{if(stick===e.pointerId)stopStick()};
  function begin(e,button){
    if(!active()||e.pointerType!=='touch'&&e.pointerType!=='pen')return false;
    if(!button&&stick===null&&inStickZone(e)){startStick(e,e.currentTarget);return true}
    if(gesture)return false;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    gesture={id:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,t:e.timeStamp,moved:0,drag:false,button,fired:false};
    if(button)fire();
    // A finger that lands on an elf shoots it straight away, before any drag.
    else if(tap&&tap(e.clientX,e.clientY))gesture.fired=true;
    return true
  }
  trigger.onpointerdown=e=>begin(e,true);
  function move(e){
    if(stick===e.pointerId){readStick(e);return}
    if(gesture?.id!==e.pointerId)return;
    const g=gesture;
    if(!g.drag&&Math.hypot(e.clientX-g.startX,e.clientY-g.startY)<7)return;
    g.drag=true;
    const dx=e.clientX-g.x,dy=g.y-e.clientY,span=Math.max(1,e.timeStamp-g.t);
    // Slow drags aim finely; a quick flick turns up to twice as far.
    const speed=Math.hypot(dx,dy)/span,boost=1+Math.max(0,Math.min(1,(speed-.45)/1.4));
    const scale=clamp(360/Math.min(host.clientWidth,host.clientHeight))*.0085*boost;
    look(dx*scale,dy*scale*.68);
    g.x=e.clientX;g.y=e.clientY;g.t=e.timeStamp;g.moved=performance.now();
  }
  function end(e){
    // Only the element holding the stick's pointer can end it.
    if(stick===e.pointerId){if(e.currentTarget===owner)stopStick();return}
    if(gesture?.id!==e.pointerId)return;
    const shoot=e.type==='pointerup'&&!gesture.drag&&!gesture.button&&!gesture.fired;
    gesture=null;
    if(shoot&&active())fire(e.clientX,e.clientY);
  }
  trigger.onpointermove=move;trigger.onpointerup=trigger.onpointercancel=trigger.onlostpointercapture=end;
  host.onpointerup=host.onpointercancel=host.onlostpointercapture=end;
  return {begin,move,reset(){gesture=null;stopStick()},
    get drive(){return drive},get strafe(){return strafe},get firing(){return !!gesture?.button},
    // True while the right thumb is actively steering the view.
    get aiming(){return !!gesture?.drag&&performance.now()-gesture.moved<160}};
}
