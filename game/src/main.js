// Sakura Sprint GP 3D — the game loop, input, states and camera.
// States: title -> countdown -> racing -> results. The camera is a low
// chase cam behind the player; the title screen dollies along the start
// straight. A `?shot=` parameter stages deterministic screenshot moments
// (cover / race / final / finish) with an autopilot driving.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = true;

const R = {
  state: 'title',      // title | countdown | racing | results | paused
  prevState: 'title',
  time: 0,             // wall-clock animation time
  raceTime: 0,         // time since GO
  countdownT: 0,
  lapStart: 0,
  lastLap: null,
  bestLap: null,
  results: [],
  toast: null,
  camFar: false,
  autopilot: false,
  shot: null,
};

const INPUT = { up: false, down: false, left: false, right: false, nitro: false, drift: false };

function toast(text, color, seconds) {
  R.toast = { text, color: color || CFG.hudGold, until: R.raceTime + seconds };
}

// Hooks called from cars.js.
function onPlayerLap(lap, time) {
  const lt = time - R.lapStart;
  R.lastLap = lt;
  R.bestLap = R.bestLap === null ? lt : Math.min(R.bestLap, lt);
  R.lapStart = time;
  if (lap === CFG.laps) toast('FINAL LAP', CFG.hudAccent, 2.2);
}
function onPlayerFinish(time) {
  const L = TRACK.loopLength;
  const rows = [{ name: 'YOU', time, isPlayer: true, progress: PLAYER.progress }];
  for (const a of AI) {
    const ft = a.finished ? a.finishTime : time + Math.max(0, (CFG.laps * L - a.progress) / Math.max(8, a.speed));
    rows.push({ name: a.name, time: ft, isPlayer: false, progress: a.progress });
  }
  rows.sort((a, b) => a.time - b.time);
  const win = rows[0].time;
  R.results = rows.map((r, i) => ({ pos: i + 1, name: r.name, time: r.time, gap: r.time - win, isPlayer: r.isPlayer }));
  R.state = 'results';
}
function onItemGet(item) {
  toast('ITEM: ' + ITEM_NAMES[item], ITEM_COLORS[item], 1.6);
}

function startRace() {
  initRace();
  R.state = 'countdown';
  R.countdownT = 3.2;
  R.raceTime = 0;
  R.lapStart = 0;
  R.lastLap = null;
  R.bestLap = null;
  R.results = [];
  R.toast = null;
}

function restartRace() { startRace(); }

// ---- input ----

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'nitro', ShiftRight: 'nitro',
  Space: 'drift',
};
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    if (R.state === 'title') { startRace(); e.preventDefault(); return; }
  }
  if (e.code === 'KeyR' && (R.state === 'racing' || R.state === 'results' || R.state === 'paused')) {
    restartRace(); return;
  }
  if (e.code === 'KeyP' && (R.state === 'racing' || R.state === 'paused')) {
    if (R.state === 'racing') { R.prevState = 'racing'; R.state = 'paused'; }
    else R.state = R.prevState;
    return;
  }
  if (e.code === 'KeyE' && R.state === 'racing') { useItem(R.raceTime); return; }
  if (e.code === 'KeyC') { R.camFar = !R.camFar; return; }
  const k = KEYMAP[e.code];
  if (k) { INPUT[k] = true; e.preventDefault(); }
});
window.addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code];
  if (k) INPUT[k] = false;
});
canvas.addEventListener('mousedown', () => {
  if (R.state === 'title') startRace();
});

// ---- autopilot (for staged screenshots and for testing) ----

// Road curvature (radians of heading change per unit of track) at arc
// position s, from the tangent direction 8 units apart. Used by the
// autopilot to slow down before sharp corners.
function roadCurve(s) {
  const a = trackAt(s), b = trackAt(s + 8);
  let dh = Math.atan2(b.tx, b.tz) - Math.atan2(a.tx, a.tz);
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  return dh / 8;
}

function autopilotInput(time) {
  const P = PLAYER;
  const ahead = trackAt(P.s + 16);
  const tx = ahead.x - P.x, tz = ahead.z - P.z;
  const targetHeading = Math.atan2(tx, tz);
  let dh = targetHeading - P.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  const curve = Math.abs(roadCurve(P.s + 10));
  // Slow for sharp corners: the steering can only turn so fast, so the
  // safe speed is the steering rate divided by the corner curvature. Look
  // at the worst curve over the next stretch and brake whenever the car is
  // going faster than that corner allows, so it slows down before the turn.
  let curveAhead = 0;
  for (const d of [15, 30, 45, 60]) curveAhead = Math.max(curveAhead, Math.abs(roadCurve(P.s + d)));
  const safeSpeed = curveAhead > 0.001 ? 1.2 / curveAhead : CFG.baseMaxSpeed;
  const spd = Math.hypot(P.vx, P.vz);
  const slow = spd > Math.max(16, safeSpeed);
  return {
    up: !slow, down: slow,
    left: dh < -0.04, right: dh > 0.04,
    nitro: curve < 0.004 && P.nitro > 30,
    drift: false,
  };
}

