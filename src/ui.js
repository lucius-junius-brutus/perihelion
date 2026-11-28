/* Perihelion — interface */
{
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { AU, DAY, YEAR, HOUR, MIN, MIN_NAMES, PLAYER, RIVAL } = Sim;
const SAVE_KEY = 'perihelion.save.v1';
const SPEEDS = [
  { l: '1m', t: '1 minute per second', v: 60 }, { l: '10m', t: '10 minutes per second', v: 600 }, { l: '1h', t: '1 hour per second', v: 3600 },
  { l: '6h', t: '6 hours per second', v: 21600, x: 1 }, { l: '1d', t: '1 day per second', v: 86400 }, { l: '5d', t: '5 days per second', v: 432000, x: 1 }, { l: '30d', t: '30 days per second', v: 2592000 },
];
const MCOL = { metals: '#b9c4d0', volatiles: '#6fc8ff', crystals: '#b48cff', exotics: '#ff9ad5' };
const ECOL = ['#5fd4ff', '#ff5c7a', '#c9a2ff'];

let S = null;
const UI = {
  view: 'system', sysId: null, cams: {}, gcam: null, sel: null, fleet: null, panel: null, speed: 4, paused: true,
  combatSpeed: 20, autoPause: true, lastSeq: 0, colSel: null, draft: null, designSel: null, logFilter: 'all',
  picks: [], hover: null, objOpen: true, splitSel: {}, lastSave: 0, appendOrders: false, galaxyPickFor: null,
};

/* ---------- formatting ---------- */
function fmtN(n, d) {
  if (n == null || isNaN(n)) return '–';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'k';
  return n.toFixed(d == null ? (a < 10 && a % 1 ? 1 : 0) : d);
}
function fmtDist(km) {
  if (km < 1e6) return Math.round(km).toLocaleString('en-US') + ' km';
  if (km < 0.05 * AU) return (km / 1e6).toFixed(km < 1e7 ? 2 : 1) + 'M km';
  return (km / AU).toFixed(km < 10 * AU ? 2 : 1) + ' AU';
}
function fmtSpd(v) { return Math.round(v).toLocaleString('en-US') + ' km/s'; }
function fmtDur(s) {
  if (!isFinite(s)) return '∞';
  if (s < 120) return Math.round(s) + ' s';
  if (s < 2 * HOUR) return Math.round(s / 60) + ' min';
  if (s < 2 * DAY) return (s / HOUR).toFixed(1) + ' h';
  if (s < 120 * DAY) return (s / DAY).toFixed(s < 10 * DAY ? 1 : 0) + ' days';
  return (s / YEAR).toFixed(1) + ' yr';
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(t, short) {
  const d = new Date(Date.UTC(2100, 0, 1) + t * 1000);
  const base = d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  if (short) return base;
  return base + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}
function costStr(c) { return MIN.filter(k => c[k]).map(k => '<span class="m" style="color:' + MCOL[k] + '">' + fmtN(c[k]) + ' ' + MIN_NAMES[k].slice(0, 3).toLowerCase() + '</span>').join(' '); }
const P = () => S.empires[PLAYER];

/* ---------- toast & log ---------- */
function toast(msg, kind, onclick) {
  const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg;
  if (onclick) t.onclick = () => { onclick(); t.remove(); }; else t.onclick = () => t.remove();
  const box = $('#toasts'); box.prepend(t); while (box.children.length > 4) box.lastChild.remove();
  setTimeout(() => t.remove(), kind === 'bad' ? 9000 : 6000);
}
const EVK = { loss: 'bad', colony: 'good', ruins: 'relic', contact: 'bad', over: 'good', research: 'good', survey: '', explore: '' };
function processEvents() {
  if (!S) return;
  for (const e of S.log) {
    if (!e.seq || e.seq <= UI.lastSeq) continue;
    UI.lastSeq = e.seq;
    if (e.emp !== PLAYER || e.minor) continue;
    if (['build', 'fleet'].includes(e.type) && !e.fleet) continue;
    if (e.type === 'build') continue;
    toast(e.msg, EVK[e.type], e.sys ? () => focusSys(e.sys, e.x, e.y) : null);
  }
}
function handleInterrupt() {
  const e = S.interrupt; if (!e) return; S.interrupt = null;
  if (!UI.autoPause && e.type !== 'over') return;
  if (['contact', 'colony', 'ruins', 'over'].includes(e.type)) {
    if (e.type === 'contact' && UI.lastPauseT && S.time - UI.lastPauseT < 600) return;
    UI.lastPauseT = S.time; setPaused(true);
    if (e.sys != null && e.type === 'contact') { focusSys(e.sys); if (e.fleet && S.fleets[e.fleet]) { const f = S.fleets[e.fleet]; const c = cam(); c.x = f.x; c.y = f.y; c.s = Math.max(c.s, 1 / 60000); } }
    if (e.type === 'over') showOver();
  }
}

/* ---------- camera ---------- */
function cam(sysId) {
  sysId = sysId == null ? UI.sysId : sysId;
  if (!UI.cams[sysId]) { const sys = S.systems[sysId]; const orb = sys.bodies.map(id => S.bodies[id]).filter(b => b.parent == null && b.type !== 'asteroid').map(b => b.orbit).sort((a, b) => a - b); const fit = orb.length ? orb[Math.max(0, Math.min(orb.length - 1, Math.ceil(orb.length * 0.6) - 1))] : AU; UI.cams[sysId] = { x: 0, y: 0, s: Math.min(W, H) / 2.4 / Math.max(fit, 0.05 * AU) }; }
  return UI.cams[sysId];
}
function focusSys(sysId, x, y) {
  if (!P().known[sysId]) return;
  UI.sysId = sysId; UI.view = 'system'; setRail();
  if (x != null) { const c = cam(); c.x = x; c.y = y; c.s = Math.max(c.s, 1 / 200000); }
}
function centerOn(x, y, minScale) { const c = cam(); c.x = x; c.y = y; if (minScale) c.s = Math.max(c.s, minScale); }

/* ---------- canvas ---------- */
const cv = $('#cv'); const ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  const r = cv.getBoundingClientRect(); W = r.width; H = r.height;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
}
const stars = []; for (let i = 0; i < 420; i++) stars.push([Math.random(), Math.random(), Math.random() * 0.8 + 0.2, Math.random()]);

function bodyStyle(b) {
  if (b.type === 'gas') return ['#d9a768', '#7a5530'];
  if (b.type === 'ice') return ['#b6dbef', '#4a6b80'];
  if (b.type === 'asteroid') return ['#9a948c', '#4c4842'];
  if (b.type === 'dwarf') return ['#c3b8cf', '#5c5466'];
  if (b.hab >= 0.5) return ['#6fd0b0', '#215a50'];
  if (b.hab > 0) return ['#c7a77f', '#5f4a32'];
  return ['#b9927a', '#523a2e'];
}
function bodyPx(b, s) { const real = b.radius * s; const sym = b.type === 'gas' ? 7 : b.type === 'asteroid' ? 2.2 : b.parent != null ? 2.6 : 4; return Math.max(sym, real); }
function visibleFleets(sysId) {
  const out = [];
  for (const id in S.fleets) { const f = S.fleets[id]; if (f.sys !== sysId || !f.ships.length) continue; if (f.emp === PLAYER || P().det[f.id]) out.push(f); }
  return out;
}
function presence(sysId) {
  for (const id in S.fleets) if (S.fleets[id].emp === PLAYER && S.fleets[id].sys === sysId) return true;
  for (const id in S.colonies) if (S.colonies[id].emp === PLAYER && S.colonies[id].sys === sysId) return true;
  return false;
}

function drawSystem() {
  const sys = S.systems[UI.sysId]; const c = cam();
  const sx = x => W / 2 + (x - c.x) * c.s, sy = y => H / 2 + (y - c.y) * c.s;
  const picks = UI.picks = [];
  ctx.fillStyle = '#05090f'; ctx.fillRect(0, 0, W, H);
  for (const st of stars) { ctx.globalAlpha = st[2] * 0.55; ctx.fillStyle = st[3] > 0.92 ? '#ffe9cf' : '#cfe3ff'; ctx.fillRect(st[0] * W, st[1] * H, st[3] > 0.97 ? 1.6 : 1, st[3] > 0.97 ? 1.6 : 1); }
  ctx.globalAlpha = 1;
  const ox = sx(0), oy = sy(0);
  // range rings
  const steps = [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50];
  let st = steps.find(v => v * AU * c.s > 110) || 50;
  ctx.strokeStyle = 'rgba(109,143,176,.07)'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(109,143,176,.35)'; ctx.font = '10.5px ' + getComputedStyle(document.body).getPropertyValue('--f-m');
  const maxR = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy));
  for (let k = 1; k * st * AU * c.s < maxR && k < 60; k++) {
    const r = k * st * AU * c.s; ctx.beginPath(); ctx.arc(ox, oy, r, 0, 6.2832); ctx.stroke();
    if (k % 2 === 1 || st >= 1) ctx.fillText(fmtDist(k * st * AU), ox + r * 0.7071 + 3, oy - r * 0.7071 - 3);
  }
  // orbits
  for (const bid of sys.bodies) {
    const b = S.bodies[bid]; let cx = ox, cy = oy;
    if (b.parent != null) { const p = Sim.bodyPos(S, S.bodies[b.parent]); cx = sx(p[0]); cy = sy(p[1]); }
    const r = b.orbit * c.s; if (r < (b.parent != null ? 10 : 3) || r > 5e5) continue;
    ctx.strokeStyle = b.parent != null ? 'rgba(109,143,176,.16)' : b.type === 'asteroid' ? 'rgba(109,143,176,.11)' : 'rgba(109,143,176,.26)';
    ctx.setLineDash(b.type === 'asteroid' ? [2, 5] : []);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.2832); ctx.stroke();
  }
  ctx.setLineDash([]);
  // star
  const inner = Math.min(...sys.bodies.map(id => S.bodies[id]).filter(b => b.parent == null).map(b => b.orbit * c.s), 1e9);
  const sr = Math.max(Math.min(6, inner * 0.18), 696000 * Math.sqrt(sys.mass) * c.s);
  const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, sr * 4.5);
  g.addColorStop(0, sys.color); g.addColorStop(0.22, sys.color + 'cc'); g.addColorStop(0.5, sys.color + '22'); g.addColorStop(1, 'transparent');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ox, oy, sr * 4.5, 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ox, oy, sr * 0.55, 0, 6.2832); ctx.fill();
  // labels collect
  const labels = [];
  const known = P().known[sys.id];
  // bodies
  for (const bid of sys.bodies) {
    const b = S.bodies[bid]; const p = Sim.bodyPos(S, b); const x = sx(p[0]), y = sy(p[1]);
    if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
    if (b.parent != null) { const pp = Sim.bodyPos(S, S.bodies[b.parent]); if (b.orbit * c.s < 10) continue; }
    const r = bodyPx(b, c.s); const [col, dark] = bodyStyle(b);
    const gg = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    gg.addColorStop(0, col); gg.addColorStop(1, dark); ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    if (b.type === 'gas' && r > 6) { ctx.strokeStyle = 'rgba(255,240,210,.18)'; ctx.lineWidth = Math.max(1, r * 0.12); ctx.beginPath(); ctx.moveTo(x - r * 0.9, y - r * 0.25); ctx.lineTo(x + r * 0.9, y - r * 0.25); ctx.moveTo(x - r * 0.95, y + r * 0.2); ctx.lineTo(x + r * 0.95, y + r * 0.2); ctx.stroke(); ctx.lineWidth = 1; }
    const col2 = Sim.colonyAt(S, b.id);
    if (col2 && (col2.emp === PLAYER || P().knownCol[col2.id])) {
      ctx.strokeStyle = ECOL[col2.emp]; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 6.2832); ctx.stroke(); ctx.lineWidth = 1;
      if (col2.isHome) { ctx.beginPath(); ctx.arc(x, y, r + 7, 0, 6.2832); ctx.globalAlpha = .5; ctx.stroke(); ctx.globalAlpha = 1; }
    }
    if (b.ruins && b.surveyed[PLAYER] && !b.ruinsTaken) { ctx.fillStyle = '#c9a2ff'; ctx.beginPath(); ctx.moveTo(x, y - r - 9); ctx.lineTo(x + 4, y - r - 4); ctx.lineTo(x, y - r + 1); ctx.lineTo(x - 4, y - r - 4); ctx.fill(); }
    if (UI.sel && UI.sel.k === 'body' && UI.sel.id === b.id) { ctx.strokeStyle = '#fff'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, r + 10, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]); }
    picks.push({ k: 'body', id: b.id, x, y, r: Math.max(r, 8) + 4, pri: 2 });
    const major = b.parent == null && b.type !== 'asteroid';
    const show = major || c.s * AU > (b.type === 'asteroid' ? 900 : 300) || (col2 && col2.emp === PLAYER);
    if (show) labels.push({ x: x + r + 5, y: y + 4, t: b.name, col: col2 && col2.emp === PLAYER ? '#bfeeff' : b.parent != null ? '#8396ab' : '#b3c3d3', pri: col2 ? 3 : major ? 2 : 1 });
  }
  // jump points
  for (const jid of sys.jps) {
    if (!P().jpKnown[jid]) continue;
    const j = S.jps[jid]; const x = sx(j.x), y = sy(j.y);
    const exp = P().jpExplored[jid];
    ctx.strokeStyle = exp ? '#8fd8ff' : '#7d8ea0'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 3, 0, 6.2832); ctx.stroke(); ctx.lineWidth = 1;
    picks.push({ k: 'jp', id: jid, x, y, r: 12, pri: 2 });
    labels.push({ x: x + 11, y: y + 4, t: exp ? '⟶ ' + S.systems[S.jps[j.dest].sys].name : 'Unexplored jump point', col: exp ? '#8fd8ff' : '#7d8ea0', pri: 3 });
  }
  // ghost contacts
  for (const id in P().contacts) {
    const k = P().contacts[id]; if (k.sys !== sys.id || P().det[id]) continue;
    const x = sx(k.x), y = sy(k.y); ctx.strokeStyle = ECOL[k.emp] + '88'; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
    labels.push({ x: x + 10, y: y + 4, t: 'Last seen ' + fmtDur(S.time - k.t) + ' ago', col: ECOL[k.emp] + 'aa', pri: 1 });
  }
  // selected fleet overlays
  const af = UI.fleet && S.fleets[UI.fleet];
  if (af && af.sys === sys.id) {
    const x = sx(af.x), y = sy(af.y);
    let s = 0; for (const id of af.ships) s = Math.max(s, Sim.shipSensor(S, S.ships[id]));
    const rr = s * 1e6 * c.s; if (rr > 12 && rr < 2e5) { ctx.strokeStyle = 'rgba(95,212,255,.18)'; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]); }
    const R = Sim.fleetRanges(S, af);
    if (R.max) { const r1 = R.max * c.s; if (r1 > 6 && r1 < 2e5) { ctx.strokeStyle = 'rgba(255,92,122,.28)'; ctx.beginPath(); ctx.arc(x, y, r1, 0, 6.2832); ctx.stroke(); } if (R.min < R.max) { const r2 = R.min * c.s; if (r2 > 6 && r2 < 2e5) { ctx.strokeStyle = 'rgba(255,92,122,.18)'; ctx.beginPath(); ctx.arc(x, y, r2, 0, 6.2832); ctx.stroke(); } } }
    // order path
    let px = af.x, py = af.y; ctx.strokeStyle = 'rgba(95,212,255,.6)'; ctx.setLineDash([5, 5]);
    for (const o of af.orders) {
      if (o.type === 'jump' && S.jps[o.jp].sys !== sys.id) break;
      const t = Sim.orderTarget(S, af, o); if (!t) break;
      ctx.beginPath(); ctx.moveTo(sx(px), sy(py)); ctx.lineTo(sx(t[0]), sy(t[1])); ctx.stroke(); px = t[0]; py = t[1];
      if (o.type === 'jump') break;
    }
    ctx.setLineDash([]);
  }
  // fleets
  const fleetLabels = [];
  for (const f of visibleFleets(sys.id)) {
    const x = sx(f.x), y = sy(f.y); if (x < -40 || y < -40 || x > W + 40 || y > H + 40) { picks.push({ k: 'fleet', id: f.id, x, y, r: 0 }); continue; }
    const col = ECOL[f.emp]; const stn = Sim.isStationFleet(S, f);
    f._px = f._px == null ? f.x : f._px; f._py = f._py == null ? f.y : f._py;
    let ang = f._ang || -Math.PI / 2; if (f.moving && (Math.abs(f.x - f._px) + Math.abs(f.y - f._py) > 1)) { ang = Math.atan2(f.y - f._py, f.x - f._px); f._ang = ang; }
    f._px = f.x; f._py = f.y;
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    if (stn) { ctx.strokeRect(-5, -5, 10, 10); ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.moveTo(0, -8); ctx.lineTo(0, 8); ctx.stroke(); }
    else { ctx.rotate(ang + Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); if (f.emp === PLAYER) ctx.fill(); else { ctx.fillStyle = col + '55'; ctx.fill(); ctx.stroke(); } }
    ctx.restore();
    const surveying = f.orders[0] && f.orders[0].type === 'survey';
    if (surveying) { const ph = (performance.now() / 1400) % 1; ctx.strokeStyle = 'rgba(98,224,166,' + (0.6 * (1 - ph)) + ')'; ctx.beginPath(); ctx.arc(x, y, 8 + ph * 24, 0, 6.2832); ctx.stroke(); }
    if ((UI.sel && UI.sel.k === 'fleet' && UI.sel.id === f.id) || UI.fleet === f.id) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 13, 0, 6.2832); ctx.stroke(); }
    picks.push({ k: 'fleet', id: f.id, x, y, r: 13, pri: 3 });
    const nm = f.emp === PLAYER ? f.name : (S.empires[f.emp].monster ? 'Sentinels' : S.empires[f.emp].name.split(' ')[0]);
    const grp = fleetLabels.find(g => g.emp === f.emp && Math.abs(g.x - x) < 10 && Math.abs(g.y - y) < 10);
    if (grp) { grp.n++; grp.ships += f.ships.length; } else fleetLabels.push({ emp: f.emp, x, y, nm, n: 1, ships: f.ships.length, col: f.emp === PLAYER ? '#cfefff' : col });
  }
  for (const g of fleetLabels) labels.push({ x: g.x + 12, y: g.y + 21, t: g.n > 1 ? g.nm + ' + ' + (g.n - 1) + ' more · ' + g.ships + ' ships' : g.nm + ' · ' + g.ships, col: g.col, pri: 4 });
  // missiles & fx (only where we have eyes)
  if (presence(sys.id)) {
    for (const id in S.missiles) { const m = S.missiles[id]; if (m.sys !== sys.id) continue; const x = sx(m.x), y = sy(m.y); ctx.fillStyle = ECOL[m.emp]; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); const tf = S.fleets[m.tf]; if (tf) { const d = Math.hypot(tf.x - m.x, tf.y - m.y) || 1; ctx.strokeStyle = ECOL[m.emp] + '66'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (tf.x - m.x) / d * 10, y - (tf.y - m.y) / d * 10); ctx.stroke(); } }
    for (const fx of S.fx) {
      if (fx.sys !== sys.id) continue; const age = (S.time - fx.t) / fx.life; const a = Math.max(0, 1 - age);
      if (fx.k === 'laser' || fx.k === 'railgun') {
        ctx.strokeStyle = (fx.k === 'laser' ? (fx.emp === PLAYER ? 'rgba(130,230,255,' : 'rgba(255,120,150,') : 'rgba(255,225,160,') + a + ')';
        ctx.lineWidth = fx.k === 'laser' ? 1.6 : 1; ctx.setLineDash(fx.k === 'railgun' ? [2, 4] : []);
        ctx.beginPath(); ctx.moveTo(sx(fx.x), sy(fx.y)); ctx.lineTo(sx(fx.tx), sy(fx.ty)); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
      } else if (fx.k === 'boom') {
        const r = 6 + 30 * age; ctx.strokeStyle = 'rgba(255,190,120,' + a + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx(fx.x), sy(fx.y), r, 0, 6.2832); ctx.stroke(); ctx.lineWidth = 1;
      } else if (fx.k === 'pd' || fx.k === 'mhit') {
        ctx.fillStyle = fx.k === 'pd' ? 'rgba(160,230,255,' + a + ')' : 'rgba(255,170,90,' + a + ')';
        ctx.beginPath(); ctx.arc(sx(fx.x) + (fx.k === 'pd' ? 10 : 0), sy(fx.y) - (fx.k === 'pd' ? 6 : 0), 2 + 5 * age, 0, 6.2832); ctx.fill();
      }
    }
  }
  // labels with simple collision
  labels.sort((a, b) => b.pri - a.pri);
  const placed = []; ctx.font = '12px ' + getComputedStyle(document.body).getPropertyValue('--f-ui');
  for (const L of labels) {
    const w = ctx.measureText(L.t).width; const box = [L.x, L.y - 11, L.x + w, L.y + 3];
    if (box[2] < 0 || box[0] > W || box[3] < 0 || box[1] > H) continue;
    if (placed.some(p => !(box[2] < p[0] || box[0] > p[2] || box[3] < p[1] || box[1] > p[3]))) continue;
    placed.push(box); ctx.fillStyle = 'rgba(5,9,15,.6)'; ctx.fillRect(box[0] - 2, box[1], w + 4, 15); ctx.fillStyle = L.col; ctx.fillText(L.t, L.x, L.y);
  }
  // survey status
  if (known && !known.surveyed) { ctx.fillStyle = 'rgba(242,198,109,.85)'; ctx.font = '12px ' + getComputedStyle(document.body).getPropertyValue('--f-ui'); ctx.fillText('Unsurveyed: ' + Math.round(known.progress * 100) + '%', 14, H - 16); }
}

