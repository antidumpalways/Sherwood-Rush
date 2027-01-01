// The arena drawn in 3D with three.js. All rules live in sim.js; this file only draws and takes input.
// It offers the same boot() as arena.js. When WebGL is missing it leaves the 2D arena in place.
import * as THREE from "three";

const sim = globalThis.VolleySim;
const festive = Boolean(globalThis.VolleyFestive?.on);
const MEADOW = festive ? 0xc3d2e0 : 0x5f7d34;
const audio = globalThis.VolleyAudio;
const UNIT = 100;
const CELL = sim.CELL / UNIT;
const { COLS, ROWS } = sim;
const FIELD_W = sim.WIDTH / UNIT;
const FIELD_H = sim.HEIGHT / UNIT;
const LAUNCH_Y = sim.LAUNCH_Y / UNIT;
const GATE_Y = (ROWS - 1) * CELL;
const TICK = 1000 / 60;
const FAST = 3;
const AUTO_FAST_AFTER = 60 * 5;
const AUTO_FASTEST_AFTER = 60 * 10;
const INK = 0x1a0f06;
const THREAT = { easy: 0x5c9a3c, tough: 0xd08a2a, deadly: 0xb83a2c };
// Colours that do not rely on telling green, orange and red apart. The label adds dots.
const THREAT_CB = { easy: 0x3e86d9, tough: 0xe8c547, deadly: 0xcc4f99 };
const DOTS = { easy: 1, tough: 2, deadly: 3 };
const BOSS_NAMES = { warlord: "THE SHERIFF", warden: "THE BLACK KNIGHT", chief: "SIR GUY" };
const ACT_NAMES = ["THE GREENWOOD", "NIGHT FALLS", "BLOOD MOON"];
// Sky, fog, light from above, light from below, sun colour and strength for each act.
const ACTS = [
  festive
    ? { sky: 0xaabfd8, hemi: [0xeef4ff, 0x5a6a80, 1.25], sun: [0xfff0d8, 1.7], grass: 0xffffff }
    : { sky: 0x9cc6d8, hemi: [0xfff4dc, 0x4a5a2a, 1.6], sun: [0xffe6b8, 2.4], grass: 0xffffff },
  { sky: 0x1b2440, hemi: [0x8fa6e8, 0x1a2030, 1.1], sun: [0xbcd0ff, 1.3], grass: 0x8a9ab8 },
  { sky: 0x3c1414, hemi: [0xffb09a, 0x3a1010, 1.15], sun: [0xff6a4a, 1.8], grass: 0xc89a88 }
];
const UPGRADE_CALLS = {
  quiver: ["+3 ARROWS", 0xffd35c], broadhead: ["BROADHEADS!", 0xffd35c], pierce: ["PIERCING ARROWS!", 0x7fd4ff],
  fire: ["FIRE ARROWS!", 0xff8a2a], frost: ["DEEP FROST!", 0xbdeaff], palisade: ["PALISADE RAISED!", 0xdbe6ee],
  giant: ["GIANT SLAYER!", 0xd65a97], banner: ["WAR BANNER!", 0xffd35c]
};
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const format = new Intl.NumberFormat("en-US");

const worldX = px => px / CELL - COLS / 2;
const worldZ = py => py / CELL - ROWS;
const actFor = state => Math.max(0, Math.min(2, Math.floor(state.level ? (state.level - 1) / 4 : (state.wave - 1) / 10)));
const centre = block => [(block.col + block.span / 2) * CELL, (block.row + .5) * CELL];
const random = (low, high) => low + Math.random() * (high - low);

// ---------- Painted textures: one hand for everything ----------
function canvasTexture(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function stone(tint) {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = tint;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(20,12,6,.75)";
    g.lineWidth = 3;
    for (let row = 0; row < 4; row += 1) {
      const y = row * 32;
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      for (let x = (row % 2) * 32; x < w; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); }
    }
    for (let i = 0; i < 260; i += 1) {
      g.fillStyle = `rgba(${Math.random() > .5 ? "255,255,240" : "0,0,0"},${Math.random() * .1})`;
      g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
  });
}

function grassTexture() {
  return canvasTexture(COLS * 64, ROWS * 64 + 90, (g, w, h) => {
    for (let row = 0; row * 64 < h; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        g.fillStyle = festive ? (row + col) % 2 ? "#dde6ee" : "#d2dde8" : (row + col) % 2 ? "#7c9a45" : "#759340";
        g.fillRect(col * 64, row * 64, 64, 64);
      }
    }
    for (let i = 0; i < 2600; i += 1) {
      g.strokeStyle = `rgba(${festive ? Math.random() > .5 ? "140,165,195" : "255,255,255" : Math.random() > .5 ? "40,70,20" : "190,210,120"},.35)`;
      g.lineWidth = 1.2;
      const x = Math.random() * w;
      const y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 3 - 1.5, y - 4 - Math.random() * 4); g.stroke();
    }
    g.fillStyle = "rgba(170,130,70,.22)";
    g.beginPath(); g.ellipse(w / 2, h * .6, 70, h * .55, 0, 0, 7); g.fill();
  });
}

// The number over a raider: ink on a parchment tag, with dots in colour-blind mode.
function labelTexture(text, dots) {
  return canvasTexture(128, 72, (g, w) => {
    const h = dots ? 70 : 58;
    g.fillStyle = "#f6e6be";
    g.strokeStyle = "#2a1a0c";
    g.lineWidth = 5;
    g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 14); g.fill(); g.stroke();
    g.fillStyle = "#2a1a0c";
    g.font = "800 38px Cinzel, Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, dots ? 28 : 31);
    for (let index = 0; index < dots; index += 1) {
      g.beginPath();
      g.arc(w / 2 + (index - (dots - 1) / 2) * 14, 52, 4.5, 0, 7);
      g.fill();
    }
  });
}

// ---------- Materials ----------
const toon = options => new THREE.MeshLambertMaterial({ flatShading: true, ...options });
// The line shows only when a raider is struck, as a pale flash.
const outlineMaterial = new THREE.MeshBasicMaterial({ color: 0x3d2619, side: THREE.BackSide, visible: false });
const flashOutline = new THREE.MeshBasicMaterial({ color: 0xfff4d6, side: THREE.BackSide });
const softOutline = new THREE.MeshBasicMaterial({ color: 0x3d2619, side: THREE.BackSide, visible: false });
const softened = root => root.traverse(child => { if (child.name === "outline") child.material = softOutline; });

// The same shape, slightly larger and drawn inside out, makes an ink outline.
// How much of each asked-for line is drawn: thin everywhere.
const LINE = .4;
function outlineGeometry(geometry, grow) {
  grow *= LINE;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  const middle = geometry.boundingBox.getCenter(new THREE.Vector3());
  return geometry.clone().translate(-middle.x, -middle.y, -middle.z)
    .scale(1 + grow / Math.max(size.x, .01), 1 + grow / Math.max(size.y, .01), 1 + grow / Math.max(size.z, .01))
    .translate(middle.x, middle.y, middle.z);
}

// The archer's hip height and where the hand holds the bow, in the model's own units.
const HIP = .32;
const GRIP = -.42;
const boneAxis = new THREE.Vector3(0, 0, 1);
const boneFrom = new THREE.Vector3();
const boneTo = new THREE.Vector3();

// Stretches a unit-long arm bone between two joints.
function setBone(mesh, from, to) {
  boneFrom.set(...from);
  boneTo.set(...to).sub(boneFrom);
  const length = Math.max(.01, boneTo.length());
  mesh.position.copy(boneFrom).addScaledVector(boneTo, .5);
  mesh.quaternion.setFromUnitVectors(boneAxis, boneTo.divideScalar(length));
  mesh.scale.z = length;
}

function setArm(arm, shoulder, elbow, palm) {
  setBone(arm.upper, shoulder, elbow);
  setBone(arm.fore, elbow, palm);
  arm.hand.position.set(...palm);
}

