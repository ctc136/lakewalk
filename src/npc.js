// Villager NPCs: two Mixamo rigs cloned via SkeletonUtils (plain .clone()
// breaks skinned meshes), driven by a WANDER → IDLE loop with a FLEE
// override when the player gets close. Terrain-following like the player,
// ankle-depth water limit, radius-based tree avoidance.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadRig } from './character.js';
import { terrainHeight, WATER_LEVEL } from './world.js';
import { mulberry32 } from './noise.js';
import { NPC, GAME } from './config.js';

const RIGS = [
  { mesh: `${import.meta.env.BASE_URL}models/npc-1/Idle.fbx`, clips: { walk: `${import.meta.env.BASE_URL}models/npc-1/Walking.fbx`, run: `${import.meta.env.BASE_URL}models/npc-1/Fast Run.fbx` }, height: 1.7 },
  { mesh: `${import.meta.env.BASE_URL}models/npc-2/Idle.fbx`, clips: { walk: `${import.meta.env.BASE_URL}models/npc-2/Walking.fbx`, run: `${import.meta.env.BASE_URL}models/npc-2/Fast Run.fbx` }, height: 1.72 },
];

const CLIP_NATURAL_SPEED = { walk: 1.5, run: 4.5 };
const FADE = 0.25;

function groundDepthOK(x, z) {
  return terrainHeight(x, z) > WATER_LEVEL - NPC.maxWadeDepth;
}

class Villager {
  constructor(scene, base, clips, pos, rng, trees) {
    this.root = new THREE.Group();
    this.root.name = 'npc';
    const body = SkeletonUtils.clone(base);
    this.root.add(body);
    this.root.position.copy(pos);
    this.root.position.y = terrainHeight(pos.x, pos.z);
    scene.add(this.root);

    this.mixer = new THREE.AnimationMixer(body);
    this.actions = {};
    for (const [name, clip] of Object.entries(clips)) {
      this.actions[name] = this.mixer.clipAction(clip);
    }

    this.rng = rng;
    this.trees = trees;
    this.alive = true;
    this.anim = '';
    this.waypoint = new THREE.Vector2();
    this.respawn(pos);
    // Start mixers at random clip offsets so villagers don't move in sync.
    this.mixer.update(rng() * 2);
  }

