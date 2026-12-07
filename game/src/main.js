// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps, the AI decides the other players' runs, and the
// renderer paints what is there. Screens: title, play, paused, help, goal
// celebration and full time.
//
// ?seed=N fixes the match. ?quick=1 shortens the match to 20 s (testing).
// ?shot=kickoff|shot|goal|fulltime stages that scene instead of running the
// loop, paints it twice and sets window.__shotReady for a screenshot.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULL_TIME, EVENT_GOAL, EVENT_SAVE, EVENT_SHOT, EVENT_TACKLE, matchResult, PHASE_FULL_TIME, PHASE_GOAL, PHASE_PLAY } from './world.js';
import { decideMoves } from './ai.js';
import { ACTION_CONFIRM, ACTION_CYCLE, ACTION_HELP, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_FULL_TIME, SCREEN_GOAL, SCREEN_HELP, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { commentaryFor } from './commentary.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const quick = params.get('quick') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const world = createWorld(random, { quick });
const renderer = createRenderer(canvas, seed);
const audio = createAudio();

function runShot(name) {
  const scene = stageShot(name, world);
  const extras = {
    now: 1.2,
    commentary: name === 'goal' ? 'GOAL! The crowd erupts as the net ripples!' : name === 'fulltime' ? 'Full time — the Foxes take the Ember Cup night!' : '',
    charge: scene.charge ?? 0,
  };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, extras);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let helpReturn = SCREEN_TITLE;
  let commentary = '';
  let commentaryUntil = 0;
  let charge = 0;
  let wasShootHeld = false;
  let suppressRelease = false; // a click already shot; ignore the mouse-up
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function say(line, seconds = 4) {
    commentary = line;
    commentaryUntil = performance.now() / 1000 + seconds;
  }

  function startMatch() {
    world.reset();
    commentary = '';
    charge = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Playing. Cinder Foxes versus Northgate Rovers. Two minutes.');
  }

  function handleEvents(events) {
    for (const event of events) {
      if (event.type === EVENT_GOAL) {
        screen = SCREEN_GOAL;
        audio.goal();
        say(commentaryFor(event, random), 5);
        announce(`Goal! ${event.score.home} - ${event.score.away}.`);
      } else if (event.type === EVENT_FULL_TIME) {
        screen = SCREEN_FULL_TIME;
        audio.whistle('fulltime');
        say(commentaryFor(event, random, matchResult(event.score)), 6);
        announce(`Full time. Foxes ${event.score.home}, Rovers ${event.score.away}.`);
      } else if (event.type === EVENT_SHOT) {
        audio.kick(event.power ?? 0.5);
        if (event.team === 'home') say(commentaryFor(event, random), 2.5);
      } else if (event.type === EVENT_SAVE) {
        audio.save();
        say(commentaryFor(event, random), 3);
      } else if (event.type === EVENT_TACKLE) {
        audio.kick(0.3);
        if (event.team === 'home') say(commentaryFor(event, random), 2.5);
      } else if (event.type === 'pass') {
        audio.pass();
      } else if (event.type === 'whistle') {
        audio.whistle(event.kind);
      }
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      say(muted ? 'Sound off.' : 'Sound on.', 1.5);
    }
    if (actions & ACTION_HELP) {
      if (screen === SCREEN_HELP) screen = helpReturn;
      else { helpReturn = screen; screen = SCREEN_HELP; }
      return;
    }
    if (screen === SCREEN_HELP) return;
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_FULL_TIME)) {
      startMatch();
      return;
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_FULL_TIME || screen === SCREEN_TITLE)) {
      startMatch();
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_CYCLE) world.cycleControl();
    if (actions & ACTION_PASS) {
      const aim = input.aim();
      const carrier = world.controlledPlayer();
      if (world.state.carrier !== null && world.state.players[world.state.carrier] === carrier) {
        world.passBall(aim.x, aim.y);
      }
    }
  }

  /** Shoot input: hold K or mouse to charge, release (or click) to shoot. */
  function handleShooting(dt) {
    if (screen !== SCREEN_PLAY) { charge = 0; wasShootHeld = false; return; }
    const held = input.shootHeldNow();
    const click = input.takeClick();
    if (click) {
      // A mouse click shoots at the clicked point with the current charge.
      const carrier = world.controlledPlayer();
      const hasBall = world.state.carrier !== null && world.state.players[world.state.carrier] === carrier;
      if (hasBall) {
        const power = Math.max(0.25, charge);
        world.shootBall('home', power, { x: click.x, y: click.y });
      }
      charge = 0;
      wasShootHeld = false;
      suppressRelease = true; // the matching mouse-up must not shoot again
      return;
    }
    if (held) {
      charge = input.charge(dt);
      wasShootHeld = true;
    } else if (wasShootHeld) {
      // K released: shoot toward the goal the Foxes attack.
      const carrier = world.controlledPlayer();
      const hasBall = world.state.carrier !== null && world.state.players[world.state.carrier] === carrier;
      if (hasBall && !suppressRelease) world.shootBall('home', Math.max(0.25, charge), null);
      charge = 0;
      wasShootHeld = false;
      suppressRelease = false;
    } else {
      charge = 0;
    }
  }

  function step(dt) {
    const dir = input.direction();
    const controlled = world.controlledPlayer();
    controlled.ax = dir.x;
    controlled.ay = dir.y;
    controlled.sprint = input.sprinting();
    decideMoves(world, dt);
    const events = world.step(dt, {
      sprint: input.sprinting(),
      aimX: input.aim().x,
      aimY: input.aim().y,
    });
    handleEvents(events);
    if (world.state.phase === PHASE_GOAL && screen === SCREEN_PLAY) screen = SCREEN_GOAL;
    if (world.state.phase === PHASE_PLAY && screen === SCREEN_GOAL) screen = SCREEN_PLAY;
    if (world.state.phase === PHASE_FULL_TIME) screen = SCREEN_FULL_TIME;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY || screen === SCREEN_GOAL) {
      while (accumulator >= STEP && (screen === SCREEN_PLAY || screen === SCREEN_GOAL)) {
        handleShooting(STEP);
        step(STEP);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      charge = 0;
    }
    const nowSeconds = now / 1000;
    renderer.draw(world.state, screen, {
      now: nowSeconds,
      commentary: nowSeconds < commentaryUntil ? commentary : '',
      charge: screen === SCREEN_PLAY ? charge : 0,
    });
  }

  // Leaving the tab pauses a running game rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  canvas.addEventListener('click', () => {
    audio.unlock();
    if (screen === SCREEN_TITLE) startMatch();
  });

  announce('Ember Cup. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
