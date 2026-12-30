"""Optional local browser tests. See README.md. No personal documents needed."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image
from playwright.sync_api import sync_playwright
from pptx import Presentation
from pptx.util import Inches
from reportlab.pdfgen.canvas import Canvas


def numbered_fixture(folder):
    doc = Document()
    numbering = doc.part.numbering_part.element
    def node(tag, **attrs):
        el = OxmlElement('w:' + tag)
        for k, v in attrs.items():
            el.set(qn('w:' + k), str(v))
        return el
    for abstract, fmt, start, ids in [(91, 'decimal', 4, [91, 92]), (93, 'bullet', 1, [93])]:
        base = node('abstractNum', abstractNumId=abstract)
        level = node('lvl', ilvl=0)
        level.append(node('start', val=start))
        level.append(node('numFmt', val=fmt))
        level.append(node('lvlText', val='%1.' if fmt == 'decimal' else '•'))
        base.append(level)
        numbering.append(base)
        for id in ids:
            num = node('num', numId=id)
            num.append(node('abstractNumId', val=abstract))
            if id == 92:
                override = node('lvlOverride', ilvl=0)
                override.append(node('startOverride', val=8))
                num.append(override)
            numbering.append(num)
    def line(text, id, level=0):
        p = doc.add_paragraph()
        prop = p._p.get_or_add_pPr()
        num = node('numPr')
        num.append(node('ilvl', val=level))
        num.append(node('numId', val=id))
        prop.append(num)
        p.add_run(text).bold = True
    line('First step', 91)
    line('Second step', 91)
    line('Third step', 91)
    doc.add_paragraph('Ordinary paragraph')
    line('Other sequence', 92)
    line('Bullet one', 93)
    line('Bullet two', 93)
    line('Unsupported level', 91, 1)
    doc.add_page_break()
    line('Continued step', 91)
    doc.save(str(folder / 'numbered.docx'))


def make_fixtures(folder):
    image = folder / 'image.png'
    Image.new('RGB', (160, 90), 'red').save(image)
    slides, text = Presentation(), Document()
    pdf = Canvas(str(folder / 'example.pdf'))
    for i in range(3):
        title = f'Page {i + 1}'
        slide = slides.slides.add_slide(slides.slide_layouts[1])
        slide.shapes.title.text = title
        slide.shapes.add_picture(str(image), Inches(3), Inches(2))
        pdf.drawString(120, 650, title)
        pdf.drawImage(str(image), 130, 280 + 50 * i)
        pdf.showPage()
        if i:
            text.add_page_break()
        text.add_heading(title, level=1)
        text.add_paragraph('中文, русский, çğıü')
        text.add_picture(str(image))
        text.add_table(rows=1, cols=2).cell(0, 1).text = 'Table'
    slides.save(str(folder / 'example.pptx'))
    text.save(str(folder / 'example.docx'))
    pdf.save()
    if shutil.which('soffice'):
        subprocess.run(
            ['soffice', '-env:UserInstallation=' + (folder / 'profile').as_uri(),
             '--headless', '--convert-to', 'doc', 'example.docx'],
            cwd=folder, check=True, timeout=80)
    (folder / 'example.html').write_text('''
       <style>body {background-image:url("https://invalid.invalid/background")}</style>
       <script>window.UNEXPECTED = true</script>
       <section><h1>Page 1</h1><img src="https://invalid.invalid/image"></section>
       <section><h1>Page 2</h1><iframe src="https://invalid.invalid/frame"></iframe></section>
       <section><h1>Page 3</h1><a href="javascript:void(0)">link</a></section>
    ''', encoding='utf8')
    (folder / 'long.htm').write_text('<p>Long paragraph</p>' * 250, encoding='utf8')
    (folder / 'bad.pptx').write_bytes(b'not a real archive')
    numbered_fixture(folder)


class LocalAssets(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Content-Security-Policy',
                         "default-src 'self'; worker-src 'self' blob:; "
                         "script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; "
                         "font-src 'self' blob: data:; style-src 'self' 'unsafe-inline'")
        super().end_headers()

    def log_message(self, *_):
        pass


@contextmanager
def serve():
    root = Path(__file__).resolve().parent
    handler = partial(LocalAssets, directory=str(root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()


def exercise(browser, folder, url):
    tab = browser.new_page(viewport={'width': 960, 'height': 650})
    external, errors = [], []

    def local_only(route):
        if route.request.url.startswith(url) and route.request.method == 'GET':
            route.continue_()
        else:
            external.append(route.request.url)
            route.abort()

    tab.route('**/*', local_only)
    tab.on('pageerror', lambda error: errors.append(str(error)))
    tab.goto(url)
    tab.evaluate("""async () => {
      const {openDocument} = await import('./index.mjs')
      document.body.replaceChildren()
      const mount = document.body.appendChild(document.createElement('div'))
      mount.style.cssText='width:900px;height:600px'
      const input = document.body.appendChild(document.createElement('input'))
      input.type='file'
      window.preview = async () => {
        window.reader?.destroy()
        window.reader = await openDocument(input.files[0], mount)
      }
      window.root = () => mount.firstChild?.shadowRoot
    }""")
    for sample in sorted(folder.glob('example.*')):
        tab.locator('input').set_input_files(sample)
        tab.evaluate('preview()')
        if sample.suffix == '.doc':
            assert '中文' in tab.evaluate("root().querySelector('main').textContent")
        else:
            assert tab.evaluate('reader.total') == 3, sample
            tab.evaluate('reader.next()')
            assert tab.evaluate('reader.page') == 2
        if sample.suffix in ('.pptx', '.pdf'):
            tab.wait_for_function("""() => {
              const c = root().querySelector('canvas')
              if (!c) return false
              const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data
              for (let i=0; i<pixels.length; i+=4)
                if(pixels[i]>230 && pixels[i+1]<10 && pixels[i+2]<10) return true
              return false
            }""", timeout=6000)
        elif sample.suffix == '.docx':
            assert tab.evaluate("root().querySelectorAll('table').length") == 3
        elif sample.suffix == '.html':
            assert not tab.evaluate("window.UNEXPECTED || !!root().querySelector('script,iframe,img,a')")
        tab.evaluate('reader.zoom(1)')
        assert tab.evaluate('reader.zoomLevel') == 110
        tab.evaluate('reader.resetZoom()')
        assert tab.evaluate('reader.zoomLevel') == 100
        tab.evaluate('reader.end()')
        assert tab.evaluate('reader.page === reader.total')
        tab.evaluate('reader.previous()')
        tab.evaluate('reader.home()')
        assert tab.evaluate('reader.page') == 1
        print('PASS', sample.suffix)
    tab.locator('input').set_input_files(folder / 'numbered.docx')
    tab.evaluate('preview()')
    assert tab.evaluate("Array.from(root().querySelectorAll('ol'), ol => ol.start)") == [4, 8, 7]
    assert tab.evaluate("Array.from(root().querySelectorAll('ol:first-of-type > li'), li => li.textContent)")[:3] == ['First step', 'Second step', 'Third step']
    assert tab.evaluate("Array.from(root().querySelectorAll('ul li'), li => li.textContent)") == ['Bullet one', 'Bullet two']
    assert tab.evaluate("root().querySelector('ol li span').style.fontWeight") == 'bold'
    assert tab.evaluate("Array.from(root().querySelectorAll('article > p'), p => p.textContent)").count('Ordinary paragraph') == 1
    assert 'Unsupported level' in tab.evaluate("root().querySelector('main').textContent")
    assert tab.evaluate("root().querySelectorAll('article').length") == 2
    print('PASS explicit numbering and list fallback')
    tab.locator('input').set_input_files(folder / 'long.htm')
    tab.evaluate('preview()')
    assert tab.evaluate('reader.total > 3')
    tab.evaluate('reader.next()')
    assert tab.evaluate("root().querySelector('.scroll').scrollTop > 0")
    tab.evaluate('reader.destroy()')
    assert tab.evaluate('!root()')
    tab.locator('input').set_input_files(folder / 'bad.pptx')
    assert tab.evaluate("preview().catch(e=>e.message)") == 'invalidDocument'
    assert not errors, errors
    assert not external, external
    print('PASS scrolling, cleanup, invalid input and request isolation')


if __name__ == '__main__':
    with TemporaryDirectory() as files, serve() as origin, sync_playwright() as p:
        directory = Path(files)
        make_fixtures(directory)
        chromium = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        try:
            exercise(chromium, directory, origin)
        finally:
            chromium.close()
