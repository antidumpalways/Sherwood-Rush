import assert from 'node:assert/strict';
import test from 'node:test';

await import('./sim.js');
const sim = globalThis.VolleySim;

function play(seed, angleFor, upgrade = 'quiver', limit = 200, check) {
  const state = sim.createGame(seed);
  for (let turn = 0; turn < limit && state.phase !== 'over'; turn++) {
    if (state.phase === 'upgrade') sim.choose(state, upgrade);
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

test('upgrades do what they say', () => {
  const state = sim.createGame('upgrade');
  state.phase = 'upgrade';
  assert.ok(sim.choose(state, 'quiver'));
  assert.equal(state.arrows, 8);
  state.phase = 'upgrade';
  assert.ok(sim.choose(state, 'broadhead'));
  assert.equal(state.boost, 3);
  state.phase = 'upgrade';
  const health = state.blocks.reduce((sum, block) => sum + block.hp, 0);
  const events = [];
  assert.ok(sim.choose(state, 'rockfall', events));
  assert.equal(state.blocks.length, 0);
  assert.equal(state.score, health * 10);
  assert.equal(state.arrows, 9);
  assert.deepEqual(events, [{ type: 'upgrade', upgrade: 'rockfall', points: health * 10 }]);
});

test('a replay includes upgrade rewards', () => {
  const state = play('crush', sweep, 'rockfall');
  assert.ok(state.actions.some(([type, value]) => type === 'upgrade' && value === 'rockfall'));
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
    sim.apply(state, state.phase === 'upgrade' ? ['upgrade', 'quiver'] : ['fire', sweep(turn)]);
  }
  const copy = JSON.parse(JSON.stringify(state));
  for (let turn = 6; turn < 14 && state.phase !== 'over'; turn++) {
    const action = state.phase === 'upgrade' ? ['upgrade', 'rockfall'] : ['fire', sweep(turn)];
    assert.ok(sim.apply(state, action) && sim.apply(copy, action));
  }
  assert.deepEqual(copy, JSON.parse(JSON.stringify(state)));
});
