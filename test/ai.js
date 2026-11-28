const Sim = require('../src/sim.js');
const S = Sim.newGame({ seed: 12345 });
for (let y=1;y<=8;y++){ Sim.advance(S, Sim.YEAR);
const e=S.empires[1]; const ai=e.ai; const main=S.fleets[ai.main];
console.log(2100+y, 'main', main&&main.name, main&&main.ships.length, main&&S.systems[main.sys].name, main&&JSON.stringify(main.orders), 'str', main&&Sim.fleetStrength(S,main).toFixed(0), 'op', JSON.stringify(ai.op), 'knownCol', Object.keys(e.knownCol).map(id=>S.colonies[id]&&S.colonies[id].name));
const fl=Object.values(S.fleets).filter(f=>f.emp===1).map(f=>f.name+':'+f.ships.length+'@'+S.systems[f.sys].name+(f.orders.length?'*':''));
console.log('  ', fl.join(', '));
const cs=Object.values(e.contacts).filter(c=>c.emp===0).map(c=>S.systems[c.sys].name+' str '+(c.str||0).toFixed(0)); console.log('  contacts', cs.join('; '));
}
