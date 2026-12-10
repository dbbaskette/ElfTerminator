// Prepare spatially scaled material maps from the four scanned-style swatches.
function createRoomSurfaces(THREE, atlas, anisotropy) {
  const materials=new Map(), maps={};
  function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
  const half=Math.floor(atlas.naturalWidth/2);
  for(const [name,col,row] of [['wood',0,0],['paper',1,0],['wool',0,1],['brick',1,1]]){
    const tile=canvas(512,512),c=tile.getContext('2d');
    c.drawImage(atlas,col*half+4,row*half+4,half-8,half-8,0,0,512,512);maps[name]=tile;
  }
  const floor=canvas(1024,1024),c=floor.getContext('2d');c.fillStyle='#33271e';c.fillRect(0,0,1024,1024);
  for(let row=0;row<12;row++){
    const offset=[0,213,91,376][row%4],y=row*1024/12;
    for(let j=-1;j<3;j++){
      const x=j*512+offset+1,sy=(row*43+(j+1)*91)%390;
      c.drawImage(maps.wood,0,sy,512,86,x,y+1,510,83);
      c.fillStyle='rgba(29,19,18,'+(.14+((row*5+j+4)%5)*.037)+')';c.fillRect(x,y+1,510,83);
      c.fillStyle='#f4d2a53a';c.fillRect(x,y+1,510,1);
    }
  }
  maps.floor=floor;
  // Neutral weave for cream collars, flatlock seams and colored wool.
  const felt=canvas(512,512),fc=felt.getContext('2d');fc.drawImage(maps.wool,0,0);
  const pixels=fc.getImageData(0,0,512,512);
  for(let i=0;i<pixels.data.length;i+=4){const v=145+pixels.data[i]*.52;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v}
  fc.putImageData(pixels,0,0);maps.felt=felt;
  function get(name,color=0xffffff,u=1,v=1){
    const key=[name,color,u,v].join('/');
    if(materials.has(key))return materials.get(key);
    const tex=new THREE.CanvasTexture(maps[name]);tex.colorSpace=THREE.SRGBColorSpace;
    tex.wrapS=tex.wrapT=name==='paper'||name==='brick'?THREE.RepeatWrapping:THREE.MirroredRepeatWrapping;
    tex.repeat.set(u,v);tex.anisotropy=Math.min(8,anisotropy);
    const mat=new THREE.MeshStandardMaterial({color,map:tex,bumpMap:tex,bumpScale:{wood:.019,floor:.022,paper:.008,wool:.023,felt:.007,brick:.055}[name],roughness:name==='floor'?.48:name==='wood'?.55:.91});
    mat.userData.surface={name,u,v};materials.set(key,mat);return mat
  }
  return get
}
