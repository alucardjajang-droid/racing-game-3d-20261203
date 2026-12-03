// Sakura Sprint GP 3D — the interface: HUD, minimap, title and results.
// The interface stays off the road: corners for the numbers, a small
// minimap, and big centre text only for moments (countdown, toasts, finish).

let MAP_BOUNDS = null;
function mapBounds() {
  if (MAP_BOUNDS) return MAP_BOUNDS;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of TRACK.pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
  }
  MAP_BOUNDS = { minX, maxX, minZ, maxZ };
  return MAP_BOUNDS;
}

function fmtTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}

function panel(ctx, x, y, w, h, alpha) {
  ctx.fillStyle = `rgba(16,8,28,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,127,176,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawMinimap(ctx, x, y, w, h) {
  const b = mapBounds();
  const sx = (px) => x + ((px - b.minX) / (b.maxX - b.minX)) * (w - 12) + 6;
  const sz = (pz) => y + ((pz - b.minZ) / (b.maxZ - b.minZ)) * (h - 12) + 6;
  panel(ctx, x, y, w, h, 0.62);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= TRACK.count; i++) {
    const p = TRACK.pts[i % TRACK.count];
    if (i === 0) ctx.moveTo(sx(p.x), sz(p.z)); else ctx.lineTo(sx(p.x), sz(p.z));
  }
  ctx.closePath(); ctx.stroke();
  // Start line tick.
  const t0 = trackAt(0);
  ctx.strokeStyle = CFG.hudGold; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(sx(t0.x) - 4, sz(t0.z)); ctx.lineTo(sx(t0.x) + 4, sz(t0.z)); ctx.stroke();
  // Dots: rivals white, player pink and bigger.
  for (const a of AI) {
    ctx.fillStyle = a.body;
    ctx.beginPath(); ctx.arc(sx(a.x), sz(a.z), 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ff5da2';
  ctx.beginPath(); ctx.arc(sx(PLAYER.x), sz(PLAYER.z), 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(sx(PLAYER.x), sz(PLAYER.z), 4.5, 0, Math.PI * 2); ctx.stroke();
}

function drawItemSlot(ctx, x, y, time) {
  panel(ctx, x, y, 190, 64, 0.62);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = CFG.hudDim;
  ctx.font = 'bold 11px Arial';
  ctx.fillText('ITEM  [E]', x + 12, y + 14);
  if (PLAYER.item) {
    const col = ITEM_COLORS[PLAYER.item];
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x + 28, y + 40, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px Arial';
    if (PLAYER.item === 'burst') { ctx.fillText('»', x + 23, y + 41); }
    if (PLAYER.item === 'shield') { ctx.fillText('◯', x + 21, y + 41); }
    if (PLAYER.item === 'scatter') { ctx.fillText('✿', x + 21, y + 41); }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Arial';
    ctx.fillText(ITEM_NAMES[PLAYER.item], x + 50, y + 41);
  } else {
    ctx.fillStyle = 'rgba(203,184,214,0.6)';
    ctx.font = '13px Arial';
    ctx.fillText('Drive through a pink box', x + 12, y + 40);
  }
}

function drawHUD(ctx, time) {
  const pos = positions();
  const rank = pos.findIndex((p) => p.isPlayer) + 1;
  ctx.textBaseline = 'alphabetic';
  // Top left: position and lap.
  ctx.textAlign = 'left';
  ctx.fillStyle = CFG.hudGold;
  ctx.font = 'bold 40px Arial';
  ctx.fillText(`P${rank}/8`, 24, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Arial';
  ctx.fillText(`LAP ${Math.min(PLAYER.lap, CFG.laps)}/${CFG.laps}`, 24, 92);
  if (time < PLAYER.shieldUntil) {
    ctx.fillStyle = CFG.hudGood;
    ctx.font = 'bold 16px Arial';
    ctx.fillText('◯ SHIELD', 24, 116);
  }
  // Top right: minimap.
  drawMinimap(ctx, 1280 - 224, 16, 200, 132);
  // Bottom left: speed, gear, nitro, item.
  const kmh = Math.round(Math.abs(PLAYER.speed) * 4.2);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 60px Arial';
  ctx.fillText(String(kmh), 24, 655);
  const w = ctx.measureText(String(kmh)).width; // measured at the 60px font
  ctx.font = 'bold 20px Arial';
  ctx.fillStyle = CFG.hudDim;
  ctx.fillText('km/h', 24 + w + 12, 655);
  const gear = kmh < 2 ? 'N' : String(Math.min(6, 1 + Math.floor(Math.abs(PLAYER.speed) / 9)));
  ctx.fillStyle = CFG.hudGold;
  ctx.font = 'bold 30px Arial';
  ctx.fillText('G' + gear, 24, 700);
  // Nitro bar.
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(110, 688, 150, 12);
  ctx.fillStyle = PLAYER.nitro > 25 ? CFG.hudGold : CFG.hudBad;
  ctx.fillRect(110, 688, 150 * (PLAYER.nitro / 100), 12);
  ctx.fillStyle = CFG.hudDim;
  ctx.font = 'bold 12px Arial';
  ctx.fillText('NITRO [SHIFT]', 110, 682);
  // Drift charge.
  if (PLAYER.drift && PLAYER.driftCharge > 0.2) {
    ctx.fillStyle = '#7dffb0';
    ctx.font = 'bold 15px Arial';
    ctx.fillText('DRIFT… release SPACE for a boost', 110, 714);
  }
  drawItemSlot(ctx, 300, 636, time);
  // Bottom right: lap times.
  ctx.textAlign = 'right';
  ctx.fillStyle = CFG.hudDim;
  ctx.font = 'bold 13px Arial';
  ctx.fillText('LAP TIME', 1256, 640);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Arial';
  ctx.fillText(fmtTime(R.raceTime - R.lapStart), 1256, 668);
  ctx.fillStyle = CFG.hudDim;
  ctx.font = 'bold 13px Arial';
  ctx.fillText(`LAST  ${fmtTime(R.lastLap)}    BEST  ${fmtTime(R.bestLap)}`, 1256, 694);
  // Bottom centre: controls hint.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(203,184,214,0.75)';
  ctx.font = '13px Arial';
  ctx.fillText('WASD / arrows drive  •  SPACE drift  •  SHIFT nitro  •  E use item  •  P pause  •  R restart', 640, 712);
  // Off-road warning.
  if (PLAYER.offRoad && R.state === 'racing') {
    ctx.fillStyle = CFG.hudBad;
    ctx.font = 'bold 22px Arial';
    ctx.fillText('OFF ROAD — SLOW', 640, 150);
  }
  // Centre toasts.
  if (R.toast && time < R.toast.until) {
    ctx.fillStyle = R.toast.color || CFG.hudGold;
    ctx.font = 'bold 34px Arial';
    ctx.globalAlpha = Math.min(1, (R.toast.until - time) * 2);
    ctx.fillText(R.toast.text, 640, 210);
    ctx.globalAlpha = 1;
  }
  // Countdown.
  if (R.state === 'countdown') {
    const n = Math.ceil(R.countdownT);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 120px Arial';
    ctx.fillText(n > 0 ? String(n) : 'GO!', 640, 380);
  }
  // Player marker and shield ring (screen space, over the 3D view).
  const sp = projectPoint(PLAYER.x, 2.9, PLAYER.z);
  if (sp && R.state !== 'title') {
    ctx.fillStyle = '#ff5da2';
    ctx.beginPath();
    ctx.moveTo(sp[0], sp[1]);
    ctx.lineTo(sp[0] - 9, sp[1] - 14);
    ctx.lineTo(sp[0] + 9, sp[1] - 14);
    ctx.closePath(); ctx.fill();
  }
  if (time < PLAYER.shieldUntil) {
    const sp2 = projectPoint(PLAYER.x, 0.8, PLAYER.z);
    if (sp2) {
      ctx.strokeStyle = 'rgba(125,255,176,0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sp2[0], sp2[1], 34, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

function drawTitle(ctx, time) {
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 92px Arial';
  ctx.fillText('SAKURA SPRINT', 640, 250);
  ctx.fillStyle = CFG.hudAccent;
  ctx.font = 'bold 54px Arial';
  ctx.fillText('GRAND PRIX 3D', 640, 312);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px Arial';
  ctx.fillText('A night Grand Prix under the cherry blossom', 640, 352);
  ctx.fillStyle = CFG.hudGold;
  ctx.font = 'bold 20px Arial';
  ctx.fillText('3 laps  •  8 cars  •  Pink boxes grant sakura powers', 640, 388);
  const pulse = 0.65 + 0.35 * Math.sin(time * 3);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Arial';
  ctx.fillText('Press SPACE or click to race', 640, 470);
  ctx.globalAlpha = 1;
  ctx.fillStyle = CFG.hudDim;
  ctx.font = '16px Arial';
  ctx.fillText('WASD / arrows to drive  •  SPACE drift  •  SHIFT nitro  •  E use item', 640, 512);
  ctx.fillText('Drive through glowing pink boxes for Petal Burst, Blossom Shield and Petal Scatter', 640, 538);
}

function drawResults(ctx) {
  panel(ctx, 340, 110, 600, 500, 0.88);
  ctx.textAlign = 'center';
  ctx.fillStyle = CFG.hudGold;
  ctx.font = 'bold 44px Arial';
  ctx.fillText('RACE COMPLETE', 640, 172);
  const me = R.results.find((r) => r.isPlayer);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Arial';
  ctx.fillText(me ? `You finished P${me.pos} — ${fmtTime(me.time)}` : '', 640, 208);
  ctx.textAlign = 'left';
  ctx.font = '18px Arial';
  let y = 248;
  ctx.fillStyle = CFG.hudDim;
  ctx.fillText('POS', 380, y); ctx.fillText('DRIVER', 440, y); ctx.fillText('TIME', 640, y); ctx.fillText('GAP', 800, y);
  y += 30;
  for (const r of R.results) {
    ctx.fillStyle = r.isPlayer ? CFG.hudAccent : '#ffffff';
    ctx.font = r.isPlayer ? 'bold 19px Arial' : '19px Arial';
    ctx.fillText(String(r.pos), 380, y);
    ctx.fillText(r.name, 440, y);
    ctx.fillText(fmtTime(r.time), 640, y);
    ctx.fillText(r.gap === 0 ? '—' : '+' + r.gap.toFixed(3), 800, y);
    y += 30;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = CFG.hudDim;
  ctx.font = '16px Arial';
  ctx.fillText('Press R to race again', 640, 580);
}
