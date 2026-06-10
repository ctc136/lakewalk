// All Phase 2 tunables in one place. Tweak freely.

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
  fleeSpeed: 4.6,
  fleeTriggerDist: 12,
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
    drainPerSec: 0.2, // full bar ≈ 5s of sprint
    regenPerSec: 0.12, // ≈ 8.3s to refill
    regenDelay: 0.7, // pause after sprinting before regen kicks in
    recoverAt: 0.25, // exhausted until the bar refills to this level
  },
  hunter: {
    speedFactor: 0.95, // × player run speed
    predictTime: 0.5, // seconds of player velocity lead
    catchDist: 2.0,
    spawnCue: 2.2, // seconds of roar banner + camera shake
    vignetteStart: 30, // distance where the red vignette begins
    vignetteFull: 6, // distance where it peaks
    maxWadeDepth: 0.12,
  },
  villagerFleeSpeed: 4.9, // just under player run speed (5.4)
  zigzag: {
    intervalMin: 0.9, // panicked direction wobble while fleeing
    intervalMax: 1.8,
    angleMax: 0.9, // radians of lateral swerve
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
