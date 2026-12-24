// Multiplayer WebSocket Client for Skyward Ace (LAN / Online Rooms)
(function (global) {
  class NetClient {
    constructor(callbacks = {}) {
      this.cb = callbacks;
      this.ws = null;
      this.connected = false;
      this.myId = null;
      this.room = null; // { code, mode, theater, started, hostId, players }
      this.peers = new Map(); // id -> interpolated remote player state
      this.lastStateSend = 0;
      this.lastEnemySync = 0;
      this.lastWorldSync = 0;
    }

    isActive() {
      return !!(this.connected && this.room && this.room.started);
    }

    isHost() {
      return !!(this.room && this.myId && this.room.hostId === this.myId);
    }

    getMode() {
      return this.room ? this.room.mode : "single";
    }

    connect() {
      if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) {
        return Promise.resolve();
      }
      return new Promise((resolve, reject) => {
        const proto = location.protocol === "https:" ? "wss:" : "ws:";
        const url = `${proto}//${location.host}/ws`;
        try {
          const ws = new WebSocket(url);
          this.ws = ws;
          let settled = false;
          ws.onopen = () => {
            this.connected = true;
            settled = true;
            resolve();
          };
          ws.onmessage = (ev) => {
            try {
              this._handle(JSON.parse(ev.data));
            } catch (e) {
              // Ignore bad frame
            }
          };
          ws.onclose = () => {
            this.connected = false;
            this.room = null;
            this.peers.clear();
            if (this.cb.onDisconnect) this.cb.onDisconnect();
            if (!settled) reject(new Error("WebSocket closed"));
          };
          ws.onerror = () => {
            if (!settled) reject(new Error("Cannot reach multiplayer server"));
          };
        } catch (e) {
          reject(e);
        }
      });
    }

    send(obj) {
      if (!this.ws || this.ws.readyState !== 1) return;
      try {
        this.ws.send(JSON.stringify(obj));
      } catch (e) {
        // Ignore
      }
    }

    async createRoom(name, jet, mode, theater) {
      await this.connect();
      this.send({ type: "create", name, jet, mode, theater });
    }

    async joinRoom(code, name, jet) {
      await this.connect();
      this.send({ type: "join", code, name, jet });
    }

    leaveRoom() {
      if (this.connected) this.send({ type: "leave" });
      this.room = null;
      this.peers.clear();
    }

    updateOpts(opts) {
      this.send({ type: "set_room_opts", ...opts });
    }

    updateProfile(name, jet) {
      if (this.room) this.send({ type: "update_profile", name, jet });
    }

    startMatch() {
      this.send({ type: "start_match" });
    }

    sendState(player, score, kills) {
      if (!this.isActive() || !player) return;
      const now = performance.now();
      if (now - this.lastStateSend < 45) return; // ~22 Hz
      this.lastStateSend = now;
      this.send({
        type: "state",
        x: Math.round(player.x),
        y: Math.round(player.y),
        angle: Number(player.angle.toFixed(3)),
        bank: Number((player.bank || 0).toFixed(2)),
        speed: Math.round(player.speed),
        hull: Math.round(player.hull),
        maxHull: Math.round(player.maxHull),
        boosting: !!player.boosting,
        rolling: player.rollTimer > 0,
        alive: !!player.alive,
        score,
        kills,
      });
    }

    sendFire(bx, by, vx, vy, heavy) {
      if (!this.isActive()) return;
      this.send({ type: "fire", x: Math.round(bx), y: Math.round(by), vx: Math.round(vx), vy: Math.round(vy), heavy: !!heavy });
    }

    sendMissile(x, y, angle, kind, targetId) {
      if (!this.isActive()) return;
      this.send({ type: "missile", x: Math.round(x), y: Math.round(y), angle: Number(angle.toFixed(3)), kind, targetId: targetId || null });
    }

    sendFlare(x, y, angle) {
      if (!this.isActive()) return;
      this.send({ type: "flare", x: Math.round(x), y: Math.round(y), angle: Number(angle.toFixed(3)) });
    }

    sendHitPlayer(targetId, damage, killerName) {
      if (!this.isActive()) return;
      this.send({ type: "hit_player", targetId, damage, killerName });
    }

    sendKillFeed(text, color) {
      if (!this.isActive()) return;
      this.send({ type: "kill_feed", text, color });
    }

    sendEnemiesSync(enemies) {
      if (!this.isActive() || !this.isHost() || this.getMode() !== "coop") return;
      const now = performance.now();
      if (now - this.lastEnemySync < 95) return; // ~10 Hz
      this.lastEnemySync = now;
      this.send({
        type: "enemies_sync",
        list: enemies.map((e) => ({
          id: e.id,
          type: e.type,
          callsign: e.callsign,
          x: Math.round(e.x),
          y: Math.round(e.y),
          angle: Number(e.angle.toFixed(2)),
          bank: Number((e.bank || 0).toFixed(2)),
          hull: Math.round(e.hull),
          maxHull: Math.round(e.maxHull),
          maneuverLabel: e.maneuverLabel || "",
        })),
      });
    }

    sendWorldSync(islands, ships, theater) {
      if (!this.isActive() || !this.isHost()) return;
      const now = performance.now();
      if (now - this.lastWorldSync < 450) return;
      this.lastWorldSync = now;
      this.send({
        type: "world_sync",
        theater,
        bases: islands
          .filter((i) => i.capturable)
          .map((i) => ({ n: i.baseName, o: i.owner, l: i.level, h: i.hp, d: i.destroyed ? 1 : 0 })),
        ships: ships.map((s) => ({ id: s.id, o: s.owner, l: s.level, h: s.hp, d: s.destroyed ? 1 : 0 })),
      });
    }

    sendTheaterChange(theater) {
      if (!this.isActive() || !this.isHost()) return;
      this.send({ type: "theater_change", theater });
    }

    interpolatePeers(dt) {
      const k = Math.min(1, dt * 11);
      for (const p of this.peers.values()) {
        p.x += (p.tx - p.x) * k;
        p.y += (p.ty - p.y) * k;
        let diff = p.tAngle - p.angle;
        if (!Number.isFinite(diff)) diff = 0;
        else {
          const tau = Math.PI * 2;
          diff = (((diff + Math.PI) % tau) + tau) % tau - Math.PI;
        }
        p.angle += diff * k;
        p.bank += (p.tBank - p.bank) * k;
      }
    }

    _handle(msg) {
      const type = msg.type;
      if (type === "joined") {
        this.myId = msg.id;
        this.room = {
          code: msg.code,
          mode: msg.mode,
          theater: msg.theater,
          started: msg.started,
          hostId: msg.hostId,
          players: msg.players || [],
        };
        if (this.cb.onRoomUpdate) this.cb.onRoomUpdate(this.room);
      } else if (type === "room_update") {
        this.room = {
          code: msg.code,
          mode: msg.mode,
          theater: msg.theater,
          started: msg.started,
          hostId: msg.hostId,
          players: msg.players || [],
        };
        if (this.cb.onRoomUpdate) this.cb.onRoomUpdate(this.room);
      } else if (type === "left") {
        this.room = null;
        this.peers.clear();
        if (this.cb.onRoomUpdate) this.cb.onRoomUpdate(null);
      } else if (type === "error") {
        if (this.cb.onError) this.cb.onError(msg.message || "Multiplayer error");
      } else if (type === "match_started") {
        if (this.room) {
          this.room.started = true;
          this.room.mode = msg.mode;
          this.room.theater = msg.theater;
        }
        this.peers.clear();
        if (this.cb.onMatchStart) this.cb.onMatchStart(msg);
      } else if (type === "player_left") {
        this.peers.delete(msg.id);
      } else if (type === "state") {
        if (msg.id === this.myId) return;
        let p = this.peers.get(msg.id);
        if (!p) {
          p = {
            id: msg.id,
            name: msg.name || "PILOT",
            jet: msg.jet || "falcon",
            x: msg.x,
            y: msg.y,
            tx: msg.x,
            ty: msg.y,
            angle: msg.angle,
            tAngle: msg.angle,
            bank: msg.bank || 0,
            tBank: msg.bank || 0,
            speed: msg.speed || 260,
            hull: msg.hull || 100,
            maxHull: msg.maxHull || 100,
            boosting: !!msg.boosting,
            rolling: !!msg.rolling,
            alive: msg.alive !== false,
            score: msg.score || 0,
            kills: msg.kills || 0,
            trailLeft: [],
            trailRight: [],
          };
          this.peers.set(msg.id, p);
        } else {
          p.name = msg.name || p.name;
          p.jet = msg.jet || p.jet;
          p.tx = msg.x;
          p.ty = msg.y;
          p.tAngle = msg.angle;
          p.tBank = msg.bank || 0;
          p.speed = msg.speed || p.speed;
          p.hull = msg.hull;
          p.maxHull = msg.maxHull || p.maxHull;
          p.boosting = !!msg.boosting;
          p.rolling = !!msg.rolling;
          p.alive = msg.alive !== false;
          p.score = msg.score || 0;
          p.kills = msg.kills || 0;
        }
      } else if (type === "fire" && this.cb.onRemoteFire) {
        this.cb.onRemoteFire(msg);
      } else if (type === "missile" && this.cb.onRemoteMissile) {
        this.cb.onRemoteMissile(msg);
      } else if (type === "flare" && this.cb.onRemoteFlare) {
        this.cb.onRemoteFlare(msg);
      } else if (type === "hit_player" && msg.targetId === this.myId && this.cb.onHitByRemote) {
        this.cb.onHitByRemote(msg);
      } else if (type === "kill_feed" && this.cb.onKillFeed) {
        this.cb.onKillFeed(msg);
      } else if (type === "enemies_sync" && !this.isHost() && this.cb.onEnemiesSync) {
        this.cb.onEnemiesSync(msg.list || []);
      } else if (type === "world_sync" && !this.isHost() && this.cb.onWorldSync) {
        this.cb.onWorldSync(msg);
      } else if (type === "theater_change" && !this.isHost() && this.cb.onTheaterChange) {
        this.cb.onTheaterChange(msg.theater);
      }
    }
  }

  global.NetClient = NetClient;
})(window);
