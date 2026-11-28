const Sim = require('../src/sim.js');
const S = Sim.newGame({ seed: 2024 });
Sim.advance(S, 1.5 * Sim.YEAR);
const t0=Date.now(); let n1=0,n2=0,steps=0;
const end = S.time + 0.3*Sim.YEAR;
while (S.time < end) { const cs=Sim.combatState(S).state; if(cs===1)n1++; if(cs===2)n2++; Sim.advance(S, 3600, {maxSteps:1}); steps++;
  if (cs===1 && n1===1) { for (const a of Object.values(S.fleets)) for (const b of Object.values(S.fleets)) { if (a.emp!==0||b.emp===0||a.sys!==b.sys) continue; console.log(a.name, a.orders.map(o=>o.type), 'vs', S.empires[b.emp].name, b.name, Sim.fleetArmed(S,b), (Math.hypot(a.x-b.x,a.y-b.y)/1e6).toFixed(2)+'M', 'range', Sim.fleetRanges(S,a)); } }
}
console.log('steps',steps,'state1',n1,'state2',n2,'ms',Date.now()-t0);
