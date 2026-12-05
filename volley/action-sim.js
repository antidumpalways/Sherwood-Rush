// Sherwood Volley, real-time prototype: the rules only. Nothing here draws.
// The game runs in fixed ticks (60 per second) from a seed and the player's inputs,
// so the same inputs always give the same run and a server can check it later.
(() => {
  "use strict";

  const WIDTH = 420;
  const HEIGHT = 600;
  const GATE_Y = 540;
  const HERO = { radius: 14, speed: 2.8, top: 420, bottom: 585, hp: 6 };
  const GATE_HP = 12;
  const ARROW = { speed: 9, radius: 4, life: 150 };
  const BOLT = { speed: 3.6, radius: 5 };
  const WAVES = 15;
  const BOSS_EVERY = 5;
  const TICKS_PER_SECOND = 60;

  // Speed in pixels per tick, hit points before the wave bonus, radius, gate damage, experience.
  const KINDS = {
    spear: { speed: .42, hp: 3, radius: 15, gate: 1, xp: 1, from: 1 },
    shield: { speed: .34, hp: 4, radius: 16, gate: 1, xp: 2, from: 2 },
    sapper: { speed: .85, hp: 2, radius: 14, gate: 3, xp: 2, from: 3 },
    bowman: { speed: .38, hp: 3, radius: 15, gate: 1, xp: 3, from: 3 },
    healer: { speed: .32, hp: 4, radius: 15, gate: 1, xp: 3, from: 4 },
    knight: { speed: .26, hp: 11, radius: 18, gate: 2, xp: 4, from: 6 },
    boss: { speed: .16, hp: 90, radius: 40, gate: 6, xp: 20, from: 99 }
  };
  const BOSSES = ["warlord", "warden", "chief"];
  const BOSS_NAMES = { warlord: "THE SHERIFF", warden: "THE BLACK KNIGHT", chief: "SIR GUY" };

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
    { id: "mend", name: "Friar's Brew", text: "Heal 2 hearts and repair the gate", max: 9 }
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

  function createGame(seed) {
    const state = {
      seed: String(seed), rng: hashSeed(seed), tick: 0, phase: "play", won: false,
      hero: { x: WIDTH / 2, y: 560, hp: HERO.hp, cool: 0, moving: false, aim: Math.PI / 2, hurt: 0 },
      gate: GATE_HP, wave: 0, waveTimer: 0, queue: [], enemies: [], arrows: [], bolts: [],
      xp: 0, level: 1, next: 5, offers: [], perks: {}, score: 0, kills: 0, streak: 0, streakTimer: 0,
      nextId: 1, inputs: [], input: [0, 0, -1]
    };
    startWave(state, []);
    return state;
  }

  function perk(state, id) {
    return state.perks[id] ?? 0;
  }

  // The order of raiders in a wave. Later waves bring more and tougher kinds.
  function startWave(state, events) {
    state.wave += 1;
    const wave = state.wave;
    const queue = [];
    if (wave % BOSS_EVERY === 0) {
      queue.push({ kind: "boss", variant: BOSSES[(wave / BOSS_EVERY - 1) % BOSSES.length], delay: 60 });
    }
    const count = 6 + wave * 2;
    const kinds = Object.keys(KINDS).filter(kind => KINDS[kind].from <= wave);
    for (let index = 0; index < count; index += 1) {
      const roll = random(state);
      // Plain spearmen stay the most common.
      const kind = roll < .45 ? "spear" : kinds[Math.floor(random(state) * kinds.length)];
      queue.push({ kind, delay: Math.round(30 + random(state) * Math.max(30, 110 - wave * 5)) });
    }
    state.queue = queue;
    state.waveTimer = 0;
    events.push({ type: "wave", wave, boss: wave % BOSS_EVERY === 0 ? BOSS_NAMES[queue[0].variant] : null });
  }

  function spawn(state, order, events) {
    const kind = KINDS[order.kind];
    const scale = 1 + (state.wave - 1) * .13;
    const hp = Math.round(kind.hp * scale * (order.kind === "boss" ? 1 + state.wave / 10 : 1));
    const x = kind.radius + random(state) * (WIDTH - kind.radius * 2);
    const enemy = {
      id: state.nextId++, kind: order.kind, variant: order.variant ?? null, x, y: -kind.radius,
      hp, maxHp: hp, radius: kind.radius, cool: 90 + Math.floor(random(state) * 90), slow: 0, burn: 0,
      // Bowmen stop at a range of their own to shoot.
      stopAt: order.kind === "bowman" ? 120 + random(state) * 140 : order.kind === "boss" ? 110 : null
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

  function shootArrow(state, x, y, angle, events, extra = {}) {
    state.arrows.push({
      x, y, vx: Math.cos(angle) * ARROW.speed, vy: -Math.sin(angle) * ARROW.speed,
      bounces: 1 + perk(state, "bounce") * 2, pierce: perk(state, "pierce"), life: ARROW.life, hit: [], ...extra
    });
  }

  function heroShoots(state, events) {
    const hero = state.hero;
    if (hero.cool > 0) hero.cool -= 1;
    if (hero.moving || hero.cool > 0) return;
    const target = nearest(state);
    if (!target) return;
    // A chosen direction wins; without one the archer picks the nearest raider.
    const [, , aim] = state.input;
    hero.aim = aim >= 0 ? aim * Math.PI / 1800 : Math.atan2(hero.y - target.y, target.x - hero.x);
    const arrows = 1 + perk(state, "multi");
    for (let index = 0; index < arrows; index += 1) {
      const spread = (index - (arrows - 1) / 2) * .14;
      shootArrow(state, hero.x, hero.y - 10, hero.aim + spread, events);
    }
    hero.cool = Math.round(26 / (1 + perk(state, "rapid") * .25));
    events.push({ type: "shoot", angle: hero.aim, count: arrows });
  }

  function hurt(state, enemy, amount, source, events, arrow) {
    if (enemy.hp <= 0) return;
    enemy.hp -= amount;
    events.push({ type: "hit", enemy, amount, source });
    if (arrow) {
      if (perk(state, "fire")) enemy.burn = 180;
      if (perk(state, "frost")) enemy.slow = 120;
      // A small push back makes every hit felt.
      if (enemy.kind !== "boss") enemy.y -= 3;
    }
    if (enemy.hp > 0) return;
    state.enemies.splice(state.enemies.indexOf(enemy), 1);
    state.kills += 1;
    state.streak += 1;
    state.streakTimer = 90;
    const kind = KINDS[enemy.kind];
    state.score += 10 * kind.xp * Math.min(5, 1 + Math.floor(state.streak / 5));
    events.push({ type: "kill", enemy, streak: state.streak, source });
    gainXp(state, kind.xp, events);
    if (enemy.kind === "sapper" || perk(state, "blast")) {
      const reach = enemy.kind === "sapper" ? 70 : 40 + perk(state, "blast") * 15;
      const power = enemy.kind === "sapper" ? 4 : perk(state, "blast") * 2;
      events.push({ type: "explode", x: enemy.x, y: enemy.y, reach, big: enemy.kind === "sapper" });
      for (const other of [...state.enemies]) {
        if ((other.x - enemy.x) ** 2 + (other.y - enemy.y) ** 2 < (reach + other.radius) ** 2) hurt(state, other, power, "blast", events);
      }
    }
    if (arrow && perk(state, "split") && !arrow.child) {
      const angle = Math.atan2(-arrow.vy, arrow.vx);
      for (const turn of perk(state, "split") > 1 ? [-.5, -.25, .25, .5] : [-.4, .4]) {
        shootArrow(state, enemy.x, enemy.y, angle + turn, events, { child: true, hit: [enemy.id] });
      }
      events.push({ type: "split", x: enemy.x, y: enemy.y });
    }
  }

  function gainXp(state, amount, events) {
    state.xp += amount;
    if (state.xp < state.next || state.phase !== "play") return;
    state.xp -= state.next;
    state.level += 1;
    state.next = Math.round(state.next * 1.32 + 3);
    const open = PERKS.filter(item => perk(state, item.id) < item.max);
    const offers = [];
    while (offers.length < 3 && offers.length < open.length) {
      const pick = open[Math.floor(random(state) * open.length)].id;
      if (!offers.includes(pick)) offers.push(pick);
    }
    state.offers = offers;
    state.phase = "level";
    events.push({ type: "level", level: state.level });
  }

  function choose(state, id, events = []) {
    if (state.phase !== "level" || !state.offers.includes(id)) return false;
    state.perks[id] = perk(state, id) + 1;
    if (id === "mend") {
      state.hero.hp = Math.min(HERO.hp, state.hero.hp + 2);
      state.gate = Math.min(GATE_HP, state.gate + 4);
    }
    state.offers = [];
    state.phase = "play";
    state.inputs.push([state.tick, "perk", id]);
    events.push({ type: "perk", id });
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
      if (arrow.bounces < 0) arrow.life = 0;
      else events.push({ type: "bounce", x: arrow.x, y: arrow.y });
    }
    if (arrow.y > HEIGHT) arrow.life = 0;
    if (arrow.life <= 0) return;
    for (const enemy of [...state.enemies]) {
      if (enemy.hp <= 0 || arrow.hit.includes(enemy.id)) continue;
      if ((enemy.x - arrow.x) ** 2 + (enemy.y - arrow.y) ** 2 > (enemy.radius + ARROW.radius) ** 2) continue;
      arrow.hit.push(enemy.id);
      // Shield bearers and the Black Knight turn aside arrows from the front.
      const guarded = (enemy.kind === "shield" || enemy.variant === "warden") && arrow.vy < 0 && Math.abs(arrow.vx) < -arrow.vy * .9;
      if (guarded && !arrow.pierce) {
        arrow.vy = -arrow.vy;
        events.push({ type: "blocked", enemy });
        return;
      }
      hurt(state, enemy, 1 + perk(state, "power"), "arrow", events, arrow);
      if (arrow.pierce > 0) arrow.pierce -= 1;
      else {
        arrow.life = 0;
        return;
      }
    }
  }

  function enemyActs(state, enemy, events) {
    const kind = KINDS[enemy.kind];
    if (enemy.burn > 0) {
      enemy.burn -= 1;
      if (enemy.burn % 40 === 0) hurt(state, enemy, 1, "burn", events);
      if (enemy.hp <= 0) return;
    }
    const speed = kind.speed * (enemy.slow > 0 ? .5 : 1);
    if (enemy.slow > 0) enemy.slow -= 1;
    const holding = enemy.stopAt !== null && enemy.y >= enemy.stopAt;
    if (!holding) enemy.y += speed;
    if (enemy.cool > 0) enemy.cool -= 1;
    if (enemy.cool === 0 && enemy.y > 0) {
      if (enemy.kind === "bowman") {
        aimBolt(state, enemy, 0, events);
        enemy.cool = 210;
      } else if (enemy.kind === "boss") {
        for (const spread of [-.36, -.18, 0, .18, .36]) aimBolt(state, enemy, spread, events);
        enemy.cool = 200;
        // Sir Guy calls for more men.
        if (enemy.variant === "chief") state.queue.push({ kind: "spear", delay: 1 }, { kind: "sapper", delay: 20 });
      } else if (enemy.kind === "healer") {
        for (const other of state.enemies) {
          if (other === enemy || other.hp >= other.maxHp) continue;
          if ((other.x - enemy.x) ** 2 + (other.y - enemy.y) ** 2 > 90 ** 2) continue;
          other.hp = Math.min(other.maxHp, other.hp + 2);
          events.push({ type: "heal", enemy: other, healer: enemy });
        }
        enemy.cool = 150;
      }
    }
    // A raider at the gate breaks through: the gate takes damage.
    if (enemy.y >= GATE_Y) {
      state.enemies.splice(state.enemies.indexOf(enemy), 1);
      state.gate -= kind.gate;
      state.streak = 0;
      events.push({ type: "breach", enemy, damage: kind.gate });
      return;
    }
    // Touching the archer hurts him, and the raider is thrown back.
    const hero = state.hero;
    if (hero.hurt === 0 && (enemy.x - hero.x) ** 2 + (enemy.y - hero.y) ** 2 < (enemy.radius + HERO.radius) ** 2) {
      damageHero(state, events);
      enemy.y -= 30;
    }
  }

  function aimBolt(state, enemy, spread, events) {
    const angle = Math.atan2(state.hero.y - enemy.y, state.hero.x - enemy.x) + spread;
    state.bolts.push({ x: enemy.x, y: enemy.y + enemy.radius / 2, vx: Math.cos(angle) * BOLT.speed, vy: Math.sin(angle) * BOLT.speed });
    events.push({ type: "bolt", enemy });
  }

  function damageHero(state, events) {
    state.hero.hp -= 1;
    state.hero.hurt = 60;
    state.streak = 0;
    events.push({ type: "hurt", hp: state.hero.hp });
  }

  // How long a bowman or the boss has been drawing before the shot, for the warning line.
  function drawing(enemy) {
    if (enemy.kind !== "bowman" && enemy.kind !== "boss") return 0;
    return enemy.cool <= 45 && enemy.y > 0 ? 1 - enemy.cool / 45 : 0;
  }

  // One tick. `move` is [dx, dy, aim]: the stick direction, each part from -10 to 10 ([0, 0] stands and shoots),
  // and the aim in tenths of a degree from 50 to 1750, or -1 to aim at the nearest raider.
  function step(state, move, events = []) {
    if (state.phase !== "play") return events;
    const [rawX, rawY, rawAim] = Array.isArray(move) ? move : [];
    const dx = Math.max(-10, Math.min(10, Math.round(rawX) || 0));
    const dy = Math.max(-10, Math.min(10, Math.round(rawY) || 0));
    const aim = Number.isFinite(rawAim) && rawAim >= 0 ? Math.max(50, Math.min(1750, Math.round(rawAim))) : -1;
    if (dx !== state.input[0] || dy !== state.input[1] || aim !== state.input[2]) {
      state.input = [dx, dy, aim];
      state.inputs.push([state.tick, dx, dy, aim]);
    }
    const hero = state.hero;
    const length = Math.hypot(dx, dy);
    hero.moving = length > 1;
    if (hero.moving) {
      hero.x = Math.max(HERO.radius, Math.min(WIDTH - HERO.radius, hero.x + dx / length * HERO.speed));
      hero.y = Math.max(HERO.top, Math.min(HERO.bottom, hero.y + dy / length * HERO.speed));
    }
    if (hero.hurt > 0) hero.hurt -= 1;
    heroShoots(state, events);

    for (const arrow of [...state.arrows]) moveArrow(state, arrow, events);
    state.arrows = state.arrows.filter(arrow => arrow.life > 0);
    for (const enemy of [...state.enemies]) {
      if (state.enemies.includes(enemy)) enemyActs(state, enemy, events);
    }
    for (const bolt of state.bolts) {
      bolt.x += bolt.vx;
      bolt.y += bolt.vy;
      if (hero.hurt === 0 && (bolt.x - hero.x) ** 2 + (bolt.y - hero.y) ** 2 < (BOLT.radius + HERO.radius - 4) ** 2) {
        bolt.y = HEIGHT * 2;
        damageHero(state, events);
      }
    }
    state.bolts = state.bolts.filter(bolt => bolt.y < HEIGHT + 20 && bolt.y > -20 && bolt.x > -20 && bolt.x < WIDTH + 20);

    if (state.streakTimer > 0 && --state.streakTimer === 0) state.streak = 0;

    // Raiders still to come walk in one by one.
    state.waveTimer += 1;
    if (state.queue.length) {
      state.queue[0].delay -= 1;
      if (state.queue[0].delay <= 0) spawn(state, state.queue.shift(), events);
    } else if (!state.enemies.length || state.waveTimer > TICKS_PER_SECOND * 40) {
      if (state.wave >= WAVES && !state.enemies.length) {
        state.phase = "over";
        state.won = true;
        state.score += 5000 + state.gate * 200 + state.hero.hp * 300;
        events.push({ type: "over", won: true });
      } else if (state.wave < WAVES) {
        state.score += 100 * state.wave;
        events.push({ type: "cleared", wave: state.wave });
        startWave(state, events);
      }
    }
    if (state.hero.hp <= 0 || state.gate <= 0) {
      state.phase = "over";
      state.hero.hp = Math.max(0, state.hero.hp);
      state.gate = Math.max(0, state.gate);
      events.push({ type: "over", won: false, cause: state.gate <= 0 ? "gate" : "hero" });
    }
    state.tick += 1;
    return events;
  }

  // Plays logged inputs forward until `upto`, the way a server checks a run.
  // Entries are [tick, dx, dy, aim] or [tick, "perk", id], in the order the browser recorded them.
  // Returns false when they do not fit the run; the state may then be partly advanced.
  function replay(state, entries, upto) {
    if (!Array.isArray(entries) || !Number.isSafeInteger(upto)) return false;
    let index = 0;
    while (state.phase !== "over") {
      const entry = entries[index];
      if (state.phase === "level") {
        if (!Array.isArray(entry) || entry[1] !== "perk" || entry[0] !== state.tick) break;
        if (!choose(state, entry[2])) return false;
        index += 1;
        continue;
      }
      if (state.tick >= upto) break;
      let move = state.input;
      if (Array.isArray(entry) && entry[0] === state.tick && entry[1] !== "perk") {
        if (entry.length !== 4 || !entry.every(Number.isFinite)) return false;
        move = entry.slice(1);
        index += 1;
      }
      step(state, move);
    }
    // Every entry must have been used, unless the run ended first.
    return state.phase === "over" || index === entries.length;
  }

  globalThis.ActionSim = Object.freeze({
    RULES: 1, WIDTH, HEIGHT, GATE_Y, HERO, GATE_HP, WAVES, KINDS, PERKS, BOSS_NAMES,
    createGame, step, choose, drawing, replay
  });
})();
