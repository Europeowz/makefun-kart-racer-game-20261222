import { TRACKS, buildTrack, wrapDist, pointAt, nearestOnTrack, isOnRoad, gridSlot, itemBoxSpots, curvatureAt, seededRng } from './game/src/track.js';
import { RACERS, createKart, stepKart, aiInput, applySpin, grantBoost } from './game/src/karts.js';
import { ITEM_TYPES, rollItem, createItemBoxes, updateItemBoxes, useItem, updateHazardsAndProjectiles, aiShouldUseItem } from './game/src/items.js';
import { TOTAL_LAPS, createRace, updateRace, standingsOf, formatRaceTime, playerStanding } from './game/src/race-engine.js';

let checkCount = 0;
let failCount = 0;

function check(condition, label) {
  checkCount++;
  if (!condition) {
    failCount++;
    console.error(`FAIL: [Check #${checkCount}] ${label}`);
  }
}

console.log('Running Turbo Tumble GP Test Suite...');

// 1. Tracks & Geometry
for (const def of TRACKS) {
  const track = buildTrack(def);
  check(track.length > 0, `Track ${def.id} length > 0`);
  check(track.samples.length > 10, `Track ${def.id} sample count > 10`);
  check(track.width > 0, `Track ${def.id} width > 0`);

  // Closed loop continuity
  const first = track.samples[0];
  const last = track.samples[track.samples.length - 1];
  const distClose = Math.hypot(first.x - last.x, first.y - last.y);
  check(distClose <= 25, `Track ${def.id} closed loop continuity (dist=${distClose.toFixed(2)})`);

  // Tangents unit length and normals
  for (let i = 0; i < track.samples.length; i++) {
    const s = track.samples[i];
    const tLen = Math.hypot(s.tx, s.ty);
    check(Math.abs(tLen - 1.0) < 1e-4, `Sample ${i} tangent unit length`);
    const nLen = Math.hypot(s.nx, s.ny);
    check(Math.abs(nLen - 1.0) < 1e-4, `Sample ${i} normal unit length`);
    const dot = s.tx * s.nx + s.ty * s.ny;
    check(Math.abs(dot) < 1e-4, `Sample ${i} tangent perp to normal`);
  }

  // wrapDist
  check(wrapDist(track, track.length + 5) === 5, 'wrapDist overflow');
  check(wrapDist(track, -10) === track.length - 10, 'wrapDist negative');

  // pointAt at dist 0
  const pt0 = pointAt(track, 0, 0);
  check(Math.hypot(pt0.x - first.x, pt0.y - first.y) < 1.0, 'pointAt at 0 matches first sample');

  // nearestOnTrack & pointAt roundtrip across many distances and laterals
  for (let d = 0; d < track.length; d += track.length / 15) {
    for (let lat = -60; lat <= 60; lat += 30) {
      const pt = pointAt(track, d, lat);
      const nearest = nearestOnTrack(track, pt.x, pt.y);
      const rawDiff = wrapDist(track, nearest.dist - d);
      const diffDist = Math.min(rawDiff, track.length - rawDiff);
      check(diffDist < 15, `nearestOnTrack recovers dist (d=${d.toFixed(1)}, lat=${lat}, recovered=${nearest.dist.toFixed(1)})`);
      check(Math.abs(nearest.lateral - lat) < 15, `nearestOnTrack recovers lateral (lat=${lat}, recovered=${nearest.lateral.toFixed(1)})`);
    }
  }

  // isOnRoad
  const centerPt = pointAt(track, 100, 0);
  check(isOnRoad(track, centerPt.x, centerPt.y) === true, 'isOnRoad true at center');
  const farPt = pointAt(track, 100, track.width + 100);
  check(isOnRoad(track, farPt.x, farPt.y) === false, 'isOnRoad false far away');

  // gridSlot
  for (let slotIdx = 0; slotIdx < 8; slotIdx++) {
    const slot = gridSlot(track, slotIdx);
    check(slot.dist < 0, `Grid slot ${slotIdx} is behind start line (dist=${slot.dist})`);
    check(typeof slot.x === 'number' && typeof slot.y === 'number', `Grid slot ${slotIdx} has coordinates`);
  }

  // itemBoxSpots
  const boxes = itemBoxSpots(track);
  check(boxes.length === 15, `Track ${def.id} has 15 item box spots (got ${boxes.length})`);
  for (const spot of boxes) {
    check(Math.abs(spot.lateral) <= track.width / 2, `Item box spot within road width (lateral=${spot.lateral})`);
  }
}

