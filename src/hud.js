// HUD overlay: controls hint (fades after first input), attribution line,
// and a virtual joystick + jump button on touch devices.
import { touchState, notifyTouchInput, onFirstInput } from './input.js';

const CSS = /* css */ `
.hud-hint {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 18px;
  border-radius: 10px;
  background: rgba(10, 20, 30, 0.55);
  color: #e8f1f8;
  font-size: 14px;
  letter-spacing: 0.02em;
  backdrop-filter: blur(4px);
  transition: opacity 1.6s ease;
  pointer-events: none;
  white-space: nowrap;
}
.hud-hint.fade { opacity: 0; }
.hud-credit {
  position: fixed;
  right: 10px;
  bottom: 8px;
  color: rgba(235, 244, 250, 0.75);
  font-size: 11px;
  pointer-events: none;
  text-shadow: 0 1px 2px rgba(0,0,0,0.4);
}
.joystick {
  position: fixed;
  left: 28px;
  bottom: 28px;
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background: rgba(10, 20, 30, 0.30);
  border: 2px solid rgba(235, 244, 250, 0.4);
  touch-action: none;
}
.joystick-knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgba(235, 244, 250, 0.55);
  transform: translate(-50%, -50%);
}
.attack-btn {
  position: fixed;
  right: 120px;
  bottom: 30px;
  width: 88px;
  height: 88px;
  border-radius: 50%;
  background: rgba(120, 30, 30, 0.45);
  border: 2px solid rgba(255, 200, 200, 0.55);
  color: #ffe8e8;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.jump-btn {
  position: fixed;
  right: 32px;
  bottom: 44px;
  width: 76px;
  height: 76px;
  border-radius: 50%;
  background: rgba(10, 20, 30, 0.35);
  border: 2px solid rgba(235, 244, 250, 0.4);
  color: #e8f1f8;
  font-size: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
/* Phones: the credit line wraps across the whole bottom edge and runs into
   the controls and the stamina bar, so it stays desktop-only. */
@media (pointer: coarse) {
  .hud-credit { display: none; }
  /* The one-line hint is wider than a phone, so let it wrap and keep it
     16px inside each edge, centered. */
  .hud-hint {
    left: 16px;
    right: 16px;
    transform: none;
    width: fit-content;
    margin: 0 auto;
    white-space: normal;
    text-align: center;
    font-size: 13px;
    line-height: 1.4;
  }
}
.hud-hint.off { display: none; }
`;

let hintEl = null;

// Called when a round starts: the HUD counter and timer take the top edge,
// and the start screen already lists the controls, so the hint goes away.
export function hideHint() {
  if (hintEl) hintEl.classList.add('off');
}

export function createHUD() {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const hint = document.createElement('div');
  hint.className = 'hud-hint';
  const isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  hint.textContent = isTouch
    ? 'Joystick: move (push far to run) · ATTACK to tag · JUMP · drag to look'
    : 'WASD move · Shift run · F attack · Space jump · drag to orbit · scroll to zoom';
  document.body.appendChild(hint);

  onFirstInput(() => {
    setTimeout(() => hint.classList.add('fade'), 1800);
  });
  hintEl = hint;

  const credit = document.createElement('div');
  credit.className = 'hud-credit';
  credit.textContent = 'Character & animations: Mixamo (Adobe) — "Old Man" · world: procedural';
  document.body.appendChild(credit);

  if (isTouch) createTouchControls();
}

function createTouchControls() {
  const stick = document.createElement('div');
  stick.className = 'joystick';
  const knob = document.createElement('div');
  knob.className = 'joystick-knob';
  stick.appendChild(knob);
  document.body.appendChild(stick);

  const RADIUS = 60;
  let pointerId = null;

  const setKnob = (dx, dy) => {
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  };

  stick.addEventListener('pointerdown', (e) => {
    pointerId = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    notifyTouchInput();
    e.stopPropagation();
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    const rect = stick.getBoundingClientRect();
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx *= RADIUS / len;
      dy *= RADIUS / len;
    }
    setKnob(dx, dy);
    const nx = dx / RADIUS;
    const ny = dy / RADIUS;
    touchState.x = nx;
    touchState.y = -ny; // screen-up = forward
    touchState.active = true;
    touchState.run = Math.hypot(nx, ny) > 0.85;
    e.stopPropagation();
  });
  const release = (e) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    touchState.x = 0;
    touchState.y = 0;
    touchState.active = false;
    touchState.run = false;
    setKnob(0, 0);
  };
  stick.addEventListener('pointerup', release);
  stick.addEventListener('pointercancel', release);

  const jump = document.createElement('button');
  jump.className = 'jump-btn touch-btn'; // touch-btn class = camera ignores it
  jump.textContent = 'JUMP';
  document.body.appendChild(jump);
  jump.addEventListener('pointerdown', (e) => {
    touchState.jump = true;
    notifyTouchInput();
    e.stopPropagation();
  });

  const attack = document.createElement('button');
  attack.className = 'attack-btn touch-btn';
  attack.textContent = 'ATTACK';
  document.body.appendChild(attack);
  attack.addEventListener('pointerdown', (e) => {
    touchState.attack = true;
    notifyTouchInput();
    e.stopPropagation();
  });
}
