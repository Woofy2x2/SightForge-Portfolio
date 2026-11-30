# SightForge

[![CI](https://github.com/Woofy2x2/SightForge-Portfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/Woofy2x2/SightForge-Portfolio/actions/workflows/ci.yml)
[![Live Web Demo](https://img.shields.io/badge/demo-live%20on%20GitHub%20Pages-2ea44f?logo=githubpages&logoColor=white)](https://woofy2x2.github.io/SightForge-Portfolio/)
[![YouTube Desktop Demo](https://img.shields.io/badge/video-desktop%20app-ff0000?logo=youtube&logoColor=white)](https://youtu.be/yJ9K4rFwjU8)
[![Stack](https://img.shields.io/badge/.NET%2010%20%7C%20C%23%20%7C%20HALCON%2026.05-512bd4)](https://github.com/Woofy2x2/SightForge-Portfolio)
[![WebAssembly](https://img.shields.io/badge/OpenCV.js-WebAssembly-5c3ee8?logo=webassembly&logoColor=white)](https://woofy2x2.github.io/SightForge-Portfolio/)

**SightForge** is a Windows desktop machine-vision workbench for designing, debugging, and running industrial inspection pipelines. Engineers wire processing steps on a visual node canvas, tune acceptance limits, and deploy the exact same graph to an operator UI, a headless CLI runner, or a local automation bridge.

> **Portfolio Showcase Notice:** This repository is a curated public showcase built for engineering review and CV demonstration. The proprietary C# / HALCON execution core remains private; everything in this repo is runnable, inspectable, and self-contained (interactive OpenCV.js WASM editor, pure auto-layout engine with tests, and recorded native CLI artifacts).

**[Launch Interactive Web Demo →](https://woofy2x2.github.io/SightForge-Portfolio/)** · **[Watch Desktop App on YouTube →](https://youtu.be/yJ9K4rFwjU8)**

![SightForge graph editor showing the five steps of a region-area inspection and the measured area of 6,449 pixels](images/area-inspection.png)

*SightForge graph editor displaying measurements recorded by the native CLI runner.*

---

## Try the Interactive Web Demo

The browser demo shares SightForge's editor styling, strict Content Security Policy, and pure **Auto-Layout Engine**, running **OpenCV.js (WebAssembly)** locally in your browser with zero server round-trips:

- **3 Ready-to-Run Presets:** Switch between **Washer inspection (PASS/FAIL)**, **PCB pad inspection (8 pads)**, and **Edge detection (Canny)** from the titlebar.
- **Live Sliders & Verdict Feedback:** Drag the **Gray threshold** slider to see intermediate masks, contours, per-node timings (`ms`), and the **PASS / FAIL** verdict badge update in real time.
- **SightForge Auto-Layout in Action:** Drag nodes anywhere on the canvas, then click **Auto layout** to watch the pure layered layout engine untangle and align the graph.
- **Full Graph Editing:** Drag wires between ports (with live rubber-band preview), add **Morphology** / **Gaussian blur** / **Pass / Fail** nodes, switch themes (**Dark / Light / OLED Deep**), export your graph as JSON, or upload your own image.

---

## System Architecture

SightForge separates visual editing, deterministic graph execution, native vision display, and headless automation behind explicit contracts:

```mermaid
flowchart LR
  subgraph UI["Desktop UI (WinForms .NET 10 + WebView2)"]
    Canvas["WebView2 Node Editor<br/>(ES Modules · Strict CSP)"]
    Layout["Pure Auto-Layout Engine<br/>(wwwroot/auto-layout.js)"]
    Viewport["HALCON Viewport & ROI Host<br/>(WinForms Native Window)"]
  end

  subgraph Core["Private C# Engine & Runtime"]
    Bridge["Typed IPC Bridge<br/>(JSON Graph Schema)"]
    Engine["DAG Execution Engine<br/>(Execution vs. Verdict)"]
    Lifetime["Native Lifetime Manager<br/>(HObject Ownership / SafeCleanup)"]
  end

  subgraph Runners["Automation & Tooling"]
    CLI["Headless CLI Runner<br/>(sightforge-run)"]
    MCP["Local MCP / Automation Bridge"]
  end

  Canvas <--> Layout
  Canvas <--> Bridge
  Bridge <--> Engine
  Engine <--> Lifetime
  Lifetime --> Viewport
  CLI --> Engine
  MCP --> Engine
```

---

## Engineering Highlights

| Area | What Was Built | Why It Matters |
| --- | --- | --- |
| **Native Resource Lifetime** | Ownership tracking & `SafeCleanup` for native HALCON `HObject` handles across branching pipelines and live viewports. | Prevents native memory leaks and use-after-free crashes when images/regions outlive the node that produced them. |
| **Execution vs. Verdict Separation** | Decoupled pipeline execution status (`succeeded` / `failed`) from part inspection verdict (`PASS` / `FAIL`). | Allows downstream PLC / CLI callers to distinguish a rejected part from a runtime or camera error. |
| **Deterministic Pure Auto-Layout** | Zero-DOM layered graph layout engine handling cycles, lanes, nested/collapsed groups, selection scope, and grid snapping. | Fully unit-tested in Node.js: **idempotent**, input-order independent, and lays out **300 nodes / 600 links in ~20 ms** with zero overlaps. |
| **Strict-CSP Browser & WebView2** | Modular ES-module editor with `script-src 'self'`, plus a custom OpenCV.js WASM adaptation script (`tools/prepare-opencv.mjs`) eliminating `new Function` / `eval`. | Enforces desktop-grade security boundaries without sacrificing interactive performance. |
| **Single-Source Graph Execution** | One C# DAG engine shared by the desktop editor, operator mode, headless CLI, and local MCP tooling. | Guarantees identical measurements between engineering development and automated regression replay. |

---

## Recorded Native Inspection Pipeline

This five-node native example uses a synthetic rectangle so anyone inspecting the repo can trace every measurement without a camera or production dataset:

| Step | Node | Recorded Native Output |
| --- | --- | --- |
| 1 | **Start** | Triggered the inspection flow (`Main`). |
| 2 | **Draw ROI** | Created a rectangular region containing **6,461 px**. |
| 3 | **Process region** | Applied a circular morphological opening (radius `3.5`), trimming 12 corner pixels. |
| 4 | **Measure region** | Measured 1 region with area **6,449 px**, centered at `(row 55, col 75)`. |
| 5 | **Pass / Fail** | Evaluated `6,449` against `[6,000 .. 7,000]` → **PASS**. |

Raising the lower bound to `6,500` produces **FAIL** while keeping `execution: "succeeded"`. Inspect the raw artifacts directly:
- [Example Graph JSON (`examples/area-inspection.json`)](examples/area-inspection.json)
- [Recorded PASS Run (`examples/area-inspection.result.json`)](examples/area-inspection.result.json)

With the private SightForge CLI and a licensed HALCON 26.05 installation on Windows x64, the graph replays via:

```powershell
sightforge-run examples/area-inspection.json --iterations 1 --verdict-node 5 --require-verdict --out result.json
```

---

## Repository Structure

```text
SightForge-Portfolio/
├── .github/workflows/ci.yml           # Automated Node 22 test & invariant checks
├── wwwroot/auto-layout.js             # Public code sample: pure graph auto-layout engine
├── Testing/frontend/
│   └── auto-layout.test.mjs           # 10 unit & performance tests (300-node stress test)
├── docs/                              # GitHub Pages interactive web demo (strict CSP)
│   ├── index.html                     # Editor shell & CSP policy
│   ├── app.js                         # Presets, auto-layout wiring, theme & JSON export
│   ├── graph-view.js                  # Canvas pan/zoom, sliders, live rubber-band wiring
│   ├── vision.js                      # Local OpenCV.js WASM node execution & Mat cleanup
│   ├── sample.js                      # Deterministic synthetic Washer & PCB targets
│   ├── editor/                        # Shared SightForge tokens, icons, symbols & layout
│   └── vendor/                        # Pinned OpenCV 4.11.0 WASM (Apache-2.0, CSP-adapted)
├── examples/
│   ├── area-inspection.json           # Native 5-node inspection graph
│   └── area-inspection.result.json    # Recorded native CLI execution & verdict output
├── tools/
│   ├── prepare-opencv.mjs             # Reproducible CSP adaptation for OpenCV.js
│   └── verify-portfolio.mjs           # Verifies synced modules & example JSON integrity
└── images/area-inspection.png         # Editor screenshot displaying recorded CLI results
```

---

## Run Tests & Demo Locally

Requires **Node.js 22+** (zero `npm install` needed — uses Node's built-in test runner):

```sh
# 1. Run the 10 auto-layout unit & performance tests
npm test

# 2. Verify synced modules and example JSON artifacts
npm run verify
```

To run the interactive web demo locally, serve `docs/` with any static HTTP server (required for WebAssembly same-origin fetch):

```sh
npx serve docs
# or with Python:
python -m http.server 8080 --directory docs
```

---

## Author

Built by **Duy** ([@Woofy2x2](https://github.com/Woofy2x2)) — C# / .NET, Machine Vision (HALCON / OpenCV), and Interactive Developer Tools.

© 2026 Duy. All rights reserved. OpenCV.js under `docs/vendor/` is licensed under Apache-2.0 (see [LICENSE](LICENSE)).