  respawn(pos) {
    this.alive = true;
    this.root.visible = true;
    this.root.scale.setScalar(1);
    this.root.position.copy(pos);
    this.root.position.y = terrainHeight(pos.x, pos.z);
    this.state = 'IDLE';
    this.heading = this.rng() * Math.PI * 2;
    this.root.rotation.y = this.heading;
    this.speed = 0;
    this.idleTimer = NPC.idleTimeMin + this.rng() * (NPC.idleTimeMax - NPC.idleTimeMin);
    this.stuckTimer = 0;
    this.zigTimer = 0;
    this.zigOffset = 0;
    this._fadeTo('idle');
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

  _pickWaypoint() {
    for (let tries = 0; tries < 20; tries++) {
      const a = this.rng() * Math.PI * 2;
      const r = NPC.wanderRadiusMin + this.rng() * (NPC.wanderRadiusMax - NPC.wanderRadiusMin);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = terrainHeight(x, z);
      if (y < WATER_LEVEL + 0.15 || y > 14) continue; // on the meadow, not water/rock
      this.waypoint.set(x, z);
      return true;
    }
    return false;
  }

  // Lateral push away from any tree trunk within avoid radius of the path.
  _avoidTrees(dirX, dirZ) {
    const px = this.root.position.x;
    const pz = this.root.position.z;
    let ax = 0;
    let az = 0;
    for (const t of this.trees) {
      const dx = px + dirX * 1.4 - t.x;
      const dz = pz + dirZ * 1.4 - t.z;
      const d2 = dx * dx + dz * dz;
      const rr = NPC.treeAvoidRadius + t.r;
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

  update(dt, playerPos) {
    if (!this.alive) return;
    const pos = this.root.position;
    const distToPlayer = Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z);

    // State transitions.
    if (this.state !== 'FLEE' && distToPlayer < NPC.fleeTriggerDist) {
      this.state = 'FLEE';
    } else if (this.state === 'FLEE' && distToPlayer > NPC.fleeSafeDist) {
      this.state = 'IDLE';
      this.idleTimer = 0.5 + this.rng(); // catch breath, then wander
    } else if (this.state === 'IDLE') {
      this.idleTimer -= dt;
      if (this.idleTimer <= 0) {
        this.state = this._pickWaypoint() ? 'WANDER' : 'IDLE';
        if (this.state === 'IDLE') this.idleTimer = 2;
      }
    } else if (this.state === 'WANDER') {
      if (Math.hypot(pos.x - this.waypoint.x, pos.z - this.waypoint.y) < NPC.waypointReach) {
        this.state = 'IDLE';
        this.idleTimer = NPC.idleTimeMin + this.rng() * (NPC.idleTimeMax - NPC.idleTimeMin);
      }
    }

    // Desired direction + speed per state.
    let targetSpeed = 0;
    let dirX = 0;
    let dirZ = 0;
    if (this.state === 'WANDER') {
      dirX = this.waypoint.x - pos.x;
      dirZ = this.waypoint.y - pos.z;
      const len = Math.hypot(dirX, dirZ) || 1;
      dirX /= len;
      dirZ /= len;
      targetSpeed = NPC.walkSpeed;
    } else if (this.state === 'FLEE') {
      dirX = pos.x - playerPos.x;
      dirZ = pos.z - playerPos.z;
      const len = Math.hypot(dirX, dirZ) || 1;
      dirX /= len;
      dirZ /= len;
      // Panicked zig-zag: periodic lateral swerve makes flight catchable by
      // cutting the corner rather than just outlasting them.
      this.zigTimer -= dt;
      if (this.zigTimer <= 0) {
        const Z = GAME.zigzag;
        this.zigTimer = Z.intervalMin + this.rng() * (Z.intervalMax - Z.intervalMin);
        this.zigOffset = (this.rng() * 2 - 1) * Z.angleMax;
      }
      const cos = Math.cos(this.zigOffset);
      const sin = Math.sin(this.zigOffset);
      [dirX, dirZ] = [dirX * cos - dirZ * sin, dirX * sin + dirZ * cos];
      // Stay in the bowl: past the meadow ring, bend the flight inward so
      // chases stay around the lake instead of straggling into the rim.
      const r = Math.hypot(pos.x, pos.z);
      if (r > 52) {
        const w = Math.min(1, (r - 52) / 12);
        dirX -= (pos.x / r) * w * 1.2;
        dirZ -= (pos.z / r) * w * 1.2;
        const dl = Math.hypot(dirX, dirZ) || 1;
        dirX /= dl;
        dirZ /= dl;
      }
      targetSpeed = NPC.fleeSpeed;
    }

    if (targetSpeed > 0) {
      [dirX, dirZ] = this._avoidTrees(dirX, dirZ);
      // Heading is damped — direction changes read as turns, not snaps.
      const targetHeading = Math.atan2(dirX, dirZ);
      let dh = targetHeading - this.heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      this.heading += dh * Math.min(1, NPC.turnSpeed * dt);
    }
    this.speed += THREE.MathUtils.clamp(targetSpeed - this.speed, -10 * dt, 8 * dt);
    if (this.speed < 0.02) this.speed = 0;
    this.root.rotation.y = this.heading;

    if (this.speed > 0) {
      const stepX = Math.sin(this.heading) * this.speed * dt;
      const stepZ = Math.cos(this.heading) * this.speed * dt;
      const nx = pos.x + stepX;
      const nz = pos.z + stepZ;
      const inWorld = Math.hypot(nx, nz) < 120;
      if (inWorld && groundDepthOK(nx, nz)) {
        pos.x = nx;
        pos.z = nz;
        this.stuckTimer = 0;
      } else if (this.state === 'FLEE') {
        // Blocked while fleeing: slide along the obstacle (try both sides).
        for (const side of [1, -1]) {
          const a = this.heading + side * Math.PI * 0.4;
          const sx = pos.x + Math.sin(a) * this.speed * dt;
          const sz = pos.z + Math.cos(a) * this.speed * dt;
          if (Math.hypot(sx, sz) < 120 && groundDepthOK(sx, sz)) {
            pos.x = sx;
            pos.z = sz;
            break;
          }
        }
      } else {
        // Walking into water/edge: abandon this waypoint.
        this.state = 'IDLE';
        this.idleTimer = 1;
      }
    }
    pos.y = terrainHeight(pos.x, pos.z);

    // Animation selection mirrors the player controller.
    if (this.speed > 0.1) {
      const name = this.state === 'FLEE' ? 'run' : 'walk';
      this._fadeTo(name);
      this.actions[name].timeScale = THREE.MathUtils.clamp(
        this.speed / CLIP_NATURAL_SPEED[name],
        0.6,
        1.7
      );
    } else {
      this._fadeTo('idle');
    }

    this.mixer.update(dt);
  }
}

// Spawn point on the meadow ring, away from the player spawn at (0, 30).
function pickSpawn(rng) {
  let x = 0;
  let z = 0;
  for (let tries = 0; tries < 40; tries++) {
    const a = rng() * Math.PI * 2;
    const r = NPC.wanderRadiusMin + rng() * (NPC.wanderRadiusMax - NPC.wanderRadiusMin);
    x = Math.cos(a) * r;
    z = Math.sin(a) * r;
    const y = terrainHeight(x, z);
    if (y > WATER_LEVEL + 0.2 && y < 12 && Math.hypot(x, z - 30) > 18) break;
  }
  return new THREE.Vector3(x, 0, z);
}

export async function createVillagers(scene, trees) {
  const rigs = await Promise.all(RIGS.map((r) => loadRig(r.mesh, r.clips, r.height)));
  const rng = mulberry32(8008);
  const villagers = [];
  for (let i = 0; i < NPC.count; i++) {
    const rig = rigs[i % rigs.length];
    villagers.push(new Villager(scene, rig.base, rig.clips, pickSpawn(rng), rng, trees));
  }
  return {
    villagers,
    update(dt, playerPos) {
      for (const v of villagers) v.update(dt, playerPos);
    },
    aliveCount() {
      return villagers.filter((v) => v.alive).length;
    },
    respawnAll() {
      const respawnRng = mulberry32(8008 + ((Math.random() * 1e6) | 0));
      for (const v of villagers) v.respawn(pickSpawn(respawnRng));
    },
  };
}
