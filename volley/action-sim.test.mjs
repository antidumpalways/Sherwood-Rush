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
  assert.ok(!state.enemies.some(enemy => enemy.id === 2));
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
  assert.ok(live.inputs.some(entry => entry.length === 7 && entry[5] === 1));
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

test('an endless run can continue once with half the hearts and gate; ranked runs cannot', () => {
  const state = S.createGame('continue', { endless: true });
  state.phase = 'over'; state.hero.hp = 0; state.gate = 3;
  assert.equal(S.revive(state), true);
  assert.equal(state.phase, 'play');
  assert.equal(state.hero.hp, Math.ceil(state.hero.maxHp / 2));
  assert.equal(state.gate, Math.ceil(state.gateMax / 2));
  state.phase = 'over';
  assert.equal(S.revive(state), false);
  const room = S.createGame('continue-room', { tier: 0 });
  room.phase = 'over';
  assert.equal(S.revive(room), false);
});

test('battlefields change Play only; ranked runs stay on the Castle Wall', () => {
  const night = S.createGame('field', { endless: true, place: 'night' });
  assert.equal(night.place, 'night');
  assert.ok(night.mods.speed > 1 && night.mods.score > 1);
  const room = S.createGame('field-room', { tier: 3, place: 'night' });
  assert.equal(room.place, 'wall');
  assert.equal(room.mods.speed, 1);
});

test('campaign levels use their own foes, boss and stars', () => {
  const first = S.createGame('c1', { stage: 1 });
  assert.equal(first.waveLimit, 3);
  assert.ok(first.queue.every(order => order.kind === 'spear'));
  const sheriff = S.createGame('c4', { stage: 4 });
  assert.ok(!sheriff.queue.some(order => order.kind === 'boss'), 'the boss waits for the last wave');
  assert.equal(S.stars(first), 0);
  Object.assign(first, { won: true, phase: 'over' });
  assert.equal(S.stars(first), 3);
  first.gate = 1;
  assert.equal(S.stars(first), 2);
  assert.equal(S.createGame('r', { tier: 3, stage: 4 }).stage, 0);
});

test('the quiver reloads by itself, and a well-timed press is rewarded once', () => {
  const state = S.createGame('reload', { endless: true });
  const events = [];
  const hold = reload => S.step(state, [0, 0, -1, 0, 0, reload], events);
  state.hero.arrows = 5;
  hold(1);
  assert.ok(state.hero.reload > 0, 'a press starts an early reload');
  while (state.hero.reload < S.QUIVER.from) hold(0);
  hold(1);
  assert.deepEqual([state.hero.reload, state.hero.arrows, state.hero.charged > 0], [0, S.QUIVER.size, true]);
  state.hero.arrows = 5;
  hold(0);
  hold(1);
  hold(0);
  hold(1);
  hold(0);
  while (state.hero.reload > 0 && state.hero.reload < S.QUIVER.from) hold(0);
  hold(1);
  assert.ok(state.hero.reload > 0, 'a second try in the same reload does nothing');
  for (let tick = 0; tick < S.QUIVER.ticks; tick += 1) hold(0);
  assert.equal(state.hero.reload, 0);
});

test('talents take a long while to max out, and the new ones work', () => {
  const total = S.TALENTS.reduce((sum, talent) => sum + talent.costs.reduce((a, b) => a + b, 0), 0);
  assert.ok(total > 60000, `total ${total}`);
  const plain = S.createGame('t', { endless: true });
  const kitted = S.createGame('t', { endless: true, talents: { quiver: 3, engineer: 3 } });
  assert.equal(S.quiverSize(kitted), S.quiverSize(plain) + 6);
  assert.equal(kitted.hero.arrows, S.quiverSize(kitted));
  plain.weapon = kitted.weapon = 'ballista';
  assert.ok(S.weaponCooldown(kitted) < S.weaponCooldown(plain));
});

