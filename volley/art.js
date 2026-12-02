// Every picture is drawn in code, so the game loads without any image files.
(() => {
  "use strict";

  const sim = globalThis.VolleySim;
  const UNIT = 100;
  const WIDTH = sim.WIDTH / UNIT;
  const HEIGHT = sim.HEIGHT / UNIT;
  const CELL = sim.CELL / UNIT;
  const SIZE = CELL - sim.PAD * 2 / UNIT;
  const GATE_Y = (sim.ROWS - 1) * CELL;
  // Room above a raider for horns, hats and fuses.
  const HEAD = 14;
  const LEVELS = {
    easy: ["#6dbb54", "#4f9446", "#2f6330"],
    tough: ["#eaa642", "#c9822d", "#8c5418"],
    deadly: ["#e05a49", "#bd3f34", "#7d241f"]
  };
  // A palette that does not rely on telling green, orange and red apart. Dots count the threat.
  const CB = {
    easy: ["#8cc4ff", "#3e86d9", "#1f4f93"],
    tough: ["#ffe58a", "#e8c547", "#9b7f1d"],
    deadly: ["#ff93c8", "#cc4f99", "#7a2158"]
  };
  const THREAT = { easy: 1, tough: 2, deadly: 3 };
  const BOSSES = {
    warlord: ["#b4487c", "#8d2f5c", "#551a37"],
    warden: ["#6f86a6", "#4a5f80", "#2b3a52"],
    chief: ["#d14a3a", "#8f1f2a", "#4d0d17"]
  };
  const THEMES = [
    { sky: ["#244f37", "#0d1d14"], moon: "rgba(240,224,160,.20)", trees: ["#183524", "#12291b"], mist: "rgba(180,230,190,.05)", star: 0 },
    { sky: ["#1d2f5c", "#0a1022"], moon: "rgba(205,225,255,.34)", trees: ["#15264a", "#0e1a33"], mist: "rgba(150,190,255,.07)", star: 55 },
    { sky: ["#4d1620", "#160709"], moon: "rgba(255,90,70,.55)", trees: ["#33101a", "#220a11"], mist: "rgba(255,120,90,.07)", star: 25 }
  ];

  function path(paint, points) {
    paint.beginPath();
    points.forEach(([x, y], index) => index ? paint.lineTo(x, y) : paint.moveTo(x, y));
    paint.closePath();
  }

  function shape(paint, points, color) {
    paint.fillStyle = color;
    path(paint, points);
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

  function line(paint, points, color, width) {
    paint.strokeStyle = color;
    paint.lineWidth = width;
    paint.lineCap = "round";
    paint.beginPath();
    points.forEach(([x, y], index) => index ? paint.lineTo(x, y) : paint.moveTo(x, y));
    paint.stroke();
  }

  function gradient(paint, from, to, stops) {
    const fill = paint.createLinearGradient(0, from, 0, to);
    stops.forEach((color, index) => fill.addColorStop(index / (stops.length - 1), color));
    return fill;
  }

  function backdrop(paint, theme) {
    paint.fillStyle = gradient(paint, 0, HEIGHT, theme.sky);
    paint.fillRect(0, 0, WIDTH, HEIGHT);
    // Fixed pseudo-random stars keep the picture identical on every load.
    for (let index = 0; index < theme.star; index += 1) {
      circle(paint, (index * 97 + 13) % WIDTH, (index * 61 + 7) % 300, index % 7 ? .8 : 1.5, "rgba(255,244,214,.55)");
    }
    for (const radius of [64, 48]) circle(paint, WIDTH - 78, 78, radius, "rgba(255,230,180,.035)");
    circle(paint, WIDTH - 78, 78, 32, theme.moon);
    for (const [base, height, color] of [[390, 120, theme.trees[0]], [485, 150, theme.trees[1]]]) {
      for (let index = 0; index < 12; index += 1) {
        const x = index * 40 + (base % 37) - 24;
        const top = base - height + (index * 53 % 67);
        for (let tier = 0; tier < 3; tier += 1) {
          const y = top + tier * 24;
          shape(paint, [[x, y], [x + 18 + tier * 7, y + 46], [x - 18 - tier * 7, y + 46]], color);
        }
      }
      paint.fillStyle = color;
      paint.fillRect(0, base - 28, WIDTH, HEIGHT - base + 28);
      paint.fillStyle = gradient(paint, base - 70, base + 20, ["rgba(0,0,0,0)", theme.mist, "rgba(0,0,0,0)"]);
      paint.fillRect(0, base - 70, WIDTH, 90);
    }
    // Palisade with torches.
    paint.fillStyle = "#24180f";
    paint.fillRect(0, GATE_Y + 8, WIDTH, HEIGHT - GATE_Y);
    for (let x = 0; x < WIDTH; x += 21) {
      shape(paint, [[x + 1, HEIGHT], [x + 1, GATE_Y + 16], [x + 10.5, GATE_Y + 4], [x + 20, GATE_Y + 16], [x + 20, HEIGHT]],
        x % 42 ? "#5a3d22" : "#664729");
      paint.fillStyle = "rgba(255,220,160,.14)";
      paint.fillRect(x + 4, GATE_Y + 18, 3, HEIGHT - GATE_Y);
    }
    paint.fillStyle = "#33220f";
    paint.fillRect(0, GATE_Y + 28, WIDTH, 8);
    for (const x of [12, 53, 117, 180, 243, 306, 369, 408]) circle(paint, x, GATE_Y + 32, 1.6, "#c9a15e");
    for (const x of [8, WIDTH - 8]) {
      const glow = paint.createRadialGradient(x, GATE_Y + 6, 0, x, GATE_Y + 6, 52);
      glow.addColorStop(0, "rgba(255,170,60,.45)");
      glow.addColorStop(1, "rgba(255,170,60,0)");
      circle(paint, x, GATE_Y + 6, 52, glow);
      shape(paint, [[x - 4, GATE_Y + 8], [x, GATE_Y - 8], [x + 4, GATE_Y + 8]], "#ffb347");
    }
  }

  function face(paint, middle, top, { eye = "#fff4d6", brows = true } = {}) {
    for (const side of [-1, 1]) {
      circle(paint, middle + side * 9, top + 21, 4.4, eye);
      circle(paint, middle + side * 8, top + 22, 2.1, "#1a0f08");
      if (brows) line(paint, [[middle + side * 16, top + 12], [middle + side * 3, top + 18]], "#1a0f08", 2.6);
    }
  }

  // The dark plate behind the health number.
  function plate(paint, width) {
    rounded(paint, 5, HEAD + 29, width - 10, 22, 7, "rgba(0,0,0,.44)");
  }

  function hide(paint, width, colors) {
    const top = HEAD;
    rounded(paint, 1, top + 4, width - 2, SIZE - 3, [14, 14, 11, 11], "rgba(0,0,0,.32)");
    paint.fillStyle = gradient(paint, top, top + SIZE, colors);
    paint.beginPath();
    paint.roundRect(1, top + 1, width - 2, SIZE - 4, [15, 15, 11, 11]);
    paint.fill();
    paint.strokeStyle = "rgba(0,0,0,.5)";
    paint.lineWidth = 2;
    paint.stroke();
    line(paint, [[10, top + 5], [width - 10, top + 5]], "rgba(255,255,255,.28)", 2);
  }

  const painters = {
    raider(paint, colors) {
      const middle = SIZE / 2;
      for (const side of [-1, 1]) {
        shape(paint, [[middle + side * 17, HEAD + 8], [middle + side * 25, HEAD - 6], [middle + side * 9, HEAD + 3]], colors[2]);
      }
      hide(paint, SIZE, colors);
      face(paint, middle, HEAD);
      plate(paint, SIZE);
    },
    armored(paint, colors) {
      const middle = SIZE / 2;
      hide(paint, SIZE, colors);
      face(paint, middle, HEAD);
      paint.fillStyle = gradient(paint, HEAD - 6, HEAD + 18, ["#e8eef2", "#8e9ba5"]);
      paint.beginPath();
      paint.roundRect(2, HEAD - 3, SIZE - 4, 19, [16, 16, 3, 3]);
      paint.fill();
      shape(paint, [[middle - 3, HEAD - 3], [middle, HEAD - 13], [middle + 3, HEAD - 3]], "#cfd8de");
      for (const x of [10, middle, SIZE - 10]) circle(paint, x, HEAD + 10, 2, "#47535b");
      plate(paint, SIZE);
    },
    shield(paint, colors) {
      const middle = SIZE / 2;
      hide(paint, SIZE, colors);
      face(paint, middle, HEAD - 3);
      plate(paint, SIZE);
      // The shield guards the underside.
      shape(paint, [[0, HEAD + SIZE - 14], [SIZE, HEAD + SIZE - 14], [SIZE - 6, HEAD + SIZE - 2], [middle, HEAD + SIZE + 1], [6, HEAD + SIZE - 2]], "#c3ced6");
      line(paint, [[4, HEAD + SIZE - 12], [SIZE - 4, HEAD + SIZE - 12]], "#ffffff", 2);
      for (const x of [12, middle, SIZE - 12]) circle(paint, x, HEAD + SIZE - 7, 2, "#53616b");
    },
    shaman(paint, colors) {
      const middle = SIZE / 2;
      hide(paint, SIZE, colors);
      shape(paint, [[4, HEAD + 17], [middle, HEAD - 14], [SIZE - 4, HEAD + 17], [middle, HEAD + 8]], "#2b1f47");
      circle(paint, middle, HEAD - 3, 3, "#8dffc4");
      face(paint, middle, HEAD, { eye: "#9dffcd", brows: false });
      plate(paint, SIZE);
      for (const x of [9, SIZE - 9]) {
        circle(paint, x, HEAD + 8, 6, "rgba(140,255,196,.35)");
        circle(paint, x, HEAD + 8, 2.6, "#c9ffe2");
      }
    },
    keg(paint) {
      const middle = SIZE / 2;
      rounded(paint, 3, HEAD + 5, SIZE - 6, SIZE - 4, 15, "rgba(0,0,0,.32)");
      paint.fillStyle = gradient(paint, HEAD, HEAD + SIZE, ["#a86b35", "#6d3f1c"]);
      paint.beginPath();
      paint.roundRect(3, HEAD + 2, SIZE - 6, SIZE - 5, 15);
      paint.fill();
      for (const x of [16, middle, SIZE - 16]) line(paint, [[x, HEAD + 5], [x, HEAD + SIZE - 6]], "rgba(0,0,0,.28)", 1.5);
      for (const y of [HEAD + 8, HEAD + SIZE - 12]) rounded(paint, 2, y, SIZE - 4, 5, 2, "#3a3f45");
      circle(paint, middle, HEAD + 19, 9, "#2b1608");
      shape(paint, [[middle, HEAD + 12], [middle + 7, HEAD + 25], [middle - 7, HEAD + 25]], "#ffcc33");
      line(paint, [[middle + 8, HEAD + 3], [middle + 14, HEAD - 5], [middle + 20, HEAD - 3]], "#e8d9b0", 2);
      circle(paint, middle + 21, HEAD - 3, 3.5, "#ffb347");
      plate(paint, SIZE);
    }
  };

  function boss(paint, width, variant) {
    const colors = BOSSES[variant];
    const middle = width / 2;
    if (variant === "warlord") {
      for (const side of [-1, 1]) {
        shape(paint, [[middle + side * (middle - 8), HEAD + 12], [middle + side * middle, 0], [middle + side * (middle - 34), HEAD + 3]], "#efe3bd");
      }
    }
    hide(paint, width, colors);
    if (variant === "chief") {
      shape(paint, [[middle - 34, HEAD + 4], [middle - 38, 0], [middle - 16, HEAD - 5], [middle, 0], [middle + 16, HEAD - 5], [middle + 38, 0], [middle + 34, HEAD + 4]], "#ffcf5c");
      circle(paint, middle, HEAD - 3, 3.4, "#ff4d4d");
    }
    face(paint, middle, HEAD, { eye: variant === "chief" ? "#ffe07a" : "#fff4d6" });
    for (const side of [-1, 1]) {
      face(paint, middle + side * 42, HEAD - 1, { eye: "rgba(255,244,214,.0)", brows: false });
      circle(paint, middle + side * 44, HEAD + 18, 5, "rgba(0,0,0,.3)");
    }
    plate(paint, width);
    if (variant === "warden") {
      shape(paint, [[4, HEAD + SIZE - 15], [width - 4, HEAD + SIZE - 15], [width - 14, HEAD + SIZE - 1], [14, HEAD + SIZE - 1]], "#c3ced6");
      line(paint, [[10, HEAD + SIZE - 13], [width - 10, HEAD + SIZE - 13]], "#ffffff", 2);
      for (let x = 22; x < width - 10; x += 26) circle(paint, x, HEAD + SIZE - 7, 2.4, "#53616b");
    }
  }

  function arrow(paint, head, glow, feather) {
    line(paint, [[3, 6], [24, 6]], glow, 4);
    line(paint, [[22, 6], [40, 6]], head, 2.2);
    shape(paint, [[47, 6], [36, 1], [38, 6], [36, 11]], head);
    shape(paint, [[24, 6], [18, 1], [27, 6], [18, 11]], feather);
  }

  function glow(paint, radius, color) {
    const fill = paint.createRadialGradient(radius, radius, 0, radius, radius, radius);
    fill.addColorStop(0, color);
    fill.addColorStop(1, "rgba(255,255,255,0)");
    circle(paint, radius, radius, radius, fill);
  }

  function pips(paint, count, width) {
    for (let index = 0; index < count; index += 1) {
      const x = width / 2 + (index - (count - 1) / 2) * 8;
      circle(paint, x, HEAD + 5.5, 3.3, "rgba(20,10,5,.85)");
      circle(paint, x, HEAD + 5.5, 2.2, "#ffffff");
    }
  }

  // Expressions are drawn over the eyes of a raider: closed for a blink, squeezed when hit.
  function expression(paint, middle, color, hurt) {
    for (const side of [-1, 1]) {
      const x = middle + side * 9;
      const y = HEAD + 21;
      circle(paint, x, y, 5.6, color);
      if (hurt) line(paint, [[x + side * 4, y - 3.5], [x - side * 2.5, y], [x + side * 4, y + 3.5]], "#1a0f08", 2.4);
      else line(paint, [[x - 4.5, y], [x, y + 1.8], [x + 4.5, y]], "#1a0f08", 2.2);
    }
  }

  // Cracks show that a raider is close to breaking.
  function cracks(paint) {
    const top = HEAD;
    for (const points of [
      [[8, top + 4], [15, top + 13], [11, top + 19], [17, top + 27]],
      [[SIZE - 6, top + 14], [SIZE - 14, top + 19], [SIZE - 10, top + 27]],
      [[SIZE / 2 + 4, top + 1], [SIZE / 2 - 1, top + 9], [SIZE / 2 + 5, top + 13]]
    ]) {
      line(paint, points, "rgba(20,8,4,.75)", 2);
      line(paint, points.map(([x, y]) => [x + 1.3, y]), "rgba(255,235,200,.35)", 1);
    }
  }

  // Each entry is [key, width, height, paint].
  function textures() {
    const list = THEMES.map((theme, act) => [`backdrop-${act}`, WIDTH, HEIGHT, paint => backdrop(paint, theme)]);
    list.push(
      ["arrow", 48, 12, paint => arrow(paint, "#f6ecd2", "rgba(246,236,210,.2)", "#e0664b")],
      ["arrow-gold", 48, 12, paint => arrow(paint, "#ffd35c", "rgba(255,200,70,.45)", "#ffefb0")],
      ["arrow-fire", 48, 12, paint => arrow(paint, "#ff9a3d", "rgba(255,100,30,.6)", "#ffd35c")],
      ["arrow-pierce", 48, 12, paint => arrow(paint, "#9ceeff", "rgba(90,200,255,.55)", "#ffffff")],
      ["archer", 30, 44, paint => {
        shape(paint, [[0, 44], [6, 20], [24, 20], [30, 44]], "#285c33");
        shape(paint, [[10, 28], [20, 28], [19, 44], [11, 44]], "#6e4a26");
        circle(paint, 15, 22, 9, "#e8b98c");
        shape(paint, [[3, 21], [15, 1], [27, 21], [22, 16], [8, 16]], "#4aa356");
        line(paint, [[19, 5], [26, 0]], "#ff7a5c", 2.5);
        circle(paint, 12, 23, 1.4, "#22140c");
        circle(paint, 18, 23, 1.4, "#22140c");
      }],
      ["crack", SIZE, SIZE + HEAD, cracks],
      ["pickup", 48, 48, paint => {
        glow(paint, 24, "rgba(182,242,106,.55)");
        paint.strokeStyle = "#c8ff80";
        paint.lineWidth = 3;
        paint.beginPath();
        paint.arc(24, 24, sim.PICKUP_RADIUS / UNIT, 0, Math.PI * 2);
        paint.stroke();
      }],
      ["finger", 42, 42, paint => {
        circle(paint, 21, 21, 20, "rgba(255,244,214,.25)");
        circle(paint, 21, 21, 9, "#fff4d6");
      }],
      ["chip", 8, 8, paint => rounded(paint, 0, 0, 8, 8, 2, "#ffffff")],
      ["spark", 24, 24, paint => glow(paint, 12, "rgba(255,255,255,1)")],
      ["ring", 96, 96, paint => {
        paint.strokeStyle = "#ffffff";
        paint.lineWidth = 6;
        paint.beginPath();
        paint.arc(48, 48, 42, 0, Math.PI * 2);
        paint.stroke();
      }],
      ["vignette", WIDTH, 130, paint => {
        paint.fillStyle = gradient(paint, 0, 130, ["rgba(255,255,255,0)", "rgba(255,255,255,1)"]);
        paint.fillRect(0, 0, WIDTH, 130);
      }]
    );
    for (const level of Object.keys(LEVELS)) {
      for (const kind of ["raider", "armored", "shield", "shaman"]) {
        list.push([`${kind}-${level}`, SIZE, SIZE + HEAD, paint => painters[kind](paint, LEVELS[level])]);
        list.push([`${kind}-${level}-cb`, SIZE, SIZE + HEAD, paint => {
          painters[kind](paint, CB[level]);
          pips(paint, THREAT[level], SIZE);
        }]);
      }
    }
    list.push(["keg", SIZE, SIZE + HEAD, painters.keg]);
    const wide = 3 * CELL - sim.PAD * 2 / UNIT;
    for (const variant of Object.keys(BOSSES)) {
      list.push([`boss-${variant}`, wide, SIZE + HEAD, paint => boss(paint, wide, variant)]);
    }
    for (const [group, colors, width] of [
      ...Object.entries(LEVELS).map(([level, shades]) => [level, shades, SIZE]),
      ...Object.entries(BOSSES).map(([variant, shades]) => [variant, shades, wide])
    ]) {
      list.push([`blink-${group}`, width, SIZE + HEAD, paint => expression(paint, width / 2, colors[1], false)]);
      list.push([`hurt-${group}`, width, SIZE + HEAD, paint => expression(paint, width / 2, colors[1], true)]);
    }
    for (const level of Object.keys(CB)) {
      list.push([`blink-${level}-cb`, SIZE, SIZE + HEAD, paint => expression(paint, SIZE / 2, CB[level][1], false)]);
      list.push([`hurt-${level}-cb`, SIZE, SIZE + HEAD, paint => expression(paint, SIZE / 2, CB[level][1], true)]);
    }
    return list;
  }

  globalThis.VolleyArt = Object.freeze({ textures, HEAD, SIZE, LEVELS, BOSSES });
})();
