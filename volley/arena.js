// Phaser rendering, input and sound for the arena. All rules live in sim.js.
(() => {
  "use strict";

  const sim = globalThis.VolleySim;
  const UNIT = 100;
  const WIDTH = sim.WIDTH / UNIT;
  const HEIGHT = sim.HEIGHT / UNIT;
  const CELL = sim.CELL / UNIT;
  const BLOCK_HEIGHT = CELL - sim.PAD * 2 / UNIT;
  const LAUNCH_Y = sim.LAUNCH_Y / UNIT;
  const GATE_Y = (sim.ROWS - 1) * CELL;
  // The canvas is twice the field size so that shapes and text stay sharp.
  const DETAIL = 2;
  const TICK = 1000 / 60;
  const FAST = 3;
  // Long volleys speed up by themselves. This changes playback only, not the result.
  const AUTO_FAST_AFTER = 60 * 5;
  const AUTO_FASTEST_AFTER = 60 * 10;
  const COLORS = { easy: "#4f9446", tough: "#c9822d", deadly: "#bd3f34", boss: "#8d2f5c" };
  const FONT = "system-ui, sans-serif";
  const HORNS = 14;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const format = new Intl.NumberFormat("en-US");

  let soundOn = true;
  let audio;
  let lastSound = 0;

  function ensureAudio() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!soundOn || !Audio) return;
    audio ??= new Audio();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
  }

  function tone(frequency, duration, volume = .04, type = "triangle") {
    if (!soundOn) return;
    ensureAudio();
    if (!audio) return;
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

  function shape(paint, points, color) {
    paint.fillStyle = color;
    paint.beginPath();
    points.forEach(([x, y], index) => index ? paint.lineTo(x, y) : paint.moveTo(x, y));
    paint.closePath();
    paint.fill();
  }

  function circle(paint, x, y, radius, color) {
    paint.fillStyle = color;
    paint.beginPath();
    paint.arc(x, y, radius, 0, Math.PI * 2);
    paint.fill();
  }

  function rounded(paint, x, y, width, height, radii, color) {
    paint.fillStyle = color;
    paint.beginPath();
    paint.roundRect(x, y, width, height, radii);
    paint.fill();
  }

  function paintRaider(paint, width, color, armored, boss) {
    if (boss) {
      shape(paint, [[8, HORNS + 6], [0, 0], [30, HORNS + 2]], "#e9ddba");
      shape(paint, [[width - 8, HORNS + 6], [width, 0], [width - 30, HORNS + 2]], "#e9ddba");
    }
    const top = HORNS;
    const middle = width / 2;
    rounded(paint, 1, top + 1, width - 2, BLOCK_HEIGHT - 2, [14, 14, 10, 10], color);
    paint.strokeStyle = "rgba(0,0,0,.45)";
    paint.lineWidth = 2;
    paint.stroke();
    if (armored) {
      rounded(paint, 3, top + 3, width - 6, 15, [12, 12, 2, 2], "#b9c4cc");
      for (const x of [10, middle, width - 10]) circle(paint, x, top + 11, 1.8, "#4a555d");
    }
    for (const side of [-1, 1]) {
      circle(paint, middle + side * 9, top + 21, 4.2, "#fff4d6");
      circle(paint, middle + side * 8, top + 22, 2, "#1a0f08");
      paint.strokeStyle = "#1a0f08";
      paint.lineWidth = 2.5;
      paint.beginPath();
      paint.moveTo(middle + side * 16, top + 12);
      paint.lineTo(middle + side * 3, top + 18);
      paint.stroke();
    }
    rounded(paint, 5, top + 29, width - 10, 22, 7, "rgba(0,0,0,.38)");
  }

  function paintBackdrop(paint) {
    const sky = paint.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#1d3f2c");
    sky.addColorStop(1, "#0d1d14");
    paint.fillStyle = sky;
    paint.fillRect(0, 0, WIDTH, HEIGHT);
    circle(paint, WIDTH - 70, 70, 34, "rgba(232,214,150,.16)");
    for (const [base, height, color] of [[390, 110, "#183524"], [480, 140, "#12291b"]]) {
      for (let index = 0; index < 11; index += 1) {
        const x = index * 44 + (base % 37) - 20;
        shape(paint, [[x, base - height + (index * 53 % 61)], [x + 30, base], [x - 30, base]], color);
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

  function paintArrow(paint, color) {
    paint.lineWidth = 3;
    paint.strokeStyle = "rgba(246,236,210,.18)";
    paint.beginPath();
    paint.moveTo(2, 6);
    paint.lineTo(24, 6);
    paint.stroke();
    paint.lineWidth = 2;
    paint.strokeStyle = color;
    paint.beginPath();
    paint.moveTo(24, 6);
    paint.lineTo(40, 6);
    paint.stroke();
    shape(paint, [[46, 6], [37, 1.5], [37, 10.5]], color);
    shape(paint, [[24, 6], [19, 1.5], [26, 6], [19, 10.5]], "#e0664b");
  }

  // Every picture is drawn in code, so the game loads without any image files.
  function textureList() {
    const list = [
      ["backdrop", WIDTH, HEIGHT, paintBackdrop],
      ["arrow", 48, 12, paint => paintArrow(paint, "#f6ecd2")],
      ["arrow-gold", 48, 12, paint => paintArrow(paint, "#ffcf5c")],
      ["archer", 30, 44, paint => {
        shape(paint, [[1, 44], [7, 20], [23, 20], [29, 44]], "#2f6b3a");
        circle(paint, 15, 22, 9, "#e8b98c");
        shape(paint, [[3, 21], [15, 3], [27, 21], [22, 17], [8, 17]], "#3f8a49");
        circle(paint, 12, 23, 1.4, "#22140c");
        circle(paint, 18, 23, 1.4, "#22140c");
      }],
      ["bow", 48, 48, paint => {
        paint.strokeStyle = "#e8c27a";
        paint.lineWidth = 4;
        paint.beginPath();
        paint.arc(28, 24, 18, -1.15, 1.15);
        paint.stroke();
      }],
      ["pickup", 48, 48, paint => {
        circle(paint, 24, 24, 21, "rgba(182,242,106,.18)");
        paint.strokeStyle = "#b6f26a";
        paint.lineWidth = 3;
        paint.beginPath();
        paint.arc(24, 24, sim.PICKUP_RADIUS / UNIT, 0, Math.PI * 2);
        paint.stroke();
      }],
      ["finger", 42, 42, paint => {
        circle(paint, 21, 21, 20, "rgba(255,244,214,.25)");
        circle(paint, 21, 21, 9, "#fff4d6");
      }],
      ["chip", 8, 8, paint => rounded(paint, 0, 0, 8, 8, 2, "#ffffff")]
    ];
    const single = CELL - sim.PAD * 2 / UNIT;
    for (const level of ["easy", "tough", "deadly"]) {
      for (const armored of [false, true]) {
        list.push([`${armored ? "armored" : "raider"}-${level}`, single, BLOCK_HEIGHT + HORNS,
          paint => paintRaider(paint, single, COLORS[level], armored, false)]);
      }
    }
    const wide = 3 * CELL - sim.PAD * 2 / UNIT;
    list.push(["boss", wide, BLOCK_HEIGHT + HORNS, paint => paintRaider(paint, wide, COLORS.boss, false, true)]);
    return list;
  }

  class Preload extends Phaser.Scene {
    constructor(hooks) {
      super("preload");
      this.hooks = hooks;
    }

    create() {
      const list = textureList();
      list.forEach(([key, width, height, paint], index) => {
        const texture = this.textures.createCanvas(key, width * DETAIL, height * DETAIL);
        const context = texture.getContext();
        context.scale(DETAIL, DETAIL);
        paint(context);
        texture.refresh();
        this.hooks.onProgress((index + 1) / list.length);
      });
      this.scene.start("arena");
    }
  }

  class Arena extends Phaser.Scene {
    constructor(hooks) {
      super("arena");
      this.hooks = hooks;
      this.state = sim.createGame("preview");
      this.playing = false;
      this.fast = false;
    }

    create() {
      this.cameras.main.setZoom(DETAIL).centerOn(WIDTH / 2, HEIGHT / 2);
      this.picture(WIDTH / 2, HEIGHT / 2, "backdrop");
      this.lines = this.add.graphics().setDepth(1);
      this.gateText = this.words(WIDTH / 2, GATE_Y - 8, "KEEP RAIDERS ABOVE THIS LINE", 10, "#c9ad76").setDepth(1);
      this.guide = this.add.graphics().setDepth(4);
      this.archer = this.picture(WIDTH / 2, HEIGHT - 22, "archer").setDepth(5);
      this.bow = this.picture(WIDTH / 2, LAUNCH_Y - 12, "bow").setDepth(6);
      this.nocked = this.picture(WIDTH / 2, LAUNCH_Y - 12, "arrow").setDepth(7);
      this.quiver = this.words(0, LAUNCH_Y - 8, "", 13, "#fff4d6").setDepth(7).setBackgroundColor("rgba(0,0,0,.55)").setPadding(7, 3);
      this.finger = this.picture(0, 0, "finger").setDepth(8).setVisible(false);
      this.speedText = this.words(36, 18, "", 13, "#ffe29a").setDepth(9);
      this.emitters = new Map(Object.entries({ ...COLORS, pickup: "#b6f26a" }).map(([key, color]) => [key,
        this.add.particles(0, 0, "chip", {
          emitting: false, speed: { min: 40, max: 190 }, lifespan: 550, gravityY: 260,
          scale: { start: .6, end: .15 }, alpha: { start: 1, end: 0 },
          tint: Phaser.Display.Color.HexStringToColor(color).color
        }).setDepth(8)]));
      this.popups = Array.from({ length: 24 }, () => ({ text: this.words(0, 0, "-1", 14, "#ffffff").setDepth(9).setVisible(false), life: 0 }));
      this.blockViews = new Map();
      this.pickupViews = new Map();
      this.arrowViews = new Map();
      this.labels = new Set();
      this.reset();

      this.input.on("pointerdown", pointer => {
        if (!this.canAim()) return;
        this.aiming = true;
        this.aimAt(pointer);
      });
      this.input.on("pointermove", pointer => {
        if (this.aiming) this.aimAt(pointer);
      });
      for (const name of ["pointerup", "pointerupoutside"]) {
        this.input.on(name, pointer => {
          if (!this.aiming) return;
          this.aiming = false;
          if (this.aimAt(pointer)) this.shoot();
        });
      }
      this.game.canvas.tabIndex = 0;
      this.game.canvas.setAttribute("aria-label", "Game field. Drag to aim and release to shoot. Keyboard: left and right arrows aim, space shoots.");
      this.hooks.onReady();
    }

    picture(x, y, key) {
      return this.add.image(x, y, key).setScale(1 / DETAIL);
    }

    words(x, y, text, size, color) {
      return this.add.text(x, y, text, {
        fontFamily: FONT, fontSize: `${size}px`, fontStyle: "800", color,
        stroke: "#0b140e", strokeThickness: size > 12 ? 4 : 2, resolution: DETAIL
      }).setOrigin(.5);
    }

    reset() {
      for (const views of [this.blockViews, this.pickupViews, this.arrowViews]) {
        views.forEach(view => view.root.destroy());
        views.clear();
      }
      this.labels.forEach(label => label.destroy());
      this.labels.clear();
      this.popups.forEach(popup => {
        popup.life = 0;
        popup.text.setVisible(false);
      });
      this.angle = 900;
      this.aiming = false;
      this.pending = 0;
      this.clock = 0;
      this.speed = 1;
      this.fired = 0;
      this.waiting = false;
      this.waitingSince = 0;
      this.previous = new Map();
    }

    // Starts a new run, or continues one when a saved state is given.
    start(seed, { state, waveLimit } = {}) {
      ensureAudio();
      this.state = state ? structuredClone(state) : sim.createGame(seed, { waveLimit });
      this.reset();
      this.playing = true;
      this.hooks.onChange();
      if (this.state.phase === "upgrade") this.hooks.onUpgrade();
    }

    stop() {
      this.playing = false;
      this.state = sim.createGame("preview");
      this.reset();
    }

    canAim() {
      return this.playing && !this.waiting && this.state.phase === "aim";
    }

    aimBy(tenths) {
      if (this.canAim()) this.angle = Phaser.Math.Clamp(this.angle + tenths, sim.MIN_ANGLE, sim.MAX_ANGLE);
    }

    aimAt(pointer) {
      const point = pointer.positionToCamera(this.cameras.main);
      // Releasing below the archer cancels the shot.
      if (point.y > LAUNCH_Y - 12) return false;
      const tenths = Math.round(Math.atan2(LAUNCH_Y - point.y, point.x - this.state.launchX / UNIT) * 1800 / Math.PI);
      this.angle = Phaser.Math.Clamp(tenths, sim.MIN_ANGLE, sim.MAX_ANGLE);
      return true;
    }

    // Waits until the app has saved a move. False means the move must not be played.
    async commit(action) {
      const { state } = this;
      this.waiting = true;
      this.waitingSince = this.clock;
      const allowed = await this.hooks.onCommit(action);
      // The run may have been closed or reloaded in the meantime.
      if (this.state !== state) return false;
      this.waiting = false;
      return allowed && this.playing;
    }

    async shoot() {
      if (!this.canAim()) return;
      const { state, angle } = this;
      this.aiming = false;
      if (!await this.commit(["fire", angle])) return;
      const arrows = state.arrows;
      if (!sim.fire(state, angle)) return;
      this.fired = arrows;
      tone(180, .12, .06, "sawtooth");
      this.hooks.onChange();
    }

    async choose(upgrade) {
      if (!this.playing || this.waiting || this.state.phase !== "upgrade") return false;
      if (!await this.commit(["upgrade", upgrade])) return false;
      const events = [];
      if (!sim.choose(this.state, upgrade, events)) return false;
      events.forEach(event => this.handle(event));
      this.hooks.onChange();
      this.hooks.onSettled();
      return true;
    }

    announce(text, y = HEIGHT / 2, x = WIDTH / 2) {
      const label = this.words(x, y, text, 22, "#ffe29a").setDepth(10);
      this.labels.add(label);
      this.tweens.add({
        targets: label, y: y - 26, alpha: { from: 1, to: 0 }, duration: 1500, ease: "Cubic.easeIn",
        onComplete: () => {
          this.labels.delete(label);
          label.destroy();
        }
      });
    }

    burst(key, x, y, count) {
      if (!reducedMotion.matches) this.emitters.get(key).explode(count, x, y);
    }

    shake(strength, duration = 160) {
      if (!reducedMotion.matches) this.cameras.main.shake(duration, strength);
    }

    level(block) {
      if (block.kind === "boss") return "boss";
      if (block.hp <= this.state.arrows) return "easy";
      return block.hp <= this.state.arrows * 2 ? "tough" : "deadly";
    }

    handle(event) {
      if (event.type === "hit" || event.type === "break") {
        const { block } = event;
        const x = (block.col + block.span / 2) * CELL;
        const y = (block.row + .5) * CELL;
        const view = this.blockViews.get(block);
        if (view) view.flashUntil = this.clock + 70;
        const popup = this.popups.find(item => item.life <= 0);
        if (popup) {
          popup.life = 480;
          popup.text.setText(`-${event.amount}`).setPosition(x + Phaser.Math.Between(-17, 17), y - 20).setVisible(true);
        }
        const now = performance.now();
        if (now - lastSound > 45) {
          tone(260 + Math.min(event.hits, 60) * 12, .07, .035);
          lastSound = now;
        }
        if (event.type === "break") {
          const boss = block.kind === "boss";
          this.burst(this.level(block), x, y, boss ? 50 : 16);
          this.shake(boss ? .014 : .003);
          if (boss) this.announce("BOSS DOWN!");
        }
        if (event.hits % 10 === 0 && event.hits <= 40) this.announce(`COMBO ×${event.multiplier}`, HEIGHT * .76);
      } else if (event.type === "pickup") {
        const x = event.x / UNIT;
        this.announce("+1 ARROW", event.y / UNIT, Phaser.Math.Clamp(x, 60, WIDTH - 60));
        this.burst("pickup", x, event.y / UNIT, 10);
        tone(880, .14, .05, "sine");
      } else if (event.type === "clear") {
        this.announce("FIELD CLEARED +500");
      } else if (event.type === "upgrade") {
        if (event.upgrade !== "rockfall") return;
        this.announce(`ROCKFALL +${format.format(event.points)}`, HEIGHT * .4);
        this.shake(.014, 300);
        tone(90, .45, .09, "sawtooth");
      } else if (event.type === "wave") {
        this.announce(`${this.fired} arrows → ${this.state.volleyHits} hits`, HEIGHT * .68);
        this.hooks.onSettled();
        if (event.phase === "upgrade") {
          tone(660, .3, .05, "sine");
          this.hooks.onUpgrade();
        }
      } else if (event.type === "over") {
        this.playing = false;
        if (event.won) {
          tone(660, .7, .07, "sine");
        } else {
          this.shake(.018, 400);
          tone(110, .6, .08, "sawtooth");
        }
        this.hooks.onOver();
      }
    }

    update(_time, elapsed) {
      const delta = Math.min(elapsed, 100);
      this.clock += delta;
      if (this.playing && this.state.phase === "flying") {
        const automatic = this.state.tick > AUTO_FASTEST_AFTER ? FAST : this.state.tick > AUTO_FAST_AFTER ? 2 : 1;
        this.speed = Math.max(this.fast ? FAST : 1, automatic);
        this.pending += delta * this.speed;
        const events = [];
        while (this.pending >= TICK && this.state.phase === "flying") {
          this.previous = new Map(this.state.flying.map(arrow => [arrow, [arrow.x, arrow.y]]));
          sim.step(this.state, events);
          this.pending -= TICK;
        }
        events.forEach(event => this.handle(event));
        this.hooks.onChange();
      } else {
        this.pending = 0;
      }
      this.syncBlocks();
      this.syncPickups();
      this.syncArrows();
      this.drawScene();
      for (const popup of this.popups) {
        if (popup.life <= 0) continue;
        popup.life -= delta;
        popup.text.y -= delta * .04;
        popup.text.setAlpha(Math.min(1, popup.life / 200)).setVisible(popup.life > 0);
      }
    }

    // Views follow the rule objects: create new ones, move stepped ones, drop removed ones.
    syncViews(views, items, create, refresh) {
      const present = new Set(items);
      views.forEach((view, item) => {
        if (present.has(item)) return;
        view.root.destroy();
        views.delete(item);
      });
      for (const item of items) {
        let view = views.get(item);
        if (!view) {
          view = create(item);
          views.set(item, view);
        }
        refresh(item, view);
      }
    }

    step(view, row) {
      if (view.row === row) return;
      view.row = row;
      const y = (row + .5) * CELL;
      if (reducedMotion.matches) view.root.y = y;
      else this.tweens.add({ targets: view.root, y, duration: 220, ease: "Back.easeOut" });
    }

    appear(root) {
      if (!reducedMotion.matches) this.tweens.add({ targets: root, scale: { from: .3, to: 1 }, duration: 200, ease: "Back.easeOut" });
    }

    syncBlocks() {
      this.syncViews(this.blockViews, this.state.blocks, block => {
        const body = this.add.image(0, 0, "raider-easy").setScale(1 / DETAIL)
          .setOrigin(.5, (HORNS + BLOCK_HEIGHT / 2) / (HORNS + BLOCK_HEIGHT));
        const health = this.words(0, 12, "", 18, "#fff8e6");
        const root = this.add.container((block.col + block.span / 2) * CELL, (block.row + .5) * CELL, [body, health]).setDepth(2);
        this.appear(root);
        return { root, body, health, row: block.row, flashUntil: 0, shown: "" };
      }, (block, view) => {
        this.step(view, block.row);
        const key = block.kind === "boss" ? "boss" : `${block.kind === "armored" ? "armored" : "raider"}-${this.level(block)}`;
        if (view.body.texture.key !== key) view.body.setTexture(key);
        const label = block.kind === "boss" ? `BOSS  ${block.hp}` : String(block.hp);
        if (view.shown !== label) {
          view.shown = label;
          view.health.setText(label);
        }
        const struck = this.clock < view.flashUntil;
        if (struck) view.body.setTintFill(0xffffff).setAlpha(.8);
        else view.body.clearTint().setAlpha(1);
        view.body.setScale((struck ? .94 : 1) / DETAIL);
      });
    }

    syncPickups() {
      this.syncViews(this.pickupViews, this.state.pickups, pickup => {
        const ring = this.picture(0, 0, "pickup");
        const root = this.add.container((pickup.col + .5) * CELL, (pickup.row + .5) * CELL, [ring, this.words(0, 0, "+1", 15, "#dcffab")]).setDepth(3);
        return { root, ring, row: pickup.row };
      }, (pickup, view) => {
        this.step(view, pickup.row);
        const pulse = reducedMotion.matches ? 0 : Math.sin(this.clock / 200) * .08;
        view.ring.setScale((1 + pulse) / DETAIL);
      });
    }

    syncArrows() {
      const blend = this.pending / TICK;
      const key = this.state.boost > 0 ? "arrow-gold" : "arrow";
      this.syncViews(this.arrowViews, this.state.flying, () => {
        // The picture pivots near its head, which is where the arrow collides.
        const root = this.add.image(0, 0, key).setScale(1 / DETAIL).setOrigin(.8, .5).setDepth(6);
        return { root };
      }, (arrow, view) => {
        const [fromX, fromY] = this.previous.get(arrow) ?? [arrow.x, arrow.y];
        view.root.setPosition((fromX + (arrow.x - fromX) * blend) / UNIT, (fromY + (arrow.y - fromY) * blend) / UNIT);
        view.root.setRotation(Math.atan2(arrow.vy, arrow.vx));
      });
    }

    drawScene() {
      const { state } = this;
      const danger = state.blocks.some(block => block.row >= sim.ROWS - 3);
      this.lines.clear().lineStyle(danger ? 3 + Math.sin(this.clock / 125) : 1.5, danger ? 0xff6a4d : 0xe8c27a, danger ? 1 : .55);
      for (let x = 0; x < WIDTH; x += 18) this.lines.lineBetween(x, GATE_Y, Math.min(WIDTH, x + 10), GATE_Y);
      this.gateText.setColor(danger ? "#ff9a83" : "#c9ad76");

      const x = state.launchX / UNIT;
      const velocity = state.phase === "flying" ? { vx: state.aimX, vy: state.aimY } : sim.velocity(this.angle);
      const facing = Math.atan2(velocity.vy, velocity.vx);
      this.archer.x = x;
      this.bow.setPosition(x, LAUNCH_Y - 12).setRotation(facing);
      this.nocked.setVisible(state.phase === "aim")
        .setPosition(x + Math.cos(facing) * 16, LAUNCH_Y - 12 + Math.sin(facing) * 16).setRotation(facing);
      this.quiver.setText(`×${state.phase === "flying" ? state.queued : state.arrows}`).x = x + (x > WIDTH - 70 ? -42 : 42);
      const saving = this.waiting && this.clock - this.waitingSince > 300;
      this.speedText.setText(saving ? "SAVING…" : this.speed > 1 && state.phase === "flying" ? `▶▶ ×${this.speed}` : "");
      this.drawGuide();

      const teaching = this.canAim() && state.wave === 1 && !this.aiming;
      this.finger.setVisible(teaching);
      if (teaching) {
        const progress = (this.clock % 1800) / 1800;
        const sweep = Math.min(1, progress * 1.4);
        this.finger.setPosition(WIDTH / 2 - 100 * sweep, HEIGHT * .74 - 90 * sweep).setAlpha(progress > .85 ? (1 - progress) / .15 : 1);
      }
    }

    // Dotted guide that follows wall bounces and stops at the first raider.
    drawGuide() {
      this.guide.clear();
      if (!this.canAim()) return;
      let { vx, vy } = sim.velocity(this.angle);
      let x = this.state.launchX;
      let y = sim.LAUNCH_Y;
      const drift = reducedMotion.matches ? 0 : Math.floor(this.clock / 80) % 4;
      for (let index = 1; index <= 150; index += 1) {
        if (x + vx < sim.RADIUS || x + vx > sim.WIDTH - sim.RADIUS) vx = -vx;
        if (y + vy < sim.RADIUS) vy = -vy;
        x += vx;
        y += vy;
        if (y > sim.LAUNCH_Y || sim.blockAt(this.state, x, y)) {
          this.guide.lineStyle(2, 0xfff4d6, 1).strokeCircle(x / UNIT, y / UNIT, 6);
          break;
        }
        if (index % 4 !== drift || index < 8) continue;
        this.guide.fillStyle(0xfff4d6, (this.aiming ? 1 : .55) * (1 - index / 180));
        this.guide.fillCircle(x / UNIT, y / UNIT, this.aiming ? 3 : 2.5);
      }
    }
  }

  function boot(parent, hooks) {
    const arena = new Arena(hooks);
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: WIDTH * DETAIL,
      height: HEIGHT * DETAIL,
      transparent: true,
      banner: false,
      audio: { noAudio: true },
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: [new Preload(hooks), arena]
    });
    return {
      get state() { return arena.state; },
      get playing() { return arena.playing; },
      start: (seed, options) => arena.start(seed, options),
      stop: () => arena.stop(),
      shoot: () => arena.shoot(),
      aimBy: tenths => arena.aimBy(tenths),
      choose: upgrade => arena.choose(upgrade),
      focus: () => game.canvas.focus({ preventScroll: true }),
      refresh: () => game.scale.refresh(),
      setFast: value => { arena.fast = value; },
      setSound: value => {
        soundOn = value;
        if (value) ensureAudio();
      }
    };
  }

  globalThis.VolleyArena = Object.freeze({ boot });
})();
