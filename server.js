// Zero-Dependency Node.js HTTP + RFC 6455 WebSocket Multiplayer Server for Skyward Ace
// Usage: node server.js  (serves static files + ws://host:8765/ws room relay)
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");

const PORT = parseInt(process.env.PORT || "8765", 10);
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = __dirname;
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
};

// Minimal RFC 6455 frame encoder (text frames only, server->client unmasked)
function encodeTextFrame(str) {
  const payload = Buffer.from(str, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81; // FIN + text opcode
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodePongFrame(payload) {
  const len = Math.min(125, payload.length);
  const header = Buffer.alloc(2);
  header[0] = 0x8a; // FIN + pong
  header[1] = len;
  return Buffer.concat([header, payload.subarray(0, len)]);
}

function decodeFrames(buffer) {
  const messages = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(offset + 2));
      headerLen = 10;
    }

    const maskLen = masked ? 4 : 0;
    const totalLen = headerLen + maskLen + payloadLen;
    if (offset + totalLen > buffer.length) break;

    let payload = buffer.subarray(offset + headerLen + maskLen, offset + totalLen);
    if (masked) {
      const mask = buffer.subarray(offset + headerLen, offset + headerLen + 4);
      const unmasked = Buffer.alloc(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        unmasked[i] = payload[i] ^ mask[i & 3];
      }
      payload = unmasked;
    }
    messages.push({ opcode, payload });
    offset += totalLen;
  }
  return { messages, remaining: buffer.subarray(offset) };
}

// Room state
const rooms = new Map(); // code -> { code, mode, theater, started, hostId, clients: Map<id, client> }
let nextClientNum = 1;

function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let tries = 0; tries < 50; tries++) {
    let code = "";
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(code)) return code;
  }
  return "S" + Math.floor(100 + Math.random() * 899);
}

function send(client, obj) {
  if (!client || client.closed || !client.socket.writable) return;
  try {
    client.socket.write(encodeTextFrame(JSON.stringify(obj)));
  } catch (e) {
    // Ignore dead socket write
  }
}

function broadcast(room, obj, excludeId = null) {
  const raw = encodeTextFrame(JSON.stringify(obj));
  for (const c of room.clients.values()) {
    if (c.id === excludeId || c.closed || !c.socket.writable) continue;
    try {
      c.socket.write(raw);
    } catch (e) {
      // Ignore
    }
  }
}

function roomRoster(room) {
  return {
    type: "room_update",
    code: room.code,
    mode: room.mode,
    theater: room.theater,
    started: room.started,
    hostId: room.hostId,
    players: Array.from(room.clients.values()).map((c) => ({
      id: c.id,
      name: c.name,
      jet: c.jet,
      isHost: c.id === room.hostId,
      score: c.score || 0,
      kills: c.kills || 0,
    })),
  };
}

function removeFromRoom(client) {
  const room = client.room;
  if (!room) return;
  room.clients.delete(client.id);
  client.room = null;
  if (room.clients.size === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === client.id) {
    room.hostId = room.clients.values().next().value.id;
  }
  broadcast(room, { type: "player_left", id: client.id });
  broadcast(room, roomRoster(room));
}

