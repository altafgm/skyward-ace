// Sunlit Pacific Ocean, Archipelago Islands, Parallax Clouds, Seasons & Weather
(function (global) {
  function seededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t)),
    ];
  }

  function rgba(rgb, a) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
  }

  const SEASONS = [
    {
      id: "day",
      label: "DAY",
      banner: "CLEAR SKIES",
      oceanTop: [12, 124, 184],
      oceanMid: [13, 109, 163],
      oceanBot: [8, 76, 117],
      sunColor: [255, 248, 214],
      sunAlpha: 0.24,
      sand: [232, 213, 163],
      grass: [77, 158, 89],
      treeA: [46, 125, 71],
      treeB: [61, 148, 84],
      reef: [45, 212, 191],
      foam: [230, 252, 255],
      cloudTop: [255, 255, 255],
      cloudMid: [209, 232, 248],
      cloudShadow: [6, 34, 58],
      ambient: [255, 255, 255],
      ambientAlpha: 0.0,
      glint: [224, 247, 255],
      glintAlpha: 0.16,
      rain: 0,
      snow: 0,
      nightGlow: 0,
    },
    {
      id: "dusk",
      label: "DUSK",
      banner: "GOLDEN DUSK",
      oceanTop: [122, 76, 112],
      oceanMid: [44, 66, 114],
      oceanBot: [21, 34, 68],
      sunColor: [255, 166, 92],
      sunAlpha: 0.34,
      sand: [222, 178, 132],
      grass: [76, 114, 72],
      treeA: [52, 86, 56],
      treeB: [74, 104, 60],
      reef: [148, 138, 172],
      foam: [255, 219, 196],
      cloudTop: [255, 211, 179],
      cloudMid: [188, 134, 150],
      cloudShadow: [24, 18, 42],
      ambient: [249, 115, 22],
      ambientAlpha: 0.12,
      glint: [254, 215, 170],
      glintAlpha: 0.2,
      rain: 0,
      snow: 0,
      nightGlow: 0.35,
    },
    {
      id: "night",
      label: "NIGHT",
      banner: "NIGHT OPS",
      oceanTop: [28, 66, 118],
      oceanMid: [20, 48, 92],
      oceanBot: [14, 34, 68],
      sunColor: [204, 228, 255],
      sunAlpha: 0.24,
      sand: [142, 148, 166],
      grass: [50, 96, 82],
      treeA: [34, 72, 62],
      treeB: [44, 88, 76],
      reef: [52, 134, 168],
      foam: [186, 214, 240],
      cloudTop: [148, 174, 214],
      cloudMid: [88, 112, 152],
      cloudShadow: [12, 24, 48],
      ambient: [24, 52, 98],
      ambientAlpha: 0.08,
      glint: [204, 234, 255],
      glintAlpha: 0.22,
      rain: 0,
      snow: 0,
      nightGlow: 1.0,
    },
    {
      id: "rain",
      label: "RAIN",
      banner: "STORM FRONT",
      oceanTop: [40, 72, 92],
      oceanMid: [28, 54, 74],
      oceanBot: [16, 36, 52],
      sunColor: [168, 198, 218],
      sunAlpha: 0.1,
      sand: [146, 142, 124],
      grass: [48, 96, 68],
      treeA: [32, 72, 50],
      treeB: [42, 86, 58],
      reef: [48, 118, 126],
      foam: [198, 222, 232],
      cloudTop: [148, 168, 186],
      cloudMid: [92, 112, 132],
      cloudShadow: [10, 20, 32],
      ambient: [30, 52, 72],
      ambientAlpha: 0.16,
      glint: [186, 218, 232],
      glintAlpha: 0.14,
      rain: 1.0,
      snow: 0,
      nightGlow: 0.5,
    },
    {
      id: "winter",
      label: "WINTER",
      banner: "WINTER SQUALL",
      oceanTop: [54, 112, 152],
      oceanMid: [38, 86, 126],
      oceanBot: [20, 56, 92],
      sunColor: [232, 246, 255],
      sunAlpha: 0.22,
      sand: [216, 228, 238],
      grass: [228, 240, 248],
      treeA: [168, 202, 214],
      treeB: [210, 230, 240],
      reef: [126, 198, 224],
      foam: [248, 252, 255],
      cloudTop: [244, 250, 255],
      cloudMid: [186, 210, 230],
      cloudShadow: [18, 42, 68],
      ambient: [186, 230, 255],
      ambientAlpha: 0.08,
      glint: [240, 249, 255],
      glintAlpha: 0.22,
      rain: 0,
      snow: 1.0,
      nightGlow: 0.2,
    },
  ];

  const SEASON_HOLD_SEC = 28;
  const SEASON_BLEND_SEC = 5.5;

  function blendSeason(a, b, t) {
    return {
      oceanTop: lerpRgb(a.oceanTop, b.oceanTop, t),
      oceanMid: lerpRgb(a.oceanMid, b.oceanMid, t),
      oceanBot: lerpRgb(a.oceanBot, b.oceanBot, t),
      sunColor: lerpRgb(a.sunColor, b.sunColor, t),
      sunAlpha: lerp(a.sunAlpha, b.sunAlpha, t),
      sand: lerpRgb(a.sand, b.sand, t),
      grass: lerpRgb(a.grass, b.grass, t),
      treeA: lerpRgb(a.treeA, b.treeA, t),
      treeB: lerpRgb(a.treeB, b.treeB, t),
      reef: lerpRgb(a.reef, b.reef, t),
      foam: lerpRgb(a.foam, b.foam, t),
      cloudTop: lerpRgb(a.cloudTop, b.cloudTop, t),
      cloudMid: lerpRgb(a.cloudMid, b.cloudMid, t),
      cloudShadow: lerpRgb(a.cloudShadow, b.cloudShadow, t),
      ambient: lerpRgb(a.ambient, b.ambient, t),
      ambientAlpha: lerp(a.ambientAlpha, b.ambientAlpha, t),
      glint: lerpRgb(a.glint, b.glint, t),
      glintAlpha: lerp(a.glintAlpha, b.glintAlpha, t),
      rain: lerp(a.rain, b.rain, t),
      snow: lerp(a.snow, b.snow, t),
      nightGlow: lerp(a.nightGlow, b.nightGlow, t),
    };
  }

  const DASH_EMPTY = [];
  const DASH_BOUNDARY = [28, 18];
  const DASH_TERRITORY = [24, 16];
  const DASH_RANGE = [14, 14];
  const DASH_CAP_ZONE = [12, 10];
  const DASH_RUNWAY = [7, 6];

  class World {
    constructor(radius = 3600) {
      this.radius = radius;
      this.islands = [];
      this.lowClouds = [];
      this.highClouds = [];
      this.glints = [];
      this.stars = [];
      this.theater = "ocean"; // "ocean" | "land" | "space"
      this.seasonIdx = 0;
      this.prevSeasonIdx = 0;
      this.seasonTimer = 0;
      this.blendT = 1;
      this.palette = blendSeason(SEASONS[0], SEASONS[0], 1);
      this.lightningAlpha = 0;
      this.rainDrops = [];
      this.snowFlakes = [];
      this._bgCanvas = null;
      this._bgCtx = null;
      this._bgKey = "";
      this._initWeatherParticles();
      this._generate();
    }

    _initWeatherParticles() {
      const r = seededRandom(9901);
      for (let i = 0; i < 110; i++) {
        this.rainDrops.push({
          x: r(),
          y: r(),
          len: 16 + r() * 18,
          speed: 0.72 + r() * 0.55,
          alpha: 0.18 + r() * 0.28,
        });
      }
      for (let i = 0; i < 120; i++) {
        const ang = r() * Math.PI * 2;
        const spd = 14 + r() * 44;
        this.snowFlakes.push({
          x: (r() - 0.5) * 2600,
          y: (r() - 0.5) * 2000,
          vx: Math.cos(ang) * spd + (r() - 0.5) * 18,
          vy: Math.sin(ang) * spd + 18 + r() * 24,
          r: 1.4 + r() * 2.9,
          depth: 0.45 + r() * 0.7, // natural parallax depth
          flutterAmp: 8 + r() * 18,
          flutterSpd: 0.8 + r() * 1.9,
          phase: r() * Math.PI * 2,
          alpha: 0.35 + r() * 0.48,
        });
      }
      // Deep space starfield
      for (let i = 0; i < 240; i++) {
        this.stars.push({
          x: (r() - 0.5) * 3200,
          y: (r() - 0.5) * 2400,
          r: 0.7 + r() * 2.1,
          depth: 0.15 + r() * 0.45,
          phase: r() * Math.PI * 2,
          hue: r() > 0.78 ? "#7dd3fc" : r() > 0.62 ? "#fde68a" : "#ffffff",
        });
      }
    }

    setTheater(id) {
      if (id !== "ocean" && id !== "land" && id !== "space") return;
      this.theater = id;
      const baseNames =
        id === "land"
          ? ["FORT-1", "FORT-2", "MESA", "OUTPOST", "RIDGE", "BASTION", "CITADEL"]
          : id === "space"
          ? ["SAT-1", "SAT-2", "RELAY", "BEACON", "NEXUS", "AEGIS", "PRIME"]
          : ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOXTROT", "GOLF"];
      let idx = 0;
      for (const isl of this.islands) {
        if (isl.capturable) {
          isl.baseName = baseNames[idx++] || `BASE-${idx}`;
        }
      }
      this.resetBases();
      this.lightningAlpha = 0;
    }

    getCurrentSeason() {
      return SEASONS[this.seasonIdx];
    }

    cycleSeason() {
      if (this.theater === "space") return SEASONS[this.seasonIdx];
      this.prevSeasonIdx = this.seasonIdx;
      this.seasonIdx = (this.seasonIdx + 1) % SEASONS.length;
      this.seasonTimer = 0;
      this.blendT = 0;
      return SEASONS[this.seasonIdx];
    }

    resetSeason() {
      this.seasonIdx = 0;
      this.prevSeasonIdx = 0;
      this.seasonTimer = 0;
      this.blendT = 1;
      this.palette = blendSeason(SEASONS[0], SEASONS[0], 1);
      this.lightningAlpha = 0;
    }

    _generate() {
      const rand = seededRandom(42071);

      // Generate generously spaced islands / canyon mesas / moons & planets
      const islandCount = 11;
      for (let i = 0; i < islandCount; i++) {
        let x, y, r, ok;
        for (let tries = 0; tries < 60; tries++) {
          const angle = rand() * Math.PI * 2;
          const dist = Math.sqrt(rand()) * (this.radius * 0.84);
          x = Math.cos(angle) * dist;
          y = Math.sin(angle) * dist;
          r = 68 + rand() * 128;
          ok = true;
          for (const other of this.islands) {
            if (Math.hypot(x - other.x, y - other.y) < r + other.r + 460) {
              ok = false;
              break;
            }
          }
          if (ok) break;
        }
        if (!ok) continue;

        const lobes = [];
        const lobeCount = 6 + Math.floor(rand() * 5);
        for (let j = 0; j < lobeCount; j++) {
          const a = (j / lobeCount) * Math.PI * 2;
          const lr = r * (0.48 + rand() * 0.42);
          const dist = r * (0.18 + rand() * 0.25);
          lobes.push({
            dx: Math.cos(a) * dist,
            dy: Math.sin(a) * dist,
            r: lr,
          });
        }

        const trees = [];
        const treeCount = 8 + Math.floor(rand() * 14);
        for (let t = 0; t < treeCount; t++) {
          const a = rand() * Math.PI * 2;
          const d = rand() * r * 0.52;
          trees.push({
            dx: Math.cos(a) * d,
            dy: Math.sin(a) * d,
            r: 8 + rand() * 16,
            tone: rand() > 0.45 ? "#2e7d47" : "#3d9454",
          });
        }

        // 11 completely distinct Solar-System-inspired worlds (only 1 ringed Saturn!)
        const celestialKinds = [
          { kind: "earth",   base: "#1d4ed8", light: "#60a5fa", dark: "#0b2459", band: "#16a34a", atmo: "rgba(96, 165, 250, 0.24)", ring: null },
          { kind: "jupiter", base: "#c89566", light: "#f2d6b3", dark: "#633d20", band: "#a15830", atmo: "rgba(253, 210, 160, 0.16)", ring: null },
          { kind: "mars",    base: "#b44a27", light: "#e8845a", dark: "#5c1f0e", band: "#7c2d12", atmo: "rgba(251, 146, 60, 0.20)", ring: null },
          { kind: "moon",    base: "#8b98a8", light: "#d6dee8", dark: "#414c59", band: "#5a6675", atmo: "rgba(203, 213, 225, 0.14)", ring: null },
          { kind: "neptune", base: "#1d4f9c", light: "#38bdf8", dark: "#0c1f4a", band: "#60a5fa", atmo: "rgba(56, 189, 248, 0.24)", ring: null },
          { kind: "lava",    base: "#292524", light: "#57534e", dark: "#141210", band: "#f97316", atmo: "rgba(249, 115, 22, 0.22)", ring: null },
          { kind: "venus",   base: "#c9a86b", light: "#f7e3b5", dark: "#6e552c", band: "#e5c687", atmo: "rgba(253, 230, 138, 0.20)", ring: null },
          { kind: "mercury", base: "#78716c", light: "#b8b2ac", dark: "#3b3734", band: "#57534e", atmo: "rgba(214, 211, 209, 0.12)", ring: null },
          { kind: "uranus",  base: "#4eb8b8", light: "#99f6e4", dark: "#165259", band: "#5eead4", atmo: "rgba(94, 234, 212, 0.20)", ring: "rgba(204, 251, 241, 0.28)", thinRing: true },
          { kind: "violet",  base: "#5b3b96", light: "#a78bfa", dark: "#2a1654", band: "#38bdf8", atmo: "rgba(167, 139, 250, 0.20)", ring: null },
          { kind: "saturn",  base: "#c49660", light: "#f0d5ab", dark: "#634625", band: "#9c6d3b", atmo: "rgba(253, 224, 171, 0.16)", ring: "rgba(232, 206, 162, 0.62)" },
        ];
        const cPick = celestialKinds[i % celestialKinds.length];
        const craters = [];
        const craterCount = (cPick.kind === "moon" || cPick.kind === "mars" || cPick.kind === "mercury") ? 5 + Math.floor(rand() * 5) : 0;
        for (let ci = 0; ci < craterCount; ci++) {
          const ca = rand() * Math.PI * 2;
          const cd = rand() * r * 0.54;
          craters.push({
            dx: Math.cos(ca) * cd,
            dy: Math.sin(ca) * cd,
            r: r * (0.06 + rand() * 0.11),
          });
        }

        this.islands.push({
          x,
          y,
          r,
          lobes,
          trees,
          celestial: {
            ...cPick,
            ringTilt: cPick.kind === "uranus" ? 1.32 : -0.32 + (rand() - 0.5) * 0.25,
            craters,
            seed: i * 17 + 3,
          },
          hasPeak: rand() > 0.42,
          capturable: false,
          owner: "neutral",
          level: 0,
          hp: 5,
          maxHp: 5,
          hitCd: 0,
          hitFlash: 0,
          underAttackTimer: 0,
          destroyed: false,
          captureProgress: 0,
          upgradeCooldown: 0,
          captureRadius: r + 76,
          aaRange: 760,
          turretAngle: rand() * Math.PI * 2,
          turretFireCd: 0,
          turretFlash: 0,
          samFireCd: 0,
          baseName: "",
          capturingNow: false,
        });
      }

      // Designate up to 7 well-sized islands as capturable AA outposts
      const baseNames = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOXTROT", "GOLF", "HOTEL"];
      const candidates = [...this.islands].sort((a, b) => b.r - a.r).slice(0, Math.min(7, this.islands.length));
      candidates.forEach((isl, idx) => {
        isl.capturable = true;
        isl.baseName = baseNames[idx] || `OUTPOST-${idx + 1}`;
        isl.captureRadius = Math.max(138, isl.r * 0.92 + 58);
      });

      // Lower cumulus clouds (below aircraft, casting depth)
      for (let i = 0; i < 48; i++) {
        this.lowClouds.push(this._makeCloud(rand, 0.72, 1.0));
      }

      // Wispy high-altitude cloud banks (planes can fly through!)
      for (let i = 0; i < 16; i++) {
        this.highClouds.push(this._makeCloud(rand, 0.9, 0.52));
      }

      // Sunlit ocean wave glint anchors
      for (let i = 0; i < 180; i++) {
        this.glints.push({
          x: (rand() - 0.5) * this.radius * 2.2,
          y: (rand() - 0.5) * this.radius * 2.2,
          len: 18 + rand() * 34,
          phase: rand() * Math.PI * 2,
          speed: 1.2 + rand() * 1.4,
        });
      }
    }

    _makeCloud(rand, sizeScale, alphaScale) {
      const puffCount = 4 + Math.floor(rand() * 5);
      const puffs = [];
      const baseR = (38 + rand() * 58) * sizeScale;
      for (let i = 0; i < puffCount; i++) {
        const a = (i / puffCount) * Math.PI * 2 + rand() * 0.4;
        const d = baseR * (0.28 + rand() * 0.65);
        puffs.push({
          dx: Math.cos(a) * d,
          dy: Math.sin(a) * d,
          r: baseR * (0.48 + rand() * 0.46),
        });
      }
      return {
        x: (rand() - 0.5) * this.radius * 2.3,
        y: (rand() - 0.5) * this.radius * 2.3,
        r: baseR * 1.45,
        puffs,
        driftX: 8 + rand() * 10,
        driftY: 3 + rand() * 5,
        alpha: (0.42 + rand() * 0.3) * alphaScale,
      };
    }

    update(dt, onSeasonChange) {
      // Deep space has NO seasons, rain, snow, or lightning — pure stars & dark galaxies!
      if (this.theater === "space") {
        this.lightningAlpha = 0;
        return;
      }

      const wrap = this.radius * 1.2;
      const moveList = (list, mult) => {
        for (const c of list) {
          c.x += c.driftX * mult * dt;
          c.y += c.driftY * mult * dt;
          if (c.x > wrap) c.x = -wrap;
          if (c.y > wrap) c.y = -wrap;
        }
      };
      moveList(this.lowClouds, 1.0);
      moveList(this.highClouds, 1.65);

      // Season & weather progression
      this.seasonTimer += dt;
      if (this.seasonTimer >= SEASON_HOLD_SEC) {
        this.prevSeasonIdx = this.seasonIdx;
        this.seasonIdx = (this.seasonIdx + 1) % SEASONS.length;
        this.seasonTimer = 0;
        this.blendT = 0;
        if (typeof onSeasonChange === "function") {
          onSeasonChange(SEASONS[this.seasonIdx]);
        }
      }
      if (this.blendT < 1) {
        this.blendT = Math.min(1, this.blendT + dt / SEASON_BLEND_SEC);
      }
      const ease = this.blendT * this.blendT * (3 - 2 * this.blendT);
      this.palette = blendSeason(SEASONS[this.prevSeasonIdx], SEASONS[this.seasonIdx], ease);

      // Rain & snow motion (normalized 0..1 screen coords)
      if (this.palette.rain > 0.02 && this.theater !== "space") {
        for (const d of this.rainDrops) {
          d.x -= 0.24 * d.speed * dt;
          d.y += 1.05 * d.speed * dt;
          if (d.y > 1.06) { d.y = -0.06; d.x = Math.random(); }
          if (d.x < -0.06) d.x = 1.04;
        }
        // Subtle distant blue-silver sky shimmer instead of harsh white full-screen flash
        if (Math.random() < 0.06 * dt * this.palette.rain) {
          this.lightningAlpha = 0.08 + Math.random() * 0.05;
        }
      }
      if (this.lightningAlpha > 0) {
        this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 0.9);
      }

      if (this.palette.snow > 0.02) {
        const halfWrapX = 1300;
        const halfWrapY = 1000;
        for (const s of this.snowFlakes) {
          s.phase += dt * s.flutterSpd;
          s.x += (s.vx + Math.sin(s.phase) * s.flutterAmp) * dt;
          s.y += (s.vy + Math.cos(s.phase * 0.73) * s.flutterAmp * 0.5) * dt;
          if (s.x > halfWrapX) s.x -= halfWrapX * 2;
          if (s.x < -halfWrapX) s.x += halfWrapX * 2;
          if (s.y > halfWrapY) s.y -= halfWrapY * 2;
          if (s.y < -halfWrapY) s.y += halfWrapY * 2;
        }
      }
    }

    getHighCloudCover(px, py) {
      if (this.theater === "space") return 0; // No white cloud veil in deep space!
      let maxCover = 0;
      for (const c of this.highClouds) {
        const d = Math.hypot(px - c.x, py - c.y);
        if (d < c.r * 0.92) {
          const factor = 1 - d / (c.r * 0.92);
          if (factor > maxCover) maxCover = factor;
        }
      }
      return maxCover;
    }

    _ensureBackdropCache(viewW, viewH) {
      const pal = this.palette;
      const bw = Math.max(256, Math.round(viewW * 0.5));
      const bh = Math.max(144, Math.round(viewH * 0.5));
      // Quantize palette key so smooth season blends refresh ~1-2x/sec instead of 120x/sec
      const q = (v) => Math.round(v * 0.5) * 2;
      const key =
        this.theater === "space"
          ? `space:${bw}x${bh}`
          : this.theater === "land"
          ? `land:${bw}x${bh}:${q(pal.nightGlow * 20)}:${q(pal.ambientAlpha * 40)}`
          : `ocean:${bw}x${bh}:${q(pal.oceanTop[0])},${q(pal.oceanTop[1])},${q(pal.oceanTop[2])}:${q(pal.oceanBot[0])},${q(pal.oceanBot[1])},${q(pal.oceanBot[2])}:${q(pal.sunAlpha * 40)}:${q(pal.ambientAlpha * 40)}`;
      if (this._bgCanvas && this._bgKey === key) return this._bgCanvas;
      this._bgKey = key;
      if (!this._bgCanvas && typeof document !== "undefined") {
        this._bgCanvas = document.createElement("canvas");
        this._bgCtx = this._bgCanvas.getContext("2d", { alpha: false });
      }
      if (!this._bgCanvas || !this._bgCtx) return null;
      if (this._bgCanvas.width !== bw || this._bgCanvas.height !== bh) {
        this._bgCanvas.width = bw;
        this._bgCanvas.height = bh;
      }
      const bctx = this._bgCtx;
      const bg = bctx.createLinearGradient(0, 0, bw * 0.6, bh);
      if (this.theater === "space") {
        // Clean dark deep-space void with subtle nebula washes (no drawn spiral galaxies or static background stars)
        bg.addColorStop(0, "#02040a");
        bg.addColorStop(0.5, "#050716");
        bg.addColorStop(1, "#010207");
        bctx.fillStyle = bg;
        bctx.fillRect(0, 0, bw, bh);

        const n1 = bctx.createRadialGradient(bw * 0.22, bh * 0.26, 4, bw * 0.22, bh * 0.26, Math.max(bw, bh) * 0.48);
        n1.addColorStop(0, "rgba(109, 40, 217, 0.2)");
        n1.addColorStop(0.5, "rgba(49, 46, 129, 0.1)");
        n1.addColorStop(1, "rgba(0,0,0,0)");
        bctx.fillStyle = n1;
        bctx.fillRect(0, 0, bw, bh);

        const n2 = bctx.createRadialGradient(bw * 0.78, bh * 0.72, 4, bw * 0.78, bh * 0.72, Math.max(bw, bh) * 0.42);
        n2.addColorStop(0, "rgba(136, 19, 55, 0.16)");
        n2.addColorStop(0.5, "rgba(59, 7, 100, 0.08)");
        n2.addColorStop(1, "rgba(0,0,0,0)");
        bctx.fillStyle = n2;
        bctx.fillRect(0, 0, bw, bh);
        return this._bgCanvas;
      } else if (this.theater === "land") {
        const night = pal.nightGlow * 0.42;
        bg.addColorStop(0, rgba(lerpRgb([178, 134, 92], [68, 74, 98], night), 1));
        bg.addColorStop(0.5, rgba(lerpRgb([148, 108, 72], [52, 58, 82], night), 1));
        bg.addColorStop(1, rgba(lerpRgb([108, 82, 58], [38, 44, 66], night), 1));
        bctx.fillStyle = bg;
        bctx.fillRect(0, 0, bw, bh);
        const sunGrad = bctx.createRadialGradient(bw * 0.16, bh * 0.12, 6, bw * 0.16, bh * 0.12, Math.max(bw, bh) * 0.68);
        sunGrad.addColorStop(0, rgba(pal.sunColor, pal.sunAlpha));
        sunGrad.addColorStop(0.35, rgba(pal.sunColor, pal.sunAlpha * 0.42));
        sunGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        bctx.fillStyle = sunGrad;
        bctx.fillRect(0, 0, bw, bh);
      } else {
        bg.addColorStop(0, rgba(pal.oceanTop, 1));
        bg.addColorStop(0.45, rgba(pal.oceanMid, 1));
        bg.addColorStop(1, rgba(pal.oceanBot, 1));
        bctx.fillStyle = bg;
        bctx.fillRect(0, 0, bw, bh);
        const sunGrad = bctx.createRadialGradient(bw * 0.16, bh * 0.12, 6, bw * 0.16, bh * 0.12, Math.max(bw, bh) * 0.68);
        sunGrad.addColorStop(0, rgba(pal.sunColor, pal.sunAlpha));
        sunGrad.addColorStop(0.35, rgba(pal.sunColor, pal.sunAlpha * 0.42));
        sunGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        bctx.fillStyle = sunGrad;
        bctx.fillRect(0, 0, bw, bh);
      }
      // Bake seasonal ambient wash into cached backdrop (eliminates full-screen per-frame overdraw!)
      if (pal.ambientAlpha > 0.004) {
        bctx.fillStyle = rgba(pal.ambient, pal.ambientAlpha * 0.9);
        bctx.fillRect(0, 0, bw, bh);
      }
      return this._bgCanvas;
    }

    drawOcean(ctx, viewX, viewY, viewW, viewH, zoom, time, dpr = 1) {
      const pal = this.palette;
      const bgCanvas = this._ensureBackdropCache(viewW, viewH);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bgCanvas && bgCanvas.width > 0 && bgCanvas.height > 0) {
        ctx.drawImage(bgCanvas, 0, 0, viewW, viewH);
      } else {
        ctx.fillStyle = this.theater === "space" ? "#050b1d" : this.theater === "land" ? "#946c48" : rgba(pal.oceanMid, 1);
        ctx.fillRect(0, 0, viewW, viewH);
      }

      if (this.theater === "space") {
        // Batched twinkling parallax stars (zero per-star beginPath/arc!)
        const spanX = 3200;
        const spanY = 2400;
        const halfSpanX = spanX * 0.5;
        const halfSpanY = spanY * 0.5;
        const vcx = viewW * 0.5;
        const vcy = viewH * 0.5;
        const hues = ["#ffffff", "#7dd3fc", "#fde68a"];
        for (let hi = 0; hi < 3; hi++) {
          ctx.fillStyle = hues[hi];
          ctx.globalAlpha = 0.85;
          for (let i = 0; i < this.stars.length; i++) {
            const st = this.stars[i];
            if (st.hue !== hues[hi]) continue;
            const twinkle = 0.55 + 0.45 * Math.sin(time * 2.2 + st.phase);
            if (twinkle < 0.25) continue;
            const sx = (((st.x - viewX * st.depth) % spanX) + spanX) % spanX - halfSpanX + vcx;
            const sy = (((st.y - viewY * st.depth) % spanY) + spanY) % spanY - halfSpanY + vcy;
            const sz = st.r * (0.9 + twinkle * 0.55);
            ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
          }
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      const halfW = viewW / (2 * zoom) + 180;
      const halfH = viewH / (2 * zoom) + 180;

      // Subtle tactical nautical grid lines (faint, clean spatial speed reference)
      const gridStep = 260;
      const startX = Math.floor((viewX - halfW) / gridStep) * gridStep;
      const endX = viewX + halfW;
      const startY = Math.floor((viewY - halfH) / gridStep) * gridStep;
      const endY = viewY + halfH;

      ctx.strokeStyle = "rgba(186, 230, 253, 0.11)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = startX; gx <= endX; gx += gridStep) {
        ctx.moveTo(gx, startY);
        ctx.lineTo(gx, endY);
      }
      for (let gy = startY; gy <= endY; gy += gridStep) {
        ctx.moveTo(startX, gy);
        ctx.lineTo(endX, gy);
      }
      ctx.stroke();

      // Land theater: sweeping river carving through canyon continent!
      if (this.theater === "land") {
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(38, 128, 168, 0.52)";
        ctx.lineWidth = 110;
        ctx.beginPath();
        for (let y = -this.radius; y <= this.radius; y += 120) {
          const rx = Math.sin(y * 0.0022) * 520 + Math.cos(y * 0.0009) * 260;
          if (y === -this.radius) ctx.moveTo(rx, y);
          else ctx.lineTo(rx, y);
        }
        ctx.stroke();
        ctx.strokeStyle = "rgba(186, 230, 253, 0.25)";
        ctx.lineWidth = 34;
        ctx.stroke();
        ctx.restore();
      } else if (this.theater === "ocean") {
        // Batched animated wave shimmer glints (1 draw call instead of dozens!)
        ctx.strokeStyle = rgba(pal.glint, pal.glintAlpha * 1.15);
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let i = 0; i < this.glints.length; i++) {
          const g = this.glints[i];
          if (Math.abs(g.x - viewX) > halfW || Math.abs(g.y - viewY) > halfH) continue;
          const pulse = 0.5 + 0.5 * Math.sin(time * g.speed + g.phase);
          if (pulse < 0.35) continue;
          const ox = Math.sin(time * 0.4 + g.phase) * 14;
          const hl = g.len * 0.5;
          ctx.moveTo(g.x + ox - hl, g.y);
          ctx.lineTo(g.x + ox + hl, g.y);
        }
        ctx.stroke();
      }

      // Soft combat sector boundary ring (solid translucent — avoids 328 dashed arc tessellations/frame!)
      ctx.strokeStyle = "rgba(253, 224, 71, 0.34)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    drawTerritories(ctx, territories, activeTerritoryId, time = 0) {
      if (!territories) return;
      for (const tz of territories) {
        const isActive = tz.id === activeTerritoryId;
        const captured = tz.captured;
        const pulse = 0.5 + 0.5 * Math.sin(time * (isActive ? 5.2 : 2.2));

        ctx.save();
        ctx.translate(tz.x, tz.y);

        // Soft territory airspace fill
        ctx.fillStyle = captured
          ? "rgba(16, 185, 129, 0.08)"
          : isActive
          ? `rgba(239, 68, 68, ${(0.08 + pulse * 0.05).toFixed(3)})`
          : "rgba(239, 68, 68, 0.055)";
        ctx.beginPath();
        ctx.arc(0, 0, tz.r, 0, Math.PI * 2);
        ctx.fill();

        // Outer territory ring (solid — zero dash tessellation cost!)
        ctx.strokeStyle = captured
          ? "rgba(52, 211, 153, 0.78)"
          : isActive
          ? `rgba(251, 146, 60, ${(0.65 + pulse * 0.3).toFixed(3)})`
          : "rgba(248, 113, 113, 0.58)";
        ctx.lineWidth = isActive ? 6 : 4;
        ctx.beginPath();
        ctx.arc(0, 0, tz.r, 0, Math.PI * 2);
        ctx.stroke();

        // Center radar emblem & wave progress pips
        ctx.strokeStyle = captured ? "rgba(52, 211, 153, 0.35)" : "rgba(248, 113, 113, 0.32)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.moveTo(-92, 0);
        ctx.lineTo(92, 0);
        ctx.moveTo(0, -92);
        ctx.lineTo(0, 92);
        ctx.stroke();

        // 4 wave pips inside circle center (Wave 4 = Boss Ace!)
        for (let i = 0; i < 4; i++) {
          const px = (i - 1.5) * 24;
          ctx.fillStyle = i < tz.wavesCleared
            ? "#34d399"
            : isActive && i === tz.wavesCleared
            ? (i === 3 ? "#ef4444" : "#fbbf24")
            : "rgba(248, 113, 113, 0.35)";
          ctx.beginPath();
          ctx.arc(px, 24, i === 3 ? 9 : 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(8, 22, 36, 0.65)";
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Bold sector name label painted cleanly in airspace
        ctx.font = "900 26px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(6, 18, 30, 0.52)";
        ctx.fillText(tz.name, 2, -16);
        ctx.fillStyle = captured ? "#6ee7b7" : isActive ? "#fde68a" : "#fca5a5";
        ctx.fillText(tz.name, 0, -18);

        ctx.font = "800 13px ui-monospace, monospace";
        const sub = captured
          ? "SECTOR CAPTURED"
          : isActive
          ? (tz.wavesCleared === 3 ? "WAVE 4/4 · APEX ACE BOSS" : `ASSAULT WAVE ${Math.min(4, tz.wavesCleared + 1)}/4`)
          : `ENEMY TERRITORY · ${tz.wavesCleared}/4 WAVES`;
        ctx.fillStyle = "rgba(6, 18, 30, 0.58)";
        ctx.fillText(sub, 1, 51);
        ctx.fillStyle = captured ? "#a7f3d0" : "#f8fafc";
        ctx.fillText(sub, 0, 50);

        ctx.restore();
      }
    }

    resetBases() {
      for (const isl of this.islands) {
        isl.owner = "neutral";
        isl.level = 0;
        isl.hp = 5;
        isl.maxHp = 5;
        isl.hitCd = 0;
        isl.hitFlash = 0;
        isl.underAttackTimer = 0;
        isl.destroyed = false;
        isl.captureProgress = 0;
        isl.upgradeCooldown = 0;
        isl.turretFireCd = 0;
        isl.turretFlash = 0;
        isl.samFireCd = 0;
        isl.capturingNow = false;
      }
    }

    drawIslands(ctx, viewX, viewY, viewW, viewH, zoom, time = 0) {
      const pal = this.palette;
      const halfW = viewW / (2 * zoom) + 260;
      const halfH = viewH / (2 * zoom) + 260;

      for (let ii = 0; ii < this.islands.length; ii++) {
        const isl = this.islands[ii];
        if (Math.abs(isl.x - viewX) > halfW + isl.r + 120 || Math.abs(isl.y - viewY) > halfH + isl.r + 120) continue;

        ctx.save();
        ctx.translate(isl.x, isl.y);

        // Zero-allocation direct batched vector drawing (no 812x812 offscreen sprite bloat!)
        const lobes = isl.lobes;
        const trees = isl.trees;
        if (this.theater === "space") {
          const cel = isl.celestial || { kind: "moon", base: "#7a8899", light: "#cbd5e1", dark: "#3e4a59", band: "#94a3b8", atmo: "rgba(203, 213, 225, 0.14)", ring: null, ringTilt: -0.35, craters: [] };
          const pr = isl.r * 0.88;

          // Subtle outer atmosphere limb glow
          ctx.fillStyle = cel.atmo;
          ctx.beginPath();
          ctx.arc(0, 0, pr * 1.14, 0, Math.PI * 2);
          ctx.fill();

          // Back half of planetary ring (only Saturn & thin vertical Uranus!)
          if (cel.ring) {
            ctx.save();
            ctx.rotate(cel.ringTilt);
            ctx.strokeStyle = cel.ring;
            ctx.lineWidth = cel.thinRing ? 2.6 : Math.max(7, pr * 0.16);
            ctx.beginPath();
            ctx.ellipse(0, 0, pr * (cel.thinRing ? 1.48 : 1.66), pr * (cel.thinRing ? 0.32 : 0.42), 0, Math.PI, Math.PI * 2);
            ctx.stroke();
            if (!cel.thinRing) {
              ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(0, 0, pr * 1.42, pr * 0.36, 0, Math.PI, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Zero-clip spherical planet/moon body (no stencil mask cost!)
          ctx.fillStyle = cel.base;
          ctx.beginPath();
          ctx.arc(0, 0, pr, 0, Math.PI * 2);
          ctx.fill();

          // Unique surface features per planet archetype (zero clip()!)
          if (cel.kind === "earth") {
            // Continents + emerald/tan landmasses + polar cap + swirling white clouds
            ctx.fillStyle = "#16a34a";
            ctx.beginPath();
            ctx.ellipse(-pr * 0.24, -pr * 0.18, pr * 0.34, pr * 0.22, -0.4, 0, Math.PI * 2);
            ctx.moveTo(pr * 0.38, pr * 0.12);
            ctx.ellipse(pr * 0.22, pr * 0.12, pr * 0.24, pr * 0.3, 0.35, 0, Math.PI * 2);
            ctx.moveTo(-pr * 0.1, pr * 0.44);
            ctx.ellipse(-pr * 0.24, pr * 0.42, pr * 0.2, pr * 0.11, -0.1, 0, Math.PI * 2);
            ctx.fill();
            // Polar ice cap
            ctx.fillStyle = "rgba(241, 245, 249, 0.85)";
            ctx.beginPath();
            ctx.ellipse(-pr * 0.08, -pr * 0.68, pr * 0.32, pr * 0.11, -0.18, 0, Math.PI * 2);
            ctx.fill();
            // Soft swirling clouds
            ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
            ctx.beginPath();
            ctx.ellipse(pr * 0.12, -pr * 0.32, pr * 0.38, pr * 0.07, -0.22, 0, Math.PI * 2);
            ctx.moveTo(-pr * 0.08, pr * 0.2);
            ctx.ellipse(-pr * 0.3, pr * 0.2, pr * 0.28, pr * 0.06, 0.15, 0, Math.PI * 2);
            ctx.fill();
          } else if (cel.kind === "jupiter") {
            // Iconic warm curved gas bands + Great Red Spot storm!
            ctx.save();
            ctx.rotate(-0.18);
            const bands = [
              [-0.46, 0.14, 0.78, "#9a4e2b"],
              [-0.22, 0.11, 0.88, "#f3e1c6"],
              [0.02, 0.16, 0.90, "#b86b3e"],
              [0.28, 0.12, 0.82, "#e8cfa8"],
              [0.48, 0.10, 0.68, "#8c4c2a"],
            ];
            for (let bi = 0; bi < bands.length; bi++) {
              const [by, bh, bw, col] = bands[bi];
              ctx.fillStyle = col;
              ctx.globalAlpha = 0.78;
              ctx.beginPath();
              ctx.ellipse(0, pr * by, pr * bw, pr * bh * 0.55, 0, 0, Math.PI * 2);
              ctx.fill();
            }
            // Great Red Spot
            ctx.globalAlpha = 0.92;
            ctx.fillStyle = "#c2410c";
            ctx.beginPath();
            ctx.ellipse(pr * 0.24, pr * 0.26, pr * 0.21, pr * 0.11, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#fb923c";
            ctx.beginPath();
            ctx.ellipse(pr * 0.24, pr * 0.26, pr * 0.12, pr * 0.06, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            ctx.globalAlpha = 1;
          } else if (cel.kind === "lava") {
            // Glowing molten magma rivers/cracks over dark volcanic crust!
            ctx.strokeStyle = "#f97316";
            ctx.lineWidth = Math.max(2, pr * 0.05);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(-pr * 0.56, -pr * 0.2);
            ctx.quadraticCurveTo(-pr * 0.1, pr * 0.08, pr * 0.42, -pr * 0.34);
            ctx.moveTo(-pr * 0.3, pr * 0.52);
            ctx.quadraticCurveTo(pr * 0.05, pr * 0.12, pr * 0.52, pr * 0.28);
            ctx.stroke();
            ctx.strokeStyle = "#fde047";
            ctx.lineWidth = Math.max(1, pr * 0.02);
            ctx.stroke();
          } else if (cel.kind === "neptune" || cel.kind === "venus" || cel.kind === "violet" || cel.kind === "saturn") {
            // Soft curved atmospheric bands / streaks
            ctx.save();
            ctx.rotate(cel.ringTilt || -0.2);
            ctx.fillStyle = cel.band;
            ctx.globalAlpha = 0.42;
            ctx.beginPath();
            ctx.ellipse(0, -pr * 0.38, pr * 0.72, pr * 0.11, 0, 0, Math.PI * 2);
            ctx.ellipse(0, 0, pr * 0.86, pr * 0.13, 0, 0, Math.PI * 2);
            ctx.ellipse(0, pr * 0.36, pr * 0.7, pr * 0.1, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = cel.light;
            ctx.globalAlpha = 0.32;
            ctx.beginPath();
            ctx.ellipse(-pr * 0.1, -pr * 0.18, pr * 0.62, pr * 0.07, 0, 0, Math.PI * 2);
            ctx.ellipse(pr * 0.08, pr * 0.18, pr * 0.58, pr * 0.06, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            ctx.globalAlpha = 1;
          } else if (cel.kind === "mars") {
            // Polar ice cap + dark basalt canyon patch
            ctx.fillStyle = "rgba(254, 242, 242, 0.78)";
            ctx.beginPath();
            ctx.ellipse(-pr * 0.12, -pr * 0.68, pr * 0.24, pr * 0.09, -0.15, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "rgba(69, 10, 10, 0.34)";
            ctx.beginPath();
            ctx.ellipse(pr * 0.15, pr * 0.1, pr * 0.36, pr * 0.1, -0.25, 0, Math.PI * 2);
            ctx.fill();
          } else if (cel.kind === "moon") {
            // Iconic dark lunar Maria plains
            ctx.fillStyle = "rgba(51, 65, 85, 0.42)";
            ctx.beginPath();
            ctx.ellipse(-pr * 0.22, -pr * 0.18, pr * 0.3, pr * 0.24, -0.3, 0, Math.PI * 2);
            ctx.ellipse(pr * 0.2, pr * 0.18, pr * 0.26, pr * 0.2, 0.2, 0, Math.PI * 2);
            ctx.fill();
          }

          // Dark night-side crescent on bottom-right hemisphere
          ctx.fillStyle = cel.dark;
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.arc(0, 0, pr, -0.58, Math.PI * 0.72);
          ctx.arc(-pr * 0.22, -pr * 0.2, pr * 0.96, Math.PI * 0.68, -0.62, true);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;

          // Bright sunlit crescent specular cap
          ctx.fillStyle = cel.light;
          ctx.globalAlpha = cel.kind === "lava" ? 0.22 : 0.38;
          ctx.beginPath();
          ctx.arc(-pr * 0.3, -pr * 0.28, pr * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;

          // Craters strictly inside sphere boundary (zero clip() needed!)
          if (cel.craters && cel.craters.length > 0) {
            ctx.fillStyle = "rgba(15, 23, 42, 0.34)";
            ctx.beginPath();
            for (let ci = 0; ci < cel.craters.length; ci++) {
              const cr = cel.craters[ci];
              if (Math.hypot(cr.dx, cr.dy) + cr.r > pr * 0.92) continue;
              ctx.moveTo(cr.dx + cr.r, cr.dy);
              ctx.arc(cr.dx, cr.dy, cr.r, 0, Math.PI * 2);
            }
            ctx.fill();
            ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            for (let ci = 0; ci < cel.craters.length; ci++) {
              const cr = cel.craters[ci];
              if (Math.hypot(cr.dx, cr.dy) + cr.r > pr * 0.92) continue;
              ctx.moveTo(cr.dx + cr.r * 0.9, cr.dy + cr.r * 0.1);
              ctx.arc(cr.dx, cr.dy, cr.r * 0.92, 0.2, Math.PI * 0.9);
            }
            ctx.stroke();
          }

          // Front half of planetary ring (wraps cleanly across planet face!)
          if (cel.ring) {
            ctx.save();
            ctx.rotate(cel.ringTilt);
            ctx.strokeStyle = cel.ring;
            ctx.lineWidth = cel.thinRing ? 2.6 : Math.max(7, pr * 0.16);
            ctx.beginPath();
            ctx.ellipse(0, 0, pr * (cel.thinRing ? 1.48 : 1.66), pr * (cel.thinRing ? 0.32 : 0.42), 0, 0, Math.PI);
            ctx.stroke();
            if (!cel.thinRing) {
              ctx.strokeStyle = "rgba(255, 255, 255, 0.26)";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(0, 0, pr * 1.42, pr * 0.36, 0, 0, Math.PI);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Crisp rim highlight & docking platform ring on capturable moons/planets
          ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, pr, 0, Math.PI * 2);
          ctx.stroke();
          if (isl.capturable) {
            ctx.strokeStyle = isl.owner === "enemy" ? "rgba(239,68,68,0.65)" : "rgba(125,211,252,0.55)";
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(0, 0, 48, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if (this.theater === "land") {
          ctx.fillStyle = "rgba(42, 24, 14, 0.35)";
          ctx.beginPath();
          for (let j = 0; j < lobes.length; j++) {
            const l = lobes[j];
            ctx.moveTo(l.dx + 8 + l.r * 1.02, l.dy + 10);
            ctx.arc(l.dx + 8, l.dy + 10, l.r * 1.02, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = "#8c5b3c";
          ctx.beginPath();
          for (let j = 0; j < lobes.length; j++) {
            const l = lobes[j];
            ctx.moveTo(l.dx + l.r * 0.96, l.dy);
            ctx.arc(l.dx, l.dy, l.r * 0.96, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = "#b57c52";
          ctx.beginPath();
          for (let j = 0; j < lobes.length; j++) {
            const l = lobes[j];
            ctx.moveTo(l.dx - 2 + l.r * 0.78, l.dy - 2);
            ctx.arc(l.dx - 2, l.dy - 2, l.r * 0.78, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = "#4d6b3c";
          ctx.beginPath();
          for (let ti = 0; ti < trees.length; ti++) {
            const t = trees[ti];
            if (t.tone !== "#2e7d47") continue;
            ctx.moveTo(t.dx + t.r * 0.85, t.dy);
            ctx.arc(t.dx, t.dy, t.r * 0.85, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = "#6b7c46";
          ctx.beginPath();
          for (let ti = 0; ti < trees.length; ti++) {
            const t = trees[ti];
            if (t.tone === "#2e7d47") continue;
            ctx.moveTo(t.dx + t.r * 0.85, t.dy);
            ctx.arc(t.dx, t.dy, t.r * 0.85, 0, Math.PI * 2);
          }
          ctx.fill();
        } else {
          ctx.fillStyle = rgba(pal.reef, 0.32);
          ctx.beginPath();
          for (let j = 0; j < lobes.length; j++) {
            const l = lobes[j];
            ctx.moveTo(l.dx + l.r * 1.32, l.dy);
            ctx.arc(l.dx, l.dy, l.r * 1.32, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = rgba(pal.foam, 0.44);
          ctx.beginPath();
          for (let j = 0; j < lobes.length; j++) {
            const l = lobes[j];
            ctx.moveTo(l.dx + l.r * 1.07, l.dy);
            ctx.arc(l.dx, l.dy, l.r * 1.07, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = rgba(pal.sand, 1);
          ctx.beginPath();
          for (let j = 0; j < lobes.length; j++) {
            const l = lobes[j];
            ctx.moveTo(l.dx + l.r, l.dy);
            ctx.arc(l.dx, l.dy, l.r, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = rgba(pal.grass, 1);
          ctx.beginPath();
          for (let j = 0; j < lobes.length; j++) {
            const l = lobes[j];
            ctx.moveTo(l.dx + l.r * 0.8, l.dy);
            ctx.arc(l.dx, l.dy, l.r * 0.8, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = "rgba(18, 36, 30, 0.22)";
          ctx.beginPath();
          for (let ti = 0; ti < trees.length; ti++) {
            const t = trees[ti];
            ctx.moveTo(t.dx + 4 + t.r, t.dy + 5);
            ctx.arc(t.dx + 4, t.dy + 5, t.r, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = rgba(pal.treeA, 1);
          ctx.beginPath();
          for (let ti = 0; ti < trees.length; ti++) {
            const t = trees[ti];
            if (t.tone !== "#2e7d47") continue;
            ctx.moveTo(t.dx + t.r, t.dy);
            ctx.arc(t.dx, t.dy, t.r, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.fillStyle = rgba(pal.treeB, 1);
          ctx.beginPath();
          for (let ti = 0; ti < trees.length; ti++) {
            const t = trees[ti];
            if (t.tone === "#2e7d47") continue;
            ctx.moveTo(t.dx + t.r, t.dy);
            ctx.arc(t.dx, t.dy, t.r, 0, Math.PI * 2);
          }
          ctx.fill();
        }

        if (isl.hasPeak && !isl.capturable) {
          ctx.fillStyle = "#8a947d";
          ctx.beginPath();
          ctx.arc(0, 0, isl.r * 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#a8b29b";
          ctx.beginPath();
          ctx.arc(-isl.r * 0.06, -isl.r * 0.06, isl.r * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }

        // Capturable 3-tier AA / SAM Outpost visuals
        if (isl.capturable) {
          const level = isl.level || 0;
          const isEnemy = isl.owner === "enemy";
          const captured = isl.owner === "player" && level >= 1;
          const capR = isl.captureRadius;
          const tierColor = isEnemy
            ? "#ef4444"
            : level === 3
            ? "#fbbf24"
            : level === 2
            ? "#22d3ee"
            : level === 1
            ? "#34d399"
            : "#e2f4ff";
          const nextColor = isEnemy ? "#f87171" : level === 2 ? "#fbbf24" : level === 1 ? "#22d3ee" : "#34d399";
          const rangeR = isEnemy ? 680 : level === 3 ? 1050 : level === 2 ? 920 : isl.aaRange;

          // Subtle AA/SAM engagement ring (solid translucent — avoids 1600+ dashed arcs/frame!)
          if (captured || isEnemy) {
            ctx.strokeStyle = isEnemy
              ? "rgba(239, 68, 68, 0.16)"
              : level === 3
              ? "rgba(251, 191, 36, 0.16)"
              : level === 2
              ? "rgba(34, 211, 238, 0.15)"
              : "rgba(52, 211, 153, 0.13)";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, rangeR, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Capture / Upgrade / Under-Attack perimeter zone ring (solid — zero dash tessellation!)
          const atkPulse = isl.underAttackTimer > 0 ? 0.5 + 0.5 * Math.sin(time * 16) : 0;
          ctx.strokeStyle = isl.underAttackTimer > 0
            ? `rgba(239, 68, 68, ${(0.55 + atkPulse * 0.45).toFixed(3)})`
            : isEnemy
            ? "#ef4444"
            : isl.capturingNow
            ? nextColor
            : isl.destroyed
            ? "rgba(239, 68, 68, 0.58)"
            : captured
            ? tierColor
            : "rgba(226, 244, 255, 0.40)";
          ctx.lineWidth = isl.underAttackTimer > 0 ? 4.2 : level === 3 ? 3.8 : captured || isEnemy ? 3 : 2.0;
          ctx.beginPath();
          ctx.arc(0, 0, capR, 0, Math.PI * 2);
          ctx.stroke();

          // Outer fortified halo ring at Lv 2 & Lv 3
          if (level >= 2) {
            ctx.lineWidth = level === 3 ? 2.2 : 1.4;
            ctx.beginPath();
            ctx.arc(0, 0, capR + 9, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Soft fill glow + radial progress arc while capturing or upgrading (Lv 0->1->2->3)
          if (level < 3 && isl.captureProgress > 0) {
            ctx.save();
            ctx.fillStyle = nextColor;
            ctx.globalAlpha = 0.08 + isl.captureProgress * 0.1;
            ctx.beginPath();
            ctx.arc(0, 0, capR, 0, Math.PI * 2);
            ctx.fill();

            ctx.globalAlpha = 0.95;
            ctx.strokeStyle = nextColor;
            ctx.lineWidth = 6;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.arc(0, 0, capR, -Math.PI / 2, -Math.PI / 2 + isl.captureProgress * Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // Soft warm bunker glow at dusk/night/rain (fast concentric circles, zero gradient alloc!)
          if (pal.nightGlow > 0.05) {
            const gR = level === 3 ? 88 : level === 2 ? 78 : captured ? 68 : 48;
            const col = level === 3 ? "251, 191, 36" : level === 2 ? "34, 211, 238" : captured ? "52, 211, 153" : "251, 191, 36";
            ctx.fillStyle = `rgba(${col}, ${(0.1 * pal.nightGlow).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(0, 0, gR, 0, Math.PI * 2);
            ctx.arc(0, 0, gR * 0.56, 0, Math.PI * 2);
            ctx.fill();
          }

          // Ground landing strip / runway on captured islands & fortresses (for wave 2+ respawn!)
          if (captured && !isl.destroyed && this.theater !== "space") {
            ctx.save();
            ctx.rotate(-0.35);
            const rwL = Math.max(76, Math.min(118, isl.r * 0.85));
            const rwW = 18;
            ctx.fillStyle = "#334155";
            ctx.fillRect(-rwL / 2, 26, rwL, rwW);
            ctx.strokeStyle = "rgba(255,255,255,0.5)";
            ctx.lineWidth = 1.2;
            ctx.strokeRect(-rwL / 2, 26, rwL, rwW);
            // Dashed runway centerline
            ctx.strokeStyle = "rgba(255,255,255,0.85)";
            ctx.setLineDash(DASH_RUNWAY);
            ctx.beginPath();
            ctx.moveTo(-rwL / 2 + 8, 26 + rwW / 2);
            ctx.lineTo(rwL / 2 - 8, 26 + rwW / 2);
            ctx.stroke();
            ctx.setLineDash(DASH_EMPTY);
            // Glowing threshold lights at dusk/night
            if (pal.nightGlow > 0.16) {
              ctx.fillStyle = "#6ee7b7";
              for (const ex of [-rwL / 2 + 4, rwL / 2 - 4]) {
                ctx.beginPath();
                ctx.arc(ex, 28, 2, 0, Math.PI * 2);
                ctx.arc(ex, 26 + rwW - 2, 2, 0, Math.PI * 2);
                ctx.fill();
              }
            }
            ctx.restore();
          }

          // Concrete bunker pad
          ctx.fillStyle = "#64748b";
          ctx.beginPath();
          ctx.arc(0, 0, level >= 2 ? 30 : 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = captured ? tierColor : "#cbd5e1";
          ctx.lineWidth = level === 3 ? 3 : 2.5;
          ctx.stroke();

          ctx.fillStyle = "#334155";
          ctx.beginPath();
          ctx.arc(0, 0, 19, 0, Math.PI * 2);
          ctx.fill();

          // Side SAM missile pods (Lv 2: 1 pod, Lv 3: twin quad pods)
          if (level >= 2) {
            const drawPod = (px, py) => {
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(isl.turretAngle);
              ctx.fillStyle = level === 3 ? "#b45309" : "#0e7490";
              ctx.fillRect(-7, -6, 14, 12);
              ctx.strokeStyle = level === 3 ? "#fde68a" : "#67e8f9";
              ctx.lineWidth = 1.2;
              ctx.strokeRect(-7, -6, 14, 12);
              // Missile nose tubes
              ctx.fillStyle = "#f8fafc";
              ctx.beginPath();
              ctx.arc(3, -3, 1.8, 0, Math.PI * 2);
              ctx.arc(3, 3, 1.8, 0, Math.PI * 2);
              if (level === 3) {
                ctx.arc(-2, -3, 1.8, 0, Math.PI * 2);
                ctx.arc(-2, 3, 1.8, 0, Math.PI * 2);
              }
              ctx.fill();
              ctx.restore();
            };
            const cos = Math.cos(isl.turretAngle + Math.PI / 2);
            const sin = Math.sin(isl.turretAngle + Math.PI / 2);
            drawPod(cos * 24, sin * 24);
            if (level === 3) {
              drawPod(-cos * 24, -sin * 24);
            }
          }

          // Rotating twin-barrel AA turret
          ctx.save();
          ctx.rotate(isl.turretAngle);
          ctx.fillStyle = "#e2e8f0";
          ctx.fillRect(6, -5.5, 22, 3.2);
          ctx.fillRect(6, 2.3, 22, 3.2);
          ctx.fillStyle = isEnemy ? "#dc2626" : level === 3 ? "#f59e0b" : level === 2 ? "#06b6d4" : captured ? "#10b981" : "#94a3b8";
          ctx.beginPath();
          ctx.arc(0, 0, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Muzzle flash when firing
          if (isl.turretFlash > 0) {
            ctx.fillStyle = level === 3 ? "#fef08a" : "#a7f3d0";
            ctx.beginPath();
            ctx.arc(29, -3.9, 5.5, 0, Math.PI * 2);
            ctx.arc(29, 3.9, 5.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // Status beacon dot
          const pulse = 0.5 + 0.5 * Math.sin(time * (captured ? 5 : 2.8));
          ctx.fillStyle = isl.destroyed
            ? `rgba(239, 68, 68, ${(0.4 + pulse * 0.5).toFixed(3)})`
            : captured
            ? tierColor
            : `rgba(251, 191, 36, ${(0.45 + pulse * 0.5).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
          ctx.fill();

          // Scorched blast crater when destroyed
          if (isl.destroyed) {
            ctx.fillStyle = "rgba(15, 10, 10, 0.68)";
            ctx.beginPath();
            ctx.arc(0, 0, 26, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "rgba(239, 68, 68, 0.45)";
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // Hit flash halo when Ace hits outpost
          if (isl.hitFlash > 0) {
            ctx.fillStyle = `rgba(254, 215, 170, ${(isl.hitFlash * 2.5).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(0, 0, 34, 0, Math.PI * 2);
            ctx.fill();
          }

          // HP bar (5 pips for player bases when damaged; 2 pips for enemy-captured bases!)
          if (isEnemy) {
            const pipW = 14;
            const gap = 4;
            const totalW = 2 * pipW + gap;
            const px0 = -totalW / 2;
            const py0 = -46;
            for (let k = 0; k < 2; k++) {
              ctx.fillStyle = "rgba(8, 22, 36, 0.84)";
              ctx.fillRect(px0 + k * (pipW + gap) - 1, py0 - 1, pipW + 2, 8);
              ctx.fillStyle = k < isl.hp ? "#ef4444" : "rgba(255,255,255,0.16)";
              ctx.fillRect(px0 + k * (pipW + gap), py0, pipW, 6);
            }
          } else if (captured && !isl.destroyed && isl.hp < isl.maxHp) {
            const pipW = 8;
            const gap = 2;
            const totalW = isl.maxHp * pipW + (isl.maxHp - 1) * gap;
            const px0 = -totalW / 2;
            const py0 = -44;
            for (let k = 0; k < isl.maxHp; k++) {
              ctx.fillStyle = "rgba(8, 22, 36, 0.8)";
              ctx.fillRect(px0 + k * (pipW + gap) - 1, py0 - 1, pipW + 2, 7);
              ctx.fillStyle = k < isl.hp ? (isl.hp <= 2 ? "#ef4444" : "#34d399") : "rgba(255,255,255,0.14)";
              ctx.fillRect(px0 + k * (pipW + gap), py0, pipW, 5);
            }
          }

          // Tier tag & status beneath turret
          const tag = isEnemy
            ? `${isl.baseName} [ENEMY · 2 HIT]`
            : isl.destroyed
            ? `${isl.baseName} [DESTROYED · RECAP]`
            : level === 3
            ? `${isl.baseName} [LV3 · SALVO]`
            : level === 2
            ? `${isl.baseName} [LV2 · MSL]`
            : level === 1
            ? `${isl.baseName} [LV1 · MG]`
            : isl.baseName;
          ctx.font = "800 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(8, 22, 36, 0.78)";
          ctx.fillText(tag, 1, 45);
          ctx.fillStyle = isEnemy || isl.destroyed ? "#fca5a5" : captured ? tierColor : "#f8fafc";
          ctx.fillText(tag, 0, 44);
        }

        ctx.restore();
      }
    }

    drawCloudLayer(ctx, clouds, viewX, viewY, viewW, viewH, zoom, isHigh) {
      if (this.theater === "space") return; // Clean starfield & nebula in deep space!
      const pal = this.palette;
      const halfW = viewW / (2 * zoom) + 220;
      const halfH = viewH / (2 * zoom) + 220;
      const shadowRgb = `${pal.cloudShadow[0] | 0},${pal.cloudShadow[1] | 0},${pal.cloudShadow[2] | 0}`;
      const midRgb = `${pal.cloudMid[0] | 0},${pal.cloudMid[1] | 0},${pal.cloudMid[2] | 0}`;
      const topRgb = `${pal.cloudTop[0] | 0},${pal.cloudTop[1] | 0},${pal.cloudTop[2] | 0}`;

      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        if (Math.abs(c.x - viewX) > halfW + c.r || Math.abs(c.y - viewY) > halfH + c.r) continue;
        const cx = c.x;
        const cy = c.y;
        const puffs = c.puffs;
        if (!isHigh) {
          ctx.fillStyle = `rgba(${shadowRgb},${(c.alpha * 0.24).toFixed(2)})`;
          ctx.beginPath();
          for (let pi = 0; pi < puffs.length; pi++) {
            const p = puffs[pi];
            ctx.moveTo(cx + p.dx + 18 + p.r, cy + p.dy + 22);
            ctx.arc(cx + p.dx + 18, cy + p.dy + 22, p.r, 0, Math.PI * 2);
          }
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${midRgb},${(c.alpha * (isHigh ? 0.56 : 0.92)).toFixed(2)})`;
        ctx.beginPath();
        for (let pi = 0; pi < puffs.length; pi++) {
          const p = puffs[pi];
          ctx.moveTo(cx + p.dx + p.r, cy + p.dy + 4);
          ctx.arc(cx + p.dx, cy + p.dy + 4, p.r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.fillStyle = `rgba(${topRgb},${(c.alpha * (isHigh ? 0.72 : 1)).toFixed(2)})`;
        ctx.beginPath();
        for (let pi = 0; pi < puffs.length; pi++) {
          const p = puffs[pi];
          ctx.moveTo(cx + p.dx - 3 + p.r * 0.88, cy + p.dy - 4);
          ctx.arc(cx + p.dx - 3, cy + p.dy - 4, p.r * 0.88, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }

    drawAtmosphere(ctx, viewW, viewH, dpr = 1, camX = 0, camY = 0) {
      if (this.theater === "space") return; // No weather, snow, rain, or seasons in space!
      const pal = this.palette;
      const hasRain = pal.rain > 0.02 && this.theater !== "space";
      const hasLightning = this.lightningAlpha > 0.01 && this.theater !== "space";
      const hasSnow = pal.snow > 0.02;
      if (!hasRain && !hasLightning && !hasSnow) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Batched rain streaks (1 draw call, butt caps — 4x faster in Skia!)
      if (hasRain) {
        ctx.strokeStyle = `rgba(210, 236, 255, ${(0.32 * pal.rain).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.lineCap = "butt";
        ctx.beginPath();
        for (let i = 0; i < this.rainDrops.length; i++) {
          const d = this.rainDrops[i];
          const x = d.x * viewW;
          const y = d.y * viewH;
          ctx.moveTo(x, y);
          ctx.lineTo(x - d.len * 0.28, y + d.len);
        }
        ctx.stroke();
      }

      // Subtle distant lightning shimmer (never in space, never harsh white flash)
      if (hasLightning) {
        ctx.fillStyle = `rgba(186, 224, 255, ${this.lightningAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, viewW, viewH);
      }

      // Independent world-space drifting snowflakes batched into 2 alpha layers (zero per-flake arc!)
      if (hasSnow) {
        const spanX = 2600;
        const spanY = 2000;
        const halfSX = spanX * 0.5;
        const halfSY = spanY * 0.5;
        const vcx = viewW * 0.5;
        const vcy = viewH * 0.5;
        for (let bucket = 0; bucket < 2; bucket++) {
          ctx.fillStyle = "#ffffff";
          ctx.globalAlpha = (bucket === 0 ? 0.44 : 0.78) * pal.snow;
          for (let i = 0; i < this.snowFlakes.length; i++) {
            const s = this.snowFlakes[i];
            if ((s.alpha > 0.58 ? 1 : 0) !== bucket) continue;
            const sx = (((s.x - camX * s.depth) % spanX) + spanX) % spanX - halfSX + vcx;
            const sy = (((s.y - camY * s.depth) % spanY) + spanY) % spanY - halfSY + vcy;
            if (sx < -16 || sx > viewW + 16 || sy < -16 || sy > viewH + 16) continue;
            const d = s.r * 1.7;
            ctx.fillRect(sx - d * 0.5, sy - d * 0.5, d, d);
          }
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    }
  }

  global.World = World;
  global.SEASONS = SEASONS;
})(window);
