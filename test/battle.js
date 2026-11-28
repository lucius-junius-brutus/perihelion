const Sim = require('../src/sim.js');
const S = Sim.newGame({ seed: 2024 });
Sim.advance(S, 5.9 * Sim.YEAR);
let inC = false, t0 = 0;
const end = S.time + 0.4 * Sim.YEAR;
while (S.time < end && !S.over) {
  const cs = Sim.combatState(S).state;
  if (cs === 2 && !inC) { inC = true; t0 = S.time; console.log('combat start', ((S.time) / Sim.YEAR + 2100).toFixed(4), 'missiles', Object.keys(S.missiles).length); }
  if (cs !== 2 && inC) { inC = false; console.log('combat end, lasted', (S.time - t0).toFixed(0), 's'); }
  Sim.advance(S, cs === 2 ? 5 : 3600, { maxSteps: 1 });
}
console.log(S.log.filter(e => e.emp === 0 && (e.type === 'loss' || e.type==='kill')).slice(0, 12).map(e => (e.t / Sim.YEAR + 2100).toFixed(5) + ' ' + e.msg).join('\n'));
