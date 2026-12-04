// A 3D view of the same rules as the game: sim.js decides everything, this file only draws.
// Prototype: one page, no menus. Drag to aim, release to shoot.
import * as THREE from "three";

const sim = globalThis.VolleySim;
const UNIT = 100;
const CELL = sim.CELL / UNIT;
const { COLS, ROWS } = sim;
const LAUNCH_Y = sim.LAUNCH_Y / UNIT;
const TICK = 1000 / 60;
const INK = 0x1a0f06;
const THREAT = { easy: 0x5c9a3c, tough: 0xd08a2a, deadly: 0xb83a2c };

// Field pixels to world units: one cell is one unit, the gate line is near z = 0.
const worldX = px => px / CELL - COLS / 2;
const worldZ = py => py / CELL - ROWS;

// ---------- Renderer, scene, camera ----------
const stage = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc6d8);
scene.fog = new THREE.Fog(0x9cc6d8, 16, 30);
const camera = new THREE.PerspectiveCamera(40, 1, .1, 80);
const LOOK = new THREE.Vector3(0, 0, -4.2);
const VIEW = new THREE.Vector3(0, 11, 4.4);

scene.add(new THREE.HemisphereLight(0xfff4dc, 0x4a5a2a, 1.6));
const sun = new THREE.DirectionalLight(0xffe6b8, 2.4);
sun.position.set(-5, 11, 4);
sun.target.position.set(0, 0, -5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 });
sun.shadow.bias = -.0006;
scene.add(sun, sun.target);

function placeCamera() {
  // Narrow screens pull the camera back so the whole field stays in view.
  const back = Math.max(1, .9 / camera.aspect);
  // Tall screens look a little further up the field, so it sits in the middle.
  const look = LOOK.clone().setZ(LOOK.z - (back - 1) * 1.6);
  camera.position.copy(look).add(VIEW.clone().sub(LOOK).multiplyScalar(back));
  // The mist starts behind the field however far back the camera stands.
  scene.fog.near = 15 * back;
  scene.fog.far = 30 * back;
  camera.lookAt(look);
}
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  placeCamera();
}
addEventListener("resize", resize);
resize();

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

function crate(base, dark, band) {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = dark;
    g.lineWidth = 3;
    for (let y = 32; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let i = 0; i < 160; i += 1) {
      g.fillStyle = `rgba(40,20,5,${Math.random() * .12})`;
      g.fillRect(Math.random() * w, Math.random() * h, 10 + Math.random() * 24, 1.5);
    }
    g.lineWidth = 12;
    g.strokeStyle = band ?? dark;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.lineWidth = 10;
    g.beginPath(); g.moveTo(12, h - 12); g.lineTo(w - 12, 12); g.stroke();
    g.fillStyle = "#2a1a0c";
    for (const [x, y] of [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    g.lineWidth = 3;
    g.strokeStyle = "#1a0f06";
    g.strokeRect(1.5, 1.5, w - 3, h - 3);
  });
}

const stone = (tint) => canvasTexture(128, 128, (g, w, h) => {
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

const ground = canvasTexture(COLS * 64, ROWS * 64, (g, w, h) => {
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      g.fillStyle = (row + col) % 2 ? "#7c9a45" : "#759340";
      g.fillRect(col * 64, row * 64, 64, 64);
    }
  }
  for (let i = 0; i < 2600; i += 1) {
    g.strokeStyle = `rgba(${Math.random() > .5 ? "40,70,20" : "190,210,120"},.35)`;
    g.lineWidth = 1.2;
    const x = Math.random() * w;
    const y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 3 - 1.5, y - 4 - Math.random() * 4); g.stroke();
  }
  // A worn path up the middle.
  g.fillStyle = "rgba(170,130,70,.25)";
  g.beginPath(); g.ellipse(w / 2, h * .6, 70, h * .55, 0, 0, 7); g.fill();
});

// Three-step shading, like a print with a few inks.
const steps = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter;
steps.needsUpdate = true;
const toon = (options) => new THREE.MeshToonMaterial({ gradientMap: steps, ...options });
const outlineMaterial = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

