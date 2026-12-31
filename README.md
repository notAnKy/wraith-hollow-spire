# Wraith: Hollow Spire

Swing, glide and dive through a neon-noir island city drawn like a comic book. A browser game built with Three.js (WebGPU).

<p align="center">
  <img src="docs/media/swing.webp" alt="Wraith swinging down an avenue in Hollow Spire" width="720">
</p>

<p align="center">
  <img src="docs/media/swing.jpg" alt="Wraith mid-swing above the street" width="49%">
  <img src="docs/media/dive.jpg" alt="Diving head-first toward the city" width="49%">
</p>
<p align="center">
  <img src="docs/media/avenue.jpg" alt="Swinging into a neon avenue" width="49%">
  <img src="docs/media/city.jpg" alt="The towers of Hollow Spire" width="49%">
</p>

**Play it now: https://wraith-hollow-spire.vercel.app/**

Best in Chrome or Edge on a computer, with a mouse or a gamepad. It also runs on phones and tablets, with touch controls: hold the phone sideways. If your laptop has two graphics cards, it runs best on the faster one.

## Controls

| Keyboard and mouse | Gamepad (Xbox / PlayStation) | Action |
|---|---|---|
| Mouse | Right stick | Look |
| WASD / ZQSD | Left stick | Move, steer in the air |
| E / right mouse | RT / R2 | In the air: hold to swing, let go to fly. On the ground: zip up to a ledge |
| Space | A / ✕ | Jump (hold for higher), open the wings, spring off the line, kick off a wall |
| Shift | LT / L2 | Boost in the air, sprint on foot |
| Q / A | B / ○ | Dive with the wings open |
| F | X / □ | Trick |
| R | View / Create | Back to the Spire. In a race: start again |
| Esc | Menu / Options | Pause |

Plug in a gamepad and press a button: the names on screen change to match it, and change back when you touch the keyboard. The menus work with it too. Look speed and vibration are in Settings.

**On a phone:** put your left thumb down anywhere on the left and push to move (push far to run). Drag with your right thumb to look. The buttons are SWING, JUMP, BOOST, DIVE and TRICK; SWING becomes ZIP on the ground, and JUMP opens the wings in the air. You can keep dragging to look while you hold SWING.

### Moves

- **Perfect release:** let go of the swing on the way up for extra speed.
- **Wall run:** hit a wall while holding forward. Square on, you run up it; at an angle, you run along it. Press Space to kick off.
- **Plunge:** look down while falling to go head first, much faster.
- **Brake:** hold back while falling to spread out and slow down.
- **Landing:** keep moving to roll and keep your speed. Come down hard standing still and you'll slam the ground.

## Races

Three races, under RACES in the menu: **First Flight**, **Neon Corners** and **Moonfall**. Fly through the red gates in order. Missing one costs 2 seconds, so never turn back.

- Beat the times for bronze, silver and gold.
- After your first finish you race a red **ghost** of your own best run.
- Times and ghosts are saved in your browser.

**Style** counts everywhere, not only in races. Perfect releases, wall runs, tricks, close passes and gates build a multiplier up to ×5. The higher it is, the faster you can go and the quicker your boosts come back. Mix your moves: repeating one is worth less each time.

## The living city

While you roam, a big red **signal** lights up in the sky. Go to it and something starts, against a 90-second clock:

- **Getaway car:** a teal car runs from the police. Drop on its roof three times to stop it. Each hit throws you back up, so grab a new line.
- **Runaway drone:** it flies between the towers. Touch it to catch it. It dodges twice.

A teal arrow shows where it went. Not interested? Ignore the signal, or turn off **City events** in Settings. Nothing happens during races. Your best times are saved in your browser.

## Torn pages and the wardrobe

Forty torn comic pages are scattered over the city: on roofs, in the streets and in mid-air. Stand still for a moment and an arrow points to the nearest one.

They unlock **capes** and **suits**, from 3 pages up to all 40. Four pieces ask for something else: catch drones, stop getaway cars, or win gold in every race. Change clothes under WARDROBE, in the main menu or while paused. You can try on anything, even what's still locked. It changes only how he looks, never how he moves.

## Music

The band follows your speed: almost nothing when you stand still, everyone playing at full swing. Dive and it drops away until you pull out. It has its own volume in Settings, and M mutes all sound.

The keyboard layout (QWERTY or AZERTY) can be set in Settings.

## Run it yourself

```
npm install
npm run dev
```

Then open http://localhost:5173. Needs Node 22 or newer.

`npm run build` makes the static site in `dist/`.

## How it's made

The city, its shaders, every sound and the music are made in code. [DESIGN.md](DESIGN.md) covers the look and the movement, [CLAUDE.md](CLAUDE.md) the code.

## Credits

See [CREDITS.md](CREDITS.md).
