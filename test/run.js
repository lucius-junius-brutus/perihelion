const Sim = require('../src/sim.js');
const seed = +process.argv[2] || 12345; const years = +process.argv[3] || 20; const bothAI = process.argv[4] !== 'idle';
const S = Sim.newGame({ seed });
if (bothAI) S.empires[0].ai = { think: 0 };
const t0 = Date.now();
let lastLog = 0;
for (let y = 1; y <= years; y++) {
  Sim.advance(S, Sim.YEAR);
  const line = S.empires.slice(0,2).map(e => {
    const ships = Object.values(S.ships).filter(s => s.emp === e.id).length;
    const cols = Object.values(S.colonies).filter(c => c.emp === e.id).length;
    const tech = Sim.TECH_ORDER.reduce((s,k)=>s+e.tech[k],0);
    return `${e.name.split(' ')[0]}: pop ${e.rates.pop.toFixed(0)} cols ${cols} ships ${ships} tech ${tech} ip ${e.rates.ip.toFixed(0)} rp ${e.rates.rp.toFixed(0)} M${Math.round(e.stock.metals)} V${Math.round(e.stock.volatiles)} C${Math.round(e.stock.crystals)} X${Math.round(e.stock.exotics)} known ${Object.keys(e.known).length} k${e.stats.killed}/l${e.stats.lost}`;
  });
  console.log('Y' + (2100 + y), line.join(' | '));
  if (S.over) { console.log('OVER', S.over); break; }
}
console.log('elapsed', (Date.now() - t0) / 1000, 's');
const types = {}; for (const e of S.log) types[e.type] = (types[e.type] || 0) + 1; console.log(types);
console.log(S.log.filter(e => ['loss','colony','ruins','ai','over','explore'].includes(e.type)).slice(-40).map(e => (2100 + e.t / Sim.YEAR).toFixed(2) + ' [' + e.emp + '] ' + e.msg).join('\n'));
