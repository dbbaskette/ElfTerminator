const test = require('node:test');
const assert = require('node:assert/strict');
require('../rules.js');
const R = globalThis.KrampusRules;

test('the priority turn ignores inactive elves and follows the nearest threat until a grab starts', () => {
  const player = {x: 8, z: 1};
  const near = {alive: true, state: 'seek', x: 7, z: 1};
  const far = {...near, x: 1};
  const inactive = [{...near, alive: false}, {...near, state: 'pop'}];
  assert.equal(R.priorityElf(inactive, player), null);
  const elves = [...inactive, far, near];
  assert.equal(R.priorityElf(elves, player), near);
  far.state = 'grab';
  assert.equal(R.priorityElf(elves, player), far);
});

test('a carrier nearest its own escape outranks a closer carrier and a grab in progress', () => {
  const player = {x: 0, z: 0};
  const grab = {alive: true, state: 'grab', x: 0, z: 1};
  const close = {...grab, state: 'flee', carrying: {}, exit: {inside: {x: 0, z: 7}}};
  const escaping = {...close, x: 9, exit: {inside: {x: 10, z: 1}}};
  assert.equal(R.priorityElf([grab, close, escaping], player), escaping);
  assert.equal(R.priorityElf([escaping, close, grab], player), escaping);
});

test('a seed replays the same random sequence', () => {
  const a = R.mulberry(42), b = R.mulberry(42), c = R.mulberry(43);
  const first = [a(), a(), a()];
  assert.deepEqual(first, [b(), b(), b()]);
  assert.notDeepEqual(first, [c(), c(), c()]);
  assert.ok(first.every(value => value >= 0 && value < 1));
});

test('waves introduce elf types gradually and put Jingles on every fifth', () => {
  assert.deepEqual(R.waveSpec(1).counts, {thief: 4, frost: 0, scout: 0, brute: 0});
  assert.ok(R.waveSpec(2).counts.frost > 0);
  assert.ok(R.waveSpec(3).counts.scout > 0);
  assert.ok(R.waveSpec(4).counts.brute > 0);
  for (let n = 1; n <= 30; n++) {
    const spec = R.waveSpec(n);
    assert.equal(spec.boss, n % 5 === 0);
    assert.equal(spec.bossHp > 0, spec.boss);
    assert.equal(spec.total, Object.values(spec.counts).reduce((sum, count) => sum + count, 0));
    assert.ok(spec.name);
  }
});

test('overtime keeps getting harder after the campaign', () => {
  for (let n = 2; n <= 30; n++) {
    const before = R.waveSpec(n - 1), now = R.waveSpec(n);
    assert.ok(now.speed >= before.speed);
    assert.ok(now.interval <= before.interval);
    assert.ok(now.concurrent >= before.concurrent);
    assert.ok(now.grab <= before.grab);
  }
  assert.equal(R.waveSpec(10).grab, 1);
  assert.ok(R.waveSpec(20).speed > R.waveSpec(10).speed + .4);
  assert.ok(R.waveSpec(15).bossHp > R.waveSpec(5).bossHp);
});

test('a wave queue holds exactly its spec and opens with thieves', () => {
  for (const n of [1, 4, 9, 15]) {
    const spec = R.waveSpec(n), queue = R.waveQueue(spec, R.mulberry(n));
    assert.equal(queue.length, spec.total);
    for (const type of Object.keys(spec.counts)) assert.equal(queue.filter(item => item === type).length, spec.counts[type]);
    assert.deepEqual(queue.slice(0, 2), ['thief', 'thief']);
  }
});

test('blitz ramps with the clock', () => {
  const rand = R.mulberry(3);
  const early = R.blitzSpawn(0, rand), late = R.blitzSpawn(80, rand);
  assert.equal(early.type, 'thief');
  assert.ok(late.interval < early.interval);
  assert.ok(late.concurrent > early.concurrent);
  assert.ok(late.speed > early.speed);
});

