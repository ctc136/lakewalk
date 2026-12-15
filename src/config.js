// All tunables in one place. Tweak freely.
//
// Playtest override: ?tune=NPC.fleeSpeed:4.0,GAME.stamina.drainPerSec:0.25
// (dot-path into the exported objects; numbers only). Used by the balance
// harness; harmless in normal play.

export const POST = {
  enabled: true, // overridden by ?nopost=1
  ssao: {
    kernelRadius: 1.0, // world-units sample radius
    // min/max are normalized against camera far (1000m): 4cm .. 6m
    minDistance: 0.00004,
    maxDistance: 0.006,
  },
  bloom: {
    strength: 0.18, // subtle: lifts sky/water glints without glowing grass
    radius: 0.6,
    threshold: 0.85,
  },
  exposure: 0.88, // ACES exposure with the physical Sky (brighter than old dome)
};

export const SKY = {
  turbidity: 4.5,
  rayleigh: 1.2,
  mieCoefficient: 0.004,
  mieDirectionalG: 0.85,
};

export const GRASS = {
  count: 64000, // instances in the moving window
  radius: 36, // spawn window radius around the player
  fadeStart: 0.78, // fraction of radius where blades start shrinking away
  bladeHeight: 0.48,
  bladeHeightJitter: 0.5,
  windStrength: 0.22,
  windFrequency: 1.4,
  minGroundY: 0.7, // no grass on sand/underwater (sand band ends ~0.9)
  maxGroundY: 18, // none on high rock
  maxSlope: 0.42,
};

export const NPC = {
  count: 5,
  wanderRadiusMin: 26, // waypoints in the meadow ring around the lake
  wanderRadiusMax: 60,
  waypointReach: 1.2,
  idleTimeMin: 2,
  idleTimeMax: 6,
  walkSpeed: 1.5,
  fleeSpeed: 2.0, // just under player walk (2.1); zig-zags cut it further, so walking catches them
  fleeTriggerDist: 3, // just outside attackRange (2.5): NPCs only spook when you're nearly on them
  fleeSafeDist: 25,
  maxWadeDepth: 0.12, // ankle height
  treeAvoidRadius: 1.1,
  turnSpeed: 8,
};

export const GAME = {
  attackRange: 2.5, // units
  attackArcDeg: 120, // total cone in front of the player
  attackCooldown: 1.0, // seconds
  stamina: {
    drainPerSec: 0.15, // full bar ≈ 6.7s of sprint
    regenPerSec: 0.15, // ≈ 6.7s to refill — but only while Shift is released
    regenDelay: 0.7, // pause after sprinting before regen kicks in
    recoverAt: 0.25, // exhausted until the bar refills to this level
    tiredJogSpeed: 3.4, // Shift while exhausted: slower jog, no regen
  },
  hunter: {
    // Rubber-band pursuit: × player run speed (5.4), lerped by distance so the
    // Hunter closes ground from afar but slows right down once it's near.
    speedNear: 0.408, // ≈2.2 m/s: just over walking (2.1) — up close you have to jog or sprint
    speedFar: 0.888, // ≈4.8 m/s: beats a tired jog (3.4), but a sprint (5.4) still pulls away
    nearDist: 14,
    farDist: 34,
    predictTime: 0.5, // seconds of player velocity lead
    catchDist: 2.0,
    spawnCue: 2.2, // seconds of roar banner + camera shake
    vignetteStart: 30, // distance where the red vignette begins
    vignetteFull: 6, // distance where it peaks
    maxWadeDepth: 0.5, // ≥ player's 0.45 knee-wade, so the shallows aren't a safe zone
  },
  zigzag: {
    intervalMin: 0.9, // panicked direction wobble while fleeing
    intervalMax: 1.8,
    angleMax: 1.1, // radians of lateral swerve
  },
};

export const FISH = {
  intervalMin: 4,
  intervalMax: 10,
  jumpSpeed: 6.0, // initial vertical velocity
  gravity: 9.8,
  spawnRadiusMin: 4, // distance from lake center
  spawnRadiusMax: 16,
  splashParticles: 26,
};

// ?tune= overrides (numbers only), e.g. ?tune=NPC.fleeSpeed:4.0
const ROOTS = { POST, SKY, GRASS, NPC, GAME, FISH };
if (typeof location !== 'undefined') {
  const tune = new URLSearchParams(location.search).get('tune');
  if (tune) {
    for (const pair of tune.split(',')) {
      const [path, raw] = pair.split(':');
      const val = parseFloat(raw);
      if (!path || !Number.isFinite(val)) continue;
      const keys = path.split('.');
      let obj = ROOTS[keys[0]];
      for (let i = 1; i < keys.length - 1 && obj; i++) obj = obj[keys[i]];
      if (obj && keys[keys.length - 1] in obj) {
        obj[keys[keys.length - 1]] = val;
        console.log(`[tune] ${path} = ${val}`);
      }
    }
  }
}
