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
})();
