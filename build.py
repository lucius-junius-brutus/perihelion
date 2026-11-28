import pathlib
r=pathlib.Path(__file__).parent/'src'
h=(r/'index.html').read_text()
h=h.replace('/*STYLE*/',(r/'style.css').read_text()).replace('/*SIM*/',(r/'sim.js').read_text()).replace('/*UI*/',(r/'ui.js').read_text())
out=pathlib.Path(__file__).parent/'docs'; out.mkdir(exist_ok=True)
(out/'index.html').write_text(h); print('built', len(h)//1024, 'KB')