function inked(mesh, grow = .05) {
  const line = new THREE.Mesh(outlineGeometry(mesh.geometry, grow), outlineMaterial);
  line.name = "outline";
  mesh.add(line);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Many copies of one inked shape in two draw calls.
function crowd(geometry, material, matrices, grow = .05, shadows = true) {
  const group = new THREE.Group();
  const body = new THREE.InstancedMesh(geometry, material, matrices.length);
  const line = new THREE.InstancedMesh(outlineGeometry(geometry, grow), outlineMaterial, matrices.length);
  matrices.forEach((matrix, index) => { body.setMatrixAt(index, matrix); line.setMatrixAt(index, matrix); });
  body.castShadow = shadows;
  body.receiveShadow = true;
  group.add(body, line);
  return group;
}

// ---------- The Sheriff's men, built from simple inked shapes like the archer ----------
// Geometry and most materials are shared; each raider owns only its cloth and threat colours.
const outlineCache = new Map();
function part(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  if (!outlineCache.has(geometry)) outlineCache.set(geometry, outlineGeometry(geometry, .03));
  const line = new THREE.Mesh(outlineCache.get(geometry), outlineMaterial);
  line.name = "outline";
  mesh.add(line);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

let kit;
function soldierKit() {
  if (kit) return kit;
  const half = new THREE.SphereGeometry(.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  kit = {
    // Limbs are two pieces each, so knees and elbows can bend.
    thigh: new THREE.BoxGeometry(.13, .19, .14).translate(0, -.085, 0),
    shin: new THREE.BoxGeometry(.115, .18, .125).translate(0, -.08, 0),
    arm: new THREE.BoxGeometry(.085, .17, .085).translate(0, -.075, 0),
    forearm: new THREE.BoxGeometry(.075, .16, .075).translate(0, -.075, 0),
    cord: new THREE.BoxGeometry(.008, .008, 1),
    torso: new THREE.CylinderGeometry(.17, .21, .38, 8),
    belt: new THREE.CylinderGeometry(.215, .215, .05, 8),
    tabard: new THREE.BoxGeometry(.2, .3, .03),
    head: new THREE.SphereGeometry(.145, 12, 10),
    hand: new THREE.SphereGeometry(.052, 8, 6),
    boot: new THREE.BoxGeometry(.15, .08, .2),
    brim: new THREE.CylinderGeometry(.19, .19, .03, 12),
    dome: half,
    greatHelm: new THREE.CylinderGeometry(.165, .165, .13, 8),
    guardPlate: new THREE.BoxGeometry(.2, .09, .04),
    slit: new THREE.BoxGeometry(.2, .03, .02),
    pauldron: new THREE.SphereGeometry(.09, 8, 6),
    plume: new THREE.ConeGeometry(.05, .2, 6),
    spear: new THREE.CylinderGeometry(.018, .018, 1.0, 5),
    spearHead: new THREE.ConeGeometry(.04, .14, 5),
    blade: new THREE.BoxGeometry(.045, .42, .015),
    guard: new THREE.BoxGeometry(.16, .03, .03),
    kite: new THREE.BoxGeometry(.36, .46, .05),
    stud: new THREE.SphereGeometry(.05, 8, 6),
    robe: new THREE.CylinderGeometry(.19, .29, .56, 10),
    hood: new THREE.ConeGeometry(.15, .3, 8),
    staff: new THREE.CylinderGeometry(.02, .02, .9, 5),
    lantern: new THREE.SphereGeometry(.07, 8, 6),
    keg: new THREE.CylinderGeometry(.17, .17, .26, 10),
    band: new THREE.CylinderGeometry(.175, .175, .03, 10),
    fuse: new THREE.SphereGeometry(.05, 6, 6),
    cap: new THREE.SphereGeometry(.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    base: new THREE.CylinderGeometry(.3, .32, .05, 18),
    hatCrown: new THREE.CylinderGeometry(.1, .12, .14, 10),
    feather: new THREE.ConeGeometry(.035, .32, 5),
    chain: new THREE.TorusGeometry(.12, .018, 5, 14),
    spike: new THREE.ConeGeometry(.03, .12, 5),
    cape: new THREE.BoxGeometry(.38, .56, .03).translate(0, -.28, 0),
    mace: new THREE.SphereGeometry(.07, 8, 6),
    bow: new THREE.TorusGeometry(.3, .02, 5, 14, Math.PI),
    skin: toon({ color: 0xe2b48a }),
    steel: toon({ color: 0xa9b4bc }),
    darkSteel: toon({ color: 0x3a3f48 }),
    leather: toon({ color: 0x5a3a1c }),
    wood: toon({ color: 0x8a5a2c }),
    trousers: toon({ color: 0x3d3328 }),
    gold: toon({ color: 0xe0b040, emissive: 0x3a2800 }),
    black: toon({ color: 0x1c1c22 }),
    string: new THREE.MeshBasicMaterial({ color: 0xf6ecd2 }),
    red: toon({ color: 0x9a2418 }),
    glow: new THREE.MeshBasicMaterial({ color: 0x8dffc4 }),
    spark: new THREE.MeshBasicMaterial({ color: 0xffb347 })
  };
  return kit;
}

// Faces are small, so they are bold: white eyes, dark pupils, brows, a nose, and often a beard.
let faceKit;
// Looks down the +z axis, from the middle of a head of radius .145. `mood` tilts the brows: angry below zero.
function face({ mood = -1, beard = null, moustache = null } = {}) {
  faceKit ??= {
    eye: new THREE.SphereGeometry(.037, 8, 6),
    pupil: new THREE.SphereGeometry(.021, 8, 6),
    brow: new THREE.BoxGeometry(.075, .02, .02),
    nose: new THREE.SphereGeometry(.03, 8, 6),
    mouth: new THREE.BoxGeometry(.06, .014, .012),
    moustache: new THREE.BoxGeometry(.06, .026, .025),
    beard: new THREE.ConeGeometry(.095, .14, 8),
    white: new THREE.MeshBasicMaterial({ color: 0xfff8ec }),
    dark: new THREE.MeshBasicMaterial({ color: 0x1c120a }),
    nosed: toon({ color: 0xcf9468 })
  };
  const k = faceKit;
  const group = new THREE.Group();
  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  for (const side of [-1, 1]) {
    add(k.eye, k.white, side * .056, .012, .126);
    add(k.pupil, k.dark, side * .054, .01, .156);
    add(k.brow, k.dark, side * .058, .058, .142).rotation.z = side * -mood * .38;
  }
  add(k.nose, k.nosed, 0, -.028, .148);
  if (moustache !== null) {
    const hair = toon({ color: moustache });
    for (const side of [-1, 1]) add(k.moustache, hair, side * .032, -.058, .14).rotation.z = side * -.3;
  } else add(k.mouth, k.dark, 0, -.065, .132);
  if (beard !== null) add(k.beard, toon({ color: beard }), 0, -.14, .085).rotation.x = Math.PI + .25;
  return group;
}

const HAIR = [0x3a2212, 0x6b3e1a, 0x1c1410, 0xa8581f, 0x8f8a80];
// Soldiers differ a little from each other.
function looks() {
  const hair = HAIR[Math.floor(Math.random() * HAIR.length)];
  const style = Math.floor(Math.random() * 4);
  return { beard: style === 0 ? hair : null, moustache: style < 2 ? hair : null };
}

// The uniform of each raider; bosses have their own.
const UNIFORMS = {
  raider: 0x34467a, armored: 0x7e8a94, shield: 0x3d4f6e, shaman: 0x8b3fd1, keg: 0x6b4a2a, bowman: 0x4a3a5c,
  warlord: 0x2e2238, warden: 0x26282e, chief: 0x8a1f18
};

function soldier(block) {
  const k = soldierKit();
  const type = block.kind === "boss" ? block.variant : block.kind;
  const cloth = toon({ color: UNIFORMS[type] ?? UNIFORMS.raider });
  const threat = toon({ color: THREAT.easy });
  const figure = new THREE.Group();
  const outlines = [];
  const add = (mesh, parent = figure) => {
    parent.add(mesh);
    return mesh;
  };
  const robed = type === "shaman";
  // Legs and arms hang from pivots so they can swing, with a second pivot at the knee and elbow.
  const knees = [];
  const elbows = [];
  const legs = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.set(side * .08, .34, 0);
    const knee = new THREE.Group();
    knee.position.y = -.17;
    if (!robed) {
      pivot.add(part(k.thigh, k.trousers));
      knee.add(part(k.shin, k.trousers), part(k.boot, k.leather, 0, -.14, .03));
    // Under a long robe only the boots show.
    } else knee.add(part(k.boot, k.leather, 0, -.14, .06));
    pivot.add(knee);
    knees.push(knee);
    figure.add(pivot);
    return pivot;
  });
  const arms = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.set(side * .22, .68, 0);
    const elbow = new THREE.Group();
    elbow.position.y = -.15;
    elbow.add(part(k.forearm, cloth), part(k.hand, k.skin, 0, -.17, 0));
    pivot.add(part(k.arm, cloth), elbow);
    elbows.push(elbow);
    figure.add(pivot);
    return pivot;
  });
  const torso = add(robed ? part(k.robe, cloth, 0, .43, 0) : part(k.torso, cloth, 0, .53, 0));
  // The robe is wider than a tunic, so its belt is too.
  add(part(k.belt, k.leather, 0, .36, 0)).scale.set(robed ? 1.18 : 1, 1, robed ? 1.18 : 1);
  const tabard = add(part(k.tabard, threat, 0, .52, .19));
  if (robed) tabard.position.set(0, .51, .225);
  add(part(k.head, k.skin, 0, .84, 0));
  const old = type === "shaman";
  add(face(old ? { mood: .4, beard: 0xd8d4c8, moustache: 0xd8d4c8 }
    : type === "warlord" ? { beard: 0x2a1a10, moustache: 0x2a1a10 }
      : type === "chief" ? { moustache: 0x8f3a14 }
        : type === "armored" || type === "warden" ? {} : looks())).position.set(0, .84, 0);
  let top = 1.06;
  const plume = (y, material = threat) => {
    const mesh = add(part(k.plume, material, 0, y, -.02));
    mesh.rotation.x = -.25;
  };
  const kettle = () => {
    add(part(k.brim, k.steel, 0, .94, -.01));
    add(part(k.dome, k.steel, 0, .94, -.01)).scale.setScalar(1.12);
    plume(1.11);
  };
  // An open knight's helm: the crown of the head and a chin guard, with the face showing between.
  const greatHelm = (material = k.steel) => {
    add(part(k.greatHelm, material, 0, .97, -.02));
    add(part(k.guardPlate, material, 0, .72, .13));
    plume(1.12);
  };
  const sword = (pivot, length = 1) => {
    const blade = part(k.blade, k.steel, 0, -.42, .12);
    blade.scale.y = length;
    blade.rotation.x = .5;
    pivot.add(blade, part(k.guard, k.gold, 0, -.24, .05));
  };
  const spear = pivot => {
    const shaft = part(k.spear, k.wood, 0, -.05, .06);
    shaft.name = "spear";
    shaft.add(part(k.spearHead, k.steel, 0, .56, 0));
    pivot.add(shaft);
  };
  let fuse = null;
  let lantern = null;
  let cape = null;
  let bowstring = null;
  // A cape hangs from the shoulders, so it can stream and flutter.
  const hang = material => {
    cape = add(part(k.cape, material, 0, .74, -.2));
    cape.rotation.x = .15;
  };
  if (type === "raider") {
    kettle();
    spear(arms[1]);
  } else if (type === "armored") {
    greatHelm();
    for (const side of [-1, 1]) add(part(k.pauldron, k.steel, side * .2, .7, 0));
    sword(arms[1]);
  } else if (type === "shield") {
    kettle();
    // The kite shield faces the archer: it stops arrows from below.
    const shield = add(part(k.kite, k.red, -.04, .5, .26));
    shield.add(part(k.stud, k.gold, 0, .04, .04));
    sword(arms[1], .7);
  } else if (type === "shaman") {
    add(part(k.hood, cloth, 0, 1.04, -.05));
    const staff = part(k.staff, k.wood, 0, -.1, .08);
    lantern = part(k.lantern, k.glow, 0, .5, 0);
    staff.add(lantern);
    arms[1].add(staff);
    top = 1.1;
  } else if (type === "keg") {
    add(part(k.cap, k.leather, 0, .9, -.02)).scale.setScalar(1.18);
    // The powder keg is carried in both arms, fuse up.
    const keg = add(part(k.keg, k.wood, 0, .5, .22));
    keg.rotation.x = Math.PI / 2;
    for (const y of [-.08, .08]) keg.add(part(k.band, k.darkSteel, 0, y, 0));
    fuse = add(part(k.fuse, k.spark, 0, .66, .3));
    arms.forEach(arm => { arm.rotation.x = -.9; });
  } else if (type === "bowman") {
    // The Sheriff's bowmen shoot back.
    add(part(k.hood, cloth, 0, 1.04, -.05));
    const bow = part(k.bow, k.wood, 0, -.02, 0);
    bow.rotation.set(Math.PI, -Math.PI / 2, 0);
    arms[0].add(bow);
    arms[0].rotation.x = -1.2;
    // Two halves of a string, from the tips of the bow to the drawing hand.
    bowstring = [0, 1].map(() => add(new THREE.Mesh(k.cord, k.string), arms[0]));
    top = 1.1;
  } else if (type === "warlord") {
    // The Sheriff: feathered hat and a gold chain of office.
    add(part(k.brim, k.black, 0, .95, -.01));
    add(part(k.hatCrown, k.black, 0, 1.03, -.01));
    const feather = add(part(k.feather, k.red, .08, 1.15, -.04));
    feather.rotation.z = -.5;
    const chain = add(part(k.chain, k.gold, 0, .66, .12));
    chain.rotation.x = Math.PI / 2.4;
    hang(cloth);
    cape.scale.set(1.45, 1.15, 1);
    // Fur collar, gilded shoulders, a second feather and a heavy buckle: he dresses to be seen.
    const collar = add(part(k.chain, toon({ color: 0xece4d2 }), 0, .72, 0));
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(1.45, 1.45, 3);
    for (const side of [-1, 1]) add(part(k.pauldron, k.gold, side * .22, .7, 0));
    add(part(k.feather, k.gold, -.08, 1.14, -.05)).rotation.z = .6;
    add(part(k.stud, k.gold, 0, .36, .22)).scale.set(1.4, 1.1, .8);
    sword(arms[1]);
    top = 1.2;
  } else if (type === "warden") {
    // The Black Knight: black plate, great helm, big shield.
    greatHelm(k.darkSteel);
    for (const side of [-1, 1]) {
      add(part(k.pauldron, k.darkSteel, side * .23, .71, 0)).scale.setScalar(1.55);
      add(part(k.spike, k.steel, side * .29, .83, 0)).rotation.z = -side * .7;
      // Horns on the great helm.
      const horn = add(part(k.plume, k.steel, side * .18, 1.07, -.02));
      horn.rotation.z = -side * .9;
      horn.scale.set(.9, 1.3, .9);
    }
    const shield = add(part(k.kite, k.black, -.06, .5, .27));
    shield.name = "shield";
    shield.scale.set(1.25, 1.2, 1);
    shield.add(part(k.stud, k.red, 0, .04, .04), part(k.guard, k.red, 0, .04, .03));
    hang(k.black);
    cape.scale.set(1.25, 1.1, 1);
    sword(arms[1]);
  } else if (type === "chief") {
    // Sir Guy: crowned helm, red cape and a mace.
    add(part(k.dome, k.steel, 0, .93, -.01)).scale.setScalar(1.12);
    for (let index = 0; index < 5; index += 1) {
      const angle = index / 5 * Math.PI * 2;
      add(part(k.spike, k.gold, Math.sin(angle) * .11, 1.07, Math.cos(angle) * .11));
    }
    hang(k.red);
    const handle = part(k.staff, k.wood, 0, -.15, .1);
    handle.scale.y = .5;
    handle.add(part(k.mace, k.darkSteel, 0, .45, 0));
    arms[1].add(handle);
    // A long knife in the other hand, spiked shoulders and a gold sash.
    sword(arms[0], .65);
    cape.scale.set(1.2, 1.25, 1);
    for (const side of [-1, 1]) add(part(k.spike, k.darkSteel, side * .24, .76, 0)).rotation.z = -side * .9;
    const sash = add(part(k.belt, k.gold, 0, .52, 0));
    sash.rotation.z = .65;
    sash.scale.set(.96, .8, .96);
    top = 1.15;
  }
  // Whatever hangs below the elbow moves with the forearm.
  arms.forEach((arm, index) => {
    for (const child of arm.children.slice(2)) {
      child.position.y += .15;
      elbows[index].add(child);
    }
  });
  if (bowstring) setBowstring(bowstring, 0);
  // At Christmas every enemy is a snowman. It keeps its weapons, armour and headgear, so each kind still reads.
  if (festive) {
    const face_ = figure.children.filter(child => child.isGroup && !arms.includes(child) && !legs.includes(child));
    for (const child of [torso, tabard, ...legs, ...face_]) child.visible = false;
    for (const child of figure.children) if (child.isMesh && [k.head, k.belt, k.hood].includes(child.geometry) && child.material !== k.gold) child.visible = false;
    const snow = toon({ color: 0xf4f9ff });
    const carrot = toon({ color: 0xf07c1e });
    const bark = toon({ color: 0x6b4423 });
    const ball = (radius, y) => add(part(new THREE.SphereGeometry(radius, 16, 12), snow, 0, y, 0));
    ball(.25, .25);
    ball(.19, .56);
    ball(.15, .84);
    for (const x of [-.055, .055]) add(part(new THREE.SphereGeometry(.024, 8, 6), k.black, x, .88, .135));
    add(part(new THREE.ConeGeometry(.032, .15, 8), carrot, 0, .83, .2)).rotation.x = Math.PI / 2;
    for (const x of [-.05, -.017, .017, .05]) add(part(new THREE.SphereGeometry(.011, 6, 6), k.black, x, .775 + Math.abs(x) * .3, .138));
    for (const y of [.62, .52, .3]) add(part(new THREE.SphereGeometry(.022, 8, 6), k.black, 0, y, y > .4 ? .188 : .248));
    // The scarf wears the uniform colour of the kind.
    const scarf = add(part(k.chain, cloth, 0, .71, 0));
    scarf.rotation.x = Math.PI / 2;
    scarf.scale.set(1.08, 1.08, 2.4);
    const tail = add(part(new THREE.BoxGeometry(.07, .17, .03), cloth, .09, .62, .17));
    tail.rotation.z = .22;
    // Stick arms with twig fingers, on the same joints so every swing and draw still works.
    const stick = (parent, length, x, y, tilt) => {
      const twig = part(new THREE.CylinderGeometry(.014, .022, length, 6), bark, x, y, 0);
      twig.rotation.z = tilt;
      parent.add(twig);
    };
    arms.forEach((arm, index) => {
      const elbow = elbows[index];
      for (const flesh of [arm.children[0], elbow.children[0], elbow.children[1]]) flesh.visible = false;
      stick(arm, .18, 0, -.075, 0);
      stick(elbow, .17, 0, -.075, 0);
      for (const side of [-1, 0, 1]) stick(elbow, .08, side * .028, -.185, side * .7);
    });
  }
  // Headgear, which can fly off when its wearer falls.
  const hats = figure.children.filter(child => child.isMesh && child.position.y >= .9);
  // A coloured stand under every raider shows how dangerous it is, as the 2D stands do.
  const base = part(k.base, threat, 0, .025, 0);
  base.castShadow = false;
  figure.traverse(child => { if (child.name === "outline") outlines.push(child); });
  return { figure, base, cloth, threat, torso, tabard, legs, arms, knees, elbows, cape, bowstring, hats, type, fuse, lantern, outlines, top };
}

// From the elbow, the bow's tips are at y .13, z ±.3; the string is drawn back towards the elbow.
function setBowstring(cords, pull) {
  const nock = [0, .13 + pull * .22, 0];
  setBone(cords[0], [0, .13, -.3], nock);
  setBone(cords[1], nock, [0, .13, .3]);
}

// How each kind of raider walks: pace, hip swing, knee bend, lean, side sway and bounce.
const GAITS = {
  raider: { rate: 1, swing: .6, bend: .9, lean: .08, sway: .04, bounce: .045 },
  runner: { rate: 1.45, swing: 1.0, bend: 1.45, lean: .34, sway: .03, bounce: .07 },
  armored: { rate: .72, swing: .42, bend: .65, lean: .03, sway: .1, bounce: .075 },
  shield: { rate: .85, swing: .42, bend: .7, lean: .16, sway: .05, bounce: .035 },
  keg: { rate: 1.1, swing: .5, bend: .65, lean: -.12, sway: .2, bounce: .05 },
  bowman: { rate: 1, swing: .55, bend: .85, lean: .05, sway: .04, bounce: .04 },
  shaman: { rate: .7, swing: 0, bend: 0, lean: .06, sway: .08, bounce: .06 },
  boss: { rate: .62, swing: .55, bend: .8, lean: .07, sway: .09, bounce: .08 },
  // The Sheriff struts, the Black Knight stomps, Sir Guy prowls.
  warlord: { rate: .66, swing: .4, bend: .55, lean: -.05, sway: .12, bounce: .05 },
  warden: { rate: .5, swing: .42, bend: .7, lean: .09, sway: .08, bounce: .11 },
  chief: { rate: .95, swing: .72, bend: 1.15, lean: .2, sway: .05, bounce: .06 }
};

