# 15.1.1

- Use the 3D viewer, 3D Studio, Training and Learning in English or Turkish. Select **Türkçe** in Documents for Turkish. All other language choices open these tools in English.
- Get gesture instructions, live camera feedback, keyboard hints, accessible control names and training reports in the selected language. Presentation text, filenames, saved profiles and result history stay unchanged.
- See the Studio controls without scrolling on a 900 × 540 laptop display.

# 15.1.0

- Jump to a page or slide from the page counter. Keep the toolbar visible in short windows and expand PDF page text for screen readers.
- Read simple decimal lists in DOCX and row spans and headers in static HTML. Switching files discards superseded reads.
- Choose Turkish in Documents. Desktop and Slides follow Turkish or use English for other languages. The four pose shortcuts are now called **Deliberate gestures**.
- Save named movement areas and choose a dwell time. Interrupted calibration and swipe practice now require fresh, continuous samples. Studio supports keyboard rotation and zoom.
- Reload without quitting or resuming control. Detect a missing hand model before starting the camera and explain how to fix the installation.
- Check build inputs offline, test on Windows and Linux, and verify the packaged application. The public build has no pinned decks. Custom builds use deck-1.html and deck-2.html in place of course-specific names.

Thanks to [Devesh-Yadav10](https://github.com/Devesh-Yadav10), [Rockdrigo0806](https://github.com/Rockdrigo0806) and [Fr0styBox](https://github.com/Fr0styBox) for the 19 contributions in this release.

# 15.0.4

- Rename the Windows executable to `Handestro.exe` and update the app, camera comparison tool and documentation to use the Handestro name.
- Link the Windows x64 ZIP directly from the English and Turkish guides. Explain how to distinguish it from GitHub’s source archives.
- Include a bilingual quick start, working documentation links and a SHA-256 file list in the package. Provide a separate checksum for the ZIP.
- Replace references to the missing launcher script with the supported `Handestro.exe --browser` command.

# 15.0.3

- Pick a camera in Documents before capture, refresh the device list and recover if the default camera fails. Explicit selections carry over to the classic tools on the same origin.
- Add a camera refresh button in the classic settings. Keep camera permission, availability and disconnection feedback separate.
- Stage the PDF.js compatibility build so that PDF pages also render in the tested Chromium 141 environment.
- Add synthetic browser tests for camera selection and a manually triggered contributor issue importer.
- Align the optional Windows panel version, document third-party modifications and keep personal decks out of Git.

# 15.0.2

- Add a gesture guide and direct shortcuts for Desktop, Slides, 3D viewer, Studio and Learning.
- Restore optional slide thumb navigation and add local pointing, pan, V scroll, pause, camera off and supported interactive HTML control.
- Track fast turns through brief occlusion and duplicate hand detections. Keep training and normal presentation directions consistent.

- Direct entry to the Turkish training dialog from all seven document locales. Return to Documents from any classic tab.
- Restore offline camera comparison and optional local presentation shortcuts. Keep the user's presentations outside the source tree.
- Remove voice commands, the speech recognition model and the unused non-module MediaPipe runtime. Block microphone access.

# 15.0.1

- Use the presenter’s left for next and right for previous with either hand. The document reader, slides, desktop navigation and 3D viewer share a directional recognizer.
- Recognize a broad hand motion with or without a palm turn, and short finger sweeps with the palm held in place. Reject the quick return stroke and avoid joining different hands.
- Update gesture hints and training feedback. The separate sign mode keeps its deliberate hold controls.

# 15.0.0

- Added a multilingual document workspace with a three-page practice deck and hands-free navigation, zoom, keyboard and fullscreen support.
- Added offline readers for PDF, PPTX, HTML, DOCX and supported legacy DOC. Added an explicit sandboxed path for trusted single-file interactive HTML.
- Added one-shot commands for people who sign, visual progress and optional local hand templates.
- Preserved the classic Turkish learning, voice and desktop controls. Removed personal presentation content from the public source tree.
- Added a reusable JavaScript recognizer, deterministic tests, browser fixtures, Windows cross-build and contributor documentation.
