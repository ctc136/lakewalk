// Game flow: START → PLAYING → WIN / GAMEOVER → restart (full world reset,
// no page reload). Owns the game HUD (villager counter, stamina bar, timer)
// and the overlay screens, styled to match the Phase 1 HUD.
import { GAME } from './config.js';
import { hideHint } from './hud.js';

const CSS = /* css */ `
.game-screen {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  background: rgba(8, 14, 22, 0.55);
  backdrop-filter: blur(5px);
  color: #e8f1f8;
  font-family: inherit;
  z-index: 20;
  text-align: center;
}
.game-screen h1 {
  margin: 0;
  font-size: clamp(34px, 11vw, 52px); /* shrinks so LAKE TERROR fits a phone */
  letter-spacing: 0.12em;
  text-shadow: 0 2px 18px rgba(0, 0, 0, 0.5);
}
.game-screen .sub { font-size: 17px; opacity: 0.9; max-width: 460px; line-height: 1.5; }
.game-screen .stats { font-size: 20px; }
.game-screen .prompt {
  margin-top: 10px;
  font-size: 15px;
  padding: 10px 22px;
  border: 1px solid rgba(235, 244, 250, 0.5);
  border-radius: 10px;
  animation: pulse 1.6s ease-in-out infinite;
}
@keyframes pulse { 50% { opacity: 0.45; } }
.game-screen.win h1 { color: #9fe6a0; }
.game-screen.lose h1 { color: #ff8a8a; }

.game-hud {
  position: fixed;
  top: 14px;
  left: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: #e8f1f8;
  z-index: 10;
  pointer-events: none;
}
.villager-counter {
  font-size: 22px;
  padding: 6px 14px;
  background: rgba(10, 20, 30, 0.55);
  border-radius: 10px;
  backdrop-filter: blur(4px);
  transition: transform 0.12s ease;
  width: max-content;
}
.villager-counter.pop { transform: scale(1.35); }
.game-timer {
  position: fixed;
  top: 18px;
  right: 16px;
  font-size: 18px;
  font-variant-numeric: tabular-nums;
  padding: 6px 12px;
  background: rgba(10, 20, 30, 0.55);
  border-radius: 10px;
  color: #e8f1f8;
  z-index: 10;
}
.stamina-wrap {
  position: fixed;
  bottom: 22px;
  left: 50%;
  transform: translateX(-50%);
  width: 220px;
  height: 12px;
  background: rgba(10, 20, 30, 0.6);
  border: 1px solid rgba(235, 244, 250, 0.35);
  border-radius: 7px;
  overflow: hidden;
  z-index: 10;
}
/* Phones: lift the bar above the joystick and buttons along the bottom. */
@media (pointer: coarse) {
  .stamina-wrap { bottom: 172px; width: min(220px, 50vw); }
}
.stamina-fill {
  height: 100%;
  width: 100%;
  background: linear-gradient(90deg, #7fd07f, #b8e07a);
  border-radius: 6px;
  transition: background 0.2s;
}
.stamina-fill.low { background: linear-gradient(90deg, #d0876f, #e0b27a); }
.hidden { display: none !important; }
.roar-banner {
  position: fixed;
  top: 18%;
  left: 50%;
  transform: translateX(-50%);
  font-size: 34px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: #ff6b6b;
  text-shadow: 0 0 22px rgba(255, 40, 40, 0.65), 0 2px 6px rgba(0, 0, 0, 0.8);
  z-index: 15;
  pointer-events: none;
  animation: roar 0.45s ease-out;
  white-space: nowrap;
}
@keyframes roar {
  0% { transform: translateX(-50%) scale(2.4); opacity: 0; }
  60% { transform: translateX(-50%) scale(0.95); opacity: 1; }
  100% { transform: translateX(-50%) scale(1); }
}
.roar-banner.fadeout { transition: opacity 0.6s; opacity: 0; }
`;

function div(className, html, parent = document.body) {
  const el = document.createElement('div');
  el.className = className;
  if (html) el.innerHTML = html;
  parent.appendChild(el);
  return el;
}

