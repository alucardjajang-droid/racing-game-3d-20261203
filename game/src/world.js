// Sakura Sprint GP 3D — the world: sky, ground, road, scenery.
// The night-sakura setting: a purple sky with a full moon, dark asphalt with
// pink-and-white curbs, low-poly sakura trees, warm lanterns, glowing boost
// pads and floating item boxes. Petals are atmosphere only — small, few, and
// never on the road where they would hide the racing line.

// Deterministic RNG so the world is identical on every load.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORLD = {
  trees: [],       // {x, z, s, rot, shade}
  lanterns: [],    // {x, z, side}
  itemBoxes: [],   // {s, x, z, takenUntil}
  pads: [],        // {s0, s1} arc ranges of boost pads
  patches: [],     // petal-scatter patches {s, until}
  stars: [],       // screen-space stars {x, y, r, tw}
  petals: [],      // screen-space falling petals {x, y, vy, sway, ph, size, a}
  horizonY: 276,
};

function initWorld() {
  const rng = mulberry32(1337);
  const L = TRACK.loopLength;
  // Sakura trees: outside the road, both sides, denser on the outside of
  // corners. Never within 10 units of the centreline.
  for (let s = 6; s < L; s += 11 + rng() * 9) {
    const t = trackAt(s);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 12 + rng() * 14;
    const x = t.x + t.nx * off * side;
    const z = t.z + t.nz * off * side;
    WORLD.trees.push({ x, z, s: s / 2 + rng(), rot: rng() * Math.PI * 2, shade: 0.85 + rng() * 0.3 });
  }
  // Lanterns: warm lights lining the road, alternating sides.
  for (let s = 20; s < L; s += 42) {
    const t = trackAt(s);
    const side = (Math.floor(s / 42) % 2 === 0) ? -1 : 1;
    WORLD.lanterns.push({ x: t.x + t.nx * 8.5 * side, z: t.z + t.nz * 8.5 * side, side });
  }
  // Item boxes at the configured spots, on the racing line.
  for (const f of ITEM_SPOTS) {
    const t = trackAt(f * L);
    WORLD.itemBoxes.push({ s: f * L, x: t.x, z: t.z, takenUntil: 0 });
  }
  // Boost pads: short glowing stretches of road.
  for (const f of BOOST_SPOTS) {
    const s0 = f * L;
    WORLD.pads.push({ s0, s1: s0 + 9 });
  }
  // Stars.
  for (let i = 0; i < 90; i++) {
    WORLD.stars.push({ x: rng() * 1280, y: rng() * 260, r: 0.6 + rng() * 1.4, tw: rng() * Math.PI * 2 });
  }
  // Falling petals: few and small, drifting down the screen.
  for (let i = 0; i < 42; i++) {
    WORLD.petals.push({
      x: rng() * 1280, y: rng() * 720, vy: 14 + rng() * 22,
      sway: 12 + rng() * 20, ph: rng() * Math.PI * 2,
      size: 2.5 + rng() * 3.5, a: 0.35 + rng() * 0.4,
    });
  }
}

// ---- sky and ground (screen space, drawn before the 3D pass) ----

