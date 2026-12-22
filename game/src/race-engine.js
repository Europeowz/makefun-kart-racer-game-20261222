/**
 * race-engine.js - Race simulation engine, lap counting, standings, timing, and update loop.
 */

import { buildTrack, wrapDist, seededRng, nearestOnTrack } from './track.js';
import { createKart, stepKart, aiInput } from './karts.js';
import { createItemBoxes, updateItemBoxes, useItem, updateHazardsAndProjectiles, aiShouldUseItem } from './items.js';

export const TOTAL_LAPS = 3;
export const COUNTDOWN_SECONDS = 3.0;

export function createRace(trackDef, seed) {
  const track = buildTrack(trackDef);
  const rng = seededRng(seed);
  const karts = [];
  for (let i = 0; i < 8; i++) {
    const kart = createKart(i, track);
    const nearest = nearestOnTrack(track, kart.x, kart.y, 0);
    kart.lastDist = nearest.dist;
    karts.push(kart);
  }
  const itemBoxes = createItemBoxes(track);

  const race = {
    track,
    seed,
    rng,
    karts,
    itemBoxes,
    hazards: [],
    projectiles: [],
    events: [],
    phase: 'countdown',
    countdownTimer: 3.5,
    raceTime: 0,
    standings: [...karts],
    playerIndex: 0
  };

  updateStandings(race);
  return race;
}

function updateStandings(race) {
  race.standings = [...race.karts].sort((a, b) => {
    if (a.finished && !b.finished) return -1;
    if (!a.finished && b.finished) return 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    return b.progress - a.progress;
  });
  for (let i = 0; i < race.standings.length; i++) {
    race.standings[i].position = i + 1;
  }
}

export function updateRace(race, playerInput, dt) {
  dt = Math.min(dt, 0.1);
  const newEvents = [];

  if (race.phase === 'countdown') {
    race.countdownTimer -= dt;
    if (race.countdownTimer <= 0) {
      race.phase = 'racing';
      newEvents.push({ type: 'start' });
      race.events.push({ type: 'start' });
    }
    for (const kart of race.karts) {
      stepKart(kart, { throttle: 0, brake: false, steer: 0, drift: false }, dt, race.track);
    }
    updateStandings(race);
    return newEvents;
  }

  if (race.phase === 'racing' || race.phase === 'finished') {
    if (!race.karts.every(k => k.finished)) {
      race.raceTime += dt;
    }

    // AI karts update (includes player in auto-drive after finish)
    for (const kart of race.karts) {
      if (kart.index === race.playerIndex && !kart.finished && playerInput) {
        // Human player update
        if (playerInput.useItem) {
          useItem(kart, race);
        }
        const pInput = {
          throttle: playerInput.throttle ?? 0,
          brake: playerInput.brake ?? false,
          steer: playerInput.steer ?? 0,
          drift: playerInput.drift ?? false
        };
        stepKart(kart, pInput, dt, race.track);
      } else {
        // AI or auto-drive player
        const input = aiInput(kart, race.track, race.raceTime);
        if (!kart.finished && aiShouldUseItem(kart, race, race.rng)) {
          useItem(kart, race);
        }
        stepKart(kart, input, dt, race.track);
      }
    }

    // Kart-kart soft collisions
    for (let i = 0; i < race.karts.length; i++) {
      for (let j = i + 1; j < race.karts.length; j++) {
        const k1 = race.karts[i];
        const k2 = race.karts[j];
        const dx = k2.x - k1.x;
        const dy = k2.y - k1.y;
        const dist = Math.hypot(dx, dy);
        const minDist = 40;
        if (dist < minDist && dist > 0) {
          const overlap = minDist - dist;
          const nx = dx / dist;
          const ny = dy / dist;
          if (!k1.finished) {
            k1.x -= nx * overlap * 0.5;
            k1.y -= ny * overlap * 0.5;
          }
          if (!k2.finished) {
            k2.x += nx * overlap * 0.5;
            k2.y += ny * overlap * 0.5;
          }
          const tempSpeed = k1.speed;
          k1.speed = k1.speed * 0.85 + k2.speed * 0.15;
          k2.speed = k2.speed * 0.85 + tempSpeed * 0.15;
        }
      }
    }

    // Update item boxes
    updateItemBoxes(race.itemBoxes, race.karts, dt, race.rng, race.events);

    // Update hazards and projectiles
    updateHazardsAndProjectiles(race, dt);

    // Lap completion check
    const targetProgress = TOTAL_LAPS * race.track.length;
    for (const kart of race.karts) {
      if (!kart.finished && kart.progress >= targetProgress) {
        kart.finished = true;
        kart.finishTime = race.raceTime;
        const ev = { type: 'finish', kartIndex: kart.index };
        race.events.push(ev);
      }
    }

    updateStandings(race);

    if (race.phase === 'racing' && race.karts[race.playerIndex].finished) {
      race.phase = 'finished';
    }
  }

  const drained = [...race.events];
  race.events.length = 0;
  return drained;
}

export function standingsOf(race) {
  return race.standings;
}

export function formatRaceTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const t = Math.round((seconds % 1) * 10) % 10;
  return `${m}:${s.toString().padStart(2, '0')}.${t}`;
}

export function playerStanding(race) {
  const pk = race.karts[race.playerIndex];
  const position = pk.position || 1;
  const lap = Math.min(TOTAL_LAPS, pk.lap);
  
  let gapText = 'Leader';
  if (position > 1 && race.standings[position - 2]) {
    const ahead = race.standings[position - 2];
    const diff = ahead.progress - pk.progress;
    gapText = diff > 0 ? `+${Math.round(diff)}m` : '0.0s';
  }

  return {
    position,
    lap,
    totalLaps: TOTAL_LAPS,
    gapText
  };
}