// 2. SeededRng
const rng1 = seededRng(12345);
const rng2 = seededRng(12345);
const rng3 = seededRng(54321);

let rngMatches = true;
let rngRangeValid = true;
let rngSum = 0;
const draws = 1000;
for (let i = 0; i < draws; i++) {
  const v1 = rng1();
  const v2 = rng2();
  const v3 = rng3();
  if (v1 !== v2) rngMatches = false;
  if (v1 < 0 || v1 >= 1) rngRangeValid = false;
  rngSum += v1;
  check(v1 >= 0 && v1 < 1, `RNG draw ${i} in [0,1)`);
}
check(rngMatches, 'SeededRng is deterministic with same seed');
const meanRng = rngSum / draws;
check(Math.abs(meanRng - 0.5) < 0.05, `RNG mean near 0.5 (mean=${meanRng.toFixed(3)})`);

// 3. Kart Physics
const trackHarbor = buildTrack(TRACKS[0]);
let kart = createKart(0, trackHarbor);
check(kart.speed === 0, 'Kart starts at rest');
check(kart.lap === 1, 'Kart starts at lap 1');

// Acceleration
stepKart(kart, { throttle: 1.0, brake: false, steer: 0, drift: false }, 0.1, trackHarbor);
check(kart.speed > 0, 'Kart accelerates with throttle');

// Top speed cap on road
for (let i = 0; i < 200; i++) {
  stepKart(kart, { throttle: 1.0, brake: false, steer: 0, drift: false }, 0.1, trackHarbor);
}
check(kart.speed <= 460.1, `Kart capped at top speed on road (speed=${kart.speed.toFixed(1)})`);

// Off-road slowdown
kart.x = trackHarbor.samples[0].x + trackHarbor.width + 100;
kart.y = trackHarbor.samples[0].y;
stepKart(kart, { throttle: 1.0, brake: false, steer: 0, drift: false }, 0.5, trackHarbor);
check(kart.offRoad === true, 'Kart detected off road');
check(kart.speed <= 200.1, `Kart speed limited off road (speed=${kart.speed.toFixed(1)})`);

// Brake
kart.x = trackHarbor.samples[0].x;
kart.y = trackHarbor.samples[0].y;
kart.speed = 300;
stepKart(kart, { throttle: 0, brake: true, steer: 0, drift: false }, 0.2, trackHarbor);
check(kart.speed < 300, 'Brake reduces speed');

// Drift & Boost
kart.speed = 300;
stepKart(kart, { throttle: 1.0, brake: false, steer: 0.5, drift: true }, 0.9, trackHarbor);
stepKart(kart, { throttle: 1.0, brake: false, steer: 0.5, drift: false }, 0.1, trackHarbor);
check(kart.boostTimer > 0, 'Drifting and releasing grants boost');

// ApplySpin & Shield
kart.shieldTimer = 5.0;
const spinRes1 = applySpin(kart);
check(spinRes1 === 'blocked', 'Shield blocks spin');
check(kart.shieldTimer === 0, 'Shield consumed after blocking');

const spinRes2 = applySpin(kart);
check(spinRes2 === 'spun', 'ApplySpin spins kart when no shield');
check(kart.spinTimer > 1.0, 'SpinTimer set on spin');
check(kart.speed < 100, 'Speed cut on spin');

// 4. AI & Full Race Simulation
const aiTestKart = createKart(1, trackHarbor);
const input = aiInput(aiTestKart, trackHarbor, 5.0);
check(typeof input.throttle === 'number' && input.throttle >= 0 && input.throttle <= 1, 'aiInput throttle valid');
check(typeof input.brake === 'boolean', 'aiInput brake boolean');
check(typeof input.steer === 'number' && input.steer >= -1 && input.steer <= 1, 'aiInput steer valid');
check(typeof input.drift === 'boolean', 'aiInput drift boolean');

