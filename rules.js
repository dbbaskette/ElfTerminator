// Pure game rules: waves, perks, combos, bounties and ranks. Shared by the game and its tests.
(function (root) {
  'use strict';

  const ELF_TYPES = {
    thief: {label: 'Thief', hp: 1, speed: 2.55, carry: .8, score: 100, scale: .6, zig: .32, grab: .95},
    scout: {label: 'Scout', hp: 1, speed: 3.55, carry: .86, score: 150, scale: .52, zig: .55, grab: .6, hops: true},
    frost: {label: 'Snowballer', hp: 1, speed: 2.8, carry: .8, score: 125, scale: .6, zig: .2, grab: 1},
    brute: {label: 'Foreman', hp: 3, speed: 2.0, carry: 1, score: 300, scale: .84, zig: 0, grab: .75},
    boss: {label: 'Jingles', hp: 20, speed: 3.0, carry: 1, score: 2500, scale: 1.05, zig: 0, grab: 0},
    // The golden elf steals nothing. It dashes through for a few seconds and pays out if you catch it.
    gold: {label: 'Golden elf', hp: 1, speed: 3.9, carry: 1, score: 500, scale: .58, zig: .5, grab: 0, bonus: true}
  };

  // Twists that can land on a wave to keep runs from playing the same way twice.
  const MUTATORS = [
    {id: 'lightsout', name: 'Lights Out', text: 'The lamps are out. Follow the glowing suits'},
    {id: 'sugar', name: 'Sugar Rush', text: 'Faster elves, and every tag is worth half again'},
    {id: 'conga', name: 'Conga Line', text: 'They are all piling in through one door'},
    {id: 'bouncy', name: 'Trampoline Night', text: 'Every elf is bouncing. Air shots all round'},
    {id: 'goldrush', name: 'Gold Rush', text: 'Three golden elves are on the loose'}
  ];
  function pickMutator(n, rand, last) {
    if (n < 3 || n % 5 === 0) return null;
    const roll = rand(), pick = rand();
    if (roll > (n > 10 ? .8 : .45)) return null;
    const pool = MUTATORS.filter(m => m.id !== last);
    return pool[Math.floor(pick * pool.length)];
  }

  const DIFFICULTY = {
    cozy: {label: 'Cozy', text: 'Slower elves and more time to react', speed: .86, grab: 1.3, interval: 1.2, score: .75},
    classic: {label: 'Classic', text: 'The way the elves intended', speed: 1, grab: 1, interval: 1, score: 1},
    naughty: {label: 'Naughty', text: 'Faster elves that are worth more', speed: 1.12, grab: .85, interval: .88, score: 1.3}
  };

  const WAVE_NAMES = ['Sticky Fingers', 'Snowball Squad', 'Fleet Feet', 'Foreman on Deck', 'Jingles Returns',
    'Double Shift', 'Blizzard Brigade', 'Rush Hour', 'Night Shift', 'Jingles Unhinged'];

  // Small deterministic generator so a seed replays the same wave order.
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A carrier near its exit takes priority over a nearby, empty-handed elf.
  function priorityElf(elves, player) {
    let best = null, bestTier = Infinity, bestDistance = Infinity;
    for (const elf of elves) {
      if (!elf.alive || elf.state === 'pop') continue;
      const tier = elf.carrying ? 0 : elf.state === 'grab' ? 1 : 2;
      const goal = elf.carrying ? elf.exit.inside : player;
      const distance = (goal.x - elf.x) ** 2 + (goal.z - elf.z) ** 2;
      if (tier < bestTier || (tier === bestTier && distance < bestDistance)) {
        best = elf; bestTier = tier; bestDistance = distance;
      }
    }
    return best;
  }

  // Waves 1-10 are the campaign. Past that it is overtime, which keeps tightening until the presents run out.
  function waveSpec(n) {
    const boss = n % 5 === 0, tier = Math.floor(n / 5), over = Math.max(0, n - 10);
    let thief = Math.min(12, 3 + n);
    let frost = n >= 2 ? Math.min(6, Math.floor(n / 2)) : 0;
    let scout = n >= 3 ? Math.min(10, n - 1) : 0;
    let brute = n >= 4 ? Math.min(7, Math.floor((n - 2) / 2)) : 0;
    if (boss) {
      thief = Math.ceil(thief * .6); scout = Math.ceil(scout * .5);
      frost = Math.min(frost, 2); brute = Math.floor(brute * .5);
    }
    return {
      n, boss, tier,
      counts: {thief, frost, scout, brute},
      total: thief + frost + scout + brute,
      concurrent: Math.min(18, 3 + n),
      interval: Math.max(.4, 2.3 - .17 * n),
      speed: Math.min(2.6, 1 + .035 * (Math.min(n, 10) - 1) + .055 * over),
      // Overtime elves also snatch presents faster.
      grab: Math.max(.3, 1 - .06 * over),
      bossHp: boss ? 12 + tier * 8 : 0,
      name: WAVE_NAMES[n - 1] || 'Overtime ' + (n - WAVE_NAMES.length)
    };
  }

  function waveQueue(spec, rand) {
    const list = [];
    for (const type of ['thief', 'frost', 'scout', 'brute']) for (let i = 0; i < spec.counts[type]; i++) list.push(type);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1)), swap = list[i];
      list[i] = list[j]; list[j] = swap;
    }
    // A wave always opens with thieves so the player has something to chase.
    for (let slot = 0; slot < 2; slot++) {
      const at = list.indexOf('thief', slot);
      if (at > slot) { list[at] = list[slot]; list[slot] = 'thief'; }
    }
    return list;
  }

  // Blitz has no waves. The mix ramps with the clock instead.
  function blitzSpawn(elapsed, rand) {
    const level = 1 + Math.floor(elapsed / 15), roll = rand();
    let type = 'thief';
    if (level >= 2 && roll < .2) type = 'frost';
    else if (level >= 2 && roll < .5) type = 'scout';
    else if (level >= 4 && roll < .62) type = 'brute';
    return {type, interval: Math.max(.55, 1.5 - level * .14), concurrent: Math.min(11, 5 + level), speed: Math.min(1.4, 1 + .05 * level)};
  }

  function comboMultiplier(combo) { return Math.min(8, 1 + Math.floor(combo / 3)); }

  const PERKS = [
    {id: 'overclock', icon: '⚡', name: 'Peppermint Overclock', text: '+30% fire rate on every blaster', max: 3},
    {id: 'pockets', icon: '🎒', name: 'Deep Pockets', text: '+4 peppermint rounds and +50% pickup ammo', max: 2},
    {id: 'ricochet', icon: '🪃', name: 'Ricochet Candy', text: 'Shots bounce off walls and furniture', max: 2},
    {id: 'pierce', icon: '🌲', name: 'Piercing Pine', text: 'Shots punch through one more elf', max: 2},
    {id: 'legs', icon: '🛷', name: 'Sleigh Legs', text: '+12% speed and a 30% faster dash recharge', max: 3},
    {id: 'frostbite', icon: '❄️', name: 'Frostbite', text: 'Every 7th tag charges a frost blast', max: 2},
    {id: 'magnet', icon: '🧲', name: 'Gift Magnet', text: 'Dropped presents fly home from much farther away', max: 2},
    {id: 'keeper', icon: '⏱️', name: 'Combo Keeper', text: 'Combos last 40% longer', max: 2},
    {id: 'bigbang', icon: '💥', name: 'Big Bang', text: '+35% blast radius and 3 bonus Yule logs', max: 2},
    {id: 'gooddog', icon: '🐕', name: 'Good Boy', text: 'Pip brings gifts twice as often', max: 1},
    {id: 'lucky', icon: '🍀', name: 'Lucky Stocking', text: 'Elves drop power-ups twice as often', max: 2},
    {id: 'tangle', icon: '🎀', name: 'Tinsel Tangle', text: 'Elves carrying presents run 15% slower', max: 2},
    {id: 'homing', icon: '🎯', name: 'Homing Holly', text: 'Shots curve harder toward elves', max: 1},
    {id: 'restock', icon: '🎁', name: 'Emergency Restock', text: 'Recover one stolen present right now', max: 2, needsLoss: true}
  ];
  const PERK_BY_ID = Object.fromEntries(PERKS.map(p => [p.id, p]));

  function baseStats() {
    return {fireRate: 1, mag: 8, ammo: 1, ricochet: 0, pierce: 0, speed: 1, dash: 1, frostEvery: 0,
      magnet: 1, comboWindow: 1, blast: 1, bonusLogs: 0, dog: 1, drops: 1, carry: 1, assist: 1, restock: 0};
  }

  function applyPerk(stats, id) {
    switch (id) {
      case 'overclock': stats.fireRate *= 1.3; break;
      case 'pockets': stats.mag += 4; stats.ammo += .5; break;
      case 'ricochet': stats.ricochet += 1; break;
      case 'pierce': stats.pierce += 1; break;
      case 'legs': stats.speed *= 1.12; stats.dash *= .7; break;
      case 'frostbite': stats.frostEvery = stats.frostEvery ? 4 : 7; break;
      case 'magnet': stats.magnet *= 2.4; break;
      case 'keeper': stats.comboWindow *= 1.4; break;
      case 'bigbang': stats.blast *= 1.35; stats.bonusLogs += 3; break;
      case 'gooddog': stats.dog *= 2; break;
      case 'lucky': stats.drops *= 2; break;
      case 'tangle': stats.carry *= .85; break;
      case 'homing': stats.assist *= 1.8; break;
      case 'restock': stats.restock += 1; break;
      default: throw new Error('Unknown perk ' + id);
    }
    return stats;
  }

  // Three different perks the player can still take. `owned` maps perk id to stack count.
  function offerPerks(owned, rand, lostPresents) {
    const eligible = PERKS.filter(p => (owned[p.id] || 0) < p.max && (!p.needsLoss || lostPresents > 0));
    const picks = [];
    while (picks.length < 3 && eligible.length) picks.push(eligible.splice(Math.floor(rand() * eligible.length), 1)[0]);
    return picks;
  }

  const BOUNTIES = [
    {id: 'air', text: 'Tag 3 elves in mid-air', stat: 'airTags', goal: 3},
    {id: 'returns', text: 'Return 4 dropped presents', stat: 'returns', goal: 4},
    {id: 'combo', text: 'Reach a ×4 combo', stat: 'bestMult', goal: 4},
    {id: 'dodge', text: 'Perfect-dodge 2 snowballs', stat: 'dodges', goal: 2},
    {id: 'tree', text: 'Light the tree with a Yule log', stat: 'treeLit', goal: 1},
    {id: 'multi', text: 'Tag 2 elves with one shot, twice', stat: 'multis', goal: 2},
    {id: 'butt', text: 'Headbutt 3 elves with a dash', stat: 'headbutts', goal: 3},
    {id: 'long', text: 'Land 4 long shots', stat: 'longShots', goal: 4},
    {id: 'shatter', text: 'Shatter 3 frozen elves', stat: 'shatters', goal: 3},
    {id: 'saves', text: 'Stop 6 thieves mid-getaway', stat: 'saves', goal: 6},
    {id: 'gold', text: 'Catch a golden elf', stat: 'golds', goal: 1},
    {id: 'clutch', text: 'Make 2 clutch saves at the exit', stat: 'clutches', goal: 2}
  ];

  function pickBounties(rand, count = 3) {
    const pool = BOUNTIES.slice(), picks = [];
    while (picks.length < count && pool.length) picks.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    return picks;
  }

  const RANKS = {
    heist: [[0, 'Lump of Coal'], [8000, 'Stocking Stuffer'], [30000, 'Tinsel Trooper'], [80000, 'Silver Bell'], [200000, 'Gold Star'], [500000, 'Krampus Legend']],
    blitz: [[0, 'Lump of Coal'], [4000, 'Stocking Stuffer'], [12000, 'Tinsel Trooper'], [30000, 'Silver Bell'], [60000, 'Gold Star'], [100000, 'Krampus Legend']]
  };

  function rankFor(mode, score) {
    const table = RANKS[mode] || RANKS.heist;
    let index = 0;
    for (let i = 0; i < table.length; i++) if (score >= table[i][0]) index = i;
    const next = table[index + 1];
    return {index, name: table[index][1], next: next ? {score: next[0], name: next[1]} : null};
  }

  // Keeps the best five runs, newest first among equals.
  function recordScore(list, entry, keep = 5) {
    const next = (Array.isArray(list) ? list : []).concat([entry]);
    next.sort((a, b) => b.score - a.score);
    const place = next.indexOf(entry);
    return {list: next.slice(0, keep), place: place < keep ? place : -1};
  }

  // Auto quality. Feed it every frame time; it answers with a change to make, or null.
  // Resolution floats first because it is cheap to change and hard to see. Effects are only given up when the
  // resolution floor still cannot hold 50 fps, and nothing is touched when a lower resolution does not help
  // (a browser capping the frame rate, or a slow CPU).
  function createGovernor(level = 'high', options = {}) {
    const floor = options.floor || .6, slow = options.slow || 20, order = ['high', 'medium', 'low'];
    let scale = 1, ceiling = 1, average = 16.7, slowTime = 0, calmTime = 0, hold = 0, probe = null, futile = 0, undo = 1, locked = false, clock = 0, retryAt = 0;
    function frame(ms) {
      if (!(ms > 0) || ms > 250) { slowTime = calmTime = 0; return null; }
      const dt = ms / 1000;
      clock += dt; average += (ms - average) * .1;
      if (locked) return null;
      if (hold > 0) {
        hold -= dt;
        if (hold > 0 || !probe) return null;
        const tried = probe; probe = null;
        if (tried.kind === 'up') {
          if (average > slow) { ceiling = scale = tried.from; retryAt = clock + 45; slowTime = 0; return {level, scale}; }
        } else if (average > tried.before * .92) {
          // Fewer pixels bought nothing. Three times running means the GPU is not the limit: put them back and stand down.
          if (++futile >= 3) { locked = true; scale = undo; return {level, scale}; }
        } else futile = 0;
        return null;
      }
      slowTime = average > slow ? slowTime + dt : 0;
      calmTime = average < slow * .9 ? calmTime + dt : 0;
      if (slowTime > .7) {
        slowTime = 0;
        if (!futile) undo = scale;
        if (scale > floor + .01) { probe = {kind: 'down', before: average}; scale = Math.max(floor, scale * .85); hold = 1.2; return {level, scale}; }
        if (level !== 'low') { level = order[order.indexOf(level) + 1]; scale = .85; ceiling = 1; futile = 0; hold = 2; return {level, scale}; }
        return null;
      }
      if (calmTime > 8 && scale < ceiling - .01 && clock >= retryAt) {
        calmTime = 0; probe = {kind: 'up', from: scale}; scale = Math.min(ceiling, scale / .9); hold = 1.5;
        return {level, scale};
      }
      return null;
    }
    return {frame, get level() { return level; }, get scale() { return scale; }, get locked() { return locked; }};
  }

  root.KrampusRules = {priorityElf, ELF_TYPES, MUTATORS, DIFFICULTY, PERKS, PERK_BY_ID, BOUNTIES, RANKS, mulberry, pickMutator, waveSpec, waveQueue, blitzSpawn,
    comboMultiplier, baseStats, applyPerk, offerPerks, pickBounties, rankFor, recordScore, createGovernor};
})(typeof window !== 'undefined' ? window : globalThis);
