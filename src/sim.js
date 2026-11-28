/* Perihelion — simulation engine (no DOM). */
(function (root) {
'use strict';

const AU = 1.496e8, DAY = 86400, YEAR = 365.25 * DAY, HOUR = 3600;
const MIN = ['metals', 'volatiles', 'crystals', 'exotics'];
const MIN_NAMES = { metals: 'Metals', volatiles: 'Volatiles', crystals: 'Crystals', exotics: 'Exotics' };
const PLAYER = 0, RIVAL = 1, SENTINEL = 2;

/* ---------- RNG ---------- */
function rnd(S) {
  let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (S, a, b) => a + (b - a) * rnd(S);
const ri = (S, a, b) => Math.floor(rr(S, a, b + 1));
const pick = (S, arr) => arr[Math.floor(rnd(S) * arr.length)];
const chance = (S, p) => rnd(S) < p;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
function shuffle(S, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(S) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const nid = S => S.nextId++;

/* ---------- Technology ---------- */
const TECHS = {
  propulsion: { name: 'Propulsion', base: 400, desc: '+30% engine thrust per level and better fuel economy.' },
  lasers: { name: 'Lasers', base: 400, desc: '+30% laser damage and range.' },
  kinetics: { name: 'Kinetics', base: 400, desc: '+30% railgun damage, +20% range.' },
  missiles: { name: 'Missiles', base: 400, desc: '+30% warhead and range, +25% speed, faster reload.' },
  pointdef: { name: 'Point Defense', base: 400, desc: 'Point defense hits incoming missiles more often.' },
  armor: { name: 'Armor', base: 400, desc: '+30% protection per armor plate.' },
  shields: { name: 'Shields', base: 600, desc: 'Level 1 unlocks shield generators; then +30% strength and regeneration.' },
  sensors: { name: 'Sensors', base: 400, desc: '+30% detection range and survey speed; better fire control vs fast targets.' },
  mining: { name: 'Mining', base: 500, desc: '+30% mineral extraction.' },
  industry: { name: 'Industry', base: 500, desc: '+30% factory output.' },
  computing: { name: 'Computing', base: 500, desc: '+30% research output.' },
  biology: { name: 'Biology', base: 400, desc: 'Faster growth, better habitability, more colonists per module.' },
  shipbuilding: { name: 'Shipbuilding', base: 400, desc: '+30% shipyard speed and +3,000 t maximum hull size.' },
  ground: { name: 'Ground Forces', base: 300, desc: '+30% troop and garrison strength.' },
};
const TECH_ORDER = Object.keys(TECHS);
const TECH_MAX = 5;
const techCost = (line, lvl) => Math.round(TECHS[line].base * Math.pow(2, lvl));
const tm = (lvl, f) => Math.pow(f || 1.3, lvl);
function blankTech(v) { const t = {}; TECH_ORDER.forEach(k => (t[k] = v || 0)); return t; }

/* ---------- Components ---------- */
const COMP = {
  engine: { name: 'Engine', mass: 50, cost: { metals: 8, volatiles: 4, exotics: 3 }, desc: 'Thrust. Speed = 3000 × thrust ÷ mass.', stat: t => ({ thrust: 250 * tm(t.propulsion), fuelUse: 1 / tm(t.propulsion, 1.15) }) },
  fuel: { name: 'Fuel Tank', mass: 20, cost: { metals: 3 }, desc: '50 fuel. Engines burn fuel while moving.', stat: () => ({ fuel: 50 }) },
  armor: { name: 'Armor Plate', mass: 25, cost: { metals: 10 }, desc: 'Absorbs damage before it reaches the hull.', stat: t => ({ armor: 20 * tm(t.armor) }) },
  shield: { name: 'Shield Generator', mass: 40, cost: { metals: 6, crystals: 6, exotics: 8 }, req: 'shields', desc: 'Absorbs damage first and regenerates.', stat: t => ({ shield: 15 * tm(t.shields), regen: 0.05 * tm(t.shields) }) },
  laser: { name: 'Laser', mass: 60, cost: { metals: 10, crystals: 12 }, weapon: 'beam', desc: 'Long-range beam. Damage falls off with range.', stat: t => ({ dmg: 8 * tm(t.lasers), range: 60000 * tm(t.lasers), reload: 10, shots: 1, acc: 0.8 }) },
  railgun: { name: 'Railgun', mass: 50, cost: { metals: 14, crystals: 4 }, weapon: 'kinetic', desc: 'Short-range volley of 3 slugs.', stat: t => ({ dmg: 4 * tm(t.kinetics), range: 30000 * tm(t.kinetics, 1.2), reload: 6, shots: 3, acc: 0.75 }) },
  launcher: { name: 'Missile Launcher', mass: 40, cost: { metals: 10, crystals: 4 }, weapon: 'missile', desc: 'Fires guided missiles from the magazines. Very long range.', stat: t => ({ dmg: 10 * tm(t.missiles), speed: 12000 * tm(t.missiles, 1.25), range: 5e6 * tm(t.missiles), reload: 30 * Math.pow(0.9, t.missiles) }) },
  magazine: { name: 'Magazine', mass: 20, cost: { metals: 4 }, desc: 'Holds 12 missiles. Rearm at your colonies.', stat: () => ({ ammo: 12 }) },
  pd: { name: 'Point Defense', mass: 25, cost: { metals: 6, crystals: 6 }, desc: 'Shoots down incoming missiles.', stat: t => ({ pdRate: 0.2, pdChance: Math.min(0.85, 0.25 * tm(t.pointdef)) }) },
  sensor: { name: 'Sensor Array', mass: 30, cost: { metals: 4, crystals: 10 }, desc: 'Detects ships. Range scales with target size.', stat: t => ({ sensor: 6 * tm(t.sensors) }) },
  survey: { name: 'Survey Suite', mass: 100, cost: { metals: 10, crystals: 20 }, desc: 'Surveys systems: reveals minerals and jump points.', stat: t => ({ survey: tm(t.sensors) }) },
  colony: { name: 'Colony Module', mass: 500, cost: { metals: 60, volatiles: 20 }, desc: 'Carries colonists to found or grow a colony.', stat: t => ({ colonists: 2 * (1 + 0.2 * t.biology) }) },
  troops: { name: 'Troop Bay', mass: 200, cost: { metals: 30 }, desc: 'Carries ground troops for invasions.', stat: t => ({ troops: 10 * tm(t.ground) }) },
};
const COMP_ORDER = ['engine', 'fuel', 'armor', 'shield', 'laser', 'railgun', 'launcher', 'magazine', 'pd', 'sensor', 'survey', 'colony', 'troops'];
const WEAPONS = ['laser', 'railgun', 'launcher'];
const MISSILE_COST = { volatiles: 1, metals: 0.5, crystals: 0.3 };

function addCost(acc, c, n) { for (const k in c) acc[k] = (acc[k] || 0) + c[k] * n; return acc; }
function zeroMin() { return { metals: 0, volatiles: 0, crystals: 0, exotics: 0 }; }

function designStats(comps, t) {
  let compMass = 0; const cost = zeroMin(); const per = {};
  for (const k of COMP_ORDER) {
    const n = comps[k] || 0; if (!n) continue;
    const c = COMP[k]; compMass += c.mass * n; addCost(cost, c.cost, n); per[k] = c.stat(t);
  }
  const n = k => comps[k] || 0;
  const mass = Math.round(compMass * 1.15) + 20;
  cost.metals += mass * 0.04; cost.volatiles += mass * 0.02;
  for (const k of MIN) cost[k] = Math.round(cost[k]);
  const thrust = n('engine') * (per.engine ? per.engine.thrust : 0);
  const speed = thrust > 0 ? 3000 * thrust / mass : 0;
  const fuelUse = n('engine') * (per.engine ? per.engine.fuelUse : 0); // per day at full burn
  const fuel = n('fuel') * 50;
  const s = {
    mass, speed, thrust, fuel, fuelUse,
    endurance: fuelUse > 0 ? fuel / fuelUse : Infinity, // days
    armor: n('armor') * (per.armor ? per.armor.armor : 0),
    shield: n('shield') * (per.shield ? per.shield.shield : 0),
    regen: n('shield') * (per.shield ? per.shield.regen : 0),
    ammo: n('magazine') * 12,
    pd: n('pd'), pdChance: per.pd ? per.pd.pdChance : 0,
    sensor: n('sensor') * (per.sensor ? per.sensor.sensor : 0),
    survey: n('survey') * (per.survey ? per.survey.survey : 0),
    colonists: n('colony') * (per.colony ? per.colony.colonists : 0),
    troops: n('troops') * (per.troops ? per.troops.troops : 0),
    structure: Math.round(mass / 10),
    bp: Math.round(mass * 0.3),
    cost, per,
    fc: 4000 * tm(t.sensors, 1.25),
    station: n('engine') === 0,
  };
  let dps = 0, maxR = 0, minR = Infinity;
  for (const w of WEAPONS) {
    if (!n(w)) continue; const p = per[w];
    if (w === 'launcher') { if (s.ammo > 0) { dps += n(w) * p.dmg / p.reload * 0.6; maxR = Math.max(maxR, p.range); minR = Math.min(minR, p.range); } }
    else { dps += n(w) * p.dmg * p.shots / p.reload * p.acc * (w === 'laser' ? 0.75 : 1); maxR = Math.max(maxR, p.range); minR = Math.min(minR, p.range); }
  }
  s.dps = dps; s.maxRange = maxR; s.minRange = minR === Infinity ? 0 : minR;
  s.armed = dps > 0;
  return s;
}

function maxHull(e) { return 6000 + 3000 * e.tech.shipbuilding; }

/* ---------- Installations ---------- */
const INST = {
  mine: { name: 'Mine', ip: 100, cost: { metals: 30, volatiles: 10 }, workers: 1, desc: 'Extracts every mineral on the body. Needs 1M workers.' },
  automine: { name: 'Automated Mine', ip: 240, cost: { metals: 80, crystals: 30, volatiles: 20 }, workers: 0, desc: 'Extracts minerals with no workers; ideal for outposts.' },
  factory: { name: 'Factory', ip: 120, cost: { metals: 40, crystals: 20, volatiles: 10 }, workers: 1, desc: '+20 industry per year. Needs 1M workers.' },
  lab: { name: 'Research Lab', ip: 200, cost: { metals: 30, crystals: 60, exotics: 5 }, workers: 1, desc: '+35 research per year. Needs 1M workers.' },
  shipyard: { name: 'Shipyard Slipway', ip: 500, cost: { metals: 300, volatiles: 50 }, workers: 3, desc: 'Each slipway builds one ship at a time. Needs 3M workers.' },
  infra: { name: 'Infrastructure', ip: 30, cost: { metals: 20 }, workers: 0, desc: 'Habitat domes: +2M population capacity on any world.' },
};
const INST_ORDER = ['mine', 'automine', 'factory', 'lab', 'shipyard', 'infra'];

/* ---------- Stars & names ---------- */
const STARS = [
  ['Alpha Centauri', 'G2V', 1.1, '#fff1d6'], ["Barnard's Star", 'M4V', 0.14, '#ff9a5a'], ['Wolf 359', 'M6V', 0.11, '#ff7a4a'],
  ['Lalande 21185', 'M2V', 0.39, '#ffae6a'], ['Sirius', 'A1V', 2.06, '#d4e2ff'], ['Luyten 726-8', 'M5V', 0.12, '#ff8a55'],
  ['Ross 154', 'M3V', 0.17, '#ffa060'], ['Epsilon Eridani', 'K2V', 0.82, '#ffd59a'], ['Lacaille 9352', 'M0V', 0.48, '#ffb878'],
  ['Ross 128', 'M4V', 0.17, '#ff9a5a'], ['Procyon', 'F5IV', 1.5, '#fff8ec'], ['61 Cygni', 'K5V', 0.7, '#ffc888'],
  ['Epsilon Indi', 'K5V', 0.76, '#ffc888'], ['Tau Ceti', 'G8V', 0.78, '#ffe8c4'], ['Groombridge 34', 'M1V', 0.38, '#ffb070'],
  ["Kapteyn's Star", 'M1V', 0.27, '#ffb070'], ['Gliese 1061', 'M5V', 0.12, '#ff8a55'], ['Wolf 1061', 'M3V', 0.29, '#ffa060'],
  ['Gliese 876', 'M4V', 0.33, '#ff9a5a'], ['Altair', 'A7V', 1.86, '#e6edff'], ['Delta Pavonis', 'G8IV', 0.99, '#ffe8c4'],
  ['82 Eridani', 'G6V', 0.85, '#ffeed2'], ['Eta Cassiopeiae', 'G0V', 0.97, '#fff1d6'], ['Gliese 570', 'K4V', 0.8, '#ffcf92'],
];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

/* ---------- Bodies ---------- */
function mkBody(S, sys, o) {
  const b = Object.assign({ id: nid(S), sys: sys.id, parent: null, hab: 0, min: {}, surveyed: {}, ruins: false, gm: 0 }, o);
  S.bodies[b.id] = b; sys.bodies.push(b.id); return b;
}
function planetPeriod(aKm, starMass) { const a = aKm / AU; return Math.sqrt(a * a * a / starMass) * YEAR; }
function moonPeriod(rKm, gm) { return 2 * Math.PI * Math.sqrt(rKm * rKm * rKm / gm); }
const GM = { earth: 398600, gas: 1.0e8, ice: 6e6, terrestrial: 3e5 };

function genMinerals(S, type, rich) {
  const m = {}; const R = rich || 1;
  const add = (k, p, a0, a1, c0, c1) => { if (chance(S, p)) m[k] = [Math.round(rr(S, a0, a1) * R), +rr(S, c0, c1).toFixed(2)]; };
  if (type === 'terrestrial') { add('metals', 0.85, 3000, 30000, 0.3, 0.9); add('crystals', 0.55, 1500, 15000, 0.2, 0.8); add('volatiles', 0.4, 2000, 15000, 0.2, 0.7); add('exotics', 0.3, 800, 8000, 0.2, 0.7); }
  else if (type === 'asteroid') { add('metals', 0.85, 1000, 10000, 0.5, 1); add('crystals', 0.5, 600, 6000, 0.4, 0.9); add('exotics', 0.3, 400, 3000, 0.4, 1); }
  else if (type === 'ice' || type === 'dwarf') { add('volatiles', 0.9, 5000, 40000, 0.4, 0.9); add('metals', 0.4, 1000, 8000, 0.2, 0.6); add('exotics', 0.15, 500, 4000, 0.2, 0.6); }
  else if (type === 'gas') { add('volatiles', 1, 50000, 200000, 0.08, 0.25); add('exotics', 0.25, 3000, 15000, 0.1, 0.3); }
  return m;
}

function genSol(S, sys) {
  const P = (name, aAU, radius, type, hab, min, extra) => mkBody(S, sys, Object.assign({ name, type, orbit: aAU * AU, period: planetPeriod(aAU * AU, 1), phase: rr(S, 0, 6.283), radius, hab, min }, extra || {}));
  const M = (parent, name, rKm, radius, type, min) => mkBody(S, sys, { name, type, parent: parent.id, orbit: rKm, period: moonPeriod(rKm, parent.gm), phase: rr(S, 0, 6.283), radius, hab: 0, min });
  P('Mercury', 0.387, 2440, 'terrestrial', 0, { metals: [20000, 0.6], crystals: [6000, 0.5] });
  P('Venus', 0.723, 6052, 'terrestrial', 0, { metals: [15000, 0.3], volatiles: [20000, 0.3] });
  const earth = P('Earth', 1.0, 6371, 'terrestrial', 1, { metals: [80000, 1], volatiles: [30000, 0.4], crystals: [30000, 0.45], exotics: [5000, 0.2] }, { gm: GM.earth });
  M(earth, 'Luna', 384400, 1737, 'terrestrial', { metals: [8000, 0.6], crystals: [3000, 0.5], volatiles: [1500, 0.3] });
  P('Mars', 1.524, 3390, 'terrestrial', 0.25, { metals: [18000, 0.6], volatiles: [6000, 0.4], crystals: [4000, 0.5] });
  P('Vesta', 2.36, 262, 'asteroid', 0, { metals: [5000, 0.9], crystals: [2000, 0.7] });
  P('Ceres', 2.77, 473, 'dwarf', 0, { volatiles: [12000, 0.7], metals: [3000, 0.5], exotics: [1200, 0.6] });
  P('Pallas', 2.77, 256, 'asteroid', 0, { metals: [4000, 0.8], exotics: [900, 0.7] });
  P('Hygiea', 3.14, 217, 'asteroid', 0, { metals: [3500, 0.8], crystals: [1500, 0.8] });
  const jup = P('Jupiter', 5.2, 69911, 'gas', 0, { volatiles: [200000, 0.25], exotics: [8000, 0.15] }, { gm: 1.267e8 });
  M(jup, 'Io', 421700, 1821, 'terrestrial', { metals: [9000, 0.5], crystals: [5000, 0.6] });
  M(jup, 'Europa', 671000, 1561, 'ice', { volatiles: [30000, 0.7] });
  M(jup, 'Ganymede', 1070400, 2634, 'ice', { volatiles: [25000, 0.6], metals: [6000, 0.4], exotics: [1500, 0.4] });
  M(jup, 'Callisto', 1882700, 2410, 'ice', { volatiles: [20000, 0.6], metals: [5000, 0.4] });
  const sat = P('Saturn', 9.58, 58232, 'gas', 0, { volatiles: [180000, 0.25] }, { gm: 3.793e7 });
  M(sat, 'Enceladus', 238000, 252, 'ice', { volatiles: [9000, 0.9] });
  M(sat, 'Titan', 1221870, 2575, 'ice', { volatiles: [40000, 0.7], crystals: [3000, 0.4] });
  const ura = P('Uranus', 19.2, 25362, 'gas', 0, { volatiles: [120000, 0.2] }, { gm: 5.794e6 });
  M(ura, 'Titania', 436000, 789, 'ice', { volatiles: [10000, 0.6], metals: [2000, 0.4] });
  const nep = P('Neptune', 30.05, 24622, 'gas', 0, { volatiles: [120000, 0.2] }, { gm: 6.837e6 });
  M(nep, 'Triton', 354800, 1353, 'ice', { volatiles: [15000, 0.6], exotics: [2500, 0.5] });
  P('Pluto', 39.5, 1188, 'dwarf', 0, { volatiles: [10000, 0.6], exotics: [1500, 0.4] });
  return earth;
}

function genSystem(S, sys, opt) {
  const M = sys.mass; const hz = Math.max(0.05, M * M); // rough habitable zone, AU
  const np = ri(S, 2, 7);
  let a = rr(S, 0.15, 0.4) * Math.max(0.4, M);
  let letter = 0, home = null;
  const homeIdx = opt.home ? Math.min(np - 1, ri(S, 1, 2)) : -1;
  for (let i = 0; i < np; i++) {
    const name = sys.name + ' ' + 'bcdefghij'[letter++];
    let type, radius, hab = 0;
    if (i === homeIdx) { type = 'terrestrial'; radius = rr(S, 5800, 7000); hab = 0.95; a = hz; }
    else if (a < hz * 0.6) { type = 'terrestrial'; radius = rr(S, 1500, 6500); }
    else if (a < hz * 1.6) { type = 'terrestrial'; radius = rr(S, 2500, 8000); if (chance(S, opt.garden ? 1 : 0.35)) hab = +rr(S, 0.2, opt.garden ? 0.8 : 0.7).toFixed(2); }
    else if (a < hz * 3) { type = chance(S, 0.5) ? 'terrestrial' : 'asteroid'; radius = type === 'asteroid' ? rr(S, 150, 600) : rr(S, 1500, 5000); }
    else { type = chance(S, 0.6) ? 'gas' : 'ice'; radius = type === 'gas' ? rr(S, 20000, 75000) : rr(S, 800, 3000); }
    const rich = opt.rich ? rr(S, 1.5, 2.5) : rr(S, 0.7, 1.4);
    const min = i === homeIdx ? { metals: [80000, 1], volatiles: [30000, 0.4], crystals: [30000, 0.45], exotics: [5000, 0.2] } : genMinerals(S, type, rich);
    const b = mkBody(S, sys, { name, type, orbit: a * AU, period: planetPeriod(a * AU, M), phase: rr(S, 0, 6.283), radius: Math.round(radius), hab, min, gm: type === 'gas' ? GM.gas * (radius / 60000) ** 3 : GM.terrestrial * (radius / 6371) ** 3 * 1.3 });
    if (i === homeIdx) home = b;
    if (type === 'gas') {
      const nm = ri(S, 1, 3);
      for (let k = 0; k < nm; k++) {
        const r = (k + 1) * rr(S, 3e5, 7e5); const mt = chance(S, 0.7) ? 'ice' : 'terrestrial';
        mkBody(S, sys, { name: name + ' ' + ROMAN[k], type: mt, parent: b.id, orbit: r, period: moonPeriod(r, b.gm), phase: rr(S, 0, 6.283), radius: Math.round(rr(S, 400, 2600)), hab: 0, min: genMinerals(S, mt, rich) });
      }
    }
    a *= rr(S, 1.5, 2.1);
  }
  const na = ri(S, 0, 3);
  for (let k = 0; k < na; k++) {
    const aa = hz * rr(S, 2, 3.5);
    mkBody(S, sys, { name: sys.name + ' ' + (opt.short || 'A') + '-' + (101 + k * 37 + ri(S, 0, 30)), type: 'asteroid', orbit: aa * AU, period: planetPeriod(aa * AU, M), phase: rr(S, 0, 6.283), radius: Math.round(rr(S, 60, 400)), hab: 0, min: genMinerals(S, 'asteroid', opt.rich ? 2 : 1.2) });
  }
  return home;
}

/* ---------- Galaxy ---------- */
function mkSystem(S, name, spec, mass, color, gx, gy) {
  const s = { id: nid(S), name, spec, mass, color, gx, gy, bodies: [], jps: [] };
  S.systems[s.id] = s; return s;
}
function connect(S, a, b) {
  const ang = rr(S, 0, 6.283); const r1 = rr(S, 3, 11) * AU * Math.sqrt(Math.max(0.3, a.mass));
  const ang2 = rr(S, 0, 6.283); const r2 = rr(S, 3, 11) * AU * Math.sqrt(Math.max(0.3, b.mass));
  const j1 = { id: nid(S), sys: a.id, x: Math.cos(ang) * r1, y: Math.sin(ang) * r1, dest: 0 };
  const j2 = { id: nid(S), sys: b.id, x: Math.cos(ang2) * r2, y: Math.sin(ang2) * r2, dest: j1.id };
  j1.dest = j2.id; S.jps[j1.id] = j1; S.jps[j2.id] = j2; a.jps.push(j1.id); b.jps.push(j2.id);
}
function linked(S, a, b) { return a.jps.some(j => S.jps[S.jps[j].dest].sys === b.id); }

function sysGraphDist(S, from) {
  const d = { [from]: 0 }; const q = [from];
  while (q.length) { const s = q.shift(); for (const j of S.systems[s].jps) { const t = S.jps[S.jps[j].dest].sys; if (d[t] === undefined) { d[t] = d[s] + 1; q.push(t); } } }
  return d;
}

/* ---------- Empires ---------- */
function mkEmpire(S, id, o) {
  const e = Object.assign({
    id, name: 'Empire', color: '#fff', isPlayer: false, monster: false,
    tech: blankTech(0), rprog: {}, research: [], rpBank: 0,
    stock: zeroMin(), queue: [], shipQueue: [], designs: [], rates: null,
    known: {}, jpKnown: {}, jpExplored: {}, det: {}, contacts: {}, knownCol: {},
    stats: { built: 0, lost: 0, killed: 0 }, classCount: {}, prodMul: 1, idleIP: 0,
  }, o);
  S.empires[id] = e; return e;
}

function mkDesign(S, e, name, role, comps) {
  const d = { id: nid(S), emp: e.id, name, role, comps: Object.assign({}, comps), tech: Object.assign({}, e.tech), obsolete: false };
  d.stats = designStats(d.comps, d.tech);
  S.designs[d.id] = d; e.designs.push(d.id); return d;
}

const TEMPLATES = {
  surveyor: { engine: 2, fuel: 5, survey: 1, sensor: 1, armor: 2 },
  colonizer: { engine: 4, fuel: 4, colony: 2, armor: 2 },
  frigate: { engine: 4, fuel: 3, laser: 3, armor: 8, sensor: 1, pd: 1 },
  missile: { engine: 6, fuel: 4, launcher: 4, magazine: 4, armor: 8, sensor: 2, pd: 2 },
  cruiser: { engine: 10, fuel: 6, laser: 4, railgun: 4, launcher: 2, magazine: 3, armor: 24, shield: 3, pd: 3, sensor: 2 },
  station: { laser: 6, launcher: 4, magazine: 8, pd: 4, armor: 30, shield: 4, sensor: 2 },
  dropship: { engine: 4, fuel: 3, troops: 3, armor: 6 },
};
function templateComps(e, role) {
  const base = Object.assign({}, TEMPLATES[role]);
  if (!e.tech.shields) delete base.shield;
  const k = 1 + 0.35 * e.tech.shipbuilding;
  if (['frigate', 'missile', 'cruiser', 'station'].includes(role)) for (const c in base) if (c !== 'sensor') base[c] = Math.max(1, Math.round(base[c] * k));
  // keep under hull limit
  let st = designStats(base, e.tech);
  while (st.mass > maxHull(e)) { for (const c in base) if (base[c] > 1) base[c] = Math.max(1, Math.floor(base[c] * 0.9)); st = designStats(base, e.tech); }
  return base;
}

/* ---------- Ships & fleets ---------- */
function mkFleet(S, e, name, sys, x, y, o) {
  const f = Object.assign({ id: nid(S), emp: e.id, name, sys, x, y, orders: [], stance: 'engage', auto: true, orbit: null, ships: [], moving: false, home: null }, o || {});
  S.fleets[f.id] = f; return f;
}
function mkShip(S, e, d, f) {
  e.classCount[d.id] = (e.classCount[d.id] || 0) + 1;
  const st = d.stats;
  const sh = {
    id: nid(S), d: d.id, emp: e.id, fleet: f.id, name: d.name + ' ' + String(e.classCount[d.id]).padStart(2, '0'),
    structure: st.structure, armor: st.armor, shield: st.shield, fuel: st.fuel, ammo: st.ammo, troops: st.troops,
    lost: {}, cd: {}, pdCharge: 0, kills: 0, built: S.time,
  };
  for (const w of WEAPONS) if (d.comps[w]) sh.cd[w] = new Array(d.comps[w]).fill(0).map(() => rnd(S) * 3);
  S.ships[sh.id] = sh; f.ships.push(sh.id); return sh;
}
const D = (S, sh) => S.designs[sh.d];
const alive = (S, sh, c) => Math.max(0, (D(S, sh).comps[c] || 0) - (sh.lost[c] || 0));
function shipSpeed(S, sh) {
  const d = D(S, sh); const st = d.stats; if (st.station) return 0;
  let sp = st.speed * (st.thrust > 0 ? alive(S, sh, 'engine') / d.comps.engine : 0);
  if (sh.fuel <= 0 && !S.empires[sh.emp].monster) sp = Math.min(sp, 60);
  return sp;
}
function shipSensor(S, sh) { const d = D(S, sh); return 0.5 + alive(S, sh, 'sensor') * (d.stats.per.sensor ? d.stats.per.sensor.sensor : 0); }
function fleetSpeed(S, f) { let m = Infinity; for (const id of f.ships) m = Math.min(m, shipSpeed(S, S.ships[id])); return m === Infinity ? 0 : m; }
function isStationFleet(S, f) { return f.ships.length > 0 && f.ships.every(id => D(S, S.ships[id]).stats.station); }
function fleetMass(S, f) { let m = 0; for (const id of f.ships) m = Math.max(m, D(S, S.ships[id]).stats.mass); return m; }
function fleetArmed(S, f) { return f.ships.some(id => shipArmed(S, S.ships[id])); }
function shipArmed(S, sh) {
  const d = D(S, sh);
  return alive(S, sh, 'laser') > 0 || alive(S, sh, 'railgun') > 0 || (alive(S, sh, 'launcher') > 0 && sh.ammo > 0);
}
function fleetRanges(S, f) {
  let mn = Infinity, mx = 0;
  for (const id of f.ships) {
    const sh = S.ships[id]; const p = D(S, sh).stats.per;
    for (const w of WEAPONS) {
      if (!alive(S, sh, w)) continue; if (w === 'launcher' && sh.ammo <= 0) continue;
      mn = Math.min(mn, p[w].range); mx = Math.max(mx, p[w].range);
    }
  }
  return { min: mn === Infinity ? 0 : mn, max: mx };
}
function fleetStrength(S, f) {
  let s = 0;
  for (const id of f.ships) {
    const sh = S.ships[id]; const st = D(S, sh).stats;
    if (!shipArmed(S, sh)) continue;
    const frac = (sh.structure + sh.armor + sh.shield) / (st.structure + st.armor + st.shield || 1);
    s += Math.sqrt(st.dps * (st.structure + st.armor + st.shield)) * frac;
  }
  return s;
}
function fleetTroops(S, f) { let t = 0; for (const id of f.ships) { const sh = S.ships[id]; if (alive(S, sh, 'troops')) t += sh.troops * alive(S, sh, 'troops') / D(S, sh).comps.troops; } return t; }

/* ---------- Positions ---------- */
function bodyPos(S, b) {
  if (!S._pc || S._pc.t !== S.time) S._pc = { t: S.time, m: {} };
  let p = S._pc.m[b.id]; if (p) return p;
  const a = b.phase + 2 * Math.PI * (S.time / b.period);
  let x = Math.cos(a) * b.orbit, y = Math.sin(a) * b.orbit;
  if (b.parent != null) { const pp = bodyPos(S, S.bodies[b.parent]); x += pp[0]; y += pp[1]; }
  p = [x, y]; S._pc.m[b.id] = p; return p;
}
function colonyAt(S, bodyId) { for (const id in S.colonies) if (S.colonies[id].body === bodyId) return S.colonies[id]; return null; }

/* ---------- Events ---------- */
function ev(S, emp, type, msg, o) {
  const e = Object.assign({ t: S.time, emp, type, msg, seq: (S.seq = (S.seq || 0) + 1) }, o || {});
  S.log.push(e); if (S.log.length > 400) S.log.splice(0, S.log.length - 400);
  if (emp === PLAYER && o && o.interrupt) S.interrupt = S.interrupt || e;
  return e;
}

/* ---------- New game ---------- */
function newGame(opts) {
  opts = opts || {};
  const S = {
    v: 1, seed: opts.seed || (Date.now() % 1e9), rng: 0, time: 0, day: 0, nextId: 1,
    systems: {}, bodies: {}, jps: {}, empires: [], colonies: {}, fleets: {}, ships: {}, designs: {}, missiles: {},
    log: [], fx: [], over: null, interrupt: null, settings: { difficulty: opts.difficulty || 'normal' },
  };
  S.rng = S.seed | 0;
  const N = opts.systems || 16;
  // layout
  const pts = [{ x: 6, y: 30 }];
  let guard = 0;
  while (pts.length < N && guard++ < 5000) {
    const p = { x: rr(S, 2, 98), y: rr(S, 4, 56) };
    if (pts.every(q => dist(p.x, p.y, q.x, q.y) > 13)) pts.push(p);
  }
  const names = shuffle(S, STARS.slice());
  const sol = mkSystem(S, 'Sol', 'G2V', 1, '#fff1d6', pts[0].x, pts[0].y);
  const sys = [sol];
  for (let i = 1; i < pts.length; i++) { const st = names[i - 1]; sys.push(mkSystem(S, st[0], st[1], st[2], st[3], pts[i].x, pts[i].y)); }
  // lanes: two nearest neighbours, then join components
  const deg = s => s.jps.length;
  for (const a of sys) {
    const near = sys.filter(b => b !== a).sort((p, q) => dist(a.gx, a.gy, p.gx, p.gy) - dist(a.gx, a.gy, q.gx, q.gy));
    let k = 0;
    for (const b of near) { if (k >= 2) break; if (linked(S, a, b)) { k++; continue; } if (deg(b) >= 4 || deg(a) >= 4) continue; connect(S, a, b); k++; }
  }
  for (;;) {
    const d = sysGraphDist(S, sol.id); const inC = sys.filter(s => d[s.id] !== undefined), out = sys.filter(s => d[s.id] === undefined);
    if (!out.length) break;
    let best = null, bd = Infinity;
    for (const a of inC) for (const b of out) { const dd = dist(a.gx, a.gy, b.gx, b.gy); if (dd < bd) { bd = dd; best = [a, b]; } }
    connect(S, best[0], best[1]);
  }
  const gd = sysGraphDist(S, sol.id);
  const maxD = Math.max(...Object.values(gd));
  const rivalCands = sys.filter(s => gd[s.id] >= Math.min(maxD, 5) && s.mass > 0.3);
  const rivalSys = rivalCands.length ? pick(S, rivalCands) : sys.filter(s => gd[s.id] === maxD)[0];
  const neighbours = sys.filter(s => gd[s.id] === 1);
  const gardenSys = neighbours.length ? pick(S, neighbours) : null;
  const rd = sysGraphDist(S, rivalSys.id);
  const ruinCands = shuffle(S, sys.filter(s => s !== sol && s !== rivalSys && s !== gardenSys && gd[s.id] >= 2 && rd[s.id] >= 2));
  const ruinSys = ruinCands.slice(0, 3);
  // bodies
  const earth = genSol(S, sol);
  let rivalHome = null;
  for (const s of sys) {
    if (s === sol) continue;
    const h = genSystem(S, s, { home: s === rivalSys, garden: s === gardenSys, rich: ruinSys.includes(s), short: s.name.split(' ')[0].slice(0, 2).toUpperCase() });
    if (s === rivalSys) rivalHome = h;
  }
  // empires
  const diff = { easy: 0.75, normal: 1, hard: 1.35 }[S.settings.difficulty] || 1;
  const P = mkEmpire(S, PLAYER, { name: opts.playerName || 'Terran Commonwealth', color: '#5fd4ff', isPlayer: true });
  const R = mkEmpire(S, RIVAL, { name: opts.rivalName || 'Vashti Hegemony', color: '#ff5c7a', prodMul: diff, ai: { think: 0 } });
  const X = mkEmpire(S, SENTINEL, { name: 'Precursor Sentinels', color: '#c9a2ff', monster: true, tech: blankTech(2) });
  // homeworlds
  for (const [e, body, sysObj] of [[P, earth, sol], [R, rivalHome, rivalSys]]) {
    e.known[sysObj.id] = { surveyed: true, progress: 1 };
    for (const j of sysObj.jps) e.jpKnown[j] = true;
    for (const bid of sysObj.bodies) S.bodies[bid].surveyed[e.id] = true;
    e.home = body.id; e.homeSys = sysObj.id;
    e.stock = { metals: 5000, volatiles: 2500, crystals: 2500, exotics: 1000 };
    const c = mkColony(S, e, body, 800);
    Object.assign(c.inst, { mine: 70, factory: 100, lab: 20, shipyard: 3, automine: 0, infra: 0 });
    c.isHome = true;
    if (e === P) {
      e.dn = { surveyor: 'Pathfinder', colonizer: 'Ark', frigate: 'Sparrow', missile: 'Javelin', cruiser: 'Bulwark', station: 'Aegis', dropship: 'Lander' };
    } else {
      e.dn = { surveyor: 'Seeker', colonizer: 'Seedship', frigate: 'Talon', missile: 'Lance', cruiser: 'Monolith', station: 'Citadel', dropship: 'Spear' };
    }
    const des = {};
    for (const role of Object.keys(TEMPLATES)) des[role] = mkDesign(S, e, e.dn[role], role, templateComps(e, role));
    e.roleDesign = {}; for (const r in des) e.roleDesign[r] = des[r].id;
    const [bx, by] = bodyPos(S, body);
    const sv1 = mkFleet(S, e, 'Survey Group 1', sysObj.id, bx, by, { orbit: body.id, stance: 'evade', auto: false, autoSurvey: e === P }); mkShip(S, e, des.surveyor, sv1);
    const sv2 = mkFleet(S, e, 'Survey Group 2', sysObj.id, bx, by, { orbit: body.id, stance: 'evade', auto: false, autoSurvey: e === P }); mkShip(S, e, des.surveyor, sv2);
    const col = mkFleet(S, e, 'Colony Group', sysObj.id, bx, by, { orbit: body.id, stance: 'evade', auto: false }); mkShip(S, e, des.colonizer, col);
    const hf = mkFleet(S, e, 'Home Fleet', sysObj.id, bx, by, { orbit: body.id });
    for (let i = 0; i < 4; i++) mkShip(S, e, des.frigate, hf);
    for (let i = 0; i < 2; i++) mkShip(S, e, des.missile, hf);
    const st = mkFleet(S, e, body.name + ' Defense', sysObj.id, bx, by, { orbit: body.id, stance: 'hold' });
    mkShip(S, e, des.station, st); mkShip(S, e, des.station, st);
  }
  // sentinels at ruins
  for (const s of ruinSys) {
    const cand = s.bodies.map(b => S.bodies[b]).filter(b => b.type !== 'gas' && b.parent == null);
    const rb = cand.length ? pick(S, cand) : S.bodies[s.bodies[0]];
    if (!rb) continue;
    rb.ruins = true; rb.ruinsTaken = false;
    const dW = mkDesign(S, X, 'Sentinel', 'cruiser', { engine: 4, laser: 4, railgun: 4, launcher: 2, magazine: 4, armor: 30, shield: 3, pd: 3, sensor: 3 });
    const [x, y] = bodyPos(S, rb);
    const f = mkFleet(S, X, 'Sentinel Swarm', s.id, x, y, { orbit: rb.id, home: rb.id });
    const n = ri(S, 2, 3); for (let i = 0; i < n; i++) mkShip(S, X, dW, f);
  }
  S.ids = { sol: sol.id, rivalSys: rivalSys.id };
  computeRates(S);
  updateDetection(S);
  ev(S, PLAYER, 'info', 'January 1, 2100. The Commonwealth looks to the stars. Survey Sol\'s jump points and find a world for the Ark.', {});
  return S;
}

function mkColony(S, e, body, pop) {
  const c = { id: nid(S), emp: e.id, body: body.id, sys: body.sys, name: body.name, pop: pop || 0, inst: { mine: 0, automine: 0, factory: 0, lab: 0, shipyard: 0, infra: 0 }, founded: S.time, isHome: false, gdmg: 0 };
  S.colonies[c.id] = c;
  body.surveyed[e.id] = true;
  return c;
}

/* ---------- Economy ---------- */
function habCap(S, b, e) {
  if (b.type === 'gas') return 0;
  let h = b.hab; if (h > 0) h = Math.min(1, h + 0.05 * e.tech.biology);
  return 1000 * h * Math.pow(b.radius / 6371, 2);
}
function colonyCap(S, c) { const e = S.empires[c.emp]; return habCap(S, S.bodies[c.body], e) + c.inst.infra * 2 * (1 + 0.1 * e.tech.biology); }
function colonyReq(c) { return c.inst.mine + c.inst.factory + c.inst.lab + c.inst.shipyard * 3; }
function colonyEff(c) { const r = colonyReq(c); return r <= 0 ? 1 : Math.min(1, (c.pop * 0.5) / r); }
function garrison(S, c) { const e = S.empires[c.emp]; return Math.max(0, (5 + c.pop * 0.05 + (c.isHome ? 60 : 0)) * tm(e.tech.ground) - c.gdmg); }
function colonyOutput(S, c) {
  const e = S.empires[c.emp]; const b = S.bodies[c.body]; const eff = colonyEff(c); const pm = e.prodMul || 1;
  const o = { ip: (c.inst.factory * 20 * eff * tm(e.tech.industry) + c.pop * 0.4) * pm, rp: c.inst.lab * 35 * eff * tm(e.tech.computing) * pm, bp: c.inst.shipyard ? 1200 * tm(e.tech.shipbuilding) * eff * pm : 0, mine: zeroMin(), eff };
  const mines = (c.inst.mine * eff + c.inst.automine) * 20 * tm(e.tech.mining) * pm;
  for (const k of MIN) if (b.min[k] && b.min[k][0] > 0) o.mine[k] = mines * b.min[k][1];
  return o;
}
function computeRates(S) {
  for (const e of S.empires) {
    if (e.monster) continue;
    const r = { ip: 0, rp: 0, mine: zeroMin(), pop: 0, cols: 0 };
    for (const id in S.colonies) {
      const c = S.colonies[id]; if (c.emp !== e.id) continue;
      const o = colonyOutput(S, c); r.ip += o.ip; r.rp += o.rp; r.pop += c.pop; r.cols++;
      for (const k of MIN) r.mine[k] += o.mine[k];
    }
    e.rates = r;
  }
}
function canAfford(e, cost, n) { n = n || 1; for (const k in cost) if ((e.stock[k] || 0) < cost[k] * n) return false; return true; }
function pay(e, cost, n) { n = n || 1; for (const k in cost) e.stock[k] -= cost[k] * n; }

function autoBuild(S, e) {
  const cols = Object.values(S.colonies).filter(c => c.emp === e.id);
  for (const c of cols.sort((a, b) => b.pop - a.pop)) {
    const queued = e.queue.filter(it => it.col === c.id && it.kind === 'inst' && INST[it.inst].workers).reduce((s, it) => s + it.qty * INST[it.inst].workers, 0);
    const spare = c.pop * 0.5 - colonyReq(c) - queued;
    const b = S.bodies[c.body]; const hasMin = MIN.some(k => b.min[k] && b.min[k][0] > 500);
    let inst = null, qty = 1;
    if (spare >= 5) {
      const f = c.inst.factory, m = c.inst.mine, l = c.inst.lab;
      inst = (hasMin && m < f * 0.6) ? 'mine' : l < f * 0.3 ? 'lab' : 'factory'; qty = Math.min(5, Math.floor(spare));
    } else if (hasMin && !c.isHome && c.inst.automine < 15) inst = 'automine';
    else if (c.pop > 0 && c.pop >= colonyCap(S, c) * 0.9 && habCap(S, b, e) < 50) { inst = 'infra'; qty = 5; }
    if (inst && canAfford(e, INST[inst].cost)) { e.queue.push({ id: nid(S), kind: 'inst', inst, col: c.id, qty, progress: 0, auto: true }); return true; }
  }
  return false;
}
function cheapestResearch(e) {
  let best = null, bc = Infinity;
  for (const l of TECH_ORDER) { if (e.tech[l] >= TECH_MAX) continue; const c = techCost(l, e.tech[l]); if (c < bc) { bc = c; best = l; } }
  return best;
}
function dailyEconomy(S, e) {
  const days = 1 / 365.25;
  // mining + population
  for (const id in S.colonies) {
    const c = S.colonies[id]; if (c.emp !== e.id) continue;
    const b = S.bodies[c.body]; const o = colonyOutput(S, c);
    for (const k of MIN) { if (!o.mine[k]) continue; const amt = Math.min(b.min[k][0], o.mine[k] * days); b.min[k][0] -= amt; e.stock[k] += amt; }
    const cap = colonyCap(S, c);
    if (c.pop > 0 || cap > 0) {
      const g = (c.isHome ? 0.03 : 0.05) * (1 + 0.15 * e.tech.biology);
      if (cap > 0 && c.pop < cap) c.pop += c.pop * g * (1 - c.pop / cap) * days;
      else if (c.pop > cap) c.pop -= (c.pop - cap) * 0.1 * days;
      if (c.pop < 0.01) c.pop = 0;
    }
    if (c.gdmg > 0) c.gdmg = Math.max(0, c.gdmg - c.gdmg * 0.05 - 0.1);
  }
  // civilian migration: crowded worlds send settlers to colonies with room
  if (S.day % 30 === 0) {
    const cols = Object.values(S.colonies).filter(c => c.emp === e.id);
    let pool = 0;
    for (const c of cols) { const cap = colonyCap(S, c); if (c.isHome && c.pop > 50) { const m = c.pop * 0.0006; c.pop -= m; pool += m; } else if (c.pop > cap * 0.95 && cap > 0) { const m = (c.pop - cap * 0.95) * 0.5; c.pop -= m; pool += m; } }
    const dest = cols.filter(c => !c.isHome && colonyCap(S, c) - c.pop > 0.5);
    const room = dest.reduce((s, c) => s + (colonyCap(S, c) - c.pop), 0);
    if (room > 0) for (const c of dest) c.pop += Math.min(colonyCap(S, c) - c.pop, pool * (colonyCap(S, c) - c.pop) / room);
    else { const h = cols.find(c => c.isHome); if (h) h.pop += pool; }
  }
  // research
  if (e.isPlayer && !e.research.length && e.autoResearch !== false) {
    const l = cheapestResearch(e);
    if (l) { e.research.push(l); ev(S, e.id, 'research', 'Research queue was empty, so scientists started ' + TECHS[l].name + ' ' + (e.tech[l] + 1) + '. Change it in Research.', {}); }
  }
  let rp = e.rates.rp * days + e.rpBank; e.rpBank = 0;
  while (rp > 0 && e.research.length) {
    const line = e.research[0];
    if (e.tech[line] >= TECH_MAX) { e.research.shift(); continue; }
    const cost = techCost(line, e.tech[line]); const prog = e.rprog[line] || 0;
    const use = Math.min(rp, cost - prog); e.rprog[line] = prog + use; rp -= use;
    if (e.rprog[line] >= cost - 1e-6) {
      e.tech[line]++; e.rprog[line] = 0; e.research.shift();
      ev(S, e.id, 'research', TECHS[line].name + ' ' + e.tech[line] + ' researched.' + (e.isPlayer ? ' New designs will use it.' : ''), {});
    }
  }
  if (rp > 0) e.rpBank = Math.min(rp, e.rates.rp * 2 + 500);
  // industry queue
  if (e.isPlayer && e.autoBuild !== false && !e.queue.length) autoBuild(S, e);
  let ip = e.rates.ip * days; let stalled = false;
  for (const it of e.queue) {
    if (ip <= 0) break;
    const c = S.colonies[it.col]; if (!c || c.emp !== e.id) { it.qty = 0; continue; }
    let def;
    if (it.kind === 'inst') def = { ip: INST[it.inst].ip, cost: INST[it.inst].cost };
    else { const d = S.designs[it.design]; def = { ip: d.stats.bp, cost: d.stats.cost }; }
    while (ip > 0 && it.qty > 0) {
      if (!it.started) { if (!canAfford(e, def.cost)) { it.stalled = true; stalled = true; break; } pay(e, def.cost); it.started = true; it.stalled = false; }
      const use = Math.min(ip, def.ip - it.progress); it.progress += use; ip -= use;
      if (it.progress >= def.ip - 1e-6) {
        it.progress = 0; it.started = false; it.qty--;
        if (it.kind === 'inst') { c.inst[it.inst]++; if (it.inst === 'shipyard') ev(S, e.id, 'build', 'New slipway completed at ' + c.name + '.', {}); }
        else spawnStation(S, e, S.designs[it.design], c);
        if (it.qty === 0) ev(S, e.id, 'build', (it.kind === 'inst' ? INST[it.inst].name : S.designs[it.design].name) + ' construction finished at ' + c.name + '.', { minor: true });
      }
    }
  }
  e.queue = e.queue.filter(it => it.qty > 0);
  e.idleIP = ip > 0.01 ? ip * 365.25 : 0;
  e.stalledBuild = stalled;
  // shipyards
  for (const id in S.colonies) {
    const c = S.colonies[id]; if (c.emp !== e.id || !c.inst.shipyard) continue;
    const rate = colonyOutput(S, c).bp * days; let slots = c.inst.shipyard;
    for (const it of e.shipQueue) {
      if (slots <= 0) break; if (it.col !== c.id) continue;
      const d = S.designs[it.design]; if (!d) { it.done = true; continue; }
      if (d.stats.mass > maxHull(e)) { it.stalled = 'hull'; continue; }
      if (!it.started) { if (!canAfford(e, d.stats.cost)) { it.stalled = 'minerals'; continue; } pay(e, d.stats.cost); it.started = true; it.stalled = false; }
      slots--; it.progress += rate;
      if (it.progress >= d.stats.bp) { it.done = true; spawnShip(S, e, d, c); }
    }
  }
  e.shipQueue = e.shipQueue.filter(it => !it.done);
}

function spawnStation(S, e, d, c) {
  const b = S.bodies[c.body]; const [x, y] = bodyPos(S, b);
  let f = Object.values(S.fleets).find(f => f.emp === e.id && f.orbit === b.id && isStationFleet(S, f));
  if (!f) f = mkFleet(S, e, c.name + ' Defense', b.sys, x, y, { orbit: b.id, stance: 'hold' });
  mkShip(S, e, d, f); e.stats.built++;
}
function spawnShip(S, e, d, c) {
  const b = S.bodies[c.body]; const [x, y] = bodyPos(S, b);
  const grp = d.stats.armed ? 'war' : d.role;
  let f = Object.values(S.fleets).find(f => f.emp === e.id && f.orbit === b.id && f.newcon === grp && !f.orders.length);
  const label = { war: 'Warships', surveyor: 'Survey', colonizer: 'Colony', dropship: 'Troops' }[grp] || 'Auxiliary';
  if (!f) f = mkFleet(S, e, 'New ' + label + ' (' + c.name + ')', b.sys, x, y, { orbit: b.id, newcon: grp, stance: d.stats.armed ? 'engage' : 'evade', auto: d.stats.armed });
  const sh = mkShip(S, e, d, f); e.stats.built++;
  ev(S, e.id, 'build', sh.name + ' (' + d.name + ', ' + Math.round(d.stats.mass) + ' t) launched at ' + c.name + '.', { sys: b.sys, fleet: f.id });
  return sh;
}

/* ---------- Maintenance: refuel, rearm, repair ---------- */
function dailyMaintenance(S, e) {
  for (const fid in S.fleets) {
    const f = S.fleets[fid]; if (f.emp !== e.id) continue;
    let col = null;
    for (const cid in S.colonies) {
      const c = S.colonies[cid]; if (c.emp !== e.id || c.sys !== f.sys) continue;
      const [x, y] = bodyPos(S, S.bodies[c.body]); if (dist(x, y, f.x, f.y) < 3e5) { col = c; break; }
    }
    if (!col) continue;
    for (const id of f.ships) {
      const sh = S.ships[id]; const d = D(S, sh); const st = d.stats;
      if (sh.fuel < st.fuel) { const need = st.fuel - sh.fuel; const v = Math.min(need * 0.1, e.stock.volatiles); e.stock.volatiles -= v; sh.fuel += v * 10; }
      if (sh.ammo < st.ammo && alive(S, sh, 'magazine')) { const n = Math.min(st.ammo - sh.ammo, 12); let k = 0; while (k < n && canAfford(e, MISSILE_COST)) { pay(e, MISSILE_COST); k++; } sh.ammo += k; }
      if (st.troops && sh.troops < st.troops && col.pop > 10) sh.troops = st.troops;
      if (col.inst.shipyard > 0) {
        const lostKeys = Object.keys(sh.lost).filter(k => sh.lost[k] > 0);
        if (lostKeys.length) { const k = lostKeys[0]; if (canAfford(e, COMP[k].cost, 0.5)) { pay(e, COMP[k].cost, 0.5); sh.lost[k]--; } }
        if (sh.structure < st.structure) { sh.structure = Math.min(st.structure, sh.structure + st.structure * 0.1); e.stock.metals -= st.mass * 0.005; }
        if (sh.armor < st.armor) { sh.armor = Math.min(st.armor, sh.armor + st.armor * 0.15); e.stock.metals -= st.mass * 0.005; }
      }
    }
  }
}

/* ---------- Detection ---------- */
function sensorSources(S, e, sysId) {
  const src = [];
  for (const fid in S.fleets) {
    const f = S.fleets[fid]; if (f.emp !== e.id || f.sys !== sysId) continue;
    let s = 0; for (const id of f.ships) s = Math.max(s, shipSensor(S, S.ships[id]));
    src.push([f.x, f.y, s]);
  }
  for (const cid in S.colonies) {
    const c = S.colonies[cid]; if (c.emp !== e.id || c.sys !== sysId) continue;
    const [x, y] = bodyPos(S, S.bodies[c.body]); src.push([x, y, (c.pop > 1 ? 12 : 4) * tm(e.tech.sensors)]);
  }
  return src;
}
function updateDetection(S) {
  const bySys = {};
  for (const fid in S.fleets) { const f = S.fleets[fid]; (bySys[f.sys] = bySys[f.sys] || []).push(f); }
  for (const e of S.empires) {
    const prev = e.det; const det = {};
    const presence = {};
    for (const fid in S.fleets) if (S.fleets[fid].emp === e.id) presence[S.fleets[fid].sys] = 1;
    for (const cid in S.colonies) if (S.colonies[cid].emp === e.id) presence[S.colonies[cid].sys] = 1;
    for (const sys in presence) {
      const fl = bySys[sys]; if (!fl) continue;
      const enemies = fl.filter(f => f.emp !== e.id); if (!enemies.length) continue;
      const src = sensorSources(S, e, +sys);
      for (const f of enemies) {
        const k = Math.sqrt(Math.max(50, fleetMass(S, f)) / 1000) * 1e6;
        if (src.some(s => dist(s[0], s[1], f.x, f.y) <= s[2] * k)) {
          det[f.id] = 1; const seenRecently = e.contacts[f.id] && S.time - e.contacts[f.id].t < 2 * DAY;
          e.contacts[f.id] = { x: f.x, y: f.y, t: S.time, sys: f.sys, n: f.ships.length, emp: f.emp, mass: fleetMass(S, f), str: fleetStrength(S, f), station: isStationFleet(S, f) };
          if (!prev[f.id] && !seenRecently) {
            const sysName = S.systems[f.sys].name;
            const armed = fleetArmed(S, f);
            ev(S, e.id, 'contact', 'Contact: ' + f.ships.length + ' ' + S.empires[f.emp].name + ' ship' + (f.ships.length > 1 ? 's' : '') + (armed ? '' : ' (unarmed)') + ' detected in ' + sysName + '.', { sys: f.sys, fleet: f.id, interrupt: armed || isStationFleet(S, f) });
            if (e.ai && S.empires[f.emp].monster) e.ai.avoid = Object.assign(e.ai.avoid || {}, { [f.sys]: 1 });
          }
        }
      }
      for (const cid in S.colonies) { const c = S.colonies[cid]; if (c.sys === +sys && c.emp !== e.id && !e.knownCol[c.id]) { e.knownCol[c.id] = 1; ev(S, e.id, 'contact', 'Discovered ' + S.empires[c.emp].name + ' colony on ' + c.name + '.', { sys: c.sys, interrupt: e.isPlayer }); } }
    }
    e.det = det;
    for (const id in e.contacts) if (!S.fleets[id] || S.time - e.contacts[id].t > 180 * DAY) delete e.contacts[id];
  }
}
const detected = (S, e, f) => !!S.empires[e].det[f.id];

/* ---------- Orders & paths ---------- */
function findPath(S, e, fromSys, toSys) {
  if (fromSys === toSys) return [];
  const prev = {}; const q = [fromSys]; prev[fromSys] = null;
  while (q.length) {
    const s = q.shift();
    for (const j of S.systems[s].jps) {
      if (!e.jpExplored[j]) continue;
      const t = S.jps[S.jps[j].dest].sys;
      if (prev[t] !== undefined) continue; prev[t] = j; if (t === toSys) { q.length = 0; break; } q.push(t);
    }
  }
  if (prev[toSys] === undefined) return null;
  const path = []; let s = toSys;
  while (s !== fromSys) { const j = prev[s]; path.unshift(j); s = S.jps[j].sys; }
  return path;
}
function orderGoto(S, f, toSys, final, append) {
  const e = S.empires[f.emp];
  const startSys = append && f.orders.length ? orderEndSys(S, f) : f.sys;
  const path = findPath(S, e, startSys, toSys); if (!path) return false;
  const o = path.map(j => ({ type: 'jump', jp: j }));
  if (final) o.push(final);
  if (append) f.orders.push(...o); else f.orders = o;
  return true;
}
function orderEndSys(S, f) { let s = f.sys; for (const o of f.orders) if (o.type === 'jump') s = S.jps[S.jps[o.jp].dest].sys; return s; }
function orderTarget(S, f, o) {
  switch (o.type) {
    case 'move': return [o.x, o.y];
    case 'body': case 'colonize': case 'invade': { const b = S.bodies[o.body]; return b && b.sys === f.sys ? bodyPos(S, b) : null; }
    case 'jump': { const j = S.jps[o.jp]; return j.sys === f.sys ? [j.x, j.y] : null; }
    case 'attack': { const t = S.fleets[o.fleet]; if (!t || t.sys !== f.sys) return null; if (detected(S, f.emp, t)) return [t.x, t.y]; const c = S.empires[f.emp].contacts[t.id]; return c ? [c.x, c.y] : null; }
    case 'follow': { const t = S.fleets[o.fleet]; return t && t.sys === f.sys ? [t.x, t.y] : null; }
  }
  return null;
}
function orderLabel(S, o) {
  switch (o.type) {
    case 'move': return 'Move to point';
    case 'body': return 'Move to ' + S.bodies[o.body].name;
    case 'colonize': return 'Colonize ' + S.bodies[o.body].name;
    case 'invade': return 'Invade ' + S.bodies[o.body].name;
    case 'jump': { const j = S.jps[o.jp]; return 'Jump to ' + (S.empires[PLAYER].jpExplored[j.id] ? S.systems[S.jps[j.dest].sys].name : 'unexplored space'); }
    case 'survey': return 'Survey system';
    case 'attack': { const t = S.fleets[o.fleet]; return 'Attack ' + (t ? t.name : 'target'); }
    case 'follow': { const t = S.fleets[o.fleet]; return 'Follow ' + (t ? t.name : 'fleet'); }
  }
  return o.type;
}

/* ---------- Movement ---------- */
function moveToward(S, f, tx, ty, sp, dt, stopAt) {
  const d = dist(f.x, f.y, tx, ty); const want = d - (stopAt || 0);
  if (want <= 0) return true;
  const step = sp * dt;
  if (step >= want) { const k = want / d; f.x += (tx - f.x) * k; f.y += (ty - f.y) * k; burn(S, f, dt * want / step); f.moving = true; return true; }
  f.x += (tx - f.x) / d * step; f.y += (ty - f.y) / d * step; burn(S, f, dt); f.moving = true; return false;
}
function moveAway(S, f, tx, ty, sp, dt) {
  const d = dist(f.x, f.y, tx, ty) || 1; const step = sp * dt;
  f.x -= (tx - f.x) / d * step; f.y -= (ty - f.y) / d * step; burn(S, f, dt); f.moving = true;
}
function burn(S, f, dt) {
  if (S.empires[f.emp].monster) return;
  for (const id of f.ships) { const sh = S.ships[id]; const d = D(S, sh); if (!d.comps.engine) continue; sh.fuel = Math.max(0, sh.fuel - d.stats.per.engine.fuelUse * alive(S, sh, 'engine') * dt / DAY); }
}
function enemyFleetsIn(S, empId, sysId, onlyDetected) {
  const out = [];
  for (const id in S.fleets) { const g = S.fleets[id]; if (g.emp === empId || g.sys !== sysId || !g.ships.length) continue; if (onlyDetected && !detected(S, empId, g)) continue; out.push(g); }
  return out;
}
function nearestThreat(S, f, radius, armedOnly) {
  let best = null, bd = radius;
  for (const g of enemyFleetsIn(S, f.emp, f.sys, true)) { if (armedOnly && !fleetArmed(S, g)) continue; const d = dist(f.x, f.y, g.x, g.y); if (d < bd) { bd = d; best = g; } }
  return best;
}

function stepFleets(S, dt) {
  for (const fid in S.fleets) {
    const f = S.fleets[fid]; f.moving = false;
    if (!f.ships.length) continue;
    const e = S.empires[f.emp];
    const sp = fleetSpeed(S, f);
    // station or orbiting with nothing to do
    let o = f.orders[0];
    // tactical behaviour
    let tactical = null;
    if (o && o.type === 'attack') tactical = S.fleets[o.fleet];
    else if (!o && f.auto && sp > 0 && fleetArmed(S, f)) {
      const r = e.monster ? 12e6 : 25e6;
      const t = nearestThreat(S, f, r, false);
      if (t && (!e.monster || !f.home || dist(...bodyPos(S, S.bodies[f.home]), t.x, t.y) < 7e6)) tactical = t;
    }
    if (tactical && tactical.sys === f.sys && tactical.ships.length && sp > 0) {
      const tgt = orderTarget(S, f, { type: 'attack', fleet: tactical.id });
      if (!tgt) { if (o && o.type === 'attack') { if (!e.contacts[tactical.id]) f.orders.shift(); } }
      else {
        f.orbit = null;
        const R = fleetRanges(S, f); const d = dist(f.x, f.y, tgt[0], tgt[1]);
        let want;
        if (!R.max) want = 0; else if (f.stance === 'standoff') want = R.max * 0.85; else want = Math.max(1000, R.min * 0.6);
        if (tactical.moving && f.stance !== 'standoff') want *= 0.3; // run them down
        if (f.stance === 'hold') { /* stay */ }
        else if (f.stance === 'evade') { if (d < 3 * Math.max(fleetRanges(S, tactical).max, 1e5)) moveAway(S, f, tgt[0], tgt[1], sp, dt); }
        else if (d > want) moveToward(S, f, tgt[0], tgt[1], sp, dt, want);
        else if (f.stance === 'standoff' && d < want * 0.75) moveAway(S, f, tgt[0], tgt[1], sp, dt);
      }
      continue;
    }
    // evasive civilians flee from armed threats when idle or travelling
    if (f.stance === 'evade' && sp > 0 && !fleetArmed(S, f)) {
      let t = nearestThreat(S, f, 12e6, true);
      if (t && dist(f.x, f.y, t.x, t.y) > Math.max(2.5e6, fleetRanges(S, t).max * 1.3 + 1e6)) t = null;
      if (t) {
        f.orbit = null; moveAway(S, f, t.x, t.y, sp, dt); f._evade = (f._evade || 0) + dt;
        if (f._evade > 6 * HOUR && f.orders.length) { f._evade = 0; if (f.orders[0].type === 'survey' && e.known[f.sys] && !e.known[f.sys].surveyed) completeSurvey(S, e, f, S.systems[f.sys], true); f.orders = []; f.avoidSys = f.sys; ev(S, f.emp, 'fleet', f.name + ' broke off its orders: armed hostiles block the way in ' + S.systems[f.sys].name + '.', { sys: f.sys, fleet: f.id }); if (e.ai) { e.ai.avoid = e.ai.avoid || {}; e.ai.avoid[f.sys] = 1; } }
        continue;
      }
      if (f._evade) f._evade = Math.max(0, f._evade - dt * 0.1);
    }
    // monsters return home
    if (e.monster && !o && f.home) { const b = S.bodies[f.home]; const p = bodyPos(S, b); if (dist(f.x, f.y, p[0], p[1]) > 1e5) { if (moveToward(S, f, p[0], p[1], sp, dt)) f.orbit = b.id; continue; } }
    if (!o) {
      if (f.orbit != null) { const p = bodyPos(S, S.bodies[f.orbit]); f.x = p[0]; f.y = p[1]; f.anchor = f.orbit; continue; }
      if (f.anchor != null && f.auto && sp > 0 && !e.monster) { const b = S.bodies[f.anchor]; if (b && b.sys === f.sys) { const p = bodyPos(S, b); if (moveToward(S, f, p[0], p[1], sp, dt)) f.orbit = b.id; } }
      continue;
    }
    if (o.type === 'survey') { surveyStep(S, f, o, sp, dt); continue; }
    const tgt = orderTarget(S, f, o);
    if (!tgt) { f.orders.shift(); continue; }
    if (sp <= 0) { if (o.type !== 'attack') f.orders.shift(); continue; }
    f.orbit = null;
    const arrived = moveToward(S, f, tgt[0], tgt[1], sp, dt, o.type === 'follow' ? 2e4 : 0);
    if (!arrived) continue;
    if (o.type === 'follow') continue;
    if (o.type === 'move') { f.orders.shift(); }
    else if (o.type === 'body') { f.orbit = o.body; f.orders.shift(); if (e.isPlayer && !f.orders.length) ev(S, e.id, 'fleet', f.name + ' arrived at ' + S.bodies[o.body].name + '.', { minor: true, sys: f.sys, fleet: f.id }); }
    else if (o.type === 'jump') { transit(S, f, o.jp); f.orders.shift(); }
    else if (o.type === 'colonize') { f.orbit = o.body; doColonize(S, f, o.body); f.orders.shift(); }
    else if (o.type === 'invade') { f.orbit = o.body; if (doInvade(S, f, o.body) !== 'wait') f.orders.shift(); }
  }
}

function transit(S, f, jpId) {
  const j = S.jps[jpId]; const t = S.jps[j.dest]; const e = S.empires[f.emp];
  const newSys = !e.known[t.sys];
  f.sys = t.sys; f.x = t.x + 2e4; f.y = t.y; f.orbit = null; f.newcon = false;
  e.jpExplored[j.id] = 1; e.jpExplored[t.id] = 1; e.jpKnown[j.id] = 1; e.jpKnown[t.id] = 1;
  if (newSys) {
    e.known[t.sys] = { surveyed: false, progress: 0 };
    ev(S, e.id, 'explore', f.name + ' jumped into an uncharted system: ' + S.systems[t.sys].name + ' (' + S.systems[t.sys].spec + ').', { sys: t.sys, fleet: f.id });
  }
  if (S._fresh) S._fresh.push(f.id);
}

function doColonize(S, f, bodyId) {
  const e = S.empires[f.emp]; const b = S.bodies[bodyId];
  const shId = f.ships.find(id => alive(S, S.ships[id], 'colony') > 0);
  if (!shId) { ev(S, e.id, 'fleet', f.name + ' has no working colony modules.', { sys: f.sys }); return; }
  const sh = S.ships[shId]; const d = D(S, sh);
  const colonists = d.stats.colonists * alive(S, sh, 'colony') / d.comps.colony;
  let c = colonyAt(S, bodyId);
  if (c && c.emp !== e.id) { ev(S, e.id, 'fleet', b.name + ' is already held by ' + S.empires[c.emp].name + '.', { sys: f.sys }); return; }
  const cap = habCap(S, b, e);
  if (!c) {
    c = mkColony(S, e, b, cap > 0 ? colonists : 0);
    ev(S, e.id, 'colony', (cap > 0 ? 'Colony founded on ' + b.name + ' with ' + colonists.toFixed(1) + 'M settlers.' : 'Outpost established on ' + b.name + '. Build automated mines or infrastructure there.'), { sys: b.sys, interrupt: false });
  } else { c.pop += cap > 0 || c.inst.infra ? colonists : 0; ev(S, e.id, 'colony', colonists.toFixed(1) + 'M settlers joined ' + c.name + '.', { sys: b.sys }); }
  if (b.ruins && !b.ruinsTaken) checkRuins(S, e, b);
  destroyShip(S, sh, null, true);
}

function orbitContested(S, bodyId, empId) {
  const b = S.bodies[bodyId]; const p = bodyPos(S, b);
  for (const g of enemyFleetsIn(S, empId, b.sys, false)) if (fleetArmed(S, g) && dist(g.x, g.y, p[0], p[1]) < 1.5e6) return g;
  return null;
}
function doInvade(S, f, bodyId) {
  const e = S.empires[f.emp]; const c = colonyAt(S, bodyId);
  if (!c || c.emp === e.id) return 'done';
  const troops = fleetTroops(S, f);
  if (troops <= 0) { ev(S, e.id, 'fleet', f.name + ' has no troops to land.', { sys: f.sys }); return 'done'; }
  const block = orbitContested(S, bodyId, e.id);
  if (block) { if (!f._warned) { ev(S, e.id, 'fleet', f.name + ' is holding: orbit of ' + c.name + ' is defended by ' + block.name + '.', { sys: f.sys }); f._warned = 1; } return 'wait'; }
  const g = garrison(S, c); const loser = S.empires[c.emp];
  for (const id of f.ships) S.ships[id].troops = 0;
  if (troops > g) {
    const wasHome = c.isHome;
    ev(S, loser.id, 'colony', c.name + ' has fallen to ' + e.name + ' ground forces!', { sys: c.sys, interrupt: true });
    ev(S, e.id, 'colony', 'Our troops captured ' + c.name + ' (' + troops.toFixed(0) + ' vs ' + g.toFixed(0) + ' defenders).', { sys: c.sys, interrupt: true });
    c.emp = e.id; c.gdmg = 0; c.isHome = false; c.pop *= 0.85;
    loser.queue = loser.queue.filter(it => it.col !== c.id); loser.shipQueue = loser.shipQueue.filter(it => it.col !== c.id);
    for (const fid in S.fleets) { const s = S.fleets[fid]; if (s.emp === loser.id && s.orbit === c.body && isStationFleet(S, s)) for (const sid of s.ships.slice()) destroyShip(S, S.ships[sid], null, true); }
    if (wasHome) checkVictory(S, loser);
  } else {
    c.gdmg += troops * 0.7;
    ev(S, e.id, 'colony', 'Invasion of ' + c.name + ' repulsed: ' + troops.toFixed(0) + ' troops vs ' + g.toFixed(0) + ' defenders.', { sys: c.sys, interrupt: true });
    ev(S, loser.id, 'colony', 'Garrison on ' + c.name + ' threw back an enemy landing.', { sys: c.sys, interrupt: true });
  }
  return 'done';
}
function checkVictory(S, loser) {
  if (S.over) return;
  if (loser.id === RIVAL) S.over = { win: true, msg: 'The ' + loser.name + ' homeworld has fallen. The stars are yours.' };
  if (loser.id === PLAYER) S.over = { win: false, msg: 'Earth has fallen to the ' + S.empires[RIVAL].name + '.' };
  if (S.over) ev(S, PLAYER, 'over', S.over.msg, { interrupt: true });
}

function checkRuins(S, e, b) {
  if (!b.ruins || b.ruinsTaken) return false;
  if (enemyFleetsIn(S, e.id, b.sys, false).some(g => S.empires[g.emp].monster)) return false;
  b.ruinsTaken = true;
  const lines = TECH_ORDER.filter(l => e.tech[l] < TECH_MAX);
  const l = pick(S, lines); if (l) { e.tech[l]++; e.rprog[l] = 0; }
  const k = pick(S, MIN); e.stock[k] += 3000; e.stock.exotics += 1000;
  ev(S, e.id, 'ruins', 'Precursor ruins on ' + b.name + ' excavated! Recovered data advanced ' + (l ? TECHS[l].name + ' to level ' + e.tech[l] : 'nothing') + ', plus 3,000 ' + MIN_NAMES[k] + ' and 1,000 Exotics.', { sys: b.sys, interrupt: true });
  return true;
}

function dailyRuins(S) {
  for (const bid in S.bodies) {
    const b = S.bodies[bid]; if (!b.ruins || b.ruinsTaken) continue;
    const p = bodyPos(S, b);
    for (const fid in S.fleets) {
      const f = S.fleets[fid]; const e = S.empires[f.emp]; if (e.monster || f.sys !== b.sys) continue;
      if (dist(f.x, f.y, p[0], p[1]) > 1e6) continue;
      if (!f.ships.some(id => alive(S, S.ships[id], 'survey') > 0)) continue;
      if (checkRuins(S, e, b)) break;
    }
  }
}

/* ---------- Survey ---------- */
function surveyPower(S, f) { let pts = 0; for (const id of f.ships) { const sh = S.ships[id]; const d = D(S, sh); if (d.comps.survey) pts += d.stats.survey * alive(S, sh, 'survey') / d.comps.survey; } return pts; }
function surveyTargets(S, e, sysId) { return S.systems[sysId].bodies.map(id => S.bodies[id]).filter(b => b.parent == null && !b.surveyed[e.id]); }
function surveyStep(S, f, o, sp, dt) {
  const e = S.empires[f.emp]; const k = e.known[f.sys] || (e.known[f.sys] = { surveyed: false, progress: 0 });
  if (k.surveyed) { f.orders.shift(); return; }
  const pw = surveyPower(S, f);
  if (!pw) { f.orders.shift(); ev(S, e.id, 'fleet', f.name + ' has no working survey suite.', { sys: f.sys }); return; }
  const sys = S.systems[f.sys]; const prim = sys.bodies.map(id => S.bodies[id]).filter(b => b.parent == null);
  let t = o.body != null ? S.bodies[o.body] : null;
  if (!t || t.surveyed[e.id] || t.sys !== f.sys) {
    const threats = Object.values(e.contacts).filter(c => c.sys === f.sys && (c.str || 0) > 0 && S.time - c.t < 90 * DAY);
    const left = surveyTargets(S, e, f.sys).filter(b => { const bp = bodyPos(S, b); return !threats.some(c => dist(c.x, c.y, bp[0], bp[1]) < 30e6); });
    if (!left.length) { completeSurvey(S, e, f, sys, threats.length > 0); f.orders.shift(); return; }
    let best = null, bd = Infinity; for (const b of left) { const p = bodyPos(S, b); const d = dist(f.x, f.y, p[0], p[1]); if (d < bd) { bd = d; best = b; } }
    t = best; o.body = t.id; o.dwell = null;
  }
  const p = bodyPos(S, t);
  if (dist(f.x, f.y, p[0], p[1]) > 2e5) { f.orbit = null; moveToward(S, f, p[0], p[1], sp, dt); return; }
  f.x = p[0]; f.y = p[1];
  if (o.dwell == null) o.dwell = 1.5 * DAY / pw;
  o.dwell -= dt; if (o.dwell > 0) return;
  t.surveyed[e.id] = 1;
  for (const id of sys.bodies) if (S.bodies[id].parent === t.id) S.bodies[id].surveyed[e.id] = 1;
  k.progress = prim.filter(b => b.surveyed[e.id]).length / prim.length;
  if (e.isPlayer && (t.hab >= 0.2 || (t.ruins && !t.ruinsTaken))) ev(S, e.id, 'survey', t.name + ' surveyed: ' + (t.ruins ? 'precursor ruins found!' : 'habitable (' + Math.round(t.hab * 100) + '% of Earth).'), { sys: sys.id });
  o.body = null;
}
function completeSurvey(S, e, f, sys, guarded) {
  const k = e.known[sys.id]; k.surveyed = true; k.progress = 1;
  for (const j of sys.jps) e.jpKnown[j] = 1;
  for (const b of sys.bodies) S.bodies[b].surveyed[e.id] = 1;
  const best = sys.bodies.map(b => S.bodies[b]).filter(b => b.hab > 0).sort((a, b) => b.hab - a.hab)[0];
  ev(S, e.id, 'survey', 'Survey of ' + sys.name + ' complete: ' + sys.bodies.length + ' bodies, ' + sys.jps.length + ' jump point' + (sys.jps.length === 1 ? '' : 's') + '.' + (guarded ? ' Some worlds were only observed from a distance: hostile ships guard them.' : '') + (best ? ' Best world: ' + best.name + ' (' + Math.round(best.hab * 100) + '% of Earth).' : ''), { sys: sys.id, fleet: f.id });
  for (const b of sys.bodies) { const bb = S.bodies[b]; if (bb.ruins && !bb.ruinsTaken) { if (!checkRuins(S, e, bb)) ev(S, e.id, 'ruins', 'Precursor ruins detected on ' + bb.name + '. Destroy the guardians, then bring a survey ship to ' + bb.name + ' to excavate.', { sys: sys.id }); } }
}
function dailySurvey(S) { /* surveys now happen in flight: see surveyStep */ }
/* ---------- Combat ---------- */
function destroyShip(S, sh, killerEmp, quiet) {
  const f = S.fleets[sh.fleet]; const e = S.empires[sh.emp];
  if (!quiet && f && (e.id === PLAYER || killerEmp === PLAYER)) {
    S.battles = S.battles || {}; const b = S.battles[f.sys] || (S.battles[f.sys] = { lost: 0, killed: 0, t: S.time, start: S.time });
    if (e.id === PLAYER) b.lost++; else b.killed++; b.t = S.time;
  }
  if (f) { f.ships = f.ships.filter(id => id !== sh.id); if (!f.ships.length) delete S.fleets[f.id]; }
  delete S.ships[sh.id];
  if (!quiet) {
    e.stats.lost++; if (killerEmp != null) S.empires[killerEmp].stats.killed++;
    const sysName = f ? S.systems[f.sys].name : '';
    ev(S, e.id, 'loss', sh.name + ' destroyed in ' + sysName + '.', { sys: f && f.sys, x: f && f.x, y: f && f.y, minor: true });
    if (killerEmp != null) ev(S, killerEmp, 'kill', S.empires[e.id].name + ' ship ' + sh.name + ' destroyed in ' + sysName + '.', { sys: f && f.sys, x: f && f.x, y: f && f.y, minor: true });
    if (f) S.fx.push({ k: 'boom', sys: f.sys, x: f.x, y: f.y, t: S.time, life: 60 });
  }
}
function applyDamage(S, sh, dmg, killerEmp) {
  const d = D(S, sh); const st = d.stats;
  if (sh.shield > 0) { const a = Math.min(sh.shield, dmg); sh.shield -= a; dmg -= a; }
  if (dmg <= 0) return false;
  let internal = 0;
  if (sh.armor > 0) {
    const leak = dmg * 0.6 * (1 - sh.armor / (st.armor || 1)) * 0.5;
    const a = Math.min(sh.armor, dmg - leak); sh.armor -= a; internal = dmg - a;
  } else internal = dmg;
  if (internal <= 0) return false;
  sh.structure -= internal;
  let rolls = Math.ceil(internal / 6);
  while (rolls-- > 0) {
    if (!chance(S, 0.55)) continue;
    let tot = 0; const pool = [];
    for (const k of COMP_ORDER) { const n = alive(S, sh, k); if (n && k !== 'armor') { pool.push([k, n * COMP[k].mass]); tot += n * COMP[k].mass; } }
    if (!tot) break;
    let r = rnd(S) * tot; for (const [k, w] of pool) { r -= w; if (r <= 0) { sh.lost[k] = (sh.lost[k] || 0) + 1; break; } }
  }
  if (alive(S, sh, 'shield') === 0) sh.shield = 0;
  if (sh.structure <= 0) { destroyShip(S, sh, killerEmp); return true; }
  return false;
}

function combatTargets(S, f) {
  // enemy fleets detected, ordered: explicit target first, then by distance
  const list = enemyFleetsIn(S, f.emp, f.sys, true);
  const o = f.orders[0]; const pri = o && o.type === 'attack' ? o.fleet : null;
  list.sort((a, b) => (a.id === pri ? -1 : b.id === pri ? 1 : 0) || dist(f.x, f.y, a.x, a.y) - dist(f.x, f.y, b.x, b.y));
  return list;
}
function pickShip(S, g, f) {
  if (f._focus && S.ships[f._focus] && S.ships[f._focus].fleet === g.id) return S.ships[f._focus];
  const ids = g.ships; if (!ids.length) return null;
  // prefer armed ships
  const armed = ids.filter(id => shipArmed(S, S.ships[id]));
  const id = pick(S, armed.length ? armed : ids); f._focus = id; return S.ships[id];
}
function stepCombat(S, dt) {
  const fleetsBySys = {};
  for (const id in S.fleets) { const f = S.fleets[id]; (fleetsBySys[f.sys] = fleetsBySys[f.sys] || []).push(f); }
  for (const sys in fleetsBySys) {
    const fl = fleetsBySys[sys]; const emps = new Set(fl.map(f => f.emp)); if (emps.size < 2) continue;
    for (const f of fl) {
      if (!S.fleets[f.id] || !f.ships.length) continue;
      const targets = combatTargets(S, f); if (!targets.length) continue;
      for (const sid of f.ships.slice()) {
        const sh = S.ships[sid]; if (!sh) continue; const d = D(S, sh); const per = d.stats.per;
        for (const w of WEAPONS) {
          const cds = sh.cd[w]; if (!cds) continue;
          const n = alive(S, sh, w);
          for (let i = 0; i < cds.length; i++) {
            cds[i] -= dt;
            if (i >= n) { cds[i] = Math.max(cds[i], 0); continue; }
            let guard = 0;
            while (cds[i] <= 0 && guard++ < 8) {
              const p = per[w];
              if (w === 'launcher' && sh.ammo <= 0) { cds[i] = 0; break; }
              const g = targets.find(t => S.fleets[t.id] && t.ships.length && dist(f.x, f.y, t.x, t.y) <= p.range);
              if (!g) { cds[i] = Math.max(cds[i], 0); break; }
              cds[i] += p.reload;
              const r = dist(f.x, f.y, g.x, g.y);
              if (w === 'launcher') {
                sh.ammo--; const tg = pickShip(S, g, f); if (!tg) break;
                const m = { id: nid(S), emp: f.emp, sys: f.sys, x: f.x, y: f.y, tgt: tg.id, tf: g.id, speed: p.speed, dmg: p.dmg, fuel: p.range * 1.1 };
                S.missiles[m.id] = m;
              } else {
                const tg = pickShip(S, g, f); if (!tg) break;
                const tsp = g.moving ? fleetSpeed(S, g) : 0;
                const spf = tsp > 0 ? clamp(d.stats.fc / tsp, 0.3, 1) : 1;
                let hits = 0;
                for (let s = 0; s < p.shots; s++) {
                  const ph = p.acc * (1 - 0.5 * r / p.range) * spf;
                  if (chance(S, ph)) { hits++; const dmg = w === 'laser' ? p.dmg * (1 - 0.6 * r / p.range) : p.dmg; if (applyDamage(S, tg, dmg, f.emp)) { sh.kills++; f._focus = null; break; } }
                }
                if (S.fx.length < 400) S.fx.push({ k: w, sys: f.sys, x: f.x, y: f.y, tx: g.x, ty: g.y, t: S.time, life: 3, hit: hits > 0, emp: f.emp });
              }
            }
          }
        }
      }
    }
  }
  // missiles
  const arrivals = {};
  for (const mid in S.missiles) {
    const m = S.missiles[mid];
    let tf = S.fleets[m.tf];
    if (!tf || !tf.ships.length || tf.sys !== m.sys) {
      // retarget nearest enemy fleet
      let best = null, bd = 3e6;
      for (const g of enemyFleetsIn(S, m.emp, m.sys, true)) { const dd = dist(m.x, m.y, g.x, g.y); if (dd < bd) { bd = dd; best = g; } }
      if (!best) { delete S.missiles[mid]; continue; }
      tf = best; m.tf = best.id; m.tgt = best.ships[0];
    }
    const d = dist(m.x, m.y, tf.x, tf.y); const step = m.speed * dt;
    if (step >= d) { m.x = tf.x; m.y = tf.y; (arrivals[tf.id] = arrivals[tf.id] || []).push(m); }
    else { m.x += (tf.x - m.x) / d * step; m.y += (tf.y - m.y) / d * step; m.fuel -= step; if (m.fuel <= 0) delete S.missiles[mid]; }
  }
  for (const fid in arrivals) {
    const f = S.fleets[fid]; const ms = arrivals[fid];
    // point defense shots for this step
    const pdList = [];
    if (f) for (const id of f.ships) { const sh = S.ships[id]; const n = alive(S, sh, 'pd'); if (n) { sh.pdCharge = Math.min(sh.pdCharge + n * 0.2 * dt, n * 3); pdList.push(sh); } }
    for (const m of ms) {
      delete S.missiles[m.id];
      if (!S.fleets[fid] || !f.ships.length) continue;
      let killed = false;
      for (const sh of pdList) { while (sh.pdCharge >= 1 && !killed) { sh.pdCharge -= 1; if (chance(S, D(S, sh).stats.pdChance)) killed = true; } if (killed) break; }
      if (S.fx.length < 400) S.fx.push({ k: killed ? 'pd' : 'mhit', sys: f.sys, x: f.x, y: f.y, t: S.time, life: 4 });
      if (killed) continue;
      const tsp = f.moving ? fleetSpeed(S, f) : 0;
      if (!chance(S, clamp(0.95 - 0.5 * tsp / m.speed, 0.3, 0.95))) continue;
      let tg = S.ships[m.tgt]; if (!tg || tg.fleet !== f.id) tg = S.ships[pick(S, f.ships)];
      if (tg) applyDamage(S, tg, m.dmg, m.emp);
    }
  }
  // shields regenerate
  for (const id in S.ships) { const sh = S.ships[id]; const st = D(S, sh).stats; if (st.shield && sh.shield < st.shield) sh.shield = Math.min(st.shield, sh.shield + st.regen * dt * alive(S, sh, 'shield') / D(S, sh).comps.shield); }
  // expire fx
  S.fx = S.fx.filter(x => S.time - x.t < x.life);
}

/* Is combat happening? 0 = none, 1 = only AI/monsters, 2 = player involved. Also returns a safe step for approach. */
function combatState(S) {
  let state = 0, safe = Infinity, player = false;
  for (const mid in S.missiles) { const m = S.missiles[mid]; const tf = S.fleets[m.tf]; state = Math.max(state, (m.emp === PLAYER || (tf && tf.emp === PLAYER)) ? 2 : 1); }
  const bySys = {};
  for (const id in S.fleets) { const f = S.fleets[id]; if (f.ships.length) (bySys[f.sys] = bySys[f.sys] || []).push(f); }
  for (const sys in bySys) {
    const fl = bySys[sys]; if (fl.length < 2) continue;
    const info = fl.map(f => ({ f, armed: fleetArmed(S, f), r: fleetRanges(S, f).max, sp: f.moving ? fleetSpeed(S, f) : 0 }));
    for (let i = 0; i < info.length; i++) for (let j = i + 1; j < info.length; j++) {
      const a = info[i], b = info[j]; if (a.f.emp === b.f.emp) continue; if (!a.armed && !b.armed) continue;
      const d = dist(a.f.x, a.f.y, b.f.x, b.f.y);
      const canA = a.armed && d <= a.r * 1.05 + 2e5 && detected(S, a.f.emp, b.f);
      const canB = b.armed && d <= b.r * 1.05 + 2e5 && detected(S, b.f.emp, a.f);
      if (canA || canB) { const pl = a.f.emp === PLAYER ? a : b.f.emp === PLAYER ? b : null; const foe = pl === a ? b : a; state = Math.max(state, pl && foe.armed && pl.armed ? 2 : 1); if (pl) player = true; }
      else { const thr = Math.max(a.armed ? a.r : 0, b.armed ? b.r : 0) + 2e5; const cs = a.sp + b.sp; if (cs > 0) safe = Math.min(safe, Math.max(0, d - thr) / cs); }
    }
  }
  return { state, safe: Math.max(5, safe), player };
}

/* ---------- Engagement assessment ---------- */
function sideInfo(S, fleets) {
  let str = 0, ships = 0, dps = 0, hp = 0, reachMin = Infinity, reachMax = 0, speed = Infinity, pd = 0, pdc = 0, mPerMin = 0, mDmg = 0, beamRange = 0;
  for (const f of fleets) {
    str += fleetStrength(S, f); const R = fleetRanges(S, f); if (R.max) { reachMax = Math.max(reachMax, R.max); reachMin = Math.min(reachMin, R.min); }
    speed = Math.min(speed, isStationFleet(S, f) ? 0 : fleetSpeed(S, f));
    for (const id of f.ships) {
      const sh = S.ships[id]; const st = D(S, sh).stats; ships++; hp += sh.structure + sh.armor + sh.shield; if (shipArmed(S, sh)) dps += st.dps;
      const n = alive(S, sh, 'pd'); pd += n; if (n) pdc = Math.max(pdc, st.pdChance);
      const l = alive(S, sh, 'launcher'); if (l && sh.ammo > 0) { mPerMin += l * 60 / st.per.launcher.reload; mDmg = st.per.launcher.dmg; }
      for (const w of ['laser', 'railgun']) if (alive(S, sh, w)) beamRange = Math.max(beamRange, st.per[w].range);
    }
  }
  return { str, ships, dps, hp, reachMin: reachMin === Infinity ? 0 : reachMin, reachMax, speed: speed === Infinity ? 0 : speed, pd, pdc, mPerMin, mDmg, beamRange };
}
function assess(S, ours, theirs) {
  const A = sideInfo(S, ours), B = sideInfo(S, theirs);
  const ratio = B.str > 0 ? A.str / B.str : (A.str > 0 ? 99 : 1);
  const notes = [];
  let verdict;
  if (!A.dps) verdict = 'We have no working weapons. Stay away.';
  else if (!B.dps) verdict = 'They are unarmed. Easy prey.';
  else if (ratio >= 2) verdict = 'Decisive advantage. Expect a clean win.';
  else if (ratio >= 1.3) verdict = 'We are favored, but expect losses.';
  else if (ratio >= 0.8) verdict = 'An even fight. Tactics will decide it.';
  else if (ratio >= 0.45) verdict = 'They are stronger. Likely defeat unless tactics tip it.';
  else verdict = 'Hopeless. Do not engage.';
  if (A.reachMax && B.reachMax) {
    if (A.reachMax > B.reachMax * 1.3 && A.speed > B.speed * 1.05) notes.push('We outrange and outrun them: Standoff stance lets us hit them while staying out of their reach.');
    else if (A.reachMax > B.reachMax * 1.3) notes.push('We outrange them, but they are as fast as we are, so they can close the gap.');
    if (B.reachMax > A.reachMax * 1.3 && B.speed >= A.speed) notes.push('They outrange us and can keep away: we will take fire before ours lands.');
    else if (B.reachMax > A.reachMax * 1.3) notes.push('They outrange us. Engage stance closes the distance quickly; we are faster.');
  }
  if (B.mPerMin > 0) {
    const pdPerMin = A.pd * 12 * A.pdc;
    notes.push(pdPerMin >= B.mPerMin ? 'Our point defense can handle their missile volleys.' : 'Their missiles (~' + Math.round(B.mPerMin) + '/min) will overwhelm our point defense (~' + Math.round(pdPerMin) + ' kills/min).');
  }
  if (A.mPerMin > 0 && B.pd > 0) { const pdB = B.pd * 12 * B.pdc; if (pdB >= A.mPerMin) notes.push('Their point defense will shoot down most of our missiles.'); }
  if (B.speed > A.speed * 1.1 && A.speed > 0) notes.push('They are faster: we cannot escape if this goes badly.');
  else if (A.speed > B.speed * 1.1) notes.push('We are faster and can break off if needed.');
  return { ratio, verdict, notes, A, B };
}

/* ---------- AI ---------- */
function aiDesigns(S, e) {
  const sum = TECH_ORDER.reduce((s, k) => s + e.tech[k], 0);
  if (e.ai.techSum === sum) return; e.ai.techSum = sum;
  for (const role of Object.keys(TEMPLATES)) {
    const old = S.designs[e.roleDesign[role]];
    const comps = templateComps(e, role);
    const mk = Math.floor(sum / 3) + 1;
    const d = mkDesign(S, e, e.dn[role] + (mk > 1 ? ' ' + ROMAN[Math.min(5, mk - 1)] : ''), role, comps);
    if (old) old.obsolete = true; e.roleDesign[role] = d.id;
  }
}
function aiResearch(S, e) {
  const pri = ['propulsion', 'missiles', 'armor', 'industry', 'lasers', 'sensors', 'mining', 'computing', 'pointdef', 'shields', 'shipbuilding', 'biology', 'kinetics', 'ground'];
  while (e.research.length < 2) {
    let best = null, bv = Infinity;
    pri.forEach((l, i) => { if (e.tech[l] >= TECH_MAX || e.research.includes(l)) return; const v = e.tech[l] * 3 + i * 0.4; if (v < bv) { bv = v; best = l; } });
    if (!best) break; e.research.push(best);
  }
}
function countRole(S, e, role) {
  let n = 0; for (const id in S.ships) { const sh = S.ships[id]; if (sh.emp === e.id && D(S, sh).role === role) n++; }
  for (const it of e.shipQueue) if (S.designs[it.design].role === role) n++;
  return n;
}
function aiTargets(S, e) {
  // best colonisation targets among surveyed bodies
  const taken = new Set(Object.values(S.colonies).map(c => c.body));
  const out = [];
  for (const sid in e.known) {
    if (!e.known[sid].surveyed || (e.ai.avoid && e.ai.avoid[sid])) continue;
    for (const bid of S.systems[sid].bodies) {
      const b = S.bodies[bid]; if (taken.has(b.id) || b.type === 'gas') continue;
      const cap = habCap(S, b, e); let v = cap > 5 ? cap : 0;
      let minv = 0; for (const k of MIN) if (b.min[k]) minv += b.min[k][0] * b.min[k][1] * (k === 'exotics' ? 3 : 1);
      v += minv / 2000;
      if (v > 3) out.push({ b, v: v / (1 + (findPath(S, e, S.empires[e.id].homeSys, b.sys) || [1, 1, 1, 1, 1, 1]).length) });
    }
  }
  return out.sort((a, b) => b.v - a.v);
}
function autoSurvey(S, e, f, avoid) {
  const myFleets = Object.values(S.fleets).filter(g => g.emp === e.id);
  const k = e.known[f.sys];
  if (f.avoidSys != null) avoid = Object.assign({}, avoid, { [f.avoidSys]: 1 });
  if (k && !k.surveyed && !avoid[f.sys]) { f.orders = [{ type: 'survey' }]; return 'survey'; }
  const claimed = new Set(myFleets.filter(g => g !== f).flatMap(g => g.orders.filter(o => o.type === 'jump').map(o => o.jp).concat(g._target ? [g._target] : [])));
  const here = S.systems[f.sys].jps.filter(j => e.jpKnown[j] && !e.jpExplored[j] && !claimed.has(j));
  if (here.length) { f.orders = [{ type: 'jump', jp: here[0] }]; f._target = here[0]; return 'jump'; }
  let best = null, bl = Infinity;
  for (const sid in e.known) {
    const needs = (!e.known[sid].surveyed && !avoid[sid]) || S.systems[sid].jps.some(j => e.jpKnown[j] && !e.jpExplored[j] && !claimed.has(j));
    if (!needs) continue; const p = findPath(S, e, f.sys, +sid); if (p && p.length < bl) { bl = p.length; best = +sid; }
  }
  if (best != null && best !== f.sys) { orderGoto(S, f, best, null); return 'move'; }
  const home = S.bodies[e.home];
  if (f.sys !== e.homeSys || avoid[f.sys]) { orderGoto(S, f, e.homeSys, { type: 'body', body: home.id }); return 'home'; }
  return 'done';
}
function playerAutomation(S, e) {
  const avoid = {};
  for (const id in e.contacts) { const c = e.contacts[id]; if (S.time - c.t < 120 * DAY && (c.str || 0) > 0) avoid[c.sys] = 1; }
  for (const cid in S.colonies) if (S.colonies[cid].emp === e.id) delete avoid[S.colonies[cid].sys];
  for (const fid in S.fleets) {
    const f = S.fleets[fid]; if (f.emp !== e.id || !f.autoSurvey || f.orders.length) continue;
    if (!f.ships.some(id => alive(S, S.ships[id], 'survey') > 0)) { f.autoSurvey = false; continue; }
    const r = autoSurvey(S, e, f, avoid);
    if (r === 'done') { f.autoSurvey = false; ev(S, e.id, 'fleet', f.name + ' has nothing left to explore and returned home.', { sys: f.sys, fleet: f.id }); }
  }
}
function aiDropsNeeded(S, e) {
  const d = S.designs[e.roleDesign.dropship]; const per = d ? d.stats.troops : 30;
  let g = 0; const c = e.ai.op && S.colonies[e.ai.op.col];
  if (c && c.emp !== e.id) g = garrison(S, c);
  else for (const id in e.knownCol) { const k = S.colonies[id]; if (k && k.emp !== e.id) g = Math.max(g, Math.min(garrison(S, k), 150)); }
  return Math.min(10, Math.max(2, Math.ceil(g * 1.3 / per)));
}
function aiThink(S, e) {
  const ai = e.ai; ai.avoid = ai.avoid || {};
  aiResearch(S, e); aiDesigns(S, e);
  const cols = Object.values(S.colonies).filter(c => c.emp === e.id);
  const home = cols.find(c => c.isHome) || cols.sort((a, b) => b.pop - a.pop)[0];
  if (!home) return;
  const years = S.time / YEAR;
  // installations
  if (e.queue.length < 4) {
    for (const c of cols) {
      if (e.queue.length >= 4) break;
      if (e.queue.some(it => it.col === c.id)) continue;
      const spare = c.pop * 0.5 - colonyReq(c);
      const b = S.bodies[c.body]; const hasMin = MIN.some(k => b.min[k] && b.min[k][0] > 500);
      let inst = null;
      if (spare > 4) { const r = rnd(S); inst = r < 0.45 ? 'factory' : r < 0.75 ? 'mine' : 'lab'; if (!hasMin && inst === 'mine') inst = 'factory'; if (c === home && c.inst.shipyard < 3 + Math.floor(years / 6)) inst = 'shipyard'; }
      else if (habCap(S, b, e) < 5 && c.inst.infra < 30 && c.pop >= colonyCap(S, c) * 0.8) inst = 'infra';
      else if (hasMin && c.inst.automine < 12) inst = 'automine';
      if (inst) e.queue.push({ id: nid(S), kind: 'inst', inst, col: c.id, qty: inst === 'infra' ? 4 : 2, progress: 0 });
    }
    const stations = Object.values(S.fleets).filter(f => f.emp === e.id && f.orbit === home.body && isStationFleet(S, f)).reduce((s, f) => s + f.ships.length, 0);
    if (stations < 2 + Math.floor(years / 4) && !e.queue.some(it => it.kind === 'station')) e.queue.push({ id: nid(S), kind: 'station', design: e.roleDesign.station, col: home.id, qty: 1, progress: 0 });
  }
  // ships
  const yards = cols.filter(c => c.inst.shipyard > 0);
  for (const y of yards) {
    const queued = e.shipQueue.filter(it => it.col === y.id).length;
    if (queued >= y.inst.shipyard + 1) continue;
    const unsurveyed = Object.keys(e.known).some(s => !e.known[s].surveyed && !ai.avoid[s]) || Object.keys(e.jpKnown).some(j => !e.jpExplored[j]);
    let role;
    if (unsurveyed && countRole(S, e, 'surveyor') < 2) role = 'surveyor';
    else if (countRole(S, e, 'colonizer') < 1 && aiTargets(S, e).length && cols.length < 8) role = 'colonizer';
    else if (countRole(S, e, 'dropship') < aiDropsNeeded(S, e) && countRole(S, e, 'frigate') + countRole(S, e, 'missile') + countRole(S, e, 'cruiser') >= 6) role = 'dropship';
    else { const r = rnd(S); role = r < 0.35 ? 'missile' : r < 0.65 ? 'frigate' : 'cruiser'; }
    e.shipQueue.push({ id: nid(S), design: e.roleDesign[role], col: y.id, progress: 0 });
  }
  // fleets
  const myFleets = Object.values(S.fleets).filter(f => f.emp === e.id);
  for (const f of myFleets) {
    if (f.orders.length) continue;
    const roles = f.ships.map(id => D(S, S.ships[id]).role);
    if (roles.includes('surveyor')) { autoSurvey(S, e, f, ai.avoid); continue; }
    if (roles.includes('colonizer')) {
      const t = aiTargets(S, e).find(t => !myFleets.some(g => g.orders.some(o => o.type === 'colonize' && o.body === t.b.id)));
      if (t) orderGoto(S, f, t.b.sys, { type: 'colonize', body: t.b.id });
      continue;
    }
  }
  // military
  const war = myFleets.filter(f => !isStationFleet(S, f) && fleetArmed(S, f) && !f.ships.some(id => ['surveyor', 'colonizer', 'dropship'].includes(D(S, S.ships[id]).role)));
  let main = S.fleets[ai.main];
  if (!main) { main = war.find(f => f.sys === e.homeSys) || war[0]; if (main) { ai.main = main.id; main.name = 'Grand Armada'; main.newcon = false; } }
  if (!main) return;
  if (!ai.baseStr) ai.baseStr = Object.values(S.fleets).filter(f => f.emp === e.id && fleetArmed(S, f)).reduce((s, f) => s + fleetStrength(S, f), 0);
  const homeP = bodyPos(S, S.bodies[home.body]);
  // merge idle warships at home into main
  for (const f of war) {
    if (f === main || f.orders.length) continue;
    if (f.sys === main.sys && dist(f.x, f.y, main.x, main.y) < 3e5) { for (const id of f.ships) { S.ships[id].fleet = main.id; main.ships.push(id); } f.ships = []; delete S.fleets[f.id]; }
    else if (!main.orders.length && main.sys === e.homeSys) orderGoto(S, f, main.sys, { type: 'body', body: home.body });
  }
  const drops = myFleets.filter(f => f.ships.some(id => D(S, S.ships[id]).role === 'dropship'));
  // threats to own colonies
  let threat = null;
  for (const c of cols) for (const g of enemyFleetsIn(S, e.id, c.sys, true)) if (fleetArmed(S, g) && !S.empires[g.emp].monster) { threat = g; break; }
  const myStr = fleetStrength(S, main);
  if (ai.op && (myStr < ai.op.str0 * 0.4 || main.ships.length < 2)) {
    ai.op = null; orderGoto(S, main, e.homeSys, { type: 'body', body: home.body });
    ev(S, e.id, 'ai', 'Armada retreating.', {});
    for (const d of drops) orderGoto(S, d, e.homeSys, { type: 'body', body: home.body });
    return;
  }
  if (threat && !ai.op && (!main.orders.length || main.orders[0].type !== 'attack')) {
    if (threat.sys === main.sys) main.orders = [{ type: 'attack', fleet: threat.id }]; else orderGoto(S, main, threat.sys, { type: 'attack', fleet: threat.id });
    return;
  }
  if (!ai.op && main.orders.length === 0 && main.sys === e.homeSys) {
    // choose an offensive target: known enemy colony
    const targets = Object.keys(e.knownCol).map(id => S.colonies[id]).filter(c => c && c.emp === PLAYER);
    const grace = { easy: 9, normal: 6, hard: 3.5 }[S.settings.difficulty] || 4;
    const need = 8 + 2 * (ai.ops || 0);
    if (targets.length && main.ships.length >= need && years >= grace) {
      const defOf = c => { let s = 0; for (const id in e.contacts) { const k = e.contacts[id]; if (k.sys === c.sys && k.emp === c.emp && S.time - k.t < 200 * DAY) s += k.str || 0; } if (s === 0) s = c.isHome ? (ai.baseStr || 300) * (1 + 0.12 * years) : 0; return s; };
      const tc = targets.map(c => ({ c, p: findPath(S, e, main.sys, c.sys), def: defOf(c) })).filter(x => x.p && myStr > x.def * 1.4).sort((a, b) => (a.c.isHome - b.c.isHome) || a.p.length - b.p.length || b.c.pop - a.c.pop)[0];
      if (tc) {
        ai.op = { col: tc.c.id, sys: tc.c.sys, str0: myStr, t: S.time }; ai.ops = (ai.ops || 0) + 1;
        orderGoto(S, main, tc.c.sys, { type: 'body', body: tc.c.body });
        main.stance = rnd(S) < 0.5 ? 'standoff' : 'engage';
        ev(S, e.id, 'ai', 'Armada launching offensive against ' + tc.c.name, {});
        if (Object.values(S.empires[PLAYER].contacts).some(k => k.emp === e.id) || Object.keys(S.empires[PLAYER].knownCol).some(id => S.colonies[id] && S.colonies[id].emp === e.id))
          { const mine = Object.values(S.fleets).filter(f => f.emp === PLAYER && f.sys === tc.c.sys).reduce((s, f) => s + fleetStrength(S, f), 0);
            const ratio = mine > 0 ? myStr / mine : Infinity;
            ev(S, PLAYER, 'contact', 'Intelligence: a ' + e.name + ' armada of ' + main.ships.length + ' ships is on the move, likely toward ' + tc.c.name + '. ' + (ratio === Infinity ? 'We have no warships there.' : ratio > 1.5 ? 'It is about ' + ratio.toFixed(1) + '× stronger than our forces there.' : 'Our forces there are roughly a match for it.'), { interrupt: true, sys: tc.c.sys }); }
      }
    }
  }
  if (ai.op) {
    const c = S.colonies[ai.op.col];
    if (!c || c.emp === e.id) { ai.op = null; orderGoto(S, main, e.homeSys, { type: 'body', body: home.body }); return; }
    if (main.sys === c.sys) {
      if (!main.orders.length) {
        const defenders = enemyFleetsIn(S, e.id, c.sys, true).filter(g => fleetArmed(S, g));
        if (defenders.length) { defenders.sort((a, b) => dist(main.x, main.y, a.x, a.y) - dist(main.x, main.y, b.x, b.y)); main.orders = [{ type: 'attack', fleet: defenders[0].id }]; }
        else if (!orbitContested(S, c.body, e.id)) {
          const tot = drops.reduce((s, d) => s + fleetTroops(S, d), 0);
          if (tot > garrison(S, c) * 1.15) { for (const d of drops) if (!d.orders.length && fleetTroops(S, d) > 0) orderGoto(S, d, c.sys, { type: 'invade', body: c.body }); }
          if (S.time - ai.op.t > 400 * DAY) { ai.op = null; orderGoto(S, main, e.homeSys, { type: 'body', body: home.body }); }
        }
      }
    }
  }
}

function monsterThink(S, e) { /* sentinels are handled by auto-engage + leash */ }

/* ---------- Main step ---------- */
function intelReport(S) {
  const P = S.empires[PLAYER], R = S.empires[RIVAL];
  const knowsRival = Object.values(P.contacts).some(k => k.emp === RIVAL) || Object.keys(P.knownCol).some(id => S.colonies[id] && S.colonies[id].emp === RIVAL);
  if (!knowsRival) return;
  let theirs = 0, theirStr = 0, ours = 0, ourStr = 0;
  for (const id in S.fleets) { const f = S.fleets[id]; if (isStationFleet(S, f) || !fleetArmed(S, f)) continue; const n = f.ships.filter(s => shipArmed(S, S.ships[s])).length; if (f.emp === RIVAL) { theirs += n; theirStr += fleetStrength(S, f); } if (f.emp === PLAYER) { ours += n; ourStr += fleetStrength(S, f); } }
  const est = Math.max(1, Math.round(theirs * (0.8 + rnd(S) * 0.4)));
  const ratio = ourStr > 0 ? theirStr / ourStr : Infinity;
  ev(S, PLAYER, 'contact', 'Annual intelligence estimate: the ' + R.name + ' fields about ' + est + ' warships to our ' + ours + '. ' + (ratio > 1.5 ? 'They outgun us roughly ' + (ratio === Infinity ? 'completely' : ratio.toFixed(1) + ' to 1') + '. Expect an attack on our weakest colony.' : ratio > 0.8 ? 'The balance is close.' : 'We hold the advantage.'), {});
}
function battleReports(S) {
  if (!S.battles) return;
  for (const sys in S.battles) {
    const b = S.battles[sys]; if (S.time - b.t < 3 * HOUR) continue;
    const name = S.systems[sys].name;
    ev(S, PLAYER, b.killed >= b.lost ? 'kill' : 'loss', 'Battle of ' + name + ' over: ' + b.killed + ' enemy ship' + (b.killed === 1 ? '' : 's') + ' destroyed, ' + b.lost + ' of ours lost.', { sys: +sys });
    delete S.battles[sys];
  }
}
function step(S, dt) {
  S.time += dt;
  battleReports(S);
  if (S.scenario === 'skirmish' && !S.over) {
    const mine = Object.values(S.fleets).some(f => f.emp === PLAYER && f.ships.some(id => shipArmed(S, S.ships[id])));
    const theirs = Object.values(S.fleets).some(f => f.emp === RIVAL && f.ships.some(id => shipArmed(S, S.ships[id])));
    if (!mine || !theirs) { S.over = { win: !theirs && mine, msg: !theirs && mine ? 'The Hegemony battle line is destroyed or disarmed.' : 'Strike Group has been destroyed or disarmed.', skirmish: true }; ev(S, PLAYER, 'over', S.over.msg, { interrupt: true }); }
  }
  stepFleets(S, dt);
  updateDetection(S);
  stepCombat(S, dt);
  const day = Math.floor(S.time / DAY);
  while (S.day < day) {
    S.day++;
    computeRates(S);
    for (const e of S.empires) { if (e.monster) continue; dailyEconomy(S, e); dailyMaintenance(S, e); }
    dailySurvey(S);
    dailyRuins(S);
    for (const e of S.empires) if (e.ai && S.day % 3 === 0) aiThink(S, e);
    if (S.day % 365 === 180 && S.time > 2.5 * YEAR) intelReport(S);
    playerAutomation(S, S.empires[PLAYER]);
    if (!S.over && !Object.values(S.colonies).some(c => c.emp === RIVAL)) { S.over = { win: true, msg: 'The ' + S.empires[RIVAL].name + ' has no worlds left. Victory.' }; ev(S, PLAYER, 'over', S.over.msg, { interrupt: true }); }
  }
}
function advance(S, secs, opts) {
  opts = opts || {}; let rem = secs; let steps = 0; const t0 = Date.now();
  while (rem > 1e-6) {
    const cs = combatState(S);
    if (opts.stopOnCombat && cs.state === 2 && steps > 0) break;
    let dt = cs.state >= 1 ? (cs.state === 2 || cs.player ? 5 : 20) : Math.min(HOUR, cs.safe);
    if (opts.maxDt) dt = Math.min(dt, opts.maxDt);
    dt = Math.min(dt, rem);
    step(S, dt); rem -= dt; steps++;
    if (opts.stopOnInterrupt && S.interrupt) break;
    if (opts.maxSteps && steps >= opts.maxSteps) break;
    if (opts.budgetMs && (steps & 7) === 0 && Date.now() - t0 > opts.budgetMs) break;
  }
  return secs - rem;
}

/* ---------- Player commands ---------- */
const cmd = {
  queueInst(S, empId, colId, inst, qty) { const e = S.empires[empId]; e.queue.push({ id: nid(S), kind: 'inst', inst, col: colId, qty: qty || 1, progress: 0 }); },
  queueStation(S, empId, colId, designId, qty) { const e = S.empires[empId]; e.queue.push({ id: nid(S), kind: 'station', design: designId, col: colId, qty: qty || 1, progress: 0 }); },
  queueShip(S, empId, colId, designId, qty) { const e = S.empires[empId]; for (let i = 0; i < (qty || 1); i++) e.shipQueue.push({ id: nid(S), design: designId, col: colId, progress: 0 }); },
  moveQueue(S, empId, list, id, dir) { const e = S.empires[empId]; const q = e[list]; const i = q.findIndex(x => x.id === id); const j = i + dir; if (i < 0 || j < 0 || j >= q.length) return; [q[i], q[j]] = [q[j], q[i]]; },
  removeQueue(S, empId, list, id) {
    const e = S.empires[empId]; const q = e[list]; const it = q.find(x => x.id === id); if (!it) return;
    if (it.started) { const cost = list === 'queue' ? (it.kind === 'inst' ? INST[it.inst].cost : S.designs[it.design].stats.cost) : S.designs[it.design].stats.cost; addCost(e.stock, cost, 0.8); }
    e[list] = q.filter(x => x.id !== id);
  },
  research(S, empId, line, front) { const e = S.empires[empId]; e.research = e.research.filter(l => l !== line); if (front) e.research.unshift(line); else e.research.push(line); },
  unresearch(S, empId, line) { const e = S.empires[empId]; e.research = e.research.filter(l => l !== line); },
  design(S, empId, name, comps) { const e = S.empires[empId]; const role = comps.colony ? 'colonizer' : comps.survey ? 'surveyor' : comps.troops ? 'dropship' : !comps.engine ? 'station' : 'custom'; return mkDesign(S, e, name, role, comps); },
  obsolete(S, designId, v) { S.designs[designId].obsolete = v; },
  orders(S, fleetId, orders, append) { const f = S.fleets[fleetId]; if (!f) return; f.newcon = false; f._warned = 0; if (append) f.orders.push(...orders); else f.orders = orders; },
  gotoSys(S, fleetId, sysId, final, append) { const f = S.fleets[fleetId]; if (!f) return false; f.newcon = false; return orderGoto(S, f, sysId, final, append); },
  clearOrders(S, fleetId) { const f = S.fleets[fleetId]; if (f) f.orders = []; },
  stance(S, fleetId, st) { const f = S.fleets[fleetId]; if (f) f.stance = st; },
  auto(S, fleetId, v) { const f = S.fleets[fleetId]; if (f) f.auto = v; },
  setAuto(S, empId, key, v) { S.empires[empId][key] = v; },
  autoSurvey(S, fleetId, v) { const f = S.fleets[fleetId]; if (f) { f.autoSurvey = v; if (v) f.orders = []; } },
  rename(S, fleetId, name) { const f = S.fleets[fleetId]; if (f) f.name = name; },
  split(S, fleetId, shipIds) {
    const f = S.fleets[fleetId]; if (!f || !shipIds.length || shipIds.length >= f.ships.length) return null;
    const e = S.empires[f.emp];
    const g = mkFleet(S, e, f.name + ' (detached)', f.sys, f.x, f.y, { orbit: f.orbit, stance: f.stance, auto: f.auto });
    for (const id of shipIds) { f.ships = f.ships.filter(x => x !== id); S.ships[id].fleet = g.id; g.ships.push(id); }
    return g;
  },
  merge(S, intoId, fromId) {
    const a = S.fleets[intoId], b = S.fleets[fromId]; if (!a || !b || a === b || a.sys !== b.sys || dist(a.x, a.y, b.x, b.y) > 5e5) return false;
    for (const id of b.ships) { S.ships[id].fleet = a.id; a.ships.push(id); } b.ships = []; delete S.fleets[b.id]; a.newcon = false; return true;
  },
};

/* ---------- Battle scenario ---------- */
function newSkirmish(opts) {
  opts = opts || {};
  const S = newGame({ seed: opts.seed || 4242, difficulty: 'normal' });
  S.scenario = 'skirmish';
  const P = S.empires[PLAYER], R = S.empires[RIVAL];
  // a neutral, empty system one jump from Sol
  const sol = S.systems[S.ids.sol];
  const nb = sol.jps.map(j => S.systems[S.jps[S.jps[j].dest].sys]).find(sy => !Object.values(S.colonies).some(c => c.sys === sy.id) && !Object.values(S.fleets).some(f => f.sys === sy.id)) || S.systems[S.jps[S.jps[sol.jps[0]].dest].sys];
  // clear everything mobile; both sides get equal tech
  for (const id of Object.keys(S.fleets)) { const f = S.fleets[id]; if (f.emp !== SENTINEL) { for (const sid of f.ships) delete S.ships[sid]; delete S.fleets[id]; } }
  for (const e of [P, R]) { e.tech = blankTech(1); e.tech.shields = 1; e.queue = []; e.shipQueue = []; }
  P.known[nb.id] = { surveyed: true, progress: 1 }; for (const b of nb.bodies) S.bodies[b].surveyed[PLAYER] = 1; for (const j of nb.jps) P.jpKnown[j] = 1;
  const mid = nb.bodies.map(id => S.bodies[id]).filter(b => b.parent == null).sort((a, b) => a.orbit - b.orbit)[Math.min(1, nb.bodies.length - 1)];
  const c = mid ? bodyPos(S, mid) : [AU, 0];
  // Commonwealth: fast lasers + missile boats. Hegemony: slower, heavier brawlers.
  const pd = {
    lancer: mkDesign(S, P, 'Kestrel', 'frigate', { engine: 6, fuel: 3, laser: 4, armor: 10, shield: 1, sensor: 1, pd: 2 }),
    missile: mkDesign(S, P, 'Javelin', 'missile', { engine: 7, fuel: 4, launcher: 5, magazine: 5, armor: 8, sensor: 2, pd: 2 }),
  };
  const rd = {
    brawler: mkDesign(S, R, 'Monolith', 'cruiser', { engine: 8, fuel: 4, railgun: 6, laser: 2, armor: 30, shield: 2, pd: 3, sensor: 1 }),
    raider: mkDesign(S, R, 'Talon', 'frigate', { engine: 5, fuel: 3, laser: 3, launcher: 2, magazine: 2, armor: 10, pd: 1, sensor: 1 }),
  };
  const pf = mkFleet(S, P, 'Strike Group', nb.id, c[0] - 7e6, c[1], { stance: 'engage', auto: true });
  for (let i = 0; i < 4; i++) mkShip(S, P, pd.lancer, pf);
  for (let i = 0; i < 3; i++) mkShip(S, P, pd.missile, pf);
  const rf = mkFleet(S, R, 'Hegemony Battle Line', nb.id, c[0] + 7e6, c[1], { stance: 'engage', auto: true });
  for (let i = 0; i < 3; i++) mkShip(S, R, rd.brawler, rf);
  for (let i = 0; i < 2; i++) mkShip(S, R, rd.raider, rf);
  R.ai = null; // the battle line fights on its own; no strategic AI
  S.skirmish = { sys: nb.id, pf: pf.id, rf: rf.id };
  S.log = []; S.seq = 0;
  ev(S, PLAYER, 'info', 'Battle scenario: Strike Group meets a Hegemony battle line in ' + nb.name + '.', {});
  updateDetection(S);
  return S;
}

/* ---------- Save / load ---------- */
function serialize(S) { const c = Object.assign({}, S); delete c._pc; delete c._fresh; return JSON.stringify(c); }
function deserialize(str) { const S = JSON.parse(str); S._pc = null; return S; }

const api = {
  AU, DAY, YEAR, HOUR, MIN, MIN_NAMES, PLAYER, RIVAL, SENTINEL,
  TECHS, TECH_ORDER, TECH_MAX, techCost, COMP, COMP_ORDER, WEAPONS, INST, INST_ORDER, TEMPLATES,
  newGame, newSkirmish, step, __mkShip: mkShip, advance, combatState, cmd, serialize, deserialize,
  designStats, maxHull, bodyPos, colonyAt, colonyCap, colonyReq, colonyEff, colonyOutput, habCap, garrison, computeRates,
  fleetSpeed, fleetRanges, fleetStrength, fleetArmed, fleetMass, fleetTroops, isStationFleet, shipSpeed, shipSensor, alive, shipArmed,
  findPath, orderLabel, assess, sideInfo, surveyPower, orderTarget, orderEndSys, detected, enemyFleetsIn, sensorSources, templateComps, canAfford, orbitContested,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof window !== 'undefined' ? window : globalThis);
