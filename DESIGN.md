# Perihelion — design doc (v0.1)

An original 4X space strategy game in the spirit of Aurora 4X: realistic scale and physics-flavoured combat, but built to be readable and fun rather than a spreadsheet.

## Pillars
1. **Real scale, real time.** Kilometres, km/s, orbits that move. Travel takes days; a missile salvo takes minutes. Time runs continuously with speed controls and auto-slows when contact is made.
2. **Your designs fight, not your clicks.** Ship design decisions (range, speed, armor, sensors, missiles vs point defense) decide battles. The player sets stance and targets; the sim resolves.
3. **Building, not bookkeeping.** Empire-wide mineral stockpile and industry pool. No freighter micromanagement. Colonies matter for population, deposits and shipyards.
4. **A rival, not a sandbox.** A rival AI empire expands, researches, designs ships and attacks. Precursor ruins guarded by sentinels reward exploration.

## Map
- Sol (real planets, major moons, a few named asteroids) plus ~16 procedurally generated systems joined by jump points.
- Jump point destinations are unknown until transited. A system survey reveals body minerals and all jump points in it.
- Path orders route automatically across known jump lanes.

## Economy
- Minerals: **Metals** (hulls, armor), **Volatiles** (fuel, missiles), **Crystals** (electronics, sensors, lasers), **Exotics** (shields, advanced drives).
- Colonies: population (millions), habitability-based capacity + infrastructure, logistic growth.
- Installations: Mine, Automated Mine (no workers), Factory (industry points), Research Lab, Shipyard slipway, Infrastructure.
- Manned installations need workers; shortfall reduces efficiency.
- One global build queue (installations at a target colony; defense stations), shipyard queues per slipway for ships.

## Research
14 tech lines, levels 0–5, each level ~+30% to its stat. Some lines unlock components at level 1 (Shields). RP from labs feed a queue.

## Ships
Designs are assembled from components: engines, fuel, armor, shields, lasers, railguns, missile launchers + magazines, point defense, sensors, survey sensors, colony modules, troop bays. Stats are frozen at the tech level when designed — new tech means new (better) designs.
- Speed = 3000 × thrust / mass (km/s). Fuel is consumed while moving; refuel and rearm at own colonies.
- Stations: designs with no engines, built by industry at a colony, orbit the body and defend it.

## Combat
- Sensors detect targets at strength × √(mass/1000) Mkm. Undetected ships are invisible.
- Lasers: long range, damage falls off with range. Railguns: short-range volleys. Missiles: physical objects that fly, can run out of fuel, and are shot down by point defense. Magazines run dry.
- Hit chance drops with range and with target speed.
- Damage: shields (regenerate) → armor → internal hits that knock out random components (engines, weapons, sensors). Ship dies when structure is gone.
- Fleet stances: Engage (close to shortest weapon range), Standoff (kite at longest range), Hold, Evade.
- Invasion: troop bays land troops on an enemy colony once orbit is clear; troops vs garrison.

## Win / lose
Capture or destroy the rival's homeworld to win. Lose your homeworld and you lose.

## Roadmap ideas
Commanders with traits, diplomacy, terraforming, jump gates, salvage, more rival species, scenario editor, sound.

## Build notes (v0.1, Nov 2026)
- Live artifact: Perihelion (slug e773d3da-841d-4d60-ac5b-f9285238386e). Single self-contained HTML page.
- Source lives in this project under perihelion/src/: sim.js (DOM-free engine, testable in Node), ui.js (canvas map + panels), style.css, index.html (template). build.py inlines them into one file.
- Implemented: Sol + 15 real nearby stars (procedural planets), jump-point exploration, survey + auto-explore, 14 tech lines, 13 ship components and a live designer, stations, shipyards, global construction queue, migration, refuel/rearm/repair, sensors and fog of war, lasers/railguns/missiles/point defense, stances, invasions, precursor ruins with sentinels, rival AI (research, designs, expansion, offensives sized to garrison), save/export/import, phone layout.
- Balance knobs: AI grace period (easy 9 / normal 6 / hard 3.5 years), rival production multiplier, Earth starting installations, mineral accessibility.

## Playtest 1 (Nov 28, 2026): findings and fixes
Played seed 2024 through the real UI from 2100 to the fall of Earth (2106), plus headless "competent defender" runs.

Fixed in v0.2:
- Clicking a stack (Earth + 5 fleets) only ever selected one fleet → click now opens a picker; right-click merges orders for everything in the stack.
- Picking a fleet from a list left the panel covering the map → list picks close the panel.
- Ordering meant hunting targets on the map → "Quick orders" in the fleet inspector: Colonize (best known worlds ranked), Attack (detected enemies), Invade (with garrison odds), Go (colonies and bodies). Plus Show on map.
- Economy stalled by year 2–3 (workers ran out, industry idle, research queue empty) → manned installations need 1M workers (slipways 3M), labs give 35 RP; optional auto-build and auto-research keep things growing; survey groups start on auto-explore.
- Battles resolved inside one animation frame at high speed → time now stops at the first combat step so the slowdown applies; camera zooms to the fight; default combat speed 20 s/s; per-ship loss toasts replaced by one "Battle of X" report.
- Fleets chased scouts across the system and were absent when the armada came → auto-engaging fleets return to their post afterward (and rearm there).
- Pursuit stalemate (scout always just out of range at 20 s steps, game crawled at 9 fps) → pursuers aim deeper at fleeing targets, 5 s steps when we're involved, 14 ms frame budget.
- Surprise invasions → annual intelligence estimates from year 3; armada warnings compare strength with our local forces.
- Attack list showed enemy scouts with our own fleet names → enemy entries labeled by empire.

Still to look at:
- Mars-style small colonies fall instantly; maybe a "colony under threat" prompt with a one-click station build.
- Designer is dense for new players; consider role presets with sliders.
- Toast volume during exploration.
- Galaxy map could show rival strength and frontlines.

## Seth's notes (Nov 28, 2026) → v0.3
- Surveys now fly a route planet to planet (dwell 1.5 days ÷ survey strength per world); minerals appear as each world is visited. Survey ships skip worlds near known hostiles; if driven off they finish the survey from a distance.
- Planet panel speaks plainly: "Livable: 51% as good as Earth", "Room for people", size in Earths, what the mining bars mean.
- Send to system: fixed (opening the galaxy cleared the selected fleet). Picking a system plots the route and confirms it. Galaxy map fits the visible area.
- Build menu: panels no longer re-render under the pointer; dropdown choices persist across refreshes (also fixes Quick orders).
- Star glow no longer swallows close-in planets; each system opens zoomed to its planets.
- Refit: "Upgrade to current tech" draws Mk II in one click, retires the old class and switches unstarted builds.
- Combat: battle assessment (verdict, strength ratio, firepower/durability/reach/speed/point defense, tactical notes) in the enemy panel and beside Attack; live battle panel with Pause, Close in / Keep range / Hold, and Retreat; game pauses when an armed battle begins (setting).
- Sentinels: no longer crawl at 60 km/s (they had no fuel), but are leashed to their ruin world.
