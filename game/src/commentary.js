// One-line match commentary for every event the world reports. Lines are
// picked from the seeded match RNG so a replay reads the same way twice.

const GOAL_LINES = [
  'GOAL! The crowd erupts as the net ripples!',
  'GOAL! A finish worth the ticket alone!',
  'GOAL! The keeper had no chance on that one!',
  'GOAL! The stands are bouncing — what a strike!',
];

const SAVE_LINES = [
  'What a save! The keeper smothers it!',
  'Denied! The keeper reads it all the way!',
  'Huge stop at the near post!',
];

const SHOT_LINES = [
  'A shot flies in!',
  'He pulls the trigger!',
  'A rocket toward goal!',
];

const TACKLE_LINES = [
  'A crunching tackle wins it back!',
  'Won cleanly in the challenge!',
  'A perfectly timed steal!',
];

const FULL_TIME_LINES = {
  WIN: 'Full time — the Foxes take the Ember Cup night!',
  DRAW: 'Full time — honours even under the lights.',
  LOSS: 'Full time — the Rovers steal it at the death.',
};

/** Pick a line for an event. `random` is the match RNG; `result` is WIN/DRAW/LOSS. */
export function commentaryFor(event, random, result) {
  switch (event.type) {
    case 'goal': return random.pick(GOAL_LINES);
    case 'save': return random.pick(SAVE_LINES);
    case 'shot': return random.pick(SHOT_LINES);
    case 'tackle': return random.pick(TACKLE_LINES);
    case 'fulltime': return FULL_TIME_LINES[result] ?? 'Full time.';
    case 'kickoff': return 'Kickoff — the Ember Cup is underway.';
    default: return '';
  }
}
