const Sim = require('../src/sim.js');
const S = Sim.newGame({ seed: +process.argv[2] || 777 });
for (const f of Object.values(S.fleets)) if (f.emp === 0 && f.name.startsWith('Survey')) Sim.cmd.autoSurvey(S, f.id, true);
for (let q = 1; q <= 8; q++) { Sim.advance(S, Sim.YEAR / 4);
  const e = S.empires[0];
  console.log('Q' + q, 'known', Object.keys(e.known).length, 'surveyed', Object.values(e.known).filter(k => k.surveyed).length, 'explored jps', Object.keys(e.jpExplored).length,
    Object.values(S.fleets).filter(f => f.emp === 0 && f.name.startsWith('Survey')).map(f => f.name + '@' + S.systems[f.sys].name + (f.autoSurvey ? '(auto)' : '') + (f.orders[0] ? ':' + f.orders[0].type : '')).join(' '), 'lost', e.stats.lost);
}
console.log(S.log.filter(e => e.emp === 0 && ['loss', 'ruins', 'contact', 'fleet'].includes(e.type)).map(e => (2100 + e.t / Sim.YEAR).toFixed(2) + ' ' + e.msg).join('\n'));
