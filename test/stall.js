const Sim = require('../src/sim.js');
const S = Sim.newGame({ seed: 42 }); S.empires[0].ai = { think: 0 };
let t0 = Date.now(), steps = 0, combatSteps = 0, lastReport = 0;
while (S.time < 6 * Sim.YEAR && Date.now() - t0 < 60000) {
  const cs = Sim.combatState(S);
  Sim.advance(S, cs.state ? 5 : 3600, { maxSteps: 1 }); steps++;
  if (cs.state) combatSteps++;
  if (Date.now() - lastReport > 5000) {
    lastReport = Date.now();
    // describe combat pairs
    const out = [];
    for (const a of Object.values(S.fleets)) for (const b of Object.values(S.fleets)) {
      if (a.id >= b.id || a.emp === b.emp || a.sys !== b.sys) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y); const ra = Sim.fleetRanges(S, a).max, rb = Sim.fleetRanges(S, b).max;
      if (d < Math.max(ra, rb) + 1.5e6 && (Sim.fleetArmed(S, a) || Sim.fleetArmed(S, b))) out.push(`${S.empires[a.emp].name.split(' ')[0]}:${a.name}(${a.ships.length},${a.stance},${a.orders.map(o=>o.type)}, sp${Sim.fleetSpeed(S,a).toFixed(0)}, r${ra}) vs ${S.empires[b.emp].name.split(' ')[0]}:${b.name}(${b.ships.length},${b.stance},${b.orders.map(o=>o.type)}, sp${Sim.fleetSpeed(S,b).toFixed(0)}, r${rb}) d=${(d/1e6).toFixed(2)}M det ${!!S.empires[a.emp].det[b.id]}/${!!S.empires[b.emp].det[a.id]}`);
    }
    console.log('t', (S.time / Sim.YEAR).toFixed(3), 'steps', steps, 'combat', combatSteps, 'missiles', Object.keys(S.missiles).length); console.log(out.slice(0, 6).join('\n'));
  }
}
