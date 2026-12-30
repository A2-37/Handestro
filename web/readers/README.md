# Local document readers

Open a local file in the Documents workspace. The arrow controls step through slides, PDF pages or reading positions. Zoom runs from 50% to 300% in ten-point increments. Select the percentage to return to 100%. Mouse and touch scrolling work inside the preview.

## Format coverage

| Format | Display | Limits |
| --- | --- | --- |
| HTML, HTM | Static headings, text, lists, tables and inline raster images. Recognizes common slide containers and sections. | External resources, scripts, stylesheets, links, forms, canvases and embedded web apps are omitted. For trusted, self-contained presentations that need scripts, select **Interactive HTML** instead of the default viewer. |
| PPTX | Local slide rendering to canvas using pptx-wasm. Text is available in the canvas label. | Fonts, charts and complex layouts can differ. Embedded fonts, animation, media playback and macros are disabled. |
| PDF | Page-by-page PDF.js canvas rendering with an expandable, keyboard-accessible page-text panel. | No form editing, scripts, active links, passwords, selectable overlay text layer or OCR. The panel follows each page and uses the PDF’s extraction order; image-only pages have no extractable text. |
| DOCX | Reflowed headings, paragraphs, basic emphasis, single-level explicitly numbered decimal/bullet lists, tables, explicit page breaks and common embedded raster images. | Reading positions depend on zoom and viewport. Nested or custom list formats use a readable fallback. Complex fields, equations, headers and floating elements may be absent or differ. |
| DOC | Main text from supported Word 97–2003 compound documents. | Plain text. Page breaks, field results, legacy encodings and revision markup may differ. Convert older or unsupported files to DOCX or PDF. |

For accurate print layout, export to a PDF in the original application. Check important content before presenting. Use an up-to-date Chromium browser or Edge WebView2. The reader works locally and leaves the original file unchanged.

Static HTML tables retain header scope (`row`, `col`, `rowgroup` or `colgroup`). Cells can span up to 20 rows and 20 columns. A missing, zero or invalid row span uses one row.

## Setup for developers

From the repository root with Node 22+ and tar, run the following once before building Handestro.

```sh
node web/readers/install.mjs
node --test web/readers/*.test.mjs
```

The PDF viewer uses the matching PDF.js compatibility build and worker from the pinned archive. The installer downloads two pinned npm archives, verifies SHA-512 before extraction and stages just the browser components and license notices under `web/readers/deps/`. Rebuild the executable after changing assets. For an offline build, provide an archive directory as the final argument. It must contain `pdfjs-dist-6.5.438.tgz` and `pptx-wasm-1.0.0.tgz`. No npm lifecycle scripts are needed. HTML, DOC and DOCX rely on browser APIs and Handestro code alone.

Use a sized container. Abort a pending load before replacing it, or call `destroy()` on the old viewer before opening another file.

```js
import {openDocument} from './readers/index.mjs'

const session = new AbortController()
const reader = await openDocument(file, mount, {
  signal: session.signal,
  onChange({page, total, zoomLevel}) { status.textContent = page + ' / ' + total },
  onError(code) { showError(code) }
})
await reader.next()
await reader.zoom(1)
await reader.resetZoom()
reader.destroy()
```

The controller also exposes `previous()`, `home()`, `end()` and `goTo(n)`. The first page is 1. Opening failures reject after the error callback. An intentional abort skips that callback.

### Input handling

The file-size ceiling is 128 MiB, with lower caps for HTML (24 MiB) and DOC (32 MiB). Office ZIP parsing preflights the central directory and limits declared sizes to 96 MiB per entry and 300 MiB in total. The DOCX extractor also limits actual decompression and rejects external image references. HTML goes through an inert template and is reconstructed from selected elements. No document is sent to a conversion service. This preview is not a malware scanner. Only open files from sources you trust.

### Optional browser smoke test

Use Python 3.12 with a fresh virtual environment from the repository root.

```sh
python -m venv .venv-reader
# Activate .venv-reader (Windows: .venv-reader\Scripts\activate; POSIX: source .venv-reader/bin/activate)
python -m pip install -r tests/requirements-reader.txt
python -m playwright install chromium
python web/readers/smoke.py
```

To refresh the pinned versions, install the proposed versions in a fresh Python 3.12 environment, install Chromium using that environment’s Playwright, run the reader and camera smoke tests, and record the versions and format results in the pull request.

The test makes its own disposable fixtures. With LibreOffice's `soffice` available on PATH it also generates and tests a binary DOC. To use an existing Chromium executable, set the `CHROMIUM_PATH` environment variable. The test verifies navigation, raster output, zoom, cleanup and lack of off-origin requests for these fixtures. The same command tests the Documents workspace with a controllably delayed file read, a rejected superseded read and closing during a pending load.

### Third-party software and specifications

- [Mozilla PDF.js](https://github.com/mozilla/pdf.js) 6.5.438, Apache 2.0. Keep the upstream LICENSE and the license notices in `cmaps`, `iccs`, `standard_fonts` and `wasm` when distributing the corresponding assets.
- [pptx-wasm](https://github.com/prahack/pptx-wasm) 1.0.0, MIT, copyright 2026 Prabhanu. Its LICENSE ships with the staged renderer.
- Word binary extraction follows the public [MS-DOC text retrieval specification](https://learn.microsoft.com/en-us/openspecs/office_file_formats/ms-doc/01d5d8c4-cf9c-4ef9-80fd-439e763cfe01). The implementation is local to this project.