// Sets the joints of one raider. walk: stride clock; moving: whether he is stepping; drawing: how far
// an attack is wound up (0 to 1); strike: what is left of the blow (1 to 0); cast and punch as in the rules' events.
function poseSoldier(view, { gait = view.type, walk = 0, moving = false, drawing = 0, strike = 0, cast = 0, punch = 0, side = 1, clock = 0, still = false }) {
  const pace = GAITS[gait] ?? GAITS[["warlord", "warden", "chief"].includes(gait) ? "boss" : "raider"];
  const step = moving && !still ? 1 : 0;
  const breath = still ? 0 : Math.sin(clock / 430 + (view.phase ?? 0));
  const jolt = Math.sin(punch * Math.PI);
  view.legs.forEach((leg, index) => {
    const at = walk + index * Math.PI;
    // Standing raiders keep a fighting stance: one foot forward, knees soft.
    leg.rotation.x = step ? -Math.sin(at) * pace.swing : (index ? .16 : -.2);
    view.knees[index].rotation.x = step ? .1 + Math.max(0, Math.cos(at)) * pace.bend : .18 + jolt * .5;
  });
  const swing = step ? Math.sin(walk) * pace.swing : 0;
  const [left, right] = view.arms;
  const [leftElbow, rightElbow] = view.elbows;
  left.rotation.z = -.06 - jolt * .7;
  right.rotation.z = .06 + jolt * .7;
  if (gait === "keg") {
    left.rotation.x = right.rotation.x = -.75 + Math.abs(swing) * .12;
    leftElbow.rotation.x = rightElbow.rotation.x = -.75;
  } else if (view.bowstring) {
    left.rotation.x = -1.35 - drawing * .2;
    leftElbow.rotation.x = -.12;
    right.rotation.x = drawing ? -1.25 * drawing : swing * .6;
    rightElbow.rotation.x = drawing ? -.4 - drawing * 1.5 : -.35;
    setBowstring(view.bowstring, drawing);
  } else {
    // Wind up over the head, then bring it down hard.
    left.rotation.x = swing * .7 - breath * .04;
    leftElbow.rotation.x = -.35 - step * .25 - drawing * .5;
    right.rotation.x = -swing * .7 + breath * .04 - drawing * 2.5 - cast * 2.2 - Math.sin(strike * Math.PI) * 1.1;
    rightElbow.rotation.x = -.45 - drawing * 1.1 + Math.sin(strike * Math.PI) * .4;
  }
  view.figure.position.y = step ? Math.abs(Math.cos(walk)) * pace.bounce : breath * .008;
  view.figure.rotation.x = step * pace.lean - jolt * .38 - drawing * .14 + Math.sin(strike * Math.PI) * .3;
  view.figure.rotation.y = step ? Math.sin(walk) * pace.sway * .9 : 0;
  view.figure.rotation.z = (step ? Math.sin(walk) * pace.sway : breath * .012) + side * jolt * .2;
  if (view.cape) view.cape.rotation.x = .15 + step * .35 + drawing * .3 + (still ? 0 : Math.sin(clock / (step ? 110 : 340)) * (step ? .14 : .06));
}

class Arena3D {
  constructor(parent, hooks) {
    this.hooks = hooks;
    this.parent = typeof parent === "string" ? document.getElementById(parent) : parent;
    this.state = sim.createGame("preview");
    this.playing = false;
    this.fast = false;
    this.colorHelp = false;
    this.views = new Map();
    this.pickupViews = new Map();
    this.arrowViews = new Map();
    this.debris = [];
    this.rings = [];
    this.beams = [];
    this.previous = new Map();
    this.buildRenderer();
    this.buildWorld();
    this.buildOverlay();
    this.bindInput();
    this.reset();
    this.last = performance.now();
    this.renderer.setAnimationLoop(now => this.frame(now));
    hooks.onProgress?.(1);
    requestAnimationFrame(() => hooks.onReady?.());
  }

