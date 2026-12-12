// Rendering for Lentera Labirin: a night maze lit by one lantern.
//
// The scene is drawn in full, then a fog layer is composited over it:
// unexplored cells stay near-black, explored cells show dimly (memory),
// and a radial gradient punched around the player is the lantern light.
// A warm additive glow and drifting fireflies finish the mood. Everything
// is vector shapes on canvas — no image assets.

import { DIR, cellX, cellY } from './maze.js';

export const VIEW_W = 960;
export const VIEW_H = 720;

const fog = document.createElement('canvas');
fog.width = VIEW_W;
fog.height = VIEW_H;

// Deterministic per-cell hash for decoration (moss, floor speckle).
function hash(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >> 13;
  x = Math.imul(x, 0x5bd1e995) >>> 0;
  return ((x ^ (x >> 15)) >>> 0) / 4294967296;
}

export function layout(cols, rows) {
  const margin = 30;
  const cell = Math.floor(Math.min((VIEW_W - margin * 2) / cols, (VIEW_H - margin * 2) / rows));
  const w = cell * cols, h = cell * rows;
  return { cell, ox: (VIEW_W - w) / 2, oy: (VIEW_H - h) / 2, w, h };
}

function cellCenter(L, cols, i) {
  return {
    x: L.ox + (cellX(cols, i) + 0.5) * L.cell,
    y: L.oy + (cellY(cols, i) + 0.5) * L.cell,
  };
}

