// Skyward Ace — Core Dogfight Simulation & Renderer
(function () {
  const WORLD_RADIUS = 3600;
  const BEST_KEY = "skyward_ace_best_v1";
  const LB_KEY = "skyward_ace_leaderboard_v1";
  const CALLSIGN_KEY = "skyward_ace_callsign_v1";
  const SPAWN_ALERT_DURATION = 4.5;
  const WAVE_INTERMISSION_SEC = 8;
  const BOSS_INTERMISSION_SEC = 12;
  const isAceClass = (t) => t === "ace" || t === "boss_ace";

  function getEscalationStats(tier) {
    const t = Math.max(0, tier || 0);
    const enemyDmgMult = 1 + t * 0.22;
    return {
      tier: t,
      enemyHpMult: 1 + t * 0.28,
      enemyDmgMult,
      enemyMissileDmgMult: 1 + t * 0.22,
      enemyFireRateMult: Math.max(0.55, 1 - t * 0.08),
      enemySpeedMult: Math.min(1.38, 1 + t * 0.06),
      // Player firepower ALWAYS outpaces enemy firepower on every tier!
      playerDmgMult: 1 + t * 0.36,
      playerMissileMult: 1 + t * 0.42,
      playerFireRateMult: Math.max(0.5, 1 - t * 0.08),
      playerBulletSpeedMult: Math.min(1.35, 1 + t * 0.05),
      playerMaxHullMult: 1 + t * 0.14,
      aceDodgeBonus: Math.min(0.2, t * 0.04),
      scoreMult: 1 + t * 0.35,
    };
  }

  function applyPlayerTierUpgrades(refill = true) {
    if (!player) return;
    const esc = getEscalationStats(escalationTier);
    player.maxHull = Math.round(player.spec.hull * esc.playerMaxHullMult);
    player.maxMissiles = player.spec.maxMissiles + Math.min(4, Math.floor(esc.tier / 2));
    if (refill) {
      player.hull = player.maxHull;
      player.missiles = player.maxMissiles;
    }
  }

  // 3 Separate Full-Circle Arenas / Realms — each with 4 waves (Wave 4 = Apex Ace Boss!)
  function createTerritories() {
    return [
      {
        id: "ocean",
        name: "OCEAN REALM",
        x: 0,
        y: 0,
        r: WORLD_RADIUS,
        wavesCleared: 0,
        captured: false,
        waveActive: false,
        tacticIndices: [0, 1, 2, 3], // Finger-Four -> Bracket -> Thach Weave -> Boss Duel
      },
      {
        id: "land",
        name: "LAND FRONT",
        x: 0,
        y: 0,
        r: WORLD_RADIUS,
        wavesCleared: 0,
        captured: false,
        waveActive: false,
        tacticIndices: [3, 4, 5, 1], // Burst Attack -> Staggered -> All-Break -> Boss Duel
      },
      {
        id: "space",
        name: "SPACE ORBIT",
        x: 0,
        y: 0,
        r: WORLD_RADIUS,
        wavesCleared: 0,
        captured: false,
        waveActive: false,
        tacticIndices: [1, 2, 3, 2], // Bracket -> Thach Weave -> Burst Attack -> Boss Duel
      },
    ];
  }

  const DEFAULT_LEADERBOARD = [
    { name: "MAVERICK", jet: "RAPTOR", wave: 6, kills: 28, score: 8450, isPlayer: false },
    { name: "VALKYRIE", jet: "FALCON", wave: 5, kills: 22, score: 6200, isPlayer: false },
    { name: "VANGUARD", jet: "HORNET", wave: 4, kills: 17, score: 4580, isPlayer: false },
    { name: "KITE", jet: "FALCON", wave: 3, kills: 12, score: 2940, isPlayer: false },
    { name: "ROOKIE-9", jet: "RAPTOR", wave: 2, kills: 7, score: 1320, isPlayer: false },
  ];

  const canvas = document.getElementById("game-canvas");
  const ctx =
    canvas.getContext("2d", { alpha: false }) ||
    canvas.getContext("2d");
  const radarCanvas = document.getElementById("radar-canvas");
  const rctx = radarCanvas.getContext("2d");

  // Reusable dash arrays (zero per-frame GC allocations)
  const DASH_EMPTY = [];
  const DASH_MSL = [7, 5];
  const DASH_SEEKER = [8, 8];
  const DASH_LEAD = [4, 4];

  // Cached offscreen sprites for expensive radial glows
  function makeRadialSprite(size, stops) {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const sctx = c.getContext("2d");
    if (!sctx) return null;
    const half = size * 0.5;
    const g = sctx.createRadialGradient(half, half, 1, half, half, half);
    for (const [offset, color] of stops) g.addColorStop(offset, color);
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, size, size);
    return c;
  }
  const flareSprite = makeRadialSprite(32, [
    [0, "#ffffff"],
    [0.4, "#fef08a"],
    [1, "rgba(251, 146, 60, 0)"],
  ]);
  const playerGlowSprite = makeRadialSprite(96, [
    [0, "rgba(224, 242, 254, 0.28)"],
    [1, "rgba(0, 0, 0, 0)"],
  ]);

  // Cached static radar background & sweep gradient
  const radarBgCanvas = (typeof document !== "undefined") ? document.createElement("canvas") : null;
  let radarSweepGrad = null;
  if (radarBgCanvas) {
    const rw = radarCanvas.width || 156;
    const rh = radarCanvas.height || 156;
    radarBgCanvas.width = rw;
    radarBgCanvas.height = rh;
    const bctx = radarBgCanvas.getContext("2d");
    if (bctx) {
      const rcx = rw / 2;
      const rcy = rh / 2;
      const rr = rw / 2 - 6;
      bctx.strokeStyle = "rgba(125, 211, 252, 0.22)";
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.arc(rcx, rcy, rr * 0.33, 0, Math.PI * 2);
      bctx.arc(rcx, rcy, rr * 0.66, 0, Math.PI * 2);
      bctx.arc(rcx, rcy, rr, 0, Math.PI * 2);
      bctx.moveTo(rcx - rr, rcy);
      bctx.lineTo(rcx + rr, rcy);
      bctx.moveTo(rcx, rcy - rr);
      bctx.lineTo(rcx, rcy + rr);
      bctx.stroke();
      radarSweepGrad = rctx.createLinearGradient(0, 0, rr, 0);
      radarSweepGrad.addColorStop(0, "rgba(56, 189, 248, 0.28)");
      radarSweepGrad.addColorStop(1, "rgba(56, 189, 248, 0.04)");
    }
  }

  // UI elements
  const hud = document.getElementById("hud");
  const startOverlay = document.getElementById("start-overlay");
  const pauseOverlay = document.getElementById("pause-overlay");
  const gameoverOverlay = document.getElementById("gameover-overlay");
  const planeSelectorEl = document.getElementById("plane-selector");
  const damageVignette = document.getElementById("damage-vignette");
  const cloudVeil = document.getElementById("cloud-veil");
  const missileAlertEl = document.getElementById("missile-alert");
  const spawnAlertEl = document.getElementById("spawn-alert");
  const spawnAlertTextEl = document.getElementById("spawn-alert-text");
  const spawnAlertBarEl = document.getElementById("spawn-alert-bar");
  const intermissionPanelEl = document.getElementById("intermission-panel");
  const intermissionTextEl = document.getElementById("intermission-text");
  const intermissionBarEl = document.getElementById("intermission-bar");
  const btnSkipWave = document.getElementById("btn-skip-wave");
  const waveBannerEl = document.getElementById("wave-banner");
  const waveBannerSub = document.getElementById("wave-banner-sub");
  const waveBannerTitle = document.getElementById("wave-banner-title");

  const hullRowEl = document.querySelector(".hull-row");
  const hullBar = document.getElementById("hull-bar");
  const hullValue = document.getElementById("hull-value");
  const boostBar = document.getElementById("boost-bar");
  const boostValue = document.getElementById("boost-value");
  const heatBar = document.getElementById("heat-bar");
  const heatStatus = document.getElementById("heat-status");
  const rollBar = document.getElementById("roll-bar");
  const rollStatus = document.getElementById("roll-status");
  const respawnPipsEl = document.getElementById("respawn-pips");
  const respawnStatusEl = document.getElementById("respawn-status");
  const waveNumEl = document.getElementById("wave-num");
  const hostilesNumEl = document.getElementById("hostiles-num");
  const basesNumEl = document.getElementById("bases-num");
  const fleetNumEl = document.getElementById("fleet-num");
  const scoreNumEl = document.getElementById("score-num");
  const comboPillEl = document.getElementById("combo-pill");
  const lockBadgeEl = document.getElementById("lock-badge");
  const missilePipsEl = document.getElementById("missile-pips");
  const speedNumEl = document.getElementById("speed-num");
  const fpsNumEl = document.getElementById("fps-num");
  const planeCallsignEl = document.getElementById("plane-callsign");
  const bestScoreBadge = document.getElementById("best-score-badge");
  const startControlTip = document.getElementById("start-control-tip");
  const controlsHintEl = document.getElementById("controls-hint");

  const btnLaunch = document.getElementById("btn-launch");
  const btnModeKeyboard = document.getElementById("mode-keyboard");
  const btnModeMouse = document.getElementById("mode-mouse");
  const btnMapOcean = document.getElementById("map-ocean");
  const btnMapLand = document.getElementById("map-land");
  const btnMapSpace = document.getElementById("map-space");
  const btnSeasonToggle = document.getElementById("btn-season-toggle");
  const btnAutofireToggle = document.getElementById("btn-autofire-toggle");
  const btnCtrlToggle = document.getElementById("btn-ctrl-toggle");
  const btnBgm = document.getElementById("btn-bgm");
  const btnMute = document.getElementById("btn-mute");
  const btnPause = document.getElementById("btn-pause");
  const padBadgeEl = document.getElementById("pad-badge");
  const btnResume = document.getElementById("btn-resume");
  const btnPauseHangar = document.getElementById("btn-pause-hangar");
  const btnRelaunch = document.getElementById("btn-relaunch");
  const btnReviveAd = document.getElementById("btn-revive-ad");
  const btnHangar = document.getElementById("btn-hangar");
  const btnOpenLb = document.getElementById("btn-open-lb");
  const btnGoLb = document.getElementById("btn-go-lb");
  const btnLbClose = document.getElementById("btn-lb-close");
  const btnOpenMp = document.getElementById("btn-open-mp");
  const mpOverlay = document.getElementById("mp-overlay");
  const mpSetupView = document.getElementById("mp-setup-view");
  const mpRoomView = document.getElementById("mp-room-view");
  const mpModeCoop = document.getElementById("mp-mode-coop");
  const mpModePvp = document.getElementById("mp-mode-pvp");
  const btnMpCreate = document.getElementById("btn-mp-create");
  const btnMpJoin = document.getElementById("btn-mp-join");
  const mpCodeInput = document.getElementById("mp-code-input");
  const mpRoomCode = document.getElementById("mp-room-code");
  const mpRoomMeta = document.getElementById("mp-room-meta");
  const mpPlayerList = document.getElementById("mp-player-list");
  const btnMpStart = document.getElementById("btn-mp-start");
  const btnMpLeave = document.getElementById("btn-mp-leave");
  const btnMpClose = document.getElementById("btn-mp-close");
  const mpWaitHint = document.getElementById("mp-wait-hint");
  const mpErrorEl = document.getElementById("mp-error");
  const leaderboardOverlay = document.getElementById("leaderboard-overlay");
  const lbTbody = document.getElementById("lb-tbody");
  const pilotNameInput = document.getElementById("pilot-name-input");
  const goRankBanner = document.getElementById("go-rank-banner");

  const sound = new SoundEngine();
  const world = new World(WORLD_RADIUS);
  const fleet = new Fleet(world);
  let mpSelectedMode = "coop";

  function showMpError(msg) {
    if (!mpErrorEl) return;
    mpErrorEl.textContent = msg;
    mpErrorEl.classList.remove("hidden");
  }

  function renderMpRoom(room) {
    if (!mpSetupView || !mpRoomView) return;
    if (!room) {
      mpSetupView.classList.remove("hidden");
      mpRoomView.classList.add("hidden");
      return;
    }
    mpErrorEl.classList.add("hidden");
    mpSetupView.classList.add("hidden");
    mpRoomView.classList.remove("hidden");
    mpRoomCode.textContent = room.code;
    mpRoomMeta.textContent = `${room.mode.toUpperCase()} · ${room.theater.toUpperCase()} · ${room.players.length}/6`;
    mpPlayerList.innerHTML = "";
    room.players.forEach((p) => {
      const row = document.createElement("div");
      row.className = "mp-player-row";
      row.innerHTML = `<span>${String(p.name).replace(/[<>&"]/g, "")} · ${String(p.jet).toUpperCase()}</span>${p.isHost ? '<span class="mp-player-tag">HOST</span>' : ""}`;
      mpPlayerList.appendChild(row);
    });
    const isHost = net.isHost();
    btnMpStart.classList.toggle("hidden", !isHost);
    mpWaitHint.classList.toggle("hidden", isHost);
  }

  const net = new NetClient({
    onRoomUpdate: renderMpRoom,
    onError: showMpError,
    onDisconnect: () => {
      renderMpRoom(null);
      if (mode === "playing" && !startOverlay.classList.contains("hidden") === false) {
        addFloater(player ? player.x : 0, player ? player.y - 36 : 0, "DISCONNECTED", "#fca5a5", 13);
      }
    },
    onMatchStart: (msg) => {
      mpOverlay.classList.add("hidden");
      selectedTheaterId = msg.theater || "ocean";
      setSelectedTheater(selectedTheaterId);
      startGame(true);
    },
    onRemoteFire: (msg) => {
      if (mode !== "playing") return;
      bullets.push({
        x: msg.x,
        y: msg.y,
        vx: msg.vx,
        vy: msg.vy,
        owner: net.getMode() === "pvp" ? "remote_pvp" : "ally_remote",
        fromPeer: msg.from,
        damage: msg.heavy ? 14 : 10,
        life: 1.05,
        heavy: !!msg.heavy,
      });
    },
    onRemoteMissile: (msg) => {
      if (mode !== "playing") return;
      missiles.push({
        x: msg.x,
        y: msg.y,
        angle: msg.angle,
        speed: 440,
        maxSpeed: 640,
        turnRate: 3.4,
        owner: net.getMode() === "pvp" ? "remote_pvp" : "ally_remote",
        kind: msg.kind || "sidewinder",
        target: net.getMode() === "pvp" && msg.targetId === net.myId ? player : null,
        targetType: net.getMode() === "pvp" && msg.targetId === net.myId ? "player" : null,
        life: 4.2,
        damage: 28,
        smokeTimer: 0,
        ringTimer: 0,
        spoofed: false,
      });
      sound.playMissileLaunch();
    },
    onRemoteFlare: (msg) => {
      if (mode !== "playing") return;
      for (let i = 0; i < 4; i++) {
        const a = msg.angle + Math.PI + rand(-0.9, 0.9);
        flares.push({
          x: msg.x,
          y: msg.y,
          vx: Math.cos(a) * rand(80, 150),
          vy: Math.sin(a) * rand(80, 150),
          owner: "remote",
          life: 1.6,
          maxLife: 1.6,
        });
      }
    },
    onHitByRemote: (msg) => {
      if (mode !== "playing" || !player || !player.alive) return;
      damagePlayer(msg.damage || 12, player.x, player.y, msg.killerName || "RIVAL");
    },
    onKillFeed: (msg) => {
      if (player) addFloater(player.x, player.y - 44, msg.text, msg.color || "#fde68a", 14);
    },
    onEnemiesSync: (list) => {
      if (mode !== "playing" || net.isHost() || net.getMode() !== "coop") return;
      enemies = list.map((d) => ({
        id: d.id,
        type: d.type,
        spec: ENEMY_TYPES[d.type] || ENEMY_TYPES.scout,
        callsign: d.callsign || "BANDIT",
        x: d.x,
        y: d.y,
        angle: d.angle,
        bank: d.bank || 0,
        speed: 240,
        hull: d.hull,
        maxHull: d.maxHull,
        radius: (ENEMY_TYPES[d.type] || ENEMY_TYPES.scout).radius,
        hitFlash: 0,
        rollTimer: 0,
        muzzleFlash: 0,
        maneuverLabel: d.maneuverLabel || "",
        trailLeft: [],
        trailRight: [],
      }));
    },
    onWorldSync: (msg) => {
      if (mode !== "playing" || net.isHost()) return;
      if (msg.bases) {
        for (const b of msg.bases) {
          const isl = world.islands.find((x) => x.capturable && x.baseName === b.n);
          if (isl) {
            isl.owner = b.o;
            isl.level = b.l;
            isl.hp = b.h;
            isl.destroyed = !!b.d;
          }
        }
      }
      if (msg.ships) {
        for (const sh of msg.ships) {
          const s = fleet.ships.find((x) => x.id === sh.id);
          if (s) {
            s.owner = sh.o;
            s.level = sh.l;
            s.hp = sh.h;
            s.destroyed = !!sh.d;
          }
        }
      }
    },
    onTheaterChange: (th) => {
      if (!th || net.isHost()) return;
      setSelectedTheater(th);
      world.setTheater(th);
      fleet.reset();
    },
  });
  const controller = new ControllerInput({
    isMenuActive: () =>
      mode !== "playing" ||
      !leaderboardOverlay.classList.contains("hidden") ||
      (mpOverlay && !mpOverlay.classList.contains("hidden")),
    onConnect: (name) => {
      document.body.classList.add("has-controller");
      if (padBadgeEl) {
        padBadgeEl.textContent = "CONTROLLER";
        padBadgeEl.classList.remove("hidden");
      }
      refreshControlTip();
      if (mode === "playing" && player && player.alive) {
        addFloater(player.x, player.y - 36, "CONTROLLER CONNECTED", "#6ee7b7", 12);
      }
      if (name) console.log("Gamepad connected:", name);
    },
    onDisconnect: () => {
      document.body.classList.remove("has-controller");
      if (padBadgeEl) padBadgeEl.classList.add("hidden");
      refreshControlTip();
    },
    onMissile: () => {
      sound.init();
      firePlayerMissile();
    },
    onRoll: () => {
      sound.init();
      triggerBarrelRoll();
    },
    onPause: () => {
      if (mode === "playing") togglePause(true);
      else if (mode === "paused") togglePause(false);
    },
    onBack: () => {
      if (!leaderboardOverlay.classList.contains("hidden")) closeLeaderboard();
      else if (mode === "paused") togglePause(false);
      else if (mode === "playing") togglePause(true);
    },
    onSkipOrSeason: () => {
      if (waveClearDelay > 0 && enemies.length === 0) launchNextWaveNow();
      else handleCycleSeason();
    },
  });

  // Viewport
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const MAX_PARTICLES = 120;
  let hudUpdateTimer = 0;

  function getBaseZoom() {
    // Balanced zoom-out on phones & tablets so nearby islands & enemies are visible while keeping details sharp
    return clamp(Math.min(viewW / 980, viewH / 640), 0.62, 1.0);
  }

  function resize() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    // Pixel-budgeted HiDPI: full 2x Retina sharpness on phones/tablets while capping total fill <= 2.2M px for high FPS
    const nativeDpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxPixels = 2200000;
    const area = Math.max(1, viewW * viewH);
    const capped = Math.min(nativeDpr, Math.max(1, Math.sqrt(maxPixels / area)));
    dpr = Math.round(capped * 4) / 4;
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    canvas.style.width = viewW + "px";
    canvas.style.height = viewH + "px";
  }
  window.addEventListener("resize", resize);
  resize();

  // State
  let mode = "menu"; // "menu" | "playing" | "paused" | "gameover"
  let selectedPlaneId = "falcon";
  let selectedTheaterId = "ocean";
  let controlMode = "keyboard"; // "keyboard" | "mouse"
  let warpingToNext = null;
  let realmTransition = null; // { nextTz, t, duration, swapped, color, label, sub, streaks }
  let escalationTier = 0; // Increases every realm cleared — endless scaling!
  let realmCycle = 1; // Full 3-realm cycle counter (I, II, III...)
  let revivedThisRun = false;
  let runsCompleted = 0;
  let adActive = false;
  let autoFireEnabled = true;
  let autoFireActive = false;
  let autoFireCooling = false;
  let bestScore = parseInt(localStorage.getItem(BEST_KEY) || "0", 10) || 0;
  bestScoreBadge.textContent = `BEST ${bestScore.toLocaleString()}`;
  let pilotCallsign = (localStorage.getItem(CALLSIGN_KEY) || "ACE-1").toUpperCase().slice(0, 12);
  pilotNameInput.value = pilotCallsign;
  let lastSavedEntryId = null;

  function loadLeaderboard() {
    try {
      const raw = localStorage.getItem(LB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch (e) {
      // Fallback to seeded board
    }
    return DEFAULT_LEADERBOARD.map((entry) => ({ ...entry }));
  }

  let leaderboard = loadLeaderboard();

  function saveLeaderboard() {
    try {
      localStorage.setItem(LB_KEY, JSON.stringify(leaderboard));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function recordLeaderboardEntry(entry) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const row = { ...entry, id, isPlayer: true };
    leaderboard.push(row);
    leaderboard.sort((a, b) => b.score - a.score || b.wave - a.wave || b.kills - a.kills);
    leaderboard = leaderboard.slice(0, 10);
    saveLeaderboard();
    lastSavedEntryId = id;
    const rank = leaderboard.findIndex((r) => r.id === id);
    return rank >= 0 ? rank + 1 : 0;
  }

  function renderLeaderboard() {
    lbTbody.innerHTML = "";
    leaderboard.forEach((row, idx) => {
      const tr = document.createElement("tr");
      const rank = idx + 1;
      if (rank <= 3) tr.classList.add(`rank-${rank}`);
      if (row.id && row.id === lastSavedEntryId) tr.classList.add("is-player");
      tr.innerHTML = `
        <td>#${rank}</td>
        <td>${String(row.name || "PILOT").replace(/[<>&"]/g, "")}</td>
        <td>${String(row.jet || "FALCON").replace(/[<>&"]/g, "")}</td>
        <td>${row.wave || 1}</td>
        <td>${row.kills || 0}</td>
        <td class="num-col">${Number(row.score || 0).toLocaleString()}</td>
      `;
      lbTbody.appendChild(tr);
    });
  }

  function openLeaderboard() {
    renderLeaderboard();
    leaderboardOverlay.classList.remove("hidden");
  }

  function closeLeaderboard() {
    leaderboardOverlay.classList.add("hidden");
  }

  pilotNameInput.addEventListener("input", () => {
    const cleaned = pilotNameInput.value.toUpperCase().replace(/[^A-Z0-9\-_ ]/g, "").slice(0, 12);
    pilotNameInput.value = cleaned;
    pilotCallsign = cleaned.trim() || "ACE-1";
    localStorage.setItem(CALLSIGN_KEY, pilotCallsign);
  });

  // Simulation entities
  let player = null;
  let enemies = [];
  let bullets = [];
  let missiles = [];
  let flares = [];
  let particles = [];
  let ripples = [];
  let crates = [];
  let floaters = [];

  // Demo entities (live menu background)
  let demoPlanes = [];

  // Camera
  const cam = { x: 0, y: 0, zoom: 1, shake: 0 };

  // Wave & Scoring
  let wave = 1;
  let territories = createTerritories();
  let activeTerritory = null;
  let score = 0;
  let kills = 0;
  let aceKills = 0;
  let shotsFired = 0;
  let shotsHit = 0;
  let combo = 1;
  let comboTimer = 0;
  let waveClearDelay = 0;
  let waveClearedAnnounced = false;
  let waveClock = 0;
  let activeTacticLabel = "FINGER-FOUR";
  let bannerTimer = 0;
  let spawnAlertTimer = 0;
  let respawnsLeft = 3;
  let hitstopTimer = 0;
  let damageFlash = 0;
  let radarSweep = 0;
  let worldTime = 0;

  // Input state
  const keys = Object.create(null);
  const mouse = { x: viewW / 2, y: viewH / 2, down: false, rightDown: false };

  function normalizeAngle(a) {
    if (!Number.isFinite(a)) return 0;
    const tau = Math.PI * 2;
    return (((a + Math.PI) % tau) + tau) % tau - Math.PI;
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function refreshControlTip() {
    if (!startControlTip) return;
    if (controller && controller.connected) {
      startControlTip.textContent = "Controller: Stick/D-Pad Fly · A/RT Fire · B/RB Missile · X/LB Roll · Y/LT Boost";
      return;
    }
    if (controller && controller.touchEnabled) {
      startControlTip.textContent = "Swipe to fly · Swipe further to boost · Tap Roll / Missile";
      return;
    }
    if (controlMode === "mouse") {
      startControlTip.textContent = "Move Mouse to Steer · LMB Fire · RMB Missile · Q Roll/Flare · Shift Boost";
    } else {
      startControlTip.textContent = "WASD / Arrows · Space Fire · E Missile · Q Barrel Roll · Shift Boost";
    }
  }

  function setControlMode(next) {
    controlMode = next;
    btnModeKeyboard.classList.toggle("active", next === "keyboard");
    btnModeMouse.classList.toggle("active", next === "mouse");
    btnCtrlToggle.textContent = next === "mouse" ? "MSE" : "KEY";

    if (next === "mouse") {
      controlsHintEl.innerHTML =
        `<span class="key-hint"><kbd>MOUSE</kbd> Steer</span>` +
        `<span class="key-hint"><kbd>LMB</kbd> Fire</span>` +
        `<span class="key-hint"><kbd>RMB</kbd> Missile</span>` +
        `<span class="key-hint"><kbd>Q</kbd> Roll/Flare</span>` +
        `<span class="key-hint"><kbd>SHIFT</kbd> Boost</span>`;
    } else {
      controlsHintEl.innerHTML =
        `<span class="key-hint"><kbd>WASD</kbd> Fly</span>` +
        `<span class="key-hint"><kbd>SPACE</kbd> Fire</span>` +
        `<span class="key-hint"><kbd>E</kbd> Missile</span>` +
        `<span class="key-hint"><kbd>Q</kbd> Roll/Flare</span>` +
        `<span class="key-hint"><kbd>SHIFT</kbd> Boost</span>`;
    }
    refreshControlTip();
  }

  // Render Hangar plane selection cards
  function buildPlaneSelector() {
    planeSelectorEl.innerHTML = "";
    const order = ["falcon", "raptor", "hornet"];
    for (const id of order) {
      const p = PLAYER_PLANES[id];
      const card = document.createElement("button");
      card.type = "button";
      card.className = "plane-card" + (id === selectedPlaneId ? " selected" : "");
      card.setAttribute("role", "radio");
      card.setAttribute("aria-checked", id === selectedPlaneId ? "true" : "false");
      card.dataset.planeId = id;
      card.innerHTML = `
        <div class="plane-card-top">
          <span class="plane-name">${p.name}</span>
          <span class="plane-role">${p.role}</span>
        </div>
        <div class="plane-preview-wrap">
          <canvas class="plane-preview-canvas" width="240" height="144"></canvas>
        </div>
        <div class="plane-stats">
          <div class="p-stat-row"><span class="p-stat-label">SPEED</span><div class="p-stat-track"><div class="p-stat-fill" style="width:${p.stats.speed}%"></div></div></div>
          <div class="p-stat-row"><span class="p-stat-label">AGIL</span><div class="p-stat-track"><div class="p-stat-fill" style="width:${p.stats.agility}%"></div></div></div>
          <div class="p-stat-row"><span class="p-stat-label">GUNS</span><div class="p-stat-track"><div class="p-stat-fill" style="width:${p.stats.firepower}%"></div></div></div>
          <div class="p-stat-row"><span class="p-stat-label">ARMOR</span><div class="p-stat-track"><div class="p-stat-fill" style="width:${p.stats.armor}%"></div></div></div>
        </div>
        <div class="plane-meta">
          <span>FOX-2 ×${p.maxMissiles}</span>
          <span>HULL ${p.hull}</span>
        </div>
      `;

      const prevCanvas = card.querySelector("canvas");
      const pctx = prevCanvas.getContext("2d");
      pctx.clearRect(0, 0, prevCanvas.width, prevCanvas.height);
      pctx.save();
      pctx.translate(122, 74);
      pctx.rotate(-0.32);
      drawAircraft(pctx, p.id, p.livery, { scale: 2.35, bank: 0.25, thrust: 0.9, time: 0.2 });
      pctx.restore();

      card.addEventListener("click", () => {
        selectedPlaneId = id;
        sound.init();
        sound.playHit();
        document.querySelectorAll(".plane-card").forEach((el) => {
          const active = el.dataset.planeId === id;
          el.classList.toggle("selected", active);
          el.setAttribute("aria-checked", active ? "true" : "false");
        });
      });

      planeSelectorEl.appendChild(card);
    }
  }

  // Create plane helper
  function createPlayer(planeId) {
    const spec = PLAYER_PLANES[planeId];
    return {
      spec,
      id: spec.id,
      x: 0,
      y: 0,
      angle: -Math.PI / 2,
      speed: spec.cruiseSpeed,
      bank: 0,
      hull: spec.hull,
      maxHull: spec.hull,
      boost: 100,
      boosting: false,
      heat: 0,
      overheated: false,
      fireCd: 0,
      muzzleFlash: 0,
      missiles: spec.maxMissiles,
      maxMissiles: spec.maxMissiles,
      missileRegenTimer: 0,
      missileCd: 0,
      lockTarget: null,
      lockProgress: 0,
      rollTimer: 0,      // active roll duration
      rollDuration: 0.48,
      rollCooldown: 0,
      invulnTimer: 0,
      radius: 17,
      trailLeft: [],
      trailRight: [],
      alive: true,
      outOfBounds: false,
    };
  }

  let aceVariantCursor = 0;

  function createEnemy(typeId, x, y, angle) {
    const baseSpec = ENEMY_TYPES[typeId];
    const esc = getEscalationStats(escalationTier);
    // Scaled spec clone per escalation tier so Ace Experts & Bosses grow much harder & stronger!
    const spec = {
      ...baseSpec,
      hull: Math.round(baseSpec.hull * esc.enemyHpMult),
      cruiseSpeed: Math.round(baseSpec.cruiseSpeed * esc.enemySpeedMult),
      maxSpeed: Math.round(baseSpec.maxSpeed * esc.enemySpeedMult),
      fireRate: +(baseSpec.fireRate * esc.enemyFireRateMult).toFixed(3),
      burstCooldown: +(baseSpec.burstCooldown * esc.enemyFireRateMult).toFixed(3),
      bulletDamage: Math.round(baseSpec.bulletDamage * esc.enemyDmgMult),
      missileCooldown: baseSpec.missileCooldown ? +(baseSpec.missileCooldown * esc.enemyFireRateMult).toFixed(2) : undefined,
      score: Math.round(baseSpec.score * esc.scoreMult),
    };

    let modelId = typeId;
    let livery = spec.livery;
    let callsign = spec.name;

    if (typeId === "boss_ace") {
      const realmKey = activeTerritory && activeTerritory.id ? activeTerritory.id : "ocean";
      const bv = (typeof BOSS_VARIANTS !== "undefined" && BOSS_VARIANTS[realmKey]) || null;
      modelId = bv ? bv.modelId : "boss_apex";
      livery = bv ? bv.livery : spec.livery;
      callsign = bv
        ? bv.callsign
        : realmKey === "space"
        ? "NOVA-OMEGA"
        : realmKey === "land"
        ? "VALKYR-0"
        : "PHANTOM-X";
    } else if (typeId === "ace") {
      const variants = typeof ACE_VARIANTS !== "undefined" && ACE_VARIANTS.length ? ACE_VARIANTS : null;
      if (variants) {
        const av = variants[(aceVariantCursor++) % variants.length];
        modelId = av.modelId;
        livery = av.livery;
        callsign = av.callsigns[Math.floor(Math.random() * av.callsigns.length)];
      } else {
        callsign = ACE_CALLSIGNS[Math.floor(Math.random() * ACE_CALLSIGNS.length)];
      }
    }

    return {
      id: Math.random().toString(36).slice(2),
      type: typeId,
      modelId,
      livery,
      spec,
      callsign,
      x,
      y,
      angle,
      speed: spec.cruiseSpeed,
      bank: 0,
      hull: spec.hull,
      maxHull: spec.hull,
      radius: spec.radius,
      fireCd: rand(0.5, 1.4),
      burstLeft: spec.burstCount,
      burstTimer: 0,
      muzzleFlash: 0,
      missileCd: spec.canMissile ? rand(typeId === "boss_ace" ? 2.4 : 4.5, typeId === "boss_ace" ? 3.8 : 7.5) : 999,
      flareCharges: typeId === "boss_ace" ? 10 + esc.tier : typeId === "ace" ? 6 + esc.tier : 0,
      evadeRollCd: 0,
      aceInvuln: 0,
      evadeTimer: 0,
      evadeDir: Math.random() > 0.5 ? 1 : -1,
      hitFlash: 0,
      rollTimer: 0,
      spawnAlertTimer: spec.canMissile ? SPAWN_ALERT_DURATION : 0,
      trailLeft: [],
      trailRight: [],
    };
  }

  // Attract-mode live dogfight in background on Start Screen
  function initDemoBattle() {
    demoPlanes = [];
    bullets = [];
    particles = [];
    ripples = [];
    missiles = [];
    flares = [];
    crates = [];
    floaters = [];

    const allies = [
      { id: "falcon", livery: PLAYER_PLANES.falcon.livery, team: "ally", a: 0 },
      { id: "raptor", livery: PLAYER_PLANES.raptor.livery, team: "ally", a: 2.1 },
    ];
    for (const al of allies) {
      demoPlanes.push({
        modelId: al.id,
        livery: al.livery,
        team: al.team,
        x: Math.cos(al.a) * 260,
        y: Math.sin(al.a) * 180,
        angle: al.a + 1.5,
        speed: 255,
        bank: 0,
        fireCd: rand(0.2, 0.7),
        trailLeft: [],
        trailRight: [],
        targetId: null,
      });
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.6;
      const isAce = i === 0;
      const t = isAce ? ENEMY_TYPES.ace : ENEMY_TYPES.scout;
      const demoAv = isAce && typeof ACE_VARIANTS !== "undefined" ? ACE_VARIANTS[Math.floor(Math.random() * ACE_VARIANTS.length)] : null;
      demoPlanes.push({
        modelId: demoAv ? demoAv.modelId : t.id,
        livery: demoAv ? demoAv.livery : t.livery,
        team: "enemy",
        x: Math.cos(a) * 420,
        y: Math.sin(a) * 260,
        angle: a + Math.PI,
        speed: isAce ? 265 : 225,
        bank: 0,
        fireCd: rand(0.3, 1.0),
        trailLeft: [],
        trailRight: [],
        targetId: null,
      });
    }
    cam.x = 0;
    cam.y = 0;
    cam.zoom = 0.92 * getBaseZoom();
  }

  // Start / Restart game (isMultiplayerMatch = true when launched from a room!)
  function startGame(isMultiplayerMatch = false) {
    sound.init();
    mode = "playing";
    startOverlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    gameoverOverlay.classList.add("hidden");
    if (mpOverlay) mpOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    if (!isMultiplayerMatch && net.room) {
      net.leaveRoom();
    }
    sound.setMusicDucked(false);
    missileAlertEl.classList.add("hidden");
    spawnAlertEl.classList.add("hidden");
    intermissionPanelEl.classList.add("hidden");
    spawnAlertTimer = 0;
    waveClearDelay = 0;
    waveClearedAnnounced = false;
    warpingToNext = null;
    realmTransition = null;
    escalationTier = 0;
    realmCycle = 1;
    revivedThisRun = false;
    respawnsLeft = 3;
    if (btnReviveAd) btnReviveAd.classList.add("hidden");
    leaderboardOverlay.classList.add("hidden");
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    try { window.focus(); canvas.focus({ preventScroll: true }); } catch (e) {}
    console.log("[SKYWARD_BOOT_RUN]", {
      inIframe: window.self !== window.top,
      cgEnv: typeof CG !== "undefined" ? CG.getEnvironment() : "none",
      controlMode,
      touchEnabled: controller.touchEnabled,
      padConnected: controller.connected,
      hasFocus: typeof document.hasFocus === "function" ? document.hasFocus() : null,
      activeEl: document.activeElement ? document.activeElement.tagName + "#" + document.activeElement.id : "none",
    });
    if (typeof CG !== "undefined") CG.gameplayStart();
    pilotCallsign = (pilotNameInput.value.trim() || pilotCallsign || "ACE-1").toUpperCase().slice(0, 12);
    localStorage.setItem(CALLSIGN_KEY, pilotCallsign);

    player = createPlayer(selectedPlaneId);
    enemies = [];
    bullets = [];
    missiles = [];
    flares = [];
    particles = [];
    ripples = [];
    crates = [];
    floaters = [];
    world.resetBases();
    fleet.reset();
    world.resetSeason();
    updateSeasonButton(world.getCurrentSeason());

    territories = createTerritories();
    activeTerritory = territories.find((t) => t.id === selectedTheaterId) || territories[0];
    warpingToNext = null;
    realmTransition = null;
    escalationTier = 0;
    realmCycle = 1;
    world.setTheater(activeTerritory.id);
    updateSeasonButton(world.getCurrentSeason());
    wave = 1;
    score = 0;
    kills = 0;
    aceKills = 0;
    shotsFired = 0;
    shotsHit = 0;
    combo = 1;
    comboTimer = 0;
    waveClearDelay = 0;
    hitstopTimer = 0;
    damageFlash = 0;
    autoFireActive = false;
    autoFireCooling = false;

    cam.x = player.x;
    cam.y = player.y;
    cam.zoom = 0.96 * getBaseZoom();
    cam.shake = 0;

    planeCallsignEl.textContent = player.spec.name;
    renderMissilePips();
    if (net.isActive() && net.getMode() === "pvp") {
      // Pure PvP Dogfight — no AI waves! Spread spawn angle per peer
      const idx = net.room ? net.room.players.findIndex((p) => p.id === net.myId) : 0;
      const a = (Math.max(0, idx) / Math.max(1, net.room ? net.room.players.length : 2)) * Math.PI * 2;
      player.x = Math.cos(a) * 520;
      player.y = Math.sin(a) * 520;
      player.angle = a + Math.PI;
      cam.x = player.x;
      cam.y = player.y;
      showBanner(`PVP · ROOM ${net.room.code}`, "DOGFIGHT ALL PILOTS");
    } else if (!net.isActive() || net.isHost()) {
      spawnTerritoryWave(activeTerritory);
    } else {
      showBanner(`CO-OP · ROOM ${net.room.code}`, "JOINING HOST SQUADRON");
    }
    updateHUD();
  }

  function spawnTerritoryWave(tz) {
    if (!tz || tz.captured) return;
    const localWave = tz.wavesCleared + 1; // 1, 2, 3, or 4 (Wave 4 = Apex Ace Boss!)
    tz.waveActive = true;
    activeTerritory = tz;

    // Escalating composition per wave — adds more Ace Experts as tiers climb!
    const t = escalationTier;
    const list = [];
    if (localWave === 4) {
      list.push("boss_ace");
      const escorts = t >= 2 ? Math.min(2, Math.floor(t / 2)) : 0;
      for (let i = 0; i < escorts; i++) list.push("ace");
    } else {
      const scouts = localWave === 1 ? 3 : localWave === 2 ? 4 : 4;
      const strikers = localWave === 1 ? (tz.id === "ocean" ? 0 : 1) : localWave === 2 ? 1 : 2;
      const baseAces = localWave === 3 ? (tz.id === "space" ? 2 : 1) : localWave === 2 && tz.id !== "ocean" ? 1 : 0;
      const extraAces =
        localWave === 1 ? (t >= 1 ? Math.min(2, t) : 0) :
        localWave === 2 ? Math.min(2, Math.floor((t + 1) / 2)) :
        Math.min(3, t);
      const aces = baseAces + extraAces;
      for (let i = 0; i < scouts; i++) list.push("scout");
      for (let i = 0; i < strikers; i++) list.push("striker");
      for (let i = 0; i < aces; i++) list.push("ace");
    }

    const tacticIdx = tz.tacticIndices[localWave - 1] ?? 0;
    const bearing = ((localWave * 1.85 + (tz.id === "land" ? 1.0 : tz.id === "space" ? 2.1 : 0)) % (Math.PI * 2)) - Math.PI;
    const plan = Tactics.planFormationSpawn(localWave, list, player.x, player.y, WORLD_RADIUS, tacticIdx, bearing);
    activeTacticLabel = localWave === 4 ? `APEX ACE BOSS · LV${t + 1}` : `${plan.tactic.label}${t > 0 ? ` · LV${t + 1}` : ""}`;
    waveClock = 0;
    wave = (realmCycle - 1) * 12 + territories.reduce((sum, x) => sum + x.wavesCleared, 0) + 1;

    let missileEnemyCount = 0;
    let hasAceSpawn = false;
    let firstThreatLabel = "";

    plan.slots.forEach((slot) => {
      const enemy = createEnemy(slot.typeId, slot.x, slot.y, slot.angle);
      enemy.tacticId = slot.tacticId;
      enemy.role = slot.role;
      enemy.groupSide = slot.groupSide;
      enemy.pairIdx = slot.pairIdx;
      enemy.slotIdx = slot.slotIdx;
      enemy.peelDelay = slot.peelDelay;
      enemy.bfm = "lead_pursuit";
      enemy.bfmTimer = rand(0.6, 1.8);
      enemy.maneuverLabel = "LEAD";
      enemies.push(enemy);
      if (enemy.spec.canMissile) {
        missileEnemyCount++;
        if (isAceClass(slot.typeId)) {
          hasAceSpawn = true;
          firstThreatLabel = slot.typeId === "boss_ace" ? `BOSS ${enemy.callsign} — FASTEST ACE` : enemy.callsign;
        } else if (!firstThreatLabel) {
          firstThreatLabel = "HEAVY INTERCEPTOR";
        }
      }
    });

    const cycleTag = realmCycle > 1 ? ` · TIER ${realmCycle}` : "";
    showBanner(
      localWave === 4 ? `⚠ ${tz.name}${cycleTag} · BOSS WAVE 4/4` : `${tz.name}${cycleTag} · WAVE ${localWave}/4`,
      activeTacticLabel,
      5.0
    );
    if (missileEnemyCount > 0) {
      triggerSpawnAlert(missileEnemyCount, hasAceSpawn, firstThreatLabel);
    }

    if (localWave >= 2) {
      spawnCrate(
        clamp(tz.x + rand(-240, 240), -WORLD_RADIUS * 0.78, WORLD_RADIUS * 0.78),
        clamp(tz.y + rand(-240, 240), -WORLD_RADIUS * 0.78, WORLD_RADIUS * 0.78)
      );
    }
  }

  function spawnCrate(x, y) {
    crates.push({
      x,
      y,
      life: 26,
      bob: rand(0, Math.PI * 2),
      kind: Math.random() > 0.35 ? "repair" : "ordnance",
    });
  }

  function showBanner(sub, title, duration = 2.4) {
    waveBannerSub.textContent = sub;
    waveBannerTitle.textContent = title;
    waveBannerEl.classList.remove("hidden");
    waveBannerEl.style.animation = "none";
    void waveBannerEl.offsetWidth;
    waveBannerEl.style.animation = "";
    bannerTimer = duration;
  }

  function triggerSpawnAlert(count, hasAce, label) {
    spawnAlertTimer = SPAWN_ALERT_DURATION;
    spawnAlertEl.classList.remove("hidden");
    spawnAlertEl.classList.toggle("ace", hasAce);
    if (hasAce) {
      spawnAlertTextEl.textContent =
        count > 1
          ? `MISSILE ACE + ${count - 1} THREAT${count > 2 ? "S" : ""} INBOUND`
          : `MISSILE ACE INBOUND — ${label}`;
    } else {
      spawnAlertTextEl.textContent =
        count > 1
          ? `${count} MISSILE ENEMIES INBOUND`
          : `MISSILE ENEMY INBOUND — ${label}`;
    }
    spawnAlertBarEl.style.transform = "scaleX(1)";
    sound.playThreatSpawn(hasAce);
  }

  function addFloater(x, y, text, color = "#fef08a", size = 14) {
    floaters.push({ x, y, text, color, size, life: 1.05, maxLife: 1.05, vy: -46 });
  }

  function renderMissilePips() {
    if (!player) return;
    missilePipsEl.innerHTML = "";
    for (let i = 0; i < player.maxMissiles; i++) {
      const pip = document.createElement("div");
      pip.className = "missile-pip" + (i < player.missiles ? " ready" : "");
      missilePipsEl.appendChild(pip);
    }
  }

  // Wingtip contrail ribbon updater
  function pushWingTrails(plane, wingSpan = 19, intense = false) {
    const cos = Math.cos(plane.angle);
    const sin = Math.sin(plane.angle);
    const back = -11;
    const bankScale = 1 - Math.abs(plane.bank || 0) * 0.22;
    const ly = -wingSpan * bankScale;
    const ry = wingSpan * bankScale;

    const lx = plane.x + cos * back - sin * ly;
    const lwy = plane.y + sin * back + cos * ly;
    const rx = plane.x + cos * back - sin * ry;
    const rwy = plane.y + sin * back + cos * ry;

    const maxLen = intense ? 24 : 18;
    plane.trailLeft.push({ x: lx, y: lwy, alpha: intense ? 0.55 : 0.26 });
    plane.trailRight.push({ x: rx, y: rwy, alpha: intense ? 0.55 : 0.26 });
    if (plane.trailLeft.length > maxLen) plane.trailLeft.shift();
    if (plane.trailRight.length > maxLen) plane.trailRight.shift();
  }

  function drawTrailRibbon(ctx, pts) {
    const n = pts.length;
    if (n < 2) return;
    // Batched into 3 alpha bands (cuts ~400 stroke calls/frame to ~6!)
    const split1 = Math.floor(n * 0.35);
    const split2 = Math.floor(n * 0.72);
    const baseAlpha = pts[n - 1].alpha || 0.3;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#f5fcff";

    const bands = [
      [1, split1, 0.28 * baseAlpha, 1.4],
      [Math.max(1, split1), split2, 0.6 * baseAlpha, 2.2],
      [Math.max(1, split2), n, baseAlpha, 3.0],
    ];
    for (let bi = 0; bi < 3; bi++) {
      const [start, end, alpha, lw] = bands[bi];
      if (start >= end) continue;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(pts[start - 1].x, pts[start - 1].y);
      for (let i = start; i < end; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Particle effects
  function spawnExplosion(x, y, scale = 1) {
    // Ocean ripple ring
    ripples.push({ x, y, r: 10 * scale, maxR: 92 * scale, life: 1.0, maxLife: 1.0 });

    // Shockwave ring
    particles.push({
      kind: "ring",
      x,
      y,
      r: 8 * scale,
      maxR: 64 * scale,
      life: 0.34,
      maxLife: 0.34,
      color: "#fef3c7",
    });

    // Core fiery blast & smoke
    const fireCount = Math.floor(14 * scale);
    for (let i = 0; i < fireCount; i++) {
      const a = rand(0, Math.PI * 2);
      const spd = rand(40, 210) * scale;
      particles.push({
        kind: "fire",
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: rand(7, 17) * scale,
        life: rand(0.28, 0.56),
        maxLife: 0.56,
        color: Math.random() > 0.4 ? "#fb923c" : "#fef08a",
      });
    }

    const smokeCount = Math.floor(12 * scale);
    for (let i = 0; i < smokeCount; i++) {
      const a = rand(0, Math.PI * 2);
      const spd = rand(18, 95) * scale;
      particles.push({
        kind: "smoke",
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: rand(10, 24) * scale,
        life: rand(0.65, 1.35),
        maxLife: 1.35,
        color: Math.random() > 0.5 ? "#334155" : "#475569",
      });
    }

    // Spinning metal debris shards
    const shardCount = Math.floor(9 * scale);
    for (let i = 0; i < shardCount; i++) {
      const a = rand(0, Math.PI * 2);
      const spd = rand(90, 290) * scale;
      particles.push({
        kind: "shard",
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        angle: rand(0, Math.PI * 2),
        spin: rand(-14, 14),
        len: rand(6, 13) * scale,
        life: rand(0.5, 1.0),
        maxLife: 1.0,
        color: i % 2 === 0 ? "#1e293b" : "#f59e0b",
      });
    }
  }

  function getShadowVector() {
    const season = world.getCurrentSeason ? world.getCurrentSeason().id : "day";
    if (season === "dusk") return { ox: 72, oy: 32, alpha: 0.22, scale: 0.94, color: "12, 18, 30" };
    if (season === "night") return { ox: 26, oy: 32, alpha: 0.14, scale: 0.92, color: "4, 10, 20" };
    if (season === "rain") return { ox: 28, oy: 36, alpha: 0.16, scale: 0.94, color: "8, 18, 28" };
    if (season === "winter") return { ox: 46, oy: 44, alpha: 0.20, scale: 0.92, color: "14, 30, 52" };
    return { ox: 42, oy: 50, alpha: 0.24, scale: 0.90, color: "6, 20, 34" };
  }

  function spawnSpark(x, y, vx, vy, color = "#fef08a") {
    particles.push({
      kind: "spark",
      x,
      y,
      vx: vx + rand(-90, 90),
      vy: vy + rand(-90, 90),
      life: rand(0.14, 0.28),
      maxLife: 0.28,
      color,
    });
  }

  function spawnSmokePuff(x, y, r = 6, color = "rgba(51,65,85,0.65)", life = 0.65) {
    if (particles.length >= MAX_PARTICLES) return;
    particles.push({
      kind: "smoke",
      x,
      y,
      vx: rand(-14, 14),
      vy: rand(-14, 14),
      r,
      life,
      maxLife: life,
      color,
    });
  }

  function deployFlares(plane, isPlayer) {
    const count = 6;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const spreadA = plane.angle + Math.PI + side * rand(0.35, 1.05);
      const spd = rand(85, 175);
      flares.push({
        x: plane.x - Math.cos(plane.angle) * 14,
        y: plane.y - Math.sin(plane.angle) * 14,
        vx: Math.cos(spreadA) * spd,
        vy: Math.sin(spreadA) * spd,
        owner: isPlayer ? "player" : "enemy",
        life: rand(1.7, 2.3),
        maxLife: 2.3,
      });
    }
    if (isPlayer) {
      sound.playFlare();
      addFloater(plane.x, plane.y - 24, "FLARES!", "#fff7ed", 12);
      if (net.isActive()) net.sendFlare(plane.x, plane.y, plane.angle);
    }
  }

  function firePlayerMissile() {
    if (!player || !player.alive) return;
    if (player.missiles <= 0 || player.missileCd > 0) return;

    player.missiles--;
    player.missileCd = 0.36;
    renderMissilePips();

    const locked = player.lockTarget && player.lockProgress >= 1 ? player.lockTarget : null;
    const angle = player.angle;
    const kind =
      player.id === "raptor"
        ? "stealth_amraam"
        : player.id === "hornet"
        ? "heavy_rocket"
        : "sidewinder";

    const railSide = player.missiles % 2 === 0 ? -1 : 1;
    const spawnX = player.x + Math.cos(angle) * 18 - Math.sin(angle) * railSide * 13;
    const spawnY = player.y + Math.sin(angle) * 18 + Math.cos(angle) * railSide * 13;

    const specs = {
      sidewinder: { maxSpeed: 655, turnRate: locked ? 4.6 : 2.2, damage: 78, life: 4.8 },
      stealth_amraam: { maxSpeed: 760, turnRate: locked ? 5.1 : 2.6, damage: 74, life: 5.2 },
      heavy_rocket: { maxSpeed: 590, turnRate: locked ? 3.8 : 1.9, damage: 108, life: 5.0 },
    }[kind];

    const esc = getEscalationStats(escalationTier);
    const maxEnemyMslDmg = Math.round(34 * esc.enemyMissileDmgMult);
    const playerMslDmg = Math.max(
      Math.round(specs.damage * esc.playerMissileMult),
      Math.ceil(maxEnemyMslDmg * 1.5) // User missiles ALWAYS hit harder than enemy missiles!
    );

    missiles.push({
      x: spawnX,
      y: spawnY,
      angle,
      speed: player.speed + 140,
      maxSpeed: specs.maxSpeed,
      turnRate: specs.turnRate,
      owner: "player",
      kind,
      target: locked,
      targetType: locked ? "enemy" : null,
      life: specs.life,
      damage: playerMslDmg,
      smokeTimer: 0,
      ringTimer: 0,
      spoofed: false,
    });

    // Launch backblast smoke ring behind wing rail
    particles.push({
      kind: "ring",
      x: spawnX - Math.cos(angle) * 14,
      y: spawnY - Math.sin(angle) * 14,
      r: 4,
      maxR: kind === "heavy_rocket" ? 36 : 24,
      life: 0.28,
      maxLife: 0.28,
      color: kind === "stealth_amraam" ? "#7dd3fc" : kind === "heavy_rocket" ? "#fed7aa" : "#ffffff",
    });
    for (let i = 0; i < 4; i++) {
      spawnSmokePuff(
        spawnX - Math.cos(angle) * (10 + i * 5),
        spawnY - Math.sin(angle) * (10 + i * 5),
        kind === "heavy_rocket" ? 8 : 5.5,
        "rgba(241, 245, 249, 0.72)",
        0.52
      );
    }

    sound.playMissileLaunch();
    if (net.isActive()) net.sendMissile(spawnX, spawnY, angle, kind, null);
    controller.rumble(0.45, 130);
    cam.shake = Math.min(10, cam.shake + (kind === "heavy_rocket" ? 5 : 3.5));
    const callout =
      kind === "stealth_amraam"
        ? "FOX-3!"
        : kind === "heavy_rocket"
        ? "HEAVY AWAY!"
        : locked
        ? "FOX-2!"
        : "AWAY!";
    addFloater(player.x, player.y - 26, callout, kind === "stealth_amraam" ? "#7dd3fc" : "#fde68a", 13);

    // Ace AI reaction: pop flares rapidly on locked missiles!
    if (locked && locked.flareCharges > 0 && Math.random() < 0.9) {
      locked._pendingFlare = 0.28;
    }

    player.lockProgress = 0;
  }

  function fireEnemyMissile(enemy) {
    if (!player || !player.alive) return;
    const a = enemy.angle;
    const esc = getEscalationStats(escalationTier);
    const baseEnemyMslDmg = enemy.type === "boss_ace" ? 34 : enemy.type === "ace" ? 28 : 24;
    missiles.push({
      x: enemy.x + Math.cos(a) * 18,
      y: enemy.y + Math.sin(a) * 18,
      angle: a,
      speed: enemy.speed + 80,
      maxSpeed: Math.round((enemy.type === "boss_ace" ? 610 : enemy.type === "ace" ? 560 : 470) * Math.min(1.25, 1 + esc.tier * 0.04)),
      turnRate: enemy.type === "boss_ace" ? 3.7 : enemy.type === "ace" ? 3.45 : 2.55,
      owner: "enemy",
      kind: "enemy_seeker",
      target: player,
      targetType: "player",
      life: 4.4,
      damage: Math.round(baseEnemyMslDmg * esc.enemyMissileDmgMult),
      smokeTimer: 0,
      ringTimer: 0,
      spoofed: false,
    });
    particles.push({
      kind: "ring",
      x: enemy.x - Math.cos(a) * 10,
      y: enemy.y - Math.sin(a) * 10,
      r: 3,
      maxR: 22,
      life: 0.25,
      maxLife: 0.25,
      color: "#fca5a5",
    });
    sound.playMissileLaunch();
    addFloater(enemy.x, enemy.y - 22, "FOX-2!", "#fca5a5", 11);
  }

  function triggerBarrelRoll() {
    if (!player || !player.alive) return;
    if (player.rollCooldown > 0 || player.rollTimer > 0) return;
    player.rollTimer = player.rollDuration;
    player.rollCooldown = player.spec.rollCooldown;
    player.invulnTimer = 0.48;
    deployFlares(player, true);
  }

  // Input listeners (capture phase + e.code fallback + iframe focus reclaim for CrazyGames QA & portals)
  const CODE_KEY_MAP = {
    KeyW: "w",
    KeyA: "a",
    KeyS: "s",
    KeyD: "d",
    ArrowUp: "arrowup",
    ArrowDown: "arrowdown",
    ArrowLeft: "arrowleft",
    ArrowRight: "arrowright",
    Space: " ",
    ShiftLeft: "shift",
    ShiftRight: "shift",
  };

  const KEYCODE_MAP = {
    87: "w",
    65: "a",
    83: "s",
    68: "d",
    38: "arrowup",
    40: "arrowdown",
    37: "arrowleft",
    39: "arrowright",
    32: " ",
    16: "shift",
  };

  window.addEventListener("pointerdown", (e) => {
    if (e.target !== pilotNameInput) {
      try { window.focus(); canvas.focus({ preventScroll: true }); } catch (err) {}
    }
  });

  function onKeyDown(e) {
    if (!e.repeat) {
      console.log("[SKYWARD_KEY]", {
        ev: "down",
        key: e.key,
        code: e.code,
        keyCode: e.keyCode,
        ctrl: e.ctrlKey,
        meta: e.metaKey,
        mode,
        controlMode,
        hasFocus: typeof document.hasFocus === "function" ? document.hasFocus() : null,
        activeEl: document.activeElement ? document.activeElement.tagName + "#" + document.activeElement.id : "none",
        padActive: controller.state.active,
      });
    }
    // Allow browser shortcuts (Ctrl/Cmd+W, Ctrl/Cmd+R, etc.) undisturbed
    if (e.ctrlKey || e.metaKey) return;
    // Allow normal typing inside callsign input
    if (document.activeElement === pilotNameInput) {
      if (e.key === "Escape") pilotNameInput.blur();
      return;
    }
    const k = e.key ? e.key.toLowerCase() : "";
    const mappedCode = CODE_KEY_MAP[e.code] || KEYCODE_MAP[e.keyCode || e.which];
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k) || mappedCode === " " || (mappedCode && mappedCode.startsWith("arrow"))) {
      e.preventDefault();
    }
    if (k) keys[k] = true;
    if (mappedCode) keys[mappedCode] = true;
    // AZERTY convenience: Z key also acts as W throttle alongside Arrow keys
    if (k === "z") keys["w"] = true;

    if (!leaderboardOverlay.classList.contains("hidden")) {
      if (k === "escape" || k === "enter") closeLeaderboard();
      return;
    }

    if (mode === "menu" && (k === "enter" || k === " ")) {
      startGame();
      return;
    }
    if (mode === "gameover" && (k === "enter" || k === "r")) {
      startGame();
      return;
    }
    if (k === "p" || k === "escape") {
      if (mode === "playing") togglePause(true);
      else if (mode === "paused") togglePause(false);
      return;
    }
    if (mode !== "playing") return;

    sound.init();
    if (k === "e" || k === "f" || e.code === "KeyE" || e.code === "KeyF") {
      firePlayerMissile();
    } else if (k === "q" || k === "c" || e.code === "KeyC") {
      triggerBarrelRoll();
    } else if (k === "m" || e.code === "KeyM") {
      setControlMode(controlMode === "keyboard" ? "mouse" : "keyboard");
    } else if (k === "g" || e.code === "KeyG") {
      toggleAutoFire();
    } else if (k === "t" || e.code === "KeyT") {
      handleCycleSeason();
    } else if (k === "n" || e.code === "KeyN") {
      if (waveClearDelay > 0 && enemies.length === 0) launchNextWaveNow();
    }
  }

  function onKeyUp(e) {
    console.log("[SKYWARD_KEY]", {
      ev: "up",
      key: e.key,
      code: e.code,
      keyCode: e.keyCode,
      mode,
    });
    const k = e.key ? e.key.toLowerCase() : "";
    const mappedCode = CODE_KEY_MAP[e.code] || KEYCODE_MAP[e.keyCode || e.which];
    if (k) keys[k] = false;
    if (mappedCode) keys[mappedCode] = false;
    if (k === "z") keys["w"] = false;
  }

  document.addEventListener("keydown", onKeyDown, { capture: true });
  document.addEventListener("keyup", onKeyUp, { capture: true });

  function clearInputsAndSilence(reason = "blur") {
    const held = Object.keys(keys).filter((k) => keys[k]);
    const hasFocus = typeof document.hasFocus === "function" ? document.hasFocus() : null;
    if (held.length || mode === "playing") {
      console.log("[SKYWARD_FOCUS]", { reason, mode, heldKeysCleared: held, hasFocus });
    }
    for (const k in keys) keys[k] = false;
    mouse.down = false;
    mouse.rightDown = false;
    sound.updateEngine(false, 0.5, false);
  }

  window.addEventListener("blur", () => clearInputsAndSilence("window_blur"));

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearInputsAndSilence("tab_hidden");
      sound.setSuspended(true);
      if (mode === "playing") togglePause(true);
    } else {
      console.log("[SKYWARD_FOCUS]", { reason: "tab_visible", mode, hasFocus: typeof document.hasFocus === "function" ? document.hasFocus() : null });
      sound.setSuspended(false);
    }
  });

  canvas.addEventListener("mousemove", (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });

  canvas.addEventListener("mousedown", (e) => {
    if (mode !== "playing") return;
    sound.init();
    if (e.button === 0) {
      mouse.down = true;
    } else if (e.button === 2) {
      mouse.rightDown = true;
      firePlayerMissile();
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 0) mouse.down = false;
    if (e.button === 2) mouse.rightDown = false;
  });

  canvas.addEventListener("contextmenu", (e) => {
    if (mode === "playing") e.preventDefault();
  });

  // UI Buttons
  btnLaunch.addEventListener("click", () => startGame(false));
  btnModeKeyboard.addEventListener("click", () => setControlMode("keyboard"));
  btnModeMouse.addEventListener("click", () => setControlMode("mouse"));
  function toggleAutoFire() {
    autoFireEnabled = !autoFireEnabled;
    btnAutofireToggle.classList.toggle("active", autoFireEnabled);
    btnAutofireToggle.textContent = autoFireEnabled ? "AUTO" : "MAN";
    if (!autoFireEnabled) autoFireActive = false;
    if (player && player.alive && mode === "playing") {
      addFloater(
        player.x,
        player.y - 28,
        autoFireEnabled ? "AUTO-FIRE ON" : "AUTO-FIRE OFF",
        autoFireEnabled ? "#6ee7b7" : "#cbd5e1",
        11
      );
    }
  }

  function updateSeasonButton(season) {
    if (!btnSeasonToggle || !season) return;
    if (world.theater === "space") {
      btnSeasonToggle.classList.add("hidden");
      return;
    }
    btnSeasonToggle.classList.remove("hidden");
    btnSeasonToggle.textContent = season.label;
    btnSeasonToggle.className = "icon-btn season-btn " + season.id;
    sound.setSeason(season.id);
  }

  function handleCycleSeason() {
    if (world.theater === "space") return;
    const next = world.cycleSeason();
    updateSeasonButton(next);
  }

  function startRealmTransition(nextTz) {
    if (!nextTz || realmTransition) return;
    warpingToNext = null;
    waveClearDelay = 0;
    waveClearedAnnounced = false;
    intermissionPanelEl.classList.add("hidden");
    const theme =
      nextTz.id === "space"
        ? { rgb: "6, 11, 32", accent: "#7dd3fc", streak: "#e0f2fe", verb: "ASCENDING TO" }
        : nextTz.id === "land"
        ? { rgb: "120, 74, 42", accent: "#fde68a", streak: "#fef3c7", verb: "DESCENDING TO" }
        : { rgb: "11, 82, 122", accent: "#6ee7b7", streak: "#e0f7ff", verb: "DIVING INTO" };
    const streaks = [];
    for (let i = 0; i < 42; i++) {
      streaks.push({
        angle: (i / 42) * Math.PI * 2 + rand(-0.06, 0.06),
        offset: rand(0.05, 0.65),
        len: rand(70, 200),
        speed: rand(0.85, 1.55),
        width: rand(1.4, 3.2),
      });
    }
    realmTransition = {
      nextTz,
      t: 0,
      duration: 2.3,
      swapped: false,
      theme,
      streaks,
    };
    sound.playWaveClear();
    if (player && player.alive) {
      player.invulnTimer = 2.6;
    }
  }

  function enterNextRealm(nextTz) {
    warpingToNext = null;
    waveClearDelay = 0;
    waveClearedAnnounced = false;
    intermissionPanelEl.classList.add("hidden");
    activeTerritory = nextTz;
    selectedTheaterId = nextTz.id;
    world.setTheater(nextTz.id);
    updateSeasonButton(world.getCurrentSeason());
    fleet.reset();
    bullets = [];
    missiles = [];
    flares = [];
    crates = [];
    particles = [];
    ripples = [];
    player.x = 0;
    player.y = 0;
    applyPlayerTierUpgrades(true);
    player.boost = 100;
    player.invulnTimer = 2.0;
    player.trailLeft = [];
    player.trailRight = [];
    lastCloudOpStr = "0";
    cloudVeil.style.opacity = "0";
    cloudVeil.style.visibility = "hidden";
    lastDamageOpStr = "0";
    damageVignette.style.opacity = "0";
    damageVignette.style.visibility = "hidden";
    cam.x = 0;
    cam.y = 0;
    renderMissilePips();
    spawnTerritoryWave(nextTz);
  }

  function drawRealmTransition(ctx) {
    const tr = realmTransition;
    if (!tr) return;
    const half = tr.duration * 0.5;
    const p = tr.t / tr.duration; // 0 -> 1
    // Smooth ease-in-out envelope: 0 -> 1 at midpoint -> 0 at end
    const alpha = tr.t <= half
      ? Math.pow(tr.t / half, 1.35)
      : Math.pow(Math.max(0, 1 - (tr.t - half) / half), 1.45);
    const radialReach = Math.hypot(viewW, viewH) * 0.58;
    const cx = viewW * 0.5;
    const cy = viewH * 0.5;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Rich themed atmosphere fade veil
    ctx.fillStyle = `rgba(${tr.theme.rgb}, ${Math.min(1, alpha * 1.06).toFixed(3)})`;
    ctx.fillRect(0, 0, viewW, viewH);

    // Radial hyperspace / atmospheric dive speed lines
    ctx.strokeStyle = tr.theme.streak;
    ctx.globalAlpha = clamp(alpha * 0.78, 0, 0.8);
    ctx.lineCap = "round";
    ctx.beginPath();
    const prog = tr.t <= half ? tr.t / half : (tr.t - half) / half;
    for (let i = 0; i < tr.streaks.length; i++) {
      const s = tr.streaks[i];
      const base = ((s.offset + prog * s.speed * 0.85) % 1.0);
      const r0 = base * radialReach * (0.35 + alpha * 0.75);
      const r1 = r0 + s.len * (0.45 + alpha * 1.05);
      const ca = Math.cos(s.angle);
      const sa = Math.sin(s.angle);
      ctx.moveTo(cx + ca * r0, cy + sa * r0);
      ctx.lineTo(cx + ca * r1, cy + sa * r1);
    }
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Soft glowing horizon pulse right around the midpoint swap
    if (alpha > 0.55) {
      const bloom = (alpha - 0.55) / 0.45;
      ctx.globalAlpha = bloom * 0.24;
      ctx.fillStyle = tr.theme.accent;
      ctx.beginPath();
      ctx.arc(cx, cy, radialReach * (0.18 + bloom * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp realm arrival title card & slim warp progress bar
    ctx.globalAlpha = clamp(alpha * 1.25, 0, 1);
    ctx.textAlign = "center";
    ctx.font = "800 13px ui-monospace, monospace";
    ctx.fillStyle = tr.theme.accent;
    ctx.fillText(tr.theme.verb, cx, cy - 28);
    ctx.font = "900 40px ui-monospace, monospace";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(tr.nextTz.name, cx, cy + 16);

    const barW = 220;
    const barH = 4;
    ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
    ctx.fillRect(cx - barW / 2, cy + 36, barW, barH);
    ctx.fillStyle = tr.theme.accent;
    ctx.fillRect(cx - barW / 2, cy + 36, barW * clamp(p, 0, 1), barH);

    ctx.restore();
  }

  function launchNextWaveNow() {
    if (mode !== "playing" || !player || !player.alive) return;
    if (enemies.length > 0) return;
    if (realmTransition) return;
    if (warpingToNext) {
      startRealmTransition(warpingToNext);
      return;
    }
    if (!activeTerritory || activeTerritory.captured) return;
    waveClearDelay = 0;
    waveClearedAnnounced = false;
    intermissionPanelEl.classList.add("hidden");
    player.missiles = player.maxMissiles;
    player.hull = Math.min(player.maxHull, player.hull + 20);
    renderMissilePips();
    spawnTerritoryWave(activeTerritory);
  }

  function setSelectedTheater(id) {
    selectedTheaterId = id;
    world.setTheater(id);
    updateSeasonButton(world.getCurrentSeason());
    fleet.reset();
    btnMapOcean.classList.toggle("active", id === "ocean");
    btnMapLand.classList.toggle("active", id === "land");
    btnMapSpace.classList.toggle("active", id === "space");
  }

  btnMapOcean.addEventListener("click", () => setSelectedTheater("ocean"));
  btnMapLand.addEventListener("click", () => setSelectedTheater("land"));
  btnMapSpace.addEventListener("click", () => setSelectedTheater("space"));
  btnSkipWave.addEventListener("click", launchNextWaveNow);
  btnSeasonToggle.addEventListener("click", handleCycleSeason);
  btnAutofireToggle.addEventListener("click", toggleAutoFire);
  btnCtrlToggle.addEventListener("click", () => {
    setControlMode(controlMode === "keyboard" ? "mouse" : "keyboard");
  });
  btnBgm.addEventListener("click", () => {
    sound.init();
    const bgmMuted = sound.toggleMusic();
    btnBgm.classList.toggle("active", !bgmMuted);
    btnBgm.classList.toggle("muted", bgmMuted);
  });
  btnMute.addEventListener("click", () => {
    sound.init();
    const muted = sound.toggleMute();
    btnMute.classList.toggle("muted", muted);
  });
  btnPause.addEventListener("click", () => {
    if (mode === "playing") togglePause(true);
    else if (mode === "paused") togglePause(false);
  });
  btnResume.addEventListener("click", () => togglePause(false));
  btnPauseHangar.addEventListener("click", returnToHangar);
  function runWithAd(type, onDone) {
    if (adActive || typeof CG === "undefined" || !CG.isAdSupported()) {
      if (onDone) onDone(false);
      return;
    }
    adActive = true;
    const prevMuted = sound.muted;
    CG.gameplayStop();
    CG.requestAd(
      type,
      () => {
        sound.setMuted(true);
      },
      (ok) => {
        adActive = false;
        sound.setMuted(prevMuted);
        if (onDone) onDone(ok);
      }
    );
  }

  function reviveFromAd() {
    if (!player) return;
    revivedThisRun = true;
    gameoverOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    mode = "playing";
    player.alive = true;
    player.hull = player.maxHull;
    player.missiles = player.maxMissiles;
    player.invulnTimer = 3.2;
    player.boost = 100;
    player.heat = 0;
    player.overheated = false;
    sound.setMusicDucked(false);
    renderMissilePips();
    updateHUD();
    addFloater(player.x, player.y - 30, "REINFORCED!", "#6ee7b7", 17);
    if (typeof CG !== "undefined") CG.gameplayStart();
  }

  if (btnReviveAd) {
    btnReviveAd.addEventListener("click", () => {
      runWithAd("rewarded", (ok) => {
        if (ok) reviveFromAd();
      });
    });
  }
  btnRelaunch.addEventListener("click", () => {
    if (typeof CG !== "undefined" && CG.isAdSupported() && runsCompleted > 0 && runsCompleted % 2 === 0) {
      runWithAd("midgame", () => startGame(false));
    } else {
      startGame(false);
    }
  });
  btnHangar.addEventListener("click", returnToHangar);
  btnOpenLb.addEventListener("click", openLeaderboard);
  if (btnOpenMp && mpOverlay) {
    btnOpenMp.addEventListener("click", () => {
      sound.init();
      mpErrorEl.classList.add("hidden");
      mpOverlay.classList.remove("hidden");
      renderMpRoom(net.room);
      controller.ensureFocus();
    });
    btnMpClose.addEventListener("click", () => mpOverlay.classList.add("hidden"));
    mpModeCoop.addEventListener("click", () => {
      mpSelectedMode = "coop";
      mpModeCoop.classList.add("active");
      mpModePvp.classList.remove("active");
    });
    mpModePvp.addEventListener("click", () => {
      mpSelectedMode = "pvp";
      mpModePvp.classList.add("active");
      mpModeCoop.classList.remove("active");
    });
    btnMpCreate.addEventListener("click", async () => {
      try {
        mpErrorEl.classList.add("hidden");
        const name = (pilotNameInput.value.trim() || pilotCallsign || "ACE-1").toUpperCase().slice(0, 12);
        await net.createRoom(name, selectedPlaneId, mpSelectedMode, selectedTheaterId);
      } catch (e) {
        showMpError("Server needs Node.js (run: node server.js)");
      }
    });
    btnMpJoin.addEventListener("click", async () => {
      const code = (mpCodeInput.value || "").trim().toUpperCase();
      if (code.length < 3) { showMpError("Enter a valid room code"); return; }
      try {
        mpErrorEl.classList.add("hidden");
        const name = (pilotNameInput.value.trim() || pilotCallsign || "PILOT").toUpperCase().slice(0, 12);
        await net.joinRoom(code, name, selectedPlaneId);
      } catch (e) {
        showMpError("Server needs Node.js (run: node server.js)");
      }
    });
    btnMpStart.addEventListener("click", () => net.startMatch());
    btnMpLeave.addEventListener("click", () => net.leaveRoom());
    mpCodeInput.addEventListener("input", () => {
      mpCodeInput.value = mpCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    });
  }
  btnGoLb.addEventListener("click", openLeaderboard);
  btnLbClose.addEventListener("click", closeLeaderboard);

  function togglePause(pause) {
    if (pause && mode === "playing") {
      mode = "paused";
      pauseOverlay.classList.remove("hidden");
      document.getElementById("pause-wave").textContent = wave;
      document.getElementById("pause-score").textContent = score.toLocaleString();
      document.getElementById("pause-kills").textContent = kills;
      sound.updateEngine(false, 0.5, false);
      sound.setMusicDucked(true);
      if (typeof CG !== "undefined") CG.gameplayStop();
    } else if (!pause && mode === "paused") {
      mode = "playing";
      pauseOverlay.classList.add("hidden");
      sound.setMusicDucked(false);
      if (document.activeElement && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
      try { window.focus(); canvas.focus({ preventScroll: true }); } catch (e) {}
      if (typeof CG !== "undefined") CG.gameplayStart();
    }
  }

  function returnToHangar() {
    if (typeof CG !== "undefined") CG.gameplayStop();
    mode = "menu";
    hud.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    gameoverOverlay.classList.add("hidden");
    missileAlertEl.classList.add("hidden");
    spawnAlertEl.classList.add("hidden");
    intermissionPanelEl.classList.add("hidden");
    spawnAlertTimer = 0;
    waveClearDelay = 0;
    waveClearedAnnounced = false;
    warpingToNext = null;
    realmTransition = null;
    escalationTier = 0;
    realmCycle = 1;
    respawnsLeft = 3;
    startOverlay.classList.remove("hidden");
    buildPlaneSelector();
    cloudVeil.style.opacity = 0;
    damageVignette.style.opacity = 0;
    sound.updateEngine(false, 0.5, false);
    sound.setMusicDucked(false);
    bestScoreBadge.textContent = `BEST ${bestScore.toLocaleString()}`;
    world.resetBases();
    fleet.reset();
    initDemoBattle();
    controller.ensureFocus();
  }

  function triggerGameOver(isVictory = false) {
    if (typeof CG !== "undefined") CG.gameplayStop();
    runsCompleted++;
    mode = "gameover";
    hud.classList.add("hidden");
    missileAlertEl.classList.add("hidden");
    spawnAlertEl.classList.add("hidden");
    intermissionPanelEl.classList.add("hidden");
    spawnAlertTimer = 0;
    waveClearDelay = 0;
    waveClearedAnnounced = false;
    gameoverOverlay.classList.remove("hidden");
    if (btnReviveAd) {
      const canRevive = !isVictory && !revivedThisRun && typeof CG !== "undefined" && CG.isAdSupported();
      btnReviveAd.classList.toggle("hidden", !canRevive);
    }
    sound.updateEngine(false, 0.5, false);
    sound.setMusicDucked(true);

    const goEyebrow = document.getElementById("go-eyebrow");
    const goTitle = document.getElementById("go-title");
    if (goEyebrow && goTitle) {
      if (isVictory) {
        goEyebrow.textContent = "ALL 3 SECTORS CAPTURED";
        goEyebrow.className = "modal-eyebrow accent-text";
        goTitle.textContent = "VICTORY!";
      } else {
        goEyebrow.textContent = "AIRCRAFT LOST";
        goEyebrow.className = "modal-eyebrow danger-text";
        goTitle.textContent = "SHOT DOWN";
      }
    }

    if (score > bestScore) {
      const hadPrev = bestScore > 0;
      bestScore = score;
      localStorage.setItem(BEST_KEY, String(bestScore));
      if (hadPrev && typeof CG !== "undefined") CG.happytime();
    }

    const rank = recordLeaderboardEntry({
      name: pilotCallsign || "ACE-1",
      jet: player ? player.spec.name : PLAYER_PLANES[selectedPlaneId].name,
      wave,
      kills,
      score,
    });
    if (rank > 0) {
      goRankBanner.textContent =
        rank === 1
          ? `NEW #1 TOP PILOT — ${pilotCallsign}!`
          : `RANKED #${rank} ON LEADERBOARD`;
      goRankBanner.classList.remove("hidden");
    } else {
      goRankBanner.classList.add("hidden");
    }

    const accuracy = shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : 0;
    document.getElementById("go-score").textContent = score.toLocaleString();
    document.getElementById("go-best").textContent = bestScore.toLocaleString();
    document.getElementById("go-wave").textContent = wave;
    document.getElementById("go-kills").textContent = kills;
    document.getElementById("go-accuracy").textContent = `${accuracy}%`;
    document.getElementById("go-aces").textContent = aceKills;
  }

  // Main update loop
  function updatePlayer(dt) {
    const p = player;
    const spec = p.spec;

    // Timers
    if (p.fireCd > 0) p.fireCd -= dt;
    if (p.muzzleFlash > 0) p.muzzleFlash -= dt;
    if (p.missileCd > 0) p.missileCd -= dt;
    if (p.rollCooldown > 0) p.rollCooldown = Math.max(0, p.rollCooldown - dt);
    if (p.rollTimer > 0) p.rollTimer = Math.max(0, p.rollTimer - dt);
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.regenDelay > 0) p.regenDelay = Math.max(0, p.regenDelay - dt);

    // Health regeneration: slow passive trickle (2.2 HP/s after brief out-of-combat delay),
    // much faster repair (14 HP/s) when flying inside an operational player-captured island/base!
    if (p.hull < p.maxHull) {
      let insideFriendlyIsland = false;
      for (const isl of world.islands) {
        if (isl.capturable && isl.owner === "player" && isl.level >= 1 && !isl.destroyed) {
          if (Math.hypot(p.x - isl.x, p.y - isl.y) <= isl.captureRadius) {
            insideFriendlyIsland = true;
            break;
          }
        }
      }
      if (insideFriendlyIsland) {
        p.hull = Math.min(p.maxHull, p.hull + 14 * dt);
        p.healFloaterCd = (p.healFloaterCd || 0) - dt;
        if (p.healFloaterCd <= 0) {
          p.healFloaterCd = 1.4;
          addFloater(p.x, p.y - 26, "+REPAIR", "#6ee7b7", 11);
        }
      } else if (p.regenDelay <= 0) {
        p.hull = Math.min(p.maxHull, p.hull + 2.2 * dt);
      }
    }

    // Slow missile recharge (keeps dogfights exciting)
    if (p.missiles < p.maxMissiles) {
      p.missileRegenTimer += dt;
      if (p.missileRegenTimer >= 12) {
        p.missileRegenTimer = 0;
        p.missiles++;
        renderMissilePips();
        addFloater(p.x, p.y - 24, "+1 FOX-2", "#bae6fd", 11);
      }
    } else {
      p.missileRegenTimer = 0;
    }

    // Steering input (Keyboard / Mouse Steer / Gamepad Left Stick & D-Pad)
    let turnInput = 0;
    const padState = controller.state;
    const brakeHeld = keys["s"] || keys["arrowdown"] || (padState.active && padState.brake);
    const throttleHeld = keys["w"] || keys["arrowup"] || (padState.active && padState.throttle);
    const boostKey = keys["shift"] || keys["x"] || (padState.active && padState.boost);

    if (padState.active && padState.hasVector) {
      // Smooth vector steering toward Left Stick / D-Pad direction
      const desired = Math.atan2(padState.steerY, padState.steerX);
      const diff = normalizeAngle(desired - p.angle);
      turnInput = clamp(diff * 2.6, -1, 1);
    } else if (controlMode === "mouse") {
      const worldMx = cam.x + (mouse.x - viewW / 2) / cam.zoom;
      const worldMy = cam.y + (mouse.y - viewH / 2) / cam.zoom;
      const desired = Math.atan2(worldMy - p.y, worldMx - p.x);
      const diff = normalizeAngle(desired - p.angle);
      turnInput = clamp(diff * 2.5, -1, 1);
      // Allow manual override with A/D too
      if (keys["a"] || keys["arrowleft"]) turnInput = -1;
      if (keys["d"] || keys["arrowright"]) turnInput = 1;
    } else {
      if (keys["a"] || keys["arrowleft"]) turnInput -= 1;
      if (keys["d"] || keys["arrowright"]) turnInput += 1;
    }

    const activeSteerKeys = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].filter((k) => keys[k]);
    const steerSig = `${activeSteerKeys.join(",")}|${Math.round(turnInput * 10)}|${padState.active ? 1 : 0}`;
    if (steerSig !== p._lastDebugSteerSig) {
      p._lastDebugSteerSig = steerSig;
      if (activeSteerKeys.length || Math.abs(turnInput) > 0.05) {
        console.log("[SKYWARD_STEER]", {
          keys: activeSteerKeys,
          turnInput: +turnInput.toFixed(2),
          controlMode,
          padActive: padState.active,
          padHasVector: padState.hasVector,
        });
      }
    }

    // Soft return nudge if flying outside combat sector
    const distFromOrigin = Math.hypot(p.x, p.y);
    p.outOfBounds = distFromOrigin > WORLD_RADIUS - 30;
    if (distFromOrigin > WORLD_RADIUS + 40) {
      const toCenter = Math.atan2(-p.y, -p.x);
      const diff = normalizeAngle(toCenter - p.angle);
      turnInput = clamp(turnInput + clamp(diff * 2.2, -1.2, 1.2), -1, 1);
    }

    // Afterburner boost & speed
    const wantsBoost = boostKey && p.boost > 8;
    p.boosting = wantsBoost;
    let targetSpeed = spec.cruiseSpeed;
    if (p.boosting) {
      targetSpeed = spec.boostSpeed;
      p.boost = Math.max(0, p.boost - spec.boostDrain * dt);
    } else {
      if (brakeHeld) targetSpeed = spec.minSpeed;
      else if (throttleHeld) targetSpeed = spec.cruiseSpeed + 55;
      p.boost = Math.min(100, p.boost + spec.boostRegen * dt);
    }

    p.speed += (targetSpeed - p.speed) * Math.min(1, dt * 4.2);

    // Slower airspeed gives tighter turn radius!
    const speedFactor = clamp(1.28 - (p.speed - spec.minSpeed) / (spec.boostSpeed - spec.minSpeed) * 0.56, 0.72, 1.28);
    p.angle = normalizeAngle(p.angle + turnInput * spec.turnRate * speedFactor * dt);
    p.bank += (turnInput - p.bank) * Math.min(1, dt * 11);

    p.x += Math.cos(p.angle) * p.speed * dt;
    p.y += Math.sin(p.angle) * p.speed * dt;

    // Hard world clamp just in case
    const r = Math.hypot(p.x, p.y);
    if (r > WORLD_RADIUS + 260) {
      p.x = (p.x / r) * (WORLD_RADIUS + 260);
      p.y = (p.y / r) * (WORLD_RADIUS + 260);
    }

    // Contrails
    pushWingTrails(p, 19, Math.abs(p.bank) > 0.55 || p.boosting);

    // Barrel-roll corkscrew vapor rings
    if (p.rollTimer > 0 && Math.random() < 0.55) {
      particles.push({
        kind: "ring",
        x: p.x - Math.cos(p.angle) * 14,
        y: p.y - Math.sin(p.angle) * 14,
        r: 4,
        maxR: 26,
        life: 0.3,
        maxLife: 0.3,
        color: "rgba(224, 242, 254, 0.78)",
      });
    }

    // Afterburner boost sparks
    if (p.boosting && Math.random() < 0.65) {
      const exX = p.x - Math.cos(p.angle) * 24;
      const exY = p.y - Math.sin(p.angle) * 24;
      spawnSpark(exX, exY, -Math.cos(p.angle) * 160, -Math.sin(p.angle) * 160, p.spec.livery.abCore || "#fef08a");
    }

    // Overheat steam venting
    if (p.overheated && Math.random() < 0.6) {
      spawnSmokePuff(
        p.x + Math.cos(p.angle) * 16 + rand(-5, 5),
        p.y + Math.sin(p.angle) * 16 + rand(-5, 5),
        rand(4, 8),
        "rgba(241, 245, 249, 0.65)",
        0.4
      );
    }

    // Damage smoke when low HP
    const hpRatio = p.hull / p.maxHull;
    if (hpRatio < 0.48 && Math.random() < (hpRatio < 0.22 ? 0.65 : 0.3)) {
      const tx = p.x - Math.cos(p.angle) * 16;
      const ty = p.y - Math.sin(p.angle) * 16;
      spawnSmokePuff(tx, ty, rand(5, 10), hpRatio < 0.22 ? "rgba(30,41,59,0.72)" : "rgba(71,85,105,0.5)", 0.65);
      if (hpRatio < 0.22 && Math.random() < 0.5) {
        spawnSpark(tx, ty, -Math.cos(p.angle) * 60, -Math.sin(p.angle) * 60, "#fb923c");
      }
    }

    // Weapon heat & firing (manual OR Gamepad A/RT OR smart auto-fire when enemy is in lead-aim range)
    const manualFiring = keys[" "] || mouse.down || (padState.active && padState.fire);

    if (p.heat >= 88) autoFireCooling = true;
    else if (p.heat <= 60) autoFireCooling = false;

    autoFireActive = false;
    if (autoFireEnabled && !manualFiring && !p.overheated && !autoFireCooling) {
      for (const e of enemies) {
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 820 || dist < 30) continue;
        const leadT = dist / spec.bulletSpeed;
        const lx = e.x + Math.cos(e.angle) * e.speed * leadT * 0.85;
        const ly = e.y + Math.sin(e.angle) * e.speed * leadT * 0.85;
        const diffLead = Math.abs(normalizeAngle(Math.atan2(ly - p.y, lx - p.x) - p.angle));
        const diffDirect = Math.abs(normalizeAngle(Math.atan2(dy, dx) - p.angle));
        if (diffLead < 0.28 || diffDirect < 0.2) {
          autoFireActive = true;
          break;
        }
      }
      // Also auto-fire at enemy-captured islands & warships!
      if (!autoFireActive) {
        for (const isl of world.islands) {
          if (isl.capturable && isl.owner === "enemy") {
            const d = Math.hypot(isl.x - p.x, isl.y - p.y);
            if (d < 780 && Math.abs(normalizeAngle(Math.atan2(isl.y - p.y, isl.x - p.x) - p.angle)) < 0.22) {
              autoFireActive = true;
              break;
            }
          }
        }
      }
      if (!autoFireActive) {
        for (const s of fleet.ships) {
          if (s.owner === "enemy") {
            const d = Math.hypot(s.x - p.x, s.y - p.y);
            if (d < 780 && Math.abs(normalizeAngle(Math.atan2(s.y - p.y, s.x - p.x) - p.angle)) < 0.22) {
              autoFireActive = true;
              break;
            }
          }
        }
      }
      if (!autoFireActive && net.isActive() && net.getMode() === "pvp") {
        for (const peer of net.peers.values()) {
          if (!peer.alive) continue;
          const d = Math.hypot(peer.x - p.x, peer.y - p.y);
          if (d < 820 && Math.abs(normalizeAngle(Math.atan2(peer.y - p.y, peer.x - p.x) - p.angle)) < 0.24) {
            autoFireActive = true;
            break;
          }
        }
      }
    }

    const firing = manualFiring || autoFireActive;
    if (p.overheated) {
      p.heat -= spec.coolRate * 1.15 * dt;
      if (p.heat <= 22) {
        p.overheated = false;
      }
    } else if (firing && p.fireCd <= 0) {
      const esc = getEscalationStats(escalationTier);
      p.fireCd = spec.fireRate * esc.playerFireRateMult;
      p.muzzleFlash = 0.05;
      p.heat += spec.heatPerShot * Math.max(0.6, 1 - esc.tier * 0.05);
      if (p.heat >= 100) {
        p.heat = 100;
        p.overheated = true;
        addFloater(p.x, p.y - 24, "OVERHEAT", "#fca5a5", 11);
      }

      const cos = Math.cos(p.angle);
      const sin = Math.sin(p.angle);
      const offsets =
        spec.bulletCount === 3 ? [-11, 0, 11] : [-7.5, 7.5];
      const maxEnemyBulletDmg = Math.round(ENEMY_TYPES.boss_ace.bulletDamage * esc.enemyDmgMult);
      const playerBulletDmg = Math.max(
        Math.round(spec.bulletDamage * esc.playerDmgMult),
        Math.ceil(maxEnemyBulletDmg * 1.35) // User plane ALWAYS has higher firepower!
      );
      const playerBulletSpd = spec.bulletSpeed * esc.playerBulletSpeedMult;

      for (const oy of offsets) {
        const spread = rand(-spec.bulletSpread, spec.bulletSpread);
        const ba = p.angle + spread;
        const bx = p.x + cos * 18 - sin * oy;
        const by = p.y + sin * 18 + cos * oy;
        bullets.push({
          x: bx,
          y: by,
          vx: Math.cos(ba) * playerBulletSpd + cos * p.speed * 0.25,
          vy: Math.sin(ba) * playerBulletSpd + sin * p.speed * 0.25,
          owner: "player",
          damage: playerBulletDmg,
          life: 1.05,
          heavy: spec.heavyCannon,
        });
        if (net.isActive()) {
          net.sendFire(
            bx,
            by,
            Math.cos(ba) * spec.bulletSpeed + cos * p.speed * 0.25,
            Math.sin(ba) * spec.bulletSpeed + sin * p.speed * 0.25,
            spec.heavyCannon
          );
        }
        shotsFired++;
      }
      // Spinning ejected brass shell casings for punchy firing animation
      if (particles.length < MAX_PARTICLES) {
        const ejectSide = Math.random() > 0.5 ? 1 : -1;
        const ejectA = p.angle + ejectSide * (Math.PI / 2 + rand(-0.3, 0.35));
        particles.push({
          kind: "shard",
          x: p.x + cos * 6,
          y: p.y + sin * 6,
          vx: Math.cos(ejectA) * rand(65, 125) + cos * p.speed * 0.35,
          vy: Math.sin(ejectA) * rand(65, 125) + sin * p.speed * 0.35,
          angle: rand(0, Math.PI * 2),
          spin: rand(-20, 20),
          len: spec.heavyCannon ? 5.2 : 3.8,
          life: 0.34,
          maxLife: 0.34,
          color: "#fbbf24",
        });
      }
      sound.playCannon(spec.heavyCannon);
    } else {
      p.heat = Math.max(0, p.heat - spec.coolRate * dt);
    }

    // Automatic Missile Seeker Lock-On
    let bestTarget = null;
    let bestScore = Infinity;
    for (const e of enemies) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 820 || dist < 60) continue;
      const angleDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - p.angle));
      if (angleDiff > 0.44) continue; // ~50° total forward seeker cone
      const scoreVal = angleDiff * 600 + dist * 0.45;
      if (scoreVal < bestScore) {
        bestScore = scoreVal;
        bestTarget = e;
      }
    }

    if (bestTarget && p.missiles > 0) {
      if (p.lockTarget === bestTarget) {
        p.lockProgress = Math.min(1, p.lockProgress + dt / spec.lockTime);
      } else {
        p.lockTarget = bestTarget;
        p.lockProgress = Math.max(0, p.lockProgress - dt * 1.4);
      }
      if (p.lockProgress > 0.22) {
        sound.playLockTone(p.lockProgress >= 1);
      }
    } else {
      p.lockTarget = bestTarget;
      p.lockProgress = Math.max(0, p.lockProgress - dt * 2.1);
    }

    // Engine audio
    const speedRatio = (p.speed - 80) / spec.cruiseSpeed;
    sound.updateEngine(true, speedRatio, p.boosting);

    // Smooth lead-look camera
    const lookAhead = p.boosting ? 115 : 85;
    const targetCamX = p.x + Math.cos(p.angle) * lookAhead;
    const targetCamY = p.y + Math.sin(p.angle) * lookAhead;
    cam.x += (targetCamX - cam.x) * Math.min(1, dt * 6.2);
    cam.y += (targetCamY - cam.y) * Math.min(1, dt * 6.2);
    const baseZoom = getBaseZoom();
    const targetZoom = (p.boosting ? 0.87 : (brakeHeld ? 1.03 : 0.96)) * baseZoom;
    cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 3.5);
  }

  // Finds best safe haven for a wounded Ace Expert:
  // 1) Friendly enemy-captured island (AA cover + repair), 2) Neutral island (hide/capture), 3) Distant cloud / opposite sector
  function findAceSanctuary(e) {
    let bestEnemyIsl = null;
    let bestEnemyD = Infinity;
    let bestNeutralIsl = null;
    let bestNeutralD = Infinity;
    for (const isl of world.islands) {
      if (!isl.capturable || isl.destroyed) continue;
      const d = Math.hypot(isl.x - e.x, isl.y - e.y);
      if (isl.owner === "enemy" && d < bestEnemyD) {
        bestEnemyD = d;
        bestEnemyIsl = isl;
      } else if (isl.owner === "neutral" && d < bestNeutralD) {
        bestNeutralD = d;
        bestNeutralIsl = isl;
      }
    }
    if (bestEnemyIsl) return { obj: bestEnemyIsl, kind: "hide_enemy_isl" };
    if (bestNeutralIsl) return { obj: bestNeutralIsl, kind: "capture_isl" };

    // Fall back to low cloud cover farthest from player inside combat circle
    let bestSpot = null;
    let bestScore = -Infinity;
    for (const c of world.lowClouds) {
      if (Math.hypot(c.x, c.y) > WORLD_RADIUS * 0.8) continue;
      const dp = player ? Math.hypot(c.x - player.x, c.y - player.y) : 1000;
      if (dp > bestScore) {
        bestScore = dp;
        bestSpot = c;
      }
    }
    if (bestSpot) return { obj: bestSpot, kind: "hide_point" };
    const awayA = player ? Math.atan2(e.y - player.y, e.x - player.x) : 0;
    return {
      obj: {
        x: clamp(Math.cos(awayA) * (WORLD_RADIUS * 0.65), -WORLD_RADIUS * 0.78, WORLD_RADIUS * 0.78),
        y: clamp(Math.sin(awayA) * (WORLD_RADIUS * 0.65), -WORLD_RADIUS * 0.78, WORLD_RADIUS * 0.78),
        captureRadius: 120,
      },
      kind: "hide_point",
    };
  }

  function updateEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      const spec = e.spec;

      if (e.muzzleFlash > 0) e.muzzleFlash -= dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.missileCd > 0) {
        // Opportunistic Ace ambush: charge missile lock faster while player is banking hard or roll is on cooldown!
        const ambushMult = isAceClass(e.type) && player && (player.rollCooldown > 0.4 || Math.abs(player.bank) > 0.45) ? 1.28 : 1.0;
        e.missileCd -= dt * ambushMult;
      }
      if (e.rollTimer > 0) e.rollTimer = Math.max(0, e.rollTimer - dt);
      if (e.evadeRollCd > 0) e.evadeRollCd = Math.max(0, e.evadeRollCd - dt);
      if (e.aceInvuln > 0) e.aceInvuln = Math.max(0, e.aceInvuln - dt);
      if (e.spawnAlertTimer > 0) e.spawnAlertTimer = Math.max(0, e.spawnAlertTimer - dt);
      if (e.retreatCooldown > 0) e.retreatCooldown = Math.max(0, e.retreatCooldown - dt);

      // Delayed Ace flare reaction
      if (e._pendingFlare !== undefined) {
        e._pendingFlare -= dt;
        if (e._pendingFlare <= 0) {
          delete e._pendingFlare;
          if (e.flareCharges > 0) {
            e.flareCharges--;
            e.rollTimer = 0.45;
            e.evadeTimer = 1.1;
            deployFlares(e, false);
          }
        }
      }

      // Balanced Combat AI + Smart Wounded Ace Sanctuary Retreat:
      const playerDist = player && player.alive ? Math.hypot(player.x - e.x, player.y - e.y) : Infinity;
      const isAce = isAceClass(e.type);
      const hpRatio = e.hull / Math.max(1, e.maxHull);

      // Wounded Ace retreats to enemy islands / safe cover to evade & repair!
      if (isAce) {
        const triggerThreshold = e.type === "boss_ace" ? 0.34 : 0.40;
        if (!e.retreating && (e.retreatCooldown || 0) <= 0 && hpRatio < triggerThreshold && playerDist > 220) {
          e.retreating = true;
          e.retreatTimer = 0;
          e.retreatCornerTimer = 0;
          if (e.rollTimer <= 0) e.rollTimer = 0.48;
          addFloater(e.x, e.y - 30, `${e.callsign} EVADING TO BASE!`, "#fda4af", 13);
        }
        if (e.retreating) {
          e.retreatTimer = (e.retreatTimer || 0) + dt;
          if (playerDist < 240) e.retreatCornerTimer = (e.retreatCornerTimer || 0) + dt;
          else e.retreatCornerTimer = 0;
          if (hpRatio >= 0.65 || e.retreatTimer >= 14 || e.retreatCornerTimer >= 1.6) {
            e.retreating = false;
            e.retreatCooldown = 18;
          }
        }
      }

      const engagedWithPlayer =
        player &&
        player.alive &&
        !(isAce && e.retreating) &&
        (e.type === "boss_ace" ||
          playerDist < 720 ||
          e.evadeRollCd > 0 ||
          ((e.slotIdx || 0) % 2 === 0 && playerDist < 1450));

      let targetObj = player;
      let targetKind = "player";
      if (isAce && e.retreating) {
        const sanct = findAceSanctuary(e);
        targetObj = sanct.obj;
        targetKind = sanct.kind;
      } else if (!engagedWithPlayer) {
        if (isAceClass(e.type)) {
          // Capture nearby neutral bases/vessels (< 1200px) or raid nearby player bases (< 1100px)
          let capTarget = null;
          let capDist = 1200;
          for (const isl of world.islands) {
            if (isl.capturable && isl.owner === "neutral") {
              const d = Math.hypot(isl.x - e.x, isl.y - e.y);
              if (d < capDist) { capDist = d; capTarget = isl; targetKind = "capture_isl"; }
            }
          }
          for (const s of fleet.ships) {
            if (s.owner === "neutral") {
              const d = Math.hypot(s.x - e.x, s.y - e.y);
              if (d < capDist) { capDist = d; capTarget = s; targetKind = "capture_ship"; }
            }
          }
          if (capTarget) {
            targetObj = capTarget;
          } else {
            let bestIsl = null;
            let bestIslD = 1100;
            for (const isl of world.islands) {
              if (isl.capturable && isl.owner === "player" && isl.level >= 1 && !isl.destroyed) {
                const d = Math.hypot(isl.x - e.x, isl.y - e.y);
                if (d < bestIslD) { bestIslD = d; bestIsl = isl; }
              }
            }
            if (bestIsl) {
              targetObj = bestIsl;
              targetKind = "island";
            } else {
              let bestShip = null;
              let bestShipD = 1100;
              for (const s of fleet.ships) {
                if (s.owner === "player" && s.level >= 1 && !s.destroyed) {
                  const d = Math.hypot(s.x - e.x, s.y - e.y);
                  if (d < bestShipD) { bestShipD = d; bestShip = s; }
                }
              }
              if (bestShip) {
                targetObj = bestShip;
                targetKind = "ship";
              }
            }
          }
        } else {
          // Wingmen flankers capture nearby neutral bases/vessels (< 820px) when player isn't close
          let capTarget = null;
          let capDist = 820;
          for (const isl of world.islands) {
            if (isl.capturable && isl.owner === "neutral") {
              const d = Math.hypot(isl.x - e.x, isl.y - e.y);
              if (d < capDist) { capDist = d; capTarget = isl; targetKind = "capture_isl"; }
            }
          }
          for (const s of fleet.ships) {
            if (s.owner === "neutral") {
              const d = Math.hypot(s.x - e.x, s.y - e.y);
              if (d < capDist) { capDist = d; capTarget = s; targetKind = "capture_ship"; }
            }
          }
          if (capTarget) targetObj = capTarget;
        }
      }

      const dx = targetObj.x - e.x;
      const dy = targetObj.y - e.y;
      const dist = Math.hypot(dx, dy);

      // Lead pursuit / BFM / Coordinated Squadron Tactics steering
      const isCapturing = targetKind === "capture_isl" || targetKind === "capture_ship";
      const tSpeed = targetKind === "player" ? player.speed : 0;
      const tAngle = targetKind === "player" ? player.angle : 0;
      const tac = Tactics.computeTacticalSteering(e, {
        targetObj,
        targetSpeed: tSpeed,
        targetAngle: tAngle,
        targetKind,
        player,
        enemies,
        waveClock,
        dt,
      });
      let desiredAngle = tac.desiredAngle;
      let speedMult = tac.speedMult;
      e.maneuverLabel = isCapturing ? "CAPTURE" : tac.maneuverLabel;
      if (tac.triggerRoll && e.rollTimer <= 0) {
        e.rollTimer = 0.45;
        particles.push({
          kind: "ring",
          x: e.x,
          y: e.y,
          r: 4,
          maxR: 26,
          life: 0.28,
          maxLife: 0.28,
          color: "rgba(241, 245, 249, 0.65)",
        });
      }

      // Repair wounded Ace while orbiting inside friendly enemy-captured base sanctuary
      if (isAce && e.retreating && targetKind === "hide_enemy_isl" && dist < (targetObj.captureRadius || 130) + 55) {
        const repairRate = e.type === "boss_ace" ? 15 : 10;
        const maxRepairHp = Math.round(e.maxHull * 0.68);
        if (e.hull < maxRepairHp) {
          e.hull = Math.min(maxRepairHp, e.hull + repairRate * dt);
          if (Math.random() < 0.08) {
            particles.push({ kind: "spark", x: e.x + rand(-10, 10), y: e.y + rand(-10, 10), vx: 0, vy: -18, life: 0.35, maxLife: 0.35, color: "#fca5a5" });
          }
        }
      }

      // Enemy captures a neutral/destroyed base or vessel by circling over it (Aces cap faster: 1.5s vs 2.2s!)
      if (isCapturing && dist < (targetKind === "capture_isl" ? targetObj.captureRadius : targetObj.spec.captureRadius) + 20) {
        desiredAngle += Math.PI / 2; // smooth orbit over target
        e.enemyCapAccum = (e.enemyCapAccum || 0) + dt;
        const needed = e.type === "boss_ace" ? 1.15 : e.type === "ace" ? 1.5 : 2.2;
        if (e.enemyCapAccum >= needed) {
          e.enemyCapAccum = 0;
          targetObj.owner = "enemy";
          targetObj.level = 1;
          targetObj.destroyed = false;
          targetObj.hp = 2;
          targetObj.maxHp = 2;
          targetObj.captureProgress = 0;
          targetObj.underAttackTimer = 2.0;
          const label = targetKind === "capture_isl" ? targetObj.baseName : `${targetObj.spec.prefix} ${targetObj.name}`;
          addFloater(targetObj.x, targetObj.y - 44, `${e.callsign} CAPTURED ${label}!`, "#f87171", 14);
          sound.playThreatSpawn(true);
          particles.push({
            kind: "ring",
            x: targetObj.x,
            y: targetObj.y,
            r: 18,
            maxR: 120,
            life: 0.45,
            maxLife: 0.45,
            color: "#ef4444",
          });
        }
      } else if (isAceClass(e.type) && !isCapturing) {
        e.enemyCapAccum = 0;
      }

      // If too close, break away for a classic dogfight pass!
      if (e.evadeTimer > 0) {
        e.evadeTimer -= dt;
        desiredAngle = Math.atan2(-dy, -dx) + e.evadeDir * 0.75;
      } else if (dist < 165) {
        e.evadeTimer = rand(0.9, 1.6);
        e.evadeDir = Math.random() > 0.5 ? 1 : -1;
      }

      // Separation force so bandits don't stack
      let sepX = 0;
      let sepY = 0;
      for (const other of enemies) {
        if (other === e) continue;
        const odx = e.x - other.x;
        const ody = e.y - other.y;
        const od = Math.hypot(odx, ody);
        if (od > 0 && od < 120) {
          sepX += (odx / od) * (120 - od) * 1.4;
          sepY += (ody / od) * (120 - od) * 1.4;
        }
      }
      if (sepX !== 0 || sepY !== 0) {
        const sepAngle = Math.atan2(sepY, sepX);
        desiredAngle = e.angle + normalizeAngle(desiredAngle - e.angle) * 0.72 + normalizeAngle(sepAngle - e.angle) * 0.28;
      }

      // Stay inside sector
      if (Math.hypot(e.x, e.y) > WORLD_RADIUS - 120) {
        desiredAngle = Math.atan2(-e.y, -e.x);
      }

      const diff = normalizeAngle(desiredAngle - e.angle);
      const turnDir = clamp(diff * 2.2, -1, 1);
      e.angle = normalizeAngle(e.angle + turnDir * spec.turnRate * dt);
      e.bank += (turnDir - e.bank) * Math.min(1, dt * 8);

      const targetSpd = e.evadeTimer > 0 ? spec.maxSpeed : clamp(spec.cruiseSpeed * speedMult, spec.cruiseSpeed * 0.68, spec.maxSpeed * 1.05);
      e.speed += (targetSpd - e.speed) * Math.min(1, dt * 2.5);
      e.x += Math.cos(e.angle) * e.speed * dt;
      e.y += Math.sin(e.angle) * e.speed * dt;

      pushWingTrails(e, 16, Math.abs(e.bank) > 0.6);

      // Smoke trail when damaged
      if (e.hull / e.maxHull < 0.55 && Math.random() < 0.35) {
        spawnSmokePuff(
          e.x - Math.cos(e.angle) * 14,
          e.y - Math.sin(e.angle) * 14,
          rand(5, 9),
          "rgba(30,41,59,0.58)",
          0.6
        );
      }

      // Firing logic: shoot active combat target AND opportunistically shoot player jet if crossing sights!
      const angleToTarget = Math.abs(normalizeAngle(Math.atan2(dy, dx) - e.angle));
      const playerAngleDiff =
        player && player.alive
          ? Math.abs(normalizeAngle(Math.atan2(player.y - e.y, player.x - e.x) - e.angle))
          : Infinity;
      const canShootPlayer = player && player.alive && playerDist < 680 && playerAngleDiff < 0.30;
      const canShootObjective =
        (targetKind === "island" || targetKind === "ship") && dist < 660 && angleToTarget < 0.28;

      if (e.burstTimer > 0) {
        e.burstTimer -= dt;
      } else if ((canShootPlayer || canShootObjective) && e.evadeTimer <= 0) {
        e.fireCd -= dt;
        if (e.fireCd <= 0) {
          e.fireCd = spec.fireRate;
          e.muzzleFlash = 0.05;
          let fireAngle = e.angle + rand(-0.045, 0.045);
          // Predictive curved deflection lead for Ace Experts shooting at user plane!
          if (canShootPlayer && isAceClass(e.type)) {
            const leadT = clamp(playerDist / spec.bulletSpeed, 0, 0.72);
            const predAngle = player.angle + (player.bank || 0) * 0.42 * leadT;
            const aimX = player.x + Math.cos(predAngle) * player.speed * leadT;
            const aimY = player.y + Math.sin(predAngle) * player.speed * leadT;
            const desiredShot = Math.atan2(aimY - e.y, aimX - e.x);
            const shotDiff = normalizeAngle(desiredShot - e.angle);
            if (Math.abs(shotDiff) < 0.24) {
              fireAngle = desiredShot + rand(-0.02, 0.02);
            }
          }
          bullets.push({
            x: e.x + Math.cos(e.angle) * 18,
            y: e.y + Math.sin(e.angle) * 18,
            vx: Math.cos(fireAngle) * spec.bulletSpeed,
            vy: Math.sin(fireAngle) * spec.bulletSpeed,
            owner: "enemy",
            fromAce: isAceClass(e.type),
            damage: spec.bulletDamage,
            life: 1.25,
            heavy: e.type === "striker",
          });
          e.burstLeft--;
          if (e.burstLeft <= 0) {
            e.burstLeft = spec.burstCount;
            e.burstTimer = spec.burstCooldown;
          }
        }
      }

      // Enemy homing missiles (Striker, Ace & Boss — fire FOX-2 whenever player jet is lined up!)
      if (player && player.alive && spec.canMissile && e.missileCd <= 0 && playerDist > 240 && playerDist < 780 && playerAngleDiff < 0.48) {
        e.missileCd = spec.missileCooldown + rand(-1, 2);
        fireEnemyMissile(e);
      }
    }
  }

  function damageEnemy(enemy, amount, hitX, hitY) {
    const isBoss = enemy.type === "boss_ace";
    // Expert Ace / Apex Boss dodge reflex: evades gun bursts AND snap-rolls missile hits!
    if (isAceClass(enemy.type) && enemy.aceInvuln > 0) {
      addFloater(enemy.x, enemy.y - 26, isBoss ? "BOSS EVADED!" : "EVADED!", isBoss ? "#fca5a5" : "#fde68a", 11);
      return;
    }
    if (isAceClass(enemy.type) && enemy.evadeRollCd <= 0) {
      const esc = getEscalationStats(escalationTier);
      const gunChance = Math.min(0.88, (isBoss ? 0.76 : 0.68) + esc.aceDodgeBonus);
      const mslChance = Math.min(0.75, (isBoss ? 0.55 : 0.42) + esc.aceDodgeBonus * 0.8);
      if (amount < 40 && Math.random() < gunChance) {
        enemy.evadeRollCd = isBoss ? 0.88 : 1.05;
        enemy.aceInvuln = isBoss ? 0.68 : 0.62;
        enemy.rollTimer = 0.52;
        enemy.evadeDir = Math.random() > 0.5 ? 1 : -1;
        enemy.bfm = Math.random() < 0.5 ? "scissors" : "break_turn";
        enemy.bfmTimer = 1.45;
        particles.push({
          kind: "ring",
          x: enemy.x,
          y: enemy.y,
          r: 5,
          maxR: isBoss ? 44 : 34,
          life: 0.3,
          maxLife: 0.3,
          color: isBoss ? "#ef4444" : "#fde68a",
        });
        addFloater(enemy.x, enemy.y - 28, isBoss ? "APEX DODGE!" : "ACE DODGE!", isBoss ? "#fca5a5" : "#fde68a", 12);
        return;
      } else if (amount >= 40 && Math.random() < mslChance) {
        amount = Math.round(amount * (isBoss ? 0.3 : 0.35));
        enemy.evadeRollCd = isBoss ? 1.05 : 1.25;
        enemy.aceInvuln = 0.42;
        enemy.rollTimer = 0.52;
        enemy.bfm = "break_turn";
        enemy.bfmTimer = 1.45;
        addFloater(enemy.x, enemy.y - 28, isBoss ? "BOSS EVADED -70%!" : "EVADED -65%!", isBoss ? "#fca5a5" : "#fbbf24", 12);
      }
    }
    enemy.hull -= amount;
    enemy.hitFlash = 0.1;
    spawnSpark(hitX, hitY, 0, 0, "#fef08a");

    if (enemy.hull <= 0) {
      const idx = enemies.indexOf(enemy);
      if (idx !== -1) enemies.splice(idx, 1);
      if (player && player.lockTarget === enemy) {
        player.lockTarget = null;
        player.lockProgress = 0;
      }

      kills++;
      if (isAceClass(enemy.type)) aceKills++;
      combo = comboTimer > 0 ? Math.min(8, combo + 1) : 1;
      comboTimer = 5.5;
      const pts = enemy.spec.score * combo;
      score += pts;

      const scale = enemy.type === "boss_ace" ? 2.0 : enemy.type === "ace" ? 1.45 : enemy.type === "striker" ? 1.25 : 1.0;
      spawnExplosion(enemy.x, enemy.y, scale);
      sound.playExplosion(scale);
      cam.shake = Math.min(18, cam.shake + 7.5 * scale);
      // Zero hitstop freeze so dogfights stay buttery smooth at 120 FPS
      hitstopTimer = 0;

      const label = enemy.type === "boss_ace" ? `APEX ACE DOWN +${pts}` : enemy.type === "ace" ? `ACE DOWN +${pts}` : `+${pts}`;
      addFloater(enemy.x, enemy.y - 16, label, enemy.type === "boss_ace" ? "#fca5a5" : enemy.type === "ace" ? "#fde68a" : "#ffffff", enemy.type === "boss_ace" ? 20 : enemy.type === "ace" ? 17 : 14);
      if (isBoss && typeof CG !== "undefined") CG.happytime();

      // Occasional supply crate drop on kill (guaranteed on Ace / Boss Ace!)
      if (isAceClass(enemy.type) || Math.random() < 0.24) {
        spawnCrate(enemy.x, enemy.y);
      }
    } else {
      sound.playHit();
    }
  }

  function countEnemyCapturedStructures() {
    let count = 0;
    for (const isl of world.islands) {
      if (isl.capturable && isl.owner === "enemy") count++;
    }
    for (const s of fleet.ships) {
      if (s.owner === "enemy") count++;
    }
    return count;
  }

  function getRespawnPoint(refX = null, refY = null) {
    // Always respawn from the NEAREST operational player-captured base/runway or vessel to the crash site!
    const px = refX !== null ? refX : (player ? player.x : 0);
    const py = refY !== null ? refY : (player ? player.y : 0);
    let best = null;
    let bestDist = Infinity;

    for (const isl of world.islands) {
      if (isl.capturable && isl.owner === "player" && isl.level >= 1 && !isl.destroyed) {
        const d = Math.hypot(isl.x - px, isl.y - py);
        if (d < bestDist) {
          bestDist = d;
          best = {
            kind: "runway",
            obj: isl,
            x: isl.x,
            y: isl.y,
            angle: -0.35,
            label: `${isl.baseName} RUNWAY`,
          };
        }
      }
    }
    for (const s of fleet.ships) {
      if (s.owner === "player" && s.level >= 1 && !s.destroyed) {
        const d = Math.hypot(s.x - px, s.y - py);
        if (d < bestDist) {
          bestDist = d;
          best = {
            kind: "vessel",
            obj: s,
            x: s.x,
            y: s.y,
            angle: s.heading,
            label: `${s.spec.prefix} ${s.name}`,
          };
        }
      }
    }
    return best;
  }

  let lastRespawnKey = "";
  function renderRespawnHUD() {
    if (!respawnPipsEl || !respawnStatusEl) return;
    const pt = getRespawnPoint();
    const armed = !!pt && respawnsLeft > 0;
    const key = `${respawnsLeft}:${armed ? pt.kind : "0"}`;
    if (key === lastRespawnKey) return;
    lastRespawnKey = key;
    respawnPipsEl.innerHTML = "";
    for (let i = 0; i < 3; i++) {
      const pip = document.createElement("div");
      pip.className = "respawn-pip" + (i < respawnsLeft ? (armed ? " armed" : " offline") : "");
      respawnPipsEl.appendChild(pip);
    }
    respawnStatusEl.textContent = respawnsLeft <= 0 ? "0" : pt ? (pt.kind === "runway" ? "RWY" : "RDY") : "OFF";
    respawnStatusEl.style.color = armed ? "#6ee7b7" : "#fca5a5";
  }

  function respawnFromVessel(pt) {
    if (!player || !pt) return;
    respawnsLeft--;
    player.alive = true;
    player.x = pt.x;
    player.y = pt.y;
    player.angle = pt.angle;
    player.speed = player.spec.boostSpeed * 0.85;
    player.bank = 0;
    player.hull = player.maxHull;
    player.boost = 100;
    player.heat = 0;
    player.overheated = false;
    player.missiles = player.maxMissiles;
    player.invulnTimer = 2.8;
    player.trailLeft = [];
    player.trailRight = [];
    player.lockTarget = null;
    player.lockProgress = 0;
    cam.x = pt.x;
    cam.y = pt.y;

    renderMissilePips();
    renderRespawnHUD();
    sound.playWaveClear();
    particles.push({
      kind: "ring",
      x: pt.x,
      y: pt.y,
      r: 18,
      maxR: 165,
      life: 0.55,
      maxLife: 0.55,
      color: "#34d399",
    });
    showBanner(
      `SCRAMBLED · ${pt.label}`,
      respawnsLeft > 0 ? `RESPAWNED · ${respawnsLeft} LEFT` : "FINAL SPARE JET"
    );
  }

  function damagePlayer(amount, hitX, hitY, killerName = null) {
    if (!player || !player.alive) return;
    if (player.invulnTimer > 0) {
      addFloater(player.x, player.y - 24, "EVADED!", "#bae6fd", 12);
      return;
    }
    player.hull = Math.max(0, player.hull - amount);
    player.regenDelay = 2.5;
    damageFlash = Math.min(1, damageFlash + 0.55);
    controller.rumble(0.6, 160);
    cam.shake = Math.min(18, cam.shake + 6.5);
    spawnSpark(hitX, hitY, 0, 0, "#fb923c");
    sound.playHit();

    if (player.hull <= 0) {
      const crashX = player.x;
      const crashY = player.y;
      player.alive = false;
      spawnExplosion(crashX, crashY, 1.85);
      sound.playExplosion(1.6);

      // In PvP multiplayer, broadcast kill & fast respawn!
      if (net.isActive() && net.getMode() === "pvp") {
        if (killerName) net.sendKillFeed(`${killerName} SHOT DOWN ${pilotCallsign}`, "#fca5a5");
        addFloater(player.x, player.y - 26, "RESPAWNING IN 2s...", "#fde68a", 14);
        setTimeout(() => {
          if (mode !== "playing") return;
          const a = Math.random() * Math.PI * 2;
          player.alive = true;
          player.x = Math.cos(a) * 560;
          player.y = Math.sin(a) * 560;
          player.angle = a + Math.PI;
          player.hull = player.maxHull;
          player.boost = 100;
          player.missiles = player.maxMissiles;
          player.invulnTimer = 2.4;
          player.trailLeft = [];
          player.trailRight = [];
          renderMissilePips();
        }, 2100);
        return;
      }

      const canCheckRespawn = respawnsLeft > 0 && !!getRespawnPoint(crashX, crashY);
      if (canCheckRespawn) {
        addFloater(crashX, crashY - 26, "EJECTED! SCRAMBLING SPARE...", "#fde68a", 14);
      }

      setTimeout(() => {
        if (mode !== "playing") return;
        const activePt = getRespawnPoint(crashX, crashY);
        if (respawnsLeft > 0 && activePt) {
          respawnFromVessel(activePt);
        } else {
          triggerGameOver();
        }
      }, canCheckRespawn ? 1200 : 950);
    }
  }

  function fireIslandSam(isl, target, salvoCount) {
    const baseAngle = Math.atan2(target.y - isl.y, target.x - isl.x);
    for (let s = 0; s < salvoCount; s++) {
      const spread = salvoCount > 1 ? (s === 0 ? -0.26 : 0.26) : 0;
      const a = baseAngle + spread;
      const launchX = isl.x + Math.cos(a) * 26;
      const launchY = isl.y + Math.sin(a) * 26;
      missiles.push({
        x: launchX,
        y: launchY,
        angle: a,
        speed: 310,
        maxSpeed: isl.level === 3 ? 650 : 600,
        turnRate: isl.level === 3 ? 4.4 : 3.9,
        owner: "player",
        kind: "island_sam",
        target,
        targetType: "enemy",
        life: 5.0,
        damage: isl.level === 3 ? 68 : 62,
        smokeTimer: 0,
        ringTimer: 0,
        spoofed: false,
      });
      particles.push({
        kind: "ring",
        x: launchX,
        y: launchY,
        r: 4,
        maxR: 32,
        life: 0.34,
        maxLife: 0.34,
        color: isl.level === 3 ? "#fde047" : "#5eead4",
      });
    }
    if (player && Math.hypot(player.x - isl.x, player.y - isl.y) < 1500) {
      sound.playMissileLaunch();
    }
    addFloater(
      isl.x,
      isl.y - 36,
      salvoCount > 1 ? "SAM SALVO!" : "SAM LAUNCH!",
      isl.level === 3 ? "#fde68a" : "#67e8f9",
      11
    );
  }

  function damageStructure(target, kind, hitX, hitY, byPlayer = false) {
    if (!target || target.hitCd > 0) return;
    if (byPlayer) {
      // Player destroys enemy-captured islands & warships in 2 shots!
      if (target.owner !== "enemy") return;
      target.hp = Math.max(0, target.hp - 1);
      target.hitCd = 0.28;
      target.hitFlash = 0.26;
      target.underAttackTimer = 1.6;
      spawnSpark(hitX, hitY, 0, 0, "#fef08a");
      spawnSmokePuff(hitX, hitY, rand(8, 12), "rgba(30,41,59,0.7)", 0.65);
      const name = kind === "island" ? target.baseName : `${target.spec.prefix} ${target.name}`;
      if (target.hp <= 0) {
        target.owner = "neutral";
        target.level = 0;
        target.destroyed = false;
        target.hp = 5;
        target.maxHp = 5;
        target.captureProgress = 0;
        target.upgradeCooldown = 0;
        score += 400;
        spawnExplosion(target.x, target.y, kind === "ship" ? 1.5 : 1.4);
        sound.playExplosion(1.2);
        cam.shake = Math.min(14, cam.shake + 6);
        addFloater(target.x, target.y - 46, `${name} LIBERATED! +400`, "#6ee7b7", 15);
      } else {
        sound.playHit();
        addFloater(target.x, target.y - 38, `${name} (${target.hp}/2)`, "#fde68a", 12);
      }
      return;
    }

    // Enemy Ace attacking player-captured structure (5 shots to destroy!)
    if (target.destroyed || target.owner !== "player" || target.level < 1) return;
    target.hp = Math.max(0, target.hp - 1);
    target.hitCd = 0.7; // Ensures 1 burst = 1 hit (always takes 5 separate Ace hits!)
    target.hitFlash = 0.28;
    target.underAttackTimer = 2.6;
    spawnSpark(hitX, hitY, 0, 0, "#fb923c");
    spawnSmokePuff(hitX, hitY, rand(8, 13), "rgba(30,41,59,0.7)", 0.7);
    sound.playExplosion(0.42);

    const name = kind === "island" ? target.baseName : `${target.spec.prefix} ${target.name}`;
    if (target.hp <= 0) {
      target.destroyed = true;
      target.level = 0;
      target.owner = "neutral";
      target.captureProgress = 0;
      target.upgradeCooldown = 1.4;
      spawnExplosion(target.x, target.y, kind === "ship" ? 1.55 : 1.45);
      sound.playExplosion(1.3);
      cam.shake = Math.min(16, cam.shake + 7);
      addFloater(target.x, target.y - 46, `${name} DESTROYED! RECAPTURE!`, "#f87171", 15);
    } else {
      addFloater(target.x, target.y - 38, `${name} HIT (${target.hp}/5)`, "#fdba74", 12);
    }
  }

  function updateBases(dt) {
    if (!player) return;
    for (const isl of world.islands) {
      if (!isl.capturable) continue;
      if (isl.turretFlash > 0) isl.turretFlash = Math.max(0, isl.turretFlash - dt);
      if (isl.turretFireCd > 0) isl.turretFireCd -= dt;
      if (isl.samFireCd > 0) isl.samFireCd -= dt;
      if (isl.upgradeCooldown > 0) isl.upgradeCooldown = Math.max(0, isl.upgradeCooldown - dt);
      if (isl.hitCd > 0) isl.hitCd = Math.max(0, isl.hitCd - dt);
      if (isl.hitFlash > 0) isl.hitFlash = Math.max(0, isl.hitFlash - dt);
      if (isl.underAttackTimer > 0) isl.underAttackTimer = Math.max(0, isl.underAttackTimer - dt);

      // Rising smoke on damaged or destroyed island bunkers
      if ((isl.destroyed || isl.hp <= 2) && Math.random() < (isl.destroyed ? 0.35 : 0.16)) {
        spawnSmokePuff(isl.x + rand(-12, 12), isl.y + rand(-10, 10), rand(8, 15), "rgba(30,41,59,0.62)", 1.0);
        if (isl.destroyed && Math.random() < 0.28) {
          spawnSpark(isl.x + rand(-8, 8), isl.y + rand(-8, 8), rand(-18, 18), rand(-40, -10), "#fb923c");
        }
      }

      // Capture / Recapture / Upgrade progression (only for neutral, destroyed, or player-owned!)
      const level = isl.level || 0;
      const inside = player.alive && Math.hypot(player.x - isl.x, player.y - isl.y) <= isl.captureRadius;
      if (isl.owner !== "enemy" && level < 3 && isl.upgradeCooldown <= 0) {
        isl.capturingNow = inside;
        if (inside) {
          const capTime = level === 0 ? 2.6 : 2.9;
          isl.captureProgress = Math.min(1, isl.captureProgress + dt / capTime);
          if (isl.captureProgress >= 1) {
            const wasDestroyed = isl.destroyed;
            isl.level = level + 1;
            isl.owner = "player";
            isl.destroyed = false;
            isl.hp = isl.maxHp;
            isl.captureProgress = 0;
            isl.capturingNow = false;
            isl.upgradeCooldown = 1.9;

            if (isl.level === 1) {
              score += 350;
              player.missiles = Math.min(player.maxMissiles, player.missiles + 1);
              addFloater(
                isl.x,
                isl.y - 46,
                wasDestroyed ? `${isl.baseName} RESTORED · MG ONLINE! +350` : `${isl.baseName} LV1 · MG ONLINE! +350`,
                "#6ee7b7",
                14
              );
            } else if (isl.level === 2) {
              score += 500;
              player.missiles = Math.min(player.maxMissiles, player.missiles + 1);
              isl.samFireCd = 0.8;
              addFloater(isl.x, isl.y - 46, `${isl.baseName} LV2 · SAM ONLINE! +500`, "#67e8f9", 15);
            } else {
              score += 750;
              player.missiles = Math.min(player.maxMissiles, player.missiles + 2);
              player.hull = Math.min(player.maxHull, player.hull + 20);
              isl.samFireCd = 0.5;
              addFloater(isl.x, isl.y - 46, `${isl.baseName} MAX · SALVO BATTERY! +750`, "#fde68a", 15);
            }

            renderMissilePips();
            sound.playCapture();
            particles.push({
              kind: "ring",
              x: isl.x,
              y: isl.y,
              r: 20,
              maxR: isl.captureRadius + (isl.level === 3 ? 28 : 0),
              life: 0.48,
              maxLife: 0.48,
              color: isl.level === 3 ? "#fbbf24" : isl.level === 2 ? "#22d3ee" : "#34d399",
            });
          }
        } else if (isl.captureProgress > 0) {
          isl.captureProgress = Math.max(0, isl.captureProgress - dt * 0.12);
        }
      } else {
        isl.capturingNow = false;
      }

      // Active defense systems for player OR enemy-captured islands (EQUAL firepower!)
      if (isl.owner === "enemy") {
        const d = Math.hypot(player.x - isl.x, player.y - isl.y);
        if (player.alive && d < 960) {
          const bulletSpd = 820;
          const leadT = clamp(d / bulletSpd, 0, 0.85);
          const aimX = player.x + Math.cos(player.angle) * player.speed * leadT * 0.85;
          const aimY = player.y + Math.sin(player.angle) * player.speed * leadT * 0.85;
          const desired = Math.atan2(aimY - isl.y, aimX - isl.x);
          const diff = normalizeAngle(desired - isl.turretAngle);
          isl.turretAngle = normalizeAngle(isl.turretAngle + clamp(diff * 4.8, -4.4, 4.4) * dt);

          // Twin AA machine gun bursts matching player Lv1+ outpost!
          if (d < 780 && Math.abs(diff) < 0.25 && isl.turretFireCd <= 0) {
            isl.turretFireCd = 0.42;
            isl.turretFlash = 0.08;
            const cos = Math.cos(isl.turretAngle);
            const sin = Math.sin(isl.turretAngle);
            for (const side of [-4, 4]) {
              const ba = isl.turretAngle + rand(-0.04, 0.04);
              bullets.push({
                x: isl.x + cos * 26 - sin * side,
                y: isl.y + sin * 26 + cos * side,
                vx: Math.cos(ba) * bulletSpd,
                vy: Math.sin(ba) * bulletSpd,
                owner: "enemy",
                damage: 9,
                life: 1.15,
                heavy: true,
              });
            }
            if (d < 1200) sound.playTurretShot();
          }

          // Homing crimson SAM missile matching player Lv2 outpost!
          if (isl.samFireCd <= 0) {
            isl.samFireCd = 5.0;
            const a = Math.atan2(player.y - isl.y, player.x - isl.x);
            missiles.push({
              x: isl.x + Math.cos(a) * 26,
              y: isl.y + Math.sin(a) * 26,
              angle: a,
              speed: 310,
              maxSpeed: 500,
              turnRate: 2.8,
              owner: "enemy",
              kind: "enemy_seeker",
              target: player,
              targetType: "player",
              life: 4.5,
              damage: 22,
              smokeTimer: 0,
              ringTimer: 0,
              spoofed: false,
            });
            sound.playMissileLaunch();
            addFloater(isl.x, isl.y - 36, "ENEMY SAM!", "#fca5a5", 11);
          }
        }
      } else if (isl.owner === "player" && isl.level >= 1) {
        const rangeR = isl.level === 3 ? 1050 : isl.level === 2 ? 920 : isl.aaRange;
        let target = null;
        let bestDist = rangeR;
        for (const e of enemies) {
          const d = Math.hypot(e.x - isl.x, e.y - isl.y);
          if (d < bestDist) {
            bestDist = d;
            target = e;
          }
        }
        if (target) {
          const bulletSpd = 840;
          const leadT = clamp(bestDist / bulletSpd, 0, 0.85);
          const aimX = target.x + Math.cos(target.angle) * target.speed * leadT * 0.9;
          const aimY = target.y + Math.sin(target.angle) * target.speed * leadT * 0.9;
          const desired = Math.atan2(aimY - isl.y, aimX - isl.x);
          const diff = normalizeAngle(desired - isl.turretAngle);
          isl.turretAngle = normalizeAngle(isl.turretAngle + clamp(diff * 4.8, -4.4, 4.4) * dt);

          // Machine gun AA fire (Lv 1+, faster at Lv 3)
          if (bestDist < 800 && Math.abs(diff) < 0.25 && isl.turretFireCd <= 0) {
            isl.turretFireCd = isl.level === 3 ? 0.3 : 0.42;
            isl.turretFlash = 0.08;
            const cos = Math.cos(isl.turretAngle);
            const sin = Math.sin(isl.turretAngle);
            for (const side of [-4, 4]) {
              const ba = isl.turretAngle + rand(-0.045, 0.045);
              bullets.push({
                x: isl.x + cos * 26 - sin * side,
                y: isl.y + sin * 26 + cos * side,
                vx: Math.cos(ba) * bulletSpd,
                vy: Math.sin(ba) * bulletSpd,
                owner: "ally_aa",
                damage: isl.level === 3 ? 12 : 10,
                life: 1.1,
                heavy: true,
              });
            }
            if (Math.hypot(player.x - isl.x, player.y - isl.y) < 1200) {
              sound.playTurretShot();
            }
          }

          // Homing SAM missiles (Lv 2: single missile, Lv 3: dual missile salvo!)
          if (isl.level >= 2 && isl.samFireCd <= 0) {
            const salvo = isl.level === 3 ? 2 : 1;
            isl.samFireCd = isl.level === 3 ? 3.5 : 4.8;
            fireIslandSam(isl, target, salvo);
          }
        } else {
          // Gentle radar idle sweep
          isl.turretAngle = normalizeAngle(isl.turretAngle + dt * 0.65);
        }
      }
    }
  }

  function fireNavalSam(ship, target) {
    const baseAngle = Math.atan2(target.y - ship.y, target.x - ship.x);
    const salvo = ship.spec.samSalvo;
    for (let i = 0; i < salvo; i++) {
      const spread = salvo === 1 ? 0 : (i - (salvo - 1) / 2) * 0.28;
      const a = baseAngle + spread;
      const lx = ship.x + Math.cos(a) * 24;
      const ly = ship.y + Math.sin(a) * 24;
      missiles.push({
        x: lx,
        y: ly,
        angle: a,
        speed: 330,
        maxSpeed: 640,
        turnRate: 4.3,
        owner: "player",
        kind: "naval_sam",
        target,
        targetType: "enemy",
        life: 5.2,
        damage: ship.spec.samDamage,
        smokeTimer: 0,
        ringTimer: 0,
        spoofed: false,
      });
      particles.push({
        kind: "ring",
        x: lx,
        y: ly,
        r: 4,
        maxR: 34,
        life: 0.34,
        maxLife: 0.34,
        color: "#fde047",
      });
    }
    if (player && Math.hypot(player.x - ship.x, player.y - ship.y) < 1600) {
      sound.playMissileLaunch();
    }
    addFloater(
      ship.x,
      ship.y - 38,
      salvo > 1 ? `${ship.name} VLS SALVO!` : `${ship.name} SAM!`,
      "#fde68a",
      11
    );
  }

  function updateFleet(dt) {
    fleet.updateMotion(dt);
    if (mode !== "playing" || !player) return;

    for (const s of fleet.ships) {
      if (s.turretFlash > 0) s.turretFlash = Math.max(0, s.turretFlash - dt);
      if (s.gunCd > 0) s.gunCd -= dt;
      if (s.samCd > 0) s.samCd -= dt;
      if (s.upgradeCooldown > 0) s.upgradeCooldown = Math.max(0, s.upgradeCooldown - dt);

      const inside = player.alive && Math.hypot(player.x - s.x, player.y - s.y) <= s.spec.captureRadius;

      // Capture / Upgrade Lv0 -> Lv1 (AA guns) -> Lv2 (Naval SAM salvo) — skip if enemy-owned
      if (s.owner !== "enemy" && s.level < 2 && s.upgradeCooldown <= 0) {
        s.capturingNow = inside;
        if (inside) {
          const capTime = s.level === 0 ? 2.4 : 2.8;
          s.captureProgress = Math.min(1, s.captureProgress + dt / capTime);
          if (s.captureProgress >= 1) {
            const wasDestroyed = s.destroyed;
            s.level++;
            s.owner = "player";
            s.destroyed = false;
            s.hp = s.maxHp;
            s.captureProgress = 0;
            s.capturingNow = false;
            s.upgradeCooldown = 1.8;

            if (s.level === 1) {
              score += s.spec.capScore1;
              player.missiles = Math.min(player.maxMissiles, player.missiles + 1);
              addFloater(
                s.x,
                s.y - 44,
                wasDestroyed
                  ? `${s.name} REPAIRED & ONLINE! +${s.spec.capScore1}`
                  : `${s.spec.prefix} ${s.name} CAPTURED! +${s.spec.capScore1}`,
                "#6ee7b7",
                14
              );
            } else {
              score += s.spec.capScore2;
              player.missiles = Math.min(player.maxMissiles, player.missiles + 2);
              s.samCd = 0.6;
              addFloater(
                s.x,
                s.y - 44,
                `${s.name} VLS MISSILES ONLINE! +${s.spec.capScore2}`,
                "#fde68a",
                15
              );
            }
            renderMissilePips();
            sound.playCapture();
            particles.push({
              kind: "ring",
              x: s.x,
              y: s.y,
              r: 20,
              maxR: s.spec.captureRadius + 16,
              life: 0.48,
              maxLife: 0.48,
              color: s.level === 2 ? "#fbbf24" : "#34d399",
            });
          }
        } else if (s.captureProgress > 0) {
          s.captureProgress = Math.max(0, s.captureProgress - dt * 0.12);
        }
      } else {
        s.capturingNow = false;
      }

      // Rising smoke on damaged or destroyed warships
      if ((s.destroyed || s.hp <= 2) && Math.random() < (s.destroyed ? 0.35 : 0.16)) {
        spawnSmokePuff(s.x + rand(-18, 18), s.y + rand(-12, 12), rand(9, 16), "rgba(30,41,59,0.62)", 1.1);
        if (s.destroyed && Math.random() < 0.25) {
          spawnSpark(s.x + rand(-12, 12), s.y + rand(-10, 10), rand(-16, 16), rand(-38, -10), "#fb923c");
        }
      }

      // Aircraft Carrier repair aura when flying over captured carrier
      if (s.cls === "carrier" && s.level >= 1 && !s.destroyed && inside && player.alive) {
        if (player.hull < player.maxHull) {
          player.hull = Math.min(player.maxHull, player.hull + 9 * dt);
        }
        player.boost = Math.min(100, player.boost + 24 * dt);
      }

      // Active defense firing (enemy-captured vessel/tank/station matches FULL player firepower!)
      if (s.owner === "enemy") {
        const d = Math.hypot(player.x - s.x, player.y - s.y);
        if (player.alive && d < s.spec.samRange) {
          const bulletSpd = 820;
          const leadT = clamp(d / bulletSpd, 0, 0.85);
          const aimX = player.x + Math.cos(player.angle) * player.speed * leadT * 0.85;
          const aimY = player.y + Math.sin(player.angle) * player.speed * leadT * 0.85;
          const desired = Math.atan2(aimY - s.y, aimX - s.x);
          const diff = normalizeAngle(desired - s.turretAngle);
          s.turretAngle = normalizeAngle(s.turretAngle + clamp(diff * 4.8, -4.4, 4.4) * dt);

          // Twin AA deck gun bursts matching ship class
          if (d < s.spec.aaRange && Math.abs(diff) < 0.25 && s.gunCd <= 0) {
            s.gunCd = s.spec.gunCd;
            s.turretFlash = 0.075;
            const cos = Math.cos(s.turretAngle);
            const sin = Math.sin(s.turretAngle);
            for (const side of [-3.5, 3.5]) {
              const ba = s.turretAngle + rand(-0.04, 0.04);
              bullets.push({
                x: s.x + cos * 22 - sin * side,
                y: s.y + sin * 22 + cos * side,
                vx: Math.cos(ba) * bulletSpd,
                vy: Math.sin(ba) * bulletSpd,
                owner: "enemy",
                damage: Math.max(8, Math.round(s.spec.gunDamage * 0.8)),
                life: 1.1,
                heavy: true,
              });
            }
            if (d < 1200) sound.playTurretShot();
          }

          // Enemy SAM missile salvo matching vessel class!
          if (s.samCd <= 0) {
            s.samCd = s.spec.samCd + 0.8;
            const baseA = Math.atan2(player.y - s.y, player.x - s.x);
            const salvo = s.spec.samSalvo;
            for (let k = 0; k < salvo; k++) {
              const spread = salvo === 1 ? 0 : (k - (salvo - 1) / 2) * 0.28;
              const a = baseA + spread;
              missiles.push({
                x: s.x + Math.cos(a) * 24,
                y: s.y + Math.sin(a) * 24,
                angle: a,
                speed: 310,
                maxSpeed: 500,
                turnRate: 2.75,
                owner: "enemy",
                kind: "enemy_seeker",
                target: player,
                targetType: "player",
                life: 4.5,
                damage: 22,
                smokeTimer: 0,
                ringTimer: 0,
                spoofed: false,
              });
            }
            sound.playMissileLaunch();
            addFloater(s.x, s.y - 38, salvo > 1 ? `${s.name} SAM SALVO!` : `${s.name} SAM!`, "#fca5a5", 11);
          }
        }
      } else if (s.owner === "player" && s.level >= 1) {
        const rangeR = s.level === 2 ? s.spec.samRange : s.spec.aaRange;
        let target = null;
        let bestDist = rangeR;
        for (const e of enemies) {
          const d = Math.hypot(e.x - s.x, e.y - s.y);
          if (d < bestDist) {
            bestDist = d;
            target = e;
          }
        }

        if (target) {
          const bulletSpd = 840;
          const leadT = clamp(bestDist / bulletSpd, 0, 0.85);
          const aimX = target.x + Math.cos(target.angle) * target.speed * leadT * 0.9;
          const aimY = target.y + Math.sin(target.angle) * target.speed * leadT * 0.9;
          const desired = Math.atan2(aimY - s.y, aimX - s.x);
          const diff = normalizeAngle(desired - s.turretAngle);
          s.turretAngle = normalizeAngle(s.turretAngle + clamp(diff * 4.8, -4.4, 4.4) * dt);

          // AA deck gun bursts
          if (bestDist < s.spec.aaRange && Math.abs(diff) < 0.25 && s.gunCd <= 0) {
            s.gunCd = s.spec.gunCd;
            s.turretFlash = 0.075;
            const cos = Math.cos(s.turretAngle);
            const sin = Math.sin(s.turretAngle);
            for (const side of [-3.5, 3.5]) {
              const ba = s.turretAngle + rand(-0.04, 0.04);
              bullets.push({
                x: s.x + cos * 22 - sin * side,
                y: s.y + sin * 22 + cos * side,
                vx: Math.cos(ba) * bulletSpd,
                vy: Math.sin(ba) * bulletSpd,
                owner: "ally_aa",
                damage: s.spec.gunDamage,
                life: 1.05,
                heavy: true,
              });
            }
            if (Math.hypot(player.x - s.x, player.y - s.y) < 1200) {
              sound.playTurretShot();
            }
          }

          // Naval VLS SAM missiles (Lv 2)
          if (s.level === 2 && s.samCd <= 0) {
            s.samCd = s.spec.samCd;
            fireNavalSam(s, target);
          }
        } else {
          s.turretAngle = normalizeAngle(s.turretAngle + dt * 0.55);
        }
      }
    }
  }

  function updateBullets(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }

      if (mode !== "playing") continue;

      if (b.owner === "player" || b.owner === "ally_aa") {
        let hit = false;
        // Player bullets destroy enemy-captured islands & warships in 2 shots!
        if (b.owner === "player") {
          for (const isl of world.islands) {
            if (isl.capturable && isl.owner === "enemy" && Math.hypot(b.x - isl.x, b.y - isl.y) < 42) {
              shotsHit++;
              damageStructure(isl, "island", b.x, b.y, true);
              bullets.splice(i, 1);
              hit = true;
              break;
            }
          }
          if (hit) continue;
          for (const s of fleet.ships) {
            if (s.owner === "enemy" && Math.hypot(b.x - s.x, b.y - s.y) < s.spec.length * 0.45) {
              shotsHit++;
              damageStructure(s, "ship", b.x, b.y, true);
              bullets.splice(i, 1);
              hit = true;
              break;
            }
          }
          if (hit) continue;
        }
        // Hit rival players in PvP mode!
        if (net.isActive() && net.getMode() === "pvp") {
          for (const peer of net.peers.values()) {
            if (!peer.alive) continue;
            if (Math.hypot(m.x - peer.x, m.y - peer.y) < 28) {
              net.sendHitPlayer(peer.id, m.damage, pilotCallsign);
              spawnExplosion(m.x, m.y, m.kind === "heavy_rocket" ? 1.38 : m.kind === "stealth_amraam" ? 0.95 : 0.88);
              sound.playHit();
              shotsHit++;
              if (peer.hull - m.damage <= 0) {
                kills++;
                score += 500;
                addFloater(peer.x, peer.y - 28, `SPLASH ${peer.name}! +500`, "#fde68a", 15);
              }
              missiles.splice(i, 1);
              hit = true;
              break;
            }
          }
          if (hit) continue;
        }
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          if (Math.hypot(b.x - e.x, b.y - e.y) < e.radius + 7) {
            if (b.owner === "player") shotsHit++;
            damageEnemy(e, b.damage, b.x, b.y);
            bullets.splice(i, 1);
            hit = true;
            break;
          }
        }
        if (hit) continue;
      } else {
        // Enemy Ace bullets can damage captured islands & warships (5 hits to destroy!)
        if (b.fromAce) {
          let hitStruct = false;
          for (const isl of world.islands) {
            if (isl.capturable && isl.level >= 1 && !isl.destroyed && Math.hypot(b.x - isl.x, b.y - isl.y) < 38) {
              damageStructure(isl, "island", b.x, b.y);
              bullets.splice(i, 1);
              hitStruct = true;
              break;
            }
          }
          if (hitStruct) continue;
          for (const s of fleet.ships) {
            if (s.level >= 1 && !s.destroyed && Math.hypot(b.x - s.x, b.y - s.y) < s.spec.length * 0.42) {
              damageStructure(s, "ship", b.x, b.y);
              bullets.splice(i, 1);
              hitStruct = true;
              break;
            }
          }
          if (hitStruct) continue;
        }
        if (player && player.alive && Math.hypot(b.x - player.x, b.y - player.y) < player.radius + 3) {
          damagePlayer(b.damage, b.x, b.y);
          bullets.splice(i, 1);
        }
      }
    }
  }

  function updateMissiles(dt) {
    let incomingWarning = false;

    for (let i = missiles.length - 1; i >= 0; i--) {
      const m = missiles[i];
      m.life -= dt;
      if (m.life <= 0) {
        spawnSmokePuff(m.x, m.y, 9, "rgba(71,85,105,0.5)", 0.5);
        missiles.splice(i, 1);
        continue;
      }

      // Check flare spoofing
      if (!m.spoofed) {
        for (const f of flares) {
          const opposing = (m.owner === "enemy" && f.owner === "player") || (m.owner === "player" && f.owner === "enemy");
          if (!opposing) continue;
          if (Math.hypot(m.x - f.x, m.y - f.y) < 195) {
            m.target = f;
            m.targetType = "flare";
            m.spoofed = true;
            if (m.owner === "enemy") {
              addFloater(player.x, player.y - 30, "MISSILE SPOOFED!", "#6ee7b7", 13);
            }
            break;
          }
        }
      }

      // Homing guidance
      let target = m.target;
      if (m.targetType === "enemy" && target && !enemies.includes(target)) {
        target = null;
      }
      if (m.targetType === "player" && (!player || !player.alive)) {
        target = null;
      }
      if (m.targetType === "flare" && target && !flares.includes(target)) {
        target = null;
      }

      if (target) {
        const desired = Math.atan2(target.y - m.y, target.x - m.x);
        const diff = normalizeAngle(desired - m.angle);
        m.angle = normalizeAngle(m.angle + clamp(diff * 3.8, -m.turnRate, m.turnRate) * dt);
      }

      m.speed = Math.min(m.maxSpeed, m.speed + 260 * dt);
      m.x += Math.cos(m.angle) * m.speed * dt;
      m.y += Math.sin(m.angle) * m.speed * dt;

      // Distinct missile exhaust smoke & Mach shock rings per missile type (throttled for crisp 60 FPS)
      m.smokeTimer -= dt;
      if (m.ringTimer === undefined) m.ringTimer = 0;
      m.ringTimer -= dt;
      if (m.smokeTimer <= 0 && particles.length < MAX_PARTICLES) {
        if (m.kind === "naval_sam") {
          m.smokeTimer = 0.048;
          particles.push({
            kind: "smoke",
            x: m.x - Math.cos(m.angle) * 10,
            y: m.y - Math.sin(m.angle) * 10,
            vx: rand(-9, 9),
            vy: rand(-9, 9),
            r: rand(4.6, 7.4),
            life: 0.55,
            maxLife: 0.55,
            color: "rgba(254, 243, 199, 0.72)",
          });
        } else if (m.kind === "island_sam") {
          m.smokeTimer = 0.048;
          particles.push({
            kind: "smoke",
            x: m.x - Math.cos(m.angle) * 9,
            y: m.y - Math.sin(m.angle) * 9,
            vx: rand(-8, 8),
            vy: rand(-8, 8),
            r: rand(4.0, 6.5),
            life: 0.52,
            maxLife: 0.52,
            color: "rgba(94, 234, 212, 0.68)",
          });
        } else if (m.kind === "stealth_amraam") {
          m.smokeTimer = 0.045;
          particles.push({
            kind: "smoke",
            x: m.x - Math.cos(m.angle) * 10,
            y: m.y - Math.sin(m.angle) * 10,
            vx: rand(-5, 5),
            vy: rand(-5, 5),
            r: rand(3.2, 5.2),
            life: 0.42,
            maxLife: 0.42,
            color: "rgba(186, 230, 253, 0.66)",
          });
        } else if (m.kind === "heavy_rocket") {
          m.smokeTimer = 0.046;
          particles.push({
            kind: "smoke",
            x: m.x - Math.cos(m.angle) * 12,
            y: m.y - Math.sin(m.angle) * 12,
            vx: rand(-16, 16),
            vy: rand(-16, 16),
            r: rand(7.0, 11.0),
            life: 0.68,
            maxLife: 0.68,
            color: Math.random() > 0.3 ? "rgba(226, 232, 240, 0.72)" : "rgba(100, 116, 139, 0.55)",
          });
        } else if (m.kind === "enemy_seeker") {
          m.smokeTimer = 0.055;
          particles.push({
            kind: "smoke",
            x: m.x - Math.cos(m.angle) * 9,
            y: m.y - Math.sin(m.angle) * 9,
            vx: rand(-10, 10),
            vy: rand(-10, 10),
            r: rand(4.5, 7.2),
            life: 0.52,
            maxLife: 0.52,
            color: Math.random() > 0.35 ? "rgba(71, 85, 105, 0.62)" : "rgba(248, 113, 113, 0.32)",
          });
        } else {
          m.smokeTimer = 0.05;
          particles.push({
            kind: "smoke",
            x: m.x - Math.cos(m.angle) * 9,
            y: m.y - Math.sin(m.angle) * 9,
            vx: rand(-12, 12),
            vy: rand(-12, 12),
            r: rand(4.8, 7.6),
            life: 0.58,
            maxLife: 0.58,
            color: "rgba(248, 250, 252, 0.74)",
          });
        }
      }
      if (m.kind === "stealth_amraam" && m.ringTimer <= 0) {
        m.ringTimer = 0.14;
        particles.push({
          kind: "ring",
          x: m.x - Math.cos(m.angle) * 6,
          y: m.y - Math.sin(m.angle) * 6,
          r: 2,
          maxR: 15,
          life: 0.22,
          maxLife: 0.22,
          color: "rgba(125, 211, 252, 0.65)",
        });
      }

      if (m.owner === "enemy" && !m.spoofed && player && player.alive) {
        incomingWarning = true;
      }

      // Hits (distinct explosion scale for heavy rockets vs stealth vs standard)
      if (m.owner === "player") {
        let hit = false;
        // Player missiles can also liberate enemy-captured islands & warships (1 hit of 2!)
        for (const isl of world.islands) {
          if (isl.capturable && isl.owner === "enemy" && Math.hypot(m.x - isl.x, m.y - isl.y) < 46) {
            spawnExplosion(m.x, m.y, 0.9);
            damageStructure(isl, "island", m.x, m.y, true);
            missiles.splice(i, 1);
            hit = true;
            break;
          }
        }
        if (hit) continue;
        for (const s of fleet.ships) {
          if (s.owner === "enemy" && Math.hypot(m.x - s.x, m.y - s.y) < s.spec.length * 0.46) {
            spawnExplosion(m.x, m.y, 0.95);
            damageStructure(s, "ship", m.x, m.y, true);
            missiles.splice(i, 1);
            hit = true;
            break;
          }
        }
        if (hit) continue;
        // Hit rival players in PvP mode!
        if (net.isActive() && net.getMode() === "pvp") {
          for (const peer of net.peers.values()) {
            if (!peer.alive) continue;
            if (Math.hypot(m.x - peer.x, m.y - peer.y) < 28) {
              net.sendHitPlayer(peer.id, m.damage, pilotCallsign);
              spawnExplosion(m.x, m.y, m.kind === "heavy_rocket" ? 1.38 : m.kind === "stealth_amraam" ? 0.95 : 0.88);
              sound.playHit();
              shotsHit++;
              if (peer.hull - m.damage <= 0) {
                kills++;
                score += 500;
                addFloater(peer.x, peer.y - 28, `SPLASH ${peer.name}! +500`, "#fde68a", 15);
              }
              missiles.splice(i, 1);
              hit = true;
              break;
            }
          }
          if (hit) continue;
        }
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          if (Math.hypot(m.x - e.x, m.y - e.y) < e.radius + (m.kind === "heavy_rocket" ? 18 : 14)) {
            spawnExplosion(m.x, m.y, m.kind === "heavy_rocket" ? 1.38 : m.kind === "stealth_amraam" ? 0.95 : 0.88);
            damageEnemy(e, m.damage, m.x, m.y);
            missiles.splice(i, 1);
            hit = true;
            break;
          }
        }
        if (hit) continue;
      } else if (m.targetType === "flare" && target) {
        if (Math.hypot(m.x - target.x, m.y - target.y) < 28) {
          spawnExplosion(m.x, m.y, 0.55);
          sound.playExplosion(0.5);
          missiles.splice(i, 1);
          continue;
        }
      } else if (player && player.alive) {
        if (Math.hypot(m.x - player.x, m.y - player.y) < player.radius + 10) {
          spawnExplosion(m.x, m.y, 0.8);
          damagePlayer(m.damage, m.x, m.y);
          missiles.splice(i, 1);
        }
      }
    }

    if (mode === "playing" && incomingWarning) {
      missileAlertEl.classList.remove("hidden");
      sound.playMissileWarning();
    } else {
      missileAlertEl.classList.add("hidden");
    }
  }

  function updateFlares(dt) {
    for (let i = flares.length - 1; i >= 0; i--) {
      const f = flares[i];
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= 0.96;
      f.vy *= 0.96;
      f.life -= dt;
      if (Math.random() < 0.45) {
        spawnSmokePuff(f.x, f.y, 3.5, "rgba(255,250,235,0.55)", 0.35);
      }
      if (f.life <= 0) flares.splice(i, 1);
    }
  }

  function updateCrates(dt) {
    for (let i = crates.length - 1; i >= 0; i--) {
      const c = crates[i];
      c.bob += dt * 3;
      c.life -= dt;
      if (c.life <= 0) {
        crates.splice(i, 1);
        continue;
      }
      if (player && player.alive && Math.hypot(player.x - c.x, player.y - c.y) < 44) {
        sound.playPickup();
        if (c.kind === "repair") {
          const heal = Math.min(player.maxHull - player.hull, 35);
          player.hull = Math.min(player.maxHull, player.hull + 35);
          player.missiles = Math.min(player.maxMissiles, player.missiles + 1);
          addFloater(c.x, c.y - 16, heal > 0 ? `REPAIR +${Math.round(heal)}` : "+1 FOX-2", "#6ee7b7", 14);
        } else {
          player.missiles = Math.min(player.maxMissiles, player.missiles + 2);
          player.boost = 100;
          addFloater(c.x, c.y - 16, "REARM +2 FOX-2", "#7dd3fc", 14);
        }
        renderMissilePips();
        crates.splice(i, 1);
      }
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      if (p.kind === "ring") {
        const t = 1 - p.life / p.maxLife;
        p.r = 8 + (p.maxR - 8) * t;
      } else {
        p.x += (p.vx || 0) * dt;
        p.y += (p.vy || 0) * dt;
        if (p.kind === "fire") {
          p.vx *= 0.94;
          p.vy *= 0.94;
          p.r *= 0.97;
        } else if (p.kind === "smoke") {
          p.vx *= 0.95;
          p.vy *= 0.95;
          p.r += 16 * dt;
        } else if (p.kind === "shard") {
          p.vx *= 0.96;
          p.vy *= 0.96;
          p.angle += p.spin * dt;
        }
      }
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.life -= dt;
      if (r.life <= 0) {
        ripples.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      r.r = 12 + (r.maxR - 12) * t;
    }

    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.y += f.vy * dt;
      f.vy *= 0.94;
      f.life -= dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
  }

  function updateDemo(dt) {
    for (const dp of demoPlanes) {
      // Pick opposing target
      let target = demoPlanes.find((o) => o.team !== dp.team);
      const others = demoPlanes.filter((o) => o.team !== dp.team);
      if (others.length) {
        target = others.reduce((best, o) => {
          const d = Math.hypot(o.x - dp.x, o.y - dp.y);
          return d < best.d ? { p: o, d } : best;
        }, { p: others[0], d: Infinity }).p;
      }

      let desired = Math.atan2(-dp.y, -dp.x);
      if (target && Math.hypot(dp.x, dp.y) < 620) {
        desired = Math.atan2(target.y - dp.y, target.x - dp.x);
      }
      const diff = normalizeAngle(desired - dp.angle);
      const turn = clamp(diff * 2, -1, 1);
      dp.angle = normalizeAngle(dp.angle + turn * 2.2 * dt);
      dp.bank += (turn - dp.bank) * Math.min(1, dt * 8);
      dp.x += Math.cos(dp.angle) * dp.speed * dt;
      dp.y += Math.sin(dp.angle) * dp.speed * dt;
      pushWingTrails(dp, 17, Math.abs(dp.bank) > 0.55);

      // Decorative tracers in background
      dp.fireCd -= dt;
      if (target && dp.fireCd <= 0 && Math.abs(diff) < 0.25 && Math.hypot(target.x - dp.x, target.y - dp.y) < 500) {
        dp.fireCd = rand(0.18, 0.45);
        bullets.push({
          x: dp.x + Math.cos(dp.angle) * 20,
          y: dp.y + Math.sin(dp.angle) * 20,
          vx: Math.cos(dp.angle) * 760,
          vy: Math.sin(dp.angle) * 760,
          owner: dp.team === "ally" ? "player" : "enemy",
          damage: 0,
          life: 0.7,
          heavy: false,
        });
      }
    }

    // Gently pan camera across live sky battle
    cam.x = Math.sin(worldTime * 0.12) * 140;
    cam.y = Math.cos(worldTime * 0.09) * 85;
    cam.zoom = 0.92 * getBaseZoom();
  }

  function updateHUD() {
    if (!player) return;
    const hullPct = (player.hull / player.maxHull) * 100;
    hullBar.style.width = `${hullPct}%`;
    hullBar.style.background =
      hullPct < 30
        ? "linear-gradient(90deg,#ef4444,#f87171)"
        : hullPct < 60
        ? "linear-gradient(90deg,#f59e0b,#fbbf24)"
        : "linear-gradient(90deg,#10b981,#34d399)";
    hullValue.textContent = Math.ceil(player.hull);
    if (hullRowEl) hullRowEl.classList.toggle("low", hullPct < 35);

    boostBar.style.width = `${player.boost}%`;
    boostValue.textContent = Math.round(player.boost);

    heatBar.style.width = `${player.heat}%`;
    heatBar.style.background = player.overheated
      ? "linear-gradient(90deg,#ef4444,#fca5a5)"
      : "linear-gradient(90deg,#f59e0b,#fbbf24)";
    heatStatus.textContent = player.overheated ? "HOT" : "OK";

    const rollReady = player.rollCooldown <= 0;
    const rollPct = rollReady ? 100 : (1 - player.rollCooldown / player.spec.rollCooldown) * 100;
    rollBar.style.width = `${rollPct}%`;
    rollStatus.textContent = rollReady ? "RDY" : `${player.rollCooldown.toFixed(1)}`;
    renderRespawnHUD();

    const capturedSectors = territories.filter((t) => t.captured).length;
    waveNumEl.textContent = `${capturedSectors}/3`;
    hostilesNumEl.textContent = enemies.length + countEnemyCapturedStructures();
    if (basesNumEl) {
      let total = 0;
      let owned = 0;
      for (const isl of world.islands) {
        if (isl.capturable) {
          total++;
          if (isl.owner === "player") owned++;
        }
      }
      basesNumEl.textContent = `${owned}/${total}`;
    }
    if (fleetNumEl) {
      let ownedShips = 0;
      for (const s of fleet.ships) {
        if (s.owner === "player" && s.level >= 1) ownedShips++;
      }
      fleetNumEl.textContent = `${ownedShips}/${fleet.ships.length}`;
    }
    scoreNumEl.textContent = score.toLocaleString();

    if (combo > 1 && comboTimer > 0) {
      comboPillEl.classList.remove("hidden");
      comboPillEl.textContent = `×${combo}`;
    } else {
      comboPillEl.classList.add("hidden");
    }

    if (btnAutofireToggle) {
      btnAutofireToggle.textContent = autoFireEnabled ? (autoFireActive ? "AUTO ●" : "AUTO") : "MAN";
    }
    speedNumEl.textContent = Math.round(player.speed);

    if (player.missiles <= 0) {
      lockBadgeEl.textContent = "EMPTY";
      lockBadgeEl.className = "lock-badge";
    } else if (player.lockProgress >= 1) {
      lockBadgeEl.textContent = "LOCKED";
      lockBadgeEl.className = "lock-badge locked";
    } else if (player.lockProgress > 0.15) {
      lockBadgeEl.textContent = "LOCKING";
      lockBadgeEl.className = "lock-badge locking";
    } else {
      lockBadgeEl.textContent = "STBY";
      lockBadgeEl.className = "lock-badge";
    }
  }

  // Rendering
  function drawScene() {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Camera shake offset
    const sx = cam.shake > 0.2 ? rand(-cam.shake, cam.shake) : 0;
    const sy = cam.shake > 0.2 ? rand(-cam.shake, cam.shake) : 0;

    ctx.translate(viewW / 2 + sx, viewH / 2 + sy);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // Layer 1: Ocean & wave shimmer
    world.drawOcean(ctx, cam.x, cam.y, viewW, viewH, cam.zoom, worldTime, dpr);

    // Layer 2: Islands / Mesas / Asteroids & Fleet (each Realm is its own full-size circle!)
    world.drawIslands(ctx, cam.x, cam.y, viewW, viewH, cam.zoom, worldTime);
    fleet.drawShips(ctx, cam.x, cam.y, viewW, viewH, cam.zoom, worldTime, world.palette);

    // Layer 3: Ocean blast ripples
    for (const r of ripples) {
      const a = (r.life / r.maxLife) * 0.45;
      ctx.strokeStyle = `rgba(224, 247, 255, ${a.toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Layer 4: Lower cumulus cloud deck
    world.drawCloudLayer(ctx, world.lowClouds, cam.x, cam.y, viewW, viewH, cam.zoom, false);

    // Layer 5: Supply crates
    for (const c of crates) {
      const bobY = Math.sin(c.bob) * 4;
      const pulse = 0.65 + 0.35 * Math.sin(c.bob * 2.2);
      ctx.save();
      ctx.translate(c.x, c.y + bobY);

      ctx.strokeStyle = c.kind === "repair" ? `rgba(52,211,153,${pulse})` : `rgba(56,189,248,${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();

      // Parachute canopy
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(0, -10, 14, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(15,23,42,0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-11, -10);
      ctx.lineTo(-4, 2);
      ctx.moveTo(11, -10);
      ctx.lineTo(4, 2);
      ctx.stroke();

      // Crate body
      ctx.fillStyle = c.kind === "repair" ? "#059669" : "#0284c7";
      ctx.fillRect(-8, 1, 16, 12);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-8, 1, 16, 12);
      ctx.fillStyle = "#fff";
      if (c.kind === "repair") {
        ctx.fillRect(-1.5, 3.5, 3, 7);
        ctx.fillRect(-3.5, 5.5, 7, 3);
      } else {
        ctx.fillRect(-3, 4, 6, 6);
      }
      ctx.restore();
    }

    // Layer 6: Fast single-pass sun-angle ground shadows (skipped in space!)
    const isSpaceTheater = world.theater === "space";
    if (!isSpaceTheater) {
      const sv = getShadowVector();
      const shadowCol = `rgba(${sv.color}, ${sv.alpha})`;
      const drawShadow = (x, y, angle, modelId, livery, baseScale, bank, rollAngle = 0) => {
        ctx.save();
        ctx.translate(x + sv.ox, y + sv.oy);
        ctx.rotate(angle);
        drawAircraft(ctx, modelId, livery, { scale: baseScale * sv.scale, bank, rollAngle, isShadow: true, shadowColor: shadowCol });
        ctx.restore();
      };

      if (mode === "menu") {
        for (const dp of demoPlanes) {
          drawShadow(dp.x, dp.y, dp.angle, dp.modelId, dp.livery, 0.96, dp.bank);
        }
      } else {
        for (const e of enemies) {
          drawShadow(e.x, e.y, e.angle, e.modelId || (e.type === "boss_ace" ? "boss_apex" : e.type), e.livery || e.spec.livery, e.type === "boss_ace" ? 1.2 : 0.96, e.bank);
        }
        if (player && player.alive) {
          const pRoll = player.rollTimer > 0 ? (1 - player.rollTimer / player.rollDuration) * Math.PI * 2 : 0;
          drawShadow(player.x, player.y, player.angle, player.id, player.spec.livery, 1.02, player.bank, pRoll);
        }
      }
    }

    // Layer 7: Wingtip contrail ribbons
    if (mode === "menu") {
      for (const dp of demoPlanes) {
        drawTrailRibbon(ctx, dp.trailLeft);
        drawTrailRibbon(ctx, dp.trailRight);
      }
    } else {
      for (const e of enemies) {
        drawTrailRibbon(ctx, e.trailLeft);
        drawTrailRibbon(ctx, e.trailRight);
      }
      if (player && player.alive) {
        drawTrailRibbon(ctx, player.trailLeft);
        drawTrailRibbon(ctx, player.trailRight);
      }
    }

    // Hard particle safety cap so combat never slows down
    if (particles.length > MAX_PARTICLES) {
      particles.splice(0, particles.length - MAX_PARTICLES);
    }

    // Layer 8: Smoke particles (fast batched loop without per-particle save/restore!)
    for (const p of particles) {
      if (p.kind !== "smoke") continue;
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a * 0.68;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Layer 9: Flares (cached radial sprite — zero gradient allocation!)
    if (flares.length > 0) {
      for (let i = 0; i < flares.length; i++) {
        const f = flares[i];
        ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
        if (flareSprite) {
          ctx.drawImage(flareSprite, f.x - 16, f.y - 16);
        } else {
          ctx.fillStyle = "#fef08a";
          ctx.beginPath();
          ctx.arc(f.x, f.y, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // Layer 10: Bullet tracers
    ctx.save();
    ctx.lineCap = "round";
    for (const b of bullets) {
      const len = b.heavy ? 18 : 14;
      const spd = Math.hypot(b.vx, b.vy) || 1;
      const dx = (b.vx / spd) * len;
      const dy = (b.vy / spd) * len;
      ctx.strokeStyle =
        b.owner === "ally_aa"
          ? "#5eead4"
          : b.owner === "player"
          ? (b.heavy ? "#fde047" : "#fef9c3")
          : "#ff7b7b";
      ctx.lineWidth = b.heavy ? 3.5 : 2.6;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - dx, b.y - dy);
      ctx.stroke();
    }
    ctx.restore();

    // Layer 11: Distinct animated missiles per aircraft/faction
    for (const m of missiles) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      const flick = Math.random();

      if (m.kind === "naval_sam") {
        // White & gold Naval VLS SAM interceptor
        ctx.fillStyle = "rgba(251, 191, 36, 0.45)";
        ctx.beginPath();
        ctx.arc(-11, 0, 8 + flick * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f59e0b";
        ctx.beginPath();
        ctx.moveTo(-9, -2.8);
        ctx.lineTo(-26 - flick * 7, 0);
        ctx.lineTo(-9, 2.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(-9, -1.3);
        ctx.lineTo(-16 - flick * 4, 0);
        ctx.lineTo(-9, 1.3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(-9, -2.6, 18, 5.2);
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(-2, -2.6, 4.5, 5.2);
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(8, -2.8);
        ctx.lineTo(8, 2.8);
        ctx.closePath();
        ctx.fill();
      } else if (m.kind === "island_sam") {
        // Emerald-cyan Island SAM interceptor missile
        ctx.fillStyle = "rgba(52, 211, 153, 0.45)";
        ctx.beginPath();
        ctx.arc(-11, 0, 7 + flick * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#2dd4bf";
        ctx.beginPath();
        ctx.moveTo(-9, -2.6);
        ctx.lineTo(-24 - flick * 7, 0);
        ctx.lineTo(-9, 2.6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ecfdf5";
        ctx.fillRect(-9, -2.4, 17, 4.8);
        ctx.fillStyle = "#10b981";
        ctx.fillRect(-9, -5.2, 3.2, 10.4);
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(8, -2.5);
        ctx.lineTo(8, 2.5);
        ctx.closePath();
        ctx.fill();
      } else if (m.kind === "stealth_amraam") {
        // Electric-blue plasma jet & sleek graphite needle body
        ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
        ctx.beginPath();
        ctx.arc(-13, 0, 7 + flick * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.moveTo(-9, -2.2);
        ctx.lineTo(-27 - flick * 8, 0);
        ctx.lineTo(-9, 2.2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.moveTo(-9, -1.2);
        ctx.lineTo(-19 - flick * 4, 0);
        ctx.lineTo(-9, 1.2);
        ctx.closePath();
        ctx.fill();
        // Swept cyan tail fins & angular body
        ctx.fillStyle = "#22d3ee";
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(-12, -5.2);
        ctx.lineTo(-5, -2.2);
        ctx.lineTo(-5, 2.2);
        ctx.lineTo(-12, 5.2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#334155";
        ctx.fillRect(-9, -2, 18, 4);
        ctx.fillStyle = "#7dd3fc";
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(8, -2.1);
        ctx.lineTo(8, 2.1);
        ctx.closePath();
        ctx.fill();
      } else if (m.kind === "heavy_rocket") {
        // Massive roaring amber-orange rocket plume & chunky warhead
        ctx.fillStyle = "rgba(251, 146, 60, 0.48)";
        ctx.beginPath();
        ctx.arc(-13, 0, 9 + flick * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.moveTo(-10, -4.2);
        ctx.lineTo(-28 - flick * 9, 0);
        ctx.lineTo(-10, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.moveTo(-10, -2.3);
        ctx.lineTo(-19 - flick * 5, 0);
        ctx.lineTo(-10, 2.3);
        ctx.closePath();
        ctx.fill();
        // Chunky olive-gold warhead
        ctx.fillStyle = "#4d5e45";
        ctx.fillRect(-10, -3.5, 19, 7);
        ctx.fillStyle = "#fbbf24";
        ctx.fillRect(0, -3.5, 4, 7);
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(9, -3.6);
        ctx.lineTo(9, 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(-10, -6.2, 4, 12.4);
      } else if (m.kind === "enemy_seeker") {
        // Menacing crimson seeker missile with blinking red eye
        const strobe = Math.sin(worldTime * 28) > 0;
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.moveTo(-8, -2.8);
        ctx.lineTo(-22 - flick * 7, 0);
        ctx.lineTo(-8, 2.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#1f2937";
        ctx.fillRect(-8, -2.4, 16, 4.8);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(-9, -4.8, 3.5, 9.6);
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(7, -2.6);
        ctx.lineTo(7, 2.6);
        ctx.closePath();
        ctx.fill();
        if (strobe) {
          ctx.fillStyle = "#fecaca";
          ctx.beginPath();
          ctx.arc(11, 0, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Classic Sidewinder (Falcon): white body, golden exhaust, crisp red tip
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.moveTo(-8, -2.6);
        ctx.lineTo(-22 - flick * 7, 0);
        ctx.lineTo(-8, 2.6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(-8, -1.3);
        ctx.lineTo(-15 - flick * 4, 0);
        ctx.lineTo(-8, 1.3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(-8, -2.3, 16, 4.6);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(-9, -4.6, 3.2, 9.2);
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(7, -2.4);
        ctx.lineTo(7, 2.4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Layer 12: Aircraft
    if (mode === "menu") {
      for (const dp of demoPlanes) {
        ctx.save();
        ctx.translate(dp.x, dp.y);
        ctx.rotate(dp.angle);
        drawAircraft(ctx, dp.modelId, dp.livery, {
          scale: 1.0,
          bank: dp.bank,
          thrust: 0.9,
          time: worldTime,
          isSpace: isSpaceTheater,
        });
        ctx.restore();
      }
    } else {
      // Enemies + subtle health bars & Ace callsigns
      for (const e of enemies) {
        const isBoss = e.type === "boss_ace";
        const isAce = isAceClass(e.type);
        const rollAngle = e.rollTimer > 0 ? (e.rollTimer / 0.45) * Math.PI * 2 : 0;
        if (isBoss) {
          const bp = 0.5 + 0.5 * Math.sin(worldTime * 8.5);
          ctx.strokeStyle = `rgba(239, 68, 68, ${(0.35 + bp * 0.45).toFixed(2)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(e.x, e.y, 34 + bp * 7, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.angle);
        drawAircraft(ctx, e.modelId || (isBoss ? "boss_apex" : e.type), e.livery || e.spec.livery, {
          scale: isBoss ? 1.24 : 1.02,
          bank: e.bank,
          rollAngle,
          thrust: isBoss ? 1.18 : e.evadeTimer > 0 ? 1.1 : 0.78,
          boosting: isBoss || (e.evadeTimer > 0 && isAce),
          time: worldTime,
          muzzleFlash: e.muzzleFlash > 0,
          isSpace: isSpaceTheater,
        });
        ctx.restore();

        // Hit flash halo
        if (e.hitFlash > 0) {
          ctx.fillStyle = `rgba(255,255,255,${e.hitFlash * 4})`;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.radius * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }

        // HP bar (only if damaged, Ace, or Boss Ace)
        if (e.hull < e.maxHull || isAce) {
          const w = isBoss ? 64 : isAce ? 42 : 30;
          const pct = clamp(e.hull / e.maxHull, 0, 1);
          ctx.fillStyle = "rgba(15,23,42,0.72)";
          ctx.fillRect(e.x - w / 2, e.y - (isBoss ? 38 : 31), w, isBoss ? 6 : 4);
          ctx.fillStyle = isBoss ? "#ef4444" : isAce ? "#fbbf24" : "#ef4444";
          ctx.fillRect(e.x - w / 2, e.y - (isBoss ? 38 : 31), w * pct, isBoss ? 6 : 4);
        }

        if (isAce) {
          ctx.font = isBoss ? "900 11px ui-monospace, monospace" : "700 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = isBoss ? "#fca5a5" : "#fde68a";
          const bfmTag = e.maneuverLabel && e.maneuverLabel !== "LEAD" ? ` · ${e.maneuverLabel}` : "";
          ctx.fillText(isBoss ? `BOSS · ${e.callsign}${bfmTag}` : `${e.callsign}${bfmTag}`, e.x, e.y - (isBoss ? 44 : 37));
        }

        // Pulsing spawn indicator ring for newly spawned missile-equipped enemy (4.5s)
        if (e.spawnAlertTimer > 0) {
          const pulse = 0.5 + 0.5 * Math.sin(worldTime * 11);
          const ringR = (isBoss ? 42 : 32) + pulse * 8;
          ctx.save();
          ctx.strokeStyle = isBoss
            ? `rgba(239, 68, 68, ${(0.6 + pulse * 0.4).toFixed(3)})`
            : isAce
            ? `rgba(251, 191, 36, ${(0.55 + pulse * 0.4).toFixed(3)})`
            : `rgba(251, 146, 60, ${(0.5 + pulse * 0.4).toFixed(3)})`;
          ctx.lineWidth = isBoss ? 3.2 : 2.4;
          ctx.setLineDash(DASH_MSL);
          ctx.beginPath();
          ctx.arc(e.x, e.y, ringR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash(DASH_EMPTY);
          ctx.font = "800 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = isBoss ? "#fca5a5" : isAce ? "#fef08a" : "#fed7aa";
          ctx.fillText(isBoss ? "APEX" : "MSL", e.x, e.y + (isBoss ? 52 : 42));
          ctx.restore();
        }
      }

      // Draw remote multiplayer pilots (Co-Op emerald wingmen / PvP crimson rivals!)
      if (net.isActive()) {
        const isPvp = net.getMode() === "pvp";
        for (const peer of net.peers.values()) {
          if (!peer.alive) continue;
          const spec = PLAYER_PLANES[peer.jet] || PLAYER_PLANES.falcon;
          ctx.save();
          ctx.translate(peer.x, peer.y);
          ctx.rotate(peer.angle);
          drawAircraft(ctx, spec.id, spec.livery, {
            scale: 1.05,
            bank: peer.bank,
            rollAngle: peer.rolling ? worldTime * 14 : 0,
            boosting: peer.boosting,
            thrust: peer.boosting ? 1.25 : 0.85,
            time: worldTime,
            isSpace: isSpaceTheater,
          });
          ctx.restore();

          // Peer HP bar & callsign tag
          const pw = 42;
          const pr = clamp((peer.hull || 0) / (peer.maxHull || 100), 0, 1);
          ctx.fillStyle = "rgba(8, 22, 36, 0.78)";
          ctx.fillRect(peer.x - pw / 2, peer.y + 28, pw, 5);
          ctx.fillStyle = isPvp ? "#ef4444" : "#34d399";
          ctx.fillRect(peer.x - pw / 2, peer.y + 28, pw * pr, 5);
          ctx.font = "800 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = isPvp ? "#fca5a5" : "#6ee7b7";
          ctx.fillText(peer.name, peer.x, peer.y - 30);
        }
      }

      // Player jet
      if (player && player.alive) {
        const rollAngle = player.rollTimer > 0 ? (1 - player.rollTimer / player.rollDuration) * Math.PI * 2 : 0;
        ctx.save();
        ctx.translate(player.x, player.y);

        // Subtle seeker cone arc when missiles available
        if (player.missiles > 0) {
          ctx.save();
          ctx.rotate(player.angle);
          ctx.strokeStyle =
            player.lockProgress >= 1
              ? "rgba(239, 68, 68, 0.28)"
              : "rgba(186, 230, 253, 0.14)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(22, 0);
          ctx.arc(0, 0, 320, -0.42, 0.42);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        }

        // Subtle night navigation glow on player jet during dusk/night/rain (cached sprite!)
        if (world.palette.nightGlow > 0.2) {
          ctx.globalAlpha = clamp(world.palette.nightGlow * 0.9, 0, 1);
          if (playerGlowSprite) {
            ctx.drawImage(playerGlowSprite, -48, -48);
          } else {
            ctx.fillStyle = "rgba(224, 242, 254, 0.14)";
            ctx.beginPath();
            ctx.arc(0, 0, 44, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }

        // Subtle spawn shield shimmer during respawn invulnerability
        if (player.invulnTimer > 0.5) {
          const sp = 0.5 + 0.5 * Math.sin(worldTime * 22);
          ctx.strokeStyle = `rgba(110, 231, 183, ${(0.35 + sp * 0.45).toFixed(3)})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, 32 + sp * 4, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Subtle auto-fire active forward arc on player nose
        if (autoFireActive) {
          ctx.save();
          ctx.rotate(player.angle);
          ctx.strokeStyle = "rgba(52, 211, 153, 0.72)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 38, -0.34, 0.34);
          ctx.stroke();
          ctx.restore();
        }

        ctx.rotate(player.angle);
        drawAircraft(ctx, player.id, player.spec.livery, {
          scale: 1.08,
          bank: player.bank,
          rollAngle,
          boosting: player.boosting,
          thrust: player.boosting ? 1.3 : 0.85,
          time: worldTime,
          muzzleFlash: player.muzzleFlash > 0,
          isSpace: isSpaceTheater,
        });
        ctx.restore();

        // Diegetic world-space player health bar right beneath the aircraft (fast fillRect!)
        const hpRatio = clamp(player.hull / player.maxHull, 0, 1);
        const bw = 48;
        const bh = 6;
        const bx = player.x - bw / 2;
        const by = player.y + 30;
        ctx.fillStyle = "rgba(8, 22, 36, 0.78)";
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle =
          hpRatio < 0.3 ? "#ef4444" : hpRatio < 0.6 ? "#f59e0b" : "#34d399";
        ctx.fillRect(bx, by, bw * hpRatio, bh);
        ctx.strokeStyle = damageFlash > 0.12 ? "#fca5a5" : "rgba(255, 255, 255, 0.45)";
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);

        // Subtle boost sliver beneath health bar
        const boostRatio = clamp(player.boost / 100, 0, 1);
        ctx.fillStyle = "rgba(8, 22, 36, 0.55)";
        ctx.fillRect(bx, by + bh + 2.5, bw, 2.5);
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(bx, by + bh + 2.5, bw * boostRatio, 2.5);
      }
    }

    // Layer 13: Fire, Shockwaves & Debris (no per-particle save/restore!)
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.kind === "smoke") continue;
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      if (p.kind === "ring") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4 * a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "fire") {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.r), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "shard") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.len / 2, -2, p.len, 4);
        ctx.restore();
      } else if (p.kind === "spark") {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
    }
    ctx.globalAlpha = 1;

    // Layer 14: High-altitude wispy clouds (fly right through them!)
    world.drawCloudLayer(ctx, world.highClouds, cam.x, cam.y, viewW, viewH, cam.zoom, true);

    // Layer 15: Tactical world reticles (lead indicator + lock-on diamond)
    if (mode === "playing" && player && player.alive) {
      drawCombatReticles(ctx);
    }

    // Layer 16: Floating combat popups
    for (const f of floaters) {
      const a = clamp(f.life / f.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `800 ${f.size}px ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(9, 20, 34, 0.72)";
      ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();

    // Screen-space weather & atmospheric tint (Dusk / Night / Rain / Lightning / World-Space Snow)
    world.drawAtmosphere(ctx, viewW, viewH, dpr, cam.x, cam.y);

    // Screen-space offscreen target indicators & sector return hint
    if (mode === "playing" && player && player.alive) {
      drawEdgeIndicators();
      if (controlMode === "mouse") {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mouse.x - 16, mouse.y);
        ctx.lineTo(mouse.x - 7, mouse.y);
        ctx.moveTo(mouse.x + 7, mouse.y);
        ctx.lineTo(mouse.x + 16, mouse.y);
        ctx.moveTo(mouse.x, mouse.y - 16);
        ctx.lineTo(mouse.x, mouse.y - 7);
        ctx.moveTo(mouse.x, mouse.y + 7);
        ctx.lineTo(mouse.x, mouse.y + 16);
        ctx.stroke();
        ctx.restore();
      }
      drawRadar();
    }

    // Cinematic world-to-world warp transition rendered cleanly on top
    if (realmTransition) {
      drawRealmTransition(ctx);
    }
  }

  function drawCombatReticles(ctx) {
    // Lead aim dot on closest enemy ahead
    let leadTarget = null;
    let bestDist = 760;
    for (const e of enemies) {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < bestDist) {
        bestDist = d;
        leadTarget = e;
      }
    }
    if (leadTarget) {
      const t = bestDist / player.spec.bulletSpeed;
      const lx = leadTarget.x + Math.cos(leadTarget.angle) * leadTarget.speed * t;
      const ly = leadTarget.y + Math.sin(leadTarget.angle) * leadTarget.speed * t;
      ctx.save();
      ctx.strokeStyle = autoFireActive ? "rgba(251, 191, 36, 0.9)" : "rgba(255, 255, 255, 0.52)";
      ctx.lineWidth = autoFireActive ? 2.2 : 1.5;
      ctx.setLineDash(DASH_LEAD);
      ctx.beginPath();
      ctx.moveTo(leadTarget.x, leadTarget.y);
      ctx.lineTo(lx, ly);
      ctx.stroke();
      ctx.setLineDash(DASH_EMPTY);
      ctx.beginPath();
      ctx.arc(lx, ly, autoFireActive ? 10 : 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = autoFireActive ? "#fbbf24" : "rgba(254, 240, 138, 0.9)";
      ctx.beginPath();
      ctx.arc(lx, ly, autoFireActive ? 3 : 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Converging missile lock diamond
    if (player.lockTarget && player.lockProgress > 0.05 && player.missiles > 0) {
      const e = player.lockTarget;
      const locked = player.lockProgress >= 1;
      const sz = 24 + (1 - player.lockProgress) * 26;
      const rot = locked ? Math.PI / 4 : (1 - player.lockProgress) * 1.4;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(rot);
      ctx.strokeStyle = locked ? "#ef4444" : "#fbbf24";
      ctx.lineWidth = locked ? 2.8 : 2.1;
      ctx.strokeRect(-sz / 2, -sz / 2, sz, sz);
      ctx.restore();

      if (locked) {
        ctx.save();
        ctx.font = "800 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#fca5a5";
        ctx.fillText("LOCK", e.x, e.y + 34);
        ctx.restore();
      }
    }
  }

  function drawEdgeIndicators() {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pad = 42;

    const drawPointer = (wx, wy, color, size, label) => {
      const sx = (wx - cam.x) * cam.zoom + viewW / 2;
      const sy = (wy - cam.y) * cam.zoom + viewH / 2;
      if (sx > 24 && sx < viewW - 24 && sy > 24 && sy < viewH - 24) return;

      const angle = Math.atan2(sy - viewH / 2, sx - viewW / 2);
      const maxX = viewW / 2 - pad;
      const maxY = viewH / 2 - pad;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const t = Math.min(
        Math.abs(cos) > 0.001 ? maxX / Math.abs(cos) : Infinity,
        Math.abs(sin) > 0.001 ? maxY / Math.abs(sin) : Infinity
      );
      const px = viewW / 2 + cos * t;
      const py = viewH / 2 + sin * t;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(size, 0);
      ctx.lineTo(-size * 0.7, -size * 0.65);
      ctx.lineTo(-size * 0.35, 0);
      ctx.lineTo(-size * 0.7, size * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (label) {
        ctx.font = "700 9px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = color;
        ctx.fillText(label, px, py + 18);
      }
    };

    for (const e of enemies) {
      const isBoss = e.type === "boss_ace";
      const isAlerting = e.spawnAlertTimer > 0;
      const pulse = 0.5 + 0.5 * Math.sin(worldTime * 11);
      const color = isBoss ? "#ef4444" : e.type === "ace" ? "#fbbf24" : e.type === "striker" ? "#fb923c" : "#f87171";
      const dist = Math.round(Math.hypot(e.x - player.x, e.y - player.y) / 10);
      const label = isBoss ? `BOSS ${dist}0m` : isAlerting ? `MSL ${dist}0m` : `${dist}0m`;
      const size = isBoss ? 14 + pulse * 3 : isAlerting ? 12 + pulse * 3 : (e.type === "ace" ? 11 : 9);
      drawPointer(e.x, e.y, isAlerting ? (pulse > 0.5 ? "#fde047" : "#fb7185") : color, size, label);
    }

    for (const c of crates) {
      drawPointer(c.x, c.y, c.kind === "repair" ? "#34d399" : "#38bdf8", 8, "");
    }

    // Pulsing red edge chevrons pointing to enemy-captured islands / tanks / ships / stations!
    for (const isl of world.islands) {
      if (isl.capturable && isl.owner === "enemy") {
        const dist = Math.round(Math.hypot(isl.x - player.x, isl.y - player.y) / 10);
        drawPointer(isl.x, isl.y, "#ef4444", 12, `BASE ${dist}0m`);
      }
    }
    for (const s of fleet.ships) {
      if (s.owner === "enemy") {
        const dist = Math.round(Math.hypot(s.x - player.x, s.y - player.y) / 10);
        drawPointer(s.x, s.y, "#ef4444", 12, `${s.name} ${dist}0m`);
      }
    }

    for (const m of missiles) {
      if (m.owner === "enemy" && !m.spoofed) {
        drawPointer(m.x, m.y, "#ff2222", 12, "MSL!");
      }
    }

    if (player.outOfBounds) {
      ctx.font = "800 13px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fde047";
      ctx.fillText("◀ RETURN TO COMBAT SECTOR ▶", viewW / 2, 134);
    }

    ctx.restore();
  }

  function drawRadar() {
    const w = radarCanvas.width;
    const h = radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = w / 2 - 6;
    const range = 2200;

    rctx.clearRect(0, 0, w, h);

    // Blit cached static rings & crosshairs
    if (radarBgCanvas) {
      rctx.drawImage(radarBgCanvas, 0, 0);
    }

    // Rotating sweep cone (reuses cached gradient!)
    rctx.save();
    rctx.translate(cx, cy);
    rctx.rotate(radarSweep);
    rctx.fillStyle = radarSweepGrad || "rgba(56, 189, 248, 0.16)";
    rctx.beginPath();
    rctx.moveTo(0, 0);
    rctx.arc(0, 0, r, -0.42, 0);
    rctx.closePath();
    rctx.fill();
    rctx.restore();

    const toRadar = (wx, wy) => {
      const dx = (wx - player.x) / range;
      const dy = (wy - player.y) / range;
      const d = Math.hypot(dx, dy);
      const clampD = Math.min(1, d);
      const a = Math.atan2(dy, dx);
      return {
        x: cx + Math.cos(a) * clampD * (r - 3),
        y: cy + Math.sin(a) * clampD * (r - 3),
      };
    };

    // Capturable 3-tier island outposts
    for (const isl of world.islands) {
      if (!isl.capturable) continue;
      const pt = toRadar(isl.x, isl.y);
      const lvl = isl.level || 0;
      if (isl.underAttackTimer > 0 && Math.sin(worldTime * 18) > 0) {
        rctx.fillStyle = "#ef4444";
        rctx.fillRect(pt.x - 4.4, pt.y - 4.4, 8.8, 8.8);
      } else if (isl.owner === "enemy") {
        rctx.fillStyle = "#dc2626";
        rctx.fillRect(pt.x - 3.8, pt.y - 3.8, 7.6, 7.6);
      } else if (isl.destroyed) {
        rctx.strokeStyle = "#ef4444";
        rctx.lineWidth = 1.6;
        rctx.strokeRect(pt.x - 3.4, pt.y - 3.4, 6.8, 6.8);
      } else if (lvl === 3) {
        rctx.fillStyle = "#fbbf24";
        rctx.fillRect(pt.x - 4.2, pt.y - 4.2, 8.4, 8.4);
      } else if (lvl === 2) {
        rctx.fillStyle = "#22d3ee";
        rctx.fillRect(pt.x - 3.8, pt.y - 3.8, 7.6, 7.6);
      } else if (lvl === 1) {
        rctx.fillStyle = "#34d399";
        rctx.fillRect(pt.x - 3.5, pt.y - 3.5, 7, 7);
      } else {
        rctx.strokeStyle = isl.capturingNow ? "#fbbf24" : "rgba(226, 244, 255, 0.72)";
        rctx.lineWidth = 1.4;
        rctx.strokeRect(pt.x - 3.2, pt.y - 3.2, 6.4, 6.4);
      }
    }

    // Naval warships (rotated diamond markers)
    for (const s of fleet.ships) {
      const pt = toRadar(s.x, s.y);
      rctx.save();
      rctx.translate(pt.x, pt.y);
      rctx.rotate(Math.PI / 4);
      const sz = s.cls === "carrier" ? 5.2 : 3.6;
      if (s.underAttackTimer > 0 && Math.sin(worldTime * 18) > 0) {
        rctx.fillStyle = "#ef4444";
        rctx.fillRect(-sz - 1, -sz - 1, sz * 2 + 2, sz * 2 + 2);
      } else if (s.owner === "enemy") {
        rctx.fillStyle = "#dc2626";
        rctx.fillRect(-sz, -sz, sz * 2, sz * 2);
      } else if (s.destroyed) {
        rctx.strokeStyle = "#ef4444";
        rctx.lineWidth = 1.6;
        rctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
      } else if (s.level === 2) {
        rctx.fillStyle = "#fbbf24";
        rctx.fillRect(-sz, -sz, sz * 2, sz * 2);
      } else if (s.level === 1) {
        rctx.fillStyle = "#34d399";
        rctx.fillRect(-sz, -sz, sz * 2, sz * 2);
      } else {
        rctx.strokeStyle = s.capturingNow ? "#fbbf24" : "#7dd3fc";
        rctx.lineWidth = 1.4;
        rctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
      }
      rctx.restore();
    }

    // Remote multiplayer pilots on radar
    if (net.isActive()) {
      const isPvp = net.getMode() === "pvp";
      for (const peer of net.peers.values()) {
        if (!peer.alive) continue;
        const pt = toRadar(peer.x, peer.y);
        rctx.fillStyle = isPvp ? "#f43f5e" : "#22d3ee";
        rctx.beginPath();
        rctx.arc(pt.x, pt.y, 4.2, 0, Math.PI * 2);
        rctx.fill();
      }
    }

    // Crates
    for (const c of crates) {
      const pt = toRadar(c.x, c.y);
      rctx.fillStyle = "#34d399";
      rctx.fillRect(pt.x - 2.5, pt.y - 2.5, 5, 5);
    }

    // Enemies
    for (const e of enemies) {
      const pt = toRadar(e.x, e.y);
      rctx.fillStyle = e.type === "boss_ace" ? "#f43f5e" : e.type === "ace" ? "#fbbf24" : e.type === "striker" ? "#fb923c" : "#ef4444";
      rctx.beginPath();
      rctx.arc(pt.x, pt.y, e.type === "boss_ace" ? 5.6 : e.type === "ace" ? 4.2 : 3.2, 0, Math.PI * 2);
      rctx.fill();
    }

    // Missiles
    for (const m of missiles) {
      const pt = toRadar(m.x, m.y);
      rctx.fillStyle = m.owner === "player" ? "#7dd3fc" : "#fef08a";
      rctx.beginPath();
      rctx.arc(pt.x, pt.y, 2, 0, Math.PI * 2);
      rctx.fill();
    }

    // Player nose chevron at center
    rctx.save();
    rctx.translate(cx, cy);
    rctx.rotate(player.angle);
    rctx.fillStyle = "#ffffff";
    rctx.beginPath();
    rctx.moveTo(6, 0);
    rctx.lineTo(-4, -3.5);
    rctx.lineTo(-2, 0);
    rctx.lineTo(-4, 3.5);
    rctx.closePath();
    rctx.fill();
    rctx.restore();
  }

  // Main animation loop
  let lastTs = performance.now();
  let lastErrLogTs = 0;
  let lastDamageOpStr = "";
  let lastCloudOpStr = "";
  let lastSpawnBarStr = "";
  let lastInterBarStr = "";
  let lastInterText = "";
  let fpsAccum = 0;
  let fpsFrames = 0;
  let lastFpsShown = -1;
  let perfSimSum = 0;
  let perfDrawSum = 0;
  let perfFrames = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const frameStartMs = performance.now();
    const rawFrameDt = Math.max(0.0005, (ts - lastTs) / 1000);
    const rawDt = Math.min(0.05, rawFrameDt);
    lastTs = ts;

    // Lightweight rolling FPS meter (updates DOM twice per second only)
    fpsFrames++;
    fpsAccum += rawFrameDt;
    if (fpsAccum >= 0.5) {
      const fps = Math.round(fpsFrames / fpsAccum);
      const avgRaf = (fpsAccum * 1000) / fpsFrames;
      const avgSim = perfFrames > 0 ? perfSimSum / perfFrames : 0;
      const avgDraw = perfFrames > 0 ? perfDrawSum / perfFrames : 0;
      fpsFrames = 0;
      fpsAccum = 0;
      perfSimSum = 0;
      perfDrawSum = 0;
      perfFrames = 0;
      if (fpsNumEl) {
        if (fps !== lastFpsShown) {
          lastFpsShown = fps;
          fpsNumEl.textContent = `${fps} FPS`;
        }
        fpsNumEl.title = `Frame: ${avgRaf.toFixed(1)}ms | Sim: ${avgSim.toFixed(2)}ms | Draw: ${avgDraw.toFixed(2)}ms | ${canvas.width}x${canvas.height} @${dpr}x`;
      }
    }

    try {
      // Poll Gamepad API every frame (even while paused/menu for TV remote & Start button!)
      const menuOpen = mode !== "playing" || !leaderboardOverlay.classList.contains("hidden");
      controller.poll(rawDt, menuOpen);

    if (mode !== "paused") {
      worldTime += rawDt;
      world.update(rawDt, (nextSeason) => {
        updateSeasonButton(nextSeason);
      });

      if (hitstopTimer > 0) {
        hitstopTimer -= rawDt;
      } else {
        const dt = rawDt;
        if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - dt * 26);
        if (damageFlash > 0) damageFlash = Math.max(0, damageFlash - dt * 2.4);
        const dmgOpStr = damageFlash <= 0.002 ? "0" : damageFlash.toFixed(2);
        if (dmgOpStr !== lastDamageOpStr) {
          const wasZero = lastDamageOpStr === "0" || lastDamageOpStr === "";
          lastDamageOpStr = dmgOpStr;
          damageVignette.style.opacity = dmgOpStr;
          if (dmgOpStr === "0") damageVignette.style.visibility = "hidden";
          else if (wasZero) damageVignette.style.visibility = "visible";
        }

        if (bannerTimer > 0) {
          bannerTimer -= dt;
          if (bannerTimer <= 0) waveBannerEl.classList.add("hidden");
        }

        if (spawnAlertTimer > 0) {
          spawnAlertTimer = Math.max(0, spawnAlertTimer - dt);
          const barStr = `scaleX(${(spawnAlertTimer / SPAWN_ALERT_DURATION).toFixed(2)})`;
          if (barStr !== lastSpawnBarStr) {
            lastSpawnBarStr = barStr;
            spawnAlertBarEl.style.transform = barStr;
          }
          if (spawnAlertTimer <= 0) spawnAlertEl.classList.add("hidden");
        }

        if (mode === "menu") {
          updateDemo(dt);
          fleet.updateMotion(dt);
          updateBullets(dt);
          updateParticles(dt);
        } else if (mode === "playing") {
          radarSweep = (radarSweep + dt * 2.4) % (Math.PI * 2);
          waveClock += dt;
          if (comboTimer > 0) {
            comboTimer -= dt;
            if (comboTimer <= 0) combo = 1;
          }

          if (player && player.alive) {
            updatePlayer(dt);
            const cover = world.getHighCloudCover(player.x, player.y);
            const cloudOpStr = cover <= 0.01 ? "0" : (cover * 0.22).toFixed(2);
            if (cloudOpStr !== lastCloudOpStr) {
              const wasZero = lastCloudOpStr === "0" || lastCloudOpStr === "";
              lastCloudOpStr = cloudOpStr;
              cloudVeil.style.opacity = cloudOpStr;
              if (cloudOpStr === "0") cloudVeil.style.visibility = "hidden";
              else if (wasZero) cloudVeil.style.visibility = "visible";
            }
          }
          if (!net.isActive() || net.getMode() === "coop") {
            if (!net.isActive() || net.isHost()) {
              updateEnemies(dt);
              updateBases(dt);
              updateFleet(dt);
            } else {
              fleet.updateMotion(dt);
            }
          } else {
            fleet.updateMotion(dt);
          }
          if (net.isActive()) {
            net.interpolatePeers(dt);
            net.sendState(player, score, kills);
            if (net.isHost() && net.getMode() === "coop") {
              net.sendEnemiesSync(enemies);
              net.sendWorldSync(world.islands, fleet.ships, world.theater);
            }
          }
          updateBullets(dt);
          updateMissiles(dt);
          updateFlares(dt);
          updateCrates(dt);
          updateParticles(dt);

          if (realmTransition) {
            const tr = realmTransition;
            const baseZ = getBaseZoom();
            tr.t += dt;
            const half = tr.duration * 0.5;
            if (tr.t <= half) {
              // Climb-out zoom punch
              cam.zoom += (0.58 * baseZ - cam.zoom) * Math.min(1, dt * 4.2);
              cam.shake = Math.min(6, cam.shake + dt * 5);
            } else {
              if (!tr.swapped) {
                tr.swapped = true;
                enterNextRealm(tr.nextTz);
                cam.zoom = 0.58 * baseZ;
              }
              // Smooth arrival ease back into combat view
              cam.zoom += (0.96 * baseZ - cam.zoom) * Math.min(1, dt * 4.0);
            }
            if (tr.t >= tr.duration) {
              realmTransition = null;
            }
          }

          const enemyStructCount = countEnemyCapturedStructures();
          if ((!net.isActive() || (net.getMode() === "coop" && net.isHost())) && player && player.alive && !realmTransition) {
            if (warpingToNext) {
              btnSkipWave.classList.remove("hidden");
              waveClearDelay += dt;
              const warpSec = 6;
              const remaining = Math.max(0, warpSec - waveClearDelay);
              const txt = `ENTERING ${warpingToNext.name} IN ${Math.ceil(remaining)}s`;
              if (txt !== lastInterText) {
                lastInterText = txt;
                intermissionTextEl.textContent = txt;
              }
              const barStr = `scaleX(${(remaining / warpSec).toFixed(2)})`;
              if (barStr !== lastInterBarStr) {
                lastInterBarStr = barStr;
                intermissionBarEl.style.transform = barStr;
              }
              if (waveClearDelay >= warpSec) {
                startRealmTransition(warpingToNext);
              }
            } else if (activeTerritory && activeTerritory.waveActive && enemies.length === 0) {
              const isFinalWaveOfWorld = activeTerritory.wavesCleared >= 3;
              if (isFinalWaveOfWorld && enemyStructCount > 0) {
                // Waves 1–3 clear normally, but the entire WORLD cannot clear until Wave 4 Boss AND all enemy-captured things are destroyed!
                intermissionPanelEl.classList.remove("hidden");
                btnSkipWave.classList.add("hidden");
                const txt = `DESTROY ${enemyStructCount} ENEMY TARGET${enemyStructCount > 1 ? "S" : ""} TO CLEAR WORLD`;
                if (txt !== lastInterText) {
                  lastInterText = txt;
                  intermissionTextEl.textContent = txt;
                }
                if (lastInterBarStr !== "scaleX(1)") {
                  lastInterBarStr = "scaleX(1)";
                  intermissionBarEl.style.transform = "scaleX(1)";
                }
              } else {
                btnSkipWave.classList.remove("hidden");
                activeTerritory.waveActive = false;
                activeTerritory.wavesCleared++;
                score += activeTerritory.wavesCleared === 4 ? 1000 : 350;
                sound.playWaveClear();

                if (activeTerritory.wavesCleared >= 4) {
                  activeTerritory.captured = true;
                  escalationTier++;
                  const clearBonus = Math.round(1500 * getEscalationStats(escalationTier).scoreMult);
                  score += clearBonus;
                  applyPlayerTierUpgrades(true);
                  renderMissilePips();
                  showBanner(
                    `${activeTerritory.name} CLEARED!`,
                    `+${clearBonus} PTS · WEAPONS LV${escalationTier + 1} UPGRADED!`,
                    5.0
                  );

                  // Endless realm cycling: once all 3 realms are cleared, loop into a harder cycle forever!
                  let nextRealm = territories.find((t) => !t.captured);
                  if (!nextRealm) {
                    realmCycle++;
                    for (const t of territories) {
                      t.captured = false;
                      t.wavesCleared = 0;
                      t.waveActive = false;
                    }
                    nextRealm = territories[0];
                  }
                  warpingToNext = nextRealm;
                  waveClearDelay = 0;
                  intermissionPanelEl.classList.remove("hidden");
                } else if (activeTerritory.wavesCleared === 3) {
                  // Pre-Wave-4 Boss warning with extended 12s prep time!
                  waveClearDelay = 0;
                  waveClearedAnnounced = true;
                  showBanner("⚠ BOSS WARNING — WAVE 4/4", "FASTEST APEX ACE INBOUND!", 5.0);
                  triggerSpawnAlert(1, true, "APEX ACE BOSS INBOUND!");
                  sound.playThreatSpawn(true);
                  const txt = `⚠ APEX ACE INBOUND — WAVE 4/4 IN ${BOSS_INTERMISSION_SEC}s`;
                  lastInterText = txt;
                  intermissionTextEl.textContent = txt;
                  lastInterBarStr = "scaleX(1)";
                  intermissionBarEl.style.transform = "scaleX(1)";
                  intermissionPanelEl.classList.remove("hidden");
                } else {
                  waveClearDelay = 0;
                  waveClearedAnnounced = true;
                  showBanner(`${activeTerritory.name}`, `WAVE ${activeTerritory.wavesCleared}/4 CLEARED`);
                  const txt = `${activeTerritory.name} WAVE ${activeTerritory.wavesCleared + 1}/4 IN ${WAVE_INTERMISSION_SEC}s`;
                  lastInterText = txt;
                  intermissionTextEl.textContent = txt;
                  lastInterBarStr = "scaleX(1)";
                  intermissionBarEl.style.transform = "scaleX(1)";
                  intermissionPanelEl.classList.remove("hidden");
                }
              }
            } else if (activeTerritory && !activeTerritory.captured && !activeTerritory.waveActive && enemies.length === 0) {
              btnSkipWave.classList.remove("hidden");
              waveClearDelay += dt;
              const isBossNext = activeTerritory.wavesCleared === 3;
              const totalWait = isBossNext ? BOSS_INTERMISSION_SEC : WAVE_INTERMISSION_SEC;
              const remaining = Math.max(0, totalWait - waveClearDelay);
              const txt = isBossNext
                ? `⚠ APEX ACE INBOUND — WAVE 4/4 IN ${Math.ceil(remaining)}s`
                : `${activeTerritory.name} WAVE ${activeTerritory.wavesCleared + 1}/4 IN ${Math.ceil(remaining)}s`;
              if (txt !== lastInterText) {
                lastInterText = txt;
                intermissionTextEl.textContent = txt;
              }
              const barStr = `scaleX(${(remaining / totalWait).toFixed(2)})`;
              if (barStr !== lastInterBarStr) {
                lastInterBarStr = barStr;
                intermissionBarEl.style.transform = barStr;
              }
              if (waveClearDelay >= totalWait) {
                launchNextWaveNow();
              }
            } else {
              waveClearDelay = 0;
              waveClearedAnnounced = false;
              intermissionPanelEl.classList.add("hidden");
            }
          }

          hudUpdateTimer += dt;
          if (hudUpdateTimer >= 0.08) {
            hudUpdateTimer = 0;
            updateHUD();
          }
        } else if (mode === "gameover") {
          updateParticles(dt);
          updateBullets(dt);
        }
      }
    }

    const drawStartMs = performance.now();
    drawScene();
    const drawEndMs = performance.now();
    perfSimSum += drawStartMs - frameStartMs;
    perfDrawSum += drawEndMs - drawStartMs;
    perfFrames++;
    } catch (err) {
      const now = performance.now();
      if (now - lastErrLogTs > 2000) {
        lastErrLogTs = now;
        console.error("Skyward Ace frame error:", err && err.stack ? err.stack : err);
      }
      if (intermissionPanelEl && intermissionTextEl && mode === "playing") {
        intermissionPanelEl.classList.remove("hidden");
        intermissionTextEl.textContent = "ERR: " + (err && err.message ? err.message : err);
      }
    }
  }

  // Boot
  if (typeof CG !== "undefined") CG.init();
  buildPlaneSelector();
  setControlMode("keyboard");
  updateSeasonButton(world.getCurrentSeason());
  initDemoBattle();
  controller.ensureFocus();
  requestAnimationFrame(frame);
})();
