import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file:///home/claude/perihelion/dist/index.html'); await pg.wait_for_timeout(500)
        await pg.screenshot(path='test/m0.png')
        await pg.tap('#ng-go'); await pg.wait_for_timeout(400)
        await pg.evaluate("(()=>{const {S}=window.__perihelion; const hf=Object.values(S.fleets).find(f=>f.name==='Home Fleet'); document.querySelector('[data-tab=fleets]').click(); document.querySelector('[data-fl=\"'+hf.id+'\"]').click();})()")
        await pg.wait_for_timeout(500)
        await pg.screenshot(path='test/m1.png')
        await pg.tap('[data-tab=colonies]'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='test/m2.png')
        print('\n'.join(errs) or 'no errors')
        await b.close()
asyncio.run(main())
