import sys, asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file:///home/claude/perihelion/dist/index.html'); await pg.wait_for_timeout(500)
        await pg.click('#ng-go'); await pg.wait_for_timeout(400)
        await pg.evaluate(open('test/s_battle.js').read())
        await pg.evaluate("document.querySelector('#obj').hidden=true")
        await pg.click('[data-sp="1"]')
        await pg.wait_for_timeout(500); await pg.click('[data-sp="1"]')
        for i in range(5):
            await pg.wait_for_timeout(2500)
            st = await pg.evaluate("(()=>{const {S}=window.__perihelion;return [S.time, Object.keys(S.missiles).length, Object.values(S.fleets).filter(f=>f.emp==2).map(f=>f.ships.length), (S.fleets[window.__sel]||{ships:[]}).ships.length, document.querySelector('#banner').textContent, document.querySelector('#speeds .on')&&document.querySelector('#speeds .on').textContent]})()")
            print(st)
            await pg.screenshot(path=f'test/b{i}.png')
        print('\n'.join(errs) or 'no errors')
        await b.close()
asyncio.run(main())
