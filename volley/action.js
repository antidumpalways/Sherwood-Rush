// Real-time prototype: draws ActionSim with the 3D arena's world, archer and soldiers.
import * as THREE from "three";
import { Arena3D, poseSoldier, worldX, worldZ, toon, inked, stone, THREAT, THREAT_CB, outlineMaterial, flashOutline, reducedMotion } from "./arena3d.js";

const game = globalThis.ActionSim;
const audio = globalThis.VolleyAudio;
const TICK = 1000 / 60;
// Sim kinds drawn with the soldier figures of the arena.
// How fast the legs go, for the kinds that are not paced like a footman.
const GAIT_RATE = { runner: 1.45, armored: .72, shield: .85, keg: 1.1, shaman: .7 };
// What a boss shouts when he drops below half health, and the colour of each wind-up.
const PHASE_CRY = { warlord: "THE SHERIFF IS FURIOUS", warden: "THE BLACK KNIGHT RAGES", chief: "SIR GUY SHOWS NO MERCY" };
const TELL = { volley: 0xff3b25, rain: 0xffa030, sweep: 0xffa030, muster: 0x8dffc4, summon: 0x8dffc4, ring: 0xb266ff, spiral: 0xb266ff, mirror: 0xb266ff, charge: 0xff3b25, throw: 0x66ccff, leap: 0xffe066 };
// The pale rings get darker colours on snow.
if (globalThis.VolleyFestive?.on) Object.assign(TELL, { muster: 0x0b7a48, summon: 0x0b7a48, throw: 0x1668b0, leap: 0xb07800 });
const FIGURES = { spear: "raider", shield: "shield", sapper: "keg", bowman: "bowman", runner: "raider", healer: "shaman", knight: "armored", climber: "raider", captain: "armored", catapult: "armored", boss: "boss" };
const PROGRESS_KEY = "sherwood-volley-progress";

// Coins and talents are kept with the lobby's progress. Storage can be blocked; the game still works.
function readProgress() {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null") ?? {};
  } catch {
    return {};
  }
}

// Finishing a Daily or Room run extends the streak once a day and pays Silver Arrows for it, up to a week's worth.
function advanceStreak() {
  const day = offset => new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const progress = readProgress();
  const { last, count } = progress.streak ?? {};
  if (last === day(0)) return null;
  const days = last === day(-1) ? (Number(count) || 0) + 1 : 1;
  const bonus = 50 * Math.min(days, 7);
  progress.streak = { last: day(0), count: days };
  progress.coins = Math.max(0, Number(progress.coins) || 0) + bonus;
  writeProgress(progress);
  return { days, bonus };
}

// The sleigh that drops presents. Set to true for the next Christmas.
const SANTA = false;

// Endless bounties: Silver Arrows the first time a wave is reached. app.js names the same ones on Play.
const BOUNTIES = [[10, 500], [20, 1500], [30, 3000]];

// Pays the next bounty this wave has earned, at once, so leaving the run cannot lose it.
function claimBounty(wave) {
  const progress = readProgress();
  const claimed = progress.endless?.claimed ?? 0;
  const found = BOUNTIES.find(([at]) => at > claimed && wave >= at);
  if (!found) return null;
  const [at, reward] = found;
  progress.coins = Math.max(0, Number(progress.coins) || 0) + reward;
  progress.endless = { wave: 0, score: 0, ...progress.endless, claimed: at };
  writeProgress(progress);
  return reward;
}

// The battlefields the player can use (free, bought, or opened by campaign progress), and the one chosen last.
function unlockedPlaces() {
  const progress = readProgress();
  const cleared = Object.keys(progress.stars ?? {}).length;
  return Object.entries(game.PLACES)
    .filter(([id, place]) => progress.places?.[id] || (place.sku ? Boolean(progress.granted?.includes(place.sku)) : cleared >= (place.campaign ?? 0)))
    .map(([id]) => id);
}

function chosenPlace() {
  const last = readProgress().lastPlace;
  return unlockedPlaces().includes(last) ? last : "wall";
}

function writeProgress(progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Nothing to keep it in.
  }
}
// Sound and colour-blind help are the lobby's settings; sound can also be switched here.
function setting(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
const SOUND_KEY = "sherwood-volley-sound";
let soundOn = setting(SOUND_KEY) !== "off";
audio.setEnabled(soundOn);
const colorHelp = setting("sherwood-volley-color") === "on";
// The runs listed on the lobby's History screen.
function remember(entry) {
  try {
    const saved = JSON.parse(localStorage.getItem("sherwood-volley-history") || "[]");
    const others = (Array.isArray(saved) ? saved : []).filter(item => item && item.id !== entry.id);
    localStorage.setItem("sherwood-volley-history", JSON.stringify([entry, ...others].slice(0, 8)));
  } catch {
    // Nothing to keep it in.
  }
}
// Where the road through Sherwood runs, from the far end (0) down to the gate (1).
const roadAt = t => Math.sin(t * Math.PI * 2.1) * .95 * (1 - t * .6);

// The forest floor, painted once: mottled grass, a worn dirt road with side trails, pebbles and fallen leaves.
function forestFloor(valley = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 560;
  canvas.height = 800;
  const paint = canvas.getContext("2d");
  const between = (low, high) => low + Math.random() * (high - low);
  const blob = (x, y, rx, ry, color, alpha) => {
    paint.globalAlpha = alpha;
    paint.fillStyle = color;
    paint.beginPath();
    paint.ellipse(x, y, rx, ry, between(0, 3), 0, Math.PI * 2);
    paint.fill();
  };
  paint.fillStyle = valley ? "#7da344" : "#5b8a3b";
  paint.fillRect(0, 0, 560, 800);
  for (let i = 0; i < 420; i += 1) blob(between(0, 560), between(0, 800), between(10, 46), between(8, 30), (valley ? ["#6f973b", "#93b652", "#688f36", "#a4bd58"] : ["#4c7a32", "#6c9a42", "#456f2f", "#7aa449"])[i % 4], between(.18, .45));
  const acrossAt = t => 280 + roadAt(t) * 80;
  const road = (points, width, color, alpha) => {
    paint.globalAlpha = alpha;
    paint.strokeStyle = color;
    paint.lineWidth = width;
    paint.lineCap = paint.lineJoin = "round";
    paint.beginPath();
    points.forEach(([x, y], index) => index ? paint.lineTo(x, y) : paint.moveTo(x, y));
    paint.stroke();
  };
  const main = Array.from({ length: 41 }, (_, i) => [acrossAt(i / 40), i * 20]);
  const trails = [[[20, 120], [90, 210], [170, 270], [acrossAt(.44), 350]], [[545, 240], [470, 300], [400, 420], [acrossAt(.62), 500]]];
  for (const points of [main, ...trails]) {
    const wide = points === main ? 1 : .5;
    road(points, 112 * wide, "#55712f", .5);
    road(points, 92 * wide, valley ? "#a88d5c" : "#8a6f45", .95);
    road(points, 70 * wide, valley ? "#c9ac74" : "#a98a58", .95);
    road(points, 30 * wide, valley ? "#d8be88" : "#bb9d68", .7);
  }
  for (let i = 0; i < 900; i += 1) {
    const t = Math.random();
    blob(acrossAt(t) + between(-40, 40), t * 800, between(1, 4), between(1, 3), ["#6f5836", "#cdb384", "#8e8470"][i % 3], between(.35, .8));
  }
  for (let i = 0; i < 260; i += 1) blob(between(0, 560), between(0, 800), between(2, 5), between(1, 2.5), ["#c2813a", "#d8a744", "#8f5a2c"][i % 3], between(.4, .75));
  paint.lineWidth = 2;
  for (let i = 0; i < 1500; i += 1) {
    const x = between(0, 560);
    const y = between(0, 800);
    if (Math.abs(x - acrossAt(y / 800)) < 52) continue;
    paint.globalAlpha = between(.3, .7);
    paint.strokeStyle = i % 2 ? "#8cb555" : "#3f6529";
    paint.beginPath();
    paint.moveTo(x, y);
    paint.lineTo(x + between(-3, 3), y - between(4, 9));
    paint.stroke();
  }
  // The trees shade the edges.
  for (const [from, to] of valley ? [] : [[0, 110], [560, 450]]) {
    const shade = paint.createLinearGradient(from, 0, to, 0);
    shade.addColorStop(0, "rgba(14,36,12,.5)");
    shade.addColorStop(1, "rgba(14,36,12,0)");
    paint.globalAlpha = 1;
    paint.fillStyle = shade;
    paint.fillRect(Math.min(from, to), 0, 110, 800);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Worn cobbles; `bare` leaves out the red road of the ward.
function cobbleFloor(bare = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 560;
  canvas.height = 800;
  const paint = canvas.getContext("2d");
  const between = (low, high) => low + Math.random() * (high - low);
  paint.fillStyle = "#55505a";
  paint.fillRect(0, 0, 560, 800);
  for (let row = 0; row * 26 < 800; row += 1) {
    for (let x = row % 2 ? -18 : 0; x < 560;) {
      const wide = between(28, 46);
      const road = !bare && Math.abs(x + wide / 2 - 280) < 54;
      paint.fillStyle = road ? ["#8e3630", "#7d2f2a", "#9b423a"][Math.floor(between(0, 3))] : ["#8d8994", "#7e7a86", "#9a96a0", "#86808a"][Math.floor(between(0, 4))];
      paint.beginPath();
      paint.roundRect(x + 2, row * 26 + 2, wide - 4, 22, 8);
      paint.fill();
      paint.fillStyle = "rgba(255,255,255,.14)";
      paint.fillRect(x + 7, row * 26 + 4, wide - 16, 3);
      x += wide;
    }
  }
  for (let i = 0; i < 1600; i += 1) {
    paint.globalAlpha = between(.12, .4);
    paint.fillStyle = i % 3 ? "#2f2a33" : "#b9b4bd";
    paint.fillRect(between(0, 560), between(0, 800), between(1, 4), between(1, 4));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Ripples for the river; the picture slides along to make it run.
function waterTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const paint = canvas.getContext("2d");
  paint.fillStyle = "#3b7f9e";
  paint.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 260; i += 1) {
    paint.globalAlpha = .18 + Math.random() * .4;
    paint.fillStyle = ["#2c6582", "#5aa3bd", "#a9dbe8"][i % 3];
    paint.beginPath();
    paint.ellipse(Math.random() * 128, Math.random() * 512, 4 + Math.random() * 14, 1 + Math.random() * 2.5, 0, 0, Math.PI * 2);
    paint.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 3);
  return texture;
}

// The tools the realms are built with: lit shapes, many at a time, grass in clumps and trees of leaf clumps.
function sceneryKit(group) {
  const thin = matchMedia("(pointer: coarse)").matches ? .5 : 1;
  const any = list => list[Math.floor(Math.random() * list.length)];
  const lit = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const item = (x, y, z, sx, sy, sz, shade, rx = 0, ry = random(0, 6), rz = 0) => ({ at: [x, y, z], size: [sx, sy, sz], turn: [rx, ry, rz], shade });
  const scatter = (geometry, material, items, shadows = true) => {
    if (items.length) group.add(spread(geometry, material, items, shadows));
  };
  const blades = [];
  const blooms = [];
  const trunks = [];
  const leaves = [];
  const crown = (x, y, z, reach, count, tones) => {
    for (let i = 0; i < count; i += 1) {
      const u = random(-1, 1);
      const angle = random(0, Math.PI * 2);
      const ring = Math.sqrt(1 - u * u) * reach * random(.55, 1);
      const size = reach * random(.28, .46);
      leaves.push(item(x + Math.cos(angle) * ring, y + u * reach * .8, z + Math.sin(angle) * ring, size, size * .8, size, tones[u > .35 ? 2 : u > -.3 ? 1 : 0], random(0, 3), random(0, 6), random(0, 3)));
    }
  };
  return {
    thin, any, lit, item, scatter,
    place(geometry, material, x, y, z) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    },
    clump(x, z, tall, shades) {
      const shade = any(shades);
      for (let blade = 0; blade < 5; blade += 1) {
        const height = tall * random(.6, 1.25);
        blades.push(item(x + random(-.06, .06), height * .5, z + random(-.06, .06), .018, height, .018, shade, random(-.4, .4), random(0, 6), random(-.4, .4)));
      }
    },
    bloom(x, z, shade) {
      blooms.push(item(x, .09, z, .032, .022, .032, shade));
    },
    // Plants the grass and flowers gathered so far.
    grow() {
      scatter(new THREE.ConeGeometry(1, 1, 3), lit(0xffffff), blades, false);
      scatter(new THREE.IcosahedronGeometry(1, 0), lit(0xffffff), blooms, false);
    },
    tree(x, z, size, tones) {
      trunks.push(item(x, size * .55, z, size, size * 1.1, size, 0x553a22));
      crown(x, size * 1.45, z, size * .72, Math.round(30 * (.4 + thin * .6)), tones);
      crown(x + random(-.25, .25), size * 2, z + random(-.25, .25), size * .45, 10, tones);
    },
    leaf() {
      scatter(new THREE.CylinderGeometry(.09, .15, 1, 8), lit(0xffffff), trunks);
      scatter(roughStone(0), lit(0xffffff), leaves);
    }
  };
}

// A soft round glow, for sunlight on the ground.
function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const paint = canvas.getContext("2d");
  const fade = paint.createRadialGradient(64, 64, 4, 64, 64, 64);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  paint.fillStyle = fade;
  paint.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

// Many copies of one shape, each { at, size, turn, shade }, drawn in one go.
function spread(geometry, material, items, shadows = true) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const angles = new THREE.Euler();
  const color = new THREE.Color();
  items.forEach((item, index) => {
    matrix.compose(new THREE.Vector3(...item.at), turn.setFromEuler(angles.set(...item.turn)), new THREE.Vector3(...item.size));
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, color.set(item.shade));
  });
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  return mesh;
}

