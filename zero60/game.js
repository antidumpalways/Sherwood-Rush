(() => {
  "use strict";

  const COLORS = {
    cyan: "#00f6ff",
    magenta: "#ff2bd6",
    lime: "#9cff00",
    amber: "#ffb800"
  };
  const COLOR_KEYS = Object.keys(COLORS);
  const colorButtons = document.querySelectorAll("#colorControls .color-button");
  const scoreFormat = new Intl.NumberFormat("en-US");
  const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
  const RUN_TIME = 60;
  const RULES_VERSION = 2;
  const PRACTICE_RULES_VERSION = 3;
  const EXPLORER_RULES_VERSION = 3;
  const BEST_SCORE_KEY = "sherwood-rush-best-v3";
  const ROUTE_START = 8;
  const ROUTE_DURATION = 3;
  const ROUTE_BONUS = 300;
  const TRAP_ROUTE_START = 28;
  const TRAP_ROUTE_DURATION = 4;
  const ROUTE_FINISH = 4;
  const PRACTICE_TARGET_GRACE = .12;
  const CIRCUMFERENCE = 2 * Math.PI * 33;

  const canvas = document.getElementById("gameCanvas");
  const context = canvas.getContext("2d");
  const startScreen = document.getElementById("startScreen");
  const resultScreen = document.getElementById("resultScreen");
  const gameView = document.getElementById("gameView");
  const historyView = document.getElementById("historyView");
  const historyTab = document.getElementById("historyTab");
  const timerProgress = document.getElementById("timerProgress");
  const powerIcon = document.getElementById("powerIcon");
  const timerWrap = document.getElementById("timerWrap");
  const frenzyBanner = document.getElementById("frenzyBanner");
  const toast = document.getElementById("toast");
  const explorerButton = document.getElementById("explorerButton");
  const explorerStatus = document.getElementById("explorerStatus");
  const explorerResult = document.getElementById("explorerResult");
  const resultLabel = document.getElementById("resultLabel");
  const restartButton = document.getElementById("restartButton");
  const routePrompt = document.getElementById("routePrompt");
  const routeTitle = document.getElementById("routeTitle");
  const trapRouteHint = document.getElementById("trapRouteHint");
  const routeProgress = document.getElementById("routeProgress");
  const routeTimer = document.getElementById("routeTimer");
  const leaderboardButton = document.getElementById("viewLeaderboardButton");
  const rankStat = document.getElementById("rankStat");
  const competitionScreen = document.getElementById("competitionScreen");
  const competitionTitle = document.getElementById("competitionTitle");
  const competitionStatus = document.getElementById("competitionStatus");
  const competitionList = document.getElementById("competitionList");
  const helpDialog = document.getElementById("helpDialog");
  const tutorialStep = document.getElementById("tutorialStep");
  const tutorialScore = document.getElementById("tutorialScore");
  const tutorialTarget = document.getElementById("tutorialTarget");
  const tutorialColors = [...document.querySelectorAll("[data-demo]")];
  const roomsScreen = document.getElementById("roomsScreen");
  const roomsTitle = document.getElementById("roomsTitle");
  const roomWallet = document.getElementById("roomWallet");
  const roomTiers = [{ id: 3, name: "Explorer" }, { id: 0, name: "Contender" }, { id: 1, name: "Challenger" }, { id: 2, name: "Champion" }];
  const roomChoices = document.getElementById("roomChoices");
  const roomStatus = document.getElementById("roomStatus");
  const roomsBack = document.getElementById("roomsBack");
  const runHud = document.getElementById("runHud");
  const runControls = document.getElementById("runControls");
  const runTip = document.getElementById("runTip");
  const exitRunButton = document.getElementById("exitRunButton");
  const exitDialog = document.getElementById("exitDialog");
  const pauseScreen = document.getElementById("pauseScreen");
  const resumeButton = document.getElementById("resumeButton");
  const comboProgress = document.getElementById("comboProgress");
  const comboHint = document.getElementById("comboHint");
  const comboMeter = document.getElementById("comboMeter");
  const soundButton = document.getElementById("soundButton");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const appShell = document.getElementById("appShell");
  const fullscreenButton = document.getElementById("fullscreenButton");
  const loadingScreen = document.getElementById("loadingScreen");
  const loadingProgress = document.getElementById("loadingProgress");
  const loadingStatus = document.getElementById("loadingStatus");
  const reloadButton = document.getElementById("reloadButton");
  let gameReady = false;

  const ui = {
    score: document.getElementById("score"),
    bestScore: document.getElementById("bestScore"),
    timer: document.getElementById("timer"),
    combo: document.getElementById("combo"),
    multiplier: document.getElementById("multiplier"),
    powerStatus: document.getElementById("powerStatus"),
    newBest: document.getElementById("newBest"),
    finalScore: document.getElementById("finalScore"),
    finalCombo: document.getElementById("finalCombo"),
    finalAccuracy: document.getElementById("finalAccuracy"),
    finalTargets: document.getElementById("finalTargets"),
    finalRank: document.getElementById("finalRank")
  };

  let state = createState();
  let width = 960;
  let height = 498;
  let lastFrame = performance.now();
  let animationId = null;
  let audioContext = null;
  let audioOutput = null;
  let musicOutput = null;
  let nextMusicBeat = 0;
  let musicBeat = 0;
  let impactNoise = null;
  let soundEnabled = true;
  let toastTimer = null;
  let explorerBusy = false;
  let explorerSessionKey;
  let platformReady = false;
  let launchError = "";
  let competitionRequest = 0;
  let roomsRequest = 0;
  let tutorialColor;
  let exitPausedPractice = false;
  let bestScore = 0;
  let runHistory = [];

  function createState() {
    return {
      running: false,
      paused: false,
      routeStep: 0,
      trapRouteStarted: false,
      trapRouteActive: false,
      trapWarningPlayed: false,
      elapsed: 0,
      timeLeft: RUN_TIME,
      score: 0,
      combo: 0,
      bestCombo: 0,
      hits: 0,
      attempts: 0,
      targets: [],
      colorBag: [],
      particles: [],
      impacts: [],
      routeMarks: [],
      routeFlash: 0,
      comboFlash: 0,
      activeColor: "cyan",
      spawnTimer: 0,
      powerSpawnTimer: 8,
      overdriveUntil: 0,
      shield: 0,
      frenzyStarted: false,
      shake: 0
    };
  }

  function loadProgress() {
    try {
      soundEnabled = localStorage.getItem("sherwood-rush-sound") !== "off";
      const savedBest = Number(localStorage.getItem(BEST_SCORE_KEY));
      if (Number.isSafeInteger(savedBest) && savedBest > 0) bestScore = savedBest;
      const saved = JSON.parse(localStorage.getItem("sherwood60-history") || "[]");
      if (Array.isArray(saved)) runHistory = saved.filter(entry => entry && Number.isFinite(entry.score)).slice(0, 8);
    } catch {
      return;
    }
  }

  function saveHistory() {
    const accuracy = state.attempts ? Math.round((state.hits / state.attempts) * 100) : 0;
    runHistory.unshift({
      score: Math.floor(state.score),
      combo: state.bestCombo,
      accuracy,
      targets: state.hits,
      mode: state.explorerRunId ? "Explorer" : "Route Practice",
      rulesVersion: state.explorerRunId ? EXPLORER_RULES_VERSION : PRACTICE_RULES_VERSION,
      playedAt: new Date().toISOString()
    });
    runHistory.length = Math.min(runHistory.length, 8);
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
      localStorage.setItem("sherwood60-history", JSON.stringify(runHistory));
    } catch {
      return;
    }
  }

  function renderHistory() {
    const historyList = document.getElementById("historyList");
    if (!runHistory.length) {
      historyList.innerHTML = '<div class="history-empty"><strong>NO RUNS YET</strong><span>Complete a run to see it here.</span></div>';
      return;
    }
    historyList.innerHTML = runHistory.map(entry => {
      const date = new Date(entry.playedAt);
      const label = Number.isNaN(date.getTime()) ? "Unknown date" : dateFormat.format(date);
      const mode = ["Explorer", "Practice", "Route Practice"].includes(entry.mode) ? entry.mode : "Classic";
      const currentRules = mode === "Explorer" ? EXPLORER_RULES_VERSION : mode === "Route Practice" ? PRACTICE_RULES_VERSION : RULES_VERSION;
      const rulesLabel = entry.rulesVersion === currentRules ? "" : "<small>Earlier rules</small>";
      return `<div class="history-row"><span class="run-number">${mode}${rulesLabel}</span><span class="history-date">${label}</span><strong class="history-score">${scoreFormat.format(entry.score)}</strong><span class="history-stat">${Number(entry.combo) || 0}×</span><span class="history-stat">${Number(entry.accuracy) || 0}%</span></div>`;
    }).join("");
  }

  function formatScore(value) {
    return scoreFormat.format(Math.max(0, Math.floor(value)));
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.floor(rect.width * ratio);
    const pixelHeight = Math.floor(rect.height * ratio);
    if (canvas.width === pixelWidth && canvas.height === pixelHeight && width === rect.width && height === rect.height) return;
    state.targets.forEach(target => {
      const padding = target.size * 1.3;
      target.x = Math.max(padding, Math.min(rect.width - padding, target.x * rect.width / width));
      target.y = Math.max(padding, Math.min(rect.height - padding, target.y * rect.height / height));
    });
    width = rect.width;
    height = rect.height;
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }

  function startGame(explorerRunId = null, roomName = "") {
    if (!gameReady || state.running || explorerBusy) return;
    ensureAudio();
    state = createState();
    state.explorerRunId = explorerRunId;
    state.roomName = roomName;
    routePrompt.hidden = true;
    ui.bestScore.parentElement.hidden = !explorerRunId;
    state.startedAt = performance.now();
    clearTimeout(toastTimer);
    toast.className = "toast";
    frenzyBanner.classList.remove("show");
    explorerResult.hidden = true;
    explorerStatus.hidden = true;
    state.running = true;
    setRunInterface(true);
    musicBeat = 0;
    pauseScreen.classList.add("hidden");
    comboProgress.hidden = false;
    startScreen.classList.add("hidden");
    roomsScreen.hidden = true;
    resultScreen.classList.add("hidden");
    timerWrap.classList.remove("frenzy");
    selectColor("cyan");
    updateHud();
    lastFrame = performance.now();
    tone(220, .08, "sawtooth", .05);
    tone(440, .12, "sine", .04, .07);
    if (!animationId) animationId = requestAnimationFrame(loop);
  }

  function finishGame() {
    state.running = false;
    setRunInterface(false);
    if (exitDialog.open) exitDialog.close();
    stopMusic();
    state.paused = false;
    pauseScreen.classList.add("hidden");
    comboProgress.hidden = true;
    state.targets = [];
    routePrompt.hidden = true;
    const isBest = Boolean(state.explorerRunId) && state.score > bestScore;
    frenzyBanner.classList.remove("show");
    if (isBest) bestScore = state.score;
    saveHistory();
    ui.bestScore.textContent = formatScore(bestScore);
    ui.finalScore.textContent = formatScore(state.score);
    ui.finalCombo.textContent = `${state.bestCombo}×`;
    ui.finalAccuracy.textContent = `${state.attempts ? Math.round((state.hits / state.attempts) * 100) : 0}%`;
    ui.finalTargets.textContent = state.hits;
    const isExplorer = Boolean(state.explorerRunId);
    ui.finalRank.textContent = "—";
    rankStat.hidden = !isExplorer;
    resultLabel.textContent = isExplorer ? `FUNTICO ROOM · ${state.roomName}` : "PRACTICE SCORE";
    restartButton.textContent = isExplorer ? "BACK TO ROOMS" : "PRACTICE AGAIN";
    leaderboardButton.hidden = !isExplorer;
    leaderboardButton.disabled = isExplorer;
    ui.newBest.classList.toggle("hidden", !isBest);
    resultScreen.classList.remove("hidden");
    ui.finalScore.focus({ preventScroll: true });
    if (state.explorerRunId) void submitExplorer(state.explorerRunId, Math.floor(state.score));
    tone(520, .12, "sine", .05);
    tone(660, .14, "sine", .04, .12);
    tone(880, .22, "sine", .035, .24);
  }

  async function explorerRequest(action, data) {
    const response = await fetch(`/api/explorer/${action}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(explorerSessionKey ? { Authorization: `Bearer ${explorerSessionKey}` } : {})
      },
      body: JSON.stringify(data)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const error = new Error(result?.error || "Explorer is temporarily unavailable.");
      error.fromServer = Boolean(result?.error);
      throw error;
    }
    return result;
  }

  async function playExplorer(room, entryButton) {
    if (!gameReady || state.running || explorerBusy) return;
    ensureAudio();
    explorerBusy = true;
    entryButton.disabled = true;
    roomsBack.disabled = true;
    roomStatus.textContent = "Joining room…";
    let run;
    try {
      run = await explorerRequest("join", { roomId: room.id, method: room.method, fee: room.fee });
      if (!run.runId) throw new Error("Funtico did not confirm entry.");
    } catch (error) {
      roomStatus.textContent = error.message;
    } finally {
      entryButton.disabled = false;
      roomsBack.disabled = false;
      explorerBusy = false;
    }
    if (run?.runId) startGame(run.runId, room.name);
  }

  function openRooms() {
    if (!gameReady || state.running || explorerBusy) return;
    showView("arena");
    startScreen.classList.add("hidden");
    resultScreen.classList.add("hidden");
    competitionScreen.hidden = true;
    roomsScreen.hidden = false;
    roomsTitle.textContent = "Choose a tier";
    roomWallet.hidden = true;
    roomChoices.hidden = false;
    roomChoices.replaceChildren();
    roomStatus.textContent = "";
    roomsTitle.focus();
    void loadRoomCatalog();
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
      const emblem = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const symbol = document.createElementNS("http://www.w3.org/2000/svg", "use");
      emblem.setAttribute("class", "crest tier-crest");
      emblem.setAttribute("aria-hidden", "true");
      symbol.setAttribute("href", `#crest-${card.dataset.tier}`);
      emblem.append(symbol);
      const title = document.createElement("strong");
      title.textContent = tier.name;
      const details = document.createElement("small");
      const fee = fees.length ? Math.min(...fees) : null;
      details.textContent = `${fee === 0 ? "Free" : fee === null ? "—" : `${fees.some(value => value !== fee) ? "From " : ""}${scoreFormat.format(fee)} PLAYR`} · ${rooms.length} ${rooms.length === 1 ? "room" : "rooms"}`;
      const check = roomButton("CHECK ROOMS", () => showTierRooms(catalog, tier, rooms));
      check.disabled = !rooms.length;
      card.append(emblem, title, details, check);
      roomChoices.append(card);
    }
    roomsTitle.focus();
  }

  function showTierRooms(catalog, tier, rooms) {
    roomsTitle.textContent = `${tier.name} rooms`;
    roomStatus.textContent = "Select a room to review entry.";
    roomChoices.replaceChildren(...rooms.map(room => {
      const label = room.capacity ? `${room.name} · ${room.capacity} players` : room.name;
      return roomButton(room.method ? label : `${label} · Unavailable`, () => showRoomEntry(catalog, tier, rooms, room));
    }), roomButton("BACK TO TIERS", () => showRoomTiers(catalog)));
    roomsTitle.focus();
  }

  function showRoomEntry(catalog, tier, rooms, room) {
    roomsTitle.textContent = room.name;
    let label = {
      free: "ENTER FREE ROOM", voucher: "ENTER WITH VOUCHER", prepaid: "USE PREPAID ENTRY",
      token: `ENTER FOR ${scoreFormat.format(room.fee)} PLAYR`
    }[room.method];
    let message = "Your score goes to Funtico.";
    if (!room.method || room.fee === null) {
      label = null;
      message = "This room is not available for entry.";
    } else if (room.method === "prepaid") {
      label = null;
      message = "Prepaid entry is not enabled.";
    } else if (room.method === "token" && !catalog.allowPlayrEntry) {
      label = null;
      message = "PLAYR entry is not enabled.";
    } else if (room.method === "token" && (catalog.playr === null || catalog.playr < room.fee)) {
      label = null;
      message = catalog.playr === null ? "PLAYR balance is unavailable." : "Not enough PLAYR to enter.";
    }
    roomStatus.textContent = message;
    const back = roomButton("BACK TO ROOMS", () => {
      if (!explorerBusy) showTierRooms(catalog, tier, rooms);
    });
    roomChoices.replaceChildren(back);
    if (label) {
      const entry = roomButton(label, () => void playExplorer(room, entry), true);
      roomChoices.prepend(entry);
    }
    roomsTitle.focus();
  }

  async function loadRoomCatalog() {
    const request = ++roomsRequest;
    roomStatus.textContent = "Loading rooms…";
    if (!platformReady) {
      roomStatus.textContent = launchError || "Open Sherwood Rush from Funtico to see available rooms.";
      return;
    }
    try {
      const catalog = await explorerRequest("rooms", {});
      if (request !== roomsRequest) return;
      roomWallet.hidden = catalog.playr === null;
      roomWallet.textContent = `${scoreFormat.format(catalog.playr)} PLAYR`;
      showRoomTiers(catalog);
    } catch (error) {
      if (request !== roomsRequest) return;
      roomStatus.textContent = error.message;
      roomChoices.replaceChildren(roomButton("RETRY", loadRoomCatalog));
    }
  }

  async function openCompetition(kind) {
    if (!gameReady || state.running || explorerBusy) return;
    const request = ++competitionRequest;
    showView("arena");
    startScreen.classList.add("hidden");
    roomsScreen.hidden = true;
    resultScreen.classList.add("hidden");
    competitionScreen.hidden = false;
    competitionTitle.textContent = kind === "tournaments" ? "Tournaments" : "Hall of Fame";
    competitionTitle.focus();
    competitionList.replaceChildren();
    competitionStatus.textContent = "Loading from Funtico…";
    if (!platformReady) {
      competitionStatus.textContent = launchError || "Open Sherwood Rush from Funtico to view this list.";
      return;
    }
    try {
      const { entries } = await explorerRequest(kind, {});
      if (request !== competitionRequest) return;
      competitionStatus.textContent = kind === "tournaments"
        ? entries.length ? "Tournament listing only. Entry is not available in this build." : "No tournaments are listed for this game."
        : entries.length ? "Top 10 · All-time best scores" : "No ranked scores are available yet.";
      for (const entry of entries) {
        const item = document.createElement("li");
        const title = document.createElement("strong");
        const detail = document.createElement("span");
        if (kind === "tournaments") {
          title.textContent = entry.name;
          const start = new Date(entry.start || NaN);
          detail.textContent = Number.isNaN(start.getTime()) ? entry.prize || "" : [dateFormat.format(start), entry.prize].filter(Boolean).join(" · ");
        } else {
          title.textContent = `#${entry.rank} ${entry.name}`;
          detail.textContent = formatScore(entry.score);
        }
        item.append(title, detail);
        competitionList.append(item);
      }
    } catch (error) {
      if (request === competitionRequest) competitionStatus.textContent = error.message;
    }
  }

  async function prepareExplorer() {
    const launchUrl = new URL(location.href);
    const token = launchUrl.searchParams.get("token");
    if (launchUrl.searchParams.has("token")) {
      launchUrl.searchParams.delete("token");
      history.replaceState(null, "", launchUrl);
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
      if (status.needsLaunch) {
        if (!token) {
          explorerStatus.hidden = false;
          explorerStatus.textContent = "Open Sherwood Rush from Funtico to play Explorer.";
          return;
        }
        const { sessionKey } = await explorerRequest("launch", { token });
        if (!sessionKey) throw new Error("Could not start a Funtico session.");
        explorerSessionKey = sessionKey;
      }
      platformReady = true;
    } catch (error) {
      if (token || location.origin === "http://127.0.0.1:4174") {
        if (error.fromServer) launchError = error.message;
        explorerStatus.hidden = false;
        explorerStatus.textContent = launchError
          ? `${launchError} Practice is still available.`
          : "Explorer could not connect. Reopen the game from Funtico, or play Practice.";
      }
    }
  }

  async function submitExplorer(runId, score) {
    explorerBusy = true;
    restartButton.disabled = true;
    explorerResult.hidden = false;
    explorerResult.textContent = "Submitting your score to Funtico…";
    try {
      const result = await explorerRequest("finish", { runId, score });
      showExplorerRank(result);
    } catch (error) {
      explorerResult.textContent = error.message;
    } finally {
      explorerBusy = false;
      restartButton.disabled = false;
    }
  }

  function showExplorerRank(result) {
    if (!result.ranking) {
      leaderboardButton.disabled = false;
      explorerResult.textContent = "Score submitted. Room rankings are unavailable right now.";
      return;
    }
    leaderboardButton.disabled = result.ranking === "ready" || result.ranking === "closed";
    if (result.ranking !== "unavailable") {
      ui.finalRank.textContent = result.rank ? `#${result.rank}` : "—";
    }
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

  async function checkLeaderboard() {
    if (!state.explorerRunId) return;
    if (leaderboardButton.disabled || explorerBusy) return;
    explorerBusy = true;
    leaderboardButton.disabled = true;
    explorerResult.textContent = "Checking your room rank…";
    try {
      showExplorerRank(await explorerRequest("rank", { runId: state.explorerRunId }));
    } catch (error) {
      explorerResult.textContent = error.message;
      leaderboardButton.disabled = false;
    } finally {
      explorerBusy = false;
    }
  }

  function loop(now) {
    const delta = Math.min((now - lastFrame) / 1000, .05);
    lastFrame = now;
    if (state.running && !state.paused) update(delta);
    draw();
    animationId = state.running && !state.paused ? requestAnimationFrame(loop) : null;
  }

  function pausePractice() {
    if (!state.running || state.paused || state.explorerRunId) return;
    state.paused = true;
    runControls.inert = true;
    runTip.hidden = true;
    stopMusic();
    pauseScreen.classList.remove("hidden");
    resumeButton.focus({ preventScroll: true });
  }

  function resumePractice() {
    if (!state.paused) return;
    state.paused = false;
    runControls.inert = false;
    pauseScreen.classList.add("hidden");
    lastFrame = performance.now();
    ensureAudio();
    if (!animationId) animationId = requestAnimationFrame(loop);
  }

  function update(delta) {
    const previousElapsed = state.elapsed;
    state.elapsed = state.explorerRunId ? (performance.now() - state.startedAt) / 1000 : state.elapsed + delta;
    state.timeLeft = Math.max(0, RUN_TIME - state.elapsed);
    if (state.timeLeft <= 0) {
      finishGame();
      updateHud();
      return;
    }

    if (!state.frenzyStarted && state.timeLeft <= 10) {
      state.frenzyStarted = true;
      frenzyBanner.classList.add("show");
      timerWrap.classList.add("frenzy");
      stopMusic();
      musicBeat = 0;
      tone(147, .2, "triangle", .075, 0, 98);
      tone(294, .12, "triangle", .055, .08, 294);
      tone(440, .14, "triangle", .06, .18, 440);
      tone(587, .32, "triangle", .065, .29, 587);
    }
    updateMusic();

    state.spawnTimer -= delta;
    const frenzy = state.timeLeft <= 10;
    const spawnDelay = frenzy ? .28 : Math.max(.45, .82 - state.elapsed * .0045);
    if (state.spawnTimer <= 0) {
      spawnTarget();
      state.spawnTimer = spawnDelay * (.8 + Math.random() * .35);
    }

    state.powerSpawnTimer -= delta;
    if (state.powerSpawnTimer <= 0) {
      spawnPowerup();
      state.powerSpawnTimer = 11 + Math.random() * 5;
    }

    state.targets.forEach(target => {
      target.life -= target.routeOrder ? state.elapsed - previousElapsed : delta;
      target.rotation += delta * target.spin;
      target.pulse += delta * 5;
    });

    if (state.routeStep > 0 && state.routeStep < ROUTE_FINISH && state.targets.some(target => target.routeOrder && target.life <= 0)) {
      if (state.trapRouteActive) showToast("ROUTE CLOSED // COMBO SAFE");
      failRoute();
    }
    if (state.trapRouteActive && !state.trapWarningPlayed && state.targets.some(target => target.routeOrder && target.life <= 1)) {
      state.trapWarningPlayed = true;
      tone(392, .075, "triangle", .04, 0, 392);
      tone(392, .075, "triangle", .04, .17, 392);
    }
    state.targets = state.targets.filter(target => target.life > 0);
    if (state.routeStep === 0 && state.elapsed >= ROUTE_START) spawnRoute();
    if (!state.explorerRunId && !state.trapRouteStarted && state.routeStep === ROUTE_FINISH && state.elapsed >= TRAP_ROUTE_START) {
      spawnTrapRoute();
    }

    state.particles.forEach(particle => {
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.vy += 60 * delta;
      particle.life -= delta;
    });
    state.particles = state.particles.filter(particle => particle.life > 0);
    state.impacts = state.impacts.filter(impact => state.elapsed - impact.at < .65);
    state.shake = Math.max(0, state.shake - delta * 20);

    updateHud();
  }

  function nextTargetColor() {
    if (state.colorBag.length === 0) {
      state.colorBag = [...COLOR_KEYS];
      for (let index = state.colorBag.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [state.colorBag[index], state.colorBag[swapIndex]] = [state.colorBag[swapIndex], state.colorBag[index]];
      }
    }
    return state.colorBag.pop();
  }

  function spawnTarget(forceOrdinary = false) {
    const margin = 48;
    const isHazard = !forceOrdinary && state.elapsed > 8 && Math.random() < (state.timeLeft <= 10 ? .17 : .11);
    const size = isHazard ? 27 : 23 + Math.random() * 14;
    const life = isHazard ? 2.7 : Math.max(1.25, 2.4 - state.elapsed * .012);
    const grace = !isHazard && !state.explorerRunId ? PRACTICE_TARGET_GRACE : 0;
    const target = {
      type: isHazard ? "hazard" : "target",
      color: isHazard ? null : nextTargetColor(),
      x: margin + Math.random() * Math.max(1, width - margin * 2),
      y: margin + Math.random() * Math.max(1, height - margin * 2),
      size,
      life: life + grace,
      maxLife: life + grace,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - .5) * 2.2,
      pulse: Math.random() * Math.PI
    };
    if (state.routeStep > 0 && state.routeStep < ROUTE_FINISH) {
      target.y = Math.min(target.y, height * .34);
    }
    state.targets.push(target);
    return target;
  }

  function spawnRoute() {
    // Give the player one short-lived target that competes with starting the route.
    const nearby = state.targets.findLast(target => target.type === "target") ?? spawnTarget(true);
    nearby.x = width * .5;
    nearby.y = height * .39;
    nearby.life = Math.min(nearby.life, 1.25);
    const color = COLOR_KEYS[(COLOR_KEYS.indexOf(nearby.color) + 1) % COLOR_KEYS.length];
    openRoute("ROUTE OPEN", ROUTE_DURATION);
    for (let order = 1; order < ROUTE_FINISH; order += 1) {
      state.targets.push({
        type: "target", color, routeOrder: order,
        x: width * (.22 + (order - 1) * .28), y: height * .68,
        size: 25, life: ROUTE_DURATION, maxLife: ROUTE_DURATION,
        rotation: 0, spin: 0, pulse: 0
      });
    }
  }

  function spawnTrapRoute() {
    state.trapRouteStarted = true;
    state.trapRouteActive = true;
    openRoute("1 → 3 → 2", TRAP_ROUTE_DURATION);
    const decoySlot = Math.random() < .5 ? 1 : 2;
    [1, 3, 3, 2].forEach((routeGlyph, slot) => {
      const decoy = slot === decoySlot;
      state.targets.push({
        type: "target", color: state.activeColor, routeGlyph, decoy,
        routeOrder: decoy ? 0 : slot === 0 ? 1 : slot === 3 ? 3 : 2,
        x: width * (.17 + slot * .22), y: height * .6,
        size: 24, life: TRAP_ROUTE_DURATION, maxLife: TRAP_ROUTE_DURATION,
        rotation: 0, spin: 0, pulse: 0
      });
    });
  }

  function openRoute(title, duration) {
    state.routeStep = 1;
    state.routeMarks = [];
    state.routeFlash = 0;
    routeTitle.textContent = title;
    trapRouteHint.hidden = !state.trapRouteActive;
    routeProgress.textContent = "0/3";
    routeTimer.max = duration;
    routeTimer.value = duration;
    routePrompt.hidden = false;
    tone(392, .11, "triangle", .045);
    tone(523, .15, "triangle", .045, .08);
  }

  function clearTrapRoute() {
    if (!state.trapRouteActive) return;
    state.targets = state.targets.filter(target => !target.routeGlyph);
    state.trapRouteActive = false;
  }

  function failRoute() {
    state.routeStep = ROUTE_FINISH;
    state.routeMarks = [];
    routePrompt.hidden = true;
    clearTrapRoute();
    state.targets.forEach(target => { if (target.routeOrder) delete target.routeOrder; });
  }

  function spawnPowerup() {
    const type = Math.random() > .5 ? "overdrive" : "shield";
    state.targets.push({
      type,
      color: type === "overdrive" ? "amber" : "lime",
      x: 60 + Math.random() * Math.max(1, width - 120),
      y: 60 + Math.random() * Math.max(1, height - 120),
      size: 25,
      life: 5,
      maxLife: 5,
      rotation: 0,
      spin: 1.4,
      pulse: 0
    });
    showToast(type === "overdrive" ? "OVERDRIVE DETECTED" : "SHIELD DETECTED", "good");
  }

  function handlePointer(event) {
    if (!state.running || state.paused) return;
    if (state.explorerRunId && performance.now() - state.startedAt >= RUN_TIME * 1000) {
      state.timeLeft = 0;
      finishGame();
      updateHud();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (width / rect.width);
    const y = (event.clientY - rect.top) * (height / rect.height);
    let selected = null;
    let nearestDistance = Infinity;
    for (let index = state.targets.length - 1; index >= 0; index -= 1) {
      const target = state.targets[index];
      const distance = Math.hypot(x - target.x, y - target.y);
      if (distance <= target.size * 1.3 && distance < nearestDistance) {
        selected = { target, index };
        nearestDistance = distance;
      }
    }
    if (!selected) {
      state.attempts += 1;
      applyPenalty(100, "MISS // −100", Boolean(state.explorerRunId));
      return;
    }

    const { target, index } = selected;
    state.targets.splice(index, 1);

    if (target.decoy) {
      failRoute();
      showToast("DECOY HIT // COMBO SAFE", "bad");
      tone(196, .16, "triangle", .06);
      return;
    }

    if (target.type === "hazard") {
      state.attempts += 1;
      if (state.shield > 0) {
        state.shield -= 1;
        burst(target.x, target.y, COLORS.lime, 18);
        showToast("SHIELD ABSORBED IMPACT", "good");
        tone(330, .12, "square", .035);
      } else {
        applyPenalty(750, "HAZARD // −750");
        state.shake = 9;
        burst(target.x, target.y, "#ff315c", 22);
      }
      return;
    }

    if (target.type === "overdrive" || target.type === "shield") {
      collectPowerup(target);
      return;
    }

    state.attempts += 1;
    if (target.routeGlyph || target.color === state.activeColor) {
      const previousMultiplier = getMultiplier();
      state.hits += 1;
      state.combo += 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const multiplier = getMultiplier();
      const overdrive = state.elapsed < state.overdriveUntil ? 2 : 1;
      const frenzy = state.timeLeft <= 10 ? 2 : 1;
      const points = Math.round((100 + (target.life / target.maxLife) * 100) * multiplier * overdrive * frenzy);
      state.score += points;
      const upgraded = multiplier > previousMultiplier;
      const hitColor = target.routeGlyph ? "#e4bf7b" : COLORS[target.color];
      state.impacts.push({ x: target.x / width, y: target.y / height, at: state.elapsed, color: hitColor, points, upgraded });
      playImpact();
      if (upgraded) {
        state.comboFlash = state.elapsed + .62;
        tone(523, .1, "triangle", .05, .035, 523);
        tone(784, .17, "triangle", .05, .12, 784);
      }
      burst(target.x, target.y, hitColor, 14);
      if (target.routeOrder === state.routeStep && state.routeStep > 0) {
        if (!state.trapRouteActive) state.routeMarks.push({ x: target.x / width, y: target.y / height });
        state.routeStep += 1;
        routeProgress.textContent = `${state.routeStep - 1}/3`;
        tone(440 + target.routeOrder * 150, .09, "sine", .045);
        if (state.routeStep === ROUTE_FINISH) {
          state.score += ROUTE_BONUS;
          if (state.routeMarks.length) state.routeFlash = state.elapsed + .55;
          routePrompt.hidden = true;
          clearTrapRoute();
          showToast(`ROUTE COMPLETE // +${ROUTE_BONUS} BONUS`, "good");
          if (!reducedMotion.matches) burst(target.x, target.y, "#ffffff", 16);
          tone(1047, .22, "triangle", .065, .09);
          tone(1319, .28, "triangle", .045, .16);
        }
      } else {
        if (target.routeGlyph) {
          const expected = ["1", "3", "2"][state.routeStep - 1];
          showToast(`ROUTE LOST // NEEDED ${expected} NEXT`, "bad");
          failRoute();
        } else {
          if (target.routeOrder) failRoute();
          if (upgraded) showToast(`COMBO UPGRADE // ×${multiplier}`, "good");
        }
      }
    } else {
      if (target.routeOrder) failRoute();
      applyPenalty(150, "COLOR MISMATCH // −150");
      burst(target.x, target.y, "#ff315c", 14);
    }
  }

  function collectPowerup(target) {
    if (target.type === "overdrive") {
      state.overdriveUntil = state.elapsed + 7;
      showToast("OVERDRIVE // 2× SCORE", "good");
      tone(220, .21, "triangle", .065, 0, 660);
      tone(880, .19, "sine", .04, .16, 880);
    } else {
      state.shield = Math.min(2, state.shield + 1);
      showToast("SHIELD // IMPACT BLOCKED", "good");
      tone(659, .25, "sine", .06, 0, 659);
      tone(330, .28, "triangle", .045, .08, 330);
    }
    burst(target.x, target.y, COLORS[target.color], 24);
    updateHud();
  }

  function applyPenalty(points, message, resetCombo = true) {
    state.score = Math.max(0, state.score - points);
    if (resetCombo) state.combo = 0;
    state.shake = 5;
    showToast(message, "bad");
    tone(95, .13, "sawtooth", .045);
  }

  function getMultiplier() {
    if (state.combo >= 30) return 5;
    if (state.combo >= 20) return 4;
    if (state.combo >= 12) return 3;
    if (state.combo >= 5) return 2;
    return 1;
  }

  function selectColor(color) {
    state.activeColor = color;
    colorButtons.forEach(button => {
      const active = button.dataset.color === color;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (state.running) tone(260 + COLOR_KEYS.indexOf(color) * 70, .04, "square", .018);
  }

  function updateHud() {
    ui.combo.closest(".combo-block").classList.toggle("combo-upgraded", state.running && state.elapsed < state.comboFlash);
    runTip.hidden = !state.running || state.paused || state.hits > 0 || state.elapsed >= 8;
    if (!routePrompt.hidden) {
      const activeRoute = state.targets.find(target => target.routeOrder === state.routeStep);
      routeTimer.value = activeRoute ? Math.max(0, activeRoute.life) : 0;
    }
    ui.score.textContent = formatScore(state.score);
    ui.timer.textContent = Math.ceil(state.timeLeft).toString().padStart(2, "0");
    ui.combo.textContent = state.combo;
    ui.multiplier.textContent = `×${getMultiplier()}`;
    const milestones = [0, 5, 12, 20, 30];
    const multiplier = getMultiplier();
    const goal = milestones[multiplier] || 30;
    const floor = milestones[multiplier - 1];
    comboMeter.max = goal - floor || 1;
    comboMeter.value = multiplier === 5 ? comboMeter.max : state.combo - floor;
    comboHint.textContent = multiplier === 5
      ? "×5 MAX MULTIPLIER"
      : `${goal - state.combo} ${goal - state.combo === 1 ? "hit" : "hits"} to ×${multiplier + 1}`;
    timerProgress.style.strokeDasharray = CIRCUMFERENCE;
    timerProgress.style.strokeDashoffset = CIRCUMFERENCE * (1 - state.timeLeft / RUN_TIME);
    const powerParts = [];
    if (state.elapsed < state.overdriveUntil) powerParts.push(`OVERDRIVE ${Math.ceil(state.overdriveUntil - state.elapsed)}s`);
    if (state.shield > 0) powerParts.push(`SHIELD ×${state.shield}`);
    const drop = state.running && state.targets.find(target => target.type === "overdrive" || target.type === "shield");
    const active = state.running && powerParts.length > 0;
    ui.powerStatus.classList.toggle("active", active);
    ui.powerStatus.classList.toggle("available", Boolean(drop));
    const powerType = drop ? drop.type : state.running && state.elapsed < state.overdriveUntil ? "overdrive" : active ? "shield" : "idle";
    if (ui.powerStatus.dataset.power !== powerType) {
      ui.powerStatus.dataset.power = powerType;
      powerIcon.setAttribute("href", `#crest-${powerType === "overdrive" ? "bolt" : powerType === "shield" ? "shield" : "gem"}`);
    }
    ui.powerStatus.querySelector("strong").textContent = drop
      ? `TAP ${drop.type.toUpperCase()}`
      : active
        ? powerParts.join(" / ")
        : state.running && state.powerSpawnTimer < state.timeLeft
          ? `NEXT IN ${Math.ceil(state.powerSpawnTimer)}s`
          : "—";
  }

  function draw() {
    context.save();
    context.clearRect(0, 0, width, height);
    if (state.shake > 0 && !reducedMotion.matches) context.translate((Math.random() - .5) * state.shake, (Math.random() - .5) * state.shake);
    drawBackground();
    drawRoute();
    state.targets.forEach(drawTarget);
    state.particles.forEach(drawParticle);
    if (state.running) state.impacts.forEach(drawImpact);
    context.restore();
  }

  function drawRoute() {
    const closing = state.elapsed < state.routeFlash;
    if (!state.running || state.trapRouteActive || (routePrompt.hidden && !closing)) return;
    const marks = state.routeMarks.map(mark => ({ x: mark.x * width, y: mark.y * height, done: true }));
    const nodes = closing ? marks : [...marks, ...state.targets.filter(target => target.routeOrder)];
    context.save();
    if (closing) context.globalAlpha = Math.min(1, (state.routeFlash - state.elapsed) / .35);
    for (let index = 1; index < nodes.length; index += 1) {
      const previous = nodes[index - 1];
      const next = nodes[index];
      const distance = Math.hypot(next.x - previous.x, next.y - previous.y);
      const start = previous.done ? 8 : previous.size * 1.4;
      const end = next.done ? 8 : next.size * 1.4;
      if (distance <= start + end) continue;
      const directionX = (next.x - previous.x) / distance;
      const directionY = (next.y - previous.y) / distance;
      context.setLineDash(previous.done ? [] : [3, 6]);
      context.strokeStyle = previous.done ? "#e4bf7b" : "rgba(255,255,255,.38)";
      context.lineWidth = previous.done ? 2 : 1;
      context.beginPath();
      context.moveTo(previous.x + directionX * start, previous.y + directionY * start);
      context.lineTo(next.x - directionX * end, next.y - directionY * end);
      context.stroke();
    }
    context.fillStyle = "#e4bf7b";
    for (const mark of marks) {
      context.beginPath();
      context.arc(mark.x, mark.y, 3, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function drawImpact(impact) {
    const age = state.elapsed - impact.at;
    const motion = !reducedMotion.matches;
    const x = impact.x * width;
    const y = impact.y * height;
    context.save();
    if (motion && age < .24) {
      context.globalAlpha = (1 - age / .24) * .75;
      context.lineWidth = impact.upgraded ? 2.5 : 1.5;
      context.strokeStyle = impact.upgraded ? "#e4bf7b" : impact.color;
      context.beginPath();
      context.arc(x, y, 20 + age * (impact.upgraded ? 152 : 102), 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = Math.min(1, (.65 - age) / .2);
    context.font = `700 ${impact.upgraded ? 17 : 14}px system-ui`;
    context.textAlign = "center";
    context.lineWidth = 3;
    context.strokeStyle = "#0d1710";
    context.fillStyle = impact.upgraded ? "#ffdc96" : "#fff7e6";
    const label = `+${impact.points}`;
    const labelY = Math.max(18, y - 28 - (motion ? age * 27 : 0));
    const labelX = Math.max(30, Math.min(width - 30, x));
    context.strokeText(label, labelX, labelY);
    context.fillText(label, labelX, labelY);
    context.restore();
  }

  function drawBackground() {
    const gradient = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * .65);
    gradient.addColorStop(0, "rgba(5,14,11,.89)");
    gradient.addColorStop(1, state.timeLeft <= 10 ? "rgba(121,49,24,.52)" : "rgba(5,14,11,.25)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  }

  function drawTarget(target) {
    const minAlpha = target.type === "target" ? .55 : 0;
    const alpha = Math.max(minAlpha, Math.min(1, target.life * 2));
    const color = target.type === "hazard" ? "#ff315c" : target.routeGlyph ? "#e4bf7b" : COLORS[target.color];
    const pulse = 1 + Math.sin(target.pulse) * .07;
    context.save();
    context.translate(target.x, target.y);
    context.rotate(target.rotation);
    context.scale(pulse, pulse);
    context.globalAlpha = alpha;
    context.shadowColor = color;
    context.shadowBlur = target.type === "hazard" ? 12 : 20;
    context.strokeStyle = color;
    context.fillStyle = `${color}22`;
    context.lineWidth = 2;

    if (target.type === "hazard") {
      polygon(8, target.size, Math.PI / 8);
      context.fill(); context.stroke();
      context.rotate(-target.rotation * 2);
      context.beginPath();
      context.moveTo(-target.size * .45, -target.size * .45);
      context.lineTo(target.size * .45, target.size * .45);
      context.moveTo(target.size * .45, -target.size * .45);
      context.lineTo(-target.size * .45, target.size * .45);
      context.stroke();
    } else if (target.type === "overdrive" || target.type === "shield") {
      polygon(6, target.size, Math.PI / 6);
      context.fill(); context.stroke();
      context.rotate(-target.rotation);
      context.shadowBlur = 0;
      context.fillStyle = color;
      context.font = `700 ${target.size * .8}px Chakra Petch`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(target.type === "overdrive" ? "×2" : "+", 0, 1);
    } else {
      context.fillStyle = "#14241c";
      polygon(6, target.size, Math.PI / 6);
      context.fill(); context.stroke();
      context.shadowBlur = 0;
      context.fillStyle = `${color}41`;
      polygon(4, target.size * .73, 0);
      context.fill();
      context.strokeStyle = `${color}8a`;
      context.stroke();
      context.rotate(-target.rotation);
      context.fillStyle = "#f5f5df";
      context.font = `700 ${target.size * .92}px system-ui`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(String(target.routeGlyph || COLOR_KEYS.indexOf(target.color) + 1), 0, 1);
      if (target.routeGlyph) {
        context.shadowBlur = 0;
        context.strokeStyle = "#fff";
        context.lineWidth = 1.5;
        context.beginPath();
        if (target.decoy) {
          context.moveTo(target.size * .45, -target.size * .8);
          context.lineTo(target.size * .27, -target.size * .5);
          context.lineTo(target.size * .62, -target.size * .4);
          context.lineTo(target.size * .45, -target.size * .08);
        } else {
          context.arc(0, 0, target.size * 1.42, -Math.PI * .78, -Math.PI * .22);
        }
        context.stroke();
      } else if (target.routeOrder) {
        context.globalAlpha = 1;
        context.shadowBlur = 0;
        context.fillStyle = "#fff";
        if (target.routeOrder === state.routeStep) {
          context.strokeStyle = "#fff";
          context.lineWidth = 1.5;
          context.beginPath();
          context.arc(0, 0, target.size * 1.42, 0, Math.PI * 2);
          context.stroke();
        }
        for (let dot = 0; dot < target.routeOrder; dot += 1) {
          context.beginPath();
          context.arc((dot - (target.routeOrder - 1) / 2) * 8, -target.size - 9, target.routeOrder === state.routeStep ? 3.4 : 2.6, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
    context.globalAlpha = alpha * .5;
    context.shadowBlur = 0;
    context.strokeStyle = color;
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(0, 0, target.size * 1.25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (target.life / target.maxLife));
    context.stroke();
    context.restore();
  }

  function polygon(sides, radius, rotation) {
    context.beginPath();
    for (let index = 0; index < sides; index += 1) {
      const angle = rotation + index * Math.PI * 2 / sides;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.closePath();
  }

  function burst(x, y, color, count) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 45 + Math.random() * 130;
      state.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .35 + Math.random() * .45, maxLife: .8, color, size: 1 + Math.random() * 3 });
    }
  }

  function drawParticle(particle) {
    context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    context.fillStyle = particle.color;
    context.shadowColor = particle.color;
    context.shadowBlur = 7;
    context.beginPath();
    context.moveTo(particle.x, particle.y);
    context.lineTo(particle.x - particle.vx * .022 + particle.size, particle.y - particle.vy * .022);
    context.lineTo(particle.x - particle.size, particle.y + particle.size);
    context.closePath();
    context.fill();
    context.globalAlpha = 1;
    context.shadowBlur = 0;
  }

  function showToast(message, type = "") {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.className = `toast show ${type}`;
    toastTimer = setTimeout(() => { toast.className = "toast"; }, 750);
  }

  function ensureAudio() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!soundEnabled || !Audio) return;
    if (!audioContext) {
      audioContext = new Audio();
      audioOutput = audioContext.createGain();
      audioOutput.connect(audioContext.destination);
    }
    if (audioContext.state === "suspended") void audioContext.resume().catch(() => {});
  }

  function stopMusic() {
    if (!musicOutput) return;
    const output = musicOutput;
    const now = audioContext.currentTime;
    output.gain.cancelScheduledValues(now);
    output.gain.setTargetAtTime(0, now, .012);
    setTimeout(() => output.disconnect(), 100);
    musicOutput = null;
  }

  function updateMusic() {
    if (!soundEnabled || document.hidden || audioContext?.state !== "running") return;
    const now = audioContext.currentTime;
    if (!musicOutput) {
      musicOutput = audioContext.createGain();
      musicOutput.gain.setValueAtTime(0, now);
      musicOutput.gain.linearRampToValueAtTime(1, now + .09);
      musicOutput.connect(audioOutput);
      nextMusicBeat = now + (state.frenzyStarted && musicBeat === 0 ? .42 : .06);
    }
    if (nextMusicBeat < now) nextMusicBeat = now + .02;
    if (nextMusicBeat > now + .075) return;

    const step = musicBeat % 8;
    const root = [55, 43.65, 65.41, 49][Math.floor(musicBeat / 8) % 4];
    const frenzy = state.frenzyStarted;
    const delay = nextMusicBeat - now;
    if (step === 0 || step === 4 || (frenzy && (step === 2 || step === 6))) {
      tone(root * (step === 4 ? 1.5 : 1), .23, "sine", .045, delay, root * (step === 4 ? 1.5 : 1), musicOutput);
    }
    if (step === 1 || step === 5 || (frenzy && step % 2 === 1)) {
      const pitch = root * (step < 4 ? 4 : 6);
      tone(pitch, .18, "triangle", .012, delay, pitch, musicOutput);
    }
    musicBeat += 1;
    nextMusicBeat += frenzy ? .18 : .30;
  }

  function playImpact() {
    ensureAudio();
    if (!soundEnabled || !audioContext) return;
    if (!impactNoise) {
      const sampleRate = audioContext.sampleRate;
      impactNoise = audioContext.createBuffer(1, Math.ceil(sampleRate * .048), sampleRate);
      const samples = impactNoise.getChannelData(0);
      let seed = 173;
      for (let index = 0; index < samples.length; index += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        samples[index] = (seed / 2147483648 - 1) * (1 - index / samples.length) ** 3;
      }
    }
    const source = audioContext.createBufferSource();
    const filter = audioContext.createBiquadFilter();
    const gain = audioContext.createGain();
    source.buffer = impactNoise;
    filter.type = "bandpass";
    filter.frequency.value = 1550;
    gain.gain.value = .13;
    source.connect(filter).connect(gain).connect(audioOutput);
    source.start();
    tone(185, .085, "triangle", .085, 0, 93);
  }

  function tone(frequency, duration, type, volume, delay = 0, endFrequency = Math.max(40, frequency * .82), output = null) {
    if (!soundEnabled) return;
    ensureAudio();
    if (!audioContext) return;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const start = audioContext.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(gain).connect(output || audioOutput);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  function showView(view) {
    const isArena = view === "arena";
    if (!isArena && (explorerBusy || state.running)) return;
    gameView.classList.toggle("hidden", !isArena);
    historyView.classList.toggle("hidden", isArena);
    if (view === "history") {
      renderHistory();
      document.getElementById("historyBackButton").focus();
    }
    if (isArena) requestAnimationFrame(resizeCanvas);
  }

  function setRunInterface(running) {
    runHud.hidden = !running;
    runControls.hidden = !running;
    runControls.inert = !running;
    exitRunButton.hidden = !running;
    if (!running) runTip.hidden = true;
  }

  function goToLobby() {
    if (state.running || explorerBusy) return;
    roomsRequest += 1;
    competitionRequest += 1;
    state = createState();
    stopMusic();
    setRunInterface(false);
    routePrompt.hidden = true;
    timerWrap.classList.remove("frenzy");
    frenzyBanner.classList.remove("show");
    comboProgress.hidden = true;
    pauseScreen.classList.add("hidden");
    resultScreen.classList.add("hidden");
    roomsScreen.hidden = true;
    competitionScreen.hidden = true;
    startScreen.classList.remove("hidden");
    showView("arena");
    updateHud();
    draw();
    document.getElementById("startButton").focus();
  }

  function openExit() {
    if (!state.running || exitDialog.open) return;
    const isExplorer = Boolean(state.explorerRunId);
    exitPausedPractice = !isExplorer && !state.paused;
    if (exitPausedPractice) pausePractice();
    document.getElementById("confirmPracticeExit").hidden = isExplorer;
    document.getElementById("confirmExplorerExit").hidden = !isExplorer;
    document.getElementById("exitMessage").textContent = isExplorer
      ? "The room timer keeps running. Leaving ends play in this tab without submitting a score; the room entry may stay open on Funtico."
      : "This practice run will not be saved.";
    exitDialog.returnValue = "stay";
    exitDialog.showModal();
  }

  function selectTutorialColor(button) {
    if (tutorialTarget.disabled) return;
    tutorialColor = button.dataset.demo;
    tutorialColors.forEach(option => {
      option.classList.toggle("active", option === button);
      option.setAttribute("aria-pressed", String(option === button));
    });
    tutorialStep.textContent = tutorialColor === "2" ? "2. Hit the matching target." : "Pick color 2 to match the target.";
  }

  function openTutorial() {
    if (state.running || explorerBusy || helpDialog.open) return;
    tutorialColor = undefined;
    tutorialTarget.disabled = false;
    tutorialStep.textContent = "1. Pick color 2.";
    tutorialScore.textContent = "0 pts · 0 combo";
    tutorialColors.forEach(button => {
      button.classList.remove("active");
      button.setAttribute("aria-pressed", "false");
    });
    helpDialog.showModal();
  }

  document.getElementById("startButton").addEventListener("click", () => startGame());
  restartButton.addEventListener("click", () => {
    if (state.explorerRunId) openRooms();
    else startGame();
  });
  explorerButton.addEventListener("click", openRooms);
  document.getElementById("tournamentsButton").addEventListener("click", () => void openCompetition("tournaments"));
  document.getElementById("hallButton").addEventListener("click", () => void openCompetition("hall"));
  document.getElementById("competitionBack").addEventListener("click", goToLobby);
  roomsBack.addEventListener("click", goToLobby);
  exitRunButton.addEventListener("click", openExit);
  document.getElementById("pauseExitButton").addEventListener("click", openExit);
  document.getElementById("resultLobbyButton").addEventListener("click", goToLobby);
  exitDialog.addEventListener("close", () => {
    if (!state.running) return;
    if (exitDialog.returnValue === "leave" && !state.explorerRunId) {
      state.running = false;
      goToLobby();
    } else if (exitPausedPractice) {
      resumePractice();
    }
  });
  leaderboardButton.addEventListener("click", checkLeaderboard);
  document.getElementById("viewHistoryButton").addEventListener("click", () => showView("history"));
  historyTab.addEventListener("click", () => showView("history"));
  document.getElementById("historyBackButton").addEventListener("click", goToLobby);
  document.getElementById("brandButton").addEventListener("click", goToLobby);
  document.getElementById("tutorialButton").addEventListener("click", openTutorial);
  tutorialColors.forEach(button => button.addEventListener("click", () => selectTutorialColor(button)));
  tutorialTarget.addEventListener("click", () => {
    if (tutorialColor !== "2") {
      tutorialStep.textContent = "Pick color 2 first, then hit the target.";
      return;
    }
    tutorialTarget.disabled = true;
    tutorialScore.textContent = "+200 pts · 1 combo";
    tutorialStep.textContent = "Matched! Keep matching to build your combo.";
    playImpact();
  });
  fullscreenButton.hidden = !document.fullscreenEnabled || !document.documentElement.requestFullscreen;
  fullscreenButton.addEventListener("click", async () => {
    fullscreenButton.disabled = true;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      showToast("Fullscreen is unavailable in this view.", "bad");
    } finally {
      fullscreenButton.disabled = false;
    }
  });
  document.addEventListener("fullscreenchange", () => {
    const label = document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen";
    fullscreenButton.setAttribute("aria-label", label);
    fullscreenButton.title = label;
    resizeCanvas();
  });
  resumeButton.addEventListener("click", resumePractice);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopMusic();
      pausePractice();
    }
  });
  soundButton.addEventListener("click", event => {
    soundEnabled = !soundEnabled;
    if (!soundEnabled) stopMusic();
    if (audioOutput) audioOutput.gain.setValueAtTime(soundEnabled ? 1 : 0, audioContext.currentTime);
    event.currentTarget.classList.toggle("muted", !soundEnabled);
    event.currentTarget.setAttribute("aria-pressed", String(soundEnabled));
    try {
      localStorage.setItem("sherwood-rush-sound", soundEnabled ? "on" : "off");
    } catch {
      // Sound remains available when browser storage is blocked.
    }
    if (soundEnabled) tone(440, .08, "sine", .035);
  });
  colorButtons.forEach(button => button.addEventListener("click", () => selectColor(button.dataset.color)));
  canvas.addEventListener("pointerdown", handlePointer);
  window.addEventListener("resize", resizeCanvas);
  const arenaResizeObserver = new ResizeObserver(resizeCanvas);
  arenaResizeObserver.observe(document.getElementById("gameFrame"));
  window.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tutorialButton = tutorialColors.find(button => button.dataset.demo === event.key);
    if (helpDialog.open && tutorialButton) selectTutorialColor(tutorialButton);
    if (exitDialog.open) return;
    if (state.running && event.key === "Escape" && !document.fullscreenElement) {
      openExit();
      return;
    }
    if (!gameReady || gameView.classList.contains("hidden") || helpDialog.open || state.paused || explorerBusy || event.ctrlKey || event.metaKey || event.altKey) return;
    if (state.running && ["1", "2", "3", "4"].includes(event.key)) selectColor(COLOR_KEYS[Number(event.key) - 1]);
    if (event.repeat || state.running) return;
    if (event.code === "Space" && event.target === document.body && !startScreen.classList.contains("hidden")) {
      event.preventDefault();
      startGame();
    } else if (event.key.toLowerCase() === "r" && !resultScreen.classList.contains("hidden")) {
      event.preventDefault();
      restartButton.click();
    }
  });

  reloadButton.addEventListener("click", () => location.reload());

  async function initializeGame() {
    const loadingStartedAt = performance.now();
    try {
      loadProgress();
      loadingProgress.value = 40;
      loadingStatus.textContent = "Preparing fonts and controls…";
      await new Promise(resolve => {
        const fontTimeout = setTimeout(resolve, 2500);
        document.fonts.ready.then(() => {
          clearTimeout(fontTimeout);
          resolve();
        }, () => {
          clearTimeout(fontTimeout);
          resolve();
        });
      });
      soundButton.classList.toggle("muted", !soundEnabled);
      soundButton.setAttribute("aria-pressed", String(soundEnabled));
      ui.bestScore.textContent = formatScore(bestScore);
      resizeCanvas();
      updateHud();
      draw();
      loadingProgress.value = 90;
      loadingStatus.textContent = "Almost ready…";
      await new Promise(resolve => setTimeout(resolve, Math.max(0, 1800 - (performance.now() - loadingStartedAt))));
      loadingProgress.value = 100;
      loadingStatus.textContent = "Ready to play";
      await new Promise(requestAnimationFrame);
      gameReady = true;
      appShell.inert = false;
      document.body.classList.remove("booting");
      loadingScreen.hidden = true;
      void prepareExplorer();
    } catch {
      loadingStatus.textContent = "The game could not start. Please try again.";
      reloadButton.hidden = false;
    }
  }

  void initializeGame();
})();
