// Headless logic check for world.js: kickoff, goal detection, full time.
// Run: node --input-type=module -e "$(cat check_world.mjs)" — or simply:
//   node check_world.mjs
import { createRandom } from './game/src/random.js';
import { createWorld, PHASE_FULL_TIME, PHASE_GOAL } from './game/src/world.js';
import { STEP } from './game/src/config.js';

let failures = 0;
function check(name, ok) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failures += 1;
}

const world = createWorld(createRandom(7));
const s = world.state;
check('kickoff: 10 players', s.players.length === 10);
check('kickoff: score 0-0', s.score.home === 0 && s.score.away === 0);
check('kickoff: clock 0', s.clock === 0);
check('kickoff: home has the ball', s.possession === 'home' && s.carrier !== null);

// Drive a goal: put the home carrier by the goal and shoot.
world.step(STEP, {});
const carrier = world.controlledPlayer();
carrier.x = 1010; carrier.y = 360;
s.ball.x = carrier.x + 26; s.ball.y = carrier.y;
const shot = world.shootBall('home', 0.9, { x: 1180, y: 350 });
check('shoot returns true', shot === true);
let goaled = false;
for (let i = 0; i < 120; i++) {
  world.step(STEP, {});
  if (s.phase === PHASE_GOAL) { goaled = true; break; }
}
check('goal detected, score 1-0', goaled && s.score.home === 1);
check('goal phase is celebration', s.phase === PHASE_GOAL);

// Celebration ends in a fresh kickoff for the conceding team.
for (let i = 0; i < 200; i++) {
  world.step(STEP, {});
  if (s.phase === 'play') break;
}
check('kickoff resumes after celebration', s.phase === 'play' && s.possession === 'away');

// Full time: a quick match ends at 20 s.
const quick = createWorld(createRandom(3), { quick: true });
const qs = quick.state;
for (let i = 0; i < 60 * 21; i++) quick.step(STEP, {});
check('quick match reaches full time', qs.phase === PHASE_FULL_TIME && qs.clock === 20);

// Pass: the carrier can lay it off to a teammate.
const w2 = createWorld(createRandom(11));
w2.step(STEP, {});
const c2 = w2.controlledPlayer();
const before = w2.state.stats.passes.home;
const passed = w2.passBall(1, 0);
check('pass succeeds and counts', passed === true && w2.state.stats.passes.home === before + 1);

console.log(failures === 0 ? 'ALL LOGIC CHECKS PASSED' : `${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
