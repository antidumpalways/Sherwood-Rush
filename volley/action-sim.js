// Sherwood Ambush, real-time game: the rules only. Nothing here draws.
// The game runs in fixed ticks (60 per second) from a seed and the player's inputs,
// so the same inputs always give the same run and a server can check it later.
(() => {
  "use strict";

  // Raise whenever a rule changes, so an outdated page cannot keep playing a server run.
  const RULES = 17;
  // Rerolls a run starts with. They are free and the same for everyone, so ranked runs stay fair.
  const REROLLS = 2;
  const WIDTH = 420;
  const HEIGHT = 600;
  // The archer stands on the wall walk above the gate; raiders break in at the foot of the wall.
  const GATE_Y = 500;
  const HERO = { radius: 14, speed: 2.8, top: 512, bottom: 588, hp: 6 };
  const GATE_HP = 12;
  const ARROW = { speed: 9, radius: 4, life: 150 };
  const BOLT = { speed: 3.6, radius: 5 };
  // A dodge roll: a burst of speed during which nothing can hurt the archer.
  const DASH = { ticks: 11, speed: 3.2, cool: 80 };
  // The quiver reloads by itself when empty (ticks long). A press while the reload is between
  // `from` and `to` finishes it at once and charges the next shots with +1 damage. One try per reload.
  const QUIVER = { size: 16, ticks: 75, from: 34, to: 52, charged: 5 };
  // Campaign levels let the archer draw by hand: hold to draw (ticks), let go to loose.
  // Let go before `min` and nothing happens. A full draw hits harder, goes through one more raider,
  // splits a shield and breaks off a raider's attack; letting go inside the perfect window adds damage.
  // Villagers cross at this height, from one side gate to the other.
  const CROSSING = 370;
  const BOW = { min: 12, full: 30, perfect: 42, damage: 3, recover: 10, auto: 34, walk: 1.4, stagger: 36, resist: 480 };
  const WAVES = 15;
  const BOSS_EVERY = 5;
  const TICKS_PER_SECOND = 60;

  // Speed in pixels per tick, hit points before the wave bonus, radius, gate damage, experience,
  // and the first wave the kind can appear in.
  const KINDS = {
    spear: { speed: .42, hp: 3, radius: 15, gate: 1, xp: 1, from: 1 },
    shield: { speed: .34, hp: 4, radius: 16, gate: 1, xp: 2, from: 2 },
    sapper: { speed: .85, hp: 2, radius: 14, gate: 3, xp: 2, from: 3 },
    bowman: { speed: .38, hp: 3, radius: 15, gate: 1, xp: 3, from: 3 },
    runner: { speed: .6, hp: 2, radius: 13, gate: 1, xp: 3, from: 5 },
    healer: { speed: .32, hp: 4, radius: 15, gate: 1, xp: 3, from: 5 },
    knight: { speed: .26, hp: 11, radius: 18, gate: 2, xp: 4, from: 6 },
    climber: { speed: .55, hp: 3, radius: 14, gate: 1, xp: 3, from: 99 },
    captain: { speed: .3, hp: 7, radius: 17, gate: 2, xp: 5, from: 99 },
    catapult: { speed: 0, hp: 9, radius: 22, gate: 0, xp: 4, from: 99 },
    boss: { speed: .16, hp: 90, radius: 40, gate: 6, xp: 20, from: 99 }
  };
  const BOSSES = ["warlord", "warden", "chief"];
  const BOSS_NAMES = { warlord: "THE SHERIFF", warden: "THE BLACK KNIGHT", chief: "SIR GUY" };
  // Each boss cycles through its own attacks, and changes them below half health.
  // The Sheriff commands his bowmen, the Black Knight charges behind his shield, Sir Guy never stays put.
  const BOSS_ATTACKS = {
    warlord: [["volley", "rain", "muster"], ["sweep", "volley", "sweep", "muster"]],
    warden: [["charge", "ring", "charge"], ["throw", "charge", "ring", "charge"]],
    chief: [["spiral", "leap", "summon"], ["mirror", "leap", "spiral", "leap", "summon"]]
  };
  // Sir Guy's caltrops: how long before one can bite, and how long it stays.
  const TRAP = { radius: 16, arm: 45, life: 360, most: 6 };

  // Perks taken on level up. Each can be taken up to `max` times.
  const PERKS = [
    { id: "multi", name: "Twin Shot", text: "+1 arrow every shot", max: 3 },
    { id: "bounce", name: "Ricochet", text: "Arrows bounce off walls 2 more times", max: 3 },
    { id: "pierce", name: "Bodkin Points", text: "Arrows pass through 1 more raider", max: 3 },
    { id: "rapid", name: "Quick Draw", text: "Shoot 25% faster", max: 4 },
    { id: "power", name: "Broadheads", text: "+1 damage per arrow", max: 4 },
    { id: "fire", name: "Fire Arrows", text: "Hits set raiders burning", max: 1 },
    { id: "frost", name: "Frost Arrows", text: "Hits slow raiders down", max: 1 },
    { id: "split", name: "Splinter", text: "A kill splits the arrow into 3", max: 2 },
    { id: "blast", name: "Powder Tips", text: "Kills explode, hurting raiders around", max: 2 },
    { id: "keen", name: "Keen Eye", text: "1 in 5 arrows deals double damage", max: 2 },
    { id: "ranger", name: "Ranger's Step", text: "Keep shooting while you move, at half speed", max: 1 },
    { id: "storm", name: "Arrow Storm", text: "Every 6th shot looses a fan of 5 extra arrows", max: 2 },
    { id: "spite", name: "Retribution", text: "When hurt, loose a ring of 10 arrows", max: 1 },
    { id: "mend", name: "Friar's Brew", text: "Heal 2 hearts and repair the gate", max: 9 },
    // Second weapons: the first level-up offers all three, and you keep the one you choose.
    // Fired with its own button (key E), then it needs time to recover.
    { id: "ballista", name: "Ballista", text: "A huge bolt that pierces every raider in a line", max: 1, weapon: true },
    { id: "oil", name: "Boiling Oil", text: "Pour oil down the wall: raiders at the gate burn and slow", max: 1, weapon: true },
    { id: "rain", name: "Fire Rain", text: "Burning arrows fall on the thickest crowd", max: 1, weapon: true },
    { id: "quarter", name: "Quartermaster", text: "Your second weapon recovers 15% faster", max: 3, needs: "weapon" }
  ];
  // Cooldowns in ticks.
  const WEAPONS = { ballista: 840, oil: 1020, rain: 1200 };
  const RAIN_FLIGHT = 90;
  const RAIN_BURN = 240;
  const BALLISTA_FORCE = 2.5;
  // Taking both perks of a pair unlocks a bonus for the rest of the run.
  const COMBOS = [
    { id: "firestorm", name: "Firestorm", parts: ["fire", "blast"], text: "Explosions set raiders burning and reach further" },
    { id: "icelance", name: "Ice Lance", parts: ["frost", "pierce"], text: "Piercing arrows freeze raiders in place" },
    { id: "hail", name: "Hailstorm", parts: ["multi", "split"], text: "Split arrows deal +1 damage" },
    { id: "wind", name: "Windrunner", parts: ["rapid", "ranger"], text: "Full speed shooting while moving" },
    { id: "king", name: "Ricochet King", parts: ["bounce", "power"], text: "Each bounce adds +1 damage to the arrow" },
    { id: "deadeye", name: "Deadeye", parts: ["keen", "storm"], text: "Arrow Storm arrows always strike double" }
  ];

  // Battlefields for Play (practice). Rooms and Daily always use the Castle Wall, so ranked scores stay comparable.
  // campaign: campaign levels to clear before it opens; tokens: only for Funtico tokens (not sold yet).
  // lane squeezes where raiders arrive (field pixels); count, bolt, speed and score scale the run.
  const PLACES = {
    wall: { name: "Castle Wall", text: "The gate of Sherwood. A wide field and a balanced fight." },
    bridge: {
      name: "Forest Bridge", campaign: 3, lane: [105, 315], count: 1.25, bolt: 1.1, score: 1.15, ballista: 1.5,
      text: "A narrow bridge over a river. Raiders crowd into one lane, 25% more of them. Ballista hits 50% harder. Score +15%."
    },
    night: {
      name: "Night Siege", campaign: 8, speed: 1.08, score: 1.25, night: true, kinds: { bowman: 2 },
      text: "A siege after dark. Raiders march faster and many more bowmen shoot from the shadows. Score +25%."
    },
    frozen: { name: "Frozen Lake", sku: "place_frozen", ice: true, speed: 1.12, score: 1.2, text: "A fight on the ice. Raiders slide in 12% faster. Score +20%." },
    village: { name: "Burning Village", sku: "place_village", count: 1.15, score: 1.2, kinds: { sapper: 2 }, text: "The village burns. More sappers, and 15% more raiders. Score +20%." }
  };

  // Missions, shown on the field and in the story card.
  const MISSIONS = {
    escort: "Villagers are crossing. Each one the raiders reach costs the gate 2.",
    supplies: "Raiders go for the supply cart. Lose it and the gate takes 6.",
    hunt: "A commander leads the last wave. Bring them down and the rest run."
  };

  // Campaign levels. Each ends once its last wave has arrived and the field is cleared.
  // foes: the kinds that march; a level usually brings one new kind, explained by its tip.
  // How a level plays, beyond its numbers. sides: the share that steps out of the trees at the sides.
  // uneven: irregular arrivals. formation: chance of a shield line. reinforce: chance of an extra group.
  // empowered: the share that is enchanted (tougher and faster). miniboss: an old enemy on a random wave.
  const LEVELS = [
    // Raiders come in squads with a breath between them; each wave has at most one kind to deal with first.
    { name: "First Watch", waves: 3, foes: ["spear"], speed: .9, bolt: .6, barrels: .5, tip: "Hold to draw your bow, let go to loose. A full draw splits shields and stops bowmen.",
      squads: [
        [["spear", "spear", "spear"], ["spear", "spear", "spear"], ["spear", "spear", "spear"]],
        [["spear", "spear", "spear"], ["shield", "shield", "shield"], ["spear", "spear", "spear"]],
        [["spear", "spear", "spear"], ["bowman"], ["spear", "shield", "spear"], ["spear", "spear", "spear"]]
      ] },
    { name: "Shield Wall", waves: 3, foes: ["spear", "shield"], hp: .8, sides: .25, uneven: true, barrels: .5, chest: .45, tip: "They come out of the trees. Shields turn arrows aside from the front." },
    { name: "Powder Cellar", waves: 4, foes: ["spear", "shield", "sapper"], kinds: { sapper: 1 }, hp: 1.15, reinforce: [.5, ["sapper", "spear", "spear"]], mission: "escort", fire: .6, barrels: .7, tip: "Sappers explode when they fall. Drop them inside a crowd." },
    { name: "The Sheriff", waves: 4, foes: ["spear", "shield", "sapper", "bowman"], boss: "warlord", hp: .6, speed: .9, bolt: .7, count: .75, reinforce: [.35, ["bowman", "spear"]], barrels: .4, chest: .4, climbers: .1, tip: "A red line warns of a shot. DODGE through it." },
    { name: "Long Bows", waves: 5, foes: ["spear", "shield", "bowman"], hp: .55, speed: .8, bolt: .65, count: .55, reinforce: [.35, ["spear", "spear", "bowman"]], mission: "escort", chest: .5, catapult: [3], fire: .3, tip: "Raiding parties want the harvest. Keep moving." },
    { name: "The Runners", waves: 5, foes: ["spear", "shield", "bowman", "runner"], kinds: { runner: 1, shield: 1 }, hp: .8, formation: .5, collapse: 3, testudo: .7, barrels: .7, tip: "Shield lines and sudden rushes. Dodge sideways." },
    { name: "Green Mist", waves: 8, foes: ["spear", "shield", "sapper", "bowman", "healer"], kinds: { healer: 1 }, hp: .68, count: .75, uneven: true, empowered: .15, captain: .5, climbers: .12, chest: .35, barrels: .3, tip: "Glowing raiders are enchanted. Shoot the healers first." },
    { name: "Black Knight", waves: 8, foes: ["spear", "shield", "bowman", "runner", "knight"], boss: "warden", hp: .95, bolt: .85, count: .85, reinforce: [.25, ["shield", "spear"]], catapult: [3, 6], testudo: .3, barrels: .5, tip: "Knights are slow and very tough." },
    { name: "Blood March", waves: 10, foes: ["spear", "shield", "sapper", "bowman", "runner", "healer", "knight"], hp: .8, speed: .97, count: .8, formation: .3, sides: .12, mission: "hunt", testudo: .4, climbers: .1, catapult: [5], barrels: .4, tip: "Royal formations, and pressure from the flanks." },
    { name: "Siege Night", waves: 10, foes: ["spear", "shield", "sapper", "bowman", "runner", "healer", "knight"], kinds: { knight: 1, sapper: 1 }, hp: .8, speed: 1.05, night: true, empowered: .15, formation: .3, reinforce: [.3, ["knight", "sapper"]], mission: "supplies", captain: .4, climbers: .1, catapult: [4, 8], barrels: .5, chest: .3, tip: "Elite guards and powder carts." },
    { name: "Sir Guy", waves: 11, foes: ["spear", "shield", "sapper", "bowman", "runner", "healer", "knight"], hp: .75, speed: 1.02, night: true, empowered: .18, formation: .35, sides: .1, reinforce: [.4, ["runner", "runner", "sapper"]], overlap: 28, miniboss: true, testudo: .22, climbers: .12, captain: .4, catapult: [4, 8], fire: .3, barrels: .5, chest: .3, tip: "The last enchanted army. An old enemy marches with it." },
    { name: "Last Stand", waves: 12, foes: ["spear", "shield", "sapper", "bowman", "runner", "healer", "knight"], hp: .95, speed: 1.03, boss: "chief", empowered: .2, frenzy: true, catapult: [6], captain: .3, climbers: .08, fire: .25, barrels: .5, chest: .4, tip: "Break the crown. He is most dangerous when nearly beaten." }
  ];


  // Room tiers, keyed by the Funtico tier id: 3 Explorer, 0 Contender, 1 Challenger, 2 Champion.
  // Every tier plays the same run; only the entry fee differs, and Funtico sets that.
  const ROOM = { waves: 15, hp: 1, speed: 1, early: 0, bolt: .9, score: 1 };
  const TIERS = {
    3: { name: "Explorer", ...ROOM },
    0: { name: "Contender", ...ROOM },
    1: { name: "Challenger", ...ROOM },
    2: { name: "Champion", ...ROOM }
  };
  // One rule a day for the daily run, the same for everyone.
  const DAILY = {
    swift: { name: "Swift Feet", text: "Raiders march 25% faster. Score +30%.", speed: 1.25, score: 1.3 },
    archers: { name: "Archers' Day", text: "Bowmen from the first wave, and twice as many.", early: 2, kinds: { bowman: 2 } },
    glass: { name: "Glass Archer", text: "Only 3 hearts. Double score.", hearts: 3, score: 2 },
    powder: { name: "Powder Night", text: "Sappers everywhere. Chain the blasts!", kinds: { sapper: 3 } },
    hunt: { name: "The Hunt", text: "Runners charge from the first wave.", early: 3, kinds: { runner: 2 } },
    giants: { name: "Giants", text: "Fewer raiders, twice as tough.", hp: 2, count: .6 }
  };
  const DAILY_ORDER = ["swift", "archers", "glass", "powder", "hunt", "giants"];

  // Talents bought with coins between runs. They apply to practice runs only, so Rooms and Daily stay fair.
  const TALENTS = [
    { id: "hide", branch: "archer", name: "Tough Hide", text: "+1 heart per level", costs: [300, 900, 2200, 5000] },
    { id: "steady", branch: "archer", name: "Steady Hand", text: "Shoot 8% faster per level", costs: [300, 800, 1800, 3500, 6500] },
    { id: "quiver", branch: "archer", name: "Deep Quiver", text: "+2 shots before a reload per level", costs: [400, 1200, 3000] },
    { id: "feet", branch: "archer", name: "Light Feet", text: "Dodge recovers 15% sooner per level", costs: [500, 1500, 4000], needs: ["hide", 1] },
    { id: "stone", branch: "fortress", name: "Stone Gate", text: "+3 gate per level", costs: [400, 1000, 2200, 4000, 7000] },
    { id: "engineer", branch: "fortress", name: "Siege Engineer", text: "Second weapon recovers 8% faster per level", costs: [600, 1600, 3500] },
    { id: "veteran", branch: "fortress", name: "Veteran", text: "Start every run with one perk", costs: [2500], needs: ["stone", 2] },
    { id: "bounty", branch: "fortress", name: "Bounty", text: "Boss kills heal 2 hearts", costs: [2000], needs: ["stone", 3] },
    { id: "plunder", branch: "treasure", name: "Plunder", text: "Earn 20% more Silver Arrows per level", costs: [400, 1200, 3000] },
    { id: "study", branch: "treasure", name: "Quick Study", text: "+15% experience per level", costs: [800, 2000], needs: ["plunder", 1] },
    { id: "draw", branch: "treasure", name: "Lucky Draw", text: "Level up offers 4 perks", costs: [3500], needs: ["plunder", 2] }
  ];

  function hashSeed(text) {
    let hash = 2166136261;
    for (const char of String(text)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return hash >>> 0;
  }

  // A small seeded generator whose state lives in the game state, so a saved run continues the same way.
  function random(state) {
    state.rng = (state.rng + 0x6d2b79f5) >>> 0;
    let value = state.rng;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  // The daily rule for a date such as "2026-12-05".
  function dailyRuleFor(date) {
    return DAILY_ORDER[hashSeed(`daily-rule:${date}`) % DAILY_ORDER.length];
  }

  // One daily rule, or two played together ("swift+giants"). Unknown ids give no rule.
  function ruleInfo(id) {
    const parts = String(id ?? "").split("+").map(part => DAILY[part]);
    if (!id || parts.some(part => !part)) return null;
    if (parts.length === 1) return parts[0];
    const rule = { name: parts.map(part => part.name).join(" + "), text: parts.map(part => part.text).join(" "), kinds: {} };
    for (const part of parts) {
      for (const key of ["hp", "speed", "score", "count"]) if (part[key]) rule[key] = (rule[key] ?? 1) * part[key];
      if (part.early) rule.early = Math.max(rule.early ?? 0, part.early);
      if (part.hearts) rule.hearts = Math.min(rule.hearts ?? part.hearts, part.hearts);
      for (const [kind, weight] of Object.entries(part.kinds ?? {})) rule.kinds[kind] = Math.max(rule.kinds[kind] ?? 0, weight);
    }
    return rule;
  }

  // A tournament changes every day (UTC): a rule, and on about half the days a second one with it.
  function tournamentRule(id, day) {
    const first = hashSeed(`twist:${id}:${day}`) % DAILY_ORDER.length;
    const other = hashSeed(`pair:${id}:${day}`);
    if ((other >>> 7) % 2) return DAILY_ORDER[first];
    const second = (first + 1 + (other >>> 11) % (DAILY_ORDER.length - 1)) % DAILY_ORDER.length;
    return `${DAILY_ORDER[first]}+${DAILY_ORDER[second]}`;
  }

  // options: tier (room tier id), rule (daily rule id), talents ({ id: level }, not in ranked runs),
  // endless (practice only: waves never stop, waveLimit 0), stage (campaign level number).
  function createGame(seed, { tier = null, rule = null, talents = {}, endless = false, place = "wall", stage = 0, opening = false } = {}) {
    const tierRule = TIERS[tier] ?? null;
    const daily = ruleInfo(rule);
    const level = tierRule || daily ? null : LEVELS[stage - 1] ?? null;
    // Ranked runs (a room or the daily) and campaign levels are always at the Castle Wall.
    const ground = tierRule || daily || level ? PLACES.wall : PLACES[place] ?? PLACES.wall;
    const owned = id => Math.max(0, Math.min(talents?.[id] | 0, TALENTS.find(item => item.id === id).costs.length));
    const hearts = daily?.hearts ?? HERO.hp + owned("hide");
    const gate = GATE_HP + owned("stone") * 3;
    const state = {
      seed: String(seed), rng: hashSeed(seed), tick: 0, phase: "play", won: false,
      tier: tierRule ? Number(tier) : null, rule: daily ? rule : null, place: ground === PLACES.wall ? "wall" : place,
      stage: level ? stage : 0,
      waveLimit: level ? level.waves : endless && !tierRule && !daily ? 0 : tierRule?.waves ?? WAVES,
      mods: {
        hp: (tierRule?.hp ?? 1) * (daily?.hp ?? 1) * (level?.hp ?? 1),
        speed: (tierRule?.speed ?? 1) * (daily?.speed ?? 1) * (ground.speed ?? 1) * (level?.speed ?? 1),
        early: (tierRule?.early ?? 0) + (daily?.early ?? 0), bolt: (tierRule?.bolt ?? 1) * (ground.bolt ?? 1) * (level?.bolt ?? 1),
        score: (tierRule?.score ?? 1) * (daily?.score ?? 1) * (ground.score ?? 1), count: (daily?.count ?? 1) * (ground.count ?? 1) * (level?.count ?? 1),
        kinds: daily?.kinds ?? level?.kinds ?? ground.kinds ?? {}, lane: ground.lane ?? null, ballista: ground.ballista ?? 1
      },
      talents: {
        steady: owned("steady"), feet: owned("feet"), veteran: owned("veteran"), bounty: owned("bounty"),
        plunder: owned("plunder"), study: owned("study"), draw: owned("draw"),
        quiver: owned("quiver"), engineer: owned("engineer")
      },
      hero: {
        x: WIDTH / 2, y: 560, hp: hearts, maxHp: hearts, cool: 0, moving: false, aim: Math.PI / 2, hurt: 0,
        dash: 0, dashCool: 0, dashX: 0, dashY: 0, vx: 0, vy: 0, draw: 0, recover: 0,
        arrows: QUIVER.size + owned("quiver") * 2, reload: 0, reloadTried: false, charged: 0
      },
      gate, gateMax: gate, wave: 0, waveTimer: 0, queue: [], enemies: [], arrows: [], bolts: [], marks: [], traps: [],
      xp: 0, level: 1, next: 7, offers: [], picks: 0, rerolls: REROLLS, rerolled: 0, perks: {}, combos: [], shots: 0, weapon: null, weaponCool: 0, zones: [],
      score: 0, kills: 0, streak: 0, streakTimer: 0, nextId: 1, inputs: [], input: [0, 0, -1, 0, 0, 0],
      barrels: [], chest: null, villagers: [], cart: level?.mission === "supplies" ? { x: WIDTH / 2, y: 380, hp: 8, max: 8 } : null,
      fires: [], lane: null, ice: Boolean(level?.ice ?? ground.ice), spree: 0, lastKill: -99,
      bow: Boolean(level), chain: 0
    };
    startWave(state, []);
    // Perks chosen before the first raider arrives: the opening pick, and one more with Veteran.
    state.picks = (opening ? 1 : 0) + (state.talents.veteran ? 1 : 0);
    startingPick(state, []);
    return state;
  }

  function perk(state, id) {
    return state.perks[id] ?? 0;
  }

  function combo(state, id) {
    return state.combos.includes(id);
  }

  function isBossWave(state, wave) {
    // A campaign level has a boss only if it names one, and it comes with the last wave.
    if (state.stage) return wave === state.waveLimit && Boolean(LEVELS[state.stage - 1].boss);
    return wave % BOSS_EVERY === 0 || wave === state.waveLimit;
  }

  // The order of raiders in a wave. Later waves bring more and tougher kinds.
  function startWave(state, events) {
    state.wave += 1;
    const wave = state.wave;
    // Endless: past the usual last wave, raiders also walk a little faster each wave.
    if (state.waveLimit === 0 && wave > WAVES) state.mods.speed = Math.min(1.6, state.mods.speed * 1.025);
    const queue = [];
    const boss = isBossWave(state, wave);
    if (boss) {
      const round = Math.ceil(wave / BOSS_EVERY) - 1;
      queue.push({ kind: "boss", variant: LEVELS[state.stage - 1]?.boss ?? BOSSES[round % BOSSES.length], delay: 60 });
    }
    const count = Math.round((6 + wave * 2) * state.mods.count);
    const reach = wave + state.mods.early;
    const kinds = LEVELS[state.stage - 1]?.foes ?? Object.keys(KINDS).filter(kind => KINDS[kind].from <= reach);
    // Daily rules make some kinds more common.
    const pool = kinds.flatMap(kind => Array(1 + (state.mods.kinds[kind] ?? 0)).fill(kind));
    for (let index = 0; index < count; index += 1) {
      const roll = random(state);
      // Plain spearmen stay the most common.
      const kind = roll < .42 ? "spear" : pool[Math.floor(random(state) * pool.length)];
      queue.push({ kind, delay: Math.round(30 + random(state) * Math.max(30, 110 - wave * 5)) });
    }
    const level = LEVELS[state.stage - 1];
    if (level?.squads) squadWave(state, level.squads[wave - 1], queue);
    else if (level) {
      shapeWave(state, level, queue);
      groupWave(state, queue);
    }
    dressWave(state, level ?? openPlan(wave), queue, events);
    state.queue = queue;
    state.waveTimer = 0;
    state.traps = [];
    events.push({ type: "wave", wave, boss: queue[0]?.kind === "boss" ? BOSS_NAMES[queue[0].variant] : null });
  }

  // Replaces the drip of raiders with squads. The order of the middle squads changes from run to run.
  function squadWave(state, squads, queue) {
    queue.length = 0;
    const rest = squads.slice(1);
    for (let index = rest.length - 1; index > 0; index -= 1) {
      const other = Math.floor(random(state) * (index + 1));
      [rest[index], rest[other]] = [rest[other], rest[index]];
    }
    [squads[0], ...rest].forEach((squad, group) => {
      const middle = 90 + Math.floor(random(state) * (WIDTH - 180));
      squad.forEach((kind, index) => queue.push({
        kind, x: middle + (index - (squad.length - 1) / 2) * 44, delay: index ? 12 : group ? 220 : 60, squad: group
      }));
    });
  }

  // Gathers the drip of raiders into squads of three, keeping about the same time for the whole wave.
  function groupWave(state, queue) {
    const loose = order => order.kind !== "boss" && order.x === undefined;
    for (let at = 0; at < queue.length; at += 1) {
      if (!loose(queue[at])) continue;
      let size = 1;
      while (size < 3 && queue[at + size] && loose(queue[at + size])) size += 1;
      const squad = queue.slice(at, at + size);
      const time = squad.reduce((sum, order) => sum + order.delay, 0);
      const middle = 90 + Math.floor(random(state) * (WIDTH - 180));
      squad.forEach((order, index) => {
        order.x = middle + (index - (size - 1) / 2) * 44;
        order.delay = index ? 12 : Math.max(30, time - 12 * (size - 1));
        order.squad = at;
      });
      at += size - 1;
    }
  }

  // A campaign level's own turns. Everything is drawn from the run's seed, so a run still replays exactly.
  function shapeWave(state, level, queue) {
    if (level.miniboss && state.wave === 1) {
      state.miniWave = 4 + Math.floor(random(state) * (level.waves - 5));
      state.miniKind = random(state) < .5 ? "warlord" : "warden";
    }
    for (const order of queue) {
      if (order.kind === "boss") continue;
      if (level.uneven) order.delay = random(state) < .4 ? 10 : Math.round(order.delay * 1.5);
    }
    if (level.formation && state.wave > 1 && random(state) < level.formation) {
      const at = Math.floor(random(state) * queue.length);
      queue.splice(at, 0, ...[0, 1, 2, 3].map(index => ({ kind: "shield", x: 90 + index * 80, delay: index ? 1 : 50 })));
    }
    if (level.reinforce && random(state) < level.reinforce[0]) {
      level.reinforce[1].forEach((kind, index) => queue.push({ kind, delay: index ? 18 : 90 }));
    }
    for (const order of queue) {
      if (order.kind === "boss") continue;
      if (level.sides && order.x === undefined && random(state) < level.sides) {
        order.x = random(state) < .5 ? KINDS[order.kind].radius : WIDTH - KINDS[order.kind].radius;
        order.y = 40 + Math.floor(random(state) * 110);
      }
      if (level.empowered && random(state) < level.empowered) order.empowered = true;
    }
    if (level.miniboss && state.wave === state.miniWave) queue.unshift({ kind: "boss", variant: state.miniKind, delay: 60, weak: .35 });
  }

  // Runs without a level of their own (rooms, tournaments, daily, endless) grow the same events by wave.
  function openPlan(wave) {
    return {
      barrels: wave >= 2 ? .4 : 0, chest: wave >= 3 ? .3 : 0, climbers: wave >= 4 ? .08 : 0, captain: wave >= 6 ? .3 : 0,
      testudo: wave >= 5 ? .2 : 0, catapult: wave % 6 === 0 ? [wave] : null, fire: wave >= 7 ? .2 : 0
    };
  }

  // What happens on the field this wave. Everything comes from the run's seed, so a run still replays exactly.
  function dressWave(state, plan, queue, events) {
    const wave = state.wave;
    const chance = odds => odds > 0 && random(state) < odds;
    const between = (from, to) => from + Math.floor(random(state) * (to - from));
    for (const order of queue) {
      if (order.kind === "spear" && order.x === undefined && chance(plan.climbers)) order.kind = "climber";
    }
    if (wave > 1 && chance(plan.captain)) queue.splice(between(0, queue.length), 0, { kind: "captain", delay: 40 });
    if (wave > 1 && chance(plan.testudo)) {
      queue.splice(between(0, queue.length), 0, ...[0, 1, 2, 3, 4].map(index => ({ kind: "shield", x: 122 + index * 44, delay: index ? 1 : 60, locked: true })));
    }
    if (plan.catapult?.includes(wave)) queue.unshift({ kind: "catapult", x: between(60, WIDTH - 60), y: 46, delay: 40 });
    if (state.stage && plan.mission === "hunt" && wave === state.waveLimit) {
      queue.splice(Math.floor(queue.length / 2), 0, { kind: "captain", delay: 30, target: true });
    }
    // A barrel stays until an arrow finds it; never more than two on the field.
    const testudo = queue.some(order => order.locked);
    if (state.barrels.length < 2 && (testudo || chance(plan.barrels))) {
      state.barrels.push({ id: state.nextId++, x: between(60, WIDTH - 60), y: between(170, 390) });
      events.push({ type: "field", what: "barrel" });
    }
    if (!state.chest && chance(plan.chest)) {
      state.chest = { x: between(40, WIDTH - 40), y: between(HERO.top + 10, HERO.bottom - 10), timer: 480 };
      // Worth a risk: arrows are already on their way to where it lies.
      for (const side of [-1, 1]) mark(state, clampX(state.chest.x + side * 30), state.chest.y, 26, 130);
      events.push({ type: "field", what: "chest", x: state.chest.x, y: state.chest.y });
    }
    if (chance(plan.fire)) {
      for (let index = 0; index < 2; index += 1) state.fires.push({ x: between(40, WIDTH - 40), y: between(HERO.top + 5, HERO.bottom - 5), radius: 24, timer: 660, total: 660 });
      events.push({ type: "field", what: "fire" });
    }
    if (plan.mission === "escort") {
      for (let index = 0; index < 2; index += 1) {
        const side = random(state) < .5 ? -1 : 1;
        state.villagers.push({ id: state.nextId++, x: side < 0 ? -20 - index * 60 : WIDTH + 20 + index * 60, y: between(CROSSING - 12, CROSSING + 12), vx: -side * .65 });
      }
      events.push({ type: "field", what: "villagers" });
    }
    if (plan.collapse && wave === plan.collapse) {
      state.lane = [105, 315];
      state.mods.lane = state.lane;
      events.push({ type: "field", what: "collapse" });
    }
  }

  function blast(state, x, y, reach, power, events, big) {
    events.push({ type: "explode", x, y, reach, big });
    for (const other of [...state.enemies]) {
      if ((other.x - x) ** 2 + (other.y - y) ** 2 < (reach + other.radius) ** 2) {
        // A blast breaks a shield line.
        other.locked = false;
        hurt(state, other, power, "blast", events);
      }
    }
  }

  function bonus(state, what, points, x, y, events) {
    const gain = Math.round(points * state.mods.score);
    state.score += gain;
    events.push({ type: "bonus", what, points: gain, x, y });
  }

  const POT_FLIGHT = 80;

  // The things on the field that are not raiders.
  function tickField(state, events) {
    const hero = state.hero;
    const chest = state.chest;
    if (chest) {
      if ((chest.x - hero.x) ** 2 + (chest.y - hero.y) ** 2 < (HERO.radius + 14) ** 2) {
        state.chest = null;
        const what = hero.hp < hero.maxHp ? "heart" : state.gate < state.gateMax ? "gate" : "gold";
        if (what === "heart") hero.hp += 1;
        else if (what === "gate") state.gate = Math.min(state.gateMax, state.gate + 3);
        bonus(state, what, what === "gold" ? 600 : 200, chest.x, chest.y, events);
      } else if (--chest.timer <= 0) state.chest = null;
    }
    for (const fire of state.fires) {
      fire.timer -= 1;
      // The fire pot is still in the air: nothing burns until it breaks.
      if (fire.total - fire.timer < POT_FLIGHT || !canHurt(hero)) continue;
      if ((fire.x - hero.x) ** 2 + (fire.y - hero.y) ** 2 < (fire.radius + HERO.radius - 8) ** 2) damageHero(state, events);
    }
    state.fires = state.fires.filter(fire => fire.timer > 0);
    for (const villager of [...state.villagers]) {
      const afraid = state.enemies.some(enemy => enemy.kind !== "catapult" && (enemy.x - villager.x) ** 2 + (enemy.y - villager.y) ** 2 < 80 ** 2);
      villager.x += villager.vx * (afraid ? 1.45 : 1);
      const inside = villager.x > 0 && villager.x < WIDTH;
      const caught = inside && state.enemies.some(enemy => enemy.kind !== "catapult" && (enemy.x - villager.x) ** 2 + (enemy.y - villager.y) ** 2 < (enemy.radius + 9) ** 2);
      const safe = villager.vx > 0 ? villager.x > WIDTH + 10 : villager.x < -10;
      if (!caught && !safe) continue;
      state.villagers.splice(state.villagers.indexOf(villager), 1);
      if (safe) bonus(state, "saved", 150, villager.vx > 0 ? WIDTH - 30 : 30, villager.y, events);
      else {
        state.gate -= 2;
        events.push({ type: "lost", what: "villager", x: villager.x, y: villager.y });
      }
    }
    const cart = state.cart;
    if (!cart) return;
    for (const enemy of [...state.enemies]) {
      if (enemy.kind === "boss" || enemy.kind === "catapult" || enemy.climbing) continue;
      // Raiders near its road turn toward the supplies.
      if (enemy.y < cart.y && enemy.y > cart.y - 180 && Math.abs(enemy.x - cart.x) < 140) enemy.x += Math.sign(cart.x - enemy.x) * .3;
      if ((enemy.x - cart.x) ** 2 + (enemy.y - cart.y) ** 2 >= (enemy.radius + 22) ** 2) continue;
      state.enemies.splice(state.enemies.indexOf(enemy), 1);
      cart.hp -= KINDS[enemy.kind].gate;
      events.push({ type: "breach", enemy, damage: 0 });
      events.push({ type: "lost", what: "cart", x: cart.x, y: cart.y });
      if (cart.hp > 0) continue;
      state.cart = null;
      state.gate -= 6;
      events.push({ type: "field", what: "cart-lost" });
      return;
    }
  }

  function spawn(state, order, events) {
    const kind = KINDS[order.kind];
    const scale = (1 + (state.wave - 1) * .13) * state.mods.hp;
    const hp = Math.max(1, Math.round(kind.hp * scale * (order.kind === "boss" ? 1 + state.wave / 10 : 1) * (order.weak ?? 1) * (order.empowered ? 1.5 : 1) * (order.target ? 4 : 1)));
    const lane = state.mods.lane;
    const x = order.x ?? (lane ? lane[0] + random(state) * (lane[1] - lane[0]) : kind.radius + random(state) * (WIDTH - kind.radius * 2));
    const enemy = {
      id: state.nextId++, kind: order.kind, variant: order.variant ?? null, x, y: order.y ?? -kind.radius,
      hp, maxHp: hp, radius: kind.radius, cool: 90 + Math.floor(random(state) * 90), slow: 0, burn: 0, frozen: 0,
      // Bowmen stop at a range of their own to shoot; runners stop to pick a target, then charge.
      stopAt: order.kind === "bowman" ? 120 + random(state) * 140 : order.kind === "boss" ? 145
        : order.kind === "runner" ? 160 + random(state) * 120 : null,
      attack: 0, charge: null, windup: 0, stagger: 0, resist: 0, empowered: order.empowered === true,
      locked: order.locked === true, target: order.target === true, climbing: false, climbTime: 0, swing: 0
    };
    state.enemies.push(enemy);
    events.push({ type: "spawn", enemy });
  }

  function nearest(state) {
    let best = null;
    let distance = Infinity;
    for (const enemy of state.enemies) {
      if (enemy.y < 0) continue;
      const d = (enemy.x - state.hero.x) ** 2 + (enemy.y - state.hero.y) ** 2;
      if (d < distance) {
        distance = d;
        best = enemy;
      }
    }
    return best;
  }

  function shootArrow(state, x, y, angle, extra = {}) {
    const keen = perk(state, "keen") && random(state) < .2;
    state.arrows.push({
      x, y, vx: Math.cos(angle) * ARROW.speed, vy: -Math.sin(angle) * ARROW.speed,
      bounces: 1 + perk(state, "bounce") * 2, pierce: perk(state, "pierce"), life: ARROW.life, hit: [],
      bonus: 0, keen, ...extra
    });
  }

  // How many shots the quiver holds. Runs saved before Deep Quiver have no such talent.
  function quiverSize(state) {
    return QUIVER.size + (state.talents.quiver ?? 0) * 2;
  }

  function startReload(state, events) {
    state.hero.reload = 1;
    state.hero.reloadTried = false;
    events.push({ type: "reload" });
  }

  function finishReload(state, perfect, events) {
    Object.assign(state.hero, { reload: 0, arrows: quiverSize(state), charged: perfect ? QUIVER.charged : 0 });
    events.push({ type: perfect ? "perfect" : "reloaded" });
  }

  // `pressed` is a fresh press of the reload button.
  function tickReload(state, pressed, events) {
    const hero = state.hero;
    if (hero.reload === 0) {
      if (pressed && hero.arrows < quiverSize(state)) startReload(state, events);
      return;
    }
    if (pressed && !hero.reloadTried) {
      hero.reloadTried = true;
      if (hero.reload >= QUIVER.from && hero.reload <= QUIVER.to) return finishReload(state, true, events);
      events.push({ type: "fumble" });
    }
    hero.reload += 1;
    if (hero.reload > QUIVER.ticks) finishReload(state, false, events);
  }

  // Ticks to a full draw: Quick Draw and a steady arm shorten it.
  function fullDraw(state) {
    return Math.max(BOW.min + 4, Math.round(BOW.full / ((1 + perk(state, "rapid") * .25) * (1 + state.talents.steady * .08))));
  }

  // Arrow Storm: every 6th shot (5th at level 2) adds a wide fan.
  function loosedShot(state, events) {
    const hero = state.hero;
    hero.arrows -= 1;
    if (hero.arrows <= 0) startReload(state, events);
    state.shots += 1;
    const storm = perk(state, "storm");
    if (!storm || state.shots % (7 - storm) !== 0) return;
    for (const turn of [-.5, -.25, 0, .25, .5]) shootArrow(state, hero.x, hero.y - 10, hero.aim + turn, combo(state, "deadeye") ? { keen: true } : {});
    events.push({ type: "storm" });
  }

  // Drawing the bow by hand. `released` is the direction held on the tick before it was let go.
  function drawBow(state, held, released, events) {
    const hero = state.hero;
    if (hero.recover > 0) hero.recover -= 1;
    if (hero.dash > 0 || hero.reload > 0) {
      hero.draw = 0;
      return;
    }
    if (held >= 0) {
      if (hero.recover > 0) return;
      hero.draw += 1;
      hero.aim = held * Math.PI / 1800;
      if (hero.draw === 1) events.push({ type: "draw" });
      if (hero.draw === fullDraw(state)) events.push({ type: "full-draw" });
      return;
    }
    const draw = hero.draw;
    hero.draw = 0;
    // Putting the bow down does not bring an instant shot of his own.
    if (draw) hero.cool = BOW.auto;
    if (draw < BOW.min || released < 0) return;
    const full = draw >= fullDraw(state);
    const perfect = full && draw <= fullDraw(state) + BOW.perfect - BOW.full;
    hero.aim = released * Math.PI / 1800;
    const arrows = 1 + perk(state, "multi");
    const charged = hero.charged > 0 ? 1 : 0;
    hero.charged -= charged;
    for (let index = 0; index < arrows; index += 1) {
      const spread = (index - Math.floor((arrows - 1) / 2)) * .14;
      shootArrow(state, hero.x, hero.y - 10, hero.aim + spread, {
        aimed: true, drawn: full, perfect, lead: spread === 0, bonus: (full ? BOW.damage - 1 : 0) + (perfect ? 1 : 0) + charged,
        pierce: perk(state, "pierce") + (full ? 1 : 0)
      });
    }
    loosedShot(state, events);
    hero.recover = BOW.recover;
    events.push({ type: "shoot", angle: hero.aim, count: arrows, drawn: full, perfect });
  }

  // Accuracy: only the arrow loosed by hand straight at the aim counts. Hits in a row raise the score of aimed kills.
  function chainScale(state) {
    return Math.min(3, 1 + Math.floor(state.chain / 4) * .5);
  }

  function countShot(state, arrow, landed, events) {
    if (!arrow.lead || arrow.counted) return;
    arrow.counted = true;
    const before = chainScale(state);
    if (!landed && state.chain === 0) return;
    state.chain = landed ? state.chain + 1 : 0;
    events.push({ type: "chain", chain: state.chain, scale: chainScale(state), up: chainScale(state) > before });
  }

  // A full draw breaks off what a raider was about to do. A boss shrugs it off for a while after.
  function interrupt(state, enemy, events) {
    const winding = (enemy.kind === "runner" && enemy.windup > 0 && !enemy.charge)
      || (enemy.kind === "climber" && enemy.swing > 0)
      || (enemy.kind === "catapult" && enemy.cool <= 40)
      || ((enemy.kind === "bowman" || enemy.kind === "boss") && enemy.cool <= 45 && enemy.y > 0);
    if (!winding || enemy.resist > 0) return;
    if (enemy.kind === "boss") {
      enemy.cool += 90;
      enemy.resist = BOW.resist;
    } else {
      enemy.windup = 0;
      enemy.swing = 0;
      enemy.cool = enemy.kind === "catapult" ? 210 : 150;
      enemy.stagger = BOW.stagger;
    }
    events.push({ type: "interrupt", enemy });
  }

  function heroShoots(state, events) {
    const hero = state.hero;
    if (hero.cool > 0) hero.cool -= 1;
    // While the bow is in hand the archer does not shoot on his own.
    if (state.bow && (hero.draw > 0 || state.input[2] >= 0)) return;
    if (hero.cool > 0 || hero.dash > 0 || hero.reload > 0) return;
    const onTheMove = hero.moving && !perk(state, "ranger");
    if (onTheMove) return;
    const target = nearest(state);
    if (!target) return;
    // A chosen direction wins; without one the archer picks the nearest raider.
    const aim = state.input[2];
    hero.aim = aim >= 0 ? aim * Math.PI / 1800 : Math.atan2(hero.y - target.y, target.x - hero.x);
    // Left alone, the archer shoots slowly: drawing by hand is where the damage is.
    const pause = state.bow ? BOW.auto : 23;
    const arrows = 1 + perk(state, "multi");
    const charged = hero.charged > 0;
    if (charged) hero.charged -= 1;
    for (let index = 0; index < arrows; index += 1) {
      // One arrow always flies straight at the aim: a pair around it could miss a far raider for ever.
      const spread = (index - Math.floor((arrows - 1) / 2)) * .14;
      shootArrow(state, hero.x, hero.y - 10, hero.aim + spread, charged ? { bonus: 1 } : {});
    }
    loosedShot(state, events);
    const rate = (1 + perk(state, "rapid") * .25) * (1 + state.talents.steady * .08);
    const moving = hero.moving && !combo(state, "wind") ? 2 : 1;
    hero.cool = Math.round(pause / rate * moving);
    events.push({ type: "shoot", angle: hero.aim, count: arrows });
  }

  function hurt(state, enemy, amount, source, events, arrow) {
    if (enemy.hp <= 0) return;
    enemy.hp -= amount;
    events.push({ type: "hit", enemy, amount, source, keen: Boolean(arrow?.keen) });
    if (enemy.kind === "boss" && !enemy.decoy && enemy.phase !== 2 && enemy.hp > 0 && enemy.hp * 2 <= enemy.maxHp) {
      enemy.phase = 2;
      enemy.attack = 0;
      enemy.cool = Math.min(enemy.cool, 70);
      events.push({ type: "boss-phase", enemy });
    }
    if (arrow) {
      if (perk(state, "fire")) enemy.burn = 180;
      if (perk(state, "frost")) enemy.slow = 120;
      if (combo(state, "icelance") && arrow.pierced) enemy.frozen = 40;
      // A small push back makes every hit felt.
      if (enemy.kind !== "boss" && enemy.kind !== "catapult") enemy.y -= 3;
    }
    if (source === "blast" && combo(state, "firestorm")) enemy.burn = 180;
    if (enemy.hp > 0) return;
    // A shadow of Sir Guy only fades: no score, experience or blast.
    if (enemy.decoy) return fade(state, enemy, events);
    state.enemies.splice(state.enemies.indexOf(enemy), 1);
    if (enemy.kind === "boss") for (const other of state.enemies.filter(item => item.decoy)) fade(state, other, events);
    state.kills += 1;
    state.streak += 1;
    state.streakTimer = 90;
    const kind = KINDS[enemy.kind];
    // A kill by hand is worth twice as much, and more with every hit in a row.
    const skill = arrow?.aimed ? 2 * chainScale(state) : 1;
    state.score += Math.round(10 * kind.xp * Math.min(5, 1 + Math.floor(state.streak / 5)) * skill * state.mods.score);
    events.push({ type: "kill", enemy, streak: state.streak, source });
    state.spree = state.tick - state.lastKill <= 12 ? state.spree + 1 : 1;
    state.lastKill = state.tick;
    if (state.spree >= 2) bonus(state, "multi", 25 * state.spree, enemy.x, enemy.y, events);
    if (source === "arrow" && Math.hypot(enemy.x - state.hero.x, enemy.y - state.hero.y) > 340) bonus(state, "long", 30, enemy.x, enemy.y, events);
    if (enemy.target) {
      // Without their commander the rest run.
      state.queue = [];
      for (const other of [...state.enemies]) fade(state, other, events);
      bonus(state, "hunt", 1000, enemy.x, enemy.y, events);
      events.push({ type: "field", what: "routed" });
    }
    if (enemy.kind === "boss" && state.talents.bounty) {
      state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 2);
      events.push({ type: "heal-hero" });
    }
    gainXp(state, kind.xp * (1 + state.talents.study * .15), events);
    if (enemy.kind === "sapper" || perk(state, "blast")) {
      const big = enemy.kind === "sapper";
      const reach = (big ? 70 : 40 + perk(state, "blast") * 15) * (combo(state, "firestorm") ? 1.35 : 1);
      const power = big ? 4 : perk(state, "blast") * 2;
      events.push({ type: "explode", x: enemy.x, y: enemy.y, reach, big });
      for (const other of [...state.enemies]) {
        if ((other.x - enemy.x) ** 2 + (other.y - enemy.y) ** 2 < (reach + other.radius) ** 2) hurt(state, other, power, "blast", events);
      }
    }
    if (arrow && perk(state, "split") && !arrow.child) {
      const angle = Math.atan2(-arrow.vy, arrow.vx);
      const bonus = combo(state, "hail") ? 1 : 0;
      for (const turn of perk(state, "split") > 1 ? [-.5, -.25, .25, .5] : [-.4, .4]) {
        shootArrow(state, enemy.x, enemy.y, angle + turn, { child: true, hit: [enemy.id], bonus });
      }
      events.push({ type: "split", x: enemy.x, y: enemy.y });
    }
  }

  function startingPick(state, events) {
    if (state.picks <= 0 || state.phase !== "play") return;
    state.picks -= 1;
    offerPerks(state, events);
  }

  function offerPerks(state, events, roll = () => random(state), skip = []) {
    // The first level-up is the choice of a second weapon.
    const offers = [];
    // Healing is pointless before the first raider.
    const open = PERKS.filter(item => !item.weapon && perk(state, item.id) < item.max && (item.needs !== "weapon" || state.weapon)
      && (item.id !== "mend" || state.tick > 0));
    const size = state.talents.draw ? 4 : 3;
    if (!state.weapon && state.level >= 2) offers.push(...PERKS.filter(item => item.weapon).map(item => item.id));
    // A reroll shows other cards, as long as enough of them are left.
    const fresh = open.filter(item => !skip.includes(item.id));
    const from = fresh.length >= size - offers.length ? fresh : open;
    while (offers.length < size && from.some(item => !offers.includes(item.id))) {
      const pick = from[Math.floor(roll() * from.length)].id;
      if (!offers.includes(pick)) offers.push(pick);
    }
    state.offers = offers;
    state.phase = "level";
    events.push({ type: "level", level: state.level });
  }

  // Cards that a reroll would change. The three second weapons always stay.
  function canReroll(state) {
    return state.phase === "level" && (state.rerolls ?? 0) > 0 && state.offers.some(id => !WEAPONS[id]);
  }

  // New cards in place of the ones shown. Drawn from their own generator, so using a reroll
  // never changes which raiders come later.
  function reroll(state, events = []) {
    if (!canReroll(state)) return false;
    state.rerolls -= 1;
    state.rerolled += 1;
    const own = { rng: hashSeed(`${state.seed}:reroll:${state.level}:${state.rerolled}`) };
    offerPerks(state, [], () => random(own), state.offers);
    state.inputs.push([state.tick, "reroll"]);
    events.push({ type: "reroll" });
    return true;
  }

  function gainXp(state, amount, events) {
    state.xp += amount;
    if (state.xp < state.next || state.phase !== "play") return;
    state.xp -= state.next;
    state.level += 1;
    state.next = Math.round(state.next * 1.36 + 4);
    offerPerks(state, events);
  }

  function choose(state, id, events = []) {
    if (state.phase !== "level" || !state.offers.includes(id)) return false;
    state.perks[id] = perk(state, id) + 1;
    if (WEAPONS[id]) {
      state.weapon = id;
      state.weaponCool = 300;
    }
    if (id === "mend") {
      state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 2);
      state.gate = Math.min(state.gateMax, state.gate + 4);
    }
    for (const item of COMBOS) {
      if (!state.combos.includes(item.id) && item.parts.every(part => perk(state, part))) {
        state.combos.push(item.id);
        events.push({ type: "combo", id: item.id });
      }
    }
    state.offers = [];
    state.phase = "play";
    state.inputs.push([state.tick, "perk", id]);
    events.push({ type: "perk", id });
    startingPick(state, events);
    // Experience left over may already be enough for the next level.
    gainXp(state, 0, events);
    return true;
  }

  function moveArrow(state, arrow, events) {
    arrow.x += arrow.vx;
    arrow.y += arrow.vy;
    arrow.life -= 1;
    let bounced = false;
    if (arrow.x < ARROW.radius || arrow.x > WIDTH - ARROW.radius) {
      arrow.vx = -arrow.vx;
      arrow.x = Math.max(ARROW.radius, Math.min(WIDTH - ARROW.radius, arrow.x));
      bounced = true;
    }
    if (arrow.y < ARROW.radius) {
      arrow.vy = -arrow.vy;
      arrow.y = ARROW.radius;
      bounced = true;
    }
    if (bounced) {
      arrow.bounces -= 1;
      arrow.hit = [];
      if (combo(state, "king")) arrow.bonus += 1;
      if (arrow.bounces < 0) arrow.life = 0;
      else events.push({ type: "bounce", x: arrow.x, y: arrow.y });
    }
    if (arrow.y > HEIGHT) arrow.life = 0;
    if (arrow.life <= 0) return;
    for (const barrel of state.barrels) {
      if ((barrel.x - arrow.x) ** 2 + (barrel.y - arrow.y) ** 2 > (14 + ARROW.radius) ** 2) continue;
      // Aimed arrows always set it off. The archer's own aim waits until there is a crowd to catch.
      const crowd = state.enemies.filter(enemy => (enemy.x - barrel.x) ** 2 + (enemy.y - barrel.y) ** 2 < (80 + enemy.radius) ** 2).length;
      if (!arrow.aimed && state.input[2] < 0 && crowd < 2) continue;
      countShot(state, arrow, true, events);
      state.barrels.splice(state.barrels.indexOf(barrel), 1);
      arrow.life = 0;
      blast(state, barrel.x, barrel.y, 85, 5 + Math.floor(state.wave / 2), events, true);
      return;
    }
    for (const enemy of [...state.enemies]) {
      if (enemy.hp <= 0 || arrow.hit.includes(enemy.id)) continue;
      if ((enemy.x - arrow.x) ** 2 + (enemy.y - arrow.y) ** 2 > (enemy.radius + ARROW.radius) ** 2) continue;
      arrow.hit.push(enemy.id);
      // Shield bearers and the Black Knight turn aside arrows from the front.
      const guarded = (enemy.kind === "shield" || (enemy.variant === "warden" && !(enemy.open > 0))) && arrow.vy < 0 && Math.abs(arrow.vx) < -arrow.vy * .9;
      // Shoulder to shoulder, not even a piercing arrow gets through until the line breaks up.
      const wall = guarded && enemy.locked && enemy.y < 360 && state.enemies.filter(other => other.locked).length >= 3;
      if (guarded && !arrow.drawn && (!arrow.pierce || wall)) {
        countShot(state, arrow, false, events);
        arrow.vy = -arrow.vy;
        events.push({ type: "blocked", enemy });
        return;
      }
      if (guarded && arrow.drawn) {
        enemy.locked = false;
        events.push({ type: "shatter", enemy });
      }
      countShot(state, arrow, true, events);
      if (arrow.drawn) interrupt(state, enemy, events);
      const damage = (1 + perk(state, "power") + arrow.bonus) * (arrow.keen ? 2 : 1);
      hurt(state, enemy, damage, "arrow", events, arrow);
      if (arrow.pierce > 0) {
        arrow.pierce -= 1;
        arrow.pierced = true;
      } else {
        arrow.life = 0;
        return;
      }
    }
  }

  function bolt(state, x, y, angle, speed = BOLT.speed) {
    const fast = speed * state.mods.bolt * (1 + Math.min(.4, state.wave * .02));
    state.bolts.push({ x, y, vx: Math.cos(angle) * fast, vy: Math.sin(angle) * fast });
  }

  function aimAt(state, enemy) {
    return Math.atan2(state.hero.y - enemy.y, state.hero.x - enemy.x);
  }

  function fade(state, enemy, events) {
    const index = state.enemies.indexOf(enemy);
    if (index < 0) return;
    state.enemies.splice(index, 1);
    events.push({ type: "fade", enemy });
  }

  // The attack a boss is preparing, so the screen can show which one is coming.
  function nextAttack(enemy) {
    if (enemy.kind !== "boss" || enemy.decoy) return null;
    const list = (BOSS_ATTACKS[enemy.variant] ?? BOSS_ATTACKS.warlord)[enemy.phase === 2 ? 1 : 0];
    return list[enemy.attack % list.length];
  }

  const clampX = (x, edge = 20) => Math.max(edge, Math.min(WIDTH - edge, x));
  const clampY = y => Math.max(HERO.top, Math.min(HERO.bottom, y));

  function mark(state, x, y, radius, timer) {
    state.marks.push({ x, y, radius, timer, total: timer });
  }

  // Sir Guy and two shadows of him, standing where nobody can tell which is which.
  function mirror(state, enemy, events) {
    if (state.enemies.some(other => other.decoy)) return;
    const places = [80, WIDTH / 2, WIDTH - 80];
    const own = Math.floor(random(state) * places.length);
    events.push({ type: "leap", enemy, x: enemy.x, y: enemy.y });
    enemy.x = places[own];
    for (const [index, x] of places.entries()) {
      if (index === own) continue;
      const hp = 6 + state.wave;
      const shadow = {
        id: state.nextId++, kind: "boss", variant: enemy.variant, decoy: true, life: 600, x, y: enemy.y,
        hp, maxHp: hp, radius: enemy.radius, cool: 60 + Math.floor(random(state) * 90), slow: 0, burn: 0, frozen: 0,
        stopAt: enemy.stopAt, attack: 0, charge: null, windup: 0
      };
      state.enemies.push(shadow);
      events.push({ type: "spawn", enemy: shadow });
    }
  }

  // A boss attack, taken in turn from its list.
  function bossAttacks(state, enemy, events) {
    const attack = nextAttack(enemy);
    enemy.attack += 1;
    const fromY = enemy.y + enemy.radius / 2;
    if (attack === "volley") {
      // Three quick shots, each aimed where the archer is by then.
      enemy.burst = 3;
      enemy.cool = 170;
    } else if (attack === "muster") {
      // Calls bowmen to his sides, but never builds up more than a small squad.
      if (state.enemies.filter(other => other.kind === "bowman").length < 3) {
        state.queue.unshift({ kind: "bowman", delay: 1, x: clampX(enemy.x - 90), y: enemy.y }, { kind: "bowman", delay: 12, x: clampX(enemy.x + 90), y: enemy.y });
      }
      enemy.cool = 150;
    } else if (attack === "rain") {
      // Three marked spots around the archer; standing on one when it lands hurts.
      for (let index = 0; index < 3; index += 1) {
        const x = clampX(state.hero.x + (index - 1) * 55 + (random(state) - .5) * 30);
        const y = clampY(state.hero.y + (random(state) - .5) * 50);
        mark(state, x, y, 34, 70);
      }
      enemy.cool = 200;
    } else if (attack === "sweep") {
      // A line of strikes runs across the wall, leaving one gap to stand in.
      const columns = 7;
      const gap = 1 + Math.floor(random(state) * (columns - 2));
      const fromLeft = random(state) < .5;
      for (let index = 0; index < columns; index += 1) {
        if (index === gap) continue;
        mark(state, (index + .5) * WIDTH / columns, state.hero.y, 30, 55 + (fromLeft ? index : columns - 1 - index) * 8);
      }
      enemy.cool = 210;
    } else if (attack === "ring") {
      for (let index = 0; index < 14; index += 1) bolt(state, enemy.x, enemy.y, index / 14 * Math.PI * 2 + enemy.attack * .2, BOLT.speed * .8);
      enemy.cool = 190;
    } else if (attack === "charge") {
      // A charge across the field, telegraphed by a pause.
      enemy.windup = 50;
      enemy.charge = { x: state.hero.x };
      enemy.cool = 210;
    } else if (attack === "throw") {
      // His shield flies at the archer and comes back. Until it does, his front is bare.
      bolt(state, enemy.x, fromY, aimAt(state, enemy), BOLT.speed * 1.2);
      Object.assign(state.bolts.at(-1), { shield: true, turn: 95, owner: enemy.id });
      enemy.open = 190;
      enemy.cool = 200;
    } else if (attack === "spiral") {
      enemy.spiral = 24;
      enemy.cool = 200;
    } else if (attack === "leap") {
      // Jumps elsewhere and scatters caltrops beside the archer.
      events.push({ type: "leap", enemy, x: enemy.x, y: enemy.y });
      enemy.x = 60 + random(state) * (WIDTH - 120);
      for (const side of [-1, 1]) {
        if (state.traps.length >= TRAP.most) state.traps.shift();
        const x = clampX(state.hero.x + side * (50 + random(state) * 60));
        state.traps.push({ x, y: clampY(state.hero.y + (random(state) - .5) * 50), radius: TRAP.radius, timer: TRAP.life, total: TRAP.life });
      }
      enemy.cool = 140;
    } else if (attack === "summon") {
      state.queue.unshift({ kind: "runner", delay: 1, x: clampX(enemy.x - 50), y: enemy.y }, { kind: "runner", delay: 15, x: clampX(enemy.x + 50), y: enemy.y }, { kind: "sapper", delay: 25 });
      enemy.cool = 180;
    } else if (attack === "mirror") {
      mirror(state, enemy, events);
      enemy.cool = 150;
    }
    events.push({ type: "boss-attack", enemy, attack });
  }

  function enemyActs(state, enemy, events) {
    const kind = KINDS[enemy.kind];
    if (enemy.burn > 0) {
      enemy.burn -= 1;
      if (enemy.burn % 40 === 0) hurt(state, enemy, 1, "burn", events);
      if (enemy.hp <= 0) return;
    }
    if (enemy.frozen > 0) {
      enemy.frozen -= 1;
      return;
    }
    const led = enemy.kind !== "captain" && state.enemies.some(other => other.kind === "captain" && (other.x - enemy.x) ** 2 + (other.y - enemy.y) ** 2 < 110 ** 2);
    const speed = kind.speed * state.mods.speed * (enemy.slow > 0 ? .5 : 1) * (enemy.empowered ? 1.2 : 1) * (led ? 1.4 : 1);
    if (state.lane && enemy.kind !== "boss") {
      const inside = Math.max(state.lane[0], Math.min(state.lane[1], enemy.x));
      enemy.x += Math.sign(inside - enemy.x) * Math.min(2, Math.abs(inside - enemy.x));
    }
    if (enemy.resist > 0) enemy.resist -= 1;
    // Knocked out of its stride by a drawn arrow.
    if (enemy.stagger > 0) {
      enemy.stagger -= 1;
      return;
    }
    if (enemy.slow > 0) enemy.slow -= 1;
    if (enemy.open > 0) enemy.open -= 1;
    if (enemy.decoy && --enemy.life <= 0) return fade(state, enemy, events);
    const hero = state.hero;

    if (enemy.kind === "catapult") {
      // It never advances: it lobs stones at where the archer stands until it is broken.
      if (enemy.cool > 0) enemy.cool -= 1;
      if (enemy.cool === 0) {
        mark(state, clampX(hero.x), clampY(hero.y), 36, 80);
        events.push({ type: "lob", enemy, x: clampX(hero.x), y: clampY(hero.y) });
        enemy.cool = 210;
      }
      return;
    }
    if (enemy.kind === "climber" && (enemy.climbing || enemy.y >= GATE_Y - 8)) {
      // Up the ladder and onto the wall, then at the archer with a sword.
      if (!enemy.climbing) {
        enemy.climbing = true;
        enemy.y = GATE_Y + 6;
        enemy.climbTime = 55;
        enemy.cool = 0;
        enemy.swing = 0;
        events.push({ type: "climb", enemy });
      }
      // Still on the rungs.
      if (enemy.climbTime > 0) {
        enemy.climbTime -= 1;
        return;
      }
      const far = Math.hypot(hero.x - enemy.x, hero.y - enemy.y) || 1;
      if (enemy.swing > 0) {
        // The blade is up: there is time to get out of its reach.
        enemy.swing -= 1;
        if (enemy.swing === 0) {
          const hit = far <= 56 && canHurt(hero);
          if (hit) damageHero(state, events);
          events.push({ type: "slash", enemy, x: hero.x, y: hero.y, hit });
          enemy.cool = 70;
        }
        return;
      }
      if (far > 42) {
        enemy.x += (hero.x - enemy.x) / far * speed * 1.4;
        // He stays up on the wall.
        enemy.y = Math.max(GATE_Y + 6, enemy.y + (hero.y - enemy.y) / far * speed * 1.4);
      }
      if (enemy.cool > 0) enemy.cool -= 1;
      else if (far <= 48) enemy.swing = 34;
      return;
    }

    if (enemy.kind === "runner" && enemy.charge) {
      // Charging: straight at the spot it picked, fast. It does not stop at the gate line.
      enemy.x += enemy.charge.vx;
      enemy.y += enemy.charge.vy;
      if (enemy.y > HEIGHT + 30 || enemy.x < -30 || enemy.x > WIDTH + 30) {
        state.enemies.splice(state.enemies.indexOf(enemy), 1);
        return;
      }
      // It reaches the wall: it strikes the gate, and the archer too if he stands in its way.
      if (enemy.y >= GATE_Y) {
        state.enemies.splice(state.enemies.indexOf(enemy), 1);
        state.gate -= kind.gate;
        state.streak = 0;
        events.push({ type: "breach", enemy, damage: kind.gate });
        if (canHurt(hero) && (enemy.x - hero.x) ** 2 + (enemy.y - hero.y) ** 2 < (enemy.radius + HERO.radius + 50) ** 2) damageHero(state, events);
        return;
      }
    } else if (enemy.kind === "runner" && enemy.y >= enemy.stopAt) {
      // Stops, picks the archer's spot, and charges after a short warning.
      if (enemy.windup === 0) enemy.windup = 50;
      enemy.windup -= 1;
      if (enemy.windup === 0) {
        const angle = Math.atan2(hero.y - enemy.y, hero.x - enemy.x);
        const pace = 5 * Math.min(1.3, state.mods.speed);
        enemy.charge = { vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace };
        events.push({ type: "charge", enemy });
      }
    } else if (enemy.variant === "warden" && enemy.charge) {
      // The Black Knight: a pause, then a sweep across the field to where the archer stood.
      if (enemy.windup > 0) enemy.windup -= 1;
      else {
        const step = Math.sign(enemy.charge.x - enemy.x) * 4.5;
        if (Math.abs(enemy.charge.x - enemy.x) <= 4.5) {
          enemy.x = enemy.charge.x;
          enemy.charge = null;
          for (let index = 0; index < 8; index += 1) bolt(state, enemy.x, enemy.y, Math.PI * (.1 + index * .8 / 7), BOLT.speed * .9);
          events.push({ type: "slam", enemy });
          // Out of breath after the slam: arrows from the front get through for a moment.
          enemy.open = 130;
          events.push({ type: "open", enemy });
        } else enemy.x += step;
      }
    } else {
      const holding = enemy.stopAt !== null && enemy.y >= enemy.stopAt;
      if (!holding) enemy.y += speed;
    }

    if (enemy.burst > 0 && state.tick % 12 === 0) {
      enemy.burst -= 1;
      bolt(state, enemy.x, enemy.y + enemy.radius / 2, aimAt(state, enemy), BOLT.speed * 1.1);
    }
    if (enemy.spiral > 0 && state.tick % 4 === 0) {
      enemy.spiral -= 1;
      bolt(state, enemy.x, enemy.y, enemy.spiral * .55, BOLT.speed * .75);
      bolt(state, enemy.x, enemy.y, enemy.spiral * .55 + Math.PI, BOLT.speed * .75);
    }
    if (enemy.cool > 0) enemy.cool -= 1;
    if (enemy.cool === 0 && enemy.y > 0) {
      if (enemy.kind === "bowman") {
        bolt(state, enemy.x, enemy.y + enemy.radius / 2, aimAt(state, enemy));
        // Later waves: some bowmen shoot a pair.
        if (state.wave >= 8 && random(state) < .4) bolt(state, enemy.x, enemy.y + enemy.radius / 2, aimAt(state, enemy) + .12);
        events.push({ type: "bolt", enemy });
        enemy.cool = Math.max(130, 210 - state.wave * 4);
      } else if (enemy.decoy) {
        bolt(state, enemy.x, enemy.y + enemy.radius / 2, aimAt(state, enemy));
        enemy.cool = 150;
      } else if (enemy.kind === "boss") {
        bossAttacks(state, enemy, events);
        // Sir Guy, at the very end of the campaign: nearly beaten, he hardly pauses.
        if (LEVELS[state.stage - 1]?.frenzy && enemy.hp * 4 < enemy.maxHp) enemy.cool = Math.round(enemy.cool * .65);
      } else if (enemy.kind === "healer") {
        for (const other of state.enemies) {
          if (other === enemy || other.hp >= other.maxHp) continue;
          if ((other.x - enemy.x) ** 2 + (other.y - enemy.y) ** 2 > 90 ** 2) continue;
          other.hp = Math.min(other.maxHp, other.hp + 2);
          events.push({ type: "heal", enemy: other, healer: enemy });
        }
        enemy.cool = 150;
      } else enemy.cool = 999;
    }
    // A raider at the gate breaks through: the gate takes damage.
    if (enemy.y >= GATE_Y && !enemy.charge) {
      state.enemies.splice(state.enemies.indexOf(enemy), 1);
      state.gate -= kind.gate;
      state.streak = 0;
      events.push({ type: "breach", enemy, damage: kind.gate });
      return;
    }
    // Touching the archer hurts him, and the raider is thrown back.
    if (canHurt(hero) && (enemy.x - hero.x) ** 2 + (enemy.y - hero.y) ** 2 < (enemy.radius + HERO.radius) ** 2) {
      damageHero(state, events);
      if (enemy.kind === "runner") {
        state.enemies.splice(state.enemies.indexOf(enemy), 1);
        events.push({ type: "breach", enemy, damage: 0 });
      } else enemy.y -= 30;
    }
  }

  function canHurt(hero) {
    return hero.hurt === 0 && hero.dash === 0;
  }

  function damageHero(state, events) {
    state.hero.hp -= 1;
    state.hero.hurt = 60;
    state.streak = 0;
    events.push({ type: "hurt", hp: state.hero.hp });
    if (perk(state, "spite")) {
      for (let index = 0; index < 10; index += 1) shootArrow(state, state.hero.x, state.hero.y, index / 10 * Math.PI * 2, { child: true });
      events.push({ type: "storm" });
    }
  }

  // How far along a warning is, from 0 to 1, for bowmen, bosses and runners about to strike.
  function drawing(enemy) {
    if (enemy.kind === "runner") return enemy.windup > 0 && !enemy.charge ? 1 - enemy.windup / 50 : 0;
    if (enemy.variant === "warden" && enemy.charge && enemy.windup > 0) return 1 - enemy.windup / 50;
    if (enemy.kind !== "bowman" && enemy.kind !== "boss") return 0;
    return enemy.cool <= 45 && enemy.y > 0 ? 1 - enemy.cool / 45 : 0;
  }

  function dashCooldown(state) {
    return Math.round(DASH.cool * (1 - state.talents.feet * .15));
  }

  function weaponCooldown(state) {
    return Math.round(WEAPONS[state.weapon] * (1 - perk(state, "quarter") * .15) * (1 - (state.talents.engineer ?? 0) * .08));
  }

  // Fires the second weapon. Returns false when there is nothing to use it on.
  function useWeapon(state, events) {
    const hero = state.hero;
    const power = Math.round((8 + state.wave * 2) * BALLISTA_FORCE * (state.weapon === "ballista" ? state.mods.ballista ?? 1 : 1));
    if (state.weapon === "ballista") {
      const target = nearest(state);
      const aim = state.input[2];
      const angle = aim >= 0 ? aim * Math.PI / 1800 : target ? Math.atan2(hero.y - target.y, target.x - hero.x) : Math.PI / 2;
      const ux = Math.cos(angle);
      const uy = -Math.sin(angle);
      events.push({ type: "weapon", id: "ballista", x: hero.x, y: hero.y - 10, angle });
      for (const enemy of [...state.enemies]) {
        const along = (enemy.x - hero.x) * ux + (enemy.y - hero.y) * uy;
        const across = Math.abs((enemy.x - hero.x) * uy - (enemy.y - hero.y) * ux);
        if (along > 0 && across < enemy.radius + 16) hurt(state, enemy, power, "ballista", events);
      }
      return true;
    }
    if (state.weapon === "oil") {
      state.zones.push({ kind: "oil", x: WIDTH / 2, y: GATE_Y - 40, w: WIDTH, h: 80, timer: 420, total: 420 });
      events.push({ type: "weapon", id: "oil", x: WIDTH / 2, y: GATE_Y - 40 });
      return true;
    }
    if (state.weapon === "rain") {
      // The raider with the most others around it marks the middle of the storm.
      let best = null;
      let crowd = -1;
      for (const enemy of state.enemies) {
        if (enemy.y < 0) continue;
        const near = state.enemies.filter(other => (other.x - enemy.x) ** 2 + (other.y - enemy.y) ** 2 < 90 ** 2).length;
        if (near > crowd || (near === crowd && enemy.y > best.y)) { best = enemy; crowd = near; }
      }
      if (!best) return false;
      state.zones.push({ kind: "rain", x: best.x, y: best.y, r: 95, timer: RAIN_FLIGHT + RAIN_BURN, total: RAIN_FLIGHT + RAIN_BURN });
      events.push({ type: "weapon", id: "rain", x: best.x, y: best.y });
      return true;
    }
    return false;
  }

  // Fire Rain burns for RAIN_BURN ticks, once its first arrows have come down after RAIN_FLIGHT ticks.
  // Oil and fire on the ground.
  function tickZones(state, events) {
    for (const zone of state.zones) {
      zone.timer -= 1;
      const power = Math.max(2, Math.round(2 + state.wave * .4));
      for (const enemy of [...state.enemies]) {
        if (zone.kind === "oil" && enemy.y > zone.y - zone.h / 2 && enemy.y < zone.y + zone.h / 2) {
          enemy.slow = Math.max(enemy.slow, 30);
          enemy.burn = Math.max(enemy.burn, 60);
          if (zone.timer % 30 === 0 && state.enemies.includes(enemy)) hurt(state, enemy, Math.max(1, Math.round(state.wave * .2)), "oil", events);
        } else if (zone.kind === "rain" && zone.timer < RAIN_BURN && zone.timer % 15 === 0 && (enemy.x - zone.x) ** 2 + (enemy.y - zone.y) ** 2 < (zone.r + enemy.radius) ** 2) {
          enemy.burn = Math.max(enemy.burn, 120);
          if (state.enemies.includes(enemy)) hurt(state, enemy, power, "rain", events);
        }
      }
      if (zone.kind === "rain" && zone.timer < RAIN_BURN && zone.timer % 15 === 0) events.push({ type: "pulse", x: zone.x, y: zone.y, r: zone.r });
    }
    state.zones = state.zones.filter(zone => zone.timer > 0);
  }

  // One tick. `move` is [dx, dy, aim, dash, fire, reload]: the stick direction, each part from -10 to 10 ([0, 0] stands and shoots),
  // the aim in tenths of a degree from 50 to 1750 (or -1 to aim at the nearest raider), 1 while dodge is held,
  // 1 while the second-weapon button is held, and 1 while the reload button is held.
  function step(state, move, events = []) {
    if (state.phase !== "play") return events;
    const [rawX, rawY, rawAim, rawDash, rawFire, rawReload] = Array.isArray(move) ? move : [];
    const dx = Math.max(-10, Math.min(10, Math.round(rawX) || 0));
    const dy = Math.max(-10, Math.min(10, Math.round(rawY) || 0));
    const aim = Number.isFinite(rawAim) && rawAim >= 0 ? Math.max(50, Math.min(1750, Math.round(rawAim))) : -1;
    const dash = rawDash ? 1 : 0;
    const fire = rawFire ? 1 : 0;
    const reload = rawReload ? 1 : 0;
    const reloading = reload === 1 && state.input[5] !== 1;
    const pressed = dash === 1 && state.input[3] !== 1;
    const fired = fire === 1 && state.input[4] !== 1;
    // The direction held until now: letting go of the bow shoots that way.
    const released = state.input[2];
    if (dx !== state.input[0] || dy !== state.input[1] || aim !== state.input[2] || dash !== state.input[3] || fire !== state.input[4] || reload !== state.input[5]) {
      state.input = [dx, dy, aim, dash, fire, reload];
      state.inputs.push([state.tick, dx, dy, aim, dash, fire, reload]);
    }
    if (state.weaponCool > 0) state.weaponCool -= 1;
    if (fired && state.weapon && state.weaponCool === 0 && useWeapon(state, events)) state.weaponCool = weaponCooldown(state);
    const hero = state.hero;
    const length = Math.hypot(dx, dy);
    hero.moving = length > 1;
    if (hero.dashCool > 0) hero.dashCool -= 1;
    if (pressed && hero.dash === 0 && hero.dashCool === 0) {
      // Roll the way the stick points, or sideways away from the nearest danger when standing.
      const away = hero.moving ? null : nearest(state);
      const rx = hero.moving ? dx / length : away ? Math.sign(hero.x - away.x) || 1 : 1;
      const ry = hero.moving ? dy / length : 0;
      hero.dash = DASH.ticks;
      hero.dashX = rx;
      hero.dashY = ry;
      hero.dashCool = dashCooldown(state);
      events.push({ type: "dash" });
    }
    if (hero.dash > 0) {
      hero.dash -= 1;
      hero.x += hero.dashX * HERO.speed * DASH.speed;
      hero.y += hero.dashY * HERO.speed * DASH.speed;
      hero.moving = true;
    } else if (state.ice) {
      // Slow to start and slow to stop.
      hero.vx = hero.vx * .9 + (hero.moving ? dx / length * HERO.speed : 0) * .1;
      hero.vy = hero.vy * .9 + (hero.moving ? dy / length * HERO.speed : 0) * .1;
      hero.x += hero.vx;
      hero.y += hero.vy;
    } else if (hero.moving) {
      const pace = hero.draw > 0 ? BOW.walk : HERO.speed;
      hero.x += dx / length * pace;
      hero.y += dy / length * pace;
    }
    hero.x = Math.max(HERO.radius, Math.min(WIDTH - HERO.radius, hero.x));
    hero.y = Math.max(HERO.top, Math.min(HERO.bottom, hero.y));
    if (hero.hurt > 0) hero.hurt -= 1;
    tickReload(state, reloading, events);
    if (state.bow) drawBow(state, aim, released, events);
    heroShoots(state, events);

    for (const arrow of [...state.arrows]) {
      moveArrow(state, arrow, events);
      // A hand-loosed arrow that ends without touching anything breaks the chain.
      if (arrow.life <= 0) countShot(state, arrow, false, events);
    }
    state.arrows = state.arrows.filter(arrow => arrow.life > 0);
    for (const enemy of [...state.enemies]) {
      if (state.enemies.includes(enemy)) enemyActs(state, enemy, events);
    }
    for (const item of state.bolts) {
      if (item.shield) {
        if (item.turn > 0) item.turn -= 1;
        else {
          // On the way back it homes in on the knight, and is gone once caught.
          const owner = state.enemies.find(enemy => enemy.id === item.owner);
          const far = owner ? Math.hypot(owner.x - item.x, owner.y - item.y) : 0;
          if (!owner || far < 24) {
            item.y = HEIGHT * 2;
            if (owner) owner.open = 0;
            continue;
          }
          const pace = Math.hypot(item.vx, item.vy);
          item.vx = (owner.x - item.x) / far * pace;
          item.vy = (owner.y - item.y) / far * pace;
        }
      }
      item.x += item.vx;
      item.y += item.vy;
      const size = item.shield ? BOLT.radius * 2.4 : BOLT.radius;
      if (hero.dash > 0 && !item.grazed && (item.x - hero.x) ** 2 + (item.y - hero.y) ** 2 < (size + HERO.radius + 10) ** 2) {
        item.grazed = true;
        bonus(state, "graze", 25, hero.x, hero.y, events);
      }
      if (canHurt(hero) && (item.x - hero.x) ** 2 + (item.y - hero.y) ** 2 < (size + HERO.radius - 4) ** 2) {
        if (!item.shield) item.y = HEIGHT * 2;
        damageHero(state, events);
      }
    }
    state.bolts = state.bolts.filter(item => item.y < HEIGHT + 20 && item.y > -60 && item.x > -20 && item.x < WIDTH + 20);
    // Marked spots land when their timer runs out.
    for (const mark of state.marks) {
      mark.timer -= 1;
      if (mark.timer === 0) {
        events.push({ type: "impact", x: mark.x, y: mark.y, radius: mark.radius });
        if (canHurt(hero) && (mark.x - hero.x) ** 2 + (mark.y - hero.y) ** 2 < (mark.radius + HERO.radius - 6) ** 2) damageHero(state, events);
      }
    }
    state.marks = state.marks.filter(mark => mark.timer > 0);
    for (const trap of state.traps) {
      trap.timer -= 1;
      if (trap.total - trap.timer < TRAP.arm || !canHurt(hero) || (trap.x - hero.x) ** 2 + (trap.y - hero.y) ** 2 >= (trap.radius + HERO.radius - 6) ** 2) continue;
      trap.timer = 0;
      events.push({ type: "trap", x: trap.x, y: trap.y });
      damageHero(state, events);
    }
    state.traps = state.traps.filter(trap => trap.timer > 0);
    tickZones(state, events);
    tickField(state, events);

    if (state.streakTimer > 0 && --state.streakTimer === 0) state.streak = 0;

    // Raiders still to come walk in one by one.
    state.waveTimer += 1;
    if (state.queue.length) {
      // With the field clear the next squad does not keep the archer waiting.
      if (state.queue[0].squad > 0 && !state.enemies.length) state.queue[0].delay = Math.min(state.queue[0].delay, 45);
      state.queue[0].delay -= 1;
      if (state.queue[0].delay <= 0) spawn(state, state.queue.shift(), events);
    } else if (!state.enemies.length || state.waveTimer > TICKS_PER_SECOND * (LEVELS[state.stage - 1]?.overlap ?? 40)) {
      const last = state.waveLimit > 0 && state.wave >= state.waveLimit;
      if (last && !state.enemies.length) {
        state.phase = "over";
        state.won = true;
        // A short campaign level pays a matching share of the victory bonus, so it cannot be farmed for coins.
        state.score += Math.round((5000 + state.gate * 200 + state.hero.hp * 300) * state.mods.score * (state.stage ? state.waveLimit / WAVES : 1));
        events.push({ type: "over", won: true });
      } else if (!last) {
        state.score += Math.round(100 * state.wave * state.mods.score);
        events.push({ type: "cleared", wave: state.wave });
        startWave(state, events);
      }
    }
    if (state.phase === "play" && (state.hero.hp <= 0 || state.gate <= 0)) {
      state.phase = "over";
      state.hero.hp = Math.max(0, state.hero.hp);
      state.gate = Math.max(0, state.gate);
      events.push({ type: "over", won: false, cause: state.gate <= 0 ? "gate" : "hero" });
    }
    state.tick += 1;
    return events;
  }

  // Whether a fallen run can be picked up again: endless Play only, once per run.
  function canContinue(state) {
    return state.phase === "over" && !state.won && state.waveLimit === 0 && !state.revived;
  }

  // Continue with half the hearts and half the gate. Raiders are pushed back so the run can recover.
  // Not part of the input log: ranked runs cannot continue.
  function revive(state) {
    if (!canContinue(state)) return false;
    state.revived = true;
    state.phase = "play";
    state.hero.hp = Math.max(1, Math.ceil(state.hero.maxHp / 2));
    state.hero.hurt = 120;
    state.hero.dash = 0;
    state.hero.reload = 0;
    state.hero.arrows = quiverSize(state);
    state.gate = Math.max(1, Math.ceil(state.gateMax / 2));
    state.bolts = [];
    state.marks = [];
    state.traps = [];
    state.streak = 0;
    for (const enemy of state.enemies) {
      enemy.y = Math.min(enemy.y, 120);
      enemy.charge = null;
      enemy.windup = 0;
    }
    return true;
  }

  // Campaign stars: one for winning, one for keeping half the gate, one for keeping half the hearts.
  function stars(state) {
    if (!state.stage || !state.won) return 0;
    return 1 + (state.gate * 2 >= state.gateMax ? 1 : 0) + (state.hero.hp * 2 >= state.hero.maxHp ? 1 : 0);
  }

  // Coins for a practice or campaign run, spent on talents.
  function coinsFor(state) {
    return Math.round((state.score / 25 + state.wave * 10 + (state.won && !state.stage ? 150 : 0)) * (1 + state.talents.plunder * .2));
  }

  // Plays logged inputs forward until `upto`, the way a server checks a run.
  // Entries are [tick, dx, dy, aim, dash, fire, reload], [tick, "perk", id] or [tick, "reroll"], in the order the browser recorded them.
  // Returns false when they do not fit the run; the state may then be partly advanced.
  function replay(state, entries, upto) {
    if (!Array.isArray(entries) || !Number.isSafeInteger(upto)) return false;
    let index = 0;
    while (state.phase !== "over") {
      const entry = entries[index];
      if (state.phase === "level") {
        if (!Array.isArray(entry) || typeof entry[1] !== "string" || entry[0] !== state.tick) break;
        if (entry[1] === "reroll" ? !reroll(state) : entry[1] !== "perk" || !choose(state, entry[2])) return false;
        index += 1;
        continue;
      }
      if (state.tick >= upto) break;
      let move = state.input;
      if (Array.isArray(entry) && entry[0] === state.tick && typeof entry[1] !== "string") {
        if (entry.length !== 7 || !entry.every(Number.isFinite)) return false;
        move = entry.slice(1);
        index += 1;
      }
      step(state, move);
    }
    // Every entry must have been used, unless the run ended first.
    return state.phase === "over" || index === entries.length;
  }

  // The next piece of an input log to send, at most `size` ticks long, so a run that fell behind
  // still fits in one request. `from` and `sent` are the tick and the entry count already accepted.
  function nextChunk(state, from, sent, size) {
    const upto = Math.min(state.tick, from + size);
    let count = sent;
    // A perk or reroll at the last tick belongs to this piece; a move at that tick belongs to the next.
    while (count < state.inputs.length && (state.inputs[count][0] < upto || (state.inputs[count][0] === upto && typeof state.inputs[count][1] === "string"))) count += 1;
    return { upto, count, inputs: state.inputs.slice(sent, count) };
  }

  globalThis.ActionSim = Object.freeze({
    RULES, WIDTH, HEIGHT, GATE_Y, HERO, GATE_HP, WAVES, DASH, QUIVER, BOW, WEAPONS, PLACES, KINDS, PERKS, MISSIONS, COMBOS, TIERS, DAILY, TALENTS, LEVELS, BOSS_NAMES,
    TRAP, createGame, fullDraw, step, choose, reroll, canReroll, drawing, nextAttack, replay, nextChunk, dailyRuleFor, ruleInfo, tournamentRule, coinsFor, dashCooldown, weaponCooldown, quiverSize, canContinue, revive, stars
  });
})();
