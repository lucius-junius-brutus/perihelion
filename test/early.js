const Sim = require('../src/sim.js');
const S = Sim.newGame({ seed: +process.argv[2] || 12345 });
if (process.argv[3] !== 'idle') S.empires[0].ai = { think: 0 };
Sim.advance(S, Sim.YEAR * (+process.argv[4] || 1.5));
console.log(S.log.filter(e=>e.emp===0||e.type==='loss').map(e => (2100 + e.t / Sim.YEAR).toFixed(3) + ' [' + e.emp + '] ' + e.type + ' ' + e.msg).join('\n'));
const g = {}; for (const id in S.systems) { const s=S.systems[id]; g[s.name] = s.jps.map(j=>S.systems[S.jps[S.jps[j].dest].sys].name); }
console.log(JSON.stringify(g));
console.log('rival', S.systems[S.ids.rivalSys].name);