/* galaxy */
function gTransform() {
  const sysList = Object.values(S.systems).filter(s => P().known[s.id]);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of sysList) { x0 = Math.min(x0, s.gx); x1 = Math.max(x1, s.gx); y0 = Math.min(y0, s.gy); y1 = Math.max(y1, s.gy); }
  if (sysList.length < 2) { x0 -= 20; x1 += 20; y0 -= 12; y1 += 12; }
  const ins = !$('#insp').hidden && W > 760 ? $('#insp').offsetWidth : 0; const UW = W - ins; const bot = !$('#battle').hidden ? 170 : 0;
  const pad = 80; const sc = Math.min((UW - pad * 2) / Math.max(10, x1 - x0), (H - bot - pad * 2) / Math.max(8, y1 - y0));
  return { sc, ox: UW / 2 - (x0 + x1) / 2 * sc, oy: (H - bot) / 2 + 20 - (y0 + y1) / 2 * sc };
}
function drawGalaxy() {
  const picks = UI.picks = [];
  ctx.fillStyle = '#05090f'; ctx.fillRect(0, 0, W, H);
  for (const st of stars) { ctx.globalAlpha = st[2] * 0.4; ctx.fillStyle = '#cfe3ff'; ctx.fillRect(st[0] * W, st[1] * H, 1, 1); }
  ctx.globalAlpha = 1;
  const T = gTransform(); const gx = s => T.ox + s.gx * T.sc, gy = s => T.oy + s.gy * T.sc;
  const e = P();
  // lanes
  for (const id in S.jps) {
    const j = S.jps[id]; if (!e.jpKnown[id] || !e.known[j.sys]) continue;
    const a = S.systems[j.sys];
    if (e.jpExplored[id]) { const b = S.systems[S.jps[j.dest].sys]; if (j.id > j.dest) continue; ctx.strokeStyle = 'rgba(143,216,255,.45)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(gx(a), gy(a)); ctx.lineTo(gx(b), gy(b)); ctx.stroke(); ctx.lineWidth = 1; }
    else { const ang = Math.atan2(j.y, j.x); ctx.strokeStyle = 'rgba(160,175,190,.5)'; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(gx(a), gy(a)); ctx.lineTo(gx(a) + Math.cos(ang) * 26, gy(a) + Math.sin(ang) * 26); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = 'rgba(160,175,190,.8)'; ctx.font = '11px ' + getComputedStyle(document.body).getPropertyValue('--f-ui'); ctx.fillText('?', gx(a) + Math.cos(ang) * 31 - 3, gy(a) + Math.sin(ang) * 31 + 4); }
  }
  // selected fleet route
  const af = UI.fleet && S.fleets[UI.fleet];
  if (af) {
    let s = S.systems[af.sys]; ctx.strokeStyle = 'rgba(95,212,255,.9)'; ctx.lineWidth = 2.5;
    for (const o of af.orders) { if (o.type !== 'jump') continue; const t = S.systems[S.jps[S.jps[o.jp].dest].sys]; if (!e.known[t.id]) break; ctx.beginPath(); ctx.moveTo(gx(s), gy(s)); ctx.lineTo(gx(t), gy(t)); ctx.stroke(); s = t; }
    ctx.lineWidth = 1;
  }
  const font = getComputedStyle(document.body).getPropertyValue('--f-ui');
  for (const sid in e.known) {
    const s = S.systems[sid]; const x = gx(s), y = gy(s); const k = e.known[sid];
    const g = ctx.createRadialGradient(x, y, 0, x, y, 18); g.addColorStop(0, s.color); g.addColorStop(0.3, s.color + '66'); g.addColorStop(1, 'transparent');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 18, 0, 6.2832); ctx.fill();
    ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 6.2832); ctx.fill();
    if (!k.surveyed) { ctx.strokeStyle = 'rgba(242,198,109,.7)'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(x, y, 10, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]); }
    const mine = Object.values(S.colonies).filter(c => c.sys === s.id && c.emp === PLAYER);
    const theirs = Object.values(S.colonies).filter(c => c.sys === s.id && c.emp !== PLAYER && e.knownCol[c.id]);
    if (mine.length) { ctx.strokeStyle = ECOL[0]; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 13, 0, 6.2832); ctx.stroke(); ctx.lineWidth = 1; }
    if (theirs.length) { ctx.strokeStyle = ECOL[1]; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, mine.length ? 17 : 13, 0, 6.2832); ctx.stroke(); ctx.lineWidth = 1; }
    if (s.bodies.some(b => S.bodies[b].ruins && S.bodies[b].surveyed[PLAYER] && !S.bodies[b].ruinsTaken)) { ctx.fillStyle = '#c9a2ff'; ctx.beginPath(); ctx.moveTo(x - 16, y - 16); ctx.lineTo(x - 12, y - 12); ctx.lineTo(x - 16, y - 8); ctx.lineTo(x - 20, y - 12); ctx.fill(); }
    const myF = Object.values(S.fleets).filter(f => f.sys === s.id && f.emp === PLAYER && !Sim.isStationFleet(S, f)).length;
    const foes = Object.values(e.contacts).filter(c => c.sys === s.id && S.time - c.t < 60 * DAY);
    ctx.font = '600 13px ' + font; ctx.fillStyle = sid == UI.sysId ? '#fff' : '#c7d6e4'; ctx.fillText(s.name, x + 12, y + 4);
    ctx.font = '11px ' + font; let ly = y + 18;
    if (myF) { ctx.fillStyle = '#8fdcff'; ctx.fillText(myF + ' fleet' + (myF > 1 ? 's' : ''), x + 12, ly); ly += 13; }
    if (foes.length) { ctx.fillStyle = '#ff8aa0'; ctx.fillText(foes.reduce((a, c) => a + c.n, 0) + ' hostile ships', x + 12, ly); ly += 13; }
    if (UI.sel && UI.sel.k === 'sys' && UI.sel.id === s.id) { ctx.strokeStyle = '#fff'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, 22, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]); }
    picks.push({ k: 'sys', id: s.id, x, y, r: 22, pri: 1 });
  }

}

function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (!S) { ctx.fillStyle = '#05090f'; ctx.fillRect(0, 0, W, H); return; }
  if (UI.view === 'galaxy') drawGalaxy(); else drawSystem();
}

/* ---------- input ---------- */
const ptrs = new Map(); let drag = null, pinch = null, downAt = null, lastTap = 0;
function pickAt(x, y) {
  let best = null, bd = Infinity;
  for (const p of UI.picks) { const d = Math.hypot(p.x - x, p.y - y); if (d <= p.r && (d - (p.pri || 0) * 4) < bd) { bd = d - (p.pri || 0) * 4; best = p; } }
  return best;
}
function worldAt(x, y) { const c = cam(); return [c.x + (x - W / 2) / c.s, c.y + (y - H / 2) / c.s]; }
cv.addEventListener('pointerdown', ev => {
  cv.setPointerCapture(ev.pointerId); ptrs.set(ev.pointerId, [ev.offsetX, ev.offsetY]);
  hideCtx();
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: S && UI.view === 'system' ? cam().s : 1 }; drag = null; return; }
  drag = { x: ev.offsetX, y: ev.offsetY, moved: false, btn: ev.button }; downAt = performance.now();
});
cv.addEventListener('pointermove', ev => {
  if (!ptrs.has(ev.pointerId)) return; ptrs.set(ev.pointerId, [ev.offsetX, ev.offsetY]);
  if (!S || UI.view !== 'system') return;
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); const c = cam(); const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; zoomAt(mx, my, pinch.s * d / pinch.d / c.s); return; }
  if (!drag) return;
  const dx = ev.offsetX - drag.x, dy = ev.offsetY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved && drag.btn === 0) { const c = cam(); c.x -= dx / c.s; c.y -= dy / c.s; drag.x = ev.offsetX; drag.y = ev.offsetY; }
});
cv.addEventListener('pointerup', ev => {
  ptrs.delete(ev.pointerId); if (ptrs.size < 2) pinch = null;
  if (!drag || !S) { drag = null; return; }
  const d = drag; drag = null; if (d.moved) return;
  const x = ev.offsetX, y = ev.offsetY; const p = pickAt(x, y);
  const long = performance.now() - downAt > 480;
  if (d.btn === 2 || long || (UI.orderMode && ev.pointerType !== 'mouse')) { openCtx(x, y, p, ev.shiftKey); return; }
  const now = performance.now(); const dbl = now - lastTap < 320; lastTap = now;
  if (UI.view === 'galaxy') {
    if (p) {
      if (UI.galaxyPickFor && S.fleets[UI.galaxyPickFor]) { UI.fleet = UI.galaxyPickFor; openCtx(x, y, p, ev.shiftKey); return; }
      if (UI.fleet && S.fleets[UI.fleet] && d.btn === 2) { openCtx(x, y, p, ev.shiftKey); return; }
      select({ k: 'sys', id: p.id }); if (dbl) { focusSys(p.id); }
    } else select(null);
    return;
  }
  if (UI.orderMode) { openCtx(x, y, p, ev.shiftKey); return; }
  const stack = stackAt(x, y);
  if (stack.length > 1) { openPicker(x, y, stack); return; }
  if (p) select({ k: p.k, id: p.id }); else select(null);
});
function stackAt(x, y) {
  const seen = new Set(); const out = [];
  for (const p of UI.picks) { if (!p.r) continue; if (Math.hypot(p.x - x, p.y - y) > Math.max(p.r, 14)) continue; const key = p.k + p.id; if (seen.has(key)) continue; seen.add(key); out.push(p); }
  return out.sort((a, b) => (a.k === 'body' ? -1 : 0) - (b.k === 'body' ? -1 : 0));
}
function pickLabel(p) {
  if (p.k === 'body') { const b = S.bodies[p.id]; const c = Sim.colonyAt(S, b.id); return b.name + (c && c.emp === PLAYER ? ' · colony' : ' · ' + b.type); }
  if (p.k === 'jp') return 'Jump point';
  if (p.k === 'fleet') { const f = S.fleets[p.id]; if (!f) return '?'; return (f.emp === PLAYER ? f.name : (S.empires[f.emp].monster ? 'Sentinels' : S.empires[f.emp].name)) + ' · ' + f.ships.length + ' ship' + (f.ships.length > 1 ? 's' : ''); }
  return p.k;
}
function openPicker(x, y, stack) {
  const box = $('#ctx');
  box.innerHTML = '<div class="h">Select</div>' + stack.map((p, i) => '<button data-pk="' + i + '" style="' + (p.k === 'fleet' ? 'color:' + ECOL[S.fleets[p.id].emp] : '') + '">' + esc(pickLabel(p)) + '</button>').join('');
  box.hidden = false;
  const bw = box.offsetWidth, bh = box.offsetHeight;
  box.style.left = Math.min(x + 8, W - bw - 8) + 'px'; box.style.top = Math.min(y + 8, H - bh - 8) + 'px';
  box.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { const p = stack[+b.dataset.pk]; hideCtx(); select({ k: p.k, id: p.id }); });
}
cv.addEventListener('contextmenu', ev => ev.preventDefault());
cv.addEventListener('wheel', ev => { ev.preventDefault(); if (!S || UI.view !== 'system') return; zoomAt(ev.offsetX, ev.offsetY, Math.pow(1.0018, -ev.deltaY)); }, { passive: false });
function zoomAt(x, y, k) {
  const c = cam(); const [wx, wy] = worldAt(x, y);
  c.s = Math.min(1 / 50, Math.max(1 / (120 * AU / Math.max(W, 300) * 2), c.s * k));
  c.x = wx - (x - W / 2) / c.s; c.y = wy - (y - H / 2) / c.s;
}
$('#zin').onclick = () => zoomAt(W / 2, H / 2, 1.8);
$('#zout').onclick = () => zoomAt(W / 2, H / 2, 1 / 1.8);
$('#zfit').onclick = () => { if (UI.view !== 'system') return; const c = cam(); const sys = S.systems[UI.sysId]; let m = 0.5 * AU; for (const b of sys.bodies) if (S.bodies[b].parent == null && S.bodies[b].type !== 'asteroid') m = Math.max(m, S.bodies[b].orbit); for (const j of sys.jps) if (P().jpKnown[j]) m = Math.max(m, Math.hypot(S.jps[j].x, S.jps[j].y)); c.x = 0; c.y = 0; c.s = Math.min(W, H) / 2.3 / m; };
$('#zsel').onclick = () => { const f = UI.fleet && S.fleets[UI.fleet]; if (f) { focusSys(f.sys); centerOn(f.x, f.y, 1 / 400000); } };

