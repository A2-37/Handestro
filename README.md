# ElPilot

Present slides and read documents using a webcam, keyboard or on-screen controls. A small one-handed gesture set is available for people who sign while presenting. Document viewing works with the camera off. Local processing requires no account.

**Windows x64 · English by default · Deutsch · Français · Italiano · 简体中文 · Español · Русский**

[Turkish quick start](docs/TURKCE.md) · [Gesture drawings and API](web/signs/README.md) · [File support](web/readers/README.md) · [Contribute](CONTRIBUTING.md)

![Document workspace with a practice slide, keyboard shortcuts and camera controls](docs/preview.png)

## Try a contribution

[Browse open tasks](https://github.com/Ulises647/ElPilot/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22) · [First contributions](https://github.com/Ulises647/ElPilot/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) · [Changes in this version](CHANGELOG.md)

Try a small part of ElPilot with Node 22 or newer. The following checks exercise the gesture module and reader controls without a camera, model downloads or desktop input.

```sh
node --test web/signs/signs.test.mjs tests/reader-hands.test.mjs
```

## First minute

1. If you have a Windows build, extract the complete folder. Close any previous ElPilot instance with F10 and run **ElPilot.exe** as a standard user. The browser edition opens a dedicated Edge or Chrome window on loopback. The optional desktop shell uses WebView2. Builds are unsigned.
2. Use **Next** in the three-page practice deck. Open a file or drop one into the workspace. The original stays unchanged.
3. Pick a camera using the list above **Start camera**. If device names are hidden, start capture, allow camera access and refresh the list. You can switch cameras while tracking. Wait for tracking to start. With either hand, **swipe from your right to your left to advance** or **from your left to your right to go back**. Sweep your arm, turn your wrist in a short slap or flick your fingers while keeping your palm still. You can also hold a thumb up for about 0.4 seconds to advance or down to go back. Lower your hand between commands. Move two open hands apart to zoom in or together to zoom out.
4. Select the percentage to reset zoom. Use the full-screen icon for presenting. Arrow keys or Page Up and Page Down navigate. Plus and minus change zoom. Home and End jump to the first and last static page. Escape exits full screen. F8 stops the document camera. F10 exits on Windows.

The default viewer can open PDF, PPTX, DOCX, DOC, HTML and HTM. PowerPoint animations, complex layouts and fonts may differ. Word pages reflow and older binary DOC files show supported main text. For precise pagination or equations, export to PDF first. Standard HTML is static. **Interactive HTML** runs scripts from a trusted, self-contained deck in a separate sandbox. Navigation depends on the deck's buttons and shortcuts. Open **Gesture guide** for controls or **Türkçe** inside the guide to see their Turkish names. The top bar opens the 3D viewer, studio, desktop mouse, presentation control and learning tools directly. In Documents, point to highlight, scroll with a V and pinch to pan a zoomed page. In Interactive HTML, point and pinch to select supported controls or move while pinching to rotate compatible objects. In Slides, holding a thumb up or down for 0.4 seconds sends a single step. Desktop navigation uses forward and back in the active window’s history. Open **Training | Eğitim** directly from Documents to access the Turkish training dialog. This build uses no microphone. No personal example decks are distributed with the source.

## USB camera troubleshooting

Use **Refresh cameras** after connecting a webcam. If a camera is busy, close the other app using it or select another device. Selecting a device while stopped leaves capture off. Switching during capture releases the previous stream. Unplugging the active camera stops capture. Reconnect, refresh and start again.

An explicit camera choice is stored on this local origin when browser storage is available. The classic tools share it through **Ayarlar → Kamera → Kaydet**. Switching cameras resets the desktop movement area. In classic desktop settings, use **Hareket alanı kayıtları** to save the current normal and 2× calibrated areas under a name. After saving camera settings, reopen the dialog and explicitly select **Uygula** to restore an area while control is paused. A missing 2× area uses the default. Rename or delete saved areas locally; these are not included in profile exports. The camera type field in Training describes the test for the report. It does not select hardware.

## Sign language mode

Turn on **Sign language mode** to replace continuous gestures with deliberate commands. Hold one open palm for 0.85 seconds. Within four seconds hold a thumb up, thumb down, V or fist for 0.55 seconds to advance, go back, zoom in or out. Lower the hand before another command. Two detected hands cancel a pending command. Use **Personalize gestures** to bind an individual pose. Persistence requires **Save poses locally**. Clear the checkbox to remove saved templates or choose **Reset all** to discard active templates too.

This is an experimental shortcut system. It does not translate signed languages. False positives are possible. Turn the camera off when you need to sign without sending commands.

![Four command illustrations and the mode switch in French](docs/signs.png)

### Use the recognizer in your own viewer

The [gesture module](web/signs) is pure JavaScript, with no camera, UI or network dependency. Import it as a local module or build a tarball with `npm pack ./web/signs`. No public package registry is required.

```js
import {SignController} from './web/signs/index.mjs'
const gestures = new SignController()
function processFrame(result, frameTimeMs, width, height, reader) {
  const event = gestures.update(result.landmarks, frameTimeMs, width / height)
  if (event.action === 'next') reader.next()
  if (event.action === 'previous') reader.previous()
  if (event.action === 'zoomIn') reader.zoom(1)
  if (event.action === 'zoomOut') reader.zoom(-1)
  return event.progress
}
```

Provide one fresh timestamp per frame, including empty frames. The caller chooses whether to persist templates. Reset when changing files or cameras. The module includes deterministic tests and an illustrated control guide.

## Build from source

Use Go 1.24 or newer, Node 22 or newer and tar. Node 24 and Go 1.26 are used for CI. Run the commands from this repository.

```sh
node scripts/setup.mjs
node --test tests/*.test.mjs web/signs/*.test.mjs web/readers/*.test.mjs
go test -buildvcs=false -count=1 ./...
go vet -buildvcs=false ./...
```

**Windows PowerShell** with a 64-bit Go installation

```powershell
node Masaustu/kaynak.mjs
go build -buildvcs=false -trimpath -ldflags="-s -w -H=windowsgui" -o ElPilot.exe .
.\ElPilot.exe
```

The optional first command adds Windows icon resources using the .NET Framework converter. Omit it if the converter is unavailable. No WebView2 SDK is necessary for the browser edition. The companion shell source in Masaustu is optional and needs the Microsoft WebView2 SDK.

**Linux or macOS** for local previews

```sh
go run -buildvcs=false .
```

Open the printed loopback URL including its private fragment in Chromium. The driver is simulated on these operating systems. Keep the terminal open and never share the URL. Stop with Ctrl+C. To cross-compile the Windows browser edition, use the command in [the build workflow](.github/workflows/tests.yml).

The setup command verifies two official MediaPipe models and the PDF and PowerPoint renderer archives before staging them locally. For an offline build supply a directory with hand_landmarker.task, pose_landmarker_lite.task, pdfjs-dist-6.5.438.tgz and pptx-wasm-1.0.0.tgz as the last argument. No model download is performed from the running viewer. Keep third-party notices with binaries as described in [NOTICE](NOTICE.md).

## Privacy and testing

The document workspace starts with the camera off. The viewer uses a local camera stream and stops it when hidden. It stores language and mode preferences, and optionally numerical hand templates. It does not save video. Classic tools have their own learning preferences and may retain numeric motion examples in browser storage. Switch off learning and erase profiles before sharing a computer. Only activate external control in a safe window. Use trusted presentations and avoid untrusted scripts.

Tests use synthetic landmarks, generated files and a simulated input driver. The [reader smoke test](web/readers/README.md) also exercises Chromium. Real camera accuracy, natural signing and Windows compatibility require separate field testing. Please report a reproducible failure without personal data.

## License

Original ElPilot code is available under [MIT](LICENSE). The [distribution notices](NOTICE.md) describe separately licensed software, assets and dependencies.