function handleMessage(client, msg) {
  if (!msg || typeof msg !== "object") return;
  const type = msg.type;

  if (type === "create") {
    removeFromRoom(client);
    const code = makeRoomCode();
    client.name = String(msg.name || "ACE").toUpperCase().slice(0, 12);
    client.jet = ["falcon", "raptor", "hornet"].includes(msg.jet) ? msg.jet : "falcon";
    client.score = 0;
    client.kills = 0;
    const room = {
      code,
      mode: msg.mode === "pvp" ? "pvp" : "coop",
      theater: ["ocean", "land", "space"].includes(msg.theater) ? msg.theater : "ocean",
      started: false,
      hostId: client.id,
      clients: new Map([[client.id, client]]),
    };
    rooms.set(code, room);
    client.room = room;
    send(client, { type: "joined", id: client.id, ...roomRoster(room) });
    return;
  }

  if (type === "join") {
    const code = String(msg.code || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      send(client, { type: "error", message: `Room ${code} not found` });
      return;
    }
    if (room.clients.size >= 6) {
      send(client, { type: "error", message: "Room is full (max 6 pilots)" });
      return;
    }
    removeFromRoom(client);
    client.name = String(msg.name || "PILOT").toUpperCase().slice(0, 12);
    client.jet = ["falcon", "raptor", "hornet"].includes(msg.jet) ? msg.jet : "falcon";
    client.score = 0;
    client.kills = 0;
    room.clients.set(client.id, client);
    client.room = room;
    send(client, { type: "joined", id: client.id, ...roomRoster(room) });
    broadcast(room, roomRoster(room));
    return;
  }

  if (type === "leave") {
    removeFromRoom(client);
    send(client, { type: "left" });
    return;
  }

  const room = client.room;
  if (!room) return;

  if (type === "update_profile") {
    if (msg.name) client.name = String(msg.name).toUpperCase().slice(0, 12);
    if (["falcon", "raptor", "hornet"].includes(msg.jet)) client.jet = msg.jet;
    broadcast(room, roomRoster(room));
    return;
  }

  if (type === "set_room_opts" && room.hostId === client.id) {
    if (msg.mode === "pvp" || msg.mode === "coop") room.mode = msg.mode;
    if (["ocean", "land", "space"].includes(msg.theater)) room.theater = msg.theater;
    broadcast(room, roomRoster(room));
    return;
  }

  if (type === "start_match" && room.hostId === client.id) {
    room.started = true;
    for (const c of room.clients.values()) {
      c.score = 0;
      c.kills = 0;
    }
    broadcast(room, { type: "match_started", mode: room.mode, theater: room.theater, code: room.code });
    broadcast(room, roomRoster(room));
    return;
  }

  if (type === "state") {
    if (typeof msg.score === "number") client.score = msg.score;
    if (typeof msg.kills === "number") client.kills = msg.kills;
    broadcast(room, { ...msg, id: client.id, name: client.name, jet: client.jet }, client.id);
    return;
  }

  // Relay real-time combat events to peers in same room
  if (
    type === "fire" ||
    type === "missile" ||
    type === "flare" ||
    type === "hit_player" ||
    type === "kill_feed" ||
    type === "enemies_sync" ||
    type === "world_sync" ||
    type === "theater_change"
  ) {
    broadcast(room, { ...msg, from: client.id }, client.id);
  }
}

// Static file server
const server = http.createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  const urlPath = (req.url || "/").split("?")[0];
  let filePath = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath);

  // Prevent directory traversal
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

// WebSocket Upgrade handler at /ws
server.on("upgrade", (req, socket) => {
  const urlPath = (req.url || "/").split("?")[0];
  if (urlPath !== "/ws") {
    socket.destroy();
    return;
  }
  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const client = {
    id: `p${nextClientNum++}`,
    socket,
    room: null,
    name: "PILOT",
    jet: "falcon",
    score: 0,
    kills: 0,
    closed: false,
    buf: Buffer.alloc(0),
  };

  socket.on("data", (chunk) => {
    client.buf = Buffer.concat([client.buf, chunk]);
    const { messages, remaining } = decodeFrames(client.buf);
    client.buf = remaining;
    for (const m of messages) {
      if (m.opcode === 0x08) {
        // Close frame
        client.closed = true;
        removeFromRoom(client);
        socket.end();
        return;
      }
      if (m.opcode === 0x09) {
        // Ping -> Pong
        socket.write(encodePongFrame(m.payload));
        continue;
      }
      if (m.opcode === 0x01) {
        try {
          handleMessage(client, JSON.parse(m.payload.toString("utf8")));
        } catch (e) {
          // Ignore malformed JSON
        }
      }
    }
  });

  const cleanup = () => {
    if (client.closed) return;
    client.closed = true;
    removeFromRoom(client);
  };
  socket.on("close", cleanup);
  socket.on("end", cleanup);
  socket.on("error", cleanup);
});

server.listen(PORT, HOST, () => {
  console.log(`Skyward Ace server running:`);
  console.log(`  Local: http://127.0.0.1:${PORT}/`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        console.log(`  LAN:   http://${net.address}:${PORT}/  (phones/tablets/TVs on same Wi-Fi)`);
      }
    }
  }
});