// ---- camera ----

function smoothAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

const CAM = { x: 0, y: 4, z: 0, yaw: 0 };
function updateCamera(dt) {
  const P = PLAYER;
  if (R.state === 'title') {
    // A slow dolly behind the grid: the cover shot.
    const sway = Math.sin(R.time * 0.25) * 2.5;
    const t = trackAt(-26);
    CAM.x = t.x + t.nx * sway;
    CAM.y = 3.4;
    CAM.z = t.z + t.nz * sway;
    const ahead = trackAt(30);
    CAM.yaw = Math.atan2(ahead.x - CAM.x, ahead.z - CAM.z);
    return;
  }
  const dist = R.camFar ? 13.5 : CFG.camDist;
  const height = R.camFar ? 6.0 : CFG.camHeight;
  const fx = Math.sin(P.heading), fz = Math.cos(P.heading);
  const dx = P.x - fx * dist, dz = P.z - fz * dist;
  const k = 1 - Math.exp(-CFG.camSmooth * dt);
  CAM.x += (dx - CAM.x) * k;
  CAM.y += (height - CAM.y) * k;
  CAM.z += (dz - CAM.z) * k;
  CAM.yaw = smoothAngle(CAM.yaw, P.heading, 1 - Math.exp(-8 * dt));
}

// ---- the frame ----

let lastNow = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000 || 0.016));
  lastNow = now;
  R.time += dt;

  if (R.state === 'countdown') {
    R.countdownT -= dt;
    if (R.countdownT <= 0) {
      R.state = 'racing';
      R.raceTime = 0;
      R.lapStart = 0;
      toast('GO!', CFG.hudGood, 0.9);
    }
  } else if (R.state === 'racing') {
    R.raceTime += dt;
    const input = R.autopilot ? autopilotInput(R.raceTime) : INPUT;
    if (R.autopilot && PLAYER.item && !R.holdItem) useItem(R.raceTime);
    updatePlayer(dt, input, R.raceTime);
    updateAI(dt, R.raceTime, PLAYER.progress);
    updateParticles(dt);
  } else if (R.state === 'title' || R.state === 'results') {
    updateParticles(dt);
  }

  updateCamera(dt);
  setCamera(CAM.x, CAM.y, CAM.z, CAM.yaw, 0.17);
  drawSky(ctx, R.time);
  drawRoad(CAM.x, CAM.z);
  drawScenery(CAM.x, CAM.z, R.time);
  drawCars();
  flushPolys(ctx);
  flushGlows(ctx);
  drawParticles(ctx);
  drawPetals(ctx, dt);
  if (R.state === 'title') drawTitle(ctx, R.time);
  else if (R.state === 'results') drawResults(ctx);
  else if (R.state !== 'paused') drawHUD(ctx, R.raceTime);
  else {
    drawHUD(ctx, R.raceTime);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px Arial';
    ctx.fillText('PAUSED', 640, 360);
  }
  if (!window.__ready) window.__ready = true;
}

// ---- staged screenshots ----

