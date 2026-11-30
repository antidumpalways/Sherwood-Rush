// Drawing, input and sound. All rules live in sim.js.
(() => {
  "use strict";

  const sim = globalThis.VolleySim;
  const UNIT = 100;
  const WIDTH = sim.WIDTH / UNIT;
  const HEIGHT = sim.HEIGHT / UNIT;
  const CELL = sim.CELL / UNIT;
  const INSET = sim.PAD / UNIT;
  const LAUNCH_Y = sim.LAUNCH_Y / UNIT;
  const GATE_Y = (sim.ROWS - 1) * CELL;
  const TICK = 1000 / 60;
  const FAST = 3;
  // Long volleys speed up by themselves. This changes playback only, not the result.
  const AUTO_FAST_AFTER = 60 * 5;
  const AUTO_FASTEST_AFTER = 60 * 10;
  // Bump the version whenever the rules change, so old scores are not compared.
  const BEST_KEY = "sherwood-volley-best-v2";
  const element = id => document.getElementById(id);
  const canvas = element("field");
  const context = canvas.getContext("2d");
  const backdrop = document.createElement("canvas");
  const format = new Intl.NumberFormat("en-US");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let state = sim.createGame("preview");
  let daily = false;
  let playing = false;
  let angle = 900;
  let aiming = false;
  let fast = false;
  let soundOn = true;
  let audio;
  let lastSound = 0;
  let particles = [];
  let labels = [];
  let popups = [];
  let struck = new WeakMap();
  let previous = new Map();
  let shake = 0;
  let fired = 0;
  let speed = 1;
  let best = 0;
  let clock = 0;
  let lastFrame = performance.now();
  let pending = 0;

  try {
    best = Number(localStorage.getItem(BEST_KEY)) || 0;
    soundOn = localStorage.getItem("sherwood-volley-sound") !== "off";
  } catch {
    // The game still works when browser storage is blocked.
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Progress is simply not kept.
    }
  }

  function tone(frequency, duration, volume = .04, type = "triangle") {
    if (!soundOn || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + duration);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + duration);
  }

  function shape(target, points, color) {
    target.fillStyle = color;
    target.beginPath();
    points.forEach(([x, y], index) => index ? target.lineTo(x, y) : target.moveTo(x, y));
    target.closePath();
    target.fill();
  }

  function circle(target, x, y, radius, color) {
    target.fillStyle = color;
    target.beginPath();
    target.arc(x, y, radius, 0, Math.PI * 2);
    target.fill();
  }

  // The forest and gate never change, so they are painted once per size.
  function paintBackdrop(scale) {
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const paint = backdrop.getContext("2d");
    paint.setTransform(scale, 0, 0, scale, 0, 0);
    const sky = paint.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#1d3f2c");
    sky.addColorStop(1, "#0d1d14");
    paint.fillStyle = sky;
    paint.fillRect(0, 0, WIDTH, HEIGHT);
    circle(paint, WIDTH - 70, 70, 34, "rgba(232,214,150,.16)");
    for (const [base, height, color] of [[390, 110, "#183524"], [480, 140, "#12291b"]]) {
      for (let index = 0; index < 11; index += 1) {
        const x = index * 44 + (base % 37) - 20;
        const top = base - height + (index * 53 % 61);
        shape(paint, [[x, top], [x + 30, base], [x - 30, base]], color);
      }
      paint.fillStyle = color;
      paint.fillRect(0, base, WIDTH, HEIGHT - base);
    }
    paint.fillStyle = "#2a1d12";
    paint.fillRect(0, GATE_Y + 8, WIDTH, HEIGHT - GATE_Y);
    for (let x = 0; x < WIDTH; x += 21) {
      shape(paint, [[x + 1, HEIGHT], [x + 1, GATE_Y + 16], [x + 10.5, GATE_Y + 5], [x + 20, GATE_Y + 16], [x + 20, HEIGHT]], "#5a3d22");
      paint.fillStyle = "rgba(255,220,160,.12)";
      paint.fillRect(x + 4, GATE_Y + 18, 3, HEIGHT - GATE_Y);
    }
    paint.fillStyle = "#3b2816";
    paint.fillRect(0, GATE_Y + 28, WIDTH, 7);
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const { width } = canvas.getBoundingClientRect();
    if (!width) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(width * ratio * HEIGHT / WIDTH);
    paintBackdrop(canvas.width / WIDTH);
  }

  function tip() {
    if (!playing || state.phase === "upgrade") return "";
    if (state.phase === "flying") {
      return state.wave === 1 ? "Every bounce takes 1 off a raider's number" : "";
    }
    if (state.blocks.some(block => block.row >= sim.ROWS - 3)) return "Danger! Break the lowest raiders first";
    if (state.blocks.some(block => block.kind === "boss")) return "Boss! Trap your arrows above it";
    return [
      "Drag to aim, release to shoot",
      "Raiders step closer after every shot",
      "Hit the +1 ring to carry one more arrow",
      "Slip arrows behind raiders to bounce more"
    ][state.wave - 1] ?? "";
  }

  function updateHud() {
    element("score").textContent = format.format(state.score);
    element("wave").textContent = state.wave;
    element("arrows").textContent = state.arrows;
    element("best").textContent = format.format(Math.max(best, playing ? state.score : 0));
    element("status").textContent = state.boost > 0
      ? `Broadheads: ${state.boost} ${state.boost === 1 ? "volley" : "volleys"} left`
      : daily ? "Daily challenge" : "";
    const text = tip();
    if (element("tip").textContent !== text) element("tip").textContent = text;
    element("tip").hidden = !text;
  }

  function showOverlay(name) {
    for (const id of ["menu", "upgrade", "over"]) element(id).hidden = id !== name;
    if (name) element(name).querySelector("button").focus({ preventScroll: true });
    else canvas.focus({ preventScroll: true });
  }

  function start(isDaily) {
    daily = isDaily;
    const seed = daily
      ? `daily-${new Date().toISOString().slice(0, 10)}`
      : `practice-${crypto.getRandomValues(new Uint32Array(1))[0]}`;
    state = sim.createGame(seed);
    playing = true;
    angle = 900;
    aiming = false;
    particles = [];
    labels = [];
    popups = [];
    struck = new WeakMap();
    previous = new Map();
    shake = 0;
    pending = 0;
    showOverlay();
    updateHud();
  }

  function shoot() {
    const arrows = state.arrows;
    if (!playing || !sim.fire(state, angle)) return;
    fired = arrows;
    aiming = false;
    tone(180, .12, .06, "sawtooth");
    updateHud();
  }

  function burst(x, y, color, count) {
    if (reducedMotion.matches) return;
    for (let index = 0; index < count; index += 1) {
      const direction = Math.random() * Math.PI * 2;
      const force = 40 + Math.random() * 150;
      particles.push({ x, y, vx: Math.cos(direction) * force, vy: Math.sin(direction) * force, life: .55, size: 3 + Math.random() * 5, color });
    }
  }

  function summarise() {
    labels.push({ text: `${fired} arrows → ${state.volleyHits} hits`, x: WIDTH / 2, y: HEIGHT * .68, life: 1.5 });
  }

  function handle(event) {
    if (event.type === "hit" || event.type === "break") {
      const { block } = event;
      const x = (block.col + block.span / 2) * CELL;
      const y = (block.row + .5) * CELL;
      const now = performance.now();
      struck.set(block, clock);
      if (popups.length < 24) {
        popups.push({ text: `-${event.amount}`, x: x + (Math.random() - .5) * 34, y: y - 20, life: .5 });
      }
      if (now - lastSound > 45) {
        tone(260 + Math.min(event.hits, 60) * 12, .07, .035);
        lastSound = now;
      }
      if (event.type === "break") {
        const boss = block.kind === "boss";
        burst(x, y, threatColor(block), boss ? 50 : 16);
        shake = Math.max(shake, boss ? 9 : 2.5);
        if (boss) labels.push({ text: "BOSS DOWN!", x: WIDTH / 2, y: HEIGHT / 2, life: 1.4 });
      }
      if (event.hits % 10 === 0 && event.hits <= 40) {
        labels.push({ text: `COMBO ×${event.multiplier}`, x: WIDTH / 2, y: HEIGHT * .76, life: 1 });
      }
    } else if (event.type === "pickup") {
      labels.push({ text: "+1 ARROW", x: Math.max(60, Math.min(WIDTH - 60, event.x / UNIT)), y: event.y / UNIT, life: .9 });
      burst(event.x / UNIT, event.y / UNIT, "#b6f26a", 10);
      tone(880, .14, .05, "sine");
    } else if (event.type === "clear") {
      labels.push({ text: "FIELD CLEARED +500", x: WIDTH / 2, y: HEIGHT / 2, life: 1.4 });
    } else if (event.type === "upgrade") {
      if (event.upgrade === "rockfall") {
        labels.push({ text: `ROCKFALL +${format.format(event.points)}`, x: WIDTH / 2, y: HEIGHT * .4, life: 1.4 });
        shake = 10;
        tone(90, .45, .09, "sawtooth");
      }
    } else if (event.type === "wave") {
      summarise();
      if (event.phase === "upgrade") {
        tone(660, .3, .05, "sine");
        showOverlay("upgrade");
      }
    } else if (event.type === "over") {
      shake = 12;
      finish();
    }
  }

  function finish() {
    playing = false;
    const record = state.score > best;
    if (record) {
      best = state.score;
      save(BEST_KEY, String(best));
    }
    element("finalScore").textContent = format.format(state.score);
    element("finalDetail").textContent = `${record ? "New best! " : ""}You held out until wave ${state.wave}.`;
    tone(110, .6, .08, "sawtooth");
    showOverlay("over");
  }

  // Colour compares health with the arrows in hand, so danger reads at a glance.
  function threatColor(block) {
    if (block.kind === "boss") return "#8d2f5c";
    if (block.hp <= state.arrows) return "#4f9446";
    return block.hp <= state.arrows * 2 ? "#c9822d" : "#bd3f34";
  }

  function drawRaider(block) {
    const age = clock - (struck.get(block) ?? -1);
    const flash = Math.max(0, 1 - age / .14);
    const x = block.col * CELL + INSET;
    const y = block.row * CELL + INSET - (reducedMotion.matches ? 0 : flash * 3);
    const width = block.span * CELL - INSET * 2;
    const height = CELL - INSET * 2;
    const middle = x + width / 2;

    if (block.kind === "boss") {
      shape(context, [[x + 8, y + 6], [x - 1, y - 12], [x + 28, y + 2]], "#e9ddba");
      shape(context, [[x + width - 8, y + 6], [x + width + 1, y - 12], [x + width - 28, y + 2]], "#e9ddba");
    }
    context.fillStyle = threatColor(block);
    context.strokeStyle = "rgba(0,0,0,.45)";
    context.lineWidth = 2;
    context.beginPath();
    context.roundRect(x, y, width, height, [14, 14, 10, 10]);
    context.fill();
    context.stroke();

    if (block.kind === "armored") {
      context.fillStyle = "#b9c4cc";
      context.beginPath();
      context.roundRect(x + 2, y + 2, width - 4, 15, [12, 12, 2, 2]);
      context.fill();
      for (const offset of [9, width / 2, width - 9]) circle(context, x + offset, y + 11, 1.8, "#4a555d");
    }
    for (const side of [-1, 1]) {
      circle(context, middle + side * 9, y + 21, 4.2, "#fff4d6");
      circle(context, middle + side * 8, y + 22, 2, "#1a0f08");
      context.strokeStyle = "#1a0f08";
      context.lineWidth = 2.5;
      context.beginPath();
      context.moveTo(middle + side * 16, y + 12);
      context.lineTo(middle + side * 3, y + 18);
      context.stroke();
    }

    context.fillStyle = "rgba(0,0,0,.38)";
    context.beginPath();
    context.roundRect(x + 5, y + 29, width - 10, 22, 7);
    context.fill();
    context.fillStyle = "#fff8e6";
    context.font = "800 18px system-ui";
    context.fillText(block.kind === "boss" ? `BOSS  ${block.hp}` : block.hp, middle, y + 41);
    if (flash > 0) {
      context.globalAlpha = flash * .55;
      context.fillStyle = "#fff";
      context.beginPath();
      context.roundRect(x, y, width, height, [14, 14, 10, 10]);
      context.fill();
      context.globalAlpha = 1;
    }
  }

  function drawArrow(x, y, vx, vy) {
    context.save();
    context.translate(x, y);
    context.rotate(Math.atan2(vy, vx));
    const color = state.boost > 0 ? "#ffcf5c" : "#f6ecd2";
    context.lineWidth = 3;
    context.strokeStyle = "rgba(246,236,210,.18)";
    context.beginPath();
    context.moveTo(-34, 0);
    context.lineTo(-12, 0);
    context.stroke();
    context.lineWidth = 2;
    context.strokeStyle = color;
    context.beginPath();
    context.moveTo(-12, 0);
    context.lineTo(4, 0);
    context.stroke();
    shape(context, [[9, 0], [1, -4.5], [1, 4.5]], color);
    shape(context, [[-12, 0], [-17, -4.5], [-10, 0], [-17, 4.5]], "#e0664b");
    context.restore();
  }

  function drawPickup(pickup) {
    const x = (pickup.col + .5) * CELL;
    const y = (pickup.row + .5) * CELL;
    const pulse = reducedMotion.matches ? 0 : Math.sin(clock * 5) * 2;
    circle(context, x, y, sim.PICKUP_RADIUS / UNIT + 5 + pulse, "rgba(182,242,106,.16)");
    context.strokeStyle = "#b6f26a";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(x, y, sim.PICKUP_RADIUS / UNIT + pulse, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = "#dcffab";
    context.font = "800 15px system-ui";
    context.fillText("+1", x, y + 1);
  }

  function drawArcher() {
    const x = state.launchX / UNIT;
    const y = LAUNCH_Y - 8;
    const aim = state.phase === "flying" ? { vx: state.aimX, vy: state.aimY } : sim.velocity(angle);
    shape(context, [[x - 14, HEIGHT], [x - 8, y + 2], [x + 8, y + 2], [x + 14, HEIGHT]], "#2f6b3a");
    circle(context, x, y - 2, 9, "#e8b98c");
    shape(context, [[x - 12, y - 3], [x, y - 20], [x + 12, y - 3], [x + 7, y - 7], [x - 7, y - 7]], "#3f8a49");
    circle(context, x - 3, y - 1, 1.4, "#22140c");
    circle(context, x + 3, y - 1, 1.4, "#22140c");

    context.save();
    context.translate(x, y - 4);
    context.rotate(Math.atan2(aim.vy, aim.vx));
    context.strokeStyle = "#e8c27a";
    context.lineWidth = 4;
    context.beginPath();
    context.arc(4, 0, 19, -1.15, 1.15);
    context.stroke();
    context.restore();
    if (state.phase === "aim") {
      const length = Math.hypot(aim.vx, aim.vy);
      drawArrow(x + aim.vx / length * 20, y - 4 + aim.vy / length * 20, aim.vx, aim.vy);
    }

    const waiting = state.phase === "flying" ? state.queued : state.arrows;
    const side = x > WIDTH - 70 ? -42 : 42;
    context.fillStyle = "rgba(0,0,0,.55)";
    context.beginPath();
    context.roundRect(x + side - 19, y - 9, 38, 20, 10);
    context.fill();
    context.fillStyle = "#fff4d6";
    context.font = "800 13px system-ui";
    context.fillText(`×${waiting}`, x + side, y + 1);
  }

  // Dotted guide that follows wall bounces and stops at the first raider.
  function drawGuide() {
    let { vx, vy } = sim.velocity(angle);
    let x = state.launchX;
    let y = sim.LAUNCH_Y;
    const drift = reducedMotion.matches ? 0 : Math.floor(clock * 12) % 4;
    for (let index = 1; index <= 150; index += 1) {
      if (x + vx < sim.RADIUS || x + vx > sim.WIDTH - sim.RADIUS) vx = -vx;
      if (y + vy < sim.RADIUS) vy = -vy;
      x += vx;
      y += vy;
      if (y > sim.LAUNCH_Y || sim.blockAt(state, x, y)) {
        context.strokeStyle = "#fff4d6";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x / UNIT, y / UNIT, 6, 0, Math.PI * 2);
        context.stroke();
        break;
      }
      if (index % 4 !== drift || index < 8) continue;
      context.globalAlpha = (aiming ? 1 : .55) * (1 - index / 180);
      circle(context, x / UNIT, y / UNIT, aiming ? 3 : 2.5, "#fff4d6");
    }
    context.globalAlpha = 1;
  }

  // A moving fingertip shows the drag gesture before the first shot.
  function drawGesture() {
    const progress = (clock % 1.8) / 1.8;
    const sweep = Math.min(1, progress * 1.4);
    const x = WIDTH / 2 - 100 * sweep;
    const y = HEIGHT * .74 - 90 * sweep;
    context.globalAlpha = progress > .85 ? (1 - progress) / .15 : 1;
    circle(context, x, y, 20, "rgba(255,244,214,.25)");
    circle(context, x, y, 9, "#fff4d6");
    context.globalAlpha = 1;
  }

  function draw(delta) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(backdrop, 0, 0);
    const scale = canvas.width / WIDTH;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.textAlign = "center";
    context.textBaseline = "middle";
    shake = Math.max(0, shake - delta * 30);
    if (shake > 0 && !reducedMotion.matches) {
      context.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
    }

    const danger = state.blocks.some(block => block.row >= sim.ROWS - 3);
    context.strokeStyle = danger ? "#ff6a4d" : "rgba(232,194,122,.55)";
    context.lineWidth = danger ? 3 + Math.sin(clock * 8) : 1.5;
    context.setLineDash([10, 8]);
    context.beginPath();
    context.moveTo(0, GATE_Y);
    context.lineTo(WIDTH, GATE_Y);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = danger ? "#ff9a83" : "#c9ad76";
    context.font = "800 10px system-ui";
    context.fillText("KEEP RAIDERS ABOVE THIS LINE", WIDTH / 2, GATE_Y - 8);

    state.blocks.forEach(drawRaider);
    state.pickups.forEach(drawPickup);
    if (playing && state.phase === "aim") {
      drawGuide();
      if (state.wave === 1 && !aiming) drawGesture();
    }
    drawArcher();
    const blend = pending / TICK;
    for (const arrow of state.flying) {
      const [fromX, fromY] = previous.get(arrow) ?? [arrow.x, arrow.y];
      drawArrow((fromX + (arrow.x - fromX) * blend) / UNIT, (fromY + (arrow.y - fromY) * blend) / UNIT, arrow.vx, arrow.vy);
    }

    particles = particles.filter(particle => (particle.life -= delta) > 0);
    for (const particle of particles) {
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.vy += 260 * delta;
      context.globalAlpha = Math.min(1, particle.life * 2.5);
      context.fillStyle = particle.color;
      context.fillRect(particle.x, particle.y, particle.size, particle.size);
    }
    context.lineJoin = "round";
    context.strokeStyle = "#0b140e";
    popups = popups.filter(popup => (popup.life -= delta) > 0);
    labels = labels.filter(label => (label.life -= delta) > 0);
    for (const [items, size, color, rise] of [[popups, 14, "#fff", 40], [labels, 22, "#ffe29a", 18]]) {
      context.font = `800 ${size}px system-ui`;
      context.lineWidth = 4;
      for (const item of items) {
        item.age = (item.age ?? 0) + delta;
        context.globalAlpha = Math.min(1, item.life * 3);
        context.strokeText(item.text, item.x, item.y - item.age * rise);
        context.fillStyle = color;
        context.fillText(item.text, item.x, item.y - item.age * rise);
      }
    }
    context.globalAlpha = 1;
    if (speed > 1 && state.phase === "flying") {
      context.fillStyle = "#ffe29a";
      context.font = "800 13px system-ui";
      context.fillText(`▶▶ ×${speed}`, 36, 18);
    }
  }

  function frame(now) {
    const delta = Math.min(now - lastFrame, 100);
    lastFrame = now;
    clock += delta / 1000;
    if (state.phase === "flying") {
      const automatic = state.tick > AUTO_FASTEST_AFTER ? FAST : state.tick > AUTO_FAST_AFTER ? 2 : 1;
      speed = Math.max(fast ? FAST : 1, automatic);
      pending += delta * speed;
      const events = [];
      while (pending >= TICK && state.phase === "flying") {
        previous = new Map(state.flying.map(arrow => [arrow, [arrow.x, arrow.y]]));
        sim.step(state, events);
        pending -= TICK;
      }
      events.forEach(handle);
      updateHud();
    } else {
      pending = 0;
    }
    draw(delta / 1000);
    requestAnimationFrame(frame);
  }

  function aimAt(event) {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * WIDTH / rect.width;
    const y = (event.clientY - rect.top) * HEIGHT / rect.height;
    // Releasing below the archer cancels the shot.
    if (y > LAUNCH_Y - 12) return false;
    const tenths = Math.round(Math.atan2(LAUNCH_Y - y, x - state.launchX / UNIT) * 1800 / Math.PI);
    angle = Math.max(sim.MIN_ANGLE, Math.min(sim.MAX_ANGLE, tenths));
    return true;
  }

  canvas.addEventListener("pointerdown", event => {
    if (!playing || state.phase !== "aim") return;
    canvas.setPointerCapture(event.pointerId);
    aiming = true;
    aimAt(event);
  });
  canvas.addEventListener("pointermove", event => {
    if (aiming) aimAt(event);
  });
  canvas.addEventListener("pointerup", event => {
    if (!aiming) return;
    aiming = false;
    if (aimAt(event)) shoot();
  });
  canvas.addEventListener("pointercancel", () => { aiming = false; });
  window.addEventListener("keydown", event => {
    if (!playing || state.phase !== "aim" || event.target !== canvas) return;
    if (event.key === "ArrowLeft") angle = Math.min(sim.MAX_ANGLE, angle + (event.shiftKey ? 50 : 10));
    else if (event.key === "ArrowRight") angle = Math.max(sim.MIN_ANGLE, angle - (event.shiftKey ? 50 : 10));
    else if (event.key === " " || event.key === "Enter") shoot();
    else return;
    event.preventDefault();
  });

  element("practice").addEventListener("click", () => start(false));
  element("daily").addEventListener("click", () => start(true));
  element("again").addEventListener("click", () => start(daily));
  element("toMenu").addEventListener("click", () => showOverlay("menu"));
  document.querySelectorAll("[data-upgrade]").forEach(button => button.addEventListener("click", () => {
    const events = [];
    if (!sim.choose(state, button.dataset.upgrade, events)) return;
    events.forEach(handle);
    showOverlay();
    updateHud();
  }));
  element("speed").addEventListener("click", event => {
    fast = !fast;
    event.currentTarget.textContent = `SPEED ×${fast ? FAST : 1}`;
    event.currentTarget.setAttribute("aria-pressed", String(fast));
  });
  function showSound() {
    element("sound").textContent = soundOn ? "SOUND ON" : "SOUND OFF";
    element("sound").setAttribute("aria-pressed", String(soundOn));
  }
  element("sound").addEventListener("click", () => {
    soundOn = !soundOn;
    save("sherwood-volley-sound", soundOn ? "on" : "off");
    showSound();
  });

  new ResizeObserver(resize).observe(canvas);
  showSound();
  resize();
  updateHud();
  requestAnimationFrame(frame);
})();