export class Game {
  constructor({ controller, npcs, spawn, effects }) {
    this.controller = controller;
    this.npcs = npcs;
    this.spawn = spawn;
    this.effects = effects;
    this.state = 'START';
    this.elapsed = 0;
    this.tagged = 0;
    this.hunter = null; // set by main.js in milestone 3
    this.onRestart = []; // extra reset hooks (hunter, effects)
    this.onFirstTag = []; // hunter spawn trigger

    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    this.hud = div('game-hud hidden');
    this.counterEl = div('villager-counter', '', this.hud);
    this.timerEl = div('game-timer hidden', '0:00');
    this.staminaWrap = div('stamina-wrap hidden');
    this.staminaFill = div('stamina-fill', '', this.staminaWrap);

    this.screen = div('game-screen');
    this._renderStart();

    const isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    this.beginHint = isTouch ? 'Tap to begin' : 'Press Enter to begin';
    this.restartHint = isTouch ? 'Tap to play again' : 'Press Enter to play again';

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Enter') return;
      if (this.state === 'START') this.begin();
      else if (this.state === 'WIN' || this.state === 'GAMEOVER') this.restart();
    });
    this.screen.addEventListener('pointerdown', () => {
      if (this.state === 'START') this.begin();
      else if (this.state === 'WIN' || this.state === 'GAMEOVER') this.restart();
    });

    this.controller.enabled = false;
    this._syncCounter();
  }

  _renderStart() {
    const isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    this.screen.className = 'game-screen';
    this.screen.innerHTML = `
      <h1>LAKE TERROR</h1>
      <div class="sub">Tag all <b>5 villagers</b> before the <b>Hunter</b> catches you.<br/>
      Sprinting drains stamina — corner villagers with it, or save it to escape.</div>
      <div class="sub">${
        isTouch
          ? 'Joystick: move (push far to run) · ATTACK button to tag · drag to look'
          : 'WASD move · Shift sprint · <b>F attack</b> · Space jump · drag to orbit'
      }</div>
      <div class="prompt">${isTouch ? 'Tap to begin' : 'Press Enter to begin'}</div>`;
    this.screen.classList.remove('hidden');
  }

  _fmtTime(s) {
    return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  }

  _syncCounter() {
    this.counterEl.textContent = `🧑 ×${this.npcs.aliveCount()}`;
  }

  counterPop() {
    this._syncCounter();
    this.counterEl.classList.add('pop');
    setTimeout(() => this.counterEl.classList.remove('pop'), 130);
  }

  begin() {
    this.state = 'PLAYING';
    hideHint();
    this.elapsed = 0;
    this.tagged = 0;
    this.screen.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.timerEl.classList.remove('hidden');
    this.staminaWrap.classList.remove('hidden');
    this.controller.enabled = true;
    this._syncCounter();
  }

  win() {
    if (this.state !== 'PLAYING') return;
    this.state = 'WIN';
    this._endScreen('win', 'VILLAGE TAGGED!', `All 5 villagers tagged in ${this._fmtTime(this.elapsed)}`);
  }

  gameOver() {
    if (this.state !== 'PLAYING') return;
    this.state = 'GAMEOVER';
    this._endScreen(
      'lose',
      'CAUGHT!',
      `The Hunter got you — ${this.tagged}/5 villagers tagged in ${this._fmtTime(this.elapsed)}`
    );
  }

  _endScreen(kind, title, stats) {
    this.controller.enabled = false;
    this.hud.classList.add('hidden');
    this.timerEl.classList.add('hidden');
    this.staminaWrap.classList.add('hidden');
    this.screen.className = `game-screen ${kind}`;
    this.screen.innerHTML = `
      <h1>${title}</h1>
      <div class="stats">${stats}</div>
      <div class="prompt">${this.restartHint}</div>`;
    this.screen.classList.remove('hidden');
  }

  // Full world reset, no page reload.
  restart() {
    this._catchTimer = null;
    this.effects.reset();
    this.npcs.respawnAll();
    this.controller.reset(this.spawn);
    this.elapsed = 0;
    this.tagged = 0;
    this.state = 'START';
    for (const fn of this.onRestart) fn();
    this.hud.classList.add('hidden');
    this.timerEl.classList.add('hidden');
    this.staminaWrap.classList.add('hidden');
    this._renderStart();
    this._syncCounter();
  }

  // Cone check in front of the player on the frame an attack starts.
  _attackCheck() {
    if (!this.controller.attackFired) return;
    const p = this.controller.root.position;
    const fwdX = Math.sin(this.controller.heading);
    const fwdZ = Math.cos(this.controller.heading);
    const cosHalf = Math.cos(((GAME.attackArcDeg / 2) * Math.PI) / 180);
    for (const v of this.npcs.villagers) {
      if (!v.alive) continue;
      const dx = v.root.position.x - p.x;
      const dz = v.root.position.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > GAME.attackRange) continue;
      if ((dx * fwdX + dz * fwdZ) / (d || 1e-6) < cosHalf) continue;
      this.tagVillager(v);
    }
  }

  showBanner(text, seconds = GAME.hunter.spawnCue) {
    const el = div('roar-banner', text);
    setTimeout(() => el.classList.add('fadeout'), (seconds - 0.6) * 1000);
    setTimeout(() => el.remove(), seconds * 1000);
  }

  // Hunter reached the player: freeze, let the swing read, then end.
  hunterCaught() {
    if (this.state !== 'PLAYING' || this._catchTimer != null) return;
    this.controller.enabled = false;
    this._catchTimer = 0.8;
  }

  tagVillager(v) {
    if (!v.alive || this.state !== 'PLAYING') return;
    v.alive = false; // AI stops; bonk owns the visuals from here
    this.tagged++;
    this.effects.poof(v.root.position);
    this.effects.bonk(v.root);
    this.counterPop();
    if (this.tagged === 1) for (const fn of this.onFirstTag) fn();
  }

  update(dt) {
    if (this.state !== 'PLAYING') return;
    this.elapsed += dt;
    if (this._catchTimer != null) {
      this._catchTimer -= dt;
      if (this._catchTimer <= 0) {
        this._catchTimer = null;
        this.gameOver();
      }
      return; // caught: no more attacks/win checks
    }
    this._attackCheck();
    this.timerEl.textContent = this._fmtTime(this.elapsed);
    const s = this.controller.stamina;
    this.staminaFill.style.width = `${(s * 100).toFixed(1)}%`;
    this.staminaFill.classList.toggle('low', this.controller.exhausted || s < 0.25);
    if (this.npcs.aliveCount() === 0) this.win();
  }
}
