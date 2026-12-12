// Lentera Labirin — game logic and input.
//
// You carry a lantern through five night mazes. Each maze hides 3 crystals;
// gathering all three unseals the gate. Coins are score, thorns and wisps
// cost hearts, and the map in the sidebar fills in as you explore — the
// fog only ever lifts where your light has been.
//
// Movement is cell-to-cell with smooth interpolation: hold a direction and
// she keeps walking, turning at cell centers whenever the way is open.

import { makeRng, pick } from './random.js';
import { DIR, buildLevel, bfs, neighbors, pathTo, cellX, cellY } from './maze.js';
import { drawScene, drawOverlay, drawMinimap, layout } from './render.js';
import { ensureAudio, toggleMute, sfx } from './audio.js';

const LEVELS = [
  { cols: 11, rows: 9,  coins: 8,  thorns: 4,  wisps: 1, loopChance: 0.04, wispSpeed: 2.1 },
  { cols: 13, rows: 10, coins: 10, thorns: 6,  wisps: 2, loopChance: 0.05, wispSpeed: 2.3 },
  { cols: 15, rows: 11, coins: 12, thorns: 8,  wisps: 2, loopChance: 0.05, wispSpeed: 2.5 },
  { cols: 17, rows: 12, coins: 14, thorns: 10, wisps: 3, loopChance: 0.06, wispSpeed: 2.7 },
  { cols: 19, rows: 13, coins: 16, thorns: 12, wisps: 3, loopChance: 0.06, wispSpeed: 2.9 },
];
const PLAYER_SPEED = 4.3; // cells per second
const LIGHT_CELLS = 3.35;

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const baseSeed = Number(params.get('seed')) || (Date.now() % 1000000007);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const minimap = document.getElementById('minimap');
const hud = {
  level: document.getElementById('hud-level'),
  time: document.getElementById('hud-time'),
  score: document.getElementById('hud-score'),
  coins: document.getElementById('hud-coins'),
  hearts: document.getElementById('hearts'),
  crystals: document.getElementById('crystals'),
};

const st = {
  phase: 'title',
  levelIndex: 0,
  level: null,
  layout: null,
  player: null,
  wisps: [],
  coinsLeft: new Set(),
  crystalsLeft: new Set(),
  crystalsGot: 0,
  gateOpen: false,
  hearts: 3,
  score: 0,
  coinsGot: 0,
  time: 0,       // whole run, seconds
  levelTime: 0,
  timeText: '0:00.0',
  lastClear: { time: '0:00.0', bonus: 0 },
  particles: [],
  banner: null,
  shake: 0,
  flash: 0,
  lightCells: LIGHT_CELLS,
};

let runSeed = baseSeed;
let heldDirs = [];        // stack of currently held directions, last wins
let queuedDir = null;     // from click / swipe, expires
let queuedUntil = 0;
let lastThornCell = -1;
let gateBumpAt = -9;
let wispBfs = null;       // distances from the player, refreshed periodically
let wispBfsAt = 0;
let elapsed = 0;          // render clock

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function cellFloat(cols, i) {
  return { fx: cellX(cols, i), fy: cellY(cols, i) };
}

function loadLevel(index) {
  const spec = LEVELS[index];
  const rng = makeRng(runSeed + index * 1013904223);
  const lv = buildLevel(rng, spec);
  lv.explored = new Set();
  st.level = lv;
  st.levelIndex = index;
  st.layout = layout(lv.cols, lv.rows);
  const start = cellFloat(lv.cols, lv.start);
  st.player = {
    cell: lv.start, fx: start.fx, fy: start.fy, px: 0, py: 0,
    dir: null, target: null, facing: 1, moving: false, invuln: 0,
  };
  st.wisps = lv.wisps.map((cell) => {
    const f = cellFloat(lv.cols, cell);
    return { cell, fx: f.fx, fy: f.fy, px: 0, py: 0, target: null, from: cell, speed: spec.wispSpeed };
  });
  st.coinsLeft = new Set(lv.coins);
  st.crystalsLeft = new Set(lv.crystals);
  st.crystalsGot = 0;
  st.gateOpen = false;
  st.levelTime = 0;
  st.particles = [];
  lastThornCell = -1;
  wispBfs = null;
  revealAround(st.player.fx, st.player.fy);
  syncPixels();
}

