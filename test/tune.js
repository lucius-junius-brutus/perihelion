const Sim = require('../src/sim.js');
function run(nb, nr, stance, seed) {
  const S = Sim.newSkirmish({ seed }); const k = S.skirmish; const R = S.empires[1]; const rf = S.fleets[k.rf];
  for (const id of rf.ships.slice()) delete S.ships[id]; rf.ships = [];
  const [bd, rd] = R.designs.slice(-2).map(id => S.designs[id]);
  for (let i = 0; i < nb; i++) Sim.__mkShip(S, R, bd, rf);
  for (let i = 0; i < nr; i++) Sim.__mkShip(S, R, rd, rf);
  S.fleets[k.pf].stance = stance; let n = 0;
  while (!S.over && n++ < 3000) Sim.advance(S, 60);
  const p = S.fleets[k.pf], r = S.fleets[k.rf];
  return { win: !!(S.over && S.over.win), ps: p ? p.ships.length : 0, rs: r ? r.ships.filter(id => Sim.shipArmed(S, S.ships[id])).length : 0, ratio: 0 };
}
module.exports = run;
if (require.main === module) {
  for (const nb of [2, 3]) for (const nr of [2, 4, 6, 8]) {
    const out = ['engage', 'standoff'].map(st => { let w = 0, ps = 0, rs = 0; for (const seed of [11, 12, 13]) { const r = run(nb, nr, st, seed); w += r.win; ps += r.ps; rs += r.rs; } return st + ' wins ' + w + '/3 (ours left ' + (ps / 3).toFixed(1) + ', theirs ' + (rs / 3).toFixed(1) + ')'; });
    console.log('brawlers', nb, 'raiders', nr, '|', out.join(' | '));
  }
}