test('a long backlog goes up in pieces that each fit one request and replay to the same run', () => {
  const played = S.createGame('backlog', { tier: 3 });
  let picks = 0;
  // A stick that twitches without moving logs every tick, the largest log there is, while the archer still shoots.
  for (let tick = 0; tick < 9000 && played.phase !== 'over'; tick += 1) {
    if (played.phase === 'level') {
      S.choose(played, played.offers[0]);
      picks += 1;
    }
    S.step(played, [tick % 2, 0, -1, 0, 0, 0]);
  }
  assert.ok(picks > 0 && played.tick > 2000, `picks ${picks}, ticks ${played.tick}`);
  for (const size of [1200, 7]) {
    const server = S.createGame('backlog', { tier: 3 });
    let sent = 0;
    while (server.tick < played.tick || sent < played.inputs.length) {
      const { upto, count, inputs } = S.nextChunk(played, server.tick, sent, size);
      assert.ok(JSON.stringify(inputs).length < 60_000, 'one piece fits the 64 KB request limit');
      assert.ok(S.replay(server, inputs, upto), `piece up to ${upto}`);
      sent = count;
    }
    assert.deepEqual({ ...server, inputs: [] }, { ...played, inputs: [] });
  }
});

test("opening pick: three cards before the first raider, two rerolls, and the log replays", () => {
  const sim = globalThis.ActionSim;
  const start = () => sim.createGame("opening", { opening: true });
  const state = start();
  assert.equal(state.phase, "level");
  assert.equal(state.offers.length, 3);
  assert.ok(!state.offers.includes("mend"));
  const rng = state.rng;
  const first = [...state.offers];
  assert.ok(sim.reroll(state));
  assert.ok(state.offers.every(id => !first.includes(id)));
  assert.equal(state.rng, rng, "a reroll must not change which raiders come");
  assert.ok(sim.reroll(state));
  assert.equal(sim.reroll(state), false);
  assert.ok(sim.choose(state, state.offers[0]));
  assert.equal(state.phase, "play");
  for (let index = 0; index < 120 && state.phase === "play"; index += 1) sim.step(state, [0, 0, -1, 0, 0, 0]);
  const server = start();
  assert.ok(sim.replay(server, state.inputs, state.tick));
  assert.deepEqual([server.tick, server.score, server.perks, server.rerolls], [state.tick, state.score, state.perks, 0]);
});

test("opening pick: everyone with the same seed sees the same cards after a reroll", () => {
  const sim = globalThis.ActionSim;
  const cards = () => {
    const state = sim.createGame("room-seed", { tier: 3, opening: true });
    sim.reroll(state);
    return state.offers;
  };
  assert.deepEqual(cards(), cards());
});

// A boss alone on the field, far from dying, with the archer out of harm.
function duel(variant, patch = {}) {
  const state = S.createGame(`duel-${variant}`);
  state.queue = [{ kind: 'spear', delay: 1e9 }];
  state.hero.hp = 1e6; state.gate = 1e6;
  state.hero.arrows = 0; state.hero.reload = 0;
  const boss = { id: 500, kind: 'boss', variant, x: 210, y: 120, hp: 1000, maxHp: 1000, radius: 40, cool: 1, slow: 0, burn: 0, frozen: 0, stopAt: 145, attack: 0, charge: null, windup: 0, ...patch };
  state.enemies.push(boss);
  return { state, boss };
}

// Runs until `ticks` have passed, keeping the archer from shooting back.
function watch(state, ticks) {
  const events = [];
  for (let tick = 0; tick < ticks && state.phase === 'play'; tick += 1) {
    state.hero.cool = 99;
    S.step(state, [0, 0, -1, 0, 0, 0], events);
  }
  return events;
}

test('each boss has its own attacks, and new ones below half health', () => {
  const used = (variant, phase) => {
    const { state, boss } = duel(variant, { phase });
    return new Set(watch(state, 3000).filter(event => event.type === 'boss-attack' && event.enemy === boss).map(event => event.attack));
  };
  assert.deepEqual([...used('warlord', 1)].sort(), ['muster', 'rain', 'volley']);
  assert.deepEqual([...used('warlord', 2)].sort(), ['muster', 'sweep', 'volley']);
  assert.deepEqual([...used('warden', 1)].sort(), ['charge', 'ring']);
  assert.deepEqual([...used('warden', 2)].sort(), ['charge', 'ring', 'throw']);
  assert.deepEqual([...used('chief', 1)].sort(), ['leap', 'spiral', 'summon']);
  assert.deepEqual([...used('chief', 2)].sort(), ['leap', 'mirror', 'spiral', 'summon']);
});

