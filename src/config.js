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
  exposure: 0.75, // ACES exposure with the physical Sky (brighter than old dome)
};

export const SKY = {
  turbidity: 5.5,
  rayleigh: 1.6,
  mieCoefficient: 0.004,
  mieDirectionalG: 0.85,
};

export const GRASS = {
  count: 36000, // instances in the moving window
  radius: 40, // spawn window radius around the player
  fadeStart: 0.78, // fraction of radius where blades start shrinking away
  bladeHeight: 0.55,
  bladeHeightJitter: 0.45,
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

export const FISH = {
  intervalMin: 4,
  intervalMax: 10,
  jumpSpeed: 5.2, // initial vertical velocity
  gravity: 9.8,
  spawnRadiusMin: 4, // distance from lake center
  spawnRadiusMax: 16,
  splashParticles: 26,
};
