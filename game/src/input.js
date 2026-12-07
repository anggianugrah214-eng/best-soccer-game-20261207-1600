// Keyboard and mouse input. The game reads a snapshot each frame: a move
// vector, whether sprint is held, and one-shot actions (pass, shoot, cycle,
// pause, mute, help, restart) that the loop consumes once via takeActions().

export const ACTION_CONFIRM = 1 << 0;
export const ACTION_PAUSE = 1 << 1;
export const ACTION_CYCLE = 1 << 2;
export const ACTION_MUTE = 1 << 3;
export const ACTION_HELP = 1 << 4;
export const ACTION_RESTART = 1 << 5;
export const ACTION_PASS = 1 << 6;

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let mouse = { x: 0, y: 0, down: false, clicked: false, clickX: 0, clickY: 0 };
  let shootHeld = false;
  let shootHeldTime = 0;

  function canvasPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = 1280 / rect.width;
    const scaleY = 720 / rect.height;
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Tab') { e.preventDefault(); actions |= ACTION_CYCLE; }
    if (e.code === 'Space' || e.code === 'KeyJ') {
      e.preventDefault();
      if (!e.repeat) actions |= ACTION_PASS;
    }
    if (e.code === 'KeyK') { if (!e.repeat) shootHeld = true; }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) actions |= ACTION_PAUSE; }
    if (e.code === 'KeyM') { if (!e.repeat) actions |= ACTION_MUTE; }
    if (e.code === 'KeyH') { if (!e.repeat) actions |= ACTION_HELP; }
    if (e.code === 'KeyR') { if (!e.repeat) actions |= ACTION_RESTART; }
    if (e.code === 'Enter') { if (!e.repeat) actions |= ACTION_CONFIRM; }
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'KeyK') shootHeld = false;
  });
  window.addEventListener('blur', () => { keys.clear(); shootHeld = false; });

  canvas.addEventListener('mousemove', (e) => {
    const p = canvasPoint(e.clientX, e.clientY);
    mouse.x = p.x; mouse.y = p.y;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = canvasPoint(e.clientX, e.clientY);
    mouse.down = true;
    mouse.clicked = true;
    mouse.clickX = p.x; mouse.clickY = p.y;
    shootHeld = true;
  });
  window.addEventListener('mouseup', () => { mouse.down = false; shootHeld = false; });

  return {
    /** Move vector for this frame, normalised, in logical pitch coordinates. */
    direction() {
      let x = 0;
      let y = 0;
      for (const code of keys) {
        const v = MOVE_KEYS[code];
        if (v) { x += v[0]; y += v[1]; }
      }
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    sprinting() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },
    /** Aim direction: movement keys, else toward the goal the team attacks. */
    aim() {
      const d = this.direction();
      return d.x !== 0 || d.y !== 0 ? d : { x: 1, y: 0 };
    },
    /** One-shot actions since the last call; cleared on read. */
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
    /** Mouse state for click-to-shoot. `clicked` is consumed on read. */
    takeClick() {
      const c = mouse.clicked ? { x: mouse.clickX, y: mouse.clickY } : null;
      mouse.clicked = false;
      return c;
    },
    mousePosition() { return { x: mouse.x, y: mouse.y }; },
    shootHeldNow() { return shootHeld; },
    /** How long the shot button has been held, in seconds (charge 0..1). */
    charge(dt) {
      if (shootHeld) shootHeldTime = Math.min(1, shootHeldTime + dt / 0.9);
      else shootHeldTime = 0;
      return shootHeldTime;
    },
    /** True on the frame the shot button is released after being held. */
    shootReleased() {
      return false; // release is tracked by main.js via shootHeldNow transitions
    },
  };
}