document.addEventListener('keydown', ev => {
  if (!S || ev.target.matches('input,textarea,select')) return;
  if (ev.code === 'Space') { ev.preventDefault(); setPaused(!UI.paused); }
  else if (/^Digit[1-7]$/.test(ev.code)) setSpeed(+ev.code.slice(5) - 1);
  else if (ev.key === 'Escape') { hideCtx(); if (UI.panel) openPanel(null); else select(null); UI.orderMode = false; }
  else if (ev.key === 'g') setView(UI.view === 'galaxy' ? 'system' : 'galaxy');
  else if (ev.key === 'f') $('#zsel').click();
});

/* ---------- context orders ---------- */
function hideCtx() { $('#ctx').hidden = true; }
function shipsWith(f, comp) { return f.ships.some(id => Sim.alive(S, S.ships[id], comp) > 0); }
function issue(f, sysId, final, append) {
  if (sysId === (append ? Sim.orderEndSys(S, f) : f.sys)) { Sim.cmd.orders(S, f.id, final ? [final] : [], append); return true; }
  const ok = Sim.cmd.gotoSys(S, f.id, sysId, final, append);
  if (!ok) toast('No known route to ' + S.systems[sysId].name + '. Explore the jump points first.', 'bad');
  return ok;
}
function ordersFor(f, p, wx, wy) {
  const out = []; const e = P();
  if (!p) {
    if (UI.view === 'system' && UI.sysId === f.sys) out.push({ l: 'Move here', fn: a => Sim.cmd.orders(S, f.id, [{ type: 'move', x: wx, y: wy }], a) });
    else if (UI.view === 'system') out.push({ l: 'Go to ' + S.systems[UI.sysId].name + ' and move here', fn: a => issue(f, UI.sysId, { type: 'move', x: wx, y: wy }, a) });
    if (shipsWith(f, 'survey') && UI.view === 'system' && !e.known[UI.sysId].surveyed) out.push({ l: 'Survey ' + S.systems[UI.sysId].name, fn: a => issue(f, UI.sysId, { type: 'survey' }, a) });
    return out;
  }
  if (p.k === 'body') {
    const b = S.bodies[p.id]; const col = Sim.colonyAt(S, b.id);
    out.push({ l: 'Move to ' + b.name, fn: a => issue(f, b.sys, { type: 'body', body: b.id }, a) });
    if (shipsWith(f, 'colony') && (!col || col.emp === PLAYER)) out.push({ l: (col ? 'Add colonists to ' : Sim.habCap(S, b, e) > 0 ? 'Found colony on ' : 'Found outpost on ') + b.name, fn: a => issue(f, b.sys, { type: 'colonize', body: b.id }, a) });
    if (col && col.emp !== PLAYER && Sim.fleetTroops(S, f) > 0) out.push({ l: 'Invade ' + col.name + ' (' + Sim.fleetTroops(S, f).toFixed(0) + ' troops)', fn: a => issue(f, b.sys, { type: 'invade', body: b.id }, a) });
    if (b.ruins && !b.ruinsTaken && b.surveyed[PLAYER] && shipsWith(f, 'survey')) out.push({ l: 'Excavate ruins on ' + b.name, fn: a => issue(f, b.sys, { type: 'body', body: b.id }, a) });
    if (shipsWith(f, 'survey') && !e.known[b.sys].surveyed) out.push({ l: 'Survey from ' + b.name, fn: a => { issue(f, b.sys, { type: 'body', body: b.id }, a); Sim.cmd.orders(S, f.id, [{ type: 'survey' }], true); } });
  } else if (p.k === 'jp') {
    const j = S.jps[p.id]; const to = e.jpExplored[j.id] ? S.systems[S.jps[j.dest].sys].name : 'unexplored space';
    out.push({ l: 'Jump to ' + to, fn: a => issue(f, j.sys, { type: 'jump', jp: j.id }, a) });
    out.push({ l: 'Move to jump point', fn: a => issue(f, j.sys, { type: 'move', x: j.x, y: j.y }, a) });
    if (shipsWith(f, 'survey') && !e.jpExplored[j.id]) out.push({ l: 'Jump and survey beyond', fn: a => { if (issue(f, j.sys, { type: 'jump', jp: j.id }, a)) Sim.cmd.orders(S, f.id, [{ type: 'survey' }], true); } });
  } else if (p.k === 'fleet') {
    const g = S.fleets[p.id]; if (!g || g.id === f.id) return out;
    if (g.emp !== PLAYER) { if (Sim.fleetArmed(S, f)) out.push({ l: 'Attack ' + (S.empires[g.emp].monster ? 'Sentinels' : g.name), fn: a => issue(f, g.sys, { type: 'attack', fleet: g.id }, a) }); out.push({ l: 'Shadow at distance', fn: a => issue(f, g.sys, { type: 'follow', fleet: g.id }, a) }); }
    else {
      if (g.sys === f.sys && Math.hypot(g.x - f.x, g.y - f.y) < 5e5) out.push({ l: 'Merge into ' + g.name, fn: () => { if (Sim.cmd.merge(S, g.id, f.id)) { UI.fleet = g.id; select({ k: 'fleet', id: g.id }); } } });
      out.push({ l: 'Join ' + g.name, fn: a => issue(f, g.sys, { type: 'follow', fleet: g.id }, a) });
    }
  } else if (p.k === 'sys') {
    const s = S.systems[p.id];
    out.push({ l: 'Go to ' + s.name, fn: a => { let bdy = null; const home = Object.values(S.colonies).find(c => c.sys === s.id && c.emp === PLAYER); if (home) bdy = { type: 'body', body: home.body }; issue(f, s.id, bdy, a); } });
    if (shipsWith(f, 'survey') && !e.known[s.id].surveyed) out.push({ l: 'Go and survey ' + s.name, fn: a => issue(f, s.id, { type: 'survey' }, a) });
  }
  return out;
}
function openCtx(x, y, p, shift) {
  const f = UI.fleet && S.fleets[UI.fleet];
  if (!f || f.emp !== PLAYER) { if (p) select({ k: p.k, id: p.id }); return; }
  const [wx, wy] = UI.view === 'system' ? worldAt(x, y) : [0, 0];
  let opts = ordersFor(f, p, wx, wy);
  if (UI.view === 'system' && p) { const seen = new Set(opts.map(o => o.l)); for (const q of stackAt(x, y)) { if (q === p) continue; for (const o of ordersFor(f, q, wx, wy)) if (!seen.has(o.l)) { seen.add(o.l); opts.push(o); } } }
  if (!opts.length) { if (p) select({ k: p.k, id: p.id }); return; }
  const box = $('#ctx');
  box.innerHTML = '<div class="h">Orders for ' + esc(f.name) + '</div>' + opts.map((o, i) => '<button data-i="' + i + '">' + esc(o.l) + '</button>').join('') + '<label><input type="checkbox" id="ctxAppend"' + (shift || UI.appendOrders ? ' checked' : '') + '> Queue after current orders</label>';
  box.hidden = false;
  const bw = box.offsetWidth, bh = box.offsetHeight;
  box.style.left = Math.min(x + 8, W - bw - 8) + 'px'; box.style.top = Math.min(y + 8, H - bh - 8) + 'px';
  box.querySelectorAll('button').forEach(b => b.onclick = () => { const a = $('#ctxAppend').checked; UI.appendOrders = false; opts[+b.dataset.i].fn(a); hideCtx(); UI.orderMode = false; const picked = UI.galaxyPickFor; UI.galaxyPickFor = null; if (picked && S.fleets[picked]) { UI.sel = { k: 'fleet', id: picked }; const f = S.fleets[picked]; if (f.orders.length) toast(f.name + ': route plotted, ' + f.orders.filter(o => o.type === 'jump').length + ' jump' + (f.orders.filter(o => o.type === 'jump').length === 1 ? '' : 's') + ' to ' + S.systems[Sim.orderEndSys(S, f)].name + '.', 'good'); } renderInsp(true); });
  $('#ctxAppend').onchange = ev => UI.appendOrders = ev.target.checked;
}

