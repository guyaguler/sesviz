# SesViz

A web-based audio visualizer built for drum-cover videos, using React 19, Three.js and WebCodecs. Drop in your full song (and optionally a drums-only bounce), watch the visuals lock to every kick, snare and hi-hat, then render a YouTube-ready MP4.

![SesViz](https://raw.githubusercontent.com/guyaguler/sesviz/main/public/screenshot.png)

## Features

- **Drum-aware analysis** — the whole file is analysed up front: kick, snare and hi-hat hits are detected separately, plus a beat grid and BPM that follows tempo drift
- **Drums stem input (optional)** — give it a drums-only bounce alongside the full mix; the mix is what you hear, the stem is what the visuals follow, so guitars and vocals don't trigger drum effects
- **3D visualizers** — colorful GPU scenes, each mapped to individual drums:
  - **Dot Terrain** — a wide field of glowing dots; every kick sends a ring rolling outward, hats sparkle
  - **Pulse Sphere** — a furry ball of strands; spectrum by latitude (bass at the bottom), kick swells it, snares send a wave across the surface
  - **Spiral Tunnel** — rings of dots rushing at the camera; each ring carries the energy of its moment, so kicks fly at you as bright rings
  - **Hallway** — a corridor of mirrored spectrum bars with fading echoes; bass beside you, treble down the hall
  - **Light Rain** — light streaks rushing past; kick surges the speed, snares light up bursts, hats add glints
- **Glow & gradients** — bloom post-processing (adjustable, or off) and multi-color gradients (rainbow, aurora, sunset, gold, ice, fire, or your two colors)
- **Classic visualizers** — run any combination simultaneously, with each other or with the 3D ones:
  - **Spectrum Bars** — log-frequency bars; kick lifts the lows, hats lift the highs, snare flashes
  - **Waveform** — time-domain oscilloscope of the mix; thickens on kick, flashes on snare
  - **Circular** — mirrored spectrum ring that punches and glows on each kick, inner ring flashes on snare
  - **Particles** — 8 000-particle GPU system: kick bursts from the ring, snare sprays sparks, hats glint
- **Global drum response** — camera push on kick, small shake on snare, background breathes with the kick
- **Caption** — a small, modern caption bar at the bottom of the video (Inter, frosted pill); each line you type becomes a section separated by “|”, e.g. `Artist – Song | Drum cover | @channel`. Rendered in screen space after the glow, so it never zooms, shakes or blooms, and stays crisp at 4K
- **Color themes** — pick primary and secondary colors; all visualizers respond
- **Sensitivity control** — global amplitude multiplier
- **Keyframe timeline** — animate color and sensitivity over time with click-to-add keyframes and smooth interpolation
- **Named presets** — save and recall full parameter snapshots (persisted to localStorage)
- **Drum panel** — BPM, hit counts and live kick/snare/hat lights to check detection
- **Offline video export** — renders every frame (not a screen recording) to H.264 + AAC MP4 at 720p, 1080p, 1440p or 4K, 30 or 60 fps, at YouTube-recommended bitrates. No dropped frames, no A/V drift. The preview is a fixed 16:9 frame that matches the export.

## Tech Stack

| Layer | Library |
|---|---|
| UI | React 19 + TypeScript + Tailwind CSS |
| 3D / GPU | Three.js (WebGL) |
| Audio analysis | Custom offline filter-bank onset detection + DP beat tracker |
| Video export | WebCodecs via [Mediabunny](https://mediabunny.dev) |
| State | Zustand |
| Build | Vite 6 |
| PWA | Service worker (stale-while-revalidate) |

## Getting Started

```bash
npm install
npm run dev
```

Then open `http://localhost:5173` and drop in an audio file (MP3, WAV, FLAC, AAC, etc.).

## Build

```bash
npm run build   # outputs to dist/
npm run preview # preview the production build locally
```

## Usage

1. **Drop your full song** (and optionally the drums-only bounce, same start point) — drop both at once and a file named like `*drums*` goes to the drums slot. You can also add the stem later from the Drums panel.
2. **Select visualizers** in the sidebar (multiple can be active at once).
3. **Adjust colors and sensitivity** to taste.
4. **Add a caption** in the Caption panel — one section per line; they're joined on a single line at the bottom.
5. **Add keyframes** on the timeline to animate parameters across the track.
6. **Save a preset** to snapshot the current settings.
7. **Export** via the button in the top-right — pick resolution and frame rate, render, download. Needs a WebCodecs browser (recent Chrome, Edge or Safari).

## Project Structure

```
src/
  audio/          # AudioEngine, DrumAnalysis (offline kick/snare/hat + beat grid), FeatureExtractor
  components/     # React UI components (sidebar, timeline, export dialog, …)
  keyframing/     # Keyframe types and interpolator
  rendering/      # Three.js Renderer and TextOverlay
  store/          # Zustand app state
  utils/          # Color palette helpers
  visualizers/    # Classic: SpectrumBars, Waveform, CircularViz, ParticleSystem
                  # 3D: DotTerrain, PulseSphere, SpiralTunnel, MirrorHallway, LightRain
```

## License

MIT
