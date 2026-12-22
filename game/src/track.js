/**
 * track.js - Track definitions, Catmull-Rom spline generation, and spatial queries.
 * Lateral convention: positive lateral = left of travel direction, negative lateral = right.
 */

// Deterministic mulberry32 PRNG
export function seededRng(seed) {
  let s = seed >>> 0;
  return function() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TRACKS = [
  {
    id: 'harbor',
    name: 'Harbor Speedway',
    width: 150,
    theme: {
      grass: '#2d5a27',
      grassAlt: '#23481f',
      asphalt: '#3a3a42',
      curbA: '#e63946',
      curbB: '#f1faee',
      line: '#a8dadc'
    },
    controlPoints: [
      [400, 300],
      [1200, 200],
      [2000, 400],
      [2200, 900],
      [1800, 1200],
      [1400, 1000],
      [1000, 1300],
      [600, 1400],
      [300, 1000],
      [200, 600]
    ]
  },
  {
    id: 'forest',
    name: 'Pine Ridge Circuit',
    width: 150,
    theme: {
      grass: '#1b4332',
      grassAlt: '#133123',
      asphalt: '#2f3e46',
      curbA: '#ffb703',
      curbB: '#fb8500',
      line: '#8ecae6'
    },
    controlPoints: [
      [500, 500],
      [1100, 250],
      [1700, 400],
      [2100, 800],
      [1800, 1400],
      [1200, 1200],
      [900, 1400],
      [400, 1100],
      [300, 800]
    ]
  }
];

// Evaluate Catmull-Rom spline at parameter t [0, 1] given 4 points
function evalCatmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * (
    (2 * p1[0]) +
    (-p0[0] + p2[0]) * t +
    (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
    (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
  );
  const y = 0.5 * (
    (2 * p1[1]) +
    (-p0[1] + p2[1]) * t +
    (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
    (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
  );
  const dx = 0.5 * (
    (-p0[0] + p2[0]) +
    2 * (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t +
    3 * (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t2
  );
  const dy = 0.5 * (
    (-p0[1] + p2[1]) +
    2 * (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t +
    3 * (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t2
  );
  return { x, y, dx, dy };
}

export function buildTrack(def) {
  const pts = def.controlPoints;
  const n = pts.length;
  const rawSamples = [];
  const stepsPerSegment = 30;

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment;
      const res = evalCatmullRom(p0, p1, p2, p3, t);
      rawSamples.push(res);
    }
  }

  // Calculate cumulative arc lengths
  const cumDist = [0];
  let totalLength = 0;
  for (let i = 0; i < rawSamples.length; i++) {
    const curr = rawSamples[i];
    const next = rawSamples[(i + 1) % rawSamples.length];
    const dist = Math.hypot(next.x - curr.x, next.y - curr.y);
    totalLength += dist;
    cumDist.push(totalLength);
  }
  totalLength = cumDist[rawSamples.length];

  // Re-sample evenly every ~10 world units
  const targetSpacing = 10;
  const numSamples = Math.max(10, Math.round(totalLength / targetSpacing));
  const actualSpacing = totalLength / numSamples;
  const samples = [];

  for (let i = 0; i < numSamples; i++) {
    const targetDist = i * actualSpacing;
    // Find segment in cumDist
    let idx = 0;
    while (idx < rawSamples.length && cumDist[idx + 1] <= targetDist) {
      idx++;
    }
    const i0 = idx % rawSamples.length;
    const i1 = (idx + 1) % rawSamples.length;
    const d0 = cumDist[i0];
    const d1 = cumDist[i1];
    const segLen = d1 - d0;
    const t = segLen > 0 ? (targetDist - d0) / segLen : 0;

    const s0 = rawSamples[i0];
    const s1 = rawSamples[i1];
    const x = s0.x + (s1.x - s0.x) * t;
    const y = s0.y + (s1.y - s0.y) * t;
    const dx = s0.dx + (s1.dx - s0.dx) * t;
    const dy = s0.dy + (s1.dy - s0.dy) * t;

    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const nx = -ty;
    const ny = tx;

    samples.push({
      x,
      y,
      tx,
      ty,
      nx,
      ny,
      dist: targetDist
    });
  }

  return {
    def,
    samples,
    length: totalLength,
    width: def.width
  };
}

export function wrapDist(track, d) {
  const len = track.length;
  return ((d % len) + len) % len;
}

export function pointAt(track, dist, lateral) {
  const d = wrapDist(track, dist);
  const samples = track.samples;
  const n = samples.length;
  const rawIdx = (d / track.length) * n;
  const i0 = Math.floor(rawIdx) % n;
  const i1 = (i0 + 1) % n;
  const frac = rawIdx - Math.floor(rawIdx);

  const s0 = samples[i0];
  const s1 = samples[i1];

  const x = s0.x + (s1.x - s0.x) * frac + s0.nx * lateral;
  const y = s0.y + (s1.y - s0.y) * frac + s0.ny * lateral;
  const angle = Math.atan2(s0.ty + (s1.ty - s0.ty) * frac, s0.tx + (s1.tx - s0.tx) * frac);

  return { x, y, angle };
}

export function nearestOnTrack(track, x, y, hintIndex = undefined) {
  const samples = track.samples;
  const n = samples.length;
  let bestIdx = 0;
  let minDistSq = Infinity;

  if (hintIndex === undefined || hintIndex === null) {
    // Search all samples when hintIndex is undefined or null
    for (let idx = 0; idx < n; idx++) {
      const s = samples[idx];
      const dx = x - s.x;
      const dy = y - s.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDistSq) {
        minDistSq = distSq;
        bestIdx = idx;
      }
    }
  } else {
    // Search window around hintIndex
    const hint = hintIndex % n;
    const window = Math.min(n, 35);
    for (let offset = -window; offset <= window; offset++) {
      const idx = (hint + offset + n) % n;
      const s = samples[idx];
      const dx = x - s.x;
      const dy = y - s.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDistSq) {
        minDistSq = distSq;
        bestIdx = idx;
      }
    }
  }

  // Refine with best sample and neighbors
  let bestSample = samples[bestIdx];
  const dx = x - bestSample.x;
  const dy = y - bestSample.y;
  const lateral = dx * bestSample.nx + dy * bestSample.ny;
  const longitudinal = dx * bestSample.tx + dy * bestSample.ty;
  const dist = wrapDist(track, bestSample.dist + longitudinal);
  const distance = Math.sqrt(minDistSq);

  return {
    index: bestIdx,
    dist,
    lateral,
    distance
  };
}

export function isOnRoad(track, x, y, hintIndex = 0) {
  const res = nearestOnTrack(track, x, y, hintIndex);
  return Math.abs(res.lateral) <= track.width / 2;
}

export function gridSlot(track, slot) {
  // Staggered two columns behind start line (dist slightly negative)
  const row = Math.floor(slot / 2);
  const col = slot % 2; // 0 = left, 1 = right
  const dist = -20 - row * 30;
  const lateral = col === 0 ? -35 : 35;
  const pt = pointAt(track, dist, lateral);
  return {
    x: pt.x,
    y: pt.y,
    angle: pt.angle,
    dist,
    lateral
  };
}

export function itemBoxSpots(track) {
  const spots = [];
  const numClusters = 5;
  const laterals = [-45, 0, 45];

  for (let c = 0; c < numClusters; c++) {
    const clusterDist = ((c + 0.5) / numClusters) * track.length;
    for (const lat of laterals) {
      spots.push({
        dist: clusterDist,
        lateral: lat
      });
    }
  }
  return spots;
}

export function curvatureAt(track, dist) {
  const d1 = wrapDist(track, dist);
  const d2 = wrapDist(track, dist + 40);
  const p1 = pointAt(track, d1, 0);
  const p2 = pointAt(track, d2, 0);
  // Estimate curvature via angle change over distance
  const samples = track.samples;
  const n = samples.length;
  const idx1 = Math.floor((d1 / track.length) * n) % n;
  const idx2 = Math.floor((d2 / track.length) * n) % n;
  const t1 = samples[idx1];
  const t2 = samples[idx2];
  let angleDiff = Math.atan2(t2.ty, t2.tx) - Math.atan2(t1.ty, t1.tx);
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
  return angleDiff / 40;
}
