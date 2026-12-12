(() => {
  'use strict';
  const elements = {}, $ = id => elements[id] || (elements[id] = document.getElementById(id));
  const T = window.THREE, R = window.KrampusRules;
  const arena = $('arena'), host = $('gamehost'), dialog = $('dialog'), hudEl = $('hud');
  const touchDevice = matchMedia('(any-pointer:coarse)'), reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const playtest = new URLSearchParams(location.search).has('playtest');
  const clamp = T.MathUtils.clamp, damp = T.MathUtils.damp;

  // ---------- Saved settings and records ----------
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem('krampus2-' + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem('krampus2-' + key, JSON.stringify(value)); } catch { /* Private mode. */ } }
  };
  const settings = Object.assign({sound: true, music: .6, sfx: .85, sensitivity: 1, invertY: false, quality: 'auto', autofire: true, magnet: true, vibrate: true, shake: true, difficulty: 'classic'}, store.get('settings', {}));
  if (!R.DIFFICULTY[settings.difficulty]) settings.difficulty = 'classic';
  const saveSettings = () => store.set('settings', settings);
  const audio = createArcadeAudio($('score-music'));
  // Every sound goes through here, so a phone can also feel the big moments.
  const haptics = {hit: 6, bosshit: 8, pop: 14, butt: 22, dash: 9, grab: 18, stolen: [45, 35, 45], snowed: 70, explosion: 26, frostblast: 24, powerup: 16, equip: 16,
    bossdown: [40, 40, 90], clutch: [12, 25, 12], rampage: [18, 30, 18, 30, 40], jackpot: [20, 30, 20, 30, 20], loss: [90, 60, 180]};
  let buzzAt = 0;
  function cue(id, at, extra) {
    audio.cue(id, at, extra);
    const pattern = haptics[id];
    if (!pattern || !settings.vibrate || !touchDevice.matches || bot || !navigator.vibrate) return;
    const now = performance.now();
    if (typeof pattern === 'number' && pattern < 20 && now - buzzAt < 70) return;
    buzzAt = now;
    try { navigator.vibrate(pattern); } catch { /* Vibration is a nicety. */ }
  }
  audio.setLevels(settings.music, settings.sfx);

  const blasters = {
    peppermint: {name: 'Peppermint blaster', range: 26, speed: 36, delay: .2, pellets: [0], color: 0xff8a8a, core: 0xff5a3a},
    snowburst: {name: 'Snowburst', range: 13, speed: 30, delay: .5, pellets: [-.14, -.07, 0, .07, .14], color: 0x8fdcff, core: 0x4fc4ff, ammo: 14},
    jingle: {name: 'Jingle repeater', range: 28, speed: 44, delay: .085, pellets: [0], jitter: .016, color: 0xffcf5a, core: 0xffc23c, ammo: 70},
    fireball: {name: 'Yule Log launcher', range: 30, speed: 21, delay: .7, pellets: [0], color: 0xff7a2a, core: 0xff6a1a, ammo: 6, blast: 2.7}
  };
  const order = ['peppermint', 'snowburst', 'jingle', 'fireball'];
  const buffInfo = {cocoa: {icon: '☕', label: 'Cocoa rush', time: 8}, double: {icon: '⭐', label: 'Double points', time: 10}};
  const powerKinds = [['cocoa', '☕', 0xffa25a], ['double', '⭐', 0xffd94a], ['frost', '❄', 0x7fe8ff], ['bell', '🔔', 0xffc23c]];

  // ---------- Run state ----------
  let world = null, nav, presents, squad, snowballs, fx;
  let mode = 'menu', gameMode = store.get('mode', 'heist'), runFrame = 0, lastFrame = 0, dialogExit = null;
  let elapsed = 0, clock = 0, remaining = 0, endTimer = 0, endReason = '';
  let yaw = Math.PI, pitch = 0, trauma = 0, hitStop = 0, slowmo = 0, introTime = 0, camPull = 1, kick = 0;
  let weapon = 'peppermint', ammo = {}, mag = 8, reloadTime = 0, cooldown = 0, frostReady = false;
  let dashTime = 0, dashCooldown = 0, snowedTime = 0, footDistance = 0, puffTime = 0, sightFlash = 0;
  let score = 0, combo = 0, comboEnds = 0, tagsSinceFrost = 0, killsSinceDrop = 0;
  let wave = 0, spec = null, queue = [], phase = 'idle', phaseTime = 0, spawnTimer = 0, waveLost = 0, blitzSpawnTimer = 0;
  let stats = R.baseStats(), owned = {}, bounties = [], run = null, rng = Math.random, perkChoices = [];
  let feedbackTime = 0, noticeTime = 0, bannerTime = 0, calloutTime = 0, heartbeat = 0, treeSnowAt = Infinity, treePaid = false;
  let mouseHeld = false, locked = false, expectUnlock = false, bot = null, hintsShown = {};
  let governor = null, qualityLevel = 'high', fireBuffer = 0, dashBuffer = 0, toppingUp = false, viewW = 1, viewH = 1;
  // Per-run tuning and the current wave's twist.
  let tune = R.DIFFICULTY.classic, tuneId = 'classic', mutator = null, lastMutator = '', congaExit = null, waveWorth = 1;
  let goldPending = 0, goldTrigger = 0, goldTimer = 0, blitzGold = 0, darkness = 0, rampaging = false;
  const gamepad = {x: 0, y: 0, fire: false, used: -1e9, held: {}, last: 0, running: false};
  const padAiming = () => performance.now() - gamepad.used < 4000;
  const keys = new Set(), shots = [], powerups = [], buffs = {cocoa: 0, double: 0};
  let magnetTarget = null, steerTo = null, perksOpened = 0;
  let arrowTime = 0;
  // The aim magnet is for thumbs: a touch laptop played with a mouse or keys does without it.
  let thumbs = touchDevice.matches && !matchMedia('(pointer:fine)').matches;
  const magnetAt = new T.Vector3(), sight = new T.Vector2(0, 0), sightRay = new T.Raycaster(), velocity = new T.Vector3(), dashDir = new T.Vector3();
  const v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), muzzleAt = new T.Vector3();
  const flash = [1, 1, 1, 0], dashStruck = new Set();

  // ---------- Dialogs and menus ----------
  function closeDialog() { dialogExit = null; if (dialog.open) dialog.close(); }
  function showDialog(title, body, actions, onEscape, tag = '') {
    closeDialog(); releasePointer();
    $('dialog-title').textContent = title; $('dialog-body').innerHTML = body; $('dialog-tag').textContent = tag || 'Krampus Protocol';
    const buttons = dialog.querySelector('.dialog-actions'); buttons.replaceChildren();
    actions.forEach(([label, action], i) => {
      const btn = document.createElement('button'); btn.className = i ? 'secondary' : 'primary'; btn.textContent = label;
      btn.onclick = () => { audio.unlock(); cue('click'); action(btn); }; buttons.append(btn);
    });
    dialogExit = onEscape || actions[0][1]; dialogOpened = performance.now(); dialog.showModal();
  }
  let dialogOpened = 0;
  dialog.addEventListener('cancel', e => { e.preventDefault(); if (dialogExit && performance.now() - dialogOpened > 250) dialogExit(); });
  function setSound(value) {
    settings.sound = value; audio.setEnabled(value); $('sound-label').textContent = value ? 'Sound on' : 'Sound off';
    $('sound-icon').setAttribute('href', value ? '#volume' : '#muted'); $('sound').setAttribute('aria-pressed', String(value)); saveSettings();
  }
  setSound(settings.sound);
  $('sound').onclick = () => { setSound(!settings.sound); audio.unlock(); cue('click'); };
  const fullButton = $('fullscreen');
  fullButton.onclick = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { showDialog('Fullscreen unavailable', '<p>Use your browser’s fullscreen command to expand the arena.</p>', [['Back', closeDialog]], closeDialog); }
  };
  document.addEventListener('fullscreenchange', () => fullButton.setAttribute('aria-pressed', String(!!document.fullscreenElement)));
  function backAction() { return mode === 'paused' ? pauseMenu : closeDialog; }
  function howToPlay() {
    const back = backAction();
    const goal = '<p><b>Elves sneak in through the chimney and the little doors, grab a present and run for the exit.</b> Tag them to make them drop it, then drive over the dropped present to send it home. Lose every present and Christmas is cancelled.</p>';
    const tips = '<ul class="tips"><li><b>Combo:</b> quick tags build a multiplier up to ×8.</li><li><b>Snowballs:</b> leave the orange ring, or dash out at the last moment for a frost blast.</li><li><b>Dash</b> through elves to headbutt them.</li><li><b>Pads</b> hand out the Snowburst, Jingle repeater and Yule Log launcher.</li><li><b>Combos</b> carry between waves. At ×5 you go on a rampage.</li><li><b>Golden elves</b> steal nothing but pay a jackpot if you catch one.</li></ul>';
    if (touchDevice.matches) {
      showDialog('How to play', goal + '<p>Put your left thumb down anywhere in the lower left to move: the stick appears under it. Drag the right side to aim. The sight locks on to an elf near it and auto-fire shoots for you, or tap an elf to shoot it straight away. Tap an arrow at the screen edge to swing round to that thief. Hold FIRE to shoot anything else.</p>' + tips, [['Got it', back]], back);
      return;
    }
    showDialog('How to play', goal + '<dl><div><dt>Move</dt><dd><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></dd></div><div><dt>Aim</dt><dd><kbd>Mouse</kbd> or <kbd>← ↑ ↓ →</kbd></dd></div><div><dt>Face a thief</dt><dd><kbd>C</kbd></dd></div><div><dt>Fire</dt><dd><kbd>Click</kbd> or <kbd>Space</kbd></dd></div><div><dt>Dash / headbutt</dt><dd><kbd>Shift</kbd> or <kbd>Right click</kbd></dd></div><div><dt>Switch blaster</dt><dd><kbd>Q</kbd> <kbd>E</kbd> <kbd>1–4</kbd> <kbd>Wheel</kbd></dd></div><div><dt>Reload / pause</dt><dd><kbd>R</kbd> / <kbd>Esc</kbd></dd></div><div><dt>Gamepad</dt><dd><kbd>Sticks</kbd> <kbd>RT</kbd> fire <kbd>A</kbd> dash</dd></div></dl>' + tips, [['Got it', back]], back);
  }
  $('controls').onclick = howToPlay;
  function openSettings() {
    const back = backAction();
    const slider = (id, label, min, max, step, value) => '<label class="setting"><span>' + label + '</span><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '"></label>';
    const check = (id, label, value) => '<label class="setting"><span>' + label + '</span><input type="checkbox" id="' + id + '"' + (value ? ' checked' : '') + '></label>';
    const options = ['auto', 'high', 'medium', 'low'].map(q => '<option value="' + q + '"' + (settings.quality === q ? ' selected' : '') + '>' + q[0].toUpperCase() + q.slice(1) + '</option>').join('');
    showDialog('Settings', check('set-sound', 'Sound', settings.sound) + slider('set-music', 'Music', 0, 1, .05, settings.music) + slider('set-sfx', 'Effects', 0, 1, .05, settings.sfx) + slider('set-sens', 'Aim sensitivity', .3, 2.5, .05, settings.sensitivity) +
      check('set-invert', 'Invert vertical aim', settings.invertY) + check('set-auto', 'Touch auto-fire', settings.autofire) + check('set-magnet', 'Touch aim magnet', settings.magnet) + check('set-vibrate', 'Touch vibration', settings.vibrate) + check('set-shake', 'Screen shake', settings.shake) +
      '<label class="setting"><span>Graphics</span><select id="set-quality">' + options + '</select></label>', [['Done', back]], back);
    const bind = (id, apply) => { $(id).oninput = $(id).onchange = e => { apply(e.target); saveSettings(); }; };
    bind('set-sound', el => { setSound(el.checked); audio.unlock(); });
    bind('set-music', el => { settings.music = Number(el.value); audio.setLevels(settings.music, settings.sfx); });
    bind('set-sfx', el => { settings.sfx = Number(el.value); audio.setLevels(settings.music, settings.sfx); audio.unlock(); cue('tick'); });
    bind('set-sens', el => { settings.sensitivity = Number(el.value); });
    bind('set-invert', el => { settings.invertY = el.checked; });
    bind('set-auto', el => { settings.autofire = el.checked; });
    bind('set-magnet', el => { settings.magnet = el.checked; });
    bind('set-vibrate', el => { settings.vibrate = el.checked; if (el.checked && navigator.vibrate) navigator.vibrate(20); });
    bind('set-shake', el => { settings.shake = el.checked; });
    bind('set-quality', el => { settings.quality = el.value; applyQuality(); });
  }
  $('settings').onclick = openSettings;
  function applyQuality() {
    if (!world) return;
    qualityLevel = settings.quality === 'auto' ? (touchDevice.matches ? 'medium' : 'high') : settings.quality;
    world.setResolution(1); world.setQuality(qualityLevel);
    governor = settings.quality === 'auto' ? R.createGovernor(qualityLevel) : null;
  }
  function refreshMenu() {
    for (const button of document.querySelectorAll('.mode')) {
      const selected = button.dataset.mode === gameMode;
      button.classList.toggle('selected', selected); button.setAttribute('aria-checked', String(selected));
      const best = (store.get('scores', {})[button.dataset.mode] || [])[0];
      button.querySelector('em').textContent = best ? 'Best ' + best.score.toLocaleString() + (best.wave ? ' · Wave ' + best.wave : '') : 'No record yet';
    }
    $('intel-mode').textContent = gameMode === 'blitz' ? 'Jingle Blitz' : 'Heist Night';
    const level = R.DIFFICULTY[settings.difficulty];
    $('difficulty-label').textContent = level.label; $('difficulty').title = level.text; $('difficulty').dataset.level = settings.difficulty;
    $('intel-tags').textContent = (store.get('life', {tags: 0}).tags || 0).toLocaleString() + ' elves';
  }
  for (const button of document.querySelectorAll('.mode')) button.onclick = () => { gameMode = button.dataset.mode; store.set('mode', gameMode); audio.unlock(); cue('click'); refreshMenu(); };
  $('difficulty').onclick = () => {
    const ids = Object.keys(R.DIFFICULTY);
    settings.difficulty = ids[(ids.indexOf(settings.difficulty) + 1) % ids.length]; saveSettings();
    audio.unlock(); cue('click'); refreshMenu();
  };
  refreshMenu();

  // ---------- Heads-up display ----------
  const shown = {};
  function display(id, value) { if (shown[id] === value) return; shown[id] = value; $(id).textContent = value; }
  function note(message, duration = 1.6, priority = false) {
    if (noticeTime > 0 && !priority) return;
    if (priority) noticeTime = duration;
    $('feedback').textContent = message; feedbackTime = duration;
  }
  function hint(id, message, duration = 4.5) { if (hintsShown[id]) return; hintsShown[id] = true; note(message, duration, true); }
  function banner(title, sub = '', duration = 2.2, kind = '') {
    const el = $('banner'); $('banner-title').textContent = title; $('banner-sub').textContent = sub;
    el.className = 'show ' + kind; void el.offsetWidth; el.classList.add('animate'); bannerTime = duration;
  }
  function callout(text, kind = '') {
    // Swapping between two identical animations restarts it without forcing a layout mid-frame.
    const el = $('callout'); el.textContent = text; el.className = kind + ((calloutFlip = !calloutFlip) ? ' pop' : ' pop2'); calloutTime = 1.1;
  }
  const popupPool = Array.from({length: 14}, () => { const el = document.createElement('span'); $('popups').append(el); return el; });
  let popupCursor = 0, calloutFlip = false;
  const recentPopups = [];
  function popup(at, text, kind = '') {
    v1.copy(at).project(world.camera);
    if (v1.z > 1 || Math.abs(v1.x) > 1.1 || Math.abs(v1.y) > 1.1) return;
    const el = popupPool[popupCursor++ % popupPool.length], now = performance.now(), x = (v1.x + 1) * 50;
    let y = (1 - v1.y) * 50;
    // Stack a popup above any recent one it would land on, so a multi-tag stays readable.
    while (recentPopups.length && now - recentPopups[0].t > 650) recentPopups.shift();
    for (const other of recentPopups) if (Math.abs(other.x - x) < 10 && Math.abs(other.y - y) < 5) y = other.y - 5.5;
    recentPopups.push({x, y, t: now});
    el.textContent = text; el.style.left = x + '%'; el.style.top = y + '%';
    el.className = kind + ((el.flip = !el.flip) ? ' rise' : ' rise2');
  }
  const markerPool = Array.from({length: 10}, () => { const el = document.createElement('span'); el.hidden = true; $('markers').append(el); return el; });
  const edgePins = [];
  function placeMarker(el, at, lift, kind, text) {
    v1.copy(at); v1.y += lift; v2.copy(v1).applyMatrix4(world.camera.matrixWorldInverse); v1.project(world.camera);
    let x = v1.x, y = v1.y;
    const edge = v2.z > 0 || Math.abs(x) > .93 || Math.abs(y) > .86;
    if (edge) {
      const a = Math.atan2(v2.z > 0 ? -Math.abs(v2.y) - .35 * v2.z : v2.y, v2.x), ex = Math.cos(a), ey = Math.sin(a);
      const k = Math.min(.9 / Math.max(.001, Math.abs(ex)), .8 / Math.max(.001, Math.abs(ey)));
      x = ex * k; y = ey * k;
      // On a phone the arrows stay in the upper half, clear of the thumb controls, so they can be tapped.
      if (touchDevice.matches) y = Math.max(y, .1);
      el.style.setProperty('--turn', (Math.PI / 2 - a) + 'rad');
    }
    const cls = kind + (edge ? ' edge' : '');
    el.at = at;
    if (el.hidden) el.hidden = false;
    if (el.cls !== cls) el.className = el.cls = cls;
    if (el.label !== text) el.textContent = el.label = text;
    // Positioned with a transform so a screen full of markers never triggers layout.
    let px = (x + 1) * .5 * viewW, py = (1 - y) * .5 * viewH;
    if (edge) {
      // Keep adjacent arrows individually tappable, with the most urgent one at the edge.
      const gap = touchDevice.matches ? 54 : 40;
      px = clamp(px, 28, viewW - 28);
      py = clamp(py, 32, viewH - 68);
      const side = Math.abs(x) > .88, step = (side ? x : -y) > 0 ? -gap : gap;
      while (edgePins.some(pin => Math.abs(pin.px - px) < gap - 1 && Math.abs(pin.py - py) < gap - 1)) {
        if (side) px += step; else py += step;
        if (Math.abs(side ? px - viewW / 2 : py - viewH / 2) < gap || px < 22 || py < 22 || px > viewW - 22 || py > viewH - 22) {
          el.hidden = true;
          return;
        }
      }
      el.px = px; el.py = py; edgePins.push(el);
    }
    el.style.translate = px.toFixed(1) + 'px ' + py.toFixed(1) + 'px';
  }
  function drawMarkers() {
    edgePins.length = 0;
    const priority = R.priorityElf(squad.active, world.robot.position);
    let used = 0;
    const next = () => markerPool[used++];
    function markElf(e) {
      if (e.carrying) placeMarker(next(), e.center, 1.12, 'thief', '!');
      else if (e.state === 'grab') {
        const marker = next();
        placeMarker(marker, e.center, .94, 'grabbing', '!');
        marker.style.setProperty('--grab', clamp(e.t / (e.def.grab * squadContext.grab), 0, 1).toFixed(2));
      } else if (e.isBoss) placeMarker(next(), e.center, 1.2, 'boss', '♛');
      else if (e.type === 'gold') placeMarker(next(), e.center, 1.05, 'gold', '★');
      else if (e === priority) placeMarker(next(), e.center, .96, 'incoming', '⌄');
    }
    if (priority) markElf(priority);
    for (const e of squad.active) {
      if (used >= markerPool.length) break;
      if (e !== priority && e.state !== 'pop') markElf(e);
    }
    for (const p of presents.list) if (p.state === 'dropped' && used < markerPool.length) placeMarker(next(), p.group.position, 1.1, 'gift', '◆');
    if (world.dog.available && used < markerPool.length) placeMarker(next(), world.dog.parcel.position, .9, 'gift', '✚');
    for (; used < markerPool.length; used++) if (!markerPool[used].hidden) markerPool[used].hidden = true;
  }
  new ResizeObserver(entries => { const box = entries[0].contentRect; viewW = box.width || 1; viewH = box.height || 1; }).observe(host);
  const radar = $('radar'), rc = radar.getContext('2d');
  function drawRadar() {
    const size = radar.width, half = size / 2, reach = 19, k = half / reach, p = world.robot.position;
    const fx_ = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx_;
    const map = (x, z) => { const dx = x - p.x, dz = z - p.z; return [half + (dx * rx + dz * rz) * k, half - (dx * fx_ + dz * fz) * k]; };
    const pin = (x, z) => { const [mx, my] = map(x, z), dx = mx - half, dy = my - half, d = Math.hypot(dx, dy), limit = half - 5; return d > limit ? [half + dx / d * limit, half + dy / d * limit] : [mx, my]; };
    rc.clearRect(0, 0, size, size);
    rc.save(); rc.beginPath(); rc.arc(half, half, half - 1, 0, Math.PI * 2); rc.clip();
    rc.fillStyle = 'rgba(12,20,26,.78)'; rc.fillRect(0, 0, size, size);
    const b = world.bounds;
    rc.beginPath(); [[-b.x, -b.z], [b.x, -b.z], [b.x, b.z], [-b.x, b.z]].forEach(([x, z], i) => { const [mx, my] = map(x, z); if (i) rc.lineTo(mx, my); else rc.moveTo(mx, my); });
    rc.closePath(); rc.fillStyle = 'rgba(70,52,40,.5)'; rc.fill(); rc.strokeStyle = '#b9a98a'; rc.lineWidth = 1.5; rc.stroke();
    // Show the actual horizontal field of view, including portrait and dash FOV.
    const halfFov = Math.atan(world.camera.aspect * Math.tan(world.camera.fov * Math.PI / 360));
    rc.beginPath(); rc.moveTo(half, half);
    rc.arc(half, half, half, -Math.PI / 2 - halfFov, -Math.PI / 2 + halfFov);
    rc.closePath(); rc.fillStyle = 'rgba(255,224,163,.13)'; rc.fill();
    rc.strokeStyle = 'rgba(255,224,163,.36)'; rc.lineWidth = 1; rc.stroke();
    for (const e of squad.active) {
      if (!e.carrying) continue;
      const [x, y] = pin(e.x, e.z), [tx, ty] = pin(e.exit.inside.x, e.exit.inside.z);
      rc.beginPath(); rc.moveTo(x, y); rc.lineTo(tx, ty);
      rc.strokeStyle = '#ff8461'; rc.lineWidth = 2; rc.setLineDash([4, 4]); rc.stroke(); rc.setLineDash([]);
    }
    rc.fillStyle = '#2f8a4c'; { const [mx, my] = map(-8, -6.2); rc.beginPath(); rc.arc(mx, my, 6, 0, Math.PI * 2); rc.fill(); }
    rc.fillStyle = '#ff8a3a'; { const [mx, my] = map(.6, -10.6); rc.fillRect(mx - 4, my - 2, 8, 4); }
    for (const exit of world.exits) { const [mx, my] = map(exit.inside.x, exit.inside.z); rc.fillStyle = '#e9d9b0'; rc.fillRect(mx - 2, my - 2, 4, 4); }
    for (const pad of world.pickups) if (pad.base.visible) { const [mx, my] = pin(pad.x, pad.z); rc.strokeStyle = '#fff'; rc.lineWidth = 1.5; rc.strokeRect(mx - 2.5, my - 2.5, 5, 5); }
    for (const pw of powerups) { const [mx, my] = pin(pw.sprite.position.x, pw.sprite.position.z); rc.fillStyle = '#ffe14a'; rc.beginPath(); rc.arc(mx, my, 2.5, 0, Math.PI * 2); rc.fill(); }
    for (const pr of presents.list) {
      if (pr.state === 'stolen' || pr.state === 'carried') continue;
      const [mx, my] = pin(pr.group.position.x, pr.group.position.z);
      rc.fillStyle = pr.state === 'dropped' ? (Math.sin(clock * 9) > 0 ? '#7dffb0' : '#2fae6a') : '#d7c08a';
      rc.fillRect(mx - 2, my - 2, pr.state === 'dropped' ? 5 : 3.5, pr.state === 'dropped' ? 5 : 3.5);
    }
    const tones = {thief: '#ff5548', scout: '#57e06f', frost: '#5cb6ff', brute: '#c07cf2', boss: '#ffd24a', gold: '#ffe14a'};
    for (const e of squad.active) {
      if (e.state === 'pop') continue;
      const [mx, my] = pin(e.x, e.z);
      rc.fillStyle = tones[e.type]; rc.beginPath(); rc.arc(mx, my, e.isBoss ? 5 : e.type === 'brute' || e.type === 'gold' ? 4 : 3, 0, Math.PI * 2); rc.fill();
      if (e.type === 'gold') { rc.strokeStyle = '#fff'; rc.lineWidth = 1.5; rc.stroke(); }
      if (e.carrying) { rc.strokeStyle = Math.sin(clock * 12) > 0 ? '#fff' : '#ff5548'; rc.lineWidth = 2; rc.beginPath(); rc.arc(mx, my, 6, 0, Math.PI * 2); rc.stroke(); }
    }
    rc.restore();
    rc.fillStyle = '#fff'; rc.beginPath(); rc.moveTo(half, half - 6); rc.lineTo(half + 4.5, half + 5); rc.lineTo(half, half + 2.5); rc.lineTo(half - 4.5, half + 5); rc.closePath(); rc.fill();
    rc.strokeStyle = '#d9cdb1'; rc.lineWidth = 1.5; rc.beginPath(); rc.arc(half, half, half - 1, 0, Math.PI * 2); rc.stroke();
  }
  const giftIcons = [];
  function buildGiftIcons() {
    $('gifts').replaceChildren(); giftIcons.length = 0;
    for (let i = 0; i < presents.list.length; i++) { const el = document.createElement('i'); $('gifts').append(el); giftIcons.push(el); }
  }
  function renderBounties() {
    $('bounties').replaceChildren(...bounties.map(b => {
      const li = document.createElement('li'), have = Math.min(b.goal, run[b.stat] || 0);
      li.className = b.done ? 'done' : ''; li.textContent = (b.done ? '✔ ' : '') + b.text + (b.goal > 1 && !b.done ? ' · ' + have + '/' + b.goal : '');
      return li;
    }));
  }
  function hud() {
    if (shown.score !== score) { shown.score = score; display('points', score.toLocaleString()); }
    const mult = R.comboMultiplier(combo) * (buffs.double > 0 ? 2 : 1), left = comboEnds - elapsed, comboEl = $('combo');
    const showCombo = combo > 0 && left > 0;
    if (comboEl.hidden === showCombo) comboEl.hidden = !showCombo;
    if (showCombo) {
      display('chain-label', '×' + mult); display('chain-count', combo + ' tag' + (combo > 1 ? 's' : ''));
      $('chain-time').style.transform = 'scaleX(' + clamp(left / comboSpan(), 0, 1) + ')';
      const tier = String(Math.min(4, Math.floor(mult / 2)));
      if (shown.tier !== tier) comboEl.dataset.tier = shown.tier = tier;
    }
    if (gameMode === 'blitz') {
      const sec = Math.max(0, Math.ceil(remaining));
      display('wave-label', 'TIME'); display('wave-count', String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'));
      $('wavebox').classList.toggle('urgent', sec <= 10);
    } else {
      display('wave-label', 'WAVE ' + wave);
      display('wave-count', phase === 'wave' ? (queue.length + squad.count) + ' left' : phase === 'cleared' ? 'clear' : 'ready');
    }
    presents.list.forEach((p, i) => { const cls = p.state === 'stolen' ? 'gone' : p.state === 'carried' ? 'taken' : p.state === 'dropped' ? 'loose' : ''; if (giftIcons[i].className !== cls) giftIcons[i].className = cls; });
    const b = squad.boss;
    const bossShown = b.alive && b.state !== 'pop', bossHp = b.alive ? clamp(b.hp / b.maxHp, 0, 1) : 0;
    if (shown.boss !== bossShown) $('boss').hidden = !(shown.boss = bossShown);
    if (b.alive && shown.bossHp !== bossHp) { shown.bossHp = bossHp; $('boss-bar').style.transform = 'scaleX(' + bossHp + ')'; }
    const def = blasters[weapon];
    display('weapon-name', frostReady ? 'Frost blast ready' : def.name);
    display('ammo', weapon === 'peppermint' ? (reloadTime > 0 ? '···' : buffs.cocoa > 0 ? '∞' : mag + ' / ' + stats.mag) : String(ammo[weapon] || 0));
    $('weapon-switch').classList.toggle('charged', frostReady);
    let carried = 0;
    for (const id in ammo) if (ammo[id] > 0) carried++;
    $('weapon-switch').disabled = !carried;
    $('dash').disabled = dashCooldown > 0;
    display('dash-state', dashCooldown > 0 ? dashCooldown.toFixed(1) + 's' : (touchDevice.matches ? 'Ready' : 'Shift'));
    // The touch dash button drains and refills like a clock face.
    const dashLeft = dashCooldown > 0 ? Math.ceil(dashCooldown / (1.5 * stats.dash) * 24) / 24 : 0;
    if (shown.dashLeft !== dashLeft) { shown.dashLeft = dashLeft; const button = $('dash'); button.style.setProperty('--cd', dashLeft); button.classList.toggle('cooling', dashLeft > 0); }
    let buffText = '';
    for (const id in buffs) if (buffs[id] > 0) buffText += buffInfo[id].icon + ' ' + Math.ceil(buffs[id]) + 's  ';
    display('buffs', buffText.trim());
    const sightEl = $('sight');
    if (shown.sightX !== sight.x || shown.sightY !== sight.y) { shown.sightX = sight.x; shown.sightY = sight.y; sightEl.style.left = (sight.x + 1) * 50 + '%'; sightEl.style.top = (1 - sight.y) * 50 + '%'; }
    sightEl.classList.toggle('tagged', sightFlash > 0); sightEl.classList.toggle('locked', !!magnetTarget); sightEl.classList.toggle('firing', kick > .25); sightEl.classList.toggle('reloading', reloadTime > 0);
    hudEl.classList.toggle('snowed', snowedTime > 0); hudEl.classList.toggle('danger', !!snowballs.threatens(world.robot.position, .1));
    hudEl.classList.toggle('panic', gameMode === 'heist' && presents.remaining <= 2 && mode === 'active');
    hudEl.classList.toggle('rampage', rampaging);
  }

  // ---------- Input ----------
  function releasePointer() { mouseHeld = false; keys.clear(); if (touch) touch.reset(); if (document.pointerLockElement) { expectUnlock = true; document.exitPointerLock(); } }
  function capturePointer() {
    if (touchDevice.matches || playtest || !world) return;
    const canvas = world.renderer.domElement;
    try { const request = canvas.requestPointerLock(); if (request && request.catch) request.catch(() => {}); } catch { /* Free-aim fallback. */ }
  }
  document.addEventListener('pointerlockchange', () => {
    locked = !!world && document.pointerLockElement === world.renderer.domElement;
    if (locked) { sight.set(0, 0); expectUnlock = false; }
    else if (mode === 'active' && !expectUnlock) pause();
    expectUnlock = false;
  });
  function setSight(x, y) {
    const rect = host.getBoundingClientRect();
    sight.set(clamp(2 * (x - rect.left) / rect.width - 1, -.98, .98), clamp(1 - 2 * (y - rect.top) / rect.height, -.98, .98));
  }
  function look(dx, dy) { if (dx || dy) steerTo = null; yaw -= dx; pitch = clamp(pitch + dy, -.55, .95); }
  const touch = createTouchControls({
    host, pad: $('stick'), trigger: $('touch-fire'), active: () => mode === 'active',
    look(dx, dy) { steerTo = null; look(dx * settings.sensitivity, dy * settings.sensitivity * (settings.invertY ? -1 : 1)); sight.set(0, 0); },
    fire(x, y) { if (x === undefined) return; setSight(x, y); fire(true); sight.set(0, 0); },
    // A finger landing on or near an elf shoots it at once; elsewhere the touch just aims.
    tap(x, y) {
      setSight(x, y); sightRay.setFromCamera(sight, world.camera);
      const near = assist(sightRay.ray.origin, sightRay.ray.direction, blasters[weapon].speed, .15 * stats.assist);
      const shot = !!near && fire(true);
      sight.set(0, 0);
      return shot;
    }
  });
  for (const el of [$('stick'), $('touch-fire'), $('dash')]) el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') thumbs = true; });
  function bindCanvas(canvas) {
    host.onpointerdown = e => {
      thumbs = e.pointerType !== 'mouse';
      if (touch.begin(e, false)) return;
      if (e.pointerType === 'touch' || e.pointerType === 'pen' || mode !== 'active') return;
      if (e.button === 0) { if (!locked) { setSight(e.clientX, e.clientY); capturePointer(); } mouseHeld = true; fireBuffer = .15; }
      if (e.button === 2) dash();
    };
    host.onpointermove = e => {
      if (mode !== 'active') return;
      if (e.pointerType === 'touch' || e.pointerType === 'pen') { touch.move(e); return; }
      if (locked) look(e.movementX * .0023 * settings.sensitivity, -e.movementY * .0019 * settings.sensitivity * (settings.invertY ? -1 : 1));
      else { steerTo = null; setSight(e.clientX, e.clientY); }
    };
    host.oncontextmenu = e => e.preventDefault();
    host.addEventListener('wheel', e => { if (mode === 'active') { e.preventDefault(); cycle(e.deltaY > 0 ? 1 : -1); } }, {passive: false});
    canvas.setAttribute('aria-label', touchDevice.matches ? '3D arena. Left thumb moves, drag the right side to aim, tap an elf or hold Fire to shoot.' : '3D arena. W A S D move, mouse or arrow keys aim, click or Space fires, Shift dashes.');
  }
  window.addEventListener('pointerup', e => { if (e.button === 0) mouseHeld = false; });
  window.addEventListener('pointercancel', () => { mouseHeld = false; });
  window.addEventListener('keydown', e => {
    if (mode === 'perk') {
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (n >= 0 && perkChoices[n]) { e.preventDefault(); choosePerk(n); }
      return;
    }
    if (dialog.open || mode !== 'active') return;
    thumbs = false;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code.startsWith('Arrow')) {
      if (!e.repeat) arrowTime = 0;
      steerTo = null;
      sight.set(0, 0);
    }
    if (e.repeat) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') dash();
    if (e.code === 'Space' || e.code === 'KeyF' || e.code === 'Enter') fireBuffer = .15;
    // preventDefault stops the same Escape press from also dismissing the pause dialog it opens.
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); pause(); }
    if (e.code === 'KeyC') {
      const priority = R.priorityElf(squad.active, world.robot.position);
      if (priority) turnTowards(priority.center);
    }
    if (e.code === 'KeyR') reload();
    if (e.code === 'KeyQ') cycle(-1);
    if (e.code === 'KeyE' || e.code === 'Tab') cycle(1);
    const slot = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (slot >= 0 && ownedWeapons().includes(order[slot])) equip(order[slot], true);
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  function moveInput() {
    if (bot) return bot;
    const x = Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + touch.strafe + gamepad.x;
    const y = Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + touch.drive + gamepad.y;
    return {x: clamp(x, -1, 1), y: clamp(y, -1, 1)};
  }

  // ---------- Krampus: movement, dash and camera ----------
  function blocked(x, z, r) {
    if (Math.abs(x) > world.bounds.x - .35 - r || Math.abs(z) > world.bounds.z - .35 - r) return true;
    return world.obstacles.some(o => Math.abs(o.x - x) < o.w / 2 + r && Math.abs(o.z - z) < o.d / 2 + r);
  }
  function dash() {
    if (mode !== 'active') return;
    // A dash asked for a moment too early still happens the instant it is ready.
    if (dashCooldown > 0) { dashBuffer = .2; return; }
    dashBuffer = 0;
    const input = moveInput(), fx_ = Math.sin(yaw), fz = Math.cos(yaw);
    dashDir.set(fx_ * input.y - fz * input.x, 0, fz * input.y + fx_ * input.x);
    if (dashDir.lengthSq() < .04) dashDir.set(fx_, 0, fz);
    dashDir.normalize(); dashStruck.clear(); dashTime = .23; dashCooldown = 1.5 * stats.dash; puffTime = 0;
    snowballs.onDash(world.robot.position); cue('dash'); trauma = Math.min(1, trauma + .12);
  }
  $('dash').onclick = dash;
  function movePlayer(dt) {
    const robot = world.robot, p = robot.position, input = moveInput(), hunter = world.hunter;
    if (!locked && !touchDevice.matches && !bot && steerTo === null) {
      // Free-aim fallback: the view follows the cursor toward the screen edges.
      if (Math.abs(sight.x) > .62) yaw -= Math.sign(sight.x) * (Math.abs(sight.x) - .62) / .36 * 2.6 * dt;
      if (Math.abs(sight.y) > .7) pitch = clamp(pitch + Math.sign(sight.y) * (Math.abs(sight.y) - .7) * 2.4 * dt, -.55, .95);
    }
    // A tap nudges the sight. Hold to sweep across the room at full speed.
    const pan = Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'));
    const tilt = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'));
    arrowTime = pan || tilt ? Math.min(.18, arrowTime + dt) : 0;
    const aimStep = dt * (.32 + .68 * (arrowTime / .18) ** 2);
    yaw += pan * 2.5 * aimStep;
    pitch = clamp(pitch + tilt * 1.4 * aimStep, -.55, .95);
    const fx_ = Math.sin(yaw), fz = Math.cos(yaw);
    let wx = fx_ * input.y - fz * input.x, wz = fz * input.y + fx_ * input.x;
    const length = Math.hypot(wx, wz);
    if (length > 1) { wx /= length; wz /= length; }
    const pace = 5.3 * stats.speed * (buffs.cocoa > 0 ? 1.25 : 1) * (rampaging ? 1.08 : 1) * (snowedTime > 0 ? .5 : 1) * (input.y < -.3 ? .82 : 1);
    const rate = length > .05 ? 13 : 18;
    velocity.x = damp(velocity.x, wx * pace, rate, dt); velocity.z = damp(velocity.z, wz * pace, rate, dt);
    if (dashTime > 0) {
      dashTime = Math.max(0, dashTime - dt); velocity.set(dashDir.x * 14, 0, dashDir.z * 14);
      puffTime -= dt;
      if (puffTime <= 0 && !reducedMotion.matches) { fx.puff(v1.set(p.x, .2, p.z), 2); fx.trail(v1.set(p.x, 1.05, p.z), 0xff9a5a, .18, .2); puffTime = .04; }
      // A dash doubles as a headbutt.
      for (const e of squad.active) {
        if (!squad.targetable(e) || dashStruck.has(e) || e.y > 1 || Math.hypot(e.x - p.x, e.z - p.z) > .95 + e.radius) continue;
        dashStruck.add(e);
        tag(e, {weapon: 'butt', point: e.center, dirX: dashDir.x, dirZ: dashDir.z, distance: 0, headbutt: true, volley: {tags: 0}});
        // A dash that connects is ready again almost at once, so headbutts chain through a crowd.
        dashCooldown = Math.min(dashCooldown, .35); hint('chain', 'Headbutt! A dash that connects recharges at once. Chain them', 3.2);
      }
    }
    const oldX = p.x, oldZ = p.z;
    if (!blocked(p.x + velocity.x * dt, p.z, .36)) p.x += velocity.x * dt; else velocity.x = 0;
    if (!blocked(p.x, p.z + velocity.z * dt, .36)) p.z += velocity.z * dt; else velocity.z = 0;
    const moved = Math.hypot(p.x - oldX, p.z - oldZ);
    footDistance += moved;
    if (footDistance > 1.05) { footDistance %= 1.05; cue('step'); if (!reducedMotion.matches) fx.puff(v1.set(p.x, .08, p.z), 1, 0xb8a892); }
    robot.rotation.y = yaw;
    const speed = moved / Math.max(dt, .0001), forward = velocity.x * fx_ + velocity.z * fz, side = -velocity.x * fz + velocity.z * fx_;
    const stride = Math.min(1, speed / 5.3) * Math.sin(elapsed * (dashTime > 0 ? 22 : 11.5)) * (forward < -.5 ? -1 : 1);
    hunter.legs.forEach((leg, i) => { leg.rotation.x = (i ? -1 : 1) * stride * .55; });
    hunter.body.position.y = Math.abs(stride) * .07;
    hunter.body.rotation.x = damp(hunter.body.rotation.x, dashTime > 0 ? .3 : forward * .022 - kick * .04, 12, dt);
    hunter.body.rotation.z = damp(hunter.body.rotation.z, -side * .028, 10, dt);
    hunter.head.rotation.x = -pitch * .5;
    hunter.mount.position.z = .35 - kick * .12;
  }
  function cameraStep(dt, snap = false) {
    const camera = world.camera, p = world.robot.position, fx_ = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx_;
    const narrow = camera.aspect < .9, back = narrow ? 5.6 : 4.5, side = narrow ? .5 : 1.08;
    const height = clamp(2.58 - pitch * .9, 1.1, 3.5);
    // Pull the camera in when tall furniture would block the view.
    let allowed = 1;
    for (let k = 1; k <= 8; k++) {
      const t = k / 8, x = p.x + (-fx_ * back + rx * side) * t, z = p.z + (-fz * back + rz * side) * t, y = 1.7 + (height - 1.7) * t;
      if (world.obstacles.some(o => o.w >= 1.5 && o.height > y - .1 && Math.abs(o.x - x) < o.w / 2 + .2 && Math.abs(o.z - z) < o.d / 2 + .2)) { allowed = Math.max(.25, (k - 1) / 8); break; }
    }
    camPull = snap ? allowed : damp(camPull, allowed, allowed < camPull ? 24 : 5, dt);
    const intro = snap ? 0 : Math.max(0, introTime) / 1.6, lift = intro * intro;
    v1.set(p.x + (-fx_ * back + rx * side) * camPull * (1 + lift * 1.6), height + (1 - camPull) * .5 + lift * 5.5, p.z + (-fz * back + rz * side) * camPull * (1 + lift * 1.6));
    v2.set(p.x + fx_ * 7 + rx * .14, 1.5 + Math.tan(pitch) * (back + 7) * (1 - lift), p.z + fz * 7 + rz * .14);
    if (settings.shake && !reducedMotion.matches && trauma > 0) {
      const power = trauma * trauma * .2;
      v1.x += (Math.random() - .5) * power; v1.y += (Math.random() - .5) * power; v1.z += (Math.random() - .5) * power;
    }
    camera.position.copy(v1); camera.lookAt(v2);
    if (settings.shake && !reducedMotion.matches) camera.rotateZ((Math.random() - .5) * trauma * trauma * .035);
    camera.updateMatrixWorld();
    {
      // A tall phone screen gets a wider lens even when motion effects are off.
      const base = narrow ? 74 : 59, want = base + (dashTime > 0 ? 8 : 0) + (buffs.cocoa > 0 ? 3 : 0) + lift * 10, fov = snap || reducedMotion.matches ? base : damp(camera.fov, want, 10, dt);
      if (Math.abs(camera.fov - fov) > .002) { camera.fov = fov; camera.updateProjectionMatrix(); }
    }
    audio.listener(p.x, p.z, yaw);
  }

  // ---------- Blasters and projectiles ----------
  const shotGeometry = new T.IcosahedronGeometry(.085, 1), shotMaterials = {}, shotPool = [], shotPath = new T.Line3();
  function shotMesh(key, hex) {
    if (!shotMaterials[key]) shotMaterials[key] = new T.MeshBasicMaterial({color: new T.Color(hex).multiplyScalar(2.6)});
    const mesh = shotPool.pop() || new T.Mesh(shotGeometry, shotMaterials[key]);
    mesh.material = shotMaterials[key]; mesh.visible = true; world.scene.add(mesh);
    return mesh;
  }
  function ownedWeapons() { return order.filter(id => id === 'peppermint' || (ammo[id] || 0) > 0); }
  function equip(type, announce = false) {
    weapon = type; world.hunter.equip(type); reloadTime = 0;
    world.hunter.coreMat.emissive.setHex(blasters[type].core);
    if (announce) { note(blasters[type].name, 1); cue('latch'); }
  }
  function cycle(step) {
    if (mode !== 'active') return;
    const have = ownedWeapons();
    if (have.length < 2) return;
    equip(have[(have.indexOf(weapon) + step + have.length) % have.length], true);
  }
  $('weapon-switch').onclick = () => cycle(1);
  function reload() {
    if (mode !== 'active' || weapon !== 'peppermint' || mag >= stats.mag || reloadTime > 0) return;
    reloadTime = .75; toppingUp = false; cue('reload');
  }
  // Finds the elf nearest the aim line and returns a direction that leads it.
  function assist(origin, direction, speed, cone) {
    let best = null, bestAngle = cone;
    for (const e of squad.active) {
      if (!squad.targetable(e)) continue;
      v1.copy(e.center).sub(origin);
      const distance = v1.length();
      if (distance > 32 || distance < .5) continue;
      const angle = v1.angleTo(direction) - Math.atan2(e.radius * .5, distance);
      if (angle < bestAngle) { bestAngle = angle; best = e; }
    }
    if (!best) return null;
    const flight = best.center.distanceTo(origin) / speed;
    return squad.aimPoint(best, flight, v1).sub(origin).normalize().clone();
  }
  function fire(tap = false) {
    if (mode !== 'active' || cooldown > 0) return false;
    // Pulling the trigger interrupts an idle top-up; only an empty magazine makes you wait.
    if (reloadTime > 0) { if (!toppingUp || mag <= 0) return false; reloadTime = 0; }
    const def = blasters[weapon], rush = buffs.cocoa > 0;
    if (weapon === 'peppermint' && mag <= 0 && !rush) { reload(); return false; }
    const camera = world.camera, hunter = world.hunter;
    sightRay.setFromCamera(sight, camera);
    const origin = sightRay.ray.origin.clone();
    let direction = sightRay.ray.direction.clone();
    const icy = frostReady, speed = icy ? 28 : def.speed;
    const cone = (thumbs || tap ? .15 : padAiming() ? .12 : locked ? .055 : .085) * stats.assist;
    const helped = assist(origin, direction, speed, cone);
    if (helped) direction = helped;
    hunter.pointGun(v1.copy(origin).addScaledVector(direction, 12));
    const muzzle = hunter.muzzle.getWorldPosition(muzzleAt);
    const depth = Math.max(.1, v1.copy(muzzle).sub(origin).dot(direction));
    const launch = origin.clone().addScaledVector(direction, depth), offset = muzzle.clone().sub(launch);
    const volley = {tags: 0, hit: false};
    run.shots++; kick = 1;
    if (icy) frostReady = false;
    world.flashMuzzle(icy ? 'snowburst' : weapon); fx.flash(muzzle, icy ? .5 : weapon === 'fireball' ? .55 : .3, icy ? 0x8fe8ff : def.color, .06);
    const pellets = icy ? [0] : def.pellets;
    for (const angle of pellets) {
      const dir = direction.clone();
      if (angle) dir.applyAxisAngle(v2.set(0, 1, 0), angle);
      if (def.jitter && !icy) dir.applyAxisAngle(v2.set(0, 1, 0), (Math.random() - .5) * 2 * def.jitter).applyAxisAngle(v3.set(-dir.z, 0, dir.x).normalize(), (Math.random() - .5) * def.jitter);
      const kind = icy ? 'frost' : weapon, mesh = shotMesh(kind, icy ? 0x8fe8ff : def.color);
      mesh.scale.setScalar(icy ? 2.1 : weapon === 'fireball' ? 2.4 : weapon === 'snowburst' ? .9 : 1.15); mesh.position.copy(muzzle);
      shots.push({mesh, dir, launch: launch.clone(), offset: offset.clone(), distance: 0, speed, range: icy ? 30 : def.range, weapon, icy, blast: icy ? 3.6 : def.blast || 0,
        pierce: icy || def.blast ? 0 : stats.pierce, bounces: icy || def.blast ? 0 : stats.ricochet, volley, struck: new Set(), color: icy ? 0x8fe8ff : def.color, age: 0});
    }
    cue(icy ? 'frostblast' : weapon);
    trauma = Math.min(1, trauma + (weapon === 'fireball' ? .25 : weapon === 'snowburst' ? .2 : .05));
    cooldown = def.delay / (stats.fireRate * (rush ? 1.6 : 1) * (rampaging ? 1.2 : 1));
    if (weapon === 'peppermint') { if (!rush) mag--; if (mag <= 0 && !rush) reload(); }
    else if (--ammo[weapon] <= 0) { ammo[weapon] = 0; note(def.name + ' empty', 1.2); equip('peppermint'); }
    return true;
  }
  function explode(at, shot) {
    const radius = shot.blast * stats.blast, icy = shot.icy;
    fx.flash(at, radius * 1.1, icy ? 0x9fefff : 0xffa040, .18); fx.ring(at, icy ? 0x8fe8ff : 0xff8a3a, radius, .45);
    if (icy) { fx.ice(at, 26); fx.sparks(at, 22, 0xaef4ff, 6, .11, .6); cue('frostblast', at); }
    else { fx.sparks(at, 30, 0xffb040, 8, .12, .7); fx.soot(at, 12); cue('explosion', at); }
    trauma = Math.min(1, trauma + .55); flash[0] = icy ? .5 : 1; flash[1] = icy ? .9 : .6; flash[2] = icy ? 1 : .25; flash[3] = .16;
    for (const e of squad.active.slice()) {
      if (!squad.targetable(e)) continue;
      const d = Math.hypot(e.center.x - at.x, e.center.z - at.z);
      if (d > radius + e.radius || Math.abs(e.center.y - at.y) > 3) continue;
      if (icy) { squad.freeze(e, 3.6); cue('freeze', e.center); fx.ice(e.center, 6); }
      else tag(e, {weapon: shot.weapon, point: e.center, dirX: (e.center.x - at.x) / (d || 1), dirZ: (e.center.z - at.z) / (d || 1), distance: shot.distance, volley: shot.volley});
    }
    if (icy) { run.frostBlasts++; callout('FROZEN!', 'ice'); }
  }
  function removeShot(index) { const s = shots[index]; world.scene.remove(s.mesh); shotPool.push(s.mesh); shots.splice(index, 1); }
  function stepShots(dt) {
    const b = world.bounds, before = v2, close = v3;
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i], p = s.mesh.position, move = Math.min(dt * s.speed, s.range - s.distance);
      before.copy(p); s.distance += move; s.age += dt;
      p.copy(s.launch).addScaledVector(s.dir, s.distance).addScaledVector(s.offset, Math.max(0, 1 - s.distance / 1.1));
      if (!reducedMotion.matches) fx.trail(p, s.color, s.blast ? .2 : .09, s.blast ? .22 : .12);
      let done = false, bounced = false;
      // Elves first: a shot is a segment against each elf's upright capsule.
      shotPath.start.copy(before); shotPath.end.copy(p);
      for (const e of squad.active) {
        if (!squad.targetable(e) || s.struck.has(e)) continue;
        shotPath.closestPointToPoint(e.center, true, close);
        const dy = clamp(close.y, e.center.y - e.half, e.center.y + e.half) - close.y, flat = Math.hypot(close.x - e.center.x, close.z - e.center.z);
        const d = Math.hypot(flat, dy);
        if (d < e.radius + (s.blast ? .25 : .08)) {
          s.struck.add(e);
          if (s.blast) { explode(close.clone(), s); done = true; break; }
          tag(e, {weapon: s.weapon, point: close.clone(), dirX: s.dir.x, dirZ: s.dir.z, distance: s.distance, volley: s.volley});
          if (s.pierce-- <= 0) { done = true; break; }
        } else if (d < e.radius + 1 && !s.volley.hit) squad.startle(e);
      }
      if (!done && p.distanceToSquared(world.trainHead) < .5) {
        world.tootTrain(); cue('toot', world.trainHead); fx.puff(world.trainHead, 6, 0xf0f0f0);
        if (!run.tooted) { run.tooted = true; addScore(250, world.trainHead, 'CHOO CHOO! +250'); }
        done = true;
      }
      if (!done) {
        const treeContact = world.treeShow.contact(before, p);
        if (treeContact && s.weapon === 'fireball' && !s.icy && world.treeShow.ignite(treeContact, clock)) {
          run.treeLit = 1; treeSnowAt = clock + 5; treePaid = true; addScore(500, treeContact, 'TREE LIGHTING! +500');
          banner('Tree lighting ceremony', 'Bonus +500', 2.4, 'gold'); cue('tree', treeContact); checkBounties();
        }
        const wall = Math.abs(p.x) > b.x - .2 || Math.abs(p.z) > b.z - .2, floor = p.y < .06, ceiling = p.y > 9.5;
        const box = treeContact ? world.treeShow.obstacle : world.obstacles.find(o => o !== world.treeShow.obstacle && Math.abs(p.x - o.x) < o.w / 2 && Math.abs(p.z - o.z) < o.d / 2 && p.y < o.height - .045);
        if (wall || floor || ceiling || box || treeContact) {
          if (s.blast) { explode(v1.copy(before).clone(), s); done = true; }
          else if (s.bounces > 0 && !treeContact) {
            // Reflect off whichever face the shot crossed.
            s.bounces--; bounced = true;
            if (floor || ceiling) s.dir.y *= -1;
            else if (wall) { if (Math.abs(p.x) > b.x - .2) s.dir.x *= -1; if (Math.abs(p.z) > b.z - .2) s.dir.z *= -1; }
            else if (before.y >= box.height - .045) s.dir.y = Math.abs(s.dir.y);
            else if (Math.abs(before.x - box.x) >= box.w / 2) s.dir.x *= -1; else s.dir.z *= -1;
            p.copy(before); s.launch.copy(before); s.offset.set(0, 0, 0); s.range = Math.max(4, s.range - s.distance); s.distance = 0; s.struck.clear();
            fx.sparks(p, 4, s.color, 2.5, .07, .25); cue('hit', p);
          } else {
            if (!s.volley.impact) { s.volley.impact = true; cue('thud', p); }
            fx.snow(before, 5, .6); fx.sparks(before, 3, s.color, 2, .07, .2); done = true;
          }
        }
      }
      if (!done && !bounced && s.distance >= s.range - .001) { if (s.blast) explode(p.clone(), s); done = true; }
      if (done) removeShot(i);
    }
  }

  // ---------- Scoring ----------
  // The higher the multiplier, the less time there is to keep it alive.
  function comboSpan() { return 3.6 * stats.comboWindow * (1 - .055 * (R.comboMultiplier(combo) - 1)); }
  function addScore(points, at, label, kind = '') {
    score += points;
    if (at && label) popup(at, label, kind);
  }
  function checkBounties() {
    let changed = false;
    for (const bounty of bounties) {
      if (bounty.done || (run[bounty.stat] || 0) < bounty.goal) { changed = true; continue; }
      bounty.done = true; changed = true; score += 400; run.bounties++;
      note('Bounty complete +400 · ' + bounty.text, 2.6, true); cue('bounty');
      if (bounties.every(item => item.done)) { score += 1000; banner('Naughty list cleared', 'All bounties · +1000', 2.4, 'gold'); }
    }
    if (changed) renderBounties();
  }
  function spawnPower(at, kind) {
    const choice = kind ? powerKinds.find(k => k[0] === kind) : powerKinds[Math.floor(rng() * powerKinds.length)];
    const sprite = new T.Sprite(powerSprites[choice[0]]); sprite.position.set(at.x, .9, at.z); sprite.scale.setScalar(.95); world.scene.add(sprite);
    powerups.push({kind: choice[0], color: choice[2], sprite, age: 0, vy: 4});
  }
  const powerSprites = {};
  function buildPowerSprites() {
    for (const [kind, icon, hex] of powerKinds) {
      const map = world.kit.texture(128, 128, c => {
        const tone = '#' + hex.toString(16).padStart(6, '0'), g = c.createRadialGradient(64, 64, 8, 64, 64, 62);
        g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.45, tone); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(0, 0, 128, 128);
        c.font = '62px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#20160e'; c.fillText(icon, 64, 68);
      });
      powerSprites[kind] = new T.SpriteMaterial({map, transparent: true, depthWrite: false, color: new T.Color(1.5, 1.5, 1.5)});
    }
  }
  function grantFrost(message) {
    frostReady = true; world.hunter.coreMat.emissive.setHex(0x7fe8ff);
    if (message) note(message, 2.2, true);
  }
  function collectPower(pw) {
    cue('powerup'); fx.sparks(pw.sprite.position, 16, pw.color, 4, .1, .5); run.powerups++;
    if (pw.kind === 'frost') { grantFrost('Frost blast ready · Your next shot freezes a crowd'); callout('FROST BLAST', 'ice'); }
    else if (pw.kind === 'bell') {
      cue('bellblast'); callout('BELL BLAST', 'gold'); trauma = Math.min(1, trauma + .5);
      fx.ring(world.robot.position, 0xffd24a, 15, .8); fx.ring(world.robot.position, 0xffffff, 9, .55);
      flash[0] = 1; flash[1] = .85; flash[2] = .4; flash[3] = .22;
      const dropped = squad.stunAll(3);
      note(dropped.length ? 'Bell blast! Every thief dropped its loot' : 'Bell blast! The elves are seeing stars', 2.4, true);
    } else {
      buffs[pw.kind] = buffInfo[pw.kind].time; callout(buffInfo[pw.kind].label.toUpperCase(), 'gold');
      note(pw.kind === 'cocoa' ? 'Cocoa rush · Faster fire, faster feet, free ammo' : 'Double points for 10 seconds', 2.2, true);
    }
  }
  function stepPowerups(dt) {
    const p = world.robot.position;
    for (let i = powerups.length - 1; i >= 0; i--) {
      const pw = powerups[i], at = pw.sprite.position;
      pw.age += dt; pw.vy -= dt * 9; at.y = Math.max(.75 + .12 * Math.sin(pw.age * 4), at.y + pw.vy * dt);
      const d = Math.hypot(at.x - p.x, at.z - p.z);
      if (d < 3.2 * Math.sqrt(stats.magnet)) { at.x += (p.x - at.x) * Math.min(1, dt * 7); at.z += (p.z - at.z) * Math.min(1, dt * 7); }
      pw.sprite.material.rotation = Math.sin(pw.age * 3) * .2;
      const fade = pw.age > 11 ? (Math.sin(pw.age * 18) > 0 ? 1 : .3) : 1; pw.sprite.scale.setScalar(.95 * fade);
      if (d < .9) collectPower(pw);
      if (d < .9 || pw.age > 14) { world.scene.remove(pw.sprite); powerups.splice(i, 1); }
    }
  }
  // Hit-stop sells a tag, but a string of them reads as stutter: one freeze per flurry.
  let lastFreeze = 0;
  const chip = {total: 0, at: -1};
  function freezeFrame(seconds, always = false) {
    const now = performance.now();
    if (!always && now - lastFreeze < 260) return;
    lastFreeze = now; hitStop = Math.max(hitStop, seconds);
  }
  // Every successful hit runs through here: damage, combo, bonuses and all the juice.
  function tag(e, info) {
    const atExit = !!e.carrying && !e.isBoss && (e.state === 'leave' || Math.hypot(e.x - e.exit.nav.x, e.z - e.exit.nav.z) < 2.4);
    const result = squad.damage(e, info.dirX, info.dirZ);
    if (!result) return;
    const at = result.at;
    if (!info.volley.hit) { info.volley.hit = true; run.hits++; }
    sightFlash = .18;
    if (!result.killed) {
      const mult = R.comboMultiplier(combo) * (buffs.double > 0 ? 2 : 1);
      // Chip damage on Jingles is totted up into one popup a beat, not a column of them.
      if (e.isBoss) { score += 25 * mult; chip.total += 25 * mult; if (elapsed - chip.at > .32) { popup(at, '+' + chip.total, 'small'); chip.total = 0; chip.at = elapsed; } }
      else addScore(25 * mult, at, '●'.repeat(e.hp) + '○'.repeat(e.def.hp - e.hp), 'small');
      if (combo > 0) comboEnds = Math.max(comboEnds, elapsed + 2.2 * stats.comboWindow);
      fx.stuffing(info.point, 8, .7); fx.sparks(info.point, 5, 0xfff0c0, 3, .07, .25);
      cue(e.isBoss ? 'bosshit' : 'hit', at); trauma = Math.min(1, trauma + .1); if (e.isBoss) freezeFrame(.02);
      return;
    }
    combo++; comboEnds = elapsed + comboSpan(); run.tags++; run.bestCombo = Math.max(run.bestCombo, combo);
    const mult = R.comboMultiplier(combo) * (buffs.double > 0 ? 2 : 1);
    if (R.comboMultiplier(combo) > run.bestMult) { run.bestMult = R.comboMultiplier(combo); if (run.bestMult > 1) callout('COMBO ×' + run.bestMult, 'gold'); }
    let bonus = 0;
    const labels = [];
    if (result.midair) { bonus += 75; labels.push('AIR SHOT'); run.airTags++; }
    if (info.distance >= 12) { bonus += 50; labels.push('LONG SHOT'); run.longShots++; }
    if (result.carried) {
      bonus += 100; run.saves++;
      // Stopping a thief on the doorstep is worth a beat of slow motion.
      if (atExit) { bonus += 200; labels.unshift('CLUTCH SAVE!'); run.clutches++; slowmo = Math.max(slowmo, .28); cue('clutch'); } else labels.push('SAVE!');
    }
    if (e.type === 'gold') labels.unshift('GOLDEN ELF');
    if (result.frozen) { bonus += 50; labels.push('SHATTER'); run.shatters++; fx.ice(at, 14); cue('shatter', at); }
    if (info.headbutt) { bonus += 50; labels.push('HEADBUTT'); run.headbutts++; cue('butt', at); }
    info.volley.tags++;
    if (info.volley.tags === 2) { bonus += 150; run.multis++; callout('DOUBLE!', 'gold'); cue('multi', null, Math.min(8, combo)); }
    else if (info.volley.tags === 3) { bonus += 300; callout('TRIPLE!', 'gold'); }
    else if (info.volley.tags > 3) { bonus += 400; callout('ELF-SPLOSION!', 'gold'); }
    const points = (Math.round(e.def.score * tune.score * waveWorth / 5) * 5 + bonus) * mult;
    addScore(points, at, '+' + points.toLocaleString() + (labels.length ? ' ' + labels[0] : ''), labels.length ? 'bonus' : '');
    if (labels.length > 1) popup(v1.copy(at).setY(at.y + .5), labels.slice(1).join(' · '), 'small');
    // Stuffing, confetti and a little hit-stop sell the tag.
    fx.stuffing(at, e.isBoss ? 60 : touchDevice.matches ? 16 : 26, e.isBoss ? 1.6 : 1); fx.confetti(at, e.isBoss ? 50 : 10, e.isBoss ? 1.5 : 1);
    fx.flash(at, e.isBoss ? 2.2 : .6, 0xfff0c0, .1); fx.ring(at, 0xffe8a3, e.isBoss ? 4 : 1.3, .35, false);
    cue('pop', at); cue('yelp', at); cue('tag', null, Math.min(10, combo - 1));
    trauma = Math.min(1, trauma + (e.isBoss ? .9 : .22)); freezeFrame(e.isBoss ? .12 : .035, e.isBoss);
    if (result.carried) hint('return', touchDevice.matches ? 'Drive over the dropped present to send it home' : 'Run over the dropped present to send it home');
    if (e.isBoss) bossDown(at);
    else if (e.type === 'gold') {
      run.golds++; callout('JACKPOT!', 'gold'); cue('jackpot'); fx.confetti(at, 40, 1.4); fx.ring(at, 0xffd94a, 3.2, .5);
      spawnPower(at); spawnPower(v1.set(at.x + .9, 0, at.z + .5));
    } else {
      killsSinceDrop++;
      if (rng() < .075 * stats.drops || killsSinceDrop >= Math.round(15 / stats.drops)) { killsSinceDrop = 0; spawnPower(at); }
    }
    if (stats.frostEvery && ++tagsSinceFrost >= stats.frostEvery && !frostReady) { tagsSinceFrost = 0; grantFrost('Frostbite · Frost blast charged'); }
    checkBounties();
  }
  function bossDown(at) {
    run.bossDown++; slowmo = 1.1; cue('bossdown'); audio.mood(1, 1);
    const bonus = 2000 * spec.tier; score += bonus;
    banner('Jingles is stuffed!', 'Boss bonus +' + bonus.toLocaleString(), 2.8, 'gold');
    let restored = 0;
    for (let i = 0; i < 2; i++) if (presents.restore()) restored++;
    if (restored) note(restored + ' stolen present' + (restored > 1 ? 's' : '') + ' recovered from Jingles', 3, true);
    spawnPower(at, 'cocoa'); spawnPower(v1.set(at.x + 1, 0, at.z + .6), 'double');
    flash[0] = 1; flash[1] = .9; flash[2] = .6; flash[3] = .3;
  }

  // ---------- Presents, pads, Pip and snowballs ----------
  function collect(dt) {
    const p = world.robot.position;
    for (const pad of world.pickups) {
      if (!pad.base.visible) {
        pad.respawn -= dt;
        if (pad.respawn <= 0) { pad.base.visible = true; fx.sparks(v1.set(pad.x, .6, pad.z), 10, blasters[pad.type].color, 3, .09, .5); }
        continue;
      }
      if (Math.hypot(p.x - pad.x, p.z - pad.z) > .95) continue;
      pad.base.visible = false; pad.respawn = gameMode === 'blitz' ? 12 : 20;
      ammo[pad.type] = Math.round(blasters[pad.type].ammo * stats.ammo) + (pad.type === 'fireball' ? stats.bonusLogs : 0);
      equip(pad.type); cue('equip'); run.pickups++;
      fx.sparks(v1.set(pad.x, .8, pad.z), 14, blasters[pad.type].color, 4, .1, .5);
      note(pad.type === 'fireball' ? 'Yule Log launcher · Big blast. Try it on the tree!' : pad.type === 'snowburst' ? 'Snowburst · Five-pellet spread for crowds' : 'Jingle repeater · Hold fire and spray', 2.6, true);
    }
    for (const present of presents.list) {
      if (present.state !== 'dropped' || present.t < .25) continue;
      const dx = p.x - present.x, dz = p.z - present.z, d = Math.hypot(dx, dz);
      if (d > 1.05 * stats.magnet) {
        // Close enough and the present skids over to him, so a save never turns into pixel-hunting.
        if (d < 2.7 * Math.sqrt(stats.magnet)) {
          const pull = Math.min(d, 5 * dt), x = present.x + dx / d * pull, z = present.z + dz / d * pull;
          if (!nav.isBlocked(x, z)) { present.x = present.group.position.x = x; present.z = present.group.position.z = z; }
        }
        continue;
      }
      presents.sendHome(present); run.returns++;
      const points = 150 * R.comboMultiplier(combo) * (buffs.double > 0 ? 2 : 1);
      addScore(points, present.group.position, 'RETURNED +' + points, 'bonus'); cue('returned');
      fx.sparks(v1.copy(present.group.position).setY(.6), 14, 0x7dffb0, 4, .1, .5);
      if (combo > 0) comboEnds = Math.max(comboEnds, elapsed + 2.5 * stats.comboWindow);
      checkBounties();
    }
  }
  function snowed(at) {
    snowedTime = 1.6; trauma = Math.min(1, trauma + .6); run.snowed++;
    fx.snow(v1.set(at.x, .5, at.z), 30, 1.4); cue('snowed');
    if (combo > 0) { combo = 0; cue('combobreak'); popup(v1.set(at.x, 1.8, at.z), 'COMBO LOST', 'bad'); }
    if (gameMode === 'blitz') { remaining = Math.max(0, remaining - 3); note('Snowed! −3 seconds', 1.6, true); } else note('Snowed! Slowed and combo lost', 1.6, true);
  }
  function stepSnowballs(dt) {
    const events = snowballs.step(dt, world.robot.position, []);
    for (const event of events) {
      if (event.type === 'cancelled') continue;
      fx.snow(v1.set(event.at.x, .15, event.at.z), 14);
      if (event.type === 'snowed' && dashTime <= 0) snowed(event.at);
      else if (event.type === 'perfect' || (event.type === 'snowed' && dashTime > 0)) {
        run.dodges++; addScore(150, v1.set(event.at.x, 1.2, event.at.z), 'PERFECT DODGE +150', 'bonus');
        grantFrost('Perfect dodge · Frost blast ready'); cue('dodge'); checkBounties();
      } else cue('thud', event.at);
    }
  }
  function stepDog(dt) {
    const event = world.dog.step(dt, world.robot.position, stats.dog);
    if (event === 'arrives') { cue('bark', world.dog.parcel.position); note('Pip is fetching something for you!', 2, true); }
    if (event === 'drops') note('Pip dropped a gift! Grab the green parcel', 2.4, true);
    if (event === 'found') {
      const at = world.dog.parcel.position; run.gifts++;
      fx.confetti(at, 18); fx.sparks(at, 14, 0x7dffb0, 4, .1, .5); cue('returned');
      // Pip only rescues presents during the campaign. Overtime is sudden death.
      const restored = gameMode === 'heist' && wave <= 10 && presents.restore();
      addScore(300, at, restored ? 'PRESENT RECOVERED +300' : 'GOOD BOY +300', 'bonus');
      if (gameMode === 'blitz') remaining += 4;
      grantFrost(restored ? 'Pip brought back a stolen present · Frost blast ready' : gameMode === 'blitz' ? 'Good boy! +4 seconds · Frost blast ready' : 'Good boy! Frost blast ready');
    }
  }

  // ---------- Waves ----------
  function pickExit() {
    const exits = world.exits, n = gameMode === 'blitz' ? 9 : wave;
    if (congaExit) return congaExit;
    // The first thief crosses the player's opening view on its way to the tree.
    if (gameMode === 'heist' && wave === 1 && queue.length === spec.total) return exits[0];
    if (gameMode === 'blitz' && !squad.count && !run.tags && elapsed < 2) return exits[0];
    const choices = n <= 1 ? [exits[2], exits[3]] : n === 2 ? [exits[1], exits[2], exits[3]] : exits;
    return choices[Math.floor(rng() * choices.length)];
  }
  function startWave(n) {
    wave = n; spec = R.waveSpec(n); queue = R.waveQueue(spec, rng); phase = 'countdown'; phaseTime = n === 1 ? 3.2 : 2.2; waveLost = 0;
    mutator = R.pickMutator(n, rng, lastMutator);
    if (mutator) lastMutator = mutator.id;
    const twist = mutator ? mutator.id : '';
    spec.speed *= tune.speed * (twist === 'sugar' ? 1.22 : 1); spec.interval *= tune.interval * (twist === 'conga' ? .45 : 1); spec.grab *= tune.grab;
    if (twist === 'conga') spec.concurrent += 3;
    waveWorth = twist === 'sugar' ? 1.5 : 1;
    congaExit = twist === 'conga' ? world.exits[Math.floor(rng() * world.exits.length)] : null;
    // A golden elf shows up in about half the ordinary waves, part-way through.
    const lucky = rng() < .5, spread = rng();
    goldPending = twist === 'goldrush' ? 3 : n >= 2 && !spec.boss && lucky ? 1 : 0;
    goldTrigger = Math.floor(spec.total * (.3 + .4 * spread)); goldTimer = 0;
    if (spec.boss) { banner('Wave ' + n + ' · Boss', spec.name, 2.8, 'boss'); cue('bosswarn'); audio.mood(1.07, 1); }
    else if (mutator) { banner('Wave ' + n + ' · ' + mutator.name, mutator.text, 3.2, 'twist'); cue(twist === 'lightsout' ? 'lightsout' : 'wave'); }
    else { banner('Wave ' + n, spec.name, 2.4); cue('wave'); }
    const fresh = {2: 'New elf: blue Snowballers climb the furniture and lob snowballs', 3: 'New elf: green Scouts are fast and bouncy', 4: 'New elf: purple Foremen take three hits', 6: 'The elves now bolt for the nearest exit'}[n];
    if (fresh) note(fresh, 4, true);
  }
  function waveCleared() {
    phase = 'cleared'; phaseTime = 1.6;
    const flawless = waveLost === 0, bonus = 250 * wave + (flawless ? 500 : 0) + presents.remaining * 50 + (mutator ? 300 : 0);
    score += bonus; run.waves = wave; if (flawless) run.flawless++;
    banner('Wave ' + wave + ' clear', (flawless ? 'Flawless! ' : '') + 'Bonus +' + bonus.toLocaleString(), 2, 'gold'); cue('clear');
    if (wave === 10) { run.saved = true; note('Christmas is saved! Overtime: faster elves, and lost presents stay lost', 4.5, true); }
    audio.mood(1, 1);
  }
  function showPerks() {
    perkChoices = R.offerPerks(owned, rng, presents.stolen);
    if (!perkChoices.length) { startWave(wave + 1); return; }
    mode = 'perk'; releasePointer();
    const cards = $('perk-cards'); cards.replaceChildren();
    perkChoices.forEach((perk, i) => {
      const card = document.createElement('button'), stack = owned[perk.id] || 0;
      card.className = 'perk'; card.innerHTML = '<kbd>' + (padAiming() ? 'XYB'[i] : i + 1) + '</kbd><span class="perk-icon">' + perk.icon + '</span><strong>' + perk.name + '</strong><small>' + perk.text + '</small>' + (stack ? '<em>Owned ×' + stack + '</em>' : '');
      // A tap meant for an elf in the last instant of the wave must not pick an upgrade by accident.
      card.onclick = () => { if (performance.now() - perksOpened > 450) choosePerk(i); }; cards.append(card);
    });
    perksOpened = performance.now(); $('perks').hidden = false; cards.firstElementChild.focus(); audio.mood(1, .55);
  }
  function choosePerk(index) {
    const perk = perkChoices[index];
    if (!perk || mode !== 'perk') return;
    owned[perk.id] = (owned[perk.id] || 0) + 1; R.applyPerk(stats, perk.id); run.perks.push(perk.id);
    if (perk.id === 'restock') presents.restore();
    if (perk.id === 'pockets') mag = stats.mag;
    $('perks').hidden = true; perkChoices = []; mode = 'active'; cue('perk'); audio.mood(1, 1);
    note(perk.icon + ' ' + perk.name, 2, true); capturePointer(); lastFrame = performance.now(); startWave(wave + 1);
  }
  function spawnGold() {
    const exits = world.exits, e = squad.spawn('gold', congaExit || exits[Math.floor(rng() * exits.length)], tune.speed);
    if (!e) return false;
    hint('gold', 'A golden elf! Catch it before it gets away', 3.5);
    return true;
  }
  function director(dt) {
    if (gameMode === 'blitz') {
      blitzSpawnTimer -= dt;
      const next = R.blitzSpawn(elapsed, rng);
      if (elapsed > 1.6 && blitzSpawnTimer <= 0 && squad.count < next.concurrent) {
        squad.spawn(next.type, pickExit(), next.speed * tune.speed); blitzSpawnTimer = next.interval * tune.interval * (.7 + rng() * .6);
      }
      if (elapsed > [18, 42, 66][blitzGold] && spawnGold()) blitzGold++;
      return;
    }
    if (phase === 'countdown') {
      phaseTime -= dt;
      if (phaseTime <= 0) { phase = 'wave'; spawnTimer = .1; if (spec.boss) squad.spawnBoss(spec.bossHp, spec.speed); }
    } else if (phase === 'wave') {
      spawnTimer -= dt;
      if (queue.length && spawnTimer <= 0 && squad.count < spec.concurrent + (squad.boss.alive ? 1 : 0)) {
        if (squad.spawn(queue[0], pickExit(), spec.speed)) queue.shift();
        spawnTimer = spec.interval * (.7 + rng() * .6);
      }
      if (goldPending && queue.length <= goldTrigger && (goldTimer -= dt) <= 0 && spawnGold()) { goldPending--; goldTimer = 2.4; }
      if (!queue.length && !goldPending && squad.count === 0) waveCleared();
    } else if (phase === 'cleared') {
      phaseTime -= dt;
      if (phaseTime <= 0) { phase = 'idle'; showPerks(); }
    }
  }
  const hooks = {
    time: () => clock,
    context: () => squadContext,
    onSpawn() {},
    onThrow(e) { cue('warning', e.center); hint('snow', (touchDevice.matches ? 'Snowball incoming! Leave the orange ring, or tap Dash at the last moment' : 'Snowball incoming! Leave the orange ring, or dash out at the last moment'), 4); },
    onGrab(e, p) { cue('grab', e.center); cue('taunt', e.center); hint('grab', 'An elf grabbed a present! Tag it before it reaches the ' + e.exit.label, 4); },
    onStolen(e, p) {
      waveLost++; run.stolen++; cue('stolen'); trauma = Math.min(1, trauma + .3);
      flash[0] = 1; flash[1] = .15; flash[2] = .1; flash[3] = .3;
      if (gameMode === 'blitz') { remaining = Math.max(0, remaining - 5); note('Present stolen! −5 seconds', 2, true); presents.restore(); return; }
      const left = presents.remaining;
      if (left === 0) { end('lost'); return; }
      if (left <= 2) banner(left === 1 ? 'Last present!' : 'Two presents left', 'Guard the tree', 1.8, 'bad');
      else { callout('PRESENT STOLEN', 'bad'); note(left + ' presents left under the tree', 2, true); }
      if (left <= 2) audio.mood(1.08, 1);
    },
    onBossVault(where) { note('Jingles is hopping to the ' + where + '!', 1.8, true); },
    onGoldEscaped() { note('The golden elf got away', 1.8); }
  };
  const squadContext = {player: {x: 0, z: 0, vx: 0, vz: 0}, carry: 1, grab: 1, throwEvery: 3, smartExits: false, bouncy: false};

  // ---------- Simulation ----------
  function simulate(dt) {
    elapsed += dt; clock += dt; run.time = elapsed;
    cooldown -= dt; kick = Math.max(0, kick - dt * 7); sightFlash = Math.max(0, sightFlash - dt); trauma = Math.max(0, trauma - dt * 1.7);
    dashCooldown = Math.max(0, dashCooldown - dt); snowedTime = Math.max(0, snowedTime - dt); introTime -= dt; flash[3] = Math.max(0, flash[3] - dt * 1.8);
    noticeTime = Math.max(0, noticeTime - dt);
    if (feedbackTime > 0) { feedbackTime -= dt; if (feedbackTime <= 0) $('feedback').textContent = ''; }
    if (bannerTime > 0) { bannerTime -= dt; if (bannerTime <= 0) $('banner').className = ''; }
    if (calloutTime > 0) { calloutTime -= dt; if (calloutTime <= 0) $('callout').className = ''; }
    for (const id in buffs) buffs[id] = Math.max(0, buffs[id] - dt);
    if (reloadTime > 0) { reloadTime -= dt; if (reloadTime <= 0) { reloadTime = 0; mag = stats.mag; cue('latch'); } }
    // A quiet moment tops the peppermint blaster up, so the next fight starts with a full magazine.
    else if (mode === 'active' && cooldown < -1.3 && weapon === 'peppermint' && mag < stats.mag) { reload(); toppingUp = true; }
    // A combo only runs down while there is something to shoot, so it carries between waves.
    if (combo > 0 && squad.count === 0) comboEnds += dt;
    if (combo > 0 && elapsed > comboEnds) { if (combo >= 6) cue('combobreak'); combo = 0; }
    const hot = R.comboMultiplier(combo) >= 5;
    if (hot !== rampaging) {
      rampaging = hot;
      if (hot) { run.rampages++; callout('RAMPAGE!', 'hot'); cue('rampage'); trauma = Math.min(1, trauma + .4); hint('rampage', 'Rampage! Faster fire and faster feet while the combo lives', 3.2); }
      else if (mode === 'active') note('Rampage over', 1.4);
    }
    const gloom = mutator && mutator.id === 'lightsout' && (phase === 'wave' || phase === 'countdown') && mode === 'active' ? 1 : 0;
    if (Math.abs(gloom - darkness) > .002) { darkness = damp(darkness, gloom, 2.2, dt); world.setDark(darkness); squad.glow.value = .3 + 1.5 * darkness; }
    if (mode === 'active') {
      magnet(dt); steer(dt); movePlayer(dt); collect(dt);
      // A click lands even when it falls between two frames or a hair before the blaster has cycled.
      fireBuffer = Math.max(0, fireBuffer - dt);
      const wantFire = bot ? bot.fire || (bot.autofire && autoAim()) : fireBuffer > 0 || mouseHeld || keys.has('Space') || keys.has('KeyF') || keys.has('Enter') || touch.firing || gamepad.fire || autoAim();
      if (wantFire && fire()) fireBuffer = 0;
      if (dashBuffer > 0 && (dashBuffer -= dt) > 0 && dashCooldown <= 0) dash();
      if (bot && bot.dash) { bot.dash = false; dash(); }
      director(dt);
      if (gameMode === 'blitz') {
        remaining = Math.max(0, remaining - dt);
        if (remaining <= 10 && Math.ceil(remaining) !== Math.ceil(remaining + dt) && remaining > 0) cue('tick');
        if (remaining <= 0) end('time');
      } else if (presents.remaining <= 2 && presents.remaining > 0) {
        heartbeat -= dt;
        if (heartbeat <= 0) { heartbeat = presents.remaining === 1 ? .8 : 1.2; cue('heartbeat'); }
      }
    }
    const p = world.robot.position;
    squadContext.player.x = p.x; squadContext.player.z = p.z; squadContext.player.vx = velocity.x; squadContext.player.vz = velocity.z;
    squadContext.carry = stats.carry; squadContext.grab = gameMode === 'heist' && spec ? spec.grab : tune.grab; squadContext.bouncy = !!mutator && mutator.id === 'bouncy'; squadContext.throwEvery = Math.max(1.9, 3.3 - wave * .12); squadContext.smartExits = gameMode === 'blitz' || wave >= 6;
    squad.step(dt, squadContext, clock); presents.step(dt, clock);
    stepSnowballs(dt); stepShots(dt); stepPowerups(dt);
    if (mode === 'active') stepDog(dt);
    if (clock >= treeSnowAt) { treeSnowAt = Infinity; cue('sprinkler', world.hearth); note('Star sprinkler deployed. Christmas saved.', 2.2, true); }
    world.robot.updateMatrixWorld(true);
    cameraStep(dt);
    sightRay.setFromCamera(sight, world.camera); world.hunter.pointGun(sightRay.ray.at(12, v1));
    if (frostReady) world.hunter.coreMat.emissiveIntensity = 2.6 + 1.6 * Math.sin(clock * 9); else world.hunter.coreMat.emissiveIntensity = 2.2 + kick * 2 + (rampaging ? 1.5 + Math.sin(clock * 14) : 0);
    audio.ambience(dt, world.hearth);
  }
  // Touch aim magnet: the sight drifts onto an elf near it and stays with it, gently enough that a thumb can still pull away.
  function magnet(dt) {
    const held = magnetTarget;
    magnetTarget = null;
    if (steerTo !== null || !thumbs || !settings.magnet || (bot && !bot.magnet)) return;
    const camera = world.camera, inverse = camera.matrixWorldInverse;
    let bestScore = Infinity;
    for (const e of squad.active) {
      if (!squad.targetable(e)) continue;
      magnetAt.copy(e.center).applyMatrix4(inverse);
      const depth = -magnetAt.z;
      if (depth < 1.2 || depth > 24) continue;
      // How far off the sight it sits, as the tangent of the angle; a held target gets a wider leash.
      const off = Math.hypot(magnetAt.x, magnetAt.y) / depth;
      if (off > (e === held ? .42 : .3)) continue;
      const score = off - (e.carrying ? .12 : 0) - (e.type === 'gold' ? .08 : 0) - (e === held ? .05 : 0);
      if (score < bestScore) { bestScore = score; magnetTarget = e; }
    }
    if (!magnetTarget) return;
    const e = magnetTarget;
    squad.aimPoint(e, e.center.distanceTo(camera.position) / blasters[weapon].speed, magnetAt).applyMatrix4(inverse);
    const depth = Math.max(1, -magnetAt.z), h = Math.atan2(magnetAt.x, depth), v = Math.atan2(magnetAt.y, depth);
    // Strong while the right thumb rests, light while it steers, and never faster than a brisk turn.
    const pull = Math.min(1, ((bot ? bot.steering : touch.aiming) ? 1.8 : 6.5) * dt), cap = 2.8 * dt;
    yaw -= clamp(h * pull, -cap, cap);
    pitch = clamp(pitch + clamp(v * pull * .7, -cap, cap), -.55, .95);
  }
  // Snapshot the bearing once. Moving the sight immediately takes control back.
  function turnTowards(at) {
    const p = world.robot.position;
    steerTo = Math.atan2(at.x - p.x, at.z - p.z);
    pitch = clamp(pitch, -.16, .06);
    sight.set(0, 0);
    if (reducedMotion.matches) { yaw = steerTo; steerTo = null; }
  }
  function steer(dt) {
    if (steerTo === null) return;
    const turn = Math.atan2(Math.sin(steerTo - yaw), Math.cos(steerTo - yaw));
    if (Math.abs(turn) < .02) { yaw = steerTo; steerTo = null; return; }
    yaw += turn * Math.min(1, 12 * dt);
  }
  $('markers').addEventListener('pointerdown', e => {
    const el = e.target.closest('span');
    if (!el || !el.at || mode !== 'active') return;
    e.preventDefault(); e.stopPropagation();
    turnTowards(el.at);
    cue('click');
  });
  // Touch auto-fire: shoot whenever an elf sits inside the assist cone.
  function autoAim() {
    if (!thumbs || !touchDevice.matches || !settings.autofire || cooldown > 0) return false;
    sightRay.setFromCamera(sight, world.camera);
    return !!assist(sightRay.ray.origin, sightRay.ray.direction, blasters[weapon].speed, .1);
  }
  // Auto quality: the governor floats the resolution to hold the frame rate and only then gives up effects.
  function adaptQuality(ms, forced = false) {
    if (!governor || (playtest && !forced)) return;
    const change = governor.frame(ms);
    if (!change) return;
    if (change.level !== qualityLevel) { qualityLevel = change.level; world.setQuality(qualityLevel); }
    world.setResolution(change.scale);
  }
  function draw() {
    hud(); drawMarkers(); drawRadar();
    fx.update(Math.min(.05, drawDelta), world.camera, world.renderer.domElement.height);
    world.render(clock, {frost: snowedTime > 0 ? Math.min(1, snowedTime / .5) : 0, aberration: reducedMotion.matches ? 0 : trauma * trauma * .008 + (dashTime > 0 ? .004 : 0),
      vignette: gameMode === 'heist' && presents.remaining <= 2 ? .12 + .06 * Math.sin(clock * 6) : 0, flash: flash[3] > 0 ? flash : null});
  }
  let drawDelta = .016;
  function frame(now) {
    runFrame = requestAnimationFrame(frame);
    const gap = now - lastFrame, real = Math.min(.1, Math.max(0, gap / 1000)); lastFrame = now;
    if (playtest && bot) return;
    if (mode === 'active' || mode === 'ending') {
      let scale = mode === 'ending' ? .3 : 1;
      if (hitStop > 0) { hitStop -= real; scale = .05; }
      if (slowmo > 0) { slowmo -= real; scale = Math.min(scale, .3); }
      drawDelta = real * scale;
      let left = real * scale;
      while (left > .00001 && (mode === 'active' || mode === 'ending')) { const step = Math.min(left, 1 / 60); simulate(step); left -= step; }
      if (mode === 'ending' && (endTimer -= real) <= 0) { finish(); return; }
      adaptQuality(gap);
    } else { clock += real; drawDelta = real; cameraStep(real); }
    draw();
  }

  // ---------- Run lifecycle ----------
  async function start() {
    if (mode === 'loading') return;
    audio.unlock(); audio.transport(true, true); mode = 'loading'; $('start').disabled = true;
    try { await Promise.all([window.roomAtlas.decode(), window.winterView.decode(), window.lodgeRug.decode()]); }
    catch { audio.transport(false); mode = 'menu'; $('start').disabled = false; showDialog('Room textures unavailable', '<p>Reopen the game with its assets folder beside the HTML file.</p>', [['Back', closeDialog]]); return; }
    $('start').disabled = false; closeDialog(); arena.classList.add('playing'); host.style.display = '';
    try {
      if (!world) {
        world = createWorld(host); nav = createNavGrid(world.bounds, world.obstacles, {cell: .5, radius: .3});
        fx = createFX(T, world.scene); snowballs = createSnowballs(T, world.scene, 7); presents = createPresents(T, world, nav);
        squad = createElfSquad(T, world, nav, presents, snowballs, fx, audio, hooks);
        buildPowerSprites(); buildGiftIcons(); bindCanvas(world.renderer.domElement); applyQuality(); warmUp();
      }
    } catch (err) {
      audio.transport(false); mode = 'menu'; arena.classList.remove('playing'); host.replaceChildren(); world = null;
      showDialog('3D graphics unavailable', '<p>Enable hardware acceleration in your browser, then launch the mission again.</p>', [['Back', closeDialog]]); console.error(err); return;
    }
    resetRun(); mode = 'active'; hudEl.hidden = false; $('system-status').textContent = 'Mission active';
    capturePointer(); cue('start');
    lastFrame = performance.now(); cancelAnimationFrame(runFrame); runFrame = requestAnimationFrame(frame);
    if (!touchDevice.matches && matchMedia('(max-width:600px)').matches) arena.scrollIntoView({block: 'start'});
  }
  // Compile every shader the run can need while the mission is still loading.
  function warmUp() {
    const extras = Object.keys(powerSprites).map(kind => new T.Sprite(powerSprites[kind]));
    const rounds = Object.keys(blasters).map(id => shotMesh(id, blasters[id].color)).concat(shotMesh('frost', 0x8fe8ff));
    for (const sprite of extras) world.scene.add(sprite);
    world.resize(); cameraStep(0, true); world.warm();
    for (const sprite of extras) world.scene.remove(sprite);
    for (const mesh of rounds) { world.scene.remove(mesh); shotPool.push(mesh); }
  }
  function resetRun() {
    const seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
    rng = playtest && window.__seed ? R.mulberry(window.__seed) : R.mulberry(seed);
    squad.reset(); presents.reset(); snowballs.reset(); fx.clear(); world.dog.reset(); world.treeShow.reset(); world.resize();
    for (let i = shots.length - 1; i >= 0; i--) removeShot(i);
    for (const pw of powerups) world.scene.remove(pw.sprite);
    powerups.length = 0; buffs.cocoa = buffs.double = 0;
    stats = R.baseStats(); owned = {}; hintsShown = {};
    tuneId = settings.difficulty; tune = R.DIFFICULTY[tuneId]; mutator = null; lastMutator = ''; congaExit = null; waveWorth = 1;
    goldPending = blitzGold = 0; rampaging = false; chip.total = 0; chip.at = -1; darkness = 0; world.setDark(0); squad.glow.value = .3; recentPopups.length = 0;
    run = {shots: 0, hits: 0, tags: 0, airTags: 0, longShots: 0, saves: 0, shatters: 0, headbutts: 0, multis: 0, returns: 0, dodges: 0, treeLit: 0, bestCombo: 0, bestMult: 1,
      stolen: 0, snowed: 0, bossDown: 0, waves: 0, flawless: 0, gifts: 0, powerups: 0, pickups: 0, frostBlasts: 0, bounties: 0, golds: 0, clutches: 0, rampages: 0, perks: [], time: 0, saved: false, tooted: false};
    bounties = R.pickBounties(rng).map(b => Object.assign({done: false}, b)); renderBounties();
    elapsed = 0; score = combo = comboEnds = tagsSinceFrost = killsSinceDrop = 0; frostReady = false; treeSnowAt = Infinity; treePaid = false;
    trauma = hitStop = slowmo = dashTime = dashCooldown = snowedTime = kick = cooldown = reloadTime = feedbackTime = noticeTime = fireBuffer = dashBuffer = 0; flash[3] = 0; steerTo = magnetTarget = null;
    ammo = {}; mag = stats.mag; equip('peppermint');
    for (const pad of world.pickups) { pad.base.visible = true; pad.respawn = 0; }
    if (gameMode === 'blitz') { ammo.jingle = 70; equip('jingle'); world.pickups.find(pad => pad.type === 'jingle').base.visible = false; world.pickups.find(pad => pad.type === 'jingle').respawn = 14; }
    world.robot.position.set(-1.8, 0, 2.36); velocity.set(0, 0, 0); yaw = Math.PI + .088; pitch = -.045; sight.set(0, 0);
    introTime = reducedMotion.matches ? 0 : 1.6; camPull = 1; cameraStep(0, true);
    $('banner').className = ''; $('callout').className = ''; $('feedback').textContent = ''; $('perks').hidden = true; $('wavebox').classList.remove('urgent');
    for (const el of popupPool) el.className = '';
    remaining = 90; wave = 0; phase = 'idle'; blitzSpawnTimer = 0; endReason = '';
    if (gameMode === 'blitz') { banner('Jingle Blitz', '90 seconds · Tag everything', 2.6); cue('wave'); }
    else startWave(1);
    note(touchDevice.matches ? (innerHeight > innerWidth ? 'Move on the left · Drag right to aim · Tap an arrow to turn' : 'Thumb down anywhere on the left to move · Drag right to aim · Tap an elf to shoot') : 'WASD move · Mouse or arrows aim · Space fires · C turns', 5);
    audio.mood(1, 1);
  }
  function pauseMenu() {
    const perkList = run.perks.length ? '<p class="perk-list">' + run.perks.map(id => '<span title="' + R.PERK_BY_ID[id].name + '">' + R.PERK_BY_ID[id].icon + '</span>').join('') + '</p>' : '';
    showDialog('Mission paused', '<p>The elves are frozen mid-mischief. Score <b>' + score.toLocaleString() + '</b>' + (gameMode === 'heist' ? ' · Wave <b>' + wave + '</b>' : '') + '.</p>' + perkList,
      [['Resume', resume], ['How to play', howToPlay], ['Settings', openSettings], ['Quit', menu]], resume);
  }
  function pause() {
    if (mode !== 'active') return;
    mode = 'paused'; audio.transport(false); cancelAnimationFrame(runFrame); $('system-status').textContent = 'Mission paused'; pauseMenu();
  }
  function resume() {
    closeDialog(); mode = 'active'; audio.transport(true); lastFrame = performance.now(); $('system-status').textContent = 'Mission active';
    capturePointer(); cancelAnimationFrame(runFrame); runFrame = requestAnimationFrame(frame);
  }
  function menu() {
    closeDialog(); releasePointer(); mode = 'menu'; audio.transport(false); cancelAnimationFrame(runFrame);
    hudEl.hidden = true; $('perks').hidden = true; arena.classList.remove('playing'); host.style.display = 'none'; $('system-status').textContent = 'System ready';
    refreshMenu(); $('start').focus();
  }
  $('start').onclick = start;
  $('pause').onclick = pause;
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', () => { if (!playtest) pause(); });
  function end(reason) {
    if (mode !== 'active') return;
    mode = 'ending'; endReason = reason; endTimer = reason === 'time' ? 1.2 : 2.2; releasePointer(); trauma = Math.min(1, trauma + .5);
    if (reason === 'lost') { banner('Christmas is cancelled', 'The elves got every present', 3, 'bad'); cue('loss'); }
    else { banner('Time!', 'Blasters down', 2, 'gold'); cue('win'); }
    audio.mood(.92, .7);
  }
  function finish() {
    mode = 'ended'; cancelAnimationFrame(runFrame); audio.transport(false);
    $('system-status').textContent = 'Mission ended'; $('banner').className = '';
    const entry = {score, wave: gameMode === 'heist' ? wave : 0, date: Date.now(), level: tuneId};
    const scores = store.get('scores', {}), result = R.recordScore(scores[gameMode], entry);
    scores[gameMode] = result.list; store.set('scores', scores);
    const life = store.get('life', {tags: 0, runs: 0}); life.tags += run.tags; life.runs++; store.set('life', life);
    const rank = R.rankFor(gameMode, score), accuracy = run.shots ? Math.round(100 * run.hits / run.shots) : 0, best = result.place === 0 && score > 0;
    if (best) cue('best');
    const stat = (label, value) => '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>';
    let body = '<p class="final-score' + (best ? ' best' : '') + '"><b>' + score.toLocaleString() + '</b><span>' + (best ? 'New personal best!' : rank.next ? (rank.next.score - score).toLocaleString() + ' to ' + rank.next.name : 'Top rank reached') + '</span></p>';
    body += '<dl class="round-stats">' + (gameMode === 'heist' ? stat('Wave', wave) : '') + stat('Elves tagged', run.tags) + stat('Accuracy', accuracy + '%') + stat('Best combo', run.bestCombo) + stat('Returns', run.returns) + stat(run.golds ? 'Golden elves' : 'Dodges', run.golds || run.dodges) + '</dl>';
    body += '<ul class="bounty-results">' + bounties.map(b => '<li class="' + (b.done ? 'done' : '') + '">' + (b.done ? '✔' : '✘') + ' ' + b.text + '</li>').join('') + '</ul>';
    if (run.perks.length) body += '<p class="perk-list">' + run.perks.map(id => '<span title="' + R.PERK_BY_ID[id].name + '">' + R.PERK_BY_ID[id].icon + '</span>').join('') + '</p>';
    body += '<ol class="leaders">' + result.list.map((item, i) => '<li class="' + (i === result.place ? 'you' : '') + '"><span>' + item.score.toLocaleString() + '</span>' + '<small>' + [item.wave ? 'Wave ' + item.wave : '', item.level && item.level !== 'classic' ? R.DIFFICULTY[item.level].label : ''].filter(Boolean).join(' · ') + '</small></li>').join('') + '</ol>';
    const other = gameMode === 'heist' ? 'blitz' : 'heist';
    const modeName = gameMode === 'heist' ? 'Heist Night' : 'Jingle Blitz', levelName = tuneId === 'classic' ? '' : ' · ' + tune.label;
    const share = async button => {
      const link = location.protocol === 'file:' ? 'https://dbbaskette.github.io/ElfTerminator/' : location.origin + location.pathname;
      const text = '🎄 Krampus Protocol · ' + modeName + levelName + '\n' + (gameMode === 'heist' ? 'Wave ' + wave + ' · ' : '') + score.toLocaleString() + ' points · ' + rank.name +
        '\n' + run.tags + ' elves stuffed · best combo ' + run.bestCombo + '\n' + link;
      try {
        if (navigator.share && touchDevice.matches) await navigator.share({text}); else { await navigator.clipboard.writeText(text); button.textContent = 'Copied!'; }
      } catch { button.textContent = 'Copy blocked'; }
    };
    showDialog(rank.name, body, [['Play again', start], [other === 'blitz' ? 'Try Jingle Blitz' : 'Try Heist Night', () => { gameMode = other; store.set('mode', gameMode); start(); }], ['Share score', share], ['Main menu', menu]], menu,
      (run.saved ? 'Christmas saved · ' : '') + modeName + levelName + ' · Rank ' + (rank.index + 1) + '/6');
  }

  // ---------- Gamepad ----------
  // Left stick moves, right stick aims, RT fires, A/B/LT dash, bumpers switch blaster, X reloads, Start pauses.
  function pollGamepad(now) {
    requestAnimationFrame(pollGamepad);
    const dt = Math.min(.05, Math.max(0, (now - gamepad.last) / 1000)); gamepad.last = now;
    const device = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).find(g => g && g.connected && g.buttons.length >= 10 && g.axes.length >= 4);
    gamepad.x = gamepad.y = 0; gamepad.fire = false;
    if (!device) return;
    const down = i => !!device.buttons[i] && (device.buttons[i].pressed || device.buttons[i].value > .5);
    const hit = i => { const now_ = down(i), before = gamepad.held[i]; gamepad.held[i] = now_; return now_ && !before; };
    const axis = i => { const v = device.axes[i] || 0; return Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84; };
    const a = hit(0), b = hit(1), x = hit(2), y = hit(3), lb = hit(4), rb = hit(5), lt = hit(6), begin = hit(9), left = hit(14), up = hit(12), right = hit(15);
    if (a || b || x || y || begin) gamepad.used = now;
    if (mode === 'perk') {
      const pick = x || left ? 0 : y || up ? 1 : b || right ? 2 : -1;
      if (pick >= 0 && perkChoices[pick]) choosePerk(pick);
    } else if (mode === 'paused') { if (begin) resume(); }
    else if ((mode === 'menu' && !dialog.open) || mode === 'ended') { if (a || begin) start(); }
    else if (mode === 'active') {
      const lookX = axis(2), lookY = axis(3);
      gamepad.x = axis(0); gamepad.y = -axis(1); gamepad.fire = down(7);
      if (lookX || lookY || gamepad.x || gamepad.y || gamepad.fire) gamepad.used = now;
      if (lookX || lookY) { look(lookX * Math.abs(lookX) * 3.1 * dt * settings.sensitivity, -lookY * Math.abs(lookY) * 1.9 * dt * settings.sensitivity * (settings.invertY ? -1 : 1)); sight.set(0, 0); }
      if (a || b || lt) dash();
      if (lb) cycle(-1);
      if (rb || y) cycle(1);
      if (x) reload();
      if (begin) pause();
    }
  }
  function watchGamepad() { if (!gamepad.running) { gamepad.running = true; gamepad.last = performance.now(); requestAnimationFrame(pollGamepad); } }
  window.addEventListener('gamepadconnected', () => { watchGamepad(); if (mode === 'active') note('Gamepad connected · Sticks move and aim · RT fires · A dashes', 3, true); });
  if (navigator.getGamepads && Array.from(navigator.getGamepads()).some(Boolean)) watchGamepad();

  // ---------- Playtest hook (only with ?playtest in the URL) ----------
  if (playtest) {
    window.__kp = {
      R, settings,
      get state() {
        return {mode, gameMode, wave, phase, score, combo, elapsed, remaining, presents: presents ? presents.remaining : 0, elves: squad ? squad.count : 0, queue: queue.length,
          mag, weapon, ammo: Object.assign({}, ammo), frostReady, rampaging, darkness, mutator: mutator ? mutator.id : '', dashCooldown, snowedTime, run, owned, perkChoices: perkChoices.map(p => p.id), yaw, pitch, quality: qualityLevel};
      },
      get nav() { return nav; }, get world() { return world; }, get squad() { return squad; }, get presents() { return presents; }, get snowballs() { return snowballs; }, get powerups() { return powerups; },
      setMode(value) { gameMode = value; },
      setBot(value) { bot = value; },
      get mutator() { return mutator; }, forceMutator(id) { mutator = R.MUTATORS.find(m => m.id === id) || null; }, spawnGold: () => spawnGold(),
      aim(nextYaw, nextPitch) { yaw = nextYaw; pitch = clamp(nextPitch, -.55, .95); },
      step(seconds) { let left = seconds; while (left > .00001 && (mode === 'active' || mode === 'ending')) { const dt = Math.min(left, 1 / 60); simulate(dt); left -= dt; if (mode === 'ending' && (endTimer -= dt / .3) <= 0) finish(); } },
      choosePerk, draw, pause, resume, start, finish, end,
      adapt(ms) { adaptQuality(ms, true); return {level: qualityLevel, width: world.renderer.domElement.width, post: world.post.enabled}; },
      grant(kind) { if (kind === 'frost') grantFrost(''); else if (blasters[kind]) { ammo[kind] = 99; equip(kind); } else spawnPower(world.robot.position, kind); },
      fire, dash, tag
    };
  }
})();
