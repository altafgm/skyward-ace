// Aircraft definitions & procedural layered vector fighter renderer
(function (global) {
  const PLAYER_PLANES = {
    falcon: {
      id: "falcon",
      name: "FALCON",
      role: "INTERCEPTOR",
      hull: 100,
      cruiseSpeed: 295,
      minSpeed: 175,
      boostSpeed: 495,
      turnRate: 3.35,      // rad/s at slow speed
      fireRate: 0.088,     // sec between volleys
      bulletSpeed: 980,
      bulletDamage: 12,
      bulletCount: 2,
      bulletSpread: 0.032,
      heavyCannon: false,
      heatPerShot: 2.3,
      coolRate: 34,
      maxMissiles: 4,
      lockTime: 0.78,
      rollCooldown: 2.5,
      boostDrain: 34,
      boostRegen: 20,
      livery: {
        body: "#e8f2fa",
        wing: "#1d5fa7",
        trim: "#f97316",
        nose: "#1e293b",
        canopy: "#38bdf8",
        afterburner: "#60a5fa",
        abCore: "#fef3c7",
      },
      stats: { speed: 80, agility: 92, firepower: 74, armor: 68 },
    },
    raptor: {
      id: "raptor",
      name: "RAPTOR",
      role: "STEALTH",
      hull: 88,
      cruiseSpeed: 325,
      minSpeed: 190,
      boostSpeed: 545,
      turnRate: 3.05,
      fireRate: 0.075,
      bulletSpeed: 1060,
      bulletDamage: 11,
      bulletCount: 2,
      bulletSpread: 0.022,
      heavyCannon: false,
      heatPerShot: 2.0,
      coolRate: 38,
      maxMissiles: 6,
      lockTime: 0.54,
      rollCooldown: 2.8,
      boostDrain: 29,
      boostRegen: 24,
      livery: {
        body: "#475569",
        wing: "#334155",
        trim: "#22d3ee",
        nose: "#1e293b",
        canopy: "#fbbf24",
        afterburner: "#38bdf8",
        abCore: "#e0f2fe",
      },
      stats: { speed: 96, agility: 84, firepower: 84, armor: 58 },
    },
    hornet: {
      id: "hornet",
      name: "HORNET",
      role: "STRIKER",
      hull: 138,
      cruiseSpeed: 272,
      minSpeed: 165,
      boostSpeed: 455,
      turnRate: 2.95,
      fireRate: 0.118,
      bulletSpeed: 930,
      bulletDamage: 16,
      bulletCount: 3,
      bulletSpread: 0.055,
      heavyCannon: true,
      heatPerShot: 3.0,
      coolRate: 31,
      maxMissiles: 5,
      lockTime: 0.85,
      rollCooldown: 2.15,
      boostDrain: 32,
      boostRegen: 22,
      livery: {
        body: "#556b4d",
        wing: "#3f5139",
        trim: "#fbbf24",
        nose: "#292524",
        canopy: "#7dd3fc",
        afterburner: "#fb923c",
        abCore: "#fef08a",
      },
      stats: { speed: 68, agility: 74, firepower: 96, armor: 95 },
    },
  };

  const ENEMY_TYPES = {
    scout: {
      id: "scout",
      name: "BANDIT",
      hull: 38,
      cruiseSpeed: 235,
      maxSpeed: 310,
      turnRate: 2.45,
      fireRate: 0.24,
      burstCount: 3,
      burstCooldown: 1.65,
      bulletSpeed: 640,
      bulletDamage: 7,
      score: 120,
      radius: 17,
      canMissile: false,
      canFlare: false,
      livery: {
        body: "#dc2626",
        wing: "#991b1b",
        trim: "#fde68a",
        nose: "#1f2937",
        canopy: "#1e293b",
        afterburner: "#f97316",
        abCore: "#fef3c7",
      },
    },
    striker: {
      id: "striker",
      name: "HEAVY",
      hull: 78,
      cruiseSpeed: 210,
      maxSpeed: 270,
      turnRate: 1.95,
      fireRate: 0.2,
      burstCount: 4,
      burstCooldown: 2.0,
      bulletSpeed: 610,
      bulletDamage: 10,
      score: 260,
      radius: 21,
      canMissile: true,
      missileCooldown: 8.5,
      canFlare: false,
      livery: {
        body: "#475569",
        wing: "#b45309",
        trim: "#fef08a",
        nose: "#111827",
        canopy: "#38bdf8",
        afterburner: "#fb923c",
        abCore: "#fef3c7",
      },
    },
    ace: {
      id: "ace",
      name: "ACE",
      hull: 360,
      cruiseSpeed: 340,
      maxSpeed: 450, // Fast elite speed, strictly below every player jet's afterburner (455-545)
      turnRate: 4.15,
      fireRate: 0.095,
      burstCount: 7,
      burstCooldown: 0.82,
      bulletSpeed: 920,
      bulletDamage: 13,
      score: 1500,
      radius: 19,
      canMissile: true,
      missileCooldown: 3.4,
      canFlare: true,
      livery: {
        body: "#1e293b",
        wing: "#0f172a",
        trim: "#fbbf24",
        nose: "#f59e0b",
        canopy: "#f43f5e",
        afterburner: "#f43f5e",
        abCore: "#fef08a",
      },
    },
    boss_ace: {
      id: "boss_ace",
      name: "APEX ACE",
      hull: 720,
      cruiseSpeed: 405,
      maxSpeed: 540, // Fastest enemy jet in the entire game!
      turnRate: 4.55,
      fireRate: 0.082,
      burstCount: 8,
      burstCooldown: 0.72,
      bulletSpeed: 980,
      bulletDamage: 14,
      score: 3500,
      radius: 23,
      canMissile: true,
      missileCooldown: 2.8,
      canFlare: true,
      livery: {
        body: "#450a0a",
        wing: "#1c1917",
        trim: "#fbbf24",
        nose: "#ef4444",
        canopy: "#fde047",
        afterburner: "#ef4444",
        abCore: "#ffffff",
      },
    },
  };

  const ACE_CALLSIGNS = ["VIPER-1", "KESTREL", "SPECTRE", "MANTIS", "RAVEN", "COBRA-9", "JACKAL", "RONIN"];

  // Distinct Ace Expert airframes & liveries so every wave & encounter showcases varied elite jets
  const ACE_VARIANTS = [
    {
      modelId: "ace_su47",
      callsigns: ["VIPER-1", "COBRA-9"],
      livery: {
        body: "#1e293b",
        wing: "#0f172a",
        trim: "#fbbf24",
        nose: "#f59e0b",
        canopy: "#f43f5e",
        afterburner: "#f43f5e",
        abCore: "#fef08a",
      },
    },
    {
      modelId: "ace_needle",
      callsigns: ["KESTREL", "RAVEN"],
      livery: {
        body: "#0f172a",
        wing: "#1d4ed8",
        trim: "#38bdf8",
        nose: "#e2e8f0",
        canopy: "#f43f5e",
        afterburner: "#38bdf8",
        abCore: "#f0f9ff",
      },
    },
    {
      modelId: "ace_scythe",
      callsigns: ["MANTIS", "JACKAL"],
      livery: {
        body: "#27272a",
        wing: "#064e3b",
        trim: "#a3e635",
        nose: "#ecfccb",
        canopy: "#ef4444",
        afterburner: "#fb923c",
        abCore: "#fef08a",
      },
    },
    {
      modelId: "ace_spectre",
      callsigns: ["SPECTRE", "RONIN"],
      livery: {
        body: "#31102f",
        wing: "#18181b",
        trim: "#f43f5e",
        nose: "#fde047",
        canopy: "#fbbf24",
        afterburner: "#e879f9",
        abCore: "#ffffff",
      },
    },
  ];

  // Distinct Wave-4 Apex Boss liveries per realm
  const BOSS_VARIANTS = {
    ocean: {
      modelId: "boss_apex",
      callsign: "PHANTOM-X",
      livery: {
        body: "#450a0a",
        wing: "#1c1917",
        trim: "#fbbf24",
        nose: "#ef4444",
        canopy: "#fde047",
        afterburner: "#ef4444",
        abCore: "#ffffff",
      },
    },
    land: {
      modelId: "boss_apex",
      callsign: "VALKYR-0",
      livery: {
        body: "#78350f",
        wing: "#27272a",
        trim: "#f59e0b",
        nose: "#fde68a",
        canopy: "#ef4444",
        afterburner: "#f97316",
        abCore: "#fef08a",
      },
    },
    space: {
      modelId: "boss_apex",
      callsign: "NOVA-OMEGA",
      livery: {
        body: "#3b0764",
        wing: "#09090b",
        trim: "#22d3ee",
        nose: "#e879f9",
        canopy: "#fde047",
        afterburner: "#38bdf8",
        abCore: "#ffffff",
      },
    },
  };

  // Draws an aircraft facing +X at origin.
  // opts: { scale, bank (-1..1), rollAngle (0..2pi), boosting, thrust (0..1), isShadow, time, muzzleFlash }
  function drawAircraft(ctx, modelId, livery, opts = {}) {
    const scale = opts.scale || 1;
    const bank = Math.max(-1, Math.min(1, opts.bank || 0));
    const rollAngle = opts.rollAngle || 0;
    const isShadow = !!opts.isShadow;
    const boosting = !!opts.boosting;
    const thrust = opts.thrust !== undefined ? opts.thrust : 0.7;
    const time = opts.time || 0;

    // Wing foreshortening from banking + barrel roll spin
    const rollScaleY = Math.cos(rollAngle);
    const bankScaleY = 1 - Math.abs(bank) * 0.24;
    const effectiveY = rollScaleY * bankScaleY;
    const showScaleY = Math.abs(effectiveY) < 0.18 ? (effectiveY >= 0 ? 0.18 : -0.18) : effectiveY;

    ctx.save();
    ctx.scale(scale, scale * showScaleY);

    const shadowColor = opts.shadowColor || "rgba(4, 18, 32, 0.26)";
    const fill = (color) => {
      ctx.fillStyle = isShadow ? shadowColor : color;
    };
    const stroke = (color, w = 1) => {
      if (isShadow) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
    };

    // Afterburner / Plasma Rocket Thruster plume (skip on shadows)
    if (!isShadow && thrust > 0.1) {
      const flicker = 0.85 + Math.sin(time * 58) * 0.18;
      const isSpace = !!opts.isSpace;
      const isEnemyModel = modelId === "scout" || modelId === "striker" || modelId === "ace" || modelId.startsWith("ace_") || modelId === "boss_apex";
      const twin = modelId === "raptor" || modelId === "hornet" || modelId === "striker" || modelId === "ace" || modelId.startsWith("ace_") || modelId === "boss_apex";
      const offsets = modelId === "boss_apex" ? [-5.4, 5.4] : twin ? [-4.2, 4.2] : [0];

      if (isSpace) {
        // Space Plasma / Ion Rocket Thrusters: wide ionized halo, violet/cyan sheath, white ion core & magnetic-pinch rings!
        const plasmaOuter = isEnemyModel ? "#f43f5e" : "#38bdf8";
        const plasmaMid = isEnemyModel ? "#fb923c" : "#a78bfa";
        const plasmaCore = "#f0f9ff";
        const len = (boosting ? 40 : 18 + thrust * 10) * flicker;
        const nozzleW = boosting ? 5.8 : 3.8;

        for (const oy of offsets) {
          // Soft ambient plasma halo bloom
          ctx.globalAlpha = boosting ? 0.34 : 0.2;
          ctx.fillStyle = plasmaOuter;
          ctx.beginPath();
          ctx.arc(-20, oy, boosting ? 17 : 10, 0, Math.PI * 2);
          ctx.fill();

          // Outer ionized rocket exhaust fan
          ctx.globalAlpha = 0.62;
          ctx.fillStyle = plasmaOuter;
          ctx.beginPath();
          ctx.moveTo(-14, oy - nozzleW);
          ctx.lineTo(-14 - len, oy);
          ctx.lineTo(-14, oy + nozzleW);
          ctx.closePath();
          ctx.fill();

          // Electric secondary plasma sheath
          ctx.globalAlpha = 0.8;
          ctx.fillStyle = plasmaMid;
          ctx.beginPath();
          ctx.moveTo(-14, oy - nozzleW * 0.68);
          ctx.lineTo(-14 - len * 0.72, oy);
          ctx.lineTo(-14, oy + nozzleW * 0.68);
          ctx.closePath();
          ctx.fill();

          // Incandescent white-cyan ion core
          ctx.globalAlpha = 0.96;
          ctx.fillStyle = plasmaCore;
          ctx.beginPath();
          ctx.moveTo(-14, oy - nozzleW * 0.42);
          ctx.lineTo(-14 - len * 0.48, oy);
          ctx.lineTo(-14, oy + nozzleW * 0.42);
          ctx.closePath();
          ctx.fill();

          // Nozzle ionization glow disc
          ctx.beginPath();
          ctx.arc(-14.5, oy, boosting ? 3.5 : 2.3, 0, Math.PI * 2);
          ctx.fill();

          // Pulsing magnetic-pinch plasma rings traveling down the exhaust stream
          const rings = boosting ? 4 : 2;
          ctx.strokeStyle = isEnemyModel ? "#fde68a" : "#bae6fd";
          ctx.lineWidth = boosting ? 1.5 : 1.1;
          for (let ri = 0; ri < rings; ri++) {
            const phase = ((time * 9 + ri / rings) % 1);
            const rx = -17 - phase * (len * 0.85);
            const rRad = (boosting ? 3.8 : 2.4) * (1 - phase * 0.45);
            ctx.globalAlpha = (1 - phase) * 0.82;
            ctx.beginPath();
            ctx.ellipse(rx, oy, rRad * 0.35, rRad, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      } else {
        const len = (boosting ? 30 : 10 + thrust * 8) * flicker;
        for (const oy of offsets) {
          // Outer heat bloom when boosting (zero gradient allocation!)
          if (boosting) {
            ctx.globalAlpha = 0.26;
            ctx.fillStyle = livery.afterburner || "#38bdf8";
            ctx.beginPath();
            ctx.arc(-22, oy, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          // Layered jet plume cones (fast & crisp at 120 FPS)
          ctx.globalAlpha = 0.78;
          ctx.fillStyle = livery.afterburner || "#38bdf8";
          ctx.beginPath();
          ctx.moveTo(-14, oy - (boosting ? 4.1 : 2.5));
          ctx.lineTo(-14 - len, oy);
          ctx.lineTo(-14, oy + (boosting ? 4.1 : 2.5));
          ctx.closePath();
          ctx.fill();

          ctx.globalAlpha = 0.92;
          ctx.fillStyle = livery.abCore || "#fef08a";
          ctx.beginPath();
          ctx.moveTo(-14, oy - (boosting ? 2.4 : 1.5));
          ctx.lineTo(-14 - len * 0.56, oy);
          ctx.lineTo(-14, oy + (boosting ? 2.4 : 1.5));
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;

          // Crisp Mach shock diamonds pulsing inside the jet stream
          const diamonds = boosting ? 3 : 1;
          ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
          for (let d = 0; d < diamonds; d++) {
            const pulse = 0.72 + 0.28 * Math.sin(time * 72 + d * 1.9);
            const dx = -17.5 - d * 6.8;
            ctx.beginPath();
            ctx.ellipse(dx, oy, (boosting ? 2.4 : 1.7) * pulse, (boosting ? 1.5 : 1.0) * pulse, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    if (modelId === "falcon") {
      // Classic agile delta-wing interceptor (F-16 silhouette)
      // Horizontal stabilizers
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(-10, -3);
      ctx.lineTo(-18, -11);
      ctx.lineTo(-20, -9);
      ctx.lineTo(-16, -2);
      ctx.lineTo(-16, 2);
      ctx.lineTo(-20, 9);
      ctx.lineTo(-18, 11);
      ctx.lineTo(-10, 3);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.45)", 0.8);

      // Main swept wings
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(8, -4);
      ctx.lineTo(-7, -21);
      ctx.lineTo(-13, -19.5);
      ctx.lineTo(-11, -4);
      ctx.lineTo(-11, 4);
      ctx.lineTo(-13, 19.5);
      ctx.lineTo(-7, 21);
      ctx.lineTo(8, 4);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.5)", 0.9);

      // Wingtip trim stripes & missile rails
      if (!isShadow) {
        fill(livery.trim);
        ctx.fillRect(-12, -20.5, 6.5, 2.5);
        ctx.fillRect(-12, 18, 6.5, 2.5);
        fill("#1e293b");
        ctx.fillRect(-14, -22, 10, 1.5);
        ctx.fillRect(-14, 20.5, 10, 1.5);
      }

      // Fuselage
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(23, 0);
      ctx.quadraticCurveTo(15, -5.2, 2, -5);
      ctx.lineTo(-16, -3.6);
      ctx.lineTo(-16, 3.6);
      ctx.lineTo(2, 5);
      ctx.quadraticCurveTo(15, 5.2, 23, 0);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.45)", 0.9);

      // Nose radome
      fill(livery.nose);
      ctx.beginPath();
      ctx.moveTo(23, 0);
      ctx.quadraticCurveTo(19, -2.5, 15, -2.7);
      ctx.lineTo(15, 2.7);
      ctx.quadraticCurveTo(19, 2.5, 23, 0);
      ctx.closePath();
      ctx.fill();
    } else if (modelId === "raptor") {
      // Angular stealth twin-tail fighter (F-22 silhouette)
      // Tailplanes
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(-9, -4);
      ctx.lineTo(-18, -12.5);
      ctx.lineTo(-21, -8.5);
      ctx.lineTo(-16, -3);
      ctx.lineTo(-16, 3);
      ctx.lineTo(-21, 8.5);
      ctx.lineTo(-18, 12.5);
      ctx.lineTo(-9, 4);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.6)", 0.8);

      // Diamond stealth wings
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(10, -4.5);
      ctx.lineTo(-3, -22);
      ctx.lineTo(-12, -19.5);
      ctx.lineTo(-11, -5);
      ctx.lineTo(-11, 5);
      ctx.lineTo(-12, 19.5);
      ctx.lineTo(-3, 22);
      ctx.lineTo(10, 4.5);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.6)", 0.9);

      // Leading edge cyan accents
      if (!isShadow) {
        ctx.strokeStyle = livery.trim;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(6.5, -7.8);
        ctx.lineTo(-3.2, -21);
        ctx.moveTo(6.5, 7.8);
        ctx.lineTo(-3.2, 21);
        ctx.stroke();
      }

      // Blended chine fuselage
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.lineTo(12, -6.4);
      ctx.lineTo(-16, -6.2);
      ctx.lineTo(-17, 0);
      ctx.lineTo(-16, 6.2);
      ctx.lineTo(12, 6.4);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.55)", 0.9);

      // Twin canted vertical tails
      if (!isShadow) {
        ctx.strokeStyle = livery.trim;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-10, -4.8);
        ctx.lineTo(-18, -7.5);
        ctx.moveTo(-10, 4.8);
        ctx.lineTo(-18, 7.5);
        ctx.stroke();
      }
    } else if (modelId === "hornet") {
      // Heavy twin-engine swept-wing striker
      // Tailplanes
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(-11, -5);
      ctx.lineTo(-19, -13);
      ctx.lineTo(-22, -9.5);
      ctx.lineTo(-17, -4);
      ctx.lineTo(-17, 4);
      ctx.lineTo(-22, 9.5);
      ctx.lineTo(-19, 13);
      ctx.lineTo(-11, 5);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.55)", 0.9);

      // Broad armored wings
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(9, -6);
      ctx.lineTo(-2, -23.5);
      ctx.lineTo(-10.5, -22);
      ctx.lineTo(-10, -6);
      ctx.lineTo(-10, 6);
      ctx.lineTo(-10.5, 22);
      ctx.lineTo(-2, 23.5);
      ctx.lineTo(9, 6);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.6)", 1);

      // Invasion stripes & hardpoints
      if (!isShadow) {
        fill(livery.trim);
        ctx.fillRect(-8, -17.5, 6.5, 2.6);
        ctx.fillRect(-8, 14.9, 6.5, 2.6);
        fill("#1f2937");
        ctx.fillRect(-10, -12, 9, 2.2);
        ctx.fillRect(-10, 9.8, 9, 2.2);
      }

      // Twin engine nacelles + nose fuselage
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.quadraticCurveTo(14, -6.5, 0, -6.8);
      ctx.lineTo(-17, -6.8);
      ctx.lineTo(-17, 6.8);
      ctx.lineTo(0, 6.8);
      ctx.quadraticCurveTo(14, 6.5, 22, 0);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.55)", 0.9);

      // Nose cap
      fill(livery.nose);
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(15, -3.5);
      ctx.lineTo(15, 3.5);
      ctx.closePath();
      ctx.fill();
    } else if (modelId === "scout") {
      // Nimble crimson delta bandit
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(12, -2.5);
      ctx.lineTo(-12, -19);
      ctx.lineTo(-15, -13);
      ctx.lineTo(-12, -3);
      ctx.lineTo(-12, 3);
      ctx.lineTo(-15, 13);
      ctx.lineTo(-12, 19);
      ctx.lineTo(12, 2.5);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.5)", 0.9);

      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(21, 0);
      ctx.lineTo(4, -4.6);
      ctx.lineTo(-15, -3.6);
      ctx.lineTo(-15, 3.6);
      ctx.lineTo(4, 4.6);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.5)", 0.8);

      if (!isShadow) {
        fill(livery.trim);
        ctx.fillRect(-13, -15.5, 4, 2.2);
        ctx.fillRect(-13, 13.3, 4, 2.2);
      }
    } else if (modelId === "striker") {
      // Heavy amber twin-boom enemy fighter
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(6, -5);
      ctx.lineTo(-3, -22);
      ctx.lineTo(-12, -20);
      ctx.lineTo(-11, -5);
      ctx.lineTo(-11, 5);
      ctx.lineTo(-12, 20);
      ctx.lineTo(-3, 22);
      ctx.lineTo(6, 5);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.55)", 1);

      // Tail stabilizer bar
      fill(livery.body);
      ctx.fillRect(-19, -12, 5, 24);
      stroke("rgba(15,23,42,0.45)", 0.8);

      // Twin booms
      ctx.fillRect(-19, -9.5, 16, 3.5);
      ctx.fillRect(-19, 6, 16, 3.5);

      // Central fuselage
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(10, -5.8);
      ctx.lineTo(-14, -5.2);
      ctx.lineTo(-14, 5.2);
      ctx.lineTo(10, 5.8);
      ctx.closePath();
      ctx.fill();
      stroke("rgba(15,23,42,0.55)", 0.9);
    } else if (modelId === "ace_needle") {
      // Supersonic cranked-arrow needle interceptor with twin splayed V-tails
      // Splayed rear stabilizers
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(-10, -4);
      ctx.lineTo(-21, -13);
      ctx.lineTo(-23, -8.5);
      ctx.lineTo(-16, -2.5);
      ctx.lineTo(-16, 2.5);
      ctx.lineTo(-23, 8.5);
      ctx.lineTo(-21, 13);
      ctx.lineTo(-10, 4);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 0.8);

      // Cranked-arrow supersonic wings
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(11, -3.5);
      ctx.lineTo(-1, -10.5);
      ctx.lineTo(-10, -23.5);
      ctx.lineTo(-15.5, -20.5);
      ctx.lineTo(-11.5, -5);
      ctx.lineTo(-11.5, 5);
      ctx.lineTo(-15.5, 20.5);
      ctx.lineTo(-10, 23.5);
      ctx.lineTo(-1, 10.5);
      ctx.lineTo(11, 3.5);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 1.0);

      // Silver/cyan wing leading strakes
      if (!isShadow) {
        ctx.strokeStyle = livery.trim;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(9, -4.5);
        ctx.lineTo(-9.5, -22.5);
        ctx.moveTo(9, 4.5);
        ctx.lineTo(-9.5, 22.5);
        ctx.stroke();
      }

      // Long razor needle fuselage
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(13, -4.4);
      ctx.lineTo(-17.5, -4.6);
      ctx.lineTo(-17.5, 4.6);
      ctx.lineTo(13, 4.4);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 0.9);

      // Needle nose tip
      fill(livery.nose);
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(19, -2.5);
      ctx.lineTo(19, 2.5);
      ctx.closePath();
      ctx.fill();
    } else if (modelId === "ace_scythe") {
      // Twin-boom gull-scythe stealth hunter
      // Swept forward scythe wing blades
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(10, -4.5);
      ctx.lineTo(0, -15);
      ctx.lineTo(6, -24);
      ctx.lineTo(-2, -24.5);
      ctx.lineTo(-12.5, -13);
      ctx.lineTo(-11, -5);
      ctx.lineTo(-11, 5);
      ctx.lineTo(-12.5, 13);
      ctx.lineTo(-2, 24.5);
      ctx.lineTo(6, 24);
      ctx.lineTo(0, 15);
      ctx.lineTo(10, 4.5);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 1.05);

      // Outer twin tail booms
      fill(livery.body);
      ctx.fillRect(-20, -12, 17, 3.2);
      ctx.fillRect(-20, 8.8, 17, 3.2);
      if (!isShadow) {
        fill(livery.trim);
        ctx.fillRect(-20, -12.6, 5, 1.6);
        ctx.fillRect(-20, 11, 5, 1.6);
      }

      // Central armored sting fuselage
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.lineTo(11, -5.6);
      ctx.lineTo(-15, -5.0);
      ctx.lineTo(-15, 5.0);
      ctx.lineTo(11, 5.6);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 0.9);
    } else if (modelId === "ace_spectre") {
      // Sawtooth flying-wing stealth chevron (B-2 / YF-23 hybrid)
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(23, 0);
      ctx.lineTo(9, -11);
      ctx.lineTo(-5, -24.5);
      ctx.lineTo(-15, -21);
      ctx.lineTo(-11, -13);
      ctx.lineTo(-18, -8.5);
      ctx.lineTo(-13, -3.5);
      ctx.lineTo(-17, 0);
      ctx.lineTo(-13, 3.5);
      ctx.lineTo(-18, 8.5);
      ctx.lineTo(-11, 13);
      ctx.lineTo(-15, 21);
      ctx.lineTo(-5, 24.5);
      ctx.lineTo(9, 11);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 1.15);

      // Raised stealth diamond spine
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(23, 0);
      ctx.lineTo(6, -6.2);
      ctx.lineTo(-14, -4.8);
      ctx.lineTo(-14, 4.8);
      ctx.lineTo(6, 6.2);
      ctx.closePath();
      ctx.fill();

      if (!isShadow) {
        ctx.strokeStyle = livery.trim;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(14, -5.5);
        ctx.lineTo(-5.5, -23);
        ctx.moveTo(14, 5.5);
        ctx.lineTo(-5.5, 23);
        ctx.stroke();
      }
    } else if (modelId === "boss_apex") {
      // Apex Ace Boss Dreadnought: split nose canards, broad cranked stealth wings & triple stabilizers
      // Forward attack canards
      fill(livery.trim);
      ctx.beginPath();
      ctx.moveTo(18, -3.5);
      ctx.lineTo(9, -14.5);
      ctx.lineTo(5.5, -11.5);
      ctx.lineTo(10, -4);
      ctx.lineTo(10, 4);
      ctx.lineTo(5.5, 11.5);
      ctx.lineTo(9, 14.5);
      ctx.lineTo(18, 3.5);
      ctx.closePath();
      ctx.fill();

      // Massive cranked tri-edge main wings
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(6, -5.5);
      ctx.lineTo(-2, -16);
      ctx.lineTo(3, -25.5);
      ctx.lineTo(-7, -26.5);
      ctx.lineTo(-15.5, -10);
      ctx.lineTo(-14, -5.5);
      ctx.lineTo(-14, 5.5);
      ctx.lineTo(-15.5, 10);
      ctx.lineTo(-7, 26.5);
      ctx.lineTo(3, 25.5);
      ctx.lineTo(-2, 16);
      ctx.lineTo(6, 5.5);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 1.3);

      // Wide rear horizontal stabilizers
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(-12, -5);
      ctx.lineTo(-22, -14.5);
      ctx.lineTo(-24, -9.5);
      ctx.lineTo(-18, -4);
      ctx.lineTo(-18, 4);
      ctx.lineTo(-24, 9.5);
      ctx.lineTo(-22, 14.5);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 0.9);

      // Heavy armored twin-engine fuselage + core spine
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(27, 0);
      ctx.lineTo(13, -6.8);
      ctx.lineTo(-18, -6.4);
      ctx.lineTo(-19, 0);
      ctx.lineTo(-18, 6.4);
      ctx.lineTo(13, 6.8);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 1.1);

      if (!isShadow) {
        fill(livery.nose);
        ctx.beginPath();
        ctx.moveTo(27, 0);
        ctx.lineTo(18, -3.6);
        ctx.lineTo(18, 3.6);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // Forward-swept canard ACE fighter (ace / ace_su47)
      // Front canards
      fill(livery.trim);
      ctx.beginPath();
      ctx.moveTo(14, -3);
      ctx.lineTo(6, -12.5);
      ctx.lineTo(3, -10);
      ctx.lineTo(7, -3);
      ctx.lineTo(7, 3);
      ctx.lineTo(3, 10);
      ctx.lineTo(6, 12.5);
      ctx.lineTo(14, 3);
      ctx.closePath();
      ctx.fill();

      // Forward-swept main wings
      fill(livery.wing);
      ctx.beginPath();
      ctx.moveTo(-1, -4.5);
      ctx.lineTo(8, -22.5);
      ctx.lineTo(1.5, -23.5);
      ctx.lineTo(-13, -6);
      ctx.lineTo(-13, 6);
      ctx.lineTo(1.5, 23.5);
      ctx.lineTo(8, 22.5);
      ctx.lineTo(-1, 4.5);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 1.1);

      // Rear tails
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(-11, -3);
      ctx.lineTo(-19, -11.5);
      ctx.lineTo(-21, -8);
      ctx.lineTo(-16, -2.5);
      ctx.lineTo(-16, 2.5);
      ctx.lineTo(-21, 8);
      ctx.lineTo(-19, 11.5);
      ctx.lineTo(-11, 3);
      ctx.closePath();
      ctx.fill();

      // Sleek obsidian fuselage
      fill(livery.body);
      ctx.beginPath();
      ctx.moveTo(25, 0);
      ctx.lineTo(11, -5);
      ctx.lineTo(-17, -4.6);
      ctx.lineTo(-17, 4.6);
      ctx.lineTo(11, 5);
      ctx.closePath();
      ctx.fill();
      stroke(livery.trim, 0.9);
    }

    // Bubble canopy with sunlit glint (zero gradient allocation!)
    if (!isShadow) {
      ctx.fillStyle = livery.canopy;
      ctx.beginPath();
      ctx.ellipse(5.5, 0, 6.2, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
      ctx.beginPath();
      ctx.ellipse(7.5, -0.7, 2.4, 1.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(15,23,42,0.7)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.ellipse(5.5, 0, 6.2, 2.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Dorsal spine / specular glint shifted by bank angle
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(11, bank * 1.4);
      ctx.lineTo(-12, bank * 1.4);
      ctx.stroke();

      // Wingtip aviation nav strobes (port red / starboard green)
      const strobe = Math.sin(time * 10) > 0.72;
      const tipY =
        modelId === "boss_apex" ? 25.5 :
        modelId === "ace_scythe" || modelId === "ace_spectre" ? 24 :
        modelId === "ace_needle" ? 22.5 :
        modelId === "hornet" ? 22.5 :
        modelId === "raptor" ? 21 : 19.5;
      const tipX =
        modelId === "ace" || modelId === "ace_su47" ? 5 :
        modelId === "ace_scythe" ? 2 :
        modelId === "ace_spectre" ? -6 :
        modelId === "ace_needle" ? -12 :
        modelId === "boss_apex" ? -2 : -9;
      ctx.fillStyle = strobe ? "#ff4d4d" : "rgba(239, 68, 68, 0.7)";
      ctx.beginPath();
      ctx.arc(tipX, -tipY, strobe ? 2.4 : 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = strobe ? "#4ade80" : "rgba(34, 197, 94, 0.7)";
      ctx.beginPath();
      ctx.arc(tipX, tipY, strobe ? 2.4 : 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Transonic Prandtl-Glauert vapor cone while boosting (layered translucent fill)
      if (boosting) {
        const conePulse = 0.7 + 0.3 * Math.sin(time * 38);
        ctx.fillStyle = `rgba(240, 249, 255, ${(0.2 * conePulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-14, -27 * conePulse);
        ctx.lineTo(-14, 27 * conePulse);
        ctx.closePath();
        ctx.fill();
      }

      // Multi-barrel starburst muzzle flash matching aircraft armament
      if (opts.muzzleFlash) {
        const flashOffsets =
          modelId === "boss_apex" ? [-11, 0, 11] :
          modelId === "hornet" ? [-11, 0, 11] :
          modelId === "falcon" || modelId === "raptor" || modelId === "ace_scythe" || modelId === "ace_spectre" ? [-7.5, 7.5] : [0];
        const isHeavy = modelId === "hornet" || modelId === "striker" || modelId === "boss_apex";
        for (const fy of flashOffsets) {
          const fx = fy === 0 ? 24.5 : 19;
          const sz = (isHeavy ? 7.8 : 5.6) + Math.random() * 2.5;
          ctx.fillStyle = isHeavy ? "#fb923c" : "#fef08a";
          ctx.beginPath();
          ctx.moveTo(fx + sz * 1.45, fy);
          ctx.lineTo(fx + sz * 0.25, fy - sz * 0.3);
          ctx.lineTo(fx, fy - sz * 0.9);
          ctx.lineTo(fx - sz * 0.25, fy - sz * 0.3);
          ctx.lineTo(fx - sz * 0.5, fy);
          ctx.lineTo(fx - sz * 0.25, fy + sz * 0.3);
          ctx.lineTo(fx, fy + sz * 0.9);
          ctx.lineTo(fx + sz * 0.25, fy + sz * 0.3);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(fx + 1, fy, isHeavy ? 3.2 : 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  global.PLAYER_PLANES = PLAYER_PLANES;
  global.ENEMY_TYPES = ENEMY_TYPES;
  global.ACE_CALLSIGNS = ACE_CALLSIGNS;
  global.ACE_VARIANTS = ACE_VARIANTS;
  global.BOSS_VARIANTS = BOSS_VARIANTS;
  global.drawAircraft = drawAircraft;
})(window);
