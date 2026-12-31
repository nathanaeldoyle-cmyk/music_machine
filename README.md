# Music Machine — 90s Digital Rack

A browser-based real-time audio analyzer and 90s Vacuum Fluorescent Display (VFD) visualizer built with the Web Audio API and HTML5 Canvas. Installable as a standalone Progressive Web App (PWA) on Android and desktop.

## Features

* **Real-Time Musical Key & Camelot Lock:** Pitch-class chroma correlation (`65 Hz – 520 Hz`) with hysteresis locking, **Camelot Wheel** notation (`1A–12B`), and live **Harmonic Mates** suggestions.
* **Adaptive Beat & BPM Tracker:** Spectral-flux onset detection with beat-synced LED pulse and `½×` / `2×` tempo multipliers.
* **9 Visualizer Modes:**
  * `90s Banded` · `Crumble Blocks` · `Mirrored Banded`
  * `Oscilloscope` · `3D Wire Wave` · `Ring Tunnel`
  * `3D Grid` · `Lava Lamp` · `Radial Sphere`
* **Tap-to-Fullscreen HUD:** Tap the visualizer canvas for a full-screen display with floating Key/BPM readouts and Android back-gesture exit support.
* **Live Audio Controls:** Adjustable **Background Noise Gate**, **Input Gain Boost**, **Oscillation Speed**, and **Oscillation Height**.
* **Dual Input Support:** Live microphone capture (mobile & desktop) plus direct **System Audio** capture (desktop browsers).

## Project Structure

* `index.html` — Rack UI, VFD readouts, controls, and fullscreen HUD
* `app.js` — Web Audio DSP pipeline, key/BPM detection engines, and canvas renderers
* `sw.js` — Network-first service worker for instant GitHub Pages updates
* `manifest.json` — Standalone PWA metadata and icons

## Usage

1. Open the hosted GitHub Pages URL in Chrome or install it to your home screen (**Add to Home Screen / Install App**).
2. Tap **Start Mic** (or **System Audio** on desktop) and grant microphone permission.
3. Tap the visualizer canvas anytime to enter fullscreen mode.