  // ---------- Setting up ----------
  buildRenderer() {
    this.parent.style.position = "relative";
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia("(pointer: coarse)").matches ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("aria-label", "Game field. Drag to aim and release to shoot. Keyboard: left and right arrows aim, space shoots.");
    Object.assign(renderer.domElement.style, { display: "block", width: "100%", height: "100%", touchAction: "none", cursor: "crosshair", borderRadius: "10px" });
    this.parent.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.canvas = renderer.domElement;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ACTS[0].sky);
    this.scene.fog = new THREE.Fog(ACTS[0].sky, 16, 30);
    this.camera = new THREE.PerspectiveCamera(40, 1, .1, 120);
    this.look = new THREE.Vector3(0, 0, -4.2);
    this.view = new THREE.Vector3(0, 11, 4.4);
    this.hemi = new THREE.HemisphereLight(...ACTS[0].hemi);
    this.sun = new THREE.DirectionalLight(...ACTS[0].sun);
    this.sun.position.set(-5, 11, 4);
    this.sun.target.position.set(0, 0, -5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 });
    this.sun.shadow.bias = -.0006;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.refresh();
  }

  buildWorld() {
    const { scene } = this;
    this.grass = toon({ map: grassTexture() });
    const field = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS + 1.4), this.grass);
    field.rotation.x = -Math.PI / 2;
    field.position.set(0, 0, -ROWS / 2 + .7);
    field.receiveShadow = true;
    this.meadowLook = toon({ color: MEADOW });
    const meadow = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), this.meadowLook);
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.y = -.02;
    meadow.receiveShadow = true;
    scene.add(field, meadow);

    // Stone walls on three sides: the arrows bounce off them. A realm with its own edges hides them.
    this.fieldWalls = [];
    const wallLook = toon({ map: stone("#b3a58a") });
    for (const [x, z, width, depth] of [[-COLS / 2 - .18, -ROWS / 2 + .4, .36, ROWS + 1.6], [COLS / 2 + .18, -ROWS / 2 + .4, .36, ROWS + 1.6], [0, -ROWS - .18, COLS + .72, .36]]) {
      const wall = inked(new THREE.Mesh(new THREE.BoxGeometry(width, .5, depth), wallLook), .04);
      wall.position.set(x, .25, z);
      scene.add(wall);
      this.fieldWalls.push(wall);
    }

    // Sherwood all around, drawn as a few instanced shapes.
    const trunks = [];
    const tiers = [[], [], []];
    const place = (x, z, size) => {
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6);
      trunks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, .3 * size, z), turn, new THREE.Vector3(size, size, size)));
      tiers.forEach((list, tier) => list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (.75 + tier * .42) * size, z), turn, new THREE.Vector3(size, size, size))));
    };
    for (let i = 0; i < 46; i += 1) {
      const side = i % 2 ? 1 : -1;
      place(side * (COLS / 2 + .9 + Math.random() * 6), 3 - Math.random() * 17, .9 + Math.random() * .8);
    }
    // The back row leaves a gap where the road comes out of the wood.
    for (let x = -COLS / 2 - 1; x <= COLS / 2 + 1; x += .9) if (Math.abs(x + .15) > .8) place(x + Math.random() * .3, -ROWS - 1 - Math.random() * 1.5, 1 + Math.random() * .7);
    this.leaves = toon({ color: 0x2f5a2a });
    const stems = crowd(new THREE.CylinderGeometry(.08, .12, .6, 14), toon({ color: 0x5a3a1c }), trunks, .03);
    scene.add(stems);
    // The flat-shaded wood; a realm that grows its own hides it.
    this.backdrop = [stems];
    const snow = toon({ color: 0xf2f7fb });
    // At Christmas the tree tops carry snow.
    const shade = new THREE.Color();
    const tints = trunks.map(() => [.82 + Math.random() * .36, .86 + Math.random() * .24]);
    tiers.forEach((list, tier) => {
      const pines = crowd(new THREE.ConeGeometry(.6 - tier * .14, .8, 18), festive && tier === 2 ? snow : this.leaves, list, .05);
      // Darker low down, lighter at the tip.
      if (!(festive && tier === 2)) tints.forEach(([light, warm], index) => pines.children[0].setColorAt(index, shade.setRGB(light * warm, light * (1 + tier * .09), light * .95)));
      scene.add(pines);
      this.backdrop.push(pines);
    });

    // A low fence behind the archer, and torches at both ends of the gate.
    const stakes = [];
    for (let x = -COLS / 2 + .12; x < COLS / 2; x += .3) stakes.push(new THREE.Matrix4().makeTranslation(x, .21, 1.05));
    const fenceLook = toon({ color: 0x9a6a38 });
    // A screen with a palisade of its own hides this one.
    this.fence = [
      crowd(new THREE.CylinderGeometry(.07, .07, .42, 12), fenceLook, stakes, .03),
      crowd(new THREE.ConeGeometry(.07, .14, 12), fenceLook, stakes.map(matrix => matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, .28, 0))), .03)
    ];
    scene.add(...this.fence);
    this.torches = [];
    for (const x of [-COLS / 2 - .2, COLS / 2 + .2]) {
      const pole = inked(new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .9, 14), toon({ color: 0x4a2c12 })), .03);
      pole.position.set(x, .45, -.6);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(.1, .26, 14), new THREE.MeshBasicMaterial({ color: 0xffa940 }));
      flame.position.y = .55;
      pole.add(flame);
      const light = new THREE.PointLight(0xff9a40, 0, 5, 1.6);
      light.position.set(x, 1.1, -.6);
      scene.add(pole, light);
      this.torches.push({ flame, light });
    }

    // The gate line: raiders must stay above it.
    this.gateLook = new THREE.MeshBasicMaterial({ color: 0x7a1d10, transparent: true, opacity: .8 });
    const dash = new THREE.PlaneGeometry(.22, .05);
    for (let x = -COLS / 2 + .15; x < COLS / 2; x += .4) {
      const piece = new THREE.Mesh(dash, this.gateLook);
      piece.rotation.x = -Math.PI / 2;
      piece.position.set(x + .11, .012, worldZ(GATE_Y));
      scene.add(piece);
    }
    // One glowing bar for every palisade standing.
    this.bars = [0, 1, 2].map(index => {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(COLS, .07), new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: .85 }));
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(0, .015, worldZ(GATE_Y) + .14 + index * .12);
      bar.visible = false;
      scene.add(bar);
      return bar;
    });

    this.buildArcher();
    this.buildGuide();
    this.chip = new THREE.BoxGeometry(1, 1, 1);
    // On snow the pale shafts vanish, so the holidays use darker ones.
    const [wood, gold, fire, pierce] = festive ? [0x5a3a1e, 0xc47f00, 0xd9480f, 0x0f6fa8] : [0xd8c39a, 0xffd35c, 0xff8a2a, 0x9ceeff];
    this.shaft = { arrow: toon({ color: wood }), "arrow-gold": toon({ color: gold, emissive: festive ? 0x2a1c00 : 0x6a4a00 }), "arrow-fire": toon({ color: fire, emissive: festive ? 0x3a1400 : 0x7a2a00 }), "arrow-pierce": toon({ color: pierce, emissive: festive ? 0x00202f : 0x104a6a }) };
    // The worn arrow trail; real fire keeps its own colour.
    this.trailLook = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
    this.head = toon({ color: 0x8a949c });
    this.feather = toon({ color: 0xc0392b });
    this.sparkLook = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
    this.flameLook = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
    this.goldLook = new THREE.MeshBasicMaterial({ color: 0xffd35c });
    this.steelLook = toon({ color: 0xc3ced6 });
    this.healLook = new THREE.MeshBasicMaterial({ color: 0x8dffc4 });
    this.seal = toon({ color: 0x3f8a34 });
    this.pickupGeometry = new THREE.CylinderGeometry(.22, .22, .07, 16);
    this.ringGeometry = new THREE.RingGeometry(.8, 1, 32);
  }

  // The archer in jointed pieces: hips and knees, two-part arms and a bow whose limbs bend.
  buildArcher() {
    const archer = new THREE.Group();
    // Everything turns about the hips in a dodge roll or a fall.
    const tumbler = new THREE.Group();
    tumbler.position.y = HIP;
    archer.add(tumbler);
    const inner = new THREE.Group();
    inner.position.y = -HIP;
    tumbler.add(inner);
    const body = new THREE.Group();
    inner.add(body);
    const green = toon({ color: 0x3f7a34 });
    const brown = toon({ color: 0x6b4421 });
    const hose = toon({ color: 0x4a5a2c });
    // Worn looks recolour these.
    const bowWood = toon({ color: 0x6b4421 });
    const capeCloth = toon({ color: 0x8c2a1c });
    const feather = toon({ color: 0xc0392b });
    const skin = toon({ color: 0xe2b48a });
    const part = (geometry, material, x, y, z, parent = body) => {
      const mesh = inked(new THREE.Mesh(geometry, material), .018);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    const legs = [-1, 1].map(side => {
      const hip = new THREE.Group();
      hip.position.set(side * .085, HIP, 0);
      inner.add(hip);
      part(new THREE.CapsuleGeometry(.062, .09, 6, 16), hose, 0, -.08, 0, hip);
      const knee = new THREE.Group();
      knee.position.y = -.16;
      hip.add(knee);
      part(new THREE.CapsuleGeometry(.054, .08, 6, 16), brown, 0, -.07, 0, knee);
      const boot = part(new THREE.CapsuleGeometry(.055, .09, 6, 16).rotateX(Math.PI / 2), brown, 0, -.14, -.035, knee);
      boot.scale.set(1.1, .75, 1);
      return { hip, knee };
    });
    // A turned profile: rounded shoulders and a flared hem.
    const profile = points => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(28), 32);
    part(profile([[.001, .27], [.2, .275], [.232, .31], [.19, .42], [.17, .56], [.155, .66], [.09, .72], [.001, .73]]), green, 0, 0, 0);
    part(new THREE.CylinderGeometry(.215, .215, .05, 32), brown, 0, .34, 0);
    part(new THREE.SphereGeometry(.145, 28, 20), skin, 0, .8, -.02);
    // He looks the way he shoots, down the -z axis.
    const looksAt = face({ mood: -.4, beard: 0x7a4a1c, moustache: 0x7a4a1c });
    looksAt.position.set(0, .8, -.02);
    looksAt.rotation.y = Math.PI;
    body.add(looksAt);
    const outfits = {};
    let santaHat = null;
    // Built all year: a bought costume is worn after the season too.
    {
      const red = toon({ color: 0xc0261c });
      const white = toon({ color: 0xf6f4ee });
      const dark = toon({ color: 0x1d1a1a });
      const gold = toon({ color: 0xf0bc3c, emissive: 0x3a2600 });
      const smooth = (r, material, x, y, z, parent) => part(new THREE.SphereGeometry(r, 24, 18), material, x, y, z, parent);
      const ring = (r, tube, material, y, parent, z = 0) => {
        const mesh = part(new THREE.TorusGeometry(r, tube, 14, 40), material, 0, y, z, parent);
        mesh.rotation.x = Math.PI / 2;
        return mesh;
      };
      // A curved horn or tail that narrows from one radius to another.
      const taper = (points, from, to, material, parent) => {
        const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
        const geometry = new THREE.TubeGeometry(curve, 24, 1, 14, false);
        const position = geometry.attributes.position;
        const vertex = new THREE.Vector3();
        for (let index = 0; index < position.count; index += 1) {
          const along = Math.floor(index / 15) / 24;
          const middle = curve.getPointAt(along);
          vertex.fromBufferAttribute(position, index).sub(middle).multiplyScalar(from + (to - from) * along).add(middle);
          position.setXYZ(index, vertex.x, vertex.y, vertex.z);
        }
        geometry.computeVertexNormals();
        part(geometry, material, 0, 0, 0, parent);
        const end = curve.getPointAt(1);
        smooth(to, material, end.x, end.y, end.z, parent);
      };
      // A Santa hat in place of the hood: it rises, then flops to one side.
      santaHat = new THREE.Group();
      body.add(santaHat);
      taper([[0, .9, 0], [.01, 1.05, .03], [.08, 1.14, .08], [.18, 1.11, .11], [.23, 1.02, .12]], .14, .03, red, santaHat);
      ring(.14, .042, white, .905, santaHat).rotation.x = Math.PI / 2 - .2;
      smooth(.062, white, .24, .98, .12, santaHat);

      // Costumes change the archer's shape; dress() shows the worn one.
      for (const name of ["santa", "reindeer", "ice", "raven", "guard", "forest", "snowman", "sheriff", "legend"]) {
        outfits[name] = new THREE.Group();
        outfits[name].visible = false;
        body.add(outfits[name]);
      }
      // Santa: one soft, scalloped beard, fur trim, a belt and a tied sack.
      const beard = new THREE.Shape();
      beard.moveTo(-.135, .07);
      beard.bezierCurveTo(-.19, -.02, -.15, -.07, -.11, -.08);
      beard.quadraticCurveTo(-.12, -.15, -.045, -.135);
      beard.quadraticCurveTo(0, -.22, .045, -.135);
      beard.quadraticCurveTo(.12, -.15, .11, -.08);
      beard.bezierCurveTo(.15, -.07, .19, -.02, .135, .07);
      beard.quadraticCurveTo(.07, .005, 0, .03);
      beard.quadraticCurveTo(-.07, .005, -.135, .07);
      part(new THREE.ExtrudeGeometry(beard, { depth: .03, curveSegments: 18, bevelEnabled: true, bevelSize: .016, bevelThickness: .025, bevelSegments: 5 }), white, 0, .735, -.185, outfits.santa);
      for (const side of [-1, 1]) taper([[0, .762, -.19], [side * .06, .748, -.19], [side * .115, .775, -.15]], .028, .008, white, outfits.santa);
      ring(.222, .03, white, .29, outfits.santa);
      ring(.11, .035, white, .69, outfits.santa);
      ring(.188, .028, dark, .41, outfits.santa);
      part(new THREE.TorusGeometry(.038, .012, 10, 4), gold, 0, .41, -.215, outfits.santa).rotation.z = Math.PI / 4;
      const sack = part(profile([[.001, 0], [.13, .02], [.2, .12], [.18, .24], [.08, .31], [.05, .34], [.09, .39]]), toon({ color: 0x9a6234 }), -.2, .39, .31, outfits.santa);
      sack.rotation.z = .2;
      ring(.058, .016, gold, .33, sack);
      const present = (size, color, ribbon, x, y, z, turn) => {
        const box = new THREE.Group();
        box.position.set(x, y, z);
        box.rotation.set(turn, .5, turn);
        outfits.santa.add(box);
        const half = size / 2;
        const square = new THREE.Shape();
        square.moveTo(-half, -half);
        for (const [cx, cy, ex, ey] of [[half, -half, half, 0], [half, half, 0, half], [-half, half, -half, 0], [-half, -half, -half, -half]]) square.quadraticCurveTo(cx * 1.12, cy * 1.12, ex, ey);
        part(new THREE.ExtrudeGeometry(square, { depth: size, bevelEnabled: true, bevelSize: .014, bevelThickness: .014, bevelSegments: 4 }).translate(0, 0, -half), toon({ color }), 0, 0, 0, box);
        for (const lean of [-1, 1]) part(new THREE.TorusGeometry(size * .22, .012, 8, 18), ribbon, lean * size * .2, half + .03, 0, box).rotation.z = lean * .5;
      };
      present(.12, 0x22703c, gold, -.28, .8, .33, .25);
      present(.1, 0xd8261c, white, -.13, .79, .35, -.2);

      // Reindeer: tapered antlers, a soft hood with ears, a glowing nose.
      const hide = toon({ color: 0x8a5a2c });
      const horn = toon({ color: 0xe8d2ac });
      part(new THREE.SphereGeometry(.162, 28, 18, 0, Math.PI * 2, 0, Math.PI * .52), hide, 0, .835, .01, outfits.reindeer).rotation.x = .35;
      for (const side of [-1, 1]) {
        const at = points => points.map(([x, y, z = .03]) => [x * side, y, z]);
        taper(at([[.07, .96], [.15, 1.07], [.18, 1.21], [.25, 1.33]]), .038, .018, horn, outfits.reindeer);
        taper(at([[.15, 1.09], [.25, 1.13], [.33, 1.23]]), .027, .014, horn, outfits.reindeer);
        taper(at([[.18, 1.21], [.12, 1.27], [.1, 1.35]]), .023, .013, horn, outfits.reindeer);
        taper(at([[.11, .93], [.2, .97], [.27, .93]]), .05, .012, hide, outfits.reindeer);
      }
      smooth(.042, new THREE.MeshBasicMaterial({ color: 0xff2a1a }), 0, .79, -.18, outfits.reindeer);
      ring(.125, .052, horn, .695, outfits.reindeer);
      taper([[0, .38, .19], [0, .4, .27], [0, .46, .3]], .065, .025, white, outfits.reindeer);

      // Frost warden: a slender ice crown, shoulder shards and a frosted collar.
      const ice = toon({ color: 0xbfeaff, emissive: 0x1f5c80 });
      const spindle = profile([[.001, 0], [.55, .1], [1, .3], [.62, .65], [.001, 1]]);
      const shard = (width, height, x, y, z, tiltX, tiltZ) => {
        const geometry = spindle.clone().scale(width, height, width);
        const mesh = part(geometry, ice, x, y, z, outfits.ice);
        mesh.rotation.set(tiltX, 0, tiltZ);
      };
      ring(.138, .026, ice, .925, outfits.ice);
      for (let index = 0; index < 9; index += 1) {
        const angle = index / 9 * Math.PI * 2;
        const tall = index % 2 ? .11 : .17;
        shard(.028, index === 0 ? .2 : tall, Math.sin(angle) * .135, .93, Math.cos(angle) * .135, Math.cos(angle) * .3, -Math.sin(angle) * .3);
      }
      for (const side of [-1, 1]) {
        smooth(.085, ice, side * .17, .665, .02, outfits.ice).scale.set(1.15, .6, 1);
        shard(.045, .22, side * .2, .68, .04, .1, -side * .65);
        shard(.032, .17, side * .25, .65, .07, .2, -side * 1.15);
        shard(.028, .15, side * .15, .7, .1, .55, -side * .25);
      }
      ring(.12, .032, ice, .7, outfits.ice);

      const eyeShine = color => new THREE.MeshBasicMaterial({ color });
      // A flat, rounded feather or leaf that lies along its own up axis.
      const blade = (width, height, material, x, y, z, parent, tiltX, tiltZ) => {
        const mesh = part(spindle.clone().scale(width, height, width * .35), material, x, y, z, parent);
        mesh.rotation.set(tiltX, 0, tiltZ);
        return mesh;
      };
      const hoodCap = (material, parent) => part(new THREE.SphereGeometry(.165, 28, 18, 0, Math.PI * 2, 0, Math.PI * .55), material, 0, .835, .012, parent).rotation.x = .4;

      // Raven: a deep hood, a golden beak over the brow and layered feathers on the shoulders and back.
      const night = toon({ color: 0x23212d });
      const sheen = toon({ color: 0x45416e, emissive: 0x0d0b22 });
      hoodCap(night, outfits.raven);
      taper([[0, .975, -.08], [0, .98, -.17], [0, .93, -.24]], .05, .008, gold, outfits.raven);
      for (const side of [-1, 1]) {
        smooth(.024, eyeShine(0xc9b8ff), side * .065, .985, -.11, outfits.raven);
        for (let index = 0; index < 4; index += 1) blade(.042, .22 - index * .022, index % 2 ? sheen : night, side * (.13 + index * .045), .71 - index * .028, .09 + index * .012, outfits.raven, 2.5, side * (.5 + index * .17));
        blade(.03, .16, sheen, side * .035, .93, .15, outfits.raven, 1.9, -side * .2);
      }
      for (let index = -3; index <= 3; index += 1) blade(.05, .25 - Math.abs(index) * .025, index % 2 ? sheen : night, index * .055, .66, .2, outfits.raven, 2.9, index * .09);
      ring(.13, .04, night, .7, outfits.raven);

      // Royal guard: a gilded helm with a red plume, round pauldrons and a sash of gold.
      const steelGold = toon({ color: 0xf0bc3c, emissive: 0x4a3000 });
      const crimson = toon({ color: 0xb3202a });
      part(new THREE.SphereGeometry(.166, 28, 18, 0, Math.PI * 2, 0, Math.PI * .5), steelGold, 0, .86, 0, outfits.guard);
      ring(.165, .022, steelGold, .862, outfits.guard);
      for (let index = 0; index < 5; index += 1) taper([[0, 1.01, -.05 + index * .03], [0, 1.16 - index * .008, .04 + index * .04], [0, 1.1 - index * .03, .17 + index * .035]], .042, .012, crimson, outfits.guard);
      for (const side of [-1, 1]) {
        smooth(.105, steelGold, side * .18, .665, .01, outfits.guard).scale.set(1.1, .7, 1.1);
        ring(.09, .014, crimson, .645, outfits.guard, .01).position.x = side * .18;
        taper([[side * .19, .7, .01], [side * .25, .75, .02], [side * .28, .82, .03]], .035, .006, steelGold, outfits.guard);
      }
      ring(.188, .026, steelGold, .41, outfits.guard);
      part(new THREE.CircleGeometry(.075, 24), steelGold, 0, .55, -.212, outfits.guard).rotation.y = Math.PI;
      part(new THREE.CircleGeometry(.035, 4), crimson, 0, .55, -.216, outfits.guard).rotation.y = Math.PI;

      // Forest spirit: a crown of branches and leaves, a leaf mantle and drifting lights.
      const bark = toon({ color: 0x6b4a2a });
      const leafLight = toon({ color: 0x6fbf4a, emissive: 0x153a08 });
      const leafDark = toon({ color: 0x2f7a3c });
      const glow = eyeShine(0xd6ff8a);
      hoodCap(leafDark, outfits.forest);
      ring(.14, .026, bark, .93, outfits.forest);
      for (const side of [-1, 1]) {
        taper([[side * .09, .94, .02], [side * .2, 1.08, .03], [side * .19, 1.2, .02], [side * .26, 1.31, .04]], .032, .01, bark, outfits.forest);
        taper([[side * .2, 1.08, .03], [side * .31, 1.14, .02], [side * .34, 1.22, .03]], .02, .008, bark, outfits.forest);
        for (const [x, y] of [[.26, 1.33], [.34, 1.24], [.18, 1.22]]) {
          blade(.038, .09, leafLight, side * x, y - .03, .03, outfits.forest, 0, -side * .5);
          smooth(.018, glow, side * (x + .03), y + .08, .03, outfits.forest);
        }
      }
      for (let index = 0; index < 14; index += 1) {
        const angle = index / 14 * Math.PI * 2;
        blade(.045, .17, index % 2 ? leafLight : leafDark, Math.sin(angle) * .14, .69, Math.cos(angle) * .14, outfits.forest, Math.cos(angle) * 2.3, -Math.sin(angle) * 2.3);
      }
      for (const [x, y, z] of [[-.36, .9, .1], [.38, .72, .12], [-.3, .45, .22], [.3, 1.02, -.05]]) smooth(.022, glow, x, y, z, outfits.forest);

      // Sheriff's Crimson: a wide black hat with a long red feather, a standing collar and a gold chain.
      const felt = toon({ color: 0x1f1716 });
      const crimson2 = toon({ color: 0xb3201c, emissive: 0x200404 });
      ring(.21, .034, felt, .935, outfits.sheriff);
      part(new THREE.CylinderGeometry(.2, .2, .03, 32), felt, 0, .935, 0, outfits.sheriff);
      part(profile([[.001, 0], [.14, 0], [.13, .08], [.105, .15], [.001, .165]]), felt, 0, .935, 0, outfits.sheriff);
      ring(.138, .022, gold, .972, outfits.sheriff);
      taper([[.11, .98, .03], [.24, 1.1, .08], [.3, 1.2, .17], [.27, 1.22, .28]], .045, .008, crimson2, outfits.sheriff);
      for (const side of [-1, 1]) {
        taper([[side * .08, .68, .11], [side * .17, .76, .1], [side * .2, .87, .08]], .055, .012, crimson2, outfits.sheriff);
        smooth(.085, felt, side * .17, .66, .02, outfits.sheriff).scale.set(1.15, .55, 1.1);
        smooth(.026, gold, side * .2, .68, -.05, outfits.sheriff);
      }
      for (let index = -4; index <= 4; index += 1) smooth(.018, gold, index * .032, .655 - (1 - (index / 4) ** 2) * .09, -.185, outfits.sheriff);
      part(new THREE.CircleGeometry(.045, 5), gold, 0, .545, -.213, outfits.sheriff).rotation.y = Math.PI;

      // Legend of Sherwood: a golden hood in a laurel crown, leaf-shaped pauldrons and drifting gold light.
      const bright = toon({ color: 0xffd34d, emissive: 0x6b4400 });
      const laurel = toon({ color: 0x2f8a45, emissive: 0x0a2a10 });
      const shine = new THREE.MeshBasicMaterial({ color: 0xfff1a8 });
      const leaf = (width, height, material, x, y, z, tiltX, tiltZ) => {
        const mesh = part(new THREE.SphereGeometry(1, 14, 10).scale(width, height, width * .4), material, x, y, z, outfits.legend);
        mesh.rotation.set(tiltX, 0, tiltZ);
        return mesh;
      };
      part(new THREE.SphereGeometry(.166, 28, 18, 0, Math.PI * 2, 0, Math.PI * .5), bright, 0, .855, .012, outfits.legend).rotation.x = .3;
      ring(.163, .018, laurel, .9, outfits.legend);
      for (let index = 0; index < 12; index += 1) {
        const angle = index / 12 * Math.PI * 2;
        const x = Math.sin(angle) * .165, z = Math.cos(angle) * .165;
        leaf(.032, .082, index % 2 ? bright : laurel, x, .955, z, Math.cos(angle) * .55, -Math.sin(angle) * .55);
      }
      smooth(.038, shine, 0, .945, -.175, outfits.legend);
      for (const side of [-1, 1]) {
        smooth(.1, bright, side * .18, .665, .01, outfits.legend).scale.set(1.1, .65, 1.1);
        for (let index = 0; index < 3; index += 1) leaf(.04, .12 - index * .018, index % 2 ? bright : laurel, side * (.25 + index * .035), .67 - index * .04, .05 + index * .02, .5, -side * (1.2 + index * .25));
      }
      ring(.188, .028, bright, .41, outfits.legend);
      part(new THREE.CircleGeometry(.07, 6), bright, 0, .55, -.212, outfits.legend).rotation.y = Math.PI;
      smooth(.026, shine, 0, .55, -.218, outfits.legend);
      for (const [x, y, z] of [[-.38, .95, .08], [.4, .7, .12], [-.32, .42, .2], [.31, 1.1, -.04], [0, 1.22, .1]]) smooth(.022, shine, x, y, z, outfits.legend);

      // Snowman: three soft balls, a tall hat, a carrot nose and a long scarf.
      const snow = toon({ color: 0xf6f9fd, emissive: 0x1a222c });
      const carrot = toon({ color: 0xf2811d });
      const scarf = toon({ color: 0xc0261c });
      smooth(.235, snow, 0, .34, .02, outfits.snowman).scale.set(1, .9, 1);
      smooth(.19, snow, 0, .57, .02, outfits.snowman);
      smooth(.168, snow, 0, .845, 0, outfits.snowman);
      ring(.13, .04, scarf, .715, outfits.snowman);
      taper([[.09, .72, .1], [.14, .62, .2], [.13, .46, .26]], .045, .03, scarf, outfits.snowman);
      taper([[0, .83, -.16], [0, .82, -.24], [0, .8, -.31]], .032, .004, carrot, outfits.snowman);
      for (const side of [-1, 1]) smooth(.022, dark, side * .06, .885, -.155, outfits.snowman);
      ring(.175, .022, dark, .975, outfits.snowman);
      part(profile([[.001, 0], [.125, 0], [.115, .06], [.128, .17], [.001, .175]]), dark, 0, .975, 0, outfits.snowman);
      ring(.12, .022, scarf, 1.01, outfits.snowman);
      for (const y of [.62, .5, .38]) smooth(.022, dark, 0, y, y > .55 ? -.175 : y > .45 ? -.185 : -.23, outfits.snowman);
    }
    const plainHead = new THREE.Group();
    body.add(plainHead);
    santaHat.visible = festive;
    plainHead.visible = !festive;
    {
      const hood = part(new THREE.ConeGeometry(.18, .32, 32), green, 0, .99, .05, plainHead);
      hood.rotation.x = -.35;
      const quill = part(new THREE.ConeGeometry(.03, .26, 14), feather, .12, 1.08, .06, plainHead);
      quill.rotation.z = -.7;
    }
    // The cape hangs from the shoulders, so it swings from the top.
    let capeGeometry = new THREE.BoxGeometry(.34, .42, .03);
    capeGeometry.translate(0, -.21, 0);
    {
      // A draped cloak with a scalloped hem.
      const drape = new THREE.Shape();
      drape.moveTo(-.11, 0);
      drape.lineTo(.11, 0);
      drape.bezierCurveTo(.16, -.14, .19, -.28, .2, -.41);
      for (let fold = 2; fold >= -2; fold -= 1) drape.quadraticCurveTo(fold * .08, -.49, fold * .08 - .04, -.42);
      drape.bezierCurveTo(-.19, -.28, -.16, -.14, -.11, 0);
      capeGeometry = new THREE.ExtrudeGeometry(drape, { depth: .02, curveSegments: 14, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 3 });
    }
    const cape = part(capeGeometry, capeCloth, 0, .72, .17);
    const hem = new THREE.Group();
    const hemGold = toon({ color: 0xffd34d, emissive: 0x6b4400 });
    for (let fold = -2; fold <= 2; fold += 1) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(.028, 12, 10), hemGold);
      bead.position.set(fold * .08, -.445, .02);
      hem.add(bead);
    }
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .44, 8), hemGold);
      edge.position.set(side * .155, -.2, .022);
      edge.rotation.z = side * .21;
      hem.add(edge);
    }
    hem.visible = false;
    cape.add(hem);
    const quiver = part(new THREE.CylinderGeometry(.06, .05, .36, 20), brown, .1, .6, .2);
    quiver.rotation.z = -.4;
    // One arm bone: a box one unit long that is stretched between two joints.
    const boneGeometry = new THREE.LatheGeometry([[.001, -.56], [.034, -.5], [.048, -.36], [.048, .36], [.034, .5], [.001, .56]].map(([x, y]) => new THREE.Vector2(x, y)), 16).rotateX(Math.PI / 2);
    const bone = material => part(boneGeometry, material, 0, 0, 0);
    const hand = () => part(new THREE.SphereGeometry(.055, 16, 12), skin, 0, 0, 0);
    const bowArm = { upper: bone(green), fore: bone(brown), hand: hand() };
    const drawArm = { upper: bone(green), fore: bone(brown), hand: hand() };
    // Two limbs that turn at the grip, so the bow bends as it is drawn.
    const limbs = [1, -1].map(side => {
      const limb = new THREE.Group();
      limb.position.set(0, .62, GRIP);
      const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [0, .13, .005], [0, .25, .05], [0, .34, .14]]
        .map(([x, y, z]) => new THREE.Vector3(x, y * side, z)));
      part(new THREE.TubeGeometry(curve, 32, .024, 12), bowWood, 0, 0, 0, limb);
      body.add(limb);
      return limb;
    });
    // Candy cane stripes and hooked ends, shown only for that bow.
    const stripes = [];
    {
      const white = toon({ color: 0xfbf8f0 });
      limbs.forEach((limb, index) => {
        const side = index ? -1 : 1;
        const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [0, .13, .005], [0, .25, .05], [0, .34, .14]].map(([x, y, z]) => new THREE.Vector3(x, y * side, z)));
        const group = new THREE.Group();
        for (let step = 1; step <= 6; step += 1) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(.028, .013, 6, 12), white);
          ring.position.copy(curve.getPoint(step / 7));
          ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangent(step / 7).normalize());
          group.add(ring);
        }
        const hook = new THREE.Mesh(new THREE.TorusGeometry(.055, .022, 8, 14, Math.PI * 1.25), white);
        hook.position.set(0, .375 * side, .11);
        hook.rotation.set(0, Math.PI / 2, side > 0 ? 0 : Math.PI);
        group.add(hook);
        group.visible = false;
        limb.add(group);
        stripes.push(group);
      });
    }
    // The dragon bow has a head at each tip and a ridge of spines; the gingerbread bow has icing.
    const bowParts = { candy: stripes, dragon: [], ginger: [], blackknight: [] };
    limbs.forEach((limb, index) => {
      const side = index ? -1 : 1;
      const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [0, .13, .005], [0, .25, .05], [0, .34, .14]].map(([x, y, z]) => new THREE.Vector3(x, y * side, z)));
      const add = (group, geometry, material, x, y, z) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        group.add(mesh);
        softened(archer);
    return mesh;
      };
      const dragon = new THREE.Group();
      const scales = toon({ color: 0x25986c, emissive: 0x06281a });
      const fang = toon({ color: 0xf6e7b8 });
      const ember = new THREE.MeshBasicMaterial({ color: 0xffb327 });
      for (let step = 1; step <= 5; step += 1) {
        const point = curve.getPoint(step / 6);
        const spine = add(dragon, new THREE.ConeGeometry(.022, .085, 10), fang, 0, point.y, point.z - .04);
        spine.rotation.x = -Math.PI / 2 + side * .35;
      }
      add(dragon, new THREE.SphereGeometry(.065, 18, 14), scales, 0, .355 * side, .15).scale.set(.9, .9, 1.15);
      add(dragon, new THREE.ConeGeometry(.045, .12, 16), scales, 0, .395 * side, .215).rotation.x = Math.PI / 2 * .6 + (side > 0 ? 0 : Math.PI * .8);
      for (const x of [-1, 1]) {
        const horn = add(dragon, new THREE.ConeGeometry(.018, .11, 10), fang, x * .045, .43 * side, .11);
        horn.rotation.set(side > 0 ? -.7 : Math.PI + .7, 0, -x * .45 * side);
        add(dragon, new THREE.SphereGeometry(.016, 10, 8), ember, x * .052, .37 * side, .18);
      }
      const ginger = new THREE.Group();
      const icing = toon({ color: 0xfbf8f0 });
      for (let step = 1; step <= 14; step += 1) {
        const point = curve.getPoint(step / 15);
        add(ginger, new THREE.SphereGeometry(.015, 10, 8), icing, step % 2 ? .016 : -.016, point.y, point.z - .022);
      }
      add(ginger, new THREE.SphereGeometry(.052, 18, 14), toon({ color: side > 0 ? 0xd8261c : 0x22903c }), 0, .365 * side, .155);
      add(ginger, new THREE.TorusGeometry(.04, .011, 8, 20), icing, 0, .338 * side, .14).rotation.x = Math.PI / 2 - side * .9;
      const knight = new THREE.Group();
      const iron = toon({ color: 0x8d96a6, emissive: 0x10141c });
      const ruby = new THREE.MeshBasicMaterial({ color: 0xff2a3c });
      for (let step = 1; step <= 4; step += 1) {
        const point = curve.getPoint(step / 5);
        const band = add(knight, new THREE.TorusGeometry(.03, .011, 8, 14), iron, 0, point.y, point.z);
        band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangent(step / 5).normalize());
        add(knight, new THREE.ConeGeometry(.02, .09, 8), iron, 0, point.y, point.z - .055).rotation.x = -Math.PI / 2 + side * .5;
      }
      add(knight, new THREE.OctahedronGeometry(.065), ruby, 0, .36 * side, .15);
      add(knight, new THREE.ConeGeometry(.032, .15, 8), iron, 0, .43 * side, .19).rotation.x = side > 0 ? .6 : Math.PI - .6;
      for (const [name, group] of [["dragon", dragon], ["ginger", ginger], ["blackknight", knight]]) {
        group.visible = false;
        limb.add(group);
        bowParts[name].push(group);
      }
    });
    part(new THREE.CylinderGeometry(.035, .035, .1, 8), brown, 0, .62, GRIP);
    const stringGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    const string = new THREE.Line(stringGeometry, new THREE.LineBasicMaterial({ color: 0xf6ecd2 }));
    string.frustumCulled = false;
    body.add(string);
    const nocked = new THREE.Group();
    const nockShaft = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .5, 5), toon({ color: 0xd8c39a }));
    nockShaft.rotation.x = Math.PI / 2;
    nocked.add(nockShaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(.04, .09, 6), toon({ color: 0x8a949c }));
    tip.rotation.x = -Math.PI / 2;
    tip.position.z = -.28;
    nocked.add(tip);
    body.add(nocked);
    archer.scale.setScalar(1.5);
    this.scene.add(archer);
    this.archer = { root: archer, tumbler, body, legs, bowArm, drawArm, limbs, stringGeometry, cape, nocked };
    this.wardrobe = { cloth: green, cape: capeCloth, quill: feather, bow: bowWood };
    this.costume = { outfits, santaHat, plainHead, bowParts, hem };
    this.poseArcher({});
  }

  // Sets every joint. pull: how far the bow is drawn (0 to 1); run: the stride clock while running,
  // otherwise null; reload: the hand is at the quiver; roll: progress of a dodge roll (0 to 1).
  poseArcher({ pull = 0, run = null, reload = false, roll = 0, fall = 0, recoil = 0, lean = 0, clock = 0, still = false }) {
    const { tumbler, body, legs, bowArm, drawArm, limbs, stringGeometry, cape, nocked } = this.archer;
    const running = run !== null;
    const tuck = roll > 0 && !still ? Math.sin(Math.PI * Math.min(1, roll)) : 0;
    legs.forEach(({ hip, knee }, index) => {
      const step = index ? Math.PI : 0;
      let swing = index ? -.28 : .34;
      let bend = index ? -.22 : -.3;
      if (running) {
        swing = Math.sin(run + step) * .85;
        bend = -.2 - Math.max(0, Math.cos(run + step)) * 1.15;
      }
      hip.rotation.x = swing + (1.6 - swing) * tuck;
      knee.rotation.x = bend + (-2.2 - bend) * tuck;
    });
    // A dodge is a tucked forward somersault, high enough that the head clears the planks.
    tumbler.rotation.x = (still ? 0 : -Math.PI * 2 * (roll * roll * (3 - 2 * roll))) + fall * 1.4;
    tumbler.position.y = HIP + tuck * .3;
    body.position.y = running ? Math.abs(Math.cos(run)) * .03 : still ? 0 : Math.sin(clock / 480) * .007;
    body.rotation.x = -lean - recoil * .12 - tuck * .7;
    body.rotation.y = running || tuck ? 0 : -.16 * pull;

    const flex = pull * .27;
    const tipY = .34 * Math.cos(flex) - .14 * Math.sin(flex);
    const tipZ = GRIP + .34 * Math.sin(flex) + .14 * Math.cos(flex);
    limbs[0].rotation.x = flex;
    limbs[1].rotation.x = -flex;
    const nock = tipZ + pull * .24;
    const points = stringGeometry.attributes.position;
    points.setXYZ(0, 0, .62 + tipY, tipZ);
    points.setXYZ(1, 0, .62, nock);
    points.setXYZ(2, 0, .62 - tipY, tipZ);
    points.needsUpdate = true;
    nocked.position.set(0, .62, nock - .25);

    setArm(bowArm, [.13, .66, -.02], [.1, .61, -.22], [.01, .62, GRIP + .02]);
    if (reload) {
      const reach = still ? 0 : Math.sin(clock / 70) * .05;
      setArm(drawArm, [-.14, .66, 0], [-.22, .8, .14], [.03, .84 + reach, .19]);
    } else {
      setArm(drawArm, [-.14, .66, 0], [-.3 - pull * .03, .66, nock + .05], [-.02, .62, nock]);
    }
    // The cape trails behind a run, a roll and the kick of a shot.
    const flap = still ? 0 : Math.sin(clock / (running ? 90 : 300)) * (running ? .14 : .05);
    cape.rotation.x = -(.1 + (running ? .55 : 0) + tuck * .7 + recoil * .18 + flap);
  }

  // Puts the worn looks on the archer and the wall. Colours only, so no rule changes.
  dress(colors) {
    this.trailLook.color.setHex(colors.trail ?? 0xff8a2a);
    const { outfits, santaHat, plainHead, bowParts } = this.costume;
    for (const [name, group] of Object.entries(outfits)) group.visible = colors.outfit === name;
    this.costume.hem.visible = colors.outfit === "legend";
    // Antlers and the ice crown take the hat's place.
    santaHat.visible = colors.outfit === "santa" || (festive && !colors.outfit);
    plainHead.visible = !festive && !colors.outfit;
    for (const [style, groups] of Object.entries(bowParts)) for (const group of groups) group.visible = colors.bowStyle === style;
    for (const [part, material] of Object.entries(this.wardrobe)) if (colors[part] !== undefined) material.color.setHex(colors[part]);
    if (this.banners) this.scene.remove(this.banners);
    this.banners = null;
    if (colors.banner === undefined) return;
    this.banners = new THREE.Group();
    const wood = toon({ color: 0x4a2c12 });
    const cloth = toon({ color: colors.banner });
    const gold = toon({ color: 0xf2c14e });
    for (const x of [-COLS / 2 + .35, COLS / 2 - .35]) {
      const pole = inked(new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 1.5, 12), wood), .02);
      pole.position.set(x, .75, 1.12);
      const flag = inked(new THREE.Mesh(new THREE.BoxGeometry(.42, .55, .03), cloth), .022);
      flag.position.set(x + .22 * -Math.sign(x), 1.2, 1.12);
      const mark = new THREE.Mesh(new THREE.CircleGeometry(.1, 5), gold);
      mark.position.set(flag.position.x, 1.22, 1.14);
      this.banners.add(pole, flag, mark);
      if (colors.bannerStyle === "lion") {
        // A golden lion's head: a pointed mane, then the face.
        mark.visible = false;
        const mane = new THREE.Shape();
        mane.moveTo(0, .17);
        for (let index = 1; index <= 11; index += 1) {
          const at = step => [Math.sin(step / 11 * Math.PI * 2), Math.cos(step / 11 * Math.PI * 2)];
          const [bx, by] = at(index - .5);
          const [x, y] = at(index);
          mane.quadraticCurveTo(bx * .23, by * .23 - (index === 6 ? .05 : 0), x * .15, y * .17);
        }
        const dark = new THREE.MeshBasicMaterial({ color: 0x3a1a08 });
        const tawny = toon({ color: 0xf6c35a });
        const face = (geometry, material, x, y, z, stretch = 1) => {
          const mesh = new THREE.Mesh(geometry, material);
          mesh.position.set(flag.position.x + x, 1.22 + y, 1.14 + z);
          mesh.scale.y = stretch;
          this.banners.add(mesh);
        };
        face(new THREE.ShapeGeometry(mane, 8), toon({ color: 0xc8701a }), 0, 0, 0);
        for (const side of [-1, 1]) {
          face(new THREE.CircleGeometry(.038, 14), tawny, side * .075, .08, .004);
          face(new THREE.CircleGeometry(.017, 10), dark, side * .075, .08, .006);
        }
        face(new THREE.CircleGeometry(.095, 24), tawny, 0, -.005, .008, 1.12);
        const white = new THREE.MeshBasicMaterial({ color: 0xfff0cf });
        for (const side of [-1, 1]) {
          face(new THREE.CircleGeometry(.04, 16), white, side * .03, -.048, .012);
          face(new THREE.CircleGeometry(.014, 10), dark, side * .038, .025, .012, 1.3);
        }
        face(new THREE.CircleGeometry(.028, 3, -Math.PI / 2), dark, 0, -.022, .016);
        face(new THREE.PlaneGeometry(.008, .04), dark, 0, -.055, .016);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(.44, .05, .035), gold);
        trim.position.set(flag.position.x, .935, 1.12);
        this.banners.add(trim);
      }
      if (colors.bannerStyle !== "holly") continue;
      // A wreath with berries on the pole, and a star on top.
      const leaf = toon({ color: 0x2f8a45 });
      const berry = toon({ color: 0xd8261c });
      const wreath = inked(new THREE.Mesh(new THREE.TorusGeometry(.19, .065, 12, 28), leaf), .022);
      wreath.position.set(x, .62, 1.18);
      this.banners.add(wreath);
      for (let index = 0; index < 6; index += 1) {
        const angle = index / 6 * Math.PI * 2;
        const dot = new THREE.Mesh(new THREE.SphereGeometry(.04, 8, 6), berry);
        dot.position.set(x + Math.cos(angle) * .19, .62 + Math.sin(angle) * .19, 1.25);
        this.banners.add(dot);
      }
      const star = inked(new THREE.Mesh(new THREE.OctahedronGeometry(.1), gold), .02);
      star.position.set(x, 1.58, 1.12);
      this.banners.add(star);
    }
    softened(this.banners);
    this.scene.add(this.banners);
  }

  buildGuide() {
    this.dotLook = new THREE.MeshBasicMaterial({ color: 0x2a1a0c, transparent: true });
    this.afterLook = new THREE.MeshBasicMaterial({ color: 0x1f6fa8, transparent: true });
    const dot = new THREE.CircleGeometry(.045, 10);
    this.dots = Array.from({ length: 48 }, () => {
      const mesh = new THREE.Mesh(dot, this.dotLook);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      return mesh;
    });
    this.target = new THREE.Mesh(new THREE.RingGeometry(.12, .17, 20), new THREE.MeshBasicMaterial({ color: 0x2a1a0c }));
    this.target.rotation.x = -Math.PI / 2;
    this.scene.add(this.target);
  }

  // Words over the field live in HTML, so they stay sharp at any size.
  buildOverlay() {
    const layer = document.createElement("div");
    layer.className = "arena-layer";
    this.parent.appendChild(layer);
    const make = className => {
      const element = document.createElement("div");
      element.className = className;
      layer.appendChild(element);
      return element;
    };
    this.layer = layer;
    this.quiverText = make("arena-quiver");
    this.speedText = make("arena-speed");
    this.comboText = make("arena-combo");
    this.finger = make("arena-finger");
    // Split is its own button, so a stray tap on the field never uses it.
    this.splitButton = document.createElement("button");
    this.splitButton.type = "button";
    this.splitButton.className = "arena-split";
    this.splitButton.innerHTML = "<b>SPLIT ARROW</b><small>Your arrow becomes 3<span> · Space</span></small>";
    this.splitButton.hidden = true;
    this.splitButton.addEventListener("click", () => this.split());
    layer.appendChild(this.splitButton);
    this.veil = make("arena-veil");
    this.danger = make("arena-danger");
    this.popups = Array.from({ length: 36 }, () => ({ element: make("arena-popup"), life: 0, at: new THREE.Vector3() }));
  }

  bindInput() {
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", event => {
      // A tap meant for the split that comes just late must not fire a new shot.
      if (!this.canAim() || this.clock - this.volleyEnded < 400) return;
      audio.unlock();
      this.aiming = true;
      canvas.setPointerCapture?.(event.pointerId);
      this.aimAt(event);
    });
    canvas.addEventListener("pointermove", event => { if (this.aiming) this.aimAt(event); });
    const release = event => {
      if (!this.aiming) return;
      this.aiming = false;
      if (this.aimAt(event)) this.shoot();
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", () => { this.aiming = false; });
  }

  // ---------- The same controls as the 2D arena ----------
  reset() {
    for (const views of [this.views, this.pickupViews, this.arrowViews]) {
      views.forEach(view => this.scene.remove(view.group ?? view));
      views.clear();
    }
    for (const list of [this.debris, this.rings, this.beams]) {
      list.forEach(item => this.scene.remove(item.mesh));
      list.length = 0;
    }
    this.layer?.querySelectorAll(".arena-call").forEach(element => element.remove());
    this.popups?.forEach(popup => { popup.life = 0; popup.element.style.opacity = 0; });
    Object.assign(this, {
      angle: 900, aiming: false, pending: 0, clock: 0, volleyEnded: -1e9, speed: 1, fired: 0, waiting: false, waitingSince: 0,
      landing: null, splitHint: 0, recoil: 0, pull: 0, slow: 0, cheer: 0, hurt: 0, fall: 0, shake: 0, lastBoom: -1000, shownHits: 0, flash: 0
    });
    this.previous = new Map();
    this.act = actFor(this.state);
    this.paintAct(this.act, 1);
    this.finalShown = this.state.level > 0 && this.state.wave >= this.state.waveLimit;
  }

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
    if (this.canAim()) this.angle = Math.max(sim.MIN_ANGLE, Math.min(sim.MAX_ANGLE, this.angle + tenths));
  }

  // The pointer is traced onto the ground, then turned into the same angle the 2D arena uses.
  aimAt(event) {
    const box = this.canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, -(event.clientY - box.top) / box.height * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, this.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!hit) return false;
    const x = (hit.x + COLS / 2) * CELL;
    const y = (hit.z + ROWS) * CELL;
    // Releasing below the archer cancels the shot.
    if (y > LAUNCH_Y - 12) return false;
    const tenths = Math.round(Math.atan2(LAUNCH_Y - y, x - this.state.launchX / UNIT) * 1800 / Math.PI);
    this.angle = Math.max(sim.MIN_ANGLE, Math.min(sim.MAX_ANGLE, tenths));
    return true;
  }

  // While a held shot is in the air, one tap splits its lead arrow.
  canSplit() {
    return this.playing && this.state.phase === "flying" && this.state.landing && this.state.flying.length > 0;
  }

  split() {
    if (!this.canSplit()) return;
    this.land(this.state.tick);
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

  async commit(action) {
    const { state } = this;
    this.waiting = true;
    this.waitingSince = this.clock;
    const allowed = await this.hooks.onCommit(action);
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

  refresh() {
    const width = Math.max(1, this.parent.clientWidth);
    const height = Math.max(1, this.parent.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  // Where a rectangle of the field (2D field pixels) is on the page, for the tutorial.
  fieldRect(x, y, w, h) {
    const box = this.canvas.getBoundingClientRect();
    const corners = [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x - w / 2, y + h / 2], [x + w / 2, y + h / 2]]
      .map(([px, py]) => this.toScreen(new THREE.Vector3(worldX(px), 0, worldZ(py))));
    const xs = corners.map(point => point.x);
    const ys = corners.map(point => point.y);
    return { left: box.left + Math.min(...xs), top: box.top + Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }

  // A point in the world to pixels inside the canvas.
  toScreen(point) {
    const projected = point.clone().project(this.camera);
    return { x: (projected.x + 1) / 2 * this.canvas.clientWidth, y: (1 - projected.y) / 2 * this.canvas.clientHeight };
  }

  // ---------- Effects ----------
  level(block) {
    if (block.hp <= this.state.arrows) return "easy";
    return block.hp <= this.state.arrows * 2 ? "tough" : "deadly";
  }

  announce(text, y = FIELD_H / 2, { x = FIELD_W / 2, color = "#fff4d6", size = 22, delay = 0 } = {}) {
    const element = document.createElement("div");
    element.className = "arena-call";
    element.textContent = text;
    // Field coordinates become a place on the ground, then a place on screen.
    const at = this.toScreen(new THREE.Vector3(worldX(x), .6, worldZ(y)));
    Object.assign(element.style, { left: `${at.x}px`, top: `${at.y}px`, color, fontSize: `${size * .9}px`, animationDelay: `${delay}ms` });
    this.layer.appendChild(element);
    setTimeout(() => element.remove(), 1700 + delay);
  }

  popup(x, y, text, color) {
    const popup = this.popups.find(item => item.life <= 0);
    if (!popup) return;
    popup.life = 520;
    popup.at.set(worldX(x) + random(-.25, .25), 1.3, worldZ(y));
    popup.element.textContent = text;
    popup.element.style.color = color;
  }

  // Splinters, sparks and flames are all small boxes thrown with gravity (or against it).
  burst(x, z, material, count, { power = 1, height = .4, rise = false, size = [.06, .18] } = {}) {
    if (reducedMotion.matches) count = Math.min(count, 4);
    for (let i = 0; i < count; i += 1) {
      const scale = random(...size);
      const mesh = new THREE.Mesh(this.chip, material);
      mesh.scale.setScalar(scale);
      mesh.position.set(x + random(-.25, .25), height + Math.random() * .3, z + random(-.25, .25));
      mesh.castShadow = !rise;
      this.scene.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const speed = random(1.2, 3.8) * power;
      this.debris.push({
        mesh, scale, rise, life: rise ? random(.4, .8) : random(1.2, 1.9),
        velocity: new THREE.Vector3(Math.cos(angle) * speed, rise ? random(1, 2.5) : random(2.5, 5.5) * Math.sqrt(power), Math.sin(angle) * speed),
        spin: new THREE.Vector3(random(0, 12), random(0, 12), random(0, 12))
      });
    }
  }

  ring(x, z, color, size) {
    if (reducedMotion.matches) return;
    const mesh = new THREE.Mesh(this.ringGeometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, .03, z);
    mesh.scale.setScalar(.1);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: 0, size });
  }

  flashScreen(color, alpha, duration = 300) {
    if (reducedMotion.matches) return;
    this.veil.style.transition = "none";
    this.veil.style.background = color;
    this.veil.style.opacity = alpha;
    requestAnimationFrame(() => {
      this.veil.style.transition = `opacity ${duration}ms ease-out`;
      this.veil.style.opacity = 0;
    });
  }

  shakeBy(strength) {
    if (!reducedMotion.matches) this.shake = Math.max(this.shake, strength);
  }

  savour(duration) {
    if (!reducedMotion.matches) this.slow = duration;
  }

  // ---------- Rule events ----------
  handle(event) {
    this[`on_${event.type}`]?.(event);
  }

  on_launch() {
    this.recoil = 1;
    audio.play("launch");
  }

  on_split(event) {
    const x = worldX(event.x / UNIT);
    const z = worldZ(event.y / UNIT);
    this.ring(x, z, 0xffd35c, 1.2);
    this.burst(x, z, this.goldLook, 12, { rise: true, height: .4, size: [.04, .08] });
    this.announce("SPLIT!", event.y / UNIT - 30, { x: Math.max(50, Math.min(FIELD_W - 50, event.x / UNIT)), size: 22, color: "#ffd35c" });
    audio.play("upgrade");
  }

  on_hit(event) {
    const { block, source } = event;
    const [x, y] = centre(block);
    const view = this.views.get(block);
    if (view) {
      view.punch = 1;
      if (this.clock > view.flashUntil + 110) view.flashUntil = this.clock + 70;
    }
    this.popup(x, y, `-${event.amount}`, source === "burn" ? "#ffb066" : source === "blast" ? "#ffe066" : "#ffffff");
    if (source !== "arrow") return;
    if (view && Math.random() < .5) this.burst(worldX(x), worldZ(y), view.body.material, 1, { power: .5, height: .5 });
    audio.play("hit", event.hits);
  }

  on_break(event) {
    this.on_hit(event);
    const { block } = event;
    const [x, y] = centre(block);
    const boss = block.kind === "boss";
    const view = this.views.get(block);
    const material = view?.body.material ?? this.steelLook;
    this.burst(worldX(x), worldZ(y), material, boss ? 70 : 18, { power: boss ? 1.7 : 1, height: .3, size: boss ? [.1, .3] : [.06, .18] });
    if (view) this.burst(worldX(x), worldZ(y), view.cap.material, boss ? 12 : 4, { height: .8 });
    this.ring(worldX(x), worldZ(y), 0xfff0c0, boss ? 2.6 : .9);
    this.shakeBy(boss ? .5 : .07);
    audio.play("break");
    if (boss) this.savour(900);
    else if (!this.state.blocks.length) this.savour(550);
    if (!boss) return;
    this.flashScreen("#ffe6b0", .5, 420);
    this.burst(worldX(x), worldZ(y), this.goldLook, 40, { power: 1.4, size: [.05, .1] });
    this.announce("BOSS DOWN!", FIELD_H * .42, { size: 34 });
    audio.play("clear");
  }

  on_blocked({ block }) {
    const [x, y] = centre(block);
    this.burst(worldX(x), worldZ(y) + .45, this.sparkLook, 4, { power: .6, height: .4, size: [.03, .06] });
    audio.play("blocked");
  }

  on_burn({ block }) {
    const [x, y] = centre(block);
    this.burst(worldX(x), worldZ(y), this.flameLook, 14, { rise: true, height: .6, size: [.06, .14] });
    this.ring(worldX(x), worldZ(y), 0xff7a20, 1.3);
    audio.play("burn");
  }

  on_explode({ block }) {
    const [x, y] = centre(block);
    this.burst(worldX(x), worldZ(y), this.flameLook, 24, { rise: true, height: .4, size: [.1, .22] });
    this.burst(worldX(x), worldZ(y), this.views.get(block)?.body.material ?? this.flameLook, 22, { power: 1.8 });
    this.ring(worldX(x), worldZ(y), 0xffa030, 2.2);
    this.flashScreen("#ffa040", .22);
    this.shakeBy(.3);
    if (this.clock - this.lastBoom > 400) {
      this.lastBoom = this.clock;
      this.announce("BOOM!", y - 18, { x: Math.max(50, Math.min(FIELD_W - 50, x)), size: 24, color: "#ffb347" });
    }
    audio.play("explode");
  }

  on_heal({ block, healer, amount }) {
    const [x, y] = centre(block);
    const caster = this.views.get(healer);
    if (caster) caster.cast = 1;
    this.popup(x, y, `+${amount}`, "#8dffc4");
    this.burst(worldX(x), worldZ(y), this.healLook, 4, { rise: true, height: .7, size: [.04, .08] });
    if (block !== healer && !reducedMotion.matches) {
      const [fromX, fromY] = centre(healer);
      const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(worldX(fromX), .7, worldZ(fromY)), new THREE.Vector3(worldX(x), .7, worldZ(y))]);
      const mesh = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0x8dffc4, transparent: true }));
      this.scene.add(mesh);
      this.beams.push({ mesh, life: 450 });
    }
    audio.play("heal");
  }

  on_pickup(event) {
    const x = event.x / UNIT;
    const y = event.y / UNIT;
    this.announce("+1 ARROW", y, { x: Math.max(60, Math.min(FIELD_W - 60, x)), size: 18, color: "#c8ff80" });
    this.burst(worldX(x), worldZ(y), this.seal, 10, { power: .8, size: [.04, .09] });
    this.ring(worldX(x), worldZ(y), 0xc8ff80, .8);
    audio.play("pickup");
  }

  on_clear() {
    this.announce("FIELD CLEARED +500", FIELD_H * .42, { size: 26 });
    for (let index = 1; index < 6; index += 1) this.burst(worldX(FIELD_W * index / 6), worldZ(FIELD_H * .4), this.goldLook, 10, { size: [.04, .08] });
    audio.play("clear");
    this.cheer = Math.max(this.cheer, 1100);
  }

  on_shield({ blocks }) {
    this.hurt = 700;
    for (const block of blocks) {
      const [x, y] = centre(block);
      this.burst(worldX(x), worldZ(y), this.steelLook, 16);
    }
    this.ring(0, worldZ(GATE_Y), 0x9fd8ff, 5);
    this.flashScreen("#9fd8ff", .4, 420);
    this.shakeBy(.45);
    this.announce("PALISADE HELD!", GATE_Y - 60, { size: 28, color: "#bde8ff" });
    audio.play("shield");
  }

  on_upgrade(event) {
    const x = worldX(this.state.launchX / UNIT);
    const z = worldZ(LAUNCH_Y);
    for (const id of event.synergies ?? []) {
      const { name } = sim.SYNERGIES.find(item => item.id === id);
      this.announce(`SYNERGY!\n${name}`, FIELD_H * .5, { size: 28, color: "#ffd35c", delay: 250 });
      this.burst(x, z, this.goldLook, 30, { size: [.04, .09] });
      this.ring(x, z, 0xffd35c, 2.4);
      audio.play("clear");
    }
    if (event.upgrade === "rockfall") {
      this.announce(`ROCKFALL +${format.format(event.points)}`, FIELD_H * .4, { size: 28 });
      for (let index = 1; index < 6; index += 1) this.burst(worldX(FIELD_W * index / 6), worldZ(GATE_Y - 120), this.steelLook, 10, { power: 1.2 });
      this.shakeBy(.45);
      audio.play("explode");
      return;
    }
    const [text, color] = UPGRADE_CALLS[event.upgrade];
    this.announce(text, FIELD_H * .58, { size: 24 });
    this.ring(x, z, color, 1.8);
    this.burst(x, z, new THREE.MeshBasicMaterial({ color }), 24, { size: [.04, .09] });
    audio.play(event.upgrade === "frost" ? "frost" : "upgrade");
  }

  on_wave(event) {
    this.announce(`${this.fired} arrows → ${this.state.volleyHits} hits`, FIELD_H * .68, { size: 18 });
    if (event.frozen) {
      this.announce("FROZEN IN PLACE!", FIELD_H * .45, { size: 26, color: "#bde8ff" });
      this.flashScreen("#7fd4ff", .28, 1400);
      audio.play("frost");
    } else {
      this.changeAct();
      const boss = this.state.blocks.find(block => block.kind === "boss" && block.row === 1);
      if (boss) {
        this.announce(`${BOSS_NAMES[boss.variant]}\nAPPROACHES`, FIELD_H * .36, { size: 28, color: "#ff9a83", delay: 200 });
        this.flashScreen("#ff3b25", .25, 600);
        this.shakeBy(.25);
        audio.play("boss");
      }
    }
    const { level, wave, waveLimit } = this.state;
    if (level && wave >= waveLimit && !this.finalShown) {
      this.finalShown = true;
      this.announce("FINAL WAVE\nCLEAR THE FIELD", FIELD_H * .56, { size: 26, color: "#ffffff", delay: 400 });
    }
    this.hooks.onSettled();
    if (event.phase === "upgrade") this.hooks.onUpgrade();
  }

  on_over(event) {
    this.playing = false;
    audio.stopMusic();
    if (event.won) {
      this.announce("THE GATE HELD!", FIELD_H * .42, { size: 36 });
      for (let index = 1; index < 8; index += 1) this.burst(worldX(FIELD_W * index / 8), worldZ(FIELD_H * .3), this.goldLook, 16, { size: [.04, .09] });
      this.flashScreen("#ffe6b0", .45, 600);
      this.cheer = 2600;
      audio.play("victory");
    } else {
      this.flashScreen("#ff2a1a", .55, 700);
      this.shakeBy(.6);
      for (let index = 1; index < 6; index += 1) this.burst(worldX(FIELD_W * index / 6), worldZ(GATE_Y), this.steelLook, 8);
      this.fall = .001;
      audio.play("defeat");
    }
    this.hooks.onOver();
  }

  // ---------- Acts: day, night and the blood moon ----------
  changeAct() {
    const act = actFor(this.state);
    if (act === this.act) return;
    this.act = act;
    this.actFrom = this.actNow ?? 0;
    this.actBlend = 0;
    this.announce(ACT_NAMES[act], FIELD_H * .24, { size: 30, color: "#ffffff" });
    audio.music(act);
  }

  paintAct(act, blend) {
    const from = ACTS[this.actFrom ?? act];
    const to = ACTS[act];
    const mix = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), blend);
    this.scene.background.copy(mix(from.sky, to.sky));
    this.scene.fog.color.copy(this.scene.background);
    this.hemi.color.copy(mix(from.hemi[0], to.hemi[0]));
    this.hemi.groundColor.copy(mix(from.hemi[1], to.hemi[1]));
    this.hemi.intensity = from.hemi[2] + (to.hemi[2] - from.hemi[2]) * blend;
    this.sun.color.copy(mix(from.sun[0], to.sun[0]));
    this.sun.intensity = from.sun[1] + (to.sun[1] - from.sun[1]) * blend;
    this.grass.color.copy(mix(from.grass, to.grass));
    this.meadowLook.color.copy(mix(MEADOW, MEADOW).multiply(new THREE.Color(mix(from.grass, to.grass))));
    // Torches matter at night.
    const glow = (act ? 1 : 0) * blend + ((this.actFrom ?? act) ? 1 : 0) * (1 - blend);
    this.torches.forEach(torch => { torch.light.intensity = glow * 6; });
    this.actNow = blend >= 1 ? act : this.actNow;
  }

  // ---------- Views of the rule objects ----------
  makeBlock(block) {
    const boss = block.kind === "boss";
    const group = new THREE.Group();
    const built = soldier(block);
    // A boss fills its three cells; everyone else stands in one.
    const size = boss ? 2.2 : 1;
    built.figure.scale.setScalar(size);
    built.base.scale.set(boss ? block.span * .48 : 1, 1, boss ? 1.4 : 1);
    group.add(built.base, built.figure);
    const height = built.top * size;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(String(block.hp), 0), depthTest: false }));
    label.scale.set(.95, .54, 1);
    // A boss is tall, so its number sits on its chest instead of above its head.
    label.position.set(0, boss ? height * .55 : height + .28, boss ? .9 : .1);
    if (boss) {
      label.scale.set(1.2, .68, 1);
      label.renderOrder = 11;
    }
    label.renderOrder = 10;
    group.add(label);
    const [x, y] = centre(block);
    group.position.set(worldX(x), 0, worldZ(y));
    this.scene.add(group);
    return {
      ...built, group, label, height, size, body: built.torso, cap: built.tabard, shown: "", row: block.row,
      punch: 0, flashUntil: 0, cast: 0, spit: 0, drop: reducedMotion.matches ? 0 : 1, boss, wait: 0,
      phase: Math.random() * 6, uniform: built.cloth.color.clone()
    };
  }

  syncBlocks(delta) {
    const present = new Set(this.state.blocks);
    for (const [block, view] of this.views) {
      if (present.has(block)) continue;
      this.scene.remove(view.group);
      this.views.delete(block);
    }
    const still = reducedMotion.matches;
    const frozen = this.state.frost > 0;
    for (const block of this.state.blocks) {
      let view = this.views.get(block);
      if (!view) this.views.set(block, view = this.makeBlock(block));
      // Raiders march in a ripple from left to right.
      if (view.row !== block.row) {
        view.row = block.row;
        view.wait = still ? 0 : block.col * 28;
        view.hop = 1;
      }
      if (view.wait > 0) view.wait -= delta;
      else {
        const target = worldZ((block.row + .5) * CELL);
        view.group.position.z += (target - view.group.position.z) * (still ? 1 : Math.min(1, delta / 110));
        view.hop = Math.max(0, (view.hop ?? 0) - delta / 300);
      }
      const level = block.kind === "boss" ? null : this.level(block);
      const dots = this.colorHelp && level ? DOTS[level] : 0;
      const label = `${block.hp}:${dots}`;
      if (view.shown !== label) {
        view.shown = label;
        view.label.material.map.dispose();
        view.label.material.map = labelTexture(String(block.hp), dots);
        view.label.scale.set(.95, dots ? .54 : .45, 1).multiplyScalar(view.boss ? 1.25 : 1);
      }
      view.threat.color.setHex(level ? (this.colorHelp ? THREAT_CB : THREAT)[level] : 0xd8b04a);
      // Arrivals drop in; a boss lands hard.
      if (view.drop > 0) {
        view.drop = Math.max(0, view.drop - delta / (view.boss ? 700 : 340));
        const fall = view.drop ** 2 * (view.boss ? 6 : 3);
        view.group.position.y = fall;
        if (view.drop === 0 && view.boss && this.playing) this.shakeBy(.3);
      } else {
        view.group.position.y = view.hop > 0 ? Math.sin((1 - view.hop) * Math.PI) * .25 : 0;
      }
      view.punch = Math.max(0, view.punch - delta / 170);
      view.cast = Math.max(0, view.cast - delta / 520);
      const calm = still || frozen;
      // Struck raiders rock back; arms and legs swing while they march.
      const squash = Math.sin(view.punch * Math.PI) * .14;
      view.figure.scale.set(view.size * (1 + squash * .5), view.size * (1 - squash), view.size * (1 + squash * .5));
      const hop = view.hop > 0 && !calm;
      poseSoldier(view, { walk: (1 - (view.hop ?? 0)) * Math.PI * 2, moving: hop, cast: view.cast, punch: view.punch, clock: this.clock, still: calm });
      if (view.lantern) view.lantern.scale.setScalar(1 + view.cast * .8 + (calm ? 0 : Math.sin(this.clock / 200 + view.phase) * .1));
      // A nearly broken keg trembles and spits sparks from its fuse.
      const failing = block.kind === "keg" && block.hp <= block.maxHp * .6;
      view.group.rotation.z = failing && !calm ? Math.sin(this.clock / 38 + view.phase) * .05 : 0;
      if (failing && !frozen && this.clock > view.spit && view.fuse) {
        view.spit = this.clock + 190;
        this.burst(view.group.position.x, view.group.position.z + .3, this.flameLook, 1, { rise: true, height: .7, size: [.03, .06] });
      }
      const struck = this.clock < view.flashUntil;
      for (const line of view.outlines) line.material = struck ? flashOutline : outlineMaterial;
      // Wounds darken the uniform; frost tints it blue.
      const health = block.hp / block.maxHp;
      view.cloth.color.copy(view.uniform).multiplyScalar(.6 + .4 * health);
      view.cloth.emissive.setHex(struck ? 0x806040 : frozen ? 0x1d4a66 : view.cast ? 0x1d5a2a : 0);
      view.cloth.emissiveIntensity = struck ? 1 : frozen ? .9 : view.cast;
    }
  }

  syncPickups(delta) {
    const present = new Set(this.state.pickups);
    for (const [pickup, mesh] of this.pickupViews) {
      if (present.has(pickup)) continue;
      this.scene.remove(mesh);
      this.pickupViews.delete(pickup);
    }
    for (const pickup of this.state.pickups) {
      let mesh = this.pickupViews.get(pickup);
      const z = worldZ((pickup.row + .5) * CELL);
      if (!mesh) {
        mesh = inked(new THREE.Mesh(this.pickupGeometry, this.seal), .03);
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(worldX((pickup.col + .5) * CELL), .45, z);
        this.scene.add(mesh);
        this.pickupViews.set(pickup, mesh);
      }
      mesh.position.z += (z - mesh.position.z) * Math.min(1, delta / 110);
      mesh.position.y = .45 + (reducedMotion.matches ? 0 : Math.sin(this.clock / 300) * .06);
      mesh.rotation.z = reducedMotion.matches ? 0 : this.clock / 400;
    }
  }

  arrowKey(arrow) {
    if (arrow?.fire ?? this.state.fire > 0) return "arrow-fire";
    if (arrow?.pierce ?? this.state.pierce > 0) return "arrow-pierce";
    return this.state.boost > 0 ? "arrow-gold" : "arrow";
  }

  makeArrow(key) {
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.024, .024, .5, 5), this.shaft[key]);
    shaft.rotation.z = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.ConeGeometry(.055, .13, 5), this.head);
    head.rotation.z = -Math.PI / 2;
    head.position.x = .3;
    const feather = new THREE.Mesh(new THREE.BoxGeometry(.12, .09, .012), this.feather);
    feather.position.x = -.2;
    for (const mesh of [shaft, head, feather]) { mesh.castShadow = true; group.add(mesh); }
    group.userData.key = key;
    group.userData.shaft = shaft;
    this.scene.add(group);
    return group;
  }

  syncArrows() {
    const blend = this.pending / TICK;
    const present = new Set(this.state.flying);
    for (const [arrow, mesh] of this.arrowViews) {
      if (present.has(arrow)) continue;
      this.scene.remove(mesh);
      this.arrowViews.delete(arrow);
    }
    for (const arrow of this.state.flying) {
      const key = this.arrowKey(arrow);
      let mesh = this.arrowViews.get(arrow);
      if (!mesh) {
        this.arrowViews.set(arrow, mesh = this.makeArrow(key));
        mesh.userData.born = this.clock;
      }
      if (mesh.userData.key !== key) {
        mesh.userData.key = key;
        mesh.userData.shaft.material = this.shaft[key];
      }
      const [fromX, fromY] = this.previous.get(arrow) ?? [arrow.x, arrow.y];
      const x = (fromX + (arrow.x - fromX) * blend) / UNIT;
      const y = (fromY + (arrow.y - fromY) * blend) / UNIT;
      // New arrows rise from the bow and settle onto their true path.
      const lead = Math.max(0, 1 - (this.clock - mesh.userData.born) / 200);
      mesh.position.set(worldX(x), .38 + lead * .55, worldZ(y));
      mesh.rotation.y = Math.atan2(-arrow.vy, arrow.vx);
    }
  }

  drawGuide() {
    this.dots.forEach(dot => { dot.visible = false; });
    this.target.visible = false;
    if (!this.canAim()) return;
    let { vx, vy } = sim.velocity(this.angle);
    let x = this.state.launchX;
    let y = sim.LAUNCH_Y;
    let bouncesLeft = this.state.talents.eye ? 1 : 0;
    let after = 0;
    let shown = 0;
    const drift = reducedMotion.matches ? 0 : Math.floor(this.clock / 80) % 4;
    for (let index = 1; index <= 170 && shown < this.dots.length; index += 1) {
      let struck;
      if (x + vx < sim.RADIUS || x + vx > sim.WIDTH - sim.RADIUS) vx = -vx;
      else if ((struck = sim.blockAt(this.state, x + vx, y))) vx = -vx;
      else x += vx;
      if (y + vy < sim.RADIUS) vy = -vy;
      else {
        const below = sim.blockAt(this.state, x, y + vy);
        if (below) vy = -vy;
        else y += vy;
        struck ||= below;
      }
      if (struck) {
        this.target.visible = true;
        this.target.position.set(worldX(x / UNIT), .02, worldZ(y / UNIT));
        if (!bouncesLeft) break;
        bouncesLeft -= 1;
        after = index;
      }
      if (y > sim.LAUNCH_Y || (after && index - after > 40)) break;
      if (index % 4 !== drift || index < 8) continue;
      const dot = this.dots[shown++];
      dot.visible = true;
      dot.material = after ? this.afterLook : this.dotLook;
      dot.material.opacity = this.aiming ? 1 : .6;
      dot.scale.setScalar(this.aiming ? 1.15 : 1);
      dot.position.set(worldX(x / UNIT), .02, worldZ(y / UNIT));
    }
  }

  drawArcher(delta) {
    const { state } = this;
    const still = reducedMotion.matches;
    const { root, body, nocked } = this.archer;
    this.recoil = Math.max(0, this.recoil - delta / 110);
    const target = this.aiming ? 1 : state.phase === "flying" && state.queued ? .8 * (1 - this.recoil) : state.phase === "aim" ? .2 : 0;
    this.pull += (target - this.pull) * Math.min(1, delta / (target < this.pull ? 35 : 90));
    this.cheer = Math.max(0, this.cheer - delta);
    this.hurt = Math.max(0, this.hurt - delta);
    if (this.fall) this.fall = Math.min(1, this.fall + delta / 520);
    const x = worldX(state.launchX / UNIT);
    root.position.x += (x - root.position.x) * Math.min(1, delta / 120);
    root.position.z = worldZ(LAUNCH_Y) + .15;
    const aim = state.phase === "flying" ? Math.atan2(-state.aimY, state.aimX) : this.angle * Math.PI / 1800;
    // The model faces -z; turning it by aim - 90 degrees faces the shot.
    root.rotation.y = aim - Math.PI / 2;
    const jump = this.cheer && !still ? Math.abs(Math.sin(this.cheer / 170)) * .25 : 0;
    root.position.y = jump;
    body.position.z = this.fall * .25;
    nocked.visible = state.phase === "aim" && this.playing;
    this.poseArcher({ pull: this.pull, fall: this.fall, recoil: this.recoil, lean: -this.hurt / 700 * .35, clock: this.clock, still });
  }

  // ---------- Every frame ----------
  frame(now) {
    const delta = Math.min(100, now - this.last);
    this.last = now;
    this.clock += delta;
    const { state } = this;
    if (this.playing && state.phase === "flying") {
      const automatic = state.tick > AUTO_FASTEST_AFTER ? FAST : state.tick > AUTO_FAST_AFTER ? 2 : 1;
      this.speed = Math.max(this.fast ? FAST : 1, automatic);
      this.pending += delta * (this.slow > 0 ? .28 : this.speed);
      const events = [];
      while (this.pending >= TICK && state.phase === "flying") {
        this.previous = new Map(state.flying.map(arrow => [arrow, [arrow.x, arrow.y]]));
        sim.step(state, events);
        this.pending -= TICK;
      }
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
    if (this.actBlend !== undefined && this.actBlend < 1) {
      this.actBlend = Math.min(1, this.actBlend + delta / 1200);
      this.paintAct(this.act, this.actBlend);
    }

    this.syncBlocks(delta);
    this.syncPickups(delta);
    this.syncArrows();
    this.updateEffects(delta);
    this.drawGuide();
    this.drawArcher(delta);
    this.drawOverlay(delta);

    // The camera stands behind the archer. Tall screens step back so the field fits.
    const back = Math.max(1, .9 / this.camera.aspect);
    const look = this.look.clone().setZ(this.look.z - (back - 1) * 1.6);
    this.camera.position.copy(look).add(this.view.clone().sub(this.look).multiplyScalar(back));
    this.scene.fog.near = 15 * back;
    this.scene.fog.far = 32 * back;
    this.camera.lookAt(look);
    // Slow motion leans the camera in a little.
    if (this.slow > 0) this.camera.zoom = 1 + Math.min(this.slow, 400) / 400 * .05;
    else this.camera.zoom += (1 - this.camera.zoom) * .1;
    this.camera.updateProjectionMatrix();
    this.shake = Math.max(0, this.shake - delta / 600);
    if (this.shake) {
      this.camera.position.x += random(-.5, .5) * this.shake * .4;
      this.camera.position.y += random(-.5, .5) * this.shake * .4;
    }
    for (const torch of this.torches) torch.flame.scale.y = 1 + Math.sin(this.clock / 90 + torch.light.position.x) * .15;
    this.renderer.render(this.scene, this.camera);
  }

  updateEffects(delta) {
    const seconds = delta / 1000;
    for (let i = this.debris.length - 1; i >= 0; i -= 1) {
      const chip = this.debris[i];
      chip.life -= seconds;
      chip.velocity.y -= (chip.rise ? -2 : 14) * seconds;
      chip.mesh.position.addScaledVector(chip.velocity, seconds);
      if (!chip.rise && chip.mesh.position.y < chip.scale / 2) {
        chip.mesh.position.y = chip.scale / 2;
        chip.velocity.multiplyScalar(.45);
        chip.velocity.y = Math.abs(chip.velocity.y) * .3;
        chip.spin.multiplyScalar(.5);
      }
      chip.mesh.rotation.x += chip.spin.x * seconds;
      chip.mesh.rotation.z += chip.spin.z * seconds;
      if (chip.life < .3) chip.mesh.scale.setScalar(chip.scale * Math.max(0, chip.life / .3));
      if (chip.life <= 0) {
        this.scene.remove(chip.mesh);
        this.debris.splice(i, 1);
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const ring = this.rings[i];
      ring.life += delta / 380;
      const ease = 1 - (1 - Math.min(1, ring.life)) ** 3;
      ring.mesh.scale.setScalar(.1 + ring.size * ease);
      ring.mesh.material.opacity = .9 * (1 - ring.life);
      if (ring.life >= 1) {
        this.scene.remove(ring.mesh);
        ring.mesh.material.dispose();
        this.rings.splice(i, 1);
      }
    }
    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      const beam = this.beams[i];
      beam.life -= delta;
      beam.mesh.material.opacity = Math.max(0, beam.life / 450);
      if (beam.life <= 0) {
        this.scene.remove(beam.mesh);
        this.beams.splice(i, 1);
      }
    }
  }

  drawOverlay(delta) {
    const { state } = this;
    const danger = this.playing && state.blocks.some(block => block.row >= ROWS - 3);
    const pulse = reducedMotion.matches ? 0 : Math.sin(this.clock / 125);
    this.gateLook.color.setHex(danger ? 0xd8321f : 0x7a1d10);
    this.gateLook.opacity = danger ? .85 + pulse * .15 : .7;
    this.danger.style.opacity = danger ? .35 + pulse * .12 : 0;
    this.bars.forEach((bar, index) => {
      bar.visible = index < Math.min(state.shields, 3);
      bar.material.opacity = .75 + pulse * .15;
    });

    // The arrow count rides beside the archer.
    const archer = this.toScreen(this.archer.root.position.clone().setY(0));
    const side = state.launchX / UNIT > FIELD_W - 70 ? -1 : 1;
    this.quiverText.textContent = `×${state.phase === "flying" ? state.queued : state.arrows}`;
    this.quiverText.style.transform = `translate(${archer.x + side * 34}px, ${archer.y - 10}px) translate(-50%, -50%)`;
    this.quiverText.hidden = !this.playing && state.phase !== "over";
    const saving = this.waiting && this.clock - this.waitingSince > 300;
    this.speedText.textContent = saving ? "SAVING…" : this.speed > 1 && state.phase === "flying" ? `▶▶ ×${this.speed}` : "";

    // The running hit count.
    const hits = state.volleyHits;
    if (state.phase === "flying" && hits >= 5) {
      if (hits !== this.shownHits) {
        this.shownHits = hits;
        const multiplier = sim.multiplierFor(hits, state.banner);
        this.comboText.textContent = `${hits} HITS ×${multiplier}`;
        this.comboText.style.color = ["#fff4d6", "#ffe29a", "#ffc65c", "#ff9a3d", "#ff6a4d"][multiplier - 1];
        this.comboPop = reducedMotion.matches ? 0 : 1;
      }
      this.comboPop = Math.max(0, (this.comboPop ?? 0) - delta / 300);
      this.comboText.style.opacity = .92;
      this.comboText.style.transform = `translate(-50%, -50%) scale(${1 + this.comboPop * .25})`;
    } else {
      this.comboText.style.opacity = Math.max(0, Number(this.comboText.style.opacity || 0) - delta / 500);
    }

    // The split button is there only while the split can be used.
    this.splitButton.hidden = !this.canSplit();

    // A finger shows the first drag of a run.
    const teaching = this.canAim() && state.wave === 1 && !this.aiming;
    this.finger.style.opacity = teaching ? 1 : 0;
    if (teaching) {
      const progress = (this.clock % 1800) / 1800;
      const sweep = Math.min(1, progress * 1.4);
      const point = this.toScreen(new THREE.Vector3(worldX(state.launchX / UNIT) - 1.6 * sweep, 0, worldZ(LAUNCH_Y) - 1.2 - 1.6 * sweep));
      this.finger.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
      this.finger.style.opacity = progress > .85 ? (1 - progress) / .15 : 1;
    }

    for (const popup of this.popups) {
      if (popup.life <= 0) continue;
      popup.life -= delta;
      popup.at.y += delta * .0012;
      const point = this.toScreen(popup.at);
      popup.element.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
      popup.element.style.opacity = Math.min(1, popup.life / 200);
    }
  }
}

