/**
 * karts.js - Racer specifications, arcade physics, kart update loop, and AI driver logic.
 */

import { nearestOnTrack, wrapDist, pointAt, curvatureAt, gridSlot } from './track.js';

export const RACERS = [
  { name: 'Turbo Tom', color: '#ff3333', accent: '#ffcc00' },
  { name: 'Neon Nora', color: '#33ccff', accent: '#ffffff' },
  { name: 'Blaze Bruno', color: '#ff9900', accent: '#333333' },
  { name: 'Cortex Cleo', color: '#9933ff', accent: '#00ffff' },
  { name: 'Dusty Dan', color: '#33cc33', accent: '#ffff00' },
  { name: 'Vortex Vicky', color: '#ff3399', accent: '#ffff33' },
  { name: 'Echo Rex', color: '#33ffff', accent: '#ff3300' },
  { name: 'Nitro Nina', color: '#ffff33', accent: '#9900ff' }
];

export function createKart(index, track) {
  const racer = RACERS[index % RACERS.length];
  const slot = gridSlot(track, index);
  return {
    index,
    name: racer.name,
    color: racer.color,
    accent: racer.accent,
    isPlayer: index === 0,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    steerVisual: 0,
    drifting: false,
    driftCharge: 0,
    boostTimer: 0,
    spinTimer: 0,
    shieldTimer: 0,
    item: null,
    lap: 1,
    progress: slot.dist,
    lastDist: slot.dist,
    sampleIndex: 0,
    finished: false,
    finishTime: 0,
    skill: 0.9 + (index * 0.015),
    laneOffset: ((index % 2 === 0) ? -1 : 1) * (20 + (index * 7) % 35),
    offRoad: false
  };
}

export function stepKart(kart, input, dt, track) {
  // Timers countdown
  if (kart.boostTimer > 0) kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);

  // Spin handling
  if (kart.spinTimer > 0) {
    kart.spinTimer = Math.max(0, kart.spinTimer - dt);
    kart.angle += dt * 12;
    kart.speed *= Math.pow(0.1, dt);
    kart.vx = Math.cos(kart.angle) * kart.speed;
    kart.vy = Math.sin(kart.angle) * kart.speed;
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;

    const nearest = nearestOnTrack(track, kart.x, kart.y, kart.sampleIndex);
    kart.sampleIndex = nearest.index;
    kart.lastDist = nearest.dist;
    kart.offRoad = Math.abs(nearest.lateral) > track.width / 2;
    return kart;
  }

  // Determine limits and physics params based on state / off-road
  const offRoadCheck = nearestOnTrack(track, kart.x, kart.y, kart.sampleIndex);
  kart.offRoad = Math.abs(offRoadCheck.lateral) > track.width / 2;

  let maxSpeed = 460;
  if (kart.boostTimer > 0) maxSpeed = 680;
  if (kart.offRoad) maxSpeed = 200;

  const accel = kart.offRoad ? 200 : 450;
  const brakeDecel = 900;
  const friction = 250;

  // Throttle / Acceleration / Braking
  if (kart.finished) {
    // Braking if finished
    kart.speed = Math.max(0, kart.speed - friction * 2 * dt);
  } else if (input.throttle > 0) {
    kart.speed = Math.min(maxSpeed, kart.speed + accel * input.throttle * dt);
  } else {
    kart.speed = Math.max(0, kart.speed - friction * dt);
  }

  if (input.brake || kart.finished) {
    kart.speed = Math.max(0, kart.speed - brakeDecel * dt);
  }

  // Steering
  let steerRate = 3.2 * (0.5 + 0.5 * (kart.speed / 400));
  if (kart.drifting) steerRate *= 1.4;

  if (input.steer !== 0 && kart.speed > 30) {
    kart.angle += input.steer * steerRate * dt;
    kart.steerVisual = input.steer;
  } else {
    kart.steerVisual *= 0.8;
  }

  // Drift mechanics
  if (!kart.finished && input.drift && kart.speed > 180 && Math.abs(input.steer) > 0.2) {
    if (!kart.drifting) {
      kart.drifting = true;
      kart.driftCharge = 0;
    }
    kart.driftCharge += dt;
  } else {
    if (kart.drifting) {
      if (kart.driftCharge > 0.8) {
        grantBoost(kart, 1.5);
      }
      kart.drifting = false;
      kart.driftCharge = 0;
    }
  }

  // Velocity & Grip model
  const headingX = Math.cos(kart.angle);
  const headingY = Math.sin(kart.angle);

  let grip = kart.offRoad ? 0.3 : (kart.drifting ? 0.35 : 0.85);

  const targetVx = headingX * kart.speed;
  const targetVy = headingY * kart.speed;

  kart.vx += (targetVx - kart.vx) * Math.min(1, grip * dt * 10);
  kart.vy += (targetVy - kart.vy) * Math.min(1, grip * dt * 10);

  // Update position
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;

  // Update track progress
  const nearest = nearestOnTrack(track, kart.x, kart.y, kart.sampleIndex);
  kart.sampleIndex = nearest.index;

  let distDelta = nearest.dist - kart.lastDist;
  if (distDelta > track.length / 2) distDelta -= track.length;
  else if (distDelta < -track.length / 2) distDelta += track.length;

  kart.progress += distDelta;
  kart.lastDist = nearest.dist;

  const expectedLap = Math.floor(kart.progress / track.length) + 1;
  if (expectedLap > kart.lap) {
    kart.lap = expectedLap;
  }

  return kart;
}

export function aiInput(kart, track, raceTime) {
  if (kart.finished) {
    return { throttle: 0, brake: true, steer: 0, drift: false };
  }

  const lookAhead = 120 + kart.speed * 0.45;
  const targetDist = kart.lastDist + lookAhead;
  const laneTarget = kart.laneOffset + Math.sin(raceTime * 1.2 + kart.index * 1.5) * 20;

  const targetPt = pointAt(track, targetDist, laneTarget);
  const dx = targetPt.x - kart.x;
  const dy = targetPt.y - kart.y;
  const targetAngle = Math.atan2(dy, dx);

  let angleDiff = targetAngle - kart.angle;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  const steer = Math.max(-1, Math.min(1, angleDiff * 2.5));

  // Curvature check for braking & drifting
  const curve = curvatureAt(track, targetDist);
  const sharpCurve = Math.abs(curve) > 0.003;

  let throttle = 1.0;
  let brake = false;
  let drift = false;

  if (sharpCurve && kart.speed > 350) {
    throttle = 0.2;
    if (Math.abs(curve) > 0.006) {
      brake = true;
      if (kart.skill > 0.95 && kart.speed > 300 && Math.abs(steer) > 0.3) {
        drift = true;
      }
    }
  }

  // Adjust throttle based on AI skill
  throttle *= kart.skill;

  return {
    throttle: Math.max(0, Math.min(1, throttle)),
    brake,
    steer,
    drift
  };
}

export function applySpin(kart) {
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    return 'blocked';
  }
  kart.spinTimer = 1.1;
  kart.speed *= 0.3;
  return 'spun';
}

export function grantBoost(kart, seconds) {
  kart.boostTimer = Math.max(kart.boostTimer, seconds);
}
