# Changelog

## 1.1.0 · 2026-11-30

- **Interactive Web Demo:**
  - Added **Morphology** (`Opening`, `Closing`, `Erode`, `Dilate`) and **Pass / Fail** verdict nodes with live PASS/FAIL badges on canvas cards and the viewer header.
  - Integrated SightForge's pure **Auto-Layout Engine** (`docs/editor/auto-layout.js`) directly into the canvas toolbar.
  - Added 3 ready-to-run presets (**Washer inspection**, **PCB pad inspection** with a new synthetic PCB target, and **Edge detection**).
  - Added live parameter sliders with debounced execution, per-node execution timing (`ms`), rubber-band wire dragging preview, **Export JSON**, and **Dark / Light / OLED Deep** theme switching.
- **Portfolio & CI:**
  - Added GitHub Actions CI workflow (`.github/workflows/ci.yml`), `tools/verify-portfolio.mjs`, `LICENSE`, and `.gitignore`.
  - Standardized unit test descriptions in English and expanded `README.md` with a Mermaid architecture diagram and engineering highlights.

## 1.0.0 · 2026-11-30

- Published the browser editor for local OpenCV inspections with a six-washer sample, editable image-processing nodes, intermediate previews, and contour measurements.
