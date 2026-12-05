const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const T=require('../vendor/three.min.js');
const create=vm.runInNewContext(readFileSync(require.resolve('../world.js'),'utf8')+';createTreeShow',{
  window:{},matchMedia:()=>({matches:false})
});

function fixture(){
  const scene=new T.Scene(),tree=new T.Group(),needles=new T.MeshStandardMaterial();
  tree.position.set(-8,0,-6.2);tree.scale.setScalar(1.35);scene.add(tree);
  return {effect:create(T,scene,tree,{},needles,null,null),needles,camera:new T.PerspectiveCamera()};
}

test('shots intersect the tree silhouette, including its tip above the movement obstacle',()=>{
  const {effect}=fixture();
  function across(x,y){
    return effect.contact(new T.Vector3(x,y,-3.6),new T.Vector3(x,y,-6.25));
  }
  assert.ok(across(-8,1.7));assert.ok(across(-8,7));assert.ok(across(-8,.22));
  assert.equal(across(-6.5,6),null);
  assert.equal(effect.contact(new T.Vector3(-8,2,-2),new T.Vector3(-8,2,-3.6)),null);
});

test('one ceremony per round followed by a frosted tree; replay restores the original',()=>{
  const {effect,needles,camera}=fixture(),point=new T.Vector3(-8,2,-4);
  const original=needles.color.clone();assert.ok(effect.ignite(point,1));
  effect.render(4,camera);assert.equal(effect.ignite(point,4),false);
  effect.render(12,camera);assert.ok(needles.emissive.r>0);assert.equal(effect.ignite(point,12),false);
  effect.reset();assert.ok(needles.color.equals(original));assert.equal(needles.emissive.getHex(),0);
  assert.equal(effect.triggered,false);assert.ok(effect.ignite(point,0));
});