function stageShot(shot) {
  R.shot = shot;
  R.autopilot = true;
  if (shot === 'cover') {
    R.state = 'title';
    return;
  }
  if (shot === 'race' || shot === 'final') {
    startRace();
    R.state = 'racing';
    R.countdownT = 0;
    const L = TRACK.loopLength;
    if (shot === 'race') {
      PLAYER.progress = 1.12 * L;
      PLAYER.prevS = 0.12 * L;
      PLAYER.lap = 2;
      R.raceTime = 46;
      R.lapStart = 24.5;
      R.lastLap = 21.5;
      R.bestLap = 21.5;
      // Place the player mid-pack on the road.
      const t = trackAt(0.12 * L);
      PLAYER.x = t.x; PLAYER.z = t.z;
      PLAYER.hintIndex = t.index; // centre the nearest-sample window here
      PLAYER.heading = Math.atan2(t.tx, t.tz);
      PLAYER.vx = Math.sin(PLAYER.heading) * 44;
      PLAYER.vz = Math.cos(PLAYER.heading) * 44;
      PLAYER.speed = 44;
      for (const a of AI) {
        // Rivals ahead of the player, spread out so the chase reads.
        a.s = 0.12 * L + 14 + AI.indexOf(a) * 13;
        a.progress = a.s - a.s0;
        const at = trackAt(a.s);
        a.x = at.x + at.nx * a.lane;
        a.z = at.z + at.nz * a.lane;
        a.speed = 40;
      }
    } else {
      PLAYER.progress = 2.55 * L;
      PLAYER.prevS = 0.55 * L;
      PLAYER.lap = 3;
      R.raceTime = 47.35;
      R.lapStart = 25.85;
      R.lastLap = 21.5;
      R.bestLap = 21.5;
      PLAYER.nitro = 82;
      PLAYER.item = 'burst';
      R.holdItem = true; // autopilot keeps the item so the HUD shows it
      const t = trackAt(0.55 * L);
      PLAYER.x = t.x; PLAYER.z = t.z;
      PLAYER.hintIndex = t.index; // centre the nearest-sample window here
      PLAYER.heading = Math.atan2(t.tx, t.tz);
      PLAYER.vx = Math.sin(PLAYER.heading) * 48;
      PLAYER.vz = Math.cos(PLAYER.heading) * 48;
      PLAYER.speed = 48;
      for (const a of AI) {
        a.s = 0.55 * L + 12 + AI.indexOf(a) * 11;
        a.progress = a.s - a.s0;
        const at = trackAt(a.s);
        a.x = at.x + at.nx * a.lane;
        a.z = at.z + at.nz * a.lane;
        a.speed = 42;
      }
    }
    return;
  }
  if (shot === 'finish') {
    startRace();
    R.state = 'racing';
    // Let the player finish at once: put them at the line with a full race behind.
    PLAYER.progress = CFG.laps * TRACK.loopLength - 2;
    PLAYER.prevS = TRACK.loopLength - 2;
    PLAYER.lap = 3;
    R.raceTime = 66.4;
    R.lapStart = 44.9;
    R.lastLap = 21.5;
    R.bestLap = 20.8;
    const t = trackAt(TRACK.loopLength - 2);
    PLAYER.x = t.x; PLAYER.z = t.z;
    PLAYER.hintIndex = t.index; // centre the nearest-sample window here
    PLAYER.heading = Math.atan2(t.tx, t.tz);
    PLAYER.vx = Math.sin(PLAYER.heading) * 50;
    PLAYER.vz = Math.cos(PLAYER.heading) * 50;
    PLAYER.speed = 50;
    for (const a of AI) {
      a.s = TRACK.loopLength - 2 + 10 + AI.indexOf(a) * 9;
      a.progress = a.s - a.s0;
      const at = trackAt(a.s);
      a.x = at.x + at.nx * a.lane;
      a.z = at.z + at.nz * a.lane;
      a.speed = 42;
    }
    return;
  }
  if (shot === 'burst' || shot === 'shield' || shot === 'scatter') {
    // Power-up-in-use shots: the player already holds the item; the
    // driver presses E to use it, then captures at the effect's peak.
    startRace();
    R.state = 'racing';
    R.countdownT = 0;
    const L = TRACK.loopLength;
    const frac = shot === 'shield' ? 0.35 : 0.03; // shield: corner sector; burst/scatter: start straight
    const sPos = frac * L;
    PLAYER.progress = L + sPos;
    PLAYER.prevS = sPos;
    PLAYER.lap = 2;
    R.raceTime = 46;
    R.lapStart = 24.5;
    R.lastLap = 21.5;
    R.bestLap = 21.5;
    PLAYER.item = shot;
    R.holdItem = true; // autopilot keeps the item until the driver presses E
    if (shot === 'scatter') R.camFar = true; // far camera sees the patch left behind
    const t = trackAt(sPos);
    PLAYER.x = t.x; PLAYER.z = t.z;
    PLAYER.hintIndex = t.index; // centre the nearest-sample window here
    PLAYER.heading = Math.atan2(t.tx, t.tz);
    PLAYER.vx = Math.sin(PLAYER.heading) * 44;
    PLAYER.vz = Math.cos(PLAYER.heading) * 44;
    PLAYER.speed = 44;
    const offsets = shot === 'burst' ? [12, 22, 32, 44, 56, 68, 80]
      : shot === 'shield' ? [-8, 10, 16, 24, 32, 42, 54]
      : [-2, -5, 14, 26, 38, 50, 62];
    for (const a of AI) {
      const off = offsets[AI.indexOf(a)];
      a.s = sPos + off;
      a.progress = a.s - a.s0;
      const at = trackAt(a.s);
      a.x = at.x + at.nx * a.lane;
      a.z = at.z + at.nz * a.lane;
      a.speed = 40;
    }
    return;
  }
}

// ---- boot ----

initWorld();
initRace();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(frame);

// Test hook for the playtest driver.
window.__race = {
  R, PLAYER, AI,
  state: () => R.state,
  lap: () => PLAYER.lap,
  speed: () => PLAYER.speed,
  progress: () => PLAYER.progress,
  pos: () => positions().findIndex((p) => p.isPlayer) + 1,
  item: () => PLAYER.item,
  nitro: () => PLAYER.nitro,
  start: () => startRace(),
};