// A block with its corners knocked off and its faces a little uneven, like a cut stone or a sawn board.
function hewnBlock() {
  const geometry = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  const points = geometry.attributes.position;
  for (let i = 0; i < points.count; i += 1) {
    const at = [points.getX(i), points.getY(i), points.getZ(i)];
    const edges = at.filter(value => Math.abs(value) > .49).length;
    const noise = Math.sin(at[0] * 12.9 + at[1] * 78.2 + at[2] * 37.7) * 43758.5;
    const push = (edges > 2 ? .88 : edges > 1 ? .94 : 1) + (noise - Math.floor(noise) - .5) * .07;
    points.setXYZ(i, ...at.map(value => value * push));
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Ground that takes the light: the painted colour also raises and lowers the surface a little.
const earthLook = map => new THREE.MeshLambertMaterial({ map, bumpMap: map, bumpScale: 2.4 });

// Leaf litter and moss under the trees.
function mossFloor() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const paint = canvas.getContext("2d");
  paint.fillStyle = "#3d5f2a";
  paint.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i += 1) {
    paint.globalAlpha = .25 + Math.random() * .45;
    paint.fillStyle = ["#2e4a20", "#527a33", "#6b5a32", "#4a6e2c", "#7d6b3a"][i % 5];
    paint.beginPath();
    paint.ellipse(Math.random() * 512, Math.random() * 512, 2 + Math.random() * (i % 11 ? 6 : 22), 2 + Math.random() * 5, Math.random() * 3, 0, Math.PI * 2);
    paint.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A lumpy ball of facets: a boulder, or a clump of leaves. Corners that meet move together.
function roughStone(detail) {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const points = geometry.attributes.position;
  for (let i = 0; i < points.count; i += 1) {
    const x = points.getX(i);
    const y = points.getY(i);
    const z = points.getZ(i);
    const noise = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5;
    const push = .78 + (noise - Math.floor(noise)) * .44;
    points.setXYZ(i, x * push, y * push, z * push);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const streakLook = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

// Whether the run in front of the player is one with a bow drawn by hand.
let bowRun = false;
// A tapped aim holds this many ticks, then the archer aims on his own again.
const TAP_AIM = 4 * 60;
// How many ticks one upload carries; a longer backlog goes up in pieces.
const CHUNK = 20 * 60;
// Keys for dodge and the second weapon, chosen on a computer. Movement and aim stay as they are.
const KEYS_KEY = "sherwood-volley-keys";
const DEFAULT_KEYS = { dodge: "Space", weapon: "KeyE", reload: "KeyR" };
// Keys that already do something else, or that the browser uses.
const TAKEN_KEYS = /^(Key[WASD]$|Arrow|Escape|Tab|Enter|NumpadEnter|Meta|Control|Alt|F\d)/;
function readKeys() {
  try {
    return { ...DEFAULT_KEYS, ...JSON.parse(localStorage.getItem(KEYS_KEY) || "null") };
  } catch {
    return { ...DEFAULT_KEYS };
  }
}
let boundKeys = readKeys();
const keyName = code => code.replace(/^(Key|Digit)/, "").replace(/^(Shift)(Left|Right)$/, "$2 $1").toUpperCase();
const isDodge = event => event.code === boundKeys.dodge || (event.key === "Shift" && event.code !== boundKeys.weapon && event.code !== boundKeys.reload);
const ACT_NAMES = ["THE GREENWOOD", "NIGHT FALLS", "BLOOD MOON"];
const element = id => document.getElementById(id);
const random = (low, high) => low + Math.random() * (high - low);
// The wall the archer stands on: its height, and how high anything on or behind the wall sits.
const WALL_H = .62;
// How high the arrows of Fire Rain start, and how far back towards the wall.
const HEIGHT = 4.6;
const SLANT = 1.7;
const WALK = WALL_H + .04;
const lift = py => py >= game.GATE_Y ? WALK : 0;
// Arrows leave the wall at chest height, over the parapet, and drop to raider height further out.
const flight = py => .55 + .9 * Math.max(0, Math.min(1, (py - 380) / (game.GATE_Y - 380)));

class ActionArena extends Arena3D {
  constructor(parent) {
    super(parent, { onCommit: async () => true, onChange() {}, onSettled() {}, onUpgrade() {}, onOver() {} });
    this.enemyViews = new Map();
    this.dying = [];
    this.boltViews = new Map();
    this.warnings = [];
    this.markViews = new Map();
    this.landViews = new Map();
    this.zoneViews = new Map();
    this.engines = [];
    this.trapViews = new Map();
    this.beams = [];
    this.fireHeld = false;
    this.fireQueued = false;
    this.markLook = new THREE.MeshBasicMaterial({ color: 0xff3b25, transparent: true, opacity: .35, depthWrite: false });
    this.markRim = new THREE.MeshBasicMaterial({ color: 0xff3b25, transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide });
    this.dashHeld = false;
    this.stick = null;
    this.keys = new Set();
    // Where a charging runner will strike, drawn over the parapet.
    this.landRim = this.markRim.clone();
    this.landLook = this.markLook.clone();
    this.landRim.depthTest = this.landLook.depthTest = false;
    this.boltLook = new THREE.MeshBasicMaterial({ color: 0x2a1a0c });
    this.boltTip = new THREE.MeshBasicMaterial({ color: 0xff4a2a });
    // Drawn through the wall, so a shot at the archer on the walk shows its whole line.
    this.warnLook = new THREE.MeshBasicMaterial({ color: 0xff3b25, transparent: true, opacity: .5, depthWrite: false, depthTest: false });
    this.barBack = new THREE.SpriteMaterial({ color: 0x1a0f06, depthTest: false });
    this.target.visible = false;
    this.cursor = null;
    this.tapAim = null;
    this.buildRampart();
    this.snowLook = new THREE.MeshBasicMaterial({ color: 0xffffff });
    if (globalThis.VolleyFestive?.on) this.decorate();
    // The camera stands a little further back, so the gates under the wall are in view.
    this.look.z = -3.7;
    this.view.y = 10.1;
    this.view.z = 5.7;
    this.archer.root.scale.setScalar(1.14);
    this.newRun();
  }

  // ---------- The wall and gatehouse ----------
  // A stone wall across the bottom of the field, a plank walk on top for the archer,
  // merlons along the front, a gate in the middle and a tower at each end.
  buildRampart() {
    const scene = this.scene;
    // The old gate line on the grass is not used here.
    this.gateLook.visible = false;
    const front = worldZ(game.GATE_Y);
    const back = .3;
    const depth = back - front;
    const width = game.WIDTH / 60;
    const stoneLook = new THREE.MeshLambertMaterial({ color: 0x6d6353 });
    const wall = inked(new THREE.Mesh(new THREE.BoxGeometry(width, WALL_H, depth), stoneLook), .03);
    wall.position.set(0, WALL_H / 2, front + depth / 2);
    wall.castShadow = wall.receiveShadow = true;
    const walk = new THREE.Mesh(new THREE.BoxGeometry(width, .04, depth - .14), toon({ color: 0x8a5a2c }));
    walk.position.set(0, WALL_H + .02, front + .07 + (depth - .14) / 2);
    walk.receiveShadow = true;
    scene.add(wall, walk);
    // Plank seams across the walk.
    const seamLook = new THREE.MeshBasicMaterial({ color: 0x5a3818 });
    for (let x = -width / 2 + .35; x < width / 2; x += .35) {
      const seam = new THREE.Mesh(new THREE.PlaneGeometry(.025, depth - .14), seamLook);
      seam.rotation.x = -Math.PI / 2;
      seam.position.set(x, WALK + .001, front + .07 + (depth - .14) / 2);
      scene.add(seam);
    }
    // Chest-high parapets on both edges of the walk, with merlons on the front one.
    const PARAPET = .56;
    const front_ = inked(new THREE.Mesh(new THREE.BoxGeometry(width, PARAPET, .14), stoneLook), .03);
    front_.position.set(0, WALL_H + PARAPET / 2, front + .07);
    front_.castShadow = front_.receiveShadow = true;
    scene.add(front_);
    const merlon = new THREE.BoxGeometry(.3, .18, .16);
    for (let x = -width / 2 + .25; x < width / 2; x += .58) {
      const block = inked(new THREE.Mesh(merlon, stoneLook), .03);
      block.position.set(x, WALL_H + PARAPET + .09, front + .07);
      block.castShadow = true;
      scene.add(block);
    }
    // A solid back parapet; the gates are under the walk, not in it.
    const backWall = inked(new THREE.Mesh(new THREE.BoxGeometry(width, PARAPET, .12), stoneLook), .03);
    backWall.position.set(0, WALL_H + PARAPET / 2, back - .06);
    backWall.castShadow = backWall.receiveShadow = true;
    scene.add(backWall);
    const gateways = [-2.1, 0, 2.1];
    // Three arched gates through the wall, under the walk, opening into the fort behind.
    const dark = new THREE.MeshBasicMaterial({ color: 0x140c06 });
    const archLook = toon({ color: 0xc9bba0 });
    const timber = toon({ color: 0x4e2f14 });
    const radius = .3;
    const below = WALL_H - radius - .06;
    for (const x of gateways) {
      const opening = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, below), dark);
      opening.position.set(x, below / 2, back + .004);
      const top = new THREE.Mesh(new THREE.CircleGeometry(radius, 18, 0, Math.PI), dark);
      top.position.set(x, below, back + .004);
      // Dressed stones around the arch, and a raised portcullis showing under it.
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + .07, 18, 1, 0, Math.PI), archLook);
      ring.position.set(x, below, back + .006);
      const jambs = [-1, 1].map(side => {
        const jamb = new THREE.Mesh(new THREE.PlaneGeometry(.07, below), archLook);
        jamb.position.set(x + side * (radius + .035), below / 2, back + .006);
        return jamb;
      });
      const bars = [-.18, -.06, .06, .18].map(dx => {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(.025, .16), timber);
        bar.position.set(x + dx, below + radius * .55, back + .008);
        return bar;
      });
      scene.add(opening, top, ring, ...jambs, ...bars);
    }
    // The gate: oak doors with iron bands on the face of the wall.
    const doors = inked(new THREE.Mesh(new THREE.BoxGeometry(1.1, WALL_H * .92, .05), toon({ color: 0x5a3418 })), .03);
    doors.position.set(0, WALL_H * .46, front - .03);
    const bandLook = toon({ color: 0x2b2622 });
    for (const y of [.1, .28]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.12, .04, .06), bandLook);
      band.position.set(0, y, front - .035);
      scene.add(band);
    }
    const split = new THREE.Mesh(new THREE.BoxGeometry(.03, WALL_H * .92, .06), bandLook);
    split.position.set(0, WALL_H * .46, front - .035);
    scene.add(doors, split);
    this.doors = doors;
    this.layStones(front, back, width, PARAPET, gateways, radius);
    // A tower at each end, with the torches on top.
    const towerH = 1.75;
    this.torches.forEach((torch, index) => {
      const side = index ? 1 : -1;
      const x = side * (width / 2 + .32);
      const z = front + .4;
      const tower = inked(new THREE.Mesh(new THREE.BoxGeometry(.78, towerH, .78), stoneLook), .03);
      tower.position.set(x, towerH / 2, z);
      tower.castShadow = true;
      scene.add(tower);
      for (const [dx, dz] of [[-.27, -.27], [.27, -.27], [-.27, .27], [.27, .27]]) {
        const cap = inked(new THREE.Mesh(new THREE.BoxGeometry(.2, .2, .2), stoneLook), .03);
        cap.position.set(x + dx, towerH + .1, z + dz);
        scene.add(cap);
      }
      const pole = torch.flame.parent;
      pole.position.set(x, towerH + .45, z);
      torch.light.position.set(x, towerH + 1.1, z);
    });
  }

  // Dressed stones one by one, planks on the walk and a palisade of logs behind the fort.
  layStones(front, back, width, parapet, gateways, radius) {
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const stones = [];
    const planks = [];
    const block = (x, y, z, w, h, d, shades = [0xb7a98c, 0xa89a7e, 0x9b8f76, 0xc2b597, 0x8f8772]) =>
      stones.push({ at: [x, y, z], size: [w, h, d], turn: [0, random(-.02, .02), random(-.015, .015)], shade: pick(shades) });
    // Courses of stone along a face, each row half a stone off the one below.
    const course = (left, right, bottom, height, rows, z, thick, skip) => {
      const tall = height / rows;
      for (let row = 0; row < rows; row += 1) {
        for (let x = left - (row % 2 ? .18 : 0); x < right;) {
          const long = random(.28, .46);
          const from = Math.max(left, x);
          const to = Math.min(right, x + long);
          x += long;
          if (to - from < .08 || skip?.(from, to, bottom + row * tall)) continue;
          block((from + to) / 2, bottom + tall * (row + .5), z + random(-.012, .012), to - from - .018, tall - .018, thick);
        }
      }
    };
    const top = WALL_H + parapet;
    // The face of the wall behind the archer, left open around the three gates.
    course(-width / 2, width / 2, 0, WALL_H, 5, back + .015, .07, (from, to, y) => y < WALL_H - .08 && gateways.some(x => to > x - radius - .09 && from < x + radius + .09));
    for (const x of gateways) {
      for (let i = 0; i <= 8; i += 1) {
        const angle = Math.PI * i / 8;
        stones.push({ at: [x + Math.cos(angle) * (radius + .06), WALL_H - radius - .06 + Math.sin(angle) * (radius + .06), back + .04], size: [.13, .1, .07], turn: [0, 0, angle + Math.PI / 2], shade: pick([0xd0c3a4, 0xbfb193]) });
      }
    }
    // Both parapets, their capstones and the merlons.
    course(-width / 2, width / 2, WALL_H, parapet, 4, back - .06, .15);
    course(-width / 2, width / 2, WALL_H, parapet, 4, front + .07, .17);
    for (let x = -width / 2; x < width / 2 - .1; x += .42) {
      block(x + .21, top + .025, back - .06, .4, .06, .21, [0xcabd9e, 0xb9ac90]);
      block(x + .21, top + .025, front + .07, .4, .06, .23, [0xcabd9e, 0xb9ac90]);
    }
    for (let x = -width / 2 + .25; x < width / 2; x += .58) {
      block(x, top + .11, front + .07, .31, .12, .2);
      block(x, top + .2, front + .07, .34, .06, .23, [0xcabd9e, 0xb9ac90]);
    }
    // The towers.
    for (const side of [-1, 1]) {
      const cx = side * (width / 2 + .32);
      const cz = front + .4;
      for (let row = 0; row < 11; row += 1) {
        const y = .16 * row + .08;
        for (let i = 0; i < 3; i += 1) {
          const along = (i - 1) * .27 + (row % 2 ? .05 : -.05);
          block(cx + along, y, cz + .4, .25, .14, .07);
          block(cx + along, y, cz - .4, .25, .14, .07);
          block(cx + .4, y, cz + along, .07, .14, .25);
          block(cx - .4, y, cz + along, .07, .14, .25);
        }
      }
      for (const [dx, dz] of [[-.27, -.27], [.27, -.27], [-.27, .27], [.27, .27], [0, -.33], [0, .33]]) block(cx + dx, 1.84, cz + dz, .23, .22, .23);
    }
    // The walk: boards worn to different browns, with their nail heads.
    const deep = back - front - .3;
    const middle = front + .15 + deep / 2;
    const nails = [];
    for (let x = -width / 2 + .175; x < width / 2; x += .35) {
      planks.push({ at: [x, WALK - .012, middle], size: [.32, .035, deep], turn: [0, random(-.006, .006), 0], shade: pick([0x9a6631, 0x87562a, 0xa87238, 0x7a4d26]) });
      for (const z of [middle - deep / 2 + .09, middle + deep / 2 - .09]) {
        for (const dx of [-.09, .09]) nails.push({ at: [x + dx, WALK + .008, z], size: [.028, .014, .028], turn: [0, 0, 0], shade: 0x2d2620 });
      }
    }
    // The palisade: logs of uneven height, sharpened, tied with two rails.
    for (const part of this.fence ?? []) part.visible = false;
    const barkShades = [0x7a5230, 0x6a4527, 0x8a5f37, 0x5f3e22];
    const logs = [];
    const tips = [];
    for (let x = -width / 2 - 1.4; x <= width / 2 + 1.4; x += .19) {
      const tall = random(.46, .68);
      const shade = pick(barkShades);
      const z = 1.12 + random(-.03, .03);
      const lean = [random(-.05, .05), random(0, 6), random(-.05, .05)];
      logs.push({ at: [x, tall / 2, z], size: [random(.085, .1), tall, random(.085, .1)], turn: lean, shade });
      tips.push({ at: [x - lean[2] * tall / 2, tall + .065, z + lean[0] * tall / 2], size: [.09, .15, .09], turn: lean, shade: 0xc49a66 });
    }
    for (const y of [.14, .38]) logs.push({ at: [0, y, 1.02], size: [.035, width + 2.9, .035], turn: [0, 0, Math.PI / 2], shade: 0x54361d });
    const lit = () => new THREE.MeshLambertMaterial({ flatShading: true });
    this.scene.add(
      spread(hewnBlock(), lit(), stones),
      spread(hewnBlock(), lit(), planks),
      spread(hewnBlock(), lit(), nails),
      spread(new THREE.CylinderGeometry(1, 1.08, 1, 9), lit(), logs),
      spread(new THREE.ConeGeometry(1, 1, 9), lit(), tips)
    );
    // The yard behind the fort: rough ground and tufts, as in the wood around it.
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(width + 9, 5), earthLook(mossFloor()));
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(0, .012, back + 2.5);
    yard.receiveShadow = true;
    const blades = [];
    for (let i = 0; i < 260; i += 1) {
      const x = random(-width / 2 - 1.5, width / 2 + 1.5);
      const z = i % 3 ? random(1.25, 2.8) : random(back + .12, .95);
      const shade = pick([0x5f8a34, 0x739a3e, 0x4d7429]);
      for (let blade = 0; blade < 4; blade += 1) {
        const tall = random(.06, .14);
        blades.push({ at: [x + random(-.06, .06), tall / 2, z + random(-.05, .05)], size: [.018, tall, .018], turn: [random(-.4, .4), random(0, 6), random(-.4, .4)], shade });
      }
    }
    this.scene.add(yard, spread(new THREE.ConeGeometry(1, 1, 3), lit(), blades, false));
  }

  // Frozen Lake: a sheet of cracked ice over the field, snow banks along it and ice crystals.
  buildFrozen() {
    const group = new THREE.Group();
    const half = game.WIDTH / 120;
    const front = worldZ(game.GATE_Y);
    const top = worldZ(0);
    const flat = (width, depth, material, x, z, y) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      group.add(mesh);
      return mesh;
    };
    const ice = toon({ color: 0xa9d8ee });
    flat(half * 2, front - top, ice, 0, (front + top) / 2, .02).receiveShadow = true;
    const shine = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .45, depthWrite: false });
    const crack = new THREE.MeshBasicMaterial({ color: 0x4f86a8 });
    for (let i = 0; i < 26; i += 1) {
      const x = random(-half + .4, half - .4);
      const z = random(top + .4, front - .4);
      const turn = random(0, Math.PI);
      for (let bit = 0; bit < 3; bit += 1) {
        const line = flat(random(.3, .7), .025, crack, x + bit * .22 * Math.cos(turn), z - bit * .22 * Math.sin(turn), .028);
        line.rotation.z = turn + random(-.6, .6);
      }
      if (i < 10) flat(random(.5, 1.2), .08, shine, random(-half + .7, half - .7), random(top + .4, front - .4), .03).rotation.z = .5;
    }
    const snow = toon({ color: 0xf4f9ff });
    const crystal = toon({ color: 0x9fe3ff, emissive: 0x17506e });
    for (const side of [-1, 1]) {
      for (let z = top + .2; z < front; z += .55) {
        const bank = inked(new THREE.Mesh(new THREE.SphereGeometry(random(.22, .38), 9, 7), snow), .025);
        bank.scale.y = .55;
        bank.position.set(side * (half + .12), .04, z);
        group.add(bank);
      }
      for (let z = top + .8; z < front - .4; z += 2.1) {
        for (const [dx, height] of [[0, .9], [.2, .55], [-.14, .42]]) {
          const spike = inked(new THREE.Mesh(new THREE.ConeGeometry(height * .17, height, 5), crystal), .025);
          spike.position.set(side * (half + .55) + dx, height / 2, z + dx);
          spike.rotation.z = -dx;
          group.add(spike);
        }
      }
    }
    const around = new THREE.MeshBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: .9, depthWrite: false });
    for (const side of [-1, 1]) {
      const yard = new THREE.Mesh(new THREE.PlaneGeometry(4.5, front - top + 2), around);
      yard.rotation.x = -Math.PI / 2;
      yard.position.set(side * (half + 2.25), .012, (front + top) / 2 - 1);
      group.add(yard);
    }
    this.scene.add(group);
    this.placeGroup = group;
  }

  // Burning Village: scorched earth, broken houses on both sides, flames that flicker and rising embers.
  buildVillage() {
    const group = new THREE.Group();
    const half = game.WIDTH / 120;
    const front = worldZ(game.GATE_Y);
    const top = worldZ(0);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, front - top), toon({ color: 0x6b4a30 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, .02, (front + top) / 2);
    ground.receiveShadow = true;
    group.add(ground);
    const scorch = new THREE.MeshBasicMaterial({ color: 0x2b1a10, transparent: true, opacity: .6, depthWrite: false });
    for (let i = 0; i < 22; i += 1) {
      const mark = new THREE.Mesh(new THREE.CircleGeometry(random(.15, .5), 9), scorch);
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(random(-half + .5, half - .5), .026 + i * .0002, random(top + .5, front - .5));
      group.add(mark);
    }
    const wall = toon({ color: 0x8c6b4a });
    const roof = toon({ color: 0x3a2318 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffb02e });
    const fire = [0xff5a1f, 0xff8f1f, 0xffd35c].map(color => new THREE.MeshBasicMaterial({ color }));
    const flame = (x, y, z, size) => {
      fire.forEach((material, layer) => {
        const tongue = new THREE.Mesh(new THREE.ConeGeometry(size * (.3 - layer * .075), size * (1 - layer * .2), 7), material);
        tongue.position.set(x + (layer - 1) * size * .09, y + size * (.5 - layer * .1), z + layer * .04);
        group.add(tongue);
        this.flames.push({ mesh: tongue, phase: random(0, 6) });
      });
    };
    for (const side of [-1, 1]) {
      let row = 0;
      for (let z = top + .7; z < front - .5; z += 1.7) {
        const x = side * (half + 1.15);
        const body = inked(new THREE.Mesh(new THREE.BoxGeometry(.95, 1.05, 1), wall), .035);
        body.position.set(x, .52, z);
        const cap = inked(new THREE.Mesh(new THREE.ConeGeometry(.82, .6, 4), roof), .035);
        cap.rotation.y = Math.PI / 4;
        cap.position.set(x, 1.35, z);
        const window = new THREE.Mesh(new THREE.BoxGeometry(.03, .22, .2), glow);
        window.position.set(x - side * .49, .7, z);
        group.add(body, cap, window);
        flame(x + side * .1, 1.4, z, row % 2 ? .65 : 1);
        row += 1;
      }
      for (let z = top + 1.5; z < front - .4; z += 1.7) flame(side * (half + .55), 0, z, .45);
    }
    const around = new THREE.MeshBasicMaterial({ color: 0x3a2416, transparent: true, opacity: .75, depthWrite: false });
    for (const side of [-1, 1]) {
      const yard = new THREE.Mesh(new THREE.PlaneGeometry(4.5, front - top + 2), around);
      yard.rotation.x = -Math.PI / 2;
      yard.position.set(side * (half + 2.25), .012, (front + top) / 2 - 1);
      group.add(yard);
    }
    this.scene.add(group);
    this.placeGroup = group;
    if (reducedMotion.matches) return;
    const sparks = new Float32Array(160 * 3);
    for (let i = 0; i < sparks.length; i += 3) sparks.set([random(-half - 1, half + 1), random(0, 3), random(top, front)], i);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(sparks, 3));
    this.embers = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xffa23a, size: .07, transparent: true, opacity: .9, depthWrite: false }));
    this.embers.frustumCulled = false;
    group.add(this.embers);
  }

  // The three realms. Looks only: the field, the lane and the raiders stay as the rules say.
  buildRealm(realm) {
    const group = new THREE.Group();
    const half = game.WIDTH / 120;
    const front = worldZ(game.GATE_Y);
    const top = worldZ(0);
    const map = realm === "castle" ? cobbleFloor() : forestFloor(realm === "river");
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, front - top), earthLook(map));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, .015, (front + top) / 2);
    floor.receiveShadow = true;
    group.add(floor);
    if (realm === "forest") this.growForest(group, half, top, front);
    else if (realm === "river") this.growRiver(group, half, top, front);
    else this.growCastle(group, half, top, front);
    this.openCrossing(group, realm, half);
    this.scene.add(group);
    this.placeGroup = group;
  }

  // A gate in each side of the field, with the way between them, for the people who cross.
  openCrossing(group, realm, half) {
    const lane = worldZ(370);
    // Whatever was planted or built in the way is taken out again.
    const blocks = (x, y, z) => Math.abs(x) > half - .35 && Math.abs(x) < half + 1.75 && Math.abs(z - lane) < .68 && y < 3;
    const matrix = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const gone = [];
    group.traverse(child => {
      if (child.isInstancedMesh) {
        for (let i = 0; i < child.count; i += 1) {
          child.getMatrixAt(i, matrix);
          at.setFromMatrixPosition(matrix);
          if (blocks(at.x, at.y, at.z)) child.setMatrixAt(i, matrix.makeScale(0, 0, 0).setPosition(at));
        }
      } else if (child.isMesh && child.position.y > .04 && blocks(child.position.x, child.position.y, child.position.z)) gone.push(child);
    });
    for (const mesh of gone) mesh.removeFromParent();
    this.flames = this.flames.filter(flame => !gone.includes(flame.mesh));

    const kit = sceneryKit(group);
    const { item, any } = kit;
    const stone = realm === "castle";
    const timber = [0x8a5f37, 0x7a5230, 0x6a4527];
    const masonry = [0x9d99a3, 0x8a8691, 0xaca8b0];
    const round = [];
    const square = [];
    const tips = [];
    const way = earthLook(stone ? cobbleFloor(true) : forestFloor(true));
    for (const side of [-1, 1]) {
      if (realm !== "river") {
        const path = new THREE.Mesh(new THREE.PlaneGeometry(2.1, .82), way);
        path.rotation.x = -Math.PI / 2;
        path.position.set(side * (half + 1), .024, lane);
        path.receiveShadow = true;
        group.add(path);
      } else {
        // The water is crossed on a footbridge of planks with a rail on each side.
        for (let x = half + .06; x < half + 1.62; x += .16) square.push(item(side * x, .055, lane + random(-.02, .02), .14, .05, .96, any(timber), 0, random(-.03, .03)));
        for (const z of [lane - .52, lane + .52]) {
          for (let x = half + .12; x < half + 1.62; x += .48) round.push(item(side * x, .22, z, .04, .42, .04, 0x5a3c22, 0, 0));
          square.push(item(side * (half + .84), .4, z, 1.52, .05, .07, 0x8a5f37, 0, 0));
        }
      }
      const x = side * (half + .16);
      for (const z of [lane - .62, lane + .62]) {
        if (stone) {
          for (let row = 0; row < 6; row += 1) square.push(item(x, .11 + row * .21, z, .36, .2, .32, any(masonry), 0, random(-.03, .03)));
          square.push(item(x, 1.34, z, .44, .1, .4, 0xc3bfc8, 0, 0));
        } else {
          round.push(item(x, .6, z, .14, 1.2, .14, any(timber), 0, 0));
          tips.push(item(x, 1.31, z, .15, .22, .15, 0xc49a66, 0, 0));
        }
      }
      square.push(item(x, 1.16, lane, .14, .14, 1.36, stone ? 0x77737f : 0x6a4527, 0, 0));
      // The doors stand open, swung outwards.
      for (const z of [lane - .46, lane + .46]) {
        for (let board = 0; board < 3; board += 1) square.push(item(side * (half + .34 + board * .14), .45, z, .13, .82, .05, stone ? 0x54361d : any(timber), 0, 0));
        square.push(item(side * (half + .48), .68, z, .44, .06, .075, 0x2d2a30, 0, 0));
      }
    }
    kit.scatter(new THREE.CylinderGeometry(1, 1.08, 1, 9), kit.lit(0xffffff), round);
    kit.scatter(hewnBlock(), kit.lit(0xffffff), square);
    kit.scatter(new THREE.ConeGeometry(1, 1, 9), kit.lit(0xffffff), tips);
  }

  // The River Valley: water running down both sides, a stone bridge the raiders cross, cottages and willows.
  growRiver(group, half, top, front) {
    const kit = sceneryKit(group);
    const { item, any } = kit;
    const depth = front - top;
    const thin = kit.thin;
    const bank = earthLook(mossFloor());
    const flat = (width, long, material, x, z, y) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, long), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const ripples = waterTexture();
    const water = new THREE.MeshLambertMaterial({ map: ripples, transparent: true, opacity: .96 });
    this.waterMap = ripples;
    for (const side of [-1, 1]) {
      flat(1.15, depth + 8, water, side * (half + .82), (front + top) / 2 - 2.5, .02);
      flat(7, depth + 9, bank, side * (half + 4.9), (front + top) / 2 - 3, .018);
    }
    // The river bends across the far end too, under the bridge.
    flat(half * 2 + 3, 1.2, water, 0, top - .78, .021);
    flat(half * 2 + 12, 5, bank, 0, top - 3.9, .016);

    const stones = [];
    const grays = [0xa49a86, 0x8d8576, 0xb6ab94, 0x7d766a];
    const pebble = (x, z, size) => stones.push(item(x, size * .35, z, size, size * random(.55, .8), size * random(.8, 1.2), any(grays)));
    for (const side of [-1, 1]) {
      for (let z = top + .1; z < front - .1; z += random(.24, .36)) {
        pebble(side * (half + random(.06, .18)), z, random(.1, .2));
        if (Math.random() < .55) pebble(side * (half + random(1.35, 1.55)), z, random(.1, .22));
      }
      for (let i = 0; i < 5; i += 1) pebble(side * (half + random(.5, 1.15)), random(top, front), random(.09, .16));
    }
    for (let x = -half; x <= half; x += .3) {
      if (Math.abs(x) < 1.15) continue;
      pebble(x, top - .1, random(.12, .22));
      pebble(x + .15, top - 1.45, random(.14, .26));
    }
    // The bridge: a deck of worn flags with a parapet of blocks on each side.
    const masonry = [0xc0b294, 0xaea185, 0x9b9078, 0xcdc0a2];
    const blocks = [];
    for (let z = top - 1.55; z < top + .1; z += .23) {
      for (let x = -.8; x < .81; x += .32) blocks.push(item(x + random(-.02, .02), .045, z, .3, .06, .21, any(masonry), 0, random(-.04, .04)));
      for (const side of [-1, 1]) {
        blocks.push(item(side * 1.02, .17, z, .2, .3, .22, any(masonry), 0, random(-.04, .04)));
        blocks.push(item(side * 1.02, .345, z, .25, .07, .23, 0xd6caab, 0, 0));
      }
    }
    for (const side of [-1, 1]) for (const z of [top - 1.6, top + .14]) {
      blocks.push(item(side * 1.02, .27, z, .32, .54, .32, any(masonry), 0, 0));
      blocks.push(item(side * 1.02, .58, z, .38, .09, .38, 0xd6caab, 0, 0));
    }
    kit.scatter(hewnBlock(), kit.lit(0xffffff), blocks);
    kit.scatter(roughStone(1), kit.lit(0xffffff), stones);

    // Grass on the meadow, reeds at the water.
    for (let i = 0; i < 900 * thin; i += 1) {
      const t = Math.random();
      const x = random(-half + .05, half - .05);
      if (Math.abs(x - roadAt(t)) < .72) continue;
      kit.clump(x, top + t * depth, random(.05, .12), [0x86ad45, 0x9dbb52, 0x6f9a3a]);
    }
    for (let i = 0; i < 150 * thin; i += 1) {
      const side = i % 2 ? 1 : -1;
      kit.clump(side * (half + (i % 4 < 2 ? random(.22, .34) : random(1.35, 1.62))), random(top, front), random(.24, .42), [0x6f8f3a, 0x8aa84a, 0xa59a4e]);
    }
    for (let i = 0; i < 500 * thin; i += 1) kit.clump((i % 2 ? 1 : -1) * (half + random(1.6, 3.6)), random(top - 2, front), random(.08, .18), [0x527a33, 0x6b9040]);
    kit.grow();
    for (let i = 0; i < 70; i += 1) {
      const t = Math.random();
      const x = random(-half + .2, half - .2);
      if (Math.abs(x - roadAt(t)) < .8) continue;
      kit.bloom(x, top + t * depth, any([0xf6efd8, 0xf2c94c, 0xe88aa0]));
    }

    // Timber cottages with thatch, and trees between and behind them.
    const plaster = kit.lit(0xe2d3ae);
    const beam = kit.lit(0x5a3c22);
    const glass = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    for (const side of [-1, 1]) {
      for (let z = top + 1.1; z < front - .4; z += 2.3) {
        const x = side * (half + 2.25);
        kit.place(new THREE.BoxGeometry(.9, .62, 1), plaster, x, .31, z);
        for (const dz of [-.5, 0, .5]) for (const dx of [-.46, .46]) kit.place(new THREE.BoxGeometry(.05, .64, .06), beam, x + dx, .32, z + dz);
        const roof = kit.place(new THREE.ConeGeometry(.86, .62, 4), kit.lit(any([0xb08a45, 0xa0523a, 0x8f7438])), x, .93, z);
        roof.rotation.y = Math.PI / 4;
        roof.scale.z = 1.12;
        kit.place(new THREE.BoxGeometry(.02, .18, .18), glass, x - side * .462, .36, z + .24);
        kit.place(new THREE.BoxGeometry(.02, .36, .2), beam, x - side * .462, .18, z - .22);
      }
      for (let z = top - .2; z < front + .5; z += random(1.1, 1.6)) {
        kit.tree(side * (half + random(3.2, 4.4)), z, random(.8, 1.2), [0x4d7a2c, 0x689338, 0x83a84a]);
        if (Math.random() < .5) kit.tree(side * (half + random(1.8, 2.1)), z + .9, random(.45, .6), [0x5c8a34, 0x77a044, 0x97b85a]);
      }
    }
    for (let x = -half - 1.6; x <= half + 1.6; x += .9) {
      if (Math.abs(x) > 1.4) kit.tree(x, top - random(2.1, 2.7), random(.8, 1.1), [0x3f6f2a, 0x578538, 0x74a048]);
      kit.tree(x + .3, top - random(3.8, 4.8), random(1, 1.4), [0x35602a, 0x4a7632, 0x618a3e]);
    }
    kit.leaf();
    this.addMotes(group, half, top, front, 0xffffff);
  }

  // Nottingham: a cobbled ward inside high walls, round towers, the keep's gate, banners and braziers.
  growCastle(group, half, top, front) {
    const kit = sceneryKit(group);
    const { item, any } = kit;
    const depth = front - top;
    const paving = earthLook(cobbleFloor(true));
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(9, depth + 9), paving);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(side * (half + 4.5), .013, (front + top) / 2 - 3);
      strip.receiveShadow = true;
      group.add(strip);
    }
    const grays = [0x9d99a3, 0x8a8691, 0xaca8b0, 0x77737f];
    const blocks = [];
    // A wall of courses from one point to another, with merlons on it.
    const wall = (x0, z0, x1, z1, rows) => {
      const long = Math.hypot(x1 - x0, z1 - z0);
      const turn = -Math.atan2(z1 - z0, x1 - x0);
      const at = far => [x0 + (x1 - x0) * far / long, z0 + (z1 - z0) * far / long];
      for (let row = 0; row < rows; row += 1) {
        for (let far = row % 2 ? .17 : 0; far < long; far += .36) {
          const [x, z] = at(far);
          blocks.push(item(x, .09 + row * .18, z, .34, .165, .34, any(grays), 0, turn + random(-.02, .02)));
        }
      }
      for (let far = .2; far < long; far += .66) {
        const [x, z] = at(far);
        blocks.push(item(x, .09 + rows * .18 + .04, z, .3, .24, .38, any(grays), 0, turn));
      }
    };
    for (const side of [-1, 1]) wall(side * (half + .22), top - .1, side * (half + .22), front - .15, 4);
    for (const side of [-1, 1]) wall(side * (half + .22), top - .2, side * 1.15, top - .2, 6);

    const stoneLook = kit.lit(0x96929c);
    const roofLook = kit.lit(0x4a2f63);
    const red = kit.lit(0xb3261e);
    const gold = kit.lit(0xe8b93c);
    const iron = kit.lit(0x2d2a30);
    const dark = new THREE.MeshBasicMaterial({ color: 0x120c10 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    const tower = (x, z, radius, height) => {
      kit.place(new THREE.CylinderGeometry(radius, radius * 1.12, height, 12), stoneLook, x, height / 2, z);
      for (let y = .28; y < height; y += .34) kit.place(new THREE.TorusGeometry(radius * (1.1 - y / height * .1), .016, 4, 16), iron, x, y, z).rotation.x = Math.PI / 2;
      kit.place(new THREE.CylinderGeometry(radius * 1.18, radius * 1.18, .14, 12), stoneLook, x, height + .05, z);
      kit.place(new THREE.ConeGeometry(radius * 1.28, radius * 1.9, 12), roofLook, x, height + .12 + radius * .95, z);
      kit.place(new THREE.SphereGeometry(.06, 8, 6), gold, x, height + .14 + radius * 1.9, z);
      kit.place(new THREE.BoxGeometry(.12, .24, .05), glow, x, height * .68, z + radius * 1.04);
    };
    for (const side of [-1, 1]) {
      for (let z = top + .1; z < front - .6; z += 2.5) tower(side * (half + 1.05), z, .45, 1.8);
      for (let z = top - .5; z < front; z += 2.1) tower(side * (half + 3.3), z, .62, random(2, 2.8));
    }
    // The gate of the keep, where the road comes from.
    for (const side of [-1, 1]) tower(side * 1.2, top - .35, .42, 1.9);
    kit.place(new THREE.BoxGeometry(1.7, .5, .4), stoneLook, 0, 1.45, top - .4);
    for (let x = -.7; x <= .71; x += .35) blocks.push(item(x, 1.8, top - .4, .22, .2, .42, any(grays), 0, 0));
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.2), dark);
    mouth.position.set(0, .6, top - .5);
    group.add(mouth);
    for (let x = -.6; x <= .61; x += .24) kit.place(new THREE.BoxGeometry(.035, .36, .035), iron, x, 1.04, top - .38);
    // The keep stands behind it.
    kit.place(new THREE.BoxGeometry(3.6, 2.4, 1.2), stoneLook, 0, 1.2, top - 2.4);
    for (const side of [-1, 1]) tower(side * 2.1, top - 2.2, .6, 3);
    for (const x of [-1.1, 0, 1.1]) kit.place(new THREE.BoxGeometry(.2, .42, .05), glow, x, 1.7, top - 1.78);
    kit.scatter(hewnBlock(), kit.lit(0xffffff), blocks);

    // The Sheriff's colours along the walls, and braziers between them.
    for (const side of [-1, 1]) {
      for (let z = top + 1.3; z < front - .5; z += 2.5) {
        kit.place(new THREE.BoxGeometry(.04, .58, .42), red, side * (half + .02), .48, z);
        kit.place(new THREE.BoxGeometry(.05, .14, .14), gold, side * (half - .005), .52, z);
        kit.place(new THREE.BoxGeometry(.07, .05, .5), iron, side * (half + .02), .8, z);
      }
      for (let z = top + .7; z < front - .4; z += 2.5) {
        const x = side * (half + .1);
        kit.place(new THREE.CylinderGeometry(.11, .06, .14, 8), iron, x, 1.0, z);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(.08, .22, 8), glow);
        flame.position.set(x, 1.16, z);
        group.add(flame);
        this.flames.push({ mesh: flame, phase: random(0, 6) });
        const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), this.firelight ??= new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xff8a2a, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false }));
        halo.rotation.x = -Math.PI / 2;
        halo.position.set(side * (half - .35), .03, z);
        group.add(halo);
      }
    }
    // Rubble from the siege, off the road, and weeds between the stones.
    const rubble = [];
    for (let i = 0; i < 90; i += 1) {
      const side = i % 2 ? 1 : -1;
      const size = random(.03, i % 9 ? .08 : .15);
      rubble.push(item(side * (half - random(.08, .5)), size * .4, random(top + .2, front - .2), size, size * .7, size, any(grays)));
    }
    kit.scatter(roughStone(0), kit.lit(0xffffff), rubble);
    for (let i = 0; i < 160 * kit.thin; i += 1) {
      const x = random(-half + .05, half - .05);
      if (Math.abs(x) < .8) continue;
      kit.clump(x, random(top, front), random(.03, .07), [0x6d7a46, 0x85844f]);
    }
    kit.grow();
    this.addMotes(group, half, top, front, 0xffa040);
  }

  // Motes drifting up through the air: pollen, spray or embers.
  addMotes(group, half, top, front, color) {
    const motes = new Float32Array(70 * 3);
    for (let i = 0; i < 70; i += 1) motes.set([random(-half - .4, half + .4), random(0, 3), random(top, front)], i * 3);
    const cloud = new THREE.BufferGeometry();
    cloud.setAttribute("position", new THREE.BufferAttribute(motes, 3));
    this.embers = new THREE.Points(cloud, new THREE.PointsMaterial({ color, size: .05, transparent: true, opacity: .75, depthWrite: false }));
    group.add(this.embers);
  }

  // Sherwood's own field: lit stone and bark, thousands of blades of grass and full trees that throw shadows.
  growForest(group, half, top, front) {
    const depth = front - top;
    const lit = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
    // A phone grows fewer blades and leaves.
    const thin = matchMedia("(pointer: coarse)").matches ? .5 : 1;
    const place = (geometry, material, x, y, z) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    // Many of one shape, each with its own place, size, turn and shade.
    const scatter = (geometry, material, items, shadows = true) => {
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      const matrix = new THREE.Matrix4();
      const turn = new THREE.Quaternion();
      const color = new THREE.Color();
      items.forEach(({ at, size, spin, shade }, index) => {
        matrix.compose(at, turn.setFromEuler(spin), size);
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, color.set(shade));
      });
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const any = list => list[Math.floor(Math.random() * list.length)];
    const item = (x, y, z, sx, sy, sz, shade, rx = 0, ry = random(0, 6), rz = 0) =>
      ({ at: new THREE.Vector3(x, y, z), size: new THREE.Vector3(sx, sy, sz), spin: new THREE.Euler(rx, ry, rz), shade });

    // The land around the field.
    const land = earthLook(mossFloor());
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(9, depth + 9), land);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(side * (half + 4.5), .013, (front + top) / 2 - 3);
      strip.receiveShadow = true;
      group.add(strip);
    }

    // The edges the arrows bounce off: rough boulders and fallen logs.
    const stones = [];
    const mosses = [];
    const boulder = (x, z, size) => {
      const tall = random(.55, .85);
      stones.push(item(x, size * tall * .7, z, size, size * tall, size * random(.8, 1.2), any([0x8d887b, 0x777367, 0x9b9585, 0x6c6a61])));
      if (Math.random() < .55) mosses.push(item(x + random(-.05, .05), size * tall * 1.45, z, size * .6, size * .22, size * .6, any([0x55792f, 0x6b8f3a, 0x48682a])));
    };
    const bark = lit(0x5a3c22);
    const heart = lit(0xb58a58);
    for (const side of [-1, 1]) {
      let z = top + .25;
      for (let i = 0; z < front - .25; i += 1) {
        if (i % 5 === 3) {
          const log = place(new THREE.CylinderGeometry(.13, .17, 1.15, 11, 3), bark, side * (half + .16), .15, z + .48);
          log.rotation.set(Math.PI / 2, 0, random(-.1, .1));
          for (const end of [-1, 1]) place(new THREE.CylinderGeometry(.12, .12, .03, 11), heart, side * (half + .16), .15, z + .48 + end * .58).rotation.x = Math.PI / 2;
          z += 1.25;
        } else {
          boulder(side * (half + random(.08, .24)), z, random(.18, .34));
          if (Math.random() < .6) boulder(side * (half + random(-.02, .12)), z + .22, random(.07, .13));
          z += random(.4, .55);
        }
      }
    }
    for (let x = -half; x <= half; x += .42) {
      if (Math.abs(x) < 1.05) continue;
      boulder(x + random(-.1, .1), top - .12, random(.18, .36));
    }
    for (const side of [-1, 1]) {
      place(new THREE.CylinderGeometry(.1, .15, 1.1, 9), bark, side, .55, top - .15);
      place(new THREE.ConeGeometry(.16, .2, 9), heart, side, 1.2, top - .15);
    }
    // Pebbles trodden into the road.
    for (let i = 0; i < 260; i += 1) {
      const t = Math.random();
      const size = random(.014, .045);
      stones.push(item(roadAt(t) + random(-.55, .55), .018, top + t * depth, size, size * .6, size, any([0x8b8371, 0xa69a80, 0x6f6756])));
    }
    scatter(roughStone(1), lit(0xffffff), stones);
    scatter(roughStone(1), lit(0xffffff), mosses, false);

    // Grass: short over the meadow, tall against the edges, none on the road.
    const blades = [];
    const clump = (x, z, tall, shades) => {
      const shade = any(shades);
      for (let blade = 0; blade < 5; blade += 1) {
        const height = tall * random(.6, 1.25);
        blades.push(item(x + random(-.06, .06), height * .5, z + random(-.06, .06), 1, height, 1, shade, random(-.4, .4), random(0, 6), random(-.4, .4)));
      }
    };
    for (let i = 0; i < 1500 * thin && blades.length < 4200 * thin; i += 1) {
      const t = Math.random();
      const x = random(-half + .05, half - .05);
      if (Math.abs(x - roadAt(t)) < .72) continue;
      clump(x, top + t * depth, Math.abs(x) > half - .6 ? random(.14, .24) : random(.05, .11), [0x6f9c3c, 0x87ad48, 0x5a8533, 0x9bb754]);
    }
    for (let i = 0; i < 900 * thin; i += 1) {
      const side = i % 2 ? 1 : -1;
      clump(side * (half + random(.35, 2.4)), random(top - 1, front), random(.12, .26), [0x4c7530, 0x618a39, 0x3c6127]);
    }
    scatter(new THREE.ConeGeometry(.018, 1, 3), lit(0xffffff), blades, false);
    const blooms = [];
    for (let i = 0; i < 60; i += 1) {
      const t = Math.random();
      const x = random(-half + .2, half - .2);
      if (Math.abs(x - roadAt(t)) < .8) continue;
      blooms.push(item(x, .09, top + t * depth, .032, .022, .032, any([0xf6efd8, 0xf2c94c, 0xd9634c, 0xc9b4f0])));
    }
    scatter(new THREE.IcosahedronGeometry(1, 0), lit(0xffffff), blooms, false);

    // Trees and bushes made of many leaf clumps, so the light breaks over them.
    const trunks = [];
    const leaves = [];
    const greens = [[0x2e5c28, 0x3c7030, 0x4a8236], [0x365f24, 0x4d7a2c, 0x689338], [0x23502c, 0x2f6336, 0x3f7a40]];
    const crown = (x, y, z, reach, count, tones) => {
      for (let i = 0; i < count; i += 1) {
        const u = random(-1, 1);
        const angle = random(0, Math.PI * 2);
        const ring = Math.sqrt(1 - u * u) * reach * random(.55, 1);
        const size = reach * random(.28, .46);
        // Higher leaves catch more sun.
        leaves.push(item(x + Math.cos(angle) * ring, y + u * reach * .8, z + Math.sin(angle) * ring, size, size * .8, size, tones[u > .35 ? 2 : u > -.3 ? 1 : 0], random(0, 3), random(0, 6), random(0, 3)));
      }
    };
    const tree = (x, z, size) => {
      const tones = any(greens);
      trunks.push(item(x, size * .55, z, size, size * 1.1, size, 0x553a22));
      crown(x, size * 1.45, z, size * .72, Math.round(34 * (.4 + thin * .6)), tones);
      crown(x + random(-.25, .25), size * 2, z + random(-.25, .25), size * .45, 14, tones);
    };
    for (const side of [-1, 1]) {
      for (let z = top - .3; z < front + .6; z += random(.85, 1.2)) {
        tree(side * (half + random(1.05, 1.6)), z, random(.72, .98));
        tree(side * (half + random(2.5, 4.2)), z + .5, random(.9, 1.4));
        crown(side * (half + random(.55, .75)), .2, z + random(.2, .7), random(.22, .34), 12, any(greens));
      }
    }
    for (let x = -half - 1.6; x <= half + 1.6; x += .85) {
      if (Math.abs(x) > 1) tree(x, top - random(1, 1.5), random(.8, 1.1));
      tree(x + .3, top - random(2.6, 3.6), random(1, 1.5));
    }
    scatter(new THREE.CylinderGeometry(.09, .15, 1, 8), lit(0xffffff), trunks);
    scatter(roughStone(0), lit(0xffffff), leaves);

    // Sunlight falling through the leaves.
    const pool = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffe9a8, transparent: true, opacity: .14, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const [x, t, size] of [[-1.8, .16, 2.3], [1.4, .38, 1.9], [-.6, .62, 2.6], [2.2, .8, 1.7]]) {
      const light = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 1.35), pool);
      light.rotation.set(-Math.PI / 2, 0, -.5);
      light.position.set(x, .03, top + t * depth);
      group.add(light);
    }
    const motes = new Float32Array(70 * 3);
    for (let i = 0; i < 70; i += 1) motes.set([random(-half - .4, half + .4), random(0, 3), random(top, front)], i * 3);
    const cloud = new THREE.BufferGeometry();
    cloud.setAttribute("position", new THREE.BufferAttribute(motes, 3));
    this.embers = new THREE.Points(cloud, new THREE.PointsMaterial({ color: 0xffefb0, size: .05, transparent: true, opacity: .75, depthWrite: false }));
    group.add(this.embers);
  }

  drawPlace(delta) {
    if (reducedMotion.matches) return;
    if (this.waterMap) this.waterMap.offset.y += delta / 5200;
    for (const flame of this.flames ?? []) {
      const lick = Math.sin(this.clock / 90 + flame.phase) * .18 + Math.sin(this.clock / 47 + flame.phase * 2) * .1;
      flame.mesh.scale.set(1 - lick * .5, 1 + lick, 1 - lick * .5);
    }
    if (!this.embers) return;
    const points = this.embers.geometry.attributes.position;
    for (let i = 0; i < points.count; i += 1) {
      const y = points.getY(i) + delta / 1600;
      points.setY(i, y > 3 ? 0 : y);
      points.setX(i, points.getX(i) + Math.sin(this.clock / 700 + i) * delta / 7000);
    }
    points.needsUpdate = true;
  }

  // Christmas on the wall: lights, snow on the merlons, two decked firs and falling flakes.
  decorate() {
    const scene = this.scene;
    const front = worldZ(game.GATE_Y);
    const width = game.WIDTH / 60;
    const snow = toon({ color: 0xf2f7fb });
    for (let x = -width / 2 + .25; x < width / 2; x += .58) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(.32, .05, .18), snow);
      cap.position.set(x, WALL_H + .56 + .2, front + .07);
      scene.add(cap);
    }
    const bulb = new THREE.SphereGeometry(.05, 8, 6);
    const colours = [0xff3b25, 0xffd35c, 0x4ac26b, 0x5cb8ff].map(color => new THREE.MeshBasicMaterial({ color }));
    let index = 0;
    for (let x = -width / 2 + .15; x < width / 2; x += .29) {
      const light = new THREE.Mesh(bulb, colours[index % colours.length]);
      light.position.set(x, WALL_H + .46 - (index % 2) * .06, front + .16);
      scene.add(light);
      index += 1;
    }
    const needles = toon({ color: 0x1f6b34 });
    const star = toon({ color: 0xffd35c, emissive: 0x6a4a00 });
    for (const side of [-1, 1]) {
      const tree = new THREE.Group();
      for (let tier = 0; tier < 3; tier += 1) {
        const cone = inked(new THREE.Mesh(new THREE.ConeGeometry(.55 - tier * .13, .62, 9), needles), .04);
        cone.position.y = .55 + tier * .36;
        tree.add(cone);
        for (let step = 0; step < 6; step += 1) {
          const angle = step / 6 * Math.PI * 2 + tier;
          const ball = new THREE.Mesh(bulb, colours[(step + tier) % colours.length]);
          ball.position.set(Math.sin(angle) * (.45 - tier * .11), .35 + tier * .36, Math.cos(angle) * (.45 - tier * .11));
          tree.add(ball);
        }
      }
      const top = inked(new THREE.Mesh(new THREE.OctahedronGeometry(.13), star), .02);
      top.position.y = 1.62;
      tree.add(top);
      tree.position.set(side * (width / 2 + .8), 0, front - 1.7);
      tree.scale.setScalar(1.3);
      scene.add(tree);
    }
    if (reducedMotion.matches) return;
    const flakes = new Float32Array(420 * 3);
    for (let i = 0; i < flakes.length; i += 3) flakes.set([random(-7, 7), random(0, 6), random(-12, 2)], i);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(flakes, 3));
    this.snowfall = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xffffff, size: .06, transparent: true, opacity: .9, depthWrite: false }));
    this.snowfall.frustumCulled = false;
    scene.add(this.snowfall);
  }

  drawSnow(delta) {
    if (!this.snowfall) return;
    const points = this.snowfall.geometry.attributes.position;
    for (let i = 0; i < points.count; i += 1) {
      let y = points.getY(i) - delta / 1400;
      if (y < 0) y += 6;
      points.setY(i, y);
      points.setX(i, points.getX(i) + Math.sin(this.clock / 900 + i) * delta / 9000);
    }
    points.needsUpdate = true;
  }

  // Santa's sleigh crosses the field now and then and drops a present on the wall. Walking into it
  // pays a few Silver Arrows. It reads the archer's place but never touches the rules or the score.
  makeSleigh() {
    const group = new THREE.Group();
    const look = (color, extra) => toon({ color, ...extra });
    const red = look(0xc92a20), deep = look(0x8f1a14), gold = look(0xf0bc3c, { emissive: 0x3a2600 }), white = look(0xfbf8f0);
    const fur = look(0x9a6234), cream = look(0xe8d2ac), dark = look(0x3b2616), skin = look(0xeab88c), black = look(0x1d1a1a), green = look(0x22703c);
    const nose = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
    const add = (geometry, material, x, y, z, parent = group, line = .022) => {
      const mesh = new THREE.Mesh(geometry, material);
      if (line) inked(mesh, line);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    const ball = r => new THREE.SphereGeometry(r, 16, 12);
    const pill = (r, length) => new THREE.CapsuleGeometry(r, length, 6, 14);
    const tube = (points, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 32, r, 8, false);

    // The body is one curved side profile, pushed out to a width.
    const side = new THREE.Shape();
    side.moveTo(-.55, .46);
    side.bezierCurveTo(-.4, .52, -.34, .2, -.16, .12);
    side.bezierCurveTo(.06, .02, .24, .06, .34, .24);
    side.bezierCurveTo(.4, .36, .52, .32, .5, .2);
    side.bezierCurveTo(.5, -.06, .34, -.16, .12, -.16);
    side.lineTo(-.34, -.16);
    side.bezierCurveTo(-.6, -.14, -.66, .26, -.55, .46);
    const body = new THREE.ExtrudeGeometry(side, { depth: .4, curveSegments: 20, bevelEnabled: true, bevelSize: .025, bevelThickness: .03, bevelSegments: 3 });
    body.translate(0, 0, -.2);
    add(body, red, 0, 0, 0);
    for (const z of [-.235, .235]) {
      add(tube([[-.55, .47, z], [-.36, .34, z], [-.16, .13, z], [.14, .07, z], [.34, .25, z], [.46, .33, z]], .022), gold, 0, 0, 0, group, 0);
      add(tube([[-.62, -.3, z], [-.2, -.34, z], [.3, -.34, z], [.6, -.28, z], [.68, -.12, z], [.57, -.07, z]], .026), gold, 0, 0, 0, group, .012);
      for (const x of [-.3, .24]) add(tube([[x, -.33, z], [x + .04, -.15, z * .85]], .018), gold, 0, 0, 0, group, 0);
    }
    // The sack and the presents peeking out of it.
    add(ball(.2), fur, -.36, .3, 0).scale.set(1, 1.15, 1);
    add(new THREE.BoxGeometry(.14, .14, .14), green, -.42, .53, .06).rotation.set(.3, .5, .25);
    add(new THREE.BoxGeometry(.12, .12, .12), gold, -.27, .51, -.07).rotation.set(-.2, .2, -.3);

    // Santa.
    const santa = new THREE.Group();
    santa.position.set(-.02, .2, 0);
    group.add(santa);
    add(ball(.19), red, 0, .1, 0, santa).scale.set(1, 1.12, 1);
    add(new THREE.TorusGeometry(.17, .028, 8, 24), black, 0, .07, 0, santa, 0).rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(.05, .06, .06), gold, .18, .07, 0, santa, 0);
    add(ball(.125), skin, .03, .39, 0, santa);
    for (const [x, y, z, r] of [[.11, .31, 0, .075], [.08, .33, .075, .06], [.08, .33, -.075, .06], [.11, .24, 0, .055]]) add(ball(r), white, x, y, z, santa, .012);
    add(ball(.026), look(0xe0705a), .165, .39, 0, santa, 0);
    for (const z of [-.045, .045]) add(ball(.017), black, .14, .43, z, santa, 0);
    add(new THREE.TorusGeometry(.115, .033, 8, 24), white, .02, .47, 0, santa, .01).rotation.x = Math.PI / 2;
    const cap = add(tube([[.02, .48, 0], [-.02, .62, 0], [-.11, .66, 0], [-.2, .59, 0]], .05), red, 0, 0, 0, santa);
    add(ball(.055), white, -.215, .57, 0, santa, .012);
    add(ball(.09), red, .02, .52, 0, santa, 0);
    const wave = new THREE.Group();
    wave.position.set(0, .22, .17);
    santa.add(wave);
    add(pill(.05, .16), red, 0, .1, .02, wave);
    add(ball(.055), black, 0, .24, .02, wave);
    add(pill(.048, .16), red, .14, .13, -.15, santa).rotation.z = -1.2;

    // Two reindeer, each with legs that gallop.
    const deer = [1.12, 1.95].map((x, index) => {
      const animal = new THREE.Group();
      animal.position.set(x, 0, 0);
      group.add(animal);
      add(pill(.13, .25), fur, 0, .02, 0, animal).rotation.z = Math.PI / 2;
      add(ball(.085), cream, .16, -.02, 0, animal, 0).scale.set(1, 1.2, 1.25);
      add(pill(.065, .16), fur, .24, .15, 0, animal).rotation.z = -.6;
      const head = new THREE.Group();
      head.position.set(.33, .28, 0);
      animal.add(head);
      add(ball(.095), fur, 0, 0, 0, head);
      add(pill(.052, .07), cream, .09, -.035, 0, head).rotation.z = Math.PI / 2 - .2;
      add(ball(index ? .042 : .032), index ? nose : dark, .17, -.05, 0, head, 0);
      for (const z of [-.06, .06]) {
        add(ball(.016), black, .06, .03, z * 1.05, head, 0);
        add(new THREE.ConeGeometry(.03, .09, 8), fur, -.04, .08, z * 1.6, head, .008).rotation.x = z * 9;
        add(tube([[0, .07, z], [-.04, .17, z * 1.6], [-.02, .27, z * 2.2]], .015), cream, 0, 0, 0, head, .006);
        add(tube([[-.035, .16, z * 1.55], [.05, .21, z * 2]], .012), cream, 0, 0, 0, head, 0);
      }
      add(ball(.04), white, -.25, .08, 0, animal, 0);
      add(new THREE.TorusGeometry(.085, .018, 8, 20), green, .24, .14, 0, animal, 0).rotation.set(Math.PI / 2, .6, 0);
      add(ball(.028), gold, .31, .08, 0, animal, 0);
      const legs = [[.15, .08], [.15, -.08], [-.15, .08], [-.15, -.08]].map(([lx, lz]) => {
        const leg = new THREE.Group();
        leg.position.set(lx, -.05, lz);
        animal.add(leg);
        add(pill(.03, .2), fur, 0, -.12, 0, leg, .012);
        add(ball(.036), dark, 0, -.25, 0, leg, 0);
        return leg;
      });
      return { animal, head, legs };
    });
    for (const z of [-.12, .12]) add(tube([[.42, .25, z], [.8, .05, z], [1.4, .1, z], [1.75, .06, z], [2.18, .2, z]], .011), dark, 0, 0, 0, group, 0);

    group.userData = { deer, santa, wave, cap };
    group.visible = false;
    this.scene.add(group);
    return group;
  }

  // Gallop, bob and a wave, so the flight looks alive.
  animateSleigh(time) {
    const { deer, santa, wave } = this.sleigh.userData;
    deer.forEach(({ animal, head, legs }, index) => {
      const beat = time / 110 - index * 1.4;
      animal.position.y = Math.sin(beat) * .07;
      animal.rotation.z = Math.cos(beat) * .09;
      head.rotation.z = -Math.cos(beat) * .14;
      legs.forEach((leg, i) => { leg.rotation.z = Math.sin(beat + (i < 2 ? 0 : Math.PI) + (i % 2) * .5) * .75; });
    });
    santa.rotation.z = Math.sin(time / 230) * .05;
    santa.position.y = .2 + Math.sin(time / 110) * .015;
    wave.rotation.x = .25 + Math.sin(time / 130) * .45;
    this.sleigh.rotation.z = Math.cos(time / 350) * .07;
  }

  makeGift() {
    const group = new THREE.Group();
    const paper = toon({ color: [0xc0261c, 0x1f7a3a, 0x2f6fd0][Math.floor(random(0, 3))] });
    const ribbon = toon({ color: 0xffd35c, emissive: 0x6a4a00 });
    group.add(inked(new THREE.Mesh(new THREE.BoxGeometry(.3, .26, .3), paper), .03));
    for (const [w, d] of [[.32, .08], [.08, .32]]) group.add(new THREE.Mesh(new THREE.BoxGeometry(w, .28, d), ribbon));
    const bow = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), ribbon);
    bow.position.y = .17;
    group.add(bow);
    this.scene.add(group);
    return group;
  }

  clearSleigh() {
    if (this.gift) this.scene.remove(this.gift.mesh);
    this.gift = null;
    this.flight = null;
    this.giftsLeft = 3;
    if (this.sleigh) this.sleigh.visible = false;
  }

  // A combo, a fallen boss or a lucky wave may bring him: three presents a run at most.
  callSanta(chance) {
    // Christmas is over, so Santa stays home. The snow remains for winter.
    if (!SANTA || this.flight || !(this.giftsLeft > 0) || !globalThis.VolleyFestive?.on || reducedMotion.matches || Math.random() >= chance) return;
    this.flight = {
      time: 0, dropped: false, x: random(60, game.WIDTH - 60), way: Math.random() < .5 ? 1 : -1,
      span: random(10500, 13500), height: random(1.5, 2.3), depth: random(200, 400), swerve: random(-.8, .8)
    };
    audio.play("bells");
  }

  drawSleigh(delta) {
    if (!SANTA || !globalThis.VolleyFestive?.on || reducedMotion.matches) return;
    if (!this.playing || this.game.phase !== "play") return;
    this.sleigh ??= this.makeSleigh();
    if (this.flight) {
      const flight = this.flight;
      flight.time += delta;
      const t = flight.time / flight.span;
      this.sleigh.visible = true;
      this.sleigh.position.set((-7.6 + t * 15) * flight.way, flight.height + Math.sin(flight.time / 420) * .3, worldZ(flight.depth) + Math.sin(t * Math.PI * 2) * flight.swerve);
      this.sleigh.rotation.y = flight.way > 0 ? 0 : Math.PI;
      if (!flight.dropped && (this.sleigh.position.x - worldX(flight.x)) * flight.way >= 0) {
        flight.dropped = true;
        this.giftsLeft -= 1;
        if (this.gift) this.scene.remove(this.gift.mesh);
        this.gift = { mesh: this.makeGift(), x: flight.x, y: 545, age: 0, from: this.sleigh.position.clone() };
      }
      this.animateSleigh(flight.time);
      // A trail of gold dust behind the runners.
      if (Math.random() < delta / 45) this.burst(this.sleigh.position.x - .7 * flight.way, this.sleigh.position.z, this.goldLook, 1, { power: .12, height: this.sleigh.position.y - .25, size: [.025, .055] });
      if (t >= 1) {
        this.flight = null;
        this.sleigh.visible = false;
      }
    }
    const gift = this.gift;
    if (!gift) return;
    gift.age += delta;
    const fall = Math.min(1, gift.age / 1600);
    const ground = new THREE.Vector3(worldX(gift.x), WALL_H + .2, worldZ(gift.y));
    gift.mesh.position.lerpVectors(gift.from, ground, fall);
    gift.mesh.rotation.y += delta / 700;
    gift.mesh.visible = gift.age < 11000 || Math.floor(gift.age / 150) % 2 === 0;
    const hero = this.game.hero;
    if (fall === 1 && Math.hypot(hero.x - gift.x, hero.y - gift.y) < 40) {
      const progress = readProgress();
      audio.play("present");
      progress.coins = Math.max(0, Number(progress.coins) || 0) + 25;
      writeProgress(progress);
      this.popup(gift.x, gift.y - 30, "+25 Silver Arrows", "#ffd35c");
      this.burst(ground.x, ground.z, this.goldLook, 24, { rise: true, height: .7, size: [.04, .09] });
    } else if (gift.age < 14000) return;
    this.scene.remove(gift.mesh);
    this.gift = null;
  }

  // The scenery of the chosen place. The Castle Wall needs none; the bridge adds a river and a plank lane.
  buildPlace(place) {
    if (this.placeGroup) this.scene.remove(this.placeGroup);
    this.placeGroup = null;
    for (const wall of this.fieldWalls ?? []) wall.visible = !["forest", "river", "castle"].includes(place);
    for (const part of this.backdrop ?? []) part.visible = !["forest", "river", "castle"].includes(place);
    this.flames = [];
    this.embers = null;
    this.waterMap = null;
    if (place === "frozen") return this.buildFrozen();
    if (place === "village") return this.buildVillage();
    if (["forest", "river", "castle"].includes(place)) return this.buildRealm(place);
    if (place !== "bridge") return;
    const group = new THREE.Group();
    const lane = game.PLACES.bridge.lane;
    const left = worldX(lane[0]);
    const right = worldX(lane[1]);
    const front = worldZ(game.GATE_Y);
    const top = worldZ(0);
    const water = new THREE.MeshBasicMaterial({ color: 0x3a74a6 });
    this.waterLook = water;
    for (const [from, to] of [[worldX(0), left], [right, worldX(game.WIDTH)]]) {
      const river = new THREE.Mesh(new THREE.PlaneGeometry(to - from, front - top), water);
      river.rotation.x = -Math.PI / 2;
      river.position.set((from + to) / 2, .03, (front + top) / 2);
      group.add(river);
    }
    const planks = toon({ color: 0x9a6a38 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(right - left, .08, front - top), planks);
    deck.position.set((left + right) / 2, .04, (front + top) / 2);
    deck.receiveShadow = true;
    group.add(deck);
    const seam = new THREE.MeshBasicMaterial({ color: 0x5a3818 });
    for (let z = top + .3; z < front; z += .3) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(right - left, .02), seam);
      line.rotation.x = -Math.PI / 2;
      line.position.set((left + right) / 2, .085, z);
      group.add(line);
    }
    const timber = toon({ color: 0x5a3a1c });
    for (const x of [left - .04, right + .04]) {
      const rail = inked(new THREE.Mesh(new THREE.BoxGeometry(.06, .06, front - top), timber), .02);
      rail.position.set(x, .38, (front + top) / 2);
      group.add(rail);
      for (let z = top + .25; z < front; z += 1) {
        const post = inked(new THREE.Mesh(new THREE.BoxGeometry(.08, .42, .08), timber), .02);
        post.position.set(x, .21, z);
        group.add(post);
      }
    }
    this.scene.add(group);
    this.placeGroup = group;
  }

  // Rings on the wall walk sit on the planks, not on the grass under them.
  ring(x, z, color, size) {
    super.ring(x, z, color, size);
    const last = this.rings.at(-1);
    if (last && z > worldZ(game.GATE_Y)) last.mesh.position.y = WALK + .03;
  }

  // ---------- Input: a stick under the finger, or the keyboard ----------
  bindInput() {
    const canvas = this.canvas;
    const stick = element("stick");
    const fixed = matchMedia("(pointer: coarse)").matches;
    stick.classList.toggle("fixed", fixed);
    // Where the finger is, as a push from the middle of the stick.
    const push = event => {
      let dx = event.clientX - this.stick.x;
      let dy = event.clientY - this.stick.y;
      const length = Math.hypot(dx, dy);
      if (length > 40) {
        dx *= 40 / length;
        dy *= 40 / length;
      }
      this.stick.dx = dx;
      this.stick.dy = dy;
      const reach = fixed ? 1.3 : 1;
      stick.firstElementChild.style.transform = `translate(${dx * reach}px, ${dy * reach}px)`;
    };
    canvas.addEventListener("pointerdown", event => {
      audio.unlock();
      if (!this.musicOn) {
        this.musicOn = true;
        audio.music(this.act);
      }
      // A mouse only aims; the keyboard moves.
      // With a bow drawn by hand the left button, or any finger away from the stick, holds the string.
      const onStick = !this.stick && event.clientX < innerWidth * .5 && event.clientY > innerHeight * .5;
      if (this.game?.bow && (event.pointerType === "mouse" ? event.button === 0 : !(fixed && onStick))) {
        canvas.setPointerCapture?.(event.pointerId);
        element("help").style.opacity = 0;
        this.grabBow(event);
        return;
      }
      if (event.pointerType === "mouse") return;
      canvas.setPointerCapture?.(event.pointerId);
      element("help").style.opacity = 0;
      const touch = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0, moved: false, at: performance.now() };
      if (!fixed) {
        this.stick = touch;
      } else if (!this.stick && event.clientX < innerWidth * .5 && event.clientY > innerHeight * .5) {
        const home = stick.getBoundingClientRect();
        this.stick = { ...touch, x: home.x + home.width / 2, y: home.y + home.height / 2, moved: true };
        push(event);
      } else this.tap = touch;
    });
    canvas.addEventListener("pointermove", event => {
      if (this.bow && event.pointerId === this.bow.id && !this.bow.mouse) {
        // Sideways drag turns the aim: 0.4 degrees to the pixel.
        this.bow.aim = Math.max(50, Math.min(1750, Math.round(this.bow.from - (event.clientX - this.bow.x) * 4)));
        return;
      }
      if (event.pointerType === "mouse") {
        this.cursor = this.groundPoint(event);
        return;
      }
      if (!this.stick || event.pointerId !== this.stick.id) return;
      // A floating stick shows only once the finger really drags; a short tap aims instead.
      if (!this.stick.moved && Math.hypot(event.clientX - this.stick.x, event.clientY - this.stick.y) > 12) {
        this.stick.moved = true;
        Object.assign(stick.style, { display: "block", left: `${this.stick.x}px`, top: `${this.stick.y}px` });
      }
      push(event);
    });
    const release = event => {
      if (this.bow?.id === event.pointerId) {
        this.bow = null;
        return;
      }
      const own = this.stick?.id === event.pointerId;
      const touch = own ? this.stick : this.tap?.id === event.pointerId ? this.tap : null;
      if (!touch) return;
      if (!touch.moved && performance.now() - touch.at < 350) {
        const point = this.groundPoint(event);
        if (point) {
          this.tapAim = this.aimTo(point);
          this.tapUntil = this.game.tick + TAP_AIM;
        }
      }
      if (!own) {
        this.tap = null;
        return;
      }
      this.stick = null;
      if (!fixed) stick.style.display = "none";
      stick.firstElementChild.style.transform = "";
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    addEventListener("keydown", event => {
      // While the keys are being set, presses belong to that sheet.
      if (element("keysSheet").classList.contains("open")) return;
      if (isDodge(event)) {
        this.dashHeld = true;
        this.dashQueued = true;
        event.preventDefault();
        return;
      }
      if (event.code === boundKeys.reload) {
        // Holding the key must not spend the one try of the next reload.
        if (!event.repeat) this.reloadQueued = true;
        event.preventDefault();
        return;
      }
      if (event.code === boundKeys.weapon) {
        this.fireHeld = true;
        this.fireQueued = true;
        event.preventDefault();
        return;
      }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "a", "d", "w", "s", "A", "D", "W", "S"].includes(event.key)) {
        this.keys.add(event.key.toLowerCase());
        event.preventDefault();
        element("help").style.opacity = 0;
        audio.unlock();
      }
    });
    addEventListener("keyup", event => {
      if (isDodge(event)) this.dashHeld = false;
      if (event.code === boundKeys.weapon) this.fireHeld = false;
      this.keys.delete(event.key.toLowerCase());
    });
    // The dodge button for touch screens.
    const dash = element("dashButton");
    dash.addEventListener("pointerdown", event => {
      event.preventDefault();
      event.stopPropagation();
      this.dashHeld = true;
      this.dashQueued = true;
    });
    for (const name of ["pointerup", "pointercancel", "pointerleave"]) dash.addEventListener(name, () => { this.dashHeld = false; });
    // Reload: the button by the dodge button, or the meter itself while it runs.
    for (const id of ["reloadButton", "reloadMeter"]) {
      element(id).addEventListener("pointerdown", event => {
        event.preventDefault();
        event.stopPropagation();
        this.reloadQueued = true;
      });
    }
    // The second-weapon button.
    const weapon = element("weaponButton");
    weapon.addEventListener("pointerdown", event => {
      event.preventDefault();
      event.stopPropagation();
      this.fireHeld = true;
      this.fireQueued = true;
    });
    for (const name of ["pointerup", "pointercancel", "pointerleave"]) weapon.addEventListener(name, () => { this.fireHeld = false; });
  }

  // Where a pointer meets the ground, in field pixels.
  groundPoint(event) {
    const box = this.canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, -(event.clientY - box.top) / box.height * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, this.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return hit ? { x: (hit.x + 3.5) * 60, y: (hit.z + 10) * 60 } : null;
  }

  // The aim towards a point, in tenths of a degree; points behind the archer aim along the wall.
  aimTo(point) {
    const hero = this.game.hero;
    const tenths = Math.round(Math.atan2(hero.y - point.y, point.x - hero.x) * 1800 / Math.PI);
    if (tenths < 0) return point.x > hero.x ? 50 : 1750;
    return Math.max(50, Math.min(1750, tenths));
  }

  // The start of a draw: a mouse points where it is, a finger starts on the nearest raider.
  grabBow(event) {
    const hero = this.game.hero;
    const mouse = event.pointerType === "mouse";
    if (mouse) this.cursor = this.groundPoint(event);
    let near = null;
    for (const enemy of this.game.enemies) {
      if (enemy.y > 0 && (!near || enemy.y > near.y)) near = enemy;
    }
    const from = near ? this.aimTo(near) : 900;
    this.bow = { id: event.pointerId, mouse, x: event.clientX, from, aim: from };
  }

  // The direction of the drawn bow, or -1 while the string is not held. A near miss leans onto the raider.
  bowAim() {
    if (!this.bow) return -1;
    let aim = this.bow.mouse ? (this.cursor ? this.aimTo(this.cursor) : 900) : this.bow.aim;
    let off = 40;
    for (const enemy of this.game.enemies) {
      if (enemy.y < 0) continue;
      const toward = this.aimTo(enemy);
      if (Math.abs(toward - aim) < off) {
        off = Math.abs(toward - aim);
        this.assisted = toward;
      }
    }
    return off < 40 ? this.assisted : aim;
  }

  aim() {
    if (this.game.bow) return this.bowAim();
    if (this.cursor) return this.aimTo(this.cursor);
    return this.tapAim !== null && this.game.tick < this.tapUntil ? this.tapAim : -1;
  }

  // The stick becomes a direction from -10 to 10 on each axis; a small push stands still.
  move() {
    let dx = 0;
    let dy = 0;
    if (this.stick && Math.hypot(this.stick.dx, this.stick.dy) > 8) {
      dx = this.stick.dx / 4;
      dy = this.stick.dy / 4;
    }
    const has = (...keys) => keys.some(key => this.keys.has(key));
    if (has("arrowleft", "a")) dx = -10;
    if (has("arrowright", "d")) dx = 10;
    if (has("arrowup", "w")) dy = -10;
    if (has("arrowdown", "s")) dy = 10;
    if (this.stick && !this.stick.moved) dx = dy = 0;
    // A tap shorter than one tick still counts.
    const dash = this.dashHeld || this.dashQueued ? 1 : 0;
    this.dashQueued = false;
    const fire = this.fireHeld || this.fireQueued ? 1 : 0;
    this.fireQueued = false;
    const reload = this.reloadQueued ? 1 : 0;
    this.reloadQueued = false;
    return [dx, dy, this.aim(), dash, fire, reload];
  }

  // ---------- A run ----------
  // A new practice run, or a saved one (from the server) when a state is given.
  newRun(saved) {
    this.reset();
    for (const view of this.enemyViews.values()) this.scene.remove(view.group);
    for (const item of this.dying) this.scene.remove(item.view.group);
    for (const mesh of this.boltViews.values()) this.scene.remove(mesh);
    this.enemyViews.clear();
    this.dying = [];
    this.boltViews.clear();
    this.clearSleigh();
    // A guest's daily run uses the seed in the address; practice gets a new one each time.
    const seed = new URLSearchParams(location.search).get("seed");
    const date = /^daily-(\d{4}-\d{2}-\d{2})$/.exec(seed ?? "")?.[1];
    // Guests play today's daily rule unranked. Practice uses the talents bought in the lobby.
    const stage = campaignStage();
    this.game = saved ? structuredClone(saved) : date
      ? game.createGame(`guest-${seed}`, { rule: game.dailyRuleFor(date), opening: true })
      : stage ? game.createGame(`campaign-${stage}-${Date.now()}`, { talents: readProgress().realTalents ?? {}, stage, opening: true })
        : game.createGame(`run-${Date.now()}`, { talents: readProgress().realTalents ?? {}, endless: true, place: chosenPlace(), opening: true });
    // A campaign level looks like its realm, a tournament like the arena of the day; neither changes the rules.
    this.buildPlace(this.game.scenery ?? globalThis.SherwoodStory?.realmOf(this.game.stage)?.scenery ?? this.game.place ?? "wall");
    const query = new URLSearchParams(location.search);
    if (!["daily", "room"].includes(query.get("mode")) && !query.get("seed")) {
      element("tag").textContent = this.game.stage
        ? `CAMPAIGN ${this.game.stage} · ${globalThis.SherwoodStory.titleOf(this.game.stage).toUpperCase()}`
        : `ENDLESS · ${game.PLACES[this.game.place ?? "wall"].name.toUpperCase()}`;
    }
    this.coinsPaid = 0;
    this.wornLooks = globalThis.VolleyCosmetics.colors(readProgress());
    this.dress(this.wornLooks);
    this.tapAim = null;
    this.bow = null;
    bowRun = Boolean(this.game.bow);
    element("help").textContent = helpText();
    this.showChain(0, 1);
    this.runKey = `run-${Date.now()}`;
    this.pendingTicks = 0;
    this.freeze = 0;
    this.slowTime = 0;
    this.act = this.actFor(this.game.wave);
    this.actNow = this.act;
    this.actFrom = this.act;
    this.actBlend = 1;
    this.paintAct(this.act, 1);
    this.playing = true;
    element("overSheet").classList.remove("open");
    element("levelSheet").classList.remove("open");
    for (const view of this.markViews.values()) this.scene.remove(view.group);
    this.markViews.clear();
    for (const mesh of this.landViews.values()) this.scene.remove(mesh);
    this.landViews.clear();
    for (const view of this.zoneViews.values()) this.scene.remove(view.group);
    this.zoneViews.clear();
    for (const group of this.trapViews.values()) this.scene.remove(group);
    this.trapViews.clear();
    for (const view of this.fieldViews?.values() ?? []) this.scene.remove(view);
    this.fieldViews?.clear();
    for (const gone of this.leaving ?? []) this.scene.remove(gone.view);
    for (const rock of this.rocks ?? []) this.scene.remove(rock.mesh);
    for (const ladder of this.ladders ?? []) this.scene.remove(ladder);
    for (const cut of this.arcs ?? []) this.scene.remove(cut.mesh);
    this.arcs = [];
    this.leaving = [];
    this.rocks = [];
    this.ladders = [];
    for (const beam of this.beams) this.scene.remove(beam.mesh);
    this.beams = [];
    for (const { engine, bolt } of this.engines ?? []) this.scene.remove(engine, bolt);
    this.engines = [];
    this.drawHud();
    if (this.musicOn) audio.music(this.act);
    // What is special about this run.
    const rule = game.ruleInfo(this.game.rule);
    const level = game.LEVELS[this.game.stage - 1];
    if (level) this.announce(`LEVEL ${this.game.stage}: ${globalThis.SherwoodStory.titleOf(this.game.stage).toUpperCase()}
${level.tip}`, 300, { size: 18, color: "#ffd35c", delay: 300 });
    else if (rule) this.announce(`${rule.name.toUpperCase()}
${rule.text}`, 300, { size: 20, color: "#ffd35c", delay: 300 });
    if (this.game.phase === "level") this.showPerks();
  }

  // Pick the fallen run up again, with half the hearts and half the gate.
  continueRun() {
    if (!game.revive(this.game)) return;
    element("overSheet").classList.remove("open");
    this.playing = true;
    this.fall = 0;
    this.dashHeld = this.fireHeld = false;
    if (this.musicOn) audio.music(this.act);
    this.announce("BACK ON THE WALL!", 330, { size: 24, color: "#ffd35c" });
    this.drawHud();
  }

  // Practice runs pay coins for talents, and Endless keeps a personal record.
  bank() {
    const { score, wave, waveLimit } = this.game;
    // A continued run is paid only for what it earned since the last fall.
    const total = game.coinsFor(this.game);
    const coins = total - this.coinsPaid;
    this.coinsPaid = total;
    const progress = readProgress();
    progress.coins = Math.max(0, Number(progress.coins) || 0) + coins;
    let best = "";
    // Campaign: keep the best stars, and pay a bonus for a first win and for each new star.
    const stars = game.stars(this.game);
    if (stars) {
      const before = progress.stars?.[this.game.stage] || 0;
      const bonus = (before ? 0 : 100) + 50 * Math.max(0, stars - before);
      progress.stars = { ...progress.stars, [this.game.stage]: Math.max(before, stars) };
      progress.coins += bonus;
      best = bonus ? ` · level bonus +${bonus}` : "";
    }
    if (waveLimit === 0) {
      const record = progress.endless ?? { wave: 0, score: 0 };
      if (wave > record.wave || score > record.score) best = " · NEW BEST!";
      progress.endless = { ...record, wave: Math.max(record.wave, wave), score: Math.max(record.score, score) };
      if (!best) best = ` · best: wave ${progress.endless.wave}, ${progress.endless.score.toLocaleString("en-US")}`;
    }
    writeProgress(progress);
    return { coins, best };
  }

  // A continued or resumed run replaces its own line.
  record() {
    const { stage, waveLimit, score, wave, kills } = this.game;
    const kind = mode !== "practice" ? mode : new URLSearchParams(location.search).get("seed") ? "practice" : stage ? "campaign" : waveLimit === 0 ? "endless" : "practice";
    remember({ id: online.runId ?? this.runKey, mode: kind, stage, score, wave, kills, playedAt: new Date().toISOString() });
  }

  // ---------- Events from the rules ----------
  play(event) {
    const handler = this[`event_${event.type.replace("-", "_")}`];
    if (handler) handler.call(this, event);
  }

  event_dash() {
    const hero = this.game.hero;
    this.burst(worldX(hero.x), worldZ(hero.y), this.steelLook, 6, { power: .5, height: .2, size: [.03, .07] });
    audio.play("deal");
  }

  // The second weapon.
  event_weapon({ id, x, y, angle }) {
    const item = game.PERKS.find(entry => entry.id === id);
    this.announce(item.name.toUpperCase() + "!", 420, { size: 22, color: "#ffb347" });
    this.flashScreen("#ffb347", .18, 260);
    this.shakeBy(.35);
    audio.play("clear");
    if (id === "ballista") {
      this.fireBallista(x, y, angle);
    } else if (id === "oil") {
      for (let step = 0; step < 7; step += 1) this.burst(worldX(game.WIDTH * (step + .5) / 7), worldZ(game.GATE_Y), this.steelLook, 4, { power: .5, height: .7, size: [.05, .1] });
      this.ring(worldX(x), worldZ(y), 0xff8a2a, 3);
    } else {
      this.ring(worldX(x), worldZ(y), 0xff6a3d, 2.6);
    }
  }

  event_pulse({ x, y, r }) {
    this.ring(worldX(x), worldZ(y), 0xff8a2a, r / 60 * 1.7);
    this.burst(worldX(x), worldZ(y), this.sparkLook, 5, { power: .7, height: .5, size: [.03, .07] });
  }

  event_combo({ id }) {
    this.callSanta(.8);
    const item = game.COMBOS.find(entry => entry.id === id);
    this.announce(`COMBO!
${item.name.toUpperCase()}`, 360, { size: 26, color: "#ffd35c", delay: 500 });
    this.flashScreen("#ffe6b0", .3, 500);
    audio.play("clear");
  }

  event_storm() {
    const hero = this.game.hero;
    this.ring(worldX(hero.x), worldZ(hero.y), 0xffd35c, 1.2);
  }

  event_charge({ enemy }) {
    const view = this.enemyViews.get(enemy.id);
    if (view) view.punch = 1;
    audio.play("blocked");
  }

  // Below half health a boss changes his attacks, and says so.
  event_boss_phase({ enemy }) {
    const x = worldX(enemy.x);
    const z = worldZ(enemy.y);
    this.announce(`${PHASE_CRY[enemy.variant] ?? "THE BOSS IS ENRAGED"}!`, 250, { size: 22, color: "#ff9a83" });
    this.ring(x, z, 0xff3b25, 3);
    this.burst(x, z, this.flameLook, 30, { rise: true, height: .5, size: [.07, .16] });
    this.flashScreen("#ff3b25", .2, 500);
    this.shakeBy(.4);
    audio.play("boss");
  }

  // Sir Guy jumps: smoke where he was, and his figure lands at once where the rules put him.
  event_leap({ enemy, x, y }) {
    this.burst(worldX(x), worldZ(y), this.dustLook ??= toon({ color: 0xcbb58a }), 22, { power: 1, height: .5, size: [.08, .18] });
    const view = this.enemyViews.get(enemy.id);
    if (!view) return;
    view.group.position.set(worldX(enemy.x), lift(enemy.y), worldZ(enemy.y));
    view.enter = .45;
    audio.play("deal");
  }

  // A shadow of Sir Guy is gone.
  event_fade({ enemy }) {
    const view = this.enemyViews.get(enemy.id);
    if (!view) return;
    this.burst(worldX(enemy.x), worldZ(enemy.y), view.cloth, 18, { rise: true, height: .5, size: [.06, .14] });
    this.scene.remove(view.group);
    this.enemyViews.delete(enemy.id);
  }

  event_open({ enemy }) {
    this.popup(enemy.x, enemy.y - 30, "OPEN!", "#8dffc4");
  }

  event_trap({ x, y }) {
    this.burst(worldX(x), worldZ(y), this.steelLook, 8, { power: .7 });
  }

  event_slam({ enemy }) {
    this.ring(worldX(enemy.x), worldZ(enemy.y), 0xff6a3d, 2.4);
    this.shakeBy(.35);
    audio.play("explode");
  }

  event_impact({ x, y, radius }) {
    this.ring(worldX(x), worldZ(y), 0xff6a3d, radius / 60 * 1.6);
    this.burst(worldX(x), worldZ(y), this.steelLook, 6, { power: .8 });
    this.shakeBy(.12);
    audio.play("explode");
  }

  event_heal_hero() {
    this.popup(this.game.hero.x, this.game.hero.y - 30, "+2 ♥", "#8dffc4");
    audio.play("heal");
  }

  event_reload() {
    audio.play("deal");
  }

  event_reloaded() {
    audio.play("click");
  }

  event_perfect() {
    audio.play("pickup");
    const hero = this.game.hero;
    this.burst(worldX(hero.x), worldZ(hero.y), this.steelLook, 8, { power: .5, height: .6, size: [.03, .07] });
    this.announce("PERFECT RELOAD!", 400, { size: 22, color: "#ffd35c" });
  }

  event_fumble() {
    audio.play("blocked");
  }

  event_shoot({ drawn, perfect }) {
    this.recoil = 1;
    if (drawn === undefined || !this.game.bow) {
      audio.play("launch");
      return;
    }
    audio.play("twang", drawn);
    if (!drawn) return;
    const hero = this.game.hero;
    this.shakeBy(perfect ? .2 : .12);
    this.ring(worldX(hero.x), worldZ(hero.y), perfect ? 0xffd35c : 0xffffff, perfect ? 1.3 : .9);
    if (perfect) {
      audio.play("bullseye");
      this.popup(hero.x, hero.y - 30, "PERFECT", "#ffd35c");
    }
  }

  event_draw() {
    audio.play("creak");
  }

  event_full_draw() {
    audio.play("ready");
  }

  // A hit that counts: the world stops for a blink.
  strike(enemy, color, size) {
    this.freeze = Math.max(this.freeze, reducedMotion.matches ? 0 : 55);
    this.shakeBy(.18);
    this.ring(worldX(enemy.x), worldZ(enemy.y), color, size);
    this.burst(worldX(enemy.x), worldZ(enemy.y), this.sparkLook, 10, { power: 1.1, height: .5, size: [.04, .09] });
    audio.play("thud");
  }

  event_shatter({ enemy }) {
    this.strike(enemy, 0xffe066, 1.4);
    this.burst(worldX(enemy.x), worldZ(enemy.y) + .3, this.steelLook, 14, { power: 1.4, height: .8, size: [.05, .12] });
    this.popup(enemy.x, enemy.y - 26, "SHIELD BROKEN", "#ffe066");
    audio.play("shatter");
  }

  event_interrupt({ enemy }) {
    this.strike(enemy, 0x7fe0ff, 1.5);
    this.popup(enemy.x, enemy.y - 34, "STOPPED!", "#7fe0ff");
  }

  event_chain({ chain, scale, up }) {
    this.showChain(chain, scale);
    if (up) this.announce(`MARKSMAN x${scale}`, 330, { size: 18, color: "#ffd35c" });
  }

  // Hits in a row, shown under the top bar from the second one on.
  showChain(chain, scale) {
    let box = document.getElementById("chain");
    if (!box) {
      box = document.createElement("div");
      box.id = "chain";
      box.style.cssText = "position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 118px);transform:translateX(-50%);z-index:4;pointer-events:none;font:900 15px/1 system-ui,sans-serif;color:#ffd35c;text-shadow:0 2px 0 #3a1f0c,0 0 6px #3a1f0c;letter-spacing:.04em";
      document.body.append(box);
    }
    box.textContent = chain > 1 ? `${chain} IN A ROW${scale > 1 ? ` · x${scale}` : ""}` : "";
  }

  event_hit({ enemy, amount, source, keen }) {
    const view = this.enemyViews.get(enemy.id);
    if (view) {
      view.punch = 1;
      view.flashUntil = this.clock + 80;
    }
    this.popup(enemy.x, enemy.y, keen ? `${amount}!` : `-${amount}`, keen ? "#ffd35c" : source === "burn" || source === "oil" ? "#ffb066" : source === "blast" ? "#ffe066" : "#ffffff");
    if (source === "arrow") audio.play("hit", 1);
    if (this.game.bow && source === "arrow" && amount >= 3) {
      if (view && enemy.kind !== "boss") view.shove = 1;
      this.strike(enemy, 0xffffff, .9);
    }
  }

  event_kill({ enemy, streak }) {
    if (enemy.kind === "boss" && !enemy.decoy) this.callSanta(1);
    const view = this.enemyViews.get(enemy.id);
    const x = worldX(enemy.x);
    const z = worldZ(enemy.y);
    const boss = enemy.kind === "boss";
    if (view) {
      this.enemyViews.delete(enemy.id);
      view.bar.visible = view.barFill.visible = false;
      const ways = boss ? ["kneel"] : ["back", "fly", "kneel", "twirl"];
      const way = reducedMotion.matches ? "back" : ways[Math.floor(Math.random() * ways.length)];
      const hats = !reducedMotion.matches && !boss && Math.random() < .45 ? view.hats : [];
      this.dying.push({ view, t: 0, spin: random(-.6, .6), way, hats, y: view.group.position.y, z: view.group.position.z });
      this.burst(x, z, view.cloth, boss ? 50 : 10, { power: boss ? 1.6 : .9, height: .5, size: [.05, .14] });
      this.burst(x, z, view.threat, boss ? 10 : 3, { height: .7 });
    }
    audio.play("break");
    // Big kills stop time for a moment, so they land.
    if (boss) {
      this.freeze = 260;
      this.savour(1100);
      this.shakeBy(.6);
      this.flashScreen("#ffe6b0", .5, 500);
      this.ring(x, z, 0xffd35c, 3);
      this.announce("BOSS DOWN!", 260, { size: 34 });
      audio.play("victory");
    } else if (enemy.kind === "knight") {
      this.freeze = 70;
      this.shakeBy(.15);
    } else {
      this.freeze = Math.max(this.freeze, 28);
    }
    if (streak >= 5 && streak % 5 === 0) {
      this.announce(`${streak} STREAK!`, 360, { size: 22 + Math.min(16, streak / 2), color: "#ffd35c" });
      audio.play("clear");
    }
  }

  event_explode({ x, y, reach, big }) {
    const wx = worldX(x);
    const wz = worldZ(y);
    this.burst(wx, wz, this.flameLook, big ? 26 : 10, { rise: true, height: .3, size: [.08, .2] });
    this.burst(wx, wz, this.steelLook, big ? 14 : 5, { power: 1.5 });
    this.ring(wx, wz, 0xffa030, reach / 60 * 1.4);
    if (big) {
      this.flashScreen("#ffa040", .25);
      this.shakeBy(.35);
      this.freeze = Math.max(this.freeze, 90);
    }
    audio.play("explode");
  }

  event_split({ x, y }) {
    this.ring(worldX(x), worldZ(y), 0xffd35c, .8);
  }

  event_blocked({ enemy }) {
    this.burst(worldX(enemy.x), worldZ(enemy.y) + .35, this.sparkLook, 4, { power: .6, height: .5, size: [.03, .06] });
    audio.play("blocked");
  }

  event_heal({ enemy, healer }) {
    const view = this.enemyViews.get(healer.id);
    if (view) view.cast = 1;
    this.popup(enemy.x, enemy.y, "+2", "#8dffc4");
    audio.play("heal");
  }

  event_bolt({ enemy }) {
    const view = this.enemyViews.get(enemy.id);
    if (view) view.punch = .5;
  }

  event_hurt() {
    this.flashScreen("#ff2a1a", .35, 380);
    this.shakeBy(.3);
    this.freeze = Math.max(this.freeze, 90);
    audio.play("shield");
  }

  event_breach({ enemy, damage }) {
    if (damage) {
      this.flashScreen("#ff2a1a", .2, 300);
      this.shakeBy(.2);
      this.burst(worldX(enemy.x), worldZ(game.GATE_Y), this.steelLook, 8);
      this.popup(enemy.x, game.GATE_Y - 20, `GATE -${damage}`, "#ff9a83");
    }
    const view = this.enemyViews.get(enemy.id);
    if (view) {
      this.scene.remove(view.group);
      this.enemyViews.delete(enemy.id);
    }
    audio.play("blocked");
  }

  // The sky changes every five waves; at the Night Siege it is always night.
  actFor(wave) {
    if (game.PLACES[this.game.place]?.night || game.LEVELS[this.game.stage - 1]?.night) return 1;
    return Math.max(0, Math.min(2, Math.floor((wave - 1) / 5)));
  }

  event_wave({ wave, boss }) {
    if (wave > 1) this.callSanta(.2);
    const act = this.actFor(wave);
    if (act !== this.act) {
      this.actFrom = this.actNow ?? this.act;
      this.act = act;
      this.actBlend = 0;
      this.announce(ACT_NAMES[act], 150, { size: 28 });
      if (this.musicOn) audio.music(act);
    }
    const bounty = this.game.waveLimit === 0 ? claimBounty(wave) : null;
    if (bounty) this.announce(`BOUNTY! +${bounty.toLocaleString("en-US")} SILVER ARROWS`, 300, { size: 20, color: "#ffd35c", delay: 900 });
    this.announce(boss ? `${boss}\nAPPROACHES` : `WAVE ${wave}`, 230, { size: boss ? 28 : 26, color: boss ? "#ff9a83" : "#fff4d6", delay: act !== this.act ? 0 : 300 });
    if (boss) {
      this.flashScreen("#ff3b25", .25, 600);
      audio.play("boss");
    }
  }

  event_cleared() {
    audio.play("pickup");
  }

  event_level({ level }) {
    // A second pick before the first raider (Veteran) is not a level up.
    if (level > 1) {
      this.announce(`LEVEL ${level}!`, 420, { size: 26, color: "#ffd35c" });
      this.ring(worldX(this.game.hero.x), worldZ(this.game.hero.y), 0xffd35c, 1.6);
      audio.play("upgrade");
    }
    // The pick waits a beat, so the moment is seen.
    setTimeout(() => this.showPerks(), 450);
  }

  event_perk({ id }) {
    const name = game.PERKS.find(item => item.id === id).name.toUpperCase();
    this.announce(`${name}!`, 470, { size: 22, color: "#ffd35c" });
    if (game.WEAPONS[id]) this.announce(matchMedia("(pointer: coarse)").matches ? "TAP THE WEAPON BUTTON" : `PRESS ${keyName(boundKeys.weapon)}`, 330, { size: 16, color: "#ffe6b0", delay: 700 });
  }

  event_over({ won, cause }) {
    this.playing = false;
    audio.stopMusic();
    audio.play(won ? "victory" : "defeat");
    if (won) {
      this.flashScreen("#ffe6b0", .45, 600);
      this.cheer = 2600;
    } else {
      this.flashScreen("#ff2a1a", .55, 700);
      this.shakeBy(.6);
      this.fall = .001;
    }
    const { score } = this.game;
    const { coins, best } = mode === "practice" ? this.bank() : { coins: 0, best: "" };
    const streak = mode === "practice" ? null : advanceStreak();
    this.record();
    setTimeout(() => {
      element("overTitle").textContent = won ? "The gate held!" : cause === "gate" ? "The gate fell" : "The archer fell";
      if (this.game.stage) {
        const stars = game.stars(this.game);
        if (won) element("overTitle").textContent = `${"★".repeat(stars)}${"☆".repeat(3 - stars)}  Level ${this.game.stage} cleared`;
        element("again").textContent = won ? "Continue" : "Try again";
      }
      // Only what the run brought: the score and the Silver Arrows earned, streak bonus included.
      const earned = coins + (streak?.bonus ?? 0);
      element("overText").textContent = `Score ${score.toLocaleString("en-US")}${earned ? ` · +${earned} Silver Arrows` : ""}`;
      // The end of the campaign: say so, name what it opened, and point to what is next.
      if (won && this.game.stage === game.LEVELS.length) {
        const total = Object.values(readProgress().stars ?? {}).reduce((sum, value) => sum + value, 0);
        const all = game.LEVELS.length * 3;
        element("overTitle").textContent = "Sherwood is safe!";
        element("overText").textContent = `You cleared all ${game.LEVELS.length} levels. Unlocked: Flaming Fletching, equip it in Inventory. `
          + (total >= all ? "All stars earned: the Legend of Sherwood cloak is yours. " : `Stars ${total}/${all}: earn them all for the Legend of Sherwood cloak. `)
          + `Next: hold the gate in endless waves. Score ${score.toLocaleString("en-US")}${coins ? ` · +${coins} Silver Arrows` : ""}${best}`;
      }
      element("continueRun").hidden = mode !== "practice" || !game.canContinue(this.game);
      // The way to the permanent upgrades, with what there is to spend.
      element("armoryHint").textContent = `upgrades · ${Math.max(0, Number(readProgress().coins) || 0).toLocaleString("en-US")} Silver Arrows`;
      element("overSheet").classList.add("open");
      element("again").focus();
      this.onOver?.();
    }, 1200);
  }

  showPerks() {
    // The last kill can level up and end the run at once; then there is nothing to pick.
    if (this.game.phase !== "level") return;
    const cards = element("cards");
    cards.classList.add("waking");
    clearTimeout(this.waking);
    this.waking = setTimeout(() => cards.classList.remove("waking"), 800);
    cards.replaceChildren(...this.game.offers.map(id => {
      const item = game.PERKS.find(perk => perk.id === id);
      const button = document.createElement("button");
      const owned = this.game.perks[id] ?? 0;
      // A card that completes a pair says which combo it unlocks.
      const completes = game.COMBOS.find(entry => !this.game.combos.includes(entry.id) && entry.parts.includes(id)
        && entry.parts.every(part => part === id || this.game.perks[part]));
      button.innerHTML = `${globalThis.VolleyIcons.svg(id)}<b>${item.name}</b><small>${item.text}</small><em>${item.weapon ? "SECOND WEAPON" : completes ? `COMBO: ${completes.name}` : owned ? `Level ${owned + 1}` : "New"}</em>`;
      button.addEventListener("click", () => {
        globalThis.VolleyDemos.close();
        element("levelSheet").classList.remove("open");
        const events = [];
        game.choose(this.game, id, events);
        events.forEach(event => this.play(event));
        this.drawHud();
      });
      return globalThis.VolleyDemos.attach(button, id);
    }));
    const rerollButton = element("rerollButton");
    rerollButton.hidden = !game.canReroll(this.game);
    rerollButton.textContent = `Reroll · ${this.game.rerolls ?? 0} left`;
    rerollButton.onclick = () => {
      globalThis.VolleyDemos.close();
      if (!game.reroll(this.game)) return;
      audio.play("deal");
      this.showPerks();
    };
    const weapons = this.game.offers.some(id => game.WEAPONS[id]);
    const sheet = element("levelSheet");
    sheet.querySelector("h2").textContent = weapons ? "Choose a second weapon" : this.game.level === 1 ? "Choose your power" : "Level up!";
    // Run perks reset every time, which players must be told; Armory talents are the lasting upgrades.
    const span = this.game.stage ? "this level only" : "this run only";
    const lasting = this.game.tier === null && !this.game.rule ? " Lasting upgrades are in the Armory." : "";
    sheet.querySelector("p").textContent = `${weapons ? "Its own button, then it needs time to recover. Kept for" : "Pick one. It lasts for"} ${span}.${lasting}`;
    sheet.classList.add("open");
    cards.querySelector("button")?.focus();
  }

  // ---------- Views ----------
  makeEnemy(enemy) {
    const view = this.makeBlock({ kind: FIGURES[enemy.kind] === "boss" ? "boss" : FIGURES[enemy.kind], variant: enemy.variant, span: enemy.kind === "boss" ? 3 : 1, col: 0, row: 0, hp: enemy.hp });
    view.label.visible = false;
    if (enemy.kind === "runner") {
      view.figure.scale.setScalar(.85);
      view.size = .85;
    }
    if (enemy.kind === "boss") {
      view.figure.scale.setScalar(1.7);
      view.size = 1.7;
      view.base.scale.set(1.6, 1, 1.6);
    }
    // A small health bar over the head.
    const back = new THREE.Sprite(this.barBack);
    const fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xd8321f, depthTest: false }));
    const width = enemy.kind === "boss" ? 1.4 : .6;
    back.scale.set(width + .06, .11, 1);
    fill.scale.set(width, .07, 1);
    fill.center.set(0, .5);
    back.renderOrder = 10;
    fill.renderOrder = 11;
    const top = view.height * (enemy.kind === "boss" ? 1.7 / 2.2 : 1) + .2;
    back.position.set(0, top, 0);
    fill.position.set(-width / 2, top, 0);
    view.group.add(back, fill);
    Object.assign(view, { bar: back, barFill: fill, barWidth: width, walk: Math.random() * 6 });
    view.group.position.set(worldX(enemy.x), lift(enemy.y), worldZ(enemy.y));
    view.drop = 0;
    view.gait = enemy.kind === "runner" ? "runner" : enemy.kind === "boss" ? enemy.variant : view.type;
    view.shield = view.figure.getObjectByName("shield");
    view.shieldY = view.shield?.position.y;
    if (enemy.empowered) {
      // Enchanted: a green glow on the ground and a flame above the head.
      const glow = new THREE.MeshBasicMaterial({ color: 0x5dff7a, transparent: true, opacity: .75, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(.3, .46, 28), glow);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = .06;
      const wisp = new THREE.Mesh(new THREE.OctahedronGeometry(.09), glow);
      wisp.scale.y = 1.8;
      wisp.position.y = top + .24;
      view.group.add(ring, wisp);
    }
    this.dressKind(view, enemy, top);
    Object.assign(view, { strike: 0, drawn: 0, side: 1, lastPunch: 0, enter: enemy.kind === "boss" && !enemy.decoy && !reducedMotion.matches ? 1 : 0 });
    if (enemy.kind === "boss") {
      // The ring under a boss: its colour tells which attack is coming.
      view.tell = new THREE.Mesh(new THREE.RingGeometry(.78, .95, 32), new THREE.MeshBasicMaterial({ color: 0xff3b25, transparent: true, opacity: 0, depthWrite: false }));
      view.tell.rotation.x = -Math.PI / 2;
      view.tell.position.y = .07;
      view.group.add(view.tell);
    }
    return view;
  }

  // ---------- The field: barrels, chests, villagers, the cart, fires, a broken bridge ----------
  // A face in a bubble over the head, big enough to read from far off.
  faceSprite(mood) {
    this.faces ??= {};
    if (!this.faces[mood]) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 128;
      const ink = canvas.getContext("2d");
      const dot = (x, y, r, color) => { ink.fillStyle = color; ink.beginPath(); ink.arc(x, y, r, 0, Math.PI * 2); ink.fill(); };
      const line = (points, color, width) => {
        ink.strokeStyle = color; ink.lineWidth = width; ink.lineCap = "round"; ink.lineJoin = "round"; ink.beginPath();
        points.forEach(([x, y], index) => index ? ink.lineTo(x, y) : ink.moveTo(x, y));
        ink.stroke();
      };
      const scared = mood === "scared";
      dot(64, 64, 58, "#1b120a");
      dot(64, 64, 51, scared ? "#ffe1bd" : "#ff6a4d");
      if (scared) {
        for (const x of [43, 85]) { dot(x, 56, 14, "#fff"); dot(x, 58, 6, "#1b120a"); }
        line([[28, 36], [52, 26]], "#1b120a", 7);
        line([[100, 36], [76, 26]], "#1b120a", 7);
        dot(64, 92, 15, "#1b120a");
        dot(106, 44, 9, "#59c3ff");
        line([[106, 30], [106, 42]], "#59c3ff", 7);
      } else {
        for (const x of [44, 84]) { dot(x, 63, 9, "#fff"); dot(x, 64, 5, "#1b120a"); }
        line([[25, 36], [55, 53]], "#1b120a", 10);
        line([[103, 36], [73, 53]], "#1b120a", 10);
        line([[38, 92], [52, 83], [64, 91], [76, 83], [90, 92]], "#1b120a", 8);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      this.faces[mood] = new THREE.SpriteMaterial({ map: texture, depthTest: false });
    }
    const sprite = new THREE.Sprite(this.faces[mood]);
    sprite.renderOrder = 12;
    sprite.visible = false;
    return sprite;
  }

  // Fire is thrown: a burning pot sails over from the far side, breaks, and the planks catch.
  buildFire(group) {
    const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 });
    this.fireKit ??= {
      drop: new THREE.LatheGeometry([[0, 0], [.09, .02], [.13, .1], [.11, .2], [.06, .3], [.025, .39], [0, .46]].map(([x, y]) => new THREE.Vector2(x, y)), 12),
      puff: new THREE.IcosahedronGeometry(.11, 1),
      spark: new THREE.OctahedronGeometry(.035),
      red: flat(0xd8381a), orange: flat(0xff8c1a), yellow: flat(0xffd84a)
    };
    const kit = this.fireKit;
    const ground = (geometry, material, y) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      group.add(mesh);
      return mesh;
    };
    const scorch = ground(new THREE.CircleGeometry(.46, 18), flat(0x2a1206, .75), .035);
    const glow = ground(new THREE.CircleGeometry(.56, 24), flat(0xff7a1a, .3), .045);
    const warn = ground(new THREE.RingGeometry(.36, .45, 28), flat(0xff3b25, .9), .06);
    // Each tongue is three drops, one inside the next, nearer the eye the hotter it is.
    const tongues = [[0, -.08, 1.25], [-.23, .05, .85], [.22, .03, .9], [-.09, .16, .65], [.12, .17, .6]].map(([x, z, size], index) => {
      const tongue = new THREE.Group();
      [[kit.red, 1, 0], [kit.orange, .7, .075], [kit.yellow, .42, .125]].forEach(([material, scale, forward], layer) => {
        const drop = new THREE.Mesh(kit.drop, material);
        drop.scale.setScalar(scale);
        drop.position.set(0, layer * .012, forward);
        if (!layer) inked(drop, .016);
        tongue.add(drop);
      });
      tongue.position.set(x, .04, z);
      group.add(tongue);
      return { tongue, size, seed: index * 1.7 };
    });
    const loose = (geometry, material) => {
      const mesh = new THREE.Mesh(geometry, material);
      group.add(mesh);
      return mesh;
    };
    const smoke = Array.from({ length: 3 }, (_, index) => ({ mesh: loose(kit.puff, flat(0x4a403a, .6)), seed: index / 3 }));
    const sparks = Array.from({ length: 5 }, (_, index) => ({ mesh: loose(kit.spark, kit.yellow), seed: index / 5 }));
    const pot = new THREE.Group();
    const jar = new THREE.Mesh(new THREE.SphereGeometry(.15, 12, 10), toon({ color: 0x8a4b2a }));
    inked(jar, .022);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.06, .075, .1, 10), toon({ color: 0x5a2f18 }));
    neck.position.y = .16;
    const wick = new THREE.Mesh(kit.drop, kit.orange);
    wick.position.y = .2;
    wick.scale.setScalar(.75);
    pot.add(jar, neck, wick);
    group.add(pot);
    group.userData.fire = { scorch, glow, warn, tongues, smoke, sparks, pot, broken: false };
  }

  burn(fire, item, group) {
    const time = this.clock / 1000 + item.x;
    const flown = Math.min(1, (item.total - item.timer) / 80);
    const alight = flown >= 1;
    fire.pot.visible = !alight;
    fire.warn.visible = !alight;
    fire.scorch.visible = fire.glow.visible = alight;
    if (!alight) {
      // From beyond the far wall, in a high arc.
      const back = 1 - flown;
      fire.pot.position.set((item.x < game.WIDTH / 2 ? 1.6 : -1.6) * back, Math.sin(flown * Math.PI) * 3 + back * .6, (worldZ(20) - worldZ(item.y)) * back);
      fire.pot.rotation.set(flown * 9, 0, flown * 5);
      fire.warn.scale.setScalar(1.5 - flown * .5);
      fire.warn.material.opacity = .45 + Math.sin(this.clock / 70) * .35;
    } else if (!fire.broken) {
      fire.broken = true;
      this.burst(group.position.x, group.position.z, this.flameLook, 14, { power: .9, height: .2, size: [.05, .11] });
      this.ring(group.position.x, group.position.z, 0xff8c1a, 1.1);
      audio.play("explode");
    }
    // Catches quickly, dies down at the end.
    const grow = alight ? Math.max(0, Math.min(1, (item.total - item.timer - 80) / 25, item.timer / 45)) : 0;
    for (const { tongue, size, seed } of fire.tongues) {
      tongue.visible = grow > 0;
      tongue.scale.set(size * grow * (1 + Math.sin(time * 9 + seed * 3) * .1), size * grow * (1 + Math.sin(time * 13 + seed) * .22 + Math.sin(time * 7 + seed * 5) * .12), size * grow);
      tongue.rotation.z = Math.sin(time * 6 + seed) * .14;
    }
    for (const puff of fire.smoke) {
      const t = (time * .55 + puff.seed) % 1;
      puff.mesh.visible = grow > 0;
      puff.mesh.position.set(Math.sin(puff.seed * 17) * .15 + t * .2, .6 + t * .8, -.1);
      puff.mesh.scale.setScalar(.45 + t * .8);
      puff.mesh.material.opacity = (1 - t) * .5 * grow;
    }
    for (const spark of fire.sparks) {
      const t = (time * 1.1 + spark.seed * 2.3) % 1;
      spark.mesh.visible = grow > 0;
      spark.mesh.position.set(Math.sin(spark.seed * 31 + time * 3) * .3, .25 + t * .9, .1);
      spark.mesh.scale.setScalar((1 - t) * grow);
    }
    fire.glow.material.opacity = (.24 + Math.sin(time * 11) * .07) * grow;
  }

  buildProp(kind) {
    const group = new THREE.Group();
    const wood = toon({ color: 0x8a5a2b });
    const dark = toon({ color: 0x4a2c12 });
    const iron = toon({ color: 0x3a3f48 });
    const gold = toon({ color: 0xffd257, emissive: 0x4a3200 });
    const put = (geometry, material, x, y, z, line = .022) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      if (line) inked(mesh, line);
      group.add(mesh);
      return mesh;
    };
    const glow = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const onGround = (mesh, y = .05) => { mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; group.add(mesh); return mesh; };
    if (kind === "barrel") {
      put(new THREE.CylinderGeometry(.2, .2, .46, 14), toon({ color: 0xc0392b }), 0, .25, 0);
      for (const y of [.1, .4]) put(new THREE.CylinderGeometry(.215, .215, .06, 14), iron, 0, y, 0, 0);
      put(new THREE.SphereGeometry(.06, 8, 6), gold, 0, .56, 0);
      group.userData.mark = onGround(new THREE.Mesh(new THREE.RingGeometry(.3, .38, 24), glow(0xffb020, .8)));
    } else if (kind === "chest") {
      put(new THREE.BoxGeometry(.44, .24, .3), wood, 0, .12, 0);
      put(new THREE.CylinderGeometry(.15, .15, .44, 12, 1, false, 0, Math.PI), dark, 0, .24, 0).rotation.z = Math.PI / 2;
      put(new THREE.BoxGeometry(.09, .12, .05), gold, 0, .22, .17);
      group.userData.sparks = [0, 1, 2].map(() => put(new THREE.OctahedronGeometry(.05), gold, 0, .5, 0, 0));
      group.userData.mark = onGround(new THREE.Mesh(new THREE.RingGeometry(.34, .44, 24), glow(0xffe27a, .85)));
    } else if (kind === "villager") {
      const coat = toon({ color: [0xf2e8d0, 0xe8b93c, 0x5fb0d8][Math.floor(Math.random() * 3)] });
      const skin = toon({ color: 0xe8b48a });
      const body = new THREE.Group();
      const limb = (x, y, length, thick, material) => {
        const pivot = new THREE.Group();
        pivot.position.set(x, y, 0);
        const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(thick, length, 4, 8), material);
        mesh.position.y = -length / 2 - thick / 2;
        inked(mesh, .016);
        pivot.add(mesh);
        body.add(pivot);
        return pivot;
      };
      const part = (geometry, material, x, y, z) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        inked(mesh, .018);
        body.add(mesh);
        return mesh;
      };
      const legs = [limb(-.07, .26, .17, .048, dark), limb(.07, .26, .17, .048, dark)];
      part(new THREE.CylinderGeometry(.1, .16, .32, 10), coat, 0, .4, 0);
      const arms = [limb(-.15, .52, .17, .034, coat), limb(.15, .52, .17, .034, coat)];
      const head = part(new THREE.SphereGeometry(.115, 14, 10), skin, 0, .67, 0);
      part(new THREE.SphereGeometry(.125, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, .7, -.012);
      const sack = part(new THREE.SphereGeometry(.12, 10, 8), toon({ color: 0xb59a63 }), 0, .47, -.17);
      const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const black = new THREE.MeshBasicMaterial({ color: 0x1b120a });
      const eyes = [-.042, .042].map(x => {
        const eye = new THREE.Group();
        eye.position.set(x, .685, .104);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(.013, 8, 6), black);
        pupil.position.z = .022;
        eye.add(new THREE.Mesh(new THREE.SphereGeometry(.027, 10, 8), white), pupil);
        body.add(eye);
        return eye;
      });
      const mouth = new THREE.Mesh(new THREE.SphereGeometry(.026, 10, 8), black);
      mouth.position.set(0, .622, .106);
      body.add(mouth);
      const face = this.faceSprite("scared");
      face.position.set(0, 1.12, 0);
      group.add(face);
      group.add(body);
      Object.assign(group.userData, { body, legs, arms, head, sack, eyes, mouth, face });
      onGround(new THREE.Mesh(new THREE.RingGeometry(.22, .3, 22), glow(0x6fd0ff, .9)));
    } else if (kind === "cart") {
      put(new THREE.BoxGeometry(.9, .26, .55), wood, 0, .38, 0);
      for (const x of [-.34, .34]) for (const z of [-.3, .3]) put(new THREE.CylinderGeometry(.17, .17, .08, 14), dark, x, .17, z).rotation.x = Math.PI / 2;
      group.userData.sacks = [[-.22, -.05], [.06, .08], [.28, -.08]].map(([x, z]) => put(new THREE.SphereGeometry(.17, 10, 8), toon({ color: 0xd9c38a }), x, .62, z));
      const back = new THREE.Sprite(this.barBack);
      const fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x3fbf5a, depthTest: false }));
      back.scale.set(.96, .12, 1);
      fill.scale.set(.9, .08, 1);
      fill.center.set(0, .5);
      back.position.set(0, 1.05, 0);
      fill.position.set(-.45, 1.05, 0);
      back.renderOrder = 10;
      fill.renderOrder = 11;
      group.add(back, fill);
      group.userData.fill = fill;
      onGround(new THREE.Mesh(new THREE.RingGeometry(.62, .72, 32), glow(0x6fd0ff, .8)));
    } else if (kind === "fire") {
      this.buildFire(group);
    } else if (kind === "lane") {
      // Both sides of the bridge have fallen away into the dark.
      const void_ = new THREE.MeshBasicMaterial({ color: 0x0b1018 });
      const edge = toon({ color: 0x8d7a5c });
      for (const [from, to] of [[0, 105], [315, game.WIDTH]]) {
        const wide = worldX(to) - worldX(from);
        const deep = worldZ(game.GATE_Y - 20) - worldZ(30);
        void_.transparent = true;
        void_.opacity = 0;
        group.userData.hole = void_;
        const hole = new THREE.Mesh(new THREE.PlaneGeometry(wide, deep), void_);
        hole.rotation.x = -Math.PI / 2;
        hole.position.set((worldX(from) + worldX(to)) / 2, .03, (worldZ(30) + worldZ(game.GATE_Y - 20)) / 2);
        group.add(hole);
        const rim = worldX(from === 0 ? to : from);
        for (let z = worldZ(30) + .2; z < worldZ(game.GATE_Y - 20); z += .42) {
          const stoneBlock = put(new THREE.BoxGeometry(.16 + Math.random() * .1, .12, .3), edge, rim, 2.4, z);
          stoneBlock.rotation.y = random(-.4, .4);
          (group.userData.rubble ??= []).push({ mesh: stoneBlock, wait: Math.random() * 500 });
        }
      }
    }
    return group;
  }

  drawField(delta) {
    const run = this.game;
    this.fieldViews ??= new Map();
    this.leaving ??= [];
    this.rocks ??= [];
    const things = [
      ...run.barrels.map(item => [item, "barrel"]), ...run.villagers.map(item => [item, "villager"]), ...run.fires.map(item => [item, "fire"]),
      ...(run.chest ? [[run.chest, "chest"]] : []), ...(run.cart ? [[run.cart, "cart"]] : []), ...(run.lane ? [[run.lane, "lane"]] : [])
    ];
    const present = new Set(things.map(([item]) => item));
    const still = reducedMotion.matches;
    for (const [item, view] of this.fieldViews) {
      if (present.has(item)) continue;
      this.fieldViews.delete(item);
      const kind = view.userData.kind;
      // A chest flies up as it is taken and a villager tumbles; the rest simply go.
      if (!still && (kind === "chest" || kind === "villager")) this.leaving.push({ view, kind, age: 0, y: view.position.y });
      else this.scene.remove(view);
    }
    for (const [item, kind] of things) {
      let view = this.fieldViews.get(item);
      if (!view) {
        this.fieldViews.set(item, view = this.buildProp(kind));
        Object.assign(view.userData, { kind, age: 0, hp: item.hp, shake: 0 });
        this.scene.add(view);
      }
      const data = view.userData;
      data.age += delta;
      if (kind === "lane") {
        if (data.hole) data.hole.opacity = still ? 1 : Math.min(1, data.age / 700);
        for (const rock of data.rubble ?? []) {
          const k = still ? 1 : Math.max(0, Math.min(1, (data.age - rock.wait) / 420));
          rock.mesh.position.y = .08 + (1 - k * k) * 2.4;
        }
        continue;
      }
      view.position.set(worldX(item.x), lift(item.y), worldZ(item.y));
      if (data.fill) {
        data.fill.scale.x = .9 * Math.max(0, item.hp / item.max);
        if (item.hp < data.hp) data.shake = 1;
        data.hp = item.hp;
      }
      // The fire is drawn even with motion turned down: it has to be seen.
      if (kind === "fire") this.burn(data.fire, item, view);
      if (still) continue;
      const beat = this.clock / 1000;
      if (data.mark) data.mark.material.opacity = .45 + Math.sin(this.clock / 160) * .3;
      if (kind === "barrel" || kind === "chest") {
        // Drops from above and lands with a squash.
        const fall = Math.max(0, 1 - data.age / 420);
        const squash = data.age > 420 && data.age < 640 ? Math.sin((data.age - 420) / 220 * Math.PI) * .25 : 0;
        view.position.y += fall * fall * 3;
        view.scale.set(1 + squash * .6, 1 - squash, 1 + squash * .6);
      }
      if (kind === "chest") {
        // It blinks when it is about to be gone.
        view.visible = item.timer > 120 || Math.floor(this.clock / 110) % 2 === 0;
        data.sparks.forEach((spark, index) => {
          const turn = beat * 2.4 + index * 2.1;
          spark.position.set(Math.cos(turn) * .34, .42 + Math.sin(turn * 2) * .12, Math.sin(turn) * .34);
          spark.rotation.y = turn * 3;
        });
      }
      if (kind === "villager") {
        // Who is near enough to grab him? They turn on him, and he sees them.
        let near = null, gap = 95;
        for (const enemy of run.enemies) {
          if (enemy.kind === "catapult") continue;
          const far = Math.hypot(enemy.x - item.x, enemy.y - item.y);
          const hunter = this.enemyViews.get(enemy.id);
          if (far < 95 && hunter) Object.assign(hunter, { preyAt: this.clock, prey: view.position });
          if (far < gap) { gap = far; near = enemy; }
        }
        const scared = Boolean(near);
        // The moment they come through the gate, every raider close enough wheels round at them.
        if (!data.seen && item.x > 4 && item.x < game.WIDTH - 4) {
          data.seen = true;
          const hunters = run.enemies.filter(enemy => enemy.kind !== "catapult" && enemy.y > 0 && Math.hypot(enemy.x - item.x, enemy.y - item.y) < 260);
          for (const enemy of hunters) {
            const hunter = this.enemyViews.get(enemy.id);
            if (hunter) Object.assign(hunter, { preyAt: this.clock + 700, prey: view.position });
            this.popup(enemy.x, enemy.y - 34, "!", "#ff5a3c");
            this.burst(worldX(enemy.x), worldZ(enemy.y), this.dustLook ??= toon({ color: 0xcbb58a }), 8, { power: .6, height: .1, size: [.04, .09] });
          }
        }
        const stride = this.clock / (scared ? 55 : 95) + item.id;
        const way = item.vx > 0 ? Math.PI / 2 : -Math.PI / 2;
        // Half turned to us, so the face shows.
        data.body.rotation.y = way * .6;
        data.body.rotation.x = scared ? .12 : 0;
        data.body.position.y = Math.abs(Math.cos(stride)) * (scared ? .11 : .06);
        data.body.rotation.z = Math.sin(stride) * .07;
        data.legs.forEach((leg, side) => { leg.rotation.x = Math.sin(stride + side * Math.PI) * (scared ? 1.25 : .85); });
        data.arms.forEach((arm, side) => {
          // Frightened, both hands go up and flail.
          arm.rotation.x = scared ? -.3 : -Math.sin(stride + side * Math.PI) * .9;
          arm.rotation.z = scared ? (side ? 1 : -1) * (2.5 + Math.sin(this.clock / 60 + side * 2) * .35) : 0;
        });
        data.head.rotation.z = Math.sin(stride * 2) * .06;
        data.sack.position.y = .47 + Math.abs(Math.sin(stride)) * .035;
        data.eyes.forEach(eye => eye.scale.setScalar(scared ? 1.45 : 1));
        data.mouth.scale.set(scared ? 1.2 : 1.1, scared ? 1.5 : .4, .6);
        data.face.visible = scared;
        data.face.scale.setScalar(.46 + Math.sin(this.clock / 90) * .04);
        if (scared && this.clock - (data.cried ?? -5000) > 2600) {
          data.cried = this.clock;
          this.popup(item.x, item.y - 26, "HELP!", "#9fdcff");
        }
        if (Math.random() < delta / (scared ? 120 : 260)) this.burst(view.position.x, view.position.z, this.dustLook ??= toon({ color: 0xcbb58a }), 1, { power: .2, height: .05, size: [.03, .06] });
      }
      if (kind === "cart") {
        data.shake = Math.max(0, data.shake - delta / 420);
        view.rotation.z = Math.sin(this.clock / 28) * data.shake * .16;
        data.sacks.forEach((sack, index) => { sack.position.y = .62 + Math.abs(Math.sin(data.shake * 9 + index)) * data.shake * .22; });
      }
    }
    for (let index = this.leaving.length - 1; index >= 0; index -= 1) {
      const gone = this.leaving[index];
      gone.age += delta;
      const k = Math.min(1, gone.age / 520);
      if (gone.kind === "chest") {
        gone.view.visible = true;
        gone.view.position.y = gone.y + k * 1.3;
        gone.view.rotation.y = k * 9;
        gone.view.scale.setScalar(1 + Math.sin(k * Math.PI) * .5 - k * .9);
      } else {
        gone.view.userData.body.rotation.x = -k * 1.5;
        gone.view.scale.setScalar(1 - k * k);
      }
      if (k === 1) {
        this.scene.remove(gone.view);
        this.leaving.splice(index, 1);
      }
    }
    for (let index = (this.arcs ??= []).length - 1; index >= 0; index -= 1) {
      const cut = this.arcs[index];
      cut.age += delta;
      cut.mesh.rotation.z += delta / 70;
      cut.mesh.material.opacity = Math.max(0, .95 - cut.age / 220);
      if (cut.age < 220) continue;
      this.scene.remove(cut.mesh);
      this.arcs.splice(index, 1);
    }
    // The catapult's stones, on their way to the red circle.
    for (let index = this.rocks.length - 1; index >= 0; index -= 1) {
      const rock = this.rocks[index];
      rock.age += delta * (this.slow > 0 ? .3 : 1);
      const k = Math.min(1, rock.age / rock.time);
      rock.mesh.position.lerpVectors(rock.from, rock.to, k);
      rock.mesh.position.y += Math.sin(k * Math.PI) * 3.2;
      rock.mesh.rotation.x += delta / 120;
      rock.mesh.rotation.z += delta / 170;
      if (k < 1) continue;
      this.burst(rock.to.x, rock.to.z, this.dustLook ??= toon({ color: 0xcbb58a }), 14, { power: 1, height: .1, size: [.05, .12] });
      this.ring(rock.to.x, rock.to.z, 0xffb347, 1.3);
      this.shakeBy(.2);
      this.scene.remove(rock.mesh);
      this.rocks.splice(index, 1);
    }
  }

  // What the new raiders do with their gear.
  moveKind(view, enemy, delta) {
    const still = reducedMotion.matches;
    const hunting = view.preyAt !== undefined && this.clock - view.preyAt < 120;
    if (hunting && !view.angry) {
      view.angry = this.faceSprite("angry");
      view.angry.position.set(0, view.bar.position.y + .32, 0);
      view.group.add(view.angry);
    }
    if (view.angry) view.angry.visible = hunting;
    if (hunting) {
      // Both hands out for the villager, leaning after him.
      view.angry.scale.setScalar(.42 + Math.sin(this.clock / 70) * .05);
      view.figure.rotation.y = Math.atan2(view.prey.x - view.group.position.x, view.prey.z - view.group.position.z);
      view.figure.rotation.x = .24;
      view.arms.forEach((arm, side) => {
        arm.rotation.x = -1.5 + Math.sin(this.clock / 80 + side * Math.PI) * .25;
        arm.rotation.z = 0;
      });
    }
    if (view.banner && !still) {
      view.banner.rotation.y = Math.sin(this.clock / 150) * .5;
      view.aura.scale.setScalar(view.auraSize * (1 + Math.sin(this.clock / 260) * .04));
    }
    if (view.arm) {
      // Wound back slowly, let go all at once.
      view.swing = Math.max(0, (view.swing ?? 0) - delta);
      const since = view.swing ? 1100 - view.swing : 1100;
      view.arm.rotation.x = since < 160 ? -.4 + since / 160 * 2.3 : since < 1100 ? 1.9 - (since - 160) / 940 * 2.3 : -.4;
      view.engine.position.z = since < 300 ? Math.sin(since / 300 * Math.PI) * .12 : 0;
    }
    if (!enemy.climbing) return;
    if (view.climb === undefined) {
      view.climb = still ? 0 : 1;
      view.backLadder.visible = false;
      view.sword.visible = true;
      // The spear is left behind: on the wall it is the sword.
      const spear = view.figure.getObjectByName("spear");
      if (spear) spear.visible = false;
      const ladder = new THREE.Group();
      const pale = toon({ color: 0xe0b06a });
      for (const x of [-.2, .2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(.07, WALK + .5, .07), pale);
        rail.position.set(x, (WALK + .5) / 2, 0);
        inked(rail, .02);
        ladder.add(rail);
      }
      for (let y = .2; y < WALK + .4; y += .2) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(.4, .05, .05), pale);
        rung.position.y = y;
        ladder.add(rung);
      }
      ladder.position.set(worldX(enemy.x), 0, worldZ(game.GATE_Y) - .2);
      ladder.rotation.x = -.12;
      this.scene.add(ladder);
      (this.ladders ??= []).push(ladder);
    }
    if (view.climb) {
      view.climb = Math.max(0, view.climb - delta / 900);
      // Hand over hand up the ladder, stepping onto the wall at the top.
      view.figure.position.y -= view.climb * WALK;
      view.figure.position.z = -view.climb * (worldZ(game.GATE_Y + 6) - worldZ(game.GATE_Y) + .28);
      view.figure.rotation.y = 0;
      view.arms.forEach((arm, side) => { arm.rotation.x = -2.5 + Math.sin(this.clock / 70 + side * Math.PI) * .6; });
      view.legs.forEach((leg, side) => { leg.rotation.x = -.6 - Math.sin(this.clock / 70 + side * Math.PI) * .6; });
      return;
    }
    view.figure.position.z = 0;
    // On the wall he faces the archer, sword in hand.
    const hero = this.game.hero;
    view.figure.rotation.y = Math.atan2(worldX(hero.x) - view.group.position.x, worldZ(hero.y) - view.group.position.z);
    view.cut = Math.max(0, (view.cut ?? 0) - delta);
    const sword = view.arms[1];
    if (enemy.swing > 0) {
      // Winding up: the blade goes high over his head and catches the light.
      const up = 1 - enemy.swing / 34;
      sword.rotation.x = -.4 - Math.min(1, up * 1.6) * 2.5;
      view.figure.rotation.x = -.22 * up;
      view.blade.material.color.setHex(up > .55 && Math.floor(this.clock / 70) % 2 ? 0xffffff : 0xdfe6f0);
    } else if (view.cut) {
      const k = 1 - view.cut / 260;
      sword.rotation.x = -2.9 + Math.min(1, k * 2.2) * 2.7;
      view.figure.rotation.x = .42 * Math.sin(Math.min(1, k * 1.4) * Math.PI);
      view.blade.material.color.setHex(0xdfe6f0);
    } else {
      sword.rotation.x = -.9;
      view.blade.material.color.setHex(0xdfe6f0);
    }
  }

  // The new kinds of raider are dressed from the ordinary ones.
  dressKind(view, enemy, top) {
    const wood = toon({ color: 0x8a5a2b });
    const put = (geometry, material, x, y, z, parent = view.figure) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      inked(mesh, .02);
      parent.add(mesh);
      return mesh;
    };
    if (enemy.kind === "climber") {
      // A ladder on his back.
      const pale = toon({ color: 0xe0b06a });
      for (const x of [-.2, .2]) put(new THREE.BoxGeometry(.07, 1.7, .07), pale, x, .95, -.2);
      for (let y = .3; y < 1.85; y += .22) put(new THREE.BoxGeometry(.4, .06, .06), pale, 0, y, -.2);
      const ladder = new THREE.Group();
      ladder.add(...view.figure.children.slice(-10));
      view.figure.add(ladder);
      view.backLadder = ladder;
      // A sword in the right hand, drawn once he is up.
      const sword = new THREE.Group();
      put(new THREE.BoxGeometry(.14, .05, .05), wood, 0, 0, 0, sword);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(.075, .6, .03), new THREE.MeshBasicMaterial({ color: 0xdfe6f0 }));
      blade.position.y = -.34;
      inked(blade, .016);
      sword.add(blade);
      sword.position.set(0, -.34, .08);
      sword.rotation.x = -1.2;
      sword.visible = false;
      view.arms[1].add(sword);
      Object.assign(view, { sword, blade });
    } else if (enemy.kind === "captain") {
      put(new THREE.CylinderGeometry(.02, .02, 1.2, 8), wood, -.2, .95, -.18);
      const banner = new THREE.Group();
      banner.position.set(-.2, 1.42, -.18);
      put(new THREE.BoxGeometry(.34, .26, .03), toon({ color: enemy.target ? 0x7a1fc4 : 0xd8261c }), .18, 0, 0, banner);
      view.figure.add(banner);
      view.banner = banner;
      put(new THREE.SphereGeometry(.05, 10, 8), toon({ color: 0xffd257 }), -.2, 1.58, -.18);
      // The ground he commands.
      const aura = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 40), new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: .28, depthWrite: false }));
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = .045;
      aura.scale.setScalar(worldX(110) - worldX(0));
      view.group.add(aura);
      Object.assign(view, { aura, auraSize: worldX(110) - worldX(0) });
      if (enemy.target) {
        view.figure.scale.setScalar(1.3);
        view.size = 1.3;
        const crown = new THREE.Mesh(new THREE.OctahedronGeometry(.14), new THREE.MeshBasicMaterial({ color: 0xffd257 }));
        crown.position.y = top + .55;
        view.group.add(crown);
      }
    } else if (enemy.kind === "catapult") {
      // The man who works it stands beside the engine.
      view.figure.position.x = .72;
      const engine = new THREE.Group();
      const dark = toon({ color: 0x4a2c12 });
      put(new THREE.BoxGeometry(.9, .14, .7), wood, 0, .26, 0, engine);
      for (const x of [-.42, .42]) for (const z of [-.3, .3]) put(new THREE.CylinderGeometry(.17, .17, .1, 14), dark, x, .18, z, engine).rotation.z = Math.PI / 2;
      for (const x of [-.26, .26]) put(new THREE.BoxGeometry(.09, .62, .09), dark, x, .62, -.05, engine);
      const arm = new THREE.Group();
      arm.position.set(0, .88, -.05);
      arm.rotation.x = -.4;
      put(new THREE.BoxGeometry(.1, .09, 1.05), wood, 0, 0, -.18, arm);
      put(new THREE.SphereGeometry(.15, 12, 10), toon({ color: 0x6d6a73 }), 0, .14, -.66, arm);
      engine.add(arm);
      view.group.add(engine);
      Object.assign(view, { engine, arm });
    }
    if (enemy.locked) {
      const band = new THREE.Mesh(new THREE.RingGeometry(.3, .42, 4), new THREE.MeshBasicMaterial({ color: 0xdfe8f5, transparent: true, opacity: .85, depthWrite: false }));
      band.rotation.x = -Math.PI / 2;
      band.position.y = .055;
      view.group.add(band);
      view.band = band;
    }
  }

  event_field({ what, x, y }) {
    const cries = {
      fire: ["FIRE POTS INCOMING!", "#ffb060"], villagers: ["PROTECT THE VILLAGERS", "#9fdcff"],
      collapse: ["THE BRIDGE COLLAPSES", "#ff9a83"], "cart-lost": ["THE SUPPLIES ARE LOST", "#ff9a83"], routed: ["THE COMMANDER IS DOWN!", "#ffd35c"]
    };
    const cry = cries[what];
    if (cry && (what !== "villagers" || this.game.wave === 1)) this.announce(cry[0], 190, { size: 22, color: cry[1], delay: 600 });
    if (what === "collapse") {
      this.shakeBy(.6);
      audio.play("explode");
    }
    if (what === "chest") {
      audio.play("heal");
      this.popup(x, y, "LOOT!", "#ffd35c");
    }
    if (what === "barrel") {
      const barrel = this.game.barrels.at(-1);
      if (barrel) this.popup(barrel.x, barrel.y, "POWDER", "#ffb060");
    }
  }

  event_bonus({ what, points, x, y }) {
    const word = { long: "LONG SHOT", multi: "MULTI KILL", graze: "CLOSE CALL", saved: "SAVED", heart: "+1 HEART", gate: "GATE +3", gold: "LOOT", hunt: "ROUTED" }[what];
    this.popup(x, y, `${word} +${points}`, what === "graze" ? "#9fdcff" : "#ffd35c");
    if (["heart", "gate", "gold", "saved"].includes(what)) audio.play("heal");
  }

  event_lost({ what, x, y }) {
    this.popup(x, y, what === "cart" ? "CART HIT!" : "GATE -2", "#ff9a83");
    this.flashScreen("#ff3b25", .16);
    audio.play("blocked");
  }

  event_lob({ enemy, x, y }) {
    const view = this.enemyViews.get(enemy.id);
    if (view) {
      view.cast = 1;
      view.swing = 1100;
    }
    if (!reducedMotion.matches) {
      const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(.2), toon({ color: 0x6d6a73 }));
      inked(mesh, .03);
      this.scene.add(mesh);
      // The red circle closes after eighty ticks, and the stone lands with it.
      (this.rocks ??= []).push({ mesh, age: 0, time: 80 * 1000 / 60, from: new THREE.Vector3(worldX(enemy.x), 1.2, worldZ(enemy.y)), to: new THREE.Vector3(worldX(x), lift(y) + .15, worldZ(y)) });
    }
    audio.play("blocked");
  }

  event_slash({ enemy, x, y, hit }) {
    const view = this.enemyViews.get(enemy.id);
    if (view) view.cut = 260;
    const wx = worldX(x);
    const wz = worldZ(y);
    // The arc of the blade, gone in a blink.
    const arc = new THREE.Mesh(new THREE.RingGeometry(.34, .62, 24, 1, -.3, Math.PI * 1.25), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, side: THREE.DoubleSide, depthTest: false }));
    arc.position.set((wx + worldX(enemy.x)) / 2, WALK + .55, (wz + worldZ(enemy.y)) / 2);
    arc.rotation.x = -.7;
    this.scene.add(arc);
    (this.arcs ??= []).push({ mesh: arc, age: 0 });
    if (hit) {
      this.burst(wx, wz, this.sparkLook, 10, { power: .9, height: .7, size: [.04, .09] });
      this.popup(x, y - 34, "SLASH!", "#ff9a83");
      this.shakeBy(.22);
    }
    audio.play("blocked");
  }

  event_climb({ enemy }) {
    this.popup(enemy.x, enemy.y, "ON THE WALL!", "#ff9a83");
    audio.play("boss");
  }

  syncEnemies(delta) {
    const still = reducedMotion.matches;
    const power = 1 + (this.game.perks.power ?? 0);
    for (const enemy of this.game.enemies) {
      let view = this.enemyViews.get(enemy.id);
      if (!view) this.enemyViews.set(enemy.id, view = this.makeEnemy(enemy));
      const x = worldX(enemy.x);
      const z = worldZ(enemy.y);
      const moving = Math.abs(view.group.position.z - z) > .0005;
      view.group.position.x += (x - view.group.position.x) * Math.min(1, delta / 60);
      view.group.position.z += (z - view.group.position.z) * Math.min(1, delta / 60);
      // A charging runner leaps up onto the wall.
      view.group.position.y += ((enemy.climbing ? WALK : lift(enemy.y)) - view.group.position.y) * Math.min(1, delta / 60);
      // How many arrows it still takes sets the colour of the stand: green, orange, red.
      const hits = Math.ceil(enemy.hp / power);
      const palette = colorHelp ? THREAT_CB : THREAT;
      view.threat.color.setHex(enemy.kind === "boss" ? 0xd8b04a : hits <= 2 ? palette.easy : hits <= 5 ? palette.tough : palette.deadly);
      view.barFill.scale.x = view.barWidth * Math.max(0, enemy.hp / enemy.maxHp);
      if (view.band) view.band.visible = enemy.locked;
      view.punch = Math.max(0, view.punch - delta / 170);
      view.cast = Math.max(0, view.cast - delta / 520);
      const gait = GAIT_RATE[view.gait] ?? (enemy.kind === "boss" ? .62 : 1);
      // The position eases towards the rules' one, so he keeps stepping for a moment between ticks.
      view.stepping = moving ? 120 : Math.max(0, (view.stepping ?? 0) - delta);
      const stepping = view.stepping > 0 && !still;
      const before = Math.sin(view.walk);
      if (stepping) view.walk += delta / 140 * gait * (enemy.slow > 0 ? .5 : 1);
      // A boss shakes the wall with each footfall.
      if (enemy.kind === "boss" && stepping && before * Math.sin(view.walk) < 0) this.shakeBy(.05);
      if (view.punch > view.lastPunch) view.side = Math.random() < .5 ? -1 : 1;
      view.lastPunch = view.punch;
      const squash = Math.sin(view.punch * Math.PI) * .14;
      view.figure.scale.set(view.size * (1 + squash * .5), view.size * (1 - squash), view.size * (1 + squash * .5));
      // When a wound-up attack lets go, the arm comes down.
      const drawing = game.drawing(enemy);
      if (view.drawn > .6 && drawing === 0) view.strike = 1;
      view.drawn = drawing;
      view.strike = Math.max(0, view.strike - delta / 260);
      // Knocked back by a full draw: thrown off his stride, then he catches up.
      if (view.shove) {
        view.shove = Math.max(0, view.shove - delta / 260);
        view.figure.position.z = -Math.sin(view.shove * Math.PI) * .34;
      }
      poseSoldier(view, { gait: view.gait, walk: view.walk, moving: stepping, drawing, strike: view.strike, cast: view.cast, punch: view.punch, side: view.side, clock: this.clock, still });
      if (enemy.kind === "boss") this.poseBoss(view, enemy, drawing);
      this.moveKind(view, enemy, delta);
      // A boss drops in and lands hard.
      if (view.enter > 0) {
        view.enter = Math.max(0, view.enter - delta / 750);
        view.figure.position.y += view.enter ** 2 * 3.5;
        view.arms.forEach(arm => { arm.rotation.z += (arm.position.x < 0 ? -1 : 1) * view.enter * 1.6; });
        if (view.enter === 0) {
          this.shakeBy(.45);
          this.ring(view.group.position.x, view.group.position.z, 0xffb347, 2.4);
          this.burst(view.group.position.x, view.group.position.z, this.dustLook ??= toon({ color: 0xcbb58a }), 24, { power: 1.1, height: .1, size: [.05, .13] });
        }
      }
      if (view.lantern) view.lantern.scale.setScalar(1 + view.cast * .8);
      const struck = this.clock < view.flashUntil;
      for (const line of view.outlines) line.material = struck ? flashOutline : outlineMaterial;
      const rage = enemy.kind === "boss" && enemy.phase === 2;
      view.cloth.emissive.setHex(struck ? 0x806040 : enemy.slow > 0 ? 0x1d4a66 : enemy.burn > 0 ? 0x6a2a00 : view.cast ? 0x1d5a2a : enemy.decoy ? 0x3a1a5a : rage ? 0x6a0d06 : 0);
      // A shadow flickers, which is how a sharp eye tells it from Sir Guy.
      view.cloth.emissiveIntensity = struck ? 1 : enemy.slow > 0 || enemy.burn > 0 ? .8 : enemy.decoy ? (still ? .8 : .5 + Math.sin(this.clock / 110) * .45) : rage ? .8 : view.cast;
      if (enemy.burn > 0 && Math.random() < delta / 120) this.burst(x, z, this.flameLook, 1, { rise: true, height: .9, size: [.04, .08] });
    }
    // The fallen tumble, fly back, or buckle at the knees, then sink away.
    for (let index = this.dying.length - 1; index >= 0; index -= 1) {
      const item = this.dying[index];
      item.t += delta / 600;
      const { view, t, spin, way } = item;
      const { figure, group } = view;
      const fall = Math.min(1, t * 1.6);
      let lift = 0;
      if (way === "fly") {
        figure.rotation.x = -fall * 2.6;
        group.position.z = item.z - Math.min(1, t * 1.3) * .9;
        lift = Math.sin(Math.min(1, t * 1.3) * Math.PI) * .7;
        view.arms.forEach(arm => { arm.rotation.x = -2.4 * fall; });
      } else if (way === "kneel") {
        const sag = Math.min(1, t * 2.6);
        view.legs.forEach((leg, side) => {
          leg.rotation.x = -.5 * sag;
          view.knees[side].rotation.x = 1.9 * sag;
        });
        figure.position.y = -.2 * sag * view.size;
        figure.rotation.x = Math.max(0, t - .4) * 2.2 > 1.4 ? 1.4 : Math.max(0, t - .4) * 2.2;
        view.arms.forEach(arm => { arm.rotation.x = -.5 * sag; });
      } else if (way === "twirl") {
        figure.rotation.y = spin * 10 * Math.min(1, t * 1.4);
        figure.rotation.z = (spin < 0 ? -1 : 1) * fall * 1.45;
        lift = Math.sin(fall * Math.PI) * .3;
      } else {
        figure.rotation.x = -fall * 1.45;
        view.arms.forEach(arm => { arm.rotation.x = -1.8 * fall; });
      }
      group.rotation.y = way === "kneel" ? 0 : spin * t;
      group.position.y = item.y + lift - (t > .7 ? (t - .7) * 1.4 : 0);
      // Loose headgear pops off and tumbles.
      for (const hat of item.hats) {
        hat.position.x += spin * delta / 700;
        hat.position.y += (1.5 - t * 4.2) * delta / 600;
        hat.position.z -= delta / 1400;
        hat.rotation.x -= delta / 110;
      }
      view.base.visible = false;
      if (t >= 1.2) {
        this.scene.remove(group);
        this.dying.splice(index, 1);
      }
    }
  }

  // Each attack has its own wind-up, so it can be read before it lands.
  poseBoss(view, enemy, drawing) {
    const attack = enemy.charge ? "charge" : game.nextAttack(enemy);
    const d = attack ? drawing : 0;
    const [left, right] = view.arms;
    const { figure } = view;
    if (d > 0) {
      if (attack === "volley") right.rotation.x = -1.55 * d;
      else if (attack === "rain" || attack === "sweep") {
        left.rotation.x = right.rotation.x = -2.8 * d;
        left.rotation.z = -.3 * d;
        right.rotation.z = .3 * d;
      } else if (attack === "muster" || attack === "summon" || attack === "mirror") {
        left.rotation.z = -1.4 * d;
        right.rotation.z = 1.4 * d;
      } else if (attack === "ring" || attack === "spiral") {
        if (!reducedMotion.matches) figure.rotation.y = d * d * Math.PI * 2;
      } else if (attack === "charge") {
        figure.rotation.x = .5 * d;
        right.rotation.x = .7 * d;
      } else if (attack === "throw") {
        figure.rotation.y = -.8 * d;
        left.rotation.x = .9 * d;
      } else if (attack === "leap") {
        figure.position.y -= .2 * d;
        figure.scale.y *= 1 - .18 * d;
      }
    }
    view.tell.material.color.setHex(TELL[attack] ?? 0xff3b25);
    view.tell.material.opacity = d * .85;
    view.tell.scale.setScalar(1.5 - d * .4);
    if (!view.shield) return;
    // The Black Knight's shield: gone while it flies, lowered while he catches his breath.
    view.shield.visible = !this.game.bolts.some(bolt => bolt.shield && bolt.owner === enemy.id);
    const open = enemy.open > 0;
    view.shield.position.y = open ? view.shieldY - .22 : view.shieldY;
    view.shield.rotation.x = open ? -1.1 : 0;
    if (open) figure.rotation.x += .22;
  }

  // Caltrops: dim while they settle, then ringed in red.
  drawTraps() {
    const traps = new Set(this.game.traps ?? []);
    for (const [trap, group] of this.trapViews) {
      if (traps.has(trap)) continue;
      this.scene.remove(group);
      this.trapViews.delete(trap);
    }
    for (const trap of traps) {
      let group = this.trapViews.get(trap);
      if (!group) {
        group = new THREE.Group();
        this.trapKit ??= { spike: new THREE.ConeGeometry(.055, .22, 5), rim: new THREE.RingGeometry(.82, 1, 24), steel: toon({ color: 0x2c2f36 }) };
        for (const [dx, dz] of [[0, 0], [-.13, .09], [.13, .08], [-.08, -.12], [.1, -.11]]) {
          const spike = new THREE.Mesh(this.trapKit.spike, this.trapKit.steel);
          spike.position.set(dx, .11, dz);
          group.add(spike);
        }
        const rim = new THREE.Mesh(this.trapKit.rim, this.markRim);
        rim.rotation.x = -Math.PI / 2;
        rim.scale.setScalar(trap.radius / 60);
        rim.position.y = .02;
        group.add(rim);
        group.userData.rim = rim;
        group.position.set(worldX(trap.x), lift(trap.y), worldZ(trap.y));
        this.scene.add(group);
        this.trapViews.set(trap, group);
      }
      group.userData.rim.visible = trap.total - trap.timer >= game.TRAP.arm;
    }
  }

  syncArrows() {
    const blend = this.pendingTicks / TICK;
    const present = new Set(this.game.arrows);
    for (const [arrow, mesh] of this.arrowViews) {
      if (present.has(arrow)) continue;
      this.scene.remove(mesh);
      this.arrowViews.delete(arrow);
    }
    const key = this.game.perks.fire ? "arrow-fire" : this.game.perks.pierce ? "arrow-pierce" : this.game.perks.power ? "arrow-gold" : "arrow";
    for (const arrow of this.game.arrows) {
      let mesh = this.arrowViews.get(arrow);
      if (!mesh) {
        this.arrowViews.set(arrow, mesh = this.makeArrow(key));
        // A streak behind it: long and gold for a full draw.
        const long = arrow.drawn ? 1.15 : .6;
        const streak = new THREE.Mesh(new THREE.ConeGeometry(arrow.drawn ? .085 : .045, long, 8, 1, true),
          arrow.drawn ? (this.goldStreak ??= streakLook(0xffc93c, .45)) : (this.paleStreak ??= streakLook(0xfff4d0, .22)));
        streak.rotation.z = Math.PI / 2;
        streak.position.x = -.22 - long / 2;
        mesh.add(streak);
        if (arrow.drawn) mesh.scale.setScalar(1.3);
      }
      mesh.position.set(worldX(arrow.x + arrow.vx * blend), flight(arrow.y + arrow.vy * blend), worldZ(arrow.y + arrow.vy * blend));
      mesh.rotation.y = Math.atan2(-arrow.vy, arrow.vx);
      if (this.wornLooks?.trail && !reducedMotion.matches && Math.random() < .2) this.burst(worldX(arrow.x), worldZ(arrow.y), this.wornLooks.trailStyle === "snow" && Math.random() < .5 ? this.snowLook : this.wornLooks.trailStyle === "phoenix" && Math.random() < .5 ? this.goldLook : this.trailLook, this.wornLooks.trailStyle ? 2 : 1, { power: .15, height: .75, size: [.04, .08] });
    }
    // Enemy bolts: dark, with a red tip so they stand out.
    const bolts = new Set(this.game.bolts);
    for (const [bolt, mesh] of this.boltViews) {
      if (bolts.has(bolt)) continue;
      this.scene.remove(mesh);
      this.boltViews.delete(bolt);
    }
    for (const bolt of this.game.bolts) {
      let mesh = this.boltViews.get(bolt);
      if (!mesh && bolt.shield) {
        // The thrown shield spins flat as it flies.
        mesh = new THREE.Group();
        mesh.add(new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, .07, 6), this.boltLook), new THREE.Mesh(new THREE.BoxGeometry(.46, .09, .08), this.boltTip));
        this.scene.add(mesh);
        this.boltViews.set(bolt, mesh);
      }
      if (!mesh) {
        mesh = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .5, 5), this.boltLook);
        shaft.rotation.z = Math.PI / 2;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(.08, .18, 6), this.boltTip);
        tip.rotation.z = -Math.PI / 2;
        tip.position.x = .32;
        mesh.add(shaft, tip);
        this.scene.add(mesh);
        this.boltViews.set(bolt, mesh);
      }
      mesh.position.set(worldX(bolt.x + bolt.vx * blend), flight(bolt.y + bolt.vy * blend) + .05, worldZ(bolt.y + bolt.vy * blend));
      mesh.rotation.y = bolt.shield ? this.clock / 70 : Math.atan2(-bolt.vy, bolt.vx);
    }
  }

  // A red line on the ground warns where a bowman is about to shoot.
  drawWarnings() {
    // Only aimed attacks draw a line to the archer; the others show their own signs.
    const aiming = this.game.enemies.filter(enemy => game.drawing(enemy) > 0
      && (enemy.kind !== "boss" || enemy.charge || enemy.decoy || ["volley", "throw", "charge"].includes(game.nextAttack(enemy))));
    while (this.warnings.length < aiming.length) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, .07), this.warnLook.clone());
      mesh.rotation.x = -Math.PI / 2;
      this.scene.add(mesh);
      this.warnings.push(mesh);
    }
    const hero = this.game.hero;
    this.warnings.forEach((mesh, index) => {
      const enemy = aiming[index];
      mesh.visible = Boolean(enemy) && this.playing;
      if (!mesh.visible) return;
      const fromX = worldX(enemy.x);
      const fromZ = worldZ(enemy.y);
      const toX = worldX(hero.x);
      const toZ = worldZ(hero.y);
      const length = Math.hypot(toX - fromX, toZ - fromZ);
      mesh.position.set((fromX + toX) / 2, .03, (fromZ + toZ) / 2);
      mesh.scale.set(length, 1 + game.drawing(enemy) * 2, 1);
      mesh.rotation.z = Math.atan2(-(toZ - fromZ), toX - fromX);
      mesh.material.opacity = .25 + game.drawing(enemy) * .55;
    });
  }

  // Spots a boss has marked: a red disc that fills up until it lands.
  // Oil along the foot of the wall, fire where the rain falls, and the ballista's flash.
  drawZones(delta) {
    const present = new Set(this.game.zones);
    for (const [zone, view] of this.zoneViews) {
      if (present.has(zone)) continue;
      this.scene.remove(view.group);
      this.zoneViews.delete(zone);
    }
    for (const zone of this.game.zones) {
      let view = this.zoneViews.get(zone);
      if (!view) {
        const group = new THREE.Group();
        const look = new THREE.MeshBasicMaterial({ color: zone.kind === "oil" ? 0xff7a1c : 0xff4a1c, transparent: true, opacity: .4, depthWrite: false });
        const fill = zone.kind === "oil"
          ? new THREE.Mesh(new THREE.PlaneGeometry(zone.w / 60, zone.h / 60), look)
          : new THREE.Mesh(new THREE.CircleGeometry(zone.r / 60, 28), look);
        fill.rotation.x = -Math.PI / 2;
        group.add(fill);
        group.position.set(worldX(zone.x), .05, worldZ(zone.y));
        this.scene.add(group);
        this.zoneViews.set(zone, view = { group, look });
        if (zone.kind === "rain") this.addRain(view, zone.r / 60);
        else this.addOil(view, zone);
      }
      const left = zone.timer / zone.total;
      view.look.opacity = Math.min(.45, left * 1.6) * (.75 + Math.sin(this.clock / 90) * .25);
      if (view.drops) this.drawRain(view, zone, delta);
      if (view.pots) this.drawOil(view, zone, delta);
    }
    this.drawEngines(delta);
    for (const beam of this.beams) {
      beam.life -= delta;
      beam.mesh.material.opacity = Math.max(0, beam.life / 320) * .95;
      beam.mesh.scale.y = beam.mesh.scale.z = Math.max(.1, beam.life / 320);
      if (beam.life <= 0) this.scene.remove(beam.mesh);
    }
    this.beams = this.beams.filter(beam => beam.life > 0);
  }

  // Fire Rain: burning arrows slant down into the marked circle and set the ground alight.
  addRain(view, radius) {
    this.rainKit ??= {
      shaft: new THREE.CylinderGeometry(.028, .028, .62, 5),
      head: new THREE.ConeGeometry(.07, .16, 6).rotateX(Math.PI),
      trail: new THREE.ConeGeometry(.09, .9, 6, 1, true),
      flame: new THREE.ConeGeometry(.09, .34, 6).translate(0, .17, 0),
      wood: toon({ color: 0x5a3418 }),
      hot: new THREE.MeshBasicMaterial({ color: 0xffe08a }),
      fire: new THREE.MeshBasicMaterial({ color: 0xff7a1c, transparent: true, opacity: .75, depthWrite: false, blending: THREE.AdditiveBlending })
    };
    const kit = this.rainKit;
    const still = reducedMotion.matches;
    const spot = () => {
      const angle = Math.random() * Math.PI * 2;
      const reach = Math.sqrt(Math.random()) * radius;
      return [Math.cos(angle) * reach, Math.sin(angle) * reach];
    };
    // They come from over the wall, so they lean away from the archer as they fall.
    const fall = new THREE.Vector3(0, -HEIGHT, -SLANT).normalize();
    const lean = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), fall);
    view.drops = Array.from({ length: still ? 6 : 26 }, (_, index) => {
      const arrow = new THREE.Group();
      const head = new THREE.Mesh(kit.head, kit.hot);
      head.position.y = -.36;
      const trail = new THREE.Mesh(kit.trail, kit.fire);
      trail.position.y = .62;
      arrow.add(new THREE.Mesh(kit.shaft, kit.wood), head, trail);
      arrow.quaternion.copy(lean);
      arrow.visible = false;
      view.group.add(arrow);
      return { arrow, spot: spot(), t: -index / 22 - .15 };
    });
    view.flames = Array.from({ length: still ? 5 : 16 }, () => {
      const flame = new THREE.Mesh(kit.flame, kit.fire);
      const [x, z] = spot();
      flame.position.set(x, 0, z);
      view.group.add(flame);
      return { flame, phase: Math.random() * 6 };
    });
    view.spot = spot;
    view.age = 0;
    view.risers = Array.from({ length: still ? 1 : 5 }, () => {
      const arrow = view.drops[0].arrow.clone();
      arrow.scale.setScalar(1.35);
      view.group.add(arrow);
      return arrow;
    });
    view.volley = null;
  }

  drawRain(view, zone, delta) {
    const still = reducedMotion.matches;
    const origin = view.group.position;
    const { root } = this.archer;
    const DRAW = 190, RISE = 500, HUSH = 380, FALL = 430, GAP = 9, EVERY = 1750, FAR = 15;
    view.age += delta;
    // Straight up the screen, whatever the tilt of the camera: the arrows leave the picture.
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    // No new volley once there is not time left for it to land.
    if ((!view.volley || view.age - view.volley.start >= EVERY) && zone.timer > 105) {
      view.volley = {
        start: view.age,
        from: null,
        spots: view.drops.map(() => { const [x, z] = view.spot(); return new THREE.Vector3(x, 0, z); }),
        landed: new Set()
      };
    }
    const volley = view.volley;
    if (!volley) return;
    const local = view.age - volley.start;
    // He turns to the target, leans back to draw, and only then looses at the sky.
    if (local < DRAW + RISE) this.sky = { at: this.clock, facing: Math.atan2(root.position.z - origin.z, origin.x - root.position.x) - Math.PI / 2, amount: Math.min(1, (DRAW + RISE - local) / 140) };
    // The arrows start exactly where the one on his string is.
    if (!volley.from && local >= DRAW) {
      volley.from = this.archer.nocked.getWorldPosition(new THREE.Vector3()).sub(origin);
      this.recoil = 1;
    }
    const pointUp = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), up);
    const pointDown = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), up.clone().negate());
    view.risers.forEach((arrow, index) => {
      const t = (local - DRAW) / RISE - index * .018;
      arrow.visible = Boolean(volley.from) && t >= 0 && t < 1;
      if (!arrow.visible) return;
      // One tight bundle off the bow; it only fans out high up.
      const spread = (index - (view.risers.length - 1) / 2) * t * t * t * .7;
      arrow.position.copy(volley.from).addScaledVector(up, t * (.35 + .65 * t) * FAR);
      arrow.position.x += spread;
      arrow.scale.setScalar(.8 + Math.min(1, t * 3) * .55);
      arrow.quaternion.copy(pointUp);
    });
    // A quiet sky, then they come back down onto the whole circle.
    view.drops.forEach((drop, index) => {
      const to = volley.spots[index];
      const t = (local - DRAW - RISE - HUSH - index * GAP) / FALL;
      drop.arrow.visible = t >= 0 && t < 1;
      if (drop.arrow.visible) {
        drop.arrow.position.copy(to).addScaledVector(up, (1 - t) * FAR);
        drop.arrow.quaternion.copy(pointDown);
      }
      if (t >= 1 && !volley.landed.has(index)) {
        volley.landed.add(index);
        if (!still) this.burst(origin.x + to.x, origin.z + to.z, this.flameLook, 3, { power: .55, height: .12, size: [.04, .09] });
      }
    });
    const left = Math.min(1, zone.timer / 40, Math.max(0, (view.age - 1450) / 300));
    for (const { flame, phase } of view.flames) {
      const flicker = reducedMotion.matches ? .8 : .7 + Math.sin(this.clock / 70 + phase) * .3;
      flame.scale.set(left, left * flicker * 1.4, left);
    }
  }

  // Boiling Oil: cauldrons tip over the parapet, the oil pours down, then the pool boils and steams.
  addOil(view, zone) {
    this.oilKit ??= {
      pot: new THREE.LatheGeometry([[.001, 0], [.2, .02], [.3, .14], [.31, .3], [.26, .4], [.28, .44]].map(([x, y]) => new THREE.Vector2(x, y)), 20),
      rim: new THREE.TorusGeometry(.28, .04, 8, 24).rotateX(Math.PI / 2),
      surface: new THREE.CircleGeometry(.25, 20).rotateX(-Math.PI / 2),
      ball: new THREE.SphereGeometry(1, 10, 8),
      iron: toon({ color: 0x2f2b2e }),
      oil: new THREE.MeshBasicMaterial({ color: 0xffa51f }),
      hot: new THREE.MeshBasicMaterial({ color: 0xffd45c }),
      steam: new THREE.MeshBasicMaterial({ color: 0xf4efe6, transparent: true, opacity: .28, depthWrite: false })
    };
    const kit = this.oilKit;
    const wall = worldZ(game.GATE_Y) - view.group.position.z;
    const mesh = (geometry, material, parent = view.group) => {
      const made = new THREE.Mesh(geometry, material);
      parent.add(made);
      return made;
    };
    view.age = 0;
    view.wall = wall;
    view.pots = [.2, .5, .8].map(share => {
      const pot = new THREE.Group();
      mesh(kit.pot, kit.iron, pot).material.side = THREE.DoubleSide;
      mesh(kit.rim, kit.iron, pot).position.y = .44;
      mesh(kit.surface, kit.oil, pot).position.y = .38;
      pot.position.set(worldX(game.WIDTH * share) - view.group.position.x, WALK + .3, wall - .02);
      return pot;
    });
    view.pots.forEach(pot => view.group.add(pot));
    view.stream = view.pots.flatMap(pot => Array.from({ length: reducedMotion.matches ? 4 : 14 }, (_, index) => {
      const drop = mesh(kit.ball, index % 3 ? kit.oil : kit.hot);
      drop.visible = false;
      return { drop, pot, offset: index / 14, sway: random(-.07, .07) };
    }));
    const onPool = () => [random(-.5, .5) * zone.w / 60, random(-.5, .5) * zone.h / 60];
    view.bubbles = Array.from({ length: reducedMotion.matches ? 6 : 34 }, (_, index) => ({ drop: mesh(kit.ball, index % 4 ? kit.oil : kit.hot), at: onPool(), t: Math.random(), rate: random(380, 800) }));
    view.puffs = Array.from({ length: reducedMotion.matches ? 0 : 14 }, () => ({ drop: mesh(kit.ball, kit.steam), at: onPool(), t: Math.random(), rate: random(1100, 1900) }));
    view.onPool = onPool;
  }

  drawOil(view, zone, delta) {
    view.age += delta;
    const age = view.age;
    const tipped = Math.min(1, Math.max(0, (age - 180) / 260));
    const pouring = age > 380 && age < 2300;
    const gone = Math.max(0, (age - 2500) / 350);
    for (const pot of view.pots) {
      // They swell into place, tip forward, and sink behind the wall when empty.
      pot.visible = gone < 1;
      pot.scale.setScalar(Math.max(.01, Math.min(1, age / 180) * (1 - gone)));
      pot.rotation.x = -1.35 * tipped * (1 - Math.min(1, gone * 2));
    }
    for (const { drop, pot, offset, sway } of view.stream) {
      const t = (age / 420 + offset) % 1;
      drop.visible = pouring && age - 380 > t * 420;
      if (!drop.visible) continue;
      drop.position.set(pot.position.x + sway * t * 6, (WALK + .72) * (1 - t * t) + Math.sin(Math.PI * t) * .55, view.wall - .3 - t * 1.55);
      drop.scale.set(.11 + t * .04, .17, .11 + t * .04);
      if (t > .93 && Math.random() < .12) this.burst(view.group.position.x + pot.position.x, view.group.position.z + view.wall - 1.85, this.oilKit.oil, 2, { power: .5, height: .1, size: [.04, .08] });
    }
    const heat = Math.min(1, Math.max(0, (age - 500) / 500), zone.timer / 50);
    for (const bubble of view.bubbles) {
      bubble.t += delta / bubble.rate;
      if (bubble.t >= 1) { bubble.t = 0; bubble.at = view.onPool(); }
      const size = .03 + bubble.t * .16;
      bubble.drop.position.set(bubble.at[0], size * .3, bubble.at[1] - .45);
      bubble.drop.scale.set(size * heat + .001, size * .7 * heat + .001, size * heat + .001);
    }
    for (const puff of view.puffs) {
      puff.t += delta / puff.rate;
      if (puff.t >= 1) { puff.t = 0; puff.at = view.onPool(); }
      const size = (.07 + puff.t * .2) * (1 - puff.t * puff.t) * heat + .001;
      puff.drop.position.set(puff.at[0] + puff.t * .2, .1 + puff.t * 1.7, puff.at[1] - .45);
      puff.drop.scale.setScalar(size);
    }
  }

  // Ballista: the engine rises on the wall, its arms snap forward, and a great bolt tears down the line.
  fireBallista(x, y, angle) {
    const wood = toon({ color: 0x7a4a22 });
    const iron = toon({ color: 0x8f99a3 });
    const cord = new THREE.MeshBasicMaterial({ color: 0xf6ecd2 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending });
    const part = (parent, geometry, material, px = 0, py = 0, pz = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(px, py, pz);
      parent.add(mesh);
      return mesh;
    };
    // Everything points along +x, then turns to the aim.
    const engine = new THREE.Group();
    part(engine, new THREE.BoxGeometry(1.25, .16, .26), wood, 0, 0, 0);
    part(engine, new THREE.BoxGeometry(.18, .5, .18), wood, -.15, -.28, 0);
    part(engine, new THREE.BoxGeometry(.6, .08, .6), wood, -.15, -.52, 0);
    const arms = [-1, 1].map(side => {
      const arm = new THREE.Group();
      arm.position.set(.45, .02, side * .12);
      part(arm, new THREE.BoxGeometry(.11, .11, .85), wood, 0, 0, side * .42);
      part(arm, new THREE.SphereGeometry(.085, 8, 6), iron, 0, 0, side * .84);
      part(arm, new THREE.CylinderGeometry(.014, .014, 1.05, 5).rotateX(Math.PI / 2), cord, -.3, 0, side * .4).rotation.y = side * .55;
      engine.add(arm);
      return { arm, side };
    });
    const bolt = new THREE.Group();
    part(bolt, new THREE.CylinderGeometry(.06, .06, 1.7, 8).rotateZ(Math.PI / 2), wood);
    part(bolt, new THREE.ConeGeometry(.17, .46, 8).rotateZ(-Math.PI / 2), iron, 1.05);
    for (const turn of [0, Math.PI / 2]) part(bolt, new THREE.BoxGeometry(.36, .3, .025), glow, -.75).rotation.x = turn;
    const trail = part(bolt, new THREE.ConeGeometry(.2, 3.2, 10, 1, true).rotateZ(Math.PI / 2), glow, -2.3);
    const base = new THREE.Vector3(worldX(x) + Math.cos(angle) * .55, lift(y) + .72, worldZ(y) - Math.sin(angle) * .55);
    const ahead = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
    for (const thing of [engine, bolt]) {
      thing.position.copy(base);
      thing.rotation.y = angle;
      this.scene.add(thing);
    }
    this.engines.push({ engine, bolt, trail, arms, base, ahead, age: 0, dust: 0 });
  }

  drawEngines(delta) {
    for (const siege of this.engines) {
      siege.age += delta;
      const { engine, bolt, trail, arms, base, ahead } = siege;
      // Draw back for a moment, then loose.
      const loose = Math.max(0, siege.age - 170);
      const snap = loose ? Math.min(1, loose / 70) : -Math.min(1, siege.age / 170);
      for (const { arm, side } of arms) arm.rotation.y = side * (loose ? .5 - snap * .75 : .5 * -snap);
      const sink = Math.max(0, (siege.age - 700) / 300);
      engine.scale.setScalar(Math.max(.01, Math.min(1, siege.age / 120) * (1 - sink)));
      const run = loose * .03;
      bolt.position.copy(base).addScaledVector(ahead, loose ? run : -siege.age / 700);
      bolt.visible = run < 16;
      trail.visible = loose > 30;
      while (bolt.visible && siege.dust < run) {
        siege.dust += 1.6;
        const at = base.clone().addScaledVector(ahead, siege.dust);
        this.burst(at.x, at.z, this.sparkLook, 4, { power: .6, height: .55, size: [.04, .09] });
      }
      if (sink >= 1 && !bolt.visible) {
        this.scene.remove(engine, bolt);
        siege.done = true;
      }
    }
    this.engines = this.engines.filter(siege => !siege.done);
  }

  drawMarks() {
    const present = new Set(this.game.marks);
    for (const [mark, view] of this.markViews) {
      if (present.has(mark)) continue;
      this.scene.remove(view.group);
      this.markViews.delete(mark);
    }
    for (const mark of this.game.marks) {
      let view = this.markViews.get(mark);
      if (!view) {
        const group = new THREE.Group();
        const rim = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 32), this.markRim);
        const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 32), this.markLook);
        rim.rotation.x = fill.rotation.x = -Math.PI / 2;
        group.add(rim, fill);
        group.position.set(worldX(mark.x), lift(mark.y) + .04, worldZ(mark.y));
        group.scale.setScalar(mark.radius / 60);
        this.scene.add(group);
        this.markViews.set(mark, view = { group, fill });
      }
      view.fill.scale.setScalar(Math.max(.05, 1 - mark.timer / mark.total));
    }
  }

  // A runner that has set off blows up where it meets the wall. The half circle on the walk is the
  // reach of that blow, and it fills as the runner comes closer.
  drawLandings() {
    const charging = new Map(this.game.enemies.filter(enemy => enemy.kind === "runner" && enemy.charge && enemy.charge.vy > 0).map(enemy => [enemy.id, enemy]));
    for (const [id, group] of this.landViews) {
      if (charging.has(id)) continue;
      this.scene.remove(group);
      this.landViews.delete(id);
    }
    // The same reach as the rules use: the runner, the archer and the blow.
    const reach = (game.KINDS.runner.radius + game.HERO.radius + 50) / 60;
    for (const [id, enemy] of charging) {
      let group = this.landViews.get(id);
      if (!group) {
        group = new THREE.Group();
        const rim = new THREE.Mesh(new THREE.RingGeometry(.94, 1, 32, 1, Math.PI, Math.PI), this.landRim);
        const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 32, Math.PI, Math.PI), this.landLook);
        rim.rotation.x = fill.rotation.x = -Math.PI / 2;
        rim.renderOrder = fill.renderOrder = 5;
        group.add(rim, fill);
        const x = enemy.x + enemy.charge.vx * (game.GATE_Y - enemy.y) / enemy.charge.vy;
        group.position.set(worldX(x), WALK + .04, worldZ(game.GATE_Y));
        group.scale.setScalar(reach);
        group.userData = { fill };
        this.scene.add(group);
        this.landViews.set(id, group);
      }
      const { fill } = group.userData;
      const from = enemy.stopAt;
      fill.scale.setScalar(Math.max(.05, Math.min(1, (enemy.y - from) / (game.GATE_Y - from || 1))));
    }
  }

  // Dots along the aim, bouncing off the walls, up to the first raider in the way.
  drawGuide() {
    this.dots.forEach(dot => { dot.visible = false; });
    this.target.visible = false;
    const aim = this.aim();
    if (aim < 0 || !this.playing || this.game.phase !== "play") return;
    const hero = this.game.hero;
    let x = hero.x;
    let y = hero.y - 10;
    let vx = Math.cos(aim * Math.PI / 1800) * 12;
    let vy = -Math.sin(aim * Math.PI / 1800) * 12;
    let bounced = false;
    const drift = reducedMotion.matches ? 0 : Math.floor(this.clock / 70) % 3;
    let shown = 0;
    for (let index = 1; index < 120 && shown < this.dots.length; index += 1) {
      x += vx;
      y += vy;
      if (x < 4 || x > game.WIDTH - 4) { vx = -vx; bounced = true; }
      if (y < 4) { vy = -vy; bounced = true; }
      if (y > game.HEIGHT) break;
      const struck = this.game.enemies.find(enemy => (enemy.x - x) ** 2 + (enemy.y - y) ** 2 < (enemy.radius + 4) ** 2);
      if (struck) {
        this.target.visible = true;
        this.target.position.set(worldX(x), lift(y) + .03, worldZ(y));
        break;
      }
      if (index % 3 !== drift) continue;
      const dot = this.dots[shown++];
      dot.visible = true;
      const full = this.game.bow && this.game.hero.draw >= game.fullDraw(this.game);
      dot.material = full ? (this.fullLook ??= new THREE.MeshBasicMaterial({ color: 0xffd35c, transparent: true })) : bounced ? this.afterLook : this.dotLook;
      dot.material.opacity = full ? 1 : hero.moving && !this.game.bow ? .3 : .7;
      dot.scale.setScalar(1);
      dot.position.set(worldX(x), lift(y) + .03, worldZ(y));
    }
  }

  // Legend of Sherwood: gold light and leaves where he steps, and a golden burst when he dodges.
  legendSteps(delta, hero, at) {
    const leaves = this.laurelLook ??= toon({ color: 0x3fae57 });
    if (this.roll && this.roll <= delta / 300) {
      this.burst(at.x, at.z, this.goldLook, 22, { rise: true, height: .25, size: [.05, .11] });
      this.burst(at.x, at.z, leaves, 16, { power: 1.1, height: .5, size: [.06, .12] });
      if (!this.legendRing) {
        this.legendRing = new THREE.Mesh(new THREE.RingGeometry(.42, .55, 48).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xffd35c, transparent: true, depthWrite: false }));
        this.legendRing.userData.age = 0;
        this.scene.add(this.legendRing);
      }
      this.legendRing.position.set(at.x, WALK + .04, at.z);
      this.legendRing.userData.age = 0;
    }
    if (!hero.moving) return;
    if (Math.random() < delta / 45) this.burst(at.x, at.z, this.goldLook, 1, { rise: true, height: .08, size: [.04, .08] });
    if (Math.random() < delta / 90) this.burst(at.x, at.z, leaves, 1, { power: .3, height: .25, size: [.05, .09] });
  }

  drawHero(delta) {
    const hero = this.game.hero;
    const { root, nocked } = this.archer;
    const still = reducedMotion.matches;
    this.recoil = Math.max(0, this.recoil - delta / 110);
    // Drawn by hand, the string follows the draw, moving or not.
    const drawn = this.game.bow && hero.draw > 0;
    const target = drawn ? Math.min(1, hero.draw / game.fullDraw(this.game)) : hero.moving ? 0 : this.game.bow && this.game.input[2] >= 0 ? 0 : 1 - this.recoil;
    this.pull += (target - this.pull) * Math.min(1, delta / 60);
    this.drawRing(drawn ? hero.draw : 0, root.position);
    this.cheer = Math.max(0, this.cheer - delta);
    if (this.fall) this.fall = Math.min(1, this.fall + delta / 520);
    // The roll is over in the rules within a fifth of a second; it is shown a little longer, so it reads.
    if (hero.dash > 0 && !this.wasDashing) this.roll = .001;
    this.wasDashing = hero.dash > 0;
    if (this.roll) this.roll = this.roll >= 1 ? 0 : Math.min(1, this.roll + delta * (this.slow > 0 ? .55 : 1) / 340);
    root.position.x += (worldX(hero.x) - root.position.x) * Math.min(1, delta / 40);
    root.position.z += (worldZ(hero.y) - root.position.z) * Math.min(1, delta / 40);
    // Facing: where he runs, or the raider he shoots at.
    const [dx, dy] = this.game.input;
    const facing = hero.moving && !drawn ? Math.atan2(-dy, dx) : hero.aim;
    // Fire Rain is loosed at the sky: see drawRain.
    const sky = this.sky && this.clock - this.sky.at < 100 && !hero.moving ? this.sky : null;
    let turn = (sky ? sky.facing : facing - Math.PI / 2) - root.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    root.rotation.y += turn * Math.min(1, delta / (this.roll ? 25 : 70));
    this.run = (this.run ?? 0) + (hero.moving && !still ? delta / 90 : 0);
    root.position.y = WALK + (this.cheer && !still ? Math.abs(Math.sin(this.cheer / 170)) * .25 : 0);
    // He blinks while he cannot be hurt again.
    root.visible = hero.hurt === 0 || Math.floor(this.clock / 80) % 2 === 0 || !this.playing;
    // Dust behind a roll.
    if (this.roll && !still && Math.random() < .6) this.burst(root.position.x, root.position.z, this.dustLook ??= toon({ color: 0xcbb58a }), 2, { power: .35, height: .06, size: [.04, .09] });
    if (this.costume.hem.visible && !still) this.legendSteps(delta, hero, root.position);
    if (this.legendRing) {
      const age = this.legendRing.userData.age += delta;
      this.legendRing.visible = age < 450;
      this.legendRing.scale.setScalar(.3 + age / 260);
      this.legendRing.material.opacity = Math.max(0, 1 - age / 450);
    }
    // While reloading, the hand goes back to the quiver and no arrow is on the string.
    nocked.visible = (!hero.moving || drawn) && this.playing && !hero.reload && !this.roll;
    this.poseArcher({
      pull: this.pull, run: hero.moving && !this.roll ? this.run : null, reload: hero.reload > 0, roll: this.roll || 0,
      fall: this.fall, recoil: this.recoil, lean: sky ? -.95 * sky.amount : hero.moving ? .18 : 0, clock: this.clock, still
    });
  }

  // A ring at the archer's feet closes in as he draws: white, then gold while the shot is perfect.
  drawRing(draw, at) {
    if (!this.bowRing) {
      this.bowRing = new THREE.Mesh(new THREE.RingGeometry(.5, .6, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
      this.scene.add(this.bowRing);
    }
    this.bowRing.visible = draw > 0;
    if (!draw) return;
    const { min } = game.BOW;
    const full = game.fullDraw(this.game);
    const perfect = full + game.BOW.perfect - game.BOW.full;
    this.bowRing.position.set(at.x, WALK + .05, at.z);
    this.bowRing.scale.setScalar(2 - Math.min(1, draw / full));
    this.bowRing.material.color.set(draw < min ? 0x9aa3ad : draw < full ? 0xffffff : draw <= perfect ? 0xffd35c : 0xff9a3c);
    this.bowRing.material.opacity = draw < full ? .6 : .95;
  }

  drawQuiver() {
    const { arrows, reload, reloadTried, charged } = this.game.hero;
    const { ticks, from, to } = game.QUIVER;
    const size = game.quiverSize(this.game);
    const button = element("reloadButton");
    const label = reload ? "RELOAD" : `${arrows}/${size}`;
    if (button.textContent !== label) button.textContent = label;
    button.style.setProperty("--charge", `${(reload ? reload / ticks : arrows / size) * 100}%`);
    button.classList.toggle("ready", charged > 0);
    const meter = element("reloadMeter");
    meter.hidden = !reload || this.game.phase !== "play";
    if (meter.hidden) return;
    meter.style.setProperty("--from", `${from / ticks * 100}%`);
    meter.style.setProperty("--to", `${to / ticks * 100}%`);
    meter.style.setProperty("--at", `${reload / ticks * 100}%`);
    meter.classList.toggle("missed", reloadTried);
    const how = matchMedia("(pointer: coarse)").matches ? "TAP RELOAD" : `PRESS ${keyName(boundKeys.reload)}`;
    const hint = reloadTried ? "Missed, reloading…" : `${how} IN THE GOLD`;
    const text = element("reloadHint");
    if (text.textContent !== hint) text.textContent = hint;
  }

  drawHud() {
    const { hero, gate, gateMax, wave, waveLimit, level, xp, next, score } = this.game;
    element("hearts").innerHTML = Array.from({ length: hero.maxHp }, (_, index) => `<span class="${index < hero.hp ? "" : "lost"}">♥</span>`).join("");
    element("gateText").textContent = gate;
    element("gateBar").style.width = `${gate / gateMax * 100}%`;
    element("wave").textContent = waveLimit ? `${wave}/${waveLimit}` : `${wave} · ∞`;
    element("level").textContent = level;
    element("xpBar").style.width = `${Math.min(1, xp / next) * 100}%`;
    element("score").textContent = score.toLocaleString("en-US");
  }

  // ---------- Every frame ----------
  frame(now) {
    const delta = Math.min(100, now - this.last);
    this.last = now;
    this.clock += delta;
    if (!this.game) return;
    // A hit-stop holds the rules still; slow motion runs them at a quarter.
    if (this.freeze > 0) this.freeze -= delta;
    else if (this.playing && this.game.phase === "play") {
      this.pendingTicks += delta * (this.slow > 0 ? .3 : 1);
      const events = [];
      let steps = 0;
      while (this.pendingTicks >= TICK && this.game.phase === "play" && steps < 6) {
        game.step(this.game, this.move(), events);
        this.pendingTicks -= TICK;
        steps += 1;
      }
      if (steps === 6) this.pendingTicks = 0;
      events.forEach(event => this.play(event));
      if (events.length) this.drawHud();
    }
    this.slow = Math.max(0, this.slow - delta);
    if (this.actBlend < 1) {
      this.actBlend = Math.min(1, this.actBlend + delta / 1200);
      this.paintAct(this.act, this.actBlend);
    }
    this.drawSnow(delta);
    this.drawPlace(delta);
    this.drawSleigh(delta);
    this.syncEnemies(delta);
    this.drawField(delta);
    this.syncArrows();
    this.drawWarnings();
    this.drawMarks();
    this.drawTraps();
    this.drawLandings();
    this.drawZones(delta);
    this.drawGuide();
    const weaponButton = element("weaponButton");
    weaponButton.classList.toggle("has", Boolean(this.game.weapon));
    if (this.game.weapon) {
      const wait = this.game.weaponCool;
      weaponButton.textContent = game.PERKS.find(item => item.id === this.game.weapon).name.toUpperCase();
      weaponButton.classList.toggle("ready", wait === 0);
      weaponButton.style.setProperty("--charge", `${(1 - wait / game.weaponCooldown(this.game)) * 100}%`);
    }
    const ready = this.game.hero.dashCool === 0;
    this.drawQuiver();
    const dashButton = element("dashButton");
    dashButton.classList.toggle("ready", ready);
    dashButton.style.setProperty("--charge", `${(1 - this.game.hero.dashCool / game.dashCooldown(this.game)) * 100}%`);
    this.updateEffects(delta);
    this.drawHero(delta);
    for (const popup of this.popups) {
      if (popup.life <= 0) continue;
      popup.life -= delta;
      popup.at.y += delta * .0012;
      const point = this.toScreen(popup.at);
      popup.element.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
      popup.element.style.opacity = Math.min(1, popup.life / 200);
    }

    const back = Math.max(1, .9 / this.camera.aspect);
    const look = this.look.clone().setZ(this.look.z - (back - 1) * 1.6);
    this.camera.position.copy(look).add(this.view.clone().sub(this.look).multiplyScalar(back));
    this.scene.fog.near = 15 * back;
    this.scene.fog.far = 32 * back;
    this.camera.lookAt(look);
    this.camera.zoom += ((this.slow > 0 ? 1.06 : 1) - this.camera.zoom) * .1;
    this.camera.updateProjectionMatrix();
    this.shake = Math.max(0, this.shake - delta / 600);
    if (this.shake) {
      this.camera.position.x += random(-.5, .5) * this.shake * .4;
      this.camera.position.y += random(-.5, .5) * this.shake * .4;
    }
    for (const torch of this.torches) torch.flame.scale.y = 1 + Math.sin(this.clock / 90 + torch.light.position.x) * .15;
    this.renderer.render(this.scene, this.camera);
  }
}

const arena = new ActionArena(element("arena"));
function helpText() {
  return bowRun
  ? matchMedia("(pointer: coarse)").matches ? "Stick to move · hold and drag on the right to aim, let go to loose"
    : `Hold the mouse to draw, let go to loose · WASD to move · ${keyName(boundKeys.dodge)} to dodge`
  : matchMedia("(pointer: coarse)").matches
  ? "Drag to move · tap to aim · DODGE through danger"
  : `WASD to move · mouse to aim · ${keyName(boundKeys.dodge)} to dodge`;
}
// The keys are written under the two buttons.
function showKeys() {
  element("dashButton").dataset.key = keyName(boundKeys.dodge);
  element("weaponButton").dataset.key = keyName(boundKeys.weapon);
  element("dodgeKey").textContent = keyName(boundKeys.dodge);
  element("weaponKey").textContent = keyName(boundKeys.weapon);
  element("reloadButton").dataset.key = keyName(boundKeys.reload);
  element("reloadKey").textContent = keyName(boundKeys.reload);
}
element("help").textContent = helpText();
showKeys();
function showSound() {
  const button = element("soundButton");
  button.textContent = soundOn ? "🔊" : "🔇";
  button.setAttribute("aria-label", soundOn ? "Turn sound off" : "Turn sound on");
}
showSound();
element("soundButton").addEventListener("click", event => {
  // Space is the dodge key, so the button must not keep the focus.
  event.currentTarget.blur();
  soundOn = !soundOn;
  try {
    localStorage.setItem(SOUND_KEY, soundOn ? "on" : "off");
  } catch {
    // Kept until the page closes.
  }
  audio.setEnabled(soundOn);
  if (soundOn && arena.game.phase !== "over") {
    arena.musicOn = true;
    audio.music(arena.act);
  }
  showSound();
});
addEventListener("resize", () => arena.refresh());
globalThis.actionArena = arena;

// ---------- Daily and Rooms: the server plays the same inputs and keeps the score ----------
const params = new URLSearchParams(location.search);
const mode = ["daily", "room"].includes(params.get("mode")) ? params.get("mode") : "practice";
const online = { runId: null, sync: { tick: 0, sent: 0 }, busy: null, ended: false };
const SYNC_EVERY = 1000;

// The lobby passes the session in the address fragment, because storage can be blocked in the Funtico frame.
const carried = /(?:^#|&)s=([a-f\d-]{36})$/i.exec(location.hash)?.[1] ?? null;
if (carried) history.replaceState(null, "", location.pathname + location.search);

function sessionKey() {
  try {
    if (carried) sessionStorage.setItem("sherwood-volley-session", carried);
    return sessionStorage.getItem("sherwood-volley-session") || carried;
  } catch {
    return carried;
  }
}

// Back to the lobby, still signed in.
const lobbyUrl = () => (sessionKey() ? `./#s=${sessionKey()}` : "./");
// The settings menu holds the run while it is open.
let menuPause = null;
function releaseMenuPause() {
  if (menuPause === null) return;
  arena.playing = menuPause;
  menuPause = null;
}
addEventListener("settings", event => {
  if (!event.detail) return releaseMenuPause();
  if (menuPause !== null || !arena.playing) return;
  menuPause = true;
  arena.playing = false;
  arena.keys.clear();
  arena.dashHeld = arena.fireHeld = false;
});

// Leaving in the middle of a run asks first. The run is paused while the question is open.
let pausedFrom = null;

function keepPlaying() {
  element("leaveSheet").classList.remove("open");
  arena.playing = pausedFrom;
  pausedFrom = null;
}

function askToLeave() {
  const run = arena.game;
  const ranked = mode !== "practice";
  pausedFrom = arena.playing;
  arena.playing = false;
  arena.keys.clear();
  arena.dashHeld = arena.fireHeld = false;
  element("leaveScore").textContent = run.score.toLocaleString("en-US");
  element("leaveWave").textContent = `Wave ${run.wave} · ${run.kills} raiders down`;
  element("leaveText").textContent = !ranked ? "Your score and the Silver Arrows you earned are saved."
    : mode === "room" ? "Your score is sent to Funtico and this entry cannot be played again."
      : "This is your one Daily run for today; the score is sent as it stands.";
  element("leaveEnd").textContent = ranked ? "End run & send score" : "End run & save score";
  element("leaveLater").hidden = !ranked;
  element("leaveSheet").classList.add("open");
  element("leaveStay").focus();
}

// Setting the keys pauses the run. waitingFor is the action whose new key is awaited.
let waitingFor = null;
function closeKeys() {
  waitingFor = null;
  element("keysSheet").classList.remove("open");
  arena.playing = pausedFrom;
  pausedFrom = null;
}
function awaitKey(action) {
  waitingFor = action;
  showKeys();
  element("keysNote").textContent = "Press the new key…";
  element(`${action}Key`).textContent = "…";
}
element("keysButton").addEventListener("click", event => {
  event.currentTarget.blur();
  releaseMenuPause();
  if (pausedFrom !== null) return;
  pausedFrom = arena.playing;
  arena.playing = false;
  arena.keys.clear();
  arena.dashHeld = arena.fireHeld = false;
  element("keysNote").textContent = "Click a key to change it.";
  showKeys();
  element("keysSheet").classList.add("open");
  element("keysDone").focus();
});
element("keysDone").addEventListener("click", closeKeys);
element("keysReset").addEventListener("click", () => {
  waitingFor = null;
  saveKeys({ ...DEFAULT_KEYS });
});
for (const action of ["dodge", "weapon", "reload"]) element(`${action}Key`).addEventListener("click", () => awaitKey(action));
function saveKeys(keys) {
  boundKeys = keys;
  try {
    localStorage.setItem(KEYS_KEY, JSON.stringify(keys));
  } catch {
    // Kept until the page closes.
  }
  element("keysNote").textContent = "Saved.";
  element("help").textContent = helpText();
  showKeys();
}
addEventListener("keydown", event => {
  if (!waitingFor || !element("keysSheet").classList.contains("open") || event.code === "Escape") return;
  event.preventDefault();
  if (!event.code || TAKEN_KEYS.test(event.code)) {
    element("keysNote").textContent = "That key is already used. Try another.";
    return;
  }
  const keys = { ...boundKeys, [waitingFor]: event.code };
  // One key cannot do two things: the two actions swap.
  for (const other of Object.keys(keys)) {
    if (other !== waitingFor && keys[other] === event.code) keys[other] = boundKeys[waitingFor];
  }
  waitingFor = null;
  saveKeys(keys);
}, true);

document.querySelector("a.back").addEventListener("click", event => {
  releaseMenuPause();
  event.currentTarget.href = lobbyUrl();
  // Nothing to lose before the run starts or after it ends.
  const underway = arena.game.phase !== "over" && arena.game.tick > 0 && (mode === "practice" || (online.runId && !online.ended));
  if (!underway) return;
  event.preventDefault();
  if (pausedFrom === null) askToLeave();
});
element("leaveStay").addEventListener("click", keepPlaying);
addEventListener("keydown", event => {
  if (event.key !== "Escape" || pausedFrom === null) return;
  if (element("keysSheet").classList.contains("open")) closeKeys();
  else keepPlaying();
});
// Ranked runs may also be left unfinished and picked up from the lobby.
element("leaveLater").addEventListener("click", async () => {
  await flushAll();
  location.href = lobbyUrl();
});
element("leaveEnd").addEventListener("click", () => {
  element("leaveSheet").classList.remove("open");
  pausedFrom = null;
  arena.record();
  if (mode === "practice") {
    arena.bank();
    location.href = lobbyUrl();
    return;
  }
  element("levelSheet").classList.remove("open");
  element("overTitle").textContent = "Run ended";
  element("overText").textContent = `Score ${arena.game.score.toLocaleString("en-US")}`;
  element("overSheet").classList.add("open");
  void finishOnline();
});

async function request(action, data) {
  const key = sessionKey();
  const response = await fetch(`/api/explorer/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw Object.assign(new Error(result?.error || "No connection."), { fromServer: Boolean(result?.error), data: result, status: response.status });
  }
  return result;
}

// A sheet with one message and a way back to the lobby.
function stopWith(title, text) {
  arena.playing = false;
  element("levelSheet").classList.remove("open");
  element("overTitle").textContent = title;
  element("overText").textContent = text;
  element("overSheet").classList.add("open");
}

// The run as the server has it.
async function loadRun() {
  const view = mode === "daily"
    ? await request("daily-start", { rules: globalThis.VolleySim.RULES })
    : (await request("run", {})).run;
  if (!view) throw Object.assign(new Error("This run is already closed."), { fromServer: true });
  if (view.kind !== "action") throw Object.assign(new Error("This run belongs to the classic game. Finish it from the lobby."), { fromServer: true });
  if (view.rules !== game.RULES) throw Object.assign(new Error("The game was updated. Reopen Sherwood Ambush from Funtico; your run is saved."), { fromServer: true });
  online.runId = view.runId;
  online.sync = { tick: view.state.tick, sent: 0 };
  arena.newRun(view.state);
  return view;
}

// Sends the inputs played since the last answer. One request at a time.
function flush() {
  if (!online.runId) return Promise.resolve();
  if (online.busy) return online.busy;
  const state = arena.game;
  const { tick, sent } = online.sync;
  if (state.tick === tick && state.inputs.length === sent) return Promise.resolve();
  const { upto, count, inputs } = game.nextChunk(state, tick, sent, CHUNK);
  online.busy = request("ticks", { runId: online.runId, rules: game.RULES, from: tick, upto, inputs })
    .then(result => {
      online.sync = { tick: upto, sent: count };
      online.last = result;
    })
    .catch(async error => {
      if (error.data?.resync && online.campaign) {
        stopWith("Level lost", "The connection to this level was lost. Start it again.");
      } else if (error.data?.resync) {
        // The server's run is the real one; play on from there.
        await loadRun().catch(() => {});
      } else if (error.data?.outdated || error.status === 401) {
        stopWith("Run saved", error.message);
      }
      throw error;
    })
    .finally(() => { online.busy = null; });
  return online.busy;
}

// Everything played so far, piece by piece, trying again when the connection fails.
async function flushAll() {
  for (let failures = 0; online.runId && failures < 6;) {
    try {
      await flush();
      if (arena.game.tick === online.sync.tick && arena.game.inputs.length === online.sync.sent) return;
    } catch (error) {
      if (error.fromServer && !error.data?.resync) return;
      failures += 1;
      await new Promise(done => setTimeout(done, 1500));
    }
  }
}

// After the last raider or the last heart: send everything, then the score.
async function finishOnline() {
  if (online.ended) return;
  const text = element("overText");
  const base = text.textContent;
  text.textContent = `${base} · saving…`;
  await flushAll();
  try {
    if (mode === "room") {
      const result = await request(online.last?.over ? "finish" : "end", { runId: online.runId });
      online.ended = true;
      const rank = result.rank ? ` · room rank #${result.rank}${result.ranking === "pending" ? " (provisional)" : ""}` : "";
      text.textContent = `Score ${result.score.toLocaleString("en-US")} sent to Funtico${online.tournament ? rank.replace("room rank", "tournament rank") : rank}.`;
    } else {
      if (!online.last?.over) await request("end", { runId: online.runId });
      online.ended = true;
      const status = await request("daily", {});
      text.textContent = `Daily score ${(status.entry?.score ?? arena.game.score).toLocaleString("en-US")}${status.rank ? ` · rank #${status.rank} of ${status.players}` : ""}. Come back tomorrow!`;
    }
  } catch (error) {
    text.textContent = error.fromServer ? error.message : "No connection. Your run is saved; send the score from the lobby.";
  }
}

// The campaign level asked for in the address (action.html?level=3), if it is open to this player.
function campaignStage() {
  const query = new URLSearchParams(location.search);
  if (query.get("mode") || query.get("seed")) return 0;
  const wanted = Number(query.get("level"));
  if (!game.LEVELS[wanted - 1]) return 0;
  const stars = readProgress().stars ?? {};
  let open = 1;
  while (open < game.LEVELS.length && stars[open] > 0) open += 1;
  return Math.min(wanted, open);
}

// The cards of the place picker, shown when more than one place is owned.
function showPlaces() {
  const sheet = element("placeSheet");
  element("placeCards").replaceChildren(...unlockedPlaces().map(id => {
    const place = game.PLACES[id];
    const button = document.createElement("button");
    button.innerHTML = `<b>${place.name}</b><small>${place.text}</small><em>${id === chosenPlace() ? "LAST PLAYED" : "&nbsp;"}</em>`;
    button.addEventListener("click", () => {
      const progress = readProgress();
      progress.lastPlace = id;
      writeProgress(progress);
      sheet.classList.remove("open");
      element("overSheet").classList.remove("open");
      arena.newRun();
    });
    return button;
  }));
  sheet.classList.add("open");
  element("placeCards").firstElementChild?.focus();
}

// ---------- Campaign on Funtico: the server plays the level too, and Funtico keeps the stars ----------
const campaignButtons = ["again", "toCampaign", "toLobby", "toArmory"];
const holdButtons = held => { for (const id of campaignButtons) element(id).disabled = held; };

// Signed in, a level starts on the server. Without Funtico it is played here and only kept on this device.
async function startCampaign() {
  const stage = campaignStage();
  arena.playing = false;
  element("overSheet").classList.remove("open");
  element("levelSheet").classList.remove("open");
  element("help").textContent = "Loading the level…";
  await online.busy?.catch(() => {});
  Object.assign(online, { runId: null, sync: { tick: 0, sent: 0 }, ended: false, last: null, campaign: false });
  try {
    const view = await request("campaign-start", { rules: game.RULES, level: stage, talents: readProgress().realTalents ?? {} });
    Object.assign(online, { runId: view.runId, sync: { tick: view.state.tick, sent: 0 }, campaign: true });
    arena.newRun(view.state);
  } catch (error) {
    if (error.data?.locked || error.data?.outdated || error.status === 401) {
      stopWith("Level not started", error.message);
      return;
    }
    arena.newRun();
    arena.announce("NOT SAVED TO FUNTICO", 200, { size: 18, color: "#ffb347" });
  }
  element("help").textContent = helpText();
}

// Won or lost, the level is reported once. A failed send can be tried again.
async function finishCampaign() {
  if (!online.campaign || online.ended) return;
  const text = element("overText");
  const base = text.textContent;
  holdButtons(true);
  text.textContent = `${base} · saving…`;
  await flushAll();
  for (let tries = 0; ; tries += 1) {
    try {
      const result = await request("campaign-finish", { runId: online.runId });
      online.ended = true;
      text.textContent = result.won ? `${base} · ${result.stars}★ saved on Funtico` : base;
      break;
    } catch (error) {
      if (tries >= 2 || error.data?.canRetry === false) {
        text.textContent = `${base} · ${error.fromServer ? error.message : "No connection. This level was not recorded."}`;
        break;
      }
      await new Promise(done => setTimeout(done, 1500));
    }
  }
  holdButtons(false);
}

const again = element("again");
element("toLobby").addEventListener("click", () => { location.href = lobbyUrl(); });
element("toArmory").addEventListener("click", () => { location.href = sessionKey() ? `./#armory&s=${sessionKey()}` : "./#armory"; });
element("continueRun").addEventListener("click", () => arena.continueRun());
element("toCampaign").addEventListener("click", () => { location.href = sessionKey() ? `./#campaign&s=${sessionKey()}` : "./#campaign"; });
if (mode === "practice") {
  element("toLobby").hidden = false;
  element("toArmory").hidden = false;
  element("tag").textContent = params.get("seed") ? "DAILY · UNRANKED" : element("tag").textContent;
  element("toCampaign").hidden = !campaignStage();
  again.addEventListener("click", () => {
    const { stage, won } = arena.game;
    // A level that is won goes back to the map, where the flag is planted.
    if (stage && won) {
      document.body.classList.add("leaving");
      setTimeout(() => { location.href = `./#campaign&march=${stage}${sessionKey() ? `&s=${sessionKey()}` : ""}`; }, 280);
      return;
    }
    if (stage && sessionKey()) void startCampaign();
    else arena.newRun();
  });
  if (campaignStage() && sessionKey()) {
    arena.onOver = () => void finishCampaign();
    setInterval(() => { if (online.campaign && arena.game.phase !== "over") flush().catch(() => {}); }, SYNC_EVERY);
    addEventListener("pagehide", () => { if (online.campaign) flush().catch(() => {}); });
    void startCampaign();
  }
  // With more than one place owned, the player picks one before the run starts, or after a run.
  if (!params.get("seed") && !campaignStage() && unlockedPlaces().length > 1) {
    arena.playing = false;
    showPlaces();
    const change = element("changePlace");
    change.hidden = false;
    change.addEventListener("click", () => showPlaces());
  }
} else {
  again.textContent = "Back to lobby";
  again.addEventListener("click", () => { location.href = lobbyUrl(); });
  element("tag").textContent = mode === "daily" ? "DAILY CHALLENGE" : "ROOM MATCH";
  arena.playing = false;
  element("help").textContent = "Loading your run…";
  arena.onOver = () => void finishOnline();
  if (!sessionKey()) {
    stopWith("Open from Funtico", "Open Sherwood Ambush from Funtico to play Daily and Rooms. Practice is free from the lobby.");
  } else {
    loadRun().then(view => {
      online.tournament = view.tournament;
      if (view.tournament) element("tag").textContent = "TOURNAMENT";
      element("help").textContent = helpText();
      if (view.over || arena.game.phase === "over") {
        stopWith("Run finished", `Score ${arena.game.score.toLocaleString("en-US")}`);
        void finishOnline();
      }
    }).catch(error => stopWith("Could not load the run", error.fromServer ? error.message : "No connection. Your run is saved; try again from the lobby."));
    setInterval(() => { if (arena.game.phase !== "over") flush().catch(() => {}); }, SYNC_EVERY);
    // Leaving the page sends what is left, so a closed tab loses as little as possible.
    addEventListener("pagehide", () => { flush().catch(() => {}); });
  }
}
