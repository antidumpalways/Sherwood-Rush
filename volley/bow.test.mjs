import test from "node:test";
import assert from "node:assert/strict";

await import("./action-sim.js");
const sim = globalThis.ActionSim;

const run = (state, move, ticks, events = []) => {
  for (let index = 0; index < ticks; index += 1) sim.step(state, move, events);
  return events;
};
const hold = [0, 0, 900, 0, 0, 0];
const idle = [0, 0, -1, 0, 0, 0];
// A run on the trial level with one raider of a kind straight ahead of the archer and nothing else coming.
function lane(kind = "spear") {
  const state = sim.createGame("bow", { stage: 1 });
  state.queue = [{ kind: "spear", delay: 1e9 }];
  state.barrels = [];
  const radius = sim.KINDS[kind].radius;
  state.enemies = [{ id: 999, kind, variant: null, x: state.hero.x, y: 200, hp: 20, maxHp: 20, radius, cool: 30, slow: 0, burn: 0, frozen: 0,
    stopAt: kind === "bowman" ? 150 : null, attack: 0, charge: null, windup: 0, stagger: 0, resist: 0, empowered: false, locked: false, target: false, climbing: false, climbTime: 0, swing: 0 }];
  return state;
}

test("holding draws the bow and letting go looses a strong arrow", () => {
  const state = lane();
  run(state, hold, sim.BOW.full);
  assert.equal(state.arrows.length, 0);
  const events = run(state, idle, 1);
  const shot = events.find(event => event.type === "shoot");
  assert.equal(shot.drawn, true);
  assert.equal(shot.perfect, true);
  run(state, idle, 40);
  assert.equal(state.enemies[0].hp, 20 - (sim.BOW.damage + 1));
  assert.equal(state.chain, 1);
});

test("letting go too early shoots nothing", () => {
  const state = lane();
  run(state, hold, sim.BOW.min - 1);
  const events = run(state, idle, 1);
  assert.ok(!events.some(event => event.type === "shoot"));
});

test("only a full draw gets through a shield", () => {
  const quick = lane("shield");
  run(quick, hold, sim.BOW.min);
  run(quick, idle, 45);
  assert.equal(quick.enemies[0].hp, 20);
  const full = lane("shield");
  run(full, hold, sim.BOW.full);
  run(full, idle, 45);
  assert.ok(full.enemies[0].hp < 20);
});

test("a full draw stops a bowman about to shoot", () => {
  const state = lane("bowman");
  state.enemies[0].cool = 100;
  run(state, hold, sim.BOW.full);
  const events = run(state, idle, 45);
  assert.ok(events.some(event => event.type === "interrupt"));
  assert.ok(!events.some(event => event.type === "bolt"));
});

test("a miss breaks the chain and the archer's own shots leave it alone", () => {
  const state = lane();
  state.chain = 5;
  run(state, idle, 200);
  assert.equal(state.chain, 5);
  run(state, [0, 0, 100, 0, 0, 0], sim.BOW.full);
  run(state, idle, 200);
  assert.equal(state.chain, 0);
});

test("a dodge lets the string go without shooting", () => {
  const state = lane();
  run(state, hold, 20);
  run(state, [0, 0, 900, 1, 0, 0], 1);
  assert.equal(state.hero.draw, 0);
});

test("the first level is made of squads only", () => {
  const trial = sim.createGame("bow", { stage: 1 });
  assert.ok(trial.queue.every(order => order.squad !== undefined));
});

test('every campaign level hands the bow to the player and sends raiders in squads', () => {
  sim.LEVELS.forEach((level, index) => {
    const state = sim.createGame('all', { stage: index + 1 });
    assert.equal(state.bow, true, level.name);
    const marching = state.queue.filter(order => order.kind !== 'boss');
    assert.ok(marching.some(order => order.squad !== undefined && order.delay === 12), level.name);
  });
  assert.equal(sim.createGame('room', { tier: 3 }).bow, false);
});
