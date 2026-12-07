// Ember Cup rules and physics — no DOM, no rendering, no sound here, so the
// match can be stepped headlessly (tests, screenshots, replays). The world owns
// the clock, the score, the ball, the players, possession, goals and full time;
// ai.js decides where the non-controlled players run, render.js paints it.

import {
  BALL, CELEBRATION_SECONDS, CENTRE, FORMATION, GOAL, GOAL_LINE_LEFT,
  GOAL_LINE_RIGHT, MATCH_SECONDS, PITCH, PLAYER, QUICK_MATCH_SECONDS, TEAMS,
} from './config.js';

export const EVENT_GOAL = 'goal';
export const EVENT_SHOT = 'shot';
export const EVENT_PASS = 'pass';
export const EVENT_SAVE = 'save';
export const EVENT_TACKLE = 'tackle';
export const EVENT_KICKOFF = 'kickoff';
export const EVENT_WHISTLE = 'whistle';
export const EVENT_FULL_TIME = 'fulltime';
export const EVENT_POST = 'post';

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULL_TIME = 'fulltime';

const TRAP_RADIUS = 24;
const CONTROL_RADIUS = 26;
const TACKLE_RADIUS = 20;
const CROSSBAR_Z = 60;
const GOALKEEPER_LINE = 60; // how far a keeper may stray from his goal line

/** Build the two teams' players from the shared formation table. */
function buildPlayers() {
  const players = [];
  for (const team of [TEAMS.home, TEAMS.away]) {
    FORMATION.forEach((spot, i) => {
      players.push({
        team: team.id,
        index: i,
        role: spot.role,
        number: i + 1,
        x: 0, y: 0, vx: 0, vy: 0,
        ax: 0, ay: 0, // desired move direction, set by input or ai.js each frame
        sprint: false,
        stamina: PLAYER.staminaMax,
        kickTimer: 0,
        pressTimer: 0, // how long this player has pressed the carrier
        homeX: 0, homeY: 0, // formation anchor, refreshed as play shifts
        dive: 0, // goalkeeper dive timer, for the renderer's stretch
      });
    });
  }
  return players;
}

/** Formation spot in pitch coordinates for a team and a formation index. */
export function formationSpot(teamId, i) {
  const spot = FORMATION[i];
  const dir = teamId === 'home' ? 1 : -1;
  const fx = dir === 1 ? spot.x : 1 - spot.x;
  return {
    x: PITCH.x + fx * PITCH.width,
    y: PITCH.y + spot.y * PITCH.height,
  };
}

