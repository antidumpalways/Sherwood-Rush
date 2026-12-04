// Phaser rendering, animation and input for the arena. All rules live in sim.js.
(() => {
  "use strict";

  const sim = globalThis.VolleySim;
  const art = globalThis.VolleyArt;
  const audio = globalThis.VolleyAudio;
  const rig = globalThis.VolleyRig;
  // Sheet pixels of the puppet archer per field unit, and where its hips stand.
  const RIG_SCALE = .06;
  const RIG_HIP_Y = 31;
  const UNIT = 100;
  const WIDTH = sim.WIDTH / UNIT;
  const HEIGHT = sim.HEIGHT / UNIT;
  const CELL = sim.CELL / UNIT;
  const LAUNCH_Y = sim.LAUNCH_Y / UNIT;
  const GATE_Y = (sim.ROWS - 1) * CELL;
  // The canvas is twice the field size so that shapes and text stay sharp.
  const DETAIL = 2;
  const TICK = 1000 / 60;
  const FAST = 3;
  // Long volleys speed up by themselves. This changes playback only, not the result.
  const AUTO_FAST_AFTER = 60 * 5;
  const AUTO_FASTEST_AFTER = 60 * 10;
  const FONT = "system-ui, sans-serif";
  const PARTICLES = {
    easy: 0x6dbb54, tough: 0xeaa642, deadly: 0xe05a49, boss: 0xd65a97, wood: 0xa86b35,
    pickup: 0xc8ff80, fire: 0xff8a2a, frost: 0xbdeaff, gold: 0xffd35c, steel: 0xdbe6ee, heal: 0x8dffc4, paper: 0xfbf3df
  };
  // Particle sprites loaded from files. The drawn glow replaces any that fail to load.
  const SPRITES = ["smoke", "fire", "flame", "spark", "ring", "dirt", "star"];
  // Illustrated figures. The drawn ones stand in for any that fail to load.
  const FIGURES = ["archer-idle", "archer-draw", "archer-release", "archer-cheer", "archer-hurt", "archer-fall", "soldier-1", "soldier-2", "soldier-3", "shield", "physician", "cart", "boss-sheriff", "boss-knight", "boss-guy"];
  const BOSS_NAMES = { warlord: "THE SHERIFF", warden: "THE BLACK KNIGHT", chief: "SIR GUY" };
  const ACT_NAMES = ["THE GREENWOOD", "NIGHT FALLS", "BLOOD MOON"];
  const UPGRADE_CALLS = {
    quiver: ["+3 ARROWS", "gold"], broadhead: ["BROADHEADS!", "gold"], pierce: ["PIERCING ARROWS!", "frost"],
    fire: ["FIRE ARROWS!", "fire"], frost: ["DEEP FROST!", "frost"], palisade: ["PALISADE RAISED!", "steel"],
    giant: ["GIANT SLAYER!", "boss"], banner: ["WAR BANNER!", "gold"]
  };
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const format = new Intl.NumberFormat("en-US");

  // Endless runs change scenery every 10 waves, the campaign every 4 levels.
  const actFor = state => Math.max(0, Math.min(2, Math.floor(state.level ? (state.level - 1) / 4 : (state.wave - 1) / 10)));
  const centre = block => [(block.col + block.span / 2) * CELL, (block.row + .5) * CELL];

  class Preload extends Phaser.Scene {
    constructor(hooks) {
      super("preload");
      this.hooks = hooks;
    }

    preload() {
      for (const name of SPRITES) this.load.image(`fx-${name}`, `assets/fx/${name}.png`);
      for (const name of FIGURES) this.load.image(`art-${name}`, `assets/art/${name}.png`);
      if (rig) for (const name of rig.NAMES) this.load.image(`rig-${name}`, `assets/art/rig/archer-${name}.png`);
    }

    create() {
      const images = {};
      for (const name of FIGURES) {
        if (this.textures.exists(`art-${name}`)) images[name] = this.textures.get(`art-${name}`).getSourceImage();
      }
      this.registry.set("illustrated", Boolean(images["soldier-1"]));
      const list = art.textures(images);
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
      this.colorHelp = false;
    }

    create() {
      this.cameras.main.setZoom(DETAIL).centerOn(WIDTH / 2, HEIGHT / 2);
      this.backdrop = this.picture(WIDTH / 2, HEIGHT / 2, "backdrop-0");
      this.overlay = this.picture(WIDTH / 2, HEIGHT / 2, "backdrop-0").setAlpha(0);
      this.vignette = this.picture(WIDTH / 2, GATE_Y - 56, "vignette").setTint(0xff3b25).setAlpha(0).setDepth(1);
      this.frostVeil = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x7fd4ff).setAlpha(0).setDepth(1);
      this.flash = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0xffffff).setAlpha(0).setDepth(11);
      this.lines = this.add.graphics().setDepth(1);
      this.gateText = this.words(WIDTH / 2, GATE_Y - 8, "KEEP RAIDERS ABOVE THIS LINE", 10, "#c9ad76").setDepth(1);
      this.guide = this.add.graphics().setDepth(4);
      this.trails = this.add.graphics().setDepth(5);
      this.archer = this.picture(WIDTH / 2, HEIGHT - 36, "archer").setDepth(5);
      this.puppet = this.buildPuppet();
      // The bow is drawn every frame so that its string can be pulled.
      this.bow = this.add.graphics().setDepth(6);
      this.nocked = this.picture(WIDTH / 2, LAUNCH_Y - 12, "arrow").setDepth(7);
      this.quiver = this.words(0, LAUNCH_Y - 8, "", 13, "#fff4d6").setDepth(7).setBackgroundColor("rgba(0,0,0,.55)").setPadding(7, 3);
      this.finger = this.picture(0, 0, "finger").setDepth(8).setVisible(false);
      this.speedText = this.words(38, 18, "", 13, "#ffe29a").setDepth(9);
      this.combo = this.words(WIDTH / 2, HEIGHT * .66, "", 40, "#ffe29a").setDepth(1.5).setAlpha(0);
      this.emitters = new Map(Object.entries(PARTICLES).map(([key, tint]) => [key,
        this.add.particles(0, 0, "chip", {
          emitting: false, speed: { min: 40, max: 210 }, lifespan: { min: 350, max: 700 }, gravityY: 280,
          rotate: { min: 0, max: 360 }, scale: { start: .7, end: .1 }, alpha: { start: 1, end: 0 }, tint
        }).setDepth(8)]));
      const spray = (name, config, depth = 8) => this.add.particles(0, 0, this.sprite(name),
        { emitting: false, rotate: { min: 0, max: 360 }, ...config }).setDepth(depth);
      this.sprays = {
        spark: spray("spark", { speed: { min: 20, max: 120 }, lifespan: 260, scale: { start: .3, end: 0 }, blendMode: "ADD" }),
        smoke: spray("smoke", { speed: { min: 8, max: 55 }, lifespan: 750, scale: { start: .25, end: .75 }, alpha: { start: .55, end: 0 } }, 7),
        fire: spray("fire", { speed: { min: 30, max: 170 }, lifespan: 480, scale: { start: .55, end: .1 }, tint: [0xffd060, 0xff8a2a, 0xff4a14], blendMode: "ADD" }),
        flame: spray("flame", { speed: { min: 8, max: 45 }, gravityY: -150, lifespan: 560, rotate: 0, scale: { start: .38, end: .08 }, tint: [0xffd060, 0xff7a20], blendMode: "ADD" }),
        dirt: spray("dirt", { speed: { min: 60, max: 210 }, gravityY: 380, lifespan: 700, scale: { start: .3, end: .08 }, tint: 0xcf9b6a }),
        star: spray("star", { speed: { min: 20, max: 110 }, lifespan: 950, scale: { start: .38, end: 0 }, tint: [0xffe29a, 0xffffff], blendMode: "ADD" })
      };
      this.popups = Array.from({ length: 36 }, () => ({ text: this.words(0, 0, "-1", 14, "#ffffff").setDepth(9).setVisible(false), life: 0 }));
      this.blockViews = new Map();
      this.pickupViews = new Map();
      this.arrowViews = new Map();
      this.effects = new Set();
      this.reset();

      this.input.on("pointerdown", pointer => {
        if (this.canSplit()) return this.split();
        // A tap meant for the split that comes just late must not fire a new shot.
        if (!this.canAim() || this.clock - this.volleyEnded < 400) return;
        audio.unlock();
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

    sprite(name) {
      return this.textures.exists(`fx-${name}`) ? `fx-${name}` : "spark";
    }

    spray(name, x, y, count) {
      if (!reducedMotion.matches) this.sprays[name].explode(count, x, y);
    }

    picture(x, y, key) {
      return this.add.image(x, y, key).setScale(1 / DETAIL);
    }

    words(x, y, text, size, color) {
      return this.add.text(x, y, text, {
        fontFamily: FONT, fontSize: `${size}px`, fontStyle: "900", color, align: "center",
        stroke: "#0b140e", strokeThickness: size > 20 ? 6 : size > 12 ? 4 : 2, resolution: DETAIL
      }).setOrigin(.5);
    }

    reset() {
      this.landing = null;
      for (const views of [this.blockViews, this.pickupViews, this.arrowViews]) {
        views.forEach(view => view.root.destroy());
        views.clear();
      }
      this.effects.forEach(effect => effect.destroy());
      this.effects.clear();
      this.popups.forEach(popup => {
        popup.life = 0;
        popup.text.setVisible(false);
      });
      this.angle = 900;
      this.aiming = false;
      this.pending = 0;
      this.clock = 0;
      this.volleyEnded = -1e9;
      this.speed = 1;
      this.fired = 0;
      this.waiting = false;
      this.waitingSince = 0;
      this.recoil = 0;
      this.pull = 0;
      this.slow = 0;
      this.cheer = 0;
      this.hurt = 0;
      this.fall = 0;
      this.lastBoom = -1000;
      this.cameras.main.setZoom(DETAIL);
      this.shownHits = 0;
      this.queue = 0;
      this.previous = new Map();
      this.act = actFor(this.state);
      this.finalShown = this.state.level > 0 && this.state.wave >= this.state.waveLimit;
      this.tweens.killTweensOf([this.overlay, this.flash, this.frostVeil, this.combo]);
      this.backdrop.setTexture(`backdrop-${this.act}`);
      this.overlay.setAlpha(0);
      this.flash.setAlpha(0);
      this.frostVeil.setAlpha(0);
      this.combo.setAlpha(0);
      this.trails.clear();
    }

    // Starts a new run, or continues one when a saved state is given.
    start(seed, { state, ...options } = {}) {
      audio.unlock();
      this.state = state ? sim.restore(structuredClone(state)) : sim.createGame(seed, options);
      this.reset();
      this.playing = true;
      audio.music(this.act);
      this.hooks.onChange();
      if (this.state.phase === "upgrade") this.hooks.onUpgrade();
    }

    stop() {
      this.playing = false;
      this.state = sim.createGame("preview");
      this.reset();
      audio.stopMusic();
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

    // While a held shot is in the air, one tap splits its lead arrow.
    canSplit() {
      return this.playing && this.state.phase === "flying" && this.state.landing && this.state.flying.length > 0;
    }

    split() {
      if (this.canSplit()) this.land(this.state.tick);
    }

    // Saves the "land" input. It is played here at once; a lost answer is sent again until it is saved.
    land(tick) {
      const { state } = this;
      const index = state.actions.length;
      if (!sim.land(state, tick)) return;
      this.landing = (async () => {
        for (;;) {
          if (await this.hooks.onCommit(["land", tick], index)) return true;
          if (this.state !== state || !this.playing) return false;
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
      })();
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
      if (this.canSplit()) return this.split();
      if (!this.canAim()) return;
      const { state, angle } = this;
      this.aiming = false;
      if (!await this.commit(["shoot", angle])) return;
      const arrows = state.arrows;
      if (!sim.fire(state, angle, true)) return;
      this.fired = arrows;
      this.shownHits = 0;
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

    // Adds a short-lived object that removes itself when its tween ends.
    effect(object, tween) {
      this.effects.add(object);
      this.tweens.add({
        targets: object, ...tween,
        onComplete: () => {
          this.effects.delete(object);
          object.destroy();
        }
      });
      return object;
    }

    announce(text, y = HEIGHT / 2, { x = WIDTH / 2, size = 22, color = "#ffe29a", delay = 0 } = {}) {
      const label = this.words(x, y, text, size, color).setDepth(10).setAlpha(0);
      this.effects.add(label);
      if (!reducedMotion.matches) this.tweens.add({ targets: label, scale: { from: 1.5, to: 1 }, duration: 220, delay, ease: "Back.easeOut" });
      this.tweens.add({ targets: label, alpha: { from: 0, to: 1 }, duration: 90, delay });
      this.tweens.add({
        targets: label, y: y - 24, alpha: 0, duration: 650, delay: delay + 900, ease: "Cubic.easeIn",
        onComplete: () => {
          this.effects.delete(label);
          label.destroy();
        }
      });
    }

    popup(x, y, text, color) {
      const popup = this.popups.find(item => item.life <= 0);
      if (!popup) return;
      popup.life = 480;
      popup.text.setText(text).setColor(color).setPosition(x + Phaser.Math.Between(-17, 17), y).setVisible(true);
    }

    burst(key, x, y, count) {
      if (!reducedMotion.matches) this.emitters.get(key).explode(count, x, y);
    }

    ring(x, y, color, size) {
      if (reducedMotion.matches) return;
      const loaded = this.textures.exists("fx-ring");
      const ring = this.add.image(x, y, loaded ? "fx-ring" : "ring").setScale(.1).setTint(color).setDepth(8).setBlendMode(Phaser.BlendModes.ADD);
      // The loaded circle fills about two thirds of its 128 px picture.
      this.effect(ring, { scale: size / (loaded ? 84 : 96 * DETAIL), alpha: 0, duration: 380, ease: "Cubic.easeOut" });
    }

    shake(strength, duration = 160) {
      if (!reducedMotion.matches) this.cameras.main.shake(duration, strength);
    }

    flashScreen(color, alpha, duration = 260) {
      if (reducedMotion.matches) return;
      this.tweens.killTweensOf(this.flash);
      this.flash.setFillStyle(color).setAlpha(alpha);
      this.tweens.add({ targets: this.flash, alpha: 0, duration });
    }

    level(block) {
      if (block.hp <= this.state.arrows) return "easy";
      return block.hp <= this.state.arrows * 2 ? "tough" : "deadly";
    }

    handle(event) {
      const handler = this[`on_${event.type}`];
      handler?.call(this, event);
    }

    // Time slows for a moment on the blows that matter.
    savour(duration) {
      if (reducedMotion.matches) return;
      this.slow = duration;
      this.tweens.add({ targets: this.cameras.main, zoom: { from: DETAIL * 1.05, to: DETAIL }, duration: duration + 200, ease: "Cubic.easeOut" });
    }

    on_launch() {
      this.recoil = 1;
      this.kick = 1;
      audio.play("launch");
    }

    on_hit(event) {
      const { block, source } = event;
      const [x, y] = centre(block);
      const view = this.blockViews.get(block);
      // A gap between flashes keeps the number readable under a stream of arrows.
      if (view && this.clock > view.flashUntil + 110) view.flashUntil = this.clock + 60;
      if (view && this.clock > view.hurtUntil + 260) {
        view.hurtUntil = this.clock + 200;
        view.knock = 1;
      }
      const color = source === "burn" ? "#ffb066" : source === "blast" ? "#ffe066" : "#ffffff";
      this.popup(x, y - 20, `-${event.amount}`, color);
      if (source !== "arrow") return;
      this.spray("spark", x + Phaser.Math.Between(-18, 18), y + CELL / 2 - 8, 2);
      audio.play("hit", event.hits);
    }

    on_break(event) {
      this.on_hit(event);
      const { block } = event;
      const [x, y] = centre(block);
      const boss = block.kind === "boss";
      const view = this.blockViews.get(block);
      if (view && !reducedMotion.matches) {
        // The paper standee tears in two and both halves flutter down.
        const { body } = view;
        const { width, height } = body.frame;
        for (const side of [-1, 1]) {
          const half = this.add.image(view.root.x + body.x, view.root.y + body.y, body.texture.key)
            .setOrigin(body.originX, body.originY).setScale(1 / DETAIL).setRotation(body.rotation).setDepth(7)
            .setCrop(side < 0 ? 0 : width / 2, 0, width / 2, height);
          this.effect(half, {
            x: half.x + side * (boss ? 46 : 14), y: half.y + (boss ? 40 : 22),
            angle: side * Phaser.Math.Between(25, 70), alpha: 0,
            duration: boss ? 900 : 560, ease: "Quad.easeIn"
          });
        }
      }
      this.burst("paper", x, y, boss ? 40 : 12);
      this.burst(boss ? "boss" : block.kind === "keg" ? "wood" : this.level({ hp: block.maxHp }), x, y, boss ? 40 : 10);
      this.ring(x, y, 0xfff0c0, boss ? 260 : 90);
      this.spray("smoke", x, y, boss ? 18 : 4);
      this.shake(boss ? .018 : .003, boss ? 420 : 120);
      audio.play("break");
      if (boss) this.savour(900);
      else if (!this.state.blocks.length) this.savour(550);
      if (!boss) return;
      this.flashScreen(0xffe6b0, .5, 420);
      this.burst("gold", x, y, 50);
      this.spray("star", x, y, 24);
      this.announce("BOSS DOWN!", HEIGHT * .42, { size: 34 });
      audio.play("clear");
    }

    on_blocked({ block }) {
      const [x, y] = centre(block);
      this.burst("steel", x, y + CELL / 2 - 6, 3);
      audio.play("blocked");
    }

    on_burn({ block }) {
      const [x, y] = centre(block);
      this.spray("flame", x, y + 8, 12);
      this.ring(x, y, 0xff7a20, 130);
      audio.play("burn");
    }

    on_explode({ block }) {
      const [x, y] = centre(block);
      this.spray("fire", x, y, 26);
      this.spray("smoke", x, y, 14);
      this.burst("gold", x, y, 16);
      this.ring(x, y, 0xffa030, 220);
      this.flashScreen(0xffa040, .22);
      this.shake(.012, 240);
      // A chain of kegs is announced once, so the words do not pile up.
      if (this.clock - this.lastBoom > 400) {
        this.lastBoom = this.clock;
        this.announce("BOOM!", y - 18, { x: Phaser.Math.Clamp(x, 50, WIDTH - 50), size: 24, color: "#ffb347" });
      }
      audio.play("explode");
    }

    on_heal({ block, healer, amount }) {
      const [x, y] = centre(block);
      const caster = this.blockViews.get(healer);
      if (caster) caster.cast = 1;
      this.popup(x, y - 20, `+${amount}`, "#8dffc4");
      this.burst("heal", x, y, 4);
      if (block !== healer && !reducedMotion.matches) {
        const [fromX, fromY] = centre(healer);
        const beam = this.add.graphics().setDepth(7).lineStyle(3, PARTICLES.heal, .8).lineBetween(fromX, fromY, x, y);
        this.effect(beam, { alpha: 0, duration: 450 });
      }
      audio.play("heal");
    }

    on_split(event) {
      const x = event.x / UNIT;
      const y = event.y / UNIT;
      this.spray("star", x, y, 14);
      this.announce("SPLIT!", y - 30, { x: Phaser.Math.Clamp(x, 50, WIDTH - 50), size: 22, color: "#ffd35c" });
      audio.play("upgrade");
    }

    on_pickup(event) {
      const x = event.x / UNIT;
      const y = event.y / UNIT;
      this.announce("+1 ARROW", y, { x: Phaser.Math.Clamp(x, 60, WIDTH - 60), size: 18, color: "#c8ff80" });
      this.burst("pickup", x, y, 12);
      this.ring(x, y, 0xc8ff80, 80);
      audio.play("pickup");
    }

    on_clear() {
      this.announce("FIELD CLEARED +500", HEIGHT * .42, { size: 26 });
      for (let index = 1; index < 6; index += 1) this.burst("gold", WIDTH * index / 6, HEIGHT * .4, 14);
      audio.play("clear");
      this.cheer = Math.max(this.cheer, 1100);
    }

    on_shield({ blocks }) {
      this.hurt = 700;
      for (const block of blocks) {
        const [x, y] = centre(block);
        this.burst("steel", x, y, 22);
        this.spray("smoke", x, y, 8);
      }
      this.ring(WIDTH / 2, GATE_Y, 0x9fd8ff, WIDTH * 1.4);
      this.flashScreen(0x9fd8ff, .4, 420);
      this.shake(.02, 380);
      this.announce("PALISADE HELD!", GATE_Y - 60, { size: 28, color: "#bde8ff" });
      audio.play("shield");
    }

    on_upgrade(event) {
      for (const id of event.synergies ?? []) {
        const { name } = sim.SYNERGIES.find(item => item.id === id);
        this.announce(`SYNERGY!\n${name}`, HEIGHT * .5, { size: 28, color: "#ffd35c", delay: 250 });
        this.burst("gold", this.state.launchX / UNIT, LAUNCH_Y - 30, 40);
        this.ring(this.state.launchX / UNIT, LAUNCH_Y, 0xffd35c, 240);
        audio.play("clear");
      }
      if (event.upgrade === "rockfall") {
        this.announce(`ROCKFALL +${format.format(event.points)}`, HEIGHT * .4, { size: 28 });
        for (let index = 1; index < 6; index += 1) this.spray("dirt", WIDTH * index / 6, GATE_Y - 120, 12);
        this.shake(.018, 360);
        audio.play("explode");
        return;
      }
      const [text, particle] = UPGRADE_CALLS[event.upgrade];
      this.announce(text, HEIGHT * .58, { size: 24 });
      this.ring(this.state.launchX / UNIT, LAUNCH_Y, PARTICLES[particle], 180);
      this.burst(particle, this.state.launchX / UNIT, LAUNCH_Y - 20, 30);
      audio.play(event.upgrade === "frost" ? "frost" : "upgrade");
    }

    on_wave(event) {
      this.announce(`${this.fired} arrows → ${this.state.volleyHits} hits`, HEIGHT * .68, { size: 18 });
      if (event.frozen) {
        this.announce("FROZEN IN PLACE!", HEIGHT * .45, { size: 26, color: "#bde8ff" });
        this.frostVeil.setAlpha(.28);
        this.tweens.add({ targets: this.frostVeil, alpha: 0, duration: 1400 });
        audio.play("frost");
      } else {
        this.changeAct();
        const boss = this.state.blocks.find(block => block.kind === "boss" && block.row === 1);
        if (boss) {
          this.announce(`${BOSS_NAMES[boss.variant]}\nAPPROACHES`, HEIGHT * .36, { size: 28, color: "#ff9a83", delay: 200 });
          this.flashScreen(0xff3b25, .25, 600);
          this.shake(.01, 600);
          audio.play("boss");
        }
      }
      const { level, wave, waveLimit } = this.state;
      if (level && wave >= waveLimit && !this.finalShown) {
        this.finalShown = true;
        this.announce("FINAL WAVE\nCLEAR THE FIELD", HEIGHT * .56, { size: 26, color: "#ffffff", delay: 400 });
      }
      this.hooks.onSettled();
      if (event.phase === "upgrade") this.hooks.onUpgrade();
    }

    on_over(event) {
      this.playing = false;
      audio.stopMusic();
      if (event.won) {
        this.announce("THE GATE HELD!", HEIGHT * .42, { size: 36 });
        for (let index = 1; index < 8; index += 1) {
          this.burst("gold", WIDTH * index / 8, HEIGHT * .25, 24);
          this.spray("star", WIDTH * index / 8, HEIGHT * .45, 8);
        }
        this.flashScreen(0xffe6b0, .45, 600);
        this.cheer = 2600;
        audio.play("victory");
      } else {
        this.flashScreen(0xff2a1a, .55, 700);
        this.shake(.024, 520);
        for (let index = 1; index < 6; index += 1) {
          this.spray("dirt", WIDTH * index / 6, GATE_Y + 14, 14);
          this.spray("smoke", WIDTH * index / 6, GATE_Y + 8, 6);
        }
        this.fall = .001;
        audio.play("defeat");
      }
      this.hooks.onOver();
    }

    changeAct() {
      const act = actFor(this.state);
      if (act === this.act) return;
      this.act = act;
      this.overlay.setTexture(`backdrop-${act}`).setAlpha(0);
      this.tweens.add({
        targets: this.overlay, alpha: 1, duration: 1200,
        onComplete: () => {
          this.backdrop.setTexture(`backdrop-${act}`);
          this.overlay.setAlpha(0);
        }
      });
      this.announce(ACT_NAMES[act], HEIGHT * .24, { size: 30, color: "#ffffff" });
      audio.music(act);
    }

    update(_time, elapsed) {
      const delta = Math.min(elapsed, 100);
      this.clock += delta;
      if (this.playing && this.state.phase === "flying") {
        const automatic = this.state.tick > AUTO_FASTEST_AFTER ? FAST : this.state.tick > AUTO_FAST_AFTER ? 2 : 1;
        this.speed = Math.max(this.fast ? FAST : 1, automatic);
        // Slow motion changes playback only, never the result.
        this.pending += delta * (this.slow > 0 ? .28 : this.speed);
        const events = [];
        while (this.pending >= TICK && this.state.phase === "flying") {
          this.previous = new Map(this.state.flying.map(arrow => [arrow, [arrow.x, arrow.y]]));
          sim.step(this.state, events);
          this.pending -= TICK;
        }
        const { state } = this;
        if (state.phase === "flying") {
          events.forEach(event => this.handle(event));
        } else {
          // The volley is over. What comes next waits until the server has the land input.
          this.volleyEnded = this.clock;
        if (state.landing) this.land(-1);
          const landing = this.landing ?? Promise.resolve(true);
          this.landing = null;
          this.waiting = true;
          this.waitingSince = this.clock;
          landing.then(saved => {
            if (!saved || this.state !== state) return;
            this.waiting = false;
            events.forEach(event => this.handle(event));
            this.hooks.onChange();
          });
        }
        this.hooks.onChange();
      } else {
        this.pending = 0;
      }
      this.slow = Math.max(0, this.slow - delta);
      this.delta = delta;
      this.syncBlocks();
      this.syncPickups();
      this.syncArrows();
      this.drawScene(delta);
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

    step(view, row, delay = 0) {
      if (view.row === row) return;
      view.row = row;
      const y = (row + .5) * CELL;
      if (reducedMotion.matches) {
        view.root.y = y;
        return;
      }
      view.hop = 1;
      view.wait = delay;
      this.tweens.add({ targets: view.root, y, duration: 280, delay, ease: "Sine.easeInOut" });
    }

    // New arrivals drop onto the field. A boss comes from higher up and lands hard.
    appear(root, boss) {
      if (reducedMotion.matches) return;
      const y = root.y;
      root.setAlpha(0).setY(y - (boss ? 130 : 38));
      this.tweens.add({ targets: root, alpha: 1, duration: 160 });
      this.tweens.add({
        targets: root, y, duration: boss ? 760 : 340, ease: boss ? "Bounce.easeOut" : "Back.easeOut",
        onComplete: () => {
          if (!boss || !this.playing) return;
          this.shake(.016, 300);
          this.spray("smoke", root.x - 50, y + 24, 8);
          this.spray("smoke", root.x + 50, y + 24, 8);
        }
      });
    }

    syncBlocks() {
      this.syncViews(this.blockViews, this.state.blocks, block => {
        const boss = block.kind === "boss";
        const keg = block.kind === "keg";
        const origin = (art.HEAD + art.SIZE / 2) / (art.HEAD + art.SIZE);
        const layer = key => this.add.image(0, 0, key).setScale(1 / DETAIL).setOrigin(.5, origin);
        const body = layer(boss ? `boss-${block.variant}` : keg ? "keg" : `${block.kind}-easy`);
        const crack = layer("crack").setVisible(false);
        const face = layer("blink-easy").setVisible(false);
        const health = this.words(0, 12, "", boss ? 20 : 18, "#fff8e6");
        const parts = [body, crack, face, health];
        // Illustrated raiders stand on a threat plate that stays put while they march.
        let ground;
        if (this.registry.get("illustrated") && !boss && !keg) {
          ground = layer("plate-easy");
          parts.unshift(ground);
        }
        let aura;
        if (block.kind === "shaman" || block.variant === "chief") {
          aura = this.add.image(0, 0, "spark").setScale(block.span * 3.4, 3.4).setTint(PARTICLES.heal).setAlpha(.3).setBlendMode(Phaser.BlendModes.ADD);
          parts.unshift(aura);
        }
        const [x, y] = centre(block);
        const root = this.add.container(x, y, parts).setDepth(2);
        this.appear(root, boss);
        return {
          root, body, crack, face, health, aura, ground, row: block.row, shown: "",
          flashUntil: 0, hurtUntil: -1000, knock: 0, hop: 0, wait: 0, cast: 0, spit: 0,
          phase: (block.col * 1.7 + block.row * .9 + this.state.wave) % 6
        };
      }, (block, view) => this.animateBlock(block, view));
    }

    animateBlock(block, view) {
      const delta = this.delta ?? 16;
      const still = reducedMotion.matches;
      const frozen = this.state.frost > 0;
      // Raiders march in a ripple from left to right.
      this.step(view, block.row, block.col * 28);
      const boss = block.kind === "boss";
      const keg = block.kind === "keg";
      const level = boss ? block.variant : this.level(block);
      if (!boss && !keg) {
        const key = `${block.kind}-${level}${this.colorHelp ? "-cb" : ""}`;
        if (view.body.texture.key !== key) view.body.setTexture(key);
        const plate = `plate-${level}${this.colorHelp ? "-cb" : ""}`;
        if (view.ground && view.ground.texture.key !== plate) view.ground.setTexture(plate);
      }
      const label = String(block.hp);
      if (view.shown !== label) {
        view.shown = label;
        view.health.setText(label);
      }
      if (view.wait > 0) view.wait -= delta;
      else view.hop = Math.max(0, view.hop - delta / 340);
      view.knock = Math.max(0, view.knock - delta / 200);
      view.cast = Math.max(0, view.cast - delta / 520);

      const bob = still || frozen ? 0 : Math.sin(this.clock / 330 + view.phase);
      // A hop stretches the raider on the way up and squashes it on landing.
      const progress = 1 - view.hop;
      const jumping = view.hop > 0 && view.wait <= 0;
      const lift = jumping && progress < .75 ? Math.sin(progress / .75 * Math.PI) * 9 : 0;
      const squash = !jumping ? 0 : progress < .75 ? -Math.sin(progress / .75 * Math.PI) * .09 : Math.sin((progress - .75) * 4 * Math.PI) * .14;
      const recoil = still ? 0 : view.knock * Math.sin(view.knock * 16) * 3.2;
      const casting = still ? 0 : Math.sin(view.cast * Math.PI);
      const struck = this.clock < view.flashUntil;
      const shrink = (struck ? .93 : 1) + casting * .12;
      // A nearly broken keg trembles and spits sparks from its fuse.
      const failing = keg && block.hp <= block.maxHp * .6;
      const tremble = failing && !still && !frozen ? Math.sin(this.clock / 38 + view.phase) * 4 : 0;
      if (failing && !frozen && this.clock > view.spit) {
        view.spit = this.clock + 190;
        this.spray("flame", view.root.x + 19, view.root.y - 27, 1);
      }
      const y = bob * 1.3 - lift;
      if (this.registry.get("illustrated")) {
        // A march in place: the figure rocks from foot to foot around its feet, bounces
        // between steps and squashes a little as each foot lands. A hit throws it back.
        const pace = boss ? 380 : keg ? 160 : 240;
        const stride = still || frozen ? 0 : this.clock / pace + view.phase * 1.3;
        const rock = Math.sin(stride);
        const air = Math.abs(rock);
        const reach = boss ? 2.5 : keg ? 1.5 : block.kind === "shield" ? 3 : 5.5;
        const angle = (rock * reach + tremble + recoil * 4.5) * Math.PI / 180;
        const land = still || frozen ? 0 : (1 - air) ** 6 * .08;
        const feet = art.SIZE / 2 - 3;
        const shiftX = recoil + Math.sin(angle) * feet;
        const shiftY = y - air * (boss ? 2 : 3.2) + feet * (1 - Math.cos(angle));
        for (const image of [view.body, view.crack, view.face]) {
          image.setPosition(shiftX, shiftY).setRotation(angle)
            .setScale(shrink * (1 + squash * .7 + land * .6) / DETAIL, (shrink - squash - land + bob * .01) / DETAIL);
        }
        view.ground?.setPosition(recoil * .3, 0).setScale((1 + land * 1.5 - lift * .01) / DETAIL, 1 / DETAIL);
      } else {
        for (const image of [view.body, view.crack, view.face]) {
          image.setPosition(recoil, y).setAngle(tremble + recoil * 1.5)
            .setScale(shrink * (1 + squash * .7) / DETAIL, (shrink - squash + bob * .014) / DETAIL);
        }
      }
      view.health.setPosition(recoil * .5, 12 + y);

      if (struck) view.body.setTintFill(0xffffff).setAlpha(.8);
      else if (frozen) view.body.setTint(0x9fdcff).setAlpha(1);
      else view.body.clearTint().setAlpha(1);

      const health = block.hp / block.maxHp;
      view.crack.setVisible(!boss && !keg && health <= .6).setAlpha(health <= .3 ? 1 : .6);

      const hurt = this.clock < view.hurtUntil;
      const blinking = !still && !frozen && (this.clock + view.phase * 900) % 3600 < 140;
      const expressive = !keg && !struck && (hurt || blinking);
      view.face.setVisible(expressive && !this.registry.get("illustrated"));
      if (expressive) {
        view.face.setTexture(`${hurt ? "hurt" : "blink"}-${level}${this.colorHelp && !boss ? "-cb" : ""}`);
        // The shield bearer wears its eyes a little higher.
        if (block.kind === "shield") view.face.y -= 3;
      }
      view.aura?.setAlpha(.22 + (still ? 0 : Math.sin(this.clock / 240) * .1) + casting * .55)
        .setScale(block.span * 3.4 * (1 + casting * .7), 3.4 * (1 + casting * .7));
    }

    syncPickups() {
      this.syncViews(this.pickupViews, this.state.pickups, pickup => {
        const ring = this.picture(0, 0, "pickup");
        const root = this.add.container((pickup.col + .5) * CELL, (pickup.row + .5) * CELL, [ring, this.words(0, 0, "+1", 15, "#eaffc8")]).setDepth(3);
        return { root, ring, row: pickup.row };
      }, (pickup, view) => {
        this.step(view, pickup.row);
        const pulse = reducedMotion.matches ? 0 : Math.sin(this.clock / 200) * .09;
        view.ring.setScale((1 + pulse) / DETAIL);
      });
    }

    arrowKey(arrow) {
      if (arrow?.fire ?? this.state.fire > 0) return "arrow-fire";
      if (arrow?.pierce ?? this.state.pierce > 0) return "arrow-pierce";
      return this.state.boost > 0 ? "arrow-gold" : "arrow";
    }

    syncArrows() {
      const blend = this.pending / TICK;
      this.trails.clear();
      this.syncViews(this.arrowViews, this.state.flying, arrow => {
        // The picture pivots near its head, which is where the arrow collides.
        const root = this.add.image(0, 0, this.arrowKey(arrow)).setScale(1 / DETAIL).setOrigin(.8, .5).setDepth(6);
        // The puppet's bow stands above the launch point, so a new arrow starts at the bow
        // and joins its true path within a moment.
        const from = this.gripAt ? [this.gripAt[0] - arrow.x / UNIT, this.gripAt[1] - arrow.y / UNIT] : [0, 0];
        return { root, trail: [], from, born: this.clock };
      }, (arrow, view) => {
        const [fromX, fromY] = this.previous.get(arrow) ?? [arrow.x, arrow.y];
        const lead = Math.max(0, 1 - (this.clock - view.born) / 200) ** 2;
        const x = (fromX + (arrow.x - fromX) * blend) / UNIT + view.from[0] * lead;
        const y = (fromY + (arrow.y - fromY) * blend) / UNIT + view.from[1] * lead;
        const key = this.arrowKey(arrow);
        if (view.root.texture.key !== key) view.root.setTexture(key);
        view.root.setPosition(x, y).setRotation(Math.atan2(arrow.vy, arrow.vx));
        if (reducedMotion.matches) return;
        view.trail.unshift([x, y]);
        if (view.trail.length > 9) view.trail.pop();
        const color = { "arrow-fire": 0xd9480f, "arrow-pierce": 0x1f7fb8, "arrow-gold": 0xc98a00, arrow: 0x5a4126 }[key];
        for (let index = 1; index < view.trail.length; index += 1) {
          const fade = 1 - index / view.trail.length;
          this.trails.lineStyle(1 + 3 * fade, color, .55 * fade)
            .lineBetween(...view.trail[index - 1], ...view.trail[index]);
        }
      });
    }

    drawScene(delta) {
      const { state } = this;
      const danger = this.playing && state.blocks.some(block => block.row >= sim.ROWS - 3);
      const pulse = reducedMotion.matches ? 0 : Math.sin(this.clock / 125);
      this.lines.clear().lineStyle(danger ? 3 + pulse : 1.5, danger ? 0xc0321f : 0x3b2a17, danger ? 1 : .55);
      for (let x = 0; x < WIDTH; x += 18) this.lines.lineBetween(x, GATE_Y, Math.min(WIDTH, x + 10), GATE_Y);
      // One glowing bar for every palisade standing.
      for (let index = 0; index < Math.min(state.shields, 3); index += 1) {
        this.lines.lineStyle(4, 0x2f7fb8, .85 + pulse * .15).lineBetween(0, GATE_Y + 3 + index * 6, WIDTH, GATE_Y + 3 + index * 6);
      }
      this.gateText.setColor(danger ? "#ff9a83" : "#c9ad76");
      // The warning stays on the side away from the archer, so neither hides the other.
      this.gateText.x = state.launchX / UNIT < WIDTH / 2 ? WIDTH * .72 : WIDTH * .28;
      this.vignette.setAlpha(danger ? .22 + pulse * .1 : 0);

      const x = state.launchX / UNIT;
      const velocity = state.phase === "flying" ? { vx: state.aimX, vy: state.aimY } : sim.velocity(this.angle);
      const facing = Math.atan2(velocity.vy, velocity.vx);
      this.drawArcher(x, facing, delta);
      this.quiver.setText(`×${state.phase === "flying" ? state.queued : state.arrows}`).x = x + (x > WIDTH - 70 ? -42 : 42);
      const saving = this.waiting && this.clock - this.waitingSince > 300;
      this.speedText.setText(saving ? "SAVING…" : this.canSplit() ? "TAP TO SPLIT" : this.speed > 1 && state.phase === "flying" ? `▶▶ ×${this.speed}` : "");
      this.drawCombo(delta);
      this.drawGuide();

      const teaching = this.canAim() && state.wave === 1 && !this.aiming;
      this.finger.setVisible(teaching);
      if (teaching) {
        const progress = (this.clock % 1800) / 1800;
        const sweep = Math.min(1, progress * 1.4);
        this.finger.setPosition(WIDTH / 2 - 100 * sweep, HEIGHT * .74 - 90 * sweep).setAlpha(progress > .85 ? (1 - progress) / .15 : 1);
      }
    }

    // The puppet archer, when all its parts loaded. Each part turns around its own joint.
    buildPuppet() {
      if (!rig || !rig.NAMES.every(name => this.textures.exists(`rig-${name}`))) return null;
      const parts = {};
      const children = [];
      const string = this.add.graphics();
      for (const name of rig.ORDER) {
        const { box, size, pivot } = rig.PARTS[name];
        const image = this.add.image(0, 0, `rig-${name}`)
          .setOrigin((pivot[0] - box[0]) / size[0], (pivot[1] - box[1]) / size[1])
          .setScale(RIG_SCALE / rig.SAVED);
        parts[name] = image;
        if (name === "arrow") children.push(string);
        children.push(image);
      }
      const root = this.add.container(WIDTH / 2, HEIGHT - RIG_HIP_Y, children).setDepth(5);
      // A card edge and a shadow, so the archer is a paper cut-out like the raiders.
      // Effects need WebGL; on a canvas renderer the archer simply has no edge.
      if (root.postFX) {
        root.postFX.addGlow(0xfbf3df, 3.2, 0, false, .1, 10);
        root.postFX.addShadow(.6, .8, .06, 1.1, 0x2a1a0c, 6, .45);
      }
      return { root, parts, string, kick: 0 };
    }

    posePuppet(x, facing, delta) {
      const { state } = this;
      const puppet = this.puppet;
      this.kick = Math.max(0, (this.kick ?? 0) - delta / 260);
      // The parts are drawn facing right. Aiming left mirrors the whole archer.
      const side = Math.cos(facing) < -.05 ? -1 : 1;
      const aim = side < 0 ? Math.atan2(Math.sin(facing), -Math.cos(facing)) : facing;
      const cheer = this.cheer > 0 ? Math.max(.001, (this.cheer % 900) / 900) : 0;
      const shape = rig.pose({
        aim, pull: state.phase === "over" ? 0 : this.pull, kick: this.kick, cheer,
        hurt: this.hurt / 700, fall: this.fall, clock: this.clock, still: reducedMotion.matches
      });
      if (!this.fall && !this.cheer) puppet.side = side;
      const facingSide = puppet.side ?? 1;
      puppet.root.setPosition(x, HEIGHT - RIG_HIP_Y).setScale(facingSide, 1);
      for (const [name, image] of Object.entries(puppet.parts)) {
        const part = shape.parts[name];
        image.setPosition(part.at[0] * RIG_SCALE, part.at[1] * RIG_SCALE).setRotation(part.angle);
      }
      puppet.parts.arrow.setVisible(shape.nocked && state.phase === "aim");
      puppet.string.clear().lineStyle(1.1 / RIG_SCALE * RIG_SCALE, 0xf6ecd2, .95).beginPath();
      shape.string.forEach(([px, py], index) => index
        ? puppet.string.lineTo(px * RIG_SCALE, py * RIG_SCALE)
        : puppet.string.moveTo(px * RIG_SCALE, py * RIG_SCALE));
      puppet.string.strokePath();
      // Where the bow is, so new arrows seem to leave it.
      this.gripAt = [x + facingSide * shape.grip[0] * RIG_SCALE, HEIGHT - RIG_HIP_Y + shape.grip[1] * RIG_SCALE];
    }

    drawArcher(x, facing, delta) {
      const { state } = this;
      const still = reducedMotion.matches;
      this.recoil = Math.max(0, this.recoil - delta / 110);
      // The string follows the aim, and snaps forward with every arrow released.
      const target = this.aiming ? 1 : state.phase === "flying" && state.queued ? .8 * (1 - this.recoil) : state.phase === "aim" ? .2 : 0;
      this.pull += (target - this.pull) * Math.min(1, delta / (target < this.pull ? 35 : 90));
      this.cheer = Math.max(0, this.cheer - delta);
      this.hurt = Math.max(0, this.hurt - delta);
      if (this.fall) this.fall = Math.min(1, this.fall + delta / 520);
      const jump = this.cheer && !still ? Math.abs(Math.sin(this.cheer / 170)) * 14 : 0;
      const breath = still || this.fall ? 0 : Math.sin(this.clock / 520) * .02;
      const lean = (facing + Math.PI / 2) * .22;
      const kick = this.recoil * 2.5;
      // Illustrated poses replace the drawn archer, bow and nocked arrow.
      if (this.puppet) {
        this.posePuppet(x, facing, delta);
        this.archer.setVisible(false);
        this.bow.clear();
        this.nocked.setVisible(false);
        return;
      }
      const posed = this.textures.exists("archer-draw");
      if (posed) {
        const pose = this.fall ? "fall" : this.cheer ? "cheer" : this.hurt ? "hurt"
          : this.recoil > .12 || (state.phase === "flying" && state.queued && this.pull < .5) ? "release"
            : this.aiming || this.pull > .45 ? "draw" : "idle";
        const key = this.textures.exists(`archer-${pose}`) ? `archer-${pose}` : "archer-idle";
        // Each change of pose pops: a quick stretch that settles, so poses do not just swap.
        if (this.archer.texture.key !== key) {
          this.archer.setTexture(key);
          this.pop = still ? 0 : 1;
        }
        this.pop = Math.max(0, (this.pop ?? 0) - delta / 160);
        // The pictures face right. Aiming left mirrors them.
        if (!this.fall && !this.cheer) this.archer.setFlipX(Math.cos(facing) < -.05);
        const side = this.archer.flipX ? -1 : 1;
        const sway = still ? 0 : pose === "idle" ? Math.sin(this.clock / 700) * .045
          : pose === "draw" ? Math.sin(this.clock / 33) * .012 * this.pull : 0;
        const tilt = (pose === "draw" ? (facing + Math.PI / 2) * .12 : pose === "release" ? -.1 * side : pose === "hurt" ? -.14 * side : 0) + sway;
        const pop = Math.sin(this.pop * Math.PI) * .12;
        // Turning around the feet keeps them on the ground.
        const feet = 27;
        this.archer.setPosition(x - Math.cos(facing) * kick + Math.sin(tilt) * feet, HEIGHT - 36 - jump + this.fall * 6 + feet * (1 - Math.cos(tilt)))
          .setRotation(tilt)
          .setScale((1 - breath + pop * .6) / DETAIL, (1 + breath - pop * .4 + pop) / DETAIL)
          .setAlpha(1);
        this.bow.clear();
        this.nocked.setVisible(false);
        return;
      }
      this.archer.setPosition(x - Math.cos(facing) * kick, HEIGHT - 36 - jump + this.fall * 9)
        .setRotation(lean * (1 - this.fall) + this.fall * 1.35)
        .setScale((1 - breath) / DETAIL, (1 + breath) / DETAIL)
        .setAlpha(1 - this.fall * .35);

      const centreX = x - Math.cos(facing) * kick;
      const centreY = LAUNCH_Y - 12 - Math.sin(facing) * kick - jump + this.fall * 16;
      const tip = 11.4 + this.pull * 1.5;
      const spread = 16.4 - this.pull * 1.8;
      const nock = tip - this.pull * 13;
      this.bow.clear().setPosition(centreX, centreY).setRotation(facing + this.fall * 1.6);
      this.bow.lineStyle(4.5, 0x6b4321, 1).beginPath().arc(4, 0, 18, -1.15 + this.pull * .1, 1.15 - this.pull * .1).strokePath();
      this.bow.lineStyle(2, 0xe8c27a, 1).beginPath().arc(4, 0, 18, -1.15 + this.pull * .1, 1.15 - this.pull * .1).strokePath();
      this.bow.lineStyle(1.2, 0xfff4d6, .9).beginPath().moveTo(tip, -spread).lineTo(nock, 0).lineTo(tip, spread).strokePath();
      // The nocked arrow rides on the string.
      this.nocked.setVisible(state.phase === "aim").setTexture(this.arrowKey())
        .setPosition(centreX + Math.cos(facing) * (nock + 10), centreY + Math.sin(facing) * (nock + 10)).setRotation(facing);
    }

    // The running hit count, drawn behind the raiders so it never hides them.
    drawCombo(delta) {
      const hits = this.state.volleyHits;
      if (this.state.phase !== "flying" || hits < 5) {
        this.combo.setAlpha(Math.max(0, this.combo.alpha - delta / 500));
        return;
      }
      if (hits !== this.shownHits) {
        this.shownHits = hits;
        const multiplier = sim.multiplierFor(hits, this.state.banner);
        this.combo.setText(`${hits} HITS\n×${multiplier}`).setColor(["#fff4d6", "#ffe29a", "#ffc65c", "#ff9a3d", "#ff6a4d"][multiplier - 1]);
        if (!reducedMotion.matches) this.combo.setScale(1.16);
      }
      this.combo.setAlpha(.8).setScale(Math.max(1, this.combo.scale - delta / 900));
    }

    // Dotted aim guide. It stops at the first raider, or shows the bounce with Eagle Eye.
    drawGuide() {
      this.guide.clear();
      if (!this.canAim()) return;
      let { vx, vy } = sim.velocity(this.angle);
      let x = this.state.launchX;
      let y = sim.LAUNCH_Y;
      let bouncesLeft = this.state.talents.eye ? 1 : 0;
      let after = 0;
      const drift = reducedMotion.matches ? 0 : Math.floor(this.clock / 80) % 4;
      for (let index = 1; index <= 170; index += 1) {
        let struck;
        if (x + vx < sim.RADIUS || x + vx > sim.WIDTH - sim.RADIUS) vx = -vx;
        else if ((struck = sim.blockAt(this.state, x + vx, y))) vx = -vx;
        else x += vx;
        if (y + vy < sim.RADIUS) {
          vy = -vy;
        } else {
          const below = sim.blockAt(this.state, x, y + vy);
          if (below) vy = -vy;
          else y += vy;
          struck ||= below;
        }
        if (struck) {
          this.guide.lineStyle(2, 0x2a1a0c, 1).strokeCircle(x / UNIT, y / UNIT, 6);
          if (!bouncesLeft) break;
          bouncesLeft -= 1;
          after = index;
        }
        if (y > sim.LAUNCH_Y || (after && index - after > 40)) break;
        if (index % 4 !== drift || index < 8) continue;
        this.guide.fillStyle(after ? 0x1f6fa8 : 0x2a1a0c, (this.aiming ? 1 : .55) * (1 - index / 200));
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
      setColorHelp: value => { arena.colorHelp = value; },
      // Where a point of the field is on the page, for the tutorial.
      fieldBox() {
        const box = game.canvas.getBoundingClientRect();
        return { x: box.left, y: box.top, scale: box.width / WIDTH };
      },
      setSound: value => {
        audio.setEnabled(value);
        if (value && arena.playing) audio.music(arena.act);
      }
    };
  }

  globalThis.VolleyArena = Object.freeze({ boot });
})();