// An ink outline: the same shape, a little larger, drawn inside out.
function inked(mesh, grow = .05) {
  const line = new THREE.Mesh(mesh.geometry, outlineMaterial);
  mesh.geometry.computeBoundingBox();
  const size = mesh.geometry.boundingBox.getSize(new THREE.Vector3());
  line.scale.set(1 + grow / Math.max(size.x, .01), 1 + grow / Math.max(size.y, .01), 1 + grow / Math.max(size.z, .01));
  mesh.add(line);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const LOOKS = {
  raider: toon({ map: crate("#b07a43", "#7a4f24") }),
  armored: toon({ map: crate("#9c7448", "#5d4128", "#8a949c") }),
  shield: toon({ map: crate("#a86f3c", "#6e4520") }),
  shaman: toon({ map: crate("#6f8f52", "#3f5a2c") }),
  keg: toon({ map: crate("#8c3b26", "#5a2114", "#3a3f45") }),
  warlord: toon({ map: stone("#9a5a7a") }),
  warden: toon({ map: stone("#6f7f96") }),
  chief: toon({ map: stone("#a04a3a") })
};

// ---------- The field ----------
const field = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS + 1.4), toon({ map: ground }));
field.rotation.x = -Math.PI / 2;
field.position.set(0, 0, -ROWS / 2 + .7);
field.receiveShadow = true;
scene.add(field);
const meadow = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), toon({ color: 0x5f7d34 }));
meadow.rotation.x = -Math.PI / 2;
meadow.position.y = -.02;
meadow.receiveShadow = true;
scene.add(meadow);

const wallLook = toon({ map: stone("#b3a58a") });
function wall(x, z, width, depth, height = .5) {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const mesh = inked(new THREE.Mesh(geometry, wallLook), .04);
  mesh.position.set(x, height / 2, z);
  scene.add(mesh);
}
wall(-COLS / 2 - .18, -ROWS / 2 + .4, .36, ROWS + 1.6);
wall(COLS / 2 + .18, -ROWS / 2 + .4, .36, ROWS + 1.6);
wall(0, -ROWS - .18, COLS + .72, .36);

// Trees around the field, so it sits in Sherwood rather than in empty space.
const leaves = toon({ color: 0x2f5a2a });
const bark = toon({ color: 0x5a3a1c });
function tree(x, z, size) {
  const group = new THREE.Group();
  const trunk = inked(new THREE.Mesh(new THREE.CylinderGeometry(.08 * size, .12 * size, .6 * size, 6), bark), .03);
  trunk.position.y = .3 * size;
  group.add(trunk);
  for (let tier = 0; tier < 3; tier += 1) {
    const cone = inked(new THREE.Mesh(new THREE.ConeGeometry((.6 - tier * .14) * size, .8 * size, 7), leaves), .05);
    cone.position.y = (.75 + tier * .42) * size;
    group.add(cone);
  }
  group.position.set(x, 0, z);
  group.rotation.y = Math.random() * 6;
  scene.add(group);
}
for (let i = 0; i < 70; i += 1) {
  const side = i % 2 ? 1 : -1;
  const x = side * (COLS / 2 + .9 + Math.random() * 6);
  const z = 2.5 - Math.random() * 16;
  tree(x, z, .9 + Math.random() * .8);
}
for (let x = -COLS / 2 - 1; x <= COLS / 2 + 1; x += .9) tree(x + Math.random() * .3, -ROWS - 1 - Math.random() * 1.5, 1 + Math.random() * .7);

// The gate line raiders must not cross, and a low fence behind the archer.
const gateZ = worldZ((ROWS - 1) * sim.CELL / UNIT * UNIT / UNIT);
const dashes = new THREE.Group();
for (let x = -COLS / 2 + .15; x < COLS / 2; x += .4) {
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(.22, .05), new THREE.MeshBasicMaterial({ color: 0x7a1d10, transparent: true, opacity: .8 }));
  dash.rotation.x = -Math.PI / 2;
  dash.position.set(x + .11, .012, gateZ);
  dashes.add(dash);
}
scene.add(dashes);
const fenceLook = toon({ color: 0x9a6a38 });
for (let x = -COLS / 2 + .12; x < COLS / 2; x += .3) {
  const stake = inked(new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .42, 5), fenceLook), .03);
  stake.position.set(x, .21, 1.05);
  const tip = inked(new THREE.Mesh(new THREE.ConeGeometry(.07, .14, 5), fenceLook), .03);
  tip.position.y = .28;
  stake.add(tip);
  scene.add(stake);
}

