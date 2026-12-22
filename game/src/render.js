/**
 * render.js - Canvas 2D vector rendering for Turbo Tumble GP (World, Karts, HUD, Menus, Overlays).
 */

import { TRACKS } from './track.js';
import { RACERS } from './karts.js';
import { formatRaceTime, playerStanding, standingsOf } from './race-engine.js';
import { ITEM_TYPES } from './items.js';

export const MENU_BUTTONS = {
  track0: { x: 320, y: 320, w: 300, h: 150 },
  track1: { x: 660, y: 320, w: 300, h: 150 },
  diffEasy: { x: 410, y: 510, w: 130, h: 40 },
  diffNormal: { x: 575, y: 510, w: 130, h: 40 },
  diffHard: { x: 740, y: 510, w: 130, h: 40 },
  start: { x: 440, y: 590, w: 400, h: 70 }
};

export function drawScene(ctx, view) {
  const { race, camera, width, height, screen, time, message, showHelp } = view;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // World camera transform
  if (camera) {
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(camera.zoom || 1, camera.zoom || 1);
    ctx.translate(-camera.x, -camera.y);
    drawWorld(ctx, race, camera, width, height, time);
    ctx.restore();
  }

  // Screen overlays in screen space (1280x720)
  if (screen === 'menu') {
    drawMenu(ctx, view);
  } else if (screen === 'countdown') {
    drawHud(ctx, race, width, height, time);
    drawCountdown(ctx, race, width, height);
  } else if (screen === 'racing') {
    drawHud(ctx, race, width, height, time);
  } else if (screen === 'paused') {
    drawHud(ctx, race, width, height, time);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(0, 0, width, height);
    drawPaused(ctx, width, height);
  } else if (screen === 'finished') {
    drawResults(ctx, race, width, height);
  }

  if (message) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(0, height / 2 - 50, width, 100);
    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 38px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 10;
    ctx.fillText(message, width / 2, height / 2);
    ctx.restore();
  }

  if (showHelp) {
    drawHelp(ctx, width, height);
  }

  ctx.restore();
}

