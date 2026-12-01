import assert from 'node:assert/strict';
import test from 'node:test';

await import('./sim.js');
const sim = globalThis.VolleySim;

// Takes the wanted upgrade when it is offered, otherwise the first card.
const pick = (state, wanted) => state.offers.includes(wanted) ? wanted : state.offers.find(id => id !== 'frost');

function play(seed, angleFor, upgrade = 'quiver', limit = 200, check) {
  const state = sim.createGame(seed);
  for (let turn = 0; turn < limit && state.phase !== 'over'; turn++) {
    if (state.phase === 'upgrade') assert.ok(sim.choose(state, pick(state, upgrade)));
    assert.ok(sim.fire(state, angleFor(turn)));
    while (state.phase === 'flying') {
      sim.step(state);
      check?.(state);
    }
  }
  return state;
}

const sweep = turn => 150 + (turn * 370) % 1500;

test('the same seed gives the same waves', () => {
  assert.deepEqual(sim.createWave('room-1', 7), sim.createWave('room-1', 7));
  assert.notDeepEqual(
    Array.from({ length: 10 }, (_, i) => sim.createWave('room-1', i + 1)),
    Array.from({ length: 10 }, (_, i) => sim.createWave('room-2', i + 1)));
});

test('how a player aims never changes the waves', () => {
  for (const state of [play('fair', () => 300, 'quiver', 8), play('fair', sweep, 'rockfall', 8)]) {
    const fresh = sim.createWave('fair', state.wave);
    assert.deepEqual(
      state.blocks.filter(block => block.row === 1).map(({ col, maxHp }) => [col, maxHp]),
      fresh.blocks.map(({ col, maxHp }) => [col, maxHp]));
  }
});

test('a replay reproduces the score', () => {
  for (const seed of ['a', 'b', 'c']) {
    const state = play(seed, sweep);
    assert.deepEqual(sim.replay(seed, state.actions),
      { score: state.score, wave: state.wave, over: state.phase === 'over', won: false });
  }
});

test('a replay rejects inputs the game would not accept', () => {
  for (const actions of [
    null, [['fire', 10]], [['fire', 900.5]], [['fire', '900']], [['upgrade', 'quiver']],
    [['teleport', 1]], [null], Array(2001).fill(['fire', 900])
  ]) assert.throws(() => sim.replay('a', actions), /Invalid replay/);
});

test('arrows stay inside the field and every run ends', () => {
  const state = play('bounds', sweep, 'broadhead', 200, current => {
    for (const arrow of current.flying) {
      assert.ok(arrow.x >= sim.RADIUS && arrow.x <= sim.WIDTH - sim.RADIUS);
      assert.ok(arrow.y >= sim.RADIUS && Number.isInteger(arrow.y) && Number.isInteger(arrow.x));
    }
  });
  assert.equal(state.phase, 'over');
  assert.equal(sim.fire(state, 900), false);
});

test('a boss arrives on wave 10', () => {
  assert.equal(sim.createWave('boss', 10).blocks.filter(block => block.kind === 'boss').length, 1);
});

// Puts a run at an upgrade screen with the wanted cards on offer.
function offer(state, ...ids) {
  state.phase = 'upgrade';
  state.offers = ids;
  return state;
}

const raider = (col, row, hp, extra) => ({ col, span: 1, row, hp, maxHp: hp, kind: 'raider', ...extra });

// A run whose field holds only the given raiders.
function field(blocks, extra) {
  return Object.assign(sim.createGame('field'), { blocks, pickups: [] }, extra);
}