test('dropping to half health changes a boss once', () => {
  const { state, boss } = duel('warlord', { hp: 501, cool: 999 });
  state.arrows.push({ x: 210, y: 165, vx: 0, vy: -9, bounces: 0, pierce: 0, life: 60, hit: [], bonus: 0 });
  const events = watch(state, 30);
  assert.equal(boss.phase, 2);
  assert.equal(events.filter(event => event.type === 'boss-phase').length, 1);
});

test('the Sheriff leaves a gap in his sweep', () => {
  const { state } = duel('warlord', { phase: 2 });
  watch(state, 1);
  assert.equal(state.marks.length, 6);
});

test('the Black Knight turns arrows aside until he is left open', () => {
  const shot = open => {
    const { state, boss } = duel('warden', { cool: 999, open });
    state.arrows.push({ x: 210, y: 180, vx: 0, vy: -9, bounces: 0, pierce: 0, life: 60, hit: [], bonus: 0 });
    watch(state, 20);
    return boss.hp < boss.maxHp;
  };
  assert.equal(shot(0), false);
  assert.equal(shot(100), true);
});

test('the thrown shield comes back to the knight', () => {
  const { state, boss } = duel('warden', { phase: 2 });
  watch(state, 1);
  assert.equal(state.bolts.filter(item => item.shield).length, 1);
  assert.ok(boss.open > 0);
  boss.cool = 1e6;
  watch(state, 400);
  assert.equal(state.bolts.filter(item => item.shield).length, 0);
  assert.equal(boss.open, 0);
});

test("Sir Guy's caltrops bite only after they settle", () => {
  const { state } = duel('chief', { cool: 1e6 });
  state.traps.push({ x: state.hero.x, y: state.hero.y, radius: S.TRAP.radius, timer: S.TRAP.life, total: S.TRAP.life });
  const hp = state.hero.hp;
  watch(state, S.TRAP.arm - 2);
  assert.equal(state.hero.hp, hp);
  watch(state, 4);
  assert.equal(state.hero.hp, hp - 1);
  assert.equal(state.traps.length, 0);
});

test('the shadows of Sir Guy give nothing and fall with him', () => {
  const { state, boss } = duel('chief', { phase: 2 });
  watch(state, 1);
  const shadows = state.enemies.filter(enemy => enemy.decoy);
  assert.equal(shadows.length, 2);
  boss.cool = 1e6;
  const shoot = target => {
    target.hp = 1;
    state.arrows.push({ x: target.x, y: target.y + 45, vx: 0, vy: -9, bounces: 0, pierce: 0, life: 60, hit: [], bonus: 0 });
    watch(state, 12);
  };
  shoot(shadows[0]);
  assert.deepEqual([state.kills, state.score], [0, 0]);
  shoot(boss);
  assert.equal(state.kills, 1);
  assert.ok(!state.enemies.some(enemy => enemy.kind === 'boss'));
});

test('aturan tournament ganti harian dan bisa digabung', () => {
  const S = globalThis.ActionSim;
  const days = Array.from({ length: 40 }, (_, i) => S.tournamentRule('cup', `2027-02-${i}`));
  assert.ok(days.every(id => S.ruleInfo(id)));
  assert.ok(days.some(id => id.includes('+')) && days.some(id => !id.includes('+')));
  assert.ok(new Set(days).size > 6);
  assert.equal(S.tournamentRule('cup', 'x'), S.tournamentRule('cup', 'x'));
  const both = S.createGame('a', { rule: 'glass+giants' });
  assert.equal(both.hero.hp, 3);
  assert.equal(both.mods.hp, S.DAILY.giants.hp);
  assert.equal(both.mods.score, S.DAILY.glass.score);
  assert.equal(S.ruleInfo('giants+nothing'), null);
});