export function drawWorld(ctx, race, camera, width, height, time) {
  const track = race.track;
  const theme = track.def.theme;

  // 1. Grass background with subtle mowing stripes / grid tint
  ctx.fillStyle = theme.grass;
  ctx.fillRect(-5000, -5000, 12000, 12000);

  ctx.fillStyle = theme.grassAlt;
  const gridSize = 200;
  for (let x = -4000; x < 6000; x += gridSize * 2) {
    for (let y = -4000; y < 6000; y += gridSize * 2) {
      ctx.fillRect(x, y, gridSize, gridSize);
    }
  }

  // 2. Decorative elements (trees/rocks) placed deterministically along track samples
  const samples = track.samples;
  ctx.save();
  for (let i = 0; i < samples.length; i += 6) {
    const s = samples[i];
    // Left side decoration
    drawDecoObject(ctx, s.x + s.nx * (track.width * 0.9 + 40), s.y + s.ny * (track.width * 0.9 + 40), i, theme);
    // Right side decoration
    drawDecoObject(ctx, s.x - s.nx * (track.width * 0.9 + 40), s.y - s.ny * (track.width * 0.9 + 40), i + 99, theme);
  }
  ctx.restore();

  // 3. Skid marks if any
  if (race.skids && race.skids.length > 0) {
    ctx.strokeStyle = 'rgba(20, 20, 20, 0.4)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (const skid of race.skids) {
      ctx.beginPath();
      ctx.moveTo(skid.x1, skid.y1);
      ctx.lineTo(skid.x2, skid.y2);
      ctx.stroke();
    }
  }

  // 4. Road Curbs & Asphalt
  // Draw curb background (wider) with alternating red/white bands
  const halfW = track.width / 2;
  const curbW = halfW + 16;

  // Draw Asphalt base path
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const s = samples[i % samples.length];
    const cx = s.x + s.nx * halfW;
    const cy = s.y + s.ny * halfW;
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  }
  for (let i = samples.length; i >= 0; i--) {
    const s = samples[i % samples.length];
    const cx = s.x - s.nx * halfW;
    const cy = s.y - s.ny * halfW;
    ctx.lineTo(cx, cy);
  }
  ctx.closePath();
  ctx.fillStyle = theme.asphalt;
  ctx.fill();

  // Draw Curbs (segments)
  for (let i = 0; i < samples.length; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % samples.length];
    const isRed = i % 2 === 0;
    ctx.fillStyle = isRed ? theme.curbA : theme.curbB;

    // Left curb segment
    ctx.beginPath();
    ctx.moveTo(s0.x + s0.nx * halfW, s0.y + s0.ny * halfW);
    ctx.lineTo(s0.x + s0.nx * curbW, s0.y + s0.ny * curbW);
    ctx.lineTo(s1.x + s1.nx * curbW, s1.y + s1.ny * curbW);
    ctx.lineTo(s1.x + s1.nx * halfW, s1.y + s1.ny * halfW);
    ctx.closePath();
    ctx.fill();

    // Right curb segment
    ctx.beginPath();
    ctx.moveTo(s0.x - s0.nx * halfW, s0.y - s0.ny * halfW);
    ctx.lineTo(s0.x - s0.nx * curbW, s0.y - s0.ny * curbW);
    ctx.lineTo(s1.x - s1.nx * curbW, s1.y - s1.ny * curbW);
    ctx.lineTo(s1.x - s1.nx * halfW, s1.y - s1.ny * halfW);
    ctx.closePath();
    ctx.fill();
  }

  // Edge lines
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const s = samples[i % samples.length];
    const cx = s.x + s.nx * (halfW - 4);
    const cy = s.y + s.ny * (halfW - 4);
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  }
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const s = samples[i % samples.length];
    const cx = s.x - s.nx * (halfW - 4);
    const cy = s.y - s.ny * (halfW - 4);
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  }
  ctx.stroke();

  // Dashed center line
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 5;
  ctx.setLineDash([20, 20]);
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const s = samples[i % samples.length];
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // 5. Start/Finish checkered line at dist 0
  const startS = samples[0];
  ctx.save();
  ctx.translate(startS.x, startS.y);
  ctx.rotate(Math.atan2(startS.ty, startS.tx) + Math.PI / 2);
  const checkWidth = track.width;
  const checkRows = 3;
  const colWidth = checkWidth / 8;
  const rowHeight = 8;
  for (let r = 0; r < checkRows; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(-checkWidth / 2 + c * colWidth, r * rowHeight - (checkRows * rowHeight) / 2, colWidth, rowHeight);
    }
  }
  ctx.restore();

  // 6. Item Boxes
  if (race.itemBoxes) {
    for (const box of race.itemBoxes) {
      ctx.save();
      ctx.translate(box.x, box.y);
      const bob = Math.sin(time * 5 + box.dist * 0.1) * 5;
      ctx.translate(0, bob);

      if (box.active) {
        // Glowing rounded square
        ctx.shadowColor = '#ffcc00';
        ctx.shadowBlur = 15;
        ctx.fillStyle = '#ffcc00';
        roundRect(ctx, -18, -18, 36, 36, 8);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 0);
      } else {
        // Dim inactive box
        ctx.fillStyle = 'rgba(100, 100, 100, 0.4)';
        roundRect(ctx, -14, -14, 28, 28, 6);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 7. Grease Hazards
  if (race.hazards) {
    for (const h of race.hazards) {
      ctx.save();
      ctx.fillStyle = 'rgba(25, 25, 30, 0.85)';
      ctx.beginPath();
      ctx.ellipse(h.x, h.y, 22, 14, h.age * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#555566';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 8. Seeker Projectiles
  if (race.projectiles) {
    for (const p of race.projectiles) {
      ctx.save();
      // Trail
      ctx.strokeStyle = 'rgba(153, 51, 255, 0.5)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.cos(p.angle) * 30, p.y - Math.sin(p.angle) * 30);
      ctx.stroke();

      // Glowing orb
      ctx.shadowColor = '#9933ff';
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#9933ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 9. Sort and draw karts by y
  const sortedKarts = [...race.karts].sort((a, b) => a.y - b.y);
  for (const kart of sortedKarts) {
    drawKart(ctx, kart, time);
  }
}

function drawDecoObject(ctx, x, y, seed, theme) {
  ctx.save();
  ctx.translate(x, y);
  const type = seed % 3;
  if (type === 0) {
    // Pine tree
    ctx.fillStyle = '#1b3a2b';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2d6a4f';
    ctx.beginPath();
    ctx.arc(-4, -4, 16, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 1) {
    // Rock cluster
    ctx.fillStyle = '#5c677d';
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 12, seed, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f4b5b';
    ctx.beginPath();
    ctx.ellipse(-4, -3, 10, 7, seed + 1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Tire stack
    ctx.fillStyle = '#222222';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#555555';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  ctx.rotate(kart.angle);

  // 1. Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 24, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Wheels (4)
  const wheelSteer = kart.steerVisual || 0;
  const wheelWidth = 8;
  const wheelHeight = 14;

  ctx.fillStyle = '#111111';
  // Rear wheels
  ctx.fillRect(-18, -16, wheelHeight, wheelWidth);
  ctx.fillRect(-18, 8, wheelHeight, wheelWidth);

  // Front wheels (with steering angle)
  ctx.save();
  ctx.translate(16, -15);
  ctx.rotate(wheelSteer * 0.7);
  ctx.fillRect(-wheelHeight / 2, -wheelWidth / 2, wheelHeight, wheelWidth);
  ctx.restore();

  ctx.save();
  ctx.translate(16, 15);
  ctx.rotate(wheelSteer * 0.7);
  ctx.fillRect(-wheelHeight / 2, -wheelWidth / 2, wheelHeight, wheelWidth);
  ctx.restore();

  // 3. Kart Body
  ctx.fillStyle = kart.color;
  if (kart.isPlayer) {
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 10;
  }
  roundRect(ctx, -22, -14, 44, 28, 10);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Accent stripe
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-10, -5, 20, 10);

  // Rear spoiler
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-24, -16, 6, 32);

  // Seat & Driver Helmet
  ctx.fillStyle = '#222222';
  ctx.fillRect(-4, -10, 12, 20);

  // Helmet circle
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.arc(2, 0, 9, 0, Math.PI * 2);
  ctx.fill();
  // Visor
  ctx.fillStyle = '#111111';
  ctx.beginPath();
  ctx.arc(5, 0, 5, -Math.PI / 2, Math.PI / 2);
  ctx.fill();

  // 4. Boost Flames when boostTimer > 0
  if (kart.boostTimer > 0) {
    ctx.fillStyle = '#ff6600';
    ctx.beginPath();
    const flameLen = 18 + Math.sin(time * 30) * 8;
    ctx.moveTo(-22, -8);
    ctx.lineTo(-22 - flameLen, 0);
    ctx.lineTo(-22, 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffff00';
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.lineTo(-22 - flameLen * 0.7, 0);
    ctx.lineTo(-22, 4);
    ctx.closePath();
    ctx.fill();
  }

  // 5. Drift smoke puffs when drifting
  if (kart.drifting) {
    ctx.fillStyle = 'rgba(240, 240, 240, 0.7)';
    ctx.beginPath();
    ctx.arc(-16 + (Math.sin(time * 20) * 4), -18, 8 + (time % 1) * 6, 0, Math.PI * 2);
    ctx.arc(-16 + (Math.sin(time * 20 + 1) * 4), 18, 8 + (time % 1) * 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Shield bubble ring when shieldTimer > 0
  if (kart.shieldTimer > 0) {
    ctx.strokeStyle = 'rgba(51, 204, 255, 0.85)';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#33ccff';
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.arc(0, 0, 30 + Math.sin(time * 12) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // 7. Spin stars circling when spinTimer > 0
  if (kart.spinTimer > 0) {
    ctx.fillStyle = '#ffff33';
    const angleOffset = time * 15;
    for (let s = 0; s < 3; s++) {
      const sa = angleOffset + (s * Math.PI * 2) / 3;
      const sx = Math.cos(sa) * 35;
      const sy = Math.sin(sa) * 35;
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  // 8. Player marker & Name labels (drawn in unrotated local coords)
  ctx.save();
  ctx.translate(kart.x, kart.y);
  if (kart.isPlayer) {
    // Bouncing arrow marker
    const bounce = Math.sin(time * 8) * 6;
    ctx.fillStyle = '#ffff00';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -45 - bounce);
    ctx.lineTo(-10, -60 - bounce);
    ctx.lineTo(10, -60 - bounce);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // White outline ring under kart
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Name label above AI karts
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    roundRect(ctx, -24, -38, 48, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(kart.name.split(' ')[0], 0, -29);
  }
  ctx.restore();
}

export function drawHud(ctx, race, width, height, time) {
  const ps = playerStanding(race);
  const playerKart = race.karts[race.playerIndex];

  // 1. Top-Left: Position & Lap & Time
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  roundRect(ctx, 30, 25, 260, 110, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Position huge
  ctx.fillStyle = '#ffcc00';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${ps.position}/8`, 50, 35);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`LAP ${Math.min(ps.lap, ps.totalLaps)}/${ps.totalLaps}`, 170, 42);

  ctx.fillStyle = '#a8dadc';
  ctx.font = '16px monospace';
  ctx.fillText(`Time: ${formatRaceTime(race.raceTime)}`, 170, 85);
  ctx.restore();

  // 2. Top-Center: Track Name & Gap
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  roundRect(ctx, width / 2 - 180, 20, 360, 50, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(race.track.def.name, width / 2, 37);
  ctx.fillStyle = '#ffcc00';
  ctx.font = '14px sans-serif';
  ctx.fillText(`Gap: ${ps.gapText}`, width / 2, 57);
  ctx.restore();

  // 3. Top-Right: Minimap
  const mapX = width - 210;
  const mapY = 25;
  const mapSize = 180;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  roundRect(mapX, mapY, mapSize, mapSize, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Draw track layout on minimap
  const track = race.track;
  const samples = track.samples;
  // Compute bounding box of track samples
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }
  const tRangeX = maxX - minX || 1;
  const tRangeY = maxY - minY || 1;
  const scale = Math.min((mapSize - 30) / tRangeX, (mapSize - 30) / tRangeY);
  const cx = mapX + mapSize / 2;
  const cy = mapY + mapSize / 2;
  const tCenterX = (minX + maxX) / 2;
  const tCenterY = (minY + maxY) / 2;

  ctx.strokeStyle = '#555566';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const s = samples[i % samples.length];
    const mx = cx + (s.x - tCenterX) * scale;
    const my = cy + (s.y - tCenterY) * scale;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  }
  ctx.stroke();

  // Draw karts on minimap
  for (const k of race.karts) {
    const kx = cx + (k.x - tCenterX) * scale;
    const ky = cy + (k.y - tCenterY) * scale;
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.arc(kx, ky, k.isPlayer ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
    if (k.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();

  // 4. Bottom-Right: Speedometer
  const gaugeX = width - 180;
  const gaugeY = height - 160;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  roundRect(gaugeX, gaugeY, 150, 135, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const kmh = Math.round(Math.abs(playerKart.speed) * 0.36);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${kmh}`, gaugeX + 75, gaugeY + 70);
  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#a8dadc';
  ctx.fillText('KM/H', gaugeX + 75, gaugeY + 100);

  // Speed arc
  const speedRatio = Math.min(1, kmh / 250);
  ctx.strokeStyle = '#e63946';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(gaugeX + 75, gaugeY + 75, 55, Math.PI * 0.8, Math.PI * 0.8 + Math.PI * 1.4 * speedRatio);
  ctx.stroke();
  ctx.restore();

  // 5. Bottom-Left: Item Slot & Status Chips
  const itemX = 30;
  const itemY = height - 160;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  roundRect(itemX, itemY, 220, 135, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Item box slot
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  roundRect(itemX + 15, itemY + 15, 75, 75, 10);
  ctx.fill();

  if (playerKart.item && ITEM_TYPES[playerKart.item]) {
    const it = ITEM_TYPES[playerKart.item];
    ctx.fillStyle = it.color;
    ctx.beginPath();
    ctx.arc(itemX + 52.5, itemY + 52.5, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(it.name.split(' ')[0], itemX + 52.5, itemY + 52.5);
  } else {
    ctx.fillStyle = '#888888';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ITEM', itemX + 52.5, itemY + 52.5);
  }

  // Item name / prompt
  ctx.fillStyle = '#ffffff';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(playerKart.item ? ITEM_TYPES[playerKart.item].name : 'Press E/Ctrl', itemX + 105, itemY + 25);
  ctx.fillStyle = '#a8dadc';
  ctx.font = '11px sans-serif';
  ctx.fillText('to use item', itemX + 105, itemY + 45);

  // Status chips (Shield / Boost)
  let chipY = itemY + 100;
  if (playerKart.shieldTimer > 0) {
    ctx.fillStyle = '#33ccff';
    roundRect(itemX + 15, chipY, 90, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SHIELD ACTIVE', itemX + 60, chipY + 11);
  }
  if (playerKart.boostTimer > 0) {
    ctx.fillStyle = '#ff6600';
    roundRect(itemX + 115, chipY, 90, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BOOST!', itemX + 160, chipY + 11);
  }
  ctx.restore();
}

export function drawCountdown(ctx, race, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillRect(0, 0, width, height);

  const t = race.countdownTimer;
  let text = 'GO!';
  let color = '#33ccff';
  if (t > 2.0) {
    text = '3';
    color = '#ff3333';
  } else if (t > 1.0) {
    text = '2';
    color = '#ffcc00';
  } else if (t > 0.0) {
    text = '1';
    color = '#33cc33';
  }

  ctx.fillStyle = color;
  ctx.font = 'bold 120px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 30;
  ctx.fillText(text, width / 2, height / 2);
  ctx.restore();
}

export function drawMenu(ctx, view) {
  const { menu, time } = view;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, '#1a1a2e');
  grad.addColorStop(1, '#16213e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  // Title stylized
  ctx.save();
  ctx.shadowColor = '#e63946';
  ctx.shadowBlur = 25;
  ctx.fillStyle = '#f1faee';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TURBO TUMBLE GP', 640, 120);
  ctx.restore();

  ctx.fillStyle = '#a8dadc';
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('High-Speed Arcade Kart Racing Championship', 640, 165);

  // Track Select Cards
  const t0 = MENU_BUTTONS.track0;
  const t1 = MENU_BUTTONS.track1;

  drawCard(ctx, t0, TRACKS[0].name, 'Laps: 3 • Length: ~1400m', menu.trackIndex === 0, time);
  drawCard(ctx, t1, TRACKS[1].name, 'Laps: 3 • Length: ~1600m', menu.trackIndex === 1, time);

  // Difficulty Selector
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SELECT DIFFICULTY:', 640, 490);

  drawButton(ctx, MENU_BUTTONS.diffEasy, 'EASY', menu.difficulty === 'easy');
  drawButton(ctx, MENU_BUTTONS.diffNormal, 'NORMAL', menu.difficulty === 'normal');
  drawButton(ctx, MENU_BUTTONS.diffHard, 'HARD', menu.difficulty === 'hard');

  // Start Button
  const sb = MENU_BUTTONS.start;
  const pulse = Math.sin(time * 6) * 4;
  ctx.save();
  ctx.shadowColor = '#e63946';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#e63946';
  roundRect(ctx, sb.x - pulse / 2, sb.y - pulse / 4, sb.w + pulse, sb.h + pulse / 2, 16);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START RACE (PRESS ENTER)', sb.x + sb.w / 2, sb.y + sb.h / 2);
  ctx.restore();

  // Footer controls hint
  ctx.fillStyle = '#888899';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Controls: Arrow Keys / WASD to Drive • Space/Shift to Drift • E / Ctrl for Items • P Pause • R Restart', 640, 690);
}

function drawCard(ctx, rect, title, subtitle, selected, time) {
  ctx.save();
  ctx.fillStyle = selected ? 'rgba(51, 204, 255, 0.25)' : 'rgba(30, 30, 50, 0.7)';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 14);
  ctx.fill();

  ctx.strokeStyle = selected ? '#33ccff' : 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = selected ? 4 : 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, rect.x + rect.w / 2, rect.y + rect.h / 2 - 15);

  ctx.fillStyle = '#a8dadc';
  ctx.font = '14px sans-serif';
  ctx.fillText(subtitle, rect.x + rect.w / 2, rect.y + rect.h / 2 + 20);
  ctx.restore();
}

function drawButton(ctx, rect, label, selected) {
  ctx.save();
  ctx.fillStyle = selected ? '#ffcc00' : 'rgba(50, 50, 70, 0.8)';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8);
  ctx.fill();

  ctx.strokeStyle = selected ? '#ffffff' : 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = selected ? '#000000' : '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2);
  ctx.restore();
}

export function drawResults(ctx, race, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
  ctx.fillRect(0, 0, width, height);

  // Panel container
  const panelW = 800;
  const panelH = 580;
  const px = (width - panelW) / 2;
  const py = (height - panelH) / 2;

  ctx.fillStyle = '#1e1e2f';
  roundRect(ctx, px, py, panelW, panelH, 20);
  ctx.fill();
  ctx.strokeStyle = '#ffcc00';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Finish headline
  const standings = standingsOf(race);
  const playerKart = race.karts[race.playerIndex];
  const playerPos = playerKart.position || 1;

  let headline = 'GREAT RACE!';
  if (playerPos === 1) headline = 'CHAMPION! 1ST PLACE!';
  else if (playerPos <= 3) headline = 'PODIUM FINISH!';

  ctx.fillStyle = '#ffcc00';
  ctx.font = 'bold 36px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(headline, width / 2, py + 50);

  // Table header
  ctx.fillStyle = '#a8dadc';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('POS', px + 40, py + 105);
  ctx.fillText('RACER', px + 120, py + 105);
  ctx.fillText('TIME / STATUS', px + 520, py + 105);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px + 30, py + 120);
  ctx.lineTo(px + panelW - 30, py + 120);
  ctx.stroke();

  // Standings rows (top 8)
  let rowY = py + 140;
  for (let i = 0; i < standings.length; i++) {
    const k = standings[i];
    const isYou = k.isPlayer;

    if (isYou) {
      ctx.fillStyle = 'rgba(51, 204, 255, 0.2)';
      roundRect(px + 30, rowY - 5, panelW - 60, 42, 8);
      ctx.fill();
    }

    // Position
    ctx.fillStyle = i === 0 ? '#ffcc00' : (i === 1 ? '#e0e0e0' : (i === 2 ? '#cd7f32' : '#ffffff'));
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`#${i + 1}`, px + 45, rowY + 20);

    // Color chip
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.arc(px + 115, rowY + 18, 10, 0, Math.PI * 2);
    ctx.fill();

    // Name & YOU tag
    ctx.fillStyle = '#ffffff';
    ctx.font = isYou ? 'bold 18px sans-serif' : '17px sans-serif';
    ctx.fillText(k.name, px + 145, rowY + 20);

    if (isYou) {
      ctx.fillStyle = '#33ccff';
      roundRect(px + 280, rowY + 5, 55, 24, 6);
      ctx.fill();
      ctx.fillStyle = '#000000';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', px + 3075 / 10, rowY + 17); // adjusted
    }

    // Time or gap
    ctx.fillStyle = '#a8dadc';
    ctx.font = '16px monospace';
    ctx.textAlign = 'left';
    const timeStr = k.finished ? formatRaceTime(k.finishTime) : `Lap ${k.lap}/3`;
    ctx.fillText(timeStr, px + 520, rowY + 20);

    rowY += 48;
  }

  // Prompt to restart or menu
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press ENTER to Race Again • Press ESC for Main Menu', width / 2, py + panelH - 35);
  ctx.restore();
}

export function drawPaused(ctx, width, height) {
  ctx.save();
  ctx.fillStyle = '#1e1e2f';
  roundRect(ctx, width / 2 - 250, height / 2 - 160, 500, 320, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffcc00';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffcc00';
  ctx.font = 'bold 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GAME PAUSED', width / 2, height / 2 - 100);

  ctx.fillStyle = '#ffffff';
  ctx.font = '18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('P or ESC : Resume Game', width / 2, height / 2 - 35);
  ctx.fillText('R : Restart Race', width / 2, height / 2 + 10);
  ctx.fillText('M : Toggle Mute', width / 2, height / 2 + 55);
  ctx.fillText('H : Toggle Help', width / 2, height / 2 + 100);
  ctx.restore();
}

export function drawHelp(ctx, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  roundRect(ctx, width / 2 - 320, height / 2 - 220, 640, 440, 16);
  ctx.fill();
  ctx.strokeStyle = '#33ccff';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#33ccff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOW TO PLAY', width / 2, height / 2 - 160);

  const instructions = [
    '• Steer: Left / Right Arrows or A / D',
    '• Accelerate / Brake: Up/Down Arrows or W / S',
    '• Drift: Hold Space or Shift while turning (boosts on release)',
    '• Use Item: E or Ctrl key',
    '• Pause: P key',
    '• Restart: R key',
    '• Mute Audio: M key'
  ];

  ctx.fillStyle = '#ffffff';
  ctx.font = '16px sans-serif';
  ctx.textAlign = 'left';
  let iy = height / 2 - 110;
  for (const line of instructions) {
    ctx.fillText(line, width / 2 - 260, iy);
    iy += 35;
  }

  ctx.fillStyle = '#ffcc00';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press H or click to close help', width / 2, height / 2 + 180);
  ctx.restore();
}

// Helper utility for rounded rectangles
function roundRect(ctx, x, y, width, height, radius) {
  if (typeof radius === 'number') {
    radius = { tl: radius, tr: radius, br: radius, bl: radius };
  } else {
    radius = { tl: 0, tr: 0, br: 0, bl: 0, ...radius };
  }
  ctx.beginPath();
  ctx.moveTo(x + radius.tl, y);
  ctx.lineTo(x + width - radius.tr, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius.tr);
  ctx.lineTo(x + width, y + height - radius.br);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius.br, y + height);
  ctx.lineTo(x + radius.bl, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius.bl);
  ctx.lineTo(x, y + radius.tl);
  ctx.quadraticCurveTo(x, y, x + radius.tl, y);
  ctx.closePath();
}
