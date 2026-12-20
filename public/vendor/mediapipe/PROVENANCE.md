# Vendored MediaPipe (pose measurement, phase 3)

Served from our own origin and loaded lazily by `src/body/detect.js`. Not modified.

| File | Source | Licence |
|---|---|---|
| `vision_bundle.mjs`, `wasm/vision_wasm_internal.{js,wasm}` | npm `@mediapipe/tasks-vision` 1.3.0 (copied from the package) | Apache-2.0 (`LICENSE`, `NOTICE` kept as shipped) |
| `pose_landmarker_full.task` | https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task (downloaded 2026-12-04) | Apache-2.0, confirmed on the [BlazePose GHUM 3D model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf) ("Licensed under", checked 2026-12-20). sha256 `4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad` |

Changes: the `*_module_internal` wasm variants were removed on purpose. `FilesetResolver.forVisionTasks(path)` (no second argument) only requests `vision_wasm_internal.*`. Do not call it with `true`.

To update: `npm pack @mediapipe/tasks-vision@<version>`, copy the same files, update this table, and re-run the creator photo flow.

The npm package is intentionally NOT a dependency: only this vendored copy is used.
