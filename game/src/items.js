/**
 * items.js - Item box management, item rolling, usage effects, hazards, and projectiles.
 */

import { pointAt, wrapDist, itemBoxSpots } from './track.js';
import { applySpin, grantBoost } from './karts.js';

export const ITEM_TYPES = {
  turbo: {
    id: 'turbo',
    name: 'Turbo Canister',
    blurb: 'Instant rocket boost!',
    color: '#ff3333'
  },
  aegis: {
    id: 'aegis',
    name: 'Bubble Aegis',
    blurb: 'Protective defensive shield',
    color: '#33ccff'
  },
  slick: {
    id: 'slick',
    name: 'Grease Blob',
    blurb: 'Slippery hazard dropped behind',
    color: '#33cc33'
  },
  seeker: {
    id: 'seeker',
    name: 'Seeker Orb',
    blurb: 'Homing projectile targeting rivals',
    color: '#9933ff'
  }
};

export function rollItem(rng, position, fieldSize = 8) {
  const rank = Math.max(0, Math.min(1, (position - 1) / Math.max(1, fieldSize - 1)));
  const weights = [
    { id: 'turbo', weight: 1.5 + 2.5 * rank },
    { id: 'aegis', weight: 3.5 - 2.0 * rank },
    { id: 'slick', weight: 3.5 - 2.0 * rank },
    { id: 'seeker', weight: 1.0 + 4.0 * rank }
  ];

  const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0);
  let roll = rng() * totalWeight;

  for (const w of weights) {
    if (roll < w.weight) {
      return w.id;
    }
    roll -= w.weight;
  }
  return 'turbo';
}

export function createItemBoxes(track) {
  const spots = itemBoxSpots(track);
  return spots.map(spot => {
    const pt = pointAt(track, spot.dist, spot.lateral);
    return {
      x: pt.x,
      y: pt.y,
      dist: spot.dist,
      lateral: spot.lateral,
      active: true,
      respawnTimer: 0
    };
  });
}

export function updateItemBoxes(boxes, karts, dt, rng, events) {
  for (const box of boxes) {
    if (!box.active) {
      box.respawnTimer -= dt;
      if (box.respawnTimer <= 0) {
        box.active = true;
      }
      continue;
    }

    for (const kart of karts) {
      if (kart.finished || kart.item) continue;
      const dx = kart.x - box.x;
      const dy = kart.y - box.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < 35 * 35) {
        box.active = false;
        box.respawnTimer = 6.0;
        const pos = kart.position || (kart.index + 1);
        const item = rollItem(rng, pos, karts.length);
        kart.item = item;
        events.push({ type: 'pickup', kartIndex: kart.index, item });
        break;
      }
    }
  }
}

export function useItem(kart, race) {
  if (!kart.item || kart.finished) return null;
  const itemId = kart.item;
  kart.item = null;

  if (itemId === 'turbo') {
    grantBoost(kart, 2.2);
  } else if (itemId === 'aegis') {
    kart.shieldTimer = 8.0;
  } else if (itemId === 'slick') {
    const hx = kart.x - Math.cos(kart.angle) * 40;
    const hy = kart.y - Math.sin(kart.angle) * 40;
    if (!race.hazards) race.hazards = [];
    race.hazards.push({
      x: hx,
      y: hy,
      owner: kart.index,
      age: 0
    });
  } else if (itemId === 'seeker') {
    let target = null;
    let minForwardDist = Infinity;
    for (const other of race.karts) {
      if (other.index === kart.index || other.finished) continue;
      let forwardDist = other.progress - kart.progress;
      if (forwardDist < 0) forwardDist += race.track.length;
      if (forwardDist < minForwardDist && forwardDist < 1200) {
        minForwardDist = forwardDist;
        target = other;
      }
    }
    if (!target) {
      for (const other of race.karts) {
        if (other.index !== kart.index && !other.finished) {
          target = other;
          break;
        }
      }
    }

    const startX = kart.x + Math.cos(kart.angle) * 25;
    const startY = kart.y + Math.sin(kart.angle) * 25;
    if (!race.projectiles) race.projectiles = [];
    race.projectiles.push({
      x: startX,
      y: startY,
      angle: kart.angle,
      speed: 800,
      owner: kart.index,
      targetIndex: target ? target.index : null,
      age: 0
    });
  }

  if (!race.events) race.events = [];
  race.events.push({ type: 'use', kartIndex: kart.index, item: itemId });
  return itemId;
}

export function updateHazardsAndProjectiles(race, dt) {
  if (race.hazards) {
    for (let i = race.hazards.length - 1; i >= 0; i--) {
      const h = race.hazards[i];
      h.age += dt;
      if (h.age > 25) {
        race.hazards.splice(i, 1);
        continue;
      }

      let removed = false;
      for (const kart of race.karts) {
        if (kart.finished) continue;
        if (h.owner === kart.index && h.age < 1.0) continue;
        const dx = kart.x - h.x;
        const dy = kart.y - h.y;
        if (dx * dx + dy * dy < 28 * 28) {
          const res = applySpin(kart);
          race.events.push({ type: res === 'blocked' ? 'blocked' : 'spin', kartIndex: kart.index, by: h.owner });
          race.hazards.splice(i, 1);
          removed = true;
          break;
        }
      }
      if (removed) continue;
    }
  }

  if (race.projectiles) {
    for (let i = race.projectiles.length - 1; i >= 0; i--) {
      const p = race.projectiles[i];
      p.age += dt;
      if (p.age > 6) {
        race.projectiles.splice(i, 1);
        continue;
      }

      if (p.targetIndex !== null && race.karts[p.targetIndex]) {
        const target = race.karts[p.targetIndex];
        if (target.finished) {
          p.targetIndex = null;
        } else {
          const dx = target.x - p.x;
          const dy = target.y - p.y;
          const targetAngle = Math.atan2(dy, dx);
          let angleDiff = targetAngle - p.angle;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          p.angle += Math.max(-4.0 * dt, Math.min(4.0 * dt, angleDiff));
        }
      }

      p.x += Math.cos(p.angle) * p.speed * dt;
      p.y += Math.sin(p.angle) * p.speed * dt;

      let removed = false;
      for (const kart of race.karts) {
        if (kart.index === p.owner || kart.finished) continue;
        const dx = kart.x - p.x;
        const dy = kart.y - p.y;
        if (dx * dx + dy * dy < 30 * 30) {
          const res = applySpin(kart);
          race.events.push({ type: res === 'blocked' ? 'blocked' : 'spin', kartIndex: kart.index, by: p.owner });
          race.projectiles.splice(i, 1);
          removed = true;
          break;
        }
      }
      if (removed) continue;
    }
  }
}

export function aiShouldUseItem(kart, race, rng) {
  if (!kart.item || kart.finished) return false;

  if (kart.item === 'turbo') {
    return kart.speed > 200 && rng() < 0.3;
  }
  if (kart.item === 'aegis') {
    return rng() < 0.4;
  }
  if (kart.item === 'slick') {
    for (const other of race.karts) {
      if (other.index === kart.index || other.finished) continue;
      const dx = other.x - kart.x;
      const dy = other.y - kart.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 80) return true;
    }
    return rng() < 0.1;
  }
  if (kart.item === 'seeker') {
    for (const other of race.karts) {
      if (other.index === kart.index || other.finished) continue;
      let forwardDist = other.progress - kart.progress;
      if (forwardDist < 0) forwardDist += race.track.length;
      if (forwardDist > 30 && forwardDist < 600) return true;
    }
    return rng() < 0.2;
  }
  return false;
}
