// Sakura Sprint GP 3D — the software 3D renderer.
// No WebGL, no library: world polygons are transformed into camera space,
// clipped against the near plane, projected with a perspective divide and
// painted far-to-near (painter's algorithm) with flat low-poly shading and
// distance fog. Everything is drawn on one 2D canvas.

const R3 = {
  W: 1280, H: 720,
  focal: 520,
  nearPlane: 0.6,
  polys: [],          // {pts:[[x,y]..], fill, depth}
  cam: { x: 0, y: 4, z: 0, yaw: 0, pitch: 0.16 },
};

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixRgb(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function rgbCss(c) {
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
}
function shadeColor(hex, brightness, fogT) {
  const base = hexRgb(hex);
  const lit = [base[0] * brightness, base[1] * brightness, base[2] * brightness];
  const fog = hexRgb(CFG.fogColor);
  return rgbCss(mixRgb(lit, fog, fogT));
}

function setCamera(x, y, z, yaw, pitch) {
  R3.cam.x = x; R3.cam.y = y; R3.cam.z = z;
  R3.cam.yaw = yaw; R3.cam.pitch = pitch;
}

// World point -> camera space (xc right, yc up, zc forward). Null when behind.
function toCamera(px, py, pz) {
  const c = R3.cam;
  const dx = px - c.x, dy = py - c.y, dz = pz - c.z;
  const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
  const sp = Math.sin(c.pitch), cp = Math.cos(c.pitch);
  // forward = (sin yaw * cos pitch, -sin pitch, cos yaw * cos pitch)
  // right   = (cos yaw, 0, -sin yaw)
  // up      = (sin yaw * sin pitch, cos pitch, cos yaw * sin pitch)
  const xc = dx * cy - dz * sy;
  const yc = dx * sy * sp + dy * cp + dz * cy * sp;
  const zc = dx * sy * cp - dy * sp + dz * cy * cp;
  return [xc, yc, zc];
}

// Clip a polygon (array of camera-space [x,y,z]) against z >= near.
function clipNear(poly, near) {
  let out = poly;
  for (let pass = 0; pass < 1; pass++) {
    const res = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[i], b = out[(i + 1) % out.length];
      const aIn = a[2] >= near, bIn = b[2] >= near;
      if (aIn) res.push(a);
      if (aIn !== bIn) {
        const t = (near - a[2]) / (b[2] - a[2]);
        res.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
      }
    }
    out = res;
    if (out.length < 3) return null;
  }
  return out;
}

// Queue a world-space polygon (array of [x,y,z]) with a flat colour.
function poly3(worldPts, hex, brightness) {
  const cam = [];
  let minZ = Infinity, maxZ = -Infinity;
  for (const p of worldPts) {
    const c = toCamera(p[0], p[1], p[2]);
    cam.push(c);
    if (c[2] < minZ) minZ = c[2];
    if (c[2] > maxZ) maxZ = c[2];
  }
  if (maxZ < R3.nearPlane) return;
  if (minZ > CFG.viewDistance) return;
  const clipped = clipNear(cam, R3.nearPlane);
  if (!clipped) return;
  const f = R3.focal, W = R3.W, H = R3.H;
  const pts = [];
  let depth = 0;
  for (const c of clipped) {
    pts.push([W / 2 + (c[0] / c[2]) * f, H / 2 - (c[1] / c[2]) * f]);
    depth += c[2];
  }
  depth /= clipped.length;
  const fogT = Math.min(0.85, Math.max(0, (depth - 60) / (CFG.viewDistance - 60)));
  R3.polys.push({ pts, fill: shadeColor(hex, brightness, fogT), depth });
}

// A flat triangle.
function tri3(a, b, c, hex, brightness) { poly3([a, b, c], hex, brightness); }
// A flat quad.
function quad3(a, b, c, d, hex, brightness) { poly3([a, b, c, d], hex, brightness); }

// A box centred at (cx,cy,cz) with size (w,h,d), rotated by yaw. Faces are
// shaded by a fixed light so the low-poly form reads.
function box3(cx, cy, cz, w, h, d, yaw, hex) {
  const sy = Math.sin(yaw), cy2 = Math.cos(yaw);
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const corner = (sx, sy2, sz) => {
    const x = sx * hw, z = sz * hd;
    return [cx + x * cy2 + z * sy, cy + sy2 * hh, cz - x * sy + z * cy2];
  };
  const v = [
    corner(-1, -1, -1), corner(1, -1, -1), corner(1, -1, 1), corner(-1, -1, 1),
    corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1),
  ];
  const faces = [
    { p: [4, 5, 6, 7], b: 1.0 },   // top
    { p: [0, 1, 2, 3], b: 0.45 },  // bottom
    { p: [3, 2, 6, 7], b: 0.82 },  // front (+z)
    { p: [1, 0, 4, 5], b: 0.62 },  // back (-z)
    { p: [2, 1, 5, 6], b: 0.72 },  // right (+x)
    { p: [0, 3, 7, 4], b: 0.58 },  // left (-x)
  ];
  for (const f of faces) {
    poly3([v[f.p[0]], v[f.p[1]], v[f.p[2]], v[f.p[3]]], hex, f.b);
  }
}

// A low-poly pyramid (4-sided cone) — used for sakura canopies.
function pyramid3(cx, cy, cz, r, h, yaw, hex) {
  const apex = [cx, cy + h, cz];
  const base = [];
  for (let i = 0; i < 4; i++) {
    const a = yaw + (i * Math.PI) / 2;
    base.push([cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r]);
  }
  for (let i = 0; i < 4; i++) {
    tri3(apex, base[i], base[(i + 1) % 4], hex, 0.9 - (i % 2) * 0.14);
  }
  quad3(base[0], base[1], base[2], base[3], hex, 0.5);
}

// Project a world point to screen pixels. Returns null when behind the camera.
function projectPoint(px, py, pz) {
  const c = toCamera(px, py, pz);
  if (c[2] < R3.nearPlane) return null;
  const f = R3.focal;
  return [R3.W / 2 + (c[0] / c[2]) * f, R3.H / 2 - (c[1] / c[2]) * f, c[2]];
}

// Flush the queued polygons to the canvas, far to near.
function flushPolys(ctx) {
  R3.polys.sort((a, b) => b.depth - a.depth);
  for (const p of R3.polys) {
    ctx.fillStyle = p.fill;
    ctx.beginPath();
    ctx.moveTo(p.pts[0][0], p.pts[0][1]);
    for (let i = 1; i < p.pts.length; i++) ctx.lineTo(p.pts[i][0], p.pts[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  R3.polys.length = 0;
}