// Full race simulation
const race = createRace(TRACKS[0], 999);
check(race.karts.length === 8, 'Race initialized with 8 karts');
check(race.phase === 'countdown', 'Race starts in countdown phase');

let simSteps = 0;
let allFinished = false;
while (simSteps < 20000 && !allFinished) {
  updateRace(race, null, 0.05);
  simSteps++;
  allFinished = race.karts.every(k => k.finished);
}

check(allFinished, `All 8 karts finished race within ${simSteps} steps`);
const standings = standingsOf(race);
check(standings.length === 8, 'Standings has 8 karts');
for (let i = 0; i < standings.length; i++) {
  check(standings[i].position === i + 1, `Standing rank ${i+1} correct`);
}
for (let i = 0; i < standings.length - 1; i++) {
  check(standings[i].finishTime <= standings[i+1].finishTime, `Finish times increasing by place (place ${i+1} vs ${i+2})`);
}

// 5. Items & RollItem weighting
const rngItems = seededRng(777);
let seekerCount1 = 0;
let seekerCount8 = 0;
for (let i = 0; i < 500; i++) {
  const item1 = rollItem(rngItems, 1, 8);
  const item8 = rollItem(rngItems, 8, 8);
  if (item1 === 'seeker' || item1 === 'turbo') seekerCount1++;
  if (item8 === 'seeker' || item8 === 'turbo') seekerCount8++;
}
check(seekerCount8 > seekerCount1, `8th place gets seeker/turbo more often than 1st place (8th=${seekerCount8}, 1st=${seekerCount1})`);

// Item box pickup & effects
const raceItemsTest = createRace(TRACKS[0], 123);
const box = raceItemsTest.itemBoxes[0];
const testK = raceItemsTest.karts[0];
testK.x = box.x;
testK.y = box.y;
testK.item = null;
box.active = true;
updateItemBoxes(raceItemsTest.itemBoxes, raceItemsTest.karts, 0.05, raceItemsTest.rng, raceItemsTest.events);
check(testK.item !== null, 'Item box pickup grants item');
check(box.active === false, 'Item box deactivates on pickup');

// Use items
testK.item = 'turbo';
useItem(testK, raceItemsTest);
check(testK.boostTimer > 0, 'Using turbo grants boost');

testK.item = 'aegis';
useItem(testK, raceItemsTest);
check(testK.shieldTimer > 0, 'Using aegis grants shield');

testK.item = 'slick';
useItem(testK, raceItemsTest);
check(raceItemsTest.hazards.length > 0, 'Using slick drops hazard');

testK.item = 'seeker';
useItem(testK, raceItemsTest);
check(raceItemsTest.projectiles.length > 0, 'Using seeker launches projectile');

const nullUse = useItem(testK, raceItemsTest);
check(nullUse === null, 'useItem with no item returns null');

// 6. Lap Counting & Formatting
const lapTestKart = createKart(0, trackHarbor);
lapTestKart.progress = trackHarbor.length * 2.9;
stepKart(lapTestKart, { throttle: 1.0, brake: false, steer: 0, drift: false }, 0.5, trackHarbor);
check(lapTestKart.lap >= 3, 'Crossing start increments lap / detects finish');
check(formatRaceTime(65.4) === '1:05.4', 'formatRaceTime formats correctly');
check(formatRaceTime(5.1) === '0:05.1', 'formatRaceTime formats correctly under 1 min');

// 7. Determinism
const raceA = createRace(TRACKS[0], 42);
const raceB = createRace(TRACKS[0], 42);
for (let i = 0; i < 100; i++) {
  updateRace(raceA, null, 0.05);
  updateRace(raceB, null, 0.05);
}
let identical = true;
for (let i = 0; i < 8; i++) {
  if (raceA.karts[i].x !== raceB.karts[i].x || raceA.karts[i].y !== raceB.karts[i].y) {
    identical = false;
  }
}
check(identical, 'Same seed and inputs gives identical kart positions');

console.log(`\nTest Suite Complete.`);
console.log(`Total Checks: ${checkCount}`);
console.log(`Failed Checks: ${failCount}`);

if (failCount > 0) {
  process.exit(1);
} else {
  console.log(`PASS: All ${checkCount} checks passed successfully!`);
  process.exit(0);
}