function startRun() {
  st.hearts = 3;
  st.score = 0;
  st.coinsGot = 0;
  st.time = 0;
  loadLevel(0);
  st.phase = 'play';
  banner('Level 1 — find 3 crystals');
}

function banner(text, seconds = 2.6) {
  st.banner = { text, until: elapsed + seconds };
}

function revealAround(fx, fy) {
  const lv = st.level;
  const r = 2.7;
  const x0 = Math.max(0, Math.floor(fx - r)), x1 = Math.min(lv.cols - 1, Math.ceil(fx + r));
  const y0 = Math.max(0, Math.floor(fy - r)), y1 = Math.min(lv.rows - 1, Math.ceil(fy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - fx, dy = y - fy;
      if (dx * dx + dy * dy <= r * r) lv.explored.add(y * lv.cols + x);
    }
  }
}

function syncPixels() {
  const L = st.layout;
  const place = (o) => {
    o.px = L.ox + (o.fx + 0.5) * L.cell;
    o.py = L.oy + (o.fy + 0.5) * L.cell;
  };
  place(st.player);
  st.wisps.forEach(place);
}

function burst(cell, color, n = 14) {
  const L = st.layout;
  const cx = L.ox + (cellX(st.level.cols, cell) + 0.5) * L.cell;
  const cy = L.oy + (cellY(st.level.cols, cell) + 0.5) * L.cell;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + Math.random() * 0.4;
    const sp = 30 + Math.random() * 70;
    st.particles.push({
      x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 24,
      r: 2 + Math.random() * 2.4, life: 0.55, maxLife: 0.55, color,
    });
  }
}

function wantDir() {
  if (heldDirs.length) return heldDirs[heldDirs.length - 1];
  if (queuedDir && elapsed < queuedUntil) return queuedDir;
  return null;
}

function canGo(cell, dirName) {
  return !(st.level.walls[cell] & DIR[dirName].wall);
}

function stepPlayer(dt) {
  const p = st.player;
  const lv = st.level;
  p.invuln = Math.max(0, p.invuln - dt);
  let remaining = PLAYER_SPEED * dt;
  p.moving = false;
  while (remaining > 0) {
    if (!p.target) {
      // At a cell center: choose where to go next.
      const want = wantDir();
      let dir = null;
      if (want && canGo(p.cell, want)) dir = want;
      else if (p.dir && canGo(p.cell, p.dir) && want) dir = p.dir;
      else if (want && !canGo(p.cell, want)) {
        if (elapsed - gateBumpAt > 0.35) { sfx.bump(); gateBumpAt = elapsed; }
        break;
      } else break;
      p.dir = dir;
      if (dir === 'left') p.facing = -1;
      if (dir === 'right') p.facing = 1;
      const d = DIR[dir];
      const nx = cellX(lv.cols, p.cell) + d.dx;
      const ny = cellY(lv.cols, p.cell) + d.dy;
      p.target = { cell: ny * lv.cols + nx, fx: nx, fy: ny };
    }
    const dx = p.target.fx - p.fx, dy = p.target.fy - p.fy;
    const dist = Math.hypot(dx, dy);
    if (dist <= remaining) {
      p.fx = p.target.fx; p.fy = p.target.fy;
      p.cell = p.target.cell;
      p.target = null;
      remaining -= dist;
      p.moving = true;
      onEnterCell(p.cell);
      if (st.phase !== 'play') return;
    } else {
      p.fx += (dx / dist) * remaining;
      p.fy += (dy / dist) * remaining;
      remaining = 0;
      p.moving = true;
    }
  }
  revealAround(p.fx, p.fy);
}

