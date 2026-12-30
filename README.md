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

Best in Chrome or Edge on a computer with a mouse. If your laptop has two graphics cards, it runs best on the faster one.

## Controls

| Key | Action |
|---|---|
| Mouse | Look |
| WASD / ZQSD | Move, steer in the air |
| E / right mouse | In the air: hold to swing, let go to fly. On the ground: zip up to a ledge |
| Space | Jump (hold for higher), open the wings, spring off the line, kick off a wall |
| Shift | Boost in the air, sprint on foot |
| Q / A | Dive with the wings open |
| F | Trick |
| R | Back to the Spire |
| Esc | Pause |

### Moves

- **Perfect release:** let go of the swing on the way up for extra speed.
- **Wall run:** hit a wall while holding forward. Square on, you run up it; at an angle, you run along it. Press Space to kick off.
- **Plunge:** look down while falling to go head first, much faster.
- **Brake:** hold back while falling to spread out and slow down.
- **Landing:** keep moving to roll and keep your speed. Come down hard standing still and you'll slam the ground.

The keyboard layout (QWERTY or AZERTY) can be set in Settings.

## Run it yourself

```
npm install
npm run dev
```

Then open http://localhost:5173. Needs Node 22 or newer.

`npm run build` makes the static site in `dist/`.

## How it's made

The city, its shaders and every sound are made in code. [DESIGN.md](DESIGN.md) covers the look and the movement, [CLAUDE.md](CLAUDE.md) the code.

## Credits

See [CREDITS.md](CREDITS.md).
