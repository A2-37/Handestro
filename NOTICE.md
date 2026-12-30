# Distribution notices

The MIT license covers original Handestro source. It does not replace the licenses on libraries, fonts, model weights or user-supplied documents. Retain the notices in Lisanslar and ship the applicable renderer licenses alongside compiled binaries.

## Google MediaPipe

The Windows executable embeds these two unmodified Google model bundles. Both are licensed under the [Apache License, Version 2.0](Lisanslar/MediaPipe-LICENSE.txt).

| Model and license information | Upstream bundle | SHA-256 |
| --- | --- | --- |
| [Hand Landmarker Full](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full) | [hand_landmarker.task · float16/1](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) | `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` |
| [Pose Landmarker Lite](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite) | [pose_landmarker_lite.task · float16/1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |

The source checkout omits the model files. The [model installer](scripts/models.mjs) verifies the [pinned checksums](scripts/asset-manifest.mjs) before staging them. See Google’s [hand](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) and [pose](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) guides.

The locally adapted MediaPipe Tasks Vision worker and WASM files ship with the [Apache 2.0 license](Lisanslar/MediaPipe-LICENSE.txt), [notices](Lisanslar/MediaPipe-NOTICE.txt) and [change record](Lisanslar/DEGISIKLIK.txt). The local `web/worker.js` removes periodic log transport.

## Other components

- [OpenCV 4.12](Lisanslar/OpenCV.txt) includes third-party components with separate terms. The old Kaynak/web path in those notices corresponds to web in this checkout.
- [Inter](Lisanslar/Inter.txt), [Twemoji](Lisanslar/Twemoji.txt), [Go](Lisanslar/Go.txt) and [optional WebView2](Lisanslar/WebView2/LICENSE.txt).
- For [PDF.js and pptx-wasm](web/readers/README.md) keep all LICENSE files including those in subdirectories of web/readers/deps. The source setup verifies the archives before extracting these components. No proprietary Office software is bundled.

User-created documents, camera images, personal motion profiles and previous course or research presentations are outside the scope of this license.
