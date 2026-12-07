// Everything the eye sees: the stands and their jumping crowd, the marked
// pitch, the goals, the two teams in readable kits, the ball (with its
// shadow shrinking as a shot rises), the scoreboard, and every screen.

import { BALL, CENTRE, FONT, GOAL, GOAL_LINE_LEFT, GOAL_LINE_RIGHT, PALETTE, PITCH, PLAYER, TEAMS, VIEW } from './config.js';
import { clockText, matchResult } from './world.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_GOAL = 'goal';
export const SCREEN_FULL_TIME = 'fulltime';
export const SCREEN_HELP = 'help';

/** Crowd dots are laid out once from the match seed so replays match. */
function buildCrowd(random) {
  const dots = [];
  const rows = [
    { y0: 8, y1: 108, x0: 40, x1: 1240, step: 26 },
    { y0: 620, y1: 712, x0: 40, x1: 1240, step: 26 },
    { y0: 130, y1: 600, x0: 8, x1: 96, step: 30 },
    { y0: 130, y1: 600, x0: 1184, x1: 1272, step: 30 },
  ];
  const colours = ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#e2e8f0', '#fb923c'];
  for (const row of rows) {
    for (let y = row.y0; y < row.y1; y += row.step) {
      for (let x = row.x0; x < row.x1; x += row.step) {
        dots.push({
          x: x + random.range(-7, 7),
          y: y + random.range(-6, 6),
          r: random.range(3.4, 5.2),
          colour: random.pick(colours),
          phase: random.range(0, Math.PI * 2),
          speed: random.range(6, 11),
        });
      }
    }
  }
  return dots;
}

