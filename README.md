# Starship Hearth

A cozy, interactive holiday fireplace set beside a starship observation viewport looking out on a glowing nebula and passing asteroids.

**Live demo:** https://nebula-fireside.cloud.run

## Features

- **Brushed-steel plasma hearth & observation viewport** composited from lightweight transparent WebP cutouts (`public/assets/hearth-frame.webp` & `public/assets/fuel-core.webp`) and a full-bleed HTML5 Canvas.
- **Dynamic viewport scene**: layered holiday nebula, passing shaded asteroids, subtle window frost shimmer, and warp-speed star trails.
- **Interactive twist**:
  - **Warp slider** shifts star trails, plasma flicker intensity, and a low hull hum.
  - **Click / tap (or `Space`)** pulses the plasma core with expanding shockwaves, sparks, flared flames, and a resonant chime.
- **Pure Web Audio API synthesizer** (`public/audio.js`): hearth rumble, crackle, wood/thermal pops, hull hum, and pulse chime with zero audio files.
- **Auto-hiding controls**: audio toggle (`M`), warp slider, pulse button (`Space`), and fullscreen (`F`).
- **Simple stack**: plain HTML, CSS, JS, and a zero-dependency Node.js static server (`server.js`).

## Run Locally

```bash
npm start
```

Then open `http://localhost:8080`.
