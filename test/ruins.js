const Sim = require('../src/sim.js');
const S = Sim.newGame({ seed: 777 });
const P = S.empires[0];
const sent = Object.values(S.fleets).find(f => f.emp === 2);
const b = S.bodies[sent.home];
// kill sentinels
for (const id of sent.ships.slice()) { const sh = S.ships[id]; sh.structure = 0; }
for (const id of sent.ships.slice()) delete S.ships[id]; delete S.fleets[sent.id];
const sv = Object.values(S.fleets).find(f => f.emp === 0 && f.name === 'Survey Group 1');
P.known[b.sys] = { surveyed: true, progress: 1 }; b.surveyed[0] = 1;
const p = Sim.bodyPos(S, b); sv.sys = b.sys; sv.x = p[0] + 5e6; sv.y = p[1]; sv.orbit = null;
sv.orders = [{ type: 'body', body: b.id }];
const before = JSON.stringify(P.tech);
Sim.advance(S, 5 * Sim.DAY);
console.log(b.ruinsTaken, before, JSON.stringify(P.tech));
console.log(S.log.filter(e => e.type === 'ruins').map(e => e.msg));