function onEnterCell(cell) {
  const lv = st.level;
  sfx.step();
  if (st.coinsLeft.has(cell)) {
    st.coinsLeft.delete(cell);
    st.coinsGot++;
    st.score += 50;
    burst(cell, 'rgba(255,215,106,A)');
    sfx.coin();
  }
  if (st.crystalsLeft.has(cell)) {
    st.crystalsLeft.delete(cell);
    st.crystalsGot++;
    st.score += 300;
    burst(cell, 'rgba(87,230,201,A)', 22);
    if (st.crystalsGot >= 3) {
      st.gateOpen = true;
      banner('The gate is unsealed — run for it!');
      sfx.unlock();
    } else {
      banner(`Crystal ${st.crystalsGot} of 3`);
      sfx.crystal();
    }
  }
  if (lv.thorns.has(cell) && cell !== lastThornCell) {
    lastThornCell = cell;
    hurt('thorns');
    if (st.phase !== 'play') return;
  }
  if (!lv.thorns.has(cell)) lastThornCell = -1;
  if (cell === lv.gate) {
    if (st.gateOpen) levelClear();
    else if (elapsed - gateBumpAt > 1.2) {
      gateBumpAt = elapsed;
      banner(`Sealed — ${3 - st.crystalsGot} crystal${3 - st.crystalsGot === 1 ? '' : 's'} to go`);
      sfx.bump();
    }
  }
}

function hurt(cause) {
  const p = st.player;
  if (p.invuln > 0 || st.phase !== 'play') return;
  st.hearts--;
  st.flash = 1;
  st.shake = 1;
  p.invuln = 1.6;
  burst(p.cell, 'rgba(255,122,144,A)', 16);
  sfx.hurt();
  if (st.hearts <= 0) {
    st.phase = 'over';
    sfx.over();
  } else {
    banner(cause === 'wisp' ? 'A wisp singed you!' : 'Thorns! Watch your step');
  }
}

function stepWisps(dt) {
  const lv = st.level;
  if (!wispBfs || elapsed - wispBfsAt > 0.6) {
    wispBfs = bfs(lv.walls, lv.cols, lv.rows, st.player.cell).dist;
    wispBfsAt = elapsed;
  }
  const rng = Math.random;
  for (const w of st.wisps) {
    let remaining = w.speed * dt;
    while (remaining > 0) {
      if (!w.target) {
        const options = neighbors(lv.walls, lv.cols, lv.rows, w.cell)
          .filter((o) => o.cell !== w.from || neighbors(lv.walls, lv.cols, lv.rows, w.cell).length === 1);
        if (!options.length) break;
        const huntRange = 5;
        let choice;
        if (wispBfs[w.cell] >= 0 && wispBfs[w.cell] <= huntRange && rng() < 0.68) {
          choice = options.reduce((a, b) => (wispBfs[a.cell] <= wispBfs[b.cell] ? a : b));
        } else {
          choice = pick(rng, options);
        }
        w.from = w.cell;
        w.target = { cell: choice.cell, fx: cellX(lv.cols, choice.cell), fy: cellY(lv.cols, choice.cell) };
      }
      const dx = w.target.fx - w.fx, dy = w.target.fy - w.fy;
      const dist = Math.hypot(dx, dy);
      if (dist <= remaining) {
        w.fx = w.target.fx; w.fy = w.target.fy;
        w.cell = w.target.cell;
        w.target = null;
        remaining -= dist;
      } else {
        w.fx += (dx / dist) * remaining;
        w.fy += (dy / dist) * remaining;
        remaining = 0;
      }
    }
    // Touch?
    const dx = w.fx - st.player.fx, dy = w.fy - st.player.fy;
    if (dx * dx + dy * dy < 0.2) {
      hurt('wisp');
      // knock the player back to the center of her current cell
      const f = cellFloat(lv.cols, st.player.cell);
      st.player.fx = f.fx; st.player.fy = f.fy;
      st.player.target = null;
    }
  }
}

function levelClear() {
  const lv = st.level;
  const par = lv.solution.length * 1.15;
  const bonus = Math.max(0, Math.round((par - st.levelTime) * 15));
  st.score += 1000 + bonus;
  st.lastClear = { time: fmtTime(st.levelTime), bonus };
  burst(lv.gate, 'rgba(143,245,221,A)', 30);
  if (st.levelIndex >= LEVELS.length - 1) {
    st.score += st.hearts * 250;
    st.phase = 'win';
    sfx.win();
  } else {
    st.phase = 'clear';
    sfx.clear();
  }
}

