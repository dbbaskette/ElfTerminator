const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const source=readFileSync(require.resolve('../touch-controls.js'),'utf8');
const create=vm.runInNewContext(source+';createTouchControls',{performance:{now:()=>0}});

// A 390×844 portrait phone. The stick rests in the lower left, 108 px across.
function setup(options={}){
  const host={clientWidth:390,clientHeight:844,setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,right:390,bottom:844,width:390,height:844})};
  const trigger={setPointerCapture(){}};
  const pad={style:{},classList:{add(){},remove(){}},firstElementChild:{style:{}},setPointerCapture(){},
    getBoundingClientRect:()=>({left:14,top:722,width:108,height:108})};
  const shots=[],turns=[];
  const input=create(Object.assign({host,pad,trigger,active:()=>true,fire:(...xy)=>shots.push(xy),look:(...xy)=>turns.push(xy)},options));
  let clock=0;
  const event=(id,x,y,target=host,type='pointerdown',step=16)=>({pointerType:'touch',pointerId:id,clientX:x,clientY:y,currentTarget:target,type,timeStamp:clock+=step,preventDefault(){}});
  return {host,pad,trigger,shots,turns,input,event};
}
test('driving, aiming, and releasing two independent fingers',()=>{
  const {host,pad,trigger,shots,turns,input,event}=setup();
  pad.onpointerdown(event(1,60,760,pad));
  assert.equal(Math.abs(input.drive),0);
  pad.onpointermove(event(1,60,720,pad,'pointermove'));
  trigger.onpointerdown(event(2,325,725,trigger));
  trigger.onpointermove(event(2,357,704,trigger));
  assert.ok(input.drive>.9);assert.equal(Math.abs(input.strafe),0);assert.equal(input.firing,true);
  assert.equal(shots.length,1);assert.ok(turns[0][0]>0&&turns[0][1]>0);
  host.onpointercancel(event(1,0,0,host,'pointercancel'));
  assert.equal(input.firing,true);
  trigger.onpointerup(event(2,357,704,trigger,'pointerup'));
  assert.equal(input.firing,false);assert.ok(input.drive>.9);
  pad.onlostpointercapture(event(1,0,0,pad));assert.equal(input.drive,0);
});
test('the stick appears wherever the left thumb lands in the lower left',()=>{
  const {host,pad,turns,input,event}=setup();
  assert.equal(input.begin(event(1,120,520),false),true);
  assert.notEqual(pad.style.translate,'');
  input.move(event(1,120,480,host,'pointermove'));
  assert.ok(input.drive>.9);assert.equal(turns.length,0);
  host.onpointerup(event(1,120,480,host,'pointerup'));
  assert.equal(input.drive,0);assert.equal(pad.style.translate,'');
});
test('a thumb that overshoots drags the stick along, so reversing is instant',()=>{
  const {input,event}=setup();
  input.begin(event(1,120,600),false);
  input.move(event(1,120,400,undefined,'pointermove'));
  assert.ok(input.drive>.9);
  input.move(event(1,120,465,undefined,'pointermove'));
  assert.ok(input.drive<0,'pulling back a little after an overshoot already reverses');
});
test('scene taps fire once, drags and cancelled taps never fire',()=>{
  const {host,shots,turns,input,event}=setup();
  input.begin(event(2,150,130),false);input.move(event(2,153,131));
  host.onpointerup(event(2,153,131,host,'pointerup'));assert.deepEqual(shots,[[153,131]]);
  input.begin(event(2,150,130),false);input.move(event(2,127,144));host.onpointerup(event(2,127,144,host,'pointerup'));
  assert.equal(turns.length,1);assert.equal(shots.length,1);
  input.begin(event(2,160,140),false);host.onpointercancel(event(2,160,140,host,'pointercancel'));
  assert.equal(shots.length,1);
});
test('a finger landing on an elf shoots on touch-down and not again on release',()=>{
  const taps=[];
  const {host,shots,input,event}=setup({tap:(x,y)=>{taps.push([x,y]);return x>300}});
  input.begin(event(2,320,300),false);
  assert.equal(taps.length,1);
  host.onpointerup(event(2,320,300,host,'pointerup'));
  assert.equal(shots.length,0);
  input.begin(event(2,250,300),false);host.onpointerup(event(2,250,300,host,'pointerup'));
  assert.deepEqual(shots,[[250,300]]);
});
test('pause or replay clears both thumbs and ignores their late releases',()=>{
  const {pad,trigger,input,event,shots}=setup();
  pad.onpointerdown(event(1,80,760,pad));pad.onpointermove(event(1,80,700,pad,'pointermove'));trigger.onpointerdown(event(2,300,700,trigger));
  input.reset();assert.equal(input.drive,0);assert.equal(input.strafe,0);assert.equal(input.firing,false);
  trigger.onpointerup(event(2,300,700,trigger,'pointerup'));assert.equal(shots.length,1);
});
test('pushing the stick sideways strafes without turning the view',()=>{
  const {pad,turns,input,event}=setup();
  pad.onpointerdown(event(1,100,760,pad));
  pad.onpointermove(event(1,150,760,pad,'pointermove'));
  assert.ok(input.strafe>.9);assert.equal(Math.abs(input.drive),0);assert.equal(turns.length,0);
  pad.onpointermove(event(1,40,760,pad,'pointermove'));assert.ok(input.strafe<-.9);
});
test('a quick flick turns further than a slow drag of the same length',()=>{
  const {host,turns,input,event}=setup();
  input.begin(event(2,250,300),false);
  for(let i=1;i<=6;i++)input.move(event(2,250+i*10,300,host,'pointermove',40));
  host.onpointerup(event(2,310,300,host,'pointerup'));
  const slow=turns.reduce((sum,t)=>sum+t[0],0);turns.length=0;
  input.begin(event(3,250,300),false);
  for(let i=1;i<=2;i++)input.move(event(3,250+i*30,300,host,'pointermove',12));
  host.onpointerup(event(3,310,300,host,'pointerup'));
  const fast=turns.reduce((sum,t)=>sum+t[0],0);
  assert.ok(fast>slow*1.5,`fast ${fast} vs slow ${slow}`);
});
