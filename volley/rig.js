// The archer as a cut-out puppet: parts from assets/art/rig joined at the joints and posed here.
// Coordinates are those of the source sheet (assets/art/src/rig/rig-archer.png), in its pixels.
(() => {
  "use strict";

  // Saved part pictures are this fraction of the sheet's size.
  const SAVED = .3;
  // The hips sit here on the sheet; every pose is measured from them.
  const HIP = [737, 600];
  // box: the part's corner on the sheet. pivot: where it turns. end: the joint at its other end.
  const PARTS = {
    cape: { box: [937, 6], size: [270, 234], pivot: [1122, 20] },
    quiver: { box: [123, 332], size: [134, 374], pivot: [190, 470] },
    hood: { box: [252, 15], size: [290, 188], pivot: [492, 188] },
    head: { box: [655, 8], size: [188, 209], pivot: [753, 208] },
    torso: { box: [623, 223], size: [232, 385], pivot: HIP },
    "upper-l": { box: [400, 245], size: [110, 176], pivot: [470, 255], end: [442, 412] },
    "fore-l": { box: [391, 427], size: [86, 180], pivot: [433, 437], end: [432, 598] },
    "hand-l": { box: [368, 610], size: [122, 82], pivot: [378, 664], end: [485, 650] },
    "upper-r": { box: [958, 246], size: [108, 175], pivot: [998, 256], end: [1022, 412] },
    "fore-r": { box: [984, 427], size: [87, 177], pivot: [1028, 437], end: [1033, 595] },
    "hand-r": { box: [951, 610], size: [142, 81], pivot: [960, 660], end: [1088, 647] },
    "thigh-l": { box: [596, 591], size: [97, 183], pivot: [647, 602], end: [631, 766] },
    "shin-l": { box: [553, 776], size: [172, 240], pivot: [619, 783] },
    "thigh-r": { box: [780, 588], size: [94, 186], pivot: [826, 600], end: [835, 766] },
    "shin-r": { box: [787, 776], size: [169, 240], pivot: [845, 783] },
    bow: { box: [1320, 129], size: [129, 801], pivot: [1350, 529] },
    arrow: { box: [1166, 315], size: [67, 413], pivot: [1207, 320] }
  };
  const BOW_TIPS = [[1418, 132], [1422, 927]];
  // Joints on the torso, before it turns.
  const NECK = [740, 230];
  const SHOULDER_L = [655, 292];
  const SHOULDER_R = [822, 292];
  const HIP_L = [647, 600];
  const HIP_R = [826, 600];
  const BACK = [700, 330];
  const COLLAR = [745, 255];
  // Where the hood's tail meets the head, before the head turns.
  const NAPE = [705, 120];
  // Painted back to front.
  const ORDER = ["cape", "quiver", "thigh-l", "shin-l", "thigh-r", "shin-r", "upper-r", "fore-r", "torso", "hood", "head",
    "hand-r", "bow", "arrow", "upper-l", "fore-l", "hand-l"];
  const NAMES = Object.keys(PARTS);

  const sub = ([ax, ay], [bx, by]) => [ax - bx, ay - by];
  const add = ([ax, ay], [bx, by]) => [ax + bx, ay + by];
  const scale = ([x, y], k) => [x * k, y * k];
  const turn = ([x, y], angle) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
  const length = ([x, y]) => Math.hypot(x, y);
  const heading = ([x, y]) => Math.atan2(y, x);
  // The direction a part points before it is turned, from its pivot to its end.
  const rest = name => PARTS[name].end ? heading(sub(PARTS[name].end, PARTS[name].pivot)) : 0;
  const reach = name => length(sub(PARTS[name].end, PARTS[name].pivot));

  // Two bones from root toward target. The elbow bends to the side bend says (1 or -1).
  function limb(root, target, first, second, bend) {
    const span = sub(target, root);
    const distance = Math.min(length(span), first + second - .01);
    const base = heading(span);
    const cos = (first * first + distance * distance - second * second) / (2 * first * distance);
    const upper = base + bend * Math.acos(Math.max(-1, Math.min(1, cos)));
    const elbow = add(root, turn([first, 0], upper));
    const wrist = add(root, turn([distance, 0], base));
    return { upper, elbow, lower: heading(sub(wrist, elbow)), wrist };
  }

  // aim: the shot's angle on screen, already turned to face right (between -PI and 0 when up).
  // pull 0..1 draws the string, kick 0..1 follows a release, cheer, hurt and fall are 0..1, clock in ms.
  // Returns where each part goes and how it turns, relative to the hips, in sheet pixels,
  // plus the string's three points and the bow's grip.
  function pose({ aim = -Math.PI / 2, pull = 0, kick = 0, cheer = 0, hurt = 0, fall = 0, clock = 0, still = false }) {
    const wave = still ? 0 : 1;
    const breath = Math.sin(clock / 520) * wave;
    const lean = -hurt * .32 - fall * .25 + (aim + Math.PI / 2) * .1 + breath * .015;
    const body = name => turn(sub(name, HIP), lean);
    const placed = {};
    const put = (name, at, angle) => { placed[name] = { at, angle }; };

    put("torso", [0, breath * 3], lean);
    const neck = add(body(NECK), [0, breath * 3]);
    const shoulderL = add(body(SHOULDER_L), [0, breath * 3]);
    const shoulderR = add(body(SHOULDER_R), [0, breath * 3]);

    // Legs: a firm stance, wider while drawing, tucked when jumping for joy.
    const stance = .12 + pull * .1;
    const legs = [["l", HIP_L, stance + cheer * .55 + fall * .9, -cheer * .9 - fall * .4], ["r", HIP_R, -stance - pull * .08 - cheer * .35, cheer * .8 + fall * .3]];
    for (const [side, hip, thigh, knee] of legs) {
      const root = body(hip);
      put(`thigh-${side}`, root, thigh);
      const knee_at = add(root, turn(sub(PARTS[`thigh-${side}`].end, PARTS[`thigh-${side}`].pivot), thigh));
      put(`shin-${side}`, knee_at, thigh + knee);
    }

    // The head follows the aim, and is thrown back when hurt.
    const look = cheer ? -.35 : Math.max(-.7, Math.min(.25, (aim + Math.PI / 2) * .35 - .25)) - hurt * .3 + fall * .2;
    put("head", neck, lean + look);
    put("hood", add(neck, turn(sub(NAPE, PARTS.head.pivot), lean + look)), lean + look + Math.sin(clock / 170) * .12 * wave - kick * .2);
    put("cape", body(COLLAR), lean + Math.sin(clock / 330) * .1 * wave + kick * .12 + cheer * .3 + hurt * .2);
    put("quiver", body(BACK), lean - .55);

    // Bow arm reaches along the aim; raised high when cheering, dropping when hurt.
    const bowAim = cheer ? -Math.PI / 2 - .15 : aim + kick * .18 + hurt * .7 + fall * 1.2;
    const direction = turn([1, 0], bowAim);
    const armR = reach("upper-r") + reach("fore-r");
    const bowArm = limb(shoulderR, add(shoulderR, scale(direction, armR * .97)), reach("upper-r"), reach("fore-r"), 1);
    put("upper-r", shoulderR, bowArm.upper - rest("upper-r"));
    put("fore-r", bowArm.elbow, bowArm.lower - rest("fore-r"));
    put("hand-r", bowArm.wrist, bowAim - rest("hand-r"));
    const grip = add(bowArm.wrist, scale(direction, 55));
    // The bow's grip leads toward the target and its tips curve back toward the archer.
    const bowAngle = bowAim - Math.PI;
    put("bow", grip, bowAngle);
    const tips = BOW_TIPS.map(tip => add(grip, turn(sub(tip, PARTS.bow.pivot), bowAngle)));
    const strung = sub(BOW_TIPS[0], PARTS.bow.pivot)[0];
    const drawn = cheer || hurt > .5 || fall ? 0 : pull;
    const nock = add(grip, scale(direction, -(strung + drawn * 230)));

    // The drawing hand holds the string, or flies back after the release.
    let target;
    if (cheer) target = add(shoulderL, [-40, -300]);
    else if (fall || hurt > .5) target = add(shoulderL, [-120 * (hurt + fall), -80]);
    else {
      const follow = add(scale(direction, -kick * 120), turn([0, -kick * 60], bowAim));
      target = add(add(nock, scale(direction, -reach("hand-l") * .8)), follow);
    }
    const drawArm = limb(shoulderL, target, reach("upper-l"), reach("fore-l"), 1);
    put("upper-l", shoulderL, drawArm.upper - rest("upper-l"));
    put("fore-l", drawArm.elbow, drawArm.lower - rest("fore-l"));
    put("hand-l", drawArm.wrist, (cheer ? -Math.PI / 2 : bowAim) - rest("hand-l"));
    // The arrow on the string points where the bow does. Its picture points down.
    put("arrow", nock, bowAim - Math.PI / 2);

    // Falling tips the whole archer back onto the ground; cheering lifts it.
    const tilt = -fall * 1.25;
    const lift = [0, -Math.abs(Math.sin(cheer * Math.PI * 3)) * 90 * wave + fall * 260];
    const place = point => add(turn(point, tilt), lift);
    for (const part of Object.values(placed)) {
      part.at = place(part.at);
      part.angle += tilt;
    }
    const string = drawn > 0 || !cheer ? [place(tips[0]), place(nock), place(tips[1])] : [place(tips[0]), place(tips[1])];
    return { parts: placed, string, grip: place(grip), nocked: drawn > .05 };
  }

  globalThis.VolleyRig = Object.freeze({ PARTS, ORDER, NAMES, SAVED, pose });
})();
