// Sakura Sprint GP 3D — cars: the player, the rivals, the items.
// The player drives a free arcade model (velocity with grip, drift with a
// mini-turbo payoff, nitro, off-road drag); rivals follow the racing line
// with rubber-banding so the field stays close for a whole race. Items are
// original sakura abilities, never a commercial game's items.

const PLAYER = {
  x: 0, z: 0, heading: 0, vx: 0, vz: 0, speed: 0,
  s: 0, prevS: 0, progress: 0, lap: 1, hintIndex: 0,
  nitro: 100, item: null, shieldUntil: 0, burstUntil: 0, miniUntil: 0,
  drift: false, driftCharge: 0, offRoad: false,
  finished: false, finishTime: 0, padCooldown: 0, boostFlash: 0,
};

const AI = [];
const PARTS = [];
const ITEM_KINDS = ['burst', 'shield', 'scatter'];
const ITEM_NAMES = { burst: 'PETAL BURST', shield: 'BLOSSOM SHIELD', scatter: 'PETAL SCATTER' };
const ITEM_COLORS = { burst: '#ff5da2', shield: '#7dffb0', scatter: '#c99aff' };

function localToWorld(cx, cz, yaw, lx, lz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [cx + lx * c + lz * s, cz - lx * s + lz * c];
}

function initRace() {
  const t0 = trackAt(0);
  // Grid: 8 cars, 2 columns x 4 rows, player last (P8) — the classic fight up.
  const slots = [];
  for (let row = 0; row < 4; row++) {
    for (const col of [-1, 1]) slots.push({ row, col });
  }
  AI.length = 0;
  RIVALS.forEach((r, i) => {
    const slot = slots[i];
    const s0 = -slot.row * 6.5;
    const t = trackAt(s0);
    AI.push({
      name: r.name, body: r.body, cabin: r.cabin, pace: r.pace,
      s: s0, s0, lane: slot.col * 2.3, phase: i * 1.7,
      speed: 0, progress: 0, finished: false, finishTime: 0, slowUntil: 0,
      x: t.x + t.nx * slot.col * 2.3, z: t.z + t.nz * slot.col * 2.3,
      heading: Math.atan2(t.tx, t.tz),
    });
  });
  const ps = slots[7];
  const tp = trackAt(0);
  PLAYER.x = tp.x + tp.nx * ps.col * 2.3;
  PLAYER.z = tp.z + tp.nz * ps.col * 2.3;
  PLAYER.heading = Math.atan2(tp.tx, tp.tz);
  PLAYER.vx = 0; PLAYER.vz = 0; PLAYER.speed = 0;
  PLAYER.s = 0; PLAYER.prevS = 0; PLAYER.progress = 0; PLAYER.lap = 1;
  PLAYER.hintIndex = 0; PLAYER.nitro = 100; PLAYER.item = null;
  PLAYER.shieldUntil = 0; PLAYER.burstUntil = 0; PLAYER.miniUntil = 0;
  PLAYER.drift = false; PLAYER.driftCharge = 0; PLAYER.offRoad = false;
  PLAYER.finished = false; PLAYER.finishTime = 0; PLAYER.padCooldown = 0;
  PARTS.length = 0;
  WORLD.patches.length = 0;
  for (const b of WORLD.itemBoxes) b.takenUntil = 0;
}

function currentMaxSpeed(P, time) {
  if (P.offRoad) return CFG.offRoadMaxSpeed;
  if (time < P.burstUntil) return CFG.burstMaxSpeed;
  if (time < P.miniUntil) return CFG.baseMaxSpeed + CFG.miniTurboBoost;
  return CFG.baseMaxSpeed;
}

