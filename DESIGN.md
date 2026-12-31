# WRAITH — Hollow Spire

An open-world, third-person grapple-and-glide game in the browser. You are **Wraith**, a figure in black who hunts from the rooftops of **Hollow Spire**, a neon island city where old gothic towers stab up through a modern skyline. Built entirely in code with Three.js.

Reference for the *approach* (not the look): [earthtojake/swing](https://github.com/earthtojake/swing): a procedural city, custom shaders, obsessively tuned movement and sound made in code.

> **Rule:** Everything here is original. No existing characters, logos, names, cities or designs. Wraith and Hollow Spire are ours.

---

## 1. Pillars

1. **Movement first.** Grapple → launch → glide → dive → pull up → grapple again, without ever touching the street. If it doesn't feel great, no art will save it.
2. **One look, everywhere.** Every surface goes through our own shaders. No stock assets that clash.
3. **A black figure and a red cape against neon.** You can find Wraith on screen from any angle, at any distance.
4. **The sky is a compass.** The big moon and the ember horizon are always on the same side, so light tells you which way you're facing.
5. **Smooth on ordinary laptops.** A better picture never costs frames.

---

## 2. Look: neon ink under a harvest moon

### Palette

| Role | Colour | Hex |
| --- | --- | --- |
| Deep shadow | Bruised indigo | `#120A24` |
| Mid shadow | Violet haze | `#3A1B5C` |
| City glow (main) | Hot magenta | `#FF2E9A` |
| City glow (warm) | Neon rose / red | `#FF4A5E` |
| Moonlight, horizon | Ember orange | `#FF8A4A` |
| Secondary | Teal | `#36E0C8` |
| Highlight | Paper white | `#F6F1FF` |
| **Wraith accent** | **Hot red** (cape, visor, emblem, wing edges) | `#FF2438` |
| Wraith body | Void black | `#05040A` |

- Shadows are never pure black. They fall into indigo and violet. Only Wraith's suit is near true black.
- Warm against cold: ember light on the moon's side of everything, violet on the other.
- Hot red belongs to Wraith: cape, visor, emblem, wing edges, trails. His eyes stay white. Other suits bring their own accent for the visor, emblem, wing edges, swing line and trails, but he starts in red and black, and that look is the game's face.

### Finish

- **Flat colour in bands**, with hatching in the shade. No smooth photoreal shading.
- **Ink:** dark outlines found from depth and normals, thicker up close.
- **Real shadows:** the towers throw long hard shadows from the moon across walls, roofs and streets. In the streets the city's own glow keeps the shade from going dead.
- **Glass:** windows facing the moon hold the ember sky, cut off where a shadow falls. Some buildings blaze with light and some are nearly dark, so the skyline has big shapes in it.
- **Halftone dots** in the deep shadows, slight colour misprint toward the edges of the screen, film grain, a vignette and bloom on the neon.
- **Speed:** thin, short speed lines, a wider lens and red trails off the hands. They must never block the view.
- **Impacts:** a jagged drawn shock ring and puffs of dust.

### Hollow Spire (the city)

- **The canyons:** narrow, very tall streets lined with stacks of vertical neon signs in our own made-up script and brand names.
- **The old city:** gothic cathedral towers, spires, flying buttresses and **gargoyles** (perch points) rising through the new buildings.
- **Traffic:** cars, taxis, vans and pickups in the streets, parked along the kerbs, and running as streams of white and red light when seen from above. People on the pavements.
- **Weather:** a clear night with drawn, cut-out clouds. Rain is a setting, off by default.
- **The edge:** water all round, with bridges, cranes, parks and trees.
- **Landmarks you can steer by:** **the Spire** in the middle, taller than everything else, the cathedral, the bridges and the moon.

---

## 3. The hero: Wraith

- A sleek black suit, lit from behind on both sides so its outline always reads.
- A smooth helmet with **two glowing white eyes** and a thin red line round the visor.
- **A long red cape**, wine-dark inside, cut into five blades at the hem. It's real cloth: it streams in a fall, fills like a sail when he brakes and settles when he lands.
- **Wings that snap out from the arms** as rigid, blade-like fins with a red edge, only while gliding.
- **Emblem:** a thin upside-down crescent split by one vertical slash.
- **Personality through animation:** coiled when perched, explosive when he launches, controlled and predatory in the air.

### Falling

A fall is a small performance, never one held pose:

1. **Leap:** arms thrown forward, back arched, legs trailing.
2. **Float:** a beat of weightlessness at the top.
3. **Belly down:** he tips over and spreads out, shivering in the wind, leaning into every turn.
4. **Plunge:** head first, arms back, if you look down or fall for long.
5. **Brace:** near the ground he somersaults to get his feet under him.
6. **Landing:** a roll that keeps his speed if he's moving, a one-fist slam if he's not.

The leading side changes from fall to fall, and springs carry him between poses so nothing snaps.

---

## 4. Movement

The numbers live in `TUNE` in `src/move/player.js`; these are the ones to know.

| Move | How it works | Numbers |
| --- | --- | --- |
| **Swing** | Hold E in the air. The line picks a good grip ahead of you; let go on the way up. A well-timed release is PERFECT and adds speed. | About 30 m/s on average, 41 at the peak |
| **Zip** | E on the ground: pulled up to the ledge you aim at. | Reach 160 m, up to 38 m/s |
| **Launch** | Hold E or press Space as you arrive: thrown up and off the edge. | 18 m/s up, 22 if perfect |
| **Jump** | Higher the longer you hold. A press just before landing still counts. | 1.35 to 2.3 m |
| **Wall run** | Hold forward into a wall. Square on goes up, at an angle goes along. Reaching the top vaults you onto the roof. | 0.95 s up (about 8 m), 1.6 s along |
| **Wall kick** | Space on a wall. | 9.5 m/s out, 11.5 up |
| **Fall** | Real air drag, so falling speed levels off by itself. | 41 m/s, plunging 56, braking 21 |
| **Glide** | Space opens the wings. Dive for speed, pull up for height. | Cruises around 20 m/s, dives past 45 |
| **Boost** | A short burst where you're looking. | +12 m/s, 2 charges, 3 s each |
| **Landing** | From 27 m/s down: a roll if you're moving, a slam and a half-second pause if you're not. | |

### Races and style

- **Gates:** three red crescent blades turning round an open middle, 7.4 m in radius. The next one shows dimmer behind it and the last one is gold. They draw him in gently over the last 44 m.
- **A miss costs 2 seconds** and the race goes on. Nobody should ever have to turn round.
- **The ghost** is your best run in flat red printer's dots, using the same animation as Wraith. It fades out right in front of the camera.
- **Medal times** were set from test runs by a simple bot, so expect to adjust them once people play. They're in `src/race/routes.js`.
- **Style** builds with different moves and burns away in a few seconds. Full style adds 5 m/s to the speed limit and makes boosts recharge 2.5 times faster. Crashing halves it, water empties it.

### The living city

- **The signal:** a red three-bladed W in printer's dots high over a crossing, on a thin red beam. It grows with distance, so it reads the same from anywhere. It first lights after 7 seconds of roaming, then 22 seconds after each event. It never nags: ignore it and it just stays lit.
- **It begins when he arrives**, within 58 m, and lasts 90 seconds.
- **Teal is the runaway's colour**, as red is his: the car's glow, the drone's eye, the trail and the arrow.
- **The car** takes three hits on the roof. Each throws him 19 m/s back up, high enough for a new line, and the driver bolts at 33 m/s for a moment. The last hit slows time for a beat, unless Reduced Motion is on.
- **The drone** dodges twice, then has nothing left.
- **Both wait for you.** They do about 23 m/s with him close, slower than a good swing, and 7 to 8 when he's far behind. A fall near the target is drawn gently onto it, scaled by the Swing Assist setting.
- **Difficulty** was set with a simple bot, like the medal times: expect to adjust it once people play.

### Torn pages and the wardrobe

- **40 pages** torn from a comic: about ten easy ones near the Spire, the rest further out. The first hangs in the air right in front of the start. They grow with distance so they can be spotted, and rustle when he's close.
- **No list, no map.** Stand still for 1.6 seconds and the arrow points to the nearest one.
- **7 capes and 6 suits**, one of each from the start. Pages unlock most of them (3, 6, 10, 15, 20, 25, 30 and 40); the rest take 3 drones, 3 getaway cars or gold in all three races. Something new comes after the first three pages, so it's clear early what they're for.
- **Clothes are only clothes.** They never change speed, times or ghosts.
- **Every piece is its own idea**, not a recolour: a different hem, dots, a burning edge, stars, ink hatching, a thin line down the side. Lines stay thin and calm: he is drawn, not lit up like a sign.

Principles:

- **Momentum is earned and kept.** Nothing sets your speed outright; moves add to it, drag and mistakes take it away.
- **Forgiving timing.** Early presses are remembered, grips are chosen for you.
- **The camera sells the speed.** It closes in on a plunge, leans into swings, changes shoulder along a wall, and never goes through one. The Reduced Motion setting turns off the shake, the roll and the lens changes.

Controls are in the [README](README.md).

---

## 5. Sound

Everything is made in code and kept quiet: air that rises gently with speed, cloth, footsteps, the line, landings, the far-off city. Soft, natural noise and thumps. No harsh synths.

### Music

A small night-time band in D minor, 108 beats a minute: upright bass, brushes, vibraphone, plucked and bowed strings, low drums.

- **Speed brings the players in**, one at a time: a few vibraphone notes when he stands still, then bass, brushes, kick, plucked strings, low drums, and a bowed line at full speed. It rises in a second or two and falls slowly, so one bad landing doesn't stop the band. Style adds a little.
- **A dive empties it.** Falling faster than 27 m/s shuts everything down to a rumble and the wind. When he pulls out, everyone lands together on the next beat.
- **Races and city events** never drop below the middle. Menus are nearly silent and pausing muffles it.
- It sits under the other sounds, and has its own slider.

---

## 6. Tech

Three.js (WebGPU) and Vite, plain JavaScript modules. The code map, the performance budget and the known traps are in [CLAUDE.md](CLAUDE.md).

Target: 60 fps on a mid-range laptop.

---

## 7. Next

- **Races:** an online leaderboard and links to challenge a friend's ghost.
- Combat stays out until all of this feels finished.
