// The Hunter: a bigger monster that spawns at the far shore on the first tag
// and relentlessly pursues the player with light path prediction. Same
// terrain rules as villagers (ankle wading, tree avoidance, damped heading).
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadRig } from './character.js';
import { terrainHeight, WATER_LEVEL } from './world.js';
import { GAME, NPC } from './config.js';

const RIG = {
  mesh: '/models/hunter/Idle.fbx',
  clips: {
    walk: '/models/hunter/Walking.fbx',
    run: '/models/hunter/Fast Run.fbx',
    attack: '/models/npc-1/Attack.fbx', // shared Mixamo skeleton naming
  },
  height: 2.6, // bigger than the 1.8 player
};

const PLAYER_RUN_SPEED = 5.4; // controller.js RUN_SPEED
const CLIP_NATURAL_SPEED = { walk: 1.5, run: 4.5 };
const FADE = 0.25;

export class Hunter {
  constructor(scene, base, clips, trees) {
    this.scene = scene;
    this.trees = trees;
    this.root = new THREE.Group();
    this.root.name = 'hunter';
    const body = SkeletonUtils.clone(base);
    this.root.add(body);
    this.root.visible = false;
    scene.add(this.root);

    this.mixer = new THREE.AnimationMixer(body);
    this.actions = {};
    for (const [name, clip] of Object.entries(clips)) {
      this.actions[name] = this.mixer.clipAction(clip);
    }
    this.actions.attack.setLoop(THREE.LoopOnce);
    this.actions.attack.clampWhenFinished = true;

    this.active = false;
    this.attacking = false;
    this.anim = '';
    this.heading = 0;
    this.speed = 0;
  }

  _fadeTo(name) {
    if (this.anim === name) return;
    const prev = this.actions[this.anim];
    const next = this.actions[name];
    next.enabled = true;
    next.reset().play();
    if (prev) prev.crossFadeTo(next, FADE, false);
    this.anim = name;
  }

  // Far shore: across the lake from the player, on the waterline.
  spawn(playerPos) {
    const a = Math.atan2(-playerPos.x, -playerPos.z); // opposite azimuth
    const r = 26;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    this.root.position.set(x, terrainHeight(x, z), z);
    this.heading = Math.atan2(playerPos.x - x, playerPos.z - z);
    this.root.rotation.y = this.heading;
    this.speed = 0;
    this.active = true;
    this.attacking = false;
    this.root.visible = true;
    this._fadeTo('idle');
  }

  despawn() {
    this.active = false;
    this.attacking = false;
    this.root.visible = false;
    this.speed = 0;
  }

  distanceTo(pos) {
    return Math.hypot(this.root.position.x - pos.x, this.root.position.z - pos.z);
  }

  _passable(x, z) {
    return (
      Math.hypot(x, z) < 130 &&
      terrainHeight(x, z) > WATER_LEVEL - GAME.hunter.maxWadeDepth
    );
  }

  _avoidTrees(dirX, dirZ) {
    const px = this.root.position.x;
    const pz = this.root.position.z;
    let ax = 0;
    let az = 0;
    for (const t of this.trees) {
      const dx = px + dirX * 1.8 - t.x;
      const dz = pz + dirZ * 1.8 - t.z;
      const d2 = dx * dx + dz * dz;
      const rr = NPC.treeAvoidRadius + t.r + 0.3; // beefier frame, wider berth
      if (d2 < rr * rr && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        ax += (dx / d) * (1 - d / rr);
        az += (dz / d) * (1 - d / rr);
      }
    }
    if (ax === 0 && az === 0) return [dirX, dirZ];
    const nx = dirX + ax * 1.6;
    const nz = dirZ + az * 1.6;
    const len = Math.hypot(nx, nz) || 1;
    return [nx / len, nz / len];
  }

  // Returns true the frame the catch attack starts.
  update(dt, playerPos, playerVel) {
    if (!this.active) return false;
    this.mixer.update(dt);
    if (this.attacking) return false;

    const pos = this.root.position;
    const dist = this.distanceTo(playerPos);

    // Caught: plant and swing; game.js ends the run.
    if (dist < GAME.hunter.catchDist) {
      this.attacking = true;
      this.speed = 0;
      this.heading = Math.atan2(playerPos.x - pos.x, playerPos.z - pos.z);
      this.root.rotation.y = this.heading;
      this._fadeTo('attack');
      return true;
    }

    // Pursue the predicted player position.
    const tx = playerPos.x + playerVel.x * GAME.hunter.predictTime;
    const tz = playerPos.z + playerVel.z * GAME.hunter.predictTime;
    let dirX = tx - pos.x;
    let dirZ = tz - pos.z;
    const len = Math.hypot(dirX, dirZ) || 1;
    dirX /= len;
    dirZ /= len;
    [dirX, dirZ] = this._avoidTrees(dirX, dirZ);

    const targetHeading = Math.atan2(dirX, dirZ);
    let dh = targetHeading - this.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this.heading += dh * Math.min(1, NPC.turnSpeed * dt);
    this.root.rotation.y = this.heading;

    const H = GAME.hunter;
    const band = THREE.MathUtils.clamp((dist - H.nearDist) / (H.farDist - H.nearDist), 0, 1);
    const maxSpeed = PLAYER_RUN_SPEED * THREE.MathUtils.lerp(H.speedNear, H.speedFar, band);
    this.speed += THREE.MathUtils.clamp(maxSpeed - this.speed, -12 * dt, 9 * dt);

    const step = this.speed * dt;
    const nx = pos.x + Math.sin(this.heading) * step;
    const nz = pos.z + Math.cos(this.heading) * step;
    if (this._passable(nx, nz)) {
      pos.x = nx;
      pos.z = nz;
    } else {
      // Blocked (deep water/world edge): slide along whichever side angle
      // is passable and gets closest to the player.
      let best = null;
      let bestD = Infinity;
      for (const off of [0.35, -0.35, 0.6, -0.6, 0.85, -0.85]) {
        const a = this.heading + off * Math.PI;
        const sx = pos.x + Math.sin(a) * step;
        const sz = pos.z + Math.cos(a) * step;
        if (!this._passable(sx, sz)) continue;
        const d = Math.hypot(sx - playerPos.x, sz - playerPos.z);
        if (d < bestD) {
          bestD = d;
          best = [sx, sz];
        }
      }
      if (best) {
        pos.x = best[0];
        pos.z = best[1];
      }
    }
    pos.y = terrainHeight(pos.x, pos.z);

    // Locomotion anim.
    if (this.speed > 0.2) {
      const name = this.speed > 2.4 ? 'run' : 'walk';
      this._fadeTo(name);
      this.actions[name].timeScale = THREE.MathUtils.clamp(this.speed / CLIP_NATURAL_SPEED[name], 0.6, 1.8);
    } else {
      this._fadeTo('idle');
    }
    return false;
  }
}

export async function loadHunter(scene, trees) {
  const { base, clips } = await loadRig(RIG.mesh, RIG.clips, RIG.height);
  return new Hunter(scene, base, clips, trees);
}
