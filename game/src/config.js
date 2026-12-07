// Ember Cup — every tuning number, colour and layout constant in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

// The pitch sits inside the stands. Goals stand on the left and right ends.
export const PITCH = { x: 110, y: 130, width: 1060, height: 460 };
export const GOAL = { halfHeight: 62, depth: 26, post: 5 };
export const GOAL_LINE_LEFT = PITCH.x;
export const GOAL_LINE_RIGHT = PITCH.x + PITCH.width;
export const CENTRE = { x: PITCH.x + PITCH.width / 2, y: PITCH.y + PITCH.height / 2 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match lasts two minutes; ?quick=1 shortens it to 20 s for testing. */
export const MATCH_SECONDS = 120;
export const QUICK_MATCH_SECONDS = 20;

/** How long the goal celebration holds play before the next kickoff. */
export const CELEBRATION_SECONDS = 2.6;

export const BALL = {
  radius: 9,
  friction: 0.55, // per-second velocity decay factor while rolling
  airFriction: 0.12,
  maxSpeed: 980,
  passSpeed: 560,
  shotSpeed: 720,
  shotSpeedMax: 1080,
  dribbleSpeed: 250,
  gravity: 1500, // pulls a rising (shot) ball back down
  bounce: 0.55,
};

export const PLAYER = {
  radius: 15,
  walkSpeed: 235,
  sprintSpeed: 330,
  accel: 1900,
  staminaMax: 100,
  staminaDrain: 34, // per second while sprinting
  staminaRegen: 22, // per second while not sprinting
  staminaMinSprint: 12, // need at least this much to start a sprint
  kickCooldown: 0.35,
};

export const TEAMS = {
  home: {
    id: 'home',
    name: 'Cinder Foxes',
    short: 'FOX',
    kit: '#ff7a1a',
    kitTrim: '#ffd166',
    shorts: '#7a2e00',
    attackDir: 1, // attacks the right-hand goal
  },
  away: {
    id: 'away',
    name: 'Northgate Rovers',
    short: 'ROV',
    kit: '#14b8a6',
    kitTrim: '#a7f3d0',
    shorts: '#0f3d3e',
    attackDir: -1, // attacks the left-hand goal
  },
};

// Formation spots, as fractions of the pitch (0..1 along each axis) measured
// from the team's own goal line, so the same table serves both teams.
// Roles: 0 goalkeeper, 1-2 defenders, 3-4 forwards.
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5 },
  { role: 'DF', x: 0.28, y: 0.26 },
  { role: 'DF', x: 0.28, y: 0.74 },
  { role: 'FW', x: 0.58, y: 0.34 },
  { role: 'FW', x: 0.58, y: 0.66 },
];

export const PALETTE = {
  page: '#0b1220',
  stand: '#1c2436',
  standLine: '#2c3750',
  pitch: '#2f9e44',
  pitchAlt: '#2a8f3d',
  pitchLine: '#e8f5e9',
  pitchGlow: '#57cc6a',
  ball: '#f8fafc',
  ballPatch: '#1f2937',
  text: '#f1f5f9',
  muted: '#94a3b8',
  panel: 'rgba(8, 15, 30, 0.88)',
  panelEdge: '#334155',
  gold: '#fbbf24',
  home: '#ff7a1a',
  away: '#14b8a6',
  highlight: '#fde047',
  danger: '#ef4444',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best (biggest winning margin) is kept between visits (this browser only). */
export const BEST_KEY = 'ember-cup.best-margin';