function drawFloor(ctx, lv, L) {
  const { cols, rows } = lv;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const px = L.ox + x * L.cell, py = L.oy + y * L.cell;
      const checker = (x + y) % 2 === 0;
      ctx.fillStyle = checker ? '#1b2236' : '#1a2134';
      ctx.fillRect(px, py, L.cell, L.cell);
      // speckle + occasional moss patch, stable per cell
      const h1 = hash(i * 3 + 1), h2 = hash(i * 3 + 2);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.beginPath();
      ctx.arc(px + h1 * L.cell, py + h2 * L.cell, 1.6, 0, Math.PI * 2);
      ctx.fill();
      if (h1 > 0.72) {
        ctx.fillStyle = 'rgba(74,140,90,0.16)';
        ctx.beginPath();
        ctx.ellipse(px + h2 * L.cell, py + h1 * L.cell, L.cell * 0.2, L.cell * 0.11, h1 * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function wallSegment(ctx, x1, y1, x2, y2, cell, seed) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2c3350';
  ctx.lineWidth = Math.max(5, cell * 0.17);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = '#454f78';
  ctx.lineWidth = Math.max(3, cell * 0.1);
  ctx.beginPath(); ctx.moveTo(x1, y1 - cell * 0.03); ctx.lineTo(x2, y2 - cell * 0.03); ctx.stroke();
  // moss dabs sitting on the wall itself
  const h = hash(seed);
  if (h > 0.5) {
    const t = 0.25 + h * 0.5;
    ctx.fillStyle = 'rgba(96,170,104,0.5)';
    ctx.beginPath();
    ctx.ellipse(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, cell * 0.07, cell * 0.04, Math.atan2(y2 - y1, x2 - x1), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWalls(ctx, lv, L) {
  const { cols, rows, walls } = lv;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const px = L.ox + x * L.cell, py = L.oy + y * L.cell;
      if (walls[i] & DIR.up.wall) wallSegment(ctx, px, py, px + L.cell, py, L.cell, i * 4);
      if (walls[i] & DIR.left.wall) wallSegment(ctx, px, py, px, py + L.cell, L.cell, i * 4 + 1);
      if (x === cols - 1 && (walls[i] & DIR.right.wall)) wallSegment(ctx, px + L.cell, py, px + L.cell, py + L.cell, L.cell, i * 4 + 2);
      if (y === rows - 1 && (walls[i] & DIR.down.wall)) wallSegment(ctx, px, py + L.cell, px + L.cell, py + L.cell, L.cell, i * 4 + 3);
    }
  }
}

function drawGate(ctx, lv, L, open, t) {
  const { x, y } = cellCenter(L, lv.cols, lv.gate);
  const s = L.cell;
  // stone arch
  ctx.fillStyle = '#39406a';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.34, y + s * 0.38);
  ctx.lineTo(x - s * 0.34, y - s * 0.1);
  ctx.quadraticCurveTo(x, y - s * 0.52, x + s * 0.34, y - s * 0.1);
  ctx.lineTo(x + s * 0.34, y + s * 0.38);
  ctx.closePath(); ctx.fill();
  // doorway
  const grad = ctx.createRadialGradient(x, y, 2, x, y, s * 0.42);
  if (open) {
    const pulse = 0.75 + Math.sin(t * 3) * 0.25;
    grad.addColorStop(0, `rgba(190,255,235,${pulse})`);
    grad.addColorStop(0.55, 'rgba(87,230,201,0.85)');
    grad.addColorStop(1, 'rgba(20,90,80,0.9)');
  } else {
    grad.addColorStop(0, '#232842');
    grad.addColorStop(1, '#101426');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.24, y + s * 0.38);
  ctx.lineTo(x - s * 0.24, y - s * 0.08);
  ctx.quadraticCurveTo(x, y - s * 0.4, x + s * 0.24, y - s * 0.08);
  ctx.lineTo(x + s * 0.24, y + s * 0.38);
  ctx.closePath(); ctx.fill();
  if (!open) {
    ctx.strokeStyle = 'rgba(190,200,230,0.55)';
    ctx.lineWidth = Math.max(2, s * 0.05);
    for (const f of [-0.14, 0, 0.14]) {
      ctx.beginPath();
      ctx.moveTo(x + s * f, y - s * 0.3 + Math.abs(f) * s * 0.5);
      ctx.lineTo(x + s * f, y + s * 0.38);
      ctx.stroke();
    }
    // padlock
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(x - s * 0.09, y + s * 0.02, s * 0.18, s * 0.15);
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = Math.max(2, s * 0.045);
    ctx.beginPath(); ctx.arc(x, y + s * 0.02, s * 0.07, Math.PI, 0); ctx.stroke();
  }
}

function drawCrystal(ctx, x, y, s, t, seed) {
  const bob = Math.sin(t * 2.4 + seed) * s * 0.05;
  const r = s * 0.21;
  const glow = ctx.createRadialGradient(x, y + bob, 1, x, y + bob, s * 0.55);
  glow.addColorStop(0, 'rgba(87,230,201,0.5)');
  glow.addColorStop(1, 'rgba(87,230,201,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y + bob, s * 0.55, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(Math.sin(t * 1.6 + seed) * 0.18);
  ctx.fillStyle = '#57e6c9';
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.35); ctx.lineTo(r * 0.72, 0); ctx.lineTo(0, r * 1.35); ctx.lineTo(-r * 0.72, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.35); ctx.lineTo(r * 0.72, 0); ctx.lineTo(0, 0);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawCoin(ctx, x, y, s, t, seed) {
  const bob = Math.sin(t * 3 + seed * 1.7) * s * 0.04;
  const squash = 0.35 + Math.abs(Math.sin(t * 2.2 + seed)) * 0.65;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(squash, 1);
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath(); ctx.arc(0, 0, s * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#b9822e';
  ctx.lineWidth = Math.max(1.5, s * 0.035);
  ctx.beginPath(); ctx.arc(0, 0, s * 0.105, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawThorns(ctx, x, y, s, seed) {
  ctx.fillStyle = '#5b2a3d';
  for (let k = 0; k < 5; k++) {
    const h = hash(seed * 7 + k);
    const bx = x + (h - 0.5) * s * 0.62;
    const by = y + s * 0.3 - hash(seed * 7 + k + 20) * s * 0.18;
    const tall = s * (0.3 + h * 0.28);
    ctx.beginPath();
    ctx.moveTo(bx - s * 0.07, by);
    ctx.lineTo(bx + (h - 0.5) * s * 0.16, by - tall);
    ctx.lineTo(bx + s * 0.07, by);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,122,144,0.8)';
  for (let k = 0; k < 3; k++) {
    const h = hash(seed * 11 + k);
    ctx.beginPath();
    ctx.arc(x + (h - 0.5) * s * 0.5, y + s * 0.16 - h * s * 0.2, s * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWisp(ctx, x, y, s, t, seed) {
  const bob = Math.sin(t * 3.1 + seed * 2.3) * s * 0.07;
  const glow = ctx.createRadialGradient(x, y + bob, 1, x, y + bob, s * 0.62);
  glow.addColorStop(0, 'rgba(150,200,255,0.55)');
  glow.addColorStop(1, 'rgba(150,200,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y + bob, s * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(x, y + bob);
  const flick = Math.sin(t * 9 + seed * 5) * s * 0.03;
  ctx.fillStyle = 'rgba(205,232,255,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.34 + flick);
  ctx.quadraticCurveTo(s * 0.24, -s * 0.08, s * 0.17, s * 0.16);
  ctx.quadraticCurveTo(s * 0.08, s * 0.3, 0, s * 0.2);
  ctx.quadraticCurveTo(-s * 0.08, s * 0.32, -s * 0.17, s * 0.16);
  ctx.quadraticCurveTo(-s * 0.24, -s * 0.08, 0, -s * 0.34 + flick);
  ctx.fill();
  ctx.fillStyle = '#1b2a4a';
  ctx.beginPath(); ctx.arc(-s * 0.07, -s * 0.05, s * 0.035, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(s * 0.07, -s * 0.05, s * 0.035, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, p, s, t) {
  const bob = p.moving ? Math.abs(Math.sin(t * 11)) * s * 0.045 : Math.sin(t * 2) * s * 0.015;
  const blink = p.invuln > 0 && Math.floor(t * 12) % 2 === 0;
  ctx.save();
  ctx.translate(p.px, p.py - bob);
  if (blink) ctx.globalAlpha = 0.35;
  const face = p.facing; // -1 left, 1 right
  // cloak
  ctx.fillStyle = '#7a4a8c';
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.36);
  ctx.quadraticCurveTo(s * 0.3, -s * 0.3, s * 0.27, s * 0.34);
  ctx.quadraticCurveTo(0, s * 0.44, -s * 0.27, s * 0.34);
  ctx.quadraticCurveTo(-s * 0.3, -s * 0.3, 0, -s * 0.36);
  ctx.fill();
  ctx.fillStyle = '#9668ab';
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.36);
  ctx.quadraticCurveTo(s * 0.3, -s * 0.3, s * 0.27, s * 0.34);
  ctx.quadraticCurveTo(s * 0.05, s * 0.4, 0, s * 0.1);
  ctx.closePath(); ctx.fill();
  // hood + face shadow
  ctx.fillStyle = '#5d376e';
  ctx.beginPath(); ctx.arc(0, -s * 0.22, s * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#241a30';
  ctx.beginPath(); ctx.arc(face * s * 0.04, -s * 0.2, s * 0.135, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath(); ctx.arc(face * s * 0.08, -s * 0.22, s * 0.02, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(face * s * 0.005, -s * 0.22, s * 0.02, 0, Math.PI * 2); ctx.fill();
  // lantern on a little arm, swinging as she walks
  const swing = p.moving ? Math.sin(t * 11) * 0.16 : Math.sin(t * 2) * 0.05;
  const lx = face * s * 0.38, ly = s * 0.02 + Math.abs(swing) * s * 0.1;
  ctx.strokeStyle = '#4a2c58';
  ctx.lineWidth = Math.max(2.5, s * 0.07);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(face * s * 0.16, -s * 0.02); ctx.lineTo(lx, ly - s * 0.14); ctx.stroke();
  ctx.save();
  ctx.translate(lx, ly);
  ctx.rotate(swing * face);
  ctx.fillStyle = '#2e2a3a';
  ctx.fillRect(-s * 0.09, -s * 0.16, s * 0.18, s * 0.05);
  const flame = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 0.16);
  flame.addColorStop(0, '#fff6d8');
  flame.addColorStop(0.5, '#ffd76a');
  flame.addColorStop(1, 'rgba(255,150,40,0.15)');
  ctx.fillStyle = flame;
  ctx.fillRect(-s * 0.075, -s * 0.11, s * 0.15, s * 0.2);
  ctx.strokeStyle = '#2e2a3a';
  ctx.lineWidth = Math.max(1.5, s * 0.03);
  ctx.strokeRect(-s * 0.075, -s * 0.11, s * 0.15, s * 0.2);
  ctx.restore();
  ctx.restore();
  return { lx: p.px + face * s * 0.38, ly: p.py - bob + s * 0.02 };
}

function drawFog(ctx, lv, L, light, radius, phase) {
  const f = fog.getContext('2d');
  f.globalCompositeOperation = 'source-over';
  f.clearRect(0, 0, VIEW_W, VIEW_H);
  // On menu/end screens the fog lifts a little so the maze shows behind
  // the panel; during play it stays deep night.
  const depth = phase === 'play' || phase === 'paused' ? 0.94 : 0.8;
  f.fillStyle = `rgba(4,6,16,${depth})`;
  f.fillRect(0, 0, VIEW_W, VIEW_H);
  // explored memory: dim windows
  f.globalCompositeOperation = 'destination-out';
  f.fillStyle = 'rgba(0,0,0,0.46)';
  for (const i of lv.explored) {
    f.fillRect(L.ox + cellX(lv.cols, i) * L.cell, L.oy + cellY(lv.cols, i) * L.cell, L.cell, L.cell);
  }
  // lantern light
  const grad = f.createRadialGradient(light.lx, light.ly, radius * 0.12, light.lx, light.ly, radius);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.92)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  f.fillStyle = grad;
  f.beginPath(); f.arc(light.lx, light.ly, radius, 0, Math.PI * 2); f.fill();
  // a slight blur feathers the explored-memory edges into the dark
  ctx.save();
  ctx.filter = 'blur(5px)';
  ctx.drawImage(fog, -6, -6, VIEW_W + 12, VIEW_H + 12);
  ctx.restore();
  // warm tint inside the light
  const warm = ctx.createRadialGradient(light.lx, light.ly, 4, light.lx, light.ly, radius);
  warm.addColorStop(0, 'rgba(255,190,90,0.20)');
  warm.addColorStop(0.6, 'rgba(255,160,70,0.07)');
  warm.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = warm;
  ctx.beginPath(); ctx.arc(light.lx, light.ly, radius, 0, Math.PI * 2); ctx.fill();
}

function drawFireflies(ctx, t, light, radius) {
  for (let k = 0; k < 26; k++) {
    const h1 = hash(k * 13 + 5), h2 = hash(k * 13 + 9);
    const x = (h1 * VIEW_W + Math.sin(t * 0.24 + k * 1.7) * 26 + VIEW_W) % VIEW_W;
    const y = (h2 * VIEW_H + Math.cos(t * 0.19 + k * 2.3) * 20 + VIEW_H) % VIEW_H;
    const dx = x - light.lx, dy = y - light.ly;
    const d = Math.sqrt(dx * dx + dy * dy);
    const near = Math.max(0, 1 - d / (radius * 1.5));
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.4 + k * 2.9));
    ctx.fillStyle = `rgba(255,230,150,${(0.12 + near * 0.55) * twinkle})`;
    ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawScene(ctx, st, t) {
  const lv = st.level;
  const L = layout(lv.cols, lv.rows);
  st.layout = L;
  // backdrop
  const bg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 80, VIEW_W / 2, VIEW_H / 2, 720);
  bg.addColorStop(0, '#141a30');
  bg.addColorStop(1, '#080b16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // maze slab shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(L.ox - 12, L.oy - 8, L.w + 24, L.h + 26, 14);
  ctx.fill();

  ctx.save();
  if (st.shake > 0) {
    const m = st.shake * 7;
    ctx.translate((hash(Math.floor(t * 60)) - 0.5) * m, (hash(Math.floor(t * 60) + 40) - 0.5) * m);
  }
  drawFloor(ctx, lv, L);
  // start marker
  const sc = cellCenter(L, lv.cols, lv.start);
  ctx.strokeStyle = 'rgba(242,193,78,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(sc.x, sc.y, L.cell * 0.3, 0, Math.PI * 2); ctx.stroke();

  for (const i of lv.thorns) {
    const c = cellCenter(L, lv.cols, i);
    drawThorns(ctx, c.x, c.y, L.cell, i);
  }
  for (const i of st.coinsLeft) {
    const c = cellCenter(L, lv.cols, i);
    drawCoin(ctx, c.x, c.y, L.cell, t, i);
  }
  drawGate(ctx, lv, L, st.gateOpen, t);
  for (const i of st.crystalsLeft) {
    const c = cellCenter(L, lv.cols, i);
    drawCrystal(ctx, c.x, c.y, L.cell, t, i);
  }
  drawWalls(ctx, lv, L);
  st.wisps.forEach((w, k) => drawWisp(ctx, w.px, w.py, L.cell, t, k + 1));
  const light = drawPlayer(ctx, st.player, L.cell, t);

  // pickup sparkles
  for (const p of st.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color.replace('A', String(a.toFixed(3)));
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  const radius = L.cell * st.lightCells * (1 + Math.sin(t * 7.3) * 0.012 + Math.sin(t * 13.7) * 0.008);
  drawFog(ctx, lv, L, light, radius, st.phase);
  drawFireflies(ctx, t, light, radius);

  if (st.flash > 0) {
    ctx.fillStyle = `rgba(255,70,90,${(st.flash * 0.28).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  // vignette
  const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function panel(ctx, title, lines, accent) {
  ctx.fillStyle = 'rgba(5,7,15,0.58)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 620, h = 150 + lines.length * 34;
  const x = (VIEW_W - w) / 2, y = (VIEW_H - h) / 2;
  ctx.fillStyle = 'rgba(20,24,42,0.96)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  // shrink the title until it fits the panel
  let size = 52;
  ctx.font = `700 ${size}px Georgia, "Times New Roman", serif`;
  while (ctx.measureText(title).width > w - 64 && size > 26) {
    size -= 2;
    ctx.font = `700 ${size}px Georgia, "Times New Roman", serif`;
  }
  ctx.fillText(title, VIEW_W / 2, y + 78);
  ctx.fillStyle = '#f3e9d2';
  ctx.font = '20px "Segoe UI", system-ui, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 126 + i * 34));
}

export function drawOverlay(ctx, st, t) {
  if (st.phase === 'title') {
    panel(ctx, 'Lentera Labirin', [
      'Five night mazes. One lantern.',
      'Gather 3 crystals in each maze to unseal the gate,',
      'grab the coins, and keep your 3 hearts from',
      'the thorns and the wandering wisps.',
      '',
      'Arrow keys / WASD / click / swipe to move',
      'Press ENTER or tap to begin',
    ], '#f2c14e');
  } else if (st.phase === 'paused') {
    panel(ctx, 'Paused', ['The lantern waits.', '', 'Press P or ENTER to continue'], '#57e6c9');
  } else if (st.phase === 'clear') {
    panel(ctx, `Level ${st.levelIndex + 1} clear!`, [
      `Time ${st.lastClear.time}   ·   bonus +${st.lastClear.bonus}`,
      `Score ${st.score}`,
      '',
      'Press ENTER for the next maze',
    ], '#57e6c9');
  } else if (st.phase === 'over') {
    panel(ctx, 'The light went out', [
      `You reached level ${st.levelIndex + 1} of 5`,
      `Score ${st.score}   ·   coins ${st.coinsGot}   ·   time ${st.timeText}`,
      '',
      'Press ENTER to try again',
    ], '#ff7a90');
  } else if (st.phase === 'win') {
    panel(ctx, 'Dawn breaks — you win!', [
      'All five gates unsealed.',
      `Final score ${st.score}   ·   coins ${st.coinsGot}`,
      `Total time ${st.timeText}   ·   hearts left ${st.hearts}`,
      '',
      'Press ENTER to play again',
    ], '#f2c14e');
  } else if (st.banner && st.banner.until > t) {
    ctx.textAlign = 'center';
    ctx.font = '700 34px Georgia, serif';
    ctx.fillStyle = 'rgba(5,7,15,0.55)';
    const w = ctx.measureText(st.banner.text).width + 56;
    ctx.beginPath(); ctx.roundRect((VIEW_W - w) / 2, 26, w, 56, 14); ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(st.banner.text, VIEW_W / 2, 64);
  }
}

export function drawMinimap(canvas, st, t) {
  const ctx = canvas.getContext('2d');
  const lv = st.level;
  const cw = canvas.width / lv.cols, ch = canvas.height / lv.rows;
  ctx.fillStyle = '#0a0d18';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const i of lv.explored) {
    const x = cellX(lv.cols, i) * cw, y = cellY(lv.cols, i) * ch;
    ctx.fillStyle = '#2a3358';
    ctx.fillRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    // wall hints on explored cells
    ctx.strokeStyle = 'rgba(120,135,190,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (lv.walls[i] & DIR.up.wall) { ctx.moveTo(x, y); ctx.lineTo(x + cw, y); }
    if (lv.walls[i] & DIR.left.wall) { ctx.moveTo(x, y); ctx.lineTo(x, y + ch); }
    if (lv.walls[i] & DIR.right.wall) { ctx.moveTo(x + cw, y); ctx.lineTo(x + cw, y + ch); }
    if (lv.walls[i] & DIR.down.wall) { ctx.moveTo(x, y + ch); ctx.lineTo(x + cw, y + ch); }
    ctx.stroke();
  }
  const dot = (i, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc((cellX(lv.cols, i) + 0.5) * cw, (cellY(lv.cols, i) + 0.5) * ch, r, 0, Math.PI * 2);
    ctx.fill();
  };
  dot(lv.start, 'rgba(242,193,78,0.75)', 2.6);
  for (const i of st.crystalsLeft) if (lv.explored.has(i)) dot(i, '#57e6c9', 3.2);
  if (lv.explored.has(lv.gate) || st.gateOpen) {
    dot(lv.gate, st.gateOpen ? '#8ff5dd' : '#ff7a90', 3.6 + Math.sin(t * 4) * 0.8);
  }
  // player: warm pulsing dot with halo
  const L = st.layout;
  if (L) {
    const px = ((st.player.px - L.ox) / L.cell) * cw;
    const py = ((st.player.py - L.oy) / L.cell) * ch;
    ctx.fillStyle = 'rgba(255,205,100,0.3)';
    ctx.beginPath(); ctx.arc(px, py, 7 + Math.sin(t * 4) * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath(); ctx.arc(px, py, 3.4, 0, Math.PI * 2); ctx.fill();
  }
}