// ---------- The archer, seen from behind ----------
const archer = new THREE.Group();
const green = toon({ color: 0x3f7a34 });
const brown = toon({ color: 0x6b4421 });
const skin = toon({ color: 0xe2b48a });
const part = (geometry, material, x, y, z) => {
  const mesh = inked(new THREE.Mesh(geometry, material), .035);
  mesh.position.set(x, y, z);
  archer.add(mesh);
  return mesh;
};
part(new THREE.BoxGeometry(.11, .3, .12), brown, -.08, .15, 0);
part(new THREE.BoxGeometry(.11, .3, .12), brown, .08, .15, 0);
part(new THREE.CylinderGeometry(.15, .21, .4, 8), green, 0, .48, 0);
part(new THREE.CylinderGeometry(.215, .215, .05, 8), brown, 0, .34, 0);
part(new THREE.SphereGeometry(.13, 10, 8), skin, 0, .78, -.02);
const hood = part(new THREE.ConeGeometry(.17, .34, 8), green, 0, .9, .04);
hood.rotation.x = -.35;
const quiver = part(new THREE.CylinderGeometry(.06, .06, .36, 6), brown, .1, .58, .17);
quiver.rotation.z = -.4;
const armBow = part(new THREE.BoxGeometry(.08, .08, .34), green, .06, .62, -.2);
const armDraw = part(new THREE.BoxGeometry(.08, .08, .26), green, -.06, .62, -.1);
const bow = inked(new THREE.Mesh(new THREE.TorusGeometry(.34, .022, 6, 18, Math.PI), brown), .02);
bow.rotation.set(0, Math.PI / 2, Math.PI / 2);
bow.position.set(0, .62, -.42);
archer.add(bow);
const stringGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
const string = new THREE.Line(stringGeometry, new THREE.LineBasicMaterial({ color: 0xf6ecd2 }));
archer.add(string);
archer.scale.setScalar(1.5);
scene.add(archer);

function poseArcher(angle, pull) {
  // The model faces -z. Turning it by angle - 90 degrees faces the aim.
  archer.rotation.y = angle - Math.PI / 2;
  const back = .42 - .34 + pull * .22;
  const points = stringGeometry.attributes.position;
  points.setXYZ(0, 0, .96, -.42);
  points.setXYZ(1, 0, .62, -.42 + back + .02);
  points.setXYZ(2, 0, .28, -.42);
  points.needsUpdate = true;
  armDraw.position.z = -.1 + pull * .14;
}

// ---------- Raiders as blocks ----------
const views = new Map();
const labelCanvas = text => canvasTexture(128, 64, (g, w, h) => {
  g.fillStyle = "#f6e6be";
  g.strokeStyle = "#2a1a0c";
  g.lineWidth = 5;
  g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 14); g.fill(); g.stroke();
  g.fillStyle = "#2a1a0c";
  g.font = "800 40px Cinzel, Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, h / 2 + 2);
});

function level(block) {
  if (block.hp <= state.arrows) return "easy";
  return block.hp <= state.arrows * 2 ? "tough" : "deadly";
}

function makeBlock(block) {
  const boss = block.kind === "boss";
  const width = block.span - .14;
  const height = boss ? 1.5 : block.kind === "keg" ? .7 : .82;
  const group = new THREE.Group();
  let body;
  if (block.kind === "keg" || block.kind === "shaman") {
    body = new THREE.Mesh(new THREE.CylinderGeometry(width * .4, width * .44, height, 12), LOOKS[block.kind]);
  } else {
    body = new THREE.Mesh(new THREE.BoxGeometry(width, height, .86), LOOKS[boss ? block.variant : block.kind]);
  }
  inked(body, .05);
  body.position.y = height / 2;
  group.add(body);
  // A painted cloth over the top shows the threat, like the coloured stand in 2D.
  const cap = inked(new THREE.Mesh(new THREE.BoxGeometry(width * .9, .08, .78), toon({ color: THREAT.easy })), .03);
  cap.position.y = height + .04;
  group.add(cap);
  if (block.kind === "shield") {
    const plate = inked(new THREE.Mesh(new THREE.BoxGeometry(width * .8, height * .8, .08), toon({ color: 0x8a2a1c })), .03);
    plate.position.set(0, height / 2, .47);
    const boss2 = inked(new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 6), toon({ color: 0xd8b04a })), .02);
    boss2.position.z = .05;
    plate.add(boss2);
    group.add(plate);
  }
  if (block.kind === "armored") {
    const helm = inked(new THREE.Mesh(new THREE.SphereGeometry(.24, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), toon({ color: 0x9aa4ac })), .03);
    helm.position.y = height + .08;
    group.add(helm);
  }
  if (block.kind === "keg") {
    const fuse = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
    fuse.position.set(.08, height + .12, 0);
    group.add(fuse);
  }
  if (boss) {
    for (const side of [-1, 1]) {
      const tower = inked(new THREE.Mesh(new THREE.CylinderGeometry(.3, .34, height + .5, 8), LOOKS[block.variant]), .04);
      tower.position.set(side * (width / 2 - .2), (height + .5) / 2, 0);
      const roof = inked(new THREE.Mesh(new THREE.ConeGeometry(.38, .5, 8), toon({ color: 0x7a1d10 })), .03);
      roof.position.y = (height + .5) / 2 + .25;
      tower.add(roof);
      group.add(tower);
    }
  }
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelCanvas(String(block.hp)), depthTest: false }));
  label.scale.set(.62, .31, 1);
  label.position.set(0, height + .42, .2);
  label.renderOrder = 10;
  group.add(label);
  const [x, z] = [worldX((block.col + block.span / 2) * CELL), worldZ((block.row + .5) * CELL)];
  group.position.set(x, 3, z);
  scene.add(group);
  return { group, body, cap, label, shown: block.hp, z, punch: 0, flash: 0, drop: 3 };
}