/* ---------- selection & inspector ---------- */
function select(sel) {
  UI.sel = sel;
  if (sel && sel.k === 'fleet' && S.fleets[sel.id] && S.fleets[sel.id].emp === PLAYER) { UI.fleet = sel.id; UI.splitSel = {}; }
  if (!sel) { UI.fleet = null; UI.orderMode = false; }
  renderInsp(true);
}
function renderInsp(force) {
  const box = $('#insp');
  if (!S || !UI.sel) { box.hidden = true; return; }
  if (!force && busy(box)) return;
  const html = inspHTML(); if (!html) { UI.sel = null; box.hidden = true; return; }
  box.hidden = false; const pb = box.querySelector('.pbody'); const st = pb ? pb.scrollTop : 0;
  keepForm(box, () => { box.innerHTML = html; bindInsp(); });
  const pb2 = box.querySelector('.pbody'); if (pb2) pb2.scrollTop = st;
}
function bar(v, max, cls) { const p = max > 0 ? Math.max(0, Math.min(100, v / max * 100)) : 0; return '<div class="bar ' + (cls || '') + (p < 30 && cls === 'h' ? ' lo' : '') + '" title="' + Math.round(v) + ' / ' + Math.round(max) + '"><i style="width:' + p + '%"></i></div>'; }
function fleetStatus(f) {
  let fuel = 1, ammo = null, hp = 0, hpm = 0;
  for (const id of f.ships) { const sh = S.ships[id]; const st = S.designs[sh.d].stats; if (st.fuel) fuel = Math.min(fuel, sh.fuel / st.fuel); if (st.ammo) ammo = (ammo == null ? 0 : ammo) + sh.ammo; hp += sh.structure + sh.armor; hpm += st.structure + st.armor; }
  return { fuel, ammo, hp: hpm ? hp / hpm : 1 };
}
function inspHTML() {
  const sel = UI.sel; const e = P();
  const af = UI.fleet && S.fleets[UI.fleet];
  const actFor = (p) => { if (!af || (p.k === 'fleet' && p.id === af.id)) return ''; const o = ordersFor(af, p); if (!o.length) return ''; UI._iact = o; return '<div class="isec"><div class="t">Orders for <b class="me">' + esc(af.name) + '</b></div><div class="act">' + o.map((x, i) => '<button class="sm" data-iact="' + i + '">' + esc(x.l) + '</button>').join('') + '</div></div>'; };
  if (sel.k === 'fleet') {
    const f = S.fleets[sel.id]; if (!f) return null;
    if (f.emp !== PLAYER) {
      if (!e.det[f.id] && !e.contacts[f.id]) return null;
      const em = S.empires[f.emp]; const classes = {};
      for (const id of f.ships) { const d = S.designs[S.ships[id].d]; classes[d.name] = (classes[d.name] || 0) + 1; }
      const st = e.det[f.id] ? '' : '<p class="warn">Contact lost. Last seen ' + fmtDur(S.time - e.contacts[f.id].t) + ' ago.</p>';
      const R = Sim.fleetRanges(S, f);
      return '<div class="ihead"><div class="k" style="color:' + ECOL[f.emp] + '">' + esc(em.name) + '</div><h2>' + (em.monster ? 'Sentinel swarm' : esc(f.name)) + '</h2></div><div class="pbody">' + st +
        '<div class="kv"><span>Ships</span><span>' + f.ships.length + '</span><span>Largest hull</span><span>' + fmtN(Sim.fleetMass(S, f)) + ' t</span><span>Est. speed</span><span>' + fmtSpd(Sim.fleetSpeed(S, f)) + '</span><span>Weapon reach</span><span>' + (R.max ? fmtDist(R.max) : 'none seen') + '</span>' + (af && af.sys === f.sys ? '<span>Distance</span><span>' + fmtDist(Math.hypot(af.x - f.x, af.y - f.y)) + '</span>' : '') + '</div>' +
        '<div class="isec"><div class="t">Identified classes</div>' + Object.entries(classes).map(([n, c]) => '<div class="row"><span>' + esc(n) + '</span><span class="sp"></span><span class="m">×' + c + '</span></div>').join('') + '</div>' +
        (() => { const mine = af && af.emp === PLAYER && !Sim.isStationFleet(S, af) ? [af] : Object.values(S.fleets).filter(g => g.emp === PLAYER && g.sys === f.sys && Sim.fleetArmed(S, g)); return assessHTML(mine, [f], mine.length === 1 ? 'If ' + esc(mine[0].name) + ' engages' : 'If all our armed fleets here engage'); })() +
        actFor({ k: 'fleet', id: f.id }) + '</div>';
    }
    const fs = fleetStatus(f); const sp = Sim.fleetSpeed(S, f); const stn = Sim.isStationFleet(S, f);
    const others = Object.values(S.fleets).filter(g => g.emp === PLAYER && g.id !== f.id && g.sys === f.sys && Math.hypot(g.x - f.x, g.y - f.y) < 5e5);
    const ord = f.orders.length ? '<ol class="orders">' + f.orders.map(o => '<li>' + esc(Sim.orderLabel(S, o)) + (o.type === 'survey' ? ' <span class="m dim">' + Math.round((e.known[f.sys] || { progress: 0 }).progress * 100) + '%</span>' : '') + '</li>').join('') + '</ol>' : '<div class="dim">' + (stn ? 'Holding orbit' : f.orbit != null ? 'Orbiting ' + esc(S.bodies[f.orbit].name) : 'Idle') + '</div>';
    let eta = '';
    if (f.orders.length && sp > 0) { const t = Sim.orderTarget(S, f, f.orders[0]); if (t) eta = '<span>Next waypoint</span><span>' + fmtDist(Math.hypot(t[0] - f.x, t[1] - f.y)) + ' · ' + fmtDur(Math.hypot(t[0] - f.x, t[1] - f.y) / sp) + '</span>'; }
    const R = Sim.fleetRanges(S, f);
    const ships = f.ships.map(id => {
      const sh = S.ships[id]; const d = S.designs[sh.d]; const st = d.stats;
      const lost = Object.keys(sh.lost).filter(k => sh.lost[k] > 0).map(k => sh.lost[k] + '× ' + Sim.COMP[k].name).join(', ');
      return '<div class="ship"><div class="n">' + (f.ships.length > 1 && !stn ? '<input type="checkbox" data-split="' + id + '"' + (UI.splitSel[id] ? ' checked' : '') + '>' : '') + '<span>' + esc(sh.name) + '</span><span class="sp"></span><span class="dim" style="font-size:12px">' + esc(d.name) + '</span></div>' +
        '<div class="bars">' + (st.shield ? bar(sh.shield, st.shield, 's') : '<span></span>') + (st.armor ? bar(sh.armor, st.armor, 'a') : '<span></span>') + bar(sh.structure, st.structure, 'h') + '</div>' +
        '<div class="row dim" style="font-size:11.5px;margin-top:3px;gap:10px">' + (st.fuel ? '<span>Fuel ' + Math.round(sh.fuel / st.fuel * 100) + '%</span>' : '') + (st.ammo ? '<span>Missiles ' + sh.ammo + '/' + st.ammo + '</span>' : '') + (st.troops ? '<span>Troops ' + Math.round(sh.troops) + '</span>' : '') + (sh.kills ? '<span class="good">' + sh.kills + ' kill' + (sh.kills > 1 ? 's' : '') + '</span>' : '') + '</div>' +
        (lost ? '<div class="bad" style="font-size:11.5px">Damaged: ' + esc(lost) + '</div>' : '') + '</div>';
    }).join('');
    const nsel = Object.keys(UI.splitSel).filter(k => UI.splitSel[k] && f.ships.includes(+k)).length;
    return '<div class="ihead"><div class="k">' + esc(S.systems[f.sys].name) + (stn ? ' · orbital defense' : '') + '</div><input id="fname" value="' + esc(f.name) + '" aria-label="Fleet name"></div><div class="pbody">' +
      '<div class="kv"><span>Ships</span><span>' + f.ships.length + '</span><span>Speed</span><span>' + (stn ? 'stationary' : fmtSpd(sp)) + '</span>' + eta +
      (R.max ? '<span>Weapon range</span><span>' + fmtDist(R.min) + (R.max > R.min ? ' – ' + fmtDist(R.max) : '') + '</span>' : '') + '<span>Hull integrity</span><span>' + Math.round(fs.hp * 100) + '%</span>' +
      (!stn ? '<span>Fuel (lowest)</span><span class="' + (fs.fuel < 0.25 ? 'bad' : '') + '">' + Math.round(fs.fuel * 100) + '%</span>' : '') + (fs.ammo != null ? '<span>Missiles</span><span>' + fs.ammo + '</span>' : '') + '</div>' +
      (!stn ? '<div class="isec"><div class="t">Stance</div><div class="seg" id="stance">' + [['engage', 'Engage'], ['standoff', 'Standoff'], ['hold', 'Hold'], ['evade', 'Evade']].map(([k, l]) => '<button data-st="' + k + '" class="' + (f.stance === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
        '<div class="dim" style="font-size:12px;margin-top:5px">' + { engage: 'Close to your shortest weapon range.', standoff: 'Keep at your longest range; back off if the enemy closes.', hold: 'Do not maneuver; fire when in range.', evade: 'Run from armed threats.' }[f.stance] + '</div>' +
        (Sim.fleetArmed(S, f) ? '<label class="chk"><input type="checkbox" id="fauto"' + (f.auto ? ' checked' : '') + '> Engage detected enemies automatically when idle</label>' : '') + '</div>' : '') +
      (shipsWith(f, 'survey') ? '<label class="chk"><input type="checkbox" id="fauts"' + (f.autoSurvey ? ' checked' : '') + '> Explore automatically: survey systems and chart unexplored jump points, avoiding known hostiles</label>' : '') +
      '<div class="isec"><div class="t">Orders <span class="sp"></span>' + (f.orders.length ? '<button class="sm ghost" id="fclear">Clear</button>' : '') + '</div>' + ord + '</div>' +
      quickOrders(f) +
      (!stn ? '<div class="isec"><div class="act">' +
        '<button class="sm" id="fshow">Show on map</button>' +
        '<button class="sm pri" id="fgive">' + (UI.orderMode ? 'Tap a target on the map…' : 'Give order') + '</button>' +
        '<button class="sm" id="fgal">Send to system…</button>' +
        (shipsWith(f, 'survey') && !e.known[f.sys].surveyed ? '<button class="sm" id="fsurvey">Survey here</button>' : '') +
        '<button class="sm" id="fhome">Return to colony</button>' +
        (nsel ? '<button class="sm" id="fsplit">Detach ' + nsel + ' ship' + (nsel > 1 ? 's' : '') + '</button>' : '') +
        '</div>' + (others.length ? '<div class="row" style="margin-top:8px"><select id="fmergeSel">' + others.map(g => '<option value="' + g.id + '">' + esc(g.name) + ' (' + g.ships.length + ')</option>').join('') + '</select><button class="sm" id="fmerge">Merge here</button></div>' : '') + '</div>' : '') +
      '<div class="isec"><div class="t">Ships <span class="sp"></span><span class="faint" style="font-size:11px">shield · armor · hull</span></div>' + ships + '</div></div>';
  }
  if (sel.k === 'body') {
    const b = S.bodies[sel.id]; const sys = S.systems[b.sys]; const col = Sim.colonyAt(S, b.id);
    const sv = b.surveyed[PLAYER]; const cap = Sim.habCap(S, b, e);
    const typeName = { terrestrial: 'Rocky world', gas: 'Gas giant', ice: 'Ice world', asteroid: 'Asteroid', dwarf: 'Dwarf planet' }[b.type] + (b.parent != null ? ' (moon of ' + S.bodies[b.parent].name + ')' : '');
    const mins = sv ? (MIN.filter(k => b.min[k] && b.min[k][0] > 1).map(k => '<div class="minrow"><span><span class="mdot" style="background:' + MCOL[k] + '"></span>' + MIN_NAMES[k] + '</span>' + bar(b.min[k][1], 1) + '<span class="m" style="text-align:right">' + fmtN(b.min[k][0]) + '</span></div>').join('') || '<div class="dim">No useful deposits.</div>') : '<div class="warn">Not surveyed. Send a survey ship.</div>';
    let colHtml = '';
    if (col && (col.emp === PLAYER || e.knownCol[col.id])) {
      const own = col.emp === PLAYER;
      colHtml = '<div class="isec"><div class="t">' + (own ? 'Our colony' : '<span class="foe">' + esc(S.empires[col.emp].name) + '</span>') + '</div><div class="kv"><span>Population</span><span>' + (col.pop > 0 ? fmtN(col.pop, 1) + 'M' : 'outpost') + '</span>' + (own ? '<span>Capacity</span><span>' + fmtN(Sim.colonyCap(S, col), 1) + 'M</span><span>Garrison</span><span>' + fmtN(Sim.garrison(S, col)) + '</span>' : '<span>Est. garrison</span><span>' + fmtN(Sim.garrison(S, col)) + '</span>') + '</div>' + (own ? '<div class="act" style="margin-top:8px"><button class="sm pri" id="bmanage">Manage colony</button></div>' : '') + '</div>';
    } else if (e.jpKnown && cap > 0) colHtml = '';
    return '<div class="ihead"><div class="k">' + esc(sys.name) + '</div><h2>' + esc(b.name) + '</h2><div class="dim" style="font-size:12.5px">' + typeName + '</div></div><div class="pbody">' +
      '<div class="kv"><span>' + (b.parent != null ? 'Distance from ' + esc(S.bodies[b.parent].name) : 'Distance from star') + '</span><span>' + fmtDist(b.orbit) + '</span><span>Orbits once every</span><span>' + fmtDur(b.period) + '</span><span>Size</span><span>' + (b.radius / 6371).toFixed(2) + '× Earth</span>' +
      '<span>Livable</span><span class="' + (b.hab >= 0.5 ? 'good' : '') + '">' + (b.type === 'gas' ? 'no surface' : b.hab > 0 ? Math.round(b.hab * 100) + '% as good as Earth' : 'not without domes') + '</span><span>Room for people</span><span>' + (cap > 0 ? fmtN(cap, 1) + 'M' : b.type === 'gas' ? 'none' : '2M per dome') + '</span></div>' +
      '<div class="dim" style="font-size:12px;margin-top:6px">' + (b.type === 'gas' ? 'Gas giants have no surface. An outpost here can still mine volatiles with automated mines.' : b.hab > 0 ? 'Livability blends air, water and temperature compared with Earth. Together with size, it sets how many people can live here without domes. Colonists move in over time.' : 'Nobody can live here unprotected. Found an outpost for automated mines, or build infrastructure domes (+2M people each).') + '</div>' +
      (b.ruins && sv ? '<div class="isec" style="color:var(--relic)">' + (b.ruinsTaken ? 'Precursor ruins (excavated).' : 'Precursor ruins. Destroy the sentinels, then bring a survey ship here to excavate.') + '</div>' : '') +
      '<div class="isec"><div class="t">Deposits <span class="sp"></span><span class="faint" style="font-size:11px">ease of mining · amount left</span></div>' + mins + (sv ? '<div class="dim" style="font-size:12px;margin-top:4px">A full bar means each mine extracts 20 a year of that mineral; half a bar, 10. Amount left is the total that can ever be mined.</div>' : '') + '</div>' + colHtml + actFor({ k: 'body', id: b.id }) + '</div>';
  }
  if (sel.k === 'jp') {
    const j = S.jps[sel.id]; const exp = e.jpExplored[j.id];
    return '<div class="ihead"><div class="k">' + esc(S.systems[j.sys].name) + '</div><h2>Jump point</h2></div><div class="pbody"><div class="kv"><span>Leads to</span><span>' + (exp ? esc(S.systems[S.jps[j.dest].sys].name) : 'Unknown') + '</span><span>From star</span><span>' + fmtDist(Math.hypot(j.x, j.y)) + '</span></div>' +
      '<p class="dim" style="font-size:12.5px">Any ship can transit a jump point instantly. Where it leads is unknown until someone goes through.</p>' + actFor({ k: 'jp', id: j.id }) + '</div>';
  }
  if (sel.k === 'sys') {
    const s = S.systems[sel.id]; const k = e.known[s.id]; if (!k) return null;
    const cols = Object.values(S.colonies).filter(c => c.sys === s.id && (c.emp === PLAYER || e.knownCol[c.id]));
    const fl = Object.values(S.fleets).filter(f => f.sys === s.id && f.emp === PLAYER);
    const hab = s.bodies.map(b => S.bodies[b]).filter(b => b.hab > 0 && b.surveyed[PLAYER]);
    return '<div class="ihead"><div class="k">Star system · ' + esc(s.spec) + '</div><h2>' + esc(s.name) + '</h2></div><div class="pbody"><div class="kv"><span>Survey</span><span>' + (k.surveyed ? 'complete' : Math.round(k.progress * 100) + '%') + '</span><span>Bodies</span><span>' + s.bodies.length + '</span><span>Jump points</span><span>' + (k.surveyed ? s.jps.length : s.jps.filter(j => e.jpKnown[j]).length + '+') + '</span><span>Star mass</span><span>' + s.mass + ' M☉</span></div>' +
      (hab.length ? '<div class="isec"><div class="t">Habitable worlds</div>' + hab.map(b => '<div class="row"><a href="#" data-body="' + b.id + '" class="me">' + esc(b.name) + '</a><span class="sp"></span><span class="m">' + Math.round(b.hab * 100) + '%</span></div>').join('') + '</div>' : '') +
      (cols.length ? '<div class="isec"><div class="t">Colonies</div>' + cols.map(c => '<div class="row"><span style="color:' + ECOL[c.emp] + '">' + esc(c.name) + '</span><span class="sp"></span><span class="m">' + (c.pop > 0 ? fmtN(c.pop, 1) + 'M' : 'outpost') + '</span></div>').join('') + '</div>' : '') +
      (fl.length ? '<div class="isec"><div class="t">Our fleets</div>' + fl.map(f => '<div class="row"><a href="#" data-fleet="' + f.id + '">' + esc(f.name) + '</a><span class="sp"></span><span class="m">' + f.ships.length + '</span></div>').join('') + '</div>' : '') +
      '<div class="isec act"><button class="pri sm" id="sysopen">Open system map</button></div>' + actFor({ k: 'sys', id: s.id }) + '</div>';
  }
  return null;
}
function assessHTML(ours, theirs, title) {
  if (!ours.length || !theirs.length) return '';
  const a = Sim.assess(S, ours, theirs); const A = a.A, B = a.B;
  const col = a.ratio >= 1.3 ? 'var(--good)' : a.ratio >= 0.8 ? 'var(--warn)' : 'var(--bad)';
  const odds = a.ratio >= 99 ? '—' : a.ratio >= 1 ? a.ratio.toFixed(1) + ' : 1 for us' : '1 : ' + (1 / Math.max(0.01, a.ratio)).toFixed(1) + ' against us';
  const row = (l, x, y) => '<tr><td class="dim">' + l + '</td><td class="r m">' + x + '</td><td class="r m">' + y + '</td></tr>';
  return '<div class="isec"><div class="t">' + (title || 'Battle assessment') + '</div><div class="card" style="padding:9px 10px;border-color:' + col + '"><div style="color:' + col + ';font-weight:600">' + esc(a.verdict) + '</div><div class="dim" style="font-size:12px">Strength ' + odds + '</div>' +
    '<table style="margin-top:6px"><thead><tr><th></th><th class="r">Us</th><th class="r">Them</th></tr></thead><tbody>' +
    row('Ships', A.ships, B.ships) + row('Firepower', fmtN(A.dps, 1) + '/s', fmtN(B.dps, 1) + '/s') + row('Durability', fmtN(A.hp), fmtN(B.hp)) + row('Weapon reach', A.reachMax ? fmtDist(A.reachMax) : '—', B.reachMax ? fmtDist(B.reachMax) : '—') + row('Speed', A.speed ? fmtSpd(A.speed) : 'fixed', B.speed ? fmtSpd(B.speed) : 'fixed') + row('Point defense', A.pd, B.pd) +
    '</tbody></table>' + (a.notes.length ? '<ul style="margin:6px 0 0;padding-left:16px;font-size:12.5px">' + a.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') + '</div></div>';
}
function quickTargets(f) {
  const e = P(); const out = {};
  const bodiesHere = S.systems[f.sys].bodies.map(id => S.bodies[id]).filter(b => b.parent == null || Sim.colonyAt(S, b.id) || b.hab > 0);
  const myCols = Object.values(S.colonies).filter(c => c.emp === PLAYER);
  out.move = [...myCols.map(c => ({ v: 'b' + c.body, l: c.name + (c.sys !== f.sys ? ' (' + S.systems[c.sys].name + ')' : '') + ' · colony' })),
    ...bodiesHere.filter(b => !myCols.some(c => c.body === b.id)).map(b => ({ v: 'b' + b.id, l: b.name }))];
  if (shipsWith(f, 'colony')) {
    const taken = new Set(Object.values(S.colonies).filter(c => c.emp !== PLAYER).map(c => c.body));
    const cand = [];
    for (const sid in e.known) { if (!e.known[sid].surveyed) continue; for (const bid of S.systems[sid].bodies) { const b = S.bodies[bid]; if (taken.has(b.id) || b.type === 'gas') continue; const cap = Sim.habCap(S, b, e); let mv = 0; for (const k of MIN) if (b.min[k]) mv += b.min[k][0] * b.min[k][1] * (k === 'exotics' ? 3 : 1); const own = myCols.find(c => c.body === b.id); if (own && (own.pop > 20 || cap <= 0)) continue; const score = cap * 3 + mv / 1500 + (own ? (cap > 0 ? 5 : -50) : 0); if (score > 2) cand.push({ b, cap, mv, own, score }); } }
    cand.sort((a, b) => b.score - a.score);
    out.colonize = cand.slice(0, 12).map(c => ({ v: 'b' + c.b.id, l: c.b.name + ' — ' + (c.cap > 0 ? fmtN(c.cap, 0) + 'M room' : 'outpost') + (c.mv > 3000 ? ', rich' : '') + (c.own ? ' (ours)' : '') + (c.b.sys !== f.sys ? ', ' + S.systems[c.b.sys].name : '') }));
  }
  if (Sim.fleetArmed(S, f)) {
    out.attack = Object.values(S.fleets).filter(g => g.emp !== PLAYER && g.sys === f.sys && e.det[g.id]).map(g => ({ v: 'f' + g.id, l: (S.empires[g.emp].monster ? 'Sentinels' : S.empires[g.emp].name.split(' ')[0]) + ' · ' + g.ships.length + ' ship' + (g.ships.length > 1 ? 's' : '') + (Sim.fleetArmed(S, g) ? '' : ' (unarmed)') + ', ' + fmtDist(Math.hypot(g.x - f.x, g.y - f.y)) }));
  }
  if (Sim.fleetTroops(S, f) > 0) out.invade = Object.keys(e.knownCol).map(id => S.colonies[id]).filter(c => c && c.emp !== PLAYER).map(c => ({ v: 'b' + c.body, l: c.name + ' — garrison ~' + fmtN(Sim.garrison(S, c)) + ' vs our ' + fmtN(Sim.fleetTroops(S, f)) }));
  return out;
}
function quickOrders(f) {
  if (Sim.isStationFleet(S, f)) return '';
  const t = quickTargets(f); UI._qt = t;
  const row = (k, label, cls) => t[k] && t[k].length ? '<div class="row" style="margin-top:6px;flex-wrap:nowrap"><select id="qs-' + k + '" style="flex:1;min-width:0">' + t[k].map(o => '<option value="' + o.v + '">' + esc(o.l) + '</option>').join('') + '</select><button class="sm ' + (cls || '') + '" data-qo="' + k + '">' + label + '</button></div>' : '';
  let html = row('colonize', 'Colonize', 'pri') + row('attack', 'Attack', 'pri');
  if (t.attack && t.attack.length) { const pv = (document.querySelector('#qs-attack') || {}).value || t.attack[0].v; const g = S.fleets[+pv.slice(1)]; if (g) html += '<div id="qa-attack">' + assessHTML([f], [g], 'Odds against this target') + '</div>'; }
  html += row('invade', 'Invade', 'pri') + row('move', 'Go');
  return html ? '<div class="isec"><div class="t">Quick orders</div>' + html + '</div>' : '';
}
function bindInsp() {
  const box = $('#insp'); const f = UI.sel && UI.sel.k === 'fleet' && S.fleets[UI.sel.id];
  box.querySelectorAll('[data-iact]').forEach(b => b.onclick = () => { UI._iact[+b.dataset.iact].fn(false); renderInsp(true); });
  box.querySelectorAll('[data-body]').forEach(a => a.onclick = ev => { ev.preventDefault(); const b = S.bodies[+a.dataset.body]; focusSys(b.sys); const p = Sim.bodyPos(S, b); centerOn(p[0], p[1]); select({ k: 'body', id: b.id }); });
  box.querySelectorAll('[data-fleet]').forEach(a => a.onclick = ev => { ev.preventDefault(); const g = S.fleets[+a.dataset.fleet]; focusSys(g.sys); centerOn(g.x, g.y); select({ k: 'fleet', id: g.id }); });
  const so = $('#sysopen'); if (so) so.onclick = () => focusSys(UI.sel.id);
  const bm = $('#bmanage'); if (bm) bm.onclick = () => { UI.colSel = Sim.colonyAt(S, UI.sel.id).id; openPanel('colonies'); };
  if (!f || f.emp !== PLAYER) return;
  const fn = $('#fname'); fn.onchange = () => Sim.cmd.rename(S, f.id, fn.value.trim() || f.name);
  box.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { Sim.cmd.stance(S, f.id, b.dataset.st); renderInsp(true); });
  const au = $('#fauto'); if (au) au.onchange = () => Sim.cmd.auto(S, f.id, au.checked);
  const aus = $('#fauts'); if (aus) aus.onchange = () => { Sim.cmd.autoSurvey(S, f.id, aus.checked); renderInsp(true); };
  const cl = $('#fclear'); if (cl) cl.onclick = () => { Sim.cmd.clearOrders(S, f.id); renderInsp(true); };
  const qa = $('#qs-attack'); if (qa) qa.onchange = () => { const g = S.fleets[+qa.value.slice(1)]; const el = $('#qa-attack'); if (g && el) el.innerHTML = assessHTML([f], [g], 'Odds against this target'); };
  box.querySelectorAll('[data-qo]').forEach(b => b.onclick = () => {
    const k = b.dataset.qo; const v = $('#qs-' + k).value; const id = +v.slice(1);
    if (k === 'attack') Sim.cmd.orders(S, f.id, [{ type: 'attack', fleet: id }]);
    else { const bd = S.bodies[id]; issue(f, bd.sys, { type: k === 'move' ? 'body' : k, body: id }); }
    renderInsp(true);
  });
  const sh = $('#fshow'); if (sh) sh.onclick = () => { focusSys(f.sys); centerOn(f.x, f.y, 1 / 2e6); };
  const gv = $('#fgive'); if (gv) gv.onclick = () => { UI.orderMode = !UI.orderMode; if (UI.view !== 'system') setView('system'); renderInsp(true); if (UI.orderMode) toast('Tap a planet, jump point, ship or empty space to give ' + f.name + ' an order. On desktop you can also right-click.', ''); };
  const gl = $('#fgal'); if (gl) gl.onclick = () => { UI.galaxyPickFor = f.id; setView('galaxy'); };
  const sv = $('#fsurvey'); if (sv) sv.onclick = () => { Sim.cmd.orders(S, f.id, [{ type: 'survey' }]); renderInsp(true); };
  const hm = $('#fhome'); if (hm) hm.onclick = () => {
    const cols = Object.values(S.colonies).filter(c => c.emp === PLAYER); let best = null, bl = Infinity;
    for (const c of cols) { const p = Sim.findPath(S, P(), f.sys, c.sys); if (!p) continue; const v = p.length * 10 + (c.inst.shipyard ? 0 : 3); if (v < bl) { bl = v; best = c; } }
    if (best) { issue(f, best.sys, { type: 'body', body: best.body }); renderInsp(true); } else toast('No route to any colony.', 'bad');
  };
  box.querySelectorAll('[data-split]').forEach(c => c.onchange = () => { UI.splitSel[c.dataset.split] = c.checked; renderInsp(true); });
  const spb = $('#fsplit'); if (spb) spb.onclick = () => { const ids = f.ships.filter(id => UI.splitSel[id]); const g = Sim.cmd.split(S, f.id, ids); UI.splitSel = {}; if (g) { select({ k: 'fleet', id: g.id }); toast('Detached ' + ids.length + ' ship(s) as ' + g.name + '.'); } };
  const mg = $('#fmerge'); if (mg) mg.onclick = () => { const into = +$('#fmergeSel').value; if (Sim.cmd.merge(S, into, f.id)) select({ k: 'fleet', id: into }); };
}

/* ---------- top bar ---------- */
function setPaused(p) { UI.paused = p; renderSpeeds(); }
function setSpeed(i) { UI.speed = i; UI.paused = false; renderSpeeds(); }
function renderSpeeds() {
  $('#speeds').innerHTML = '<button class="pause' + (UI.paused ? ' on' : '') + '" id="pp" title="Pause (space)" aria-label="Pause">' + (UI.paused ? '▶' : '❚❚') + '</button>' + SPEEDS.map((s, i) => '<button class="' + (s.x ? 'x ' : '') + (!UI.paused && UI.speed === i ? 'on' : '') + '" data-sp="' + i + '" title="' + s.t + ' (key ' + (i + 1) + ')">' + s.l + '</button>').join('');
  $('#pp').onclick = () => setPaused(!UI.paused);
  document.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => setSpeed(+b.dataset.sp));
}
function renderTop() {
  if (!S) return;
  $('#date').textContent = fmtDate(S.time);
  const e = P(); const r = e.rates;
  $('#res').innerHTML = MIN.map(k => '<div class="res' + (k === 'exotics' || k === 'volatiles' ? '' : '') + '" title="' + MIN_NAMES[k] + ': stock and mining per year"><b><span class="dot" style="background:' + MCOL[k] + '"></span>' + fmtN(e.stock[k]) + '</b><span>' + MIN_NAMES[k] + ' +' + fmtN(r.mine[k]) + '/yr</span></div>').join('') +
    '<div class="res x" title="Industry points per year"><b>' + fmtN(r.ip) + '</b><span>Industry/yr</span></div><div class="res x" title="Research points per year"><b>' + fmtN(r.rp) + '</b><span>Research/yr</span></div><div class="res x"><b>' + fmtN(r.pop) + 'M</b><span>Population</span></div>';
  const cs = Sim.combatState(S);
  const ban = $('#banner'); const on = cs.state === 2 && !UI.paused && SPEEDS[UI.speed].v > UI.combatSpeed;
  ban.classList.toggle('on', cs.state === 2); ban.textContent = on ? 'Combat: time slowed to ' + fmtDur(UI.combatSpeed) + ' per second' : 'Combat in progress';
  // rail badges
  const warn = (!e.research.length ? 1 : 0); const rb = document.querySelector('[data-tab=research] .badge'); if (rb) rb.hidden = !warn;
  const ib = e.idleIP > 50 || e.stalledBuild; const cb = document.querySelector('[data-tab=colonies] .badge'); if (cb) cb.hidden = !ib;
  // hud
  if (UI.view === 'system') { const s = S.systems[UI.sysId]; $('#hudTitle').textContent = s.name; $('#hudSub').textContent = s.spec + ' · ' + (e.known[s.id].surveyed ? 'surveyed' : 'unsurveyed'); }
  else { $('#hudTitle').textContent = UI.galaxyPickFor && S.fleets[UI.galaxyPickFor] ? 'Pick a destination for ' + S.fleets[UI.galaxyPickFor].name : 'Known space'; $('#hudSub').textContent = Object.keys(e.known).length + ' systems charted · double-click to open · dashed ring: unsurveyed · dashed stub: unexplored jump point'; }
}

/* ---------- panels ---------- */
function setRail() {
  document.querySelectorAll('#rail [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === (UI.panel || UI.view)));
}
function setView(v) { UI.view = v; if (UI.panel && window.innerWidth < 760) openPanel(null); setRail(); if (v === 'galaxy' && UI.sel && UI.sel.k !== 'sys' && !UI.galaxyPickFor) { UI.sel = null; renderInsp(true); } if (v !== 'galaxy') UI.galaxyPickFor = null; }
function openPanel(name) {
  UI.panel = UI.panel === name ? null : name; setRail();
  const p = $('#panel'); if (!UI.panel) { p.hidden = true; return; }
  p.hidden = false; p.classList.toggle('wide', UI.panel === 'designs'); renderPanel(true);
}
const PANELS = {};
function keepForm(el, fill) {
  const vals = {}; el.querySelectorAll('select[id],input[id]:not([type=checkbox])').forEach(i => vals[i.id] = i.value);
  fill();
  for (const id in vals) { const i = el.querySelector('#' + CSS.escape(id)); if (!i || i.id === 'fname' || i.id === 'dname') continue; if (i.tagName === 'SELECT') { if ([...i.options].some(o => o.value === vals[id])) i.value = vals[id]; } else if (i.type === 'number') i.value = vals[id]; }
}
const busy = el => performance.now() - (UI.hold || 0) < 1500 || (el.contains(document.activeElement) && document.activeElement.matches('input,select,textarea'));
document.addEventListener('pointerdown', ev => { if (ev.target.closest('#panel,#insp')) UI.hold = performance.now(); }, true);
document.addEventListener('change', ev => { if (ev.target.closest('#panel,#insp')) UI.hold = performance.now(); }, true);
function renderPanel(force) {
  if (!UI.panel || !S) return;
  const p = $('#panel'); const body = p.querySelector('.pbody');
  if (!force && busy(p)) return;
  const def = PANELS[UI.panel]; if (!force && def.static) return;
  const st = body.scrollTop;
  p.querySelector('h2').textContent = def.title;
  keepForm(body, () => { body.innerHTML = def.html(); def.bind && def.bind(body); });
  body.scrollTop = st;
}
$('#panel .close').onclick = () => openPanel(null);
document.querySelectorAll('#rail [data-tab]').forEach(b => b.onclick = () => {
  const t = b.dataset.tab;
  if (t === 'system' || t === 'galaxy') { if (UI.panel) openPanel(null); setView(t); }
  else openPanel(t);
});

/* Colonies & production */
PANELS.colonies = {
  title: 'Colonies & production',
  html() {
    const e = P(); const r = e.rates; const cols = Object.values(S.colonies).filter(c => c.emp === PLAYER).sort((a, b) => b.pop - a.pop);
    if (!UI.colSel || !S.colonies[UI.colSel] || S.colonies[UI.colSel].emp !== PLAYER) UI.colSel = cols[0] && cols[0].id;
    const c = S.colonies[UI.colSel];
    const warns = [];
    if (e.idleIP > 50) warns.push('<div class="warn">Industry is idle: ' + fmtN(e.idleIP) + ' points per year are going unused. Queue more construction.</div>');
    if (e.stalledBuild) warns.push('<div class="warn">Some construction is waiting on minerals.</div>');
    let html = '<section><div class="statgrid">' +
      '<div class="stat"><div class="l">Population</div><div class="v">' + fmtN(r.pop, 1) + 'M</div></div><div class="stat"><div class="l">Industry / yr</div><div class="v">' + fmtN(r.ip) + '</div></div><div class="stat"><div class="l">Research / yr</div><div class="v">' + fmtN(r.rp) + '</div></div>' +
      MIN.map(k => '<div class="stat"><div class="l"><span class="mdot" style="background:' + MCOL[k] + '"></span>' + MIN_NAMES[k] + '</div><div class="v">' + fmtN(e.stock[k]) + ' <span class="dim" style="font-size:12px">+' + fmtN(r.mine[k]) + '</span></div></div>').join('') + '</div>' + warns.join('') + '</section>';
    html += '<section><div class="sechead"><h3>Colonies</h3><span class="dim">' + cols.length + '</span></div><table><thead><tr><th>Colony</th><th>System</th><th class="r">Pop / cap</th><th class="r">Workforce</th></tr></thead><tbody>' +
      cols.map(k => { const eff = Sim.colonyEff(k); return '<tr class="click' + (k.id === UI.colSel ? ' on' : '') + '" data-col="' + k.id + '"><td>' + esc(k.name) + (k.isHome ? ' <span class="pill">capital</span>' : '') + '</td><td class="dim">' + esc(S.systems[k.sys].name) + '</td><td class="r m">' + (k.pop > 0 ? fmtN(k.pop, 1) + ' / ' + fmtN(Sim.colonyCap(S, k), 1) + 'M' : 'outpost') + '</td><td class="r m ' + (eff < 0.95 ? 'warn' : '') + '">' + Math.round(eff * 100) + '%</td></tr>'; }).join('') + '</tbody></table></section>';
    if (c) {
      const b = S.bodies[c.body]; const o = Sim.colonyOutput(S, c); const req = Sim.colonyReq(c);
      const qd = {}; for (const it of e.queue) if (it.col === c.id && it.kind === 'inst') qd[it.inst] = (qd[it.inst] || 0) + it.qty;
      const room = Math.floor(c.pop * 0.5 - req - Object.keys(qd).reduce((s, k) => s + qd[k] * Sim.INST[k].workers, 0));
      html += '<section class="card"><div class="sechead"><h3>' + esc(c.name) + '</h3><span class="dim">' + esc(S.systems[c.sys].name) + '</span><span class="sp"></span><button class="sm ghost" data-goto="' + c.body + '">Show on map</button></div>' +
        '<div class="kv"><span>Population</span><span>' + (c.pop > 0 ? fmtN(c.pop, 2) + 'M of ' + fmtN(Sim.colonyCap(S, c), 1) + 'M' : 'none (outpost)') + '</span><span>Workers needed</span><span class="' + (req > c.pop * 0.5 ? 'warn' : '') + '">' + fmtN(req) + 'M of ' + fmtN(c.pop * 0.5, 1) + 'M available</span><span>Output</span><span>' + fmtN(o.ip) + ' ind · ' + fmtN(o.rp) + ' res' + (o.bp ? ' · ' + fmtN(o.bp) + ' ship/yr' : '') + '</span><span>Garrison</span><span>' + fmtN(Sim.garrison(S, c)) + '</span></div>' +
        '<div class="isec"><div class="t">Mining on this world</div>' + (MIN.filter(k => b.min[k] && b.min[k][0] > 1).map(k => '<div class="minrow"><span><span class="mdot" style="background:' + MCOL[k] + '"></span>' + MIN_NAMES[k] + '</span>' + bar(b.min[k][1], 1) + '<span class="m" style="text-align:right">+' + fmtN(o.mine[k] || 0) + '/yr</span></div>').join('') || '<div class="dim">No deposits.</div>') + '</div>' +
        '<div class="isec"><div class="t">Installations <span class="sp"></span><span class="' + (room < 0 ? 'warn' : 'dim') + '" style="font-size:12px">' + (room >= 0 ? 'Workers for ' + room + 'M more' : 'Short ' + (-room) + 'M workers once queued work finishes') + '</span></div><table><tbody>' + Sim.INST_ORDER.map(k => { const d = Sim.INST[k]; return '<tr><td><b>' + d.name + '</b><div class="dim" style="font-size:12px">' + d.desc + '</div><div style="font-size:11.5px">' + fmtN(d.ip) + ' industry · ' + costStr(d.cost) + '</div></td><td class="r m" style="font-size:15px">' + c.inst[k] + (qd[k] ? '<div class="me" style="font-size:11.5px">+' + qd[k] + ' queued</div>' : '') + '</td><td class="r" style="white-space:nowrap"><button class="sm" data-q="' + k + '" data-n="1">+1</button> <button class="sm" data-q="' + k + '" data-n="5">+5</button></td></tr>'; }).join('') + '</tbody></table></div>';
      const stations = S.empires[PLAYER].designs.map(id => S.designs[id]).filter(d => d.stats.station && !d.obsolete);
      const ships = S.empires[PLAYER].designs.map(id => S.designs[id]).filter(d => !d.stats.station && !d.obsolete);
      html += '<div class="isec"><div class="t">Orbital defenses (built with industry)</div><div class="row"><select id="stnSel">' + stations.map(d => '<option value="' + d.id + '">' + esc(d.name) + ' — ' + fmtN(d.stats.mass) + ' t, ' + fmtN(d.stats.bp) + ' industry</option>').join('') + '</select><button class="sm" id="stnQ">Queue station</button></div></div>';
      if (c.inst.shipyard) {
        const q = e.shipQueue.filter(it => it.col === c.id);
        html += '<div class="isec"><div class="t">Shipyard · ' + c.inst.shipyard + ' slipway' + (c.inst.shipyard > 1 ? 's' : '') + ' · ' + fmtN(o.bp) + ' build points/yr each · max hull ' + fmtN(Sim.maxHull(e)) + ' t</div><div class="row"><select id="shipSel">' + ships.map(d => '<option value="' + d.id + '">' + esc(d.name) + ' — ' + fmtN(d.stats.mass) + ' t, ' + fmtDur(d.stats.bp / Math.max(1, o.bp) * YEAR) + '</option>').join('') + '</select><input id="shipN" type="number" min="1" max="20" value="1" style="width:64px"><button class="sm pri" id="shipQ">Build</button></div>' +
          '<div class="qlist" style="margin-top:8px">' + (q.length ? q.map((it, i) => { const d = S.designs[it.design]; return '<div class="qi' + (it.stalled ? ' stall' : '') + '"><span>' + esc(d.name) + ' <span class="dim">' + (i < c.inst.shipyard ? (it.stalled ? (it.stalled === 'hull' ? '— hull too large for our yards' : '— waiting on minerals') : '— building') : '— queued') + '</span></span><span class="row" style="gap:4px"><button class="sm ghost" data-sq-up="' + it.id + '">↑</button><button class="sm ghost" data-sq-x="' + it.id + '">✕</button></span>' + bar(it.progress, d.stats.bp) + '</div>'; }).join('') : '<div class="dim">No ships in production here.</div>') + '</div></div>';
      } else html += '<div class="isec dim">No shipyard here. Build a slipway to construct ships at this colony.</div>';
      html += '</section>';
    }
    html += '<section class="card"><label class="chk" style="margin:0"><input type="checkbox" id="autoB"' + (e.autoBuild !== false ? ' checked' : '') + '> When the queue is empty, keep growing: build factories, mines and labs where there are workers, automated mines on outposts, domes where colonies are full</label><label class="chk"><input type="checkbox" id="autoR"' + (e.autoResearch !== false ? ' checked' : '') + '> When research runs out, start the cheapest field</label></section>';
    html += '<section><div class="sechead"><h3>Construction queue</h3><span class="dim">' + fmtN(r.ip) + ' industry/yr, applied top to bottom</span></div><div class="qlist">' + (e.queue.length ? e.queue.map(it => {
      const k = S.colonies[it.col]; const def = it.kind === 'inst' ? { n: Sim.INST[it.inst].name, ip: Sim.INST[it.inst].ip } : { n: S.designs[it.design].name, ip: S.designs[it.design].stats.bp };
      return '<div class="qi' + (it.stalled ? ' stall' : '') + '"><span>' + it.qty + '× ' + esc(def.n) + ' <span class="dim">at ' + esc(k ? k.name : '?') + (it.auto ? ' · automatic' : '') + (it.stalled ? ' — waiting on minerals' : '') + '</span></span><span class="row" style="gap:4px"><button class="sm ghost" data-cq-up="' + it.id + '" aria-label="Move up">↑</button><button class="sm ghost" data-cq-dn="' + it.id + '" aria-label="Move down">↓</button><button class="sm ghost" data-cq-x="' + it.id + '" aria-label="Remove">✕</button></span>' + bar(it.progress, def.ip) + '</div>';
    }).join('') : '<div class="dim">Nothing queued. Your factories are idle.</div>') + '</div></section>';
    return html;
  },
  bind(body) {
    const c = S.colonies[UI.colSel];
    body.querySelector('#autoB').onchange = ev => Sim.cmd.setAuto(S, PLAYER, 'autoBuild', ev.target.checked);
    body.querySelector('#autoR').onchange = ev => Sim.cmd.setAuto(S, PLAYER, 'autoResearch', ev.target.checked);
    body.querySelectorAll('[data-col]').forEach(t => t.onclick = () => { UI.colSel = +t.dataset.col; renderPanel(true); });
    body.querySelectorAll('[data-goto]').forEach(t => t.onclick = () => { const b = S.bodies[+t.dataset.goto]; focusSys(b.sys); const p = Sim.bodyPos(S, b); centerOn(p[0], p[1], 1 / 3e6); select({ k: 'body', id: b.id }); openPanel(null); });
    body.querySelectorAll('[data-q]').forEach(t => t.onclick = () => { Sim.cmd.queueInst(S, PLAYER, c.id, t.dataset.q, +t.dataset.n); renderPanel(true); });
    const sq = body.querySelector('#stnQ'); if (sq) sq.onclick = () => { const v = +body.querySelector('#stnSel').value; if (v) { Sim.cmd.queueStation(S, PLAYER, c.id, v, 1); renderPanel(true); } };
    const shq = body.querySelector('#shipQ'); if (shq) shq.onclick = () => { const v = +body.querySelector('#shipSel').value; const n = Math.max(1, Math.min(20, +body.querySelector('#shipN').value || 1)); if (v) { const d = S.designs[v]; if (d.stats.mass > Sim.maxHull(P())) toast(d.name + ' exceeds our maximum hull size. Research Shipbuilding.', 'bad'); Sim.cmd.queueShip(S, PLAYER, c.id, v, n); renderPanel(true); } };
    body.querySelectorAll('[data-cq-up]').forEach(t => t.onclick = () => { Sim.cmd.moveQueue(S, PLAYER, 'queue', +t.dataset.cqUp, -1); renderPanel(true); });
    body.querySelectorAll('[data-cq-dn]').forEach(t => t.onclick = () => { Sim.cmd.moveQueue(S, PLAYER, 'queue', +t.dataset.cqDn, 1); renderPanel(true); });
    body.querySelectorAll('[data-cq-x]').forEach(t => t.onclick = () => { Sim.cmd.removeQueue(S, PLAYER, 'queue', +t.dataset.cqX); renderPanel(true); });
    body.querySelectorAll('[data-sq-up]').forEach(t => t.onclick = () => { Sim.cmd.moveQueue(S, PLAYER, 'shipQueue', +t.dataset.sqUp, -1); renderPanel(true); });
    body.querySelectorAll('[data-sq-x]').forEach(t => t.onclick = () => { Sim.cmd.removeQueue(S, PLAYER, 'shipQueue', +t.dataset.sqX); renderPanel(true); });
  },
};

/* Fleets */
PANELS.fleets = {
  title: 'Fleets',
  html() {
    const fl = Object.values(S.fleets).filter(f => f.emp === PLAYER);
    const bySys = {}; for (const f of fl) (bySys[f.sys] = bySys[f.sys] || []).push(f);
    return Object.keys(bySys).map(sid => '<section><div class="sechead"><h3>' + esc(S.systems[sid].name) + '</h3></div><table><tbody>' + bySys[sid].map(f => {
      const fs = fleetStatus(f); const stn = Sim.isStationFleet(S, f);
      const flags = []; if (!stn && fs.fuel < 0.25) flags.push('<span class="pill bad">low fuel</span>'); if (fs.hp < 0.6) flags.push('<span class="pill warn">damaged</span>'); if (fs.ammo === 0) flags.push('<span class="pill warn">no missiles</span>');
      return '<tr class="click' + (UI.fleet === f.id ? ' on' : '') + '" data-fl="' + f.id + '"><td><b>' + esc(f.name) + '</b> ' + flags.join(' ') + '<div class="dim" style="font-size:12px">' + (f.orders.length ? esc(Sim.orderLabel(S, f.orders[0])) + (f.orders.length > 1 ? ' +' + (f.orders.length - 1) : '') : stn ? 'Orbital defense' : 'Idle') + '</div></td><td class="r m">' + f.ships.length + ' ship' + (f.ships.length > 1 ? 's' : '') + '</td><td class="r m">' + (stn ? '–' : fmtSpd(Sim.fleetSpeed(S, f))) + '</td></tr>';
    }).join('') + '</tbody></table></section>').join('') || '<p class="dim">No fleets.</p>';
  },
  bind(body) { body.querySelectorAll('[data-fl]').forEach(t => t.onclick = () => { const f = S.fleets[+t.dataset.fl]; focusSys(f.sys); centerOn(f.x, f.y); select({ k: 'fleet', id: f.id }); openPanel(null); }); },
};

/* Research */
PANELS.research = {
  title: 'Research',
  html() {
    const e = P(); const rp = e.rates.rp;
    let t = 0; const eta = {};
    for (const l of e.research) { if (e.tech[l] >= Sim.TECH_MAX) continue; t += (Sim.techCost(l, e.tech[l]) - (e.rprog[l] || 0)) / Math.max(1, rp) * YEAR; eta[l] = t; }
    let html = '<section><div class="sechead"><h3>Queue</h3><span class="dim">' + fmtN(rp) + ' research/yr' + (e.rpBank > 1 ? ' · ' + fmtN(e.rpBank) + ' banked' : '') + '</span></div>';
    html += e.research.length ? '<div class="qlist">' + e.research.map((l, i) => '<div class="qi"><span>' + (i + 1) + '. ' + Sim.TECHS[l].name + ' ' + (e.tech[l] + 1) + ' <span class="dim">· ' + fmtDur(eta[l] || 0) + '</span></span><span class="row" style="gap:4px"><button class="sm ghost" data-up="' + l + '">↑</button><button class="sm ghost" data-rx="' + l + '">✕</button></span>' + bar(e.rprog[l] || 0, Sim.techCost(l, e.tech[l])) + '</div>').join('') + '</div>' : '<div class="warn">No research queued. Pick a field below.</div>';
    html += '</section><section><div class="sechead"><h3>Fields</h3><span class="dim">Each level is roughly +30% to its stat. Designs keep the tech they were drawn with.</span></div><div class="techs">' + Sim.TECH_ORDER.map(l => {
      const lv = e.tech[l]; const q = e.research.indexOf(l); const max = lv >= Sim.TECH_MAX;
      return '<div class="tech' + (q >= 0 ? ' q' : '') + '"><div class="row"><b>' + Sim.TECHS[l].name + '</b><span class="sp"></span><div class="pips">' + [1, 2, 3, 4, 5].map(i => '<i class="' + (i <= lv ? 'on' : '') + '"></i>').join('') + '</div></div><div class="dim" style="font-size:12.5px">' + Sim.TECHS[l].desc + '</div>' +
        (max ? '<div class="good" style="font-size:12.5px">Fully researched</div>' : '<div class="row" style="font-size:12.5px"><span class="m">Level ' + (lv + 1) + ': ' + fmtN(Sim.techCost(l, lv)) + ' RP</span><span class="sp"></span>' + (q >= 0 ? '<span class="pill">#' + (q + 1) + ' in queue</span>' : '<button class="sm" data-rq="' + l + '">Queue</button><button class="sm pri" data-rf="' + l + '">Next</button>') + '</div>' + bar(e.rprog[l] || 0, Sim.techCost(l, lv))) + '</div>';
    }).join('') + '</div></section>';
    return html;
  },
  bind(body) {
    body.querySelectorAll('[data-rq]').forEach(b => b.onclick = () => { Sim.cmd.research(S, PLAYER, b.dataset.rq); renderPanel(true); });
    body.querySelectorAll('[data-rf]').forEach(b => b.onclick = () => { Sim.cmd.research(S, PLAYER, b.dataset.rf, true); renderPanel(true); });
    body.querySelectorAll('[data-rx]').forEach(b => b.onclick = () => { Sim.cmd.unresearch(S, PLAYER, b.dataset.rx); renderPanel(true); });
    body.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const e = P(); const i = e.research.indexOf(b.dataset.up); if (i > 0) { [e.research[i - 1], e.research[i]] = [e.research[i], e.research[i - 1]]; } renderPanel(true); });
  },
};

