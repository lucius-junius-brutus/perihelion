import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file:///home/claude/perihelion/dist/index.html'); await pg.wait_for_timeout(500)
        await pg.click('#ng-go'); await pg.wait_for_timeout(300)
        t = await pg.evaluate("(()=>{const {S,Sim}=window.__perihelion; S.empires[0].ai={think:0}; const t0=performance.now(); Sim.advance(S, 12*Sim.YEAR); return [performance.now()-t0, Object.keys(S.ships).length, Object.keys(S.fleets).length]})()")
        print('presim ms, ships, fleets', t)
        await pg.evaluate("(()=>{const {UI}=window.__perihelion; UI.autoPause=false; window.__frames=0; const f=()=>{window.__frames++; requestAnimationFrame(f)}; requestAnimationFrame(f);})()")
        t0 = await pg.evaluate("window.__perihelion.S.time")
        await pg.click('[data-sp="6"]')
        await pg.wait_for_timeout(5000)
        r = await pg.evaluate("[window.__perihelion.S.time, window.__frames, window.__perihelion.Sim.combatState(window.__perihelion.S).state]")
        print('game days advanced in 5s:', (r[0]-t0)/86400, 'fps', r[1]/5, 'combat', r[2])
        await pg.keyboard.press('g'); await pg.wait_for_timeout(500)
        await pg.screenshot(path='test/p_gal.png')
        print('\n'.join(errs) or 'no errors')
        await b.close()
asyncio.run(main())