function webgl() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2"));
  } catch {
    return false;
  }
}

// Same entry point as arena.js. Without WebGL the 2D arena stays in charge.
if (webgl() && !new URLSearchParams(location.search).has("2d")) {
  globalThis.VolleyArena = Object.freeze({
    boot(parent, hooks) {
      const arena = new Arena3D(parent, hooks);
      return {
        get state() { return arena.state; },
        get playing() { return arena.playing; },
        start: (seed, options) => arena.start(seed, options),
        stop: () => arena.stop(),
        shoot: () => arena.shoot(),
        aimBy: tenths => arena.aimBy(tenths),
        choose: upgrade => arena.choose(upgrade),
        focus: () => arena.canvas.focus({ preventScroll: true }),
        refresh: () => arena.refresh(),
        setFast: value => { arena.fast = value; },
        hold: value => {
          arena.last = performance.now();
          arena.renderer.setAnimationLoop(value ? null : now => arena.frame(now));
        },
        setColorHelp: value => { arena.colorHelp = value; },
        fieldBox() {
          const box = arena.canvas.getBoundingClientRect();
          return { x: box.left, y: box.top, scale: box.width / FIELD_W };
        },
        fieldRect: (x, y, w, h) => arena.fieldRect(x, y, w, h),
        setSound: value => {
          audio.setEnabled(value);
          if (value && arena.playing) audio.music(arena.act);
        }
      };
    }
  });
}

// The real-time prototype builds on this arena.
export { Arena3D, soldier, poseSoldier, worldX, worldZ, toon, inked, part, stone, THREAT, THREAT_CB, outlineMaterial, flashOutline, reducedMotion };
