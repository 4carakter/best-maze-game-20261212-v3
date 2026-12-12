// Maze generation and placement for Lentera Labirin.
//
// The maze is a grid of cells; each cell stores a wall bitmask
// (N=1, E=2, S=4, W=8). A recursive backtracker carves a perfect maze
// (exactly one path between any two cells), then a few extra walls are
// knocked down to make loops, so a wisp can be dodged instead of cornering
// the player in a dead end.
//
// Placement is BFS-driven from the start cell:
//   - the gate (exit) sits on a farthest reachable cell,
//   - the 3 crystals sit in different distance bands, spread apart,
//   - coins favour dead ends and far cells,
//   - thorns never sit on the shortest start->gate path, so a careful
//     player can always finish untouched; they guard the shortcuts.

import { randInt, shuffle } from './random.js';

export const DIR = {
  up:    { dx: 0, dy: -1, wall: 1, opp: 4 },
  right: { dx: 1, dy: 0,  wall: 2, opp: 8 },
  down:  { dx: 0, dy: 1,  wall: 4, opp: 1 },
  left:  { dx: -1, dy: 0, wall: 8, opp: 2 },
};
export const DIR_NAMES = Object.keys(DIR);

export function idx(cols, x, y) { return y * cols + x; }
export function cellX(cols, i) { return i % cols; }
export function cellY(cols, i) { return Math.floor(i / cols); }

export function generateMaze(rng, cols, rows, loopChance) {
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const stack = [0];
  visited[0] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const cx = cellX(cols, cur), cy = cellY(cols, cur);
    const options = [];
    for (const name of DIR_NAMES) {
      const d = DIR[name];
      const nx = cx + d.dx, ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const ni = idx(cols, nx, ny);
      if (!visited[ni]) options.push([name, ni]);
    }
    if (!options.length) { stack.pop(); continue; }
    const [name, ni] = options[randInt(rng, options.length)];
    walls[cur] &= ~DIR[name].wall;
    walls[ni] &= ~DIR[name].opp;
    visited[ni] = 1;
    stack.push(ni);
  }
  // Knock down a few extra interior walls to create loops.
  const extra = Math.floor(cols * rows * loopChance);
  for (let k = 0; k < extra; k++) {
    const x = randInt(rng, cols), y = randInt(rng, rows);
    const name = DIR_NAMES[randInt(rng, 4)];
    const d = DIR[name];
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    walls[idx(cols, x, y)] &= ~d.wall;
    walls[idx(cols, nx, ny)] &= ~d.opp;
  }
  return walls;
}

export function neighbors(walls, cols, rows, i) {
  const x = cellX(cols, i), y = cellY(cols, i);
  const out = [];
  for (const name of DIR_NAMES) {
    const d = DIR[name];
    if (walls[i] & d.wall) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    out.push({ name, cell: idx(cols, nx, ny) });
  }
  return out;
}

// Breadth-first distances + parents from `start`. dist[i] = -1 if unreachable.
export function bfs(walls, cols, rows, start) {
  const dist = new Int32Array(cols * rows).fill(-1);
  const parent = new Int32Array(cols * rows).fill(-1);
  const queue = [start];
  dist[start] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const { cell } of neighbors(walls, cols, rows, cur)) {
      if (dist[cell] !== -1) continue;
      dist[cell] = dist[cur] + 1;
      parent[cell] = cur;
      queue.push(cell);
    }
  }
  return { dist, parent };
}

export function pathTo(parent, goal) {
  const path = [];
  for (let cur = goal; cur !== -1; cur = parent[cur]) path.push(cur);
  return path.reverse();
}

function degree(walls, i) {
  let n = 0;
  for (const name of DIR_NAMES) if (!(walls[i] & DIR[name].wall)) n++;
  return n;
}

// Build one level: maze + gate + crystals + coins + thorns + wisp spawns.
export function buildLevel(rng, spec) {
  const { cols, rows } = spec;
  const walls = generateMaze(rng, cols, rows, spec.loopChance);
  const start = idx(cols, 0, rows - 1); // bottom-left corner
  const { dist, parent } = bfs(walls, cols, rows, start);

  // Gate: a farthest cell, preferring the top-right region on ties.
  let gate = start, bestScore = -1;
  for (let i = 0; i < cols * rows; i++) {
    if (dist[i] < 0) continue;
    const score = dist[i] * 4 + cellX(cols, i) - cellY(cols, i);
    if (score > bestScore) { bestScore = score; gate = i; }
  }
  const solution = pathTo(parent, gate);
  const onSolution = new Set(solution);
  const maxDist = dist[gate];

  const taken = new Set([start, gate]);

  // Crystals: one per distance band, each as far from the others as we can
  // manage with a handful of tries, never on the start's doorstep.
  const crystals = [];
  const bands = [[0.3, 0.55], [0.55, 0.8], [0.75, 1.01]];
  for (const [lo, hi] of bands) {
    let chosen = -1, chosenSpread = -1;
    for (let tries = 0; tries < 60; tries++) {
      const i = randInt(rng, cols * rows);
      if (taken.has(i) || dist[i] < maxDist * lo || dist[i] > maxDist * hi) continue;
      let spread = Infinity;
      for (const c of crystals) {
        const dx = cellX(cols, i) - cellX(cols, c);
        const dy = cellY(cols, i) - cellY(cols, c);
        spread = Math.min(spread, dx * dx + dy * dy);
      }
      if (spread > chosenSpread) { chosenSpread = spread; chosen = i; }
    }
    if (chosen === -1) { // fallback: farthest free cell
      for (let i = 0; i < cols * rows; i++) {
        if (!taken.has(i) && dist[i] > 2 && (chosen === -1 || dist[i] > dist[chosen])) chosen = i;
      }
    }
    crystals.push(chosen);
    taken.add(chosen);
  }

  // Coins: dead ends first, then far cells, shuffled within each class.
  const deadEnds = [], farCells = [];
  for (let i = 0; i < cols * rows; i++) {
    if (taken.has(i) || dist[i] < 3) continue;
    if (degree(walls, i) === 1) deadEnds.push(i);
    else if (dist[i] > maxDist * 0.45) farCells.push(i);
  }
  shuffle(rng, deadEnds);
  shuffle(rng, farCells);
  const coins = new Set([...deadEnds, ...farCells].slice(0, spec.coins));
  for (const c of coins) taken.add(c);

  // Thorns: off the solution path, away from the start, not on pickups.
  const thornPool = [];
  for (let i = 0; i < cols * rows; i++) {
    if (taken.has(i) || onSolution.has(i) || dist[i] < 4) continue;
    thornPool.push(i);
  }
  shuffle(rng, thornPool);
  const thorns = new Set(thornPool.slice(0, spec.thorns));
  for (const t of thorns) taken.add(t);

  // Wisp spawns: far from the start so the opening seconds are safe.
  const wispPool = [];
  for (let i = 0; i < cols * rows; i++) {
    if (i !== start && dist[i] > maxDist * 0.5) wispPool.push(i);
  }
  shuffle(rng, wispPool);
  const wisps = wispPool.slice(0, spec.wisps);

  return { cols, rows, walls, start, gate, crystals, coins, thorns, wisps, solution, dist, maxDist };
}