/* Ship designs */
function newDraft(from) {
  const e = P();
  if (from) return { name: from.name + (from.tech && techSum(from.tech) < techSum(e.tech) ? ' (refit)' : ' copy'), comps: Object.assign({}, from.comps), base: from.id };
  return { name: 'New class', comps: { engine: 4, fuel: 3, armor: 6, laser: 2, sensor: 1 } };
}
function techSum(t) { return Sim.TECH_ORDER.reduce((s, k) => s + (t[k] || 0), 0); }
function compSummary(k, t) {
  const s = Sim.COMP[k].stat(t);
  switch (k) {
    case 'engine': return fmtN(s.thrust) + ' thrust';
    case 'fuel': return '50 fuel';
    case 'armor': return fmtN(s.armor) + ' armor';
    case 'shield': return fmtN(s.shield) + ' shield, ' + s.regen.toFixed(2) + '/s regen';
    case 'laser': return fmtN(s.dmg, 1) + ' dmg · ' + fmtDist(s.range) + ' · every ' + s.reload + ' s';
    case 'railgun': return s.shots + '×' + fmtN(s.dmg, 1) + ' dmg · ' + fmtDist(s.range) + ' · every ' + s.reload + ' s';
    case 'launcher': return fmtN(s.dmg, 1) + ' dmg · ' + fmtDist(s.range) + ' · ' + fmtSpd(s.speed) + ' · every ' + s.reload.toFixed(0) + ' s';
    case 'magazine': return '12 missiles';
    case 'pd': return Math.round(s.pdChance * 100) + '% intercept, 1 shot / 5 s';
    case 'sensor': return fmtN(s.sensor, 1) + 'M km vs 1,000 t';
    case 'survey': return s.survey.toFixed(1) + ' survey/day';
    case 'colony': return fmtN(s.colonists, 1) + 'M colonists';
    case 'troops': return fmtN(s.troops) + ' troops';
  }
  return '';
}
PANELS.designs = {
  title: 'Ship designs',
  html() {
    const e = P();
    if (!UI.draft) UI.draft = newDraft(S.designs[e.roleDesign.frigate]);
    const ds = e.designs.map(id => S.designs[id]);
    const showObs = UI.showObs;
    const list = '<div class="dlist">' + ds.filter(d => showObs || !d.obsolete).map(d => '<button class="' + (UI.designSel === d.id ? 'on' : '') + '" data-ds="' + d.id + '"><span>' + esc(d.name) + (d.obsolete ? ' <span class="faint">(obsolete)</span>' : '') + '<div class="dim" style="font-size:11.5px">' + (d.stats.station ? 'Station' : fmtSpd(d.stats.speed)) + ' · ' + fmtN(d.stats.mass) + ' t</div></span>' + (techSum(d.tech) < techSum(e.tech) && !d.obsolete ? '<span class="pill" data-up="' + d.id + '" title="Draw a new version with current tech" style="cursor:pointer;color:var(--me)">upgrade</span>' : '') + '</button>').join('') +
      '</div><label class="row dim" style="font-size:12.5px;margin-top:8px"><input type="checkbox" id="showObs"' + (showObs ? ' checked' : '') + '> Show obsolete</label>';
    const dr = UI.draft; const st = Sim.designStats(dr.comps, e.tech); const cap = Sim.maxHull(e);
    const yards = Object.values(S.colonies).filter(c => c.emp === PLAYER && c.inst.shipyard > 0);
    const bpRate = yards.length ? Math.max(...yards.map(c => Sim.colonyOutput(S, c).bp)) : 0;
    const warns = [];
    if (st.mass > cap) warns.push('<div class="bad">Hull of ' + fmtN(st.mass) + ' t exceeds our yards\' limit of ' + fmtN(cap) + ' t. Research Shipbuilding or trim the design.</div>');
    if (!st.station && !dr.comps.fuel) warns.push('<div class="warn">No fuel tanks: this ship will crawl once it leaves port.</div>');
    if (dr.comps.launcher && !dr.comps.magazine) warns.push('<div class="warn">Launchers without magazines have nothing to fire.</div>');
    if (dr.comps.shield && !e.tech.shields) warns.push('<div class="bad">Shield generators need Shields 1.</div>');
    if (st.station) warns.push('<div class="dim">No engines: this is an orbital station, built with industry at any colony.</div>');
    const role = dr.comps.colony ? 'colony ship' : dr.comps.survey ? 'survey ship' : dr.comps.troops ? 'troop transport' : st.station ? 'station' : st.armed ? 'warship' : 'auxiliary';
    const designer = '<div><div class="row" style="margin-bottom:10px"><input id="dname" value="' + esc(dr.name) + '" style="flex:1;font-family:var(--f-d);font-size:17px" aria-label="Class name"><span class="pill">' + role + '</span></div>' +
      '<div class="row" style="margin-bottom:10px;gap:6px"><span class="dim" style="font-size:12.5px">Start from:</span>' + Object.keys(Sim.TEMPLATES).map(r => '<button class="sm ghost" data-tpl="' + r + '">' + r[0].toUpperCase() + r.slice(1) + '</button>').join('') + '</div>' +
      '<div class="statgrid" style="margin-bottom:12px">' +
      [['Mass', fmtN(st.mass) + ' t', st.mass > cap ? 'bad' : ''], ['Speed', st.station ? 'station' : fmtSpd(st.speed)], ['Endurance', st.station ? '–' : fmtDur(st.endurance * DAY) + ' burn'], ['Range', st.station ? '–' : fmtDist(st.speed * st.endurance * DAY)],
        ['Shields', fmtN(st.shield)], ['Armor', fmtN(st.armor)], ['Hull', fmtN(st.structure)], ['Firepower', fmtN(st.dps, 1) + ' dmg/s'],
        ['Weapon reach', st.maxRange ? fmtDist(st.maxRange) : '–'], ['Sensors', fmtN(Sim.shipSensor ? 0.5 + st.sensor : st.sensor, 1) + 'M km'], ['Build points', fmtN(st.bp)], ['Build time', bpRate ? fmtDur(st.bp / bpRate * YEAR) : 'no yard']].map(([l, v, c]) => '<div class="stat"><div class="l">' + l + '</div><div class="v ' + (c || '') + '">' + v + '</div></div>').join('') + '</div>' +
      '<div style="font-size:12.5px;margin-bottom:6px">Cost: ' + costStr(st.cost) + '</div>' + warns.join('') +
      '<div class="isec">' + Sim.COMP_ORDER.map(k => { const c = Sim.COMP[k]; const locked = c.req && !e.tech[c.req]; return '<div class="comp"' + (locked ? ' style="opacity:.5"' : '') + '><div><b>' + c.name + '</b> <span class="faint m">' + c.mass + ' t</span> <span class="m" style="font-size:11.5px">' + compSummary(k, e.tech) + '</span></div><div class="d">' + c.desc + (locked ? ' Requires Shields 1.' : '') + '</div><div class="stepper"><button data-dc="' + k + '" data-d="-1" aria-label="Fewer">−</button><input data-dn="' + k + '" type="number" min="0" max="200" value="' + (dr.comps[k] || 0) + '"' + (locked ? ' disabled' : '') + '><button data-dc="' + k + '" data-d="1" aria-label="More"' + (locked ? ' disabled' : '') + '>+</button></div></div>'; }).join('') + '</div>' +
      '<div class="row" style="margin-top:12px;position:sticky;bottom:-14px;background:rgba(9,15,23,.97);padding:10px 0"><button class="pri" id="dsave"' + (st.mass > 20 + 30 ? '' : ' disabled') + '>Save design</button><span class="sp"></span>' + (yards.length && !st.station ? '<select id="dyard">' + yards.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '</select><button id="dbuild">Save and build</button>' : '') + '</div></div>';
    let selInfo = '';
    if (UI.designSel && S.designs[UI.designSel]) {
      const d = S.designs[UI.designSel];
      selInfo = '<div class="card" style="margin-bottom:12px"><div class="row"><b>' + esc(d.name) + '</b><span class="sp"></span><button class="sm' + (techSum(d.tech) < techSum(e.tech) ? ' pri' : '') + '" data-edit="' + d.id + '">' + (techSum(d.tech) < techSum(e.tech) ? 'Upgrade to current tech' : 'Copy to designer') + '</button><button class="sm ghost" data-obs="' + d.id + '">' + (d.obsolete ? 'Restore' : 'Mark obsolete') + '</button></div><div class="dim" style="font-size:12.5px;margin-top:4px">' + Sim.COMP_ORDER.filter(k => d.comps[k]).map(k => d.comps[k] + '× ' + Sim.COMP[k].name).join(', ') + '</div></div>';
    }
    return '<div class="dz"><div>' + list + '</div><div>' + selInfo + designer + '</div></div>';
  },
  bind(body) {
    const e = P(); const dr = UI.draft;
    body.querySelectorAll('[data-ds]').forEach(b => b.onclick = () => { UI.designSel = +b.dataset.ds; renderPanel(true); });
    const so = body.querySelector('#showObs'); so.onchange = () => { UI.showObs = so.checked; renderPanel(true); };
    body.querySelectorAll('[data-up]').forEach(b => b.onclick = ev => { ev.stopPropagation(); UI.designSel = +b.dataset.up; renderPanel(true); const btn = body.ownerDocument.querySelector('[data-edit="' + b.dataset.up + '"]'); if (btn) btn.click(); });
    body.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
      const d = S.designs[+b.dataset.edit];
      if (techSum(d.tech) < techSum(e.tech)) {
        const base = d.name.replace(/ Mk [IVX]+$/, ''); const mk = (d.name.match(/ Mk ([IVX]+)$/) || [0, 'I'])[1]; const R = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']; const next = R[Math.min(9, R.indexOf(mk) + 1)];
        const nd = Sim.cmd.design(S, PLAYER, base + ' Mk ' + next, Object.assign({}, d.comps));
        Sim.cmd.obsolete(S, d.id, true);
        let swapped = 0; for (const it of e.shipQueue) if (it.design === d.id && !it.started) { it.design = nd.id; swapped++; }
        for (const it of e.queue) if (it.design === d.id && !it.started) { it.design = nd.id; swapped++; }
        UI.designSel = nd.id; UI.draft = { name: nd.name + ' variant', comps: Object.assign({}, nd.comps) };
        toast(nd.name + ' drawn with current tech: ' + fmtSpd(nd.stats.speed) + ', ' + fmtN(nd.stats.dps, 1) + ' dmg/s (was ' + fmtSpd(d.stats.speed) + ', ' + fmtN(d.stats.dps, 1) + ').' + (swapped ? ' ' + swapped + ' queued build' + (swapped > 1 ? 's' : '') + ' switched to it.' : ''), 'good');
      } else UI.draft = newDraft(d);
      renderPanel(true);
    });
    body.querySelectorAll('[data-obs]').forEach(b => b.onclick = () => { const d = S.designs[+b.dataset.obs]; Sim.cmd.obsolete(S, d.id, !d.obsolete); renderPanel(true); });
    body.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => { UI.draft = { name: 'New ' + b.dataset.tpl, comps: Sim.templateComps(e, b.dataset.tpl) }; renderPanel(true); });
    body.querySelector('#dname').oninput = ev => dr.name = ev.target.value;
    body.querySelectorAll('[data-dc]').forEach(b => b.onclick = () => { const k = b.dataset.dc; dr.comps[k] = Math.max(0, Math.min(200, (dr.comps[k] || 0) + +b.dataset.d)); renderPanel(true); });
    body.querySelectorAll('[data-dn]').forEach(i => i.onchange = () => { dr.comps[i.dataset.dn] = Math.max(0, Math.min(200, Math.round(+i.value || 0))); renderPanel(true); });
    const save = () => { const comps = {}; for (const k in dr.comps) if (dr.comps[k] > 0) comps[k] = dr.comps[k]; if (comps.shield && !e.tech.shields) delete comps.shield; const d = Sim.cmd.design(S, PLAYER, (dr.name || 'New class').trim().slice(0, 40), comps); if (dr.base && S.designs[dr.base]) Sim.cmd.obsolete(S, dr.base, true); UI.designSel = d.id; toast('Design ' + d.name + ' saved.', 'good'); return d; };
    body.querySelector('#dsave').onclick = () => { save(); renderPanel(true); };
    const bb = body.querySelector('#dbuild'); if (bb) bb.onclick = () => { const d = save(); Sim.cmd.queueShip(S, PLAYER, +body.querySelector('#dyard').value, d.id, 1); toast(d.name + ' queued at the shipyard.', ''); renderPanel(true); };
  },
  static: true,
};

