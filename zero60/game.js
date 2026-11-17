(() => {
  "use strict";

  const COLORS = {
    cyan: "#00f6ff",
    magenta: "#ff2bd6",
    lime: "#9cff00",
    amber: "#ffb800"
  };
  const COLOR_KEYS = Object.keys(COLORS);
  const RUN_TIME = 60;
  const CIRCUMFERENCE = 2 * Math.PI * 33;

  const canvas = document.getElementById("gameCanvas");
  const context = canvas.getContext("2d");
  const gameFrame = document.getElementById("gameFrame");
  const startScreen = document.getElementById("startScreen");
  const resultScreen = document.getElementById("resultScreen");
  const gameView = document.getElementById("gameView");
  const tournamentView = document.getElementById("tournamentView");
  const timerProgress = document.getElementById("timerProgress");
  const timerWrap = document.getElementById("timerWrap");
  const frenzyBanner = document.getElementById("frenzyBanner");
  const toast = document.getElementById("toast");
  const explorerButton = document.getElementById("explorerButton");
  const explorerStatus = document.getElementById("explorerStatus");
  const explorerResult = document.getElementById("explorerResult");
  const resultLabel = document.getElementById("resultLabel");
  const restartButton = document.getElementById("restartButton");
  const leaderboardButton = document.getElementById("viewLeaderboardButton");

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
    finalRank: document.getElementById("finalRank"),
    boardScore: document.getElementById("boardScore"),
    boardRank: document.getElementById("boardRank")
  };

  let state = createState();
  let width = 960;
  let height = 498;
  let lastFrame = performance.now();
  let animationId = null;
  let audioContext = null;
  let soundEnabled = true;
  let toastTimer = null;
  let explorerBusy = false;
  let explorerSessionKey;

  function createState() {
    return {
      running: false,
      elapsed: 0,
      timeLeft: RUN_TIME,
      score: 0,
      combo: 0,
      bestCombo: 0,
      hits: 0,
      attempts: 0,
      targets: [],
      particles: [],
      activeColor: "cyan",
      spawnTimer: 0,
      powerSpawnTimer: 8,
      overdriveUntil: 0,
      shield: 0,
      frenzyStarted: false,
      shake: 0
    };
  }

  function loadBest() {
    const value = Number(localStorage.getItem("sherwood60-best") || 0);
    ui.bestScore.textContent = formatScore(value);
    updateBoard(value);
    return value;
  }

  function getHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem("sherwood60-history") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    const accuracy = state.attempts ? Math.round((state.hits / state.attempts) * 100) : 0;
    const entries = getHistory();
    entries.unshift({
      score: Math.floor(state.score),
      combo: state.bestCombo,
      accuracy,
      targets: state.hits,
      playedAt: new Date().toISOString()
    });
    localStorage.setItem("sherwood60-history", JSON.stringify(entries.slice(0, 8)));
  }

  function renderHistory() {
    const historyList = document.getElementById("historyList");
    const entries = getHistory();
    if (!entries.length) {
      historyList.innerHTML = '<div class="history-empty"><strong>BELUM ADA RUN TERSIMPAN</strong><span>Main satu run untuk mulai mengisi arsip skor.</span></div>';
      return;
    }
    historyList.innerHTML = entries.map((entry, index) => {
      const date = new Date(entry.playedAt);
      const label = Number.isNaN(date.getTime()) ? "Unknown date" : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
      return `<div class="history-row"><span class="run-number">#${String(entries.length - index).padStart(2, "0")}</span><span class="history-date">${label}</span><strong class="history-score">${Number(entry.score).toLocaleString("en-US")}</strong><span class="history-stat">${entry.combo}× combo</span><span class="history-stat">${entry.accuracy}%</span></div>`;
    }).join("");
  }

  function formatScore(value) {
    return Math.max(0, Math.floor(value)).toString().padStart(6, "0");
  }

  function resizeCanvas() {
    const rect = gameFrame.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function startGame(explorerRunId = null) {
    if (state.running || explorerBusy) return;
    ensureAudio();
    state = createState();
    state.explorerRunId = explorerRunId;
    state.startedAt = performance.now();
    explorerResult.hidden = true;
    explorerStatus.hidden = true;
    state.running = true;
    startScreen.classList.add("hidden");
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
    state.targets = [];
    const oldBest = Number(localStorage.getItem("sherwood60-best") || 0);
    const isBest = state.score > oldBest;
    if (isBest) localStorage.setItem("sherwood60-best", String(Math.floor(state.score)));
    saveHistory();
    const best = Math.max(oldBest, state.score);
    ui.bestScore.textContent = formatScore(best);
    ui.finalScore.textContent = formatScore(state.score);
    ui.finalCombo.textContent = `${state.bestCombo}×`;
    ui.finalAccuracy.textContent = `${state.attempts ? Math.round((state.hits / state.attempts) * 100) : 0}%`;
    ui.finalTargets.textContent = state.hits;
    const rank = state.explorerRunId ? "#—" : getRank(state.score);
    ui.finalRank.textContent = rank;
    resultLabel.textContent = state.explorerRunId ? "FUNTICO STAGING // EXPLORER" : "TOURNAMENT SCORE";
    restartButton.querySelector("span").textContent = state.explorerRunId ? "PRACTICE RUN" : "RUN IT BACK";
    leaderboardButton.textContent = state.explorerRunId ? "CEK PERINGKAT" : "VIEW LEADERBOARD";
    leaderboardButton.disabled = Boolean(state.explorerRunId);
    ui.newBest.classList.toggle("hidden", !isBest);
    updateBoard(best);
    resultScreen.classList.remove("hidden");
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
    const result = await response.json();
    if (action === "rank" && response.status === 404) {
      throw new Error("Server Explorer lama masih berjalan. Hentikan dengan Ctrl+C dan jalankan ulang.");
    }
    if (!response.ok) throw new Error(result.error || "Permintaan ke staging gagal.");
    return result;
  }

  async function playExplorer() {
    if (state.running || explorerBusy) return;
    ensureAudio();
    explorerBusy = true;
    explorerButton.disabled = true;
    explorerStatus.hidden = false;
    explorerStatus.textContent = "Membuka sesi Explorer…";
    let run;
    try {
      run = await explorerRequest("join", {});
    } catch (error) {
      explorerStatus.textContent = error.message;
    } finally {
      explorerButton.disabled = false;
      explorerBusy = false;
    }
    if (run?.runId) startGame(run.runId);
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
        if (token || location.origin === "http://127.0.0.1:4174") throw new Error("Server Explorer belum siap.");
        return;
      }
      const status = await response.json();
      if (status.provisionalRank !== true) throw new Error("Jalankan ulang server Explorer untuk memuat versi terbaru.");
      if (status.needsLaunch) {
        if (!token) {
          explorerStatus.hidden = false;
          explorerStatus.textContent = "Untuk memainkan Explorer, buka Sherwood Rush dari Funtico staging.";
          return;
        }
        const { sessionKey } = await explorerRequest("launch", { token });
        if (!sessionKey) throw new Error("Sesi Explorer belum tersedia.");
        explorerSessionKey = sessionKey;
      }
      explorerButton.classList.remove("hidden");
    } catch (error) {
      if (token || location.origin === "http://127.0.0.1:4174") {
        explorerStatus.hidden = false;
        explorerStatus.textContent = error.message;
      }
    }
  }

  async function submitExplorer(runId, score) {
    explorerBusy = true;
    restartButton.disabled = true;
    explorerResult.hidden = false;
    explorerResult.textContent = "Mengirim skor ke Funtico staging…";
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
      explorerResult.textContent = "Skor diterima. Jalankan ulang server Explorer untuk mengecek peringkat.";
      return;
    }
    leaderboardButton.disabled = result.ranking === "ready" || result.ranking === "closed";
    if (result.ranking !== "unavailable") {
      ui.finalRank.textContent = result.rank ? `#${result.rank}` : "#—";
    }
    if (result.ranking === "pending") {
      explorerResult.textContent = result.rank
        ? `Peringkat sementara #${result.rank}. Funtico belum memfinalkan hasil room.`
        : "Skor diterima. Funtico belum memfinalkan hasil room.";
    } else if (result.ranking === "closed") {
      explorerResult.textContent = "Funtico menutup room tanpa hasil peringkat.";
    } else if (result.rank) {
      explorerResult.textContent = "Skor diterima Funtico. Peringkat tersedia.";
    } else if (result.ranking === "unavailable") {
      explorerResult.textContent = "Skor diterima. Peringkat belum bisa dimuat.";
    } else {
      explorerResult.textContent = "Skor diterima. Funtico tidak mencantumkan peringkat untuk ronde ini.";
    }
  }

  async function checkLeaderboard() {
    if (!state.explorerRunId) {
      showView("tournament");
      return;
    }
    if (leaderboardButton.disabled || explorerBusy) return;
    explorerBusy = true;
    leaderboardButton.disabled = true;
    explorerResult.textContent = "Mengecek peringkat di Funtico…";
    try {
      showExplorerRank(await explorerRequest("rank", { runId: state.explorerRunId }));
    } catch (error) {
      explorerResult.textContent = error.message;
      leaderboardButton.disabled = false;
    } finally {
      explorerBusy = false;
    }
  }

  function getRank(score) {
    if (score >= 184920) return "#1";
    if (score >= 149120) return "#5";
    if (score >= 100000) return "#18";
    if (score >= 60000) return "#47";
    if (score >= 25000) return "#86";
    return "#—";
  }

  function updateBoard(score) {
    ui.boardScore.textContent = Number(score).toLocaleString("en-US");
    ui.boardRank.textContent = getRank(score).replace("#", "") || "—";
  }

  function loop(now) {
    const delta = Math.min((now - lastFrame) / 1000, .05);
    lastFrame = now;
    if (state.running) update(delta);
    draw();
    animationId = requestAnimationFrame(loop);
  }

  function update(delta) {
    state.elapsed = state.explorerRunId ? (performance.now() - state.startedAt) / 1000 : state.elapsed + delta;
    state.timeLeft = Math.max(0, RUN_TIME - state.elapsed);

    if (!state.frenzyStarted && state.timeLeft <= 10) {
      state.frenzyStarted = true;
      frenzyBanner.classList.remove("show");
      void frenzyBanner.offsetWidth;
      frenzyBanner.classList.add("show");
      timerWrap.classList.add("frenzy");
      showToast("FRENZY // DOUBLE SCORE", "good");
      tone(180, .35, "sawtooth", .07);
    }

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
      target.life -= delta;
      target.rotation += delta * target.spin;
      target.pulse += delta * 5;
    });

    const expired = state.targets.filter(target => target.life <= 0);
    expired.forEach(target => {
      if (target.type === "target") {
        state.combo = Math.max(0, state.combo - 2);
        state.score = Math.max(0, state.score - 75);
      }
    });
    state.targets = state.targets.filter(target => target.life > 0);

    state.particles.forEach(particle => {
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.vy += 60 * delta;
      particle.life -= delta;
    });
    state.particles = state.particles.filter(particle => particle.life > 0);
    state.shake = Math.max(0, state.shake - delta * 20);

    if (state.timeLeft <= 0) finishGame();
    updateHud();
  }

  function spawnTarget() {
    const margin = 48;
    const isHazard = state.elapsed > 8 && Math.random() < (state.timeLeft <= 10 ? .17 : .11);
    const size = isHazard ? 27 : 23 + Math.random() * 14;
    state.targets.push({
      type: isHazard ? "hazard" : "target",
      color: COLOR_KEYS[Math.floor(Math.random() * COLOR_KEYS.length)],
      x: margin + Math.random() * Math.max(1, width - margin * 2),
      y: margin + Math.random() * Math.max(1, height - margin * 2),
      size,
      life: isHazard ? 2.7 : Math.max(1.25, 2.4 - state.elapsed * .012),
      maxLife: isHazard ? 2.7 : Math.max(1.25, 2.4 - state.elapsed * .012),
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - .5) * 2.2,
      pulse: Math.random() * Math.PI
    });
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
    if (!state.running) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (width / rect.width);
    const y = (event.clientY - rect.top) * (height / rect.height);
    let selected = null;
    for (let index = state.targets.length - 1; index >= 0; index -= 1) {
      const target = state.targets[index];
      if (Math.hypot(x - target.x, y - target.y) <= target.size * 1.3) {
        selected = { target, index };
        break;
      }
    }
    if (!selected) {
      state.attempts += 1;
      applyPenalty(100, "MISS // −100");
      return;
    }

    const { target, index } = selected;
    state.targets.splice(index, 1);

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
    if (target.color === state.activeColor) {
      state.hits += 1;
      state.combo += 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const multiplier = getMultiplier();
      const overdrive = state.elapsed < state.overdriveUntil ? 2 : 1;
      const frenzy = state.timeLeft <= 10 ? 2 : 1;
      const points = Math.round((100 + (target.life / target.maxLife) * 100) * multiplier * overdrive * frenzy);
      state.score += points;
      burst(target.x, target.y, COLORS[target.color], 14);
      showToast(`PERFECT // +${points}`, "good");
      tone(350 + multiplier * 70, .07, "sine", .035);
    } else {
      applyPenalty(150, "COLOR MISMATCH // −150");
      burst(target.x, target.y, "#ff315c", 14);
    }
  }

  function collectPowerup(target) {
    if (target.type === "overdrive") {
      state.overdriveUntil = state.elapsed + 7;
      showToast("OVERDRIVE // 2× SCORE", "good");
    } else {
      state.shield = Math.min(2, state.shield + 1);
      showToast("SHIELD // IMPACT BLOCKED", "good");
    }
    burst(target.x, target.y, COLORS[target.color], 24);
    tone(620, .1, "sine", .045);
    tone(930, .16, "sine", .03, .08);
    updateHud();
  }

  function applyPenalty(points, message) {
    state.score = Math.max(0, state.score - points);
    state.combo = 0;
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
    document.querySelectorAll(".color-button").forEach(button => {
      button.classList.toggle("active", button.dataset.color === color);
    });
    if (state.running) tone(260 + COLOR_KEYS.indexOf(color) * 70, .04, "square", .018);
  }

  function updateHud() {
    ui.score.textContent = formatScore(state.score);
    ui.timer.textContent = Math.ceil(state.timeLeft).toString().padStart(2, "0");
    ui.combo.textContent = state.combo;
    ui.multiplier.textContent = `×${getMultiplier()}`;
    timerProgress.style.strokeDasharray = CIRCUMFERENCE;
    timerProgress.style.strokeDashoffset = CIRCUMFERENCE * (1 - state.timeLeft / RUN_TIME);
    const powerParts = [];
    if (state.elapsed < state.overdriveUntil) powerParts.push(`OVERDRIVE ${Math.ceil(state.overdriveUntil - state.elapsed)}s`);
    if (state.shield > 0) powerParts.push(`SHIELD ×${state.shield}`);
    ui.powerStatus.classList.toggle("active", powerParts.length > 0);
    ui.powerStatus.querySelector("strong").textContent = powerParts.join(" / ") || "STANDBY";
  }

  function draw() {
    context.save();
    context.clearRect(0, 0, width, height);
    if (state.shake > 0) context.translate((Math.random() - .5) * state.shake, (Math.random() - .5) * state.shake);
    drawBackground();
    state.targets.forEach(drawTarget);
    state.particles.forEach(drawParticle);
    context.restore();
  }

  function drawBackground() {
    const gradient = context.createRadialGradient(width / 2, height / 2, 20, width / 2, height / 2, width * .65);
    gradient.addColorStop(0, state.timeLeft <= 10 ? "rgba(255,43,214,.075)" : "rgba(0,246,255,.055)");
    gradient.addColorStop(1, "rgba(5,8,19,0)");
    context.fillStyle = "#050813";
    context.fillRect(0, 0, width, height);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "rgba(0,246,255,.055)";
    context.beginPath();
    context.arc(width / 2, height / 2, Math.min(width, height) * .35, 0, Math.PI * 2);
    context.stroke();
  }

  function drawTarget(target) {
    const alpha = Math.min(1, target.life * 2);
    const color = target.type === "hazard" ? "#ff315c" : COLORS[target.color];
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
      polygon(4, target.size, Math.PI / 4);
      context.fill(); context.stroke();
      context.rotate(-target.rotation);
      context.beginPath();
      context.arc(0, 0, target.size * .48, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = color;
      context.shadowBlur = 12;
      context.beginPath();
      context.arc(0, 0, target.size * .16, 0, Math.PI * 2);
      context.fill();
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
    context.fillRect(particle.x, particle.y, particle.size, particle.size);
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
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") audioContext.resume();
  }

  function tone(frequency, duration, type, volume, delay = 0) {
    if (!soundEnabled) return;
    ensureAudio();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const start = audioContext.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * .82), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  function showView(view) {
    const isArena = view === "arena";
    if (!isArena && (explorerBusy || state.running && state.explorerRunId)) return;
    const isTournament = view === "tournament";
    gameView.classList.toggle("hidden", !isArena);
    tournamentView.classList.toggle("hidden", !isTournament);
    document.getElementById("historyView").classList.toggle("hidden", view !== "history");
    document.getElementById("arenaTab").classList.toggle("active", isArena);
    document.getElementById("tournamentTab").classList.toggle("active", isTournament);
    document.getElementById("historyTab").classList.toggle("active", view === "history");
    if (view === "history") renderHistory();
    if (isArena) requestAnimationFrame(resizeCanvas);
  }

  document.getElementById("startButton").addEventListener("click", () => startGame());
  restartButton.addEventListener("click", () => startGame());
  void prepareExplorer();
  explorerButton.addEventListener("click", playExplorer);
  leaderboardButton.addEventListener("click", checkLeaderboard);
  document.getElementById("viewHistoryButton").addEventListener("click", () => showView("history"));
  document.getElementById("playTournamentButton").addEventListener("click", () => { showView("arena"); startGame(); });
  document.getElementById("arenaTab").addEventListener("click", () => showView("arena"));
  document.getElementById("tournamentTab").addEventListener("click", () => showView("tournament"));
  document.getElementById("historyTab").addEventListener("click", () => showView("history"));
  document.getElementById("tournamentBackButton").addEventListener("click", () => showView("arena"));
  document.getElementById("historyBackButton").addEventListener("click", () => showView("arena"));
  document.getElementById("brandButton").addEventListener("click", () => { showView("arena"); if (!state.running) { startScreen.classList.remove("hidden"); resultScreen.classList.add("hidden"); } });
  document.getElementById("soundButton").addEventListener("click", event => {
    soundEnabled = !soundEnabled;
    event.currentTarget.classList.toggle("muted", !soundEnabled);
    event.currentTarget.setAttribute("aria-pressed", String(soundEnabled));
    event.currentTarget.setAttribute("aria-label", soundEnabled ? "Nonaktifkan suara" : "Aktifkan suara");
    if (soundEnabled) tone(440, .08, "sine", .035);
  });
  document.querySelectorAll(".color-button").forEach(button => button.addEventListener("click", () => selectColor(button.dataset.color)));
  canvas.addEventListener("pointerdown", handlePointer);
  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("keydown", event => {
    if (["1", "2", "3", "4"].includes(event.key)) selectColor(COLOR_KEYS[Number(event.key) - 1]);
    if (explorerBusy || event.target === explorerButton) return;
    if ((event.code === "Space" && !state.running && !startScreen.classList.contains("hidden")) || (event.key.toLowerCase() === "r" && !resultScreen.classList.contains("hidden"))) {
      event.preventDefault(); startGame();
    }
  });

  resizeCanvas();
  loadBest();
  updateHud();
  draw();
})();
