// Character controller: camera-relative locomotion, analytic terrain
// following, jump physics, lake boundary, and the animation state machine.
import * as THREE from 'three';
import { terrainHeight, WATER_LEVEL } from './world.js';
import { getMoveVector, isRunning, consumeJump, consumeAttack } from './input.js';
import { GAME } from './config.js';

const WALK_SPEED = 2.1;
const RUN_SPEED = 5.4;
const ACCEL = 12; // m/s^2 toward target speed
const TURN_SPEED = 11; // rad/s damping toward heading
const GRAVITY = 22;
const JUMP_VELOCITY = 7.2;
const FADE = 0.2;
// Natural forward speeds of the Mixamo clips (measured by eye) so feet
// roughly match ground speed when we scale playback.
const CLIP_NATURAL_SPEED = { walk: 1.6, run: 4.2 };
const WORLD_LIMIT = 135; // soft wall before the terrain plane runs out
const MAX_WADE_DEPTH = 0.45; // knee height: how deep the character may wade

export class CharacterController {
  constructor(character) {
    this.root = character.root;
    this.mixer = character.mixer;
    this.actions = character.actions;

    this.velocity = new THREE.Vector3();
    this.speed = 0;
    this.heading = this.root.rotation.y;
    this.verticalVelocity = 0;
    this.grounded = true;
    this.state = '';
    // Game hooks: when disabled the controller ignores input (start/end
    // screens). Stamina gates sprinting; exhausted = walk until recovery.
    this.enabled = true;
    this.stamina = 1;
    this.exhausted = false;
    this._regenWait = 0;
    // Attack: cooldown gate + animation lock; attackFired is true for the
    // single frame the swing starts (game.js does the cone check on it).
    this.attackCooldown = 0;
    this.attackLock = 0;
    this.attackFired = false;
    if (this.actions.attack) {
      this.actions.attack.setLoop(THREE.LoopOnce);
    }

    this.actions.jump.setLoop(THREE.LoopOnce);
    this.actions.jump.clampWhenFinished = true;

    this._fadeTo('idle');
  }

  reset(spawn, heading = Math.PI) {
    this.root.position.copy(spawn);
    this.root.position.y = terrainHeight(spawn.x, spawn.z);
    this.heading = heading;
    this.root.rotation.y = heading;
    this.speed = 0;
    this.verticalVelocity = 0;
    this.grounded = true;
    this.stamina = 1;
    this.exhausted = false;
    this._fadeTo('idle');
  }

  _fadeTo(name) {
    if (this.state === name) return;
    const prev = this.actions[this.state];
    const next = this.actions[name];
    next.enabled = true;
    next.reset().play();
    if (prev) prev.crossFadeTo(next, FADE, false);
    this.state = name;
  }

