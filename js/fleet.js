// Capturable Warships & Naval Fleet Vessels — Season-Synced Art, Collision Avoidance & 5-Hit Damage
(function (global) {
  const SHIP_CLASSES = {
    destroyer: {
      id: "destroyer",
      prefix: "DDG",
      length: 108,
      width: 26,
      speed: 26,
      turnRate: 0.72,
      captureRadius: 118,
      aaRange: 760,
      samRange: 960,
      gunCd: 0.36,
      gunDamage: 10,
      samCd: 4.5,
      samSalvo: 1,
      samDamage: 62,
      capScore1: 300,
      capScore2: 450,
    },
    cruiser: {
      id: "cruiser",
      prefix: "CG",
      length: 140,
      width: 34,
      speed: 20,
      turnRate: 0.56,
      captureRadius: 132,
      aaRange: 820,
      samRange: 1050,
      gunCd: 0.32,
      gunDamage: 12,
      samCd: 4.2,
      samSalvo: 2,
      samDamage: 64,
      capScore1: 420,
      capScore2: 600,
    },
    carrier: {
      id: "carrier",
      prefix: "CVN",
      length: 204,
      width: 56,
      speed: 13,
      turnRate: 0.32,
      captureRadius: 158,
      aaRange: 880,
      samRange: 1120,
      gunCd: 0.28,
      gunDamage: 12,
      samCd: 4.0,
      samSalvo: 3,
      samDamage: 66,
      capScore1: 650,
      capScore2: 900,
    },
  };

  const FLEET_DEFS = [
    { cls: "carrier", name: "ENTERPRISE", orbitR: 950, angle: 0.3, speedSign: 1 },
    { cls: "destroyer", name: "TRIDENT", orbitR: 1450, angle: 2.8, speedSign: 1 },
    { cls: "cruiser", name: "AEGIS-1", orbitR: 1950, angle: 1.5, speedSign: -1 },
    { cls: "cruiser", name: "VANGUARD", orbitR: 2450, angle: 4.4, speedSign: 1 },
    { cls: "destroyer", name: "TEMPEST", orbitR: 2950, angle: 5.5, speedSign: -1 },
  ];

  function normalizeAngle(a) {
    if (!Number.isFinite(a)) return 0;
    const tau = Math.PI * 2;
    return (((a + Math.PI) % tau) + tau) % tau - Math.PI;
  }

  function tintRgb(rgb, factor, blendRgb = null, blendT = 0) {
    let r = rgb[0] * factor;
    let g = rgb[1] * factor;
    let b = rgb[2] * factor;
    if (blendRgb) {
      r = r + (blendRgb[0] - r) * blendT;
      g = g + (blendRgb[1] - g) * blendT;
      b = b + (blendRgb[2] - b) * blendT;
    }
    return `rgb(${Math.max(0, Math.min(255, Math.round(r)))}, ${Math.max(0, Math.min(255, Math.round(g)))}, ${Math.max(0, Math.min(255, Math.round(b)))})`;
  }

  function getIslandShoreRadius(isl) {
    let maxR = isl.r;
    if (isl.lobes && isl.lobes.length) {
      for (const l of isl.lobes) {
        const edge = Math.hypot(l.dx, l.dy) + l.r * 1.15;
        if (edge > maxR) maxR = edge;
      }
    }
    return maxR;
  }

  class Fleet {
    constructor(world) {
      this.world = world;
      this.ships = [];
      this.reset();
    }

    reset() {
      this.ships = FLEET_DEFS.map((def, idx) => {
        const spec = SHIP_CLASSES[def.cls];
        const x = Math.cos(def.angle) * def.orbitR;
        const y = Math.sin(def.angle) * def.orbitR;
        const heading = def.angle + (def.speedSign > 0 ? Math.PI / 2 : -Math.PI / 2);
        return {
          id: `ship-${idx}`,
          cls: def.cls,
          name: def.name,
          spec,
          x,
          y,
          heading,
          orbitR: def.orbitR,
          speedSign: def.speedSign,
          level: 0,
          owner: "neutral",
          hp: 5,
          maxHp: 5,
          hitCd: 0,
          hitFlash: 0,
          underAttackTimer: 0,
          destroyed: false,
          captureProgress: 0,
          upgradeCooldown: 0,
          capturingNow: false,
          turretAngle: heading,
          gunCd: 0,
          turretFlash: 0,
          samCd: 0,
          radarAngle: idx * 1.1,
          wake: [],
          wakeTimer: 0,
        };
      });

      for (let iter = 0; iter < 12; iter++) {
        this._resolveCollisions();
      }
      for (const s of this.ships) {
        const ang = Math.atan2(s.y, s.x);
        s.orbitAngle = ang;
        s.heading = normalizeAngle(ang + (s.speedSign > 0 ? Math.PI / 2 : -Math.PI / 2));
        s.turretAngle = s.heading;
      }
    }

    _resolveCollisions() {
      for (const s of this.ships) {
        const shipClear = s.spec.length * 0.52 + 22;
        for (const isl of this.world.islands) {
          const shoreR = getIslandShoreRadius(isl);
          const minDist = shoreR + shipClear;
          const dx = s.x - isl.x;
          const dy = s.y - isl.y;
          const d = Math.hypot(dx, dy);
          if (d < minDist) {
            const nx = d > 0.01 ? dx / d : 1;
            const ny = d > 0.01 ? dy / d : 0;
            s.x = isl.x + nx * minDist;
            s.y = isl.y + ny * minDist;
          }
        }
        const r = Math.hypot(s.x, s.y);
        const maxR = this.world.radius - s.spec.length * 0.65 - 60;
        if (r > maxR) {
          s.x = (s.x / r) * maxR;
          s.y = (s.y / r) * maxR;
        }
      }

      for (let i = 0; i < this.ships.length; i++) {
        for (let j = i + 1; j < this.ships.length; j++) {
          const a = this.ships[i];
          const b = this.ships[j];
          const minDist = (a.spec.length + b.spec.length) * 0.52 + 34;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d < minDist) {
            const nx = d > 0.01 ? dx / d : 1;
            const ny = d > 0.01 ? dy / d : 0;
            const overlap = (minDist - d) * 0.5;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;
          }
        }
      }
    }

    updateMotion(dt) {
      for (const s of this.ships) {
        s.radarAngle = (s.radarAngle + dt * (s.destroyed ? 0 : 2.6)) % (Math.PI * 2);
        if (s.hitCd > 0) s.hitCd = Math.max(0, s.hitCd - dt);
        if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);
        if (s.underAttackTimer > 0) s.underAttackTimer = Math.max(0, s.underAttackTimer - dt);

        // Disabled/wrecked ships drift dead in the water until repaired/recaptured
        if (s.destroyed) continue;

        const isSpace = this.world.theater === "space";
        // Space satellites & stations orbit briskly along true circular tracks (inner faster, outer majestically steady)
        const moveSpeed = isSpace
          ? (s.cls === "destroyer" ? 96 : s.cls === "cruiser" ? 72 : 48)
          : s.spec.speed;

        if (isSpace) {
          if (s.orbitAngle === undefined) s.orbitAngle = Math.atan2(s.y, s.x);
          const angularVel = (moveSpeed / Math.max(320, s.orbitR)) * s.speedSign;
          s.orbitAngle = normalizeAngle(s.orbitAngle + angularVel * dt);

          // Target position along the clean orbital track
          let tx = Math.cos(s.orbitAngle) * s.orbitR;
          let ty = Math.sin(s.orbitAngle) * s.orbitR;

          // Gently skirt any asteroid sitting near the orbital ring so satellites never clip
          const shipClear = s.spec.length * 0.52 + 26;
          for (const isl of this.world.islands) {
            const minClear = getIslandShoreRadius(isl) + shipClear;
            const dx = tx - isl.x;
            const dy = ty - isl.y;
            const d = Math.hypot(dx, dy);
            if (d < minClear && d > 0.01) {
              tx = isl.x + (dx / d) * minClear;
              ty = isl.y + (dy / d) * minClear;
            }
          }

          const vx = tx - s.x;
          const vy = ty - s.y;
          const vDist = Math.hypot(vx, vy);
          if (vDist > 0.01) {
            const step = Math.min(vDist, Math.max(moveSpeed * 1.45, vDist * 3.5) * dt);
            s.x += (vx / vDist) * step;
            s.y += (vy / vDist) * step;
            s.heading = normalizeAngle(s.orbitAngle + (s.speedSign > 0 ? Math.PI / 2 : -Math.PI / 2));
          }

          s.wakeTimer -= dt;
          if (s.wakeTimer <= 0) {
            s.wakeTimer = 0.14;
            const sternX = s.x - Math.cos(s.heading) * (s.spec.length * 0.34);
            const sternY = s.y - Math.sin(s.heading) * (s.spec.length * 0.34);
            s.wake.push({ x: sternX, y: sternY, heading: s.heading, life: 2.2, maxLife: 2.2, width: s.spec.width * 0.4 });
            if (s.wake.length > 26) s.wake.shift();
          }
          for (let i = s.wake.length - 1; i >= 0; i--) {
            s.wake[i].life -= dt;
            if (s.wake[i].life <= 0) s.wake.splice(i, 1);
          }
          continue;
        }

        const angFromCenter = Math.atan2(s.y, s.x);
        const distFromCenter = Math.hypot(s.x, s.y) || 1;
        const tangAngle = angFromCenter + (s.speedSign > 0 ? Math.PI / 2 : -Math.PI / 2);
        let steerX = Math.cos(tangAngle);
        let steerY = Math.sin(tangAngle);

        const radialErr = s.orbitR - distFromCenter;
        const radialPull = Math.max(-0.55, Math.min(0.55, radialErr / 420));
        steerX += (s.x / distFromCenter) * radialPull;
        steerY += (s.y / distFromCenter) * radialPull;

        const shipClear = s.spec.length * 0.52 + 22;
        const lookAheadDist = s.spec.length * 0.95 + 115;
        const probeX = s.x + Math.cos(s.heading) * lookAheadDist * 0.5;
        const probeY = s.y + Math.sin(s.heading) * lookAheadDist * 0.5;

        for (const isl of this.world.islands) {
          const shoreR = getIslandShoreRadius(isl);
          const safeR = shoreR + shipClear + 95;
          const dx = s.x - isl.x;
          const dy = s.y - isl.y;
          const d = Math.hypot(dx, dy);
          const pdx = probeX - isl.x;
          const pdy = probeY - isl.y;
          const pd = Math.hypot(pdx, pdy);

          if (d < safeR || pd < shoreR + shipClear + 70) {
            const effD = Math.min(d, pd);
            const strength = Math.pow(Math.max(0, 1 - effD / (safeR + 40)), 1.35) * 4.2;
            const nx = d > 0.01 ? dx / d : 1;
            const ny = d > 0.01 ? dy / d : 0;
            const cross = nx * Math.sin(s.heading) - ny * Math.cos(s.heading);
            const skirtSign = cross >= 0 ? 1 : -1;
            steerX += (nx * 1.15 - ny * skirtSign * 0.9) * strength;
            steerY += (ny * 1.15 + nx * skirtSign * 0.9) * strength;
          }
        }

        for (const other of this.ships) {
          if (other === s) continue;
          const minClear = (s.spec.length + other.spec.length) * 0.52 + 110;
          const dx = s.x - other.x;
          const dy = s.y - other.y;
          const d = Math.hypot(dx, dy);
          if (d < minClear && d > 0.01) {
            const strength = (1 - d / minClear) * 3.0;
            steerX += (dx / d) * strength;
            steerY += (dy / d) * strength;
          }
        }

        const desiredHeading = Math.atan2(steerY, steerX);
        const diff = normalizeAngle(desiredHeading - s.heading);
        const maxTurn = s.spec.turnRate * dt;
        s.heading = normalizeAngle(s.heading + Math.max(-maxTurn, Math.min(maxTurn, diff)));

        s.x += Math.cos(s.heading) * s.spec.speed * dt;
        s.y += Math.sin(s.heading) * s.spec.speed * dt;

        s.wakeTimer -= dt;
        if (s.wakeTimer <= 0) {
          s.wakeTimer = this.world.theater === "land" ? 0.32 : 0.22;
          const sternX = s.x - Math.cos(s.heading) * (s.spec.length * (this.world.theater === "land" ? 0.28 : 0.46));
          const sternY = s.y - Math.sin(s.heading) * (s.spec.length * (this.world.theater === "land" ? 0.28 : 0.46));
          const maxLife = this.world.theater === "land" ? 9.5 : 3.8;
          s.wake.push({ x: sternX, y: sternY, heading: s.heading, life: maxLife, maxLife, width: s.spec.width * 0.62 });
          if (s.wake.length > (this.world.theater === "land" ? 32 : 20)) s.wake.shift();
        }
        for (let i = s.wake.length - 1; i >= 0; i--) {
          s.wake[i].life -= dt;
          if (s.wake[i].life <= 0) s.wake.splice(i, 1);
        }
      }

      this._resolveCollisions();
    }

    drawShips(ctx, viewX, viewY, viewW, viewH, zoom, time, palette = null) {
      const halfW = viewW / (2 * zoom) + 290;
      const halfH = viewH / (2 * zoom) + 290;
      const pal = palette || this.world.palette;
      const nightGlow = pal.nightGlow || 0;
      const foamRgb = pal.foam || [230, 252, 255];
      const amb = pal.ambient || [255, 255, 255];
      const ambT = Math.min(0.42, (pal.ambientAlpha || 0) * 1.45);
      const shade = 1 - nightGlow * 0.28;

      const steelLight = tintRgb([148, 163, 184], shade, amb, ambT);
      const steelMid = tintRgb([100, 116, 139], shade, amb, ambT);
      const steelDark = tintRgb([51, 65, 85], shade, amb, ambT);
      const deckColor = tintRgb([64, 78, 96], shade, amb, ambT);
      const hullRim = tintRgb([203, 213, 225], shade, amb, ambT * 0.8);

      const theater = this.world.theater || "ocean";
      const wakeRgb =
        theater === "space"
          ? [125, 211, 252]
          : theater === "land"
          ? [194, 154, 114]
          : foamRgb;

      const wakeRgbStr = `${wakeRgb[0]}, ${wakeRgb[1]}, ${wakeRgb[2]}`;
      const dashRange = [16, 14];
      const dashCap = [10, 9];
      const dashStrip = [8, 6];
      const dashEmpty = [];

      // Visible subtle orbital path rings in SPACE mode so satellite orbits read immediately
      if (theater === "space") {
        ctx.strokeStyle = "rgba(125, 211, 252, 0.13)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < this.ships.length; i++) {
          const r = this.ships[i].orbitR;
          ctx.moveTo(r, 0);
          ctx.arc(0, 0, r, 0, Math.PI * 2);
        }
        ctx.stroke();
      }

      for (const s of this.ships) {
        if (Math.abs(s.x - viewX) > halfW || Math.abs(s.y - viewY) > halfH) continue;

        // 1. Theater-matched trail (fast inline trig — zero nested save/restore per segment!)
        if (s.wake.length > 0) {
          if (theater === "land") {
            const tw = s.cls === "carrier" ? 56 : s.cls === "cruiser" ? 38 : 30;
            const trackW = s.cls === "carrier" ? 11 : 7;
            const off = tw * 0.44;
            for (let i = 0; i < s.wake.length; i++) {
              const w = s.wake[i];
              const t = w.life / w.maxLife;
              const cos = Math.cos(w.heading);
              const sin = Math.sin(w.heading);
              ctx.globalAlpha = t * 0.42;
              ctx.fillStyle = "#3e2716";
              ctx.fillRect(w.x + sin * off - 4, w.y - cos * off - trackW * 0.5, 8, trackW);
              ctx.fillRect(w.x - sin * off - 4, w.y + cos * off - trackW * 0.5, 8, trackW);
            }
            ctx.globalAlpha = 1;
          } else if (theater === "space") {
            // Crisp cyan orbital arc wake behind moving satellites & stations
            ctx.strokeStyle = "#7dd3fc";
            ctx.lineCap = "round";
            for (let i = 1; i < s.wake.length; i++) {
              const w0 = s.wake[i - 1];
              const w1 = s.wake[i];
              ctx.globalAlpha = (w1.life / w1.maxLife) * 0.42;
              ctx.lineWidth = s.cls === "carrier" ? 3.5 : s.cls === "cruiser" ? 2.6 : 2.0;
              ctx.beginPath();
              ctx.moveTo(w0.x, w0.y);
              ctx.lineTo(w1.x, w1.y);
              ctx.stroke();
            }
            ctx.globalAlpha = 1;
          } else {
            ctx.strokeStyle = `rgba(${wakeRgbStr}, 0.30)`;
            ctx.lineWidth = 3.2;
            ctx.lineCap = "round";
            ctx.beginPath();
            for (let i = 0; i < s.wake.length; i++) {
              const w = s.wake[i];
              const t = w.life / w.maxLife;
              const spread = w.width + (1 - t) * 34;
              const cos = Math.cos(w.heading);
              const sin = Math.sin(w.heading);
              const o1 = spread * 0.44;
              const o2 = spread * 0.72;
              ctx.moveTo(w.x + sin * o1, w.y - cos * o1);
              ctx.lineTo(w.x - cos * 12 + sin * o2, w.y - sin * 12 - cos * o2);
              ctx.moveTo(w.x - sin * o1, w.y + cos * o1);
              ctx.lineTo(w.x - cos * 12 - sin * o2, w.y - sin * 12 + cos * o2);
            }
            ctx.stroke();
          }
        }

        const lvl = s.level;
        const isEnemy = s.owner === "enemy";
        const captured = s.owner === "player" && lvl >= 1;
        const tierColor = s.destroyed || isEnemy
          ? "#ef4444"
          : lvl === 2
          ? "#fbbf24"
          : lvl === 1
          ? "#34d399"
          : "#e2f4ff";
        const nextColor = s.destroyed ? "#34d399" : lvl === 1 ? "#fbbf24" : "#34d399";

        ctx.save();
        ctx.translate(s.x, s.y);

        // Soft engagement halo when active (solid translucent — zero dashed arc tessellation!)
        if ((captured || isEnemy) && !s.destroyed) {
          ctx.strokeStyle = isEnemy
            ? "rgba(239, 68, 68, 0.16)"
            : lvl === 2
            ? "rgba(251, 191, 36, 0.14)"
            : "rgba(52, 211, 153, 0.12)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, isEnemy ? 680 : lvl === 2 ? s.spec.samRange : s.spec.aaRange, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Capture / Upgrade / Under-Attack perimeter ring (solid — zero dash tessellation!)
        const atkPulse = s.underAttackTimer > 0 ? 0.5 + 0.5 * Math.sin(time * 16) : 0;
        ctx.strokeStyle = s.underAttackTimer > 0
          ? `rgba(239, 68, 68, ${(0.55 + atkPulse * 0.45).toFixed(3)})`
          : isEnemy
          ? "#ef4444"
          : s.capturingNow
          ? nextColor
          : captured
          ? tierColor
          : s.destroyed
          ? "rgba(239, 68, 68, 0.58)"
          : "rgba(226, 244, 255, 0.36)";
        ctx.lineWidth = s.underAttackTimer > 0 ? 4 : lvl === 2 ? 3.2 : 1.9;
        ctx.beginPath();
        ctx.arc(0, 0, s.spec.captureRadius, 0, Math.PI * 2);
        ctx.stroke();

        // Radial capture / recapture progress arc
        if (lvl < 2 && s.captureProgress > 0) {
          ctx.save();
          ctx.fillStyle = nextColor;
          ctx.globalAlpha = 0.08 + s.captureProgress * 0.09;
          ctx.beginPath();
          ctx.arc(0, 0, s.spec.captureRadius, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = nextColor;
          ctx.lineWidth = 5.5;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(0, 0, s.spec.captureRadius, -Math.PI / 2, -Math.PI / 2 + s.captureProgress * Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Night deck glow (fast concentric circles, zero gradient alloc!)
        if (nightGlow > 0.08 && !s.destroyed) {
          const gR = s.spec.length * 0.68;
          ctx.fillStyle = lvl === 2
            ? `rgba(251, 191, 36, ${(0.09 * nightGlow).toFixed(3)})`
            : captured
            ? `rgba(52, 211, 153, ${(0.09 * nightGlow).toFixed(3)})`
            : `rgba(186, 230, 253, ${(0.06 * nightGlow).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(0, 0, gR, 0, Math.PI * 2);
          ctx.arc(0, 0, gR * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }

        // Rotate along ship heading
        ctx.save();
        ctx.rotate(s.heading);
        const L = s.spec.length;
        const W = s.spec.width;

        // Wet waterline foam halo (ocean only) & bow spray
        if (theater === "ocean") {
          ctx.fillStyle = `rgba(${foamRgb[0]}, ${foamRgb[1]}, ${foamRgb[2]}, ${s.destroyed ? 0.14 : 0.24})`;
          ctx.beginPath();
          ctx.ellipse(-2, 0, L * 0.54, W * 0.62, 0, 0, Math.PI * 2);
          ctx.fill();

          if (!s.destroyed) {
            ctx.strokeStyle = `rgba(${foamRgb[0]}, ${foamRgb[1]}, ${foamRgb[2]}, 0.75)`;
            ctx.lineWidth = 2.6;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(L * 0.54, 0);
            ctx.quadraticCurveTo(L * 0.32, -W * 0.62, L * 0.12, -W * 0.74);
            ctx.moveTo(L * 0.54, 0);
            ctx.quadraticCurveTo(L * 0.32, W * 0.62, L * 0.12, W * 0.74);
            ctx.stroke();
          }
        } else if (theater === "space" && !s.destroyed) {
          // Subtle orbital stabilization glow (space stations drift calmly)
          const flicker = 0.75 + Math.sin(time * 3.2 + s.radarAngle) * 0.25;
          ctx.strokeStyle = `rgba(125, 211, 252, ${(0.22 * flicker).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, s.cls === "carrier" ? 72 : s.cls === "cruiser" ? 52 : 34, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Cast water shadow
        ctx.fillStyle = "rgba(3, 16, 30, 0.38)";
        ctx.beginPath();
        ctx.ellipse(4, 6, L * 0.51, W * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();

        const useDark = s.destroyed ? "#1e293b" : steelDark;
        const useMid = s.destroyed ? "#27272a" : steelMid;
        const useLight = s.destroyed ? "#3f3f46" : steelLight;
        const useDeck = s.destroyed ? "#18181b" : deckColor;

        if (theater === "land") {
          // Authentic armored battle tanks & mobile command fortress land-carrier!
          const tw = s.cls === "carrier" ? 64 : s.cls === "cruiser" ? 44 : 34;
          const tl = s.cls === "carrier" ? 132 : s.cls === "cruiser" ? 86 : 68;
          const tankBody = s.destroyed ? "#27272a" : isEnemy ? "#5c2626" : "#5c6648";
          const tankTop = s.destroyed ? "#18181b" : isEnemy ? "#7f1d1d" : "#738059";
          const tankTrim = s.destroyed ? "#3f3f46" : captured ? tierColor : isEnemy ? "#ef4444" : "#d6c39c";

          // Heavy dual caterpillar treads (quad tracks on HQ fortress)
          ctx.fillStyle = "#1c1917";
          ctx.fillRect(-tl * 0.48, -tw * 0.56, tl * 0.96, tw * 0.24);
          ctx.fillRect(-tl * 0.48, tw * 0.32, tl * 0.96, tw * 0.24);
          // Tread plate ribs
          ctx.fillStyle = "#3f3f46";
          for (let rx = -tl * 0.44; rx < tl * 0.44; rx += 9) {
            ctx.fillRect(rx, -tw * 0.55, 3, tw * 0.22);
            ctx.fillRect(rx, tw * 0.33, 3, tw * 0.22);
          }

          // Sloped armored chassis
          ctx.fillStyle = tankBody;
          ctx.beginPath();
          ctx.moveTo(tl * 0.5, -tw * 0.28);
          ctx.lineTo(tl * 0.44, -tw * 0.38);
          ctx.lineTo(-tl * 0.44, -tw * 0.38);
          ctx.lineTo(-tl * 0.48, -tw * 0.28);
          ctx.lineTo(-tl * 0.48, tw * 0.28);
          ctx.lineTo(-tl * 0.44, tw * 0.38);
          ctx.lineTo(tl * 0.44, tw * 0.38);
          ctx.lineTo(tl * 0.5, tw * 0.28);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = tankTrim;
          ctx.lineWidth = 1.8;
          ctx.stroke();

          // Upper reactive armor deck
          ctx.fillStyle = tankTop;
          ctx.fillRect(-tl * 0.36, -tw * 0.26, tl * 0.72, tw * 0.52);

          // Rear engine radiator vents & fuel drums
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(-tl * 0.42, -tw * 0.2, tl * 0.14, tw * 0.14);
          ctx.fillRect(-tl * 0.42, tw * 0.06, tl * 0.14, tw * 0.14);

          if (s.cls === "carrier") {
            // HQ fortress helipad + dual SAM bays + radar mast
            ctx.strokeStyle = "rgba(255,255,255,0.65)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(-tl * 0.22, 0, 14, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = isEnemy ? "#ef4444" : lvl === 2 ? "#fbbf24" : "#334155";
            ctx.fillRect(tl * 0.12, -tw * 0.24, 16, tw * 0.48);
          } else if (s.cls === "cruiser") {
            // Reactive side armor plates & twin VLS hatch
            ctx.fillStyle = isEnemy ? "#b91c1c" : "#8a9470";
            ctx.fillRect(-16, -tw * 0.35, 32, 5);
            ctx.fillRect(-16, tw * 0.3, 32, 5);
            ctx.fillStyle = isEnemy ? "#ef4444" : lvl === 2 ? "#fbbf24" : "#1e293b";
            ctx.fillRect(14, -8, 12, 16);
          } else {
            // Scout SAM tank missile rack rails
            ctx.fillStyle = isEnemy ? "#ef4444" : lvl === 2 ? "#fbbf24" : "#cbd5e1";
            ctx.fillRect(6, -tw * 0.22, 16, 4);
            ctx.fillRect(6, tw * 0.18, 16, 4);
          }
        } else if (theater === "space") {
          // Authentic recognizable Satellites (gold-foil + solar wings + dish), ISS-style Space Stations & Orbital Citadel!
          const coreR = s.cls === "carrier" ? 30 : s.cls === "cruiser" ? 20 : 14;
          const stAccent = s.destroyed ? "#52525b" : isEnemy ? "#ef4444" : captured ? tierColor : "#38bdf8";
          const panelBg = s.destroyed ? "#27272a" : isEnemy ? "#7f1d1d" : "#0b3b75";
          const panelGrid = s.destroyed ? "#52525b" : isEnemy ? "#fca5a5" : "#60a5fa";
          const hullGold = s.destroyed ? "#44403c" : "#d9a441";
          const hullLight = s.destroyed ? "#52525b" : "#e2e8f0";
          const hullMetal = s.destroyed ? "#3f3f46" : "#64748b";

          // Subtle ambient orbital glow (zero gradient alloc!)
          if (!s.destroyed) {
            ctx.fillStyle = isEnemy ? "rgba(239,68,68,0.12)" : captured ? "rgba(52,211,153,0.11)" : "rgba(56,189,248,0.11)";
            ctx.beginPath();
            ctx.arc(0, 0, coreR * 1.9, 0, Math.PI * 2);
            ctx.fill();
          }

          if (s.cls === "carrier") {
            // Massive Orbital Citadel / Drydock Starbase with 4 giant solar wings + rotating defense truss
            ctx.save();
            ctx.rotate(s.radarAngle * 0.25);
            // 4 massive extended solar collector wings
            for (let a = 0; a < 4; a++) {
              ctx.save();
              ctx.rotate(a * (Math.PI / 2) + Math.PI / 4);
              ctx.fillStyle = hullMetal;
              ctx.fillRect(24, -2.5, 58, 5);
              ctx.fillStyle = panelBg;
              ctx.fillRect(34, -14, 46, 28);
              ctx.strokeStyle = panelGrid;
              ctx.lineWidth = 1.2;
              ctx.strokeRect(34, -14, 46, 28);
              ctx.beginPath();
              for (let gx = 44; gx <= 72; gx += 9) {
                ctx.moveTo(gx, -14);
                ctx.lineTo(gx, 14);
              }
              ctx.moveTo(34, 0);
              ctx.lineTo(80, 0);
              ctx.stroke();
              ctx.restore();
            }
            // Structural steel octagonal perimeter truss ring
            ctx.strokeStyle = hullLight;
            ctx.lineWidth = 5.5;
            ctx.beginPath();
            ctx.arc(0, 0, 52, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = stAccent;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, 52, 0, Math.PI * 2);
            ctx.stroke();
            // 4 docking arms with beacon tips
            for (let a = 0; a < 4; a++) {
              ctx.save();
              ctx.rotate(a * (Math.PI / 2));
              ctx.fillStyle = hullMetal;
              ctx.fillRect(14, -5, 42, 10);
              ctx.fillStyle = stAccent;
              ctx.fillRect(54, -3.5, 7, 7);
              ctx.restore();
            }
            ctx.restore();
          } else if (s.cls === "cruiser") {
            // Authentic ISS-style Space Station: long truss boom + 4 paired solar wings + pressurized white lab modules!
            // Main horizontal structural truss
            ctx.fillStyle = hullMetal;
            ctx.fillRect(-68, -3, 136, 6);
            // 4 paired solar wing arrays (2 port, 2 starboard)
            for (const bx of [-58, -34, 22, 46]) {
              ctx.fillStyle = panelBg;
              ctx.fillRect(bx, -42, 13, 36);
              ctx.fillRect(bx, 6, 13, 36);
              ctx.strokeStyle = panelGrid;
              ctx.lineWidth = 1;
              ctx.strokeRect(bx, -42, 13, 36);
              ctx.strokeRect(bx, 6, 13, 36);
              ctx.beginPath();
              ctx.moveTo(bx + 6.5, -42);
              ctx.lineTo(bx + 6.5, -6);
              ctx.moveTo(bx + 6.5, 6);
              ctx.lineTo(bx + 6.5, 42);
              for (let gy = -34; gy <= -12; gy += 8) {
                ctx.moveTo(bx, gy);
                ctx.lineTo(bx + 13, gy);
              }
              for (let gy = 14; gy <= 36; gy += 8) {
                ctx.moveTo(bx, gy);
                ctx.lineTo(bx + 13, gy);
              }
              ctx.stroke();
            }
            // Cross-axis pressurized white cylindrical habitat & lab modules
            ctx.fillStyle = hullLight;
            ctx.fillRect(-9, -24, 18, 48);
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = 1.4;
            ctx.strokeRect(-9, -24, 18, 48);
            // Thermal radiator fins & glowing docking collars
            ctx.fillStyle = stAccent;
            ctx.fillRect(-5, -26, 10, 3);
            ctx.fillRect(-5, 23, 10, 3);
            ctx.fillRect(-16, -6, 32, 12);
          } else {
            // Unmistakable Gold-Foil Communications / Defense Satellite!
            // Thin aluminum solar wing booms
            ctx.fillStyle = hullLight;
            ctx.fillRect(-3, -52, 6, 104);
            // Wide blue-indigo photovoltaic solar wing paddles
            ctx.fillStyle = panelBg;
            ctx.fillRect(-13, -50, 26, 34);
            ctx.fillRect(-13, 16, 26, 34);
            ctx.strokeStyle = panelGrid;
            ctx.lineWidth = 1.1;
            ctx.strokeRect(-13, -50, 26, 34);
            ctx.strokeRect(-13, 16, 26, 34);
            // Detailed solar cell grid lines
            ctx.beginPath();
            ctx.moveTo(-4, -50);
            ctx.lineTo(-4, -16);
            ctx.moveTo(4, -50);
            ctx.lineTo(4, -16);
            ctx.moveTo(-4, 16);
            ctx.lineTo(-4, 50);
            ctx.moveTo(4, 16);
            ctx.lineTo(4, 50);
            for (let gy = -42; gy <= -22; gy += 8) {
              ctx.moveTo(-13, gy);
              ctx.lineTo(13, gy);
            }
            for (let gy = 24; gy <= 44; gy += 8) {
              ctx.moveTo(-13, gy);
              ctx.lineTo(13, gy);
            }
            ctx.stroke();

            // Parabolic white high-gain satellite dish mounted on forward boom!
            ctx.strokeStyle = hullLight;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(10, 0);
            ctx.lineTo(24, 0);
            ctx.stroke();
            ctx.fillStyle = "#f8fafc";
            ctx.beginPath();
            ctx.arc(28, 0, 10, Math.PI * 0.65, Math.PI * 1.35);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = stAccent;
            ctx.lineWidth = 1.4;
            ctx.stroke();
            // Dish receiver tip needle
            ctx.strokeStyle = "#cbd5e1";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(19, 0);
            ctx.lineTo(29, 0);
            ctx.stroke();
            ctx.fillStyle = stAccent;
            ctx.beginPath();
            ctx.arc(29.5, 0, 2.2, 0, Math.PI * 2);
            ctx.fill();

            // Rear thruster bell
            ctx.fillStyle = hullMetal;
            ctx.beginPath();
            ctx.moveTo(-10, -4);
            ctx.lineTo(-19, -7);
            ctx.lineTo(-19, 7);
            ctx.lineTo(-10, 4);
            ctx.closePath();
            ctx.fill();

            // Gold-foil MLI satellite bus body (classic NASA look!)
            ctx.fillStyle = hullGold;
            ctx.fillRect(-11, -11, 22, 22);
            ctx.strokeStyle = "#fef3c7";
            ctx.lineWidth = 1.5;
            ctx.strokeRect(-11, -11, 22, 22);
            // Foil glint diagonals
            ctx.strokeStyle = "rgba(255, 251, 235, 0.45)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-11, -4);
            ctx.lineTo(11, 4);
            ctx.moveTo(-6, -11);
            ctx.lineTo(11, -2);
            ctx.stroke();
          }

          // Central hub/core accent node (starbase & cruiser only; satellite keeps gold bus!)
          if (s.cls !== "destroyer") {
            ctx.fillStyle = s.destroyed ? "#18181b" : "#1e293b";
            ctx.beginPath();
            ctx.arc(0, 0, coreR * 0.72, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = stAccent;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        } else if (s.cls === "carrier") {
          // Lower armored hull waterline
          ctx.fillStyle = useDark;
          ctx.beginPath();
          ctx.moveTo(L * 0.46, -W * 0.39);
          ctx.lineTo(L * 0.52, 0);
          ctx.lineTo(L * 0.46, W * 0.44);
          ctx.lineTo(-L * 0.48, W * 0.52);
          ctx.lineTo(-L * 0.52, 0);
          ctx.lineTo(-L * 0.48, -W * 0.48);
          ctx.closePath();
          ctx.fill();

          // Flight deck beveled slab
          ctx.fillStyle = useDeck;
          ctx.beginPath();
          ctx.moveTo(L * 0.47, -W * 0.35);
          ctx.lineTo(L * 0.5, 0);
          ctx.lineTo(L * 0.45, W * 0.41);
          ctx.lineTo(-L * 0.46, W * 0.48);
          ctx.lineTo(-L * 0.49, 0);
          ctx.lineTo(-L * 0.46, -W * 0.45);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = s.destroyed ? "#451a03" : captured ? tierColor : hullRim;
          ctx.lineWidth = 1.8;
          ctx.stroke();

          if (!s.destroyed) {
            // Angled landing strip
            ctx.strokeStyle = "rgba(255,255,255,0.88)";
            ctx.lineWidth = 1.6;
            ctx.setLineDash(dashStrip);
            ctx.beginPath();
            ctx.moveTo(-L * 0.42, -W * 0.04);
            ctx.lineTo(L * 0.4, -W * 0.25);
            ctx.stroke();
            ctx.setLineDash(dashEmpty);

            // Foul / safety edge stripes
            ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(-L * 0.4, W * 0.14);
            ctx.lineTo(L * 0.42, W * 0.14);
            ctx.moveTo(-L * 0.42, -W * 0.33);
            ctx.lineTo(L * 0.42, -W * 0.33);
            ctx.stroke();

            // Twin forward steam catapult tracks
            ctx.strokeStyle = "rgba(203, 213, 225, 0.5)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(L * 0.04, W * 0.02);
            ctx.lineTo(L * 0.45, W * 0.02);
            ctx.moveTo(L * 0.08, -W * 0.12);
            ctx.lineTo(L * 0.45, -W * 0.12);
            ctx.stroke();

            // Deck perimeter lights at night/dusk
            if (nightGlow > 0.16) {
              ctx.fillStyle = captured ? "#6ee7b7" : "#fef08a";
              for (let lx = -L * 0.38; lx <= L * 0.38; lx += 22) {
                ctx.beginPath();
                ctx.arc(lx, -W * 0.36, 1.8, 0, Math.PI * 2);
                ctx.arc(lx, W * 0.38, 1.8, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            // Parked fighter jets on deck
            for (const p of [
              { x: -64, y: 15 },
              { x: -38, y: 15 },
              { x: -12, y: 16 },
              { x: 34, y: 15 },
            ]) {
              ctx.fillStyle = captured ? "#e0f2fe" : "#cbd5e1";
              ctx.beginPath();
              ctx.moveTo(p.x + 8, p.y);
              ctx.lineTo(p.x - 5, p.y - 5.5);
              ctx.lineTo(p.x - 3, p.y);
              ctx.lineTo(p.x - 5, p.y + 5.5);
              ctx.closePath();
              ctx.fill();
            }
          }

          // Detailed island superstructure tower
          ctx.fillStyle = useLight;
          ctx.fillRect(-14, -W * 0.46, 44, 13);
          ctx.fillStyle = useDark;
          ctx.fillRect(-6, -W * 0.44, 24, 9);
          // Rotating radar bar on tower
          ctx.save();
          ctx.translate(6, -W * 0.4);
          ctx.rotate(s.radarAngle);
          ctx.strokeStyle = s.destroyed ? "#52525b" : captured ? tierColor : "#f8fafc";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-7, 0);
          ctx.lineTo(7, 0);
          ctx.stroke();
          ctx.restore();
        } else {
          // Layered Destroyer / Missile Cruiser hull
          ctx.fillStyle = useDark;
          ctx.beginPath();
          ctx.moveTo(L * 0.53, 0);
          ctx.quadraticCurveTo(L * 0.25, -W * 0.56, -L * 0.34, -W * 0.48);
          ctx.lineTo(-L * 0.49, -W * 0.38);
          ctx.lineTo(-L * 0.49, W * 0.38);
          ctx.lineTo(-L * 0.34, W * 0.48);
          ctx.quadraticCurveTo(L * 0.25, W * 0.56, L * 0.53, 0);
          ctx.closePath();
          ctx.fill();

          // Upper beveled steel deck
          ctx.fillStyle = useMid;
          ctx.beginPath();
          ctx.moveTo(L * 0.48, 0);
          ctx.quadraticCurveTo(L * 0.22, -W * 0.46, -L * 0.34, -W * 0.4);
          ctx.lineTo(-L * 0.46, -W * 0.32);
          ctx.lineTo(-L * 0.46, W * 0.32);
          ctx.lineTo(-L * 0.34, W * 0.4);
          ctx.quadraticCurveTo(L * 0.22, W * 0.46, L * 0.48, 0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = s.destroyed ? "#451a03" : captured ? tierColor : hullRim;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Stepped inner superstructure
          ctx.fillStyle = useDeck;
          ctx.fillRect(-L * 0.2, -W * 0.28, L * 0.38, W * 0.56);
          ctx.fillStyle = useLight;
          ctx.fillRect(-L * 0.1, -W * 0.22, L * 0.22, W * 0.44);
          ctx.fillStyle = useDark;
          ctx.fillRect(L * 0.02, -W * 0.16, L * 0.08, W * 0.32);

          // Twin smoke funnels (Cruiser) or sleek funnel (Destroyer)
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(-L * 0.06, -4, 7, 8);
          if (s.cls === "cruiser") {
            ctx.fillRect(-L * 0.15, -4, 7, 8);
          }

          // VLS missile cell hatches forward
          ctx.fillStyle = s.destroyed ? "#27272a" : lvl === 2 ? "#f59e0b" : "#1e293b";
          ctx.fillRect(L * 0.2, -W * 0.17, 13, W * 0.34);
          ctx.strokeStyle = "rgba(255,255,255,0.45)";
          ctx.lineWidth = 0.8;
          ctx.strokeRect(L * 0.2, -W * 0.17, 13, W * 0.34);

          // Aft VLS bank on Cruiser
          if (s.cls === "cruiser") {
            ctx.fillStyle = s.destroyed ? "#27272a" : lvl === 2 ? "#fbbf24" : "#1e293b";
            ctx.fillRect(-L * 0.28, -W * 0.15, 9, W * 0.3);
          }

          // Stern helipad with crisp "H"
          ctx.strokeStyle = s.destroyed ? "rgba(120,120,120,0.4)" : "rgba(255,255,255,0.68)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(-L * 0.36, 0, W * 0.25, 0, Math.PI * 2);
          ctx.stroke();

          // Spinning radar mast
          ctx.save();
          ctx.translate(-L * 0.01, 0);
          ctx.rotate(s.radarAngle);
          ctx.strokeStyle = s.destroyed ? "#52525b" : captured ? tierColor : "#f8fafc";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-6, 0);
          ctx.lineTo(6, 0);
          ctx.stroke();
          ctx.restore();
        }

        // Scorched blast marks when damaged/destroyed
        if (s.hp < s.maxHp || s.destroyed) {
          ctx.fillStyle = s.destroyed ? "rgba(15, 10, 10, 0.72)" : "rgba(20, 12, 10, 0.45)";
          ctx.beginPath();
          ctx.arc(-L * 0.12, 2, W * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Hit flash pulse when Ace lands a hit
        if (s.hitFlash > 0) {
          ctx.fillStyle = `rgba(254, 215, 170, ${(s.hitFlash * 2.5).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(0, 0, s.spec.width * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }

        // Rotating AA deck turret (darkened & crooked if destroyed)
        ctx.save();
        ctx.rotate(s.destroyed ? s.heading + 0.8 : s.turretAngle);
        ctx.fillStyle = s.destroyed ? "#3f3f46" : "#e2e8f0";
        ctx.fillRect(5, -4.4, 19, 2.7);
        ctx.fillRect(5, 1.7, 19, 2.7);
        ctx.fillStyle = s.destroyed ? "#27272a" : isEnemy ? "#dc2626" : lvl === 2 ? "#f59e0b" : lvl === 1 ? "#10b981" : "#64748b";
        ctx.beginPath();
        ctx.arc(0, 0, 9.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.3;
        ctx.stroke();
        if (s.turretFlash > 0 && !s.destroyed) {
          ctx.fillStyle = lvl === 2 ? "#fef08a" : "#a7f3d0";
          ctx.beginPath();
          ctx.arc(25, -3.0, 5.2, 0, Math.PI * 2);
          ctx.arc(25, 3.0, 5.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // HP bar (5 pips for player ships when damaged; 2 pips for enemy-captured ships!)
        if (isEnemy) {
          const pipW = 14;
          const gap = 4;
          const totalW = 2 * pipW + gap;
          const px0 = -totalW / 2;
          const py0 = -s.spec.width * 0.95 - 20;
          for (let k = 0; k < 2; k++) {
            ctx.fillStyle = "rgba(8, 22, 36, 0.84)";
            ctx.fillRect(px0 + k * (pipW + gap) - 1, py0 - 1, pipW + 2, 8);
            ctx.fillStyle = k < s.hp ? "#ef4444" : "rgba(255,255,255,0.16)";
            ctx.fillRect(px0 + k * (pipW + gap), py0, pipW, 6);
          }
        } else if (captured && !s.destroyed && s.hp < s.maxHp) {
          const pipW = 8;
          const gap = 2;
          const totalW = s.maxHp * pipW + (s.maxHp - 1) * gap;
          const px0 = -totalW / 2;
          const py0 = -s.spec.width * 0.95 - 18;
          for (let k = 0; k < s.maxHp; k++) {
            ctx.fillStyle = "rgba(8, 22, 36, 0.78)";
            ctx.fillRect(px0 + k * (pipW + gap) - 1, py0 - 1, pipW + 2, 7);
            ctx.fillStyle = k < s.hp ? (s.hp <= 2 ? "#ef4444" : "#34d399") : "rgba(255,255,255,0.14)";
            ctx.fillRect(px0 + k * (pipW + gap), py0, pipW, 5);
          }
        }

        // Display name per theater
        const prefix =
          theater === "land"
            ? (s.cls === "carrier" ? "HQ" : s.cls === "cruiser" ? "MBT" : "SAM-T")
            : theater === "space"
            ? (s.cls === "carrier" ? "STARBASE" : s.cls === "cruiser" ? "RING" : "SAT")
            : s.spec.prefix;

        const label = isEnemy
          ? `${prefix} ${s.name} [ENEMY · 2 HIT]`
          : s.destroyed
          ? `${s.name} [DESTROYED · RECAP]`
          : s.cls === "carrier" && lvl === 2
          ? `${s.name} [SAM+RPR]`
          : lvl === 2
          ? `${prefix} ${s.name} [SAM]`
          : lvl === 1
          ? `${prefix} ${s.name} [AA]`
          : `${prefix} ${s.name}`;
        ctx.font = "800 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(6, 20, 34, 0.82)";
        ctx.fillText(label, 1, s.spec.width * 0.95 + 21);
        ctx.fillStyle = isEnemy || s.destroyed ? "#fca5a5" : captured ? tierColor : "#e2f4ff";
        ctx.fillText(label, 0, s.spec.width * 0.95 + 20);

        ctx.restore();
      }
    }
  }

  global.Fleet = Fleet;
})(window);
