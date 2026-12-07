// Staged screenshot scenes. Each one plays through the real rules — a real
// world stepped to the state shown — then paints it twice and sets
// window.__shotReady so the screenshot script knows the scene has settled.
// Scenes: kickoff (cover), shot (a rising shot on goal), goal (celebration),
// fulltime (the result screen).

import { PHASE_FULL_TIME, PHASE_GOAL, PHASE_PLAY } from './world.js';
import { SCREEN_FULL_TIME, SCREEN_GOAL, SCREEN_PLAY } from './render.js';
import { STEP } from './config.js';

/** Step the world forward by whole fixed steps. */
function advance(world, seconds, control = {}) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) world.step(STEP, control);
}

export function stageShot(name, world) {
  const s = world.state;
  if (name === 'kickoff') {
    // Fresh kickoff: both teams set, scoreboard 0-0, clock 00:00.
    world.reset();
    advance(world, 0.4, {});
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'shot') {
    // The Foxes' striker, ball at his feet near the box: shoot at once so the
    // staged frame catches the ball rising toward goal.
    world.reset();
    const carrier = world.controlledPlayer();
    carrier.x = 880;
    carrier.y = 360;
    s.ball.x = carrier.x + 26;
    s.ball.y = carrier.y;
    s.clock = 41;
    advance(world, STEP, {}); // first step turns kickoff into play
    world.shootBall('home', 0.85, { x: 1180, y: 330 });
    advance(world, 0.12, {});
    return { screen: SCREEN_PLAY, best: 0, charge: 0 };
  }
  if (name === 'goal') {
    // A goal has just gone in: celebration banner, crowd jumping, 1-0.
    world.reset();
    const carrier = world.controlledPlayer();
    carrier.x = 1010;
    carrier.y = 360;
    s.ball.x = carrier.x + 26;
    s.ball.y = carrier.y;
    s.clock = 58;
    advance(world, STEP, {}); // first step turns kickoff into play
    world.shootBall('home', 0.9, { x: 1180, y: 335 });
    // Step until the goal lands (or 1.2 s, whichever first).
    for (let i = 0; i < 72; i++) {
      world.step(STEP, {});
      if (s.phase === PHASE_GOAL) break;
    }
    if (s.phase !== PHASE_GOAL) {
      // Fallback: place the ball over the line by hand through the rules.
      s.ball.x = 1192;
      s.ball.y = 350;
      s.ball.z = 4;
      s.ball.vx = 260;
      world.step(STEP, {});
    }
    return { screen: SCREEN_GOAL, best: 0 };
  }
  if (name === 'fulltime') {
    // A finished 2-1 match: the result screen with stats.
    world.reset();
    s.score = { home: 2, away: 1 };
    s.stats.shots = { home: 9, away: 6 };
    s.stats.passes = { home: 24, away: 19 };
    s.stats.tackles = { home: 7, away: 5 };
    s.clock = 120;
    s.phase = PHASE_FULL_TIME;
    return { screen: SCREEN_FULL_TIME, best: 0 };
  }
  // Unknown scene: the plain kickoff.
  world.reset();
  return { screen: SCREEN_PLAY, best: 0 };
}

// Re-exported so main.js can compare phases without importing world.js twice.
export { PHASE_PLAY, PHASE_GOAL, PHASE_FULL_TIME };