function syncBlocks(delta) {
  const present = new Set(state.blocks);
  for (const [block, view] of views) {
    if (present.has(block)) continue;
    scene.remove(view.group);
    views.delete(block);
  }
  for (const block of state.blocks) {
    let view = views.get(block);
    if (!view) views.set(block, view = makeBlock(block));
    view.z = worldZ((block.row + .5) * CELL);
    view.group.position.z += (view.z - view.group.position.z) * Math.min(1, delta / 120);
    view.drop = Math.max(0, view.drop - delta / 90);
    view.group.position.y = view.drop > 0 ? view.drop * .9 : 0;
    if (view.shown !== block.hp) {
      view.shown = block.hp;
      view.label.material.map.dispose();
      view.label.material.map = labelCanvas(String(block.hp));
    }
    view.cap.material.color.setHex(block.kind === "boss" ? 0xd8b04a : THREAT[level(block)]);
    view.punch = Math.max(0, view.punch - delta / 160);
    const squash = Math.sin(view.punch * Math.PI) * .14;
    view.body.scale.set(1 + squash * .5, 1 - squash, 1 + squash * .5);
    view.flash = Math.max(0, view.flash - delta / 120);
    view.body.material.emissive?.setScalar(0);
    view.body.children[0].material = view.flash > 0 ? flashOutline : outlineMaterial;
  }
}
const flashOutline = new THREE.MeshBasicMaterial({ color: 0xfff4d6, side: THREE.BackSide });

// ---------- Pickups ----------
const pickupViews = new Map();
const seal = toon({ color: 0x3f8a34 });
function syncPickups(delta) {
  const present = new Set(state.pickups);
  for (const [pickup, mesh] of pickupViews) {
    if (present.has(pickup)) continue;
    scene.remove(mesh);
    pickupViews.delete(pickup);
  }
  for (const pickup of state.pickups) {
    let mesh = pickupViews.get(pickup);
    if (!mesh) {
      mesh = inked(new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, .07, 16), seal), .03);
      mesh.rotation.x = Math.PI / 2;
      scene.add(mesh);
      pickupViews.set(pickup, mesh);
    }
    const z = worldZ((pickup.row + .5) * CELL);
    mesh.position.set(worldX((pickup.col + .5) * CELL), .45 + Math.sin(clock / 300) * .06, mesh.position.z ? mesh.position.z + (z - mesh.position.z) * Math.min(1, delta / 120) : z);
    mesh.rotation.z = clock / 400;
  }
}

// ---------- Arrows ----------
const arrowViews = new Map();
const shaftLook = toon({ color: 0xd8c39a });
const headLook = toon({ color: 0x8a949c });
const featherLook = toon({ color: 0xc0392b });
function makeArrow() {
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .5, 5), shaftLook);
  shaft.rotation.z = Math.PI / 2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(.05, .12, 5), headLook);
  head.rotation.z = -Math.PI / 2;
  head.position.x = .3;
  const feather = new THREE.Mesh(new THREE.BoxGeometry(.12, .08, .01), featherLook);
  feather.position.x = -.2;
  for (const mesh of [shaft, head, feather]) { mesh.castShadow = true; group.add(mesh); }
  scene.add(group);
  return group;
}
function syncArrows() {
  const present = new Set(state.flying);
  for (const [arrow, mesh] of arrowViews) {
    if (present.has(arrow)) continue;
    scene.remove(mesh);
    arrowViews.delete(arrow);
  }
  for (const arrow of state.flying) {
    let mesh = arrowViews.get(arrow);
    if (!mesh) arrowViews.set(arrow, mesh = makeArrow());
    mesh.position.set(worldX(arrow.x / UNIT), .38, worldZ(arrow.y / UNIT));
    mesh.rotation.y = Math.atan2(-arrow.vy, arrow.vx);
  }
}

