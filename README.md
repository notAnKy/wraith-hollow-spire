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

## Play

```
npm install
npm run dev
```

Then open http://localhost:5173. Chrome or Edge recommended (WebGPU).

## Controls

| Key | Action |
|---|---|
| Mouse | Look |
| WASD / ZQSD | Move, steer |
| E / right mouse | In the air: hold to swing, let go to fly. On the ground: zip up to a ledge |
| Space | Jump, open the wings, spring off the line |
| Shift | Boost |
| Q / A | Dive |
| F | Trick |
| R | Back to the Spire |
| Esc | Pause |

The keyboard layout (QWERTY or AZERTY) can be set in Settings.

## Build

```
npm run build
```

The game is a static site: the build goes to `dist/`.

## Credits

See [CREDITS.md](CREDITS.md).