function drawSky(ctx, time) {
  const g = ctx.createLinearGradient(0, 0, 0, R3.H);
  g.addColorStop(0, CFG.skyTop);
  g.addColorStop(0.45, CFG.skyMid);
  g.addColorStop(0.62, CFG.skyHorizon);
  g.addColorStop(0.63, CFG.groundFar);
  g.addColorStop(1, CFG.ground);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, R3.W, R3.H);
  // Stars.
  for (const s of WORLD.stars) {
    const a = 0.35 + 0.3 * Math.sin(time * 1.4 + s.tw);
    ctx.fillStyle = `rgba(255,244,220,${a.toFixed(2)})`;
    ctx.fillRect(s.x, s.y, s.r, s.r);
  }
  // The full moon, upper left, with a soft halo.
  const mx = 185, my = 92, mr = 42;
  const halo = ctx.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 2.6);
  halo.addColorStop(0, 'rgba(255,246,216,0.35)');
  halo.addColorStop(1, 'rgba(255,246,216,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - mr * 3, my - mr * 3, mr * 6, mr * 6);
  ctx.fillStyle = CFG.moon;
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(214,196,150,0.55)';
  ctx.beginPath(); ctx.arc(mx - 12, my - 8, 8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(mx + 10, my + 12, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(mx + 14, my - 14, 5, 0, Math.PI * 2); ctx.fill();
  // Distant hills along the horizon.
  ctx.fillStyle = '#1d0f30';
  ctx.beginPath();
  ctx.moveTo(0, 292);
  const hills = [[0, 292], [140, 252], [300, 284], [470, 246], [640, 282], [820, 250], [1010, 286], [1160, 258], [1280, 282], [1280, 320], [0, 320]];
  for (const h of hills) ctx.lineTo(h[0], h[1]);
  ctx.closePath(); ctx.fill();
}

// ---- the road ----

function roadPoint(s, lateral, y) {
  const t = trackAt(s);
  return [t.x + t.nx * lateral, y, t.z + t.nz * lateral];
}

function drawRoad(camX, camZ) {
  const L = TRACK.loopLength;
  const step = 2; // samples per quad
  const half = CFG.roadHalf;
  for (let i = 0; i < TRACK.count; i += step) {
    const s0 = TRACK.cum[i];
    const s1 = TRACK.cum[Math.min(i + step, TRACK.count - 1)];
    const mid = trackAt((s0 + s1) / 2);
    const dx = mid.x - camX, dz = mid.z - camZ;
    if (dx * dx + dz * dz > CFG.viewDistance * CFG.viewDistance) continue;
    // Asphalt.
    quad3(
      roadPoint(s0, -half, 0), roadPoint(s0, half, 0),
      roadPoint(s1, half, 0), roadPoint(s1, -half, 0),
      CFG.asphalt, 0.92,
    );
    // Curbs: pink and white alternate every ~7 units.
    const curbOn = (Math.floor(s0 / 7) % 2 === 0);
    const cL = curbOn ? CFG.curbPink : CFG.curbWhite;
    const cR = curbOn ? CFG.curbWhite : CFG.curbPink;
    quad3(
      roadPoint(s0, -half - 1.1, 0.02), roadPoint(s0, -half, 0.02),
      roadPoint(s1, -half, 0.02), roadPoint(s1, -half - 1.1, 0.02),
      cL, 0.95,
    );
    quad3(
      roadPoint(s0, half, 0.02), roadPoint(s0, half + 1.1, 0.02),
      roadPoint(s1, half + 1.1, 0.02), roadPoint(s1, half, 0.02),
      cR, 0.95,
    );
    // Centre dashes.
    if (Math.floor(s0 / 12) % 2 === 0) {
      quad3(
        roadPoint(s0, -0.25, 0.03), roadPoint(s0, 0.25, 0.03),
        roadPoint(s0 + 5, 0.25, 0.03), roadPoint(s0 + 5, -0.25, 0.03),
        CFG.lineColor, 0.9,
      );
    }
  }
  // Start/finish: a checkered band across the road at s = 0.
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      const lat0 = -half + (col * (half * 2)) / 8;
      const lat1 = -half + ((col + 1) * (half * 2)) / 8;
      const sA = row * 1.6 - 0.8, sB = row * 1.6 + 0.8;
      const col0 = (row + col) % 2 === 0 ? '#111111' : '#f5f5f5';
      quad3(
        roadPoint(sA, lat0, 0.04), roadPoint(sA, lat1, 0.04),
        roadPoint(sB, lat1, 0.04), roadPoint(sB, lat0, 0.04),
        col0, 0.95,
      );
    }
  }
  // Boost pads: glowing yellow stretches with chevrons.
  for (const pad of WORLD.pads) {
    quad3(
      roadPoint(pad.s0, -half + 0.6, 0.05), roadPoint(pad.s0, half - 0.6, 0.05),
      roadPoint(pad.s1, half - 0.6, 0.05), roadPoint(pad.s1, -half + 0.6, 0.05),
      CFG.boostPad, 1.15,
    );
    for (const f of [0.3, 0.65]) {
      const s = pad.s0 + (pad.s1 - pad.s0) * f;
      const t = trackAt(s);
      const c = [t.x, 0.06, t.z];
      tri3(
        [c[0] + t.nx * -2.2, 0.06, c[2] + t.nz * -2.2],
        [c[0] + t.nx * 2.2, 0.06, c[2] + t.nz * 2.2],
        [c[0] + t.tx * 3.2, 0.06, c[2] + t.tz * 3.2],
        CFG.boostPadEdge, 1.2,
      );
    }
  }
  // Petal-scatter patches left by the Scatter ability.
  for (const p of WORLD.patches) {
    const t = trackAt(p.s);
    quad3(
      roadPoint(p.s - 3, -half + 0.8, 0.05), roadPoint(p.s - 3, half - 0.8, 0.05),
      roadPoint(p.s + 3, half - 0.8, 0.05), roadPoint(p.s + 3, -half + 0.8, 0.05),
      CFG.petalDeep, 1.0,
    );
  }
}

