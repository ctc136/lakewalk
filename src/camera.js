// Third-person chase camera: damped follow, pointer-drag orbit, wheel zoom,
// and two-stage terrain avoidance (occlusion pull-in + hard height floor).
import * as THREE from 'three';
import { terrainHeight } from './world.js';

const MIN_DIST = 2.2;
const MAX_DIST = 13;
const MIN_PITCH = -0.15; // radians; slightly below level
const MAX_PITCH = 1.25;
const FOLLOW_DAMP = 6; // higher = snappier
const HEAD_OFFSET = 1.45; // look at the chest/head, not the feet
const GROUND_CLEARANCE = 0.5;

export class ThirdPersonCamera {
  constructor(camera, target, domElement) {
    this.camera = camera;
    this.target = target; // Object3D to follow (character root)
    this.yaw = 0; // camera at +z of the character, who spawns facing the lake at -z
    this.pitch = 0.32;
    this.distance = 6;
    this.smoothedTarget = new THREE.Vector3();
    this.initialized = false;

    this._dragging = false;
    this._lastX = 0;
    this._lastY = 0;
    this._shake = null;

    domElement.addEventListener('pointerdown', (e) => {
      // The touch joystick and the jump/attack buttons own their own pointers.
      if (e.target.closest && e.target.closest('.joystick, .touch-btn')) return;
      this._dragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      domElement.setPointerCapture(e.pointerId);
    });
    domElement.addEventListener('pointermove', (e) => {
      if (!this._dragging) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this.yaw -= dx * 0.005;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004, MIN_PITCH, MAX_PITCH);
    });
    const endDrag = () => (this._dragging = false);
    domElement.addEventListener('pointerup', endDrag);
    domElement.addEventListener('pointercancel', endDrag);

    domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.distance = THREE.MathUtils.clamp(
          this.distance * Math.exp(e.deltaY * 0.001),
          MIN_DIST,
          MAX_DIST
        );
      },
      { passive: false }
    );
  }

  shake(intensity = 0.3, duration = 0.8) {
    this._shake = { t: duration, dur: duration, k: intensity };
  }

  update(dt) {
    const focus = this.target.position.clone();
    focus.y += HEAD_OFFSET;

    if (!this.initialized) {
      this.smoothedTarget.copy(focus);
      this.initialized = true;
    } else {
      const k = 1 - Math.exp(-FOLLOW_DAMP * dt);
      this.smoothedTarget.lerp(focus, k);
    }

    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch)
    );

    // Occlusion: march along the boom and pull the camera in front of any
    // terrain that would block the view of the character.
    let dist = this.distance;
    const probe = new THREE.Vector3();
    const STEPS = 10;
    for (let i = 1; i <= STEPS; i++) {
      const t = i / STEPS;
      probe.copy(this.smoothedTarget).addScaledVector(dir, this.distance * t);
      const ground = terrainHeight(probe.x, probe.z) + GROUND_CLEARANCE;
      if (probe.y < ground) {
        dist = Math.max(MIN_DIST * 0.6, this.distance * (i - 1) / STEPS);
        break;
      }
    }

    const desired = this.smoothedTarget.clone().addScaledVector(dir, dist);
    // Hard floor: never below the terrain even if the march missed a spike.
    const floor = terrainHeight(desired.x, desired.z) + GROUND_CLEARANCE * 0.6;
    if (desired.y < floor) desired.y = floor;

    if (this._shake) {
      this._shake.t -= dt;
      if (this._shake.t <= 0) {
        this._shake = null;
      } else {
        const f = (this._shake.t / this._shake.dur) * this._shake.k;
        desired.x += (Math.random() - 0.5) * f;
        desired.y += (Math.random() - 0.5) * f;
        desired.z += (Math.random() - 0.5) * f;
      }
    }

    this.camera.position.copy(desired);
    this.camera.lookAt(this.smoothedTarget);
  }
}
