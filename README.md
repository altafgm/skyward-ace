# Skyward Ace — Aerial Dogfight

A zero-dependency browser aerial dogfight game built with HTML5 Canvas 2D, Web Audio API, and a Node.js + RFC 6455 WebSocket multiplayer server.

## Features
- **3 Selectable Fighters**: `FALCON` (Interceptor), `RAPTOR` (Stealth), `HORNET` (Striker)
- **3 Distinct Worlds (Endless 4-Wave Escalating Loop)**:
  - **Ocean Realm** — Coral islands, aircraft carriers/cruisers/destroyers, dynamic weather & seasons
  - **Land Front** — Canyon mesas, armored tanks & fortresses with tread tracks
  - **Space Orbit** — 11 unique planets/moons, orbiting gold-foil satellites & ISS-style space stations, plasma rocket thrusters
- **Wave 4 Apex Ace Boss** & **Escalating Firepower** (player weapons always scale above enemy firepower)
- **Multiplayer**: Co-Op vs AI & PvP Dogfight rooms via zero-dependency WebSockets (`server.js`)
- **Controls**: Keyboard, Mouse Steer, Gamepad / TV D-Pad, and Mobile swipe-to-steer + boost + icon buttons

## Run Locally
```bash
node server.js
```
Open `http://127.0.0.1:8765/` (or `http://<your-lan-ip>:8765/` on phones/tablets on the same Wi-Fi).

## Deploy Full Game + Online Multiplayer (Render / Railway)
- Start command: `node server.js`
- `server.js` automatically reads `process.env.PORT` and serves HTTP + `wss://` WebSockets.
- Includes `render.yaml` for one-click **Render** blueprint deployment.
