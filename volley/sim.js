// Game rules without any drawing, shared by the browser and Node.
// Positions are integers (1 field unit = 100) so that a replay gives the same
// result on every machine.
(() => {
  "use strict";

  const CELL = 6000;
  const COLS = 7;
  const ROWS = 10;
  const WIDTH = CELL * COLS;
  const HEIGHT = CELL * ROWS;
  const RADIUS = 600;
  const PAD = 200;
  const PICKUP_RADIUS = 1500;
  const STEP = 500;
  const SUBSTEPS = 3;
  const FIRE_GAP = 4;
  const MAX_VOLLEY_TICKS = 60 * 30;
  const MAX_ACTIONS = 2000;
  const LAUNCH_Y = HEIGHT - RADIUS;
  // Angles are in tenths of a degree.
  const MIN_ANGLE = 80;
  const MAX_ANGLE = 1720;
  const START_ARROWS = 5;
  const UPGRADE_EVERY = 5;
  const BOSS_EVERY = 10;
  const ARMORED_FROM = 8;
  const DENSITY = .6;
  const RAMP_AFTER = 10;
  const RAMP_DIVISOR = 2;
  const CLEAR_BONUS = 500;
  const UPGRADES = ["quiver", "broadhead", "rockfall"];
  const ROCKFALL_POINTS = 10;
  const ROCKFALL_ARROWS = 1;
  // Rooms and the daily run end here. Practice has no limit.
  const MATCH_WAVES = 30;
  const VICTORY_BONUS = 10000;
  // Raise this whenever a rule changes, so an outdated page cannot keep playing.
  const RULES = 3;

  function hashSeed(text) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    }
    return hash >>> 0;
  }

  function createRandom(seed) {
    let value = seed;
    return () => {
      value = (value + 0x6d2b79f5) >>> 0;
      let mixed = Math.imul(value ^ (value >>> 15), value | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Each wave depends only on the seed and its number, never on how someone played.
  function createWave(seed, wave) {
    const random = createRandom(hashSeed(`${seed}:${wave}`));
    // Health tracks the arrow count early on, then climbs faster so that runs end.
    const hp = wave + Math.floor(Math.max(0, wave - RAMP_AFTER) ** 2 / RAMP_DIVISOR);
    const taken = Array(COLS).fill(false);
    const blocks = [];
    const addBlock = (col, span, strength, kind) => {
      taken.fill(true, col, col + span);
      blocks.push({ col, span, row: 1, hp: strength, maxHp: strength, kind });
    };
    if (wave % BOSS_EVERY === 0) addBlock(Math.floor(random() * (COLS - 2)), 3, hp * 4, "boss");
    const open = () => taken.flatMap((used, col) => used ? [] : [col]);
    const free = open();
    const pickup = { col: free[Math.floor(random() * free.length)], row: 1 };
    taken[pickup.col] = true;
    for (const col of open()) {
      if (random() >= DENSITY) continue;
      const armored = wave >= ARMORED_FROM && random() < .15;
      addBlock(col, 1, armored ? hp * 2 : hp, armored ? "armored" : "raider");
    }
    if (!blocks.length) addBlock(open()[0], 1, hp, "raider");
    return { blocks, pickup };
  }

  function addWave(state) {
    state.wave += 1;
    const { blocks, pickup } = createWave(state.seed, state.wave);
    state.blocks.push(...blocks);
    state.pickups.push(pickup);
  }

  function createGame(seed, { waveLimit = 0 } = {}) {
    const state = {
      seed: String(seed), phase: "aim", wave: 0, waveLimit, won: false, score: 0, bestVolley: 0,
      arrows: START_ARROWS, boost: 0, launchX: WIDTH / 2, nextLaunchX: null,
      blocks: [], pickups: [], flying: [], queued: 0, tick: 0, volleyHits: 0,
      aimX: 0, aimY: 0, actions: []
    };
    addWave(state);
    return state;
  }

  function velocity(angle) {
    const radians = angle * Math.PI / 1800;
    return { vx: Math.round(Math.cos(radians) * STEP), vy: -Math.round(Math.sin(radians) * STEP) };
  }

  function fire(state, angle) {
    if (state.phase !== "aim" || !Number.isInteger(angle) || angle < MIN_ANGLE || angle > MAX_ANGLE) return false;
    const aim = velocity(angle);
    Object.assign(state, {
      phase: "flying", aimX: aim.vx, aimY: aim.vy,
      queued: state.arrows, tick: 0, volleyHits: 0, nextLaunchX: null
    });
    state.actions.push(["fire", angle]);
    return true;
  }

  function blockAt(state, x, y) {
    return state.blocks.find(block =>
      x + RADIUS > block.col * CELL + PAD &&
      x - RADIUS < (block.col + block.span) * CELL - PAD &&
      y + RADIUS > block.row * CELL + PAD &&
      y - RADIUS < (block.row + 1) * CELL - PAD);
  }

  function multiplierFor(hits) {
    return Math.min(5, 1 + Math.floor(hits / 10));
  }

  function damage(state, block, events) {
    const amount = Math.min(block.hp, state.boost > 0 ? 2 : 1);
    state.volleyHits += 1;
    const multiplier = multiplierFor(state.volleyHits);
    state.score += amount * 10 * multiplier;
    block.hp -= amount;
    if (block.hp === 0) state.blocks.splice(state.blocks.indexOf(block), 1);
    events?.push({ type: block.hp === 0 ? "break" : "hit", block, amount, hits: state.volleyHits, multiplier });
  }

  // Moving one axis at a time tells which side of a block was struck.
  function moveAxis(state, arrow, axis, speed, events) {
    const next = arrow[axis] + arrow[speed];
    const hitsWall = axis === "x" ? next < RADIUS || next > WIDTH - RADIUS : next < RADIUS;
    const block = hitsWall ? undefined : blockAt(state, axis === "x" ? next : arrow.x, axis === "y" ? next : arrow.y);
    if (hitsWall || block) {
      arrow[speed] = -arrow[speed];
      if (block) damage(state, block, events);
      return;
    }
    arrow[axis] = next;
  }

  function collectPickups(state, arrow, events) {
    const reach = (PICKUP_RADIUS + RADIUS) ** 2;
    for (let index = state.pickups.length - 1; index >= 0; index -= 1) {
      const pickup = state.pickups[index];
      const x = pickup.col * CELL + CELL / 2;
      const y = pickup.row * CELL + CELL / 2;
      if ((arrow.x - x) ** 2 + (arrow.y - y) ** 2 > reach) continue;
      state.pickups.splice(index, 1);
      state.arrows += 1;
      events?.push({ type: "pickup", x, y });
    }
  }

  function endVolley(state, events) {
    if (!state.blocks.length) {
      state.score += CLEAR_BONUS;
      events?.push({ type: "clear" });
    }
    state.bestVolley = Math.max(state.bestVolley, state.volleyHits);
    if (state.boost > 0) state.boost -= 1;
    state.launchX = state.nextLaunchX ?? state.launchX;
    for (const item of [...state.blocks, ...state.pickups]) item.row += 1;
    state.pickups = state.pickups.filter(pickup => pickup.row < ROWS - 1);
    if (state.blocks.some(block => block.row >= ROWS - 1)) {
      state.phase = "over";
      events?.push({ type: "over", won: false });
      return;
    }
    // Surviving the volley against the last wave wins the match.
    if (state.waveLimit && state.wave >= state.waveLimit) {
      state.phase = "over";
      state.won = true;
      state.score += VICTORY_BONUS;
      events?.push({ type: "over", won: true });
      return;
    }
    const finished = state.wave;
    addWave(state);
    state.phase = finished % UPGRADE_EVERY === 0 ? "upgrade" : "aim";
    events?.push({ type: "wave", phase: state.phase });
  }

  function step(state, events) {
    if (state.phase !== "flying") return;
    if (state.queued > 0 && state.tick % FIRE_GAP === 0) {
      state.flying.push({ x: state.launchX, y: LAUNCH_Y, vx: state.aimX, vy: state.aimY, landed: false });
      state.queued -= 1;
      events?.push({ type: "launch" });
    }
    state.tick += 1;
    for (const arrow of state.flying) {
      for (let part = 0; part < SUBSTEPS && !arrow.landed; part += 1) {
        moveAxis(state, arrow, "x", "vx", events);
        moveAxis(state, arrow, "y", "vy", events);
        collectPickups(state, arrow, events);
        if (arrow.vy > 0 && arrow.y >= LAUNCH_Y) {
          arrow.landed = true;
          state.nextLaunchX ??= arrow.x;
        }
      }
    }
    state.flying = state.flying.filter(arrow => !arrow.landed);
    if (state.tick >= MAX_VOLLEY_TICKS) {
      state.queued = 0;
      state.flying = [];
    }
    if (state.queued === 0 && state.flying.length === 0) endVolley(state, events);
  }

  function choose(state, upgrade, events) {
    if (state.phase !== "upgrade" || !UPGRADES.includes(upgrade)) return false;
    if (upgrade === "quiver") state.arrows += 3;
    if (upgrade === "broadhead") state.boost = 3;
    let crushed = 0;
    if (upgrade === "rockfall") {
      const lowest = Math.max(...state.blocks.map(block => block.row));
      for (const block of state.blocks) {
        if (block.row === lowest) crushed += block.hp;
      }
      state.blocks = state.blocks.filter(block => block.row < lowest);
      state.score += crushed * ROCKFALL_POINTS;
      state.arrows += ROCKFALL_ARROWS;
    }
    state.phase = "aim";
    state.actions.push(["upgrade", upgrade]);
    events?.push({ type: "upgrade", upgrade, points: crushed * ROCKFALL_POINTS });
    return true;
  }

  // Plays one input to its end. The server uses this to follow a run shot by shot.
  function apply(state, action) {
    const [type, value] = Array.isArray(action) ? action : [];
    const accepted = type === "fire" ? fire(state, value) : type === "upgrade" && choose(state, value);
    while (accepted && state.phase === "flying") step(state);
    return accepted;
  }

  // Recomputes a whole run from its inputs.
  function replay(seed, actions, options) {
    if (!Array.isArray(actions) || actions.length > MAX_ACTIONS) throw new Error("Invalid replay");
    const state = createGame(seed, options);
    for (const action of actions) {
      if (!apply(state, action)) throw new Error("Invalid replay");
    }
    return { score: state.score, wave: state.wave, over: state.phase === "over", won: state.won };
  }

  globalThis.VolleySim = Object.freeze({
    CELL, COLS, ROWS, WIDTH, HEIGHT, RADIUS, PAD, PICKUP_RADIUS, LAUNCH_Y,
    MIN_ANGLE, MAX_ANGLE, UPGRADES, MATCH_WAVES, VICTORY_BONUS, RULES,
    createGame, createWave, velocity, blockAt, multiplierFor, fire, step, choose, apply, replay
  });
})();