test('the combo multiplier steps every three tags and caps at eight', () => {
  assert.equal(R.comboMultiplier(0), 1);
  assert.equal(R.comboMultiplier(2), 1);
  assert.equal(R.comboMultiplier(3), 2);
  assert.equal(R.comboMultiplier(11), 4);
  assert.equal(R.comboMultiplier(500), 8);
});

test('every perk changes the stats it advertises', () => {
  for (const perk of R.PERKS) {
    const stats = R.applyPerk(R.baseStats(), perk.id);
    assert.notDeepEqual(stats, R.baseStats(), perk.id);
  }
  assert.throws(() => R.applyPerk(R.baseStats(), 'nope'));
  const twice = R.applyPerk(R.applyPerk(R.baseStats(), 'frostbite'), 'frostbite');
  assert.equal(twice.frostEvery, 4);
});

test('perk offers are distinct, respect caps and only restock after a loss', () => {
  const rand = R.mulberry(9);
  for (let i = 0; i < 50; i++) {
    const offer = R.offerPerks({}, rand, 0);
    assert.equal(offer.length, 3);
    assert.equal(new Set(offer.map(perk => perk.id)).size, 3);
    assert.ok(!offer.some(perk => perk.id === 'restock'));
  }
  const maxed = Object.fromEntries(R.PERKS.map(perk => [perk.id, perk.max]));
  assert.deepEqual(R.offerPerks(maxed, rand, 3), []);
  delete maxed.restock;
  assert.deepEqual(R.offerPerks(maxed, rand, 3).map(perk => perk.id), ['restock']);
  assert.deepEqual(R.offerPerks(maxed, rand, 0), []);
});

test('bounties come three at a time without repeats', () => {
  const picks = R.pickBounties(R.mulberry(5));
  assert.equal(picks.length, 3);
  assert.equal(new Set(picks.map(item => item.id)).size, 3);
  for (const item of R.BOUNTIES) assert.ok(item.goal > 0 && item.stat && item.text);
});

test('ranks climb with the score and name the next one', () => {
  assert.equal(R.rankFor('heist', 0).name, 'Lump of Coal');
  assert.equal(R.rankFor('heist', 0).next.name, 'Stocking Stuffer');
  assert.equal(R.rankFor('heist', 1e9).name, 'Krampus Legend');
  assert.equal(R.rankFor('heist', 1e9).next, null);
  assert.ok(R.rankFor('blitz', 30000).index > R.rankFor('blitz', 3999).index);
  for (const table of Object.values(R.RANKS)) for (let i = 1; i < table.length; i++) assert.ok(table[i][0] > table[i - 1][0]);
});

test('the leaderboard keeps the best five and reports where a run landed', () => {
  let list = [];
  for (const score of [500, 900, 100, 700, 300]) list = R.recordScore(list, {score}).list;
  assert.deepEqual(list.map(entry => entry.score), [900, 700, 500, 300, 100]);
  const top = R.recordScore(list, {score: 1000});
  assert.equal(top.place, 0);
  assert.equal(top.list.length, 5);
  assert.equal(R.recordScore(list, {score: 50}).place, -1);
  assert.equal(R.recordScore(null, {score: 5}).place, 0);
});

test('wave twists skip the early and boss waves and never repeat back to back', () => {
  const rand = R.mulberry(11);
  for (const n of [1, 2, 5, 10, 15]) for (let i = 0; i < 20; i++) assert.equal(R.pickMutator(n, rand, ''), null);
  const seen = new Set();
  let last = '', overtime = 0, campaign = 0;
  for (let i = 0; i < 400; i++) {
    const early = R.pickMutator(7, rand, last);
    if (early) { assert.notEqual(early.id, last); seen.add(early.id); last = early.id; campaign++; }
    const late = R.pickMutator(12, rand, last);
    if (late) { assert.notEqual(late.id, last); last = late.id; overtime++; }
  }
  assert.equal(seen.size, R.MUTATORS.length);
  assert.ok(overtime > campaign, 'overtime rolls twists more often');
  for (const twist of R.MUTATORS) assert.ok(twist.id && twist.name && twist.text);
});

