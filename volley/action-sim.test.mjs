import test from 'node:test';
import assert from 'node:assert/strict';
import './action-sim.js';

const S = globalThis.ActionSim;

// A game at level 2 with the weapon choice open.
function atChoice() {
  const state = S.createGame('weapons');
  state.xp = state.next;
  S.step(state, [0, 0, -1, 0, 0]);
  state.hero.hp = 999; state.gate = 999;
  return state;
}

test('the first level-up offers the three second weapons', () => {
  const state = S.createGame('weapon-offer');
  state.level = 1; state.xp = 0;
  // Force the level-up the way a kill would.
  state.xp = state.next; state.enemies.push({ id: 99, kind: 'spear', x: 210, y: 300, hp: 1, maxHp: 1, radius: 15, slow: 0, burn: 0, frozen: 0, cool: 999, attack: 0, charge: null, windup: 0 });
  for (let tick = 0; tick < 600 && state.phase === 'play'; tick += 1) S.step(state, [0, 0, -1, 0, 0]);
  assert.equal(state.phase, 'level');
  assert.deepEqual([...state.offers].sort(), ['ballista', 'oil', 'rain']);
  assert.equal(S.choose(state, 'oil'), true);
  assert.equal(state.weapon, 'oil');
});

test('the ballista pierces every raider on its line', () => {
  const state = atChoice();
  state.weapon = 'ballista'; state.weaponCool = 0;
  state.hero.x = 210; state.hero.y = 560;
  state.enemies = [100, 200, 300].map((y, id) => ({ id: id + 1, kind: 'spear', x: 210, y, hp: 5, maxHp: 5, radius: 15, slow: 0, burn: 0, frozen: 0, cool: 999, attack: 0, charge: null, windup: 0 }));
  state.queue = [{ kind: 'spear', delay: 9999 }];
  S.step(state, [0, 0, 900, 0, 1]);
  assert.equal(state.enemies.length, 0);
  assert.ok(state.weaponCool > 0);
});

test('boiling oil sets raiders at the gate burning and starts a cooldown', () => {
  const state = atChoice();
  state.weapon = 'oil'; state.weaponCool = 0;
  state.enemies = [{ id: 1, kind: 'shield', x: 100, y: S.GATE_Y - 20, hp: 40, maxHp: 40, radius: 16, slow: 0, burn: 0, frozen: 0, cool: 999, attack: 0, charge: null, windup: 0 }];
  state.queue = [{ kind: 'spear', delay: 9999 }];
  S.step(state, [0, 0, -1, 0, 1]);
  assert.ok(state.zones.length === 1);
  S.step(state, [0, 0, -1, 0, 0]);
  assert.ok(state.enemies[0].burn > 0);
  assert.equal(state.weaponCool, S.weaponCooldown(state) - 1);
});

test('a weapon button press is replayed by the server, and old five-part entries are refused', () => {
  const live = S.createGame('replay-weapon');
  live.inputs = [];
  live.weapon = 'rain'; live.weaponCool = 0;
  const copy = structuredClone(live);
  live.enemies = copy.enemies = [{ id: 1, kind: 'spear', x: 210, y: 200, hp: 99, maxHp: 99, radius: 15, slow: 0, burn: 0, frozen: 0, cool: 999, attack: 0, charge: null, windup: 0 }];
  for (let tick = 0; tick < 30; tick += 1) S.step(live, tick === 5 ? [0, 0, -1, 0, 1] : tick === 6 ? [0, 0, -1, 0, 0] : live.input);
  assert.ok(live.inputs.some(entry => entry.length === 6 && entry[5] === 1));
  const check = structuredClone(copy);
  check.inputs = [];
  assert.equal(S.replay(check, live.inputs, 30), true);
  assert.equal(check.zones.length, live.zones.length);
  assert.equal(S.replay(structuredClone(copy), [[0, 0, 0, -1, 0]], 5), false);
});

test('a charging runner that reaches the wall hits the gate instead of running behind it', () => {
  const state = S.createGame('runner-gate');
  state.hero.hp = 999; state.gate = 50; state.hero.x = 40;
  state.queue = [{ kind: 'spear', delay: 9999 }];
  state.enemies = [{ id: 1, kind: 'runner', x: 380, y: S.GATE_Y - 20, hp: 2, maxHp: 2, radius: 13, slow: 0, burn: 0, frozen: 0, cool: 999, attack: 0, charge: { vx: 0, vy: 5 }, windup: 0, stopAt: 100 }];
  for (let tick = 0; tick < 20; tick += 1) S.step(state, [0, 0, -1, 0, 0]);
  assert.equal(state.enemies.filter(enemy => enemy.kind === 'runner').length, 0);
  assert.ok(state.gate < 50);
});
