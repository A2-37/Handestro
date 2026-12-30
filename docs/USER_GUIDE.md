# Using Handestro on Windows

[Downloads](https://github.com/Ulises647/Handestro/releases/latest) · [Türkçe rehber](TURKCE.md) · [Build from source](BUILDING.md)

Download the Windows x64 ZIP attached to the release. GitHub’s **Source code** and **Code → Download ZIP** archives contain the project files for developers. The ready-to-run package includes the document readers and both tracking models. It opens a dedicated Microsoft Edge or Google Chrome window. It is unsigned, so Windows may show a SmartScreen warning.

## Verify the download

Download **SHA256SUMS.txt** from the same release. Open PowerShell in the download folder and run the following command for v15.1.0.

```powershell
Get-FileHash .\Handestro-v15.1.0-Windows-x64.zip -Algorithm SHA256
```

Compare the entire hash with the ZIP entry in the downloaded list. If they differ, stop and download the files again. A second checksum list inside the ZIP covers the extracted files, including `Handestro.exe`.

Close a running copy with **F10**. Extract the entire archive to a new folder and open **Handestro.exe** as a standard user. The optional WebView2 shell is built separately. If you installed it, use `.\Handestro.exe --browser` in PowerShell to open the browser edition.

## Choose a language

Use the language menu in Documents. In [builds from main](BUILDING.md), **Türkçe** opens Desktop, Slides, the 3D viewer, 3D Studio, Training and Learning in Turkish. All other choices open these tools in English. Use **Back to Documents** to change the language. Presentation text, filenames, personal profiles and saved results stay unchanged.

The v15.1.0 Windows download still shows the 3D tools, Training and Learning in Turkish.

## Read or present

![Practice slides, navigation and camera controls](preview.png)

Try the practice deck with the camera off. Drop one document into the workspace or choose **Open file**. Your original file stays unchanged. In short windows, scroll inside the preview or the side panel.

| Action | Keyboard or control |
| --- | --- |
| Previous or next page | Left or right arrow, Page Up or Page Down |
| Jump to a page | Select the page counter, type a number, then press Enter. Escape cancels. |
| First or last static page | Home or End |
| Zoom in or out | Plus or minus. Press 0 or select the percentage to reset. |
| Full screen | Select the full-screen icon. Escape exits. |
| Stop the document camera or pause desktop and slide control | F8 |
| Quit Handestro on Windows | F10 |

Switching panels or reloading with F5 closes the open document. Reopen the file to continue. Reloading stops the camera and releases desktop input. Starting control again requires a new action.

Expand **Page text** below a PDF page to read its extracted text. Scanned pages may have none. PPTX slides are static. Fonts, charts and layouts can differ, and embedded media and animations do not play. Word text reflows, and supported legacy DOC files show main text only. Export to PDF first when precise pagination matters. See [reader support](../web/readers/README.md).

Standard HTML is static. **Interactive HTML** runs scripts from a trusted, self-contained presentation in an isolated frame. Navigation depends on the deck’s buttons and shortcuts. Point and pinch to select supported controls. Move while pinching to rotate compatible objects.

## Use a camera

Select a device above **Start camera** and grant permission when prompted. Use **Refresh cameras** after connecting a webcam or granting permission. Selecting a camera while stopped leaves it off. Switching while tracking releases the previous stream. If a device disconnects, reconnect it, refresh and start again. Close other apps using the camera if it is busy.

If Handestro reports missing tracking files, extract a fresh Windows ZIP. For source builds, [stage the assets and rebuild](BUILDING.md#prepare-the-assets). When only the body model is missing, turn off body tracking in Slides settings to use hands alone. The running application never downloads a model.

Open **Gesture guide** for the available actions. In the default document mode, use either hand.

- Swipe from your right to your left for the next page and the other way to go back. Try an arm sweep, a short wrist turn or a finger flick.
- Hold your thumb up for about 0.4 seconds to advance, or down to go back. Lower your hand between commands.
- Point to highlight, move a V up or down to scroll, and pinch to pan a zoomed page. Move two open palms apart to zoom in or together to zoom out.

### Deliberate gestures

![The Deliberate gestures switch, pose guide and personalization button](signs.png)

Turn on **Deliberate gestures** to replace the usual document gestures. Hold one open palm for 0.85 seconds. Within four seconds hold a thumb up, thumb down, V or fist for 0.55 seconds to advance, go back, zoom in or zoom out. Lower the hand for at least 0.25 seconds before the next command. Two detected hands cancel a pending command.

Use **Personalize gestures** to change a pose. **Save poses locally** stores numerical templates on this computer. Clear the checkbox to remove saved templates. **Reset all** also discards the active ones. These shortcuts can fire accidentally during natural signing. Turn the camera off when you want to rule out commands. See the [illustrated gesture guide](../web/signs/README.md).

## Control another window

Use **Slides** for a presentation that accepts arrow keys. Start control, bring the presentation to the front, then swipe or hold a thumb up or down. In **Desktop**, forward and back use the active window’s navigation history. Start with a harmless window in focus. Use **F8** to pause control.

In Desktop, choose **Set movement area** and point steadily at the upper-left and then the lower-right corner for one second each. After a tracking gap or a hand switch, hold still again at the current corner. Escape cancels and keeps the previous area. Adjust **Dwell time** in the Desktop gesture guide if you use dwell clicking.

An explicit camera selection is remembered when browser storage is available. Use **Settings → Camera → Save** in the classic panels. Changing cameras resets the movement area. Save normal and 2× areas under **Movement area presets**. After changing cameras, save settings, reopen them and select **Apply** while control is paused. A missing 2× area uses the default. Presets stay local and are excluded from profile exports. The camera type in Training describes a test for its report.

## Practice and train

- Open **3D Studio** to practice with the gyroscope. Focus the model with Tab. Use the arrow keys to rotate, Q and E to roll, and + and − to zoom. Select **Separate parts** to see the pieces or **Reset** to start over. The camera starts off.
- In **3D viewer**, select **Open HTML** to load a trusted, self-contained presentation. Use **Gesture guide** for controls. Support for scene changes and rotation depends on the file.
- Open **Training** for nine steps per round. The first two rounds teach the profile and the third tests it. Select **Practice missed gestures** if available, or **Use profile** to save a passing profile. Use **Result history** for reports and **Profile backup** to transfer a profile. Imported profiles start with the filter off.
- In **Learning**, review local samples, correct a recent gesture or test a personal model. **Delete data** requires confirmation and keeps your training profile. Personalizing Deliberate gestures in Documents is a separate setting.

## Privacy and limits

The document camera starts off and stops when the page is hidden. Handestro processes frames locally and saves no video. The application uses no microphone. Language, mode and camera preferences may persist in the local browser profile. Optional learning can retain numerical motion samples. Disable learning and erase personal profiles before sharing a computer.

Automated checks use synthetic landmarks, generated documents, simulated video and a recording driver. They cannot establish accuracy for real hands, natural signing or a particular webcam. Test in the room where you will present and keep keyboard controls available. [Report problems](../CONTRIBUTING.md) without private documents, camera footage or session URLs.