function updatePlayer(dt, input, time) {
  const P = PLAYER;
  if (P.finished) { P.vx *= (1 - 2 * dt); P.vz *= (1 - 2 * dt); P.x += P.vx * dt; P.z += P.vz * dt; return; }
  const fwd = [Math.sin(P.heading), Math.cos(P.heading)];
  const right = [Math.cos(P.heading), -Math.sin(P.heading)];
  let fSpeed = P.vx * fwd[0] + P.vz * fwd[1];
  let lSpeed = P.vx * right[0] + P.vz * right[1];
  const maxSpd = currentMaxSpeed(P, time);

  if (input.up) fSpeed += CFG.accel * dt;
  if (input.down) {
    if (fSpeed > 0.5) fSpeed -= CFG.brake * dt;
    else fSpeed -= CFG.accel * 0.5 * dt;
  }
  fSpeed -= fSpeed * CFG.drag * dt;

  // Nitro: SHIFT, drains the meter, flames behind the car.
  if (input.nitro && P.nitro > 0 && fSpeed > 5) {
    fSpeed += CFG.nitroBoost * 2.4 * dt;
    P.nitro = Math.max(0, P.nitro - CFG.nitroDrain * dt);
    const bx = P.x - fwd[0] * 1.8, bz = P.z - fwd[1] * 1.8;
    spawnPart(bx, 0.6, bz, -fwd[0] * 6 + (Math.random() - 0.5) * 3, 2.5, -fwd[1] * 6 + (Math.random() - 0.5) * 3, 0.35, 2.5, '#ff9f1c');
    spawnPart(bx, 0.6, bz, -fwd[0] * 5, 3.5, -fwd[1] * 5, 0.3, 2.0, '#ff5da2');
  } else {
    P.nitro = Math.min(100, P.nitro + CFG.nitroRegen * dt);
  }
  if (time < P.burstUntil) fSpeed += CFG.burstBoost * 2.2 * dt;
  if (time < P.miniUntil) fSpeed += CFG.miniTurboBoost * 2.2 * dt;
  if (fSpeed > maxSpd) fSpeed = maxSpd;
  if (fSpeed < -CFG.reverseMax) fSpeed = -CFG.reverseMax;

  // Steering. Turning left decreases the heading (verified against the
  // camera). The rate falls with speed, and a near-stopped car barely turns.
  const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const spdAbs = Math.abs(fSpeed);
  const steerRate = (CFG.steerRate + (CFG.steerHigh - CFG.steerRate) * Math.min(1, spdAbs / CFG.baseMaxSpeed))
    * Math.min(1, spdAbs / 10);
  let drifting = false;
  if (input.drift && spdAbs > 20 && steerInput !== 0) {
    drifting = true;
    P.driftCharge += dt;
    P.heading += steerInput * steerRate * 1.55 * dt * Math.sign(fSpeed);
    spawnPart(P.x - fwd[0] * 1.2, 0.25, P.z - fwd[1] * 1.2, (Math.random() - 0.5) * 2, 1.2, (Math.random() - 0.5) * 2, 0.7, 3.0, '#cbb8d6');
  } else {
    if (P.drift && P.driftCharge > CFG.driftMinCharge) {
      P.miniUntil = time + CFG.miniTurboTime;
      P.nitro = Math.min(100, P.nitro + 12);
    }
    P.driftCharge = 0;
    P.heading += steerInput * steerRate * dt * Math.sign(fSpeed);
  }
  P.drift = drifting;

  // Velocity follows the heading (grip), loosely while drifting.
  const grip = drifting ? CFG.driftGrip : CFG.grip;
  lSpeed *= (1 - (1 - Math.exp(-grip * dt)));
  P.vx = fwd[0] * fSpeed + right[0] * lSpeed;
  P.vz = fwd[1] * fSpeed + right[1] * lSpeed;
  P.x += P.vx * dt;
  P.z += P.vz * dt;
  P.speed = fSpeed;

  // Stay near the road; off-road is slow, and a soft wall stops runaways.
  // The wall only removes the velocity component pointing away from the
  // road (the car slides along it); it never zeroes the speed outright.
  const near = nearestSample(P.x, P.z, P.hintIndex);
  P.hintIndex = near.index;
  const lat = near.lateral;
  P.offRoad = Math.abs(lat) > CFG.roadHalf + 1.2;
  if (Math.abs(lat) > CFG.roadHalf + 7) {
    const t = TRACK.pts[near.index];
    const sign = Math.sign(lat);
    P.x = t.x + t.nx * (CFG.roadHalf + 7) * sign;
    P.z = t.z + t.nz * (CFG.roadHalf + 7) * sign;
    const vn = P.vx * t.nx + P.vz * t.nz;
    if (vn * sign > 0) { P.vx -= t.nx * vn; P.vz -= t.nz * vn; }
  }
  if (P.offRoad) { P.vx *= (1 - 1.6 * dt); P.vz *= (1 - 1.6 * dt); }

  // Arc-length progress: only forward driving counts.
  const s = sampleArc(near.index, P.prevS);
  let ds = s - P.prevS;
  const L = TRACK.loopLength;
  if (ds < -L / 2) ds += L; else if (ds > L / 2) ds -= L;
  P.prevS = s; P.s = s;
  P.progress += Math.max(ds, -2);
  const lap = Math.floor(P.progress / L) + 1;
  if (lap > P.lap) {
    P.lap = lap;
    if (typeof onPlayerLap === 'function') onPlayerLap(lap, time);
  }
  if (!P.finished && P.progress >= CFG.laps * L) {
    P.finished = true;
    P.finishTime = time;
    if (typeof onPlayerFinish === 'function') onPlayerFinish(time);
  }

  // Boost pads: a short speed kick, once per pass.
  const sMod = ((P.s % L) + L) % L;
  WORLD.pads.forEach((pad, j) => {
    if (sMod >= pad.s0 && sMod <= pad.s1 && time - P.padCooldown > 1.5) {
      P.padCooldown = time;
      P.boostFlash = time;
      P.vx += fwd[0] * 10; P.vz += fwd[1] * 10;
      P.nitro = Math.min(100, P.nitro + 8);
      for (let k = 0; k < 10; k++) {
        spawnPart(P.x + (Math.random() - 0.5) * 4, 0.4, P.z + (Math.random() - 0.5) * 4, 0, 3 + Math.random() * 3, 0, 0.6, 2.5, '#ffd23f');
      }
    }
  });

  // Item boxes: drive through one to draw a random sakura ability.
  for (const b of WORLD.itemBoxes) {
    if (time < b.takenUntil) continue;
    const dx = P.x - b.x, dz = P.z - b.z;
    if (dx * dx + dz * dz < 16) {
      b.takenUntil = time + CFG.itemRespawnSeconds;
      if (!P.item) {
        P.item = ITEM_KINDS[(Math.random() * ITEM_KINDS.length) | 0];
        if (typeof onItemGet === 'function') onItemGet(P.item);
      } else {
        P.nitro = Math.min(100, P.nitro + 25);
      }
    }
  }
}

