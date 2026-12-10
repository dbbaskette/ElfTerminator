// Original orchestral score plus synthesized Foley, elf voices and stingers. All audio stays local.
function createArcadeAudio(music) {
  'use strict';
  let ctx, master, fx, room, noise, enabled = true, inRound = false;
  let musicLevel = .6, fxLevel = .85, duck = 1, crackle = 0;
  const ear = {x: 0, z: 0, yaw: 0};
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1568, 1760, 2093];

  function applyMusic() { music.volume = Math.max(0, Math.min(1, musicLevel * duck)); }
  applyMusic();
  function unlock() {
    if (!enabled) return;
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain(); fx = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -12; limiter.ratio.value = 6; limiter.attack.value = .003; limiter.release.value = .16;
        fx.gain.value = fxLevel; fx.connect(limiter); limiter.connect(master); master.connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        // A short, bright living-room reverb.
        room = ctx.createConvolver();
        const ir = ctx.createBuffer(2, Math.round(ctx.sampleRate * .9), ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = ir.getChannelData(ch);
          for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * .12)) * (i > ctx.sampleRate * .02 ? 1 : 0);
        }
        room.buffer = ir;
        const wet = ctx.createGain(); wet.gain.value = .2; fx.connect(room); room.connect(wet); wet.connect(limiter);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch { /* Audio is optional. */ }
  }
  function sync() {
    music.muted = !enabled;
    if (enabled && inRound) music.play().catch(() => {}); else music.pause();
  }
  function setEnabled(value) {
    enabled = value;
    if (master) master.gain.setTargetAtTime(value ? 1 : 0, ctx.currentTime, .012);
    if (value && inRound) unlock();
    sync();
  }
  function setLevels(musicValue, fxValue) {
    musicLevel = musicValue; fxLevel = fxValue; applyMusic();
    if (fx) fx.gain.setTargetAtTime(fxLevel, ctx.currentTime, .02);
  }
  function transport(playing, restart = false) {
    inRound = playing;
    if (restart) { music.currentTime = 0; music.playbackRate = 1; duck = 1; applyMusic(); }
    if (playing) unlock();
    sync();
  }
  // Raises the tempo for bosses and last-present panic, and ducks under menus.
  function mood(rate, level = 1) {
    try { music.playbackRate = rate; } catch { /* Some browsers clamp the rate. */ }
    duck = level; applyMusic();
  }
  function listener(x, z, yaw) { ear.x = x; ear.z = z; ear.yaw = yaw; }

  // Every cue gets its own little bus so it can be panned and attenuated by position.
  function bus(at, level = 1, life = 2.6) {
    const gain = ctx.createGain();
    let tail = gain, volume = level;
    if (at) {
      const dx = at.x - ear.x, dz = at.z - ear.z, distance = Math.hypot(dx, dz);
      volume *= Math.max(.12, 1 / (1 + distance * distance * .016));
      if (ctx.createStereoPanner && distance > .01) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-.85, Math.min(.85, (dx * -Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / distance));
        gain.connect(pan); tail = pan;
      }
    }
    gain.gain.value = volume; tail.connect(fx);
    setTimeout(() => { try { gain.disconnect(); tail.disconnect(); } catch { /* Already gone. */ } }, life * 1000);
    return gain;
  }
  function voice(out, source, t, attack, duration, level, filter) {
    const env = ctx.createGain(), last = filter || source;
    if (filter) source.connect(filter);
    last.connect(env); env.connect(out);
    env.gain.setValueAtTime(.0001, t); env.gain.exponentialRampToValueAtTime(Math.max(.0002, level), t + attack);
    env.gain.exponentialRampToValueAtTime(.0001, t + duration);
    source.start(t); source.stop(t + duration + .02);
    source.onended = () => { source.disconnect(); if (filter) filter.disconnect(); env.disconnect(); };
  }
  function tone(out, t, hz, end, duration, amp, shape = 'sine', attack = .004) {
    const osc = ctx.createOscillator(); osc.type = shape; osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + duration * .85);
    voice(out, osc, t, attack, duration, amp);
    return osc;
  }
  function grit(out, t, hz, end, duration, amp, q = .86, kind = 'bandpass') {
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true; src.playbackRate.value = .84 + Math.random() * .32;
    const f = ctx.createBiquadFilter(); f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(hz, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, end), t + duration);
    voice(out, src, t, .004, duration, amp, f);
  }
  function bell(out, t, hz, amp, ring = 1) {
    for (const [ratio, d, level] of [[1, .74, 1], [2.39, .51, .37], [3.02, .33, .24], [4.22, .21, .12]])
      tone(out, t, hz * ratio, hz * ratio * .998, d * ring, amp * level);
  }
  // A squeaky toy voice: a vibrato triangle through a vowel-like band.
  function squeak(out, t, hz, end, duration, amp) {
    const osc = ctx.createOscillator(), lfo = ctx.createOscillator(), depth = ctx.createGain();
    osc.type = 'triangle'; osc.frequency.setValueAtTime(hz, t); osc.frequency.exponentialRampToValueAtTime(end, t + duration);
    lfo.frequency.value = 26 + Math.random() * 12; depth.gain.value = hz * .045;
    lfo.connect(depth); depth.connect(osc.frequency); lfo.start(t); lfo.stop(t + duration + .03);
    const formant = ctx.createBiquadFilter(); formant.type = 'bandpass'; formant.frequency.value = 2100; formant.Q.value = 1.1;
    voice(out, osc, t, .008, duration, amp, formant);
  }
  function giggle(out, t, pitch = 1, count = 4) {
    for (let i = 0; i < count; i++) {
      const hz = (1150 + 160 * Math.sin(i * 1.9) + Math.random() * 90) * pitch;
      squeak(out, t + i * .085, hz, hz * 1.22, .065, .34);
    }
  }
  function chord(out, t, notes, duration, amp, shape = 'triangle') {
    for (const hz of notes) { tone(out, t, hz, hz, duration, amp, shape, .02); tone(out, t, hz * 2.005, hz * 2.005, duration * .7, amp * .25, 'sine', .02); }
  }

  const lastCue = {};
  function cue(id, at, n = 0) {
    if (!enabled || !ctx) return;
    const t = ctx.currentTime + .004;
    // The same cue twice inside a few frames only makes it louder, so a five-elf blast builds one voice, not five.
    if (t - lastCue[id] < .02) return;
    lastCue[id] = t;
    switch (id) {
      // Blasters
      case 'peppermint': { const o = bus(null, .8); tone(o, t, 620, 150, .11, .5, 'square'); tone(o, t, 180, 46, .22, .7); grit(o, t, 2600, 420, .13, .7); break; }
      case 'snowburst': { const o = bus(null, .95); tone(o, t, 120, 30, .42, .95); grit(o, t, 1300, 140, .38, 1.25); grit(o, t + .03, 4200, 600, .22, .7); break; }
      case 'jingle': { const o = bus(null, .6); tone(o, t, 240, 70, .1, .5, 'square'); grit(o, t, 3200, 900, .07, .8); bell(o, t, 1568 + Math.random() * 300, .06, .35); break; }
      case 'fireball': { const o = bus(null, 1); tone(o, t, 96, 30, .5, .9); grit(o, t, 400, 2400, .34, 1); grit(o, t + .1, 900, 200, .4, .5, .5, 'lowpass'); break; }
      case 'explosion': { const o = bus(at, 1.3); tone(o, t, 82, 24, .8, 1.2); grit(o, t, 900, 60, .75, 1.5, .4, 'lowpass'); grit(o, t + .04, 3000, 300, .4, .7); for (let i = 0; i < 5; i++) grit(o, t + .15 + i * .07 + Math.random() * .04, 2600 + Math.random() * 2000, 900, .05, .35, 3); break; }
      case 'frostblast': { const o = bus(at, 1.1); grit(o, t, 6000, 900, .6, .8, 2); for (let i = 0; i < 6; i++) bell(o, t + i * .04, 1500 + i * 310, .1, .5); tone(o, t, 90, 40, .4, .6); break; }
      case 'dry': { const o = bus(null, .6); grit(o, t, 3800, 2100, .04, .6, 4); break; }
      case 'reload': { const o = bus(null, .7); grit(o, t, 490, 2600, .16, .7); grit(o, t + .2, 2900, 520, .13, .65); break; }
      case 'latch': { const o = bus(null, .7); grit(o, t, 3500, 650, .09, .68); tone(o, t, 280, 80, .08, .25); break; }
      case 'equip': { const o = bus(null, .9); grit(o, t, 1750, 540, .2, .7); bell(o, t + .08, 523, .2); bell(o, t + .17, 784, .2); break; }
      // Krampus
      case 'step': { const o = bus(null, .34); tone(o, t, 96 + Math.random() * 20, 41, .14, .5); grit(o, t, 640, 160, .12, .5); grit(o, t + .03, 2300, 1150, .05, .16, 3); break; }
      case 'dash': { const o = bus(null, .9); grit(o, t, 300, 3600, .26, 1); tone(o, t, 60, 190, .24, .4, 'sawtooth'); break; }
      case 'butt': { const o = bus(at, 1.1); tone(o, t, 150, 50, .2, 1); grit(o, t, 1200, 200, .16, .9); bell(o, t + .03, 330, .15, .4); break; }
      case 'snowed': { const o = bus(null, 1.1); grit(o, t, 3200, 170, .5, 1.15); tone(o, t, 120, 36, .41, .8); break; }
      case 'warning': { const o = bus(at, .8); tone(o, t, 880, 660, .12, .3, 'square'); tone(o, t + .14, 880, 660, .12, .3, 'square'); break; }
      case 'dodge': { const o = bus(null, 1); bell(o, t, 784, .22); bell(o, t + .09, 1175, .2); bell(o, t + .18, 1568, .18); grit(o, t, 5000, 2400, .3, .3, 3); break; }
      // Elves
      case 'giggle': { const o = bus(at, .7); giggle(o, t, .9 + Math.random() * .35, 3 + Math.floor(Math.random() * 3)); break; }
      case 'yelp': { const o = bus(at, .95); const p = .85 + Math.random() * .4; squeak(o, t, 1500 * p, 520 * p, .2, .6); grit(o, t, 2200, 500, .16, .5); break; }
      case 'pop': { const o = bus(at, 1); tone(o, t, 240, 70, .16, .8); grit(o, t, 1900, 350, .24, .9); grit(o, t + .02, 6000, 2500, .1, .35); break; }
      case 'thud': { const o = bus(at, .8); tone(o, t, 170, 60, .13, .6); grit(o, t, 900, 250, .1, .5); break; }
      case 'taunt': { const o = bus(at, .8); squeak(o, t, 900, 1250, .1, .4); squeak(o, t + .13, 900, 1250, .1, .4); squeak(o, t + .26, 1250, 700, .2, .45); break; }
      case 'vault': { const o = bus(at, .8); grit(o, t, 640, 3400, .3, .5); squeak(o, t, 700, 1500, .25, .3); break; }
      case 'freeze': { const o = bus(at, .8); bell(o, t, 1975, .14, .5); bell(o, t + .05, 2637, .1, .5); grit(o, t, 7000, 3000, .2, .3, 3); break; }
      case 'shatter': { const o = bus(at, 1); for (let i = 0; i < 5; i++) bell(o, t + i * .025, 2100 + Math.random() * 1900, .09, .3); grit(o, t, 5200, 1800, .2, .7, 2); break; }
      case 'bosslaugh': { const o = bus(at, 1.1); for (let i = 0; i < 6; i++) squeak(o, t + i * .12, 520 - i * 22, 400 - i * 16, .1, .6); tone(o, t, 110, 80, .8, .3, 'sawtooth'); break; }
      case 'bosshit': { const o = bus(at, 1.1); squeak(o, t, 700, 300, .22, .7); tone(o, t, 200, 60, .2, .8); grit(o, t, 1500, 300, .2, .8); break; }
      case 'chimney': { const o = bus(at, .8); grit(o, t, 200, 1400, .35, .9, .6); tone(o, t, 140, 320, .3, .25); break; }
      case 'door': { const o = bus(at, .8); tone(o, t, 210, 110, .09, .7); grit(o, t, 1400, 300, .07, .6); break; }
      // Presents and pickups
      case 'grab': { const o = bus(at, 1); tone(o, t, 740, 740, .09, .34, 'square'); tone(o, t + .11, 587, 587, .13, .34, 'square'); break; }
      case 'stolen': { const o = bus(null, 1); for (const [i, hz] of [392, 370, 349, 262].entries()) { tone(o, t + i * .16, hz, hz * .97, i === 3 ? .5 : .15, .34, 'sawtooth'); tone(o, t + i * .16, hz / 2, hz / 2, i === 3 ? .5 : .15, .3); } break; }
      case 'returned': { const o = bus(null, .9); for (const [i, hz] of [659, 784, 988, 1319].entries()) bell(o, t + i * .06, hz, .16, .6); break; }
      case 'powerup': { const o = bus(null, 1); for (const [i, hz] of [523, 659, 784, 1047, 1319].entries()) tone(o, t + i * .05, hz, hz, .14, .28, 'square'); bell(o, t + .25, 1568, .16); break; }
      case 'bellblast': { const o = bus(null, 1.2); bell(o, t, 196, .5, 2.2); bell(o, t, 392, .3, 2); grit(o, t, 200, 3000, .5, .6); break; }
      case 'bark': { const o = bus(at, .9); for (const gap of [0, .23]) { tone(o, t + gap, 325, 118, .14, .35, 'sawtooth'); grit(o, t + gap, 950, 460, .16, .55); } break; }
      case 'tree': { const o = bus(at, 1); grit(o, t, 480, 2100, .56, .82); bell(o, t + .12, 392, .2); bell(o, t + .32, 349, .17); bell(o, t + .55, 261, .19); break; }
      case 'sprinkler': { const o = bus(at, .9); bell(o, t, 1046, .18); grit(o, t + .1, 3900, 1400, .65, .55); break; }
      case 'toot': { const o = bus(at, .9); tone(o, t, 698, 698, .3, .3, 'square'); tone(o, t, 880, 880, .3, .25, 'square'); tone(o, t + .34, 698, 698, .18, .3, 'square'); tone(o, t + .34, 880, 880, .18, .25, 'square'); break; }
      // Score feedback. `n` walks up a pentatonic ladder with the combo.
      case 'tag': { const o = bus(null, .85); const hz = scale[Math.min(scale.length - 1, n)]; bell(o, t, hz, .2, .6); tone(o, t, hz * 2, hz * 2, .08, .08, 'square'); break; }
      case 'multi': { const o = bus(null, 1); for (let i = 0; i < 3; i++) bell(o, t + i * .05, scale[Math.min(scale.length - 1, n + i * 2)], .18, .7); break; }
      case 'hit': { const o = bus(at, .8); grit(o, t, 1900, 350, .12, .7); tone(o, t, 260, 110, .1, .5); break; }
      case 'combobreak': { const o = bus(null, .5); tone(o, t, 330, 160, .25, .3, 'triangle'); break; }
      case 'rampage': { const o = bus(null, 1.1); grit(o, t, 300, 4200, .45, .5); for (const [i, hz] of [392, 523, 659, 784, 1047].entries()) tone(o, t + i * .055, hz, hz * 1.01, .2, .26, 'sawtooth'); chord(o, t + .3, [523, 784, 1047], .6, .1, 'sawtooth'); break; }
      case 'gold': { const o = bus(at, 1); for (let i = 0; i < 7; i++) bell(o, t + i * .07, 1568 + (i % 3) * 262 + i * 40, .09, .5); break; }
      case 'jackpot': { const o = bus(null, 1.1); for (const [i, hz] of [784, 988, 1175, 1568, 1976, 2349].entries()) bell(o, t + i * .06, hz, .2, .7); chord(o, t + .36, [784, 988, 1175, 1568], .7, .09); break; }
      case 'clutch': { const o = bus(null, 1); tone(o, t, 196, 392, .16, .4, 'sawtooth'); bell(o, t + .12, 784, .24); bell(o, t + .2, 1175, .26); break; }
      case 'lightsout': { const o = bus(null, 1); tone(o, t, 440, 55, .9, .5, 'sawtooth'); grit(o, t, 2400, 120, .9, .5, .7, 'lowpass'); tone(o, t + .85, 62, 58, .5, .6); break; }
      case 'bounty': { const o = bus(null, 1); chord(o, t, [523, 659, 784], .25, .13); chord(o, t + .16, [659, 784, 1047], .5, .13); break; }
      // Flow
      case 'click': { const o = bus(null, .6); tone(o, t, 900, 600, .05, .3, 'square'); break; }
      case 'tick': { const o = bus(null, .7); tone(o, t, 1320, 1320, .06, .3, 'square'); break; }
      case 'start': { const o = bus(null, 1); tone(o, t, 78, 51, .51, .5); grit(o, t + .03, 870, 225, .32, .5); chord(o, t + .1, [392, 494, 587], .3, .1, 'sawtooth'); break; }
      case 'wave': { const o = bus(null, 1); chord(o, t, [392, 494, 587], .16, .1, 'sawtooth'); chord(o, t + .18, [392, 494, 587], .16, .1, 'sawtooth'); chord(o, t + .36, [523, 659, 784], .6, .12, 'sawtooth'); for (let i = 0; i < 6; i++) grit(o, t + i * .09, 7000, 5000, .05, .2, 4); break; }
      case 'clear': { const o = bus(null, 1); for (const [i, hz] of [523, 659, 784, 1047].entries()) bell(o, t + i * .11, hz, .22); chord(o, t + .44, [523, 659, 784, 1047], .9, .08); break; }
      case 'perk': { const o = bus(null, 1); bell(o, t, 784, .2); bell(o, t + .08, 988, .2); bell(o, t + .16, 1319, .22); grit(o, t, 6000, 3000, .3, .2, 3); break; }
      case 'bosswarn': { const o = bus(null, 1.1); for (const gap of [0, .5, 1]) { tone(o, t + gap, 110, 104, .4, .5, 'sawtooth'); tone(o, t + gap, 55, 52, .4, .6); } break; }
      case 'bossdown': { const o = bus(null, 1.2); tone(o, t, 120, 30, 1.2, 1); grit(o, t, 2000, 80, 1, 1.2, .5, 'lowpass'); for (const [i, hz] of [523, 659, 784, 1047, 1319, 1568].entries()) bell(o, t + .2 + i * .09, hz, .2); break; }
      case 'heartbeat': { const o = bus(null, .9); tone(o, t, 70, 44, .16, .9); tone(o, t + .2, 62, 40, .2, .7); break; }
      case 'win': { const o = bus(null, 1); bell(o, t, 293.66, .34); bell(o, t + .21, 349.23, .26); bell(o, t + .46, 440, .3); chord(o, t + .7, [587, 740, 880], 1.1, .09); break; }
      case 'loss': { const o = bus(null, 1); bell(o, t, 174.61, .3, 1.6); bell(o, t + .35, 146.83, .32, 1.8); tone(o, t + .7, 98, 60, 1.2, .5, 'sawtooth'); break; }
      case 'best': { const o = bus(null, 1); for (const [i, hz] of [523, 659, 784, 1047, 784, 1047, 1319, 1568].entries()) bell(o, t + i * .09, hz, .18, .7); break; }
    }
  }
  // Hearth ambience: random pops panned toward the fireplace.
  function ambience(dt, hearth) {
    if (!enabled || !ctx || !inRound) return;
    crackle -= dt;
    if (crackle > 0) return;
    crackle = .05 + Math.random() * .22;
    const o = bus(hearth, .32, .6), t = ctx.currentTime + .004;
    grit(o, t, 1500 + Math.random() * 3800, 700, .02 + Math.random() * .04, .5 + Math.random() * .5, 5);
    if (Math.random() < .12) grit(o, t, 240, 120, .3, .22, .5, 'lowpass');
  }
  return {unlock, setEnabled, setLevels, transport, mood, listener, cue, ambience};
}
