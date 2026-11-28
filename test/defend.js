// A competent defender: keeps building warships at every slipway, keeps fleets home on engage.
const Sim = require('../src/sim.js');
const seed = +process.argv[2] || 2024, diff = process.argv[3] || 'normal';
const S = Sim.newGame({ seed, difficulty: diff });
const P = S.empires[0];
const home = Object.values(S.colonies).find(c => c.emp === 0 && c.isHome);
let y = 0;
for (let m = 1; m <= 12 * 14 && !S.over; m++) {
  Sim.advance(S, Sim.YEAR / 12);
  // keep yards busy with current best designs
  if (P.shipQueue.length < home.inst.shipyard + 1) {
    const roles = ['missile', 'frigate', 'missile', 'cruiser'];
    const r = roles[m % roles.length]; const comps = Sim.templateComps(P, r);
    const d = Sim.cmd.design(S, 0, r + '-' + m, comps);
    Sim.cmd.queueShip(S, 0, home.id, d.id, 1);
  }
  if (m % 12 === 0) { if (home.inst.shipyard < 6) Sim.cmd.queueInst(S, 0, home.id, 'shipyard', 1); }
  if (m % 12 === 0) {
    const war = n => Object.values(S.ships).filter(s => s.emp === n && Sim.shipArmed(S, s)).length;
    console.log('Y' + (2100 + m / 12), 'ours', war(0), 'theirs', war(1), 'k/l', P.stats.killed + '/' + P.stats.lost, 'cols', Object.values(S.colonies).filter(c => c.emp === 0).length, 'ip', P.rates.ip | 0);
  }
}
console.log(S.over || 'survived');
console.log(S.log.filter(e => e.emp === 0 && /Battle of|Intelligence|fallen|intelligence/.test(e.msg)).map(e => (2100 + e.t / Sim.YEAR).toFixed(2) + ' ' + e.msg).join('\n'));
