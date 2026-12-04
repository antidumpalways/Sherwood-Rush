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
  const MAX_ACTIONS = 4000;
  // A split turns the lead arrow into three, fanned out by this much (cos and sin times 1000 of 15 degrees).
  const SPLIT_COS = 966;
  const SPLIT_SIN = 259;
  const LAUNCH_Y = HEIGHT - RADIUS;
  // Angles are in tenths of a degree.
  const MIN_ANGLE = 80;
  const MAX_ANGLE = 1720;
  const START_ARROWS = 5;
  const UPGRADE_EVERY = 5;
  const OFFERS = 3;
  const BOSS_EVERY = 10;
  // The wave from which each kind of raider can appear.
  const ARRIVES = { keg: 6, armored: 8, shaman: 12, shield: 16 };
  const BOSSES = [["warlord", 4], ["warden", 3], ["chief", 3]];
  const DENSITY = .6;
  const RAMP_AFTER = 10;
  const RAMP_DIVISOR = 2;
  const CLEAR_BONUS = 500;
  const UPGRADES = ["quiver", "broadhead", "rockfall", "pierce", "fire", "frost", "palisade", "giant", "banner"];
  // These stay for the whole run, so they are offered only until taken.
  const ONCE = ["giant", "banner"];
  const ROCKFALL_POINTS = 10;
  const ROCKFALL_ARROWS = 1;
  // Highest level of each permanent talent. Only Campaign and Practice use them.
  const TALENTS = { quiver: 3, eye: 1, barb: 2, guard: 2, headstart: 1, camp: 1, plunder: 3, draw: 1, scout: 1 };
  // Taking both upgrades of a pair in one run unlocks a bonus for the rest of that run.
  const SYNERGIES = [
    { id: "lance", name: "Inferno Lance", parts: ["pierce", "fire"], text: "Piercing and Fire Arrows last 1 volley longer" },
    { id: "gate", name: "Frozen Gate", parts: ["frost", "palisade"], text: "A palisade breach also freezes the raiders for 1 volley" },
    { id: "executioner", name: "Executioner", parts: ["broadhead", "giant"], text: "Broadheads last 2 volleys longer" },
    { id: "avalanche", name: "Avalanche", parts: ["quiver", "rockfall"], text: "Rockfall crushes the two closest rows" }
  ];
  // Rules that change for a whole day of the daily challenge. chances are for each raider.
  const MUTATORS = {
    powder: { name: "Powder Night", text: "Kegs everywhere. Chain them!", keg: .3, arrives: { keg: 2 } },
    iron: { name: "Iron Day", text: "Shieldbearers guard the field.", shield: .3, arrives: { shield: 3 } },
    parade: { name: "Armored Parade", text: "Most raiders wear armor.", armored: .5, arrives: { armored: 2 } },
    moon: { name: "Healer's Moon", text: "A shaman on every wave.", shaman: 1, arrives: { shaman: 3 } },
    bounty: { name: "Bounty Day", text: "Twice the +1 rings, tougher raiders.", pickups: 2, hp: 1.25 },
    glass: { name: "Glass Cannons", text: "Fragile raiders, packed tight.", hp: .7, density: .78 }
  };
  // Rooms and the daily run end here. Practice has no limit.
  const MATCH_WAVES = 30;
  const VICTORY_BONUS = 10000;
  // Room tiers, keyed by the Funtico tier id: 3 Explorer, 0 Contender, 1 Challenger, 2 Champion.
  // hp scales every raider, early brings special raiders that many waves sooner.
  const TIERS = {
    3: { name: "Explorer", waves: MATCH_WAVES, hp: 1, early: 0, bonus: VICTORY_BONUS },
    0: { name: "Contender", waves: 35, hp: 1.1, early: 3, bonus: 15000 },
    1: { name: "Challenger", waves: 36, hp: 1.3, early: 4, bonus: 25000 },
    2: { name: "Champion", waves: 42, hp: 1.4, early: 6, bonus: 40000 }
  };
  // Raise this whenever a rule changes, so an outdated page cannot keep playing.
  const RULES = 8;
  // Campaign levels. Each ends once its last wave has arrived and the field is cleared.
  // tough raises the health of every raider, and boss arrives with the last wave.
  const LEVELS = [
    { name: "First Watch", waves: 4, arrows: 5, kinds: [] },
    { name: "Keg Cellar", waves: 6, arrows: 6, kinds: ["keg"] },
    { name: "Iron Helms", waves: 7, arrows: 6, kinds: ["armored"] },
    { name: "The Sheriff", waves: 8, arrows: 7, kinds: ["keg", "armored"], boss: "warlord", tough: 2 },
    { name: "Green Mist", waves: 9, arrows: 8, kinds: ["shaman"], tough: 1 },
    { name: "Powder Trail", waves: 10, arrows: 8, kinds: ["keg", "shaman"], tough: 2 },
    { name: "Shield Wall", waves: 10, arrows: 9, kinds: ["shield"], tough: 1 },
    { name: "Black Knight", waves: 12, arrows: 9, kinds: ["armored", "shield"], boss: "warden", tough: 2 },
    { name: "Blood March", waves: 14, arrows: 10, kinds: ["keg", "armored", "shaman"], tough: 2 },
    { name: "Siege Night", waves: 16, arrows: 12, kinds: ["keg", "armored", "shaman", "shield"], tough: 1 },
    { name: "Sir Guy", waves: 18, arrows: 13, kinds: ["keg", "armored", "shaman", "shield"], boss: "chief" },
    { name: "Last Stand", waves: 20, arrows: 13, kinds: ["keg", "armored", "shaman", "shield"], boss: "chief", tough: 2 }
  ];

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

  // The rules of the day, the same for everyone on a date (YYYY-MM-DD).
  function mutatorFor(date) {
    const ids = Object.keys(MUTATORS);
    const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
    return Number.isFinite(day) ? ids[((day % ids.length) + ids.length) % ids.length] : "";
  }

  // Each wave depends only on the seed, its number, the level and the daily rules,
  // never on how someone played.
  function createWave(seed, wave, levelNumber = 0, mutator = "", tier = null) {
    const random = createRandom(hashSeed(`${seed}:${wave}`));
    const level = LEVELS[levelNumber - 1];
    const rule = MUTATORS[mutator] ?? {};
    const room = TIERS[tier] ?? {};
    const arrived = kind => level ? level.kinds.includes(kind) : wave + (room.early ?? 0) >= (rule.arrives?.[kind] ?? ARRIVES[kind]);
    // Health tracks the arrow count early on, then climbs faster so that runs end.
    const strength = wave + (level?.tough ?? 0);
    const base = strength + Math.floor(Math.max(0, strength - RAMP_AFTER) ** 2 / RAMP_DIVISOR);
    const hp = Math.max(1, Math.round(base * (rule.hp ?? 1) * (room.hp ?? 1)));
    // Each raider rolls once, so the chances add up along one line.
    const kegLine = rule.keg ?? .08;
    const shieldLine = kegLine + (rule.shield ?? .1);
    const armoredLine = shieldLine + (rule.armored ?? .15);
    const taken = Array(COLS).fill(false);
    const blocks = [];
    const addBlock = (col, span, strength, kind, extra) => {
      taken.fill(true, col, col + span);
      blocks.push({ col, span, row: 1, hp: strength, maxHp: strength, kind, ...extra });
    };
    const boss = level
      ? wave === level.waves && BOSSES.find(([variant]) => variant === level.boss)
      : wave % BOSS_EVERY === 0 && BOSSES[(wave / BOSS_EVERY - 1) % BOSSES.length];
    if (boss) {
      const [variant, toughness] = boss;
      addBlock(Math.floor(random() * (COLS - 2)), 3, hp * toughness, "boss", { variant });
    }
    const open = () => taken.flatMap((used, col) => used ? [] : [col]);
    const free = open();
    const pickup = { col: free[Math.floor(random() * free.length)], row: 1 };
    taken[pickup.col] = true;
    let bonus;
    if (rule.pickups > 1 && open().length) {
      const spare = open();
      bonus = { col: spare[Math.floor(random() * spare.length)], row: 1 };
      taken[bonus.col] = true;
    }
    for (const col of open()) {
      if (random() >= (rule.density ?? DENSITY)) continue;
      const roll = random();
      if (arrived("keg") && roll < kegLine) addBlock(col, 1, Math.ceil(hp / 2), "keg", { power: hp });
      else if (arrived("shield") && roll < shieldLine) addBlock(col, 1, hp, "shield");
      else if (arrived("armored") && roll < armoredLine) addBlock(col, 1, hp * 2, "armored");
      else addBlock(col, 1, hp, "raider");
    }
    if (!blocks.length) addBlock(open()[0], 1, hp, "raider");
    // At most one shaman joins a wave.
    const plain = blocks.filter(block => block.kind === "raider");
    if (arrived("shaman") && plain.length && random() < (rule.shaman ?? .35)) {
      plain[Math.floor(random() * plain.length)].kind = "shaman";
    }
    return { blocks, pickup, bonus };
  }

  function addWave(state) {
    state.wave += 1;
    const { blocks, pickup, bonus } = createWave(state.seed, state.wave, state.level, state.mutator, state.tier);
    state.blocks.push(...blocks);
    state.pickups.push(pickup);
    if (bonus) state.pickups.push(bonus);
  }

  // The same choices for everyone who plays this seed.
  function offersFor(state, wave) {
    const random = createRandom(hashSeed(`${state.seed}:offer:${wave}`));
    const pool = [...UPGRADES];
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const other = Math.floor(random() * (index + 1));
      [pool[index], pool[other]] = [pool[other], pool[index]];
    }
    return pool.filter(upgrade => !(ONCE.includes(upgrade) && state[upgrade])).slice(0, OFFERS + (state.talents?.draw ?? 0));
  }

  const completes = (state, upgrade) => SYNERGIES.filter(({ parts }) =>
    parts.includes(upgrade) && parts.every(part => part === upgrade || state.taken.includes(part)) && !state.taken.includes(upgrade));
  const owns = (state, id) => SYNERGIES.find(item => item.id === id).parts.every(part => state.taken.includes(part));

  function talentLevels(talents = {}) {
    return Object.fromEntries(Object.entries(TALENTS).map(([name, highest]) =>
      [name, Math.max(0, Math.min(highest, Math.trunc(talents[name]) || 0))]));
  }

  // Every field a run carries besides its seed, with the value a new run starts from.
  function defaults() {
    return {
      waveLimit: 0, level: 0, won: false, bestVolley: 0, volleys: 0, talents: talentLevels(),
      stats: { keg: 0, shaman: 0, shield: 0, boss: 0 },
      boost: 0, pierce: 0, fire: 0, frost: 0, shields: 0, giant: false, banner: false, offers: [],
      taken: [], mutator: "", cause: null, tier: null, bonus: VICTORY_BONUS, landing: false, splitAt: null
    };
  }

  function createGame(seed, { waveLimit = 0, talents, level = 0, mutator = "", tier = null } = {}) {
    const room = TIERS[tier];
    const levels = talentLevels(talents);
    const campaign = LEVELS[level - 1];
    const state = {
      seed: String(seed), phase: "aim", wave: 0, score: 0, ...defaults(), talents: levels,
      level: campaign ? level : 0, waveLimit: campaign?.waves ?? room?.waves ?? waveLimit, mutator: MUTATORS[mutator] ? mutator : "",
      tier: room && !campaign ? tier : null, bonus: room && !campaign ? room.bonus : VICTORY_BONUS,
      arrows: (campaign?.arrows ?? START_ARROWS) + levels.quiver, launchX: WIDTH / 2, nextLaunchX: null,
      shields: levels.guard, frost: levels.camp,
      blocks: [], pickups: [], flying: [], queued: 0, tick: 0, volleyHits: 0,
      aimX: 0, aimY: 0, actions: []
    };
    addWave(state);
    if (levels.headstart) {
      state.phase = "upgrade";
      state.offers = offersFor(state, 0);
    }
    return state;
  }

  // Completes a run that was saved under older rules.
  function restore(saved) {
    const state = { ...defaults(), ...saved };
    if (state.phase === "upgrade" && !state.offers.length) state.offers = offersFor(state, state.wave - 1);
    return state;
  }

  function velocity(angle) {
    const radians = angle * Math.PI / 1800;
    return { vx: Math.round(Math.cos(radians) * STEP), vy: -Math.round(Math.sin(radians) * STEP) };
  }

  // A held shot ("shoot") waits for a "land" input that says whether and when the volley split.
  function fire(state, angle, held = false) {
    if (state.phase !== "aim" || state.landing || !Number.isInteger(angle) || angle < MIN_ANGLE || angle > MAX_ANGLE) return false;
    const aim = velocity(angle);
    Object.assign(state, {
      phase: "flying", aimX: aim.vx, aimY: aim.vy, landing: held, splitAt: null,
      queued: state.arrows, tick: 0, volleyHits: 0, nextLaunchX: null, volleys: state.volleys + 1
    });
    state.actions.push([held ? "shoot" : "fire", angle]);
    return true;
  }

  // Settles a held shot. A tick of -1 means no split; otherwise the lead arrow splits on that tick.
  // The browser sends it when the player taps, or when the volley ends without a split.
  function land(state, tick) {
    if (!state.landing || !Number.isInteger(tick)) return false;
    const split = tick !== -1;
    if (split && (state.phase !== "flying" || tick < state.tick || tick >= MAX_VOLLEY_TICKS)) return false;
    state.landing = false;
    state.splitAt = split ? tick : null;
    state.actions.push(["land", tick]);
    return true;
  }

  function turn(vx, vy, sin) {
    return { vx: Math.round((vx * SPLIT_COS - vy * sin) / 1000), vy: Math.round((vx * sin + vy * SPLIT_COS) / 1000) };
  }

  function split(state, events) {
    const lead = state.flying[0];
    if (!lead) return;
    for (const sin of [SPLIT_SIN, -SPLIT_SIN]) {
      state.flying.push({ ...lead, ...turn(lead.vx, lead.vy, sin), edge: 0 });
    }
    events?.push({ type: "split", x: lead.x, y: lead.y });
  }

  function touches(block, x, y) {
    return x + RADIUS > block.col * CELL + PAD &&
      x - RADIUS < (block.col + block.span) * CELL - PAD &&
      y + RADIUS > block.row * CELL + PAD &&
      y - RADIUS < (block.row + 1) * CELL - PAD;
  }

  function blockAt(state, x, y, skip) {
    return state.blocks.find(block => block !== skip && touches(block, x, y));
  }

  function multiplierFor(hits, banner) {
    return Math.min(5, 1 + Math.floor(hits / (banner ? 6 : 10)));
  }

  // Raiders standing next to a block, corners included.
  function neighbours(state, centre) {
    return state.blocks.filter(block => block !== centre && Math.abs(block.row - centre.row) <= 1 &&
      block.col <= centre.col + centre.span && centre.col <= block.col + block.span);
  }

  // Only arrows count towards the combo. Blasts and flames score at the base rate.
  function strike(state, block, power, source, events) {
    if (block.hp <= 0) return;
    const amount = Math.min(block.hp, power);
    let multiplier = 1;
    if (source === "arrow") {
      state.volleyHits += 1;
      multiplier = multiplierFor(state.volleyHits, state.banner);
    }
    state.score += amount * 10 * multiplier;
    block.hp -= amount;
    const broken = block.hp === 0;
    if (broken) {
      state.blocks.splice(state.blocks.indexOf(block), 1);
      if (block.kind in state.stats) state.stats[block.kind] += 1;
    }
    events?.push({ type: broken ? "break" : "hit", block, amount, source, hits: state.volleyHits, multiplier });
    if (broken && block.kind === "keg") {
      events?.push({ type: "explode", block });
      for (const other of neighbours(state, block)) strike(state, other, block.power, "blast", events);
    }
  }

  function shielded(block) {
    return block.kind === "shield" || block.variant === "warden";
  }

  function arrowHit(state, arrow, block, fromBelow, events) {
    // A shield stops arrows from below, unless they pierce.
    if (fromBelow && shielded(block)) {
      events?.push({ type: "blocked", block });
      return;
    }
    const heavy = block.kind === "boss" || block.kind === "armored";
    const power = (state.boost > 0 ? 2 : 1) * (state.giant && heavy ? 2 : 1) + arrow.edge;
    const around = arrow.fire ? neighbours(state, block) : [];
    strike(state, block, power, "arrow", events);
    if (!arrow.fire) return;
    // Each burning arrow sets fire to the neighbours of the first raider it hurts.
    arrow.fire = false;
    events?.push({ type: "burn", block });
    for (const other of around) strike(state, other, Math.max(1, Math.ceil(state.wave / 4)), "burn", events);
  }

  // Moving one axis at a time tells which side of a block was struck.
  function moveAxis(state, arrow, axis, speed, events) {
    const next = arrow[axis] + arrow[speed];
    const hitsWall = axis === "x" ? next < RADIUS || next > WIDTH - RADIUS : next < RADIUS;
    const block = hitsWall ? undefined
      : blockAt(state, axis === "x" ? next : arrow.x, axis === "y" ? next : arrow.y, arrow.through);
    if (block && arrow.pierce) {
      arrow.pierce = false;
      arrow.through = block;
      arrowHit(state, arrow, block, false, events);
      arrow[axis] = next;
      return;
    }
    if (hitsWall || block) {
      const fromBelow = axis === "y" && arrow.vy < 0;
      arrow[speed] = -arrow[speed];
      if (block) arrowHit(state, arrow, block, fromBelow, events);
      return;
    }
    arrow[axis] = next;
    if (arrow.through && !touches(arrow.through, arrow.x, arrow.y)) arrow.through = null;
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

  // Shamans mend their neighbours. Sir Guy also mends itself.
  function heal(state, events) {
    for (const healer of state.blocks) {
      if (healer.kind !== "shaman" && healer.variant !== "chief") continue;
      const targets = neighbours(state, healer);
      if (healer.variant === "chief") targets.push(healer);
      for (const target of targets) {
        const share = target === healer ? .1 : .25;
        const amount = Math.min(target.maxHp - target.hp, Math.ceil(target.maxHp * share));
        if (amount <= 0) continue;
        target.hp += amount;
        events?.push({ type: "heal", block: target, healer, amount });
      }
    }
  }

  function win(state, events) {
    state.phase = "over";
    state.won = true;
    state.score += state.bonus ?? VICTORY_BONUS;
    events?.push({ type: "over", won: true });
  }

  // A level is won when nothing is left to arrive and nothing is left standing.
  function cleared(state) {
    return state.level && state.wave >= state.waveLimit && !state.blocks.length;
  }

  // Three stars for finishing the field soon after the last wave.
  function stars(state) {
    if (!state.level || !state.won) return 0;
    return state.volleys <= state.waveLimit + 1 ? 3 : state.volleys <= state.waveLimit + 3 ? 2 : 1;
  }

  function endVolley(state, events) {
    if (!state.blocks.length) {
      state.score += CLEAR_BONUS;
      events?.push({ type: "clear" });
    }
    state.bestVolley = Math.max(state.bestVolley, state.volleyHits);
    for (const effect of ["boost", "pierce", "fire"]) {
      if (state[effect] > 0) state[effect] -= 1;
    }
    state.launchX = state.nextLaunchX ?? state.launchX;
    if (cleared(state)) return win(state, events);
    heal(state, events);
    // Frozen raiders stand still and no new wave arrives.
    if (state.frost > 0) {
      state.frost -= 1;
      state.phase = "aim";
      events?.push({ type: "wave", phase: state.phase, frozen: true });
      return;
    }
    for (const item of [...state.blocks, ...state.pickups]) item.row += 1;
    state.pickups = state.pickups.filter(pickup => pickup.row < ROWS - 1);
    const crossing = state.blocks.filter(block => block.row >= ROWS - 1);
    if (crossing.length) {
      if (!state.shields) {
        state.phase = "over";
        const first = crossing[0];
        state.cause = { kind: first.variant ?? first.kind };
        events?.push({ type: "over", won: false });
        return;
      }
      state.shields -= 1;
      state.blocks = state.blocks.filter(block => block.row < ROWS - 1);
      // With Frozen Gate the breach also freezes whatever is left.
      if (owns(state, "gate")) state.frost += 1;
      events?.push({ type: "shield", blocks: crossing });
    }
    if (state.level && state.wave >= state.waveLimit) {
      // The palisade may have removed the last raiders.
      if (cleared(state)) return win(state, events);
      state.phase = "aim";
      events?.push({ type: "wave", phase: state.phase });
      return;
    }
    // Surviving the volley against the last wave wins the match.
    if (state.waveLimit && state.wave >= state.waveLimit) return win(state, events);
    const finished = state.wave;
    addWave(state);
    state.phase = finished % UPGRADE_EVERY === 0 ? "upgrade" : "aim";
    if (state.phase === "upgrade") state.offers = offersFor(state, finished);
    events?.push({ type: "wave", phase: state.phase });
  }

  function step(state, events) {
    if (state.phase !== "flying") return;
    if (state.queued > 0 && state.tick % FIRE_GAP === 0) {
      state.flying.push({
        x: state.launchX, y: LAUNCH_Y, vx: state.aimX, vy: state.aimY, landed: false,
        pierce: state.pierce > 0, fire: state.fire > 0, through: null,
        // The first arrow of a volley hits harder with Barbed Tips.
        edge: state.tick === 0 ? state.talents.barb : 0
      });
      state.queued -= 1;
      events?.push({ type: "launch" });
    }
    if (state.splitAt === state.tick) split(state, events);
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
    if (state.phase !== "upgrade" || state.landing || !state.offers.includes(upgrade)) return false;
    const unlocked = completes(state, upgrade);
    if (!state.taken.includes(upgrade)) state.taken.push(upgrade);
    if (upgrade === "quiver") state.arrows += 3;
    if (upgrade === "broadhead") state.boost = 3 + (owns(state, "executioner") ? 2 : 0);
    if (upgrade === "pierce") state.pierce = 2 + (owns(state, "lance") ? 1 : 0);
    if (upgrade === "fire") state.fire = 2 + (owns(state, "lance") ? 1 : 0);
    if (upgrade === "frost") state.frost += 1;
    if (upgrade === "palisade") state.shields += 1;
    if (ONCE.includes(upgrade)) state[upgrade] = true;
    let crushed = 0;
    if (upgrade === "rockfall") {
      const lowest = Math.max(...state.blocks.map(block => block.row));
      // Avalanche brings the next row down as well.
      const reach = lowest - (owns(state, "avalanche") ? 1 : 0);
      for (const block of state.blocks) {
        if (block.row >= reach) crushed += block.hp;
      }
      state.blocks = state.blocks.filter(block => block.row < reach);
      state.score += crushed * ROCKFALL_POINTS;
      state.arrows += ROCKFALL_ARROWS;
    }
    state.offers = [];
    state.phase = "aim";
    // Rockfall can finish a level by crushing the last raiders.
    if (cleared(state)) {
      state.actions.push(["upgrade", upgrade]);
      events?.push({ type: "upgrade", upgrade, points: crushed * ROCKFALL_POINTS, synergies: unlocked.map(item => item.id) });
      win(state, events);
      return true;
    }
    state.actions.push(["upgrade", upgrade]);
    events?.push({ type: "upgrade", upgrade, points: crushed * ROCKFALL_POINTS, synergies: unlocked.map(item => item.id) });
    return true;
  }

  // Plays one input to its end. The server uses this to follow a run shot by shot.
  function apply(state, action) {
    const [type, value] = Array.isArray(action) ? action : [];
    const accepted = type === "fire" ? fire(state, value) : type === "shoot" ? fire(state, value, true)
      : type === "land" ? land(state, value) : type === "upgrade" && choose(state, value);
    // A held shot flies only once it has landed.
    if (state.landing) return accepted;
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
    MIN_ANGLE, MAX_ANGLE, UPGRADES, TALENTS, LEVELS, SYNERGIES, MUTATORS, MATCH_WAVES, VICTORY_BONUS, TIERS, RULES,
    createGame, createWave, mutatorFor, completes, offersFor, restore, stars, velocity, blockAt, multiplierFor,
    fire, land, step, choose, apply, replay
  });
})();