export function createWorld(random, options = {}) {
  const matchSeconds = options.quick ? QUICK_MATCH_SECONDS : MATCH_SECONDS;
  const world = {
    random,
    matchSeconds,
    state: {
      phase: PHASE_KICKOFF,
      clock: 0,
      score: { home: 0, away: 0 },
      stats: {
        shots: { home: 0, away: 0 },
        passes: { home: 0, away: 0 },
        tackles: { home: 0, away: 0 },
      },
      ball: { x: CENTRE.x, y: CENTRE.y, z: 0, vx: 0, vy: 0, vz: 0 },
      players: buildPlayers(),
      possession: null, // 'home' | 'away' | null
      carrier: null, // index into players, or null
      controlled: 3, // index into the home team's players (an outfielder)
      celebration: 0,
      lastGoal: null, // { team, scorer }
      kickoffTeam: 'home',
      crowdExcitement: 0,
      events: [],
      shotCharge: 0,
      shotCharging: false,
    },
  };

  /** Put every player on their formation spot and the ball on the centre spot. */
  function kickoff(teamId) {
    const s = world.state;
    s.ball = { x: CENTRE.x, y: CENTRE.y, z: 0, vx: 0, vy: 0, vz: 0 };
    s.players.forEach((p) => {
      const spot = formationSpot(p.team, p.index);
      // The kicking team's forwards start tight on the ball: the taker on
      // the spot, his partner just behind and to the side.
      if (p.team === teamId && p.role === 'FW') {
        const dir = teamId === 'home' ? -1 : 1;
        if (p.index === 3) { p.x = CENTRE.x + dir * 26; p.y = CENTRE.y; }
        else { p.x = CENTRE.x + dir * 78; p.y = CENTRE.y + 52; }
      } else {
        p.x = spot.x;
        p.y = spot.y;
      }
      p.vx = 0; p.vy = 0; p.ax = 0; p.ay = 0;
      p.kickTimer = 0; p.pressTimer = 0; p.dive = 0;
      p.homeX = spot.x; p.homeY = spot.y;
      p.stamina = PLAYER.staminaMax;
    });
    // The kickoff taker stands on the ball and owns it.
    const taker = s.players.find((p) => p.team === teamId && p.role === 'FW' && p.index === 3);
    s.possession = teamId;
    s.carrier = taker ? s.players.indexOf(taker) : null;
    s.kickoffTeam = teamId;
    s.controlled = teamId === 'home' ? 3 : s.controlled;
    s.events.push({ type: EVENT_KICKOFF, team: teamId });
  }

  function reset() {
    const s = world.state;
    s.phase = PHASE_KICKOFF;
    s.clock = 0;
    s.score = { home: 0, away: 0 };
    s.stats = { shots: { home: 0, away: 0 }, passes: { home: 0, away: 0 }, tackles: { home: 0, away: 0 } };
    s.celebration = 0;
    s.lastGoal = null;
    s.crowdExcitement = 0;
    s.shotCharge = 0;
    s.shotCharging = false;
    kickoff('home');
  }

  function goalkeeperOf(teamId) {
    return world.state.players.find((p) => p.team === teamId && p.role === 'GK');
  }

  function goalTarget(teamId) {
    // The goal this team attacks: centre of the far goal mouth, with a little
    // seeded wobble so shots pick a corner instead of the keeper's chest.
    const gx = teamId === 'home' ? GOAL_LINE_RIGHT : GOAL_LINE_LEFT;
    const wobble = world.random.range(-GOAL.halfHeight * 0.72, GOAL.halfHeight * 0.72);
    return { x: gx, y: CENTRE.y + wobble };
  }

  /** Launch the ball from (x, y) toward (tx, ty) at speed, with a lift. */
  function launchBall(x, y, tx, ty, speed, lift) {
    const s = world.state;
    const dx = tx - x;
    const dy = ty - y;
    const d = Math.hypot(dx, dy) || 1;
    s.ball.vx = (dx / d) * speed;
    s.ball.vy = (dy / d) * speed;
    s.ball.vz = lift;
    s.ball.z = Math.max(s.ball.z, 2);
    s.carrier = null;
    s.possession = null;
  }

  /** The controlled player passes to the best teammate in the aim direction. */
  function passBall(aimX, aimY) {
    const s = world.state;
    const carrier = s.carrier === null ? null : s.players[s.carrier];
    if (!carrier || s.phase !== PHASE_PLAY) return false;
    const mates = s.players.filter((p) => p.team === carrier.team && p !== carrier && p.role !== 'GK');
    if (mates.length === 0) return false;
    // Score each mate by how well they sit in the aim direction and how open
    // the lane is; the best one gets the ball, led slightly along their run.
    let best = null;
    let bestScore = -Infinity;
    const aimLen = Math.hypot(aimX, aimY) || 1;
    const ax = aimX / aimLen;
    const ay = aimY / aimLen;
    for (const mate of mates) {
      const dx = mate.x - carrier.x;
      const dy = mate.y - carrier.y;
      const d = Math.hypot(dx, dy) || 1;
      const alignment = (dx * ax + dy * ay) / d;
      const openness = 1 - Math.min(1, nearestOpponentDistance(mate) / 260);
      const score = alignment * 2 + openness * 0.8 - d / 1400;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    if (!best) return false;
    const leadX = best.x + best.vx * 0.25;
    const leadY = best.y + best.vy * 0.25;
    const dist = Math.hypot(leadX - carrier.x, leadY - carrier.y);
    const speed = Math.min(BALL.passSpeed + dist * 0.55, BALL.maxSpeed * 0.8);
    launchBall(carrier.x, carrier.y, leadX, leadY, speed, 0);
    s.stats.passes[carrier.team] += 1;
    s.events.push({ type: EVENT_PASS, team: carrier.team, from: carrier.index, to: best.index });
    return true;
  }

  function nearestOpponentDistance(player) {
    let min = Infinity;
    for (const p of world.state.players) {
      if (p.team === player.team) continue;
      min = Math.min(min, Math.hypot(p.x - player.x, p.y - player.y));
    }
    return min;
  }

  /** Shoot at the goal (or at a clicked point) with power 0..1. */
  function shootBall(teamId, power, target) {
    const s = world.state;
    const carrier = s.carrier === null ? null : s.players[s.carrier];
    if (!carrier || carrier.team !== teamId || s.phase !== PHASE_PLAY) return false;
    const aim = target ?? goalTarget(teamId);
    const speed = BALL.shotSpeed + (BALL.shotSpeedMax - BALL.shotSpeed) * power;
    const lift = 140 + power * 320; // a charged shot visibly rises, but stays under the bar
    launchBall(carrier.x, carrier.y, aim.x, aim.y, speed, lift);
    s.stats.shots[teamId] += 1;
    s.events.push({ type: EVENT_SHOT, team: teamId, power });
    return true;
  }

  function onGoal(scoringTeam) {
    const s = world.state;
    s.score[scoringTeam] += 1;
    s.phase = PHASE_GOAL;
    s.celebration = CELEBRATION_SECONDS;
    s.lastGoal = { team: scoringTeam, scorer: s.carrier };
    s.crowdExcitement = 1;
    s.events.push({ type: EVENT_GOAL, team: scoringTeam, score: { ...s.score } });
  }

  function endMatch() {
    const s = world.state;
    s.phase = PHASE_FULL_TIME;
    s.events.push({ type: EVENT_FULL_TIME, score: { ...s.score } });
    s.events.push({ type: EVENT_WHISTLE, kind: 'fulltime' });
  }

  /** One fixed step. `control` carries the human's intent for this frame. */
  function step(dt, control = {}) {
    const s = world.state;
    s.events.length = 0;

    if (s.phase === PHASE_FULL_TIME) return s.events;

    // The clock runs during play and during the celebration.
    if (s.phase === PHASE_PLAY || s.phase === PHASE_GOAL) {
      s.clock += dt;
      if (s.clock >= matchSeconds) {
        s.clock = matchSeconds;
        if (s.phase === PHASE_PLAY) { endMatch(); return s.events; }
      }
    }
    if (s.phase === PHASE_GOAL) {
      s.celebration -= dt;
      s.crowdExcitement = Math.max(0, s.crowdExcitement - dt * 0.35);
      if (s.celebration <= 0) {
        s.phase = PHASE_PLAY;
        kickoff(s.lastGoal && s.lastGoal.team === 'home' ? 'away' : 'home');
      }
      // Let the ball settle and the crowd jump, but hold the players.
      stepBall(dt, true);
      return s.events;
    }
    if (s.phase === PHASE_KICKOFF) {
      s.phase = PHASE_PLAY;
      s.events.push({ type: EVENT_WHISTLE, kind: 'kickoff' });
    }

    // --- human actions -------------------------------------------------
    if (control.pass) passBall(control.aimX ?? 1, control.aimY ?? 0);
    if (control.shoot) {
      shootBall('home', control.shootPower ?? 0.5, control.shootTarget ?? null);
    }

    // --- players -------------------------------------------------------
    for (const p of s.players) {
      p.kickTimer = Math.max(0, p.kickTimer - dt);
      const isControlled = s.players.indexOf(p) === homePlayerIndex(s.controlled);
      const wantSprint = isControlled ? !!control.sprint : p.sprint;
      const speed = wantSprint && p.stamina > 0 ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      if (wantSprint && p.stamina > 0) p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
      else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
      const len = Math.hypot(p.ax, p.ay);
      if (len > 0.01) {
        const tx = (p.ax / len) * speed;
        const ty = (p.ay / len) * speed;
        p.vx += (tx - p.vx) * Math.min(1, (PLAYER.accel / speed) * dt * 2.2);
        p.vy += (ty - p.vy) * Math.min(1, (PLAYER.accel / speed) * dt * 2.2);
      } else {
        p.vx *= Math.max(0, 1 - 8 * dt);
        p.vy *= Math.max(0, 1 - 8 * dt);
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      // Keep players on the pitch (keepers may step a little into the goal).
      const margin = p.role === 'GK' ? GOAL.depth : 0;
      p.x = Math.max(PITCH.x - margin, Math.min(PITCH.x + PITCH.width + margin, p.x));
      p.y = Math.max(PITCH.y + PLAYER.radius, Math.min(PITCH.y + PITCH.height - PLAYER.radius, p.y));
      if (p.dive > 0) p.dive = Math.max(0, p.dive - dt);
    }
    // Separate overlapping players with a soft push.
    separatePlayers();

    // --- ball ----------------------------------------------------------
    stepBall(dt, false);

    // --- possession, traps and tackles ---------------------------------
    updatePossession(dt);

    // The crowd settles between goals.
    s.crowdExcitement = Math.max(0, s.crowdExcitement - dt * 0.12);
    return s.events;
  }

  function homePlayerIndex(controlled) {
    // Home players occupy indices 0..4 in the players array.
    return controlled;
  }

  function separatePlayers() {
    const ps = world.state.players;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i];
        const b = ps[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER.radius * 2 - 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
        }
      }
    }
  }

  function stepBall(dt, frozen) {
    const s = world.state;
    const b = s.ball;
    if (frozen) {
      b.vx *= Math.max(0, 1 - 3 * dt);
      b.vy *= Math.max(0, 1 - 3 * dt);
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // Height: a shot rises, gravity brings it back; it bounces once, softly.
    if (b.z > 0 || b.vz > 0) {
      b.vz -= BALL.gravity * dt;
      b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = 0;
        if (Math.abs(b.vz) > 140) { b.vz = -b.vz * 0.32; }
        else b.vz = 0;
      }
    }
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0.01) {
      const decay = b.z > 4 ? BALL.airFriction : BALL.friction;
      const ns = Math.max(0, speed - speed * decay * dt - 14 * dt);
      b.vx *= ns / speed;
      b.vy *= ns / speed;
    }
    // Touchlines (top/bottom) always bounce the ball back into play.
    if (b.y < PITCH.y + BALL.radius) { b.y = PITCH.y + BALL.radius; b.vy = Math.abs(b.vy) * BALL.bounce; }
    if (b.y > PITCH.y + PITCH.height - BALL.radius) { b.y = PITCH.y + PITCH.height - BALL.radius; b.vy = -Math.abs(b.vy) * BALL.bounce; }
    // Goal mouths: the ball may cross the line, but only below the crossbar.
    // Goals count only in live play: during the celebration the ball rests
    // in the net and must not re-score every step.
    const inMouth = Math.abs(b.y - CENTRE.y) < GOAL.halfHeight;
    if (b.x < GOAL_LINE_LEFT - BALL.radius) {
      if (inMouth && b.z < CROSSBAR_Z && s.phase === PHASE_PLAY) { onGoal('away'); return; }
      if (inMouth && b.z >= CROSSBAR_Z) {
        s.events.push({ type: EVENT_POST, team: 'away' });
        b.x = GOAL_LINE_LEFT - BALL.radius; b.vx = Math.abs(b.vx) * BALL.bounce;
      } else {
        b.x = GOAL_LINE_LEFT - BALL.radius; b.vx = Math.abs(b.vx) * BALL.bounce;
      }
    }
    if (b.x > GOAL_LINE_RIGHT + BALL.radius) {
      if (inMouth && b.z < CROSSBAR_Z && s.phase === PHASE_PLAY) { onGoal('home'); return; }
      if (inMouth && b.z >= CROSSBAR_Z) {
        s.events.push({ type: EVENT_POST, team: 'home' });
        b.x = GOAL_LINE_RIGHT + BALL.radius; b.vx = -Math.abs(b.vx) * BALL.bounce;
      } else {
        b.x = GOAL_LINE_RIGHT + BALL.radius; b.vx = -Math.abs(b.vx) * BALL.bounce;
      }
    }
    // A ball that rolls into the net's depth but stays in the mouth is a goal
    // only once it fully crosses; the checks above handle that.
  }

  function updatePossession(dt) {
    const s = world.state;
    const b = s.ball;
    if (s.phase !== PHASE_PLAY) return;
    const ballSpeed = Math.hypot(b.vx, b.vy);
    if (s.carrier !== null) {
      const carrier = s.players[s.carrier];
      // Dribble: the ball stays glued just ahead of the carrier's run.
      const dirX = Math.hypot(carrier.vx, carrier.vy) > 20 ? carrier.vx / Math.hypot(carrier.vx, carrier.vy) : (carrier.team === 'home' ? 1 : -1);
      const dirY = Math.hypot(carrier.vx, carrier.vy) > 20 ? carrier.vy / Math.hypot(carrier.vx, carrier.vy) : 0;
      b.x = carrier.x + dirX * (PLAYER.radius + BALL.radius + 2);
      b.y = carrier.y + dirY * (PLAYER.radius + BALL.radius + 2);
      b.vx = carrier.vx * 0.9;
      b.vy = carrier.vy * 0.9;
      // A pressing opponent who stays glued to the carrier wins the ball.
      for (let i = 0; i < s.players.length; i++) {
        const opp = s.players[i];
        if (opp.team === carrier.team || opp.kickTimer > 0) continue;
        const d = Math.hypot(opp.x - carrier.x, opp.y - carrier.y);
        if (d < TACKLE_RADIUS) {
          opp.pressTimer += dt;
          if (opp.pressTimer > 0.45) {
            opp.pressTimer = 0;
            opp.kickTimer = PLAYER.kickCooldown;
            s.carrier = i;
            s.possession = opp.team;
            s.stats.tackles[opp.team] += 1;
            s.events.push({ type: EVENT_TACKLE, team: opp.team });
            switchControlIfNeeded();
            return;
          }
        } else {
          opp.pressTimer = Math.max(0, opp.pressTimer - dt * 2);
        }
      }
      return;
    }
    // Loose ball: the closest player who can reach it traps it.
    if (b.z > 26 || ballSpeed > 620) return; // too high or too hot to trap
    let best = null;
    let bestD = TRAP_RADIUS;
    for (let i = 0; i < s.players.length; i++) {
      const p = s.players[i];
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best !== null) {
      const p = s.players[best];
      // A goalkeeper smothers a slow ball on his line: a save, not a trap,
      // when the shot was heading for his goal. A fast, well-placed shot
      // beats him — only balls under the save threshold can be held.
      if (p.role === 'GK' && ballSpeed > 300 && ballSpeed < 820) {
        b.vx = (p.team === 'home' ? 1 : -1) * 240;
        b.vy = world.random.range(-160, 160);
        b.vz = 120;
        p.dive = 0.5;
        p.kickTimer = PLAYER.kickCooldown;
        s.events.push({ type: EVENT_SAVE, team: p.team });
        return;
      }
      s.carrier = best;
      s.possession = p.team;
      b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0;
      switchControlIfNeeded();
    }
  }

  /** When possession changes, control passes to the home player nearest the ball. */
  function switchControlIfNeeded() {
    const s = world.state;
    if (s.possession !== 'home') return;
    let best = 3;
    let bestD = Infinity;
    s.players.forEach((p, i) => {
      if (p.team !== 'home' || p.role === 'GK') return;
      const d = Math.hypot(p.x - s.ball.x, p.y - s.ball.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    s.controlled = best;
  }

  /** Cycle the controlled player to the next home outfielder (Tab). */
  function cycleControl() {
    const s = world.state;
    const order = s.players
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.team === 'home' && p.role !== 'GK')
      .sort((a, b) => {
        const da = Math.hypot(a.p.x - s.ball.x, a.p.y - s.ball.y);
        const db = Math.hypot(b.p.x - s.ball.x, b.p.y - s.ball.y);
        return da - db;
      })
      .map(({ i }) => i);
    const at = order.indexOf(s.controlled);
    s.controlled = order[(at + 1) % order.length];
  }

  /** The human's controlled player, as an object. */
  function controlledPlayer() {
    return world.state.players[world.state.controlled];
  }

  reset();
  return {
    state: world.state,
    reset,
    kickoff,
    step,
    passBall,
    shootBall,
    cycleControl,
    controlledPlayer,
    goalkeeperOf,
    goalTarget,
    matchSeconds,
  };
}

/** Clock text: mm:ss, counting up from 00:00. */
export function clockText(clock) {
  const total = Math.floor(clock);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** WIN / DRAW / LOSS from the home team's point of view. */
export function matchResult(score) {
  if (score.home > score.away) return 'WIN';
  if (score.home < score.away) return 'LOSS';
  return 'DRAW';
}
