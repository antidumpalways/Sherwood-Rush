// Loading, lobby, rooms, competition lists, history and the Funtico connection.
(() => {
  "use strict";

  const sim = globalThis.VolleySim;
  // Bump the version whenever the rules change, so old scores are not compared.
  const BEST_KEY = "sherwood-volley-best-v5";
  const SOLO_KEY = "sherwood-volley-solo";
  // Lets a reloaded tab continue its Funtico session.
  const SESSION_KEY = "sherwood-volley-session";
  const HISTORY_KEY = "sherwood-volley-history";
  const SOUND_KEY = "sherwood-volley-sound";
  // Coins, talents and the raiders already introduced.
  const PROGRESS_KEY = "sherwood-volley-progress";
  const ACCESS_KEY = "sherwood-volley-color";
  const RESULT_DELAY = 1500;
  const REQUEST_LIMIT = 40 * 1000;
  const MINIMUM_LOADING = 1200;
  const element = id => document.getElementById(id);
  const scoreFormat = new Intl.NumberFormat("en-US");
  const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
  const roomTiers = [{ id: 3, name: "Explorer" }, { id: 0, name: "Contender" }, { id: 1, name: "Challenger" }, { id: 2, name: "Champion" }];
  const panels = ["startScreen", "roomsScreen", "competitionScreen", "campaignScreen", "dailyScreen", "upgradeScreen", "talentsScreen", "inventoryScreen", "resultScreen"];
  const UPGRADES = {
    quiver: { name: "Quiver", text: "+3 arrows", lasts: "Whole run" },
    broadhead: { name: "Broadheads", text: "Arrows deal double damage", lasts: "3 volleys" },
    rockfall: { name: "Rockfall", text: "Crush the closest row, score it, +1 arrow", lasts: "Instant" },
    pierce: { name: "Piercing Arrows", text: "Pass through the first raider hit, even shields", lasts: "2 volleys" },
    fire: { name: "Fire Arrows", text: "The first hit also burns the neighbours", lasts: "2 volleys" },
    frost: { name: "Deep Frost", text: "Raiders stand still and no new wave comes", lasts: "1 volley" },
    palisade: { name: "Palisade", text: "Stops one breach and clears the raiders at the gate", lasts: "Until used" },
    giant: { name: "Giant Slayer", text: "Double damage to armored raiders and bosses", lasts: "Whole run" },
    banner: { name: "War Banner", text: "The combo multiplier rises every 6 hits, not 10", lasts: "Whole run" }
  };
  const MISSION_REWARD = 150;
  // Three of these are picked each day. "best" counts one run, the others add up.
  const MISSIONS = [
    { id: "kegs", goal: 5, text: "Break 5 Powder Kegs", measure: state => state.stats.keg },
    { id: "shamans", goal: 3, text: "Break 3 Shamans", measure: state => state.stats.shaman },
    { id: "shields", goal: 3, text: "Break 3 Shieldbearers", measure: state => state.stats.shield },
    { id: "boss", goal: 1, text: "Defeat a boss", measure: state => state.stats.boss },
    { id: "wave", goal: 15, text: "Reach wave 15 in one run", best: true, measure: state => state.wave },
    { id: "volley", goal: 50, text: "Land 50 hits in one volley", best: true, measure: state => state.bestVolley },
    { id: "score", goal: 30000, text: "Score 30,000 in one run", best: true, measure: state => state.score },
    { id: "runs", goal: 3, text: "Finish 3 runs", measure: () => 1 },
    { id: "levels", goal: 2, text: "Win 2 campaign levels", measure: state => state.level && state.won ? 1 : 0 }
  ];
  const BRANCHES = [
    { id: "archer", name: "Archer", blurb: "Hit harder, see further" },
    { id: "fortress", name: "Fortress", blurb: "Hold the gate" },
    { id: "treasure", name: "Treasure", blurb: "Silver Arrows and choices" }
  ];
  const ROMAN = ["I", "II", "III", "IV", "V"];
  // needs: [talent, level] that must be bought first. Talents already owned keep working.
  const TALENTS = [
    { id: "quiver", branch: "archer", name: "Deep Quiver", text: "Start with 1 more arrow per level", costs: [150, 400, 900] },
    { id: "barb", branch: "archer", name: "Barbed Tips", text: "Your first arrow of every volley deals +1 damage per level", costs: [250, 600], needs: ["quiver", 2] },
    { id: "eye", branch: "archer", name: "Eagle Eye", text: "The aim guide also shows the first bounce", costs: [300], needs: ["quiver", 1] },
    { id: "guard", branch: "fortress", name: "Iron Gate", text: "Start every run with 1 Palisade per level", costs: [350, 800] },
    { id: "headstart", branch: "fortress", name: "Head Start", text: "Pick one upgrade before wave 1", costs: [600], needs: ["guard", 1] },
    { id: "camp", branch: "fortress", name: "Winter Camp", text: "The first volley of every run is free: raiders start frozen", costs: [700], needs: ["guard", 2] },
    { id: "plunder", branch: "treasure", name: "Plunder", text: "Earn 20% more Silver Arrows per level", costs: [200, 500, 1000] },
    { id: "scout", branch: "treasure", name: "Scout", text: "See which special raiders arrive next", costs: [300], needs: ["plunder", 1] },
    { id: "draw", branch: "treasure", name: "Lucky Draw", text: "Upgrade screens offer 4 cards instead of 3", costs: [900], needs: ["plunder", 2] }
  ];
  const SCOUT_NAMES = { keg: "Keg", shield: "Shieldbearer", armored: "Armored", shaman: "Shaman", boss: "Boss" };
  // Who crossed the gate, and what would have helped.
  const CAUSES = {
    raider: ["A raider", "Plain raiders add up. Break the ones nearest the gate first."],
    armored: ["An armored raider", "Armored raiders have double health. Giant Slayer and Broadheads break them faster."],
    keg: ["A powder keg", "Kegs blast their neighbours when they break. Pop them early to clear a whole group."],
    shield: ["A shieldbearer", "Shieldbearers shrug off arrows from below. Hit them from the side or above, or take Piercing Arrows."],
    shaman: ["A shaman", "Shamans heal their neighbours after every shot. Break them first."],
    warlord: ["The Sheriff", "Bosses have huge health. Trap arrows above them so each arrow hits again and again."],
    warden: ["Black Knight", "The Black Knight is shielded underneath. Get arrows above it so they come down on its back."],
    chief: ["Sir Guy", "Sir Guy heals itself. Trap arrows above it and take Broadheads or Giant Slayer."]
  };
  // Shown the first time each kind of raider appears.
  const INTRODUCTIONS = {
    keg: "Powder Keg: break it to blast its neighbours",
    armored: "Armored raider: twice the health",
    shaman: "Shaman heals its neighbours. Break it first!",
    shield: "Shieldbearer: hit its side or top, not below",
    warlord: "Boss! Trap your arrows above it",
    warden: "Black Knight is shielded below. Get behind it!",
    chief: "Sir Guy heals itself. Hit it hard!"
  };
  const gameFrame = element("gameFrame");
  const roomChoices = element("roomChoices");
  const roomStatus = element("roomStatus");
  const roomsTitle = element("roomsTitle");
  const roomsBack = element("roomsBack");
  const explorerStatus = element("explorerStatus");
  const explorerResult = element("explorerResult");
  const restartButton = element("restartButton");
  const rankButton = element("rankButton");
  const retryButton = element("retrySubmitButton");
  const exitDialog = element("exitDialog");
  const helpDialog = element("helpDialog");

  let arena;
  let run;
  let busy = false;
  let platformReady = false;
  // Settles once the Funtico sign-in has finished, whatever the outcome.
  // Screens opened earlier wait for it instead of reporting that Funtico is missing.
  let explorerReady = Promise.resolve();
  let launchError = "";
  let launchHint = "";
  // null while Funtico is being asked, then whether the player is signed in.
  let signedIn = null;
  let sessionKey;
  let roomsRequest = 0;
  let competitionRequest = 0;
  let pendingRequest = 0;
  // An unfinished room run held by the server, and a solo run saved on this device.
  let pendingRoom = null;
  let savedSolo = null;
  let notice = "";
  // talents belong to the classic game, realTalents to the real-time game. Coins are shared.
  // What Funtico sells, asked from the server by loadShop.
  let products = {};
  let progress = { coins: 0, talents: {}, realTalents: {}, places: {}, equipped: {}, lastPlace: "wall", endless: null, seen: [], stars: {}, missions: {}, streak: {}, tutorial: false };
  let colorHelp = false;
  let dailyRequest = 0;
  let introducing = "";
  let resultTimer;
  let countTimer;
  let soundOn = true;
  let bestScore = 0;
  let runHistory = [];

  function load() {
    try {
      soundOn = localStorage.getItem(SOUND_KEY) !== "off";
      localStorage.removeItem(ACCESS_KEY); // The switch is gone, so nobody stays stuck with it on.
      bestScore = Number(localStorage.getItem(BEST_KEY)) || 0;
      readHistory();
      const kept = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null");
      if (kept) {
        progress = {
          coins: Math.max(0, Number(kept.coins) || 0), talents: { ...kept.talents }, realTalents: { ...kept.realTalents },
          places: { ...kept.places }, equipped: { ...kept.equipped }, lastPlace: typeof kept.lastPlace === "string" ? kept.lastPlace : "wall", endless: kept.endless ?? null,
          seen: Array.isArray(kept.seen) ? kept.seen : [],
          stars: { ...kept.stars }, granted: Array.isArray(kept.granted) ? kept.granted : [], buying: { ...kept.buying }, missions: { ...kept.missions }, streak: { ...kept.streak }, tutorial: Boolean(kept.tutorial)
        };
      }
      refundOldTalents();
      const solo = JSON.parse(localStorage.getItem(SOLO_KEY) || "null");
      if (solo?.rules === sim.RULES && Array.isArray(solo.state?.blocks)) savedSolo = solo;
    } catch {
      // The game still works when browser storage is blocked.
    }
  }

  // The game page writes its runs here too, so it is read again each time History opens.
  function readHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (Array.isArray(saved)) runHistory = saved.filter(entry => entry && Number.isFinite(entry.score)).slice(0, 8);
    } catch {
      // Keep what this page already has.
    }
  }

  // Campaign is real-time now and uses the same talents as Play, so coins spent on the old
  // turn-based talents are paid back, once.
  function refundOldTalents() {
    const paid = TALENTS.reduce((sum, talent) =>
      sum + talent.costs.slice(0, progress.talents[talent.id] | 0).reduce((total, cost) => total + cost, 0), 0);
    if (!paid) return;
    progress.coins += paid;
    progress.talents = {};
    save(PROGRESS_KEY, JSON.stringify(progress));
  }

  function today(offset = 0) {
    return new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  function dailySeed() {
    return `daily-${today()}`;
  }

  // The same three missions for everyone on a given day.
  function todaysMissions() {
    const date = today();
    if (progress.missions.date !== date) progress.missions = { date, values: {}, done: [] };
    const order = id => [...`${date}:${id}`].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0, 2166136261);
    return [...MISSIONS].sort((a, b) => order(a.id) - order(b.id)).slice(0, 3);
  }

  // Adds a finished run to today's missions and returns the ones it completed.
  function advanceMissions(state) {
    return todaysMissions().filter(({ id, goal, best, measure }) => {
      const { values, done } = progress.missions;
      if (done.includes(id)) return false;
      values[id] = best ? Math.max(values[id] || 0, measure(state)) : (values[id] || 0) + measure(state);
      if (values[id] < goal) return false;
      done.push(id);
      progress.coins += MISSION_REWARD;
      return true;
    });
  }

  function streakCount() {
    const { last, count } = progress.streak;
    return last === today() || last === today(-1) ? count : 0;
  }

  // The first daily run of a day extends the streak and pays a bonus.
  function advanceStreak() {
    if (progress.streak.last === today()) return 0;
    progress.streak = { last: today(), count: streakCount() + 1 };
    const bonus = 50 * Math.min(progress.streak.count, 7);
    progress.coins += bonus;
    return bonus;
  }

  const unlocked = level => level === 1 || progress.stars[level - 1] > 0;

  function session(value) {
    try {
      if (value === undefined) return sessionStorage.getItem(SESSION_KEY);
      if (value) sessionStorage.setItem(SESSION_KEY, value);
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // A reload then needs a new launch from Funtico.
    }
    return null;
  }

  function saveSolo(state) {
    savedSolo = state ? { mode: run.mode, rules: sim.RULES, state: structuredClone({ ...state, flying: [] }) } : null;
    save(SOLO_KEY, JSON.stringify(savedSolo));
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Progress is simply not kept.
    }
  }

  function saveProgress() {
    save(PROGRESS_KEY, JSON.stringify(progress));
  }

  function showPanel(name) {
    for (const id of panels) element(id).hidden = id !== name;
  }

  function showView(view) {
    element("gameView").hidden = view !== "arena";
    element("historyView").hidden = view !== "history";
    if (view === "arena") requestAnimationFrame(() => arena.refresh());
  }

  function setRunInterface(running) {
    element("runHud").hidden = !running;
    element("runControls").hidden = !running;
    element("exitRunButton").hidden = !running;
    gameFrame.classList.toggle("playing", running);
    element("appShell").classList.toggle("running", running);
    if (!running) element("tip").hidden = true;
    requestAnimationFrame(() => arena.refresh());
  }

  // The lesson for this moment of the tutorial, or nothing once it is over.
  function coaching(state) {
    if (!run?.tutorial || !arena.playing || state.phase === "upgrade") return null;
    const shots = state.volleys;
    const pickup = state.pickups[0];
    if (state.phase === "flying") {
      if (shots === 2) return { text: "Optional: press SPLIT ARROW while it flies, and your arrow becomes 3." };
      return shots === 1 ? { text: "Arrows bounce! Every touch takes 1 off a raider's number." } : null;
    }
    if (shots === 0) return { text: "Drag from your archer, then let go to shoot.", ring: { x: state.launchX / 100, y: 574, w: 76, h: 76 } };
    if (shots === 1) return { text: "Raiders step closer after every shot. Keep them above the gate line.", ring: { x: 210, y: 540, w: 420, h: 24, band: true } };
    if (shots === 2 && pickup) {
      return { text: "Catch the +1 ring with a bounce to carry one more arrow.", ring: { x: (pickup.col + .5) * 60, y: (pickup.row + .5) * 60, w: 82, h: 82 } };
    }
    return shots <= 3 ? { text: "Clear every raider after the last wave. Fewer shots earn more stars." } : null;
  }

  function placeCoach(state) {
    const lesson = coaching(state);
    const ring = element("coachRing");
    element("tip").classList.toggle("coaching", Boolean(lesson));
    element("coachSkip").hidden = !lesson;
    ring.hidden = !lesson?.ring;
    if (!lesson?.ring) return;
    const { x, y, w, h, band } = lesson.ring;
    ring.classList.toggle("band", Boolean(band));
    // The 3D arena is seen in perspective, so it projects the field rectangle itself.
    if (arena.fieldRect) {
      const rect = arena.fieldRect(x, y, w, h);
      Object.assign(ring.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
      return;
    }
    const box = arena.fieldBox();
    Object.assign(ring.style, {
      left: `${box.x + (x - w / 2) * box.scale}px`, top: `${box.y + (y - h / 2) * box.scale}px`,
      width: `${w * box.scale}px`, height: `${h * box.scale}px`
    });
  }

  // With the Scout talent, the special raiders of the next wave are listed.
  function showScout(state) {
    const line = element("scoutLine");
    const ahead = state.talents?.scout && arena.playing && state.phase !== "over" && (!state.waveLimit || state.wave < state.waveLimit);
    line.hidden = !ahead;
    const key = `${state.seed}:${state.wave}`;
    if (!ahead || line.dataset.key === key) return;
    line.dataset.key = key;
    const counts = {};
    for (const block of sim.createWave(state.seed, state.wave + 1, state.level, state.mutator).blocks) {
      if (block.kind !== "raider") counts[block.kind] = (counts[block.kind] || 0) + 1;
    }
    const parts = Object.entries(counts).map(([kind, count]) => `${count > 1 ? `${count} ` : ""}${SCOUT_NAMES[kind]}`);
    line.textContent = `Next: ${parts.length ? parts.join(" · ") : "plain raiders"}`;
  }

  function tip(state) {
    if (!arena.playing || state.phase === "upgrade") return "";
    const lesson = coaching(state);
    if (lesson) return lesson.text;
    if (state.phase === "flying") return state.wave === 1 ? "Every bounce takes 1 off a raider's number" : "";
    const lastWave = state.waveLimit && state.wave >= state.waveLimit;
    if (lastWave && state.level) return "No more waves. Clear every raider to win!";
    if (lastWave) return "Last wave! Keep the gate through this shot to win";
    const unseen = state.blocks.map(block => block.variant ?? block.kind)
      .find(kind => INTRODUCTIONS[kind] && !progress.seen.includes(kind));
    introducing = unseen ?? "";
    if (unseen) return INTRODUCTIONS[unseen];
    if (state.blocks.some(block => block.row >= sim.ROWS - 3)) return "Danger! Break the lowest raiders first";
    return [
      "Drag to aim, release to shoot",
      "Raiders step closer after every shot",
      "Hit the +1 ring to carry one more arrow",
      "Slip arrows behind raiders to bounce more"
    ][state.wave - 1] ?? "";
  }

  function updateHud() {
    const { state } = arena;
    element("score").textContent = scoreFormat.format(state.score);
    element("bestScore").textContent = scoreFormat.format(Math.max(bestScore, state.score));
    element("wave").textContent = state.waveLimit ? `${state.wave}/${state.waveLimit}` : state.wave;
    element("bossHint").textContent = state.level ? `Level ${state.level}`
      : state.waveLimit && state.wave >= state.waveLimit ? "Final wave"
        : state.wave % 10 === 0 ? "Boss wave" : `Boss at ${Math.ceil(state.wave / 10) * 10}`;
    element("arrows").textContent = state.arrows;
    const nextUpgrade = Math.ceil(state.wave / 5) * 5;
    element("upgradeHint").textContent = state.waveLimit && nextUpgrade >= state.waveLimit
      ? state.level ? "Clear the field" : "Hold the gate" : `Upgrade after ${nextUpgrade}`;
    showEffects(state);
    const text = arena.playing && notice ? notice : tip(state);
    if (element("tip").textContent !== text) element("tip").textContent = text;
    element("tip").classList.toggle("warning", Boolean(notice));
    element("tip").hidden = !text;
    placeCoach(state);
    showScout(state);
  }

  function showEffects(state) {
    const pairs = sim.SYNERGIES.filter(({ parts }) => parts.every(part => state.taken.includes(part)));
    const active = [
      ["broadhead", state.boost], ["pierce", state.pierce], ["fire", state.fire], ["frost", state.frost],
      ["palisade", state.shields], ["giant", state.giant], ["banner", state.banner]
    ].filter(([, amount]) => amount);
    const list = element("effects");
    list.hidden = !active.length;
    list.hidden = !active.length && !pairs.length;
    const signature = active.join() + pairs.map(pair => pair.id).join();
    if (list.dataset.signature === signature) return;
    list.dataset.signature = signature;
    list.replaceChildren(...active.map(([id, amount]) => {
      const item = document.createElement("li");
      item.dataset.upgrade = id;
      item.title = UPGRADES[id].name;
      item.append(icon(`icon-${id}`), amount === true ? UPGRADES[id].name : `${UPGRADES[id].name} ×${amount}`);
      return item;
    }), ...pairs.map(pair => {
      const item = document.createElement("li");
      item.className = "synergy";
      item.title = pair.text;
      item.append(icon("crest-talents"), pair.name);
      return item;
    }));
  }

  function icon(name) {
    const picture = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const symbol = document.createElementNS("http://www.w3.org/2000/svg", "use");
    picture.setAttribute("class", "crest");
    picture.setAttribute("aria-hidden", "true");
    symbol.setAttribute("href", `#${name}`);
    picture.append(symbol);
    return picture;
  }

  function setNotice(text) {
    notice = text;
    element("upgradeStatus").textContent = text || "Pick one. It lasts for this run only.";
    updateHud();
  }

  // The three cards offered by the current run.
  function showUpgrades() {
    const cards = arena.state.offers.map(id => {
      const { name, text, lasts } = UPGRADES[id];
      const card = document.createElement("button");
      card.type = "button";
      card.className = "upgrade-card";
      card.dataset.upgrade = id;
      const title = document.createElement("b");
      title.textContent = name;
      const detail = document.createElement("small");
      detail.textContent = text;
      const duration = document.createElement("em");
      duration.textContent = lasts;
      card.append(icon(`icon-${id}`), title, detail);
      // A card that completes a pair says what the pair gives.
      const pair = sim.completes(arena.state, id)[0];
      if (pair) {
        const bonus = document.createElement("small");
        bonus.textContent = `+ ${pair.text}`;
        const tag = document.createElement("span");
        tag.className = "synergy-tag";
        tag.textContent = `SYNERGY · ${pair.name}`;
        card.classList.add("synergy");
        card.append(bonus, tag);
      }
      card.append(duration);
      card.addEventListener("click", () => void pickUpgrade(id));
      return card;
    });
    element("upgradeChoices").replaceChildren(...cards);
    globalThis.VolleyAudio.play("deal");
    showPanel("upgradeScreen");
    element("upgradeTitle").focus({ preventScroll: true });
  }

  async function pickUpgrade(id) {
    const cards = [...element("upgradeChoices").children];
    cards.forEach(card => { card.disabled = true; });
    const chosen = await arena.choose(id);
    cards.forEach(card => { card.disabled = false; });
    if (!chosen) return;
    showPanel();
    updateHud();
    arena.focus();
  }

  function renderTalents() {
    element("coinBalance").textContent = `${scoreFormat.format(progress.coins)} Silver Arrows`;
    renderTree(element("talentTree"), globalThis.ActionSim.TALENTS, progress.realTalents);
    renderPlaces();
    // Pairs of perks that unlock a bonus.
    element("comboList").replaceChildren(...globalThis.ActionSim.COMBOS.map(item => {
      const entry = document.createElement("li");
      const title = document.createElement("b");
      title.textContent = item.name;
      const parts = document.createElement("span");
      parts.className = "pips";
      parts.textContent = item.parts.map(id => globalThis.ActionSim.PERKS.find(perk => perk.id === id).name).join(" + ");
      const detail = document.createElement("small");
      detail.textContent = item.text;
      title.insertAdjacentHTML("afterbegin", globalThis.VolleyIcons.svg(item.id));
      entry.append(title, parts, detail);
      return globalThis.VolleyDemos.attach(entry, item.id);
    }));
  }

  // Battlefields for Play. The Castle Wall is free, some open with campaign progress,
  // and some are only for Funtico tokens.
  function renderPlaces() {
    const ownsPlace = place => Boolean(progress.granted?.includes(place.sku));
    const cleared = Object.keys(progress.stars).length;
    // Battlefields for sale show before Funtico has their products, with the button off.
    element("placeList").replaceChildren(...Object.entries(globalThis.ActionSim.PLACES).map(([id, place]) => {
      const owned = Boolean(progress.places[id]) || (place.sku ? ownsPlace(place) : cleared >= (place.campaign ?? 0));
      const item = document.createElement("li");
      item.classList.toggle("locked", !owned);
      const kind = document.createElement("span");
      kind.className = "pips";
      kind.textContent = place.sku ? "SHOP BATTLEFIELD" : place.campaign ? "CAMPAIGN REWARD" : "FREE";
      const title = document.createElement("b");
      title.textContent = place.name;
      const detail = document.createElement("small");
      detail.textContent = place.text;
      const picture = document.createElement("img");
      picture.className = "place-art";
      picture.src = `assets/art/place-${id}.jpg`;
      picture.alt = "";
      picture.loading = "lazy";
      item.append(picture, kind, title, detail);
      if (owned) {
        const chosen = progress.lastPlace === id;
        const pick = roomButton(chosen ? "SELECTED" : "SELECT", () => {
          progress.lastPlace = id;
          saveProgress();
          renderPlaces();
        }, !chosen);
        pick.disabled = chosen;
        item.append(pick);
      } else if (place.sku) {
        item.append(buyButton({ id: place.sku, name: place.name, place: id }));
      } else {
        const play = roomButton(`CLEAR ${place.campaign} CAMPAIGN LEVELS · ${Math.min(cleared, place.campaign)}/${place.campaign}`, openCampaign);
        item.append(play);
      }
      return item;
    }));
  }

  function showArmoryTab(tab) {
    for (const [name, button, pane] of [["talents", "tabTalents", "talentsPane"], ["perks", "tabPerks", "perksPane"], ["combos", "tabCombos", "combosPane"]]) {
      element(pane).hidden = name !== tab;
      element(button).classList.toggle("on", name === tab);
      element(button).setAttribute("aria-selected", String(name === tab));
    }
    element("armoryBody").scrollTop = 0;
  }

  function renderTree(container, talents, owned) {
    container.replaceChildren(...BRANCHES.map(branch => {
      const section = document.createElement("section");
      section.className = "talent-branch";
      section.dataset.branch = branch.id;
      const heading = document.createElement("h3");
      heading.textContent = branch.name;
      const blurb = document.createElement("p");
      blurb.textContent = branch.blurb;
      const list = document.createElement("ul");
      list.append(...talents.filter(talent => talent.branch === branch.id).map(talent => {
        const level = Math.min(owned[talent.id] || 0, talent.costs.length);
        const cost = talent.costs[level];
        const [needed, needLevel] = talent.needs ?? [];
        const locked = needed && (owned[needed] || 0) < needLevel;
        const item = document.createElement("li");
        item.classList.toggle("locked", Boolean(locked));
        const title = document.createElement("b");
        title.textContent = talent.name;
        title.insertAdjacentHTML("afterbegin", globalThis.VolleyIcons.svg(talent.id));
        const pips = document.createElement("span");
        pips.className = "pips";
        pips.textContent = "●".repeat(level) + "○".repeat(talent.costs.length - level);
        pips.setAttribute("aria-label", `Level ${level} of ${talent.costs.length}`);
        const detail = document.createElement("small");
        detail.textContent = talent.text;
        const label = locked ? `NEEDS ${talents.find(other => other.id === needed).name.toUpperCase()} ${ROMAN[needLevel - 1]}`
          : cost === undefined ? "MAXED" : `BUY · ${scoreFormat.format(cost)}`;
        const buy = roomButton(label, () => {
          if (locked || progress.coins < cost) return;
          progress.coins -= cost;
          owned[talent.id] = level + 1;
          saveProgress();
          renderTalents();
          element("talentsTitle").focus({ preventScroll: true });
        }, true);
        buy.disabled = Boolean(locked) || cost === undefined || progress.coins < cost;
        item.append(title, pips, detail, buy);
        return item;
      }));
      section.append(heading, blurb, list);
      return section;
    }));
    // Every upgrade a run can offer, so players can plan before they play.
    element("perkList").replaceChildren(...globalThis.ActionSim.PERKS.map(perk => {
      const item = document.createElement("li");
      const title = document.createElement("b");
      title.textContent = perk.name;
      const levels = document.createElement("span");
      levels.className = "pips";
      levels.textContent = perk.max > 3 ? "repeatable" : `up to ${ROMAN[perk.max - 1] ?? perk.max}`;
      const detail = document.createElement("small");
      detail.textContent = perk.text;
      title.insertAdjacentHTML("afterbegin", globalThis.VolleyIcons.svg(perk.id));
      item.append(title, levels, detail);
      return globalThis.VolleyDemos.attach(item, perk.id);
    }));
  }

  function openTalents() {
    if (busy || arena.playing) return;
    leaveResult();
    showView("arena");
    renderTalents();
    showArmoryTab("talents");
    showPanel("talentsScreen");
    element("talentsTitle").focus({ preventScroll: true });
  }

  // The tab being looked at. Empty means the first one.
  let inventoryTab = "";

  // Looks worn by the archer. Ones not yet earned say how to earn them.
  function renderInventory() {
    const looks = globalThis.VolleyCosmetics;
    const worn = looks.worn(progress);
    element("inventoryBalance").textContent = `${scoreFormat.format(progress.coins)} Silver Arrows`;
    // Christmas first, then one group for each slot. Inside a group: yours, on sale, from Funtico, from the campaign.
    // ITEMS keeps its own order, because the first of each slot is the default.
    const listed = looks.listed(progress)
      .filter(item => !item.later || products[item.id]?.available || looks.owns(item, progress.stars, progress.granted));
    const slots = Object.keys(looks.SLOTS);
    const state = item => looks.owns(item, progress.stars, progress.granted) ? 0 : item.sold ? 1 : item.platform ? 2 : 3;
    const groups = [["Winter", item => item.season], ...["cloak", "bow", "trail", "banner"].map(slot => [looks.SLOTS[slot], item => !item.season && item.slot === slot])];
    const card = item => {
      const owned = looks.owns(item, progress.stars, progress.granted);
      const entry = document.createElement("li");
      entry.classList.toggle("locked", !owned);
      entry.classList.toggle("gift", Boolean(item.season));
      entry.classList.toggle("premium", Boolean(item.sold || item.platform));
      entry.classList.toggle("platform", Boolean(item.platform));
      const kind = document.createElement("span");
      kind.className = "pips";
      kind.textContent = looks.SLOTS[item.slot].toUpperCase();
      const title = document.createElement("b");
      title.textContent = item.name;
      const picture = document.createElement("img");
      picture.className = "item-art";
      picture.src = `assets/art/items/${item.id}.jpg`;
      picture.alt = "";
      picture.loading = "lazy";
      const detail = document.createElement("small");
      detail.textContent = item.level ? `Clear campaign level ${item.level}: ${globalThis.SherwoodStory.titleOf(item.level)}.`
        : item.stars ? `Earn all ${item.stars} campaign stars · ${looks.total(progress.stars)}/${item.stars}.` : item.platform ? "Platform Exclusive: only from Funtico. It cannot be bought." : item.sold ? (item.season ? "Winter shop. Yours to keep." : "Costume shop. Yours to keep.") : item.season ? "Winter gift. Free until 6 January." : "Yours from the start.";
      // Only a cloak is a costume.
      if (item.sold && !item.season && item.slot !== "cloak") detail.textContent = "Shop. Yours to keep.";
      const on = worn[item.slot].id === item.id;
      const pick = roomButton(!owned ? "LOCKED" : on ? "EQUIPPED" : "EQUIP", () => {
        progress.equipped = { ...progress.equipped, [item.slot]: item.id };
        saveProgress();
        renderInventory();
      }, owned && !on);
      pick.disabled = !owned || on;
      entry.append(picture, kind, title, detail, !owned && item.sold ? buyButton(item) : pick);
      return entry;
    };
    // One tab for each group that has something to show, and one for the battlefields.
    const tabs = [...groups.map(([name, belongs]) => [name, listed.filter(belongs)]).filter(([, items]) => items.length), ["Battlefields", null]];
    const [open, items] = tabs.find(([name]) => name === inventoryTab) ?? tabs[0];
    element("inventoryTabs").replaceChildren(...tabs.map(([name]) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = name === open ? "armory-tab on" : "armory-tab";
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(name === open));
      tab.textContent = name.toUpperCase();
      tab.addEventListener("click", () => {
        inventoryTab = name;
        renderInventory();
      });
      return tab;
    }));
    element("looksPane").hidden = !items;
    element("placesPane").hidden = Boolean(items);
    element("cosmeticList").replaceChildren(...(items ?? []).sort((a, b) => state(a) - state(b) || slots.indexOf(a.slot) - slots.indexOf(b.slot)).map(card));
    renderPlaces();
  }

  function openInventory() {
    if (busy || arena.playing) return;
    leaveResult();
    showView("arena");
    inventoryTab = "";
    renderInventory();
    element("shopStatus").textContent = "";
    showPanel("inventoryScreen");
    element("inventoryTitle").focus({ preventScroll: true });
    void loadShop();
  }

  // What Funtico says the player owns and what is on sale. Kept so bought looks work straight away next time.
  let confirming = "";
  let purchasing = false;
  let shopState = "loading";
  let shopRequest = null;
  let accessKnown = false;

  // Asked again twice when it fails; one request at a time.
  function loadShop() {
    if (!platformReady) return Promise.resolve();
    shopRequest ??= (async () => {
      shopState = "loading";
      refreshShopView();
      for (const delay of [0, 1500, 4000]) {
        await new Promise(resolve => setTimeout(resolve, delay));
        try {
          const shop = await explorerRequest("shop", {});
          if (Array.isArray(shop.owned)) {
            progress.granted = shop.owned;
            saveProgress();
          }
          if (shop.failed) throw new Error("Funtico did not answer.");
          products = shop.products ?? {};
          shopState = "ready";
          return;
        } catch (error) {
          console.info("The shop could not be loaded.", error.message);
        }
      }
      shopState = "error";
    })().finally(() => {
      shopRequest = null;
      refreshShopView();
    });
    return shopRequest;
  }

  function refreshShopView() {
    if (!element("inventoryScreen").hidden) renderInventory();
  }

  // A price button shows the PLAYR coin in place of the word.
  function priceButton(before, amount, currency, action, primary) {
    const value = scoreFormat.format(amount);
    if (currency !== "PLAYR") return roomButton(`${before} ${value} ${currency}`, action, primary);
    const button = roomButton(`${before} ${value} `, action, primary);
    const coin = document.createElement("span");
    coin.className = "playr";
    coin.setAttribute("aria-hidden", "true");
    button.append(coin);
    button.setAttribute("aria-label", `${before} ${value} PLAYR`);
    return button;
  }

  // The purchase id is kept until Funtico answers for certain, so a retry is never charged twice.
  async function buy(item, price) {
    purchasing = true;
    confirming = "";
    progress.buying = { ...progress.buying };
    progress.buying[item.id] ??= crypto.randomUUID();
    saveProgress();
    renderInventory();
    element("shopStatus").textContent = `Buying ${item.name}…`;
    let answered = false;
    try {
      const { result } = await explorerRequest("shop-buy", { key: item.id, purchaseId: progress.buying[item.id], price });
      answered = !["Charging", "Delivering"].includes(result);
      element("shopStatus").textContent = result === "Delivered" ? `${item.name} is yours.`
        : answered ? "The purchase did not go through." : "Paid. Your look is on its way; open Inventory again shortly.";
      if (result === "Delivered" && item.place) progress.lastPlace = item.place;
      else if (result === "Delivered") progress.equipped = { ...progress.equipped, [item.slot]: item.id };
    } catch (error) {
      element("shopStatus").textContent = error.message;
      answered = error.data?.unsure !== true && error.fromServer;
    }
    if (answered) delete progress.buying[item.id];
    saveProgress();
    await shopRequest;
    await loadShop();
    void loadProfile();
    purchasing = false;
    renderInventory();
  }

  // A sold look that is not owned yet: the price first, then a second press to pay.
  function buyButton(item) {
    const product = products[item.id];
    if (!product?.available) {
      if (accessKnown && platformReady && shopState === "error") return roomButton("SHOP ERROR · TRY AGAIN", () => void loadShop());
      const label = !accessKnown || (platformReady && shopState === "loading") ? "LOADING…"
        : platformReady ? "UNAVAILABLE" : "SIGN IN TO BUY";
      // A guest is invited to sign in; the other states only wait.
      const waiting = roomButton(label, signIn);
      waiting.disabled = label !== "SIGN IN TO BUY";
      return waiting;
    }
    const sure = confirming === item.id;
    const button = priceButton(sure ? "CONFIRM: PAY" : "BUY ·", product.price, product.currency, () => {
      if (confirming === item.id) return void buy(item, product.price);
      confirming = item.id;
      renderInventory();
    }, true);
    button.disabled = purchasing;
    return button;
  }

  // next is { mode, id, name }. Options start a new run or continue a saved state.
  function beginRun(next, seed, options) {
    clearTimeout(resultTimer);
    clearInterval(countTimer);
    // Rooms and the ranked daily run are saved and checked by the server.
    run = { ...next, server: next.mode === "room" || next.mode === "ranked" };
    introducing = "";
    showView("arena");
    showPanel();
    explorerStatus.hidden = true;
    setNotice("");
    arena.start(seed, options);
    const level = sim.LEVELS[arena.state.level - 1];
    const rule = sim.MUTATORS[arena.state.mutator];
    element("runLabel").textContent = run.mode === "room" ? `Room · ${run.name}`
      : level ? `Level ${arena.state.level} · ${globalThis.SherwoodStory.titleOf(arena.state.level)}`
        : rule ? `Daily · ${rule.name}${run.mode === "ranked" ? " · ranked" : ""}`
          : run.mode === "ranked" ? "Daily · ranked" : run.mode === "daily" ? "Daily challenge" : "Practice";
    setRunInterface(true);
    updateHud();
    if (arena.state.phase !== "upgrade") arena.focus();
  }

  // mode is "practice" or "daily". Server runs are started by the server.
  function startSolo(mode) {
    if (busy || arena.playing) return;
    const seed = mode === "daily" ? dailySeed() : `practice-${crypto.getRandomValues(new Uint32Array(1))[0]}`;
    beginRun({ mode }, seed, mode === "daily"
      ? { waveLimit: sim.MATCH_WAVES, mutator: sim.mutatorFor(today()) } : { talents: progress.talents });
  }

  // The first time level 1 is played, and whenever it is asked for, the tutorial guides the player.
  function startLevel(level, tutorial = level === 1 && !progress.tutorial) {
    if (busy || arena.playing || !unlocked(level)) return;
    beginRun({ mode: "campaign", tutorial }, `campaign-${level}`, { level, talents: progress.talents });
  }

  function continueSolo() {
    if (busy || arena.playing || !savedSolo) return;
    beginRun({ mode: savedSolo.mode }, savedSolo.state.seed, { state: savedSolo.state });
  }

  function startServerRun(view, mode = "room") {
    // Real-time runs are played on their own page, which loads the run from the server.
    if (view.kind === "action") {
      location.href = withSession(`action.html?mode=${mode === "ranked" ? "daily" : "room"}`);
      return;
    }
    if (mode === "room") pendingRoom = null;
    beginRun({ mode, id: view.runId, name: view.roomName }, view.state.seed, { state: view.state });
  }

  // Called after every settled move, so a closed tab loses at most the shot in the air.
  function settled() {
    if (introducing) {
      progress.seen.push(introducing);
      introducing = "";
      saveProgress();
    }
    if (!run.server && arena.state.phase !== "over") saveSolo(arena.state);
  }

  // For server runs the server must accept a move before it is played.
  // The arena passes the index for an input it has already played here.
  async function commitTurn(action, index = arena.state.actions.length) {
    if (!run.server) return true;
    const { id } = run;
    setNotice("");
    try {
      await explorerRequest("turn", { runId: id, index, action, rules: sim.RULES });
      return true;
    } catch (error) {
      if (!arena.playing || run.id !== id) return false;
      if (error.data?.resync) await resync(id, error.message);
      else if (error.status === 401 || error.data?.outdated) setNotice(error.message);
      else setNotice(`${error.fromServer ? error.message : "No connection."} Your shot was not played. Try again.`);
      return false;
    }
  }

  // Loads the position the server has saved.
  async function resync(id, message) {
    try {
      const { run: view } = await explorerRequest(run.mode === "ranked" ? "daily" : "run", {});
      if (!arena.playing || run.id !== id) return;
      if (view?.runId !== id) {
        arena.stop();
        goToLobby();
        return;
      }
      if (view.over) {
        arena.stop();
        finishRun(view.state);
        return;
      }
      showPanel();
      arena.start(view.state.seed, { state: view.state });
      setNotice(message);
    } catch {
      setNotice("No connection. Try again.");
    }
  }

  function modeName(entry) {
    const name = { room: "Room", daily: "Daily", ranked: "Daily", campaign: "Campaign", endless: "Endless" }[entry.mode] ?? "Practice";
    return entry.mode === "campaign" && entry.stage ? `${name} ${entry.stage}` : name;
  }

  function finishRun(state = arena.state) {
    if (exitDialog.open) exitDialog.close();
    const { mode } = run;
    const isRoom = mode === "room";
    const record = state.score > bestScore;
    if (record) bestScore = state.score;
    if (!run.server) saveSolo(null);
    runHistory.unshift({ mode, score: state.score, wave: state.wave, volley: state.bestVolley, playedAt: new Date().toISOString() });
    runHistory.length = Math.min(runHistory.length, 8);
    save(BEST_KEY, String(bestScore));
    save(HISTORY_KEY, JSON.stringify(runHistory));

    let coins = isRoom ? 0 : Math.round((state.wave * 10 + Math.floor(state.score / 1000)) * (1 + .2 * (state.talents?.plunder || 0)));
    const stars = sim.stars(state);
    if (stars) {
      const before = progress.stars[state.level] || 0;
      coins += (before ? 0 : 100) + 50 * Math.max(0, stars - before);
      progress.stars[state.level] = Math.max(before, stars);
    }
    progress.coins += coins;
    const bonus = mode === "daily" || mode === "ranked" ? advanceStreak() : 0;
    const completed = advanceMissions(state);
    if (state.level === 1) progress.tutorial = true;
    saveProgress();

    const level = sim.LEVELS[state.level - 1];
    const advice = state.won ? "" : adviceFor(state);
    element("resultAdvice").hidden = !advice;
    element("resultAdvice").textContent = advice;
    element("resultTitle").textContent = state.won ? level ? "LEVEL CLEARED" : "THE GATE HELD" : "THE GATE HAS FALLEN";
    element("resultReason").textContent = !state.won ? `${(CAUSES[state.cause?.kind] ?? CAUSES.raider)[0]} crossed the gate line on wave ${state.wave}.`
      : level ? `Cleared in ${state.volleys} volleys.`
        : `You survived all ${state.waveLimit} waves. Victory bonus +${scoreFormat.format(state.bonus ?? sim.VICTORY_BONUS)}.`;
    element("resultStars").hidden = !level || !state.won;
    // Earned stars arrive one after another.
    element("resultStars").replaceChildren(...[0, 1, 2].map(index => {
      const star = document.createElement("span");
      star.textContent = index < stars ? "★" : "☆";
      star.classList.toggle("earned", index < stars);
      star.style.animationDelay = `${.45 + index * .32}s`;
      return star;
    }));
    element("resultStars").setAttribute("aria-label", `${stars} of 3 stars`);
    element("finalScore").textContent = "0";
    element("finalWave").textContent = state.wave;
    element("finalVolley").textContent = `${state.bestVolley} hits`;
    element("finalArrows").textContent = state.arrows;
    element("finalRank").textContent = "—";
    element("rankStat").hidden = !run.server;
    element("newBest").hidden = !record;
    element("resultLabel").textContent = isRoom ? `FUNTICO ROOM · ${run.name}`
      : level ? `LEVEL ${state.level} · ${globalThis.SherwoodStory.titleOf(state.level).toUpperCase()}` : `${modeName(run).toUpperCase()} SCORE`;
    element("resultCoins").hidden = !(coins + bonus);
    element("resultCoins").textContent = `+${scoreFormat.format(coins + bonus)} Silver Arrows${bonus ? ` · ${progress.streak.count}-day streak` : ""}`;
    element("resultMissions").hidden = !completed.length;
    element("resultMissions").replaceChildren(...completed.map(mission => {
      const item = document.createElement("li");
      item.textContent = `Mission done: ${mission.text} · +${MISSION_REWARD} Silver Arrows`;
      return item;
    }));
    restartButton.textContent = isRoom ? "BACK TO ROOMS" : mode === "ranked" ? "DAILY BOARD"
      : level && state.won && state.level < sim.LEVELS.length ? "NEXT LEVEL" : "PLAY AGAIN";
    run.next = level && state.won ? Math.min(state.level + 1, sim.LEVELS.length) : state.level;
    rankButton.hidden = !isRoom;
    rankButton.disabled = true;
    retryButton.hidden = true;
    explorerResult.hidden = true;
    element("tip").hidden = true;
    element("exitRunButton").hidden = true;
    // The arena stays in view for a moment so the ending can be watched.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    clearTimeout(resultTimer);
    resultTimer = setTimeout(() => {
      element("runHud").hidden = true;
      element("runControls").hidden = true;
      showPanel("resultScreen");
      countUp(element("finalScore"), state.score);
      if (!element("resultCoins").hidden) globalThis.VolleyAudio.play("coins");
      element("finalScore").focus({ preventScroll: true });
    }, still ? 0 : RESULT_DELAY);
    if (isRoom) void submitRun(run.id);
    if (mode === "ranked") void showDailyRank();
  }

  // Says what crossed the gate and what would have helped.
  function adviceFor(state) {
    const specific = (CAUSES[state.cause?.kind] ?? CAUSES.raider)[1];
    let general = "";
    if (state.bestVolley < 12 && state.wave > 3) {
      general = `Your best volley hit only ${state.bestVolley} times. Bank shots off the side walls so each arrow hits more raiders.`;
    } else if (state.arrows < 8 + state.wave / 2) {
      general = "Catch the +1 rings: more arrows mean more hits on every shot.";
    } else if (!state.taken?.length && state.wave >= 6) {
      general = "Upgrades are free every 5 waves. Pick the card that answers what is hurting you.";
    }
    return [specific, general].filter(Boolean).join(" ");
  }

  // Rolls a number up from zero. Timers keep running where frames are throttled.
  function countUp(target, value) {
    clearInterval(countTimer);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      target.textContent = scoreFormat.format(value);
      return;
    }
    const started = performance.now();
    const roll = () => {
      const part = Math.min(1, (performance.now() - started) / 1100);
      target.textContent = scoreFormat.format(Math.round(value * (1 - (1 - part) ** 3)));
      if (part === 1) clearInterval(countTimer);
    };
    countTimer = setInterval(roll, 40);
    roll();
  }

  async function showDailyRank() {
    const finished = run;
    explorerResult.hidden = false;
    explorerResult.textContent = "Checking the daily board…";
    try {
      const status = await explorerRequest("daily", {});
      if (run !== finished) return;
      element("finalRank").textContent = status.rank ? `#${status.rank}` : "—";
      explorerResult.textContent = status.rank
        ? `Daily rank #${status.rank} of ${status.players}.`
        : "This run counts for the day it was started.";
    } catch (error) {
      if (run === finished) explorerResult.textContent = error.fromServer ? error.message : "No connection. Your score is saved.";
    }
  }

  // Where the four battles of a realm sit on its map, in percent.
  // Where a battle stands: a point on the road painted in its realm's map.
  const spotOf = level => {
    const realm = globalThis.SherwoodStory.realmOf(level);
    return realm.road[realm.stops[level - realm.levels[0]]];
  };
  function openCampaign() {
    if (busy || arena.playing) return;
    leaveResult();
    showView("arena");
    const total = Object.values(progress.stars).reduce((sum, stars) => sum + stars, 0);
    element("campaignStars").textContent = `${total} / ${globalThis.ActionSim.LEVELS.length * 3} stars`;
    const story = globalThis.SherwoodStory;
    const grid = element("levelGrid");
    grid.classList.add("world");
    grid.replaceChildren(...story.REALMS.map(realm => {
      const block = document.createElement("li");
      block.className = `realm realm-${realm.scenery}`;
      const head = document.createElement("div");
      head.className = "realm-head";
      const title = document.createElement("h3");
      title.textContent = realm.name;
      const tale = document.createElement("p");
      const info = document.createElement("button");
      info.type = "button";
      info.className = "realm-info";
      info.textContent = "i";
      info.setAttribute("aria-label", `The story of ${realm.name}`);
      info.addEventListener("click", () => tellRealm(realm));
      head.append(title, tale, info);
      block.style.setProperty("--art", `url("${realm.map ?? realm.art}")`);
      if (realm.map) block.classList.add("has-map");
      const map = document.createElement("ol");
      map.className = "realm-map";
      // A dashed march from each battle to the next, bending with the road.
      const route = `M${realm.road.slice(realm.stops[0], realm.stops[realm.stops.length - 1] + 1).map(([x, y]) => `${x} ${(y * .5625).toFixed(1)}`).join(" L")}`;
      map.innerHTML = `<svg viewBox="0 0 100 56.25" preserveAspectRatio="none" aria-hidden="true"><path class="route-shade" d="${route}"/><path class="route" d="${route}"/></svg>`;
      for (let number = realm.levels[0]; number <= realm.levels[1]; number += 1) {
        const stop = document.createElement("li");
        const [x, y] = spotOf(number);
        stop.style.left = `${x}%`;
        stop.style.top = `${y}%`;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "level-card";
        button.disabled = !unlocked(number);
        const stars = progress.stars[number] || 0;
        const mark = document.createElement("b");
        mark.textContent = number;
        const score = document.createElement("em");
        score.textContent = button.disabled ? "Locked" : "★".repeat(stars) + "☆".repeat(3 - stars);
        const name = document.createElement("small");
        name.textContent = globalThis.SherwoodStory.titleOf(number);
        button.append(mark, score);
        button.addEventListener("click", () => tellScene(number));
        stop.append(button, name);
        map.append(stop);
      }
      block.append(head, map);
      return block;
    }));
    element("realmTabs").replaceChildren(...story.REALMS.map((realm, index) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "armory-tab";
      tab.setAttribute("role", "tab");
      tab.textContent = realm.name.toUpperCase();
      tab.addEventListener("click", () => showRealm(index));
      return tab;
    }));
    paintMap();
    showRealm(frontRealm());
    showPanel("campaignScreen");
    (grid.querySelector(".level-card.next") ?? element("campaignTitle")).focus({ preventScroll: false });
    void explorerReady.then(showFunticoCampaign);
  }

  // One realm on screen at a time, so the whole map fits without scrolling.
  function showRealm(open) {
    const blocks = [...element("levelGrid").querySelectorAll(".realm")];
    blocks.forEach((block, index) => { block.hidden = index !== open; });
    [...element("realmTabs").children].forEach((tab, index) => {
      tab.classList.toggle("on", index === open);
      tab.setAttribute("aria-selected", String(index === open));
    });
  }

  // The realm where the war stands now: the one with the next battle, or the last once all are won.
  function frontRealm() {
    const blocks = [...element("levelGrid").querySelectorAll(".realm")];
    const next = blocks.findIndex(block => block.querySelector(".level-card.next"));
    return next >= 0 ? next : blocks.length - 1;
  }

  // Flags on the battles that are won, a light on the next one, and each realm's line of the story.
  function paintMap() {
    const story = globalThis.SherwoodStory;
    let next = false;
    element("levelGrid").querySelectorAll(".realm").forEach((block, index) => {
      const realm = story.REALMS[index];
      const cards = [...block.querySelectorAll(".level-card")];
      for (const card of cards) {
        const won = card.querySelector("em").textContent.includes("★");
        card.classList.toggle("won", won);
        card.parentElement.classList.toggle("taken", won);
        card.classList.toggle("next", !won && !card.disabled && !next);
        if (!won && !card.disabled) next = true;
      }
      const taken = cards.filter(card => card.classList.contains("won")).length;
      block.classList.toggle("conquered", taken === cards.length);
      block.classList.toggle("closed", cards.every(card => card.disabled));
      block.querySelector("p").textContent = taken === cards.length ? "Conquered" : `${taken} of ${cards.length} battles won`;
    });
  }

  // One story card for the whole war: a painting, the words, and what can be done from there.
  function storyCard({ art, eyebrow, title, text, note = "", close = "CLOSE", go = null }) {
    let box = element("sceneDialog");
    if (!box) {
      box = document.createElement("dialog");
      box.id = "sceneDialog";
      box.innerHTML = '<img alt=""><div class="story-body"><p class="story-eyebrow"></p><h3></h3><div class="story-text"></div><p class="story-note"></p></div><div class="story-actions"><button class="secondary-button" type="button"></button><a class="primary-button">TO BATTLE</a></div>';
      box.querySelector("button").addEventListener("click", () => box.close());
      document.body.append(box);
    }
    box.querySelector("img").src = art;
    box.querySelector(".story-eyebrow").textContent = eyebrow;
    box.querySelector("h3").textContent = title;
    box.querySelector(".story-text").replaceChildren(...text.map(words => {
      const line = document.createElement("p");
      line.textContent = words;
      return line;
    }));
    box.querySelector(".story-note").textContent = note;
    box.querySelector("button").textContent = close;
    const link = box.querySelector("a");
    link.hidden = !go;
    if (go) link.href = go;
    box.showModal();
    box.querySelector(".story-body").scrollTop = 0;
  }

  function tellPrologue() {
    const { name, art, text } = globalThis.SherwoodStory.PROLOGUE;
    storyCard({ art, eyebrow: "PROLOGUE", title: name, text });
  }

  // A realm's history; once it is taken, what came of it.
  function tellRealm(realm) {
    const taken = [...element("levelGrid").querySelectorAll(".realm")][globalThis.SherwoodStory.REALMS.indexOf(realm)].classList.contains("conquered");
    storyCard({
      art: realm.art, eyebrow: taken ? `${realm.chapter} · CONQUERED` : realm.chapter, title: realm.name,
      text: taken ? [...realm.lore, ...realm.epilogue] : realm.lore
    });
  }

  // The scene before a battle; the level opens from here, in the real-time game.
  function tellScene(number) {
    const story = globalThis.SherwoodStory;
    const level = globalThis.ActionSim.LEVELS[number - 1];
    const realm = story.realmOf(number);
    storyCard({
      art: realm.art, eyebrow: `${realm.name.toUpperCase()} · BATTLE ${number} OF 12`, title: story.titleOf(number),
      text: story.BATTLES[number - 1].before,
      note: `${story.BATTLES[number - 1].rank} · ${level.waves} waves. Objective: ${story.BATTLES[number - 1].goal} ${level.mission ? globalThis.ActionSim.MISSIONS[level.mission] : level.tip}`,
      close: "NOT YET", go: withSession(`action.html?level=${number}`)
    });
  }

  // The scene after a battle is won.
  function tellVictory(number) {
    const story = globalThis.SherwoodStory;
    const realm = story.realmOf(number);
    storyCard({ art: realm.art, eyebrow: `VICTORY · ${story.titleOf(number).toUpperCase()}`, title: story.titleOf(number), text: story.BATTLES[number - 1].after, close: "CONTINUE" });
  }

  function tellEpilogue() {
    const { name, art, text } = globalThis.SherwoodStory.EPILOGUE;
    storyCard({ art, eyebrow: "EPILOGUE", title: name, text });
  }

  // After a win: the archer walks to the gate, plants a flag there and marches on to the next one.
  async function march(number) {
    const story = globalThis.SherwoodStory;
    const stops = [...element("levelGrid").querySelectorAll(".realm-map li:not(.marcher)")];
    const stop = stops[number - 1];
    if (!stop?.classList.contains("taken")) return;
    const realm = story.realmOf(number);
    const next = number < stops.length ? number + 1 : 0;
    // Without motion, the flag simply stands there and the next story opens.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      tellVictory(number);
      await new Promise(done => element("sceneDialog").addEventListener("close", done, { once: true }));
      if (next) tellScene(next);
      else tellEpilogue();
      return;
    }
    const pause = time => new Promise(done => setTimeout(done, time));
    const read = () => new Promise(done => element("sceneDialog").addEventListener("close", done, { once: true }));
    let hero;
    try {
      const { createMarcher } = await import("./march3d.js");
      hero = createMarcher(globalThis.VolleyCosmetics.colors(progress));
    } catch {
      // No 3D on this device: the map still shows the flag.
      return;
    }
    const at = level => realm.stops[level - realm.levels[0]];
    // The first battle of a realm is reached from where its road enters the map.
    const coming = realm.road.slice(number === realm.levels[0] ? 0 : at(number - 1), at(number) + 1);
    try {
      // The lobby behind the map stands still while he walks.
      arena.hold?.(true);
      stop.classList.add("pending");
      showRealm(story.REALMS.indexOf(realm));
      stop.parentElement.append(hero.element);
      stop.closest(".realm").scrollIntoView({ block: "center" });
      hero.place(...coming[0]);
      // Start walking only once the map is painted and on screen.
      const painting = new Image();
      painting.src = realm.map ?? realm.art;
      await painting.decode().catch(() => {});
      await pause(400);
      await hero.walk(coming);
      await hero.plant(() => {
        stop.classList.remove("pending");
        stop.classList.add("planted");
      });
      await pause(250);
      tellVictory(number);
      await read();
      if (!next) tellEpilogue();
      if (next) {
        const land = story.realmOf(next);
        hero.carry(true);
        if (land === realm) await hero.walk(realm.road.slice(at(number), at(next) + 1));
        else {
          // Off one map and onto the next.
          await hero.walk(realm.road.slice(at(number)));
          const ahead = stops[next - 1];
          showRealm(story.REALMS.indexOf(land));
          ahead.parentElement.append(hero.element);
          ahead.closest(".realm").scrollIntoView({ block: "center", behavior: "smooth" });
          hero.place(...land.road[0]);
          await hero.walk(land.road.slice(0, land.stops[0] + 1));
        }
        await pause(350);
        if (!element("campaignScreen").hidden) tellScene(next);
      }
    } finally {
      stop.classList.remove("pending");
      hero.dispose();
      arena.hold?.(false);
    }
  }

  // Signed in, Funtico decides which levels are open and how many stars each has.
  async function showFunticoCampaign() {
    if (!platformReady || element("campaignScreen").hidden) return;
    let campaign;
    try {
      campaign = await explorerRequest("campaign", {});
    } catch {
      return;
    }
    if (!campaign.available || element("campaignScreen").hidden) return;
    const cards = element("levelGrid").querySelectorAll(".level-card");
    for (const { level, locked, stars } of campaign.levels) {
      const card = cards[level - 1];
      if (!card) continue;
      card.disabled = locked;
      card.querySelector("em").textContent = locked ? "Locked" : "★".repeat(stars) + "☆".repeat(3 - stars);
      // Kept here too, for the play page and the cosmetics.
      if (stars > (progress.stars[level] || 0)) progress.stars[level] = stars;
    }
    paintMap();
    showRealm(frontRealm());
    saveProgress();
    const total = campaign.levels.reduce((sum, item) => sum + item.stars, 0);
    element("campaignStars").textContent = `${total} / ${globalThis.ActionSim.LEVELS.length * 3} stars`;
  }

  function renderMissions() {
    element("missionList").replaceChildren(...todaysMissions().map(({ id, goal, text }) => {
      const value = Math.min(progress.missions.values[id] || 0, goal);
      const done = progress.missions.done.includes(id);
      const item = document.createElement("li");
      item.classList.toggle("done", done);
      const name = document.createElement("span");
      name.textContent = text;
      const amount = document.createElement("strong");
      amount.textContent = done ? "DONE" : `${scoreFormat.format(value)} / ${scoreFormat.format(goal)}`;
      const bar = document.createElement("progress");
      bar.max = goal;
      bar.value = done ? goal : value;
      bar.setAttribute("aria-label", text);
      item.append(name, amount, bar);
      return item;
    }));
  }

  function showRule(id) {
    const rule = globalThis.ActionSim.DAILY[id];
    const line = element("dailyRule");
    line.hidden = !rule;
    if (!rule) return;
    const name = document.createElement("b");
    name.textContent = rule.name;
    line.replaceChildren("Today's rule: ", name, ` · ${rule.text}`);
  }

  function showStreak(count) {
    element("dailyStreak").textContent = count ? `${count}-day streak` : "No streak yet";
  }

  // The daily screen: today's run, the leaderboard when signed in, and the missions.
  async function openDaily() {
    if (busy || arena.playing) return;
    leaveResult();
    showView("arena");
    const request = ++dailyRequest;
    const play = element("dailyPlay");
    const status = element("dailyStatus");
    element("dailyDate").textContent = `DAILY CHALLENGE · ${today()}`;
    element("dailyBoard").replaceChildren();
    showStreak(streakCount());
    showRule(globalThis.ActionSim.dailyRuleFor(today()));
    renderMissions();
    // The Daily is ranked, so it opens only once signed in.
    play.disabled = true;
    play.textContent = "PLAY TODAY'S RUN";
    status.textContent = "Connecting…";
    showPanel("dailyScreen");
    element("dailyTitle").focus({ preventScroll: true });
    await explorerReady;
    if (request !== dailyRequest) return;
    if (!platformReady) {
      status.textContent = "Sign in on Funtico to play the Daily.";
      return;
    }
    status.textContent = "Loading the leaderboard…";
    try {
      const result = await explorerRequest("daily", {});
      if (request !== dailyRequest) return;
      showStreak(result.streak);
      showRule(result.mutator?.id);
      play.disabled = result.done;
      play.textContent = result.done ? "PLAYED TODAY" : result.run ? "CONTINUE TODAY'S RUN" : "PLAY TODAY'S RUN";
      status.textContent = result.entry
        ? `Your score ${scoreFormat.format(result.entry.score)} · rank #${result.rank} of ${result.players}. A new siege starts at 00:00 UTC.`
        : result.board.length ? "Today's best scores:" : "No scores yet today. Be the first!";
      element("dailyBoard").replaceChildren(...result.board.map(entry => {
        const item = document.createElement("li");
        item.classList.toggle("you", entry.you);
        const name = document.createElement("strong");
        name.textContent = `#${entry.rank} ${entry.name}${entry.you ? " (you)" : ""}`;
        const score = document.createElement("span");
        score.textContent = `${scoreFormat.format(entry.score)} · wave ${entry.wave}`;
        item.append(name, score);
        return item;
      }));
    } catch (error) {
      if (request !== dailyRequest) return;
      status.textContent = error.fromServer ? error.message : "No connection. Try again.";
    }
  }

  async function playDaily() {
    if (busy || arena.playing) return;
    await explorerReady;
    if (busy || arena.playing) return;
    if (!platformReady) return;
    busy = true;
    element("dailyPlay").disabled = true;
    let view;
    try {
      view = await explorerRequest("daily-start", { rules: sim.RULES });
    } catch (error) {
      element("dailyStatus").textContent = error.fromServer ? error.message : "No connection. Try again.";
      element("dailyPlay").disabled = false;
    } finally {
      busy = false;
    }
    if (view) startServerRun(view, "ranked");
  }

  // The signed-in player's avatar, name and PLAYR balance, in the corner of the lobby.
  async function loadProfile() {
    if (!platformReady) return;
    try {
      const profile = await explorerRequest("profile", {});
      const name = profile.name ?? "Player";
      element("playerName").textContent = name;
      element("playerLetter").textContent = name.trim().charAt(0).toUpperCase();
      const face = element("playerAvatar");
      face.hidden = true;
      face.onload = () => { face.hidden = false; };
      if (profile.avatar) face.src = profile.avatar;
      element("playerBalance").hidden = profile.playr === null;
      if (profile.playr !== null) element("playerPlayr").textContent = scoreFormat.format(profile.playr);
      element("playerChip").hidden = false;
    } catch (error) {
      console.info("The player profile could not be loaded.", error.message);
    }
  }

  async function explorerRequest(action, data) {
    const response = await fetch(`/api/explorer/${action}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(sessionKey ? { Authorization: `Bearer ${sessionKey}` } : {})
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(REQUEST_LIMIT)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const error = new Error(result?.error || "Explorer is temporarily unavailable.");
      Object.assign(error, { fromServer: Boolean(result?.error), status: response.status, data: result });
      if (response.status === 401 && action !== "launch") session("");
      throw error;
    }
    return result;
  }

  function showLobbyStatus(text) {
    explorerStatus.hidden = !text;
    explorerStatus.textContent = text;
  }

  // Storage can be blocked inside the Funtico frame. The session then travels between the lobby
  // and the play page in the address fragment, which is never sent to a server.
  function takeCarriedSession() {
    const match = /(?:^#|&)s=([a-f\d-]{36})$/i.exec(location.hash);
    if (!match) return null;
    history.replaceState(null, "", location.pathname + location.search);
    return match[1];
  }

  function withSession(url) {
    return sessionKey ? `${url}#s=${sessionKey}` : url;
  }

  // Funtico adds ?token=... to the game link. A link that already has a query can end up as
  // "?skip_menu=1?token=...", so the token is looked for anywhere in the address.
  const TOKEN_NAMES = ["token", "userToken", "user_token", "access_token", "authToken"];
  const TOKEN_PATTERN = new RegExp(`[?&#](?:${TOKEN_NAMES.join("|")})=([^&#?]+)`);

  function findLaunchToken(url) {
    for (const name of TOKEN_NAMES) {
      const value = url.searchParams.get(name);
      if (value && !value.includes("?")) return value;
    }
    const match = TOKEN_PATTERN.exec(url.href);
    return match ? decodeURIComponent(match[1]) : null;
  }

  function cleanLaunchUrl(url) {
    let href = url.href.replace(new RegExp(`([?&])(?:${TOKEN_NAMES.join("|")})=[^&#?]*&?`, "g"), "$1");
    href = href.replace(/[?&]+(#|$)/, "$1");
    return href;
  }

  async function prepareExplorer() {
    const carried = takeCarriedSession();
    const launchUrl = new URL(location.href);
    const token = findLaunchToken(launchUrl);
    if (token) {
      try {
        history.replaceState(null, "", cleanLaunchUrl(launchUrl));
      } catch {
        // Some frames refuse address changes; the token then stays in the address.
      }
    } else {
      // Shown on the Rooms screen, so a missing sign-in can be reported. Names only, never values.
      launchHint = `No Funtico sign-in in the game address (address has: ${[...launchUrl.searchParams.keys()].join(", ") || "nothing"}).`;
    }
    if (launchUrl.protocol === "file:") return;
    try {
      const response = await fetch("/api/explorer/status", { cache: "no-store" });
      if (!response.ok) {
        if (token || location.origin === "http://127.0.0.1:4174") throw new Error("Explorer is temporarily unavailable.");
        return;
      }
      const status = await response.json();
      if (status.provisionalRank !== true) throw new Error("Explorer is temporarily unavailable.");
      // The page ships with staging links; a production server sends its own.
      if (status.siteLinks) {
        element("signInLink").href = status.siteLinks.signIn;
        element("funticoBack").href = status.siteLinks.back;
      }
      if (status.needsLaunch) {
        if (token) {
          session("");
          ({ sessionKey } = await explorerRequest("launch", { token }));
          if (!sessionKey) throw new Error("Could not start a Funtico session.");
          session(sessionKey);
        } else {
          sessionKey = session() || carried;
          if (carried) session(carried);
        }
        if (!sessionKey) {
          // The lobby shows the sign-in notice; the detail is only for troubleshooting.
          console.info(launchHint);
          return;
        }
      }
      const { run: view } = await explorerRequest("run", {});
      platformReady = true;
      pendingRoom = view;
      renderResume();
    } catch (error) {
      if (token || sessionKey || location.origin === "http://127.0.0.1:4174") {
        if (error.fromServer) launchError = error.message;
        showLobbyStatus(launchError
          ? `${launchError} Practice is still available.`
          : "Funtico could not connect. Reopen the game from Funtico, or play Practice.");
      }
    }
  }

  // Funtico's own sign-in page, which brings the player back to the game.
  const signIn = () => element("signInLink").click();

  // Ranked modes need a Funtico sign-in. A guest's press on one of them goes to it.
  function renderAccess() {
    const streak = streakCount();
    const labels = {
      roomsButton: "15-wave match", dailyButton: streak ? `${streak}-day streak` : "One ranked run a day",
      tournamentsButton: "Browse events", hallButton: "Top scores"
    };
    for (const [id, label] of Object.entries(labels)) {
      const button = element(id);
      button.disabled = signedIn === null;
      button.classList.toggle("locked", signedIn === false);
      button.querySelector("small").textContent = signedIn === true ? label : signedIn === null ? "Connecting…" : "Sign in to play";
    }
    element("signInNotice").hidden = signedIn !== false;
  }

  // Before the buttons' own handlers: a locked mode asks the guest to sign in instead of opening.
  document.addEventListener("click", event => {
    if (signedIn !== false || !event.target.closest?.("#roomsButton, #dailyButton, #tournamentsButton, #hallButton")) return;
    event.preventDefault();
    event.stopPropagation();
    signIn();
  }, true);

  // The two cards in the lobby that continue unfinished runs.
  function renderResume() {
    const room = element("resumeRoom");
    room.hidden = !pendingRoom;
    if (pendingRoom) {
      const { state, over, failed, roomName } = pendingRoom;
      element("resumeRoomText").textContent = over
        ? `${roomName}: score ${scoreFormat.format(state.score)} is waiting to be sent.`
        : `Unfinished room: ${roomName} · wave ${state.wave}/${state.waveLimit ?? globalThis.ActionSim.WAVES} · ${scoreFormat.format(state.score)} points.`;
      element("resumeRoomButton").textContent = over ? "SEND SCORE" : "RESUME";
      element("endRoomButton").hidden = over;
      element("discardRoomButton").hidden = !failed;
    }
    const solo = element("resumeSolo");
    // A saved turn-based campaign run has no place in the real-time campaign, so it is not offered.
    solo.hidden = !savedSolo || savedSolo.mode === "campaign" || (savedSolo.mode === "daily" && savedSolo.state.seed !== dailySeed());
    if (!solo.hidden) {
      const { level, wave, score } = savedSolo.state;
      element("resumeSoloText").textContent = `Saved ${modeName(savedSolo)} run · ${level ? `level ${level} · ` : ""}wave ${wave} · ${scoreFormat.format(score)} points`;
    }
    const cleared = Object.keys(progress.stars).length;
    const levels = globalThis.ActionSim.LEVELS.length;
    element("campaignHint").textContent = cleared ? `${cleared}/${levels} levels cleared` : `${levels} levels`;
    // What endless still has to give: the next bounty (action.js pays them), then the best wave.
    const { wave: bestWave = 0, claimed = 0 } = progress.endless ?? {};
    const next = [[10, 500], [20, 1500], [30, 3000]].find(([at]) => at > claimed);
    const best = bestWave ? `Best wave ${bestWave}` : "";
    element("playHint").textContent = next
      ? `${best ? `${best} · ` : "Endless · "}wave ${next[0]}: +${next[1].toLocaleString("en-US")} Silver Arrows`
      : `Endless · ${best || "beat your best"}`;
    renderAccess();
  }

  async function refreshPending() {
    if (!platformReady) return;
    const request = ++pendingRequest;
    try {
      const { run: view } = await explorerRequest("run", {});
      if (request !== pendingRequest) return;
      pendingRoom = view;
      renderResume();
    } catch (error) {
      if (request === pendingRequest) showLobbyStatus(error.message);
    }
  }

  // action is "resume", "end" or "discard".
  async function handlePending(action) {
    if (busy || arena.playing || !pendingRoom) return;
    busy = true;
    pendingRequest += 1;
    showLobbyStatus(action === "resume" ? "Loading your run…" : "Contacting Funtico…");
    let resumed;
    try {
      const { run: view } = await explorerRequest("run", {});
      pendingRoom = view;
      if (!view) {
        showLobbyStatus("This run is already closed.");
      } else if (view.rules !== (view.kind === "action" ? globalThis.ActionSim.RULES : sim.RULES)) {
        showLobbyStatus("The game was updated. Reopen Sherwood Ambush from Funtico; your run is saved.");
      } else if (action === "resume" && !view.over) {
        resumed = view;
      } else {
        const result = await explorerRequest(action === "discard" ? "discard" : view.over ? "finish" : "end", { runId: view.runId });
        pendingRoom = null;
        showLobbyStatus(result.discarded ? "The unsent score was discarded."
          : `Score ${scoreFormat.format(result.score)} submitted.${result.rank ? ` Room rank #${result.rank}${result.ranking === "pending" ? " (provisional)" : ""}.` : ""}`);
      }
    } catch (error) {
      showLobbyStatus(error.fromServer ? error.message : "No connection. Your run is saved.");
    } finally {
      busy = false;
    }
    renderResume();
    if (resumed) startServerRun(resumed);
    else void refreshPending();
  }

  // Buttons that cannot be undone need a second tap.
  function confirmTwice(button, action) {
    const label = button.textContent;
    let timer;
    button.addEventListener("click", () => {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
        button.textContent = label;
        action();
        return;
      }
      button.textContent = "TAP AGAIN TO CONFIRM";
      timer = setTimeout(() => {
        timer = undefined;
        button.textContent = label;
      }, 4000);
    });
  }

  function roomButton(label, action, primary = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = primary ? "primary-button" : "secondary-button";
    button.textContent = label;
    button.addEventListener("click", action);
    return button;
  }

  function showRoomTiers(catalog) {
    roomsTitle.textContent = "Choose a tier";
    roomStatus.textContent = "";
    roomChoices.replaceChildren();
    for (const tier of roomTiers) {
      const rooms = catalog.rooms.filter(room => room.tier === tier.id);
      const fees = rooms.map(room => room.fee).filter(Number.isFinite);
      const card = document.createElement("article");
      card.className = "room-tier";
      card.dataset.tier = tier.name.toLowerCase();
      const art = document.createElement("span");
      art.className = "room-art";
      art.setAttribute("aria-hidden", "true");
      const title = document.createElement("strong");
      title.textContent = tier.name;
      const details = document.createElement("small");
      const fee = fees.length ? Math.min(...fees) : null;
      details.textContent = `${fee === 0 ? "Free" : fee === null ? "—" : `${fees.some(value => value !== fee) ? "From " : ""}${scoreFormat.format(fee)} PLAYR`} · ${rooms.length} ${rooms.length === 1 ? "room" : "rooms"}`;
      const feel = document.createElement("small");
      const rule = globalThis.ActionSim.TIERS[tier.id];
      feel.textContent = `${rule.waves} real-time waves · boss every 5`;
      const check = roomButton("CHECK ROOMS", () => showTierRooms(catalog, tier, rooms));
      check.disabled = !rooms.length;
      card.append(art, title, details, feel, check);
      roomChoices.append(card);
    }
    roomsTitle.focus();
  }

  function roomCard(room, tier, open) {
    const card = document.createElement("article");
    card.className = "room-card";
    card.dataset.tier = tier.name.toLowerCase();
    const head = document.createElement("header");
    const name = document.createElement("strong");
    name.textContent = room.name;
    const seats = document.createElement("small");
    seats.textContent = room.capacity ? `${room.capacity} players` : "";
    head.append(name, seats);
    const art = document.createElement("div");
    art.className = "room-art";
    const enter = !room.method ? roomButton("UNAVAILABLE", open)
      : room.fee > 0 ? priceButton("ENTER ·", room.fee, "PLAYR", open, true)
      : roomButton(room.fee === 0 ? "ENTER · FREE" : "ENTER", open, true);
    card.append(head, art, enter);
    return card;
  }

  function showTierRooms(catalog, tier, rooms) {
    roomsTitle.textContent = `${tier.name} rooms`;
    roomStatus.textContent = "Select a room to review entry.";
    roomChoices.replaceChildren(...rooms.map(room => roomCard(room, tier, () => showRoomEntry(catalog, tier, rooms, room))), roomButton("BACK TO TIERS", () => showRoomTiers(catalog)));
    roomsTitle.focus();
  }

  function showRoomEntry(catalog, tier, rooms, room) {
    roomsTitle.textContent = room.name;
    let label = {
      free: "ENTER FREE ROOM", voucher: "ENTER WITH VOUCHER", prepaid: "USE PREPAID ENTRY",
      token: `ENTER FOR ${scoreFormat.format(room.fee)} PLAYR`
    }[room.method];
    let message = "Everyone in this room faces the same waves. Your score goes to Funtico.";
    if (!room.method || room.fee === null) {
      label = null;
      message = "This room is not available for entry.";
    } else if (room.method === "prepaid") {
      label = null;
      message = "This room is not available right now.";
    } else if (room.method === "token" && !catalog.allowPlayrEntry) {
      label = null;
      message = "PLAYR entry is not available for this room.";
    } else if (room.method === "token" && (catalog.playr === null || catalog.playr < room.fee)) {
      label = null;
      message = catalog.playr === null ? "PLAYR balance is unavailable." : "Not enough PLAYR to enter.";
    }
    roomStatus.textContent = message;
    const back = roomButton("BACK TO ROOMS", () => {
      if (!busy) showTierRooms(catalog, tier, rooms);
    });
    roomChoices.replaceChildren(back);
    if (label) {
      const entry = roomButton(label, () => void joinRoom(room, entry), true);
      roomChoices.prepend(entry);
    }
    roomsTitle.focus();
  }

  async function joinRoom(room, entryButton) {
    if (busy || arena.playing) return;
    busy = true;
    entryButton.disabled = true;
    roomsBack.disabled = true;
    roomStatus.textContent = "Joining room…";
    let joined;
    let unfinished = false;
    try {
      joined = await explorerRequest("join", { roomId: room.id, method: room.method, fee: room.fee, rules: sim.RULES });
      if (!joined.runId || !joined.state) throw new Error("Funtico did not confirm entry.");
    } catch (error) {
      joined = undefined;
      unfinished = Boolean(error.data?.resume);
      // If the answer was lost, the server may still hold the new run.
      roomStatus.textContent = error.fromServer ? error.message : "No connection. If you were charged, your run is waiting in the lobby.";
    } finally {
      entryButton.disabled = false;
      roomsBack.disabled = false;
      busy = false;
    }
    if (joined) startServerRun(joined);
    else if (unfinished) goToLobby();
  }

  async function loadRoomCatalog() {
    const request = ++roomsRequest;
    roomStatus.textContent = "Loading rooms…";
    await explorerReady;
    if (request !== roomsRequest) return;
    if (!platformReady) {
      roomStatus.textContent = launchError || "Sign in on Funtico to see the rooms.";
      return;
    }
    try {
      const catalog = await explorerRequest("rooms", {});
      if (request !== roomsRequest) return;
      element("roomWallet").hidden = catalog.playr === null;
      element("roomWallet").textContent = `${scoreFormat.format(catalog.playr)} PLAYR`;
      showRoomTiers(catalog);
    } catch (error) {
      if (request !== roomsRequest) return;
      roomStatus.textContent = error instanceof TypeError ? "No connection. Try again." : error.message;
      roomChoices.replaceChildren(roomButton("RETRY", loadRoomCatalog));
    }
  }

  function leaveResult() {
    clearTimeout(resultTimer);
    clearInterval(countTimer);
    arena.stop();
    setRunInterface(false);
  }

  function openRooms() {
    if (busy || arena.playing) return;
    leaveResult();
    showView("arena");
    showPanel("roomsScreen");
    roomsTitle.textContent = "Choose a tier";
    element("roomWallet").hidden = true;
    roomChoices.replaceChildren();
    roomsTitle.focus();
    void loadRoomCatalog();
  }

  async function openCompetition(kind) {
    if (busy || arena.playing) return;
    const request = ++competitionRequest;
    const title = element("competitionTitle");
    const status = element("competitionStatus");
    const list = element("competitionList");
    showPanel("competitionScreen");
    title.textContent = kind === "tournaments" ? "Tournaments" : "Hall of Fame";
    title.focus();
    list.replaceChildren();
    status.textContent = "Loading from Funtico…";
    await explorerReady;
    if (request !== competitionRequest) return;
    if (!platformReady) {
      status.textContent = launchError || "Sign in on Funtico to view this list.";
      return;
    }
    try {
      const { entries } = await explorerRequest(kind, {});
      if (request !== competitionRequest) return;
      status.textContent = kind === "tournaments"
        ? entries.length ? "A new twist and arena every day, the same for everyone. Your best score counts." : "No tournaments are listed for this game."
        : entries.length ? "Top 10 · All-time best scores" : "No ranked scores are available yet.";
      for (const entry of entries) {
        const item = document.createElement("li");
        const name = document.createElement("strong");
        const detail = document.createElement("span");
        if (kind === "tournaments") {
          name.textContent = entry.name;
          const twist = globalThis.ActionSim.ruleInfo(entry.twist);
          const date = new Date((entry.open ? entry.end : entry.start) || NaN);
          detail.textContent = [
            Number.isNaN(date.getTime()) ? "" : `${entry.open ? "Ends" : "Starts"} ${dateFormat.format(date)}`,
            entry.prize, twist ? `Today: ${twist.name}. ${twist.text}` : ""
          ].filter(Boolean).join(" · ");
          item.append(name, detail);
          if (entry.open && entry.method) item.append(tournamentButton(entry, status));
          list.append(item);
          continue;
        } else {
          name.textContent = `#${entry.rank} ${entry.name}`;
          detail.textContent = scoreFormat.format(entry.score);
        }
        item.append(name, detail);
        list.append(item);
      }
    } catch (error) {
      if (request === competitionRequest) status.textContent = error instanceof TypeError ? "No connection. Go back and try again." : error.message;
    }
  }

  // A paid entry is pressed twice: the second press is the confirmation.
  function tournamentButton(entry, status) {
    const price = entry.method === "free" ? "FREE"
      : entry.method === "ticket" ? `${entry.fee} ${entry.ticket}${entry.fee === 1 ? "" : "s"}`
        : `${scoreFormat.format(entry.fee)} PLAYR`;
    let confirmed = entry.method === "free";
    const button = roomButton(`PLAY · ${price}`, async () => {
      if (busy || arena.playing) return;
      if (!confirmed) {
        confirmed = true;
        button.textContent = `CONFIRM · PAY ${price}`;
        return;
      }
      busy = true;
      button.disabled = true;
      status.textContent = "Joining tournament…";
      let joined;
      let unfinished = false;
      try {
        joined = await explorerRequest("tournament-join", { tournamentId: entry.id, method: entry.method, fee: entry.fee, rules: sim.RULES });
        if (!joined.runId || !joined.state) throw new Error("Funtico did not confirm entry.");
      } catch (error) {
        joined = undefined;
        unfinished = Boolean(error.data?.resume);
        status.textContent = error.fromServer ? error.message : "No connection. If you were charged, your run is waiting in the lobby.";
      } finally {
        button.disabled = false;
        busy = false;
      }
      if (joined) startServerRun(joined);
      else if (unfinished) goToLobby();
    }, true);
    return button;
  }

  async function submitRun(runId) {
    busy = true;
    restartButton.disabled = true;
    retryButton.hidden = true;
    explorerResult.hidden = false;
    explorerResult.textContent = "Submitting your run to Funtico…";
    try {
      showRank(await explorerRequest("finish", { runId }));
    } catch (error) {
      explorerResult.textContent = error.fromServer ? error.message : "No connection. Your run is saved.";
      retryButton.hidden = error.status === 401;
    } finally {
      busy = false;
      restartButton.disabled = false;
    }
  }

  function showRank(result) {
    if (!result.ranking) {
      rankButton.disabled = false;
      explorerResult.textContent = "Score submitted. Room rankings are unavailable right now.";
      return;
    }
    rankButton.disabled = result.ranking === "ready" || result.ranking === "closed";
    if (result.ranking !== "unavailable") element("finalRank").textContent = result.rank ? `#${result.rank}` : "—";
    if (result.ranking === "pending") {
      explorerResult.textContent = result.rank
        ? "Provisional rank. Funtico is still finalizing the room results."
        : "Score submitted. Funtico is still finalizing the room results.";
    } else if (result.ranking === "closed") {
      explorerResult.textContent = "Funtico closed the room without a ranked result.";
    } else if (result.rank) {
      explorerResult.textContent = "Funtico has confirmed your final room rank.";
    } else if (result.ranking === "unavailable") {
      explorerResult.textContent = "Score submitted. Room rank could not be refreshed.";
    } else {
      explorerResult.textContent = "Score submitted. Funtico did not return a rank for this run.";
    }
  }

  async function checkRank() {
    if (run?.mode !== "room" || busy) return;
    busy = true;
    rankButton.disabled = true;
    explorerResult.textContent = "Checking your room rank…";
    try {
      showRank(await explorerRequest("rank", { runId: run.id }));
    } catch (error) {
      explorerResult.textContent = error.message;
      rankButton.disabled = false;
    } finally {
      busy = false;
    }
  }

  function renderHistory() {
    const list = element("historyList");
    if (!runHistory.length) {
      const empty = document.createElement("div");
      empty.className = "history-empty";
      empty.textContent = "No runs yet. Complete a run to see it here.";
      list.replaceChildren(empty);
      return;
    }
    list.replaceChildren(...runHistory.map(entry => {
      const row = document.createElement("div");
      row.className = "history-row";
      const date = new Date(entry.playedAt);
      for (const text of [
        modeName(entry),
        Number.isNaN(date.getTime()) ? "Unknown date" : dateFormat.format(date),
        scoreFormat.format(entry.score),
        String(Number(entry.wave) || 1),
        // Runs of the classic game counted hits instead of raiders.
        Number.isFinite(entry.kills) ? `${entry.kills} down` : `${Number(entry.volley) || 0} hits`
      ]) {
        const cell = document.createElement("span");
        cell.textContent = text;
        row.append(cell);
      }
      return row;
    }));
  }

  function openHistory() {
    if (busy || arena.playing) return;
    readHistory();
    renderHistory();
    showView("history");
    element("historyBackButton").focus();
  }

  function goToLobby() {
    if (busy || arena.playing) return;
    roomsRequest += 1;
    competitionRequest += 1;
    dailyRequest += 1;
    leaveResult();
    showView("arena");
    showPanel("startScreen");
    renderResume();
    element("campaignButton").focus();
    void refreshPending();
  }

  function openExit() {
    if (!arena.playing || exitDialog.open) return;
    element("exitMessage").textContent = run.mode === "room"
      ? "Your shots are saved. Continue from the lobby. Funtico may close the room if you wait too long."
      : run.mode === "ranked" ? "Your shots are saved. Continue from the Daily screen before 00:00 UTC."
        : "Your run is saved after every shot. Continue it from the lobby.";
    exitDialog.returnValue = "stay";
    exitDialog.showModal();
  }

  function setColorHelp(value) {
    colorHelp = value;
    save(ACCESS_KEY, value ? "on" : "off");
    arena.setColorHelp(value);
    document.body.classList.toggle("color-help", value);
    element("colorButton")?.setAttribute("aria-pressed", String(value));
  }

  function showSound() {
    element("soundIcon").textContent = soundOn ? "🔊" : "🔇";
    element("soundButton").setAttribute("aria-pressed", String(soundOn));
  }

  function bind() {
    // Every button clicks. Upgrade cards have a sound of their own.
    document.addEventListener("click", event => {
      if (event.target.closest("button:not(.upgrade-card), a.nav-button")) globalThis.VolleyAudio.play("click");
    });
    element("startButton").addEventListener("click", () => startSolo("practice"));
    element("dailyButton").addEventListener("click", () => void openDaily());
    element("dailyPlay").addEventListener("click", () => void playDaily());
    element("campaignButton").addEventListener("click", openCampaign);
    element("resumeSoloButton").addEventListener("click", continueSolo);
    element("resumeRoomButton").addEventListener("click", () => void handlePending("resume"));
    confirmTwice(element("endRoomButton"), () => void handlePending("end"));
    confirmTwice(element("discardRoomButton"), () => void handlePending("discard"));
    retryButton.addEventListener("click", () => {
      if (!busy) void submitRun(run.id);
    });
    element("roomsButton").addEventListener("click", openRooms);
    element("actionLink").addEventListener("click", event => { event.currentTarget.href = withSession("action.html"); });
    element("armoryPlay").addEventListener("click", event => { event.currentTarget.href = withSession("action.html"); });
    element("armoryCampaign").addEventListener("click", openCampaign);
    element("campaignArmory").addEventListener("click", openTalents);
    element("tournamentsButton").addEventListener("click", () => void openCompetition("tournaments"));
    element("hallButton").addEventListener("click", () => void openCompetition("hall"));
    element("historyTab").addEventListener("click", openHistory);
    element("viewHistoryButton").addEventListener("click", openHistory);
    element("talentsButton").addEventListener("click", openTalents);
    element("inventoryButton").addEventListener("click", openInventory);
    element("tabTalents").addEventListener("click", () => showArmoryTab("talents"));
    element("tabPerks").addEventListener("click", () => showArmoryTab("perks"));
    element("tabCombos").addEventListener("click", () => showArmoryTab("combos"));
    element("colorButton")?.addEventListener("click", () => setColorHelp(!colorHelp));
    element("coachSkip").addEventListener("click", () => {
      run.tutorial = false;
      progress.tutorial = true;
      saveProgress();
      updateHud();
      arena.focus();
    });
    for (const id of ["brandButton", "roomsBack", "competitionBack", "campaignBack", "dailyBack", "talentsBack", "inventoryBack", "historyBackButton", "resultLobbyButton"]) {
      element(id).addEventListener("click", goToLobby);
    }
    restartButton.addEventListener("click", () => {
      if (run.mode === "room") openRooms();
      else if (run.mode === "ranked") void openDaily();
      else if (run.mode === "campaign") {
        leaveResult();
        startLevel(run.next);
      } else startSolo(run.mode);
    });
    rankButton.addEventListener("click", () => void checkRank());
    element("exitRunButton").addEventListener("click", openExit);
    exitDialog.addEventListener("close", () => {
      if (!arena.playing || exitDialog.returnValue !== "leave") return;
      arena.stop();
      goToLobby();
    });
    element("tutorialButton").addEventListener("click", () => helpDialog.showModal());
    element("campaignStory").addEventListener("click", tellPrologue);
    element("speedButton").addEventListener("click", event => {
      const fast = event.currentTarget.getAttribute("aria-pressed") !== "true";
      event.currentTarget.setAttribute("aria-pressed", String(fast));
      event.currentTarget.textContent = `SPEED ×${fast ? 3 : 1}`;
      arena.setFast(fast);
    });
    element("soundButton").addEventListener("click", () => {
      soundOn = !soundOn;
      save(SOUND_KEY, soundOn ? "on" : "off");
      arena.setSound(soundOn);
      showSound();
    });
    const fullscreen = element("fullscreenButton");
    fullscreen.hidden = !document.fullscreenEnabled;
    fullscreen.addEventListener("click", async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        fullscreen.hidden = true;
      }
    });
    document.addEventListener("fullscreenchange", () => {
      const label = document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen";
      fullscreen.setAttribute("aria-label", label);
      fullscreen.title = label;
    });
    new ResizeObserver(() => arena.refresh()).observe(gameFrame);
    window.addEventListener("keydown", event => {
      if (event.ctrlKey || event.metaKey || event.altKey || !arena.playing || exitDialog.open) return;
      if (event.key === "Escape" && !document.fullscreenElement) {
        openExit();
        return;
      }
      if (event.target !== document.body && event.target.tagName !== "CANVAS") return;
      const turn = event.shiftKey ? 50 : 10;
      if (event.key === "ArrowLeft") arena.aimBy(turn);
      else if (event.key === "ArrowRight") arena.aimBy(-turn);
      // A held key must not shoot and then split on its own repeat.
      else if (event.key === " " || event.key === "Enter") { if (!event.repeat) arena.shoot(); }
      else return;
      event.preventDefault();
    });
  }

  function failLoading() {
    element("loadingStatus").textContent = "The game could not start. Please try again.";
    element("reloadButton").hidden = false;
  }

  element("reloadButton").addEventListener("click", () => location.reload());

  try {
    if (!globalThis.Phaser || !sim || !globalThis.VolleyArena) throw new Error("Missing game files");
    load();
    const startedAt = performance.now();
    const progress = element("loadingProgress");
    const status = element("loadingStatus");
    arena = globalThis.VolleyArena.boot("arena", {
      onProgress(fraction) {
        progress.value = 10 + fraction * 70;
        status.textContent = "Drawing the raiders…";
      },
      onReady() {
        progress.value = 90;
        status.textContent = "Almost ready…";
        setTimeout(() => {
          progress.value = 100;
          const marching = document.body.classList.contains("marching");
          arena.setSound(soundOn);
          showSound();
          setColorHelp(colorHelp);
          bind();
          element("appShell").inert = false;
          document.body.classList.remove("booting");
          if (marching) {
            element("loadingScreen").classList.add("done");
            setTimeout(() => { element("loadingScreen").hidden = true; }, 400);
          } else element("loadingScreen").hidden = true;
          renderResume();
          arena.refresh();
          // The end screen of a run can send the player straight to the Armory.
          const wantsArmory = location.hash.startsWith("#armory");
          const wantsCampaign = location.hash.startsWith("#campaign");
          const marched = Number(/&march=(\d+)/.exec(location.hash)?.[1]) || 0;
          explorerReady = prepareExplorer().finally(() => {
            signedIn = platformReady;
            accessKnown = true;
            renderAccess();
            // Inventory may already be open, waiting for the sign-in.
            void loadShop();
            void loadProfile();
            refreshShopView();
          });
          if (wantsArmory || wantsCampaign) {
            if (location.hash) history.replaceState(null, "", location.pathname + location.search);
            (wantsArmory ? openTalents : openCampaign)();
            if (marched) void march(marched);
          }
        }, document.body.classList.contains("marching") ? 0 : Math.max(0, MINIMUM_LOADING - (performance.now() - startedAt)));
      },
      onChange: () => updateHud(),
      onCommit: commitTurn,
      onSettled: settled,
      onUpgrade: showUpgrades,
      onOver: () => finishRun()
    });
  } catch {
    failLoading();
  }
})();
