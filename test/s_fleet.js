(() => { const { S, UI, Sim } = window.__perihelion;
const hf = Object.values(S.fleets).find(f => f.name === 'Home Fleet');
// pick fleet via UI path
document.querySelector('[data-tab=fleets]').click();
const row = document.querySelector('[data-fl="'+hf.id+'"]'); row.click();
document.querySelector('[data-tab=fleets]').click();
// right click on Mars
const mars = Object.values(S.bodies).find(b=>b.name==='Mars');
const c = UI.cams[UI.sysId];
const cv = document.querySelector('#cv'); const r = cv.getBoundingClientRect();
const p = Sim.bodyPos(S, mars);
const x = r.width/2 + (p[0]-c.x)*c.s, y = r.height/2 + (p[1]-c.y)*c.s;
window.__xy=[x,y];
})();