function useItem(time) {
  const P = PLAYER;
  if (!P.item || P.finished) return;
  const kind = P.item;
  P.item = null;
  if (kind === 'burst') {
    P.burstUntil = time + CFG.burstSeconds;
    toast('PETAL BURST!', ITEM_COLORS.burst, 1.2);
    for (let k = 0; k < 18; k++) {
      spawnPart(P.x + (Math.random() - 0.5) * 3, 0.5 + Math.random(), P.z + (Math.random() - 0.5) * 3,
        (Math.random() - 0.5) * 8, 2 + Math.random() * 4, (Math.random() - 0.5) * 8, 0.7, 3.0, '#ff5da2');
    }
  } else if (kind === 'shield') {
    P.shieldUntil = time + CFG.shieldSeconds;
    toast('BLOSSOM SHIELD!', ITEM_COLORS.shield, 1.2);
  } else if (kind === 'scatter') {
    WORLD.patches.push({ s: P.s, until: time + 8 });
    if (WORLD.patches.length > 3) WORLD.patches.shift();
    toast('PETAL SCATTER!', ITEM_COLORS.scatter, 1.2);
  }
}

function updateAI(dt, time, playerProgress) {
  for (const a of AI) {
    if (a.finished) continue;
    let target = CFG.baseMaxSpeed * 0.82 * a.pace;
    if (a.progress > playerProgress + 80) target *= 0.93;
    if (a.progress < playerProgress - 80) target *= 1.07;
    if (time < a.slowUntil) target *= CFG.scatterSlow;
    a.speed += (target - a.speed) * Math.min(1, 1.4 * dt);
    a.s += a.speed * dt;
    a.progress = a.s - a.s0;
    // Petal patches slow rivals that cross them.
    for (const p of WORLD.patches) {
      if (time < p.until && Math.abs(((a.s - p.s) % TRACK.loopLength + TRACK.loopLength) % TRACK.loopLength) < 4) {
        a.slowUntil = time + CFG.scatterSeconds;
      }
    }
    const off = a.lane + Math.sin(time * 0.25 + a.phase) * 1.4;
    const t = trackAt(a.s);
    a.x = t.x + t.nx * off;
    a.z = t.z + t.nz * off;
    a.heading = Math.atan2(t.tx, t.tz);
    if (a.progress >= CFG.laps * TRACK.loopLength) {
      a.finished = true;
      a.finishTime = time;
    }
  }
}

