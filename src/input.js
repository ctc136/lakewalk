// Unified input: keyboard now, virtual joystick feeds the same state later.
// Move vector is in "input space": x = strafe right, y = forward.

const keys = new Set();
let jumpQueued = false;
let attackQueued = false;
let firstInputFired = false;
const firstInputListeners = [];

// Virtual joystick contribution (set by the touch UI in src/hud.js).
export const touchState = { x: 0, y: 0, active: false, run: false, jump: false, attack: false };

function fireFirstInput() {
  if (firstInputFired) return;
  firstInputFired = true;
  for (const fn of firstInputListeners) fn();
}

export function onFirstInput(fn) {
  if (firstInputFired) fn();
  else firstInputListeners.push(fn);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') jumpQueued = true;
  if (e.code === 'KeyF') attackQueued = true;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
    fireFirstInput();
  }
});

window.addEventListener('keyup', (e) => keys.delete(e.code));

// Keys stuck "down" when the tab loses focus mid-press are a classic bug.
window.addEventListener('blur', () => keys.clear());

export function notifyTouchInput() {
  fireFirstInput();
}

export function getMoveVector() {
  let x = 0;
  let y = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (touchState.active) {
    x += touchState.x;
    y += touchState.y;
  }
  const len = Math.hypot(x, y);
  if (len > 1) {
    x /= len;
    y /= len;
  }
  return { x, y };
}

export function isRunning() {
  return keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.run;
}

export function consumeJump() {
  const j = jumpQueued || touchState.jump;
  jumpQueued = false;
  touchState.jump = false;
  return j;
}

export function consumeAttack() {
  const a = attackQueued || touchState.attack;
  attackQueued = false;
  touchState.attack = false;
  return a;
}
