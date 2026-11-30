# SesViz

A web-based audio visualizer built for drum-cover videos, using React 19, Three.js and WebCodecs. Drop in your full song (and optionally a drums-only bounce), watch the visuals lock to every kick, snare and hi-hat, then render a YouTube-ready MP4.

![SesViz](https://raw.githubusercontent.com/guyaguler/sesviz/main/public/screenshot.png)

## Features

- **Drum-aware analysis** — the whole file is analysed up front: kick, snare and hi-hat hits are detected separately, plus a beat grid and BPM that follows tempo drift
- **Drums stem input (optional)** — give it a drums-only bounce alongside the full mix; the mix is what you hear, the stem is what the visuals follow, so guitars and vocals don't trigger drum effects
- **Multiple visualizers** — run any combination simultaneously:
  - **Spectrum Bars** — log-frequency bars; kick lifts the lows, hats lift the highs, snare flashes
  - **Waveform** — time-domain oscilloscope of the mix; thickens on kick, flashes on snare
  - **Circular** — mirrored spectrum ring that punches and glows on each kick, inner ring flashes on snare
  - **Particles** — 8 000-particle GPU system: kick bursts from the ring, snare sprays sparks, hats glint
- **Global drum response** — camera push on kick, small shake on snare, background breathes with the kick
- **Text overlay** — enter multiline text; first line renders bold and centered in the frame, subsequent lines appear below in a lighter weight (Playfair Display font)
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
4. **Add text** in the Text Overlay panel — first line is bold and centered, remaining lines appear below.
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
  visualizers/    # SpectrumBars, Waveform, CircularViz, ParticleSystem
```

## License

MIT