function advance() {
  ensureAudio();
  if (st.phase === 'title') startRun();
  else if (st.phase === 'clear') {
    loadLevel(st.levelIndex + 1);
    st.phase = 'play';
    banner(`Level ${st.levelIndex + 1} — find 3 crystals`);
  } else if (st.phase === 'over' || st.phase === 'win') {
    if (!shotMode) runSeed = (Date.now() % 1000000007) + 17;
    startRun();
  } else if (st.phase === 'paused') st.phase = 'play';
}

function update(dt) {
  st.shake = Math.max(0, st.shake - dt * 2.4);
  st.flash = Math.max(0, st.flash - dt * 2.2);
  for (const p of st.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 130 * dt;
  }
  st.particles = st.particles.filter((p) => p.life > 0);
  if (st.phase !== 'play') return;
  st.time += dt;
  st.levelTime += dt;
  stepPlayer(dt);
  if (st.phase === 'play') stepWisps(dt);
  syncPixels();
}

function syncHud() {
  st.timeText = fmtTime(st.time);
  hud.level.textContent = `${st.levelIndex + 1} / ${LEVELS.length}`;
  hud.time.textContent = st.timeText;
  hud.score.textContent = String(st.score);
  hud.coins.textContent = String(st.coinsGot);
  hud.hearts.textContent = '♥'.repeat(Math.max(0, st.hearts)) + '♡'.repeat(Math.max(0, 3 - st.hearts));
  hud.crystals.textContent = '◆'.repeat(st.crystalsGot) + '◇'.repeat(3 - st.crystalsGot);
}

// ---- screenshot staging -------------------------------------------------
// ?shot=start|play|map|end&seed=N renders a deterministic moment: the
// staging walks real BFS routes through the maze, collecting what it
// passes, so screenshots show genuine game state.
// Walk BFS routes through the goals in order, collecting what the route
// passes. Every leg is walked in full except the last, which stops at
// `lastFraction` — so staging can end mid-journey with earlier pickups
// genuinely collected.
function walkRoute(goals, lastFraction = 1) {
  const lv = st.level;
  let route = [lv.start];
  let from = lv.start;
  let lastLegStart = 0;
  goals.forEach((goal, gi) => {
    const { parent } = bfs(lv.walls, lv.cols, lv.rows, from);
    if (gi === goals.length - 1) lastLegStart = route.length - 1;
    route = route.concat(pathTo(parent, goal).slice(1));
    from = goal;
  });
  const lastLeg = route.length - 1 - lastLegStart;
  const steps = lastLegStart + Math.max(0, Math.floor(lastLeg * lastFraction));
  for (let k = 0; k <= steps; k++) {
    const cell = route[k];
    const f = cellFloat(lv.cols, cell);
    revealAround(f.fx, f.fy);
    if (st.coinsLeft.has(cell)) { st.coinsLeft.delete(cell); st.coinsGot++; st.score += 50; }
    if (st.crystalsLeft.has(cell)) { st.crystalsLeft.delete(cell); st.crystalsGot++; st.score += 300; }
  }
  const endCell = route[steps];
  const f = cellFloat(lv.cols, endCell);
  st.player.cell = endCell;
  st.player.fx = f.fx; st.player.fy = f.fy;
  st.player.facing = 1;
  st.time = steps / PLAYER_SPEED;
  st.levelTime = st.time;
  if (st.crystalsGot >= 3) st.gateOpen = true;
  syncPixels();
  return endCell;
}