test('upgrades do what they say', () => {
  const state = sim.createGame('upgrade');
  assert.ok(sim.choose(offer(state, 'quiver'), 'quiver'));
  assert.equal(state.arrows, 8);
  for (const [id, field, value] of [['broadhead', 'boost', 3], ['pierce', 'pierce', 2], ['fire', 'fire', 2],
    ['frost', 'frost', 1], ['palisade', 'shields', 1], ['giant', 'giant', true], ['banner', 'banner', true]]) {
    assert.ok(sim.choose(offer(state, id), id));
    assert.equal(state[field], value, id);
    assert.deepEqual(state.offers, []);
  }
  const health = state.blocks.reduce((sum, block) => sum + block.hp, 0);
  const events = [];
  assert.ok(sim.choose(offer(state, 'rockfall'), 'rockfall', events));
  assert.equal(state.blocks.length, 0);
  assert.equal(state.score, health * 10);
  assert.equal(state.arrows, 9);
  assert.deepEqual(events, [{ type: 'upgrade', upgrade: 'rockfall', points: health * 10 }]);
});

test('only an offered upgrade can be taken', () => {
  const state = offer(sim.createGame('offered'), 'quiver', 'fire', 'frost');
  assert.equal(sim.choose(state, 'palisade'), false);
  assert.ok(sim.choose(state, 'fire'));
  assert.equal(sim.choose(state, 'quiver'), false);
});

test('everyone on a seed is offered the same three different cards', () => {
  const seen = new Set();
  for (let wave = 0; wave <= 25; wave += 5) {
    const offers = sim.offersFor(sim.createGame('shared'), wave);
    assert.deepEqual(offers, sim.offersFor(sim.createGame('shared'), wave));
    assert.equal(new Set(offers).size, 3);
    offers.forEach(id => seen.add(id));
  }
  assert.ok(seen.size > 3);
  for (let wave = 0; wave < 200; wave += 5) {
    const offers = sim.offersFor({ seed: 'owned', giant: true, banner: true }, wave);
    assert.ok(!offers.includes('giant') && !offers.includes('banner'));
  }
});

test('an upgrade screen follows every fifth wave', () => {
  const state = sim.createGame('fifth', { waveLimit: 0 });
  state.shields = 99;
  while (state.phase === 'aim') sim.apply(state, ['fire', 900]);
  assert.equal(state.phase, 'upgrade');
  assert.equal(state.wave, 6);
  assert.deepEqual(state.offers, sim.offersFor(state, 5));
});

test('a palisade stops one breach', () => {
  const state = field([raider(0, sim.ROWS - 2, 9999)], { shields: 1 });
  const events = [];
  sim.fire(state, 900);
  while (state.phase === 'flying') sim.step(state, events);
  assert.equal(state.phase, 'aim');
  assert.equal(state.shields, 0);
  assert.ok(events.some(event => event.type === 'shield'));
  assert.ok(state.blocks.every(block => block.row < sim.ROWS - 1));
});

test('frost holds the raiders and brings no new wave', () => {
  const state = field([raider(0, sim.ROWS - 2, 9999)], { frost: 1 });
  sim.apply(state, ['fire', 900]);
  assert.equal(state.phase, 'aim');
  assert.equal(state.wave, 1);
  assert.equal(state.blocks[0].row, sim.ROWS - 2);
  sim.apply(state, ['fire', 900]);
  assert.equal(state.phase, 'over');
});

test('a keg blasts its neighbours and sets off other kegs', () => {
  const keg = (col, row) => raider(col, row, 1, { kind: 'keg', power: 50 });
  const state = field([keg(3, 3), keg(4, 3), raider(5, 2, 40), raider(0, 3, 40)]);
  const events = [];
  sim.fire(state, 900);
  while (state.phase === 'flying') sim.step(state, events);
  assert.equal(events.filter(event => event.type === 'explode').length, 2);
  assert.deepEqual(state.blocks.filter(block => block.row === 4 && block.col !== 0).length, 0);
  assert.equal(state.blocks.find(block => block.col === 0 && block.row === 4).hp, 40);
});

test('a shield stops arrows from below unless they pierce', () => {
  const shield = () => raider(3, 3, 100000, { kind: 'shield' });
  const plain = field([shield()]);
  sim.apply(plain, ['fire', 900]);
  assert.equal(plain.blocks.find(block => block.kind === 'shield' && block.row === 4).hp, 100000);
  const pierced = field([shield()], { pierce: 1 });
  sim.apply(pierced, ['fire', 900]);
  assert.ok(pierced.blocks.find(block => block.kind === 'shield' && block.row === 4).hp < 100000);
});

