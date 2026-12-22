# Turbo Tumble GP

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Europeowz/makefun-kart-racer-game-20261222/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Europeowz/makefun-kart-racer-game-20261222/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Turbo Tumble GP is an action-packed, arcade-style kart racing game built for the web with zero external dependencies, featuring a competitive field of 8 karts racing across 2 distinct tracks over 3 high-octane laps. Players master high-speed drifting and mini-turbos, collect 4 unique tactical item boxes (such as rockets and speed boosts) to gain the upper hand, and navigate using a real-time minimap while enjoying responsive physics and a built-in WebAudio synthesizer.

## How to Play

- **Steer & Accelerate:** Arrow Keys or WASD (`W`/`S` or `Up`/`Down` to accelerate/brake, `A`/`D` or `Left`/`Right` to steer).
- **Drift / Boost:** Press and hold `Space` while turning to enter a drift and build up sparks, releasing for a mini-turbo boost.
- **Reset Position:** Press `R` to quickly recover if you spin out or go off-track.
- **Menu Navigation:** Click or use keyboard/mouse to select tracks, karts, and start the race.

## Run It

To run the local static server and play the game in your browser:
```bash
node serve.ts
```
Open `http://localhost:8080` (or `http://localhost:$PORT`).

To generate the distribution bundle and dossier using the make.fun SDK build script:
```bash
MAKEFUN_OUTPUT_DIR=/output npx tsx main.ts
```

## Source Layout

- `game/index.html`: Main HTML entry point containing the game canvas, screen layout, and accessibility status.
- `game/src/app.js`: Application controller managing game state machines, input handling, WebAudio sound effects, camera tracking, and screenshot automation presets.
- `game/src/items.js`: Item box spawning, collision detection, power-up logic, and tactical weapon effects.
- `game/src/karts.js`: Kart physics, handling attributes for 8 unique drivers, AI driving intelligence, and drift boost mechanics.
- `game/src/race-engine.js`: Race state management, checkpoint tracking, lap counting (3 laps), timing, and standings calculations.
- `game/src/render.js`: Canvas rendering engine, pseudo-3D track projection, karts, particles, HUD, user interface screens, and minimap.
- `game/src/styles.css`: Visual styling, retro arcade theme aesthetics, responsive canvas scaling, and UI layout.
- `serve.ts`: Node stdlib static file server with path traversal protection, correct MIME types, and automated headless Chromium screenshot generation mode.
- `shots.json`: Configuration array defining screenshot presets and query parameters for automated capture.
- `main.ts`: Build runner script that packages `game/` and `screenshots/` into `MAKEFUN_OUTPUT_DIR` and builds `dossier.json`.
