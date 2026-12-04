// Every picture can be drawn in code. Illustrated figures from assets/art replace them when they load.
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
  // The field is an old map on parchment; each act stains it differently.
  // paper: the sheet, edge: its scorched rim, ink: the drawing, wash: a tint over the top.
  const THEMES = [
    { paper: "#f1dcab", edge: "#a8814b", ink: "#3b2a17", wash: "rgba(70,125,60,.08)", moon: null, castle: false },
    { paper: "#b4b6c4", edge: "#2c2f45", ink: "#1b1d30", wash: "rgba(30,40,110,.26)", moon: "#f4ecd2", castle: false },
    { paper: "#e9c9a8", edge: "#7d2f22", ink: "#3a1410", wash: "rgba(160,30,20,.16)", moon: "#c8402c", castle: true }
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

  // A repeatable sequence, so the parchment looks the same on every load.
  function noise(seed) {
    let value = seed;
    return () => {
      value = (value * 16807) % 2147483647;
      return value / 2147483647;
    };
  }

  // A little woodcut tree: a trunk and three hatched tiers.
  function inkTree(paint, x, y, size, ink) {
    line(paint, [[x, y], [x, y - size * .35]], ink, size * .09);
    for (let tier = 0; tier < 3; tier += 1) {
      const top = y - size * (.3 + tier * .24) - size * .34;
      const half = size * (.36 - tier * .08);
      const bottom = top + size * .42;
      path(paint, [[x, top], [x + half, bottom], [x - half, bottom]]);
      paint.fillStyle = "rgba(0,0,0,0)";
      paint.strokeStyle = ink;
      paint.lineWidth = size * .05;
      paint.stroke();
      for (let hatch = 1; hatch < 4; hatch += 1) {
        const at = top + (bottom - top) * hatch / 4;
        const reach = half * hatch / 4;
        line(paint, [[x - reach * .2, at], [x + reach * .9, at + 1.5]], ink, size * .025);
      }
    }
  }

  function backdrop(paint, theme) {
    const random = noise(7);
    const { paper, ink } = theme;
    paint.fillStyle = paper;
    paint.fillRect(0, 0, WIDTH, HEIGHT);
    // Fibres and blotches of old paper.
    for (let index = 0; index < 60; index += 1) {
      const blot = paint.createRadialGradient(0, 0, 0, 0, 0, 1);
      blot.addColorStop(0, random() > .5 ? "rgba(120,80,30,.07)" : "rgba(255,255,240,.10)");
      blot.addColorStop(1, "rgba(0,0,0,0)");
      paint.save();
      paint.translate(random() * WIDTH, random() * HEIGHT);
      paint.scale(20 + random() * 50, 14 + random() * 30);
      circle(paint, 0, 0, 1, blot);
      paint.restore();
    }
    for (let index = 0; index < 700; index += 1) {
      const x = random() * WIDTH;
      const y = random() * HEIGHT;
      line(paint, [[x, y], [x + random() * 5 - 2.5, y + random() * 2 - 1]], "rgba(70,45,20,.10)", .5);
    }
    // The act's tint washes down from the top.
    paint.fillStyle = gradient(paint, 0, GATE_Y, [theme.wash, "rgba(0,0,0,0)"]);
    paint.fillRect(0, 0, WIDTH, GATE_Y);
    // Faint ruled columns, like a surveyor's map. They help judge an angle without shouting.
    paint.globalAlpha = .1;
    for (let column = 1; column < sim.COLS; column += 1) {
      for (let y = 4; y < GATE_Y - 4; y += 9) line(paint, [[column * CELL, y], [column * CELL, y + 3]], ink, 1);
    }
    paint.globalAlpha = 1;
    // Sherwood's edge drawn along the top, quiet enough for raiders to stand on.
    paint.globalAlpha = .26;
    for (let x = 6; x < WIDTH; x += 15 + random() * 10) inkTree(paint, x, 30 + random() * 14, 26 + random() * 12, ink);
    paint.globalAlpha = 1;
    if (theme.moon) {
      circle(paint, WIDTH - 46, 46, 17, theme.moon);
      paint.strokeStyle = ink;
      paint.lineWidth = 1.2;
      paint.beginPath();
      paint.arc(WIDTH - 46, 46, 17, 0, Math.PI * 2);
      paint.stroke();
    }
    if (theme.castle) {
      // Nottingham on its hill, a small silhouette in the corner.
      paint.globalAlpha = .5;
      shape(paint, [[18, 62], [18, 40], [24, 40], [24, 34], [30, 34], [30, 40], [40, 40], [40, 28], [46, 28], [46, 22], [52, 22], [52, 28], [58, 28], [58, 40], [66, 40], [66, 62]], ink);
      paint.globalAlpha = 1;
    }
    // Scorched rim and a double ruled border, as on an old chart.
    const rim = paint.createRadialGradient(WIDTH / 2, HEIGHT * .45, HEIGHT * .32, WIDTH / 2, HEIGHT * .45, HEIGHT * .72);
    rim.addColorStop(0, "rgba(0,0,0,0)");
    rim.addColorStop(1, theme.edge);
    paint.fillStyle = rim;
    paint.fillRect(0, 0, WIDTH, HEIGHT);
    paint.strokeStyle = ink;
    paint.globalAlpha = .55;
    paint.lineWidth = 1.4;
    paint.strokeRect(4, 4, WIDTH - 8, HEIGHT - 8);
    paint.lineWidth = .6;
    paint.strokeRect(7, 7, WIDTH - 14, HEIGHT - 14);
    paint.globalAlpha = 1;

    // The palisade: stakes cut from card, each with an ink edge and a shadow behind it.
    const top = GATE_Y + 6;
    paint.fillStyle = "rgba(40,25,10,.28)";
    paint.fillRect(0, top + 12, WIDTH, HEIGHT - top);
    for (let x = -4; x < WIDTH; x += 21) {
      const lean = (random() - .5) * 2;
      const height = random() * 5;
      const stake = [[x + 2, HEIGHT], [x + 2 + lean, top + 14 - height], [x + 11 + lean, top + 2 - height], [x + 20 + lean, top + 14 - height], [x + 20, HEIGHT]];
      shape(paint, stake.map(([px, py]) => [px + 2.5, py + 3]), "rgba(30,18,8,.35)");
      shape(paint, stake, x % 42 ? "#9a6a38" : "#a8773f");
      paint.strokeStyle = ink;
      paint.lineWidth = 1.3;
      path(paint, stake);
      paint.stroke();
      // Woodcut hatching down the shaded side of each stake.
      for (let y = top + 20; y < HEIGHT; y += 5) line(paint, [[x + 14 + lean * .5, y], [x + 19, y + 2.5]], "rgba(40,22,8,.55)", .7);
      line(paint, [[x + 6, top + 18], [x + 6, HEIGHT]], "rgba(255,230,180,.25)", 1.2);
    }
    for (const y of [top + 26, top + 44]) {
      rounded(paint, 0, y, WIDTH, 6, 2, "#6b4421");
      line(paint, [[0, y], [WIDTH, y]], ink, 1);
      line(paint, [[0, y + 6], [WIDTH, y + 6]], ink, 1);
    }
    for (const x of [12, 53, 117, 180, 243, 306, 369, 408]) circle(paint, x, top + 29, 1.6, "#2a1a0c");
    // Torches at both ends.
    for (const x of [10, WIDTH - 10]) {
      const glow = paint.createRadialGradient(x, top, 0, x, top, 44);
      glow.addColorStop(0, "rgba(255,170,60,.45)");
      glow.addColorStop(1, "rgba(255,170,60,0)");
      circle(paint, x, top, 44, glow);
      line(paint, [[x, top + 22], [x, top + 2]], "#4a2c12", 3);
      shape(paint, [[x - 5, top + 3], [x, top - 13], [x + 5, top + 3]], "#ff9a2e");
      shape(paint, [[x - 2.5, top + 2], [x, top - 6], [x + 2.5, top + 2]], "#ffe08a");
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

  // Illustrated figures: a drawn plate under the feet shows the threat, then the picture.
  const RAIDER_ART = { easy: "soldier-1", tough: "soldier-2", deadly: "soldier-3" };
  const ARCHER_POSES = ["idle", "draw", "release", "cheer", "hurt", "fall"];
  const BOSS_ART = { warlord: "boss-sheriff", warden: "boss-knight", chief: "boss-guy" };

  // Paper border around a cut-out figure, and the shadow it casts on the map.
  const BORDER = 1.7;
  const PAPER = "#fbf3df";
  const INK = "#2a1a0c";

  // The figure's outline grown by BORDER, filled with one colour.
  function silhouette(image, w, h, color) {
    const sharp = 3;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil((w + BORDER * 2 + 2) * sharp);
    canvas.height = Math.ceil((h + BORDER * 2 + 2) * sharp);
    const paint = canvas.getContext("2d");
    paint.scale(sharp, sharp);
    for (let step = 0; step < 16; step += 1) {
      const angle = step / 16 * Math.PI * 2;
      paint.drawImage(image, BORDER + 1 + Math.cos(angle) * BORDER, BORDER + 1 + Math.sin(angle) * BORDER, w, h);
    }
    paint.globalCompositeOperation = "source-in";
    paint.fillStyle = color;
    paint.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  }

  // Draws a picture as a paper standee: shadow, white card edge, then the picture.
  function standee(paint, image, x, y, w, h) {
    const outer = [x - BORDER - 1, y - BORDER - 1, w + BORDER * 2 + 2, h + BORDER * 2 + 2];
    paint.imageSmoothingQuality = "high";
    paint.save();
    paint.globalAlpha = .32;
    paint.drawImage(silhouette(image, w, h, INK), outer[0] + 1.8, outer[1] + 1.4, outer[2], outer[3]);
    paint.restore();
    paint.drawImage(silhouette(image, w, h, PAPER), ...outer);
    paint.drawImage(image, x, y, w, h);
  }

  function figure(paint, image, width, height, tall = 1, at = .5) {
    const room = (height - 5 - BORDER * 2) * tall;
    const scale = Math.min((width - 2 - BORDER * 2) / image.width, room / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    standee(paint, image, BORDER + (width - BORDER * 2 - w) * at, height - 3 - BORDER - h, w, h);
  }

  // The wooden stand under a standee, painted in the colour of its threat.
  function stand(paint, width, height, colors, count) {
    const x = width / 2;
    const y = height - 5;
    const half = Math.min(width / 2 - 2, 23);
    paint.fillStyle = "rgba(40,22,8,.3)";
    paint.beginPath();
    paint.ellipse(x + 1.5, y + 2.5, half + 2, 4.5, 0, 0, Math.PI * 2);
    paint.fill();
    rounded(paint, x - half, y - 3.5, half * 2, 7.5, 2.5, colors[1]);
    rounded(paint, x - half + 1.5, y - 2.5, half * 2 - 3, 2.2, 1, colors[0]);
    paint.strokeStyle = INK;
    paint.lineWidth = 1.1;
    paint.beginPath();
    paint.roundRect(x - half, y - 3.5, half * 2, 7.5, 2.5);
    paint.stroke();
    for (let index = 0; index < count; index += 1) {
      const dot = x + (index - (count - 1) / 2) * 7;
      circle(paint, dot, y + .5, 2.4, INK);
      circle(paint, dot, y + .5, 1.6, "#ffffff");
    }
  }

  // Each entry is [key, width, height, paint]. images maps a picture name to a loaded image.
  function textures(images = {}) {
    const list = THEMES.map((theme, act) => [`backdrop-${act}`, WIDTH, HEIGHT, paint => backdrop(paint, theme)]);
    list.push(
      ["arrow", 48, 12, paint => arrow(paint, "#f6ecd2", "rgba(246,236,210,.2)", "#e0664b")],
      ["arrow-gold", 48, 12, paint => arrow(paint, "#ffd35c", "rgba(255,200,70,.45)", "#ffefb0")],
      ["arrow-fire", 48, 12, paint => arrow(paint, "#ff9a3d", "rgba(255,100,30,.6)", "#ffd35c")],
      ["arrow-pierce", 48, 12, paint => arrow(paint, "#9ceeff", "rgba(90,200,255,.55)", "#ffffff")],
      ["archer", 40, 58, paint => {
        if (images["archer-idle"]) return figure(paint, images["archer-idle"], 40, 61);
        paint.translate(5, 14);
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
        // A green wax seal on the map.
        const radius = sim.PICKUP_RADIUS / UNIT;
        glow(paint, 24, "rgba(120,200,70,.45)");
        circle(paint, 25.5, 25.5, radius + 1, "rgba(40,22,8,.3)");
        circle(paint, 24, 24, radius + 1, INK);
        circle(paint, 24, 24, radius, "#3f8a34");
        paint.strokeStyle = "#a9e07a";
        paint.lineWidth = 1.4;
        paint.beginPath();
        paint.arc(24, 24, radius - 3, 0, Math.PI * 2);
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
    // One picture per archer pose, each in the same box so the feet stay put.
    for (const pose of ARCHER_POSES) {
      const image = images[`archer-${pose}`];
      if (image) list.push([`archer-${pose}`, 76, 62, paint => figure(paint, image, 76, 65)]);
    }
    for (const level of Object.keys(LEVELS)) {
      for (const kind of ["raider", "armored", "shield", "shaman"]) {
        const name = { raider: RAIDER_ART[level], armored: "soldier-3", shield: "shield", shaman: "physician" }[kind];
        const image = images[name];
        const h = SIZE + HEAD;
        // The plate is its own picture, so the figure can sway while the plate stays on the ground.
        list.push([`${kind}-${level}`, SIZE, h, image
          ? paint => figure(paint, image, SIZE, h, kind === "armored" ? 1 : .97)
          : paint => painters[kind](paint, LEVELS[level])]);
        list.push([`${kind}-${level}-cb`, SIZE, h, image
          ? paint => figure(paint, image, SIZE, h, kind === "armored" ? 1 : .97)
          : paint => {
            painters[kind](paint, CB[level]);
            pips(paint, THREAT[level], SIZE);
          }]);
      }
    }
    for (const level of Object.keys(LEVELS)) {
      list.push([`plate-${level}`, SIZE, SIZE + HEAD, paint => stand(paint, SIZE, SIZE + HEAD, LEVELS[level], 0)]);
      list.push([`plate-${level}-cb`, SIZE, SIZE + HEAD, paint => stand(paint, SIZE, SIZE + HEAD, CB[level], THREAT[level])]);
    }
    list.push(["keg", SIZE, SIZE + HEAD, images.cart
      ? paint => figure(paint, images.cart, SIZE, SIZE + HEAD, .8)
      : painters.keg]);
    const wide = 3 * CELL - sim.PAD * 2 / UNIT;
    for (const variant of Object.keys(BOSSES)) {
      const image = images[BOSS_ART[variant]];
      list.push([`boss-${variant}`, wide, SIZE + HEAD, image
        ? paint => {
          const h = SIZE + HEAD;
          // The leader stands in the middle with two guards at the sides.
          if (images["soldier-1"]) figure(paint, images["soldier-1"], wide / 3, h, .62, .7);
          if (images["soldier-2"]) {
            paint.save();
            paint.translate(wide, 0);
            paint.scale(-1, 1);
            figure(paint, images["soldier-2"], wide / 3, h, .62, .7);
            paint.restore();
          }
          stand(paint, wide, h, BOSSES[variant], 0);
          paint.save();
          paint.translate(wide / 4, 0);
          figure(paint, image, wide * .5, h, 1.06, .5);
          paint.restore();
        }
        : paint => boss(paint, wide, variant)]);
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

  globalThis.VolleyArt = Object.freeze({ textures, HEAD, SIZE, LEVELS, BOSSES, ARCHER_POSES });
})();