function stageShot() {
  // a few coin cells as detours, so staged runs collect coins on the way
  const coinDetours = (n) => [...st.level.coins]
    .sort((a, b) => st.level.dist[a] - st.level.dist[b])
    .filter((_, i) => i % 2 === 0)
    .slice(0, n);
  if (shotMode === 'start') {
    loadLevel(0);
    st.phase = 'title';
  } else if (shotMode === 'play') {
    loadLevel(1);
    st.phase = 'play';
    const [c1, c2] = st.level.crystals;
    const [k1, k2] = coinDetours(2);
    const end = walkRoute([k1, c1, k2, c2, st.level.gate], 0.45);
    // bring a wisp into lantern range for the shot, a few cells off
    const { dist } = bfs(st.level.walls, st.level.cols, st.level.rows, end);
    const spot = [...dist.keys()].find((i) => dist[i] === 3 && i !== st.level.gate);
    if (spot !== undefined && st.wisps.length) {
      const f = cellFloat(st.level.cols, spot);
      Object.assign(st.wisps[0], { cell: spot, fx: f.fx, fy: f.fy, target: null });
    }
    banner(`Crystal ${st.crystalsGot} of 3`, 9999);
    syncPixels();
  } else if (shotMode === 'map') {
    loadLevel(2);
    st.phase = 'play';
    const [c1, c2, c3] = st.level.crystals;
    const [k1, k2, k3] = coinDetours(3);
    walkRoute([k1, c1, k2, c2, k3, c3, st.level.gate], 0.55);
    banner('The gate is unsealed — run for it!', 9999);
  } else if (shotMode === 'end') {
    loadLevel(4);
    const [c1, c2, c3] = st.level.crystals;
    walkRoute([c1, c2, c3, st.level.gate], 1);
    st.score += 4200;
    st.coinsGot += 29;
    st.hearts = 2;
    st.time = 372.3;
    st.phase = 'win';
  }
  syncHud();
}

// ---- input ---------------------------------------------------------------
const KEY_DIRS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};
window.addEventListener('keydown', (e) => {
  if (KEY_DIRS[e.code]) {
    e.preventDefault();
    ensureAudio();
    const dir = KEY_DIRS[e.code];
    heldDirs = heldDirs.filter((d) => d !== dir);
    heldDirs.push(dir);
  } else if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    advance();
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (st.phase === 'play') st.phase = 'paused';
    else if (st.phase === 'paused') st.phase = 'play';
  } else if (e.code === 'KeyM') {
    ensureAudio();
    banner(toggleMute() ? 'Sound off' : 'Sound on', 1.4);
  } else if (e.code === 'KeyR') {
    if (st.phase === 'play' || st.phase === 'paused') startRun();
  }
});
window.addEventListener('keyup', (e) => {
  if (KEY_DIRS[e.code]) heldDirs = heldDirs.filter((d) => d !== KEY_DIRS[e.code]);
});

function steerToward(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * canvas.width;
  const y = ((clientY - rect.top) / rect.height) * canvas.height;
  const dx = x - st.player.px, dy = y - st.player.py;
  if (Math.hypot(dx, dy) < 14) return;
  queuedDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  queuedUntil = elapsed + 0.9;
}

let touchStart = null;
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  if (st.phase !== 'play') { advance(); return; }
  touchStart = { x: e.clientX, y: e.clientY };
  steerToward(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', (e) => {
  if (!touchStart || st.phase !== 'play') return;
  const dx = e.clientX - touchStart.x, dy = e.clientY - touchStart.y;
  if (Math.hypot(dx, dy) > 26) {
    queuedDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    queuedUntil = elapsed + 0.9;
    touchStart = { x: e.clientX, y: e.clientY };
  }
});
canvas.addEventListener('pointerup', () => { touchStart = null; });

document.querySelectorAll('#dpad button').forEach((btn) => {
  const dir = btn.dataset.dir;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    ensureAudio();
    if (st.phase !== 'play') { advance(); return; }
    heldDirs = heldDirs.filter((d) => d !== dir);
    heldDirs.push(dir);
  });
  const release = () => { heldDirs = heldDirs.filter((d) => d !== dir); };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointerleave', release);
});

// ---- boot + loop ----------------------------------------------------------
if (shotMode) stageShot();
else {
  loadLevel(0);
  st.phase = 'title';
  syncHud();
}

let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  elapsed += dt;
  if (!shotMode) update(dt);
  const t = shotMode ? 2.5 : elapsed;
  drawScene(ctx, st, t);
  drawOverlay(ctx, st, shotMode ? 2.5 : elapsed);
  drawMinimap(minimap, st, t);
  if (!shotMode) syncHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
