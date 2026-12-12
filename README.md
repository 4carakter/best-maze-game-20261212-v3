# Lentera Labirin

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/4carakter/best-maze-game-20261212-v3/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/4carakter/best-maze-game-20261212-v3/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A lantern-lit maze game for the browser. Five night mazes, one lantern:
gather the **3 crystals** hidden in each maze to unseal the gate, grab the
coins, and keep your 3 hearts away from the thorns and the wandering wisps.
The fog only lifts where your light has been, and the map in the sidebar
fills in as you explore.

## Play

Open `game/index.html` in a desktop browser — no build step, no network.
Or serve it:

```
node serve.ts        # http://localhost:8080
```

- **Arrow keys / WASD** move (hold to keep walking), **click** steers,
  **swipe** or the on-screen **D-pad** works on touch screens
- **P** pause · **M** mute · **R** restart · **Enter** start / next level

Scoring: coin 50, crystal 300, level clear 1000 plus a time bonus for
beating par, and 250 per heart left when you finish the fifth maze.
Thorns never sit on the shortest path to the gate — a careful run can
finish untouched, but the shortcuts bite. Wisps wander until you come
within five cells, then they hunt.

Every maze is generated from a seed (`?seed=123` in the URL reproduces a
run), always solvable, with crystals spread across distance bands, coins
in dead ends, and loops knocked through walls so a wisp can be dodged.

## Layout

- `game/` — the playable static site (`index.html` + ES modules in `src/`)
  - `src/maze.js` — generation (recursive backtracker + loops) and BFS placement
  - `src/main.js` — game state, movement, wisp AI, input, screenshot staging
  - `src/render.js` — canvas rendering: fog of war, lantern light, minimap
  - `src/audio.js` — WebAudio synth sound effects, no audio files
  - `src/random.js` — seeded PRNG
- `main.ts` — entry program: copies `game/` + `screenshots/` to the output
  and writes `dossier.json` with the vendored make.fun library
- `vendor/makefun-game.ts` — vendored from the competition kit, unchanged
- `screenshots/` — renders of the game itself (`?shot=start|play|map|end`)

MIT licensed. Built for the make.fun Best Maze Game competition.
