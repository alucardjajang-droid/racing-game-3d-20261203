// Sakura Sprint GP 3D — the circuit.
// A closed Catmull-Rom spline through the control points, sampled finely with
// an arc-length table so any distance along the loop maps to a position, a
// tangent and a normal. Lap progress is arc length: cutting a corner cannot
// fake a lap, because progress only grows by driving along the spline.

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function buildTrack(points, samplesPerSegment) {
  const n = points.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < samplesPerSegment; j++) {
      const t = j / samplesPerSegment;
      pts.push({
        x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        z: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
      });
    }
  }
  // Tangents, normals and cumulative arc length.
  const m = pts.length;
  const cum = [0];
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % m];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    pts[i].tx = dx / len; pts[i].tz = dz / len;
    pts[i].nx = -pts[i].tz; pts[i].nz = pts[i].tx; // left normal
    cum.push(cum[i] + len);
  }
  const loopLength = cum[m];
  // Curvature per sample (for AI braking and for the minimap's shape).
  for (let i = 0; i < m; i++) {
    const a = pts[(i - 1 + m) % m], b = pts[(i + 1) % m];
    const turn = Math.atan2(
      pts[i].tx * b.tz - pts[i].tz * b.tx,
      pts[i].tx * b.tx + pts[i].tz * b.tz,
    );
    const back = Math.atan2(
      a.tx * pts[i].tz - a.tz * pts[i].tx,
      a.tx * pts[i].tx + a.tz * pts[i].tz,
    );
    pts[i].curve = (turn + back) / 2;
  }
  return { pts, cum, loopLength, count: m };
}

const TRACK = buildTrack(TRACK_POINTS, 24);

// Position, tangent and normal at arc distance s (wraps around the loop).
function trackAt(s) {
  const L = TRACK.loopLength;
  let d = ((s % L) + L) % L;
  // Binary search the arc-length table.
  let lo = 0, hi = TRACK.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (TRACK.cum[mid] <= d) lo = mid + 1; else hi = mid;
  }
  const i = Math.max(0, lo - 1);
  const segLen = TRACK.cum[i + 1] - TRACK.cum[i] || 1;
  const f = (d - TRACK.cum[i]) / segLen;
  const a = TRACK.pts[i], b = TRACK.pts[(i + 1) % TRACK.count];
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz,
    index: i, frac: f,
  };
}

// Nearest sample index to (x, z), searched in a window around a hint index.
// Returns the sample and the signed lateral offset (positive = left of centre).
function nearestSample(x, z, hint) {
  const m = TRACK.count;
  let best = hint, bestD = Infinity;
  const W = 48;
  for (let k = -W; k <= W; k++) {
    const i = ((hint + k) % m + m) % m;
    const p = TRACK.pts[i];
    const dx = x - p.x, dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD) { bestD = d2; best = i; }
  }
  const p = TRACK.pts[best];
  const lateral = (x - p.x) * p.nx + (z - p.z) * p.nz;
  return { index: best, lateral, dist: Math.sqrt(bestD) };
}

// Arc distance of the nearest sample, as a continuous value near `around`.
function sampleArc(index, around) {
  const L = TRACK.loopLength;
  let s = TRACK.cum[index];
  while (s < around - L / 2) s += L;
  while (s > around + L / 2) s -= L;
  return s;
}
