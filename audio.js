// Original orchestral score and synthesized mechanical Foley. All audio stays local.
function createArcadeAudio(music) {
  let ctx,master,fx,room,noise,enabled=true,inRound=false;
  music.volume=.67;
  function unlock(){
    if(!enabled)return;
    try{
      if(!ctx){
        ctx=new (window.AudioContext||window.webkitAudioContext)();
        master=ctx.createGain();fx=ctx.createGain();
        const limiter=ctx.createDynamicsCompressor();
        limiter.threshold.value=-11;limiter.ratio.value=5;limiter.attack.value=.004;limiter.release.value=.18;
        fx.gain.value=.83;fx.connect(limiter);limiter.connect(master);master.connect(ctx.destination);
        noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
        const samples=noise.getChannelData(0);for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
        room=ctx.createConvolver();const ir=ctx.createBuffer(2,Math.round(ctx.sampleRate*.83),ctx.sampleRate);
        for(let ch=0;ch<2;ch++){
          const data=ir.getChannelData(ch);
          for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.exp(-i/(ctx.sampleRate*.108))*(i>ctx.sampleRate*.025?1:0);
        }
        room.buffer=ir;const wet=ctx.createGain();wet.gain.value=.19;fx.connect(room);room.connect(wet);wet.connect(limiter)
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    }catch{}
  }
  function sync(){music.muted=!enabled;if(enabled&&inRound)music.play().catch(()=>{});else music.pause()}
  function setEnabled(value){
    enabled=value;if(master)master.gain.setTargetAtTime(value?1:0,ctx.currentTime,.012);
    if(value&&inRound)unlock();sync()
  }
  function transport(playing,restart=false){
    inRound=playing;if(restart)music.currentTime=0;
    if(playing)unlock();sync()
  }
  function voice(source,t,attack,duration,level,filter){
    const env=ctx.createGain(),last=filter||source;
    if(filter)source.connect(filter);last.connect(env);env.connect(fx);
    env.gain.setValueAtTime(.0001,t);env.gain.exponentialRampToValueAtTime(level,t+attack);
    env.gain.exponentialRampToValueAtTime(.0001,t+duration);
    source.start(t);source.stop(t+duration+.015);
    source.onended=()=>{source.disconnect();filter?.disconnect();env.disconnect()}
  }
  function sine(t,hz,end,duration,amp,shape='sine'){
    const osc=ctx.createOscillator();osc.type=shape;osc.frequency.setValueAtTime(hz,t);
    osc.frequency.exponentialRampToValueAtTime(end,t+duration*.83);voice(osc,t,.004,duration,amp)
  }
  function grit(t,hz,end,duration,amp,q=.86){
    const src=ctx.createBufferSource();src.buffer=noise;src.loop=true;src.playbackRate.value=.84+Math.random()*.32;
    const f=ctx.createBiquadFilter();f.type='bandpass';f.Q.value=q;f.frequency.setValueAtTime(hz,t);
    f.frequency.exponentialRampToValueAtTime(end,t+duration);voice(src,t,.004,duration,amp,f)
  }
  function bell(t,hz,amp){
    for(const [ratio,d,level] of [[1,.74,1],[2.39,.51,.37],[3.02,.33,.24],[4.22,.21,.12]])sine(t,hz*ratio,hz*ratio*.998,d,amp*level)
  }
  function cue(id){
    if(!enabled||!ctx)return;const t=ctx.currentTime+.004;
    switch(id){
      case 'peppermint': sine(t,154,40,.32,.81);grit(t,1800,200,.26,.91);grit(t+.048,3900,820,.12,.54);break;
      case 'snowburst': sine(t,117,33,.48,.88);grit(t,1240,150,.43,1.2);grit(t+.044,3500,470,.29,.72);break;
      case 'jingle': sine(t,179,57,.18,.52);grit(t,2700,550,.16,.88);bell(t+.012,526,.07);break;
      case 'fireball': sine(t,115,34,.42,.62);grit(t,510,2100,.33,.92);break;
      case 'tree': grit(t,480,2100,.56,.82);bell(t+.12,392,.20);bell(t+.32,349,.17);bell(t+.55,261,.19);break;
      case 'sprinkler': bell(t,1046,.18);grit(t+.1,3900,1400,.65,.55);break;
      case 'step': sine(t,104,41,.15,.33);grit(t,640,160,.14,.41);grit(t+.032,2130,1150,.07,.20);break;
      case 'dash': grit(t,400,3300,.26,1.0);sine(t,60,165,.24,.36,'triangle');break;
      case 'reload': grit(t,490,2600,.19,.71);grit(t+.23,2900,520,.16,.67);break;
      case 'latch': grit(t,3500,650,.095,.68);sine(t,280,80,.08,.25);break;
      case 'hit': sine(t,172,57,.25,.68);grit(t,1900,350,.30,.96);bell(t+.055,466,.12);break;
      case 'impact': grit(t,1650,315,.19,.46);sine(t,115,55,.13,.20);break;
      case 'bark': for(const gap of [0,.23]){sine(t+gap,325,118,.14,.32,'sawtooth');grit(t+gap,950,460,.16,.53)}break;
      case 'warning': bell(t,277,.28);bell(t+.25,293.66,.21);break;
      case 'snowed': grit(t,3200,170,.50,1.13);sine(t,120,36,.41,.78);break;
      case 'vault': grit(t,640,3400,.32,.59);bell(t+.07,622,.12);break;
      case 'frost': bell(t,587,.24);bell(t+.12,880,.20);break;
      case 'equip': grit(t,1750,540,.21,.72);bell(t+.11,370,.18);break;
      case 'start': sine(t,78,51,.51,.44);grit(t+.035,870,225,.32,.48);break;
      case 'win': bell(t,293.66,.34);bell(t+.21,349.23,.26);bell(t+.46,440,.30);break;
      case 'loss': bell(t,174.61,.27);bell(t+.3,146.83,.30);break;
    }
  }
  return {unlock,setEnabled,transport,cue}
}