// ---------- Splinters ----------
const debris = [];
const chipGeometry = new THREE.BoxGeometry(1, 1, 1);
function shatter(x, y, z, material, count, power = 1) {
  for (let i = 0; i < count; i += 1) {
    const size = .06 + Math.random() * .12;
    const mesh = new THREE.Mesh(chipGeometry, material);
    mesh.scale.setScalar(size);
    mesh.position.set(x + (Math.random() - .5) * .5, y + Math.random() * .4, z + (Math.random() - .5) * .5);
    mesh.castShadow = true;
    scene.add(mesh);
    const angle = Math.random() * Math.PI * 2;
    const speed = (1.2 + Math.random() * 2.6) * power;
    debris.push({ mesh, size, life: 1.4 + Math.random() * .6, vel: new THREE.Vector3(Math.cos(angle) * speed, 2.5 + Math.random() * 3 * power, Math.sin(angle) * speed), spin: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12) });
  }
}
function updateDebris(seconds) {
  for (let i = debris.length - 1; i >= 0; i -= 1) {
    const chip = debris[i];
    chip.life -= seconds;
    chip.vel.y -= 14 * seconds;
    chip.mesh.position.addScaledVector(chip.vel, seconds);
    if (chip.mesh.position.y < chip.size / 2) {
      chip.mesh.position.y = chip.size / 2;
      chip.vel.multiplyScalar(.45);
      chip.vel.y = Math.abs(chip.vel.y) * .3;
      chip.spin.multiplyScalar(.5);
    }
    chip.mesh.rotation.x += chip.spin.x * seconds;
    chip.mesh.rotation.z += chip.spin.z * seconds;
    if (chip.life < .3) chip.mesh.scale.setScalar(chip.size * Math.max(0, chip.life / .3));
    if (chip.life <= 0) {
      scene.remove(chip.mesh);
      debris.splice(i, 1);
    }
  }
}

// ---------- Aim guide ----------
const dotLook = new THREE.MeshBasicMaterial({ color: 0x2a1a0c });
const dots = Array.from({ length: 48 }, () => {
  const dot = new THREE.Mesh(new THREE.CircleGeometry(.045, 10), dotLook);
  dot.rotation.x = -Math.PI / 2;
  dot.visible = false;
  scene.add(dot);
  return dot;
});
const ring = new THREE.Mesh(new THREE.RingGeometry(.12, .17, 20), dotLook);
ring.rotation.x = -Math.PI / 2;
scene.add(ring);

function drawGuide() {
  dots.forEach(dot => { dot.visible = false; });
  ring.visible = false;
  if (state.phase !== "aim") return;
  let { vx, vy } = sim.velocity(angle);
  let x = state.launchX;
  let y = sim.LAUNCH_Y;
  let shown = 0;
  for (let index = 1; index <= 170 && shown < dots.length; index += 1) {
    let struck;
    if (x + vx < sim.RADIUS || x + vx > sim.WIDTH - sim.RADIUS) vx = -vx;
    else if ((struck = sim.blockAt(state, x + vx, y))) vx = -vx;
    else x += vx;
    if (y + vy < sim.RADIUS) vy = -vy;
    else {
      const below = sim.blockAt(state, x, y + vy);
      if (below) vy = -vy;
      else y += vy;
      struck ||= below;
    }
    if (struck) {
      ring.visible = true;
      ring.position.set(worldX(x / UNIT), .02, worldZ(y / UNIT));
      break;
    }
    if (y > sim.LAUNCH_Y) break;
    if (index % 4 || index < 8) continue;
    const dot = dots[shown++];
    dot.visible = true;
    dot.position.set(worldX(x / UNIT), .02, worldZ(y / UNIT));
  }
}

// ---------- Rules loop ----------
let state;
let angle = 900;
let aiming = false;
let pending = 0;
let clock = 0;
let pull = 0;
let shake = 0;
const toastBox = document.getElementById("toast");
let toastUntil = 0;
function toast(text, duration = 1400) {
  toastBox.textContent = text;
  toastBox.classList.add("show");
  toastUntil = clock + duration;
}

