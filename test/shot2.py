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
        await pg.evaluate(open('test/s_fleet.js').read()); await pg.wait_for_timeout(300)
        x,y = await pg.evaluate('window.__xy')
        box = await pg.locator('#cv').bounding_box()
        await pg.mouse.click(box['x']+x, box['y']+y, button='right'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='test/f1_ctx.png')
        # choose "Move to Mars"
        await pg.click('#ctx button >> nth=0'); await pg.wait_for_timeout(200)
        # press play at 1d for 2 seconds
        await pg.click('[data-sp="4"]'); await pg.wait_for_timeout(2000); await pg.click('#pp')
        await pg.screenshot(path='test/f2_moving.png')
        await pg.keyboard.press('g'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='test/f3_galaxy.png')
        await pg.click('[data-tab=designs]'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='test/f4_designs.png')
        await pg.click('[data-tab=research]'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='test/f5_research.png')
        print('\n'.join(errs) or 'no errors')
        await b.close()
asyncio.run(main())
