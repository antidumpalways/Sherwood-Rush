// One small picture for every talent, perk and combo, so they can be told apart without reading.
(() => {
  "use strict";

  const arrow = "M4 20 19 5M19 5h-6m6 0v6M4 20v-4m0 4h4";
  const heart = "M12 20C3 14 3 6 8 5c2 0 3 1 4 3 1-2 2-3 4-3 5 1 5 9-4 15Z";
  const PATHS = {
    // Talents
    hide: "M12 3 4 6v6c0 5 4 8 8 9 4-1 8-4 8-9V6l-8-3ZM12 8v8M8 12h8",
    steady: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 2v5m0 10v5M2 12h5m10 0h5",
    quiver: "M8 9h8l-1 12H9L8 9Zm1 0V4m3 5V2m3 7V4M7 6l2-3 2 3m2 0 2-3 2 3",
    feet: "M8 3h5v10l6 3v5H6v-7l2-3V3ZM2 8h3M2 12h2M2 16h2",
    stone: "M4 21V9h3V5h3v3h4V5h3v4h3v12H4Zm0-7h16M9 14v-5m6 5v7",
    engineer: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M19 5l-3 3M8 16l-3 3",
    veteran: "M12 3 4 9h5l-5 6h6l-4 6h12l-4-6h6l-5-6h5l-8-6Z",
    bounty: `${heart}M12 9v6m-3-3h6`,
    plunder: "M4 9h16v11H4V9Zm0 0 2-5h12l2 5M4 13h16M10 13v3h4v-3",
    study: "M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14",
    draw: "M5 7h8v13H5V7Zm4-3h8v13M13 2h6v12",
    // Perks
    multi: "M12 21 5 6M12 21V4m0 17 7-15M5 6l0 4M5 6l4 1M12 4 9 8m3-4 3 4M19 6l-4 1m4-1v4",
    bounce: "M5 21 18 14 6 9l9-6M15 3h-4m4 0v4M21 3v18M3 3v18",
    pierce: "M2 12h20m-5-5 5 5-5 5M8 6v12M13 6v12",
    rapid: "M13 2 4 14h7l-2 8 11-13h-7l2-7h-2Z",
    power: "M12 2l7 11h-4l-3-3-3 3H5l7-11Zm0 8v12m-4 0 4-4 4 4",
    fire: "M13 2c1 5 6 6 6 12a7 7 0 0 1-14 0c0-3 2-5 3-7 0 3 1 4 2 4 2-2 1-6 3-9Zm-1 19c-4-1-3-5 0-8 1 3 3 3 3 5s-1 3-3 3Z",
    frost: "M12 2v20M3 7l18 10M21 7 3 17M9 3l3 3 3-3M9 21l3-3 3 3M3 11l4-1-1-4m15 5-4-1 1-4M3 13l4 1-1 4m15-5-4 1 1 4",
    split: "M12 22v-9m0 0L5 4m7 9V3m0 10 7-9M5 4v4m0-4h4m3-1-2 3m2-3 2 3m5-2h-4m4 0v4",
    blast: "M12 2l2 6 6-3-3 6 5 2-6 2 3 6-6-3-2 5-2-6-6 3 3-5-4-3 6-1-3-6 5 3 2-6Z",
    keen: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    ranger: `M13 4a2 2 0 1 0 0 .1ZM13 8l-3 6 4 2 1 6M10 14l-4 7M13 8l4 3h3M2 8h5M2 12h3`,
    storm: "M4 3l5 10M12 2v11M20 3l-5 10M9 13l-1-4m1 4-4-2m7 2-2-3m2 3 2-3m3 3 4-2m-4 2 1-4M5 21h14M8 17h8",
    spite: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M20 4l-3 3M7 17l-3 3",
    mend: `${heart}M9 11h6m-3-3v6`,
    ballista: "M2 12h19m-5-6 6 6-6 6M2 8l4 4-4 4M8 4c5 3 5 13 0 16",
    oil: "M7 4h10l-2 6H9L7 4ZM12 12c-3 4-4 5-4 7a4 4 0 0 0 8 0c0-2-1-3-4-7ZM4 4h16",
    rain: "M7 2l-3 7m8-7-3 7m8-7-3 7M5 14c1 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5Zm9-2c1 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5Zm6 4 2 4a2 2 0 0 1-4 0l2-4Z",
    quarter: "M12 4a8 8 0 1 0 8 8M20 3v6h-6M12 8v4l3 2",
    arrow
  };

  const draw = path => `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;

  globalThis.VolleyIcons = Object.freeze({
    PATHS,
    // A combo shows the pictures of its two perks.
    svg(id) {
      const combo = globalThis.ActionSim?.COMBOS.find(item => item.id === id);
      if (combo) return `<span class="glyph-pair">${combo.parts.map(part => draw(PATHS[part])).join("")}</span>`;
      return draw(PATHS[id] ?? arrow);
    }
  });
})();
