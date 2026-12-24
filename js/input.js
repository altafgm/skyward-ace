// Gamepad Controller & Smart TV D-Pad Remote Input Manager
(function (global) {
  const DEADZONE = 0.18;

  class ControllerInput {
    constructor(callbacks = {}) {
      this.cb = callbacks;
      this.connected = false;
      this.padName = "";
      this.prevButtons = [];
      this.navCooldown = 0;

      // Mobile / Tablet multi-touch state
      this.touchEnabled = false;
      this.joyTouchId = null;
      this.joyOriginX = 0;
      this.joyOriginY = 0;
      this.touchState = {
        active: false,
        steerX: 0,
        steerY: 0,
        fire: false,
        boost: false,
      };
      this._initTouchControls();

      // Live analog/digital flight state polled each frame
      this.state = {
        active: false,
        steerX: 0,
        steerY: 0,
        hasVector: false,
        turnAxis: 0,
        throttle: false,
        brake: false,
        fire: false,
        boost: false,
      };

      window.addEventListener("gamepadconnected", (e) => {
        this.connected = true;
        this.padName = e.gamepad ? e.gamepad.id : "Gamepad";
        if (this.cb.onConnect) this.cb.onConnect(this.padName);
      });

      window.addEventListener("gamepaddisconnected", () => {
        const pads = this._getPads();
        const still = pads.some((p) => p && p.connected);
        this.connected = still;
        if (!still) {
          this.padName = "";
          this.state.active = false;
          if (this.cb.onDisconnect) this.cb.onDisconnect();
        }
      });

      // TV Remote & Keyboard D-Pad navigation on overlays
      window.addEventListener("keydown", (e) => {
        if (!this.cb.isMenuActive || !this.cb.isMenuActive()) return;
        // Skip hijacking typing inside callsign input unless moving out
        const active = document.activeElement;
        if (active && active.tagName === "INPUT") {
          if (e.key === "Escape" || e.key === "ArrowDown" || e.key === "ArrowUp") {
            active.blur();
          } else {
            return;
          }
        }
        const k = e.key;
        if (k === "ArrowRight" || k === "ArrowDown") {
          e.preventDefault();
          this.moveFocus(1);
        } else if (k === "ArrowLeft" || k === "ArrowUp") {
          e.preventDefault();
          this.moveFocus(-1);
        } else if (k === "Enter") {
          if (active && active.classList && active.classList.contains("tv-focus")) {
            e.preventDefault();
            active.click();
          } else {
            const focused = document.querySelector(".tv-focus");
            if (focused && focused.offsetParent !== null) {
              e.preventDefault();
              focused.click();
            }
          }
        } else if (k === "Backspace" || k === "GoBack" || k === "BrowserBack") {
          e.preventDefault();
          if (this.cb.onBack) this.cb.onBack();
        }
      });
    }

    _enableTouchUI() {
      if (this.touchEnabled) return;
      this.touchEnabled = true;
      if (document.body && document.body.classList) {
        document.body.classList.add("has-touch");
      }
      const tc = document.getElementById("touch-controls");
      if (tc && tc.classList) tc.classList.remove("hidden");
    }

    _initTouchControls() {
      const forceTouch =
        typeof window !== "undefined" &&
        window.location &&
        /[?&]touch=1\b/.test(window.location.search || "");
      const hasTouchCap =
        forceTouch ||
        (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) ||
        "ontouchstart" in window ||
        (navigator && navigator.maxTouchPoints > 0);
      if (hasTouchCap) {
        this._enableTouchUI();
      } else {
        window.addEventListener("touchstart", () => this._enableTouchUI(), { once: true, passive: true });
      }

      // Touch swipe steering + double-tap & hold to boost (no visible joystick!)
      const surface = document.getElementById("game-canvas") || window;
      const STEER_DEADZONE = 14;
      const DOUBLE_TAP_MS = 360;
      const DOUBLE_TAP_DIST = 90;
      const TAP_MAX_DURATION_MS = 280;
      const TAP_MAX_MOVE = 36;

      let lastTapTime = -1;
      let lastTapX = 0;
      let lastTapY = 0;
      let lastTapQuick = false;
      let activeStartTime = -1;
      let activeMaxDist = 0;

      const getNow = () =>
        typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();

      const startSwipe = (clientX, clientY) => {
        const now = getNow();
        this.joyOriginX = clientX;
        this.joyOriginY = clientY;
        activeStartTime = now;
        activeMaxDist = 0;

        const isDoubleTap =
          lastTapQuick &&
          lastTapTime >= 0 &&
          now - lastTapTime <= DOUBLE_TAP_MS &&
          Math.hypot(clientX - lastTapX, clientY - lastTapY) <= DOUBLE_TAP_DIST;

        if (isDoubleTap) {
          this.touchState.boost = true;
          lastTapTime = -1;
          lastTapQuick = false;
        } else {
          this.touchState.boost = false;
          lastTapTime = now;
          lastTapX = clientX;
          lastTapY = clientY;
          lastTapQuick = false;
        }
      };

      const resetSwipe = () => {
        this.joyTouchId = null;
        this.touchState.active = false;
        this.touchState.steerX = 0;
        this.touchState.steerY = 0;
        this.touchState.boost = false;
      };

      const endSwipe = () => {
        const now = getNow();
        if (lastTapTime === activeStartTime && now - activeStartTime <= TAP_MAX_DURATION_MS && activeMaxDist <= TAP_MAX_MOVE) {
          lastTapQuick = true;
        } else if (lastTapTime === activeStartTime) {
          lastTapQuick = false;
        }
        resetSwipe();
      };

      const applySwipe = (clientX, clientY) => {
        const dx = clientX - this.joyOriginX;
        const dy = clientY - this.joyOriginY;
        const dist = Math.hypot(dx, dy);
        if (dist > activeMaxDist) activeMaxDist = dist;
        if (dist > STEER_DEADZONE) {
          this.touchState.active = true;
          this.touchState.steerX = dx / dist;
          this.touchState.steerY = dy / dist;
        } else {
          this.touchState.active = false;
        }
      };

      if (surface && surface.addEventListener) {
        surface.addEventListener("touchstart", (e) => {
          if (!e.changedTouches || !e.changedTouches.length) return;
          this._enableTouchUI();
          if (this.joyTouchId !== null) return;
          e.preventDefault();
          const t = e.changedTouches[0];
          this.joyTouchId = t.identifier;
          startSwipe(t.clientX, t.clientY);
        }, { passive: false });

        window.addEventListener("touchmove", (e) => {
          if (this.joyTouchId === null || !e.changedTouches) return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier !== this.joyTouchId) continue;
            e.preventDefault();
            applySwipe(t.clientX, t.clientY);
          }
        }, { passive: false });

        window.addEventListener("touchend", (e) => {
          if (this.joyTouchId === null || !e.changedTouches) return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === this.joyTouchId) endSwipe();
          }
        }, { passive: false });

        window.addEventListener("touchcancel", () => {
          lastTapQuick = false;
          resetSwipe();
        }, { passive: false });

        // Desktop preview mouse-swipe support when ?touch=1 is active
        if (forceTouch) {
          let mouseSwipeActive = false;
          surface.addEventListener("mousedown", (e) => {
            if (e.button !== 0) return;
            startSwipe(e.clientX, e.clientY);
            mouseSwipeActive = true;
          });
          window.addEventListener("mousemove", (e) => {
            if (!mouseSwipeActive) return;
            applySwipe(e.clientX, e.clientY);
          });
          window.addEventListener("mouseup", () => {
            if (!mouseSwipeActive) return;
            mouseSwipeActive = false;
            endSwipe();
          });
        }
      }

      const bindTapBtn = (id, cb) => {
        const el = document.getElementById(id);
        if (!el || !el.addEventListener) return;
        el.addEventListener("touchstart", (e) => {
          e.preventDefault();
          e.stopPropagation();
          el.classList.add("pressed");
          if (cb) cb();
        }, { passive: false });
        el.addEventListener("touchend", (e) => {
          e.preventDefault();
          e.stopPropagation();
          el.classList.remove("pressed");
        }, { passive: false });
        el.addEventListener("touchcancel", () => el.classList.remove("pressed"), { passive: false });
        el.addEventListener("mousedown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          el.classList.add("pressed");
          if (cb) cb();
        });
        el.addEventListener("mouseup", () => el.classList.remove("pressed"));
        el.addEventListener("mouseleave", () => el.classList.remove("pressed"));
      };

      bindTapBtn("tbtn-missile", () => this.cb.onMissile && this.cb.onMissile());
      bindTapBtn("tbtn-roll", () => this.cb.onRoll && this.cb.onRoll());
    }

    _getPads() {
      if (!navigator.getGamepads) return [];
      try {
        return Array.from(navigator.getGamepads() || []);
      } catch (e) {
        return [];
      }
    }

    _getFocusableButtons() {
      // Collect currently visible interactive buttons inside topmost visible overlay
      const overlays = [
        document.getElementById("leaderboard-overlay"),
        document.getElementById("gameover-overlay"),
        document.getElementById("pause-overlay"),
        document.getElementById("start-overlay"),
      ];
      for (const ov of overlays) {
        if (!ov || ov.classList.contains("hidden")) continue;
        return Array.from(ov.querySelectorAll("button, input")).filter(
          (el) => !el.disabled && !el.classList.contains("hidden") && el.offsetParent !== null
        );
      }
      return [];
    }

    ensureFocus() {
      const list = this._getFocusableButtons();
      if (!list.length) return null;
      const cur = list.find((el) => el.classList.contains("tv-focus"));
      if (cur) return cur;
      const launch = list.find((el) => el.id === "btn-launch" || el.id === "btn-resume" || el.id === "btn-relaunch" || el.id === "btn-lb-close") || list[0];
      this._setFocus(launch);
      return launch;
    }

    _setFocus(el) {
      document.querySelectorAll(".tv-focus").forEach((n) => n.classList.remove("tv-focus"));
      if (el) {
        el.classList.add("tv-focus");
        if (el.focus) el.focus({ preventScroll: true });
      }
    }

    moveFocus(dir) {
      const list = this._getFocusableButtons();
      if (!list.length) return;
      let idx = list.findIndex((el) => el.classList.contains("tv-focus") || el === document.activeElement);
      if (idx === -1) idx = 0;
      else idx = (idx + dir + list.length) % list.length;
      this._setFocus(list[idx]);
    }

    rumble(strength = 0.45, durationMs = 140) {
      const pad = this._getPads().find((p) => p && p.connected);
      if (!pad || !pad.vibrationActuator || !pad.vibrationActuator.playEffect) return;
      try {
        pad.vibrationActuator.playEffect("dual-rumble", {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: Math.min(1, strength * 0.65),
          strongMagnitude: Math.min(1, strength),
        });
      } catch (e) {
        // Ignore unsupported browsers
      }
    }

    _pressed(btn) {
      if (!btn) return false;
      return typeof btn === "object" ? btn.pressed || btn.value > 0.35 : btn > 0.35;
    }

    poll(dt, isMenu) {
      if (this.navCooldown > 0) this.navCooldown = Math.max(0, this.navCooldown - dt);
      const pad = this._getPads().find((p) => p && p.connected);
      if (!pad) {
        // Merge live Mobile/Tablet multi-touch controls when no hardware gamepad is connected
        if (this.touchEnabled && !isMenu) {
          this.state.active = this.touchState.active || this.touchState.fire || this.touchState.boost;
          this.state.hasVector = this.touchState.active;
          this.state.steerX = this.touchState.steerX;
          this.state.steerY = this.touchState.steerY;
          this.state.turnAxis = this.touchState.steerX;
          this.state.throttle = false;
          this.state.brake = false;
          this.state.fire = this.touchState.fire;
          this.state.boost = this.touchState.boost;
          return this.state;
        }
        this.state.active = false;
        this.state.hasVector = false;
        this.state.turnAxis = 0;
        this.state.fire = false;
        this.state.boost = false;
        return this.state;
      }

      if (!this.connected) {
        this.connected = true;
        this.padName = pad.id || "Gamepad";
        if (this.cb.onConnect) this.cb.onConnect(this.padName);
      }

      const btns = pad.buttons || [];
      const axes = pad.axes || [];
      const justPressed = (i) => this._pressed(btns[i]) && !this.prevButtons[i];

      // Raw left stick
      let lx = axes[0] || 0;
      let ly = axes[1] || 0;
      if (Math.abs(lx) < DEADZONE) lx = 0;
      if (Math.abs(ly) < DEADZONE) ly = 0;

      // D-pad support (standard mapping buttons 12=Up, 13=Down, 14=Left, 15=Right)
      const dUp = this._pressed(btns[12]);
      const dDown = this._pressed(btns[13]);
      const dLeft = this._pressed(btns[14]);
      const dRight = this._pressed(btns[15]);

      if (isMenu) {
        // Menu navigation with D-pad or Left Stick
        const moveNext = dRight || dDown || lx > 0.55 || ly > 0.55;
        const movePrev = dLeft || dUp || lx < -0.55 || ly < -0.55;
        if (this.navCooldown <= 0 && (moveNext || movePrev)) {
          this.moveFocus(moveNext ? 1 : -1);
          this.navCooldown = 0.22;
        }
        if (justPressed(0) || justPressed(9)) {
          const target = this.ensureFocus();
          if (target) target.click();
        } else if (justPressed(1)) {
          if (this.cb.onBack) this.cb.onBack();
        }
        this.state.active = false;
      } else {
        // Active in-flight Gamepad control
        const vx = dLeft ? -1 : dRight ? 1 : lx;
        const vy = dUp ? -1 : dDown ? 1 : ly;
        const mag = Math.hypot(vx, vy);

        this.state.active = true;
        this.state.hasVector = mag > 0.22;
        this.state.steerX = this.state.hasVector ? vx / mag : 0;
        this.state.steerY = this.state.hasVector ? vy / mag : 0;
        this.state.turnAxis = dLeft ? -1 : dRight ? 1 : lx;
        this.state.throttle = dUp;
        this.state.brake = dDown || (this._pressed(btns[6]) && !this._pressed(btns[3]));
        this.state.fire = this._pressed(btns[0]) || this._pressed(btns[7]); // A or RT
        this.state.boost = this._pressed(btns[3]) || (this._pressed(btns[6]) && mag > 0.2); // Y or LT

        if (justPressed(1) || justPressed(5)) {
          if (this.cb.onMissile) this.cb.onMissile();
        }
        if (justPressed(2) || justPressed(4)) {
          if (this.cb.onRoll) this.cb.onRoll();
        }
        if (justPressed(9)) {
          if (this.cb.onPause) this.cb.onPause();
        }
        if (justPressed(8)) {
          if (this.cb.onSkipOrSeason) this.cb.onSkipOrSeason();
        }
      }

      this.prevButtons = btns.map((b) => this._pressed(b));
      return this.state;
    }
  }

  global.ControllerInput = ControllerInput;
})(window);
