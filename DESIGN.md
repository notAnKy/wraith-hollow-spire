# WRAITH — Hollow Spire

An open-world, third-person grapple-and-glide game in the browser. You are **Wraith**, a figure in black who hunts from the rooftops of **Hollow Spire**, a rain-soaked neon city where old gothic towers stab up through a future skyline. Built entirely in code with Three.js.

Reference for the *approach* (not the look): [earthtojake/swing](https://github.com/earthtojake/swing): a procedural city, custom shaders, obsessively tuned movement and synthesized sound.

> **Rule:** Everything here is original. No existing characters, logos, names, cities or designs. Wraith and Hollow Spire are ours.

---

## 1. Pillars

1. **Movement first.** Grapple → launch → glide → dive → pull up → grapple again, without ever touching the street. If it doesn't feel great in grey boxes, no art will save it.
2. **One look, everywhere.** Every surface goes through our own shaders. No stock assets that clash.
3. **A black cut-out against neon.** Wraith is always the darkest, sharpest thing on screen.
4. **Atmosphere is gameplay.** Rain, fog and light tell you where you are and where to go.

---

## 2. Look: neon ink and rain

### Palette

| Role | Colour | Hex |
| --- | --- | --- |
| Deep shadow | Bruised indigo | `#120A24` |
| Mid shadow | Violet haze | `#3A1B5C` |
| City glow (main) | Hot magenta | `#FF2E9A` |
| City glow (warm) | Neon rose / red | `#FF4A5E` |
| Traffic / secondary | Headlight teal | `#36E0C8` |
| Highlight | Paper white | `#F6F1FF` |
| **Wraith accent** | **Hot red** (visor, emblem, wing edges, grapple line) | `#FF2438` |
| Wraith body | Void black | `#05040A` |

- Shadows are never pure black. They fall into indigo and violet. Only Wraith is near true black.
- Magenta dominates the city. Teal and red are for traffic and signals.
- Hot red is Wraith's accent: visor line, emblem, wing edges and grapple line, glowing against the black suit (changed from cyan, 2026-12-20). His eyes stay white.

### Finish

- **Painted comic surfaces:** flat colour washes, brush texture and hand-drawn hatching in shadows.
- **Ink:** dark outlines found from depth and normals, thicker up close, plus ink splatter on impacts and fast moves.
- **Misprint:** slight colour separation at the edges of the screen that grows with speed.
- **Halftone dots** in the deep shadows.
- **Speed:** motion smears, speed lines and a wider field of view as you go faster.
- **Camera:** low, wide and slightly tilted when it's dramatic.
- Bloom on neon, film grain and a vignette.

### Hollow Spire (the city)

- **The canyons:** narrow, very tall streets lined with stacks of vertical neon signs in our own made-up script and brand names.
- **The old city:** gothic cathedral towers, spires, flying buttresses and **gargoyles** (perch points) rising through the new buildings.
- **Traffic:** flying car lanes at a few heights, elevated train lines and ground traffic with streaking tail-lights.
- **Weather:** constant rain, height fog that glows from the signs below it, low clouds and searchlights sweeping the cloud base.
- **Wet ground:** streets and roofs that reflect neon as long vertical smears, the painted way rather than with true mirrors.
- **Landmarks you can steer by:** a tower in the middle of the city that is taller than everything else (**the Spire**), a river with a suspension bridge, an elevated rail loop and a blimp circling overhead.

---

## 3. The hero: Wraith

- A sleek black suit, matte with a slight sheen, that reads as one solid silhouette.
- A smooth helmet with **two glowing white eyes** and a thin ghost-cyan line around the visor.
- **Wings that snap out from the arms** as rigid, blade-like fins with a cyan edge. A short tattered cloak hangs from the shoulders and moves with cloth simulation when he's standing or perched.
- **Emblem:** a thin upside-down crescent split by one vertical slash, glowing faint cyan on the chest.
- **Personality through animation:** still and coiled when perched, explosive when he launches, controlled and predatory in a glide.

---

## 4. Movement

All numbers are starting points, to be tuned in the test area.

| Move | How it works | Starting numbers |
| --- | --- | --- |
| **Grapple** | Aim at a ledge, gargoyle or roof edge (snaps to targets near the crosshair). A line fires and pulls you in. | Range 95 m, pull up to 55 m/s |
| **Launch** | Press again as you arrive and you're thrown up and forward off the edge. Good timing gives more height. | +16 m/s up, keeps your forward speed |
| **Glide** | Open the wings in the air. Lift grows with speed; the stick bends your path but doesn't stop momentum. | Cruise about 18 m/s, sinking about 2.5 m/s |
| **Dive** | Fold the wings and drop to build speed. | Up to 50 m/s |
| **Pull up** | Open out of a dive to trade speed for height. Some speed is lost each time, so you have to keep grappling. | About 85% kept |
| **Boost** | A short thruster burst in the direction you're looking. Changes direction or saves you. | +12 m/s, 2 charges, about 3 s recharge |
| **Perch** | Land on a gargoyle or spire tip to crouch and lock on. Launches from a perch go higher. | |
| **Ground** | Run, jump, mantle ledges and roll on a hard landing. | |

### Controls (keyboard and mouse)

| Action | Key |
| --- | --- |
| Move / steer | WASD |
| Look | Mouse |
| Jump / open–close wings in the air | Space |
| Grapple | Tap E or right mouse: pull in and land on the ledge |
| Grapple launch | Hold E through the pull (or press Space while pulled): thrown up and off the ledge |
| Let go of the line | Tap E again mid-pull: keep all your speed |
| Dive | Hold Q (not Ctrl: Ctrl+W would close the tab mid-flight) |
| Boost | Shift |
| Crouch / perch | C |
| Pause | Esc |

Gamepad and touch come later and follow the same layout as swing.

---

## 5. Sound

All synthesized in code, like swing:
- Rain on different surfaces and distant traffic hum.
- Wind that builds as you dive, plus the snap of the wings opening.
- The grapple: a fire whine, a line hiss and a solid hit when it catches.
- Score: a dark synth bass with half-time drums that gets more intense with speed.

---

## 6. Tech

- **Three.js** (latest) and **Vite**, plain JavaScript modules.
- `src/core/`: loop, input, camera and settings
- `src/move/`: player physics (grapple, glide, dive, boost, perch, ground)
- `src/world/`: city generator (blocks, towers, gothic parts, signs, traffic, perch points and collision)
- `src/render/`: custom materials and the final image pass (wash, ink, halftone, misprint, bloom and grain)
- `src/fx/`: rain, fog, searchlights, ink splatter and speed lines
- `src/hero/`: the Wraith model, wings, cloak cloth and animation
- `src/audio/`: sound synthesis and mixing
- Performance target: 60 fps on a mid-range laptop. Instanced rendering for windows, signs and rain. One shared colour atlas.

---

## 7. Milestones

Each milestone is done when its last line is true.

1. **Movement test area:** grey blocks, pillars and perch posts, with grapple, launch, glide, dive, pull up, boost and a speed-aware camera.
   *Done when a lap around the test area without touching the ground feels great.*
2. **City generator:** street grid, canyon towers, gothic cathedral blocks, the Spire, the river and bridge, and perch points.
   *Done when the city is fun to cross with the movement from milestone 1.*
3. **The look:** palette, painted materials, ink outlines, fog, rain, wet reflections, neon signs, searchlights and post-processing.
   *Done when a screenshot looks like our reference art.*
4. **Wraith:** model, wing animation, cloak cloth and the poses for perch, launch, glide and dive.
   *Done when he reads as a black silhouette from any angle.*
5. **Sound:** rain, wind, grapple and the score.
6. **Goals:** a checkpoint race from the top of the Spire, then rooftop events.
   *Combat is left out until all of this feels finished.*