/* Log */
PANELS.log = {
  title: 'Event log',
  html() {
    const F = { all: null, combat: ['loss', 'kill', 'contact'], empire: ['research', 'build', 'colony'], explore: ['explore', 'survey', 'ruins'] };
    const f = F[UI.logFilter];
    const items = S.log.filter(e => e.emp === PLAYER && (!f || f.includes(e.type))).slice(-200).reverse();
    return '<div class="seg" style="margin-bottom:10px">' + Object.keys(F).map(k => '<button data-lf="' + k + '" class="' + (UI.logFilter === k ? 'on' : '') + '">' + k[0].toUpperCase() + k.slice(1) + '</button>').join('') + '</div><table><tbody>' + items.map(e => '<tr' + (e.sys ? ' class="click" data-ls="' + e.sys + '"' : '') + '><td class="m dim" style="white-space:nowrap;vertical-align:top">' + fmtDate(e.t, true) + '</td><td class="' + ({ loss: 'bad', kill: 'good', contact: 'foe', ruins: '', colony: 'good' }[e.type] || '') + '"' + (e.type === 'ruins' ? ' style="color:var(--relic)"' : '') + '>' + esc(e.msg) + '</td></tr>').join('') + '</tbody></table>';
  },
  bind(body) {
    body.querySelectorAll('[data-lf]').forEach(b => b.onclick = () => { UI.logFilter = b.dataset.lf; renderPanel(true); });
    body.querySelectorAll('[data-ls]').forEach(t => t.onclick = () => { focusSys(+t.dataset.ls); if (window.innerWidth < 760) openPanel(null); });
  },
};

