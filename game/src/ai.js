// The brains for everyone the human is not controlling: teammates hold their
// shape and offer support runs, opponents press the carrier and shoot in
// range, and goalkeepers track the ball's line and dive at shots.

import { CENTRE, GOAL_LINE_LEFT, GOAL_LINE_RIGHT, PITCH } from './config.js';
import { formationSpot } from './world.js';

const PRESS_RADIUS = 190; // opponents inside this of the ball hunt it
const SHOOT_RANGE = 430; // opponents shoot once this close to the goal
const SUPPORT_SHIFT = 0.16; // how far formation spots slide toward the ball

/** Decide every AI player's move direction for this frame (mutates ax/ay). */
export function decideMoves(world, dt) {
  const s = world.state;
  const ball = s.ball;
  s.players.forEach((p, i) => {
    if (i === s.controlled && p.team === 'home') return; // the human's player
    if (p.role === 'GK') { goalkeeperMove(world, p); return; }
    const hasBall = s.carrier === i;
    const myTeamHasBall = s.possession === p.team;
    if (hasBall) {
      attackerWithBall(world, p);
      return;
    }
    if (myTeamHasBall) {
      supportMove(world, p);
      return;
    }
    defenderMove(world, p);
  });
}

/** Where a player should stand: formation spot slid toward the ball. */
function anchorFor(world, p) {
  const s = world.state;
  const spot = formationSpot(p.team, p.index);
  const shift = (s.ball.x - CENTRE.x) / PITCH.width;
  const x = spot.x + shift * PITCH.width * SUPPORT_SHIFT * (p.team === 'home' ? 1 : -1) * (p.role === 'FW' ? 1.4 : 1);
  const y = spot.y + (s.ball.y - CENTRE.y) * 0.32;
  return { x, y };
}

function steer(p, tx, ty, sprint) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 6) { p.ax = 0; p.ay = 0; p.sprint = false; return; }
  p.ax = dx / d;
  p.ay = dy / d;
  p.sprint = !!sprint && d > 90 && p.stamina > 12;
}

/** A teammate without the ball: hold shape, drift toward open space. */
function supportMove(world, p) {
  const s = world.state;
  const anchor = anchorFor(world, p);
  // Forwards push up when their team has it; defenders stay home.
  const push = p.role === 'FW' ? 46 : 10;
  const dir = p.team === 'home' ? 1 : -1;
  steer(p, anchor.x + push * dir, anchor.y, false);
}

/** A defender: the nearest one presses, the rest mark and cover. */
function defenderMove(world, p) {
  const s = world.state;
  const ball = s.ball;
  const dBall = Math.hypot(p.x - ball.x, p.y - ball.y);
  // The closest outfielder to the ball presses it; everyone else marks.
  let closest = null;
  let closestD = Infinity;
  s.players.forEach((q) => {
    if (q.team !== p.team || q.role === 'GK') return;
    const d = Math.hypot(q.x - ball.x, q.y - ball.y);
    if (d < closestD) { closestD = d; closest = q; }
  });
  if (closest === p && dBall < PRESS_RADIUS * 1.6) {
    steer(p, ball.x, ball.y, true);
    return;
  }
  // Mark: stand goal-side of the nearest attacker, between them and the goal.
  const goalX = p.team === 'home' ? GOAL_LINE_LEFT : GOAL_LINE_RIGHT;
  const anchor = anchorFor(world, p);
  const attackers = s.players.filter((q) => q.team !== p.team && q.role !== 'GK');
  let mark = null;
  let markD = Infinity;
  for (const a of attackers) {
    const d = Math.hypot(a.x - anchor.x, a.y - anchor.y);
    if (d < markD) { markD = d; mark = a; }
  }
  if (mark && markD < 260) {
    const mx = mark.x + (goalX - mark.x) * 0.22;
    const my = mark.y + (CENTRE.y - mark.y) * 0.15;
    steer(p, mx, my, false);
  } else {
    steer(p, anchor.x, anchor.y, false);
  }
}

/** An AI carrier: dribble at goal, shoot in range, pass when crowded. */
function attackerWithBall(world, p) {
  const s = world.state;
  const goalX = p.team === 'home' ? GOAL_LINE_RIGHT : GOAL_LINE_LEFT;
  const goalD = Math.hypot(goalX - p.x, CENTRE.y - p.y);
  const nearestFoe = Math.min(...s.players
    .filter((q) => q.team !== p.team)
    .map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
  if (goalD < SHOOT_RANGE && nearestFoe > 46) {
    // Shoot: aim at the far corner, power by distance.
    const power = Math.max(0.35, Math.min(1, 1 - goalD / 700));
    world.shootBall(p.team, power, null);
    p.ax = 0; p.ay = 0;
    return;
  }
  if (nearestFoe < 52 && s.players.some((q) => q.team === p.team && q.role !== 'GK')) {
    // Crowded: lay it off to a teammate in space.
    const mates = s.players.filter((q) => q.team === p.team && q !== p && q.role !== 'GK');
    const open = mates
      .map((m) => ({ m, room: Math.min(...s.players.filter((q) => q.team !== p.team).map((q) => Math.hypot(q.x - m.x, q.y - m.y))) }))
      .sort((a, b) => b.room - a.room)[0];
    if (open && open.room > 110) {
      const dx = open.m.x - p.x;
      const dy = open.m.y - p.y;
      world.passBall(dx, dy);
      return;
    }
  }
  // Dribble toward goal, bending around the nearest defender.
  const foe = s.players
    .filter((q) => q.team !== p.team)
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
  let tx = goalX;
  let ty = CENTRE.y;
  if (foe && Math.hypot(foe.x - p.x, foe.y - p.y) < 120) {
    ty = CENTRE.y + (p.y > foe.y ? 130 : -130);
  }
  steer(p, tx, ty, goalD < 320);
}

/** A goalkeeper: hold the line, shuffle with the ball, dive at fast shots. */
function goalkeeperMove(world, p) {
  const s = world.state;
  const ball = s.ball;
  const ownX = p.team === 'home' ? GOAL_LINE_LEFT : GOAL_LINE_RIGHT;
  const dir = p.team === 'home' ? 1 : -1;
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  const ballComing = (dir === 1 && ball.vx < -160) || (dir === -1 && ball.vx > 160);
  const baseX = ownX + dir * 34;
  let targetY = CENTRE.y + (ball.y - CENTRE.y) * 0.55;
  targetY = Math.max(CENTRE.y - 78, Math.min(CENTRE.y + 78, targetY));
  if (ballComing && ballSpeed > 420 && Math.abs(ball.x - ownX) < 420) {
    // Dive: race the ball's line and stretch.
    targetY = ball.y + ball.vy * 0.12;
    p.dive = Math.max(p.dive, 0.35);
    steer(p, baseX, targetY, true);
    return;
  }
  // Step out a little when the ball is far up the pitch.
  const out = Math.abs(ball.x - ownX) > 620 ? 26 : 0;
  steer(p, baseX + dir * out, targetY, false);
}
