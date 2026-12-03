// Sakura Sprint GP 3D — tuning and palette.
// One cohesive art direction: a sakura night. Deep purple night sky, a full
// moon, dark asphalt, pink-and-white curbs, pink blossom, warm lanterns.
const CFG = {
  // ---- race ----
  laps: 3,
  cars: 8,
  roadHalf: 5.5,          // half the road width, world units
  lapTargetSeconds: 21,   // what a clean lap should take
  // ---- player car ----
  accel: 30,              // units/s^2
  brake: 55,
  reverseMax: 12,
  baseMaxSpeed: 52,       // units/s (~210 km/h on the HUD)
  nitroMaxSpeed: 70,
  burstMaxSpeed: 80,
  offRoadMaxSpeed: 18,
  drag: 0.22,             // per second, rolling drag
  steerRate: 1.7,         // rad/s at low speed
  steerHigh: 1.2,         // rad/s at top speed
  grip: 8.0,              // how fast velocity aligns to heading
  driftGrip: 2.2,         // grip while drifting
  driftChargeRate: 1.0,
  driftMinCharge: 0.45,   // seconds of drift before a mini-turbo pays out
  miniTurboTime: 1.1,
  miniTurboBoost: 14,
  nitroDrain: 34,         // meter per second while held
  nitroRegen: 9,
  nitroBoost: 18,
  // ---- items ----
  itemRespawnSeconds: 8,
  scatterSlow: 0.55,      // speed factor on a petal patch
  scatterSeconds: 2.0,
  shieldSeconds: 6,
  burstSeconds: 1.5,
  burstBoost: 26,
  // ---- camera ----
  camDist: 7.5,
  camHeight: 3.8,
  camLookAhead: 7,
  camSmooth: 12.0,
  fovDegrees: 74,
  nearPlane: 0.6,
  viewDistance: 420,
  // ---- palette ----
  skyTop: '#1a1033',
  skyMid: '#3b1d55',
  skyHorizon: '#8a3d6b',
  fogColor: '#2a1740',
  ground: '#241536',
  groundFar: '#1c0f2c',
  asphalt: '#2e2a33',
  asphaltEdge: '#26222b',
  curbPink: '#ff7fb0',
  curbWhite: '#f5eef5',
  lineColor: '#c9c2cc',
  boostPad: '#ffd23f',
  boostPadEdge: '#ff9f1c',
  itemBox: '#ff5da2',
  itemBoxCore: '#ffffff',
  moon: '#fff6d8',
  lantern: '#ffb347',
  petal: '#ff9ec4',
  petalDeep: '#f06ba8',
  treeTrunk: '#4a2c3a',
  treePink: '#ff8fb8',
  treePinkDeep: '#e56ba0',
  treePinkLight: '#ffc2d9',
  hudInk: '#ffffff',
  hudDim: '#cbb8d6',
  hudAccent: '#ff7fb0',
  hudGold: '#ffd23f',
  hudGood: '#7dffb0',
  hudBad: '#ff6b6b',
};

// The circuit: a closed loop of control points (x, z) on the ground plane.
// Designed for variety: a long start straight, a fast kink, a tight hairpin,
// an S-curve, a sweeping left, and a technical final sector.
const TRACK_POINTS = [
  [0, 0], [70, -6], [128, 8], [162, 52], [148, 104], [104, 120],
  [58, 100], [24, 130], [-30, 134], [-86, 108], [-120, 58],
  [-114, -2], [-78, -46], [-34, -34],
];

// Where the item boxes sit (arc-length fractions around the loop).
const ITEM_SPOTS = [0.08, 0.27, 0.45, 0.63, 0.82];
// Where the boost pads sit (arc-length fractions; each pad is a short stretch).
const BOOST_SPOTS = [0.16, 0.55, 0.9];

// Rivals: name, body colour, cabin colour, base pace (fraction of player cruise).
const RIVALS = [
  { name: 'Aiko', body: '#3fa7ff', cabin: '#1d5fa8', pace: 0.985 },
  { name: 'Ren', body: '#37d67a', cabin: '#1d8a4c', pace: 0.965 },
  { name: 'Mika', body: '#ffd23f', cabin: '#c78f0a', pace: 0.95 },
  { name: 'Sora', body: '#ff8a3d', cabin: '#c25a10', pace: 0.935 },
  { name: 'Yuki', body: '#b388ff', cabin: '#6d3fd4', pace: 0.92 },
  { name: 'Hana', body: '#2dd4bf', cabin: '#0f766e', pace: 0.905 },
  { name: 'Kaito', body: '#ff5d5d', cabin: '#b32727', pace: 0.89 },
];