/* ---------- objectives ---------- */
const OBJ = [
  ['Queue research', e => e.research.length > 0 || techSum(e.tech) > 0],
  ['Queue new construction at Earth', e => e.queue.length > 0 || e.stats.built > 0],
  ['Survey a neighbouring system', e => Object.values(e.known).filter(k => k.surveyed).length >= 2],
  ['Found a colony or outpost', e => Object.values(S.colonies).filter(c => c.emp === PLAYER).length >= 2],
  ['Draw a new ship class', e => e.designs.length > 7],
  ['Locate the rival empire', e => Object.keys(e.knownCol).some(id => S.colonies[id] && S.colonies[id].emp === RIVAL) || Object.values(e.contacts).some(c => c.emp === RIVAL)],
  ['Excavate precursor ruins', e => Object.values(S.bodies).some(b => b.ruinsTaken && Object.values(S.colonies).some(c => c.body === b.id && c.emp === PLAYER)) || UI.ruinsDone],
  ['Capture the rival homeworld', () => S.over && S.over.win],
];
function renderObj() {
  const box = $('#obj'); if (!S) { box.hidden = true; return; }
  const e = P(); const done = OBJ.map(o => o[1](e));
  if (S.log.some(l => l.emp === PLAYER && l.type === 'ruins' && /excavated/.test(l.msg))) UI.ruinsDone = true;
  const n = done.filter(Boolean).length;
  box.hidden = UI.objHidden;
  box.innerHTML = '<div class="t"><span>Objectives</span><span class="dim" style="font-size:12px">' + n + '/' + OBJ.length + '</span><span class="sp"></span><button class="sm ghost" id="objT">' + (UI.objOpen ? 'Hide' : 'Show') + '</button><button class="sm ghost" id="objX" aria-label="Dismiss">✕</button></div>' + (UI.objOpen ? '<ul>' + OBJ.map((o, i) => '<li class="' + (done[i] ? 'done' : '') + '"><span class="c"></span><span>' + o[0] + '</span></li>').join('') + '</ul><div class="faint" style="margin-top:6px">Need help? Menu → How to play.</div>' : '');
  $('#objT').onclick = () => { UI.objOpen = !UI.objOpen; renderObj(); };
  $('#objX').onclick = () => { UI.objHidden = true; renderObj(); };
}

