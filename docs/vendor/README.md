# OpenCV.js

The OpenCV 4.11.0 WebAssembly binary comes from `@techstark/opencv-js@4.11.0-release.1`. The demo serves it separately for browser caching. The JavaScript wrapper uses static Embind calls so the browser can run with a policy that disallows JavaScript string evaluation.

To reproduce the bundled files, download the pinned distribution linked below and run `node tools/prepare-opencv.mjs <downloaded-file>` from the repository root. The script verifies the original SHA-256 (`5ad229d2666fce6803a3af4a569121bd6da8d09d5c164dbafb0d7f758460c25e`) before extracting the binary and adapting the wrapper.

[Pinned distribution](https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.11.0-release.1/dist/opencv.js) · [OpenCV source](https://github.com/opencv/opencv/tree/4.11.0) · [Apache 2.0 license](LICENSE-OpenCV.txt)
