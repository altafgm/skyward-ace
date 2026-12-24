# Skyward Ace — Aerial Dogfight

A zero-dependency browser aerial dogfight game built with HTML5 Canvas 2D and the Web Audio API.

## Features
- **3 Selectable Fighters**: `FALCON` (Interceptor), `RAPTOR` (Stealth), `HORNET` (Striker)
- **3 Distinct Worlds (Endless 4-Wave Escalating Loop)**:
  - **Ocean Realm** — Coral islands, aircraft carriers/cruisers/destroyers, dynamic weather & seasons
  - **Land Front** — Canyon mesas, armored tanks & fortresses with tread tracks
  - **Space Orbit** — 11 unique planets/moons, orbiting gold-foil satellites & ISS-style space stations, plasma rocket thrusters
- **4 Distinct Ace Expert Airframes & Wave-4 Apex Bosses**: Varied silhouettes/liveries per wave & escalating firepower (player weapons always scale above enemy firepower)
- **Controls**: Keyboard, Mouse Steer, Gamepad / TV D-Pad, and Mobile swipe-to-steer + double-tap & hold boost + icon controls
- **CrazyGames SDK v3 Ready**: Integrates `loadingStart`/`loadingStop`, `gameplayStart`/`gameplayStop`, `happytime`, midgame ads, and rewarded revive ads (with graceful fallback on non-portal hosts)

## Run Locally
```bash
node server.js
```
Open `http://127.0.0.1:8765/` (or `http://<your-lan-ip>:8765/` on phones/tablets on the same Wi-Fi).

## Package for CrazyGames
Run the clean upload packager to generate both an **uncompressed folder** (`dist/skyward-ace-crazygames/`, ready to drag-and-drop onto CrazyGames Developer Portal) and `dist/skyward-ace-crazygames.zip`:
```bash
./build_crazygames.sh
```
Drag and drop **`dist/skyward-ace-crazygames/`** at `https://developer.crazygames.com/` (or test it in `https://developer.crazygames.com/qatool`).
