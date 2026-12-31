# Wraith: Hollow Spire

A third-person grapple, swing and glide game in the browser. Three.js r187 (WebGPURenderer, TSL shaders), Vite, plain JavaScript modules. No framework, no test runner.

Read [DESIGN.md](DESIGN.md) for what the game should look and feel like. This file is about working on the code.

## Commands

```
npm install
npm run dev      # http://localhost:5173
npm run build    # to dist/
npm run preview  # serve dist/
```

Every push to `main` deploys to https://wraith-hollow-spire.vercel.app/.

## Rules

- **Commits and pushes are the owner's.** Prepare the change and hand over the commands. Never add AI attribution or co-authors to commits, pull requests or files.
- **Everything is original.** No existing characters, logos, cities or names, in the game or in its text.
- **One drawn look.** Flat colour bands, ink outlines, halftone. Nothing photoreal, no stock-looking 3D.
- **Nothing may block the view.** Speed lines and trails stay thin and short. Sounds stay quiet and natural: no harsh synths.
- **Works on ZQSD and WASD.** Read physical keys (`e.code`); show labels through `src/ui/keys.js`.
- **Smooth beats pretty.** Measure before and after any visual change.
- **Test on both kinds of graphics card**, integrated (Intel) and dedicated (NVIDIA), before calling a visual change done. They round numbers differently: flashing windows once shipped because only Intel was checked.

## Where things are

| Path | What it does |
|---|---|
| `src/main.js` | Loading, the frame loop, settings, and what each player event triggers (sound, camera, effects) |
| `src/render/assets.js`, `src/ui/loading.js` | The download; the loading bar and the time left |
| `tools/pack-assets.py` | Packs the models and clips the game uses into `src/assets/` |
| `src/core/input.js`, `src/core/gamepad.js` | Keyboard and mouse; the gamepad, which presses the same keys and adds two sticks |
| `src/core/touch.js`, `src/core/device.js` | Touch controls; is this a phone |
| `src/move/player.js` | All movement. **Every number that changes the feel is in `TUNE` at the top** |
| `src/move/swing.js` | The swing rope and how grips are chosen |
| `src/hero/actor.js` | How he carries himself: picks and blends poses, leans, somersaults, lands |
| `src/hero/poses.js` | The poses, as directions per limb |
| `src/hero/cape.js` | Cape cloth, 99 points on the processor |
| `src/hero/wraith.js` | The model, its clips, the wings |
| `src/core/camera.js` | Follow camera: collision, shoulder, field of view, roll |
| `src/render/ink.js` | The light every surface shares: moon, sky, the 8 nearest neon lights |
| `src/render/shade.js` | The moon's shadows, baked once at load |
| `src/render/still.js` | Skips per-frame checks on things that never move |
| `src/render/merge.js`, `chunks.js` | Merge static props, split big batches into tiles, swap far cars and trees |
| `src/render/city-materials.js` | Building, street and park shaders |
| `src/render/pipeline.js` | Quality presets and the final image: ink edges, bloom, halftone, grain, speed lines |
| `src/render/fx.js` | Shock rings, dust, hand trails |
| `src/render/sky.js` | Sky, moon, clouds, fog colour |
| `src/world/course.js` | Builds the city: blocks, boxes for collision, everything added to the scene |
| `src/race/routes.js` | The races: gates, start, medal times. **Raise `v` when a route changes**, so old times and ghosts are dropped |
| `src/race/race.js` | Countdown, clock, gate and miss detection, the pull toward a gate, saved bests |
| `src/race/ghost.js` | Records a run 20 times a second and plays it back through a second `WraithModel` |
| `src/race/combo.js` | Style: what each move is worth, `player.heat` |
| `src/race/gates.js`, `src/ui/racehud.js` | How the gates look; clock, arrow and style meter on screen |
| `src/city/events.js` | What happens while you roam: when the signal lights, when an event starts, the clock, saved bests |
| `src/city/chase.js`, `drone.js` | The getaway car with its patrol cars; the drone. **Their difficulty is in `CHASE` and `DRONE` at the top** |
| `src/city/path.js`, `signal.js`, `ribbon.js` | A route through the streets, made up as it goes; the mark in the sky; the teal trail |
| `src/ui/cityhud.js` | Name, clock, pips and the line of advice |
| `src/city/pages.js` | The 40 torn pages: where they are (`SPOTS`), how they look, picking them up |
| `src/hero/looks.js`, `src/ui/wardrobe.js` | Every cape and suit, what each one asks for, what he wears; the wardrobe panel |
| `src/audio/sound.js` | Every sound, made in code |
| `src/audio/music.js` | The music: instruments (`makeSamples`), the notes (`BARS`, `TUNE`, `LINE`), and at what speed each one joins (`LAYERS`) |

The world is the same on every load (seeded random). Collision is axis-aligned boxes in `world.boxes`. Physics steps at 120 Hz; yaw 0 looks down -Z; 1 unit is 1 m.

## Things that bite

