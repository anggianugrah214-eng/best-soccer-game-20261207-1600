[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/anggianugrah214-eng/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/anggianugrah214-eng/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

# Ember Cup

A 5-a-side soccer game under the lights: the **Cinder Foxes** (ember orange)
take on the **Northgate Rovers** (teal) in a two-minute match. You control the
highlighted Fox — dribble, pass, sprint, and shoot. Hold the shot button to
charge it and watch the ball rise over the keeper. The Rovers press, mark,
and shoot back, their keeper dives at shots, and the crowd jumps out of its
seats every time the net ripples.

## Story

The Ember Cup is a one-night cup under the floodlights. The Foxes have never
lifted it; the Rovers have held it for three years running. Two minutes on
the clock, five players a side, and the whole town watching from the stands.
Score more than the Rovers before the whistle, and the cup comes home to
Cinder.

## How to play

| Control | Action |
| --- | --- |
| WASD / arrow keys | Move the highlighted Fox |
| Shift | Sprint (drains stamina, shown under your player; it regenerates) |
| J or Space | Pass to the best teammate in your aim direction |
| K (hold, release) | Shoot toward goal — hold to charge power, the ball rises with it |
| Mouse click | Shoot at the clicked point |
| Tab | Switch to another Fox |
| Esc / P | Pause |
| H | Help screen |
| M | Mute |
| R | Play again after full time |
| Enter / click | Kick off |

The match lasts 2 minutes, counting up on the scoreboard. At full time the
result screen shows WIN, DRAW or LOSS with shots, passes and tackles.
`?quick=1` shortens a match to 20 seconds (for testing only).

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — no build step, no network, everything is
static files under `game/`.

## Files

- `game/index.html` — the page; loads `./src/main.js` and nothing else
- `game/src/main.js` — boot, the fixed-step loop, screens, shot charging
- `game/src/config.js` — tuning, palette, pitch layout, teams, formation
- `game/src/world.js` — state, ball physics, goals, clock, full time (no DOM)
- `game/src/ai.js` — teammate support runs, opponent pressing, goalkeepers
- `game/src/render.js` — pitch, players, ball, crowd, scoreboard, screens
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesised WebAudio sounds (kick, whistle, cheer, murmur)
- `game/src/commentary.js` — one-line match commentary for each event
- `game/src/random.js` — seeded RNG so matches replay from `?seed=N`
- `game/src/shots.js` — staged screenshot scenes played through the real rules
- `main.ts` — validates the entry, then hands `game/` + `screenshots/` in
- `serve.ts` — tiny static server for local play
- `shots.json` — the four screenshot scenes and their `?shot=` queries
- `take_shots.py` — takes the screenshots with Playwright (cached Chromium)
- `check_world.mjs` — headless logic checks (kickoff, goal, full time, pass)

## Screenshots

- `screenshots/1-kickoff.jpg` — cover: kickoff, both teams set, 0-0
- `screenshots/2-the-shot.jpg` — a charged shot rising toward goal
- `screenshots/3-goal.jpg` — goal celebration, crowd jumping, 1-0
- `screenshots/4-full-time.jpg` — full-time result screen, Foxes 2-1

## License

MIT — see [LICENSE](LICENSE).
