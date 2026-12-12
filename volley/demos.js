// A short moving picture of what a perk or combo does. It runs the real rules on a small staged
// field, so it always shows what the game actually does.
(() => {
  "use strict";

  const LOOP = 170; // ticks, a little under three seconds
  const TOP = 200; // the first field row that is shown
  const sim = () => globalThis.ActionSim;

  // Raiders as [kind, x, y, hit points].
  const row = (kind, y, hp, ...xs) => xs.map(x => [kind, x, y, hp]);
  const column = (kind, hp, ...ys) => ys.map(y => [kind, 210, y, hp]);

  const SCENES = {
    multi: { raiders: row("spear", 330, 6, 150, 210, 270) },
    bounce: { raiders: row("spear", 270, 9, 330, 370), aim: 1550 },
    pierce: { raiders: column("spear", 8, 430, 370, 310, 250) },
    rapid: { raiders: row("knight", 320, 60, 210) },
    power: { raiders: row("knight", 340, 60, 210) },
    fire: { raiders: row("knight", 330, 25, 210) },
    frost: { raiders: row("spear", 260, 30, 210), pace: 2 },
    split: { raiders: [...column("spear", 1, 400), ...row("spear", 330, 3, 150, 270), ...column("spear", 3, 300)] },
    blast: { raiders: [...column("spear", 1, 370), ...row("spear", 355, 4, 172, 248), ...column("spear", 4, 325)] },
    keen: { raiders: row("knight", 330, 60, 210) },
    ranger: { raiders: row("knight", 300, 60, 210), walk: true },
    storm: { raiders: row("spear", 320, 12, 90, 150, 210, 270, 330), ticks: 210 },
    spite: { raiders: row("spear", 430, 14, 120, 300), bolt: true },
    mend: { raiders: row("spear", 250, 30, 210), mend: 70 },
    ballista: { raiders: column("shield", 10, 440, 380, 320, 260), weapon: "ballista" },
    oil: { raiders: row("spear", 395, 9, 90, 170, 250, 330), weapon: "oil" },
    rain: { raiders: [...row("spear", 320, 8, 170, 210, 250), ...row("spear", 285, 8, 190, 230)], weapon: "rain" },
    quarter: { raiders: row("knight", 300, 90, 210), weapon: "rain", bar: true },
    firestorm: { raiders: [...column("spear", 1, 370), ...row("knight", 345, 14, 160, 260)] },
    icelance: { raiders: column("spear", 20, 400, 340, 280), pace: 1.6 },
    hail: { raiders: [...column("spear", 1, 390), ...row("spear", 340, 4, 150, 270)] },
    wind: { raiders: row("knight", 300, 70, 210), walk: true },
    king: { raiders: row("knight", 270, 80, 340), aim: 1550 },
    deadeye: { raiders: row("spear", 320, 16, 90, 150, 210, 270, 330), ticks: 210 }
  };

  const LEVELS = { multi: 2, bounce: 3, pierce: 3, rapid: 4, power: 4, split: 2, blast: 2, keen: 2, storm: 2, quarter: 3 };

  function stage(id) {
    const rules = sim();
    const scene = SCENES[id];
    const state = rules.createGame(`demo-${id}`);
    const combo = rules.COMBOS.find(item => item.id === id);
    for (const part of combo ? combo.parts : [id]) state.perks[part] = LEVELS[part] ?? 1;
    if (combo) state.combos.push(id);
    if (scene.weapon) {
      state.weapon = scene.weapon;
      state.perks[scene.weapon] = 1;
    }
    // Nothing else walks in, and no level up interrupts the picture.
    state.queue = [{ kind: "spear", delay: 1e9 }];
    state.next = 1e9;
    state.mods.speed = scene.pace ?? .45;
    state.enemies = scene.raiders.map(([kind, x, y, hp], index) => ({
      id: index + 1, kind, variant: null, x, y, hp, maxHp: hp, radius: rules.KINDS[kind].radius, cool: 9999,
      slow: 0, burn: 0, frozen: 0, stopAt: null, attack: 0, charge: null, windup: 0
    }));
    state.nextId = state.enemies.length + 1;
    if (scene.bolt) state.bolts = [{ x: 210, y: 420, vx: 0, vy: 3 }];
    if (scene.mend) {
      state.hero.hp = 3;
      state.gate = 5;
    }
    return { id, scene, state, effects: [], tick: 0 };
  }

  function advance(demo) {
    const rules = sim();
    const { scene, state } = demo;
    const events = [];
    if (scene.mend === demo.tick) {
      state.phase = "level";
      state.offers = ["mend"];
      rules.choose(state, "mend", events);
      demo.effects.push({ text: "+2 ♥   GATE +4", x: 210, y: 470, color: "#1f7a3a", life: 60 });
    }
    const dx = scene.walk ? (Math.floor((demo.tick + 30) / 60) % 2 ? -10 : 10) : 0;
    const fire = scene.weapon && demo.tick === 30 ? 1 : 0;
    rules.step(state, [dx, 0, scene.aim ?? -1, 0, fire, 0], events);
    for (const event of events) {
      if (event.type === "hit") demo.effects.push({ text: String(event.amount), x: event.enemy.x + (demo.tick % 3 - 1) * 8, y: event.enemy.y - 20, color: event.keen ? "#b8860b" : "#8c2a1c", big: event.keen, life: 28 });
      if (event.type === "explode") demo.effects.push({ ring: event.reach, x: event.x, y: event.y, color: "#e07a1f", life: 20 });
      if (event.type === "pulse") demo.effects.push({ ring: event.r, x: event.x, y: event.y, color: "#e0561f", life: 14 });
      if (event.type === "weapon" && event.id === "ballista") demo.effects.push({ beam: event.angle, x: event.x, y: event.y, life: 24 });
    }
    demo.tick += 1;
  }

  function paint(context, demo) {
    const rules = sim();
    const { state, scene } = demo;
    const { WIDTH, HEIGHT, GATE_Y } = rules;
    context.setTransform(1, 0, 0, 1, 0, -TOP);
    context.fillStyle = "#a9bd7a";
    context.fillRect(0, TOP, WIDTH, HEIGHT - TOP);
    context.fillStyle = "#c9ab78";
    context.fillRect(0, GATE_Y, WIDTH, HEIGHT - GATE_Y);
    context.fillStyle = "#6b4a26";
    context.fillRect(0, GATE_Y - 3, WIDTH, 6);
    for (const zone of state.zones) {
      context.fillStyle = zone.kind === "oil" ? "rgba(60,35,10,.45)" : "rgba(224,86,31,.22)";
      context.beginPath();
      if (zone.kind === "oil") context.rect(0, zone.y - zone.h / 2, WIDTH, zone.h);
      else context.arc(zone.x, zone.y, zone.r, 0, Math.PI * 2);
      context.fill();
    }
    for (const enemy of state.enemies) {
      context.fillStyle = enemy.frozen > 0 ? "#bfe6ff" : enemy.slow > 0 ? "#5b8fc9" : enemy.kind === "knight" ? "#59606b" : enemy.kind === "shield" ? "#7a5230" : "#8c2a1c";
      context.beginPath();
      context.arc(enemy.x, enemy.y, enemy.radius, 0, Math.PI * 2);
      context.fill();
      context.lineWidth = enemy.burn > 0 ? 6 : 2;
      context.strokeStyle = enemy.burn > 0 ? "#ff9b1f" : "#2a1a0c";
      context.stroke();
      context.fillStyle = "#2a1a0c";
      context.fillRect(enemy.x - 18, enemy.y - enemy.radius - 11, 36, 6);
      context.fillStyle = "#e8452c";
      context.fillRect(enemy.x - 17, enemy.y - enemy.radius - 10, 34 * Math.max(0, enemy.hp / enemy.maxHp), 4);
    }
    context.lineCap = "round";
    for (const item of state.arrows) {
      context.strokeStyle = item.keen ? "#ffd21f" : state.perks.fire ? "#e8560f" : state.perks.frost ? "#2d6fb0" : "#2a1a0c";
      context.lineWidth = item.keen || item.bonus ? 6 : 4;
      context.beginPath();
      context.moveTo(item.x - item.vx * 2.2, item.y - item.vy * 2.2);
      context.lineTo(item.x, item.y);
      context.stroke();
    }
    context.fillStyle = "#d8321f";
    for (const item of state.bolts) {
      context.beginPath();
      context.arc(item.x, item.y, 7, 0, Math.PI * 2);
      context.fill();
    }
    const hero = state.hero;
    context.fillStyle = "#3f7a34";
    context.beginPath();
    context.arc(hero.x, hero.y, rules.HERO.radius + 2, 0, Math.PI * 2);
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = "#1c3a16";
    context.stroke();

    for (const effect of demo.effects) {
      effect.life -= 1;
      if (effect.ring) {
        context.strokeStyle = effect.color;
        context.lineWidth = 5;
        context.beginPath();
        context.arc(effect.x, effect.y, effect.ring * Math.min(1, 1.3 - effect.life / 20), 0, Math.PI * 2);
        context.stroke();
      } else if (effect.beam !== undefined) {
        context.strokeStyle = `rgba(255,233,168,${effect.life / 24})`;
        context.lineWidth = 22;
        context.beginPath();
        context.moveTo(effect.x, effect.y);
        context.lineTo(effect.x + Math.cos(effect.beam) * 500, effect.y - Math.sin(effect.beam) * 500);
        context.stroke();
      } else {
        context.fillStyle = effect.color;
        context.font = `700 ${effect.big ? 28 : 20}px Cinzel, serif`;
        context.textAlign = "center";
        context.fillText(effect.text, effect.x, effect.y - (28 - Math.min(28, effect.life)) * .5);
      }
    }
    demo.effects = demo.effects.filter(effect => effect.life > 0);

    if (scene.mend) {
      context.font = "22px serif";
      context.textAlign = "left";
      context.fillStyle = "#b8261a";
      context.fillText("♥".repeat(Math.max(0, hero.hp)), 10, HEIGHT - 14);
      context.fillStyle = "#2a1a0c";
      context.fillRect(WIDTH - 130, HEIGHT - 28, 120, 14);
      context.fillStyle = "#2f6b1f";
      context.fillRect(WIDTH - 128, HEIGHT - 26, 116 * state.gate / state.gateMax, 10);
    }
    // Quartermaster: how fast the weapon comes back, with the usual speed to compare.
    if (scene.bar) {
      const since = Math.max(0, demo.tick - 30);
      for (const [index, label, share] of [[0, "usual", since / 220], [1, "Quartermaster", since / 121]]) {
        const y = TOP + 14 + index * 30;
        context.fillStyle = "#2a1a0c";
        context.fillRect(10, y, 220, 16);
        context.fillStyle = index ? "#ffb347" : "#8a7a5a";
        context.fillRect(12, y + 2, 216 * Math.min(1, share), 12);
        context.fillStyle = "#2a1a0c";
        context.font = "700 16px Cinzel, serif";
        context.textAlign = "left";
        context.fillText(label, 240, y + 14);
      }
    }
  }

  // ---------- The card that holds the picture ----------
  let box = null;
  let frame = 0;
  let demo = null;

  function close() {
    if (!box) return;
    cancelAnimationFrame(frame);
    box.remove();
    box = demo = null;
  }

  function open(id) {
    if (!SCENES[id] || demo?.id === id) return;
    close();
    const rules = sim();
    const item = rules.PERKS.find(entry => entry.id === id) ?? rules.COMBOS.find(entry => entry.id === id);
    box = document.createElement("div");
    box.className = "demo-box";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", `What ${item.name} does`);
    const title = document.createElement("b");
    title.textContent = item.name;
    const canvas = document.createElement("canvas");
    canvas.width = rules.WIDTH;
    canvas.height = rules.HEIGHT - TOP;
    const text = document.createElement("small");
    text.textContent = item.text;
    const shut = document.createElement("button");
    shut.type = "button";
    shut.textContent = "✕";
    shut.setAttribute("aria-label", "Close");
    shut.addEventListener("click", close);
    box.append(title, shut, canvas, text);
    // Inside an open dialog, or the dialog would cover it.
    (document.querySelector("dialog[open]") ?? document.body).append(box);
    const context = canvas.getContext("2d");
    demo = stage(id);
    let last = performance.now();
    let owed = 0;
    const tick = now => {
      owed += Math.min(100, now - last);
      last = now;
      for (; owed >= 1000 / 60; owed -= 1000 / 60) {
        if (demo.tick >= (demo.scene.ticks ?? LOOP)) demo = stage(id);
        advance(demo);
      }
      paint(context, demo);
      frame = requestAnimationFrame(tick);
    };
    paint(context, demo);
    frame = requestAnimationFrame(tick);
  }

  // The card with its "i" button. A mouse also opens the picture just by resting on the card.
  function attach(card, id) {
    const wrap = document.createElement(card.tagName === "LI" ? "li" : "div");
    wrap.className = "demo-wrap";
    const info = document.createElement("button");
    info.type = "button";
    info.className = "info-button";
    info.textContent = "i";
    info.setAttribute("aria-label", "Show what it does");
    info.addEventListener("click", event => {
      event.stopPropagation();
      if (demo?.id === id) close();
      else open(id);
    });
    let inner = card;
    if (card.tagName === "LI") {
      inner = document.createElement("div");
      inner.className = "demo-card";
      inner.append(...card.childNodes);
    }
    wrap.append(inner, info);
    let wait = 0;
    wrap.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") wait = setTimeout(() => open(id), 250);
    });
    wrap.addEventListener("pointerleave", event => {
      clearTimeout(wait);
      if (event.pointerType === "mouse" && demo?.id === id) close();
    });
    return wrap;
  }

  addEventListener("keydown", event => { if (event.key === "Escape") close(); });

  globalThis.VolleyDemos = Object.freeze({ attach, open, close, SCENES, stage, advance });
})();