- **Per-object values in shaders need `flatAttribute`** (`src/render/flat.js`), not `attribute`, when they feed a hash. Interpolation noise gets multiplied by 43758 and the result flickers on NVIDIA.
- **`still()` is a promise.** A mesh marked still may never move or change its material or geometry afterwards. Any uniform its material reads that does change must be in the shared group (`.setGroup(renderGroup)`), as in `ink.js`. Batches from `chunked()` are marked for you.
- **The gamepad goes through `Input`.** Its buttons are key codes in `input.pad` (`PLAY_KEYS`), kept apart from `input.down`, which is cleared when the mouse is let go. Ask `isDown` and `wasPressed`, never `down`. Playing on a gamepad has no mouse lock, so never treat "not locked" as paused. Menus get theirs through `Menu.pad()`: a new panel or setting must work there too. Names on screen come from `btn()` in `keys.js`.
- **Phones.** `phone` (`device.js`) is decided once at load and only makes the drawing lighter: bigger merged tiles, thin far details hidden (`hideFar` in `chunks.js`), fewer people. Never branch on it in movement, collision or races, or times stop being comparable. `body.touch` is separate: it follows the last thing used and drives the layout. Add `?phone=1` to the address to get the phone version on a computer.
- **Test real touch events.** Send them through the browser's debugging protocol (`Input.dispatchTouchEvent`; for `touchEnd`, list the finger being lifted), sideways and upright. Also try without WebGPU, and with WebGPU's optional features removed: some Android phones have only those.
- **The ghost reads a stand-in player.** If the hero model starts using a new field of `player`, add it to `Recorder` and `Ghost` in `ghost.js` too.
- **City events are built before `inkScene`** and stay in the scene, hidden, so the warm-up draws them. They roll their own dice (`City.random`), never `Math.random`, or the rest of the game stops playing out the same way twice.
- **The chase talks to the traffic through `world.guests`:** `avoid` is what cars pull over for, `boxes` is what the stopped car adds to collision. Both are refilled every frame. `StreetPath` only uses streets -8 to 7, which are clear down the middle: check again if something is built in a road.
- **`SPOTS` in `pages.js` is saved by position in the list.** Never reorder it or remove from it: add at the end. If a building moves, check that no page is now inside a wall.
- **Clothes only set uniforms** (`dress()` in `wraith.js` and `cape.js`). A new look must not need a new material, or changing clothes would stall the game. Anything that glows in his accent colour goes in `model.glow`.
- **Music has its own dice**, like the city. It plans notes 0.32 s ahead, so a slow frame doesn't break the beat. To check a change without ears, render it with an `OfflineAudioContext` and measure tuning, peak and loudness: plucked strings go flat if the loop's filter delay isn't subtracted.
- **After teleporting him**, use `player.place()`: it emits `reset`, which re-hangs the cape and turns the camera.
- **First sight costs a pause.** A shader or shape the graphics card meets mid-game stalls it for 50 to 250 ms. The loading step in `main.js` therefore draws everything once, hidden and off-screen things included. Have new meshes in the scene before it runs, even if hidden. Shaders are built with `post.prepare()`, not `renderer.compileAsync(scene)`, which builds them for the wrong target.
- **The game only loads `src/assets/city.glb` and `hero.glb`** (about 3 MB sent, down from 48). The originals in `public/assets/` are the source and nothing loads them. To use another model, or a clip that is not in `CLIPS`, add it in `tools/pack-assets.py` and run `python tools/pack-assets.py` (needs Pillow). Only colour maps are kept, because the ink look ignores the rest.
- **Bones bent on top of a clip must be reset first.** Three.js leaves a bone alone when its clip value has not changed since the last frame, so anything added after `mixer.update()` piles up: his spine once wound round and round. `WraithModel.clean` puts the bones back each frame. A bone posed by our code must be in `this.bones`. Check animation changes in motion and paused in mid-air, never from single pictures.
- **The canvas is hidden while `body.loading` is set**, because the warm-up draws the city in pieces.
- **No large page elements over the game** that appear during play (gradients, blurs, blends): the browser stalls the first time it draws them. Put full-screen effects in `pipeline.js`.
- **`noMerge`**: set `material.userData.noMerge = true` if the shader uses `instanceIndex`.
- **Large pale surfaces burn out.** Full moonlight multiplies a colour by about 1.6 and the bloom starts at 0.95, so a roof painted brighter than about 0.4 glows white over the whole screen. Keep `roofPal` and the spires' stone under that.
- **Shadows are baked.** `bakeShade(boxes)` runs once. If the moon (`MOON` in `shade.js`) or a building moves, bake again.
- **TSL names collide with ours.** Some variable names have broken shaders here (`dd`, `crown`, `shutter`, `slats`, `cap`). If a shader fails for no clear reason, rename.
- **`still.js` patches `renderer._nodes.needsRefresh`**, a private part of Three.js. Check it after upgrading `three`. If it goes missing the game still runs, only slower.

## Performance

The processor is the bottleneck, not the graphics card, and draw calls are what cost. Before adding meshes, ask if they can be merged, instanced or marked still.

Measured with everything drawn at 1582×804 on an RTX 3050 laptop, in ms per frame over four viewpoints:

| | Before (Dec 2026) | Now |
|---|---|---|
| Medium | 17 to 25 | 9 to 14 |
| High | 19 to 28 | 10 to 18 |

On an Intel UHD at 1280×960: medium 24 to 32, high 42 to 45. The time spent on the processor fell from 13–23 to 5–13.

To measure from the browser console, `window.__wraith` exposes the player, camera, renderer, world and `frame(t)`. Two traps when stepping frames by hand after `renderer.setAnimationLoop(null)`:

- Call `renderer._nodes.nodeFrame.update()` before each `frame(t)`. Otherwise the scene is only drawn once per browser frame and the numbers look far too good.
- Read the canvas in the same tick as the frame, or it comes back black.

A hidden tab gets no animation frames, so loading appears to hang there.

## Before handing over a change

1. `npm run build` passes and the console is clean.
2. Swing down an avenue, run along a wall, dive off the Spire, land hard. Look at it, don't assume.
3. Finish a race, start it again with the ghost, pause it, quit it. Then stop a car and catch a drone.
4. Compare the frame time with the version before.
5. Update `README.md` if controls changed and `DESIGN.md` if the feel or look did.
