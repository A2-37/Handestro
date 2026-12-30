# Distribution notices

The MIT license covers original Handestro source. It does not replace the licenses on libraries, fonts, model weights or user-supplied documents. Retain the notices in Lisanslar and ship the applicable renderer licenses alongside compiled binaries.

- Google MediaPipe Tasks Vision, locally adapted worker and WASM files. See [Apache 2.0](Lisanslar/MediaPipe-LICENSE.txt), [notices](Lisanslar/MediaPipe-NOTICE.txt) and [changes](Lisanslar/DEGISIKLIK.txt). The distribution uses the local worker in `web/worker.js` with periodic log transport removed. The [model setup script](scripts/models.mjs) obtains the official hand and lightweight pose task files directly from Google. The Git source omits both model files. Review the upstream [hand](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) and [pose](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) resources before redistributing a build.
- [OpenCV 4.12](Lisanslar/OpenCV.txt) includes third-party components with separate terms. The old Kaynak/web path in those notices corresponds to web in this checkout.
- [Inter](Lisanslar/Inter.txt), [Twemoji](Lisanslar/Twemoji.txt), [Go](Lisanslar/Go.txt) and [optional WebView2](Lisanslar/WebView2/LICENSE.txt).
- For [PDF.js and pptx-wasm](web/readers/README.md) keep all LICENSE files including those in subdirectories of web/readers/deps. The source setup verifies the archives before extracting these components. No proprietary Office software is bundled.

User-created documents, camera images, personal motion profiles and previous course or research presentations are outside the scope of this license.