  update(dt, camera) {
    const move = this.enabled ? getMoveVector() : { x: 0, y: 0 };
    if (!this.enabled) {
      consumeJump(); // drain queued inputs while screens are up
      consumeAttack();
    }
    const hasInput = move.x !== 0 || move.y !== 0;

    // Attack trigger: gated by cooldown, not while airborne.
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.attackLock = Math.max(0, this.attackLock - dt);
    this.attackFired = false;
    if (this.enabled && consumeAttack() && this.attackCooldown === 0 && this.grounded) {
      this.attackCooldown = GAME.attackCooldown;
      const clipDur = this.actions.attack ? this.actions.attack.getClip().duration : 0.8;
      this.attackLock = Math.min(0.9, clipDur);
      this.attackFired = true;
    }

    // Stamina: sprint drains; Shift while exhausted = tired jog (slower, no
    // regen — pushing blocks recovery); release Shift to refill.
    const wantsRun = isRunning() && hasInput;
    const running = wantsRun && !this.exhausted && this.stamina > 0;
    const ST = GAME.stamina;
    if (running && this.speed > WALK_SPEED * 0.9) {
      this.stamina = Math.max(0, this.stamina - ST.drainPerSec * dt);
      this._regenWait = ST.regenDelay;
      if (this.stamina === 0) this.exhausted = true;
    } else if (wantsRun) {
      this._regenWait = ST.regenDelay; // jogging tired: no recovery
    } else {
      this._regenWait -= dt;
      if (this._regenWait <= 0) this.stamina = Math.min(1, this.stamina + ST.regenPerSec * dt);
    }
    if (this.exhausted && this.stamina >= ST.recoverAt) this.exhausted = false;
    this.tiredJogging = wantsRun && !running;

    // Camera-relative move direction on the ground plane.
    const moveDir = new THREE.Vector3();
    if (hasInput) {
      const fwd = new THREE.Vector3();
      camera.getWorldDirection(fwd);
      fwd.y = 0;
      fwd.normalize();
      // fwd × up = camera-right on the ground plane
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
      moveDir.addScaledVector(fwd, move.y).addScaledVector(right, move.x);
      if (moveDir.lengthSq() > 0) moveDir.normalize();
    }

    // Speed eases toward target; direction changes are instant but heading
    // (visual rotation) is damped, which reads as natural turning.
    let targetSpeed = hasInput
      ? running
        ? RUN_SPEED
        : this.tiredJogging
          ? GAME.stamina.tiredJogSpeed
          : WALK_SPEED
      : 0;
    if (this.attackLock > 0) targetSpeed = Math.min(targetSpeed, WALK_SPEED * 0.4); // plant feet to swing
    const rate = ACCEL * dt;
    this.speed += THREE.MathUtils.clamp(targetSpeed - this.speed, -rate * 2, rate);
    if (this.speed < 0.01) this.speed = 0;

    if (hasInput) {
      const targetHeading = Math.atan2(moveDir.x, moveDir.z);
      let delta = targetHeading - this.heading;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      this.heading += delta * Math.min(1, TURN_SPEED * dt);
      this.velocity.set(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(this.speed);
    } else {
      this.velocity.set(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(this.speed);
    }
    this.root.rotation.y = this.heading;

    const pos = this.root.position;
    const prevX = pos.x;
    const prevZ = pos.z;
    pos.x += this.velocity.x * dt;
    pos.z += this.velocity.z * dt;

    // Soft world boundary: don't walk off the edge of the terrain plane.
    const d = Math.hypot(pos.x, pos.z);
    if (d > WORLD_LIMIT) {
      const s = WORLD_LIMIT / d;
      pos.x *= s;
      pos.z *= s;
    }

    // Lake boundary: gentle push-back once the water is past knee depth.
    const groundHere = terrainHeight(pos.x, pos.z);
    if (groundHere < WATER_LEVEL - MAX_WADE_DEPTH) {
      pos.x = prevX;
      pos.z = prevZ;
      // Nudge outward so the character doesn't stick to the boundary.
      const out = Math.hypot(pos.x, pos.z) || 1;
      pos.x += (pos.x / out) * 1.2 * dt;
      pos.z += (pos.z / out) * 1.2 * dt;
      this.speed = Math.min(this.speed, WALK_SPEED * 0.5);
    }

    // Vertical: terrain following + jump physics.
    const ground = terrainHeight(pos.x, pos.z);
    if (this.grounded && consumeJump()) {
      this.grounded = false;
      this.verticalVelocity = JUMP_VELOCITY;
      this._fadeTo('jump');
    }
    if (this.grounded) {
      pos.y = ground;
    } else {
      this.verticalVelocity -= GRAVITY * dt;
      pos.y += this.verticalVelocity * dt;
      if (pos.y <= ground && this.verticalVelocity <= 0) {
        pos.y = ground;
        this.grounded = true;
        this.verticalVelocity = 0;
      }
    }

    // Animation state selection. The attack lock owns the rig while active.
    if (this.attackLock > 0 && this.grounded) {
      this._fadeTo('attack');
    } else if (!this.grounded) {
      this._fadeTo('jump');
    } else if (this.speed > 0.15) {
      // Pick the clip by actual speed so the tired jog uses a slowed run.
      const name = this.speed > WALK_SPEED + 0.5 ? 'run' : 'walk';
      this._fadeTo(name);
      // Scale playback so stride matches ground speed (anti foot-slide).
      const action = this.actions[name];
      action.timeScale = THREE.MathUtils.clamp(this.speed / CLIP_NATURAL_SPEED[name], 0.6, 1.8);
    } else {
      this._fadeTo('idle');
    }

    this.mixer.update(dt);
  }
}
