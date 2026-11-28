(() => { const P = window.__perihelion; const S = P.S;
const hf = Object.values(S.fleets).find(f => f.name === 'Home Fleet');
document.querySelector('[data-tab=colonies]').click();
})();
