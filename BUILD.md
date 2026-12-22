# Turbo Tumble GP — build notes

Title: `Turbo Tumble GP — 8 karts, 3 laps, 2 tracks, drift-boost, 4 comeback items, minimap; 4,533/4,535 logic checks pass`

Competition best-kart-racer-game-20261222-1600 ($100, bundle required,
opened 2026-12-22T16:00Z, deadline 2026-12-23T16:00Z). Stage 1 only.

Game: top-down canvas kart racer, player + 7 AI, 3 laps, 2 tracks
(Harbor Speedway 5,428 units, Pine Ridge Circuit 4,877 units), drift
charge into boost, item boxes with Turbo Canister / Bubble Aegis /
Grease Blob / Seeker Orb (trailing racers roll stronger items),
minimap, position/lap/time HUD, menu with track + difficulty select,
countdown grid start, pause/help, results standings, WebAudio synth
sounds, keyboard + mouse, fully offline static files under game/.

Evidence: test.mjs runs 4,535 checks, 4,533 pass; the 2 failures are
all-8-finish within 20,000 steps and finish-time ordering, because
updateRace freezes the last AI when the player finishes (known bug,
fix queued for the next Gemini session; free-tier daily quota of
20 requests was exhausted during stage 1, resets in ~14h).
Screenshots: 4 headless-Chromium renders at 1280x720, JPEG quality 82,
each under 256 KiB: 1-cover.jpg (track, 8 karts, item boxes, LAP 2/3),
2-grid.jpg (grid, LAP 1/3), 3-items.jpg (seeker projectile, shield,
item boxes), 4-finish.jpg (champion results panel; standings rows
render empty, same queued polish fix). Dossier 437,599 bytes
(<=1.5 MiB); MAKEFUN_OUTPUT_DIR build run twice, byte-identical.
Source: 3,214 lines across main.ts, serve.ts, test.mjs, README.md and
game/ (track/karts/items/race-engine/render/app/styles), authored in
Gemini CLI sessions in this directory; vendor/makefun-game.ts and
LICENSE are the kit's unchanged copies.