test('with two arrows a shot, a standing archer still hits a far raider', () => {
  const state = S.createGame('twin', { stage: 1 });
  state.phase = 'play';
  state.offers = [];
  state.queue = [];
  state.perks.multi = 1;
  state.enemies = [{ id: 999, kind: 'spear', variant: null, x: state.hero.x, y: 80, hp: 3, maxHp: 3, radius: 15, cool: 9999, slow: 0, burn: 0, frozen: 9999, stopAt: null, attack: 0, charge: null, windup: 0 }];
  for (let i = 0; i < 300 && state.enemies.some(enemy => enemy.id === 999); i += 1) S.step(state, [0, 0, -1, 0, 0, 0]);
  assert.ok(!state.enemies.some(enemy => enemy.id === 999));
});

const quiet = state => Object.assign(state, { nextId: 100, phase: 'play', offers: [], queue: [], enemies: [], barrels: [], fires: [], chest: null, villagers: [] });
const foe = (id, kind, x, y, extra = {}) => ({ id, kind, variant: null, x, y, hp: 3, maxHp: 3, radius: S.KINDS[kind].radius, cool: 9999, slow: 0, burn: 0, frozen: 0, stopAt: null, attack: 0, charge: null, windup: 0, ...extra });

test('an aimed arrow sets off a barrel, which hurts everyone close', () => {
  const state = quiet(S.createGame('barrel', { stage: 1 }));
  state.barrels = [{ id: 1, x: state.hero.x, y: 300 }];
  state.enemies = [foe(2, 'spear', state.hero.x + 60, 300, { frozen: 9999 })];
  for (let i = 0; i < 120 && state.barrels.some(barrel => barrel.id === 1); i += 1) S.step(state, [0, 0, i % 40 < 30 ? 900 : -1, 0, 0, 0]);
  assert.ok(!state.barrels.some(barrel => barrel.id === 1));
  assert.ok(!state.enemies.some(enemy => enemy.id === 2));
});

test('a chest pays when the archer reaches it', () => {
  const state = quiet(S.createGame('chest', { stage: 2 }));
  state.enemies = [foe(2, 'spear', 40, 40, { frozen: 9999 })];
  state.hero.hp = 3;
  state.chest = { x: state.hero.x, y: state.hero.y, timer: 100 };
  S.step(state, [0, 0, -1, 0, 0, 0]);
  assert.equal(state.chest, null);
  assert.equal(state.hero.hp, 4);
});

test('a villager caught by a raider costs the gate', () => {
  const state = quiet(S.createGame('escort', { stage: 3 }));
  state.enemies = [foe(2, 'spear', 200, 300, { frozen: 9999 })];
  state.villagers = [{ id: 3, x: 200, y: 300, vx: .65 }];
  const gate = state.gate;
  S.step(state, [0, 0, -1, 0, 0, 0]);
  assert.equal(state.gate, gate - 2);
});

test('bringing down the hunted commander ends the fight', () => {
  const state = quiet(S.createGame('hunt', { stage: 9 }));
  state.wave = state.waveLimit;
  state.queue = [{ kind: 'spear', delay: 500 }];
  state.enemies = [foe(2, 'captain', state.hero.x, 200, { hp: 1, target: true, frozen: 9999 }), foe(3, 'spear', 40, 60, { frozen: 9999 })];
  for (let i = 0; i < 120 && state.phase === 'play'; i += 1) S.step(state, [0, 0, -1, 0, 0, 0]);
  assert.equal(state.won, true);
});

test('a climber gets onto the wall and strikes the archer', () => {
  const state = quiet(S.createGame('climb', { stage: 4 }));
  state.enemies = [foe(2, 'climber', 40, S.GATE_Y - 4, { hp: 99, maxHp: 99 })];
  state.hero.arrows = 0;
  state.hero.reload = 100000;
  const hearts = state.hero.hp;
  for (let i = 0; i < 400; i += 1) S.step(state, [0, 0, -1, 0, 0, 0]);
  assert.ok(state.hero.hp < hearts);
});
