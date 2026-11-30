# SightForge

SightForge is a Windows desktop application for building and running machine vision inspections. An engineer connects processing steps on a visual canvas and sets the acceptance limits. An operator can then run that inspection, and a command-line tool can replay the same graph and export each node's measurements.

Personal project by Duy, developed with AI assistance. Built with C#, .NET 10, WinForms, WebView2, JavaScript and MVTec HALCON 26.05.

**[Open the interactive web demo](https://woofy2x2.github.io/SightForge-Portfolio/)** · [Watch the desktop application on YouTube](https://youtu.be/yJ9K4rFwjU8)

Try the washer inspection in your browser. The starting graph finds six objects. Change **Gray threshold** to 255 to remove all foreground pixels, inspect a node's output, or open your own image. The demo uses SightForge's editor styles and OpenCV.js for local image processing. The Windows application uses HALCON.

![SightForge graph editor showing the five steps of a region-area inspection and the measured area of 6,449 pixels](images/area-inspection.png)

*The web editor displaying results recorded by the native CLI. The screenshot uses the editor's browser test host.*

## From a region to a verdict

This five-node example uses a synthetic rectangle so anyone reading the graph can follow the measurement without a camera or a production image.

| Step | What happened in the recorded run |
| --- | --- |
| Start | Triggered the inspection. |
| Draw ROI | Created a rectangular region containing 6,461 pixels. |
| Process region | Applied a circular morphological opening with a radius of 3.5 pixels, removing 12 corner pixels. |
| Measure region | Reported one region with an area of **6,449 pixels**, centered at row 55, column 75. |
| Pass/fail | Compared the area against the allowed range of 6,000–7,000 pixels and returned **PASS**. |

Raising the lower limit to 6,500 produced **FAIL** on the same region. The graph completed successfully in both runs. Keeping execution status separate from the inspection verdict lets a caller distinguish a rejected part from a processing error. [Example graph](examples/area-inspection.json) · [Recorded PASS run](examples/area-inspection.result.json)

## Inside the application

- **Editor.** A WebView2 canvas handles node placement, wiring and parameters. The WinForms host displays HALCON images, regions and contours and handles interactive ROI editing.
- **Execution.** The editor, operator UI, headless CLI and local MCP integration use the same C# graph engine. Saved graphs describe the node parameters, typed connections and execution start points.
- **Native resource management.** HALCON image objects can outlive the step that created them when another node or viewer still needs them. The core tracks ownership so cleanup can release native objects after use.

## Run the editor code sample

The public sample is the automatic layout module from the editor. It takes a graph and measured node sizes and returns new coordinates. The separation from the DOM lets layout tests exercise branching, cycles, groups and selection boundaries directly. [Implementation](wwwroot/auto-layout.js) · [Tests](Testing/frontend/auto-layout.test.mjs)

From the repository root with Node.js 22 or newer, run the following command. It uses the built-in test runner and requires no package installation.

```sh
node --test Testing/frontend/auto-layout.test.mjs
```

The ten tests include a check that running layout twice preserves coordinates and a 300-node fixture that checks for overlaps.

## Replay the native inspection

The application core is private. With SightForge CLI and a licensed HALCON 26.05 installation on Windows x64, run the example from this directory. The recorded JSON above is available for inspection directly on GitHub.

```powershell
sightforge-run examples/area-inspection.json --iterations 1 --verdict-node 5 --require-verdict --out result.json
```

© 2026 Duy. All rights reserved.