test('a shaman heals its neighbours but not itself', () => {
  const state = field([
    raider(0, 2, 100, { hp: 10 }),
    raider(1, 2, 100, { hp: 10, kind: 'shaman' }),
    raider(5, 2, 100, { hp: 10 })
  ], { arrows: 0 });
  sim.apply(state, ['fire', 900]);
  const at = col => state.blocks.find(block => block.col === col && block.row === 3).hp;
  assert.deepEqual([at(0), at(1), at(5)], [35, 10, 10]);
});

test('fire, giant slayer and the war banner add damage and score', () => {
  const burning = field([raider(3, 3, 100), raider(4, 3, 100)], { fire: 1, arrows: 1 });
  sim.apply(burning, ['fire', 900]);
  assert.ok(burning.blocks.find(block => block.col === 4 && block.row === 4).hp < 100);
  const armored = () => field([raider(3, 3, 1000, { kind: 'armored' })], { arrows: 1 });
  const [normal, giant] = [armored(), Object.assign(armored(), { giant: true })];
  sim.apply(normal, ['fire', 900]);
  sim.apply(giant, ['fire', 900]);
  assert.ok(giant.score > normal.score);
  assert.equal(sim.multiplierFor(12, false), 2);
  assert.equal(sim.multiplierFor(12, true), 3);
});

test('talents change the start of a run, within their limits', () => {
  const state = sim.createGame('talent', { talents: { quiver: 99, eye: 1, headstart: 1 } });
  assert.equal(state.arrows, 8);
  assert.equal(state.phase, 'upgrade');
  assert.equal(state.offers.length, 3);
  assert.ok(sim.choose(state, state.offers[0]));
  assert.equal(state.phase, 'aim');
  assert.equal(sim.createGame('talent').arrows, 5);
});

test('every new raider appears, and bosses take turns', () => {
  const kinds = new Set();
  for (let wave = 1; wave <= 30; wave += 1) {
    for (const seed of ['a', 'b', 'c', 'd']) {
      for (const block of sim.createWave(seed, wave).blocks) kinds.add(block.variant ?? block.kind);
    }
  }
  assert.deepEqual([...kinds].sort(), ['armored', 'chief', 'keg', 'raider', 'shaman', 'shield', 'warden', 'warlord']);
  assert.ok(sim.createWave('a', 5).blocks.every(block => ['raider'].includes(block.kind)));
});

test('a run saved under older rules can continue', () => {
  const old = sim.createGame('old', { waveLimit: 30 });
  for (const name of ['pierce', 'fire', 'frost', 'shields', 'giant', 'banner', 'offers', 'talents']) delete old[name];
  Object.assign(old, { wave: 6, phase: 'upgrade' });
  const state = sim.restore(old);
  assert.equal(state.offers.length, 3);
  assert.ok(sim.choose(state, state.offers[0]));
  assert.ok(sim.apply(state, ['fire', 900]));
});

test('a replay includes upgrade rewards', () => {
  const state = play('crush', sweep, 'rockfall');
  assert.ok(state.actions.some(([type]) => type === 'upgrade'));
  assert.equal(sim.replay('crush', state.actions).score, state.score);
});

test('a match is won by surviving the volley against the last wave', () => {
  const state = sim.createGame('match', { waveLimit: 2 });
  sim.apply(state, ['fire', 900]);
  assert.equal(state.phase, 'aim');
  const before = state.score;
  const copy = structuredClone(state);
  sim.apply(state, ['fire', 900]);
  assert.equal(state.phase, 'over');
  assert.equal(state.won, true);
  assert.equal(state.wave, 2);
  assert.ok(state.score >= before + sim.VICTORY_BONUS);
  assert.equal(sim.apply(state, ['fire', 900]), false);
  // The same position without a limit simply goes on.
  copy.waveLimit = 0;
  sim.apply(copy, ['fire', 900]);
  assert.equal(copy.wave, 3);
});

