// HDR bloom, lens effects and the final grade. Falls back to direct rendering where float targets are missing.
function createPostFX(T, renderer) {
  'use strict';
  const supported = renderer.capabilities.isWebGL2 && !!renderer.extensions.get('EXT_color_buffer_float');
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const vertexShader = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
  function shader(uniforms, fragmentShader) {
    return new T.ShaderMaterial({uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false});
  }
  const prefilter = shader({map: {value: null}, texel: {value: new T.Vector2()}, threshold: {value: .92}, knee: {value: .45}}, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel; uniform float threshold, knee;
    vec3 tap(vec2 o){return min(texture2D(map,vUv+o*texel).rgb,vec3(8.));}
    void main(){
      vec3 c=(tap(vec2(-1.,-1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(1.,1.)))*.25;
      float peak=max(c.r,max(c.g,c.b));
      float soft=clamp(peak-threshold+knee,0.,2.*knee);soft=soft*soft/(4.*knee+.0001);
      gl_FragColor=vec4(c*max(soft,peak-threshold)/max(peak,.0001),1.);
    }`);
  const blur = shader({map: {value: null}, dir: {value: new T.Vector2()}}, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 dir;
    void main(){
      vec3 c=texture2D(map,vUv).rgb*.227027;
      c+=(texture2D(map,vUv+dir*1.384615).rgb+texture2D(map,vUv-dir*1.384615).rgb)*.316216;
      c+=(texture2D(map,vUv+dir*3.230769).rgb+texture2D(map,vUv-dir*3.230769).rgb)*.070270;
      gl_FragColor=vec4(c,1.);
    }`);
  const final = shader({
    base: {value: null}, b1: {value: null}, b2: {value: null}, b3: {value: null}, b4: {value: null},
    strength: {value: .43}, exposure: {value: 1.12}, aberration: {value: 0}, vignette: {value: .5},
    time: {value: 0}, frost: {value: 0}, flash: {value: new T.Vector4(1, 1, 1, 0)}, saturation: {value: 1.04}
  }, `
    varying vec2 vUv; uniform sampler2D base,b1,b2,b3,b4;
    uniform float strength,exposure,aberration,vignette,time,frost,saturation; uniform vec4 flash;
    float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    vec3 film(vec3 x){
      x=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*x;
      x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081);
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.);
    }
    void main(){
      vec2 d=vUv-.5;float r2=dot(d,d);
      vec3 c=vec3(texture2D(base,vUv+d*aberration).r,texture2D(base,vUv).g,texture2D(base,vUv-d*aberration).b);
      vec3 glow=texture2D(b1,vUv).rgb+texture2D(b2,vUv).rgb*.85+texture2D(b3,vUv).rgb*.55+texture2D(b4,vUv).rgb*.4;
      c+=glow*strength;
      c*=exposure*(1.-vignette*smoothstep(.1,.62,r2));
      c=film(c/.6);
      float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,saturation);
      // A cooler toe keeps the blue windows and warm pools of light distinct.
      c=mix(c,c*c*(3.-2.*c),.16);
      c+=vec3(.001,.004,.009)*(1.-smoothstep(.0,.22,l));
      // Frost creeps in from the corners when Krampus gets snowed.
      float ice=frost*smoothstep(.05,.42,r2+.06*hash(floor(vUv*90.)))*(.75+.25*hash(floor(vUv*37.)+3.));
      c=mix(c,vec3(.82,.94,1.),clamp(ice,0.,.92));
      c+=flash.rgb*flash.a*(.35+r2*1.6);

      c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
      // Dither in display space. Linear noise gets magnified in the shadows.
      c+=(hash(gl_FragCoord.xy+time)-.5)*.007;
      gl_FragColor=vec4(c,1.);
    }`);
  let main = null, levels = [], enabled = supported, samples = 4, width = 0, height = 0;
  function target(w, h, options) {
    return new T.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), Object.assign({type: T.HalfFloatType, depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter}, options));
  }
  function dispose() {
    if (main) main.dispose();
    for (const level of levels) { level.a.dispose(); level.b.dispose(); }
    main = null; levels = [];
  }
  function build() {
    dispose();
    if (!enabled || !width || !height) return;
    main = target(width, height, {depthBuffer: true, samples});
    for (let i = 1; i <= 4; i++) {
      const w = Math.round(width / (1 << i)), h = Math.round(height / (1 << i));
      levels.push({a: target(w, h), b: target(w, h), w: Math.max(2, w), h: Math.max(2, h)});
    }
  }
  function setSize(w, h) {
    if (w === width && h === height) return;
    width = w; height = h; build();
  }
  function setQuality(on, msaa) {
    const next = on && supported;
    if (next === enabled && msaa === samples) return;
    enabled = next; samples = msaa; build();
  }
  function pass(material, to) { quad.material = material; renderer.setRenderTarget(to); renderer.render(scene, camera); }
  function render(world, view) {
    if (!enabled || !main) { renderer.setRenderTarget(null); renderer.render(world, view); return; }
    renderer.setRenderTarget(main); renderer.render(world, view);
    prefilter.uniforms.map.value = main.texture; prefilter.uniforms.texel.value.set(.5 / width, .5 / height);
    pass(prefilter, levels[0].a);
    let source = levels[0].a.texture;
    for (const level of levels) {
      blur.uniforms.map.value = source; blur.uniforms.dir.value.set(1 / level.w, 0); pass(blur, level.b);
      blur.uniforms.map.value = level.b.texture; blur.uniforms.dir.value.set(0, 1 / level.h); pass(blur, level.a);
      source = level.a.texture;
    }
    const u = final.uniforms;
    u.base.value = main.texture; u.b1.value = levels[0].a.texture; u.b2.value = levels[1].a.texture; u.b3.value = levels[2].a.texture; u.b4.value = levels[3].a.texture;
    pass(final, null);
  }
  return {supported, render, setSize, setQuality, uniforms: final.uniforms, get enabled() { return enabled; }};
}
