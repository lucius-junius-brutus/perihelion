# Perihelion

A real-time 4X space strategy game inspired by Steve Walmsley's Aurora 4X, rebuilt from scratch to be readable, playable on any computer, and fun.

You lead Earth in 2100. Survey the jump points out of Sol, colonize nearby stars, design your own warships, and out-build a rival AI empire before it takes your homeworld.

## Play

Open `docs/index.html` in any modern browser (Mac, Windows, Linux, iPad). No install, no server.
If GitHub Pages is enabled for the `docs/` folder, it is also playable at `https://<user>.github.io/perihelion/`.

## Features

- **Real scale**: Sol's actual planets and major moons, plus 15 real nearby stars with generated planets, linked by jump points. Orbits move; distance is in km and AU.
- **Economy**: mines, automated mines, factories, labs, shipyard slipways, habitat domes. Empire-wide mineral stockpile (metals, volatiles, crystals, exotics), worker limits, population growth and migration.
- **Research**: 14 fields, five levels each.
- **Ship designer**: 13 components with live stats (speed = thrust ÷ mass, endurance, firepower, sensors, cost, build time). Designs freeze the tech they were drawn with; refit as you advance.
- **Combat**: sensors and fog of war, lasers with range falloff, railgun volleys, missiles in flight vs point defense, shields → armor → component damage, fleet stances (engage, standoff, hold, evade), orbital stations, troop invasions.
- **Exploration**: system surveys, unexplored jump points, auto-explore for survey ships, precursor ruins guarded by sentinels.
- **Rival AI**: researches, redesigns, expands, scouts, and launches invasions sized to your defenses.
- Auto-pause on contact, auto-slowdown in battle, objectives checklist, in-game guide, save/export/import, phone layout.

## Project layout

| Path | What it is |
| --- | --- |
| `src/sim.js` | Simulation engine. No DOM; runs in Node for testing. |
| `src/ui.js` | Canvas maps, panels, inspector, input, game loop. |
| `src/style.css` | Styles. |
| `src/index.html` | Page template. |
| `build.py` | Inlines the sources into one self-contained `docs/index.html`. |
| `test/` | Headless simulation runs and browser screenshot scripts. |
| `DESIGN.md` | Design document and roadmap. |

## Build and test

```sh
python3 build.py          # writes docs/index.html
node test/run.js 12345 20 # 20-year AI-vs-AI headless run
node test/run.js 12345 15 idle   # rival vs a passive player
```

## Credits

Inspired by Aurora 4X by Steve Walmsley. Perihelion shares no code or assets with it.