test('a raider crossing the gate loses even on the last wave', () => {
  const state = sim.createGame('breach', { waveLimit: 1 });
  state.blocks.push({ col: 0, span: 1, row: sim.ROWS - 2, hp: 9999, maxHp: 9999, kind: 'raider' });
  sim.apply(state, ['fire', 900]);
  assert.equal(state.phase, 'over');
  assert.equal(state.won, false);
});

test('a saved state continues exactly like the original', () => {
  const state = sim.createGame('saved', { waveLimit: sim.MATCH_WAVES });
  for (let turn = 0; turn < 6; turn++) {
    sim.apply(state, state.phase === 'upgrade' ? ['upgrade', state.offers[0]] : ['fire', sweep(turn)]);
  }
  const copy = JSON.parse(JSON.stringify(state));
  for (let turn = 6; turn < 14 && state.phase !== 'over'; turn++) {
    const action = state.phase === 'upgrade' ? ['upgrade', state.offers[1]] : ['fire', sweep(turn)];
    assert.ok(sim.apply(state, action) && sim.apply(copy, action));
  }
  assert.deepEqual(copy, JSON.parse(JSON.stringify(state)));
});

test('a campaign level starts from its own settings', () => {
  sim.LEVELS.forEach((level, index) => {
    const state = sim.createGame(`campaign-${index + 1}`, { level: index + 1 });
    assert.equal(state.waveLimit, level.waves);
    assert.equal(state.arrows, level.arrows);
    for (let wave = 1; wave <= level.waves; wave += 1) {
      for (const block of sim.createWave(state.seed, wave, index + 1).blocks) {
        if (block.kind === 'boss') assert.ok(wave === level.waves && block.variant === level.boss);
        else assert.ok(block.kind === 'raider' || level.kinds.includes(block.kind), `${level.name}: ${block.kind}`);
      }
    }
    if (level.boss) assert.ok(sim.createWave(state.seed, level.waves, index + 1).blocks.some(block => block.variant === level.boss));
  });
});

test('a level is won only when no wave is left and the field is clear', () => {
  const state = sim.createGame('campaign-1', { level: 1 });
  Object.assign(state, { wave: state.waveLimit, blocks: [raider(0, 2, 99999)], pickups: [] });
  sim.apply(state, ['fire', 900]);
  assert.equal(state.phase, 'aim');
  assert.equal(state.wave, state.waveLimit);
  assert.equal(state.blocks.length, 1);
  Object.assign(state, { blocks: [raider(3, 3, 1)] });
  sim.apply(state, ['fire', 900]);
  assert.equal(state.won, true);
  assert.equal(sim.stars(state), 3);
});

test('stars fall as a level takes more volleys', () => {
  const done = volleys => sim.stars({ level: 1, won: true, waveLimit: 4, volleys });
  assert.deepEqual([4, 5, 6, 7, 8].map(done), [3, 3, 2, 2, 1]);
  assert.equal(sim.stars({ level: 1, won: false, waveLimit: 4, volleys: 4 }), 0);
});

test('rockfall can finish a level', () => {
  const state = sim.createGame('campaign-2', { level: 2 });
  Object.assign(state, { wave: state.waveLimit, phase: 'upgrade', offers: ['rockfall'], blocks: [raider(0, 4, 5)] });
  assert.ok(sim.apply(state, ['upgrade', 'rockfall']));
  assert.equal(state.phase, 'over');
  assert.equal(state.won, true);
});

test('broken raiders are counted for missions', () => {
  const state = field([raider(3, 3, 1, { kind: 'keg', power: 50 }), raider(4, 3, 10, { kind: 'shaman' })]);
  sim.apply(state, ['fire', 900]);
  assert.deepEqual(state.stats, { keg: 1, shaman: 1, shield: 0, boss: 0 });
  assert.equal(state.volleys, 1);
});
