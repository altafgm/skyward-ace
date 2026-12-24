// Enemy Air Combat Tactics: Individual BFM & Coordinated Pair/Group Formations
(function (global) {
  function normalizeAngle(a) {
    if (!Number.isFinite(a)) return 0;
    const tau = Math.PI * 2;
    return (((a + Math.PI) % tau) + tau) % tau - Math.PI;
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  const GROUP_TACTICS = [
    {
      id: "finger_four",
      label: "FINGER-FOUR",
      desc: "Two pairs — leads strike, wingmen guard rear arcs",
    },
    {
      id: "bracket",
      label: "BRACKET",
      desc: "Opposing split pincers trap the target",
    },
    {
      id: "thach_weave",
      label: "THACH WEAVE",
      desc: "Crossing weaves protect each other's tail",
    },
    {
      id: "burst_attack",
      label: "BURST ATTACK",
      desc: "Approach, break perpendicular, converge together",
    },
    {
      id: "staggered",
      label: "STAGGERED ATTACK",
      desc: "Sequential peel-off waves apply nonstop pressure",
    },
    {
      id: "all_break",
      label: "ALL-BREAK",
      desc: "Unified formation break into mass engagement",
    },
  ];

  // Computes directional formation spawn slots arriving together from ONE bearing
  // instead of scattered 360° spawning.
  function planFormationSpawn(waveNum, types, anchorX, anchorY, worldRadius, explicitTacticIdx = null, explicitBearing = null) {
    const idxToUse = explicitTacticIdx !== null ? explicitTacticIdx : (waveNum - 1);
    const tactic = GROUP_TACTICS[((idxToUse % GROUP_TACTICS.length) + GROUP_TACTICS.length) % GROUP_TACTICS.length];
    const bearing = explicitBearing !== null ? explicitBearing : (((waveNum * 1.9 + 0.65) % (Math.PI * 2)) - Math.PI);
    // Pick a formation origin anywhere across the entire combat circle
    // (avoiding popping directly on top of the player's nose when possible).
    const maxR = worldRadius * 0.8;
    let originX = 0;
    let originY = 0;
    for (let attempt = 0; attempt < 20; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const distR = 220 + Math.sqrt(Math.random()) * (maxR - 220);
      const cx = Math.cos(a) * distR;
      const cy = Math.sin(a) * distR;
      if (Math.hypot(cx - anchorX, cy - anchorY) >= 560 || attempt === 19) {
        originX = cx;
        originY = cy;
        break;
      }
    }

    const baseInAngle = Math.atan2(anchorY - originY, anchorX - originX);
    const bix = Math.cos(baseInAngle);
    const biy = Math.sin(baseInAngle);
    const brx = -biy;
    const bry = bix;

    const slots = types.map((typeId, idx) => {
      let backOffset = 0;
      let sideOffset = 0;
      let role = "lead";
      let groupSide = idx % 2 === 0 ? -1 : 1;
      let pairIdx = Math.floor(idx / 2);

      if (tactic.id === "finger_four") {
        // Classic 4-ship fingertip diamond pairs: leaders forward, wingmen stepped back & out
        const mod = idx % 4;
        const elem = Math.floor(idx / 4);
        const offsets = [
          { b: 0, s: 0, r: "lead" },
          { b: 58, s: 72, r: "wingman" },
          { b: 58, s: -78, r: "lead" },
          { b: 118, s: -148, r: "wingman" },
        ][mod];
        backOffset = offsets.b + elem * 130;
        sideOffset = offsets.s + (elem % 2 === 0 ? 0 : 95);
        role = offsets.r;
        groupSide = mod < 2 ? 1 : -1;
      } else if (tactic.id === "bracket") {
        // Tight twin line split into left & right pincer elements
        sideOffset = groupSide * (110 + pairIdx * 65);
        backOffset = pairIdx * 70;
        role = idx < 2 ? "lead" : "wingman";
      } else if (tactic.id === "thach_weave") {
        // Side-by-side paired elements ready to weave across each other
        sideOffset = groupSide * 92;
        backOffset = pairIdx * 145;
        role = idx % 2 === 0 ? "lead" : "wingman";
      } else if (tactic.id === "burst_attack") {
        // Tight spearhead wedge preparing for perpendicular break & convergence
        const row = Math.ceil(idx / 2);
        sideOffset = idx === 0 ? 0 : groupSide * row * 68;
        backOffset = row * 56;
        role = idx === 0 ? "lead" : "flanker";
      } else if (tactic.id === "staggered") {
        // Echelon column waiting to peel off sequentially
        backOffset = idx * 82;
        sideOffset = idx * 46 * (waveNum % 2 === 0 ? 1 : -1);
        role = idx === 0 ? "lead" : "stagger";
      } else {
        // All-break wall abreast
        const mid = (types.length - 1) / 2;
        sideOffset = (idx - mid) * 76;
        backOffset = Math.abs(idx - mid) * 28;
        role = "breaker";
      }

      const x = clamp(originX - bix * backOffset + brx * sideOffset, -worldRadius * 0.88, worldRadius * 0.88);
      const y = clamp(originY - biy * backOffset + bry * sideOffset, -worldRadius * 0.88, worldRadius * 0.88);

      return {
        typeId,
        x,
        y,
        angle: baseInAngle,
        tacticId: tactic.id,
        role,
        groupSide,
        pairIdx,
        slotIdx: idx,
        peelDelay: idx * 2.1, // used by staggered attacks
      };
    });

    return { tactic, slots, inAngle: baseInAngle, originX, originY };
  }

  // Evaluates coordinated Group Tactic + Individual Offensive/Defensive BFM steering.
  // Returns { desiredAngle, speedMult, maneuverLabel, triggerRoll }
  function computeTacticalSteering(e, ctx) {
    const {
      targetObj,
      targetSpeed,
      targetAngle,
      targetKind,
      player,
      enemies,
      waveClock,
      dt,
    } = ctx;

    const dx = targetObj.x - e.x;
    const dy = targetObj.y - e.y;
    const dist = Math.hypot(dx, dy);
    const angleToTarget = Math.atan2(dy, dx);
    const diffFromOurNose = normalizeAngle(angleToTarget - e.angle);

    // Check if the player is actively threatening this enemy (behind it / pointing nose at it!)
    const pdx = e.x - player.x;
    const pdy = e.y - player.y;
    const pDist = Math.hypot(pdx, pdy);
    const playerAimDiff = Math.abs(normalizeAngle(Math.atan2(pdy, pdx) - player.angle));
    const isAce = e.type === "ace" || e.type === "boss_ace";
    const ourAspectFromPlayer = Math.abs(normalizeAngle(e.angle - Math.atan2(pdy, pdx))); // ~0 means player is on our six!
    const threatened =
      player.alive &&
      pDist < (isAce ? 680 : 540) &&
      (playerAimDiff < (isAce ? 0.42 : 0.34) || (pDist < (isAce ? 380 : 340) && ourAspectFromPlayer < 1.0)) &&
      (isAce || player.lockTarget === e || pDist < 360);

    // Advance per-plane BFM timer
    e.bfmTimer = (e.bfmTimer || 0) - dt;
    e.tacticPhase = e.tacticPhase || 0;

    let desiredAngle = angleToTarget;
    let speedMult = 1.0;
    let maneuverLabel = "LEAD";
    let triggerRoll = false;

    // --- 0. WOUNDED ACE SANCTUARY RETREAT (weave & take cover at friendly base / cloud) ---
    if (targetKind === "hide_enemy_isl" || targetKind === "hide_point") {
      if (dist > 140) {
        const weave = Math.sin(waveClock * 5.2 + (e.slotIdx || 0)) * 0.36;
        desiredAngle = angleToTarget + weave;
        speedMult = 1.15;
      } else {
        desiredAngle = angleToTarget + Math.PI * 0.5;
        speedMult = 0.86;
      }
      return { desiredAngle, speedMult, maneuverLabel: "RTB-EVADE", triggerRoll: threatened && e.rollTimer <= 0 };
    }

    // --- 1. DEFENSIVE BFM (when threatened by attacker) ---
    if (threatened && e.evadeTimer <= 0 && e.bfmTimer <= 0) {
      const defPick = Math.random();
      if (defPick < 0.28) {
        e.bfm = "break_turn";
        e.bfmTimer = 1.25;
        e.evadeDir = Math.random() > 0.5 ? 1 : -1;
        triggerRoll = true;
      } else if (defPick < 0.55) {
        e.bfm = "scissors";
        e.bfmTimer = 2.0;
        e.evadeDir = Math.random() > 0.5 ? 1 : -1;
      } else if (defPick < 0.78) {
        e.bfm = "defensive_spiral";
        e.bfmTimer = 1.9;
        e.evadeDir = Math.random() > 0.5 ? 1 : -1;
      } else {
        e.bfm = "post_bubble";
        e.bfmTimer = 1.8;
        e.evadeDir = Math.random() > 0.5 ? 1 : -1;
      }
    }

    // Active Defensive BFM execution
    if (e.bfm === "break_turn" && e.bfmTimer > 0) {
      const awayFromPlayer = Math.atan2(pdy, pdx);
      desiredAngle = awayFromPlayer + e.evadeDir * (Math.PI * 0.48);
      speedMult = 0.86; // bleed speed for tight max-G break turn
      maneuverLabel = "BREAK";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll };
    }
    if (e.bfm === "scissors" && e.bfmTimer > 0) {
      // Rhythmic rapid left-right rolling reversals to force overshoot
      const flip = Math.sin(e.bfmTimer * 6.8) >= 0 ? 1 : -1;
      desiredAngle = angleToTarget + flip * 1.18;
      speedMult = 0.74;
      maneuverLabel = "SCISSORS";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll: Math.abs(Math.sin(e.bfmTimer * 6.8)) < 0.08 };
    }
    if (e.bfm === "defensive_spiral" && e.bfmTimer > 0) {
      desiredAngle = e.angle + e.evadeDir * 1.38;
      speedMult = 0.78 + 0.14 * Math.sin(e.bfmTimer * 4);
      maneuverLabel = "SPIRAL";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll: false };
    }
    if (e.bfm === "post_bubble" && e.bfmTimer > 0) {
      // Position tangentially just outside the attacker's forward weapon cone!
      const fromPlayer = Math.atan2(pdy, pdx);
      desiredAngle = fromPlayer + e.evadeDir * 1.45;
      speedMult = 1.16;
      maneuverLabel = "POST-BUBBLE";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll: false };
    }

    // --- 2. IMMELMANN TURN (after overshooting past target!) ---
    if (e.bfm === "immelmann" && e.bfmTimer > 0) {
      // Half-loop pitch-up bleed then snap 180° back onto target
      desiredAngle = e.bfmTimer > 0.45 ? e.angle + e.evadeDir * 1.55 : angleToTarget;
      speedMult = e.bfmTimer > 0.45 ? 0.78 : 1.18;
      maneuverLabel = "IMMELMANN";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll: false };
    }
    if (dist < 170 && Math.abs(diffFromOurNose) > 2.0 && e.bfmTimer <= 0) {
      e.bfm = "immelmann";
      e.bfmTimer = 1.05;
      e.evadeDir = diffFromOurNose >= 0 ? 1 : -1;
      return { desiredAngle: e.angle + e.evadeDir * 1.55, speedMult: 0.78, maneuverLabel: "IMMELMANN", triggerRoll: true };
    }

    // --- 3. COORDINATED GROUP TACTIC PHASES ---
    const tid = e.tacticId || "finger_four";

    if (tid === "thach_weave" && targetKind === "player") {
      // Weaving pairs cross toward each other's lane in sinusoidal arcs
      const weave = Math.sin(waveClock * 1.45 + e.pairIdx * 1.2) * e.groupSide;
      desiredAngle = angleToTarget + weave * 0.76;
      speedMult = 1.06;
      maneuverLabel = "WEAVE";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll: false };
    }

    if (tid === "bracket" && targetKind === "player" && dist > 310) {
      // Split hard opposite sides while closing, then pinch inward!
      const offset = clamp((dist - 310) / 480, 0, 1) * 0.72;
      desiredAngle = angleToTarget + e.groupSide * offset;
      speedMult = 1.12;
      maneuverLabel = "BRACKET";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll: false };
    }

    if (tid === "burst_attack" && targetKind === "player") {
      // Approach (0..3s) -> Break perpendicular (3..5.2s) -> Converge simultaneously!
      if (waveClock < 3.0) {
        desiredAngle = angleToTarget;
        speedMult = 1.18;
        maneuverLabel = "BURST-IN";
        return { desiredAngle, speedMult, maneuverLabel, triggerRoll: false };
      } else if (waveClock < 5.1) {
        desiredAngle = angleToTarget + e.groupSide * 1.15;
        speedMult = 1.12;
        maneuverLabel = "BURST-BRK";
        return { desiredAngle, speedMult, maneuverLabel, triggerRoll: waveClock < 3.25 };
      }
      // Fall through to simultaneous offensive BFM convergence!
    }

    if (tid === "staggered" && targetKind === "player" && waveClock < e.peelDelay) {
      // Hold wide perimeter orbit until this jet's peel-off cue!
      desiredAngle = angleToTarget + (e.groupSide * Math.PI) * 0.48;
      speedMult = 0.88;
      maneuverLabel = "HOLD";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll: false };
    }

    if (tid === "all_break" && targetKind === "player" && waveClock > 1.8 && waveClock < 3.6) {
      // Entire formation fans out simultaneously for a surprise mass pass
      const fan = (e.slotIdx - 1.5) * 0.42;
      desiredAngle = angleToTarget + fan;
      speedMult = 1.2;
      maneuverLabel = "ALL-BREAK";
      return { desiredAngle, speedMult, maneuverLabel, triggerRoll: waveClock < 2.05 };
    }

    if (tid === "finger_four" && e.role === "wingman" && targetKind === "player") {
      // Wingman covers leader's rear/flank arc until player gets close or lead falls
      const lead = enemies.find((o) => o !== e && o.role === "lead" && o.groupSide === e.groupSide);
      if (lead && pDist > 360) {
        const rearX = lead.x - Math.cos(lead.angle) * 115 - Math.sin(lead.angle) * 78 * e.groupSide;
        const rearY = lead.y - Math.sin(lead.angle) * 115 + Math.cos(lead.angle) * 78 * e.groupSide;
        desiredAngle = Math.atan2(rearY - e.y, rearX - e.x);
        speedMult = 1.05;
        maneuverLabel = "COVER";
        return { desiredAngle, speedMult, maneuverLabel, triggerRoll: false };
      }
    }

    // --- 4. OFFENSIVE BFM (Lead Pursuit, Lag Pursuit, High/Low Yo-Yo, Boom-Zoom, Flank Beam) ---
    if (e.bfmTimer <= 0) {
      const r = Math.random();
      if (isAce && targetKind === "player") {
        if (dist > 540) {
          e.bfm = r < 0.52 ? "boom_zoom" : r < 0.8 ? "lead_pursuit" : "yo_yo";
          e.bfmTimer = 1.95;
        } else if (dist < 280) {
          e.bfm = r < 0.45 ? "lag_pursuit" : r < 0.8 ? "flank_beam" : "yo_yo";
          e.bfmTimer = 1.35;
        } else {
          e.bfm = r < 0.42 ? "lead_pursuit" : r < 0.68 ? "flank_beam" : r < 0.86 ? "yo_yo" : "lag_pursuit";
          e.bfmTimer = 1.5;
        }
      } else if (dist > 460) {
        e.bfm = r < 0.6 ? "lead_pursuit" : "yo_yo";
        e.bfmTimer = 1.9;
      } else if (dist < 280) {
        e.bfm = r < 0.55 ? "lag_pursuit" : "yo_yo";
        e.bfmTimer = 1.4;
      } else {
        e.bfm = r < 0.48 ? "lead_pursuit" : r < 0.8 ? "lag_pursuit" : "yo_yo";
        e.bfmTimer = 1.6;
      }
      e.evadeDir = Math.random() > 0.5 ? 1 : -1;
    }

    if (e.bfm === "boom_zoom") {
      // Approach off-axis toward the player's blind rear arc at high speed, then snap in!
      const rearSide = angleToTarget + (dist > 440 ? e.evadeDir * 0.44 : 0);
      desiredAngle = rearSide;
      speedMult = 1.16;
      maneuverLabel = "BOOM-ZOOM";
    } else if (e.bfm === "flank_beam") {
      // Lateral deflection sweep for harder crossfire passes
      const curve = Math.sin(e.bfmTimer * 3.8) * 0.58 * e.evadeDir;
      desiredAngle = angleToTarget + curve;
      speedMult = 1.08;
      maneuverLabel = "FLANK";
    } else if (e.bfm === "lag_pursuit") {
      // Aim slightly BEHIND the target's tail to settle onto its six without overshooting
      const lagX = targetObj.x - Math.cos(targetAngle) * 125;
      const lagY = targetObj.y - Math.sin(targetAngle) * 125;
      desiredAngle = Math.atan2(lagY - e.y, lagX - e.x);
      speedMult = 0.94;
      maneuverLabel = "LAG";
    } else if (e.bfm === "yo_yo") {
      // High/Low Yo-Yo: swing wide & slow to bleed radius, then dive in fast!
      const highPhase = e.bfmTimer > 0.75;
      desiredAngle = angleToTarget + (highPhase ? e.evadeDir * 0.68 : 0);
      speedMult = highPhase ? 0.8 : 1.2;
      maneuverLabel = highPhase ? "HI-YO-YO" : "LO-YO-YO";
    } else {
      // Lead pursuit: aim ahead of target velocity (Aces add turn-rate prediction + jink weave if head-on!)
      const leadT = clamp(dist / e.spec.bulletSpeed, 0, 0.78);
      const aimMult = isAce ? 0.96 : 0.55;
      const aimX = targetObj.x + Math.cos(targetAngle) * targetSpeed * leadT * aimMult;
      const aimY = targetObj.y + Math.sin(targetAngle) * targetSpeed * leadT * aimMult;
      const jink = isAce && targetKind === "player" && playerAimDiff < 0.25 && dist < 640
        ? Math.sin(waveClock * 6.0 + (e.slotIdx || 0)) * 0.22
        : 0;
      desiredAngle = Math.atan2(aimY - e.y, aimX - e.x) + jink;
      speedMult = 1.05;
      maneuverLabel = "LEAD";
    }

    return { desiredAngle, speedMult, maneuverLabel, triggerRoll };
  }

  global.Tactics = {
    GROUP_TACTICS,
    planFormationSpawn,
    computeTacticalSteering,
  };
})(window);
