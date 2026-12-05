const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const source=readFileSync(require.resolve('../touch-controls.js'),'utf8');
const create=vm.runInNewContext(source+';createTouchControls');

function setup(){
  const host={clientWidth:390,clientHeight:844,setPointerCapture(){}}, trigger={setPointerCapture(){}};
  const pad={firstElementChild:{style:{}},getBoundingClientRect:()=>({left:0,top:0,width:108,height:108}),setPointerCapture(){}};
  const shots=[],turns=[];
  const input=create({host,pad,trigger,active:()=>true,fire:(...xy)=>shots.push(xy),look:(...xy)=>turns.push(xy)});
  const event=(id,x,y,target=host,type='pointerdown')=>({pointerType:'touch',pointerId:id,clientX:x,clientY:y,currentTarget:target,type,preventDefault(){}});
  return {host,pad,trigger,shots,turns,input,event};
}
test('driving, aiming, and releasing two independent fingers',()=>{
  const {host,pad,trigger,shots,turns,input,event}=setup();
  pad.onpointerdown(event(1,55,17,pad));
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
test('scene taps fire once, drags and cancelled taps never fire',()=>{
  const {host,shots,turns,input,event}=setup();
  input.begin(event(2,150,130),false);input.move(event(2,153,131));
  host.onpointerup(event(2,153,131,host,'pointerup'));assert.deepEqual(shots,[[153,131]]);
  input.begin(event(2,150,130),false);input.move(event(2,127,144));host.onpointerup(event(2,127,144,host,'pointerup'));
  assert.equal(turns.length,1);assert.equal(shots.length,1);
  input.begin(event(2,160,140),false);host.onpointercancel(event(2,160,140,host,'pointercancel'));
  assert.equal(shots.length,1);
});
test('pause or replay clears both thumbs and ignores their late releases',()=>{
  const {pad,trigger,input,event,shots}=setup();
  pad.onpointerdown(event(1,80,28,pad));trigger.onpointerdown(event(2,300,700,trigger));
  input.reset();assert.equal(input.drive,0);assert.equal(input.strafe,0);assert.equal(input.firing,false);
  trigger.onpointerup(event(2,300,700,trigger,'pointerup'));assert.equal(shots.length,1);
});
test('pushing the pad sideways strafes without turning the view',()=>{
  const {pad,turns,input,event}=setup();
  pad.onpointerdown(event(1,100,54,pad));
  assert.ok(input.strafe>.9);assert.equal(Math.abs(input.drive),0);assert.equal(turns.length,0);
  pad.onpointermove(event(1,8,54,pad,'pointermove'));assert.ok(input.strafe<-.9);
});