/* ---------- modals ---------- */
function modal(html, wide) { const m = $('#modal'); m.hidden = false; m.innerHTML = '<div class="box' + (wide ? ' wide' : '') + '">' + html + '</div>'; return m; }
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
function saveLocal(quiet) {
  if (!S) return false;
  try { localStorage.setItem(SAVE_KEY, Sim.serialize(S)); UI.lastSave = performance.now(); if (!quiet) toast('Game saved in this browser.', 'good'); return true; }
  catch (e) { if (!quiet) toast('Could not save in this browser. Use Export instead.', 'bad'); return false; }
}
function loadState(str) {
  const st = Sim.deserialize(str); if (!st || !st.systems || !st.empires) throw new Error('bad save');
  S = st; UI.lastSeq = S.seq || 0; UI.cams = {}; UI.sel = null; UI.fleet = null; UI.draft = null; UI.sysId = S.empires[PLAYER].homeSys;
  UI.panel = null; $('#panel').hidden = true; setRail(); setView('system'); setPaused(true); renderInsp(true);
  setTimeout(homeView, 0);
}
function homeView() { const e = P(); const b = S.bodies[e.home]; UI.sysId = b.sys; const c = cam(); const p = Sim.bodyPos(S, b); c.x = p[0] * 0.5; c.y = p[1] * 0.5; c.s = Math.min(W, H) / 2 / (1.9 * AU); }
function heroCanvas(el) {
  const c = el; const r = c.getBoundingClientRect(); const d = Math.min(2, devicePixelRatio || 1); c.width = r.width * d; c.height = r.height * d; const x = c.getContext('2d'); x.scale(d, d);
  const w = r.width, h = r.height; x.fillStyle = '#03060a'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { x.globalAlpha = Math.random() * 0.7; x.fillStyle = '#d6e6ff'; x.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  x.globalAlpha = 1; const cx = w * 0.82, cy = h * 0.5;
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, h * 0.9); g.addColorStop(0, '#fff6e2'); g.addColorStop(0.08, '#ffd99a'); g.addColorStop(0.3, 'rgba(255,170,90,.18)'); g.addColorStop(1, 'transparent');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.strokeStyle = 'rgba(109,143,176,.35)'; x.lineWidth = 1;
  [0.35, 0.6, 0.95, 1.4, 2.0].forEach((k, i) => { x.beginPath(); x.ellipse(cx, cy, h * k, h * k * 0.38, -0.12, 0, 6.2832); x.stroke(); const a = 2.2 + i * 0.7; x.fillStyle = ['#b9927a', '#c7a77f', '#6fd0b0', '#c7a77f', '#d9a768'][i]; x.beginPath(); const px = cx + Math.cos(a) * h * k * Math.cos(-0.12) - Math.sin(a) * h * k * 0.38 * Math.sin(-0.12), py = cy + Math.cos(a) * h * k * Math.sin(-0.12) + Math.sin(a) * h * k * 0.38 * Math.cos(-0.12); x.arc(px, py, i === 4 ? 6 : 3.2, 0, 6.2832); x.fill(); });
  x.fillStyle = '#5fd4ff'; x.beginPath(); x.moveTo(w * 0.47, h * 0.3); x.lineTo(w * 0.47 + 9, h * 0.3 + 4); x.lineTo(w * 0.47, h * 0.3 + 8); x.closePath(); x.fill();
  x.strokeStyle = 'rgba(95,212,255,.5)'; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(w * 0.47 + 10, h * 0.3 + 4); x.lineTo(w * 0.62, h * 0.38); x.stroke();
}
function showTitle() {
  const m = modal('<div class="title-hero"><canvas></canvas><h1>PERIHELION</h1><p>A game of empire among the stars</p></div>' +
    '<div class="form"><label for="ng-name">Your empire</label><input id="ng-name" value="Terran Commonwealth"><label for="ng-rival">Rival</label><input id="ng-rival" value="Vashti Hegemony">' +
    '<label for="ng-diff">Difficulty</label><select id="ng-diff"><option value="easy">Relaxed: rival builds slower, attacks later</option><option value="normal" selected>Standard</option><option value="hard">Hard: rival out-produces you</option></select>' +
    '<label for="ng-size">Galaxy</label><select id="ng-size"><option value="12">Compact (12 systems)</option><option value="16" selected>Standard (16 systems)</option><option value="22">Large (22 systems)</option></select>' +
    '<label for="ng-seed">Seed</label><input id="ng-seed" type="number" value="' + Math.floor(Math.random() * 1e6) + '"></div>' +
    '<div class="row" style="margin-top:18px"><button class="pri" id="ng-go">New game</button>' + (hasSave() ? '<button id="ng-cont">Continue saved game</button>' : '') + '<button id="ng-sk">Battle scenario</button><button id="ng-imp">Import save</button><span class="sp"></span><button class="ghost" id="ng-help">How to play</button></div>', false);
  heroCanvas(m.querySelector('canvas'));
  $('#ng-go').onclick = () => {
    S = Sim.newGame({ seed: +$('#ng-seed').value || 1, playerName: $('#ng-name').value.trim() || 'Terran Commonwealth', rivalName: $('#ng-rival').value.trim() || 'Vashti Hegemony', difficulty: $('#ng-diff').value, systems: +$('#ng-size').value });
    UI.lastSeq = S.seq || 0; UI.cams = {}; UI.sysId = S.ids.sol; UI.sel = null; UI.fleet = null; UI.draft = null; UI.objHidden = false;
    closeModal(); setView('system'); setPaused(true); renderObj(); setTimeout(homeView, 0);
    toast('Game is paused. Queue research and construction, send your survey groups out, then press play.', 'good');
  };
  const c = $('#ng-cont'); if (c) c.onclick = () => { try { loadState(localStorage.getItem(SAVE_KEY)); closeModal(); } catch (e) { toast('That save could not be read.', 'bad'); } };
  $('#ng-imp').onclick = () => showImport();
  $('#ng-sk').onclick = startSkirmish;
  $('#ng-help').onclick = () => showHelp(showTitle);
}
function startSkirmish() {
  S = Sim.newSkirmish({ seed: Math.floor(Math.random() * 1e6) });
  const k = S.skirmish; const pf = S.fleets[k.pf], rf = S.fleets[k.rf]; UI.skStart = S.time;
  UI.lastSeq = S.seq || 0; UI.cams = {}; UI.sel = null; UI.fleet = null; UI.draft = null; UI.objHidden = true; UI.wasCombat = false;
  UI.panel = null; $('#panel').hidden = true;
  closeModal(); UI.sysId = k.sys; setView('system'); setPaused(true); renderObj();
  setTimeout(() => { const c = cam(); c.x = (pf.x + rf.x) / 2; c.y = (pf.y + rf.y) / 2; c.s = Math.min(W - 360, H) * 0.7 / Math.hypot(pf.x - rf.x, pf.y - rf.y); select({ k: 'fleet', id: pf.id }); }, 0);
  modal('<h2>Battle scenario</h2><p>Your <b class="me">Strike Group</b> (4 Kestrel laser frigates, 3 Javelin missile boats) has met a <b class="foe">Hegemony battle line</b> 14 million km away in an empty system. Both sides have the same technology. The assessment calls it roughly even; how you fight decides it.</p>' +
    '<ul class="dim" style="padding-left:18px;font-size:13.5px"><li>Click the enemy to see its ships and the odds.</li><li>Set your stance in the right-hand panel: Engage closes in, Standoff keeps your distance.</li><li>You can split the group (tick ships, then Detach) and give each part its own orders.</li><li>The game pauses when shooting starts. Space pauses and resumes; time slows during the fight.</li></ul>' +
    '<div class="row" style="margin-top:14px"><button class="pri" id="sk-go">Take command</button></div>');
  $('#sk-go').onclick = closeModal;
}
function showMenu() {
  setPaused(true);
  modal('<div class="row"><h2>Menu</h2><span class="sp"></span><button class="ghost" id="mx" aria-label="Close">✕</button></div>' +
    '<div class="act" style="margin:14px 0"><button class="pri" id="m-save">Save in browser</button><button id="m-load"' + (hasSave() ? '' : ' disabled') + '>Load browser save</button><button id="m-exp">Export save</button><button id="m-imp">Import save</button><button id="m-help">How to play</button><button id="m-sk">Battle scenario</button><button class="danger" id="m-new">New game</button></div>' +
    '<h3>Settings</h3><div class="form" style="margin-top:8px"><label for="s-ap">Auto-pause</label><label class="row"><input type="checkbox" id="s-ap"' + (UI.autoPause ? ' checked' : '') + '> Pause on hostile contact, colony events and ruins</label>' +
    '<label>Battles</label><label class="row"><input type="checkbox" id="s-pb"' + (UI.pauseOnBattle !== false ? ' checked' : '') + '> Pause when a battle begins</label>' +
    '<label for="s-cs">Combat speed</label><select id="s-cs">' + [[10, '10 seconds per second'], [30, '30 seconds per second'], [60, '1 minute per second'], [300, '5 minutes per second'], [1e9, 'Never slow down']].map(([v, l]) => '<option value="' + v + '"' + (UI.combatSpeed === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
    '<p class="faint" style="font-size:12.5px;margin-top:16px">Autosaves to this browser every two minutes. Browser saves can be cleared by the browser; Export keeps a copy you control.</p>');
  $('#mx').onclick = closeModal;
  $('#m-save').onclick = () => saveLocal();
  $('#m-load').onclick = () => { try { loadState(localStorage.getItem(SAVE_KEY)); closeModal(); toast('Save loaded.', 'good'); } catch (e) { toast('Could not load the save.', 'bad'); } };
  $('#m-exp').onclick = () => showExport();
  $('#m-imp').onclick = () => showImport();
  $('#m-help').onclick = () => showHelp(showMenu);
  $('#m-new').onclick = () => showTitle();
  $('#m-sk').onclick = startSkirmish;
  $('#s-ap').onchange = ev => UI.autoPause = ev.target.checked;
  $('#s-cs').onchange = ev => UI.combatSpeed = +ev.target.value;
  $('#s-pb').onchange = ev => UI.pauseOnBattle = ev.target.checked;
}
function showExport() {
  const data = Sim.serialize(S);
  modal('<div class="row"><h2>Export save</h2><span class="sp"></span><button class="ghost" id="mx">✕</button></div><p class="dim">Copy this text and keep it somewhere safe (a note or text file). Paste it into Import to resume.</p><textarea id="exp" readonly></textarea><div class="row" style="margin-top:10px"><button class="pri" id="cp">Copy to clipboard</button><span class="dim">' + fmtN(data.length / 1024) + ' KB</span></div>');
  $('#exp').value = data; $('#mx').onclick = closeModal;
  $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(data); toast('Save copied.', 'good'); } catch (e) { $('#exp').select(); toast('Select all and copy manually.', ''); } };
}
function showImport() {
  modal('<div class="row"><h2>Import save</h2><span class="sp"></span><button class="ghost" id="mx">✕</button></div><p class="dim">Paste exported save text, or choose a saved file.</p><textarea id="imp" placeholder="Paste save here"></textarea><div class="row" style="margin-top:10px"><input type="file" id="impf" accept=".txt,.json,text/plain,application/json"><span class="sp"></span><button class="pri" id="impgo">Load</button></div>');
  $('#mx').onclick = () => S ? closeModal() : showTitle();
  $('#impf').onchange = async ev => { const f = ev.target.files[0]; if (f) $('#imp').value = await f.text(); };
  $('#impgo').onclick = () => { try { loadState($('#imp').value.trim()); closeModal(); toast('Save loaded.', 'good'); } catch (e) { toast('That does not look like a Perihelion save.', 'bad'); } };
}
function showHelp(back) {
  modal('<div class="row"><h2>How to play</h2><span class="sp"></span><button class="ghost" id="mx">✕</button></div><div class="help">' +
    '<p>You lead an interplanetary nation in 2100. Expand across nearby stars, out-build and out-think the rival empire, and take its homeworld.</p>' +
    '<h3>Time</h3><p>The game runs in real time at the speed you choose (space to pause, keys 1–7 for speed). When a hostile is detected, time pauses; during battle it slows so you can follow the fight.</p>' +
    '<h3>Economy</h3><ul><li>Minerals go into one empire-wide stockpile. Mines extract whatever the world holds; accessibility sets the rate.</li><li>Industry from every colony builds the construction queue in order. Factories, mines and labs each need 2M workers. Automated mines and infrastructure need none.</li><li>Ships come from shipyard slipways, one ship per slipway at a time.</li><li>Colonists settle habitable worlds. Airless rocks become outposts; add infrastructure domes to let people live there. Migrants drift from crowded worlds to colonies with room.</li></ul>' +
    '<h3>Exploration</h3><ul><li>Survey ships reveal a system\'s minerals and its jump points. Jumping through an unexplored point charts the system beyond.</li><li>Precursor ruins are guarded by sentinels. Destroy them, then bring a survey ship to the ruin world for a technology windfall.</li></ul>' +
    '<h3>Ship design</h3><ul><li>Speed is thrust divided by mass: every armor plate slows you down.</li><li>Lasers reach far but weaken with range. Railguns hit hard up close. Missiles reach millions of km but magazines run dry and point defense shoots them down.</li><li>Designs keep the tech they were drawn with. After research, refit: copy the design and save it again.</li></ul>' +
    '<h3>Combat</h3><ul><li>You only see what your sensors detect. Bigger ships are seen from further away.</li><li>Stance decides how a fleet maneuvers: Engage closes in, Standoff kites at maximum range (only works if you are faster), Hold stays put, Evade runs.</li><li>Damage hits shields, then armor, then knocks out internal components. Damaged ships repair at colonies with a shipyard. Fleets at any colony refuel and rearm.</li><li>To take a colony, clear its orbit of armed ships and stations, then land troop ships with more troops than its garrison.</li></ul>' +
    '<h3>Controls</h3><ul><li>Click to select. Drag to pan, scroll or pinch to zoom. Right-click (or "Give order" then tap) to order the selected fleet.</li><li>The galaxy view (G) shows charted systems. "Send to system…" plots a route through explored jump points.</li></ul></div>', true);
  $('#mx').onclick = () => back ? back() : closeModal();
}
function showOver() {
  if (S.over && S.over.skirmish) {
    const k = S.skirmish; const pf = S.fleets[k.pf], rf = S.fleets[k.rf];
    modal('<h2>' + (S.over.win ? 'Victory' : 'Defeat') + '</h2><p>' + esc(S.over.msg) + '</p><div class="kv" style="max-width:340px;margin:12px 0"><span>Battle lasted</span><span>' + fmtDur(S.time - (UI.skStart || S.time)) + '</span><span>Our ships left</span><span>' + (pf ? pf.ships.length : 0) + ' of 7</span><span>Enemy ships destroyed</span><span>' + P().stats.killed + '</span></div><div class="row"><button class="pri" id="sk-again">Fight again</button><button id="ov-keep">Look at the field</button><button class="ghost" id="ov-new">Main menu</button></div>');
    $('#sk-again').onclick = startSkirmish; $('#ov-keep').onclick = closeModal; $('#ov-new').onclick = showTitle; return;
  }
  modal('<h2>' + (S.over.win ? 'Victory' : 'Defeat') + '</h2><p style="font-size:16px">' + esc(S.over.msg) + '</p><div class="kv" style="max-width:340px;margin:12px 0"><span>Date</span><span>' + fmtDate(S.time, true) + '</span><span>Ships built</span><span>' + P().stats.built + '</span><span>Enemy ships destroyed</span><span>' + P().stats.killed + '</span><span>Ships lost</span><span>' + P().stats.lost + '</span><span>Colonies</span><span>' + Object.values(S.colonies).filter(c => c.emp === PLAYER).length + '</span></div><div class="row"><button class="pri" id="ov-new">New game</button><button id="ov-keep">Keep looking</button></div>');
  $('#ov-new').onclick = showTitle; $('#ov-keep').onclick = closeModal;
}
$('#menuBtn').onclick = () => S ? showMenu() : showTitle();

function battleFleets(sysId) {
  const ours = Object.values(S.fleets).filter(f => f.emp === PLAYER && f.sys === sysId && f.ships.length);
  const theirs = Object.values(S.fleets).filter(f => f.emp !== PLAYER && f.sys === sysId && P().det[f.id] && f.ships.length && Sim.fleetArmed(S, f));
  return { ours, theirs };
}
function renderBattle() {
  const box = $('#battle'); const cs = S && Sim.combatState(S);
  if (!S || !cs || cs.state !== 2) { box.hidden = true; UI.battleSys = null; return; }
  let sys = UI.battleSys;
  if (sys == null || !battleFleets(sys).theirs.length) { sys = null; for (const f of Object.values(S.fleets)) if (f.emp === PLAYER && battleFleets(f.sys).theirs.length) { sys = f.sys; if (f.sys === UI.sysId) break; } UI.battleSys = sys; }
  if (sys == null) { box.hidden = true; return; }
  if (busy(box)) return;
  const { ours, theirs } = battleFleets(sys);
  const mobileAll = ours.filter(f => !Sim.isStationFleet(S, f)); const mobile = mobileAll.filter(f => Sim.fleetArmed(S, f));
  const inbound = Object.values(S.missiles).filter(m => S.fleets[m.tf] && S.fleets[m.tf].emp === PLAYER && m.sys === sys).length;
  const outbound = Object.values(S.missiles).filter(m => m.emp === PLAYER && m.sys === sys).length;
  const hp = fl => { let h = 0, m = 0; for (const f of fl) for (const id of f.ships) { const sh = S.ships[id]; const st = S.designs[sh.d].stats; h += sh.structure + sh.armor + sh.shield; m += st.structure + st.armor + st.shield; } return m ? h / m : 0; };
  const a = Sim.assess(S, ours, theirs); const col = a.ratio >= 1.3 ? 'var(--good)' : a.ratio >= 0.8 ? 'var(--warn)' : 'var(--bad)';
  const side = (l, fl, c) => { const n = fl.reduce((s, f) => s + f.ships.length, 0); const h = hp(fl); return '<div><div class="dim" style="font-size:12px">' + l + '</div><div class="m" style="font-size:16px;color:' + c + '">' + n + ' ship' + (n === 1 ? '' : 's') + '</div>' + bar(h, 1, 'h') + '<div class="dim" style="font-size:11.5px">' + Math.round(h * 100) + '% intact</div></div>'; };
  const st0 = mobile[0] && mobile[0].stance;
  box.hidden = false;
  box.innerHTML = '<div class="row" style="margin-bottom:6px"><b>Battle of ' + esc(S.systems[sys].name) + '</b><span class="sp"></span><span style="color:' + col + ';font-size:12.5px">' + esc(a.verdict) + '</span></div>' +
    '<div class="grid2">' + side('Our forces', ours, '#8fdcff') + side(theirs.some(f => S.empires[f.emp].monster) ? 'Sentinels' : S.empires[theirs[0].emp].name, theirs, '#ff8aa0') + '</div>' +
    '<div class="dim" style="font-size:12px;margin:6px 0">Missiles in flight: ' + inbound + ' incoming, ' + outbound + ' ours' + (a.notes[0] ? ' · ' + esc(a.notes[0]) : '') + '</div>' +
    '<div class="row" style="gap:6px"><button class="sm ' + (UI.paused ? 'pri' : '') + '" id="bt-pp">' + (UI.paused ? 'Resume' : 'Pause') + '</button>' +
    (!mobile.length && mobileAll.length ? '<button class="sm danger" id="bt-ret">Retreat</button>' : '') + (mobile.length ? '<div class="seg">' + [['engage', 'Close in'], ['standoff', 'Keep range'], ['hold', 'Hold']].map(([k, l]) => '<button data-bst="' + k + '" class="' + (st0 === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div><button class="sm danger" id="bt-ret">Retreat</button>' : '<span class="dim" style="font-size:12px">Only stations are fighting here.</span>') +
    '<span class="sp"></span><button class="sm ghost" id="bt-view">View</button></div>';
  $('#bt-pp').onclick = () => { setPaused(!UI.paused); renderBattle(); };
  box.querySelectorAll('[data-bst]').forEach(b => b.onclick = () => { for (const f of mobile) { Sim.cmd.stance(S, f.id, b.dataset.bst); if (!f.orders.length || f.orders[0].type !== 'attack') { const t = theirs.slice().sort((x, y) => Math.hypot(x.x - f.x, x.y - f.y) - Math.hypot(y.x - f.x, y.y - f.y))[0]; if (t) Sim.cmd.orders(S, f.id, [{ type: 'attack', fleet: t.id }]); } } renderBattle(); renderInsp(true); });
  const rt = $('#bt-ret'); if (rt) rt.onclick = () => {
    for (const f of mobileAll) {
      Sim.cmd.stance(S, f.id, 'evade'); let best = null, bl = Infinity;
      for (const c of Object.values(S.colonies).filter(c => c.emp === PLAYER)) { const p = Sim.findPath(S, P(), f.sys, c.sys); if (!p) continue; const v = p.length * 100 + (c.sys === f.sys ? 50 : 0) + (c.inst.shipyard ? 0 : 5); if (v < bl) { bl = v; best = c; } }
      if (best) issue(f, best.sys, { type: 'body', body: best.body });
    }
    toast('Fleets ordered to break off and fall back.', ''); renderBattle();
  };
  $('#bt-view').onclick = () => { focusSys(sys); UI.wasCombat = false; zoomToBattle(); };
}
function zoomToBattle() {
  let best = null, bd = Infinity;
  for (const a of Object.values(S.fleets)) { if (a.emp !== PLAYER) continue; for (const b of Object.values(S.fleets)) { if (b.emp === PLAYER || b.sys !== a.sys || !P().det[b.id] || !Sim.fleetArmed(S, b)) continue; const d = Math.hypot(a.x - b.x, a.y - b.y); const r = Math.max(Sim.fleetRanges(S, a).max, Sim.fleetRanges(S, b).max); if (d > r * 1.1 + 2e5) continue; if (d < bd) { bd = d; best = [a, b]; } } }
  if (!best) return false;
  const [a, b] = best; focusSys(a.sys); UI.battleSys = a.sys; const c = cam();
  c.x = (a.x + b.x) / 2; c.y = (a.y + b.y) / 2; c.s = Math.min(1 / 2000, Math.min(W, H) * 0.55 / Math.max(bd, 2e4));
  if (!UI.sel) select({ k: 'fleet', id: a.id });
  return Object.values(S.fleets).some(f => f.emp === PLAYER && f.sys === a.sys && Sim.fleetArmed(S, f));

}
/* ---------- loop ---------- */
let last = performance.now(), uiTick = 0, saveTick = 0;
function frame(ts) {
  const rdt = Math.min(0.1, Math.max(0, (ts - last) / 1000)); last = ts;
  if (S && !UI.paused && !S.over) {
    let sp = SPEEDS[UI.speed].v; const cs = Sim.combatState(S);
    if (cs.state === 2) sp = Math.min(sp, UI.combatSpeed);
    try { Sim.advance(S, sp * rdt, { stopOnInterrupt: true, maxSteps: 4000, budgetMs: 14, stopOnCombat: cs.state !== 2 }); } catch (err) { console.error(err); setPaused(true); toast('Simulation error: ' + err.message, 'bad'); }
    processEvents(); handleInterrupt();
    if (cs.state === 2 && !UI.wasCombat) { const armedFight = zoomToBattle(); if (UI.pauseOnBattle !== false && armedFight) { setPaused(true); toast('Battle! Check the odds in the battle panel, choose how to fight, then resume.', 'bad'); } }
    UI.wasCombat = cs.state === 2;
  } else if (S && S.interrupt) { processEvents(); handleInterrupt(); }
  draw();
  uiTick += rdt; saveTick += rdt;
  if (uiTick > 0.4 && S) { uiTick = 0; renderTop(); renderInsp(); renderPanel(); renderObj(); renderBattle(); }
  if (saveTick > 120 && S) { saveTick = 0; saveLocal(true); }
  requestAnimationFrame(frame);
}
window.addEventListener('resize', resize);
resize(); renderSpeeds(); setRail();
showTitle();
requestAnimationFrame(frame);
window.__perihelion = { get S() { return S; }, UI, Sim };
}
