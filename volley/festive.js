// Christmas looks for the holidays: colours, snow and decorations only, never the rules.
// On from 1 December to 6 January; "?xmas=1" or "?xmas=0" in the address forces it on or off.
(() => {
  "use strict";
  const today = new Date();
  const forced = new URLSearchParams(location.search).get("xmas");
  const season = today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() <= 6);
  const on = forced === "1" || (forced !== "0" && season);
  if (on) document.documentElement.classList.add("festive");
  globalThis.VolleyFestive = Object.freeze({ on });

  // Snow over the menus: every flake gets its own shape, size, place, speed and sway.
  // The game screen has its own falling flakes, so it is left alone.
  if (!on || document.getElementById("stage")) return;
  const arms = (count, path) => Array.from({ length: count }, (_, i) => `<path d='${path}' transform='rotate(${i * 360 / count})'/>`).join("");
  const shapes = [
    arms(6, "M0 0V-10M0 -6l-3 -3M0 -6l3 -3"),
    arms(8, "M0 0V-10"),
    arms(6, "M0 0V-9M-2.6 -4.5H2.6") + "<path d='M0 -4.5L3.9 -2.25V2.25L0 4.5L-3.9 2.25V-2.25Z'/>",
    "<path d='M0 -10Q1 -1 10 0Q1 1 0 10Q-1 1 -10 0Q-1 -1 0 -10Z' fill='white' stroke='none'/>",
    "<circle r='6' fill='white' stroke='none'/>"
  ].map(shape => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='-11 -11 22 22' fill='none' stroke='white' stroke-width='1.6' stroke-linecap='round'>${shape}</svg>`)}")`);
  const between = (low, high) => low + Math.random() * (high - low);
  const layer = document.createElement("div");
  layer.className = "snowfall";
  layer.setAttribute("aria-hidden", "true");
  const count = Math.round(Math.min(46, Math.max(22, innerWidth / 28)));
  for (let index = 0; index < count; index++) {
    const flake = document.createElement("i"), shape = index % shapes.length, dot = shape === shapes.length - 1;
    const size = dot ? between(3, 7) : between(7, 18), seconds = between(9, 20);
    flake.style.backgroundImage = shapes[shape];
    for (const [name, value] of Object.entries({
      "--x": `${(index + Math.random()) / count * 100}%`, "--size": `${size.toFixed(1)}px`, "--seconds": `${seconds.toFixed(1)}s`,
      "--delay": `${(-Math.random() * seconds).toFixed(1)}s`, "--drift": `${between(-60, 60).toFixed(0)}px`,
      "--turn": `${between(-220, 220).toFixed(0)}deg`, "--fade": between(.35, .8).toFixed(2)
    })) flake.style.setProperty(name, value);
    layer.append(flake);
  }
  document.body.append(layer);
})();