function start() {
  for (const [, view] of views) scene.remove(view.group);
  views.clear();
  state = sim.createGame(`proto-${Date.now()}`, { waveLimit: sim.MATCH_WAVES });
  toast("Drag to aim, release to shoot", 2600);
}

function handle(event) {
  const view = event.block && views.get(event.block);
  const at = view?.group.position;
  if (event.type === "hit" && view) {
    view.punch = 1;
    view.flash = 1;
    if (Math.random() < .4) shatter(at.x, .5, at.z, view.body.material, 1, .5);
  }
  if (event.type === "break" && view) {
    const boss = event.block.kind === "boss";
    shatter(at.x, .3, at.z, view.body.material, boss ? 60 : 16, boss ? 1.6 : 1);
    shatter(at.x, .6, at.z, view.cap.material, boss ? 10 : 4);
    shake = Math.max(shake, boss ? .5 : .08);
    if (boss) toast("BOSS DOWN!");
  }
  if (event.type === "explode" && view) {
    shatter(at.x, .4, at.z, LOOKS.keg, 30, 1.8);
    shake = Math.max(shake, .3);
  }
  if (event.type === "wave") toast(`Wave ${state.wave}`);
  if (event.type === "over") toast(state.won ? "The gate holds! Tap to play again" : "The gate fell. Tap to play again", 1e9);
}

// ---------- Input ----------
const raycaster = new THREE.Raycaster();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function aimAt(event) {
  const box = renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, -(event.clientY - box.top) / box.height * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.ray.intersectPlane(floor, new THREE.Vector3());
  if (!hit) return false;
  const px = (hit.x + COLS / 2) * CELL;
  const py = (hit.z + ROWS) * CELL;
  if (py > LAUNCH_Y - 12) return false;
  const tenths = Math.round(Math.atan2(LAUNCH_Y - py, px - state.launchX / UNIT) * 1800 / Math.PI);
  angle = Math.max(sim.MIN_ANGLE, Math.min(sim.MAX_ANGLE, tenths));
  return true;
}
renderer.domElement.addEventListener("pointerdown", event => {
  if (state.phase === "over") { start(); return; }
  if (state.phase !== "aim") return;
  aiming = true;
  aimAt(event);
});
renderer.domElement.addEventListener("pointermove", event => { if (aiming) aimAt(event); });
renderer.domElement.addEventListener("pointerup", event => {
  if (!aiming) return;
  aiming = false;
  if (aimAt(event) && state.phase === "aim") sim.fire(state, angle);
});

// ---------- Frame ----------
let last = performance.now();
function frame(now) {
  const delta = Math.min(100, now - last);
  last = now;
  clock += delta;
  if (state.phase === "flying") {
    const speed = state.tick > 600 ? 3 : state.tick > 300 ? 2 : 1;
    pending += delta * speed;
    const events = [];
    while (pending >= TICK && state.phase === "flying") {
      sim.step(state, events);
      pending -= TICK;
    }
    events.forEach(handle);
  } else pending = 0;
  // The prototype takes the first upgrade on offer, so play never stops.
  if (state.phase === "upgrade" && state.offers.length) {
    const choice = state.offers[0];
    const events = [];
    sim.choose(state, choice, events);
    events.forEach(handle);
    toast(`Upgrade: ${choice}`);
  }
  if (toastUntil && clock > toastUntil) { toastBox.classList.remove("show"); toastUntil = 0; }

  syncBlocks(delta);
  syncPickups(delta);
  syncArrows();
  updateDebris(delta / 1000);
  drawGuide();

  const x = worldX(state.launchX / UNIT);
  archer.position.x += (x - archer.position.x) * Math.min(1, delta / 120);
  archer.position.z = worldZ(LAUNCH_Y) + .15;
  const aim = state.phase === "flying" ? Math.atan2(-state.aimY, state.aimX) : angle * Math.PI / 1800;
  const target = aiming ? 1 : state.phase === "flying" && state.queued ? .6 : 0;
  pull += (target - pull) * Math.min(1, delta / 90);
  poseArcher(aim, pull);

  shake = Math.max(0, shake - delta / 600);
  placeCamera();
  camera.position.x += (Math.random() - .5) * shake * .3;
  camera.position.y += (Math.random() - .5) * shake * .3;
  renderer.render(scene, camera);

  document.getElementById("wave").textContent = state.wave;
  document.getElementById("score").textContent = state.score.toLocaleString("en-US");
  document.getElementById("arrows").textContent = state.phase === "flying" ? state.queued : state.arrows;
  requestAnimationFrame(frame);
}

start();
requestAnimationFrame(frame);