// Positions: every car ranked by race progress, best first.
function positions() {
  const all = [{ name: 'YOU', progress: PLAYER.progress, finished: PLAYER.finished, finishTime: PLAYER.finishTime, isPlayer: true }];
  for (const a of AI) all.push({ name: a.name, progress: a.progress, finished: a.finished, finishTime: a.finishTime, isPlayer: false });
  all.sort((a, b) => b.progress - a.progress);
  return all;
}

// ---- particles ----

function spawnPart(x, y, z, vx, vy, vz, life, size, color) {
  if (PARTS.length > 240) return;
  PARTS.push({ x, y, z, vx, vy, vz, life, maxLife: life, size, color });
}
function updateParticles(dt) {
  for (let i = PARTS.length - 1; i >= 0; i--) {
    const p = PARTS[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 4 * dt;
    p.life -= dt;
    if (p.life <= 0 || p.y < 0) PARTS.splice(i, 1);
  }
}
function drawParticles(ctx) {
  for (const p of PARTS) {
    const sp = projectPoint(p.x, p.y, p.z);
    if (!sp) continue;
    const a = Math.max(0, p.life / p.maxLife) * 0.85;
    const r = Math.max(1, Math.min(16, (p.size * 320) / sp[2]));
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(sp[0], sp[1], r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---- drawing a car ----

function drawCarBody(x, z, heading, body, cabin) {
  // Wheels.
  for (const [lx, lz] of [[-0.85, 1.05], [0.85, 1.05], [-0.85, -1.05], [0.85, -1.05]]) {
    const w = localToWorld(x, z, heading, lx, lz);
    box3(w[0], 0.32, w[1], 0.42, 0.55, 0.9, heading, '#14101a');
  }
  // Body, cabin, spoiler.
  box3(x, 0.62, z, 1.8, 0.55, 3.4, heading, body);
  const cb = localToWorld(x, z, heading, 0, -0.15);
  box3(cb[0], 1.12, cb[1], 1.4, 0.5, 1.7, heading, cabin);
  const sp = localToWorld(x, z, heading, 0, -1.55);
  box3(sp[0], 1.02, sp[1], 1.7, 0.1, 0.45, heading, cabin);
}

function drawCars() {
  for (const a of AI) drawCarBody(a.x, a.z, a.heading, a.body, a.cabin);
  drawCarBody(PLAYER.x, PLAYER.z, PLAYER.heading, '#ff5da2', '#2a1740');
}
