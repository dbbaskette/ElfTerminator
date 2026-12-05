// Each thumb owns one pointer until release or cancellation. The pad moves and strafes; the other thumb aims.
function createTouchControls({host,pad,trigger,active,look,fire}) {
  let stick=null, gesture=null, drive=0, strafe=0;
  const clamp=v=>Math.max(-1,Math.min(1,v));
  function readStick(e){
    const rect=pad.getBoundingClientRect(),travel=rect.width*.34;
    let x=(e.clientX-rect.left-rect.width/2)/travel,y=(e.clientY-rect.top-rect.height/2)/travel;
    const length=Math.max(1,Math.hypot(x,y));x/=length;y/=length;
    const axis=(v,dead)=>Math.sign(v)*Math.max(0,(Math.abs(v)-dead)/(1-dead));
    drive=-axis(y,.12);strafe=axis(x,.12);
    pad.firstElementChild.style.transform='translate('+x*travel*.72+'px,'+y*travel*.72+'px)';
  }
  function stopStick(){
    stick=null;drive=strafe=0;pad.firstElementChild.style.transform='';
  }
  pad.onpointerdown=e=>{
    if(!active()||stick!==null)return;
    stick=e.pointerId;pad.setPointerCapture(stick);readStick(e);e.preventDefault();
  };
  pad.onpointermove=e=>{if(stick===e.pointerId)readStick(e)};
  pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{if(stick===e.pointerId)stopStick()};
  function begin(e,button){
    if(!active()||gesture||e.pointerType!=='touch'&&e.pointerType!=='pen')return false;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    gesture={id:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,drag:false,button};
    if(button)fire();
    return true
  }
  trigger.onpointerdown=e=>begin(e,true);
  function move(e){
    if(gesture?.id!==e.pointerId)return;
    const g=gesture;
    if(!g.drag&&Math.hypot(e.clientX-g.startX,e.clientY-g.startY)<7)return;
    g.drag=true;
    const scale=clamp(360/Math.min(host.clientWidth,host.clientHeight))*.0085;
    look((e.clientX-g.x)*scale,(g.y-e.clientY)*scale*.68);
    g.x=e.clientX;g.y=e.clientY;
  }
  function end(e){
    if(gesture?.id!==e.pointerId)return;
    const tap=e.type==='pointerup'&&!gesture.drag&&!gesture.button;
    gesture=null;
    if(tap&&active())fire(e.clientX,e.clientY);
  }
  trigger.onpointermove=move;trigger.onpointerup=trigger.onpointercancel=trigger.onlostpointercapture=end;
  host.onpointerup=host.onpointercancel=host.onlostpointercapture=end;
  return {begin,move,reset(){gesture=null;stopStick()},get drive(){return drive},get strafe(){return strafe},get firing(){return !!gesture?.button}};
}