test('difficulty levels bracket classic on every dial', () => {
  const {cozy, classic, naughty} = R.DIFFICULTY;
  assert.deepEqual([classic.speed, classic.grab, classic.interval, classic.score], [1, 1, 1, 1]);
  assert.ok(cozy.speed < 1 && naughty.speed > 1);
  assert.ok(cozy.grab > 1 && naughty.grab < 1);
  assert.ok(cozy.interval > 1 && naughty.interval < 1);
  assert.ok(cozy.score < 1 && naughty.score > 1);
});

test('the golden elf is a bonus target that never appears in a wave queue', () => {
  assert.equal(R.ELF_TYPES.gold.bonus, true);
  assert.ok(R.ELF_TYPES.gold.score > R.ELF_TYPES.brute.score);
  for (let n = 1; n <= 20; n++) assert.ok(!R.waveQueue(R.waveSpec(n), R.mulberry(n)).includes('gold'));
});

// A pretend device: frame time is whichever is longer, the display interval or the GPU's time for the pixels asked of it.
function device(governor, {vsync = 16.7, cost, seconds = 40}) {
  const changes = [];
  let last = 0;
  for (let t = 0; t < seconds; ) {
    const gpu = cost(governor.level, governor.scale), ms = Math.max(vsync, Math.ceil(gpu / vsync) * vsync);
    const change = governor.frame(ms);
    if (change) changes.push(change);
    t += ms / 1000; last = ms;
  }
  return {changes, last};
}

test('auto quality leaves a fast machine alone', () => {
  const g = R.createGovernor('high');
  const {changes} = device(g, {cost: () => 6});
  assert.equal(changes.length, 0); assert.equal(g.level, 'high'); assert.equal(g.scale, 1);
});

test('auto quality trades resolution for frame rate before it drops effects', () => {
  const g = R.createGovernor('high');
  // 26 ms at full resolution, scaling with pixel count: about 0.78 scale reaches 60 fps.
  const {changes, last} = device(g, {cost: (level, scale) => 26 * scale * scale});
  assert.equal(g.level, 'high'); assert.ok(g.scale < 1 && g.scale >= .6, 'scale ' + g.scale);
  assert.ok(last <= 17, 'holds 60 fps, got ' + last);
  assert.ok(changes.length <= 6, 'settles without thrashing: ' + changes.length);
});

test('auto quality steps down a level when the resolution floor is not enough', () => {
  const g = R.createGovernor('high');
  const {last} = device(g, {cost: (level, scale) => (level === 'high' ? 70 : level === 'medium' ? 40 : 14) * scale * scale, seconds: 60});
  assert.equal(g.level, 'medium'); assert.ok(last <= 17, 'got ' + last);
  const weak = R.createGovernor('high');
  device(weak, {cost: (level, scale) => (level === 'low' ? 30 : 120) * scale * scale, seconds: 60});
  assert.equal(weak.level, 'low'); assert.ok(weak.scale < 1);
});

test('auto quality stands down when fewer pixels do not help', () => {
  const g = R.createGovernor('high');
  // A browser capping the game at 30 fps: nothing the renderer does changes the frame time.
  const {changes} = device(g, {vsync: 33.4, cost: () => 5});
  assert.equal(g.locked, true); assert.equal(g.level, 'high'); assert.equal(g.scale, 1);
  assert.ok(changes.length <= 4, 'changes ' + changes.length);
});

test('auto quality ignores a long pause between frames', () => {
  const g = R.createGovernor('high');
  for (let i = 0; i < 200; i++) assert.equal(g.frame(i % 50 === 0 ? 4000 : 16.7), null);
});
