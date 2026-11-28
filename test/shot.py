import sys, asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        w, h = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (1440, 900)
        pg = await b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1, is_mobile=w<700, has_touch=w<700)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append('console:'+m.text) if m.type=='error' else None)
        await pg.goto('file:///home/claude/perihelion/dist/index.html')
        await pg.wait_for_timeout(800)
        await pg.screenshot(path='test/s0_title.png')
        await pg.click('#ng-go'); await pg.wait_for_timeout(600)
        await pg.screenshot(path='test/s1_sol.png')
        script = sys.argv[3] if len(sys.argv) > 3 else ''
        if script:
            await pg.evaluate(open(script).read())
            await pg.wait_for_timeout(1200)
        await pg.screenshot(path='test/s2.png')
        print('\n'.join(errs) or 'no errors')
        await b.close()
asyncio.run(main())