export function createRenderer(canvas, seed = 7) {
  const ctx = canvas.getContext('2d');
  const crowd = buildCrowd(createRandom(seed));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = VIEW.width * dpr;
  canvas.height = VIEW.height * dpr;
  ctx.scale(dpr, dpr);

  function fit() {
    // The canvas fills the window; the logical 1280x720 view is letterboxed
    // by the CSS, so drawing always uses logical coordinates.
  }
  fit();

  function drawStands(state, now) {
    ctx.fillStyle = PALETTE.stand;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.strokeStyle = PALETTE.standLine;
    ctx.lineWidth = 2;
    for (let x = 0; x < VIEW.width; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, PITCH.y - 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, PITCH.y + PITCH.height + 6); ctx.lineTo(x, VIEW.height); ctx.stroke();
    }
    // Ad boards between the stands and the pitch.
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, PITCH.y - 16, VIEW.width, 10);
    ctx.fillRect(0, PITCH.y + PITCH.height + 6, VIEW.width, 10);
    ctx.font = `700 9px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'left';
    ctx.fillText('EMBER CUP  •  CINDER FOXES vs NORTHGATE ROVERS', 14, PITCH.y - 8);
    ctx.textAlign = 'right';
    ctx.fillText('MAKE.FUN  •  PLAYED WITH KEYBOARD + MOUSE', VIEW.width - 14, PITCH.y - 8);
    // The crowd: dots that bob gently, and jump when excitement is high.
    const excitement = state.crowdExcitement;
    for (const dot of crowd) {
      const jump = excitement > 0.02
        ? Math.abs(Math.sin(now * dot.speed + dot.phase)) * 14 * excitement
        : Math.sin(now * 1.4 + dot.phase) * 1.2;
      ctx.fillStyle = dot.colour;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y - jump, dot.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPitch() {
    const { x, y, width, height } = PITCH;
    // Mow stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.pitch : PALETTE.pitchAlt;
      ctx.fillRect(x + (width / stripes) * i, y, width / stripes + 1, height);
    }
    ctx.strokeStyle = PALETTE.pitchLine;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, width, height);
    // Halfway line and centre circle + spot.
    ctx.beginPath(); ctx.moveTo(CENTRE.x, y); ctx.lineTo(CENTRE.x, y + height); ctx.stroke();
    ctx.beginPath(); ctx.arc(CENTRE.x, CENTRE.y, 78, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PALETTE.pitchLine;
    ctx.beginPath(); ctx.arc(CENTRE.x, CENTRE.y, 4, 0, Math.PI * 2); ctx.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const bx = side === 0 ? x : x + width - 150;
      ctx.strokeRect(bx, CENTRE.y - 110, 150, 220);
      const sx = side === 0 ? x : x + width - 62;
      ctx.strokeRect(sx, CENTRE.y - 62, 62, 124);
      // Penalty spot and arc.
      const px = side === 0 ? x + 108 : x + width - 108;
      ctx.beginPath(); ctx.arc(px, CENTRE.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.arc(px, CENTRE.y, 62, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
      ctx.stroke();
      // Corner arcs.
      const cx = side === 0 ? x : x + width;
      for (const cy of [y, y + height]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 14, side === 0 ? (cy === y ? 0 : -Math.PI / 2) : (cy === y ? Math.PI / 2 : Math.PI), side === 0 ? (cy === y ? Math.PI / 2 : 0) : (cy === y ? Math.PI : Math.PI * 3 / 2));
        ctx.stroke();
      }
    }
  }

  function drawGoals() {
    for (const side of [0, 1]) {
      const gx = side === 0 ? GOAL_LINE_LEFT : GOAL_LINE_RIGHT;
      const dir = side === 0 ? -1 : 1;
      const nx = gx + dir * GOAL.depth;
      // Net: white mesh on a dark frame.
      ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.fillRect(Math.min(gx, nx), CENTRE.y - GOAL.halfHeight, GOAL.depth, GOAL.halfHeight * 2);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 4; i++) {
        const yy = CENTRE.y - GOAL.halfHeight + (GOAL.halfHeight * 2 * i) / 4;
        ctx.beginPath(); ctx.moveTo(gx, yy); ctx.lineTo(nx, yy); ctx.stroke();
      }
      for (let i = 0; i <= 2; i++) {
        const xx = gx + dir * (GOAL.depth * i) / 2;
        ctx.beginPath(); ctx.moveTo(xx, CENTRE.y - GOAL.halfHeight); ctx.lineTo(xx, CENTRE.y + GOAL.halfHeight); ctx.stroke();
      }
      // Posts.
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(gx - 3, CENTRE.y - GOAL.halfHeight - 3, 6, 6);
      ctx.fillRect(gx - 3, CENTRE.y + GOAL.halfHeight - 3, 6, 6);
      ctx.fillStyle = side === 0 ? PALETTE.away : PALETTE.home;
      ctx.font = `800 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(side === 0 ? 'ROVERS' : 'FOXES', gx + dir * (GOAL.depth + 34), CENTRE.y - GOAL.halfHeight - 12);
    }
  }

  function drawPlayer(p, state, now) {
    const team = TEAMS[p.team];
    const isControlled = state.players.indexOf(p) === state.controlled && p.team === 'home';
    const isCarrier = state.carrier !== null && state.players[state.carrier] === p;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(p.x + 2, p.y + PLAYER.radius * 0.75, PLAYER.radius * 0.9, PLAYER.radius * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    // Controlled-player ring, pulsing gently.
    if (isControlled) {
      const pulse = 3 + Math.sin(now * 5) * 1.2;
      ctx.strokeStyle = PALETTE.highlight;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER.radius + 7 + pulse * 0.4, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = PALETTE.highlight;
      ctx.beginPath(); ctx.moveTo(p.x, p.y - PLAYER.radius - 16); ctx.lineTo(p.x - 6, p.y - PLAYER.radius - 26); ctx.lineTo(p.x + 6, p.y - PLAYER.radius - 26); ctx.closePath(); ctx.fill();
    }
    // Body: kit circle with trim ring, diving keepers stretch sideways.
    const stretch = p.dive > 0 ? 1.35 : 1;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(stretch, 1 / Math.sqrt(stretch));
    ctx.fillStyle = team.kit;
    ctx.beginPath(); ctx.arc(0, 0, PLAYER.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = team.kitTrim;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, PLAYER.radius - 2, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // Number.
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y + 0.5);
    // Ball carrier gets a small white dot above the number ring.
    if (isCarrier) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(p.x, p.y - PLAYER.radius - 6, 3, 0, Math.PI * 2); ctx.fill();
    }
    // Stamina bar under the controlled player.
    if (isControlled) {
      const w = 44;
      const frac = p.stamina / 100;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(p.x - w / 2, p.y + PLAYER.radius + 8, w, 6);
      ctx.fillStyle = frac > 0.3 ? '#4ade80' : '#f87171';
      ctx.fillRect(p.x - w / 2, p.y + PLAYER.radius + 8, w * frac, 6);
    }
  }

  function drawBall(ball) {
    // Shadow shrinks and fades as the ball rises; the ball itself grows.
    const lift = ball.z;
    const shadowScale = Math.max(0.35, 1 - lift / 220);
    ctx.fillStyle = `rgba(0,0,0,${0.35 * shadowScale})`;
    ctx.beginPath(); ctx.ellipse(ball.x, ball.y + 4, BALL.radius * shadowScale * 1.4, BALL.radius * shadowScale * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    const r = BALL.radius * (1 + lift / 260);
    const by = ball.y - lift * 0.55;
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath(); ctx.arc(ball.x, by, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.ballPatch;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(ball.x, by, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PALETTE.ballPatch;
    ctx.beginPath(); ctx.arc(ball.x, by, r * 0.32, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ball.x - r * 0.55, by - r * 0.4, r * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ball.x + r * 0.55, by + r * 0.35, r * 0.2, 0, Math.PI * 2); ctx.fill();
  }

  function drawScoreboard(state) {
    const w = 460;
    const h = 64;
    const x = (VIEW.width - w) / 2;
    const y = 18;
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(x, y, w, h, 12);
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Home name + score, away name + score, clock in the middle.
    ctx.font = `800 20px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.home;
    ctx.fillText('FOXES', x + 132, y + 22);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.away;
    ctx.fillText('ROVERS', x + w - 132, y + 22);
    ctx.font = `800 30px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    ctx.fillText(`${state.score.home}  -  ${state.score.away}`, x + w / 2, y + 24);
    ctx.font = `700 15px ${FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(clockText(state.clock), x + w / 2, y + 50);
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'center';
    // Small full labels under the short names.
    ctx.font = `600 10px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'right';
    ctx.fillText('Cinder Foxes', x + 132, y + 48);
    ctx.textAlign = 'left';
    ctx.fillText('Northgate Rovers', x + w - 132, y + 48);
  }

  function drawHud(state, extras, screen) {
    // Commentary strip at the bottom (the goal banner already shows its own
    // line, so it is skipped on the goal screen to avoid double text).
    if (extras.commentary && screen !== SCREEN_GOAL) {
      ctx.fillStyle = 'rgba(8, 15, 30, 0.72)';
      const tw = ctx.measureText(extras.commentary).width + 36;
      roundRect((VIEW.width - tw) / 2, VIEW.height - 34, tw, 24, 12);
      ctx.fill();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `600 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(extras.commentary, VIEW.width / 2, VIEW.height - 22);
    }
    // Shot charge bar above the controlled player.
    if (extras.charge > 0.02 && state.phase === 'play') {
      const p = state.players[state.controlled];
      const w = 56;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(p.x - w / 2, p.y - PLAYER.radius - 34, w, 8);
      ctx.fillStyle = extras.charge > 0.66 ? '#ef4444' : extras.charge > 0.33 ? '#fbbf24' : '#4ade80';
      ctx.fillRect(p.x - w / 2, p.y - PLAYER.radius - 34, w * extras.charge, 8);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('SHOT POWER', p.x, p.y - PLAYER.radius - 40);
    }
    // Controls hint, bottom-left.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('WASD move  •  Shift sprint  •  J / Space pass  •  K / click shoot (hold to charge)  •  Tab switch  •  H help  •  M mute', 14, VIEW.height - 10);
  }

  function overlay(title, lines, accent) {
    ctx.fillStyle = 'rgba(4, 8, 18, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = accent ?? PALETTE.text;
    ctx.font = `800 54px ${FONT}`;
    ctx.fillText(title, VIEW.width / 2, 250);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `400 19px ${FONT}`;
    lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, 300 + i * 30));
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  return {
    draw(state, screen, extras = {}) {
      const now = extras.now ?? performance.now() / 1000;
      ctx.clearRect(0, 0, VIEW.width, VIEW.height);
      ctx.fillStyle = PALETTE.page;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      drawStands(state, now);
      drawPitch();
      drawGoals();
      // Players sorted by y so nearer ones overlap correctly; ball after.
      const sorted = [...state.players].sort((a, b) => a.y - b.y);
      for (const p of sorted) drawPlayer(p, state, now);
      drawBall(state.ball);
      drawScoreboard(state);

      if (screen === SCREEN_TITLE) {
        overlay('EMBER CUP', [
          'Cinder Foxes  vs  Northgate Rovers  —  5-a-side, 2 minutes, winner takes the night.',
          'You are the Foxes. Move with WASD or arrows, Shift to sprint.',
          'J or Space passes, K or click shoots — hold to charge it and watch the ball rise.',
          'Tab switches player. First to the most goals wins.',
          '',
          'Press Enter or click to kick off.  H shows the full controls.',
        ], PALETTE.gold);
      } else if (screen === SCREEN_PAUSED) {
        overlay('PAUSED', ['Take a breath. The crowd waits.', '', 'Esc / P to resume  •  R to restart  •  H for controls  •  M to mute']);
      } else if (screen === SCREEN_HELP) {
        overlay('HOW TO PLAY', [
          'WASD / arrows — move the highlighted Fox  •  Shift — sprint (drains stamina)',
          'J or Space — pass to the best teammate in your aim direction',
          'K or mouse click — shoot; hold to charge power, the ball rises with it',
          'Tab — switch to another Fox  •  Esc / P — pause  •  R — restart after full time',
          'M — mute  •  H — this screen',
          '',
          'Score more than the Rovers before the clock runs out. 2 minutes, no extra time.',
        ]);
      } else if (screen === SCREEN_GOAL) {
        const team = state.lastGoal?.team ?? 'home';
        const name = TEAMS[team].name;
        ctx.fillStyle = 'rgba(4, 8, 18, 0.45)';
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
        ctx.textAlign = 'center';
        ctx.fillStyle = team === 'home' ? PALETTE.home : PALETTE.away;
        ctx.font = `800 64px ${FONT}`;
        ctx.fillText('GOAL!', VIEW.width / 2, 300);
        ctx.fillStyle = PALETTE.text;
        ctx.font = `700 26px ${FONT}`;
        ctx.fillText(`${name} — ${state.score.home} : ${state.score.away}`, VIEW.width / 2, 350);
        if (extras.commentary) {
          ctx.font = `400 18px ${FONT}`;
          ctx.fillText(extras.commentary, VIEW.width / 2, 392);
        }
      } else if (screen === SCREEN_FULL_TIME) {
        const result = matchResult(state.score);
        const colour = result === 'WIN' ? '#4ade80' : result === 'LOSS' ? '#f87171' : PALETTE.gold;
        overlay(result === 'WIN' ? 'FULL TIME — YOU WIN!' : result === 'LOSS' ? 'FULL TIME — YOU LOSE' : 'FULL TIME — DRAW', [
          `Cinder Foxes ${state.score.home}  —  ${state.score.away} Northgate Rovers`,
          `Shots: Foxes ${state.stats.shots.home}  •  Rovers ${state.stats.shots.away}    Passes: Foxes ${state.stats.passes.home}  •  Rovers ${state.stats.passes.away}`,
          `Tackles: Foxes ${state.stats.tackles.home}  •  Rovers ${state.stats.tackles.away}`,
          '',
          'Press R to play again.',
        ], colour);
      }
      if (screen === SCREEN_PLAY || screen === SCREEN_GOAL) drawHud(state, extras, screen);
    },
  };
}
