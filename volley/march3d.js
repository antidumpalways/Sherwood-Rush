// The archer who marches across the campaign map: the same jointed 3D archer as in a battle,
// wearing the same looks, drawn small in a canvas of its own.
import * as THREE from "three";
import { Arena3D } from "./arena3d.js";

// What the camera sees, in world units: room for the archer and the flag held high.
const WIDE = 2.6, HIGH = 2.9, FEET = .34;

function buildFlag() {
  const flag = new THREE.Group();
  const paint = color => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.018, .022, 1.15, 10), paint(0x7a4a22));
  pole.position.y = .575;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.045, 14, 10), paint(0xffd970));
  knob.position.y = 1.17;
  const shape = new THREE.Shape();
  shape.moveTo(0, .15);
  shape.lineTo(.5, .12);
  shape.lineTo(.37, -.01);
  shape.lineTo(.5, -.15);
  shape.lineTo(0, -.12);
  const cloth = new THREE.Mesh(new THREE.ShapeGeometry(shape), paint(0xc3202c));
  cloth.position.set(.02, .98, 0);
  flag.add(pole, knob, cloth);
  return { flag, cloth };
}

export function createMarcher(colors = {}) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(312, 348, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff2d6, 0x3a3050, 1.7));
  const sun = new THREE.DirectionalLight(0xffdca0, 1.6);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  // Seen from above at the same slant as the painted maps.
  const slant = .46;
  const camera = new THREE.OrthographicCamera(-WIDE / 2, WIDE / 2, HIGH / 2, -HIGH / 2, .1, 40);
  const middle = HIGH / 2 - FEET;
  camera.position.set(0, middle + 10 * Math.sin(slant), 10 * Math.cos(slant));
  camera.lookAt(0, middle, 0);

  const archer = Object.create(Arena3D.prototype);
  archer.scene = scene;
  archer.trailLook = new THREE.MeshBasicMaterial();
  archer.buildArcher();
  archer.dress({ ...colors, banner: undefined });
  const root = archer.archer.root;
  const { flag, cloth } = buildFlag();
  flag.position.set(-.3, .34, .06);
  flag.rotation.z = .2;
  root.add(flag);
  flag.scale.setScalar(1 / root.scale.x * 1.55);

  const element = document.createElement("li");
  element.className = "marcher";
  element.setAttribute("aria-hidden", "true");
  element.append(renderer.domElement);

  let stride = null, yaw = Math.PI, heading = Math.PI, lean = 0, gone = false, frame = 0;
  let step = () => {};
  const draw = now => {
    if (gone) return;
    step(now);
    // Turn the short way round toward where the road leads.
    yaw += Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw)) * .18;
    root.rotation.y = yaw;
    cloth.rotation.y = Math.sin(now / 130) * .28;
    archer.poseArcher({ run: stride, lean: stride === null ? lean : .12, clock: now });
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);

  const place = (x, y) => {
    element.style.left = `${x}%`;
    element.style.top = `${y}%`;
    // A little smaller further up the map, where the land is further away.
    element.style.setProperty("--far", (.82 + Math.min(100, Math.max(0, y)) * .003).toFixed(3));
  };
  // A step that runs for a while, then resolves; k goes from 0 to 1.
  const during = (time, tick) => new Promise(done => {
    let began = null;
    step = now => {
      began ??= now;
      const k = Math.min(1, (now - began) / time);
      tick(k);
      if (k < 1) return;
      step = () => {};
      done();
    };
  });

  return {
    element,
    place,
    carry(held) { flag.visible = held; },
    // Along a road given in percent of the map, keeping its bends and a steady pace.
    async walk(path) {
      const box = element.parentElement.getBoundingClientRect();
      const points = path.map(([x, y]) => [x / 100 * box.width, y / 100 * box.height]);
      const far = [0];
      for (let index = 1; index < points.length; index += 1) far.push(far[index - 1] + Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]));
      const whole = far[far.length - 1];
      if (!whole) return;
      const node = box.width * .072;
      let walked = 0;
      stride = 0;
      await during(Math.min(3200, Math.max(900, whole / (box.width * .19) * 1000)), k => {
        // Sets off and arrives gently, steady in between.
        const eased = k < .15 ? k * k / .255 : k > .85 ? 1 - (1 - k) ** 2 / .255 : (k - .075) / .85;
        const at = eased * whole;
        let index = 1;
        while (index < far.length - 1 && far[index] < at) index += 1;
        const [ax, ay] = points[index - 1], [bx, by] = points[index];
        const part = (at - far[index - 1]) / (far[index] - far[index - 1] || 1);
        place((ax + (bx - ax) * part) / box.width * 100, (ay + (by - ay) * part) / box.height * 100);
        heading = Math.atan2(-(bx - ax), -(by - ay));
        // The legs keep pace with the ground covered, so the feet do not slide.
        stride += (at - walked) / node * 4.6;
        walked = at;
      });
      stride = null;
    },
    // Turns to the player, bends to drive the flag in, and stands up again.
    async plant(planted) {
      heading = Math.PI;
      let done = false;
      await during(900, k => {
        lean = Math.sin(Math.PI * Math.min(1, k / .8)) * .75;
        if (!done && k > .45) {
          done = true;
          flag.visible = false;
          planted();
        }
      });
      lean = 0;
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(frame);
      element.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}