// ---- scenery ----

function drawScenery(camX, camZ, time) {
  const V2 = CFG.viewDistance * CFG.viewDistance;
  // Sakura trees: trunk + two pink pyramids.
  for (const t of WORLD.trees) {
    const dx = t.x - camX, dz = t.z - camZ;
    if (dx * dx + dz * dz > V2) continue;
    const s = 1 + (t.s % 0.9);
    box3(t.x, 1.1 * s, t.z, 0.7 * s, 2.2 * s, 0.7 * s, t.rot, CFG.treeTrunk);
    pyramid3(t.x, 2.0 * s, t.z, 2.6 * s, 2.6 * s, t.rot, CFG.treePink);
    pyramid3(t.x + 0.8 * s, 3.4 * s, t.z + 0.4 * s, 1.9 * s, 2.0 * s, t.rot + 0.7, CFG.treePinkLight);
  }
  // Lanterns: a post and a warm glowing box.
  for (const l of WORLD.lanterns) {
    const dx = l.x - camX, dz = l.z - camZ;
    if (dx * dx + dz * dz > V2) continue;
    box3(l.x, 1.0, l.z, 0.28, 2.0, 0.28, 0, '#3a2430');
    box3(l.x, 2.3, l.z, 0.85, 0.85, 0.85, 0, CFG.lantern);
    const sp = projectPoint(l.x, 2.3, l.z);
    if (sp) glowHalo(sp[0], sp[1], 26, 'rgba(255,179,71,0.30)');
  }
  // Item boxes: floating, slowly spinning pink cubes.
  for (const b of WORLD.itemBoxes) {
    if (time < b.takenUntil) continue;
    const dx = b.x - camX, dz = b.z - camZ;
    if (dx * dx + dz * dz > V2) continue;
    const bob = Math.sin(time * 2.2 + b.s) * 0.25;
    box3(b.x, 1.5 + bob, b.z, 1.5, 1.5, 1.5, time * 0.9 + b.s, CFG.itemBox);
    box3(b.x, 1.5 + bob, b.z, 0.7, 0.7, 0.7, -time * 0.9, CFG.itemBoxCore);
    const sp = projectPoint(b.x, 1.5 + bob, b.z);
    if (sp) glowHalo(sp[0], sp[1], 34, 'rgba(255,93,162,0.35)');
  }
}

// A soft radial glow at a screen point (drawn after the 3D pass).
const _glows = [];
function glowHalo(x, y, r, color) { _glows.push({ x, y, r, color }); }
function flushGlows(ctx) {
  for (const g of _glows) {
    const grad = ctx.createRadialGradient(g.x, g.y, 1, g.x, g.y, g.r);
    grad.addColorStop(0, g.color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
  }
  _glows.length = 0;
}

// Falling petals: screen-space atmosphere, kept small and sparse.
function drawPetals(ctx, dt) {
  ctx.save();
  for (const p of WORLD.petals) {
    p.y += p.vy * dt;
    p.ph += dt * 1.6;
    p.x += Math.sin(p.ph) * p.sway * dt;
    if (p.y > 730) { p.y = -12; p.x = Math.random() * 1280; }
    if (p.x < -12) p.x = 1292;
    if (p.x > 1292) p.x = -12;
    ctx.globalAlpha = p.a;
    ctx.fillStyle = CFG.petal;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.size, p.size * 0.55, Math.sin(p.ph) * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
